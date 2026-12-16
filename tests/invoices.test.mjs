// SIRRADDO Invoices (Phase 17): sign-up and login, letterhead and bank details, quotes and invoices with VAT and
// discount, numbering, the free plan's 5 invoices a month, the customer's link (accept, "I've paid", pay online
// through the business's OWN Paystack key), payments, balances, receipts (COPY), who owes me, Pro plan payment to
// SIRRADDO and the agent's 10% on the first payment, and admin.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startHarness, PAYSTACK_KEY } from "./harness.mjs";
import { toKobo, totals, normPhone } from "../api/_lib/invoices.mjs";

let h;
before(async () => { h = await startHarness(); });
after(async () => { await h.close(); });

const J = { "content-type": "application/json" };
const app = (tok) => async (action, body = {}) => (await h.call("POST", "/api/invoices", { action, ...body }, { ...J, ...(tok ? { authorization: "Bearer " + tok } : {}) }));
const pub = async (action, body) => (await h.call("POST", "/api/inv", { action, ...body }, J));
let n = 0;
async function business(extra = {}) {
  n++;
  const r = await app()("signup", { name: `Ade Catering ${n}`, phone: `0803000000${n}`, password: "cater1234", ...extra });
  assert.equal(r.status, 200, r.text);
  return { token: r.json.token, call: app(r.json.token), id: r.json.business.id };
}

test("money and phone helpers", () => {
  assert.equal(toKobo("₦1,250.50"), 125050);
  assert.equal(toKobo(""), 0);
  assert.throws(() => toKobo("abc"));
  assert.deepEqual(totals([{ qty: 2, price: 500000 }, { qty: 1, price: 100000 }], 100000, 7.5), { subtotal: 1100000, vat: 75000, total: 1075000 });
  assert.equal(normPhone("+234 803 000 0001"), "08030000001");
});

test("sign up, log in, wrong password, profile with letterhead and bank", async () => {
  const b = await business();
  assert.equal((await app()("signup", { name: "Again", phone: "08030000001", password: "cater1234" })).status, 409);
  assert.equal((await app()("login", { phone: "0803 000 0001", password: "nope12345" })).status, 401);
  assert.equal((await app()("login", { phone: "+2348030000001", password: "cater1234" })).status, 200);
  assert.equal((await app("bad")("me")).status, 401);
  const p = (await b.call("profile", { letterhead: "ADE CATERING\nBodija, Ibadan\n08000000000", footer: "RC 123456", bank: { bank: "GTBank", number: "0123456789", name: "Ade Catering" }, vat_pct: 7.5 })).json.business;
  assert.equal(p.letterhead.split("\n").length, 3);
  assert.equal(p.bank.number, "0123456789");
  assert.equal((await b.call("profile", { bank: { number: "123" } })).status, 400);
  const me = (await b.call("me")).json;
  assert.equal(me.plan.pro, false);
  assert.equal(me.plan.left, 5);
});

