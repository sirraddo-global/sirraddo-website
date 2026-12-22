// 👤 My SIRRADDO: email sign-in link only to an email on an order (same answer either way), one-time and expiring;
// the page and API never contain a private token; /my/go forwards only for the signed-in owner of that order;
// "new manage link" emails it, kills the old one, is rate limited; admin can switch a link off, with a log.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startHarness } from "./harness.mjs";
let h, id, other;
before(async () => { h = await startHarness(); });
after(async () => { await h?.close(); });

const ip = (n) => ({ "x-forwarded-for": `198.51.100.${n}` });
const cookieOf = (r) => String(r.headers.get("set-cookie") || "").split(";")[0];
const keyFrom = (m) => (m.html.match(/\/my\?k=([\w.-]+)/) || [])[1];

test("setup: a live website order and someone else's order", async () => {
  id = (await h.action({ action: "create", name: "Tola Ade", contact: "08000000000", interest: "Business website", email: "tola@example.com" })).json.id;
  await h.admin("PATCH", "/api/requests", { id, status: "won", quote_amount: 100000, project_stage: "live", website_url: "https://tola.com.ng", renewal_due: "2027-12-01", renewal_amount: 30000 });
  other = (await h.action({ action: "create", name: "Bisi", contact: "08000000001", interest: "Starter website", email: "bisi@example.com" })).json.id;
  await h.admin("PATCH", "/api/requests", { id: other, status: "won", quote_amount: 50000, project_stage: "live" });
  const { manageLink } = await import("../api/_lib/manage.mjs");
  await manageLink(id); await manageLink(other);
});

test("sign-in: same answer for unknown emails; link emailed only to the email on file; one use; expired refused", async () => {
  const n = h.sent.length;
  const a = await h.call("POST", "/api/portal", { action: "signin", email: "nobody@example.com" }, ip(1));
  const b = await h.call("POST", "/api/portal", { action: "signin", email: "TOLA@example.com" }, ip(1));
  assert.equal(a.status, 200); assert.equal(a.json.note, b.json.note, "never says whether the email has orders");
  const mails = h.sent.slice(n);
  assert.equal(mails.length, 1); assert.equal(String(mails[0].to), "tola@example.com");
  const k = keyFrom(mails[0]); assert.ok(k);
  const s = await h.call("GET", `/my?k=${k}`);
  assert.equal(s.status, 303); assert.equal(s.headers.get("location"), "/my");
  assert.match(String(s.headers.get("set-cookie")), /HttpOnly; SameSite=Lax/);
  assert.equal(s.headers.get("x-robots-tag"), "noindex, nofollow"); assert.equal(s.headers.get("referrer-policy"), "no-referrer");
  const again = await h.call("GET", `/my?k=${k}`); assert.match(again.headers.get("location"), /expired/, "one use only");
  const forged = await h.call("GET", `/my?k=${k.replace(/.$/, (c) => (c === "A" ? "B" : "A"))}`); assert.match(forged.headers.get("location"), /expired/);
  const { signinKey } = await import("../api/portal.mjs");
  assert.match((await h.call("GET", `/my?k=${signinKey("tola@example.com", Date.now() - 31 * 60000)}`)).headers.get("location"), /expired/);
  globalThis.__MY_COOKIE__ = cookieOf(s);
});

