// Staff & sales records for Online Stores: staff logins (temporary password, forced change, expiry), positions and
// permissions (checked on the server), sales with staff and branch, refunds, reports, the audit log, the Branches
// add-on (only SIRRADDO switches it; limit; off keeps everything) and chat control.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startHarness } from "./harness.mjs";

let h;
before(async () => { h = await startHarness(); });
after(async () => { await h.close(); });

const J = { "content-type": "application/json" };
const cred = (u, p) => ["ou", Buffer.from(u).toString("base64url"), Buffer.from(p).toString("base64url")].join(".");
const my = (c) => (action, body = {}) => h.call("POST", "/api/mystore", { action, ...body }, { ...J, authorization: "Bearer " + c });
const login = async (u, p) => { const r = await my(cred(u, p))("session"); return r.status === 200 ? r.json.token : null; };

async function makeStore(name) {
  const brief = { business_name: name, whatsapp: "08000000000", products: [{ name: "Meat pie", price: "₦1,000", stock: "10" }, { name: "Zobo", price: "₦500" }] };
  const id = (await h.action({ action: "create", name: name + " Owner", contact: "08000000000", interest: "Online Store" })).json.id;
  await h.sql(`UPDATE customer_requests SET brief = $1::jsonb WHERE id = $2`, [JSON.stringify(brief), id]);
  const k = (await h.action({ action: "store_login", id, do: "create", username: name.replace(/\W/g, "").toLowerCase() })).json;
  const t0 = await login(k.login.username, k.password);
  const t = (await my(t0)("my_password", { current: k.password, password: "ownerpass123" })).json.token;
  return { id, owner: my(t) };
}
// A staff member logs in with the temporary password and chooses their own.
async function staffLogin(k, pw = "staffpass123") {
  const t0 = await login(k.username, k.password);
  assert.ok(t0, "the temporary password logs in");
  const r = await my(t0)("my_password", { current: k.password, password: pw });
  assert.equal(r.status, 200, r.text);
  return my(r.json.token);
}
const pos = async (owner, name) => (await owner("staff")).json.positions.find((p) => p.name === name).id;

test("staff module: SIRRADDO switches it on; staff logins with a forced password change and expiry", async () => {
  const { id, owner } = await makeStore("Mama Put");
  assert.equal((await owner("staff")).status, 409, "off until SIRRADDO switches it on");
  const me0 = (await owner("me")).json;
  assert.equal(me0.staffModule, false);
  assert.equal((await h.action({ action: "store_staff_admin", id, do: "module", on: true })).json.module, true);

  const s = (await owner("staff")).json;
  assert.deepEqual(s.positions.map((p) => p.name), ["Owner", "Cashier / Sales attendant", "Supervisor", "Store manager"], "default positions");
  assert.deepEqual(s.branches, [], "no branch talk while Branches is off");

  const k = (await owner("staff_add", { name: "Ade Bello", phone: "08000000000", position_id: await pos(owner, "Cashier / Sales attendant") })).json;
  assert.match(k.password, /^sgl-/); assert.equal(k.temp_days, 7);
  assert.match(k.username, /^ade\./);
  // Before choosing a password nothing else opens.
  const t0 = await login(k.username, k.password);
  const me = (await my(t0)("me")).json;
  assert.equal(me.me.must_change, true); assert.equal(me.me.kind, "staff");
  assert.equal((await my(t0)("sale_items")).status, 403);
  assert.match((await my(t0)("my_password", { current: k.password, password: "short" })).json.error, /8 characters/);
  const ade = await staffLogin(k);
  assert.equal(await login(k.username, k.password), null, "the temporary password stops working once changed");
  assert.ok(await login(k.username, "staffpass123"));
  assert.equal((await ade("me")).json.me.position, "Cashier / Sales attendant");

  // A new temporary password from the owner forces another change; an unused one expires after 7 days.
  const k2 = (await owner("staff_reset", { id: k.staff.id })).json;
  assert.equal(await login(k.username, "staffpass123"), null, "the old password stops working");
  const t2 = await login(k.username, k2.password);
  assert.equal((await my(t2)("me")).json.me.must_change, true);
  await h.sql(`UPDATE store_staff SET temp_expires = now() - interval '1 minute' WHERE id = $1`, [k.staff.id]);
  assert.equal(await login(k.username, k2.password), null, "expired");
  assert.equal((await my(t2)("me")).status, 401, "its session stops too");

  // Disabled: can't log in; records stay.
  const k3 = (await owner("staff_reset", { id: k.staff.id })).json;
  await staffLogin({ username: k.username, password: k3.password }, "another123");
  assert.equal((await owner("staff_update", { id: k.staff.id, active: false })).status, 200);
  assert.equal(await login(k.username, "another123"), null);
  assert.equal((await owner("staff")).json.staff.find((x) => x.id === k.staff.id).active, false);

  // Module off: staff can't log in at all (nothing deleted).
  await owner("staff_update", { id: k.staff.id, active: true });
  assert.ok(await login(k.username, "another123"));
  await h.action({ action: "store_staff_admin", id, do: "module", on: false });
  assert.equal(await login(k.username, "another123"), null);
  await h.action({ action: "store_staff_admin", id, do: "module", on: true });
  assert.ok(await login(k.username, "another123"));
});

