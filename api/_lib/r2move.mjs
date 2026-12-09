// ☁️ Moving stored files from the VPS disk to Cloudflare R2 (Settings → Server health).
// 1) "Start using R2": new files go to R2 at once, and every file already on the disk is copied there in the
//    background (each copy is checked by its size). Links don't change: /files/… now reads from R2 (or the disk).
// 2) "Free the disk" (you approve, after the copy finished with no failures): the disk copies that R2 has with the
//    same size are deleted. Nothing is deleted before that.
import { getMeta, setMeta } from "./store.mjs";
import { storedFileStats, filesRoot, resetR2State } from "./platform.mjs";
import { r2Configured, r2Put, r2Head, r2Test, r2List } from "./r2.mjs";

const KEY = "r2_move";
export async function moveStatus() {
  let s = {}; try { s = JSON.parse((await getMeta([KEY, "files_r2"]))[KEY] || "{}") || {}; } catch { s = {}; }
  const on = (await getMeta(["files_r2"])).files_r2 === "on";
  return { configured: r2Configured(), onDisk: Boolean(filesRoot()), on, ...s };
}
const save = (s) => setMeta(KEY, JSON.stringify(s));
let running = null;

export async function startMove(by = "", { wait = false } = {}) {
  if (!filesRoot()) throw Object.assign(new Error("Files aren't on this server's disk, so there's nothing to move."), { status: 400 });
  if (!r2Configured()) throw Object.assign(new Error("Add the four R2 keys in Settings → Keys & connections first."), { status: 400 });
  const t = await r2Test();
  if (!t.ok) throw Object.assign(new Error(`R2 isn't working yet: ${t.note}`), { status: 400 });
  if (running) throw Object.assign(new Error("The move is already running."), { status: 409 });
  await setMeta("files_r2", "on"); resetR2State();
  const job = (running = copyAll(by).finally(() => { running = null; }));
  if (wait) await job;
  return moveStatus();
}
async function copyAll(by) {
  const fs = await import("node:fs/promises"), { join } = await import("node:path");
  const root = filesRoot(), files = (await storedFileStats("")) || [];
  const st = { status: "copying", by: String(by).slice(0, 60), started: new Date().toISOString(), total: files.length, done: 0, copied: 0, skipped: 0, failed: 0, bytes: 0, errors: [], freed: false };
  await save(st);
  for (const f of files) {
    try {
      const have = await r2Head(f.key);
      if (have && have.size === f.size) st.skipped++;
      else {
        const data = await fs.readFile(join(root, f.key));
        const type = (await fs.readFile(join(root, f.key) + ".type", "utf8").catch(() => "")).trim() || "application/octet-stream";
        await r2Put(f.key, data, type);
        const check = await r2Head(f.key);
        if (!check || check.size !== f.size) throw new Error("size didn't match after the copy");
        st.copied++; st.bytes += f.size;
      }
    } catch (e) { st.failed++; if (st.errors.length < 20) st.errors.push(`${f.key}: ${e.message}`.slice(0, 200)); }
    st.done++;
    if (st.done % 25 === 0) await save(st);
  }
  st.status = st.failed ? "done-with-failures" : "done"; st.finished = new Date().toISOString();
  await save(st);
  return st;
}

/** After a clean copy: delete the disk copies R2 has with the same size. */
export async function freeDisk() {
  const s = await moveStatus();
  if (!s.on || s.status !== "done") throw Object.assign(new Error(s.status === "done-with-failures" ? "Some files didn't copy: run the move again first." : "Finish the move to R2 first."), { status: 409 });
  const fs = await import("node:fs/promises"), { join } = await import("node:path");
  const root = filesRoot(), local = (await storedFileStats("")) || [];
  const inR2 = new Map((await r2List("")).map((x) => [x.key, x.size]));
  let n = 0, bytes = 0, kept = 0;
  for (const f of local) {
    if (inR2.get(f.key) !== f.size) { kept++; continue; }
    await fs.rm(join(root, f.key), { force: true }); await fs.rm(join(root, f.key) + ".type", { force: true });
    n++; bytes += f.size;
  }
  await save({ ...s, freed: true, freedAt: new Date().toISOString(), freedFiles: n, freedBytes: bytes, keptOnDisk: kept });
  return { deleted: n, bytes, kept };
}
/** For Server health: what R2 holds. */
export async function r2Usage() {
  if (!r2Configured()) return null;
  try { const all = await r2List(""); return { files: all.length, bytes: all.reduce((t, x) => t + x.size, 0) }; } catch (e) { return { error: e.message }; }
}
export const moveRunning = () => Boolean(running);
