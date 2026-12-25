// 🎨 Colours measured by rule (a cold food flyer is never shown, and the check always flags one), and 🎬 animation
// that moves the way the flyer's look and purpose call for, with one-tap fixes.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { startHarness } from "./harness.mjs";
import { colourFit, isCold } from "../api/_lib/engine/purpose.mjs";
import { buildPool } from "../api/_lib/engine/index.mjs";
const M = createRequire(import.meta.url)("../assets/motion.js");

let h;
before(async () => { h = await startHarness(); });
after(async () => { await h.close(); });
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const food = { business: "Kassy Treats & More", words: "Delicious treats and meals for you!\nCake · Meat pie · Parfait · Zobo · Tigernut\nOrder now on WhatsApp\n0810 838 3146" };

test("colour fit: cold blue/teal is wrong for food; warm and green are fine; a party isn't all grey", () => {
  assert.ok(isCold("#0EA5E9") && isCold("#0F766E") && isCold("#F0FDFA"), "sky, teal and a teal-tinted background are cold");
  assert.ok(!isCold("#111827") && !isCold("#FFFFFF") && !isCold("#2E7D32"), "near-black, white and green aren't");
  assert.equal(colourFit({ dark: "#111827", accent: "#0EA5E9", light: "#FFFFFF" }, food).fit, false);
  assert.equal(colourFit({ dark: "#0F766E", accent: "#FDE68A", light: "#F0FDFA" }, food).fit, false);
  assert.equal(colourFit({ dark: "#6B3E26", accent: "#F4A261", light: "#FBF5EC" }, food).fit, true);
  assert.equal(colourFit({ dark: "#111827", accent: "#0EA5E9", light: "#FFFFFF" }, { words: "Clinic open Saturdays" }).fit, true, "blue suits a clinic");
  assert.equal(colourFit({ dark: "#374151", accent: "#9CA3AF" }, { words: "Ada's birthday party" }).fit, false);
  assert.ok(colourFit({ dark: "#0F766E", accent: "#FDE68A" }, food).suggest.main, "a palette that suits comes with it");
});

test("the engine never shows a food flyer in cold colours", async () => {
  for (const attempt of [0, 1, 2]) {
    const p = await buildPool(food, { category: "flyer", size: "post", count: 8, attempt });
    for (const c of p.candidates) assert.equal(colourFit(c.pal, food).fit, true, `${c.lookName} ${JSON.stringify(c.pal)}`);
  }
});

test("the AI check flags colours that don't suit even when the AI calls them fine, and caps the score", async () => {
  const prev = globalThis.fetch;
  globalThis.fetch = async (u, o) => {
    if (String(u).includes("generativelanguage") && String(o?.body || "").includes("quality checker")) {
      const reply = JSON.stringify({ verdict: "ready", summary: "Looks great.", score: 100, colours: { fit: true }, corrected: { business: "", words: "" }, issues: [], directions: [] });
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: reply }] }, finishReason: "STOP" }] }), { status: 200 });
    }
    return prev(u, o);
  };
  try {
    const id = (await h.action({ action: "create", name: "Kassy", contact: "08000000000", interest: "Flyer design", details: "ORDER: Flyer design\nMenu for my food business" })).json.id;
    const cold = await h.action({ action: "review_work", id, kind: "design", images: [PNG], fields: { ...food, what: "food", pal: { dark: "#111827", accent: "#0EA5E9", light: "#FFFFFF" } } });
    assert.equal(cold.status, 200, cold.text);
    assert.equal(cold.json.colours.fit, false); assert.ok(cold.json.score <= 80, "score " + cold.json.score);
    assert.equal(cold.json.verdict, "fix first"); assert.ok(cold.json.actions.includes("colours"));
    assert.ok(cold.json.colours.suggest && cold.json.colours.suggest.main, "warm colours suggested for ✨ Fix everything");
    // An older kept design: worked out from its look and palette number (Clean minimal, palette 0 = sky blue).
    const old = await h.action({ action: "review_work", id, kind: "design", images: [PNG], fields: { ...food, what: "food", look: "minimal", palette: "0" } });
    assert.equal(old.json.colours.fit, false);
    const warm = await h.action({ action: "review_work", id, kind: "design", images: [PNG], fields: { ...food, what: "food", pal: { dark: "#6B3E26", accent: "#F4A261", light: "#FBF5EC" } } });
    assert.equal(warm.json.colours.fit, true); assert.equal(warm.json.score, 100);
    const brand = await h.action({ action: "review_work", id, kind: "design", images: [PNG], fields: { ...food, what: "food", colours: "#0EA5E9", pal: { dark: "#111827", accent: "#0EA5E9" } } });
    assert.equal(brand.json.score, 100, "the customer's own brand colours are left alone");
  } finally { globalThis.fetch = prev; }
});

