// 🎯 What a flyer is for: what it must show, how full it should be, and ✨ Fix everything's levers.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startHarness } from "./harness.mjs";
import { purposeOf, missingFor, purposeBrief, PURPOSES } from "../api/_lib/engine/purpose.mjs";
import { buildPool } from "../api/_lib/engine/index.mjs";

let h;
before(async () => { h = await startHarness(); });
after(async () => { await h.close(); });

const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

test("purpose from the words, and what each kind of flyer still needs", () => {
  const fabric = { business: "Fabric Haven", words: "December Christmas & New Year Promo\nStarts Friday, 18 December\nShop fabrics for the festive season\n08141801887" };
  assert.equal(purposeOf(fabric), "promo");
  assert.equal(purposeOf({ words: "Buy 5 plots of land get one plot free!\nPromo price N3,000,000\nTitle: C of O\nLand size: 400sqm" }), "property", "a land promo leads with its facts");
  assert.equal(purposeOf({ words: "Treat yourself to our Fruits Parfait\nCup of parfait for just ₦4,000" }), "food");
  assert.equal(purposeOf({ words: "Graphic design\nFlyer design\nLogo design\nGet in touch today" }), "service");
  assert.equal(purposeOf({ words: "We are hiring\nSales rep needed\nApply by 5th January" }), "notice");
  assert.equal(purposeOf({ words: "anything", purpose: "event" }), "event", "staff's pick wins");
  assert.deepEqual(missingFor({ words: "Plots for sale\n₦3,000,000\nLocation: Ogun State" }, "property").map((m) => m.key), ["size", "title", "contact"]);
  assert.deepEqual(missingFor({ words: "Christmas Promo\n20% OFF all fabrics\nEnds 31st December\nOrder on WhatsApp 0810 000 0000" }, "promo"), []);
  assert.match(purposeBrief("notice"), /CLEAN AND AIRY/); assert.match(purposeBrief("promo"), /FULLY DESIGNED/);
  for (const k of Object.keys(PURPOSES)) assert.ok(["full", "balanced", "airy"].includes(PURPOSES[k].density));
});

test("the engine says what the flyer is for, and Fix everything can avoid a layout and push fuller or airier", async () => {
  const brief = { business: "Fabric Haven", words: "Christmas Promo\n20% OFF all lace\nEnds 31st December\nOrder on WhatsApp 0814 180 1887" };
  const p = await buildPool(brief, { category: "flyer", size: "post", count: 6 });
  assert.equal(p.purpose.key, "promo"); assert.equal(p.purpose.density, "full"); assert.deepEqual(p.purpose.missing, []);
  const first = p.candidates[0].structure;
  const q = await buildPool(brief, { category: "flyer", size: "post", count: 6, fix: { avoid: [first], airy: true } });
  assert.ok(!q.candidates.some((c) => c.structure === first), "the layout with problems isn't used again");
  const airy = new Set(["type-center", "type-right", "type-sidebar", "photo-inset", "photo-left", "photo-right", "photo-top-center", "type-card"]);
  assert.ok(q.candidates.filter((c) => airy.has(c.structure)).length >= 3, "airier layouts first: " + q.candidates.map((c) => c.structure).join(","));
  const notice = await buildPool({ business: "Ade Ltd", words: "Notice of relocation\nFrom 5th January our office moves\nCall 0810 000 0000" }, { category: "flyer", size: "a4", count: 6 });
  assert.equal(notice.purpose.key, "notice"); assert.equal(notice.purpose.density, "airy");
});

