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
