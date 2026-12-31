// 🩺 Server health (Phase 15g): disk, memory, the biggest folders of stored files, the database size and the queues,
// with a warning above the limit you set (70% by default). And clean-up: editor pictures older than N days that no
// design, order or website uses any more are LISTED; nothing is deleted until you approve it.
import os from "node:os";
import { q, ensureSchema, getMeta, setMeta } from "./store.mjs";
import { storedFileStats, filesRoot, deleteStoredKey, onNetlify, keyOfUrl, deletePrivateFile } from "./platform.mjs";

export const HEALTH_DEFAULTS = { warnPct: 70, memWarnPct: 85, tempDays: 7, keepTestRuns: 10, previewDays: 7, videoDays: 90 };
export async function healthSettings() {
  const m = await getMeta(["health_settings"]).catch(() => ({}));
  let s = {}; try { s = JSON.parse(m.health_settings || "{}") || {}; } catch { s = {}; }
  const n = (v, lo, hi, d) => { const x = Number(v); return Number.isFinite(x) ? Math.min(hi, Math.max(lo, Math.round(x))) : d; };
  return { warnPct: n(s.warnPct, 30, 95, 70), memWarnPct: n(s.memWarnPct, 50, 98, 85), tempDays: n(s.tempDays, 1, 365, 7), keepTestRuns: n(s.keepTestRuns, 1, 50, 10), previewDays: n(s.previewDays, 1, 60, 7), videoDays: n(s.videoDays, 14, 730, 90) };
}
export async function saveHealthSettings(input = {}) { const cur = { ...(await healthSettings()), ...input }; await setMeta("health_settings", JSON.stringify(cur)); return healthSettings(); }

const pct = (used, total) => (total ? Math.round((used / total) * 1000) / 10 : 0);

export async function serverHealth() {
  await ensureSchema();
  const set = await healthSettings(), warnings = [];
  // Disk (where the files are, or the server's main disk).
  let disk = null;
  try {
    const fs = await import("node:fs/promises");
    if (fs.statfs) { const st = await fs.statfs(filesRoot() || "/"); const total = st.blocks * st.bsize, free = st.bavail * st.bsize; disk = { total, used: total - free, free, pct: pct(total - free, total) }; }
  } catch { disk = null; }
  if (disk && disk.pct > set.warnPct) warnings.push(`Disk is ${disk.pct}% full (limit ${set.warnPct}%): approve the clean-up list below, or move files to Cloudflare R2.`);
  // Memory: the whole server, and this app.
  // "Available" is what programs can really still get (Linux hands back its file cache when needed), so it's read from
  // /proc/meminfo; memory has its own limit (85% by default): a server running several apps sits higher than a disk should.
  let total = os.totalmem(), free = os.freemem();
  try { const mi = (await import("node:fs")).readFileSync("/proc/meminfo", "utf8"), kb = (k) => Number((new RegExp(`^${k}:\\s+(\\d+)`, "m").exec(mi) || [])[1]) * 1024; if (kb("MemTotal") > 0 && kb("MemAvailable") >= 0) { total = kb("MemTotal"); free = kb("MemAvailable"); } } catch { /* not Linux */ }
  const memory = { total, used: total - free, pct: pct(total - free, total), app: process.memoryUsage().rss, load: os.loadavg().map((x) => Math.round(x * 100) / 100), cpus: os.cpus().length, uptimeHours: Math.round(os.uptime() / 360) / 10 };
  if (memory.pct > set.memWarnPct) warnings.push(`Memory is ${memory.pct}% used (limit ${set.memWarnPct}%; this app uses ${Math.round(memory.app / 1048576)} MB). If it stays high, restart the apps or move to a bigger plan.`);
  // Stored files: the biggest folders (two levels deep).
  let folders = null, filesTotal = null;
  const stats = await storedFileStats("").catch(() => null);
  if (stats) {
    const m = new Map(); filesTotal = 0;
    for (const f of stats) { filesTotal += f.size; const parts = f.key.split("/"); const k = parts.length > 2 ? parts.slice(0, 2).join("/") : parts[0]; const x = m.get(k) || { folder: k, size: 0, files: 0 }; x.size += f.size; x.files++; m.set(k, x); }
    folders = [...m.values()].sort((a, b) => b.size - a.size).slice(0, 12);
  }
  // Database.
  const [db] = await q(`SELECT pg_database_size(current_database())::bigint AS size`).catch(() => [{ size: null }]);
  // Queues.
  const jobs = await q(`SELECT status, count(*)::int AS n FROM video_jobs WHERE status IN ('queued','running') GROUP BY status`).catch(() => []);
  const tests = await q(`SELECT count(*)::int AS n FROM engine_test_runs WHERE status = 'running'`).catch(() => [{ n: 0 }]);
  const queues = { videoQueued: jobs.find((x) => x.status === "queued")?.n || 0, videoRunning: jobs.find((x) => x.status === "running")?.n || 0, testsRunning: tests[0]?.n || 0 };
  const animation = await animStats().catch(() => null);
  if (animation && animation.videoQueued > 5) warnings.push(`${animation.videoQueued} videos are waiting in the queue.`);
  return {
    at: new Date().toISOString(), settings: set, warnings, disk, memory, files: { where: filesRoot() ? "This server's disk" : onNetlify() ? "Netlify Blobs" : "Not set up", total: filesTotal, folders },
    database: db?.size != null ? Number(db.size) : null, queues, animation,
    db: { where: (await import("./store.mjs")).dbWhere(), mirror: await (async () => { const { getMeta } = await import("./store.mjs"); const v = (await getMeta(["neon_mirror"])).neon_mirror; return v ? JSON.parse(v) : null; })().catch(() => null), backupSet: Boolean(process.env.BACKUP_DATABASE_URL), scheduled: await import("node:fs").then((f) => f.existsSync("/etc/cron.d/sirraddo-website-db")).catch(() => false) },
    r2: filesRoot() ? await (async () => { const M = await import("./r2move.mjs"); const st = await M.moveStatus(); return { ...st, running: M.moveRunning(), usage: st.on ? await M.r2Usage() : null }; })().catch(() => null) : null,
  };
}

