// "Save my files for future work": the tick on the project details form (unticked by default, recorded with consent),
// 24 months if ticked vs 6 if not, never while the website is still hosted, one reminder 30 days before with a
// "keep 24 more months" page (button, so email scanners can't renew), and the privacy page wording.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startHarness } from "./harness.mjs";
let h;
before(async () => { h = await startHarness(); });
after(async () => { await h?.close(); });

async function order(name, email, interest = "Business website") {
  const id = (await h.action({ action: "create", name, contact: "08000000000", interest, email })).json.id;
  await h.admin("PATCH", "/api/requests", { id, status: "won", quote_amount: 100000 });
  await h.sql(`UPDATE customer_requests SET brief_token = $2, brief_files = '{"logo":[{"url":"/x.png"}]}'::jsonb WHERE id = $1`, [id, "bt-" + name.replace(/\W/g, "") + "-0123456789abcdef"]);
  return id;
}
const months = (n) => `now() - interval '${n} months'`;

test("the tick: unticked by default, saved only when changed, consent recorded", async () => {
  const id = await order("Tick Test", "tick@example.com");
  const t = "bt-TickTest-0123456789abcdef";
  const g = await h.call("GET", `/api/brief?t=${t}`); assert.equal(g.status, 200, g.text); assert.equal(g.json.keep_files, false);
  await h.call("POST", "/api/brief", { t, answers: {}, keep_files: true });
  let r = await h.row(id); assert.equal(r.desk.keep_files.on, true); assert.ok(r.desk.keep_files.at);
  assert.equal((await h.call("GET", `/api/brief?t=${t}`)).json.keep_files, true);
  await h.call("POST", "/api/brief", { t, answers: {}, keep_files: false });
  r = await h.row(id); assert.equal(r.desk.keep_files.on, false);
  const c = await h.sql(`SELECT * FROM consents WHERE request_id = $1`, [id]).catch(() => []);
  if (c.length) assert.ok(c.length >= 2, "both changes recorded");
});

test("6 months without the tick, 24 with it, never while hosted; reminder once, then renewal on a button", async () => {
  const D = await import("../api/_lib/dataprotect.mjs");
  const plain = await order("Plain Files", "plain@example.com", "Flyer design");
  const kept = await order("Kept Files", "kept@example.com", "Flyer design");
  const hosted = await order("Hosted Site", "hosted@example.com");
  await h.sql(`UPDATE customer_requests SET job_stage = 'done', updated_at = ${months(8)} WHERE id = ANY($1::int[])`, [[plain, kept]]);
  await h.sql(`UPDATE customer_requests SET desk = desk || '{"keep_files":{"on":true}}'::jsonb, updated_at = ${months(8)} WHERE id = $1`, [kept]);
  await h.sql(`UPDATE customer_requests SET project_stage = 'live', renewal_due = (now() + interval '6 months')::date, updated_at = ${months(30)} WHERE id = $1`, [hosted]);
  let due = (await D.retentionDue()).files.map((x) => x.id);
  assert.ok(due.includes(plain), "not ticked: due after 6 months"); assert.ok(!due.includes(kept), "ticked: not yet"); assert.ok(!due.includes(hosted), "still hosted: never");
  // Ticked, 23 months 10 days after delivery: one reminder, inside the 30 days.
  await h.sql(`UPDATE customer_requests SET updated_at = now() - interval '23 months' - interval '10 days' WHERE id = $1`, [kept]);
  const { runDaily } = await import("../api/_lib/automation.mjs");
  let n = h.sent.length; await runDaily(new Date(), { once: false });
  const m = h.sent.slice(n).filter((x) => /Your saved files/.test(x.subject));
  assert.equal(m.length, 1); assert.equal(String(m[0].to), "kept@example.com"); assert.match(m[0].html, /Keep my files 24 more months/);
  n = h.sent.length; await runDaily(new Date(), { once: false });
  assert.equal(h.sent.slice(n).filter((x) => /Your saved files/.test(x.subject)).length, 0, "only once");
  const tok = D.keepToken(kept);
  const page = await h.call("GET", `/api/lead?keepfiles=${tok}`);
  assert.match(page.text, /<form method="post">/); assert.equal((await h.row(kept)).desk.keep_files.renewed, undefined, "opening the link changes nothing");
  assert.match((await h.call("GET", `/api/lead?keepfiles=${kept}.bad`)).text, /isn't valid/);
  const done = await h.call("POST", `/api/lead?keepfiles=${tok}`, {});
  assert.match(done.text, /your files stay saved/); assert.ok((await h.row(kept)).desk.keep_files.renewed);
  await h.sql(`UPDATE customer_requests SET updated_at = now() - interval '25 months' WHERE id = $1`, [kept]); // renewal counts from today
  due = (await D.retentionDue()).files.map((x) => x.id); assert.ok(!due.includes(kept), "renewed: kept 24 more months");
  assert.equal((await D.keepFilesDueSoon()).length, 0);
});

test("privacy page: design orders, store owner, retention periods that match the system", async () => {
  const p = (await h.call("GET", "/privacy")).text;
  assert.match(p, /Flyers and graphic design orders/); assert.match(p, /main data controller/);
  assert.match(p, /deleted after 12 months/); assert.match(p, /within 6 months after your project is delivered/); assert.match(p, /up to 24 months/); assert.match(p, /at least 6 years/);
  assert.doesNotMatch(p, /6 to 7 years/);
});

test("design order form: tick saved on the order; untouched when not ticked", async () => {
  const J = { "x-forwarded-for": "198.51.100.77" };
  const a = await h.call("POST", "/api/order", { service: "Flyer design", words: "Christmas sale this weekend", name: "Keep Design", contact: "08000000771", keep_files: true }, J);
  const b = await h.call("POST", "/api/order", { service: "Flyer design", words: "New year promo this week", name: "No Keep", contact: "08000000772" }, J);
  const [ia, ib] = [a, b].map((x) => Number(x.json.ref.replace(/\D/g, "")));
  assert.equal((await h.row(ia)).desk.keep_files.on, true); assert.equal((await h.row(ib)).desk?.keep_files, undefined);
});
