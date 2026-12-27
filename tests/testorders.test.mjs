import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startHarness } from "./harness.mjs";
let h;
before(async () => { h = await startHarness(); });
after(async () => { await h.close(); });

test("test orders: one of each kind like a real order, no email, ₦0; remove takes only them and their files", async () => {
  const real = (await h.action({ action: "create", name: "Real Customer", contact: "08000004460", interest: "Flyer design", details: "ORDER: Flyer design" })).json.id;
  const list = await h.action({ action: "test_orders" });
  assert.equal(list.status, 200, list.text);
  const kinds = list.json.kinds.map((k) => k.key);
  assert.deepEqual(kinds, ["flyer", "social", "card", "logo", "brand", "invite", "xmas", "launch", "menu", "custom"]);
  const ids = [];
  for (const k of kinds) {
    const m = await h.action({ action: "test_orders", make: k });
    assert.equal(m.status, 200, k + ": " + m.text);
    const r = m.json.row; ids.push(r.id);
    assert.match(r.name, /^🧪 TEST /); assert.equal(r.email || "", ""); assert.equal(Number(r.quote_amount || 0), 0);
    assert.ok(r.desk.test); assert.match(r.details, /^ORDER: /);
    if (["flyer", "social", "xmas", "launch", "menu"].includes(k)) assert.match(r.details, /• cake\.webp: http/, k + " has photos");
    if (["flyer", "social", "invite", "xmas"].includes(k)) assert.deepEqual(r.desk.addons, ["animated"], k + " is animated");
  }
  // A file and a check on one test order, removed with it.
  const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
  await h.action({ action: "desk_file", id: ids[0], kind: "final", name: "t-flyer-final.png", data: png });
  await h.action({ action: "procheck", id: ids[0], part: "pictures" });
  const rm = await h.action({ action: "test_orders", remove: true });
  assert.equal(rm.status, 200, rm.text); assert.equal(rm.json.removed, kinds.length); assert.ok(rm.json.files >= 1);
  const left = await h.sql("SELECT id FROM customer_requests WHERE id = ANY($1)", [ids]);
  assert.equal(left.length, 0);
  assert.equal((await h.sql("SELECT key FROM settings WHERE key LIKE $1", [`_procheck_${ids[0]}%`])).length, 0, "its checks are gone");
  assert.ok(await h.row(real), "the real order stays");
});
