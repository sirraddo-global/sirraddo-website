// 🎞 Phase 16 (b): animation for any design, part by part (assets/motion.js, the same code the browser runs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const M = createRequire(import.meta.url)("../assets/motion.js");

const W = 1080, H = 1350;
const T = (text, top, fontSize = 40, extra = {}) => ({ type: "Textbox", text, left: 100, top, width: 880, height: fontSize * 1.2, fontSize, ...extra });
const photo = (n, name = "Photo", extra = {}) => ({ type: "Image", name, left: 100 + n * 300, top: 300, width: 260, height: 260, ...extra });
const design = (photos) => ({ objects: [
  { type: "Rect", name: "Background", left: 0, top: 0, width: W, height: H },
  ...Array.from({ length: photos }, (_, n) => photo(n)),
  { type: "Image", name: "Logo", left: 40, top: 40, width: 120, height: 120 },
  { type: "Rect", name: "Price badge", left: 800, top: 250, width: 200, height: 200 },
  { type: "Circle", name: "Dot", left: 900, top: 1200, radius: 20 },
  T("Happy Birthday Ada!", 700, 110), T("Join us to celebrate", 840, 44),
  T("Call 0803 111 2222", 1100), T("Cake ₦15,000", 1000), T("Saturday 5th June, 4pm", 940), T("12 Ring Road, Ibadan", 1160),
  { type: "Image", name: "QR code", left: 940, top: 1220, width: 100, height: 100 },
] });

test("every part is recognised: photos, logo, badge, shape, headline, words, protected words (phone, price, date, address), QR, background", () => {
  const els = M.classify(design(2).objects, W, H), by = (t) => els.filter((e) => e.type === t);
  assert.equal(by("background").length, 1); assert.equal(by("photo").length, 2); assert.equal(by("logo").length, 1);
  assert.equal(by("badge").length, 1); assert.equal(by("shape").length, 1); assert.equal(by("qr").length, 1);
  assert.equal(by("headline")[0].text, "Happy Birthday Ada!"); assert.equal(by("text")[0].text, "Join us to celebrate");
  assert.deepEqual(by("protected").map((e) => e.kind).sort(), ["address", "date", "phone", "price"]);
  // A photo's kind comes from its label (person, food, place, product): each gets suitable suggestions.
  const kinds = M.classify([photo(0, "Photo", { slot: { label: "person" } }), photo(1, "Photo", { slot: { label: "cake" } }), photo(2, "Photo", { slot: { label: "house" } }), photo(3, "Photo", { slot: { label: "perfume" } })], W, H).map((e) => e.kind);
  assert.deepEqual(kinds, ["person", "food", "place", "product"]);
  assert.equal(M.choices({ kind: "person", type: "photo" }).loop[0], "zoom-out");
  assert.ok(M.choices({ kind: "food", type: "photo" }).loop.slice(0, 4).includes("steam"));
  assert.equal(M.choices({ kind: "logo", type: "logo" }).loop[0], "shine");
  assert.ok(M.choices({ kind: "headline", type: "headline" }).enter.includes("typewriter"));
  assert.ok(!M.choices({ kind: "text", type: "text" }).enter.includes("typewriter"), "typewriter is for headlines only");
  assert.deepEqual(M.choices({ kind: "phone", type: "protected" }).loop, ["none"]);
});

test("plans work with 0, 1, 2 and many photos: photos first (staggered), then the words; all in by 70% of the length", () => {
  for (const n of [0, 1, 2, 6]) {
    const els = M.classify(design(n).objects, W, H), p = M.makePlan(els, { length: 8 });
    const photos = els.filter((e) => e.type === "photo").map((e) => p.parts[e.i]);
    assert.equal(photos.length, n);
    const starts = photos.map((x) => x.start); assert.deepEqual(starts, [...starts].sort((a, b) => a - b)); if (n > 1) assert.ok(starts[1] > starts[0], "staggered");
    const words = els.filter((e) => ["headline", "text", "protected"].includes(e.type)).map((e) => p.parts[e.i]);
    if (n) assert.ok(Math.min(...words.map((w) => w.start)) >= Math.max(...starts), "photos before the words");
    for (const k of Object.keys(p.parts)) assert.ok(p.parts[k].start + p.parts[k].dur <= 8 * 0.7 + 1e-9, `part ${k} finishes in time`);
  }
  const els = M.classify(design(0).objects, W, H), p = M.makePlan(els, { length: 6 });
  assert.ok(Object.values(p.parts).some((x) => x.enter !== "none"), "no photos: words and shapes still animate");
});

