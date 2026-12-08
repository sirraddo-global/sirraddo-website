// Phase 6: the orders board (one-tap moves), and no delivery before payment unless the owner overrides it on purpose
// (with a reason, recorded on the order). Later parts: private links (approval, delivery), files, reminders, alerts.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startHarness } from "./harness.mjs";

let h;
before(async () => { h = await startHarness(); });
after(async () => { await h.close(); });

export async function quickOrder(h, name = "Bisi", price = 5000) {
  const id = (await h.action({ action: "create", name, contact: "08000000000", interest: "Flyer design", details: "ORDER: Flyer design\nBusiness name: Bisi Cakes\nWords to put on it:\nChristmas sale" })).json.id;
  await h.admin("PATCH", "/api/requests", { id, quote_amount: price });
  return id;
}

test("board: one tap moves an order; Delivered is blocked until paid; the owner's override needs a reason and is recorded", async () => {
  const id = await quickOrder(h);
  const mv = (to, extra = {}) => h.action({ action: "desk_move", id, to, ...extra });
  assert.equal((await mv("waiting")).json.row.desk.waiting, true);
  let r = (await mv("progress")).json.row;
  assert.equal(r.job_stage, "designing"); assert.equal(r.desk.waiting, false);
  assert.equal((await mv("approval")).json.row.job_stage, "options");
  // Not paid: no delivery, from the board or the stage buttons.
  const blocked = await mv("delivered");
  assert.equal(blocked.status, 409); assert.match(blocked.json.error, /Not paid yet: ₦5,000/);
  assert.equal((await h.admin("PATCH", "/api/requests", { id, job_stage: "done" })).status, 409);
  assert.match((await mv("delivered", { override_unpaid: true, override_reason: "" })).json.error, /Write why/);
  r = (await mv("delivered", { override_unpaid: true, override_reason: "Regular customer, pays Friday" })).json.row;
  assert.equal(r.job_stage, "done");
  assert.ok(r.desk.history.some((x) => x.what === "override" && /pays Friday/.test(x.text) && x.at), "the override is recorded");
  assert.ok(r.desk.history.some((x) => x.what === "stage" && /For approval → Delivered/.test(x.text)));
  // Paid: delivers with no questions.
  const id2 = await quickOrder(h, "Tola");
  await h.admin("PATCH", "/api/requests", { id: id2, payments: [{ date: "2026-12-08", amount: 5000, kind: "project" }] });
  assert.equal((await h.action({ action: "desk_move", id: id2, to: "delivered" })).status, 200);
  assert.equal((await h.action({ action: "desk_move", id: id2, to: "nowhere" })).status, 400);
});
