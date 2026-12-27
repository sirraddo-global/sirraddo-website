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

test("sets of 6: 6 different styles (a repeated look gets other colours), and old saved settings of 8 become 6", async () => {
  const p = await buildPool(food, { category: "flyer", size: "post", count: 6 });
  assert.equal(p.candidates.length, 6);
  const combos = new Set(p.candidates.map((c) => c.look + "|" + c.palette));
  assert.equal(combos.size, 6, [...combos].join(", "));
  assert.match(p.purpose.best, /food \/ menu flyer works best fully designed/i);
  const logo = await buildPool(food, { category: "logo", size: "logo", count: 6 });
  assert.match(logo.purpose.best, /simple/);
  const { setMeta } = await import("../api/_lib/store.mjs");
  await setMeta("engine_settings", JSON.stringify({ poolDefault: 8, moreCount: 8 }));
  const { engineSettings } = await import("../api/_lib/engine/looks.mjs");
  const s = await engineSettings();
  assert.equal(s.poolDefault, 6); assert.equal(s.moreCount, 6);
});

test("whole-set check: every design scored, the standard judged, and what to make more of (colours that suit)", async () => {
  const IMG = "data:image/jpeg;base64," + Buffer.from("tiny").toString("base64");
  globalThis.__CMP_REPLY__ = { scores: [{ n: 1, score: 82, note: "cold colours" }, { n: 2, score: 78 }, { n: 3, score: 85 }, { n: 4, score: 70 }], best: [{ n: 3, why: "Clear" }],
    standard: true, more: { describe: "Fully designed menu, big food photos, warm colours.", fill: true, airy: true, photo: true, colours: { main: "#0F766E", accent: "#0EA5E9" } } };
  try {
    const r = await h.action({ action: "engine_ai_compare", category: "menu", images: [IMG, IMG, IMG, IMG], brief: { business: food.business, what: "food", words: food.words } });
    assert.equal(r.status, 200, r.text);
    assert.match(globalThis.__LAST_CMP_PROMPT__, /What fits best for this kind of work/);
    assert.equal(r.json.scores.length, 4); assert.equal(r.json.top, 85);
    assert.equal(r.json.standard, false, "the scores decide: 85 isn't the standard even if the AI says so");
    assert.equal(r.json.more.fill, true); assert.equal(r.json.more.airy, false, "can't be both fuller and airier");
    assert.equal(colourFit({ dark: r.json.more.colours.main, accent: r.json.more.colours.accent }, food).fit, true, "cold colours it suggested are replaced");
    assert.match(r.json.more.describe, /warm colours/);
  } finally { delete globalThis.__CMP_REPLY__; }
});

test("animation: the headline must come first; the fix brings it to 0.2 s and moves early photos after it", () => {
  const e2 = [els[0], els[1], { i: 5, type: "photo", kind: "food", label: "zobo", box: { x: 50, y: 0, w: 50, h: 50 } }, els[2], els[3]];
  const plan = M.makePlan(e2, { length: 7 }); plan.parts[1].start = 0; plan.parts[5].start = 0.3; plan.parts[2].start = 2.3;
  const st = M.styleFor("cake zobo", "Classic & elegant");
  assert.ok(M.styleIssues(e2, plan, st).some((x) => /headline comes in at 2.3/.test(x.problem) && x.level === "fix"));
  const f = M.styleFix(e2, plan, st);
  assert.equal(f.plan.parts[2].start, 0.2); assert.ok(f.plan.parts[1].start >= 0.6 && f.plan.parts[5].start > f.plan.parts[1].start);
  assert.equal(M.styleIssues(e2, f.plan, st).length, 0);
});

test("a long list as the first line becomes a short headline, with nothing lost", async () => {
  const { readContent } = await import("../api/_lib/engine/content.mjs");
  const c = readContent({ business: "KASSYtreats&more", words: "Contact us for Cake, Meat Pie, Parfait, Zobo, Tigernut, Burger, Shawarma, Money Bouquet, and Snacks\nOrder now\n08108383146" });
  assert.equal(c.headline, "Cake · Meat Pie · Parfait · Zobo");
  assert.ok([c.sub, ...c.details].join(" ").includes("Tigernut · Burger · Shawarma · Money Bouquet · Snacks"));
  assert.equal(readContent({ words: "Delicious treats and meals for you, made fresh every morning in Ibadan town" }).headline.length > 60, true, "a long sentence that isn't a list stays as typed");
});

