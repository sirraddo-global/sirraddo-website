// Phase 9: smart picture matching (labels saved once, matching rules, manual override, low-confidence fallback).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startHarness } from "./harness.mjs";

let h, P;
before(async () => { h = await startHarness(); P = await import("../api/_lib/pictures.mjs"); });
after(async () => { await h.close(); });
const J = { "content-type": "application/json" };
// A tiny PNG header with a real width and height (enough for the size check; the AI is faked in tests).
const png = (w, h2) => { const b = Buffer.alloc(33); Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b); b.writeUInt32BE(13, 8); b.write("IHDR", 12); b.writeUInt32BE(w, 16); b.writeUInt32BE(h2, 20); return b; };
const put = async (name, w = 1200, hh = 1200) => ({ name, url: (await globalThis.__TEST_BLOB__.put(name, png(w, hh), { contentType: "image/png" })).url });
let ip = 0;
async function order(service, words, files) {
  const o = await h.call("POST", "/api/order", { service, words, name: "Pic Test", contact: "0800000" + String(1000 + ip), files }, { ...J, "x-forwarded-for": "10.20.0." + (++ip) });
  assert.equal(o.status, 200, o.text);
  const id = Number(o.json.ref.replace(/\D/g, ""));
  await P.runMatching(id); // the order already started it in the background; this waits for it (same lock)
  return { id, t: o.json.track.split("t=")[1] };
}

test("labels are saved once per picture; the cake flyer gets the cake picture, never the logo or the first upload", async () => {
  const files = [await put("IMG_logo.png"), await put("chinchin-pack.png"), await put("birthday-cake.png", 1600, 1600), await put("whatsapp-screen.png")];
  const calls0 = globalThis.__PIC_CALLS__ || 0;
  const { id } = await order("Flyer design", "10% off all cakes this December! Order your birthday cake now.", files);
  const rows = await h.sql(`SELECT url, label, score FROM picture_labels WHERE request_id = $1 ORDER BY url`, [id]);
  assert.equal(rows.length, 4);
  assert.deepEqual(rows.map((x) => x.label).sort(), ["cake", "chinchin", "logo", "screenshot"]);
  assert.equal(globalThis.__PIC_CALLS__ - calls0, 1, "one AI call for the whole order");
  const v = (await h.action({ action: "pic_view", id })).json;
  assert.equal(v.designs.length, 1);
  assert.equal(v.designs[0].url, files[2].url, "cake picture chosen");
  assert.equal(v.designs[0].topic, "cake"); assert.equal(v.designs[0].confidence, "high");
  assert.match(v.designs[0].why, /cake/);
  assert.equal(v.usage.used >= 4, true, "counted against the daily limit");
  // Re-running doesn't label again.
  await h.action({ action: "pic_rerun", id });
  assert.equal(globalThis.__PIC_CALLS__ - calls0, 1, "labels reused, no new AI call");
});

test("matching rules: logos, screenshots and documents are never chosen; quality decides between matches; packs rotate", async () => {
  // Pure rules first.
  const pics = [
    { url: "u1", name: "a.jpg", label: "logo", score: 0.99 }, { url: "u2", name: "b.jpg", label: "screenshot", score: 0.99 },
    { url: "u3", name: "c.jpg", label: "cake", score: 0.4, confidence: 0.9 }, { url: "u4", name: "d.jpg", label: "cake", score: 0.9, confidence: 0.9 },
    { url: "u5", name: "e.jpg", label: "drink", score: 0.7, confidence: 0.9 },
  ];
  const d = (i, text) => ({ i, title: `Post ${i + 1}`, text, context: "" });
  const m = P.matchDesigns(pics, [d(0, "Fresh cakes daily"), d(1, "Chocolate cake promo"), d(2, "Cold zobo drinks"), d(3, "We are open on Sunday")]);
  assert.equal(m[0].url, "u4", "best quality cake first");
  assert.equal(m[1].url, "u3", "second cake post rotates to the other cake picture");
  assert.equal(m[2].url, "u5");
  assert.equal(m[3].confidence, "low", "nothing fits → low confidence");
  assert.ok(!["u1", "u2"].includes(m[3].url), "never a logo or screenshot");
  assert.equal(m[3].url, "u4", "best-quality usable picture");
  assert.ok(m.every((x) => !["u1", "u2"].includes(x.url)));
  // No labels at all (AI off or failed) → ask; never the first picture.
  const un = P.matchDesigns(pics.map(({ label, ...p }) => p), [d(0, "cakes")]);
  assert.equal(un[0].url, null); assert.equal(un[0].confidence, "ask");
  // A social pack through the API: each post gets its own matching picture.
  const files = [await put("logo.png"), await put("cake-1.png"), await put("zobo-drink.png"), await put("cake-2-sharp.png")];
  const { id } = await order("Social media designs", "Post 1: Fresh cakes for your birthday\nPost 2: Chilled zobo drink for the heat\nPost 3: Wedding cakes on order", files);
  const v = (await h.action({ action: "pic_view", id })).json;
  assert.equal(v.designs.length, 3);
  assert.equal(v.designs[1].url, files[2].url, "drink post gets the drink");
  assert.ok([files[1].url, files[3].url].includes(v.designs[0].url) && [files[1].url, files[3].url].includes(v.designs[2].url));
  assert.notEqual(v.designs[0].url, v.designs[2].url, "two cake posts use different cake pictures");
  assert.equal(v.designs[0].url, files[3].url, "sharper cake first");
});

