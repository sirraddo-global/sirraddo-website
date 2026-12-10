// 🖌 Phase 16 (g): the AI suggests the parts of a flat picture to animate; boxes are made safe.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startHarness } from "./harness.mjs";
import { cleanParts } from "../api/_lib/motionparts.mjs";
let h;
before(async () => { h = await startHarness(); });
after(async () => { await h.close(); });
const IMG = "data:image/jpeg;base64," + Buffer.from("fake-jpeg-bytes").toString("base64");

test("suggest parts: known types only, boxes kept inside the picture, tiny ones dropped; counted against the daily AI limit", async () => {
  globalThis.__PARTS_CALLS__ = 0;
  const r = await h.action({ action: "motion_suggest_parts", image: IMG });
  assert.equal(r.status, 200, r.text); assert.equal(globalThis.__PARTS_CALLS__, 1);
  assert.deepEqual(r.json.parts.map((p) => p.type), ["headline", "photo", "phone", "badge"]);
  assert.deepEqual(r.json.parts[3].box, [70, 70, 30, 30], "clipped to the picture");
  assert.match(r.json.note, /easy/); assert.equal(r.json.usage.used, 1);
  const bad = await h.action({ action: "motion_suggest_parts", image: "not a picture" });
  assert.equal(bad.json.ok, false); assert.match(bad.json.note, /Send a picture/);
  assert.deepEqual(cleanParts([{ type: "rm -rf", box: [5, 5, 20, 20] }, { type: "logo", box: ["a", 1, 2, 3] }, { type: "logo", box: [-10, -10, 30, 30] }]).map((p) => [p.type, p.box]), [["shape", [5, 5, 20, 20]], ["logo", [0, 0, 30, 30]]]);
});