test("animation: phone too late gets a one-tap fix; 'at 1 second' is when it comes in, not the video length", () => {
  const e3 = [els[0], els[2], els[3]];
  const plan = M.makePlan(e3, { length: 7 }); plan.parts[3].start = 5;
  const st = M.styleFor("cake", "Warm food & bakery");
  assert.ok(M.styleIssues(e3, plan, st).some((x) => /too late to read/.test(x.problem)));
  const f = M.styleFix(e3, plan, st);
  assert.ok(f.plan.parts[3].start + f.plan.parts[3].dur <= f.plan.length - 3);
  const c = M.chat("Make the phone number appear earlier at 1.0 seconds", e3, plan);
  assert.equal(c.plan.length, 7, "length unchanged"); assert.equal(c.plan.parts[3].start, 1);
});

test("animation: pattern shapes coming in one by one are fixed to fade in together; the chat understands 'together'", () => {
  const e4 = [els[0], els[2]]; for (let k = 8; k <= 13; k++) e4.push({ i: k, type: "shape", kind: "shape", label: "Pattern", box: { x: 80, y: k, w: 2, h: 2 } });
  const plan = M.makePlan(e4, { length: 7 }); for (let k = 8; k <= 13; k++) plan.parts[k].start = 0.3 + (k - 8) * 0.2;
  const st = M.styleFor("cake", "Warm food & bakery");
  assert.ok(M.styleIssues(e4, plan, st).some((x) => /one by one/.test(x.problem)));
  const f = M.styleFix(e4, plan, st);
  assert.equal(new Set([8, 9, 10, 11, 12, 13].map((k) => f.plan.parts[k].start)).size, 1);
  assert.equal(M.styleIssues(e4, f.plan, st).length, 0);
  const c = M.chat("Group the pattern dots and make them fade in together", e4, plan);
  assert.equal(new Set([8, 9, 10, 11, 12, 13].map((k) => c.plan.parts[k].start)).size, 1);
});

test("animation check: nitpicks against measured facts are dropped (headline already first, phone already still)", async () => {
  const prev = globalThis.fetch; let seen = "";
  globalThis.fetch = async (u, o) => {
    if (String(u).includes("generativelanguage") && String(o?.body || "").includes("ANIMATION CHECK")) {
      seen = String(o.body);
      const reply = JSON.stringify({ score: 85, summary: "Good, but the headline should enter earlier.", style: { fit: true, why: "Suits" }, issues: [{ level: "fix", where: "#11 headline", problem: "Headline enters at 0.2s but should lead within the first second.", prompt: "Make the headline enter at 0.1s" }, { level: "check", where: "Phone", problem: "Phone numbers should remain static for clarity.", prompt: "Keep the phone static" }], changes: [] });
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: reply }] }, finishReason: "STOP" }] }), { status: 200 });
    }
    return prev(u, o);
  };
  try {
    const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
    const r = await h.action({ action: "motion_check", frames: [PNG], summary: "x", rules: [], brief: "cake", look: "Warm food & bakery", facts: { headline: 0.2, protectedStill: true } });
    assert.equal(r.status, 200, r.text);
    assert.match(seen, /MEASURED FACTS/);
    assert.equal(r.json.issues.length, 0); assert.ok(r.json.score >= 95, "score " + r.json.score);
  } finally { globalThis.fetch = prev; }
});