test("permissions are checked on the server; position changes take effect and are logged; nobody gives more than they have", async () => {
  const { id, owner } = await makeStore("Iya Basira");
  await h.action({ action: "store_staff_admin", id, do: "module", on: true });
  const cashier = await staffLogin((await owner("staff_add", { name: "Chioma", position_id: await pos(owner, "Cashier / Sales attendant") })).json);
  // Cashier: sells; no manager pages, even by calling the server directly.
  for (const a of ["staff", "staff_add", "positions_save", "audit", "payments", "export", "customers", "orders", "reports"]) assert.equal((await cashier(a, { name: "x" })).status, 403, a);
  assert.equal((await cashier("save", { products: { 0: { price: "1" } } })).status, 403, "can't change prices");
  const sale = await cashier("sale", { items: [{ i: 0, q: 2 }], pay: "cash" });
  assert.equal(sale.status, 200, sale.text);
  assert.equal(sale.json.order.total, 2000);
  assert.equal(sale.json.order.staff_name, "Chioma");
  assert.ok(sale.json.order.branch_id, "every sale has a branch");
  assert.equal((await h.sql(`SELECT brief FROM customer_requests WHERE id = $1`, [id]))[0].brief.products[0].stock, "8", "stock comes off");
  assert.equal((await cashier("sale", { items: [{ i: 0, q: 1 }], discount_pct: 5 })).status, 403, "no discounts for a cashier");
  assert.equal((await cashier("refund", { ref: sale.json.order.ref, amount: 100 })).status, 403);
  // Own sales only.
  const mine = (await cashier("sales", { period: "day" })).json;
  assert.equal(mine.own, true); assert.equal(mine.totals.net, 2000);

  // Promoted to Supervisor: discounts up to 10%, refunds, all sales. Takes effect on the next action.
  const chioma = (await owner("staff")).json.staff.find((x) => x.name === "Chioma");
  assert.equal((await owner("staff_update", { id: chioma.id, position_id: await pos(owner, "Supervisor") })).status, 200);
  assert.equal((await cashier("sale", { items: [{ i: 1, q: 2 }], discount_pct: 20 })).status, 403, "over the 10% limit");
  const d = await cashier("sale", { items: [{ i: 1, q: 2 }], discount_pct: 10, pay: "pos" });
  assert.equal(d.status, 200, d.text); assert.equal(d.json.order.discount, 100); assert.equal(d.json.order.total, 900);
  const rf = await cashier("refund", { ref: sale.json.order.ref, amount: 500, reason: "one was cold" });
  assert.equal(rf.status, 200, rf.text); assert.equal(rf.json.order.refunded, 500);
  assert.equal((await cashier("refund", { ref: sale.json.order.ref, amount: 9999 })).status, 400, "not more than was paid");
  assert.equal((await cashier("orders")).status, 200);

  // The owner's own counter sale, then the report per staff and CSV.
  assert.equal((await owner("sale", { items: [{ i: 1, q: 1 }] })).status, 200);
  const rep = (await owner("sales", { period: "month" })).json;
  assert.equal(rep.totals.net, 2000 - 500 + 900 + 500);
  assert.deepEqual(rep.byStaff.map((x) => [x.staff, x.net]).sort(), [["Chioma", 2400], ["Iya Basira", 500]].sort());
  assert.match((await owner("sales_csv", { period: "day" })).json.csv, /^Period,Staff,Sales,Gross/);
  assert.equal((await owner("sales", { staff_id: chioma.id })).json.totals.net, 2400, "filter by staff");

  // The audit log: position change (from, to, who, when), sale, discount, refund.
  const log = (await owner("audit")).json.log;
  const pc = log.find((a) => a.action === "position_change");
  assert.equal(pc.detail.from, "Cashier / Sales attendant"); assert.equal(pc.detail.to, "Supervisor"); assert.ok(pc.who && pc.at);
  for (const a of ["sale", "refund", "staff_add"]) assert.ok(log.some((x) => x.action === a), a);
  assert.ok(log.some((x) => x.action === "sale" && x.detail.discount === 100), "the discount is in the log");
  assert.ok(!log.some((x) => /module_on/.test(x.action)), "SIRRADDO's switches aren't in the owner's log");

  // Owner-only positions; a staff manager can't give more than they have.
  assert.equal((await cashier("positions_save", { name: "Boss", perms: { sell: true } })).status, 403);
  const lead = (await owner("positions_save", { name: "Shift lead", perms: { sell: true, staff: true, own_sales: true } })).json.position;
  const lt = await staffLogin((await owner("staff_add", { name: "Musa", position_id: lead.id })).json);
  assert.equal((await lt("staff_add", { name: "Tunde", position_id: await pos(owner, "Supervisor") })).status, 403, "Supervisor has more than a shift lead");
  const ok = await lt("staff_add", { name: "Tunde", position_id: await pos(owner, "Cashier / Sales attendant") });
  assert.equal(ok.status, 200, ok.text);
  assert.equal((await lt("staff_update", { id: chioma.id, active: false })).status, 403, "can't touch someone above them");
  const musa = (await owner("staff")).json.staff.find((x) => x.name === "Musa");
  assert.equal((await lt("staff_update", { id: musa.id, position_id: await pos(owner, "Store manager") })).status, 403, "can't promote themselves");
  // Price changes are logged.
  const mgr = await staffLogin((await owner("staff_add", { name: "Bola", position_id: await pos(owner, "Store manager") })).json);
  assert.equal((await mgr("save", { products: { 1: { price: "₦600" } }, details: { phone: "1" } })).status, 200);
  assert.ok((await owner("audit")).json.log.some((a) => a.action === "price_change" && /Zobo: price/.test(a.detail.change) && a.who === "Bola"));
  assert.notEqual((await owner("products")).json.details.phone, "1", "a manager can't change shop details");
});