test("quote → customer accepts → invoice; payments, balance, receipts with COPY, who owes me", async () => {
  const b = await business();
  await b.call("profile", { bank: { bank: "GTBank", number: "0123456789", name: "Ade Catering" } });
  const q = (await b.call("doc_save", { doc: { kind: "quote", customer: { name: "Mrs Bello", phone: "08000000000" }, items: [{ desc: "Jollof rice (50 plates)", qty: 50, price: "3,000" }, { desc: "Small chops", qty: 1, price: "40,000" }], discount: "10,000", vat_pct: 0 } })).json.doc;
  assert.equal(q.number.slice(0, 9), "QUO-" + new Date().getFullYear() + "-");
  assert.equal(q.total, toKobo("180,000"));
  assert.equal(q.state, "open");
  // The customer's page shows the quote with an Accept button and no SIRRADDO branding apart from the free line.
  const page = await h.call("GET", `/i/${q.token}`);
  assert.equal(page.status, 200);
  assert.match(page.text, /QUOTATION/);
  assert.match(page.text, /Accept this quote/);
  assert.match(page.text, /Made with/);
  assert.equal((await h.call("GET", "/i/not-a-real-token-xxxxxxxxx")).status, 404);
  const acc = (await pub("accept", { t: q.token })).json;
  assert.match(acc.url, /^\/i\/[\w-]+\?done=accept$/);
  const invToken = acc.url.slice(3, acc.url.indexOf("?"));
  const qAfter = (await b.call("doc", { id: q.id })).json.doc;
  assert.equal(qAfter.state, "accepted");
  const inv = (await b.call("doc", { id: qAfter.invoice_id })).json.doc;
  assert.equal(inv.kind, "invoice");
  assert.equal(inv.from_quote, q.id);
  assert.equal(inv.total, q.total);
  assert.equal((await pub("accept", { t: q.token })).json.url, acc.url); // accepting twice gives the same invoice
  // The customer says "I've paid by transfer"; the business confirms it as a payment.
  assert.equal((await pub("claim", { t: invToken, amount: "500,000" })).status, 400); // more than the balance
  assert.equal((await pub("claim", { t: invToken, amount: "100,000", name: "Bello A." })).status, 200);
  const sum1 = (await b.call("me")).json.summary;
  assert.equal(sum1.claims.length, 1);
  assert.equal(sum1.owed, toKobo("180,000"));
  const p1 = (await b.call("pay_add", { id: inv.id, payment: { amount: "100,000", method: "transfer", claim_id: sum1.claims[0].id } })).json;
  assert.equal(p1.doc.state, "part");
  assert.equal(p1.doc.balance, toKobo("80,000"));
  assert.equal((await b.call("me")).json.summary.claims.length, 0);
  assert.equal((await b.call("pay_add", { id: inv.id, payment: { amount: "90,000" } })).status, 400); // more than the balance
  // Receipt: original first, COPY when made again more than 10 minutes later.
  const r1 = await h.call("GET", `/i/${invToken}?r=${p1.payment_id}`);
  assert.match(r1.text, /RECEIPT/);
  assert.match(r1.text, /Balance to pay/);
  assert.doesNotMatch(r1.text, /class="copy"/);
  await h.sql(`UPDATE inv_payments SET first_issued_at = now() - interval '11 minutes' WHERE id = $1`, [p1.payment_id]);
  assert.match((await h.call("GET", `/i/${invToken}?r=${p1.payment_id}`)).text, /class="copy"/);
  const p2 = (await b.call("pay_add", { id: inv.id, payment: { amount: "80,000", method: "cash" } })).json;
  assert.equal(p2.doc.state, "paid");
  assert.match((await h.call("GET", `/i/${invToken}?r=${p2.payment_id}`)).text, /Fully paid/);
  assert.equal((await b.call("doc_save", { doc: { id: inv.id, kind: "invoice", customer_id: inv.customer_id, items: [{ desc: "x", qty: 1, price: "1" }] } })).status, 400); // has payments
  assert.equal((await b.call("me")).json.summary.owed, 0);
  // Another business can't see it.
  const other = await business();
  assert.equal((await other.call("doc", { id: inv.id })).status, 404);
});