test("📱 social handles get their platform icon, styled with the icon font; a bare @handle is flagged", async () => {
  const C = await import("../api/_lib/engine/content.mjs");
  const r = C.readContent({ words: "Cake sale\n0810 838 3146", handles: "IG @kassy_treatsmore, TikTok @kassytreatsmore" });
  assert.deepEqual(r.handles, ["\uf16d\u00a0@kassy_treatsmore", "\ue07b\u00a0@kassytreatsmore"]);
  assert.equal(C.iconize("Follow us: IG @kassy_x and X @kassy_y"), "Follow us: \uf16d\u00a0@kassy_x and \ue61b\u00a0@kassy_y");
  const d = C.iconStyles({ objects: [{ type: "Textbox", text: "Call 0810\n\uf16d\u00a0@kassy", fontFamily: "Poppins" }] });
  assert.equal(d.objects[0].styles[1][0].fontFamily, "SirIcons");
  const p = await buildPool({ business: "Kassy", words: "Cake sale\n0810 838 3146", handles: "IG @kassy_treatsmore" }, { category: "flyer", size: "post", count: 2 });
  for (const c of p.candidates) assert.ok(c.data.objects.some((o) => /\uf16d\u00a0@kassy_treatsmore/.test(o.text || "") && o.styles), c.structure);
  const { checkDesign } = await import("../api/_lib/engine/checks.mjs");
  const res = checkDesign({ parts: [{ i: 0, type: "text", name: "Contact", text: "@kassy_treatsmore", x: 10, y: 10, w: 500, h: 40, size: 30, maxLine: 300, color: "#000" }], background: "#fff", W: 1080, H: 1350, size: "post" });
  assert.equal(res.items.find((x) => x.key === "socials").status, "fail");
  const { applyEdits } = await import("../api/_lib/design-changes.mjs");
  const ed = applyEdits({ objects: [{ type: "Textbox", text: "0810" }] }, { edits: [{ n: 0, text: "0810\nIG @kassy_treatsmore" }] }, "add IG @kassy_treatsmore");
  assert.equal(ed.data.objects[0].text, "0810\n\uf16d\u00a0@kassy_treatsmore"); assert.ok(ed.data.objects[0].styles);
});

test("📱 the handles the customer typed in the order's Social handles box go on the designs, with icons", async () => {
  const id = (await h.action({ action: "create", name: "Kassy", contact: "08000000000", interest: "Flyer design", details: "ORDER: Flyer design\n\nBusiness name: Kassy Treats\nSocial handles: IG @kassy_treatsmore, TikTok @kassytreatsmore\n\nWords to put on it:\nCake · Meat pie · Parfait\nCall 08000000000" })).json.id;
  const p = await h.action({ action: "engine_pool", id, category: "flyer", size: "post", count: 2, brief: { business: "Kassy Treats", words: "Cake · Meat pie · Parfait\nCall 08000000000" } });
  assert.equal(p.status, 200);
  for (const c of p.json.candidates) { const t = c.data.objects.map((o) => o.text || "").join("\n"); assert.match(t, /\uf16d\u00a0@kassy_treatsmore/); assert.match(t, /\ue07b\u00a0@kassytreatsmore/); }
});

test("📱 'add IG @… and TikTok @…' puts the handles under the phone number with icons, even with no slot for them", async () => {
  const C = await import("../api/_lib/design-changes.mjs");
  const order = { details: "Business name: Kassy\nSocial handles: IG @kassy_treatsmore, TikTok @kassytreatsmore" };
  assert.equal(C.wantedHandles("add IG @kassy_treatsmore and TikTok @kassytreatsmore", null).length, 2);
  assert.equal(C.wantedHandles("The social handles lack their platform icons", order).length, 2);
  assert.equal(C.wantedHandles("make the phone bigger", order).length, 0);
  const D = { objects: [{ type: "Rect", name: "Background", width: 1080, height: 1350, top: 0 }, { type: "Rect", name: "Contact bar", top: 1228, height: 122, width: 1080 }, { type: "Rect", name: "Line", top: 1200, height: 4 }, { type: "Textbox", name: "Phone", top: 1266, fontSize: 40, lineHeight: 1.15, text: "0810 838 3146" }] };
  const done = C.addHandles(D, C.wantedHandles("add IG @kassy_treatsmore and TikTok @kassytreatsmore"));
  const ph = D.objects[3];
  assert.equal(ph.text, "0810 838 3146\n\uf16d\u00a0@kassy_treatsmore\u2003\u2003\ue07b\u00a0@kassytreatsmore");
  assert.ok(ph.top < 1266 && D.objects[1].top < 1228 && D.objects[2].top < 1200, "footer moved up");
  (await import("../api/_lib/engine/content.mjs")).iconStyles(D);
  assert.equal(ph.styles[1][0].fontFamily, "SirIcons"); assert.equal(ph.styles[1][0].fontSize, 32); assert.equal(ph.styles[1][2].fontSize, 32);
  assert.ok(done.length);
  // Already there bare → icon added, nothing duplicated
  const E = { objects: [{ type: "Textbox", text: "Follow @kassy_treatsmore" }] };
  C.addHandles(E, C.wantedHandles("social", order));
  assert.equal(E.objects[0].text, "Follow \uf16d\u00a0@kassy_treatsmore");
  assert.equal(E.objects[1].text, "\ue07b\u00a0@kassytreatsmore");
});