test("branches: only SIRRADDO switches them on, the limit holds, staff see only their branch, and off keeps everything", async () => {
  const { id, owner } = await makeStore("Bukka Hut");
  await h.action({ action: "store_staff_admin", id, do: "module", on: true });
  // Off: no branches, even calling the server directly.
  assert.equal((await owner("branch_add", { name: "Bodija" })).status, 403);
  assert.equal((await owner("me")).json.branchesOn, false);
  // On with a limit of 2 (Main + 1).
  const st = (await h.action({ action: "store_staff_admin", id, do: "branches", on: true, limit: 2 })).json;
  assert.equal(st.branches.on, true); assert.equal(st.branches.limit, 2); assert.ok(st.branches.on_at);
  const bod = (await owner("branch_add", { name: "Bodija" })).json.branch;
  assert.match((await owner("branch_add", { name: "Ring Road" })).json.error, /allows 2 branches/);
  const main = (await owner("staff")).json.branches.find((b) => b.main);
  // A Bodija supervisor sees only Bodija's orders and sales.
  const k = (await owner("staff_add", { name: "Ngozi", position_id: await pos(owner, "Supervisor"), branch_ids: [bod.id] })).json;
  const ng = await staffLogin(k);
  const s1 = await ng("sale", { items: [{ i: 1, q: 1 }] });
  assert.equal(s1.json.order.branch_id, bod.id);
  assert.equal((await ng("sale", { items: [{ i: 1, q: 1 }], branch_id: main.id })).status, 403, "can't sell for another branch");
  const s2 = await owner("sale", { items: [{ i: 0, q: 1 }], branch_id: main.id });
  assert.equal(s2.json.order.branch_id, main.id);
  const seen = (await ng("orders", { status: "" })).json.orders.map((o) => o.ref);
  assert.ok(seen.includes(s1.json.order.ref)); assert.ok(!seen.includes(s2.json.order.ref), "main branch orders are hidden from Bodija staff");
  assert.equal((await ng("refund", { ref: s2.json.order.ref, amount: 100 })).status, 403);
  assert.equal((await ng("sales", {})).json.totals.net, 500);
  assert.equal((await owner("sales", { branch_id: bod.id })).json.totals.net, 500, "per branch for the owner");
  assert.equal((await owner("sales", {})).json.totals.net, 1500, "all branches");
  // The limit is only yours.
  assert.equal((await owner("store_staff_admin", { id, do: "branches", limit: 10 })).status, 400, "not a My store action");
  // Off: everything kept, the store is one shop again, no new branches.
  await h.action({ action: "store_staff_admin", id, do: "branches", on: false });
  assert.equal((await owner("branch_add", { name: "Ring Road" })).status, 403);
  assert.deepEqual((await owner("staff")).json.branches, []);
  assert.equal((await h.sql(`SELECT COUNT(*)::int AS n FROM store_branches WHERE request_id = $1`, [id]))[0].n, 2, "nothing deleted");
  assert.ok((await ng("orders", { status: "" })).json.orders.some((o) => o.ref === s2.json.order.ref), "one shop: everyone sees everything");
  // On again: restored.
  await h.action({ action: "store_staff_admin", id, do: "branches", on: true });
  assert.equal((await owner("staff")).json.branches.length, 2);
  assert.ok(!(await ng("orders", { status: "" })).json.orders.some((o) => o.ref === s2.json.order.ref));
  // For billing: who switched it, when, the limit.
  const log = (await h.action({ action: "store_staff_admin", id, do: "log" })).json.log.map((a) => a.action);
  assert.ok(log.includes("branches_on") && log.includes("branches_off"));
  const all = (await h.action({ action: "store_staff_admin", do: "all" })).json.stores.find((x) => x.id === id);
  assert.equal(all.branches.on, true); assert.equal(all.branches.limit, 2);
});

