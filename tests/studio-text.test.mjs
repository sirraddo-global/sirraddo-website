// Phase 10: the design studio's text rules (run in Node against assets/studio.js itself).
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";

function studio() {
  const win = {};
  const ctx = { window: win, document: { createElement: () => ({ getContext: () => null, style: {} }), fonts: null, head: { appendChild() {} }, addEventListener() {} }, navigator: {}, setTimeout, console, CanvasRenderingContext2D: function () {}, Image: function () {}, URL, Promise };
  ctx.CanvasRenderingContext2D.prototype = {};
  vm.createContext(ctx);
  vm.runInContext(readFileSync(new URL("../assets/studio.js", import.meta.url), "utf8"), ctx);
  return win.SirStudio;
}
const S = studio();

test("badges never end with a stray comma (FROM ₦3,500, → FROM ₦3,500), for any price", () => {
  assert.equal(S.guess({ words: "Ramadan Kareem\nIftar packs from ₦3,500, delivered", business: "Kassy" }).offer, "FROM ₦3,500");
  assert.equal(S.guess({ words: "Big sale\nShoes now ₦25,000. Hurry", business: "X" }).offer, "₦25,000");
  assert.equal(S.guess({ words: "Land for sale\nOutright ₦3.5M, 6 months plan", business: "X" }).offer, "₦3.5M");
  assert.equal(S.guess({ words: "Promo\nOnly ₦1,250,000.50; call now", business: "X" }).offer, "₦1,250,000.50");
  for (const w of ["from ₦3,500,", "₦500.", "₦2,000:", "₦10,000 -"]) assert.doesNotMatch(S.guess({ words: "Sale\n" + w, business: "X" }).offer, /[,.:\-]$/, w);
});

test("the same line is never printed twice on one design (body and contact line)", () => {
  const words = "3-Day Power & Prophetic Conference\nTheme: Open Doors · Fri 20 – Sun 22 Nov · 5pm daily · 20 Agodi Road, Ibadan · Free bus pick-up available\n20 Agodi Road, Ibadan · Free bus pick-up available";
  const g = S.guess({ words, business: "Grace Assembly" });
  const lines = g.details.split("\n");
  assert.equal(lines.filter((l) => /Agodi/.test(l)).length, 1, g.details);
  assert.equal(new Set(lines).size, lines.length, "no repeated lines");
  // The contact line drops the place when the body already has it.
  const m = S.parseMenu({ words, business: "Grace Assembly" });
  assert.ok(m.place, "a place was found");
  const contact = S.withPlace("Call / WhatsApp: 08000000000", m.place, [g.headline, g.details].join("\n"));
  assert.doesNotMatch(contact, /Agodi|bus pick-up/, contact);
  assert.equal(S.withPlace("Call: 0800", "Bodija, Ibadan", "Fresh cakes daily"), "Call: 0800  ·  Bodija, Ibadan", "a new place is still added");
});

test("details crammed on one line with dots or bars become separate lines", () => {
  const g = S.guess({ words: "Royal Palm Estate, Akobo\n600sqm dry land with C of O · Outright: ₦3.5M | 6-month plan available · Free site inspection every Saturday, 10am", business: "Crestline" });
  assert.deepEqual(g.details.split("\n"), ["600sqm dry land with C of O", "Outright: ₦3.5M", "6-month plan available", "Free site inspection every Saturday, 10am"]);
});

test("Ramadan and Sallah are separate seasons; the old combined pack counts as Sallah", () => {
  assert.equal(S.seasonOf("Ramadan pack"), "ramadan");
  assert.equal(S.seasonOf("Sallah (Eid) pack"), "sallah");
  assert.equal(S.seasonOf("Ramadan & Sallah pack"), "sallah");
});

test("packs: Ramadan and Sallah sold separately; Sallah also around Eid-el-Kabir; old orders still recognised", async () => {
  const G = await import("../api/_lib/graphics.mjs");
  assert.equal(G.quickByInterest("Ramadan pack").key, "ramadan");
  assert.equal(G.quickByInterest("Sallah (Eid) pack").key, "sallah");
  assert.equal(G.quickByInterest("Ramadan & Sallah pack").key, "sallah", "orders made before the split");
  const sal = G.quickByInterest("Sallah (Eid) pack");
  assert.equal(G.inSeason(sal, "2027-03-10"), true); assert.equal(G.inSeason(sal, "2027-05-15"), true); assert.equal(G.inSeason(sal, "2027-04-10"), false);
  assert.doesNotMatch(G.quickByInterest("Ramadan pack").ask.join(" "), /Eid|Sallah/);
  assert.doesNotMatch(sal.ask.join(" "), /Ramadan|iftar/i);
});

test("design samples audit: words the customer typed are kept (?, !, 'phone' as a word)", () => {
  const g = S.guess({ words: "Buying land? Check the title first\nC of O, survey and deed checks", business: "Adebayo & Co." });
  assert.equal(g.headline, "Buying land?");
  assert.match(g.details, /Check the title first/);
  assert.match(S.guess({ words: "New and UK-used phones\nSwap your old phone", business: "Gadget" }).details, /Swap your old phone$/m);
  assert.doesNotMatch(S.guess({ words: "Fresh bread\nCall 08012345678", business: "X" }).details, /call/i, "the word before a number still goes");
  const m = S.parseMenu({ words: "Our products:\nFast charger – ₦6,500\nPhone pouch – ₦3,000\nScreen guard – ₦2,500\nPower bank – ₦18,000", business: "Gadget" });
  assert.ok(m.items.some((x) => /^Phone pouch/.test(x)), m.items.join(" | "));
});

test("a menu only when it is one: prices, a list heading or short names; event and property details stay a flyer", () => {
  const is = (words) => S.isMenu(S.parseMenu({ words, business: "X" }));
  assert.equal(is("Owambe night\nSaturday 9 Jan, 8pm\nVenue: Jogor Centre\nDress code: all white\nTables from ₦50,000\nGate fee ₦5,000"), false);
  assert.equal(is("3-Day Power & Prophetic Conference\nTheme: Open Doors\nFri 8 – Sun 10 Jan, 5pm daily\nFree bus pick-up available\nAll are welcome"), false);
  assert.equal(is("Admission is in progress\nCreche, Nursery and Primary\nSmall classes, qualified teachers\nSchool bus available"), false);
  assert.equal(is("Price list:\nJollof rice – ₦3,500\nFried rice – ₦4,000\nAmala & ewedu – ₦2,500\nChapman – ₦1,500"), true);
  assert.equal(is("Our services:\nKnotless braids\nWig install\nPedicure\nLashes"), true);
  assert.equal(is("Shirts\nTrousers\nDuvets\nCurtains"), true);
});
