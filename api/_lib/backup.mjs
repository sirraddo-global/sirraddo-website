// Weekly backup of the business data: every table in the database, as one gzipped JSON file emailed to you
// (Mondays, from the daily run). Admin → Settings → "Download backup now" gives the same file any time.
// Store owners' Paystack and Flutterwave keys stay encrypted inside it; login passwords are left out. Keep the emails: they are your restore points.
import { gzipSync } from "node:zlib";
import { q, ensureSchema, sendEmail, emailConfigured, getMeta, setMeta } from "./store.mjs";

// Logins (staff, store owners, store buyers) are kept without their scrambled passwords or reset codes: after a
// restore, give them a new temporary password (or a reset code) instead.
const SECRET_COLUMNS = ["pass_hash", "reset_hash"];
function stripSecrets(row) {
  if (!SECRET_COLUMNS.some((c) => c in row)) return row;
  const out = { ...row };
  for (const c of SECRET_COLUMNS) delete out[c];
  return out;
}
export async function buildBackup(now = new Date()) {
  await ensureSchema();
  const tables = (await q(`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name`, []))
    .map((t) => t.table_name).filter((t) => /^[a-z_][a-z0-9_]*$/.test(t));
  const data = {};
  for (const t of tables) data[t] = (await q(`SELECT * FROM "${t}"`, [])).map(stripSecrets);
  const day = new Date(now.getTime() + 3600 * 1000).toISOString().slice(0, 10);
  const json = JSON.stringify({ app: "sirraddo-website", made: new Date().toISOString(), tables: data });
  const counts = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v.length]));
  return { filename: `sirraddo-backup-${day}.json.gz`, gz: gzipSync(json), counts, day };
}

export async function weeklyBackup(now = new Date()) {
  const lagos = new Date(now.getTime() + 3600 * 1000);
  if (!emailConfigured()) return null;
  // Mondays; if Monday's run ran out of time (Netlify allows 30 s), the next day's run catches up.
  const monday = new Date(lagos.getTime() - ((lagos.getUTCDay() + 6) % 7) * 86400000);
  const key = `backup:${monday.toISOString().slice(0, 10)}`;
  if ((await getMeta([key]))[key]) return null;
  const b = await buildBackup(now);
  const list = Object.entries(b.counts).map(([k, n]) => `<li>${k.replace(/_/g, " ")}: ${n}</li>`).join("");
  await sendEmail(`🗄️ Weekly backup ${b.day} (${b.counts.customer_requests ?? 0} customers)`,
    `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5"><p>Your weekly backup of the website's business data is attached (${(b.gz.length / 1024).toFixed(0)} KB).</p>
<ul>${list}</ul><p>Keep these emails: they are your restore points. If anything is ever lost, send the latest file to your developer (or Claude) to restore it. It contains customer details, so don't forward it to anyone else.</p></div>`,
    [{ filename: b.filename, content: b.gz.toString("base64") }]);
  await setMeta(key, new Date().toISOString());
  return b.counts;
}