test("chat control: the Change with chat panel sets up staff through the checked functions", async () => {
  const { id, owner } = await makeStore("Kemi Kitchen");
  await h.action({ action: "store_staff_admin", id, do: "module", on: true });
  const prev = globalThis.fetch;
  globalThis.fetch = async (u, o) => {
    if (String(u).includes("generativelanguage") && String(o?.body || "").includes("Staff & sales records")) {
      const reply = JSON.stringify({ understood: "Add three staff and a position.", steps: [
        { do: "add_staff", name: "Ade", position: "Cashier / Sales attendant" }, { do: "add_staff", name: "Chioma" }, { do: "add_staff", name: "Musa", position: "cashier" },
        { do: "add_position", name: "Floor supervisor", perms: ["sell", "discount", "own_sales"], discount_max: 10 },
        { do: "change_position", staff: "Chioma", position: "Store manager" }, { do: "add_branch", name: "Bodija" }, { do: "report", period: "week", range: "this_week" }, { do: "read_password", staff: "Ade" }], not_done: [] });
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: reply }] }, finishReason: "STOP" }] }), { status: 200 });
    }
    return prev(u, o);
  };
  try {
    const r = await h.action({ action: "site_chat", id, message: "add staff Ade, Chioma, Musa; create a position called Floor supervisor that can give discounts up to 10%; change Chioma to store manager; show each person's sales this week" });
    assert.equal(r.status, 200, r.text);
    const st = r.json.staff;
    assert.equal(st.logins.length, 3, "three new logins with temporary passwords, shown once");
    assert.ok(st.logins.every((l) => /^sgl-/.test(l.password)));
    assert.ok(st.results.some((x) => x.ok && /Floor supervisor/.test(x.text)));
    assert.ok(st.results.some((x) => !x.ok && /branch/i.test(x.text)), "branches are off: refused");
    assert.ok(st.results.some((x) => !x.ok && /unknown step/.test(x.text)), "no step can read passwords");
    assert.ok(st.report);
    const staff = (await owner("staff")).json.staff;
    assert.equal(staff.find((x) => x.name === "Chioma").position, "Store manager");
    assert.equal(staff.find((x) => x.name === "Musa").position, "Cashier / Sales attendant");
    const fl = (await owner("staff")).json.positions.find((p) => p.name === "Floor supervisor");
    assert.deepEqual(fl.perms, { sell: true, discount: true, discount_max: 10, own_sales: true });
  } finally { globalThis.fetch = prev; }
});
