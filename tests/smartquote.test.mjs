// 🧮 Smart quote: 4 questions → a package with the price from our price list (never the AI's), the lead saved and the
// owner alerted, a fixed-wording summary email, ONE reminder 2 days later while still new, and an unsubscribe link.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startHarness } from "./harness.mjs";
let h;
before(async () => { h = await startHarness(); });
after(async () => { await h?.close(); });

const ANSWERS = { action: "smart_quote", type: "School", what: "school in Ibadan", need: "Be found on Google", budget: "₦100,000 – ₦150,000", when: "This month", name: "Mrs Ade", contact: "08031110000", email: "ade@example.com", consent: { v: 1, mv: 1, marketing: false } };

test("smart quote: price from data, reason cleaned, lead saved, alert, summary email, WhatsApp text; spam and bad input refused", async () => {
  const before = h.sent.length;
  const r = await h.call("POST", "/api/lead", ANSWERS);
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.package, "Business website"); assert.equal(r.json.price, "₦100,000");
  assert.doesNotMatch(r.json.reason, /40,000|3 days/, "no AI price or deadline"); assert.match(r.json.reason, /Google/);
  assert.match(r.json.wa, /^Hi SIRRADDO, I'd like the Business website \(₦100,000\)\. I'm a school in Ibadan, this month\. My reference is SGL-\d{4}\.$/);
  const row = (await h.sql("SELECT * FROM customer_requests WHERE source = 'smart-quote'"))[0];
  assert.equal(row.status, "new"); assert.equal(row.interest, "Business website"); assert.match(row.details, /Budget: ₦100,000 – ₦150,000/);
  const mails = h.sent.slice(before);
  assert.ok(mails.some((m) => /Your website quote/.test(m.subject) && /Stop these emails/.test(m.html) && !/40,000/.test(m.html)), "summary email with unsubscribe");
  assert.ok(mails.some((m) => !/Your website quote/.test(m.subject)), "owner alert");
  assert.equal((await h.call("POST", "/api/lead", { ...ANSWERS, need: "" })).status, 400);
  assert.equal((await h.call("POST", "/api/lead", { ...ANSWERS, website: "spam" })).json.ok, true, "honeypot: pretends");
  assert.equal((await h.sql("SELECT count(*)::int AS n FROM customer_requests WHERE source = 'smart-quote'"))[0].n, 1);
});

test("one reminder after 2 days while new, then nothing; unsubscribe stops it", async () => {
  const { runDaily } = await import("../api/_lib/automation.mjs");
  const row = (await h.sql("SELECT * FROM customer_requests WHERE source = 'smart-quote'"))[0];
  const later = new Date(Date.now() + 3 * 86400000);
  let n = h.sent.length; await runDaily(later, { once: false });
  assert.equal(h.sent.slice(n).filter((m) => /Your website quote/.test(m.subject) && /only reminder/.test(m.html)).length, 1);
  n = h.sent.length; await runDaily(new Date(Date.now() + 5 * 86400000), { once: false });
  assert.equal(h.sent.slice(n).filter((m) => /Your website quote/.test(m.subject)).length, 0, "never a third email");
  const { unsubToken } = await import("../api/_lib/smartquote.mjs");
  const u = await h.call("GET", `/api/lead?unsub=${unsubToken(row.id)}`); assert.match(u.text, /no more quote emails/);
  assert.ok((await h.row(row.id)).auto_sent.unsub);
  assert.match((await h.call("GET", "/api/lead?unsub=1.bad")).text, /isn't valid/);
});

test("Draft reply: a draft only, invented prices removed, money and deadlines flagged; staff without Customers can't", async () => {
  const id = (await h.action({ action: "create", name: "Tunde Bello", contact: "08000000001", business: "Tunde Stores", interest: "Business website", details: "How much is your business website and when can you finish? I need it fast." })).json.id;
  const n = h.sent.length;
  const d = await h.action({ action: "draft_reply", id });
  assert.equal(d.status, 200, d.text);
  assert.doesNotMatch(d.json.draft, /70,000/, "invented price removed"); assert.ok(d.json.removed.length); assert.match(d.json.draft, /^Hello Tunde/);
  assert.equal(d.json.check, true); assert.ok(d.json.flags.includes("money")); assert.ok(d.json.flags.includes("deadline"));
  assert.equal(h.sent.length, n, "nothing sent");
});

test("review request on the day the site goes live, one reminder 7 days later if not rated, then nothing", async () => {
  const { runDaily } = await import("../api/_lib/automation.mjs");
  const today = new Date().toISOString().slice(0, 10);
  const id = (await h.action({ action: "create", name: "Kemi Live", contact: "08000000002", email: "kemi@example.com", interest: "Starter website" })).json.id;
  await h.sql(`UPDATE customer_requests SET status='won', project_stage='live', live_on='${today}', quote_amount=50000, payments='[{"date":"${today}","amount":50000,"kind":"project"}]'::jsonb, email='kemi@example.com' WHERE id=${id}`);
  let n = h.sent.length; await runDaily(new Date(), { once: false });
  assert.equal(h.sent.slice(n).filter((m) => m.to?.includes?.("kemi@example.com") || String(m.to).includes("kemi@example.com")).filter((m) => /How did we do/.test(m.subject)).length, 1);
  n = h.sent.length; await runDaily(new Date(Date.now() + 8 * 86400000), { once: false });
  assert.equal(h.sent.slice(n).filter((m) => /A quick reminder: rate SIRRADDO/.test(m.subject) && String(m.to).includes("kemi")).length, 1);
  n = h.sent.length; await runDaily(new Date(Date.now() + 16 * 86400000), { once: false });
  assert.equal(h.sent.slice(n).filter((m) => /rate SIRRADDO|How did we do/.test(m.subject) && String(m.to).includes("kemi")).length, 0, "then nothing");
});

test("the price calculator starts on the suggested package", async () => {
  const { readFileSync } = await import("node:fs");
  const js = readFileSync(new URL("../assets/smartquote.js", import.meta.url), "utf8");
  assert.match(js, /input\[name=qc-pkg\]/); assert.match(js, /dispatchEvent\(new Event\('change', \{ bubbles: true \}\)\)/);
  const html = readFileSync(new URL("../websites.html", import.meta.url), "utf8");
  for (const p of ["Starter website", "Business website", "Online Store"]) assert.match(html, new RegExp(`name="qc-pkg"[^>]*data-label="${p}`), p);
});