test("the rules hold whatever is asked: protected words never move after they appear; QR and background stay; Ken Burns only on photos", () => {
  const els = M.classify(design(1).objects, W, H), byType = (t) => els.find((e) => e.type === t);
  const asked = { length: 8, parts: {} };
  for (const e of els) asked.parts[e.i] = { enter: "typewriter", loop: "zoom-in", start: 1, dur: 1 };
  const p = M.cleanPlan(asked, els);
  for (const e of els.filter((x) => x.type === "protected")) { assert.equal(p.parts[e.i].loop, "none"); assert.notEqual(p.parts[e.i].enter, "typewriter"); }
  assert.equal(p.parts[byType("headline").i].enter, "typewriter"); assert.equal(p.parts[byType("text").i].enter, "reveal");
  assert.equal(p.parts[byType("qr").i].loop, "none"); assert.equal(p.parts[byType("background").i].enter, "none");
  assert.equal(p.parts[byType("logo").i].loop, "none", "Ken Burns isn't for logos"); assert.equal(p.parts[byType("photo").i].loop, "zoom-in");
  // After it comes in, a protected part is exactly still and fully visible at every later moment.
  const ph = els.find((e) => e.kind === "phone"), pp = { ...p.parts[ph.i], enter: "slide-up" };
  for (const t of [pp.start + pp.dur, 4, 6.3, 7.99]) assert.deepEqual(pick(M.state(pp, t, 2)), { dx: 0, dy: 0, scale: 1, alpha: 1, rot: 0, reveal: 1, zoom: 1 });
  assert.equal(M.state(pp, pp.start - 0.1, 1).alpha, 0, "not shown before its turn");
});

test("parts that don't move are identical at every moment; moving parts move; movement level scales the loops", () => {
  const still = { enter: "none", loop: "none", start: 0, dur: 0 };
  const ref = pick(M.state(still, 0, 1));
  for (const t of [0.5, 2, 5, 9]) assert.deepEqual(pick(M.state(still, t, 2)), ref);
  const kb = { enter: "fade", loop: "zoom-out", start: 0, dur: 0.8 };
  assert.ok(M.state(kb, 1, 1).zoom > M.state(kb, 6, 1).zoom, "zoom-out gets smaller over time");
  const fl = { enter: "none", loop: "float", start: 0, dur: 0 }, amp = (m) => Math.max(...[0.3, 0.7, 1.1, 1.5].map((t) => Math.abs(M.state(fl, t, m).dy)));
  assert.ok(amp(0.6) < amp(1) && amp(1) < amp(1.5), "less / more movement");
  const pop = { enter: "pop", loop: "none", start: 1, dur: 0.8, ease: "back" };
  assert.ok(M.state(pop, 1.1, 1).scale < 0.8); assert.equal(M.state(pop, 2, 1).scale, 1);
  const tw = { enter: "typewriter", loop: "none", start: 0, dur: 1.4 };
  assert.ok(M.state(tw, 0.7, 1).reveal > 0.3 && M.state(tw, 0.7, 1).reveal < 0.7); assert.equal(M.state(tw, 1.5, 1).reveal, 1);
});

function pick(s) { return { dx: s.dx, dy: s.dy, scale: s.scale, alpha: s.alpha, rot: s.rot, reveal: s.reveal, zoom: s.zoom }; }

test("decorations come in early together; a shape behind a phone number (a contact pill) doesn't loop", () => {
  const objs = [{ type: "Rect", name: "Contact pill", left: 100, top: 1090, width: 600, height: 70 }, ...Array.from({ length: 8 }, (_, n) => ({ type: "Rect", name: "Pattern", left: 900 + n * 10, top: 40, width: 10, height: 10 })), T("Hello", 400, 110), T("Call 0803 111 2222", 1100)];
  const els = M.classify(objs, W, H), p = M.makePlan(els, { length: 8 });
  const pill = els.find((e) => e.name === "Contact pill"); assert.equal(pill.type, "badge"); assert.equal(p.parts[pill.i].loop, "none");
  assert.ok(els.filter((e) => e.name === "Pattern").every((e) => p.parts[e.i].start < 0.6));
  assert.ok(p.parts[els.find((e) => e.type === "headline").i].start < 0.6, "the words don't wait for the decorations");
});

test("collage photos (Photo 1, Photo 2…) are photos; a photo's frame, ring or shade is a decoration", () => {
  const els = M.classify([photo(0, "Photo 1"), photo(1, "Photo 2"), { type: "Rect", name: "Photo frame", left: 0, top: 0, width: 500, height: 500 }, { type: "Circle", name: "Photo ring", left: 0, top: 0, radius: 50 }, { type: "Rect", name: "Photo spot", left: 0, top: 0, width: 50, height: 50 }], W, H);
  assert.deepEqual(els.map((e) => e.type), ["photo", "photo", "shape", "shape", "photo"]);
});