test("orders: only theirs, no tokens anywhere; /my/go forwards only for their own order", async () => {
  const c = { cookie: globalThis.__MY_COOKIE__ };
  assert.equal((await h.call("GET", "/api/portal")).status, 401);
  const o = await h.call("GET", "/api/portal", undefined, c);
  assert.equal(o.status, 200); assert.equal(o.json.orders.length, 1); assert.match(o.json.email, /^t\*\*\*@e\*\*\*\.com$/);
  const v = o.json.orders[0];
  assert.equal(v.can.manage, true); assert.equal(v.can.review, true); assert.equal(v.renewal, "2027-12-01"); assert.match(v.wa, /^https:\/\/wa\.me\/2349011653172\?text=.*SGL-/);
  const row = await h.row(id);
  const raw = JSON.stringify(o.json);
  for (const t of [row.shop.manage.token, row.preview_token, row.doc_token].filter(Boolean)) assert.ok(!raw.includes(t), "no private token in the API");
  const page = await h.call("GET", "/my", undefined, c); assert.ok(!page.text.includes(row.shop.manage.token)); assert.match(page.text, /noindex/);
  const g = await h.call("GET", `/my/go?id=${id}&to=manage`, undefined, c);
  assert.equal(g.status, 303); assert.match(g.headers.get("location"), /\/manage\?t=/);
  assert.match((await h.call("GET", `/my/go?id=${id}&to=change`, undefined, c)).headers.get("location"), /\/change\?t=/);
  assert.match((await h.call("GET", `/my/go?id=${id}&to=invoice`, undefined, c)).headers.get("location"), /\/doc\?t=.*type=invoice/);
  assert.match((await h.call("GET", `/my/go?id=${other}&to=manage`, undefined, c)).headers.get("location"), /notfound/, "not someone else's order");
  assert.match((await h.call("GET", `/my/go?id=${id}&to=manage`)).headers.get("location"), /signin/, "needs sign-in");
  assert.match((await h.call("GET", `/my/go?id=${id}&to=manage`, undefined, { cookie: "my_s=eyJlIjoiYmlzaUBleGFtcGxlLmNvbSIsIngiOjk5OTk5OTk5OTk5OTl9.fake" })).headers.get("location"), /signin/, "forged cookie");
});

