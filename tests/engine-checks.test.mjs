// ✅ Phase 15b: the design checklist (automatic checks, fix prompts, approval needs confirmation).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startHarness } from "./harness.mjs";
import { checkDesign, partsFromEditor, CHECKS } from "../api/_lib/engine/checks.mjs";
import { buildPool, CATEGORIES } from "../api/_lib/engine/index.mjs";
import { EDITOR_SIZES } from "../api/_lib/editor.mjs";

let h;
before(async () => { h = await startHarness(); });
after(async () => { await h.close(); });

const T = (o) => ({ type: "text", name: "Text", font: "Poppins", weight: "700", color: "#111111", align: "left", lines: 1, opacity: 1, ...o });
const base = (parts, extra = {}) => checkDesign({ parts: parts.map((p, i) => ({ i, ...p })), background: "#FFFFFF", W: 1080, H: 1350, size: "post", ...extra });
const failing = (r) => Object.fromEntries(r.items.filter((x) => x.status === "fail").map((x) => [x.key, x]));
const good = [
  T({ name: "Headline", text: "Christmas Cake Promo", x: 80, y: 120, w: 900, h: 220, size: 100, maxLine: 860, font: "Playfair Display" }),
  T({ name: "Price", text: "20% OFF", x: 80, y: 420, w: 600, h: 90, size: 70, maxLine: 300 }),
  T({ name: "Phone", text: "Call 0810 838 3146", x: 80, y: 1150, w: 800, h: 50, size: 44, maxLine: 450 }),
];

test("a clean design passes every Must fix check", () => {
  const r = base(good, { brief: { words: "Christmas Cake Promo\nCall 0810 838 3146" } });
  assert.equal(r.mustFails, 0, JSON.stringify(failing(r)));
  assert.equal(r.items.length, CHECKS.length);
});