// ---------- Daily backups on the server (VPS) ----------
// Every day: the database (as above) and the uploaded files (a .tar.gz of FILES_DIR) in BACKUP_DIR (default: a
// "backups" folder next to the files folder). Kept for "backup_keep_days" (Settings → Order desk, default 14).
// They sit on the same server, so the weekly backup email stays as the copy kept somewhere else.
import { mkdir, writeFile, readdir, rm, stat } from "node:fs/promises";
import { join, dirname } from "node:path";
import { execFile } from "node:child_process";
export function backupDir() {
  if (process.env.BACKUP_DIR) return process.env.BACKUP_DIR.replace(/\/$/, "");
  const f = (process.env.FILES_DIR || "").replace(/\/$/, "");
  return f ? join(dirname(f), "backups") : "";
}
const run = (cmd, args) => new Promise((ok, bad) => execFile(cmd, args, { timeout: 10 * 60 * 1000 }, (e, out, err) => (e ? bad(new Error(String(err || e.message).slice(0, 300))) : ok(out))));
export async function dailyLocalBackup(now = new Date(), keepDays = 14) {
  const dir = backupDir();
  if (!dir) return null; // Netlify: the weekly email is the backup
  await mkdir(dir, { recursive: true });
  const b = await buildBackup(now);
  const out = { day: b.day, db: `db-${b.day}.json.gz`, files: null, removed: 0, errors: [] };
  await writeFile(join(dir, out.db), b.gz, { mode: 0o600 });
  const files = (process.env.FILES_DIR || "").replace(/\/$/, "");
  if (files) {
    try { await run("tar", ["-czf", join(dir, `files-${b.day}.tar.gz`), "-C", files, "."]); out.files = `files-${b.day}.tar.gz`; }
    catch (e) { out.errors.push("files: " + e.message); }
  }
  try { const m = await mirrorToNeon(now); if (m) { out.neon = m.ok ? "copied to Neon" : m.paused ? "Neon copy paused: " + m.error : "Neon copy failed: " + m.error; if (!m.ok && !m.paused) out.errors.push("Neon copy: " + m.error); } } catch (e) { out.errors.push("Neon copy: " + e.message); }
  const cutoff = Date.now() - Math.max(1, Number(keepDays) || 14) * 86400000;
  for (const name of await readdir(dir).catch(() => [])) {
    const m = /^(db|files)-(\d{4}-\d{2}-\d{2})\.(json|tar)\.gz$/.exec(name);
    if (m && Date.parse(m[2] + "T23:59:59Z") < cutoff) { await rm(join(dir, name)).catch(() => {}); out.removed++; }
  }
  return out;
}
// 🛟 Copy kept at Neon: once a day the whole database on this server is copied into the Neon database
// (BACKUP_DATABASE_URL), replacing yesterday's copy. If the server is ever lost, the site can be pointed at Neon.
// About the size of the database a day, far inside Neon's free monthly allowance.
export const directNeon = (url) => String(url || "").replace(/-pooler\./, ".");
export async function mirrorToNeon(now = new Date()) {
  const src = process.env.DATABASE_URL, dst = process.env.BACKUP_DATABASE_URL;
  const { dbDriverFor } = await import("./store.mjs");
  if (!src || !dst || dbDriverFor(src) === "neon" || dbDriverFor(dst) !== "neon") return null;
  // The server's twice-daily schedule (scripts/move-app-db.sh … schedule) already copies to Neon: don't do it a third time.
  try { const { existsSync } = await import("node:fs"); if (existsSync("/etc/cron.d/sirraddo-website-db")) return null; } catch {}
  const { spawn } = await import("node:child_process");
  const res = await new Promise((ok) => {
    const p = spawn("bash", ["-c", 'set -o pipefail; pg_dump --no-owner --no-acl --clean --if-exists --schema=public "$SRC" | psql -q -X "$DST"'],
      { env: { ...process.env, SRC: src, DST: directNeon(dst) }, timeout: 15 * 60 * 1000 });
    let err = ""; p.stderr.on("data", (d) => { if (err.length < 20000) err += d; });
    p.on("error", (e) => ok({ code: 1, err: e.message })); p.on("close", (code) => ok({ code, err }));
  });
  // Notices about settings or objects an older Neon version doesn't know are harmless; any other ERROR is a failure.
  const errors = String(res.err).split("\n").filter((l) => /ERROR/.test(l) && !/unrecognized configuration parameter|does not exist, skipping|transaction_timeout/.test(l));
  // Neon's free monthly allowance used up: not a failure, the copy simply waits for the reset.
  if (/exceeded the quota|data transfer quota|compute time quota/i.test(res.err)) {
    const p = { at: now.toISOString(), ok: false, paused: true, error: "Neon's monthly allowance is used up; copies start again when it resets" };
    const { setMeta } = await import("./store.mjs"); await setMeta("neon_mirror", JSON.stringify(p)).catch(() => {});
    return p;
  }
  const out = { at: now.toISOString(), ok: res.code === 0 && !errors.length, error: res.code === 0 && !errors.length ? "" : (errors[0] || String(res.err).trim().split("\n").pop() || "copy failed").replace(/postgres(ql)?:\/\/[^\s]+/g, "(address)").slice(0, 200) };
  const { setMeta } = await import("./store.mjs"); await setMeta("neon_mirror", JSON.stringify(out)).catch(() => {});
  return out;
}
export async function listLocalBackups() {
  const dir = backupDir(); if (!dir) return { dir: "", list: [] };
  const names = (await readdir(dir).catch(() => [])).filter((n) => /^(db|files)-\d{4}-\d{2}-\d{2}\.(json|tar)\.gz$/.test(n)).sort().reverse();
  const list = [];
  for (const n of names.slice(0, 60)) { const st = await stat(join(dir, n)).catch(() => null); list.push({ name: n, size: st?.size || 0 }); }
  return { dir, list };
}

