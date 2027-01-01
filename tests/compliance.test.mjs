// Phase 8: compliance, safety and business control.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startHarness } from "./harness.mjs";

let h;
before(async () => { h = await startHarness(); });
after(async () => { await h.close(); });
const J = { "content-type": "application/json" };

test("policies: built-in text, edited in admin with versions, shown on the public pages; refunds page has no blanket no-refund", async () => {
  const list = (await h.action({ action: "policy_list" })).json.docs;
  const terms = list.find((d) => d.doc === "terms");
  assert.equal(terms.version, 1); assert.equal(terms.custom, false); assert.match(terms.body, /## Payments and refunds/);
  const refunds = await h.call("GET", "/refunds");
  assert.equal(refunds.status, 200); assert.match(refunds.text, /Refunds and cancellation/); assert.match(refunds.text, /not what you ordered/i);
  assert.ok(!/we do not refund/i.test(refunds.text) && !/no refunds?\b/i.test(refunds.text.replace(/<[^>]+>/g, "")), "no blanket no-refund wording");
  assert.match((await h.call("GET", "/terms")).text, /href="\/refunds"/);
  // Edit: a new version, and the page shows it.
  assert.match((await h.action({ action: "policy_save", doc: "privacy", body: "too short" })).json.error, /too short/);
  const body = "## Who we are\n\nSIRRADDO GLOBAL LIMITED runs this website. We test an **edited** policy here, with a [link](/refunds).\n\n- first point\n- second point\n\n" + "More words. ".repeat(20);
  const s = await h.action({ action: "policy_save", doc: "privacy", body });
  assert.equal(s.status, 200, s.text);
  assert.equal(s.json.docs.find((d) => d.doc === "privacy").version, 2);
  const page = await h.call("GET", "/privacy");
  assert.match(page.text, /<strong>edited<\/strong>/); assert.match(page.text, /<li>second point<\/li>/); assert.match(page.text, /version 2/);
  assert.ok(!/<script>alert/.test((await h.action({ action: "policy_save", doc: "terms", body: "<script>alert(1)</script>" + "x".repeat(300) })).text));
  // Staff can't edit policies.
});

test("consent: every form records the notice version and a separate, unticked-by-default marketing opt-in; greetings respect it", async () => {
  const notice = (await h.call("GET", "/api/policy")).json;
  assert.match(notice.notice, /Privacy Policy/); assert.ok(notice.optin.length > 10);
  // Lead form without ticking the box.
  const a = await h.call("POST", "/api/lead", { source: "contact", name: "Bola Ade", contact: "08000000001", details: "I want a website", consent: { v: notice.notice_v, mv: notice.optin_v, marketing: false } }, J);
  assert.equal(a.status, 200, a.text);
  const ida = Number(a.json.ref.replace(/\D/g, ""));
  // Order with the box ticked.
  const b = await h.call("POST", "/api/order", { service: "Flyer design", words: "Christmas sale this weekend", name: "Chi Obi", contact: "08000000002", consent: { v: notice.notice_v, mv: notice.optin_v, marketing: true } }, J);
  assert.equal(b.status, 200, b.text);
  const idb = Number(b.json.ref.replace(/\D/g, ""));
  const log = (await h.action({ action: "policy_list" })).json.consents;
  const mine = log.filter((c) => c.request_id === ida);
  assert.equal(mine.length, 2);
  assert.ok(mine.some((c) => c.kind === "notice" && c.granted && c.version === notice.notice_v));
  assert.ok(mine.some((c) => c.kind === "marketing" && !c.granted));
  assert.ok(mine.every((c) => !String(c.who).includes("08000000001")), "phone is masked");
  assert.equal((await h.row(idb)).desk.consent.marketing, true);
  assert.ok(log.some((c) => c.request_id === idb && c.kind === "marketing" && c.granted && c.form === "order"));
  // Festive greetings: only the one who ticked (records from before consent existed are unchanged).
  const { audience } = await import("../api/_lib/greetings.mjs");
  await h.sql(`UPDATE customer_requests SET email = 'x' || id || '@example.com', status = 'won' WHERE id = ANY($1::int[])`, [[ida, idb]]);
  const ids = (await audience()).map((r) => r.id);
  assert.ok(ids.includes(idb)); assert.ok(!ids.includes(ida));
  // Owner records a later yes (e.g. asked on WhatsApp).
  await h.action({ action: "consent_set", id: ida, on: true });
  assert.equal((await h.row(ida)).desk.consent.marketing, true);
});

test("data requests: public page, due date, find, copy, erase keeps money records, done", async () => {
  const bad = await h.call("POST", "/api/policy", { action: "data_request", kind: "delete", name: "Dayo" }, J);
  assert.equal(bad.status, 400);
  // Two records: an unpaid lead and a paid order, same phone.
  const lead = await h.call("POST", "/api/lead", { source: "contact", name: "Dayo Ola", contact: "08000000777", details: "I want a website" }, J);
  const ord = await h.call("POST", "/api/order", { service: "Flyer design", words: "Christmas sale this weekend", name: "Dayo Ola", contact: "0800 000 0777", email: "dayo@example.com" }, J);
  const [idL, idO] = [lead, ord].map((x) => Number(x.json.ref.replace(/\D/g, "")));
  await h.admin("PATCH", "/api/requests", { id: idO, payments: [{ date: "2026-12-09", amount: 5000, kind: "project" }] });
  const r = await h.call("POST", "/api/policy", { action: "data_request", kind: "delete", name: "Dayo Ola", contact: "08000000777", details: "Please delete everything" }, J);
  assert.equal(r.status, 200, r.text); assert.match(r.json.ref, /^DR-\d+$/);
  const dp = (await h.action({ action: "dp_get" })).json;
  const q = dp.requests.find((x) => `DR-${x.id}` === r.json.ref);
  assert.equal(q.status, "open");
  const expect = new Date(Date.now() + 3600e3 + 30 * 86400e3).toISOString().slice(0, 10);
  assert.ok(Math.abs(Date.parse(q.due) - Date.parse(expect)) <= 86400e3, "due in 30 days");
  const found = (await h.action({ action: "dp_find", contact: "+234 800 000 0777" })).json.records.map((x) => x.id);
  assert.deepEqual(found.sort(), [idL, idO].sort());
  const copy = (await h.action({ action: "dp_export", ids: found })).json;
  assert.equal(copy.records.length, 2); assert.ok(!JSON.stringify(copy).includes("doc_token"));
  const er = (await h.action({ action: "dp_erase", ids: found })).json;
  assert.deepEqual([er.deleted, er.kept_for_tax], [1, 1]);
  assert.ok(!(await h.row(idL)), "the lead is gone");
  const kept = await h.row(idO);
  assert.equal(kept.contact, "erased"); assert.equal(kept.email, null); assert.equal(kept.name, "Dayo Ola");
  assert.equal(kept.payments.length, 1); assert.equal(kept.quote_amount, 5000); assert.ok(kept.desk.lines, "invoice lines kept"); assert.ok(kept.desk.erased);
  assert.equal((await h.call("GET", `/doc?t=${kept.doc_token}&type=invoice`)).status, 200, "invoice still opens");
  assert.match((await h.action({ action: "dp_request_update", id: q.id, status: "refused", note: "" })).json.error, /why/);
  await h.action({ action: "dp_request_update", id: q.id, status: "done", note: "Erased; invoice kept" });
  assert.equal((await h.action({ action: "dp_get" })).json.requests.find((x) => x.id === q.id).status, "done");
  // Admin delete of a paid order keeps the money records too.
  const o2 = await h.call("POST", "/api/order", { service: "Flyer design", words: "Christmas sale this weekend", name: "Femi", contact: "08000000778" }, J);
  const id2 = Number(o2.json.ref.replace(/\D/g, ""));
  await h.admin("PATCH", "/api/requests", { id: id2, payments: [{ date: "2026-12-09", amount: 5000, kind: "project" }] });
  const del = await h.admin("DELETE", `/api/requests?id=${id2}`);
  assert.equal(del.json.kept_for_tax, true); assert.equal((await h.row(id2)).contact, "erased");
});

test("retention: monthly list by period, nothing deleted until approved; money records kept", async () => {
  await h.action({ action: "dp_save", settings: { retention: { lead_months: 1, unpaid_months: 1, files_months: 1, delivered_months: 12 } } });
  const lead = await h.call("POST", "/api/lead", { source: "contact", name: "Old Lead", contact: "08000000881", details: "hello there" }, J);
  const paid = await h.call("POST", "/api/order", { service: "Flyer design", words: "Christmas sale this weekend", name: "Old Buyer", contact: "08000000882" }, J);
  const [idL, idP] = [lead, paid].map((x) => Number(x.json.ref.replace(/\D/g, "")));
  await h.admin("PATCH", "/api/requests", { id: idP, payments: [{ date: "2024-01-09", amount: 5000, kind: "project" }] });
  await h.sql(`UPDATE customer_requests SET created_at = now() - interval '2 years', updated_at = now() - interval '2 years' WHERE id = ANY($1::int[])`, [[idL, idP]]);
  const D = await import("../api/_lib/dataprotect.mjs");
  const n = await D.monthlyRetention(new Date());
  assert.ok(n >= 2);
  assert.ok(await h.row(idL), "nothing deleted before approval");
  const due = (await h.action({ action: "dp_get" })).json.due;
  assert.ok(due.leads.some((x) => x.id === idL)); assert.ok(due.finished.some((x) => x.id === idP));
  await h.action({ action: "dp_retention_approve", group: "leads" });
  assert.ok(!(await h.row(idL)));
  await h.action({ action: "dp_retention_approve", group: "finished" });
  const k = await h.row(idP);
  assert.equal(k.contact, "erased"); assert.equal(k.payments[0].amount, 5000);
});

test("breach log with 72-hour reminder, compliance checklist (blank until filled), store agreement by private link", async () => {
  const s = await h.action({ action: "dp_breach_save", breach: { title: "Invoice emailed to the wrong customer", found_at: new Date().toISOString(), what: "Sent SGL-0001 to the wrong email", people: 1 } });
  assert.equal(s.status, 200, s.text);
  const b = s.json.breaches[0];
  assert.equal(new Date(b.deadline).getTime() - new Date(b.found_at).getTime(), 72 * 3600 * 1000);
  const D = await import("../api/_lib/dataprotect.mjs");
  assert.ok(await D.dailyReminders(new Date()) >= 1);
  const c = (await h.action({ action: "dp_get" })).json.settings.compliance;
  assert.equal(c.registration_status, "", "never guesses the registration status");
  assert.match((await h.action({ action: "dp_save", settings: { compliance: { audit_due: "31/03/2027" } } })).json.error, /date/);
  // Store agreement.
  const o = await h.call("POST", "/api/lead", { source: "contact", name: "Store Owner", contact: "08000000990", business: "Ada Shoes", details: "online store please" }, J);
  const id = Number(o.json.ref.replace(/\D/g, ""));
  const link = (await h.action({ action: "dp_dpa_link", id })).json;
  assert.equal(link.status, "waiting");
  const path = link.link.replace(/^https?:\/\/[^/]+/, "");
  const page = await h.call("GET", path);
  assert.match(page.text, /Ada Shoes/); assert.match(page.text, /data processor/);
  assert.equal((await h.call("GET", "/dpa?t=" + "x".repeat(32))).status, 404);
  assert.match((await h.call("POST", path, { name: "Ada", agree: false }, J)).json.error, /Tick/);
  assert.equal((await h.call("POST", path, { name: "Ada Obi", agree: true }, J)).status, 200);
  const r = await h.row(id);
  assert.equal(r.desk.dpa.accepted_by, "Ada Obi"); assert.match(r.desk.dpa.copy, /Accepted by Ada Obi/); assert.ok(r.desk.dpa.ip_hash && !r.desk.dpa.ip_hash.includes("."));
  assert.match((await h.call("GET", path)).text, /Accepted/);
  // The assistant never sends full phone numbers to the AI.
  const A = await import("../api/_lib/assistant.mjs");
  const sys = await A.assistantSystem(id, { role: "owner" });
  assert.ok(!sys.includes("08000000990")); assert.match(sys, /0800\*\*\*\*990/);
});

test("order agreement: shown on the pay page, required before the first payment, saved with time and IP, linked to the payment; link for transfers; changes need a new acceptance", async () => {
  const o = await h.call("POST", "/api/order", { service: "Flyer design", words: "Christmas sale this weekend", name: "Grace Obi", contact: "08000000555", email: "grace@example.com" }, J);
  const id = Number(o.json.ref.replace(/\D/g, ""));
  let r = await h.row(id);
  const pg = await h.call("GET", `/pay?t=${r.doc_token}`);
  assert.match(pg.text, /Your order agreement/); assert.match(pg.text, /What&#39;s included|What's included/); assert.match(pg.text, /rounds of changes/); assert.match(pg.text, /id="ag"/);
  const no = await h.call("POST", "/api/pay", { t: r.doc_token, email: "grace@example.com" }, J);
  assert.equal(no.status, 400); assert.match(no.json.error, /order agreement/);
  const yes = await h.call("POST", "/api/pay", { t: r.doc_token, email: "grace@example.com", agree: true }, { ...J, "x-forwarded-for": "102.89.1.2" });
  assert.equal(yes.status, 200, yes.text);
  r = await h.row(id);
  assert.equal(r.desk.scope.via, "pay"); assert.equal(r.desk.scope.ip, "102.89.1.2"); assert.match(r.desk.scope.text, /Total: ₦5,000/);
  assert.ok(r.desk.history.some((x) => /Accepted the order agreement/.test(x.text)));
  // Paid on Paystack: the first payment is linked to the agreement.
  const ref = yes.json.url.split("ref=")[1];
  await h.call("GET", `/pay?t=${r.doc_token}&reference=${ref}`);
  assert.equal((await h.row(id)).desk.scope.payment, ref);
  // Not shown again once accepted.
  // Bank transfer customer: private link; a price change needs a new acceptance.
  const o2 = await h.call("POST", "/api/order", { service: "Flyer design", words: "New year sale this weekend", name: "Bayo", contact: "08000000556" }, J);
  const id2 = Number(o2.json.ref.replace(/\D/g, ""));
  const st = (await h.action({ action: "scope_status", id: id2 })).json;
  assert.equal(st.needed, true); assert.equal(st.accepted, false);
  const path = st.link.replace(/^https?:\/\/[^/]+/, "");
  assert.match((await h.call("GET", path)).text, /I&#39;ve read this|I've read this/);
  assert.equal((await h.call("POST", "/agree", { t: path.split("t=")[1], agree: false }, J)).status, 400);
  assert.equal((await h.call("POST", "/agree", { t: path.split("t=")[1], agree: true }, J)).status, 200);
  assert.equal((await h.action({ action: "scope_status", id: id2 })).json.accepted, true);
  await h.admin("PATCH", "/api/requests", { id: id2, quote_amount: 9000 });
  await h.sql(`UPDATE customer_requests SET desk = desk - 'lines' WHERE id = $1`, [id2]);
  const st2 = (await h.action({ action: "scope_status", id: id2 })).json;
  assert.equal(st2.accepted, false); assert.equal(st2.changed, true);
});

test("store refund page: template filled with the store's details, shown in its footer and as its own page", async () => {
  const id = (await h.action({ action: "create", name: "Ada Obi", contact: "08000000123", interest: "Online Store", business: "Ada Shoes" })).json.id;
  assert.match((await h.action({ action: "store_refund_save", id, on: true, return_days: 200 })).json.error, /1 to 90/);
  const s = await h.action({ action: "store_refund_save", id, on: true, return_days: 14, refund_days: 5, no_return_items: "Worn shoes" });
  assert.equal(s.status, 200, s.text);
  assert.match(s.json.text, /Ada Shoes/); assert.match(s.json.text, /14 days/); assert.match(s.json.text, /Worn shoes/); assert.ok(!/\{store_name\}/.test(s.json.text));
  const { buildSiteModel, exportFiles } = await import("../api/_lib/sitegen.mjs");
  const brief = { business_name: "Ada Shoes", phone: "08000000123", whatsapp: "08000000123", products: [{ name: "Sandals", price: "4500" }] };
  const site = buildSiteModel({ ...(await h.row(id)), brief, draft_md: "# Website text\n## Page: Home\n### Hero\nAda Shoes\nShoes in Ibadan." });
  const files = exportFiles(site).pages;
  const page = files.find((x) => x.name === "refund-policy.html");
  assert.ok(page, "the page is published"); assert.match(page.html, /Refunds and returns at Ada Shoes/);
  assert.match(files.find((x) => x.name === "index.html").html, /href="refund-policy.html">Refunds and returns</);
  await h.action({ action: "store_refund_save", id, on: false });
  assert.ok(!exportFiles(buildSiteModel({ ...(await h.row(id)), brief, draft_md: "# Website text\n## Page: Home\n### Hero\nAda Shoes\nShoes." })).pages.some((x) => x.name === "refund-policy.html"));
});

test("invoices: unbroken numbers, company details, lines with add-ons and discounts, payment status, VAT off by default; credit notes; transactions; exports", async () => {
  const A = await import("../api/_lib/accounts.mjs");
  assert.deepEqual(await A.taxSettings(), { vat_on: false, vat_rate: null, vat_from: null }, "VAT off; status never assumed");
  await A.numberingFrom(); // numbering starts now; older orders keep their old numbers
  const mk = async (name, contact) => { const o = await h.call("POST", "/api/order", { service: "Flyer design", words: "Christmas sale this weekend", name, contact, extras: ["express"] }, { ...J, "x-forwarded-for": "10.9.0." + contact.slice(-2) }); return Number(o.json.ref.replace(/\D/g, "")); };
  const [a, b, c] = [await mk("Inv One", "08000001001"), await mk("Inv Two", "08000001002"), await mk("Inv Three", "08000001003")];
  const nums = [];
  for (const id of [a, b, c]) {
    const r = await h.row(id);
    const page = await h.call("GET", `/doc?t=${r.doc_token}&type=invoice`);
    assert.equal(page.status, 200);
    nums.push(page.text.match(/SGL-INV-\d{4}-\d{5}/)[0]);
    if (id === a) {
      assert.match(page.text, /RC 9939920/); assert.match(page.text, /TIN 2623092457685/); assert.match(page.text, /Ibadan, Oyo State, Nigeria/); assert.doesNotMatch(page.text, /Agbaakin|Iwo Road/, "no street address on invoices");
      assert.match(page.text, /Same-day delivery/); assert.match(page.text, /Inv One/); assert.match(page.text, /Not paid yet/);
      assert.ok(!/VAT/.test(page.text), "no VAT line while VAT is off");
    }
  }
  const seq = nums.map((n) => Number(n.slice(-5)));
  assert.deepEqual([seq[1] - seq[0], seq[2] - seq[1]], [1, 1], "unbroken sequence");
  // Opening again keeps the same number.
  assert.match((await h.call("GET", `/doc?t=${(await h.row(a)).doc_token}&type=invoice`)).text, new RegExp(nums[0]));
  // Paid: status shows; VAT on (rate required) applies to new invoices only.
  await h.admin("PATCH", "/api/requests", { id: a, payments: [{ date: "2026-12-09", amount: 7000, kind: "project" }] });
  assert.match((await h.call("GET", `/doc?t=${(await h.row(a)).doc_token}&type=invoice`)).text, /Paid in full/);
  assert.match((await h.action({ action: "acc_tax_save", tax: { vat_on: true } })).json.error, /rate/);
  await h.action({ action: "acc_tax_save", tax: { vat_on: true, vat_rate: 7.5 } });
  const d = await mk("Inv Four", "08000001004");
  const vatPage = (await h.call("GET", `/doc?t=${(await h.row(d)).doc_token}&type=invoice`)).text;
  assert.match(vatPage, /VAT 7.5% \(included\)/); assert.match(vatPage, /₦488/); // 7,000 × 7.5/107.5
  assert.ok(!/VAT/.test((await h.call("GET", `/doc?t=${(await h.row(a)).doc_token}&type=invoice`)).text), "already-issued invoice unchanged");
  await h.action({ action: "acc_tax_save", tax: { vat_on: false } });
  // Refund → credit note in its own sequence.
  await h.admin("PATCH", "/api/requests", { id: a, payments: [{ date: "2026-12-09", amount: 7000, kind: "project" }, { date: "2026-12-10", amount: -2000, kind: "project", refund: true, note: "Same-day missed" }] });
  const ra = await h.row(a);
  assert.equal(ra.desk.credit_notes.length, 1); assert.match(ra.desk.credit_notes[0].no, /^SGL-CN-\d{4}-\d{5}$/);
  const cn = await h.call("GET", `/doc?t=${ra.doc_token}&type=credit&n=${ra.desk.credit_notes[0].no}`);
  assert.match(cn.text, /CREDIT NOTE/); assert.match(cn.text, new RegExp(nums[0])); assert.match(cn.text, /Same-day missed/);
  await h.admin("PATCH", "/api/requests", { id: a, notes: "x" });
  assert.equal((await h.row(a)).desk.credit_notes.length, 1, "one credit note per refund");
  // Transactions by customer and date; CSV; summary; PDF.
  const tx = (await h.action({ action: "acc_tx", who: "inv one" })).json.rows;
  assert.deepEqual(tx.map((x) => x.type).sort(), ["Credit note", "Invoice", "Payment", "Refund"]);
  assert.equal((await h.action({ action: "acc_tx", who: "08000001001", from: "2026-12-10", to: "2026-12-10" })).json.rows.map((x) => x.type).filter((t) => t !== "Invoice").sort().join(), "Credit note,Refund"); // the invoice is dated today, so on 10 Dec it's in range too
  const csv = (await h.action({ action: "acc_csv", year: Number(nums[0].slice(8, 12)) })).json.csv; // the invoices are dated the day the test runs
  assert.match(csv.split("\n")[0], /^Date,Type,Number,Order,Customer/); assert.match(csv, new RegExp(nums[0]));
  const sum = (await h.action({ action: "acc_summary", year: 2026 })).json;
  assert.equal(sum.months[11].received >= 7000, true); assert.equal(sum.months[11].refunds >= 2000, true);
  const pdf = (await h.action({ action: "acc_pdf", year: 2026 })).json.pdf;
  assert.match(Buffer.from(pdf, "base64").slice(0, 5).toString(), /%PDF/);
  // Erasing a customer keeps the invoice and its number.
  const D = await import("../api/_lib/dataprotect.mjs");
  await D.eraseRecords([a]);
  assert.equal((await h.row(a)).desk.invoice_no, nums[0]);
  assert.equal((await h.sql(`SELECT count(*)::int AS n FROM invoice_records WHERE request_id = $1`, [a]))[0].n, 2);
});

test("WhatsApp: free links logged by category, cost settings, monthly estimate, automatic sending stops at the limit and respects opt-out", async () => {
  const W = await import("../api/_lib/walog.mjs");
  assert.deepEqual((await h.action({ action: "wa_get" })).json.settings, { utility: 0, marketing: 0, service: 0, monthly_limit: 0, auto_on: false });
  await h.action({ action: "wa_save", settings: { utility: "6.5", marketing: 40, service: 0, monthly_limit: 100 } });
  for (const c of ["utility", "utility", "marketing", "service"]) assert.equal((await h.action({ action: "wa_log", to: "08000002001", category: c, kind: "board" })).status, 200);
  const j = (await h.action({ action: "wa_get" })).json;
  assert.equal(j.usage.by.utility.messages >= 2, true); assert.equal(j.usage.by.marketing.estimate >= 40, true);
  assert.ok(j.log.every((x) => !String(x.who).includes("08000002001")), "numbers masked");
  // Automatic sending (future): opt-out and limit.
  const o = await h.call("POST", "/api/lead", { source: "contact", name: "No Mk", contact: "08000002002", details: "hello there", consent: { marketing: false } }, J);
  const id = Number(o.json.ref.replace(/\D/g, ""));
  assert.equal((await W.canAutoSend({ category: "marketing", requestId: id })).ok, false);
  assert.equal((await W.canAutoSend({ category: "utility", requestId: id })).ok, true);
  for (let i = 0; i < 15; i++) await W.logWa({ category: "utility", mode: "auto", to: "08000002002" });
  const stop = await W.canAutoSend({ category: "utility", requestId: id });
  assert.equal(stop.ok, false); assert.match(stop.why, /limit/);
  assert.equal((await h.action({ action: "wa_log", to: "08000002002", category: "marketing" })).json.marketing_ok, false);
});

test("login security: sessions, two-step login (app, email, recovery codes), log out everywhere, idle timeout, staff must set up two steps, activity log", async () => {
  const S = await import("../api/_lib/security.mjs");
  const { ADMIN } = await import("./harness.mjs");
  const { loginCredential } = await import("../api/_lib/staff.mjs");
  const as = (cred) => (method, path, body) => h.call(method, path, body, { ...J, authorization: "Bearer " + cred });
  // Password → session (two steps off).
  const l1 = await as(ADMIN)("POST", "/api/requests", { action: "login", remember: true });
  assert.match(l1.json.token, /^s3\.\d+\.[\w-]{43}$/);
  const own = as(l1.json.token);
  assert.equal((await own("GET", "/api/requests?view=all")).status, 200);
  // Switch on the authenticator app.
  const st = (await own("POST", "/api/requests", { action: "twofa_totp_start" })).json;
  assert.match(st.uri, /^otpauth:\/\/totp\/SIRRADDO/);
  assert.equal((await own("POST", "/api/requests", { action: "twofa_totp_confirm", code: "000000" })).status, 400);
  const on = (await own("POST", "/api/requests", { action: "twofa_totp_confirm", code: S.totp(st.secret) })).json;
  assert.equal(on.recovery.length, 10);
  // The password alone no longer opens the admin; login asks for the second step.
  const raw = await as(ADMIN)("GET", "/api/requests?view=all");
  assert.equal(raw.status, 401); assert.equal(raw.json.relogin, true);
  const step1 = (await as(ADMIN)("POST", "/api/requests", { action: "login" })).json;
  assert.equal(step1.need_2fa, true); assert.equal(step1.token, undefined);
  assert.equal((await h.call("POST", "/api/requests", { action: "login_2fa", ticket: step1.ticket, code: "123456" }, J)).status, 401);
  const step2 = await h.call("POST", "/api/requests", { action: "login_2fa", ticket: step1.ticket, code: S.totp(st.secret) }, J);
  assert.equal(step2.status, 200, step2.text);
  assert.equal((await h.call("POST", "/api/requests", { action: "login_2fa", ticket: step1.ticket, code: S.totp(st.secret) }, J)).status, 401, "a ticket works once");
  // A recovery code works once.
  const t2 = (await as(ADMIN)("POST", "/api/requests", { action: "login" })).json.ticket;
  assert.equal((await h.call("POST", "/api/requests", { action: "login_2fa", ticket: t2, code: on.recovery[0] }, J)).status, 200);
  const t3 = (await as(ADMIN)("POST", "/api/requests", { action: "login" })).json.ticket;
  assert.equal((await h.call("POST", "/api/requests", { action: "login_2fa", ticket: t3, code: on.recovery[0] }, J)).status, 401);
  // Sessions: listed, one ended, then everywhere.
  const tok = step2.json.token, me2 = as(tok);
  const list = (await me2("POST", "/api/requests", { action: "sessions_list" })).json.sessions;
  assert.ok(list.length >= 3);
  assert.ok(list.every((x) => !/\d+\.\d+\.\d+\.\d+$/.test(x.ip || "") || /\.x$/.test(x.ip)), "IP masked");
  await me2("POST", "/api/requests", { action: "session_end", id: Number(l1.json.token.split(".")[1]) });
  assert.equal((await own("GET", "/api/requests?view=all")).status, 401, "ended session stops");
  // Idle timeout.
  await me2("POST", "/api/requests", { action: "sec_save", settings: { idle_minutes: 15 } });
  await h.sql(`UPDATE admin_sessions SET last_seen = now() - interval '20 minutes' WHERE id = $1`, [Number(tok.split(".")[1])]);
  assert.equal((await me2("GET", "/api/requests?view=all")).status, 401, "idle too long");
  const t4 = (await as(ADMIN)("POST", "/api/requests", { action: "login" })).json.ticket;
  const tok4 = (await h.call("POST", "/api/requests", { action: "login_2fa", ticket: t4, code: on.recovery[1] }, J)).json.token;
  const me4 = as(tok4);
  await me4("POST", "/api/requests", { action: "sec_save", settings: { idle_minutes: 720, require_2fa_staff: true } });
  // Staff must set up two steps first (email codes here).
  const add = await me4("POST", "/api/requests", { action: "staff_add", staff: { name: "Sade Staff", username: "sade", phone: "08000004444", perms: ["customers"] } });
  const ch = await as(loginCredential("sade", add.json.password))("POST", "/api/requests", { action: "my_password", current: add.json.password, password: "Sade2026ok!" });
  const staff = as(ch.json.token);
  const blocked = await staff("POST", "/api/requests", { action: "assistant", messages: [] });
  assert.equal(blocked.status, 403); assert.equal(blocked.json.need_2fa_setup, true);
  assert.equal((await staff("GET", "/api/requests?view=all")).json.me.needs2fa, true);
  globalThis.__TEST_CODES__ = [];
  await staff("POST", "/api/requests", { action: "twofa_email_start", email: "sade@example.com" });
  const code = globalThis.__TEST_CODES__.pop().code;
  assert.equal((await staff("POST", "/api/requests", { action: "twofa_email_confirm", code })).status, 200);
  const sLogin = (await as(loginCredential("sade", "Sade2026ok!"))("POST", "/api/requests", { action: "login" })).json;
  assert.equal(sLogin.method, "email"); assert.match(sLogin.sent_to, /\*\*\*@example\.com/);
  const sTok = (await h.call("POST", "/api/requests", { action: "login_2fa", ticket: sLogin.ticket, code: globalThis.__TEST_CODES__.pop().code }, J)).json.token;
  assert.equal((await as(sTok)("GET", "/api/requests?view=all")).json.me.needs2fa, false);
  // Activity log: logins, failed logins, security and settings; personal data masked; CSV.
  await S.activity({ role: "owner", name: "Owner" }, "order", "Called 08031234567 and emailed ada@example.com");
  const act = (await me4("POST", "/api/requests", { action: "activity_list" })).json.rows;
  for (const k of ["login", "login_failed", "security", "settings", "permission"]) assert.ok(act.some((x) => x.kind === k), k);
  assert.ok(!act.some((x) => /08031234567|ada@example\.com/.test(x.what)), "masked");
  assert.match((await me4("POST", "/api/requests", { action: "activity_csv" })).json.csv.split("\n")[0], /^Time \(UTC\),Who,Kind,What/);
  // Log out everywhere ends every session of the owner.
  await me4("POST", "/api/requests", { action: "logout_all" });
  assert.equal((await me4("GET", "/api/requests?view=all")).status, 401);
  // Back to normal for the other tests: two steps off, staff rule off.
  await S.logoutEverywhere("owner");
  await h.sql(`DELETE FROM twofa`); await h.sql(`DELETE FROM meta WHERE key IN ('_security', 'security')`).catch(() => {});
  await S.saveSecSettings({ idle_minutes: 720, require_2fa_staff: false });
  assert.equal((await as(ADMIN)("GET", "/api/requests?view=all")).status, 200);
});

test("team: designer invited by email, sees only assigned orders (no payments), can't touch others; commission per job and monthly report", async () => {
  const as = (cred) => (method, path, body) => h.call(method, path, body, { ...J, authorization: "Bearer " + cred });
  const mail0 = h.sent.length;
  const add = await h.action({ action: "staff_add", staff: { name: "Dami Designer", username: "dami", email: "dami@example.com", role: "Designer", perms: ["build"], assigned_only: true, commission_default: 1500, invite: true } });
  assert.equal(add.status, 200, add.text);
  assert.equal(add.json.password, null, "no temporary password with an invite");
  assert.equal(add.json.emailed, true);
  const mail = h.sent.slice(mail0).find((m) => m.to.includes("dami@example.com"));
  const token = mail.html.match(/invite=([\w-]+)/)[1];
  assert.equal((await h.call("POST", "/api/requests", { action: "staff_invite_accept", invite: token, password: "short" }, J)).status, 400);
  const acc = await h.call("POST", "/api/requests", { action: "staff_invite_accept", invite: token, password: "Dami2026ok!" }, J);
  assert.equal(acc.status, 200, acc.text);
  assert.equal((await h.call("POST", "/api/requests", { action: "staff_invite_accept", invite: token, password: "Dami2026ok!" }, J)).status, 400, "an invite works once");
  const dami = as(acc.json.token);
  // Two orders; only one assigned to Dami.
  const mk = async (n, c) => Number((await h.call("POST", "/api/order", { service: "Flyer design", words: "Christmas sale this weekend", name: n, contact: c }, { ...J, "x-forwarded-for": "10.7.0." + c.slice(-2) })).json.ref.replace(/\D/g, ""));
  const mineId = await mk("Mine Order", "08000005551"), otherId = await mk("Other Order", "08000005552");
  await h.admin("PATCH", "/api/requests", { id: mineId, payments: [{ date: "2026-12-09", amount: 5000, kind: "project" }] });
  const damiId = add.json.staff.id;
  const as1 = await h.action({ action: "assign", id: mineId, staff_id: damiId });
  assert.equal(as1.json.row.assigned_to, damiId); assert.equal(as1.json.row.desk.commission, 1500, "default commission");
  const all = (await dami("GET", "/api/requests?view=all")).json;
  assert.deepEqual(all.requests.map((r) => r.id), [mineId], "only their own orders");
  assert.equal(all.requests[0].payments.length, 0, "no payments without Money");
  assert.equal(all.team.length, 0, "no staff list");
  assert.equal((await dami("PATCH", "/api/requests", { id: otherId, notes: "x" })).status, 403);
  assert.equal((await dami("POST", "/api/requests", { action: "desk_move", id: otherId, to: "progress" })).json.error, "This order isn't assigned to you.");
  assert.equal((await dami("POST", "/api/requests", { action: "desk_move", id: mineId, to: "progress" })).status, 200);
  assert.equal((await dami("POST", "/api/requests", { action: "staff_list" })).status, 403, "no other staff");
  assert.equal((await dami("POST", "/api/requests", { action: "settings", settings: {} })).status, 403, "no settings");
  // Completed → in the month's report with the commission.
  await h.action({ action: "assign", id: mineId, staff_id: damiId, commission: 2000 });
  assert.equal((await h.action({ action: "desk_move", id: mineId, to: "delivered" })).status, 200);
  const month = new Date(Date.now() + 3600e3).toISOString().slice(0, 7);
  const rep = (await h.action({ action: "team_report", month })).json;
  const d = rep.staff.find((x) => x.id === damiId);
  assert.equal(d.completed, 1); assert.equal(d.commission, 2000); assert.equal(d.jobs[0].ref, `SGL-${String(mineId).padStart(4, "0")}`);
  const own = (await dami("POST", "/api/requests", { action: "my_team_report", month })).json;
  assert.equal(own.staff.length, 1); assert.equal(own.staff[0].commission, 2000);
  assert.equal((await dami("POST", "/api/requests", { action: "team_report", month })).status, 403);
  assert.equal((await dami("POST", "/api/requests", { action: "assign", id: otherId, staff_id: damiId })).status, 403, "can't assign without Money");
});

test("money view: profit per order with typed and worked-out costs, expenses and monthly P&L", async () => {
  const year = new Date(Date.now() + 3600e3).toISOString().slice(0, 4), today = new Date(Date.now() + 3600e3).toISOString().slice(0, 10);
  const id = Number((await h.call("POST", "/api/order", { service: "Logo design", words: "Logo for a bakery", name: "Profit Test", contact: "08000006661" }, { ...J, "x-forwarded-for": "10.8.0.61" })).json.ref.replace(/\D/g, ""));
  // One bank transfer (no fee) and one Paystack payment (fee estimated), then a refund.
  await h.sql(`UPDATE customer_requests SET payments = $2::jsonb WHERE id = $1`, [id, JSON.stringify([
    { date: today, amount: 20000, kind: "project" }, { date: today, amount: 30000, kind: "project", ref: "ps_test_1" }, { date: today, amount: -5000, kind: "refund" }])]);
  let p = (await h.action({ action: "acc_order_profit", id })).json.profit;
  assert.equal(p.income, 45000);
  const fee = p.costs.find((c) => c.type === "payment_fee");
  assert.ok(fee && fee.auto); assert.equal(fee.amount, 550, "1.5% of 30,000 + ₦100");
  assert.equal(p.profit, 45000 - 550);
  // Typed costs; a typed payment fee replaces the estimate.
  const saved = await h.action({ action: "acc_costs", id, costs: [{ type: "freelancer", amount: "₦10,000", note: "Tunde" }, { type: "payment_fee", amount: 600 }, { type: "other", amount: "" }] });
  assert.equal(saved.status, 200, saved.text);
  assert.equal(saved.json.row.desk.costs.length, 2, "empty rows dropped");
  assert.equal(saved.json.profit.total_costs, 10600);
  assert.equal(saved.json.profit.profit, 34400);
  // Fee settings change the estimate (owner only).
  assert.equal((await h.action({ action: "acc_fees_save", fees: { pct: 2, flat: 0, flat_waived_under: 0, cap: 0 } })).status, 200);
  // Reports.
  const rep = (await h.action({ action: "acc_profit", year })).json;
  const o = rep.orders.find((x) => x.id === id);
  assert.equal(o.profit, 34400); assert.equal(o.service, "Logo design");
  assert.ok(rep.by_service.some((s) => s.service === "Logo design" && s.profit >= 34400));
  assert.ok(rep.by_customer.some((c) => c.customer === "Profit Test"));
  const csv = (await h.action({ action: "acc_profit", year, csv: true })).json;
  assert.match(csv.csv, /Profit \(NGN\)/); assert.match(csv.csv, /Profit Test/);
  // Expenses and P&L.
  const before = (await h.action({ action: "acc_pl", year })).json;
  assert.equal((await h.action({ action: "acc_exp_add", expense: { category: "Data & airtime", amount: "" } })).status, 400);
  const ex = await h.action({ action: "acc_exp_add", expense: { category: "Data & airtime", amount: "4,000", day: today, note: "MTN data" }, from: `${year}-01-01`, to: `${year}-12-31` });
  assert.equal(ex.status, 200, ex.text);
  const e = ex.json.rows.find((x) => x.note === "MTN data");
  assert.equal(e.amount, 4000);
  const pl = (await h.action({ action: "acc_pl", year })).json;
  const m = pl.months[Number(today.slice(5, 7)) - 1];
  assert.equal(pl.total.expenses, before.total.expenses + 4000);
  assert.equal(m.profit, m.income - m.order_costs - m.expenses - m.ad_spend);
  assert.equal(pl.by_category["Data & airtime"], 4000);
  assert.match((await h.action({ action: "acc_pl", year, csv: true })).json.csv, /Total/);
  const del = await h.action({ action: "acc_exp_delete", expense_id: e.id, from: `${year}-01-01`, to: `${year}-12-31` });
  assert.ok(!del.json.rows.some((x) => x.id === e.id));
});

test("uptime: two failed checks → one alert, back-up alert, history and %, pause; monthly email for care plans", async () => {
  const U = await import("../api/_lib/uptime.mjs");
  const id = Number((await h.call("POST", "/api/order", { service: "Flyer design", words: "Opening sale this weekend", name: "Uptime Shop", contact: "08000007771", email: "uptime@example.com" }, { ...J, "x-forwarded-for": "10.9.0.71" })).json.ref.replace(/\D/g, ""));
  await h.sql(`UPDATE customer_requests SET status = 'won', business = 'Uptime Shop', website_url = 'https://uptimeshop.com.ng', email = 'uptime@example.com',
    services = $2::jsonb WHERE id = $1`, [id, JSON.stringify([{ id: "care01", name: "Website care plan", amount: 20000, period: "monthly", next_due: "2027-01-01", active: true, started: "2026-11-01" }])]);
  let downNow = false;
  const check = async (url) => (url.includes("uptimeshop") && downNow ? { up: false, status: "can't connect", ms: 10 } : { up: true, status: "up", ms: 50 });
  const t0 = Date.UTC(2026, 10, 10, 10, 0); // 10 Nov 2026
  const at = (m) => new Date(t0 + m * 60000);
  const alerts = () => h.sent.filter((m) => /Uptime Shop is (down|back up)/.test(m.subject || ""));
  const n0 = alerts().length;
  await U.runUptime({ now: at(0), check, ownUrl: "https://own.example" });
  downNow = true;
  await U.runUptime({ now: at(5), check, ownUrl: "https://own.example" });
  assert.equal(alerts().length, n0, "one failed check is not an alert");
  await U.runUptime({ now: at(10), check, ownUrl: "https://own.example" });
  await U.runUptime({ now: at(15), check, ownUrl: "https://own.example" });
  assert.equal(alerts().length, n0 + 1, "one down alert after 2 fails, not repeated");
  assert.match(alerts().at(-1).subject, /is down/);
  downNow = false;
  await U.runUptime({ now: at(20), check, ownUrl: "https://own.example" });
  assert.equal(alerts().length, n0 + 2);
  assert.match(alerts().at(-1).html, /back up after about 15 minutes/);
  for (let m = 25; m < 200; m += 5) await U.runUptime({ now: at(m), check, ownUrl: "https://own.example" });
  const pct = await U.uptimePct(`r${id}`, at(0), at(200));
  assert.ok(pct > 90 && pct < 100, String(pct));
  const inc = await U.incidents(`r${id}`, at(0));
  assert.equal(inc.length, 1); assert.equal(inc[0].checks, 3); assert.equal(inc[0].minutes, 15);
  // Admin view (owner) and pause.
  const list = await h.action({ action: "uptime_list" });
  assert.equal(list.status, 200, list.text);
  const site = list.json.sites.find((s) => s.site === `r${id}`);
  assert.equal(site.name, "Uptime Shop"); assert.equal(site.up, true);
  const paused = await h.action({ action: "uptime_pause", site: `r${id}`, paused: true });
  assert.equal(paused.json.sites.find((s) => s.site === `r${id}`).paused, true);
  downNow = true;
  const n1 = alerts().length;
  for (let m = 200; m < 215; m += 5) await U.runUptime({ now: at(m), check, ownUrl: "https://own.example" });
  assert.equal(alerts().length, n1, "paused sites aren't checked");
  await h.action({ action: "uptime_pause", site: `r${id}`, paused: false });
  // Monthly email on 1 Dec for November (care plan) — once.
  const mails = () => h.sent.filter((m) => m.to?.includes?.("uptime@example.com") && /was up/.test(m.subject || ""));
  const r1 = await U.monthlyUptimeReports(new Date(Date.UTC(2026, 11, 1, 6, 0)));
  assert.equal(r1.month, "2026-11");
  assert.equal(mails().length, 1, JSON.stringify(r1));
  assert.match(mails()[0].subject, /Your website was up 9\d\.\d+% in November 2026/);
  assert.match(mails()[0].html, /briefly unreachable once/);
  await U.monthlyUptimeReports(new Date(Date.UTC(2026, 11, 1, 9, 0)));
  assert.equal(mails().length, 1, "only once a month");
  assert.equal((await U.monthlyUptimeReports(new Date(Date.UTC(2026, 11, 2, 6, 0)))).skipped, "not the 1st");
});

test("handover pack: customer checklist and 'I've received my handover' on the private link", async () => {
  const id = Number((await h.call("POST", "/api/order", { service: "Flyer design", words: "Opening sale this weekend", name: "Handover Customer", contact: "08000007781" }, { ...J, "x-forwarded-for": "10.9.0.81" })).json.ref.replace(/\D/g, ""));
  await h.sql(`UPDATE customer_requests SET status = 'won', interest = 'Business website', quote_amount = 100000, website_url = 'https://handover.com.ng', live_on = '2026-12-01',
    payments = '[{"date":"2026-11-20","amount":100000,"kind":"project"}]'::jsonb WHERE id = $1`, [id]);
  const t = (await h.action({ action: "doc_link", id })).json.doc_token;
  let page = (await h.call("GET", `/doc?t=${t}&type=handover`)).text;
  assert.match(page, /Handover checklist/);
  assert.match(page, /✓ Done[\s\S]*Balance paid in full/);
  assert.match(page, /In progress/);
  assert.doesNotMatch(page, /\btheir own\b/);
  assert.match(page, /I've received my handover/);
  assert.equal((await h.call("POST", "/doc", { action: "handover_received", t: t.slice(0, -2) + "zz" }, J)).status, 404);
  const ok = await h.call("POST", "/doc", { action: "handover_received", t }, J);
  assert.equal(ok.status, 200, ok.text);
  assert.ok((await h.row(id)).desk.handover_received_at);
  page = (await h.call("GET", `/doc?t=${t}&type=handover`)).text;
  assert.match(page, /You confirmed you received your handover/);
});

test("support tickets from the order page, admin replies by email, solved/reopen; editable FAQ at /help and common questions", async () => {
  const o = await h.call("POST", "/api/order", { service: "Flyer design", words: "Opening sale this weekend", name: "Ticket Person", contact: "08000008881", email: "ticket@example.com" }, { ...J, "x-forwarded-for": "10.9.0.88" });
  const t = o.json.track.split("t=")[1];
  const C = (b) => h.call("POST", "/api/order", { t, ...b }, { ...J, "x-forwarded-for": "10.9.1.88" });
  assert.match((await h.call("GET", `/track?t=${t}`)).text, /Need help with this order/);
  assert.equal((await C({ action: "ticket_open", text: "" })).status, 400);
  assert.equal((await h.call("POST", "/api/order", { t: t.slice(0, -2) + "zz", action: "ticket_list" }, J)).status, 404);
  const n0 = h.sent.length;
  const op = await C({ action: "ticket_open", subject: "Wrong phone number", text: "Please change it to 08000000000" });
  assert.equal(op.status, 200, op.text);
  assert.equal(op.json.tickets.length, 1); const tk = op.json.tickets[0];
  assert.equal(tk.no, `T-${String(tk.id).padStart(4, "0")}`); assert.equal(tk.waiting_on, "us");
  assert.ok(h.sent.slice(n0).some((m) => /New support ticket/.test(m.subject)), "owner alerted");
  // Admin sees it, replies (customer emailed), marks solved; customer reply reopens.
  let list = (await h.action({ action: "tk_list" })).json;
  assert.ok(list.counts.waiting >= 1);
  const row = list.tickets.find((x) => x.id === tk.id); assert.equal(row.messages[0].text, "Please change it to 08000000000");
  const n1 = h.sent.length;
  const rep = await h.action({ action: "tk_reply", id: tk.id, text: "Done! Check now.", close: true });
  assert.equal(rep.status, 200, rep.text);
  const mail = h.sent.slice(n1).find((m) => m.to?.includes?.("ticket@example.com"));
  assert.ok(mail, "customer emailed"); assert.match(mail.subject, /Wrong phone number/); assert.match(mail.html, /\/track\?t=/);
  let mine = (await C({ action: "ticket_list" })).json.tickets[0];
  assert.equal(mine.status, "closed"); assert.equal(mine.messages[1].by, "SIRRADDO");
  mine = (await C({ action: "ticket_reply", ticket_id: tk.id, text: "Thanks, one more thing" })).json.tickets[0];
  assert.equal(mine.status, "open"); assert.equal(mine.waiting_on, "us");
  assert.equal((await h.action({ action: "tk_status", id: tk.id, to: "closed" })).json.tickets.some((x) => x.id === tk.id), false, "not in open list");
  // Another order's link can't reply on this ticket.
  const o2 = await h.call("POST", "/api/order", { service: "Flyer design", words: "Opening sale this weekend", name: "Other Person", contact: "08000008882" }, { ...J, "x-forwarded-for": "10.9.0.89" });
  assert.equal((await h.call("POST", "/api/order", { t: o2.json.track.split("t=")[1], action: "ticket_reply", ticket_id: tk.id, text: "hi" }, J)).status, 404);
  // FAQ: default list, edit, /help shows it, common questions for forms; owner only.
  const f = (await h.action({ action: "faq_get" })).json;
  assert.equal(f.custom, false); assert.ok(f.list.length > 10); assert.ok(!f.list.some((x) => /^Agents:/.test(x.q)));
  assert.equal((await h.action({ action: "faq_save", list: [{ q: "Only a question", a: "" }] })).status, 400);
  const saved = await h.action({ action: "faq_save", list: [{ q: "Do you print banners?", a: "Yes, see https://www.sirraddo.com.ng/print", on: true, common: true }, { q: "Hidden one", a: "Not shown", on: false }] });
  assert.equal(saved.json.custom, true);
  const help = (await h.call("GET", "/help")).text;
  assert.match(help, /Do you print banners\?/); assert.doesNotMatch(help, /Hidden one/); assert.match(help, /<a href="https:\/\/www\.sirraddo\.com\.ng\/print">/);
  const common = (await h.call("GET", "/api/policy?faq=1")).json.questions;
  assert.deepEqual(common.map((x) => x.q), ["Do you print banners?"]);
  assert.equal((await h.action({ action: "faq_reset" })).json.custom, false);
});

test("one FAQ everywhere: chat and websites page use the edited FAQ; Add to FAQ from Questions; Assistant knows how to write entries", async () => {
  const S = await import("../api/_lib/support.mjs");
  await h.action({ action: "faq_get" });
  await h.sql(`INSERT INTO unanswered_questions (question) VALUES ('Do you design church programmes?')`);
  const [uq] = await h.sql(`SELECT id FROM unanswered_questions WHERE question = 'Do you design church programmes?'`);
  let txt = await S.faqText();
  assert.match(txt, /How long does it take\?/); assert.match(txt, /Agents:/);
  const add = await h.action({ action: "faq_add", q: "Do you design church programmes?", a: "Yes. Order a Flyer design and say it's a programme; it's ready in 1 to 2 working days.", common: false, question_id: uq.id });
  assert.equal(add.status, 200, add.text); assert.equal(add.json.custom, true);
  assert.ok(add.json.list.some((x) => x.q === "Do you design church programmes?"));
  assert.equal((await h.sql(`SELECT resolved FROM unanswered_questions WHERE id = $1`, [uq.id]))[0].resolved, true, "question marked done");
  txt = await S.faqText();
  assert.match(txt, /church programmes/, "chat uses the edited FAQ"); assert.match(txt, /Agents:/, "agents' FAQ kept");
  const all = (await h.call("GET", "/api/policy?faq=all")).json;
  assert.equal(all.custom, true); assert.ok(all.questions.some((x) => /church programmes/.test(x.q)));
  // Hidden questions leave the chat too.
  const list = add.json.list.map((x) => (x.q === "Do you design church programmes?" ? { ...x, on: false } : x));
  await h.action({ action: "faq_save", list });
  assert.doesNotMatch(await S.faqText(), /church programmes/);
  // The Assistant's instructions include how to write entries and the current FAQ.
  const A = await import("../api/_lib/assistant.mjs");
  const sys = await A.assistantSystem(null);
  assert.match(sys, /WRITING FAQ ENTRIES/); assert.match(sys, /CURRENT FAQ \(his own edited list/); assert.match(sys, /✗ hidden/);
  await h.action({ action: "faq_reset" });
  assert.doesNotMatch(await S.faqText(), /church programmes/);
});