test("the AI check judges by purpose, tags each issue with a fix, and the engine takes a fix", async () => {
  const prev = globalThis.fetch; let seen = "";
  globalThis.fetch = async (u, o) => {
    if (String(u).includes("generativelanguage") && String(o?.body || "").includes("quality checker")) {
      seen = String(o.body);
      const reply = JSON.stringify({ verdict: "fix first", summary: "Half empty.", score: 64, corrected: { business: "", words: "Christmas Promo\n20% OFF all lace" },
        issues: [{ level: "fix", where: "Bottom", problem: "Big empty area", fix: "Fill it", action: "fill" }, { level: "fix", where: "Headline", problem: "Promo spelt Pormo", fix: "Promo", action: "words" }, { level: "tip", where: "x", problem: "y", fix: "z", action: "nonsense" }] });
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: reply }] }, finishReason: "STOP" }] }), { status: 200 });
    }
    return prev(u, o);
  };
  try {
    const id = (await h.action({ action: "create", name: "Kemi", contact: "08000000000", interest: "Flyer design", details: "ORDER: Flyer design\nChristmas promo for my fabric shop" })).json.id;
    const d = await h.action({ action: "review_work", id, kind: "design", images: [PNG], fields: { business: "Fabric Haven", words: "Christmas Pormo\n20% OFF all lace", what: "fabric shop" } });
    assert.equal(d.status, 200, d.text);
    assert.match(seen, /WHAT THE FLYER IS FOR/); assert.match(seen, /FULLY DESIGNED/); assert.match(seen, /when it ends/, "what's missing is passed on");
    assert.equal(d.json.purpose.key, "promo");
    assert.deepEqual(d.json.actions.sort(), ["fill", "words"]);
    assert.equal(d.json.issues.find((x) => x.level === "tip").action, "words", "an unknown action falls back to words");
    const pool = await h.action({ action: "engine_pool", id, size: "post", category: "flyer", brief: { business: "Fabric Haven", words: "Christmas Promo\n20% OFF all lace\nEnds 31st December\nCall 0810 000 0000" }, count: 4, fix: { fill: true, avoid: ["type-center"] } });
    assert.equal(pool.status, 200, pool.text);
    assert.ok(!pool.json.candidates.some((c) => c.structure === "type-center"));
    const cats = await h.action({ action: "engine_cats", size: "post" });
    assert.ok(cats.json.purposes.some((p) => p.key === "property"));
  } finally { globalThis.fetch = prev; }
});

test("colours: the check says when they don't suit and suggests better ones (or the palette for that kind of business)", async () => {
  const { colourAdvice } = await import("../api/_lib/engine/purpose.mjs");
  assert.match(colourAdvice({ words: "Fruits parfait ₦4,000" }).words, /appetising/);
  assert.match(colourAdvice({ words: "Plots for sale, C of O" }).words, /navy/);
  const prev = globalThis.fetch; let reply = {}, seen = "";
  globalThis.fetch = async (u, o) => {
    if (String(u).includes("generativelanguage") && String(o?.body || "").includes("quality checker")) {
      seen = String(o.body);
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(reply) }] }, finishReason: "STOP" }] }), { status: 200 });
    }
    return prev(u, o);
  };
  try {
    const id = (await h.action({ action: "create", name: "Nike", contact: "08000000000", interest: "Flyer design", details: "ORDER: Flyer design\nParfait promo" })).json.id;
    const ask = (colours) => h.action({ action: "review_work", id, kind: "design", images: [PNG], fields: { business: "Nivora Kitchen", words: "Fruits parfait\n₦4,000", colours } });
    reply = { score: 70, issues: [{ level: "fix", where: "Background", problem: "Cold grey looks dull for food", fix: "Warm colours", action: "colours" }], colours: { fit: false, why: "Grey makes food look dull", suggest: { main: "#6b1d2a", accent: "#f4a300", name: "wine and mango" } } };
    let d = (await ask("")).json;
    assert.match(seen, /COLOURS:/); assert.match(seen, /appetising/);
    assert.deepEqual(d.colours.suggest, { main: "#6B1D2A", accent: "#F4A300", name: "wine and mango" }); assert.equal(d.colours.fit, false);
    assert.ok(d.actions.includes("colours"));
    // No usable suggestion → the palette that suits food
    reply = { score: 70, issues: [], colours: { fit: false, why: "Too cold", suggest: { main: "grey" } } };
    d = (await ask("")).json;
    assert.deepEqual(d.colours.suggest, { main: "#7A1E2B", accent: "#F4A300", pop: "#2E7D32", name: "" });
    // Their brand colours: kept, and the AI is told so
    reply = { score: 92, issues: [], colours: { fit: true } };
    d = (await ask("purple and gold")).json;
    assert.match(seen, /brand colours are: purple and gold/); assert.equal(d.colours.fit, true); assert.equal(d.colours.suggest, null);
  } finally { globalThis.fetch = prev; }
});

