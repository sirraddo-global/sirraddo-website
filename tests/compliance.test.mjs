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