test("manual choice wins and is remembered; re-label by hand; customer picks on the order page when unsure; AI failure asks", async () => {
  const files = [await put("photo1.png"), await put("photo2-cake.png"), await put("photo3-cake.png")];
  const { id, t } = await order("Social media designs", "Post 1: Cakes for Christmas\nPost 2: Our cakes are fresh\nPost 3: Open on weekends", files);
  let v = (await h.action({ action: "pic_view", id })).json;
  const post3 = v.designs.find((x) => x.i === 2);
  assert.equal(post3.confidence, "low");
  assert.ok(v.ask.includes(2), "low confidence is offered for a choice");
  // Admin chooses photo3 for post 1 and remembers it for cakes.
  v = (await h.action({ action: "pic_choose", id, i: 0, url: files[2].url, remember: true })).json;
  assert.equal(v.designs[0].url, files[2].url); assert.equal(v.designs[0].manual, true);
  assert.equal(v.rules.cake, files[2].url);
  assert.equal(v.designs[1].url, files[2].url, "remembered for every cake design");
  v = (await h.action({ action: "pic_rerun", id })).json;
  assert.equal(v.designs[0].url, files[2].url, "manual choice survives a re-run");
  assert.equal((await h.action({ action: "pic_choose", id, i: 0, url: "https://evil.example/x.png" })).status, 400, "only this order's pictures");
  // Re-label by hand: photo1 is really a drink.
  v = (await h.action({ action: "pic_label", id, url: files[0].url, label: "drink" })).json;
  assert.equal(v.pictures.find((p) => p.url === files[0].url).label, "drink");
  assert.equal(v.pictures.find((p) => p.url === files[0].url).manual, true);
  // Customer: the order page offers the choice; their pick wins.
  assert.match((await h.call("GET", `/track?t=${t}`)).text, /id="pics"/);
  const C = (b) => h.call("POST", "/api/order", { t, ...b }, { ...J, "x-forwarded-for": "10.21.0.1" });
  const opts = (await C({ action: "pic_options" })).json;
  assert.ok(opts.ask.includes(2));
  assert.ok(opts.pictures.length >= 2 && opts.pictures.every((p) => !["logo", "screenshot"].includes(p.label)));
  const picked = (await C({ action: "pic_pick", i: 2, url: files[1].url })).json;
  assert.equal(picked.designs.find((x) => x.i === 2).url, files[1].url);
  assert.ok(!picked.ask.includes(2), "answered");
  assert.equal((await h.call("POST", "/api/order", { t: t.slice(0, -2) + "zz", action: "pic_options" }, J)).status, 404);
  // AI fails → nothing labelled → we ask (never the first picture).
  globalThis.__PIC_FAIL__ = true;
  try {
    const f2 = [await put("aaa.png"), await put("bbb-cake.png")];
    const o2 = await order("Flyer design", "Cakes for every party, order now please", f2);
    const v2 = (await h.action({ action: "pic_view", id: o2.id })).json;
    assert.equal(v2.designs[0].url, null); assert.equal(v2.designs[0].confidence, "ask");
    assert.match(v2.note, /couldn't label/);
  } finally { globalThis.__PIC_FAIL__ = false; }
});

test("daily limit: over the limit we ask instead of labelling; owner can change the limit; staff can't", async () => {
  const s0 = (await h.action({ action: "pic_settings" })).json;
  const used = s0.usage.used;
  assert.equal((await h.action({ action: "pic_settings_save", settings: { daily: used + 1, per_order: 6 } })).status, 200);
  const files = [await put("one-cake.png"), await put("two-drink.png")];
  const o = await order("Flyer design", "Cakes and drinks for your party this weekend", files);
  const v = (await h.action({ action: "pic_view", id: o.id })).json;
  assert.match(v.note, /limit/); assert.equal(v.designs[0].confidence, "ask");
  assert.equal(v.usage.used, used, "nothing counted when not sent");
  assert.equal((await h.action({ action: "pic_settings_save", settings: { daily: 5000 } })).status, 400);
  await h.action({ action: "pic_settings_save", settings: { daily: 100, per_order: 6 } });
  // Privacy wording mentions it.
  assert.match((await h.call("GET", "/privacy")).text, /AI provider once, to label/);
  assert.match((await h.call("GET", "/api/policy")).json.notice, /AI provider to match the right picture/);
});
