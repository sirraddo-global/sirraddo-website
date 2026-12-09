// 🩺 Server health (Phase 15g): disk, memory, the biggest folders of stored files, the database size and the queues,
// with a warning above the limit you set (70% by default). And clean-up: editor pictures older than N days that no
// design, order or website uses any more are LISTED; nothing is deleted until you approve it.
import os from "node:os";
import { q, ensureSchema, getMeta, setMeta } from "./store.mjs";
import { storedFileStats, filesRoot, deleteStoredKey, onNetlify } from "./platform.mjs";

export const HEALTH_DEFAULTS = { warnPct: 70, tempDays: 7, keepTestRuns: 10 };
export async function healthSettings() {
  const m = await getMeta(["health_settings"]).catch(() => ({}));
  let s = {}; try { s = JSON.parse(m.health_settings || "{}") || {}; } catch { s = {}; }
  const n = (v, lo, hi, d) => { const x = Number(v); return Number.isFinite(x) ? Math.min(hi, Math.max(lo, Math.round(x))) : d; };
  return { warnPct: n(s.warnPct, 30, 95, 70), tempDays: n(s.tempDays, 1, 365, 7), keepTestRuns: n(s.keepTestRuns, 1, 50, 10) };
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
  const total = os.totalmem(), free = os.freemem();
  const memory = { total, used: total - free, pct: pct(total - free, total), app: process.memoryUsage().rss, load: os.loadavg().map((x) => Math.round(x * 100) / 100), cpus: os.cpus().length, uptimeHours: Math.round(os.uptime() / 360) / 10 };
  if (memory.pct > set.warnPct) warnings.push(`Memory is ${memory.pct}% used (limit ${set.warnPct}%).`);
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
  return {
    at: new Date().toISOString(), settings: set, warnings, disk, memory, files: { where: filesRoot() ? "This server's disk (FILES_DIR)" : onNetlify() ? "Netlify Blobs" : "Not set up", total: filesTotal, folders },
    database: db?.size != null ? Number(db.size) : null, queues,
    r2: filesRoot() ? "Files are on this server's disk. To keep the disk free as you grow, they can move to Cloudflare R2: add your R2 keys in Settings → Keys & connections and ask for the move (not set up yet)." : null,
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