test("📱 'add the handles' works even when the AI can't answer", async () => {
  const C = await import("../api/_lib/design-changes.mjs");
  const keep = globalThis.fetch;
  globalThis.fetch = async (u, o) => (String(u).includes("generativelanguage") ? new Response("busy", { status: 503 }) : keep(u, o));
  try {
    const D = { objects: [{ type: "Rect", name: "Background", width: 1080, height: 1350 }, { type: "Textbox", name: "Phone", top: 1266, fontSize: 40, text: "0810 838 3146" }] };
    const r = await C.makeChanges({ data: D, request: "Add IG @kassy_treatsmore and TikTok @kassytreatsmore under the phone", order: {} });
    assert.match(r.data.objects[1].text, /\uf16d\u00a0@kassy_treatsmore/);
    assert.ok(r.done.length);
  } finally { globalThis.fetch = keep; }
});

test("📱 a handles line too long for its box is made to fit on one line", async () => {
  const C = await import("../api/_lib/design-changes.mjs");
  const D = { objects: [{ type: "Rect", name: "Background", width: 1080, height: 1350 }, { type: "Textbox", name: "Phone", top: 1266, width: 560, fontSize: 40, text: "0810 838 3146\n\uf16d\u00a0@kassy_treatsmore\u2003\u2003\ue07b\u00a0@kassytreatsmore", styles: { 1: { 0: { fontSize: 32 } } } }] };
  assert.equal(C.fitHandleLines(D).length, 1);
  assert.ok(D.objects[1].styles[1][0].fontSize < 32);
  const E = { objects: [{ type: "Rect", name: "Background", width: 1080, height: 1350 }, { type: "Textbox", name: "Phone", top: 1266, width: 560, fontSize: 40, text: "0810 838 3146" }] };
  C.addHandles(E, C.wantedHandles("add IG @kassy_treatsmore and TikTok @kassytreatsmore"));
  assert.ok(E.objects[1].styles[1][0].fontSize <= 27, "new handles line sized to fit");
});

test("📱 handles joined to the phone number are put on their own line, spaced apart (no AI needed)", async () => {
  const C = await import("../api/_lib/design-changes.mjs");
  const D = { objects: [{ type: "Rect", name: "Background", width: 1080, height: 1350 }, { type: "Rect", name: "Contact bar", top: 1228, height: 122, width: 1080 }, { type: "Textbox", name: "Phone", top: 1250, width: 900, fontSize: 30, text: "0810 838 3146 · 0911 806 1193 | \uf16d\u00a0@kassy_treatsmore | \ue07b\u00a0@kassytreatsmore" }] };
  const r = await C.makeChanges({ data: D, request: "Separate the social media handles from the phone number and put space between them", order: {} });
  assert.equal(r.data.objects[2].text, "0810 838 3146 · 0911 806 1193\n\uf16d\u00a0@kassy_treatsmore\u2003\u2003\ue07b\u00a0@kassytreatsmore");
  assert.equal(r.data.objects[2].styles[1][0].fontFamily, "SirIcons");
  assert.ok(r.data.objects[1].top < 1228, "the bar grew up to make room");
  assert.deepEqual(C.normalizeHandles(r.data, []), [], "already tidy: nothing more to do");
});

test("a handle with no platform named gets the Instagram icon; a named platform keeps its own", async () => {
  const { withIcons, SOCIAL_ICONS } = await import("../api/_lib/engine/content.mjs");
  assert.equal(withIcons("@bolaskitchen")[0], SOCIAL_ICONS.ig + "\u00a0@bolaskitchen");
  assert.deepEqual(withIcons("IG @kassy, TikTok @kassy2"), [SOCIAL_ICONS.ig + "\u00a0@kassy", SOCIAL_ICONS.tiktok + "\u00a0@kassy2"]);
});
