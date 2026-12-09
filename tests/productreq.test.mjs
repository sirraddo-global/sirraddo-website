// New product requests: the client sends a new product (with photos); it never goes live by itself. Admin sets a fee
// and sends a payment link; after Paystack confirms, admin adds it (and the website is republished).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ffmpeg from "ffmpeg-static";
import { startHarness, PAYSTACK_KEY } from "./harness.mjs";
import { buildSiteModel } from "../api/_lib/sitegen.mjs";

let h;
before(async () => { h = await startHarness(); });
after(async () => { await h.close(); });
const signed = (obj) => { const body = JSON.stringify(obj); return [body, { "content-type": "application/json", "x-paystack-signature": createHmac("sha512", PAYSTACK_KEY).update(body).digest("hex") }]; };
const dir = mkdtempSync(join(tmpdir(), "pr-test-"));
const jpg = () => { const f = join(dir, "a.jpg"); execFileSync(ffmpeg, ["-loglevel", "error", "-y", "-f", "lavfi", "-i", "testsrc=s=900x700", "-frames:v", "1", f]); return readFileSync(f); };
const brief = async (id) => (await h.sql(`SELECT brief, brief_files FROM customer_requests WHERE id = $1`, [id]))[0];

async function client(b) {
  const id = (await h.action({ action: "create", name: "Kassy", contact: "08108383146", interest: "Business website", email: "kassy@gmail.com" })).json.id;
  await h.sql(`UPDATE customer_requests SET brief = $1::jsonb, status = 'won' WHERE id = $2`, [JSON.stringify({ business_name: "Kassy Treats", gbp_category: "Bakery", description: "Bakery", phone: "08108383146", ...b }), id]);
  const path = "/manage?" + (await h.action({ action: "manage_link", id })).json.url.split("?")[1];
  return { id, path };
}
const sendNew = (path, fields) => fetch(h.base + path + "&newproduct=1", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(fields) }).then(async (r) => ({ status: r.status, j: await r.json() }));
const sendPhoto = (path, id, buf) => fetch(h.base + path + "&preq=" + id, { method: "POST", headers: { "content-type": "application/octet-stream" }, body: buf }).then(async (r) => ({ status: r.status, j: await r.json() }));

