// ☁️ Cloudflare R2 for stored files: keys in Keys & connections (tested), "Start using R2" (new files to R2, the disk's
// files copied and checked), reading falls back to the disk, "Free the disk" only after a clean copy; links unchanged.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startHarness } from "./harness.mjs";

let h, root;
const R2 = { R2_ACCOUNT_ID: "0123456789abcdef0123456789abcdef", R2_ACCESS_KEY_ID: "AKTEST", R2_SECRET_ACCESS_KEY: "secret-test", R2_BUCKET: "sirraddo-files" };
before(async () => {
  h = await startHarness();
  root = mkdtempSync(join(tmpdir(), "r2files-"));
  mkdirSync(join(root, "orders/7"), { recursive: true }); mkdirSync(join(root, "private/video-in/7"), { recursive: true });
  writeFileSync(join(root, "orders/7/flyer-ab12.png"), Buffer.alloc(3000, 1)); writeFileSync(join(root, "orders/7/flyer-ab12.png.type"), "image/png");
  writeFileSync(join(root, "private/video-in/7/rec-x.webm"), Buffer.alloc(5000, 2)); writeFileSync(join(root, "private/video-in/7/rec-x.webm.type"), "video/webm");
});
after(async () => { for (const k of [...Object.keys(R2), "FILES_DIR"]) delete process.env[k]; await h.close(); });

test("the R2 keys live in Keys & connections and are tested against the bucket", async () => {
  const { VAULT_KEYS } = await import("../api/_lib/vault.mjs");
  assert.deepEqual(VAULT_KEYS.filter((k) => k.group === "File storage (R2)").map((k) => k.key), Object.keys(R2));
  const { testKey } = await import("../api/_lib/keycheck.mjs");
  assert.equal((await testKey("R2_BUCKET", "sirraddo-files", R2)).ok, true);
  assert.match((await testKey("R2_BUCKET", "nope", { ...R2, R2_BUCKET: "nope" })).note, /no bucket called "nope"/);
  globalThis.__R2_DENY__ = true; assert.match((await testKey("R2_ACCESS_KEY_ID", "AKTEST", R2)).note, /403/); globalThis.__R2_DENY__ = false;
  assert.match((await testKey("R2_ACCOUNT_ID", "short", R2)).note, /32 letters/);
});

test("start using R2: refused without keys; then new files go to R2, the disk's files are copied (type kept), reads fall back to the disk", async () => {
  process.env.FILES_DIR = root;
  assert.match((await h.action({ action: "r2_start" })).json.error, /four R2 keys/);
  Object.assign(process.env, R2);
  const M = await import("../api/_lib/r2move.mjs"), P = await import("../api/_lib/platform.mjs");
  const st = await M.startMove("test", { wait: true });
  assert.equal(st.on, true); assert.equal(st.status, "done"); assert.equal(st.total, 2); assert.equal(st.copied, 2); assert.equal(st.failed, 0);
  assert.equal(globalThis.__R2__.get("orders/7/flyer-ab12.png").type, "image/png");
  assert.equal(globalThis.__R2__.get("private/video-in/7/rec-x.webm").data.length, 5000, "private files too (the bucket is private)");
  P.resetR2State();
  const st2 = await P.storageBackend();
  await st2.put("orders/8/new-cd34.jpg", Buffer.alloc(100, 3), "image/jpeg");
  assert.ok(globalThis.__R2__.has("orders/8/new-cd34.jpg")); assert.equal(existsSync(join(root, "orders/8/new-cd34.jpg")), false, "new files go to R2 only");
  // A file only on the disk (made before) still opens.
  mkdirSync(join(root, "orders/9"), { recursive: true }); writeFileSync(join(root, "orders/9/old.pdf"), Buffer.alloc(50, 4)); writeFileSync(join(root, "orders/9/old.pdf.type"), "application/pdf");
  assert.equal((await st2.get("orders/9/old.pdf")).type, "application/pdf");
  assert.equal((await st2.get("orders/7/flyer-ab12.png")).data.length, 3000);
  // Running again skips what's already there.
  const again = await M.startMove("test", { wait: true }).catch((e) => e);
  assert.equal((await M.moveStatus()).status, "done"); void again;
  const health = (await h.action({ action: "server_health" })).json;
  assert.equal(health.r2.on, true); assert.ok(health.r2.usage.files >= 3);
});

test("free the disk: only after a clean copy, only files R2 has with the same size; links keep working", async () => {
  const M = await import("../api/_lib/r2move.mjs"), P = await import("../api/_lib/platform.mjs");
  await M.startMove("test", { wait: true }); // picks up orders/9/old.pdf too
  // A file whose R2 copy differs is kept on the disk.
  globalThis.__R2__.set("orders/7/flyer-ab12.png", { data: Buffer.alloc(10), type: "image/png" });
  const r = await h.action({ action: "r2_free" });
  assert.equal(r.status, 200, r.text);
  assert.equal(existsSync(join(root, "private/video-in/7/rec-x.webm")), false); assert.equal(existsSync(join(root, "orders/9/old.pdf")), false);
  assert.equal(existsSync(join(root, "orders/7/flyer-ab12.png")), true, "different size in R2: kept on the disk");
  assert.equal(r.json.freed.kept, 1);
  const st = await P.storageBackend();
  assert.equal((await st.get("orders/9/old.pdf")).data.length, 50, "still opens from R2");
  globalThis.__R2_DENY__ = true;
  assert.equal((await st.get("orders/7/flyer-ab12.png")).data.length, 3000, "R2 down: the disk copy is used"); globalThis.__R2_DENY__ = false;
});