test("new manage link: emailed to the email on file, old one stops, never on screen, 3 a day; admin switch-off with a log", async () => {
  const c = { cookie: globalThis.__MY_COOKIE__ };
  const old = (await h.row(id)).shop.manage.token;
  const n = h.sent.length;
  const r = await h.call("POST", "/api/portal", { action: "new_manage", id }, c);
  assert.equal(r.status, 200); assert.doesNotMatch(JSON.stringify(r.json), /manage\?t=|@/);
  const fresh = (await h.row(id)).shop.manage.token; assert.notEqual(fresh, old);
  const m = h.sent.slice(n); assert.equal(m.length, 1); assert.equal(String(m[0].to), "tola@example.com"); assert.ok(m[0].html.includes(fresh));
  assert.equal((await h.call("GET", `/manage?t=${old}`)).status >= 400 || /not valid|isn't valid|expired|Not found/i.test((await h.call("GET", `/manage?t=${old}`)).text), true, "old link dead");
  assert.equal((await h.call("POST", "/api/portal", { action: "new_manage", id: other }, c)).status, 404);
  await h.call("POST", "/api/portal", { action: "new_manage", id }, c); await h.call("POST", "/api/portal", { action: "new_manage", id }, c);
  assert.equal((await h.call("POST", "/api/portal", { action: "new_manage", id }, c)).status, 429);
  // Admin switches it off: the customer can't get through /my/go, and the log has no token.
  const off = await h.admin("POST", "/api/requests", { action: "manage_link", id, revoke: true });
  assert.equal(off.status, 200);
  const row = await h.row(id); assert.ok(row.shop.manage.revoked); assert.ok(!row.shop.manage.token);
  assert.ok(row.shop.manage.log.some((x) => x.what === "revoked")); assert.ok(row.shop.manage.log.some((x) => /Customer/.test(x.by)));
  assert.ok(!JSON.stringify(row.shop.manage.log).includes(fresh), "log never holds a token");
  assert.match((await h.call("GET", `/my/go?id=${id}&to=manage`, undefined, c)).headers.get("location"), /notfound/);
  assert.equal((await h.call("GET", "/api/portal", undefined, c)).json.orders[0].revoked, true);
  const made = await h.admin("POST", "/api/requests", { action: "manage_link", id, renew: true }); assert.match(made.json.url, /manage\?t=/);
});

test("limits and honeypot on sign-in; sign out clears the cookie", async () => {
  const { _reset } = await import("../api/portal.mjs"); _reset();
  assert.equal((await h.call("POST", "/api/portal", { action: "signin", email: "x" }, ip(9))).status, 400);
  const n = h.sent.length;
  assert.equal((await h.call("POST", "/api/portal", { action: "signin", email: "tola@example.com", website: "bot" }, ip(9))).status, 200);
  assert.equal(h.sent.length, n, "honeypot sends nothing");
  for (let i = 0; i < 4; i++) await h.call("POST", "/api/portal", { action: "signin", email: "tola@example.com" }, ip(10 + i));
  assert.equal(h.sent.length - n, 3, "3 emails per address per hour");
  _reset();
  for (let i = 0; i < 6; i++) await h.call("POST", "/api/portal", { action: "signin", email: `a${i}@example.com` }, ip(50));
  assert.equal((await h.call("POST", "/api/portal", { action: "signin", email: "z@example.com" }, ip(50))).status, 429);
  const so = await h.call("POST", "/api/portal", { action: "signout" }); assert.match(String(so.headers.get("set-cookie")), /Max-Age=0/);
});

test("handover pack has the My SIRRADDO line; existing live clients get ONE intro email when you press, new handovers are skipped", async () => {
  const D = await import("../api/_lib/docs.mjs");
  const M = await import("../api/_lib/myintro.mjs");
  await h.sql(`UPDATE customer_requests SET auto_sent = auto_sent || '{"handover":"2026-12-20T10:00:00Z"}'::jsonb WHERE id = $1`, [other]); // went live after launch: already has the line
  const before = await h.admin("POST", "/api/requests", { action: "my_intro" });
  assert.equal(before.json.left, 1); assert.deepEqual(before.json.names, ["Tola Ade"]);
  const n = h.sent.length;
  const s = await h.admin("POST", "/api/requests", { action: "my_intro", send: true });
  assert.equal(s.json.sent, 1); assert.equal(s.json.left, 0);
  const m = h.sent.slice(n); assert.equal(m.length, 1); assert.equal(String(m[0].to), "tola@example.com"); assert.match(m[0].html, /\/my/); assert.doesNotMatch(m[0].html, /manage\?t=/);
  assert.equal((await h.admin("POST", "/api/requests", { action: "my_intro", send: true })).json.sent, 0, "never twice");
  assert.equal((await M.dueList()).length, 0);
  const row = await h.row(id);
  const doc = D.buildDoc({ ...row, payments: [{ amount: 100000, at: "2026-12-01" }], doc_token: "x" }, "handover", {});
  const html = doc.html;
  assert.match(html, /My SIRRADDO/); assert.match(html, /\/my</);
});

test("Mini website (published): My SIRRADDO shows Request a change, the website and renewal; a flyer doesn't", async () => {
  const { _reset } = await import("../api/portal.mjs"); _reset();
  const mid = (await h.action({ action: "create", name: "Mini Shop", contact: "08000000301", interest: "Mini website", email: "mini@example.com" })).json.id;
  await h.admin("PATCH", "/api/requests", { id: mid, status: "won", quote_amount: 10000 });
  await h.sql(`UPDATE customer_requests SET website_url = 'https://minishop.sirraddo.com.ng', live_on = '2026-12-10', renewal_due = '2027-12-10', renewal_amount = 5000 WHERE id = $1`, [mid]);
  const fid = (await h.action({ action: "create", name: "Mini Shop", contact: "08000000301", interest: "Flyer design", email: "mini@example.com" })).json.id;
  await h.admin("PATCH", "/api/requests", { id: fid, status: "won", quote_amount: 5000 });
  const n = h.sent.length;
  await h.call("POST", "/api/portal", { action: "signin", email: "mini@example.com" }, ip(77));
  const k = keyFrom(h.sent.slice(n)[0]);
  const c = { cookie: cookieOf(await h.call("GET", `/my?k=${k}`)) };
  const o = (await h.call("GET", "/api/portal", undefined, c)).json.orders;
  const mini = o.find((x) => x.id === mid), fly = o.find((x) => x.id === fid);
  assert.equal(mini.can.change, true); assert.equal(mini.website, "https://minishop.sirraddo.com.ng"); assert.equal(mini.renewal, "2027-12-10"); assert.equal(mini.stage, "Live"); assert.equal(mini.can.track, false);
  assert.equal(fly.can.change, false); assert.equal(fly.renewal, null);
  assert.match((await h.call("GET", `/my/go?id=${mid}&to=change`, undefined, c)).headers.get("location"), /\/change\?t=/);
  const { MAX_CHANGE_FILES } = await import("../api/_lib/changes.mjs"); assert.equal(MAX_CHANGE_FILES, 10);
});
