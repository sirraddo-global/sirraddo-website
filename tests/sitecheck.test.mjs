// 🔎 Free website check: 10 local test sites (good, broken, bot-blocking, slow, heavy, redirects…), SSRF refusals,
// 10 sample leads (consent → report email + ONE follow-up; no consent → no email), the solution map, the kill switch,
// the daily email cap, and "Needs your attention" instead of a draft.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { startHarness } from "./harness.mjs";

let h, site, base;
const GOOD = `<!doctype html><html><head><title>Mama Put Kitchen</title><meta name="viewport" content="width=device-width"><meta name="description" content="Hot food in Ibadan"></head><body><h1>Mama Put</h1><img src=a.jpg alt="rice"><a href="https://wa.me/2348000000000">WhatsApp</a></body></html>`;
const BARE = `<html><body><h1>One</h1><h1>Two</h1><img src=a.jpg><img src=b.jpg alt=""></body></html>`;
const pages = {
  "/good": (res) => res.end(GOOD), "/bare": (res) => res.end(BARE),
  "/broken": (res) => { res.statusCode = 500; res.end("error"); },
  "/blocked": (res) => { res.statusCode = 403; res.end("<html>Attention Required! | Cloudflare</html>"); },
  "/challenge": (res) => { res.statusCode = 503; res.end("<html>Just a moment... cloudflare challenge</html>"); },
  "/slow": (res) => setTimeout(() => res.end(GOOD), 1700),
  "/hang": () => {}, // never answers → timeout
  "/heavy": (res) => res.end(GOOD + "x".repeat(400 * 1024)),
  "/huge": (res) => res.end("<title>x</title>" + "y".repeat(2 * 1024 * 1024)),
  "/redirect": (res) => { res.statusCode = 301; res.setHeader("location", "/good"); res.end(); },
  "/to-private": (res) => { res.statusCode = 302; res.setHeader("location", "http://169.254.169.254/latest/meta-data"); res.end(); },
  "/loop": (res) => { res.statusCode = 302; res.setHeader("location", "/loop"); res.end(); },
  "/sitemap.xml": (res) => res.end('<?xml version="1.0"?><urlset></urlset>'),
  "/robots.txt": (res) => res.end("User-agent: *\nAllow: /"),
};