const els = [{ i: 0, type: "background", kind: "background", box: { x: 0, y: 0, w: 100, h: 100 } }, { i: 1, type: "photo", kind: "food", label: "jollof rice", box: { x: 0, y: 0, w: 50, h: 50 } },
  { i: 2, type: "headline", kind: "headline", label: "Delicious treats", box: { x: 0, y: 60, w: 90, h: 10 } }, { i: 3, type: "protected", kind: "phone", label: "0810 838 3146", box: { x: 0, y: 90, w: 50, h: 5 } }];

test("animation style: suits the look and purpose; Fix everything makes it suit", () => {
  assert.equal(M.styleFor("cake zobo", "Classic & elegant").key, "calm");
  assert.equal(M.styleFor("50% off sale", "Warm food & bakery").key, "lively");
  assert.equal(M.styleFor("In loving memory of", "Classic & elegant").key, "solemn");
  assert.ok(M.styleFor("Ada's birthday", "").overlays.includes("confetti"));
  const st = M.styleFor("Kassy treats cake zobo meat pie", "Classic & elegant");
  const plan = M.makePlan(els, { length: 8, overlay: "confetti", movement: 1.5 }); plan.parts[2].enter = "pop"; plan.parts[1].loop = "none";
  const issues = M.styleIssues(els, plan, st);
  assert.ok(issues.some((x) => /Confetti/.test(x.problem) && x.level === "fix")); assert.ok(issues.some((x) => /Too much movement/.test(x.problem)));
  const f = M.styleFix(els, plan, st);
  assert.equal(f.plan.overlay, "none"); assert.ok(f.plan.movement <= 0.9); assert.equal(f.plan.parts[2].enter, "reveal"); assert.equal(f.plan.parts[1].loop, "steam", "hot food gets steam");
  assert.equal(f.plan.parts[3].loop, "none", "the phone still never moves");
  assert.equal(M.styleIssues(els, f.plan, st).length, 0);
  const first = M.suggestPlans(els, "Kassy treats food cake zobo", null, 3, "Classic & elegant")[0];
  assert.ok(first.movement <= 0.9 && first.overlay === "none", "Animate for me's first pick already suits the look");
  assert.match(first.why, /calm and elegant/);
});

test("animation check: style verdict, score out of 100 and the exact changes for one tap", async () => {
  const prev = globalThis.fetch;
  globalThis.fetch = async (u, o) => {
    if (String(u).includes("generativelanguage") && String(o?.body || "").includes("ANIMATION CHECK")) {
      assert.match(String(o.body), /calm and elegant/);
      const reply = JSON.stringify({ score: 95, summary: "Too bouncy for the look.", style: { fit: false, why: "Pops look cheap on an elegant flyer." }, issues: [{ level: "check", where: "Headline", problem: "Pops in", prompt: "Make the headline fade in" }], changes: [{ part: "#2", enter: "fade" }], movement: 0.7 });
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: reply }] }, finishReason: "STOP" }] }), { status: 200 });
    }
    return prev(u, o);
  };
  try {
    const r = await h.action({ action: "motion_check", frames: [PNG], summary: "x", rules: [], brief: "Kassy treats cake", look: "Classic & elegant" });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.style.fit, false); assert.ok(r.json.score <= 80, "doesn't suit → 80 at most");
    assert.equal(r.json.changes[0].enter, "fade"); assert.equal(r.json.movement, 0.7);
    const plan = M.makePlan(els, { length: 8 });
    const a = M.applyChanges(els, plan, r.json);
    assert.equal(a.plan.parts[2].enter, "fade"); assert.equal(a.plan.movement, 0.7);
  } finally { globalThis.fetch = prev; }
  const none = await h.action({ action: "motion_check", frames: [], summary: "x", rules: [{ level: "fix", where: "Whole design", problem: "Confetti doesn't suit", style: true }], brief: "cake", look: "Classic & elegant" });
  assert.equal(none.json.source, "rules"); assert.equal(none.json.style.fit, false); assert.ok(none.json.score <= 85);
});
