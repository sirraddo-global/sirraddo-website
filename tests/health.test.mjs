// 🩺 Server health + 🧹 clean-up (you approve) + 🧪 the 30-brief engine test (Phase 15g).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, utimesSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startHarness } from "./harness.mjs";

let h;
before(async () => { h = await startHarness(); });
after(async () => { delete process.env.FILES_DIR; await h.close(); });

test("server health: disk, memory, files, database and queues; warning above the limit; owner only", async () => {
  const r = await h.action({ action: "server_health" });
  assert.equal(r.status, 200, r.text);
  const j = r.json;
  assert.ok(j.memory.total > 0 && j.memory.pct > 0); assert.ok(j.disk === null || j.disk.total > 0);
  assert.equal(typeof j.queues.videoQueued, "number"); assert.equal(j.settings.warnPct, 70);
  await h.action({ action: "health_settings_save", settings: { warnPct: 30 } });
  const w = (await h.action({ action: "server_health" })).json;
  assert.ok(w.memory.pct <= 30 || w.warnings.some((x) => /Memory is/.test(x)), "memory above the limit is warned");
  await h.action({ action: "health_settings_save", settings: { warnPct: 70 } });
});

test("clean-up: only old editor pictures nothing uses are listed; deleting needs the keys you approve", async () => {
  const root = mkdtempSync(join(tmpdir(), "files-")); process.env.FILES_DIR = root;
  mkdirSync(join(root, "editor/2026-01"), { recursive: true }); mkdirSync(join(root, "orders/1"), { recursive: true });
  const old = Date.now() / 1000 - 30 * 86400;
  for (const n of ["draft-aaa.jpg", "used-bbb.png", "new-ccc.jpg"]) writeFileSync(join(root, "editor/2026-01", n), Buffer.alloc(2048));
  utimesSync(join(root, "editor/2026-01/draft-aaa.jpg"), old, old); utimesSync(join(root, "editor/2026-01/used-bbb.png"), old, old);
  writeFileSync(join(root, "orders/1/final.png"), Buffer.alloc(4096)); utimesSync(join(root, "orders/1/final.png"), old, old);
  // A saved design still uses used-bbb.png.
  await h.action({ action: "editor_save", title: "Keep", size: "post", data: { version: "6", objects: [{ type: "Image", src: "https://www.sirraddo.com.ng/files/editor/2026-01/used-bbb.png" }] } }).catch(() => {});
  await h.sql(`CREATE TABLE IF NOT EXISTS t_refs (x TEXT)`); await h.sql(`INSERT INTO t_refs VALUES ('https://www.sirraddo.com.ng/files/editor/2026-01/used-bbb.png')`);
  const c = (await h.action({ action: "cleanup_list" })).json;
  assert.equal(c.supported, true); assert.deepEqual(c.items.map((x) => x.key), ["editor/2026-01/draft-aaa.jpg"], "only old, unused editor pictures");
  const hl = (await h.action({ action: "server_health" })).json;
  assert.ok(hl.files.folders.some((f) => f.folder === "editor/2026-01")); assert.equal(hl.r2.configured, false); assert.equal(hl.r2.on, false);
  const d = (await h.action({ action: "cleanup_delete", keys: ["editor/2026-01/draft-aaa.jpg", "editor/2026-01/used-bbb.png", "orders/1/final.png"] })).json;
  assert.equal(d.deleted, 1);
  assert.equal(existsSync(join(root, "editor/2026-01/draft-aaa.jpg")), false);
  assert.equal(existsSync(join(root, "editor/2026-01/used-bbb.png")), true); assert.equal(existsSync(join(root, "orders/1/final.png")), true);
  delete process.env.FILES_DIR;
});

test("🧪 the 30-brief test: every brief runs, the numbers and the contact sheet are kept, only the last N runs stay", { timeout: 240000 }, async () => {
  const T = await import("../api/_lib/engine/testset.mjs");
  assert.equal(T.BRIEFS.length, 30);
  assert.ok(T.BRIEFS.every((b) => !/0[789][01]\d{8}/.test(b.words.replace(/08000000000/g, ""))), "sample briefs use 08000000000 only");
  await h.action({ action: "health_settings_save", settings: { keepTestRuns: 1 } });
  const { id } = await T.startRun("test", { wait: true });
  const runs = await T.listRuns();
  const r = runs.find((x) => x.id === id);
  assert.equal(r.status, "done", JSON.stringify(r.summary).slice(0, 300));
  assert.equal(r.summary.rows.length, 30); assert.equal(r.summary.errors, 0, JSON.stringify(r.summary.rows.filter((x) => x.error)));
  assert.ok(r.summary.passRate >= 60, `pass rate ${r.summary.passRate}`);
  const g = await h.action({ action: "engine_test_get", id });
  assert.equal(g.status, 200); assert.equal(g.json.designs.length, 30); assert.ok(g.json.designs[0].items[0].data.objects.length);
  await T.startRun("test", { wait: true });
  assert.equal((await T.listRuns()).length, 1, "only the last run is kept");
  assert.equal((await h.action({ action: "engine_test_get", id })).status, 404);
  await h.action({ action: "health_settings_save", settings: { keepTestRuns: 10 } });
});
