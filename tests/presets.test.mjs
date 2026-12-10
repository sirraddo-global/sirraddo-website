// 🎞 Phase 16 (f): animation presets are editable in admin (owner), defaults kept in code.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startHarness } from "./harness.mjs";
let h;
before(async () => { h = await startHarness(); });
after(async () => { await h.close(); });

test("presets: listed with the library, edited, turned off, added, reset", async () => {
  let j = (await h.action({ action: "anim_lib" })).json;
  assert.ok(j.presets.length >= 10); const bday = j.presets.find((p) => p.key === "birthday"); assert.equal(bday.overlay, "confetti"); assert.equal(bday.changed, false);
  const edited = j.presets.map((p) => (p.key === "birthday" ? { ...p, overlay: "balloons", words: p.words + ",naming" } : p.key === "sale" ? { ...p, off: true } : p));
  edited.push({ key: "mine-1", label: "Gym opening", words: "gym,fitness,workout", overlay: "flash", movement: 1.5, length: 6, pick: { headline: { enter: "drop" } } });
  j = (await h.action({ action: "anim_presets_save", presets: edited })).json;
  const b2 = j.presets.find((p) => p.key === "birthday"); assert.equal(b2.overlay, "balloons"); assert.equal(b2.changed, true); assert.match(b2.words, /naming/);
  assert.equal(j.presets.find((p) => p.key === "sale").off, true);
  const mine = j.presets.find((p) => p.key === "mine-1"); assert.equal(mine.builtIn, false); assert.deepEqual(mine.pick, { headline: { enter: "drop" } });
  assert.equal(JSON.parse((await h.sql(`SELECT value FROM settings WHERE key = '_motion_presets'`))[0].value).length, 3, "only changes are stored");
  j = (await h.action({ action: "anim_presets_save", presets: j.presets.map((p) => (p.key === "birthday" ? { ...p, reset: true } : p)) })).json;
  assert.equal(j.presets.find((p) => p.key === "birthday").overlay, "confetti", "back to the default");
});