// ---------- 🧹 Clean-up (you approve) ----------
// Editor pictures (drafts, template backgrounds, logo PNGs for brand lock) older than N days that nothing uses.
export async function cleanupCandidates() {
  const set = await healthSettings();
  const stats = await storedFileStats("editor");
  if (!stats) return { supported: false, items: [], total: 0, days: set.tempDays };
  const cutoff = Date.now() - set.tempDays * 86400000;
  const old = stats.filter((f) => f.mtime < cutoff);
  if (!old.length) return { supported: true, items: [], total: 0, days: set.tempDays };
  // Everything that may point at an editor picture: saved designs, orders (files, picks, brand lock), websites.
  await ensureSchema();
  const texts = [];
  // Every table is searched (designs, orders, websites, templates, settings), so a picture still in use is never listed.
  const tables = await q(`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`).catch(() => []);
  for (const { table_name: t } of tables) {
    if (!/^[a-z_][a-z0-9_]*$/.test(t)) continue;
    for (const r of await q(`SELECT x::text AS t FROM "${t}" x WHERE x::text LIKE '%files/editor/%'`).catch(() => [])) texts.push(r.t);
  }
  const all = texts.join("\n");
  const items = old.filter((f) => !all.includes(f.key)).map((f) => ({ key: f.key, size: f.size, days: Math.floor((Date.now() - f.mtime) / 86400000) })).sort((a, b) => b.size - a.size);
  return { supported: true, items: items.slice(0, 500), total: items.reduce((t, x) => t + x.size, 0), count: items.length, days: set.tempDays };
}
/** Deletes the approved ones (only keys that are still on the clean-up list). */
export async function cleanupDelete(keys = []) {
  const c = await cleanupCandidates();
  const ok = new Set(c.items.map((x) => x.key));
  let n = 0, bytes = 0;
  for (const k of (Array.isArray(keys) ? keys : []).map(String)) { if (!ok.has(k)) continue; if (await deleteStoredKey(k)) { n++; bytes += c.items.find((x) => x.key === k).size; } }
  return { deleted: n, bytes };
}

