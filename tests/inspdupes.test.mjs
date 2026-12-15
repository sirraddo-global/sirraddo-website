// 🧹 Inspiration library: the same picture twice isn't added again, and old duplicates can be removed in one tap.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { startHarness } from "./harness.mjs";
let h;
before(async () => { h = await startHarness(); });
after(async () => { await h?.close(); });

test("duplicates: blocked on upload, counted, and removed keeping the first", async () => {
  const pic = "data:image/webp;base64," + readFileSync(new URL("../assets/samples-photos/cake.webp", import.meta.url)).toString("base64");
  const a = await h.action({ action: "insp_add", image: pic, source: "upload" });
  assert.equal(a.status, 200, a.text); assert.ok(!a.json.item.duplicate);
  const b = await h.action({ action: "insp_add", image: pic, source: "upload" });
  assert.equal(b.json.item.duplicate, true); assert.equal(b.json.item.id, a.json.item.id);
  assert.equal(b.json.items.length, 1);
  // Old duplicates from before the check: two copies already saved.
  await h.sql(`INSERT INTO inspirations (title, image_hash, fp, status, source) SELECT 'copy', image_hash, fp, status, source FROM inspirations WHERE id = ${a.json.item.id}`);
  await h.sql(`INSERT INTO inspirations (title, image_hash, fp, status, source) SELECT 'copy 2', image_hash, fp, status, source FROM inspirations WHERE id = ${a.json.item.id}`);
  const l = await h.action({ action: "insp_list" }); assert.equal(l.json.dupes, 2);
  const d = await h.action({ action: "insp_dedupe" }); assert.equal(d.json.removed, 2); assert.equal(d.json.dupes, 0);
  assert.deepEqual(d.json.items.map((x) => x.id), [a.json.item.id], "the first one is kept");
});
