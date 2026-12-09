// 👍 Feedback (Phase 15g): Good / Poor with a reason, customer choices, look ranking, ⭐ Recommended nudge, monthly report.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startHarness } from "./harness.mjs";
import { lookRanking, monthlyReport, recordChoices } from "../api/_lib/engine/feedback.mjs";

let h;
before(async () => { h = await startHarness(); });
after(async () => { await h.close(); });

test("Good / Poor: poor needs a reason; designers (build) can rate", async () => {
  assert.equal((await h.action({ action: "engine_rate", look: "bold", rating: "poor" })).status, 400);
  assert.equal((await h.action({ action: "engine_rate", look: "bold", rating: "meh" })).status, 400);
  assert.equal((await h.action({ action: "engine_rate", look: "bold", rating: "poor", reason: "crowded", category: "post", structure: "x" })).status, 200);
  for (let i = 0; i < 3; i++) assert.equal((await h.action({ action: "engine_rate", look: "classic", rating: "good", category: "post" })).status, 200);
  const { permFor } = await import("../api/_lib/staff.mjs");
  for (const a of ["engine_rate", "engine_pool", "editor_check", "editor_ai_check"]) assert.equal(permFor(a), "build", a);
});

test("customer choices count (+2 chosen, −0.5 passed); ranking orders the looks; the monthly report sums it up", async () => {
  await recordChoices({ id: 1 }, [{ i: 0, part: "Logo", brand: { look: "luxury" } }, { i: 1, part: "Logo", brand: { look: "bold" } }, { i: 2, part: "Logo" }], { Logo: { i: 0 } });
  const rank = await lookRanking(90);
  const by = Object.fromEntries(rank.map((x) => [x.look, x]));
  assert.equal(by.classic.score, 3); assert.equal(by.luxury.score, 2); assert.equal(by.bold.score, -1.5);
  assert.equal(rank[0].look, "classic"); assert.equal(rank.at(-1).look, "bold");
  const m = await monthlyReport();
  assert.equal(m.good, 3); assert.equal(m.poor, 1); assert.equal(m.customerChoices, 1); assert.equal(m.passedOver, 1);
  assert.deepEqual(m.poorReasons, { "Too crowded": 1 }); assert.deepEqual(m.chosenByPart, { Logo: 1 });
  assert.equal(m.bestLooks[0].look, "classic"); assert.equal(m.weakLooks[0].look, "bold");
  const api = await h.action({ action: "engine_monthly" });
  assert.equal(api.status, 200, api.text); assert.equal(api.json.report.good, 3); assert.ok(api.json.ranking.length >= 3);
});

test("⭐ Recommended takes the feedback into account", async () => {
  const r = await h.action({ action: "engine_pool", category: "post", size: "post", count: 8, brief: { business: "Kassy", what: "bakery", words: "Cake sale\nCall 08000000000" } });
  const c = r.json.candidates;
  const bold = c.find((x) => x.look === "bold"), classic = c.find((x) => x.look === "classic");
  if (bold && classic && bold.checks.passed === classic.checks.passed && bold.checks.shouldFails === classic.checks.shouldFails && bold.lookStatus === classic.lookStatus) assert.ok(classic.score > bold.score);
  assert.ok(c.every((x) => typeof x.score === "number"));
});
