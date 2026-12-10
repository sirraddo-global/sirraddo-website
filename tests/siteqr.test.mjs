// 🔳 Every live website (mini website, own domain or theirname.sirraddo.com.ng) gets a QR code of its address:
// in the handover pack (picture + download) and in admin (download / share).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startHarness } from "./harness.mjs";
let h;
before(async () => { h = await startHarness(); });
after(async () => { await h.close(); });

test("website QR code: in the handover pack, downloadable as a PNG, and from admin", async () => {
  const id = (await h.action({ action: "create", name: "Bola Cakes", contact: "08000000000", business: "Bola Cakes", interest: "Mini website" })).json.id;
  await h.sql(`UPDATE customer_requests SET quote_amount = 10000, payments = '[{"date":"2026-12-01","amount":10000,"kind":"project"}]'::jsonb, website_url = 'https://bolacakes.sirraddo.com.ng', live_on = '2026-12-10', status = 'won' WHERE id = $1`, [id]);
  const t = (await h.action({ action: "doc_link", id })).json.doc_token;
  const page = (await h.call("GET", `/doc?t=${t}&type=handover`)).text;
  assert.match(page, /Your website's QR code/); assert.match(page, /bolacakes\.sirraddo\.com\.ng/);
  assert.match(page, new RegExp(`/doc\\?t=${t}&amp;qr=1&amp;dl=1`));
  const r = await fetch(`${h.base}/doc?t=${t}&qr=1&dl=1`);
  assert.equal(r.status, 200); assert.equal(r.headers.get("content-type"), "image/png");
  assert.match(r.headers.get("content-disposition"), /bolacakes\.sirraddo\.com\.ng-qr-code\.png/);
  const png = Buffer.from(await r.arrayBuffer()); assert.equal(png.subarray(1, 4).toString(), "PNG"); assert.ok(png.length > 500);
  assert.equal((await fetch(`${h.base}/doc?t=nope&qr=1`)).status, 404);
  const a = (await h.action({ action: "site_qr", id })).json; assert.equal(a.url, "https://bolacakes.sirraddo.com.ng"); assert.match(a.png, /^data:image\/png;base64,/);
  const none = (await h.action({ action: "create", name: "X", contact: "08000000001", interest: "Mini website" })).json.id;
  assert.match((await h.action({ action: "site_qr", id: none })).json.error, /website address/);
});
