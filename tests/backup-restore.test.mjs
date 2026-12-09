// Phase 6: alerts (email, each type a switch), failures kept for the Dashboard, daily server backups with a tested
// restore, and the AI helper (brief + reply draft, never sends, daily limit).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, readdir, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startHarness } from "./harness.mjs";

let h;
before(async () => { h = await startHarness(); });
after(async () => { await h.close(); delete process.env.BACKUP_DIR; delete process.env.FILES_DIR; delete process.env.AI_HELPER_DAILY_LIMIT; });

test("alerts: each type can be switched off; deadlines within 24 hours are sent once a day", async () => {
  const a = (await h.action({ action: "desk_alerts" })).json;
  assert.deepEqual(Object.values(a.alerts), [true, true, true, true, true, true, true, true, true]);
  await h.action({ action: "desk_alerts_save", alerts: { new_order: false } });
  assert.equal((await h.action({ action: "desk_alerts" })).json.alerts.new_order, false);
  // A new order with new_order off: no new-order email (it's saved; it shows in admin).
  const n0 = h.sent.length;
  const o = await h.call("POST", "/api/order", { service: "Flyer design", name: "Alert Test", contact: "08000000000", words: "Big sale this weekend" }, { "content-type": "application/json" });
  assert.equal(o.status, 200, o.text);
  assert.ok(!h.newMail(n0).some((m) => /Alert Test/.test(m.subject || "") && !/Thank you/i.test(m.subject || "")), "no new-order alert");
  await h.action({ action: "desk_alerts_save", alerts: { new_order: true } });
  // Deadline: due today.
  const id = (await h.action({ action: "create", name: "Due Soon", contact: "08000000000", interest: "Flyer design" })).json.id;
  const today = new Date(Date.now() + 3600000).toISOString().slice(0, 10);
  await h.admin("PATCH", "/api/requests", { id, deliver_by: today });
  const { dailyDesk } = await import("../api/_lib/desk-care.mjs");
  const n1 = h.sent.length;
  const r = await dailyDesk((await h.admin("GET", "/api/requests?view=all")).json.requests);
  assert.ok(r.deadlines >= 1);
  assert.ok(h.newMail(n1).some((m) => /🔔 .*due within 24 hours/.test(m.subject) && /Due Soon/.test(m.html)));
  await h.action({ action: "desk_alerts_save", alerts: { deadline: false } });
  const n2 = h.sent.length;
  await dailyDesk((await h.admin("GET", "/api/requests?view=all")).json.requests);
  assert.ok(!h.newMail(n2).some((m) => /due within 24 hours/.test(m.subject)), "switched off");
});

test("failures are kept for the Dashboard (and alerted, except email failures)", async () => {
  const { recordFailure } = await import("../api/_lib/alerts.mjs");
  const n = h.sent.length;
  await recordFailure("payment", "Bola (Flyer design): Paystack says the payment X1 failed.");
  assert.ok(h.newMail(n).some((m) => /payment didn't go through/.test(m.subject)));
  globalThis.__RESEND_429__ = true;
  const { sendEmail } = await import("../api/_lib/store.mjs");
  await sendEmail("test", "<p>x</p>").catch(() => {});
  delete globalThis.__RESEND_429__;
  await new Promise((r) => setTimeout(r, 50));
  const f = (await h.action({ action: "desk_failures" })).json;
  assert.ok(f.list.some((x) => x.kind === "payment")); assert.ok(f.list.some((x) => x.kind === "email" && /couldn't be sent/.test(x.text)));
  await h.action({ action: "desk_failures", seen: true });
  assert.ok((await h.action({ action: "desk_failures" })).json.seen);
});

test("daily backup on the server (database + files), kept N days, and the restore puts back what was lost", async () => {
  const dir = await mkdtemp(join(tmpdir(), "sgl-")), files = join(dir, "files");
  await mkdir(files); await writeFile(join(files, "logo.png"), "x");
  process.env.FILES_DIR = files;
  const id = (await h.action({ action: "create", name: "Restore Me", contact: "08000000000", interest: "Flyer design" })).json.id;
  await writeFile(join(dir, "backups-old"), ""); // not a backup: left alone
  const made = await h.action({ action: "desk_backups", run: true });
  assert.equal(made.status, 200, made.text);
  assert.match(made.json.made.db, /^db-\d{4}-\d{2}-\d{2}\.json\.gz$/);
  const names = await readdir(join(dir, "backups"));
  assert.ok(names.some((n) => /^db-/.test(n)));
  assert.ok(names.some((n) => /^files-.*\.tar\.gz$/.test(n)) || made.json.made.errors.length, "files backed up (when tar is there)");
  // An old backup past the keep period is removed.
  await writeFile(join(dir, "backups", "db-2020-01-01.json.gz"), "old");
  const { dailyLocalBackup, buildBackup, restoreBackup } = await import("../api/_lib/backup.mjs");
  assert.ok((await dailyLocalBackup(new Date(), 14)).removed >= 1);
  assert.ok(!(await readdir(join(dir, "backups"))).includes("db-2020-01-01.json.gz"));
  // Restore: a deleted customer comes back; existing rows aren't touched.
  const b = await buildBackup();
  await h.sql(`DELETE FROM customer_requests WHERE id = $1`, [id]);
  await h.sql(`UPDATE settings SET value = 'kept' WHERE key = 'free_revisions'`).catch(() => {});
  const rep = await restoreBackup(b.gz, { tables: ["customer_requests"] });
  assert.equal(rep.customer_requests, 1);
  assert.equal((await h.row(id)).name, "Restore Me");
  assert.equal((await restoreBackup(b.gz, { tables: ["customer_requests"] })).customer_requests, 0, "nothing twice");
  const newId = (await h.action({ action: "create", name: "After", contact: "08000000000", interest: "Flyer design" })).json.id;
  assert.ok(newId > id, "numbering carries on");
  delete process.env.FILES_DIR;
});

test("AI helper: brief + reply draft, nothing sent, daily limit with a counter", async () => {
  const prev = globalThis.fetch;
  globalThis.fetch = async (u, o) => {
    if (String(u).includes("generativelanguage") && String(o?.body || "").includes("THE CUSTOMER'S MESSAGE")) {
      const reply = JSON.stringify({ brief: { summary: "A birthday flyer for Kemi's cakes", words: "Kemi Cakes, birthday cakes from ₦15,000", colours: "pink and gold" }, missing: ["logo"], questions: ["When do you need it?"], reply: "Hello Kemi, thank you! Please send your logo. – SIRRADDO" });
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: reply }] }, finishReason: "STOP" }] }), { status: 200 });
    }
    return prev(u, o);
  };
  try {
    const id = (await h.action({ action: "create", name: "Kemi", contact: "08000000000", interest: "Flyer design" })).json.id;
    const n = h.sent.length;
    const r = await h.action({ action: "desk_ai", id, message: "hello pls i want flyer for my cake biz kemi cakes, birthday cakes from 15k, pink n gold abeg" });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.brief.colours, "pink and gold"); assert.deepEqual(r.json.missing, ["logo"]); assert.match(r.json.reply, /send your logo/);
    assert.equal(h.sent.length, n, "nothing is sent");
    assert.equal(r.json.usage.used, 1);
    process.env.AI_HELPER_DAILY_LIMIT = "1";
    const lim = await h.action({ action: "desk_ai", id, message: "another message here" });
    assert.equal(lim.status, 429); assert.match(lim.json.error, /limit/);
  } finally { globalThis.fetch = prev; delete process.env.AI_HELPER_DAILY_LIMIT; }
});