test("free plan: 5 invoices a month; customer accepting a quote still works; Pro removes the limit; agent gets 10% once", async () => {
  await h.sql(`CREATE TABLE IF NOT EXISTS agents (id SERIAL PRIMARY KEY, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), name TEXT NOT NULL, phone TEXT NOT NULL, email TEXT, city TEXT, pitch TEXT, code TEXT UNIQUE, status TEXT NOT NULL DEFAULT 'pending', pass_hash TEXT, must_change BOOLEAN NOT NULL DEFAULT false, bank JSONB, rate NUMERIC, note TEXT, payout_requested_at TIMESTAMPTZ, last_login_at TIMESTAMPTZ, notified JSONB NOT NULL DEFAULT '{}'::jsonb)`);
  await h.sql(`CREATE TABLE IF NOT EXISTS agent_bonuses (id SERIAL PRIMARY KEY, agent_id INTEGER NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), amount INTEGER NOT NULL, note TEXT)`);
  const [ag] = await h.sql(`INSERT INTO agents (name, phone, code, status) VALUES ('Tola', '08099999999', 'TOLA1', 'active') RETURNING id`);
  const b = await business({ came_from: "agent:tola1" });
  const make = (kind = "invoice") => b.call("doc_save", { doc: { kind, customer: { name: "Customer" }, items: [{ desc: "Work", qty: 1, price: "1000" }] } });
  for (let i = 0; i < 5; i++) assert.equal((await make()).status, 200);
  const sixth = await make();
  assert.equal(sixth.status, 402);
  assert.match(sixth.json.error, /Go Pro/);
  const quote = (await make("quote")).json.doc; // quotes aren't limited
  assert.equal((await b.call("to_invoice", { id: quote.id })).status, 402); // the business can't turn it into a 6th invoice…
  assert.equal((await pub("accept", { t: quote.token })).status, 200); // …but the customer accepting it still works
  // Pro: pay ₦2,000 to SIRRADDO's Paystack, confirm, unlimited.
  const start = (await b.call("pro_start", { period: "month", email: "ade@example.com" })).json;
  assert.match(start.url, /checkout\.paystack\.com/);
  const ref = decodeURIComponent(start.url.split("ref=")[1]);
  assert.match(ref, /^SGLINV\d+-M-/);
  assert.ok(h.paystackCalls.some((c) => c.url.includes("/initialize") && c.auth.includes(PAYSTACK_KEY)));
  const fin = (await b.call("pro_finish", { ref })).json;
  assert.ok(fin.until > new Date().toISOString().slice(0, 10));
  assert.equal(fin.plan.pro, true);
  assert.equal((await make()).status, 200);
  const again = (await b.call("pro_finish", { ref })).json;
  assert.equal(again.already, true);
  const bon = await h.sql(`SELECT * FROM agent_bonuses WHERE agent_id = $1`, [ag.id]);
  assert.equal(bon.length, 1);
  assert.equal(bon[0].amount, 200); // 10% of ₦2,000
  // A second Pro payment: no second commission.
  const ref2 = decodeURIComponent((await b.call("pro_start", { period: "year", email: "ade@example.com" })).json.url.split("ref=")[1]);
  await b.call("pro_finish", { ref: ref2 });
  assert.equal((await h.sql(`SELECT * FROM agent_bonuses WHERE agent_id = $1`, [ag.id])).length, 1);
  // Time runs out: back to the free plan.
  await h.sql(`UPDATE inv_businesses SET pro_until = current_date - 1 WHERE id = $1`, [b.id]);
  assert.equal((await b.call("me")).json.plan.pro, false);
  await h.sql(`UPDATE inv_businesses SET pro_until = current_date + 30 WHERE id = $1`, [b.id]);
  assert.equal((await b.call("me")).json.plan.pro, true);
  // Pro documents carry no "Made with" line.
  assert.doesNotMatch((await h.call("GET", `/i/${quote.token}`)).text, /Made with/);
});

test("pay online goes to the business's OWN Paystack key, never SIRRADDO's", async () => {
  const b = await business();
  assert.equal((await b.call("paystack", { key: "pk_live_nope" })).status, 400);
  assert.equal((await b.call("paystack", { key: "sk_test_BADkeyBADkeyBADkeyBADkey12" })).status, 400);
  const own = "sk_test_ownbusinesskey0123456789abcd";
  const con = (await b.call("paystack", { key: own })).json.business;
  assert.deepEqual(con.paystack, { connected: true, end: own.slice(-4), mode: "test" });
  assert.ok(!JSON.stringify(con).includes(own));
  const inv = (await b.call("doc_save", { doc: { kind: "invoice", customer: { name: "Buyer" }, items: [{ desc: "Cake", qty: 1, price: "25,000" }] } })).json.doc;
  assert.match((await h.call("GET", `/i/${inv.token}`)).text, /Pay online/);
  const calls0 = h.paystackCalls.length;
  const start = (await pub("pay", { t: inv.token, email: "buyer@example.com" })).json;
  const init = h.paystackCalls.slice(calls0).find((c) => c.url.includes("/initialize"));
  assert.ok(init.auth.includes(own));
  assert.ok(!init.auth.includes(PAYSTACK_KEY));
  const ref = decodeURIComponent(start.url.split("ref=")[1]);
  const back = await h.call("GET", `/i/${inv.token}?ref=${encodeURIComponent(ref)}`);
  assert.match(back.text, /Payment received/);
  const d = (await b.call("doc", { id: inv.id })).json.doc;
  assert.equal(d.state, "paid");
  assert.equal(d.payments[0].online, true);
  await h.call("GET", `/i/${inv.token}?ref=${encodeURIComponent(ref)}`); // coming back twice doesn't pay twice
  assert.equal((await b.call("doc", { id: inv.id })).json.doc.payments.length, 1);
});