test("Animate for me: presets that suit the brief come first, always three different plans; the rules still hold", () => {
  const els = M.classify(design(2).objects, W, H);
  const b = M.suggestPlans(els, "Happy Birthday Ada! Join us to celebrate", M.PRESETS, 3);
  assert.equal(b.length, 3); assert.equal(b[0].preset, "birthday"); assert.equal(b[0].overlay, "confetti"); assert.match(b[0].why, /birthday/);
  assert.equal(new Set(b.map((p) => p.preset)).size, 3, "three different plans");
  const food = M.suggestPlans(M.classify([photo(0, "Photo", { slot: { label: "small chops" } }), T("Small chops for your parties", 700, 100)], W, H), "Kassy Treats small chops and cakes", M.PRESETS);
  assert.equal(food[0].preset, "food"); assert.equal(food[0].parts[0].loop, "steam", "food photo steams");
  const sad = M.suggestPlans(els, "In loving memory, burial service", M.PRESETS);
  assert.equal(sad[0].preset, "remembrance"); assert.ok(!sad.some((p) => p.preset === "lively"), "no lively look for a burial"); assert.ok(sad.every((p) => p.overlay === "none" || p.preset !== "remembrance"));
  const none = M.suggestPlans(els, "Hello world", M.PRESETS);
  assert.deepEqual(none.map((p) => p.preset), ["lively", "classic", "calm"]);
  // A preset can't make protected words move, whatever it says.
  const bad = M.presetPlan(els, { key: "x", pick: { phone: { enter: "typewriter", loop: "pulse" }, price: { loop: "sway" } } });
  for (const e of els.filter((x) => x.type === "protected")) { assert.equal(bad.parts[e.i].loop, "none"); assert.notEqual(bad.parts[e.i].enter, "typewriter"); }
  // Turned-off presets aren't offered; unknown effects are dropped.
  assert.notEqual(M.suggestPlans(els, "birthday", M.PRESETS.map((p) => (p.key === "birthday" ? { ...p, off: true } : p)))[0].preset, "birthday");
  assert.deepEqual(M.cleanPreset({ label: "Mine", overlay: "lasers", pick: { headline: { enter: "explode", loop: "shine" } } }).pick, { headline: { loop: "shine" } });
});

test("chat: plain-words changes to the animation; words never change; protected words stay still; rule checks", () => {
  const els = M.classify(design(2).objects, W, H), plan = M.makePlan(els, { length: 8 }), by = (f) => els.find(f);
  const head = by((e) => e.type === "headline"), ph = by((e) => e.kind === "phone");
  let r = M.chat("Make the headline bounce in", els, plan); assert.ok(r.understood); assert.equal(r.plan.parts[head.i].enter, "drop");
  r = M.chat("photos should zoom in slowly", els, plan); assert.ok(els.filter((e) => e.type === "photo").every((e) => r.plan.parts[e.i].loop === "zoom-in"));
  r = M.chat("add confetti and make it 10 seconds", els, plan); assert.equal(r.plan.overlay, "confetti"); assert.equal(r.plan.length, 10);
  r = M.chat("less movement please", els, plan); assert.ok(r.plan.movement < plan.movement);
  r = M.chat("no confetti", els, { ...plan, overlay: "confetti" }); assert.equal(r.plan.overlay, "none");
  r = M.chat("make the phone number pulse", els, plan); assert.equal(r.plan.parts[ph.i].loop, "none"); assert.match(r.done.join(" "), /never move/);
  r = M.chat('make "join us to celebrate" fade in', els, plan); assert.equal(r.plan.parts[by((e) => e.type === "text").i].enter, "fade");
  r = M.chat("change the spelling of Ada", els, plan); assert.ok(!r.understood); assert.match(r.done.join(" "), /kept exactly/);
  assert.equal(M.chat("make it more magical", els, plan).understood, false, "left for the AI");
  // AI answers applied safely
  const a = M.applyChanges(els, plan, { changes: [{ part: "#" + head.i, enter: "pop", loop: "warp" }, { part: "#" + ph.i, loop: "rotate" }, { part: "#999", enter: "pop" }], overlay: "lasers", movement: 9 });
  assert.equal(a.plan.parts[head.i].enter, "pop"); assert.equal(a.plan.parts[ph.i].loop, "none"); assert.equal(a.plan.movement, 2); assert.equal(a.plan.overlay, plan.overlay);
  // rule checks
  const still = M.cleanPlan({ length: 8, parts: Object.fromEntries(els.map((e) => [e.i, { enter: "none", loop: "none" }])) }, els);
  assert.ok(M.checkPlan(els, still).some((x) => /Nothing moves/.test(x.problem)));
  const late = M.cleanPlan({ ...plan, length: 5 }, els); assert.ok(M.checkPlan(els, late).some((x) => x.where === "Timing" && x.level === "fix"));
  assert.match(M.describe(els, plan), /headline "Happy Birthday Ada!": comes in/);
});