// ---------- 🎬 Animation (Phase 16j): queue, render time, previews and old videos ----------
const VIDEO = /\.(mp4|webm|gif|mov)$/i, PREVIEW = /-preview\.(mp4|webm)$/i;
export async function animStats() {
  await ensureSchema();
  const v = await q(`SELECT count(*) FILTER (WHERE status='queued')::int AS queued, count(*) FILTER (WHERE status='running')::int AS running,
      count(*) FILTER (WHERE status='failed' AND finished_at > now() - interval '1 day')::int AS failed_day FROM video_jobs`).catch(() => [{}]);
  const t = await q(`SELECT ms, settings FROM video_jobs WHERE status = 'done' AND ms IS NOT NULL ORDER BY id DESC LIMIT 20`).catch(() => []);
  const per = t.map((x) => x.ms / Math.max(1, Number(x.settings?.length) || 8)), avgMs = t.length ? Math.round(t.reduce((a, x) => a + x.ms, 0) / t.length) : null;
  const a = await q(`SELECT count(*) FILTER (WHERE status IN ('queued','running'))::int AS busy, count(*) FILTER (WHERE status='review')::int AS review,
      count(*) FILTER (WHERE created_at > date_trunc('day', now()))::int AS today FROM ai_motion_jobs`).catch(() => [{ busy: 0, review: 0, today: 0 }]);
  const files = await animFiles();
  const prev = files.filter((f) => f.preview), vids = files.filter((f) => !f.preview && f.kind === "final");
  return { videoQueued: v[0]?.queued || 0, videoRunning: v[0]?.running || 0, videoFailedDay: v[0]?.failed_day || 0, renderAvgMs: avgMs, renderMsPerSecond: per.length ? Math.round(per.reduce((x, y) => x + y, 0) / per.length) : null, renders: t.length,
    aiMotionBusy: a[0]?.busy || 0, aiMotionReview: a[0]?.review || 0, aiMotionToday: a[0]?.today || 0,
    previews: prev.length, previewBytes: prev.reduce((x, f) => x + (f.size || 0), 0), videos: vids.length, videoBytes: vids.reduce((x, f) => x + (f.size || 0), 0) };
}
/** Every video file on orders (designs and finals), with its age. */
async function animFiles() {
  const rows = await q(`SELECT id, name, desk FROM customer_requests WHERE desk::text ~* '\\.(mp4|webm|gif|mov)'`).catch(() => []);
  const out = [];
  for (const r of rows) for (const kind of ["design", "final"]) (r.desk?.files?.[kind] || []).forEach((f, i) => {
    if (!VIDEO.test(f.name || "")) return;
    out.push({ id: r.id, customer: r.name, kind, i, name: f.name, url: f.url, size: f.size || 0, at: f.at || null, days: f.at ? Math.floor((Date.now() - Date.parse(f.at)) / 86400000) : null, preview: kind === "design" && PREVIEW.test(f.name) });
  });
  return out;
}
async function dropFiles(id, kind, names, by, why) {
  const { getRequest } = await import("./store.mjs"), D = await import("./desk.mjs");
  const r = await getRequest(id); if (!r) return 0;
  const list = r.desk?.files?.[kind] || [], gone = list.filter((f) => names.includes(f.name));
  if (!gone.length) return 0;
  for (const f of gone) { const k = keyOfUrl(f.url); if (k) await deleteStoredKey(k).catch(() => {}); }
  await D.setDesk(id, { files: { ...(r.desk?.files || {}), [kind]: list.filter((f) => !names.includes(f.name)) } });
  await D.addHistory(id, { what: "file", by, text: `${why}: ${gone.map((f) => f.name).join(", ")}` }).catch(() => {});
  return gone.length;
}
/** 👀 Watermarked previews are deleted automatically after N days (7): they've done their job. */
export async function expirePreviews(now = Date.now()) {
  const set = await healthSettings(), cut = now - set.previewDays * 86400000, by = new Map();
  for (const f of await animFiles()) if (f.preview && f.at && Date.parse(f.at) < cut) { const k = f.id; by.set(k, [...(by.get(k) || []), f.name]); }
  let n = 0; for (const [id, names] of by) n += await dropFiles(id, "design", names, "Clean-up", `Preview video deleted after ${set.previewDays} days`);
  return n;
}
/** 🧹 Leftovers deleted straight away: temporary folders of finished videos, and uploads of finished jobs. */
export async function sweepTemp(now = Date.now()) {
  let n = 0;
  try {
    const fs = await import("node:fs/promises"), { join } = await import("node:path"), dir = os.tmpdir();
    for (const e of await fs.readdir(dir, { withFileTypes: true })) {
      if (!e.isDirectory() || !/^(sgl-video-|menu-photo-)/.test(e.name)) continue;
      const st = await fs.stat(join(dir, e.name)).catch(() => null);
      if (st && now - st.mtimeMs > 3600000) { await fs.rm(join(dir, e.name), { recursive: true, force: true }).catch(() => {}); n++; }
    }
  } catch { /* no temp folder access */ }
  // Recordings of finished videos (failed ones are kept 2 days so "Retry" still works; the order's music is never touched).
  for (const [t, where] of [["video_jobs", "(status = 'done' OR (status = 'failed' AND finished_at < now() - interval '2 days'))"], ["ai_motion_jobs", "status NOT IN ('queued','running')"]]) {
    const rows = await q(`SELECT id, input_key AS k FROM ${t} WHERE input_key IS NOT NULL AND ${where}`).catch(() => []);
    for (const r of rows) { await deletePrivateFile(r.k).catch(() => {}); await q(`UPDATE ${t} SET input_key = NULL WHERE id = $1`, [r.id]).catch(() => {}); n++; }
  }
  return n;
}
/** 🎬 Customer videos older than N days (90): LISTED for you to approve; never deleted on their own. */
export async function oldVideos() {
  const set = await healthSettings(), files = (await animFiles()).filter((f) => !f.preview && f.days != null && f.days >= set.videoDays).sort((a, b) => b.size - a.size);
  return { days: set.videoDays, items: files.slice(0, 300).map(({ url, ...x }) => x), total: files.reduce((t, f) => t + f.size, 0), count: files.length };
}
export async function deleteOldVideos(list = [], by = "admin") {
  const ok = new Map((await oldVideos()).items.map((f) => [`${f.id}|${f.kind}|${f.name}`, f]));
  const pick = new Map();
  for (const x of Array.isArray(list) ? list : []) { const k = `${Number(x.id)}|${x.kind}|${x.name}`; const f = ok.get(k); if (!f) continue; const g = `${f.id}|${f.kind}`; pick.set(g, [...(pick.get(g) || []), f.name]); }
  let n = 0, bytes = 0;
  for (const [g, names] of pick) { const [id, kind] = g.split("|"); n += await dropFiles(Number(id), kind, names, by, "Old video deleted (approved in Server health)"); bytes += names.reduce((t, nm) => t + (ok.get(`${id}|${kind}|${nm}`)?.size || 0), 0); }
  return { deleted: n, bytes };
}