test("colour schemes: two colours for calm flyers, a third pop colour for offers, festive colours for celebrations", async () => {
  const { colourScheme } = await import("../api/_lib/engine/purpose.mjs");
  assert.equal(colourScheme({ words: "Notice of relocation\nFrom 5th January" }), "duo");
  assert.equal(colourScheme({ words: "Plots for sale, C of O" }), "duo");
  assert.equal(colourScheme({ words: "Christmas fabric promo\n20% OFF lace" }), "multi");
  assert.equal(colourScheme({ words: "Cupcakes ₦1,500\nOrder on WhatsApp" }), "trio");
  const promo = await buildPool({ business: "Ada Foods", words: "Weekend Promo\nJollof combo ₦3,500\nEnds Sunday\nOrder on WhatsApp 0810 000 0000" }, { category: "flyer", size: "post", count: 4 });
  assert.equal(promo.purpose.scheme, "trio");
  const fills = (c) => c.data.objects.filter((o) => /Price (badge|circle|pill|tag)/.test(o.name || "")).map((o) => String(o.fill).toUpperCase());
  const withShape = promo.candidates.find((c) => fills(c).length);
  if (withShape) assert.ok(fills(withShape).length, "the offer sits in its own shape");
  const notice = await buildPool({ business: "Ade Ltd", words: "Notice of relocation\nFrom 5th January our office moves\nCall 0810 000 0000" }, { category: "flyer", size: "a4", count: 4 });
  assert.equal(notice.purpose.scheme, "duo");
  const { brandPalette } = await import("../api/_lib/engine/index.mjs");
  assert.equal(brandPalette("#4B145A #D4AF37 #B91C1C").pop, "#B91C1C", "a third colour they name becomes the pop colour");
});

test("a food flyer never gets a look made for another trade (no 'Traditional ankara' look on Kassy's food menu)", async () => {
  const p = await buildPool({ business: "Kassy Treat & More", words: "Contact us for delicious treats and meals!\nBurger · Shawarma · Money Bouquet · Food Tray\nCake · Meat pie · Parfait · Zobo · Tigernut\nSmall chops · Plantain chips · Snacks\nOrder now on WhatsApp\n0810 838 3146 · 0911 806 1193" }, { category: "flyer", size: "post", count: 10, whole: true });
  const looks = [...new Set(p.candidates.map((c) => c.look))];
  assert.ok(!looks.includes("ankara"), "looks used: " + looks.join(","));
  assert.ok(looks.some((k) => ["bakery", "fresh"].includes(k)), "food looks used: " + looks.join(","));
  const fab = await buildPool({ business: "Glow Fabrics", words: "New lace and Ankara in stock\nAso ebi packages\nOrder on WhatsApp 0800 000 0000" }, { category: "flyer", size: "post", count: 6 });
  assert.ok(fab.candidates.some((c) => c.look === "ankara"), "the ankara look is still used for fabric");
});

test("✅ checked designs are kept per order with their scores, best kept when full", async () => {
  const id = (await h.action({ action: "create", name: "TEST Flyers", contact: "08000000000", interest: "Flyer design" })).json.id;
  const item = (k, score, extra = {}) => ({ key: "post|flyer|" + k, name: "Layout " + k, look: "Warm food", size: "post", category: "flyer", score, verdict: score >= 90 ? "ready" : "fix first", summary: "ok", thumb: PNG, data: { objects: [] }, width: 1080, height: 1080, brand: { lookKey: "bakery", palette: "0", fonts: 1 }, ...extra });
  let j = await h.action({ action: "design_checked_save", id, item: item("a", 66) });
  assert.equal(j.status, 200, j.text);
  j = await h.action({ action: "design_checked_save", id, item: item("a", 93, { fixed: true, before: 66 }) });
  assert.equal(j.json.items.length, 1, "a new check of the same design replaces the old one");
  assert.equal(j.json.items[0].score, 93); assert.equal(j.json.items[0].before, 66);
  j = await h.action({ action: "design_checked_save", id, item: item("a", 98, { issues: [{ level: "tip", where: "Footer", problem: "Phone a little faint on purple", fix: "Use the gold for the phone", action: "contrast" }], directions: ["Make the phone number gold"], colours: { fit: true } }) });
  assert.equal(j.json.items[0].issues[0].action, "contrast"); assert.deepEqual(j.json.items[0].directions, ["Make the phone number gold"]);
  assert.equal((await h.action({ action: "design_checked_save", id, item: { ...item("b", 70), thumb: "nope" } })).status, 400);
  for (let i = 0; i < 25; i++) await h.action({ action: "design_checked_save", id, item: item("x" + i, 50 + i) });
  j = await h.action({ action: "design_checked_list", id });
  assert.equal(j.json.items.length, 24); assert.ok(j.json.items.some((x) => x.key === "post|flyer|a"), "the 93 stays"); assert.ok(!j.json.items.some((x) => x.score === 50), "the lowest went");
  j = await h.action({ action: "design_checked_remove", id, key: "post|flyer|a" });
  assert.ok(!j.json.items.some((x) => x.key === "post|flyer|a"));
});

