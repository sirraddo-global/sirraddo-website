// 🧩 Design engine (Phase 15a): new designs from the brief, not from the samples.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startHarness } from "./harness.mjs";
import { buildPool, structuresFor, CATEGORIES, varietyReport, logPick, brandPalette } from "../api/_lib/engine/index.mjs";
import { readContent } from "../api/_lib/engine/content.mjs";
import { LAYOUT_FONTS } from "../api/_lib/layout-ai.mjs";
import { getLooks, saveLook } from "../api/_lib/engine/looks.mjs";
import { textWidth } from "../api/_lib/engine/text.mjs";

let h;
before(async () => { h = await startHarness(); });
after(async () => { await h.close(); });

const flyer = { business: "Kassy Treats & More", what: "bakery cakes", words: "Christmas Cake Promo\nFresh cakes, small chops and parfaits\n20% OFF all cakes\nOrder before 24th December\nCall 0810 838 3146" };
const texts = (d) => d.data.objects.filter((o) => o.type === "Textbox");

test("content: lines keep their exact words and get roles (headline, offer, items, date, venue, contact)", () => {
  const c = readContent({ words: "Our Menu\nJollof rice - ₦2,500\nZobo: 500\nSaturday 20th December, 11am\nVenue: Civic Centre, Ibadan\n₦15,000\n20% OFF this week\nCall 0800 000 0000" });
  assert.equal(c.headline, "Our Menu");
  assert.deepEqual(c.items, [{ name: "Jollof rice", price: "₦2,500" }]);
  assert.match(c.date, /Saturday 20th December/); assert.match(c.venue, /Civic Centre/); assert.equal(c.offer, "₦15,000");
  assert.deepEqual(c.phones, ["0800 000 0000"]); assert.ok(c.details.includes("20% OFF this week") || c.offer);
  assert.equal(readContent({ words: "Christmas Cake Promo\n20% OFF" }).headline, "Christmas Cake Promo", "the first line stays the headline");
});

test("every category has at least 15 layouts at every size", () => {
  for (const [k, c] of Object.entries(CATEGORIES)) for (const s of c.sizes) assert.ok(structuresFor(k, s).length >= 15, `${k} ${s}: ${structuresFor(k, s).length}`);
});

test("a pool: 6 different layouts (sets of 6), colours and looks vary, real editable text, allowed fonts, nothing off the page", async () => {
  const p = await buildPool(flyer, { category: "flyer", size: "post", photos: ["/assets/samples-photos/cake.webp"] });
  assert.equal(p.candidates.length, 6);
  assert.equal(new Set(p.candidates.map((c) => c.structure)).size, 6, "no two designs share a layout");
  assert.ok(new Set(p.candidates.map((c) => c.look + "/" + c.palette + "/" + c.mode)).size >= 5, "colours vary");
  assert.ok(new Set(p.candidates.map((c) => c.fontNames.join("+"))).size >= 3, "typography varies");
  for (const c of p.candidates) {
    const t = texts(c);
    assert.ok(t.some((o) => /0810\s838\s3146/.test(o.text.replace(/ /g, " "))), `${c.id}: the phone number is real text`);
    assert.ok(t.some((o) => /Christmas Cake Promo/i.test(o.text.replace(/\n/g, " "))), `${c.id}: headline`);
    assert.ok(!c.data.objects.some((o) => o.type === "Image" && !o.slot), "no flattened pictures of text");
    for (const o of t) {
      assert.ok(LAYOUT_FONTS[o.fontFamily], `${c.id}: font ${o.fontFamily} is allowed`);
      assert.ok(o.left >= -1 && o.left + o.width <= p.width + 1 && o.top >= -1, `${c.id}: ${o.name} inside the page`);
      for (const line of o.text.split("\n")) assert.ok(textWidth(line, o.fontSize, o.fontFamily, o.fontWeight, false) <= o.width * 1.02 || line.length < 4, `${c.id}: "${line}" fits its box`);
    }
    assert.ok(new Set(t.map((o) => o.fontFamily)).size <= 2, `${c.id}: at most 2 fonts`);
  }
});

