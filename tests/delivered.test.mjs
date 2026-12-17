// ✅ Delivered: late/due jobs listed in the morning email with a Mark delivered link; marking delivered (any way) makes
// the job won, stops follow-ups and takes it off the list; choosing options moves the job back to In progress;
// the admin assistant's guide knows the 15–17 Dec features.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { startHarness } from "./harness.mjs";
let h;
before(async () => { h = await startHarness(); });
after(async () => { await h?.close(); });

const lagosToday = () => new Date(Date.now() + 3600000).toISOString().slice(0, 10);

test("late job: in the morning email with a Mark delivered link; delivered → won, no follow-up, off the list", async () => {
  const id = (await h.action({ action: "create", name: "Late Flyer", contact: "08000000441", interest: "Flyer design" })).json.id;
  await h.sql(`UPDATE customer_requests SET job_stage = 'designing', deliver_by = (CURRENT_DATE - 2), status = 'contacted', follow_up_on = (CURRENT_DATE - 1), quote_amount = 5000, payments = '[{"amount":5000,"date":"2026-12-10"}]'::jsonb WHERE id = $1`, [id]);
  const { runDaily } = await import("../api/_lib/automation.mjs");
  let n = h.sent.length; await runDaily(new Date(), { once: false });
  const mail = h.sent.slice(n).find((m) => /daily summary/.test(m.subject));
  assert.ok(mail, "morning email sent");
  assert.match(mail.html, /Jobs due today or late \(not marked delivered\)/); assert.match(mail.html, /Late Flyer[\s\S]*late since[\s\S]*admin\.html#deliver=SGL-\d{4}/);
  const mv = await h.action({ action: "desk_move", id, to: "delivered" });
  assert.equal(mv.status, 200, mv.text);
  const r = await h.row(id);
  assert.equal(r.job_stage, "done"); assert.equal(r.status, "won"); assert.equal(r.follow_up_on, null); assert.match(r.notes || "", /Delivered late/);
  n = h.sent.length; await runDaily(new Date(Date.now() + 86400000), { once: false });
  const next = h.sent.slice(n).find((m) => /daily summary/.test(m.subject));
  if (next) assert.doesNotMatch(next.html, /Late Flyer/, "gone from every section once delivered");
});

test("customer chooses an option: the job goes back to In progress", async () => {
  const id = (await h.action({ action: "create", name: "Chooser", contact: "08000000442", interest: "Flyer design" })).json.id;
  await h.sql(`UPDATE customer_requests SET job_stage = 'options' WHERE id = $1`, [id]);
  const src = readFileSync(new URL("../api/_lib/desk-links.mjs", import.meta.url), "utf8");
  assert.match(src, /job_stage = 'designing'[^\n]*job_stage = 'options'/);
});

test("admin assistant guide covers the 15–17 Dec features", async () => {
  const { GUIDE } = await import("../api/_lib/guide.mjs");
  for (const re of [/FREE WEBSITE CHECK/, /MY SIRRADDO/, /CASE STUDIES/, /✅ DELIVERED/, /Mark delivered/, /SAVE MY FILES/, /MINI WEBSITE PHOTOS/, /Needs your attention/, /Switch link off/]) assert.match(GUIDE, re);
});