test("menu site: request → nothing live → fee + pay link → paid by Paystack → admin adds it", async () => {
  const { id, path } = await client({ services: [{ name: "Meatpie", price: "1500" }] });
  assert.match((await h.call("GET", path)).text, /＋ Add a new item/);
  assert.equal((await sendNew(path, { name: "" })).status, 400);
  const sent = await sendNew(path, { name: "Chocolate cake", price: "15000", price_note: "from", details: "8 inch, 3 days notice" });
  assert.equal(sent.status, 200);
  assert.equal((await sendPhoto(path, sent.j.id, Buffer.from("<svg onload=alert(1)></svg>"))).status, 400, "unsafe file refused");
  assert.equal((await sendPhoto(path, sent.j.id, jpg())).status, 200);
  assert.equal((await brief(id)).brief.services.length, 1, "nothing goes live by itself");
  assert.match((await h.call("GET", path)).text, /Chocolate cake<\/b><br><small>Waiting for SIRRADDO/);

  assert.equal((await h.action({ action: "preq_fee", fee: "abc" })).status, 400);
  assert.equal((await h.action({ action: "preq_fee", fee: "1500" })).json.defaultFee, 1500, "your standard fee is saved");
  let list = (await h.action({ action: "preq_list" })).json;
  assert.equal(list.defaultFee, 1500);
  const pr = list.requests.find((x) => x.request_id === id);
  assert.equal(pr.status, "new"); assert.equal(pr.photos.length, 1); assert.ok(list.counts.new >= 1);
  const q = (await h.action({ action: "preq_quote", id: pr.id, fee: 1000, note: "Includes the photo edit." })).json;
  assert.match(q.link, /\/pay\?t=[^&]+&for=extra-p\d+[a-z0-9]+/);
  assert.match((await h.call("GET", path)).text, /Waiting for payment · ₦1,000.*Pay ₦1,000/s, "the owner sees the cost and a Pay button");

  // Pay through the normal /pay page and Paystack.
  const t = new URL(q.link).searchParams.get("t"), want = new URL(q.link).searchParams.get("for");
  const start = await h.call("POST", "/api/pay", { t, email: "kassy@gmail.com", for: want, agree: true });
  assert.equal(start.status, 200, JSON.stringify(start.json));
  const [body, headers] = signed({ event: "charge.success", data: { reference: new URL(start.json.url).searchParams.get("ref") } });
  assert.equal((await h.call("POST", "/api/paystack-webhook", body, headers)).status, 200);
  list = (await h.action({ action: "preq_list" })).json;
  assert.equal(list.requests.find((x) => x.id === pr.id).status, "paid");
  const row = await h.row(id);
  assert.ok(row.payments.some((p) => p.kind === "extra" && p.amount === 1000), "recorded as a payment, not towards the project");
  assert.equal((await h.call("POST", "/api/pay", { t, email: "kassy@gmail.com", for: want })).status, 409, "can't be paid twice");

  // Admin corrects the name and adds it.
  const added = (await h.action({ action: "preq_add", id: pr.id, edits: { name: "Chocolate cake (8 inch)" } })).json; assert.ok(added.requests, JSON.stringify(added));
  assert.ok(added.requests.every((x) => x.id !== pr.id), "no longer open");
  const b = (await brief(id)).brief;
  assert.equal(b.services[1].name, "Chocolate cake (8 inch)"); assert.equal(b.services[1].price_note, "from"); assert.ok(b.services[1].photo.thumb && b.services[1].photo.large);
  assert.equal(b.menu_layout, "list", "the photo shows (names-only menus switch to small photos)");
  const site = buildSiteModel({ ...(await h.row(id)), brief: b, brief_files: {} });
  assert.equal(site.services[1].priceText, "from ₦15,000");
  assert.match((await h.call("GET", path)).text, /On your website ✓/);
  assert.equal((await h.action({ action: "preq_add", id: pr.id })).status, 400, "not added twice");
});

test("store: free request is added as a product with its photo; decline; daily limit", async () => {
  const { id, path } = await client({ products: [{ name: "Ankara gown", price: "20000" }] });
  const s = await sendNew(path, { name: "Lace blouse", price: "12000", category: "Tops", details: "Sizes S-XL" });
  await sendPhoto(path, s.j.id, jpg());
  let pr = (await h.action({ action: "preq_list" })).json.requests.find((x) => x.request_id === id && x.name === "Lace blouse");
  const free = (await h.action({ action: "preq_quote", id: pr.id, fee: 0 })).json;
  assert.equal(free.requests.find((x) => x.id === pr.id).status, "paid", "₦0 = free, ready to add");
  await h.action({ action: "preq_add", id: pr.id });
  const { brief: b, brief_files: f } = await brief(id);
  const p = b.products.find((x) => x.name === "Lace blouse");
  assert.equal(p.details, "Sizes S-XL"); assert.equal(p.category, "Tops"); assert.ok(p.photo);
  assert.ok(f.product_photos.some((x) => x.url === p.photo), "the photo is in the product photos list");
  const site = buildSiteModel({ ...(await h.row(id)), brief: b, brief_files: f });
  assert.ok(site.products.some((x) => x.name === "Lace blouse"));

  const d = await sendNew(path, { name: "Fake designer bag" });
  pr = (await h.action({ action: "preq_list" })).json.requests.find((x) => x.id === d.j.id);
  await h.action({ action: "preq_quote", id: pr.id, fee: 500 });
  await h.action({ action: "preq_decline", id: pr.id, note: "We can't list copies of brands." });
  assert.match((await h.call("GET", path)).text, /Not added · We can(&#39;|')t list copies of brands/);
  assert.ok(!((await h.row(id)).desk?.extras || []).some((e) => e.label.includes("Fake designer bag")), "the unpaid charge is removed");
  for (let i = 0; i < 8; i++) await sendNew(path, { name: "Item " + i });
  assert.equal((await sendNew(path, { name: "One too many" })).status, 429);
});
