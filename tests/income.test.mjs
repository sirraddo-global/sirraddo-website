// Phase 7: income boosters. Prices and add-ons from admin (server totals), codes, reminders, paid downloads, printing, packages.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startHarness } from "./harness.mjs";

let h;
before(async () => { h = await startHarness(); });
after(async () => { await h.close(); });
const J = { "content-type": "application/json" };
export const order = (h, body) => h.call("POST", "/api/order", { name: "Ada Obi", contact: "08000000000", ...body }, J);

test("prices and add-ons: edited in admin, totals worked out on the server, each add-on on the invoice, rush changes the deadline", async () => {
  const cat = (await h.action({ action: "catalog_get" })).json;
  assert.equal(cat.prices.flyer, 5000);
  assert.ok(cat.addons.find((a) => a.id === "express").on); assert.equal(cat.addons.find((a) => a.id === "rush24").on, false, "new add-ons start off");
  const addons = cat.addons.map((a) => a.id === "rush24" ? { ...a, on: true, price: 4000 } : a.id === "revisions" ? { ...a, on: true } : a);
  const saved = await h.action({ action: "catalog_save", catalog: { prices: { flyer: 6000 }, addons } });
  assert.equal(saved.status, 200, saved.text);
  assert.match((await h.action({ action: "catalog_save", catalog: { prices: { flyer: "abc" } } })).json.error, /whole number/);
  const pub = (await h.call("GET", "/api/order")).json.catalog;
  assert.equal(pub.prices.flyer, 6000); assert.ok(pub.addons.some((a) => a.id === "rush24"));
  assert.ok(!pub.addons.some((a) => a.id === "source"), "switched-off add-ons aren't offered");
  // The browser's price is ignored; unknown / switched-off / other-service add-ons are ignored.
  const o = await order(h, { service: "Flyer design", words: "Christmas sale this weekend", extras: ["rush24", "revisions", "source", "nope"], total: 10, price: 1 });
  assert.equal(o.status, 200, o.text);
  const id = Number(o.json.ref.replace(/\D/g, ""));
  let r = await h.row(id);
  assert.equal(r.quote_amount, 6000 + 4000 + 2000);
  assert.deepEqual(r.desk.lines.map((l) => [l.label, l.amount]), [["Flyer design", 6000], ["Rush delivery (24 hours)", 4000], ["2 extra revisions", 2000]]);
  assert.equal(r.desk.rush, true); assert.equal(r.desk.extra_revisions, 2);
  assert.match(r.details, /Extras: Rush delivery \(24 hours\) \(\+₦4,000\), 2 extra revisions \(\+₦2,000\) · Total ₦12,000/);
  const inv = await h.call("GET", `/doc?t=${r.doc_token}&type=invoice`);
  assert.match(inv.text, /Rush delivery \(24 hours\)/); assert.match(inv.text, /2 extra revisions/);
  // Rush: once paid, the promised date is 1 working day away (normal flyers: 2).
  await h.admin("PATCH", "/api/requests", { id, payments: [{ date: "2026-12-08", amount: 12000, kind: "project" }] });
  r = await h.row(id);
  const { addWorkdays } = await import("../api/_lib/graphics.mjs");
  assert.equal(r.deliver_by, addWorkdays(new Date(Date.now() + 3600000).toISOString().slice(0, 10), 1));
  // Logos don't get flyer-only add-ons.
  const l = await order(h, { service: "Logo design", business: "Ada Foods", words: "", extras: ["express"], contact: "08000000001" });
  assert.equal((await h.row(Number(l.json.ref.replace(/\D/g, "")))).quote_amount, 20000);
  // Staff can't change prices.
  assert.equal((await h.call("POST", "/api/requests", { action: "catalog_get" }, J)).status, 401);
});