test("admin: list, free days, pause, password reset, service switch", async () => {
  const b = await business();
  const list = (await h.action({ action: "inv_list" })).json;
  assert.ok(list.businesses.some((x) => x.id === b.id));
  assert.equal(list.on, true);
  const up = (await h.action({ action: "inv_update", id: b.id, give_days: 30 })).json.business;
  assert.equal(up.pro, true);
  const r = (await h.action({ action: "inv_reset", id: b.id })).json;
  assert.match(r.password, /^inv-/);
  assert.equal((await b.call("me")).status, 401); // the old login no longer works
  assert.equal((await app()("login", { phone: r.phone, password: r.password })).status, 200);
  await h.action({ action: "inv_update", id: b.id, active: false });
  assert.equal((await app()("login", { phone: r.phone, password: r.password })).status, 403);
  await h.action({ action: "inv_switch", on: false });
  assert.equal((await app()("signup", { name: "New One", phone: "08077777777", password: "newone1234" })).status, 503);
  assert.equal((await h.call("GET", "/invoices")).status, 200);
  assert.match((await h.call("GET", "/invoices")).text, /aren't open/);
  await h.action({ action: "inv_switch", on: true });
  assert.doesNotMatch((await h.call("GET", "/invoices")).text, /aren't open/);
});

test("owner emails: Monday summary (can be turned off) and Pro ends in 3 days", async () => {
  const { ownerEmails } = await import("../api/_lib/invoices.mjs");
  const { q } = await import("../api/_lib/store.mjs");
  const b = await business({ email: "owner@example.com" });
  await b.call("doc_save", { doc: { kind: "invoice", customer: { name: "Mr Ojo" }, items: [{ desc: "Cake", qty: 1, price: "25,000" }] } });
  const quiet = await business({ email: "quiet@example.com" }); // nothing to report
  const sent = [];
  const send = async (to, subject, html) => { sent.push({ to, subject, html }); return true; };
  // Monday 21 Dec 2026, 07:00 Lagos.
  const monday = new Date("2026-12-21T06:00:00Z");
  await q(`UPDATE inv_businesses SET weekly_sent_on = NULL`);
  const r1 = await ownerEmails(monday, { send, site: "https://x.test" });
  const mine = sent.filter((m) => m.to === "owner@example.com");
  assert.equal(mine.length, 1);
  assert.match(mine[0].subject, /₦25,000 owed/);
  assert.match(mine[0].html, /Mr Ojo/);
  assert.equal(sent.filter((m) => m.to === "quiet@example.com").length, 0);
  assert.ok(r1.weekly >= 1);
  // Not twice the same day; not on other days.
  sent.length = 0;
  await ownerEmails(monday, { send, site: "https://x.test" });
  await ownerEmails(new Date("2026-12-22T06:00:00Z"), { send, site: "https://x.test" });
  assert.equal(sent.filter((m) => /week/i.test(m.subject)).length, 0);
  // Turned off in settings.
  const p = (await b.call("profile", { weekly_email: false })).json.business;
  assert.equal(p.weekly_email, false);
  await ownerEmails(new Date("2026-12-28T06:00:00Z"), { send, site: "https://x.test" });
  assert.equal(sent.filter((m) => m.to === "owner@example.com").length, 0);
  // Pro ending: one heads-up 3 days before.
  await q(`UPDATE inv_businesses SET pro_until = '2027-01-02' WHERE id = $1`, [quiet.id]);
  const d = new Date("2026-12-30T06:00:00Z");
  await ownerEmails(d, { send, site: "https://x.test" });
  await ownerEmails(d, { send, site: "https://x.test" });
  assert.equal(sent.filter((m) => m.to === "quiet@example.com" && /Pro ends/.test(m.subject)).length, 1);
});
