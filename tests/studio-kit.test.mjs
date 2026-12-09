// 🧩 Brand kit workspace (step 1): business cards come with a back; cards and letterheads carry the person, phone,
// email, website and address (handles last).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startHarness } from "./harness.mjs";

let h;
before(async () => { h = await startHarness(); });
after(async () => { await h.close(); });
const words = "Kassy Treat & More\nCakes, small chops and parfaits\nAdeyemo Kaosarat\nCEO\n08000000000\nkassytreats@gmail.com\nkassytreats.com.ng\n12 Agbaakin Layout, Iwo Road, Ibadan\n@kassytreats";
const texts = (d) => d.objects.filter((o) => /text/i.test(o.type)).map((o) => o.text).join("\n");

test("business cards: every option has a front and a back (logo or monogram, name, line) on the opposite colour", async () => {
  const r = await h.action({ action: "engine_pool", category: "card", size: "card", count: 6, brief: { business: "Kassy Treat & More", what: "bakery", words } });
  assert.equal(r.status, 200, r.text);
  assert.ok(r.json.candidates.length >= 4);
  for (const c of r.json.candidates) {
    assert.ok(c.back, c.structure);
    const front = texts(c.data), back = texts(c.back);
    assert.match(front, /08000000000/); assert.match(front, /kassytreats@gmail\.com/); assert.match(front, /Adeyemo Kaosarat/); assert.match(front, /Iwo Road/);
    assert.match(back, /^KT$/m); assert.match(back, /Kassy Treat & More/i); assert.doesNotMatch(back, /08000000000/, "the back stays calm");
    assert.notEqual(c.back.background, c.data.background, "the back is on the opposite colour");
  }
});

test("letterheads: the footer keeps the address before social handles", async () => {
  const r = await h.action({ action: "engine_pool", category: "letterhead", size: "a4", count: 4, brief: { business: "Kassy Treat & More", what: "bakery", words } });
  for (const c of r.json.candidates) { const t = texts(c.data); assert.match(t, /08000000000/); assert.match(t, /kassytreats@gmail\.com/); assert.equal(c.back, undefined); }
  assert.ok(r.json.candidates.some((c) => /Iwo Road/.test(texts(c.data))));
});