test("more designs than samples: 'Generate more' gives new layouts; logos go far beyond the 18 instant ones", async () => {
  const a = await buildPool(flyer, { category: "flyer", size: "a4" });
  const b = await buildPool(flyer, { category: "flyer", size: "a4", exclude: a.candidates.map((c) => c.structure), attempt: 1 });
  const all = [...a.candidates, ...b.candidates];
  assert.equal(new Set(all.map((c) => c.structure)).size, all.length, "the second batch never repeats a layout");
  assert.ok(all.length >= 12, "far more than the 3 flyer samples");
  const logos = new Set();
  for (const [i, name] of ["Grace Pharmacy", "Ola Homes", "Bright Academy", "Kassy Treats"].entries()) {
    const p = await buildPool({ business: name, what: ["pharmacy", "real estate", "school", "bakery"][i], words: name }, { category: "logo", size: "logo", count: 12 });
    for (const c of p.candidates) logos.add(c.structure + "|" + c.look + "|" + c.palette);
    assert.ok(p.candidates.every((c) => texts(c).some((o) => o.name === "Business name")), "the name is real text");
  }
  assert.ok(logos.size > 18, `${logos.size} different logos`);
});

test("the customer's own colours stay the same across their designs while layouts change", async () => {
  assert.equal(brandPalette("wine and gold").dark, "#5B1A2A");
  const p = await buildPool({ ...flyer, colours: "wine and gold" }, { category: "post", size: "square" });
  assert.ok(p.brand && p.candidates.every((c) => c.palette === "brand"));
  assert.equal(new Set(p.candidates.map((c) => c.structure)).size, p.candidates.length);
  const same = await buildPool(flyer, { category: "post", size: "square", count: 3, brand: { look: p.candidates[0].look, palette: 0, fonts: 0 }, exclude: p.candidates.map((c) => c.structure) });
  assert.equal(new Set(same.candidates.map((c) => c.look)).size, 1, "'3 more in this style' keeps the look");
});

test("variety guard: layouts + looks picked for recent customers of the same business type are avoided", async () => {
  const p1 = await buildPool({ ...flyer, words: flyer.words + "\nNew branch" }, { category: "flyer", size: "post" });
  for (const c of p1.candidates.slice(0, 4)) await logPick({ type: p1.businessType, category: "flyer", structure: c.structure, look: c.look });
  const p2 = await buildPool({ ...flyer, words: flyer.words + "\nNew branch" }, { category: "flyer", size: "post" });
  const used = new Set(p1.candidates.slice(0, 4).map((c) => c.structure + "|" + c.look));
  assert.ok(p2.candidates.filter((c) => used.has(c.structure + "|" + c.look)).length === 0, "no repeated layout + look pair");
  const rep = await varietyReport();
  const f = rep.find((r) => r.category === "flyer");
  assert.ok(f.layouts >= 15 && f.received30 >= 4 && !f.warn);
});

test("adding a look adds options and removes none; only allowed fonts can be saved", async () => {
  const before = (await varietyReport()).find((r) => r.category === "flyer").combinations;
  const looks = await getLooks();
  await saveLook({ ...looks[0], key: "test-look", name: "Test look", status: "approved", builtin: false });
  const after = (await varietyReport()).find((r) => r.category === "flyer").combinations;
  assert.ok(after > before);
  assert.equal((await getLooks()).length, looks.length + 1);
  await assert.rejects(saveLook({ ...looks[0], key: "bad", fonts: [{ head: "Comic Sans MS", body: "Inter" }] }), /commercial-safe/);
});

test("admin API: staff build a pool; only the owner edits looks; nothing is sent to the customer", async () => {
  const sentBefore = h.sent.length;
  const r = await h.action({ action: "engine_pool", category: "menu", size: "a4", brief: { business: "Mama Put", what: "restaurant", words: "Our Menu\nJollof rice - ₦2,500\nZobo - ₦500\nCall 0800 000 0000" } });
  assert.equal(r.status, 200, r.text); assert.equal(r.json.candidates.length, 6);
  assert.ok(r.json.candidates.every((c) => texts(c).some((o) => o.name === "Item price" && o.text === "₦2,500")), "prices are exact, real text");
  assert.equal((await h.action({ action: "engine_pool", category: "flyer", size: "post", brief: { words: "" } })).status, 400);
  const looks = await h.action({ action: "engine_looks" });
  assert.equal(looks.status, 200); assert.ok(looks.json.looks.length >= 15); assert.ok(looks.json.report.length === Object.keys(CATEGORIES).length);
  assert.equal((await h.action({ action: "engine_look_status", key: "luxury", status: "approved" })).json.looks.find((L) => L.key === "luxury").status, "approved");
  assert.equal(h.sent.length, sentBefore, "no email or message goes to a customer");
  assert.deepEqual((await h.action({ action: "engine_cats", size: "a4" })).json.categories.map((c) => c.key), ["flyer", "menu", "letterhead"]);
});
