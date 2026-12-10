// ✏️ Words corrected in the design studio are saved to the order (headline, smaller lines, badge) and read back.
import { test } from "node:test";
import assert from "node:assert/strict";
import { setOrderInfo } from "../api/_lib/graphics.mjs";

test("studio words: headline, smaller text and badge saved as order lines; replaced, not duplicated; removed when empty", () => {
  let d = "ORDER\nBusiness name: Kassy\n\nWords:\nDelicious Cakes &";
  d = setOrderInfo(d, { "Headline on design": "Delicious Cakes & drinks", "Smaller text on design": "Small Chops / Order today", "Badge on design": "" });
  assert.match(d, /^Headline on design: Delicious Cakes & drinks$/m); assert.match(d, /^Smaller text on design: Small Chops \/ Order today$/m); assert.doesNotMatch(d, /Badge on design/);
  assert.match(d, /Words:\nDelicious Cakes &$/, "the customer's own words are kept as sent");
  d = setOrderInfo(d, { "Headline on design": "Fresh cakes daily", "Badge on design": "10% OFF" });
  assert.equal(d.match(/Headline on design/g).length, 1); assert.match(d, /Headline on design: Fresh cakes daily/); assert.match(d, /Badge on design: 10% OFF/);
  d = setOrderInfo(d, { "Headline on design": "" }); assert.doesNotMatch(d, /Headline on design/);
});

test("headline ideas: the AI sees the cut-off headline first and is told to finish it", async () => {
  const { startHarness } = await import("./harness.mjs");
  const h = await startHarness();
  try {
    const r = await h.action({ action: "headline_ideas", brief: { business: "Kassy treat & more", what: "cakes, small chops, drinks", words: "Headline so far: Delicious Cakes &\nOther lines: Small Chops\n" + "x".repeat(900) } });
    assert.equal(r.status, 200, r.text); assert.equal(r.json.ideas[0].headline, "Delicious Cakes & Drinks");
    assert.match(globalThis.__LAST_IDEAS__, /Headline so far: Delicious Cakes &/); assert.match(globalThis.__LAST_IDEAS__, /cut off or unfinished/);
  } finally { await h.close(); }
});

test("the admin assistant knows phases 15–16 and teaches with filled-in examples (no Netlify keys advice)", async () => {
  const { startHarness } = await import("./harness.mjs");
  const h = await startHarness();
  try {
    const { assistantSystem } = await import("../api/_lib/assistant.mjs");
    const s = await assistantSystem(null, { role: "owner" });
    for (const k of ["DESIGN ENGINE + BRAND KITS", "ANIMATION FOR ANY DESIGN", "Animate a flat picture", "AI motion", "SERVER HEALTH + STORAGE", "FILL-IN EXAMPLES", "HOW TO TEACH", "08000000000"]) assert.ok(s.includes(k), k);
    assert.doesNotMatch(s, /straight into Netlify/);
  } finally { await h.close(); }
});