before(async () => {
  process.env.SITECHECK_ALLOW_LOCAL = "1"; process.env.SITECHECK_TIMEOUT_MS = "6000"; delete process.env.PAGESPEED_API_KEY; process.env.SITECHECK_NO_PAGESPEED = "1";
  site = http.createServer((req, res) => { const f = pages[req.url.split("?")[0]]; if (f) f(res); else { res.statusCode = 404; res.end("nf"); } });
  await new Promise((r) => site.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${site.address().port}`;
  h = await startHarness();
});
after(async () => { await h?.close(); site?.close(); delete process.env.SITECHECK_ALLOW_LOCAL; });

const S = () => import("../api/_lib/sitecheck.mjs");
const S_ = S;
const state = (r, key) => r.items.find((x) => x.key === key)?.state;

test("10 sites: real measurements, grouped; bot-blocking, broken, slow, heavy, hanging and redirect loops handled", async () => {
  const { checkSite } = await S();
  const good = await checkSite(base + "/good");
  for (const k of ["reachable", "viewport", "title", "description", "h1", "alt", "contact", "sitemap", "robots"]) assert.equal(state(good, k), "pass", k);
  assert.equal(state(good, "https"), "work", "http only"); assert.equal(state(good, "pagespeed"), "unknown");
  assert.match(good.items.find((x) => x.key === "pagespeed").detail, /Google's speed tool did not respond\. Please try again later\./);
  assert.equal(good.items.find((x) => x.key === "title").detail, '"Mama Put Kitchen" (16 characters)'); assert.doesNotMatch(JSON.stringify(good.items), /Title: |Description: /);
  const bare = await checkSite(base + "/bare");
  for (const k of ["viewport", "title", "description", "h1", "alt", "contact"]) assert.equal(state(bare, k), "work", k);
  assert.match(bare.items.find((x) => x.key === "h1").detail, /2 main headings/); assert.match(bare.items.find((x) => x.key === "alt").detail, /1 of 2/);
  assert.equal(state(await checkSite(base + "/broken"), "reachable"), "work");
  const blocked = await checkSite(base + "/blocked"); assert.equal(state(blocked, "reachable"), "unknown"); assert.match(blocked.items[0].detail, /blocked our automatic check/);
  assert.equal(state(await checkSite(base + "/challenge"), "reachable"), "unknown");
  assert.equal(state(await checkSite(base + "/slow"), "speed"), "work");
  const hang = await checkSite(base + "/hang"); assert.equal(state(hang, "reachable"), "work"); assert.match(hang.items[0].detail, /longer than/);
  assert.equal(state(await checkSite(base + "/heavy"), "size"), "work");
  const huge = await checkSite(base + "/huge"); assert.match(huge.items.find((x) => x.key === "size").detail, /larger than 1.5 MB/);
  const red = await checkSite(base + "/redirect"); assert.equal(red.finalUrl, base + "/good"); assert.equal(state(red, "title"), "pass");
  assert.match((await checkSite(base + "/loop")).items[0].detail, /redirects too many times/);
});

test("SSRF: private addresses, localhost, odd schemes and redirects to private IPs are refused", async () => {
  const { cleanUrl, safeGet, privateIp, checkSite } = await S();
  for (const ip of ["127.0.0.1", "10.0.0.5", "192.168.1.1", "172.20.0.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1"]) assert.ok(privateIp(ip), ip);
  for (const ip of ["8.8.8.8", "102.89.1.1", "2606:4700::1"]) assert.ok(!privateIp(ip), ip);
  delete process.env.SITECHECK_ALLOW_LOCAL;
  try {
    for (const u of ["http://localhost", "http://127.0.0.1", "http://10.0.0.1/x", "http://[::1]/", "ftp://example.com", "file:///etc/passwd", "http://user:pw@example.com", "http://intranet", "http://example.com:8080"]) assert.throws(() => cleanUrl(u), undefined, u);
    assert.equal((await safeGet("http://169.254.169.254/")).error, "private");
    assert.equal((await safeGet(base + "/good")).error, "private", "even a direct local URL is refused");
  } finally { process.env.SITECHECK_ALLOW_LOCAL = "1"; }
  // A redirect to the cloud metadata address is refused at that hop.
  const r = await safeGet(base + "/to-private"); assert.equal(r.error, "private"); assert.equal(r.redirected, true);
  const c = await checkSite(base + "/to-private"); assert.equal(c.items[0].state, "unknown"); assert.match(c.items[0].detail, /private network/);
});

let ipN = 0;
const post = (body, ip) => h.call("POST", "/api/lead", body, { "x-forwarded-for": ip || `203.0.113.${++ipN % 250}` });
const lead = (i, extra = {}) => ({ action: "site_check", site: base + (i % 2 ? "/bare" : "/good"), name: `Sample Lead ${i}`, contact: `0803111${String(1000 + i)}`, consent: { v: 1, mv: 1, marketing: false }, ...extra });

test("10 sample leads: saved with results, owner alert, report email only with email + tick, one follow-up after 2 days, never a third", async () => {
  const { _reset } = await S();
  _reset();
  const before = h.sent.length;
  for (let i = 0; i < 10; i++) {
    if (i % 5 === 0) _reset(); // 5 per visitor per hour
    const consent = i < 4;
    const r = await post(lead(i, consent ? { email: `lead${i}@example.com`, emailOk: true } : i < 7 ? { email: `nolead${i}@example.com`, emailOk: false } : {}));
    assert.equal(r.status, 200, r.text);
    assert.match(r.json.report, /Automatic check, not a full review/); assert.match(r.json.wa, /^Hi SIRRADDO, I'm Sample Lead \d/);
    assert.equal(r.json.emailed, consent, `lead ${i} emailed only with consent`);
  }
  const rows = await h.sql("SELECT * FROM customer_requests WHERE source = 'site-check' ORDER BY id");
  assert.equal(rows.length, 10);
  assert.ok(rows.every((x) => x.desk.sitecheck && /WEBSITE CHECK:/.test(x.details)));
  assert.equal(rows.filter((x) => x.email).length, 7);
  const mails = h.sent.slice(before);
  const reports = mails.filter((m) => /Your website check:/.test(m.subject));
  assert.equal(reports.length, 4); assert.ok(reports.every((m) => /Stop these emails/.test(m.html) && /Continue on WhatsApp/.test(m.html) && /not a full review/.test(m.html)));
  assert.ok(!mails.some((m) => /nolead/.test(JSON.stringify(m.to))), "no email at all without the tick");
  assert.ok(/Suggested fixes/.test(reports.find((m) => m.to.toString().includes("lead1@")).html), "bare site gets suggested fixes with prices");
  assert.match(reports.find((m) => m.to.toString().includes("lead1@")).html, /₦\d/);
  assert.ok(mails.filter((m) => /New website check|site-check|Website check/i.test(m.subject + m.html)).length >= 10, "owner alerts");
  // Follow-up: one, after 2 days, only for the 4 who ticked; one of them unsubscribed, one moved to contacted.
  const { unsubToken } = await import("../api/_lib/smartquote.mjs");
  const ticked = rows.filter((x) => x.desk.sitecheck.emailOk);
  await h.call("GET", `/api/lead?unsub=${unsubToken(ticked[0].id)}`);
  await h.sql(`UPDATE customer_requests SET status = 'contacted' WHERE id = ${ticked[1].id}`);
  // A site with nothing to fix gets no follow-up (there's nothing to follow up on).
  await h.sql(`UPDATE customer_requests SET desk = jsonb_set(desk, '{sitecheck,fixes}', '[]'::jsonb) WHERE id = ${ticked[3].id}`);
  const { runDaily } = await import("../api/_lib/automation.mjs");
  let n = h.sent.length; await runDaily(new Date(Date.now() + 1 * 86400000), { once: false });
  assert.equal(h.sent.slice(n).filter((m) => /website check: a short follow-up/i.test(m.subject)).length, 0, "not before 2 days");
  n = h.sent.length; await runDaily(new Date(Date.now() + 3 * 86400000), { once: false });
  const fu = h.sent.slice(n).filter((m) => /website check: a short follow-up/i.test(m.subject));
  assert.equal(fu.length, 1, "only the one still new, subscribed and with something to fix"); assert.ok(fu.every((m) => /only follow-up/.test(m.html) && /Stop these emails/.test(m.html)));
  n = h.sent.length; await runDaily(new Date(Date.now() + 6 * 86400000), { once: false });
  assert.equal(h.sent.slice(n).filter((m) => /website check/i.test(m.subject)).length, 0, "never a third email");
});

test("spam and limits: honeypot, bad input, 5 per visitor per hour", async () => {
  const { _reset } = await S(); _reset();
  assert.equal((await post(lead(1, { website: "bot" }))).json.report, undefined, "honeypot pretends");
  assert.equal((await post(lead(1, { site: "" }))).status, 400);
  assert.equal((await post(lead(1, { contact: "a@b.com" }))).status, 400);
  assert.equal((await post(lead(1, { email: "nope" }))).status, 400);
  _reset();
  for (let i = 0; i < 5; i++) assert.equal((await post(lead(20 + i), "198.51.100.7")).status, 200);
  assert.equal((await post(lead(30), "198.51.100.7")).status, 429);
  _reset();
});

test("solution map: admin edits which service each finding suggests; prices come from the price list", async () => {
  const m = await h.admin("POST", "/api/requests", { action: "sitecheck_map" });
  assert.equal(m.status, 200); assert.equal(m.json.map.contact.svc, "minisite"); assert.equal(m.json.prices.business.price, 100000);
  const s = await h.admin("POST", "/api/requests", { action: "sitecheck_map", map: { contact: { svc: "whatsapp", note: "Set up <b>WhatsApp</b> Business" } } });
  assert.equal(s.json.map.contact.svc, "whatsapp"); assert.doesNotMatch(s.json.map.contact.note, /</);
  const { suggestedFixes, checkSite } = await S();
  const fx = await suggestedFixes(await checkSite(base + "/bare"));
  assert.ok(fx.some((f) => f.svc === "whatsapp" && /^₦/.test(f.price)));
  await h.admin("POST", "/api/requests", { action: "sitecheck_map", map: {} });
});

test("kill switch stops automatic emails and AI drafts; receipts unaffected; daily cap; Needs your attention", async () => {
  const { _reset } = await S(); _reset();
  const off = await h.admin("POST", "/api/requests", { action: "autopilot", set: "off" }); assert.equal(off.json.off, true);
  const r = await post(lead(40, { email: "k@example.com", emailOk: true }));
  assert.equal(r.status, 200); assert.equal(r.json.emailed, false, "no email while switched off"); assert.match(r.json.report, /Needs work/);
  const row = (await h.sql("SELECT id FROM customer_requests WHERE name = 'Sample Lead 40'"))[0];
  const d = await h.admin("POST", "/api/requests", { action: "draft_reply", id: row.id }); assert.equal(d.json.off, true);
  await h.admin("POST", "/api/requests", { action: "autopilot", set: "on" });
  const d2 = await h.admin("POST", "/api/requests", { action: "draft_reply", id: row.id }); assert.ok(d2.json.draft, d2.text);
  // Needs your attention: complaint / refund / discount / deadline / payment / legal → no draft.
  for (const [msg, about] of [["I want a refund now", "a refund"], ["Please give me discount", "a discount"], ["I paid yesterday, check my transfer", "a payment issue"], ["This is bad service, I will report to my lawyer", "a complaint"], ["I need it by Friday", "a deadline"]]) {
    const id = (await h.sql(`INSERT INTO customer_requests (session_id, name, contact, interest, source, details, status) VALUES ('att-' || md5($1), 'Att', '08030000001', 'Business website', 'form', $1, 'new') RETURNING id`, [msg]))[0].id;
    const a = await h.admin("POST", "/api/requests", { action: "draft_reply", id }); assert.equal(a.json.attention, true, msg); assert.ok(a.json.about.includes(about), msg); assert.equal(a.json.draft, undefined);
  }
  // Daily cap.
  const P = await import("../api/_lib/autopilot.mjs");
  process.env.AUTO_EMAIL_DAILY_CAP = "2";
  const t = new Date(Date.now() + 40 * 86400000);
  assert.equal(await P.mayEmail(t), true); assert.equal(await P.mayEmail(t), true); assert.equal(await P.mayEmail(t), false);
  delete process.env.AUTO_EMAIL_DAILY_CAP;
  // Approve and send by email: only to the email on file.
  const s = await h.admin("POST", "/api/requests", { action: "draft_send", id: row.id, text: "Hello Sample Lead 40,\n\nThanks for running the check." });
  assert.equal(s.status, 200, s.text); assert.equal(s.json.to, "k***@example.com");
  assert.ok(h.sent.at(-1).to.toString() === "k@example.com" && /Thanks for running the check/.test(h.sent.at(-1).html));
});


test("long title/description cut at a word, never mid-number; perfect site says No fixes needed; WAT time", async () => {
  const S = await S_();
  const long = "Websites, flyers and designs for Nigerian businesses from ₦50,000 with hosting, a free domain for a year and WhatsApp buttons on every page so customers can reach you";
  assert.equal(S.clipWords(long, 200), long);
  const cut = S.clipWords(long, 60); assert.match(cut, /…$/); assert.doesNotMatch(cut, /₦50,0…|₦50…/); assert.ok(cut.length <= 61);
  const r = { url: "https://x.test/", finalUrl: "https://x.test/", at: "2026-12-16T18:05:00Z", items: [{ key: "https", label: "Secure address (https)", state: "pass", detail: "ok" }] };
  const html = S.reportHtml(r, [], { esc: (x) => String(x) });
  assert.match(html, /No fixes needed/); assert.doesNotMatch(html, /Suggested fixes/); assert.match(html, /16 Dec 2026, 19:05 WAT/);
});

test("admin alert: own subject and heading, one fact per line, link to the lead; kill switch stops the follow-up too", async () => {
  const { _reset } = await S_(); _reset();
  const n = h.sent.length;
  const r = await post(lead(60, { email: "alert@example.com", emailOk: true }));
  assert.equal(r.status, 200);
  const alert = h.sent.slice(n).find((m) => /New website check lead \(SGL-\d{4}\)/.test(m.subject));
  assert.ok(alert, h.sent.slice(n).map((m) => m.subject).join(" | "));
  assert.match(alert.html, /<h2[^>]*>Website check lead<\/h2>/); assert.doesNotMatch(alert.html + alert.subject, /customer request|AI chat/i);
  for (const re of [/<b>Name:<\/b> Sample Lead 60/, /<b>WhatsApp:<\/b>/, /<b>Email:<\/b> alert@example\.com/, /<b>Website:<\/b>/, /<b>Passed:<\/b> \d+ of \d+/, /Needs work \(\d+\)/, /Could not check \(\d+\)/, /Suggested fixes/, /<b>Consent[^<]*<\/b> yes/, /Follow-up email:<\/b> due/, /admin\.html#req=SGL-\d{4}/]) assert.match(alert.html, re);
  // Switched off: the follow-up doesn't go either.
  await h.admin("POST", "/api/requests", { action: "autopilot", set: "off" });
  const { runDaily } = await import("../api/_lib/automation.mjs");
  const m = h.sent.length; await runDaily(new Date(Date.now() + 3 * 86400000), { once: false });
  assert.equal(h.sent.slice(m).filter((x) => /short follow-up/.test(x.subject) && String(x.to) === "alert@example.com").length, 0);
  await h.admin("POST", "/api/requests", { action: "autopilot", set: "on" });
});

test("greetings: names typed in capitals or small letters are greeted properly", async () => {
  const { greetName } = await import("../api/_lib/names.mjs");
  assert.equal(greetName("ADEYEMO RIDWAN"), "Adeyemo"); assert.equal(greetName("kassy adeyemo"), "Kassy");
  assert.equal(greetName("McDonald Obi"), "McDonald"); assert.equal(greetName("ADE-OLA"), "Ade-Ola"); assert.equal(greetName("", "there"), "there");
});