test("📊 the report adds up what the checks keep saying across orders", async () => {
  const mk = (k, issues, directions = []) => ({ key: "post|flyer|" + k, name: "L", look: "x", size: "post", category: "flyer", score: 90, thumb: PNG, data: { objects: [] }, width: 1080, height: 1080, brand: {}, issues, directions });
  const a = (await h.action({ action: "create", name: "A", contact: "08000000000", interest: "Flyer design" })).json.id;
  const b = (await h.action({ action: "create", name: "B", contact: "08000000000", interest: "Flyer design" })).json.id;
  await h.action({ action: "design_checked_save", id: a, item: mk("r1", [{ level: "tip", where: "Footer", problem: "Phone number faint on purple", fix: "Make it gold", action: "contrast" }], ["Make the phone number gold"]) });
  await h.action({ action: "design_checked_save", id: b, item: mk("r2", [{ level: "fix", where: "Footer", problem: "Phone number faint on purple", fix: "Make it gold", action: "contrast" }, { level: "check", where: "Date", problem: "No date", action: "words" }], ["Make the phone number gold"]) });
  const rp = (await h.action({ action: "design_checks_report" })).json;
  const c = rp.problems.find((p) => p.action === "contrast");
  assert.ok(c && c.designs >= 2, JSON.stringify(rp.problems)); assert.equal(c.examples[0].n >= 2, true);
  assert.ok(!rp.problems.some((p) => p.examples.some((e) => e.problem === "No date")), "questions for the customer aren't design faults");
  assert.ok(rp.directions[0].n >= 2);
});

test("from the checks: the name never twice, a repeated line once, several photos never washed out under a panel", async () => {
  const brief = { business: "Kassy Treat & More", words: "KASSYtreats&more\nContact us for cake, meat pie, parfait, zobo\nNationwide delivery available\nOrder now on WhatsApp\nNationwide delivery available.\n0810 838 3146 · 0911 806 1193" };
  const p = await buildPool(brief, { category: "flyer", size: "post", count: 8, photos: ["/assets/samples-photos/cake.webp", "/assets/samples-photos/cake.webp?2", "/assets/samples-photos/cake.webp?3"] });
  for (const c of p.candidates) {
    const texts = c.data.objects.filter((o) => o.type === "Textbox").map((o) => String(o.text));
    const names = texts.filter((t) => /kassy/i.test(t));
    assert.ok(names.length <= 1, c.structure + ": name shown " + names.length + " times: " + names.join(" / "));
    assert.ok(texts.filter((t) => /nationwide delivery/i.test(t)).length <= 1, c.structure + ": repeated line");
  }
  const full = p.candidates.filter((c) => /^photo-full/.test(c.structure)).length;
  assert.ok(full <= 1, "full-photo layouts with 3 photos: " + p.candidates.map((c) => c.structure).join(","));
});

test("✨ proofread once: fixes the words, adds handles from the order, never changes a number; looks match whole words", async () => {
  const prev = globalThis.fetch; let reply = {};
  globalThis.fetch = async (u, o) => {
    if (String(u).includes("generativelanguage") && String(o?.body || "").includes("You proofread")) return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(reply) }] }, finishReason: "STOP" }] }), { status: 200 });
    return prev(u, o);
  };
  try {
    const id = (await h.action({ action: "create", name: "Kassy", contact: "07056819601", interest: "Flyer design", details: "ORDER: Flyer design\nIG @kassy_treatsmore" })).json.id;
    reply = { words: "We offer meals including spaghetti\nNationwide delivery · IG @kassy_treatsmore\n0810 838 3146", business: "Kassy Treats & More", changes: ["Nation wide → Nationwide", "Added IG handle"] };
    let j = await h.action({ action: "engine_proof", id, business: "KASSY treats&more", words: "We offer meals including, spaghetti\nNation wide delivery\n08108383146" });
    assert.equal(j.status, 200, j.text); assert.match(j.json.words, /Nationwide/); assert.equal(j.json.changes.length, 2);
    reply = { words: "We offer meals\n0810 838 3147", business: "Kassy", changes: ["x"] };
    j = await h.action({ action: "engine_proof", id, business: "Kassy", words: "We offer meals\n0810 838 3146" });
    assert.match(j.json.words, /3146/, "a number that would change → words kept as typed"); assert.deepEqual(j.json.changes, []);
  } finally { globalThis.fetch = prev; }
  const p = await buildPool({ business: "Kassy Treat & More", words: "Meals including spaghetti\nMoney Bouquet, Food Tray\nOrder now on WhatsApp\n0810 838 3146" }, { category: "flyer", size: "post", count: 10, whole: true });
  assert.ok(!p.candidates.some((c) => c.look === "beauty"), "spaghetti isn't spa: " + [...new Set(p.candidates.map((c) => c.look))].join(","));
});