test("each problem is found, names the element and comes with a specific fix that keeps the customer's words", () => {
  const photo = { type: "rect", name: "Photo", x: 0, y: 0, w: 1080, h: 700, photo: true, stretch: 1.3 };
  const r = base([
    photo,
    T({ name: "Phone", text: "Call 0810 838 3146", x: 80, y: 600, w: 300, h: 50, size: 18, maxLine: 420, color: "#FFFFFF" }), // too small, too wide, on the photo
    T({ name: "Headline", text: "Big Sale", x: 80, y: 900, w: 900, h: 120, size: 100, maxLine: 500, color: "#EEEEEE" }), // low contrast on white
    T({ name: "Details", text: "Fresh every day", x: 90, y: 920, w: 600, h: 60, size: 40, maxLine: 300, font: "Comic Sans MS" }), // overlaps, bad font
    T({ name: "Footer", text: "Ibadan", x: 5, y: 1330, w: 200, h: 40, size: 30, maxLine: 100 }), // off the page / margins
  ], { brief: { words: "Big Sale\nJollof rice - ₦2,500\nCall 0810 838 3146" } });
  const f = failing(r);
  for (const k of ["fits", "size", "contrast", "overlap", "facts", "margins", "photos", "limits"]) assert.ok(f[k], `${k} should fail`);
  assert.ok(r.mustFails >= 5);
  for (const it of Object.values(f)) for (const p of it.problems) {
    assert.ok(p.fix && p.fix.length > 20, "a fix prompt");
    if (p.i != null) assert.ok(r.items && p.name, "names the element");
    assert.ok(/\d+px|#[0-9A-F]{6}|85%|Poppins|"₦2,500"|edge to edge|equal width|at most \d/.test(p.fix), `specific values: ${p.fix}`);
    if (/text|words|headline|phone|price/i.test(p.fix) && it.key !== "facts" && it.key !== "photos" && it.key !== "logo") assert.match(p.fix, /Don't change/);
  }
  assert.match(f.contrast.problems.find((p) => p.name === "Phone").fix, /solid dark panel/);
  assert.match(f.facts.problems[0].fix, /"₦2,500" exactly as written/, "a missing price is added as written, never altered");
  assert.ok(r.fixAll.includes("Then:"), "one prompt to fix all must-fix items");
});

test("status safe zones, print background and fonts/colour limits", () => {
  const story = checkDesign({ parts: [T({ i: 0, name: "Phone", text: "Call 0800 000 0000", x: 80, y: 1820, w: 900, h: 50, size: 44, maxLine: 450 })], background: "#FFFFFF", W: 1080, H: 1920, size: "story" });
  assert.match(failing(story).margins.problems[0].detail, /WhatsApp\/Instagram's buttons/);
  const print = checkDesign({ parts: [T({ i: 0, text: "Hello world", x: 300, y: 300, w: 1000, h: 80, size: 60, maxLine: 400 })], background: "transparent", W: 2480, H: 3508, mm: [210, 297], size: "a4" });
  assert.ok(failing(print).print);
  const fonts = base(["Poppins", "Lora", "Oswald"].map((font, k) => T({ name: "T" + k, text: "Line " + k, x: 80, y: 100 + k * 200, w: 800, h: 60, size: 50, maxLine: 200, font })));
  assert.ok(failing(fonts).limits);
});

test("new designs: every design shown has passed the Must fix checks, for every category", async () => {
  const brief = { business: "Kassy Treats & More", tagline: "Sweet moments", what: "bakery", words: "Christmas Cake Promo\nFresh cakes and parfaits\n20% OFF all cakes\nMeatpie - ₦1,500\nCall 0810 838 3146" };
  for (const [k, c] of Object.entries(CATEGORIES)) {
    const size = c.sizes[0], z = EDITOR_SIZES[size];
    const p = await buildPool(brief, { category: k, size, count: 6, photos: ["/x.jpg"] });
    assert.ok(p.built >= p.candidates.length);
    for (const d of p.candidates) {
      assert.equal(d.checks.passed, true, `${k} ${d.id}`);
      const again = checkDesign({ ...partsFromEditor(d.data, z.w, z.h), W: z.w, H: z.h, mm: z.mm, size, brief, category: k });
      assert.equal(again.mustFails, 0, `${k} ${d.id}: ${JSON.stringify(again.items.filter((x) => x.status === "fail" && x.severity === "must").map((x) => x.problems.map((q) => q.detail)))}`);
    }
  }
  const banner = await buildPool({ ...brief, words: brief.words + "\nSaturday 20th December, 11am\nVenue: Civic Centre, Ibadan\nAlso: birthday cakes, wedding cakes, small chops, puff puff, chin chin" }, { category: "banner", size: "banner" });
  if (banner.short) { assert.ok(banner.shorter.includes("₦1,500") && banner.shorter.includes("0810 838 3146"), "the shorter version keeps every fact"); assert.doesNotMatch(banner.shorter, /Fresh cakes and parfaits/); }
});

test("editor API: the checklist runs on any design; adding to the order records what you confirmed", async () => {
  const r = await h.action({ action: "editor_check", parts: good, background: "#FFFFFF", width: 1080, height: 1350, size: "post" });
  assert.equal(r.status, 200); assert.equal(r.json.mustFails, 0);
  const bad = await h.action({ action: "editor_check", parts: [{ type: "text", name: "Phone", text: "0800 000 0000", x: 0, y: 0, w: 100, h: 20, size: 10, maxLine: 300, color: "#FFFFFF" }], background: "#FFFFFF", width: 1080, height: 1350, size: "post" });
  assert.ok(bad.json.mustFails >= 2);
  const id = (await h.action({ action: "create", name: "Kassy", contact: "08108383146", interest: "Flyer design", email: "kassy@gmail.com" })).json.id;
  const png = Buffer.from("89504E470D0A1A0A0000000D49484452000000010000000108060000001F15C4890000000D4944415478DA63F8FFFF3F0005FE02FEA7D6A4D50000000049454E44AE426082", "hex").toString("base64");
  const add = await h.action({ action: "desk_file", id, kind: "design", name: "promo.png", data: png, checklist: "confirmed with failing items: Contrast" });
  assert.equal(add.status, 200, add.text);
  const hist = JSON.stringify((await h.row(id)).desk);
  assert.match(hist, /Checklist for promo.png: confirmed with failing items: Contrast/);
  assert.equal(h.sent.filter((m) => /kassy@gmail.com/.test(JSON.stringify(m))).length, 0, "nothing goes to the customer until you send the approval link");
});
