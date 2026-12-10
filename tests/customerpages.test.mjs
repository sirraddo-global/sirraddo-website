// 🎨 Customer-facing upgrades: the order form's live preview uses our design engine; the approval page numbers the
// designs, lets them see each full size and says which one they approve.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startHarness } from "./harness.mjs";
let h;
before(async () => { h = await startHarness(); });
after(async () => { await h.close(); });

test("order form live preview: 3 engine drafts, numbered photo spots for their own photos, no AI, limits", async () => {
  const r = await h.call("POST", "/api/order", { action: "engine_preview", size: "post", words: "Delicious Cakes & Drinks\nSmall chops for every party\nCall 08000000000", business: "Kassy Treats & More", photos: 2 });
  assert.equal(r.status, 200, r.text); assert.equal(r.json.candidates.length, 3);
  const spots = r.json.candidates.flatMap((c) => c.data.objects.filter((o) => o.slot && /photo\.local/.test(o.slot.url || "")).map((o) => o.slot.url));
  assert.ok(spots.every((u) => /photo\.local\/[01]\.jpg$/.test(u)));
  assert.ok(r.json.candidates.every((c) => c.look && c.name && c.data.objects.length));
  const card = await h.call("POST", "/api/order", { action: "engine_preview", size: "card", words: "Adeyemo K.\nManaging Director\n08000000000", business: "Kassy" });
  assert.equal(card.json.width, 1050); assert.ok(card.json.candidates.some((c) => c.back), "a card has a back");
  assert.equal((await h.call("POST", "/api/order", { action: "engine_preview", size: "post" })).status, 400);
});

test("approval page: designs numbered with full-size links; with several, they must say which one they approve", async () => {
  const id = (await h.action({ action: "create", name: "Kassy", contact: "08000000000", interest: "Flyer design" })).json.id;
  const png = Buffer.from("89504e470d0a1a0a0000000d4948445200000001000000010806000000", "hex").toString("base64");
  for (const n of [1, 2]) await h.action({ action: "desk_file", id, kind: "design", name: `flyer-${n}.png`, data: png });
  const t = new URL((await h.action({ action: "desk_approval", id })).json.link).searchParams.get("t");
  const page = (await h.call("GET", `/approve?t=${t}`)).text;
  assert.match(page, /Design 1/); assert.match(page, /Design 2/); assert.match(page, /See it full size/); assert.match(page, /I choose Design 2/); assert.match(page, /What happens next/);
  const J = { "content-type": "application/json" };
  assert.match((await h.call("POST", "/approve", { t, action: "approved" }, J)).json.error, /which design/);
  const ok = await h.call("POST", "/approve", { t, action: "approved", pick: "2" }, J);
  assert.equal(ok.status, 200, ok.text);
  const row = await h.row(id); assert.equal(row.desk.approval.pick.n, 2); assert.match(row.desk.reply.text, /Approved Design 2/);
});