// ---------- Restore (tested in tests/backup-restore.test.mjs; run on the server with scripts/restore-backup.mjs) ----------
// Puts back the rows a backup has that the database doesn't (nothing that exists is changed or deleted).
// Logins come back switched to "must choose a new password": give each person a new temporary password.
export async function restoreBackup(gz, { tables = null } = {}) {
  const { gunzipSync } = await import("node:zlib");
  const doc = JSON.parse(gunzipSync(gz).toString("utf8"));
  if (doc.app !== "sirraddo-website" || !doc.tables) throw new Error("This isn't a SIRRADDO backup file");
  await ensureSchema();
  // Tables that are made the first time their feature is used: make them now, so their rows come back too.
  for (const m of ["profit", "downloads", "codes", "dataprotect", "followup", "support", "productreq", "accounts", "agents", "aimotion", "desk-care", "editor",
    "engine/feedback", "engine/index", "engine/inspiration", "engine/testset", "imagegen", "invoices", "pictures", "policies", "security", "uptime", "videojobs", "walog"]) { try { const mod = await import(`./${m}.mjs`); if (mod.ensureTables) await mod.ensureTables(); } catch {} }
  const report = {};
  for (const [t, rows] of Object.entries(doc.tables)) {
    if (!/^[a-z_][a-z0-9_]*$/.test(t) || (tables && !tables.includes(t))) continue;
    const cols = await q(`SELECT column_name, data_type, is_nullable, column_default FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1`, [t]);
    if (!cols.length) { report[t] = "skipped (table not in this database)"; continue; }
    const byName = Object.fromEntries(cols.map((c) => [c.column_name, c]));
    let added = 0;
    for (const row of rows) {
      const r = { ...row };
      if (byName.pass_hash && !r.pass_hash) { r.pass_hash = "restored$" + Date.now(); if (byName.must_change) r.must_change = true; }
      const names = Object.keys(r).filter((k) => byName[k]);
      const vals = names.map((k) => (/json/.test(byName[k].data_type) && r[k] !== null ? JSON.stringify(r[k]) : r[k]));
      const res = await q(`INSERT INTO "${t}" (${names.map((n) => `"${n}"`).join(", ")}) VALUES (${names.map((_, i) => `$${i + 1}`).join(", ")}) ON CONFLICT DO NOTHING RETURNING 1`, vals).catch((e) => { report[t + ":error"] = e.message.slice(0, 200); return []; });
      added += res.length;
    }
    // Numbering carries on after the restored rows.
    if (byName.id && /nextval/.test(String(byName.id.column_default || ""))) await q(`SELECT setval(pg_get_serial_sequence('"${t}"', 'id'), GREATEST(1, (SELECT COALESCE(MAX(id), 1) FROM "${t}")))`).catch(() => {});
    report[t] = added;
  }
  return report;
}
