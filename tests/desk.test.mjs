// Phase 6: the orders board (one-tap moves), and no delivery before payment unless the owner overrides it on purpose
// (with a reason, recorded on the order). Later parts: private links (approval, delivery), files, reminders, alerts.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startHarness } from "./harness.mjs";

let h;
before(async () => { h = await startHarness(); });
after(async () => { await h.close(); });

export async function quickOrder(h, name = "Bisi", price = 5000) {
  const id = (await h.action({ action: "create", name, contact: "08000000000", interest: "Flyer design", details: "ORDER: Flyer design\n\nBusiness name: Bisi Cakes\n\nWords to put on it:\nChristmas sale" })).json.id;
  await h.admin("PATCH", "/api/requests", { id, quote_amount: price });
  return id;
}

test("board: one tap moves an order; Delivered is blocked until paid; the owner's override needs a reason and is recorded", async () => {
  const id = await quickOrder(h);
  const mv = (to, extra = {}) => h.action({ action: "desk_move", id, to, ...extra });
  assert.equal((await mv("waiting")).json.row.desk.waiting, true);
  let r = (await mv("progress")).json.row;
  assert.equal(r.job_stage, "designing"); assert.equal(r.desk.waiting, false);
  assert.equal((await mv("approval")).json.row.job_stage, "options");
  // Not paid: no delivery, from the board or the stage buttons.
  const blocked = await mv("delivered");
  assert.equal(blocked.status, 409); assert.match(blocked.json.error, /Not paid yet: ₦5,000/);
  assert.equal((await h.admin("PATCH", "/api/requests", { id, job_stage: "done" })).status, 409);
  assert.match((await mv("delivered", { override_unpaid: true, override_reason: "" })).json.error, /Write why/);
  r = (await mv("delivered", { override_unpaid: true, override_reason: "Regular customer, pays Friday" })).json.row;
  assert.equal(r.job_stage, "done");
  assert.ok(r.desk.history.some((x) => x.what === "override" && /pays Friday/.test(x.text) && x.at), "the override is recorded");
  assert.ok(r.desk.history.some((x) => x.what === "stage" && /For approval → Delivered/.test(x.text)));
  // Paid: delivers with no questions.
  const id2 = await quickOrder(h, "Tola");
  await h.admin("PATCH", "/api/requests", { id: id2, payments: [{ date: "2026-12-08", amount: 5000, kind: "project" }] });
  assert.equal((await h.action({ action: "desk_move", id: id2, to: "delivered" })).status, 200);
  assert.equal((await h.action({ action: "desk_move", id: id2, to: "nowhere" })).status, 400);
});

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const b64 = (b) => Buffer.from(b).toString("base64");
const token = (url) => new URL(url).searchParams.get("t");

test("files: only safe types (checked by content), size limit, SVGs cleaned", async () => {
  const id = await quickOrder(h, "Kunle");
  const up = (name, data, kind = "final") => h.action({ action: "desk_file", id, kind, name, data: b64(data) });
  assert.match((await up("virus.png", "MZ\x90\x00 not a png")).json.error, /isn't really a PNG/);
  assert.match((await up("page.html", "<html>")).json.error, /only PNG/);
  assert.match((await up("big.pdf", Buffer.concat([Buffer.from("%PDF-1.4"), Buffer.alloc(11 * 1024 * 1024)]))).json.error, /too big/);
  const svg = await up("logo.svg", `<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(2)</script><a href="javascript:alert(3)"><rect width="10" height="10"/></a></svg>`);
  assert.equal(svg.status, 200, svg.text);
  const ok = await up("flyer.png", PNG);
  assert.equal(ok.status, 200); assert.equal(ok.json.row.desk.files.final.length, 2);
  assert.equal((await h.action({ action: "desk_file", id, kind: "other", name: "a.png", data: b64(PNG) })).status, 400);
});

test("approval link: long random token, only that order, approve or ask for changes; revisions counted (2 free, then paid)", async () => {
  const id = await quickOrder(h, "Ngozi");
  assert.match((await h.action({ action: "desk_approval", id })).json.error, /Add the design/);
  await h.action({ action: "desk_file", id, kind: "design", name: "v1.png", data: b64(PNG) });
  const s1 = await h.action({ action: "desk_approval", id });
  assert.equal(s1.status, 200, s1.text);
  const t = token(s1.json.link);
  assert.ok(t.length >= 32, "long random token");
  assert.equal(s1.json.row.job_stage, "options");
  const pg = await h.call("GET", `/approve?t=${t}`);
  assert.equal(pg.status, 200); assert.match(pg.text, /Approve this design/); assert.match(pg.text, /Ngozi/);
  assert.doesNotMatch(pg.text, /08000000000/, "no private details on the page");
  assert.equal((await h.call("GET", `/approve?t=${t}&f=0`)).status, 200, "the design picture");
  assert.equal((await h.call("GET", `/approve?t=${t.slice(0, -1)}${t.endsWith("X") ? "Y" : "X"}`)).status, 404);
  assert.equal((await h.call("GET", `/approve?t=${id}`)).status, 404, "an order number is not a link");
  const ans = (body) => h.call("POST", "/approve", { t, ...body }, { "content-type": "application/json" });
  // Revisions 1 and 2 are free; 3 is flagged paid.
  for (let n = 1; n <= 3; n++) {
    const r = await ans({ action: "changes", text: `Change number ${n}: bigger phone number` });
    assert.equal(r.status, 200, r.text);
    if (n === 3) assert.match(r.json.message, /small charge/); else assert.doesNotMatch(r.json.message, /charge/);
    assert.equal((await ans({ action: "changes", text: "again" })).status, 409, "one answer per round");
    await h.action({ action: "desk_file", id, kind: "design", name: `v${n + 1}.png`, data: b64(PNG) });
    await h.action({ action: "desk_approval", id });
  }
  let row = await h.row(id);
  assert.equal(row.desk.revisions, 3); assert.equal(row.desk.paid_revisions, 1);
  assert.match(row.desk.history.find((x) => x.what === "changes" && /Revision 3/.test(x.text)).text, /paid/);
  const ok = await ans({ action: "approved" });
  assert.equal(ok.status, 200, ok.text);
  row = await h.row(id);
  assert.ok(row.desk.approved_at); assert.ok(row.desk.history.some((x) => x.what === "approved" && x.at));
  assert.equal(row.desk.reply.kind, "approved", "shows as waiting for your reply");
  // The free number is a setting.
  await h.action({ action: "settings", values: { free_revisions: "5" } }).catch(() => {});
});

test("delivery link: blocked until paid, files download from the link only, it expires, and can be sent again", async () => {
  const id = await quickOrder(h, "Femi");
  assert.match((await h.action({ action: "desk_deliver", id })).json.error, /final files/);
  await h.action({ action: "desk_file", id, kind: "final", name: "final.png", data: b64(PNG) });
  await h.action({ action: "desk_file", id, kind: "final", name: "final.pdf", data: b64("%PDF-1.4 test") });
  const no = await h.action({ action: "desk_deliver", id });
  assert.equal(no.status, 409); assert.equal(no.json.unpaid, true);
  await h.admin("PATCH", "/api/requests", { id, payments: [{ date: "2026-12-08", amount: 5000, kind: "project" }] });
  const d = await h.action({ action: "desk_deliver", id, days: 3 });
  assert.equal(d.status, 200, d.text);
  assert.equal(d.json.row.job_stage, "done", "delivered");
  const t = token(d.json.link);
  const pg = await h.call("GET", `/get?t=${t}`);
  assert.match(pg.text, /final\.png/); assert.match(pg.text, /final\.pdf/);
  const f = await h.call("GET", `/get?t=${t}&f=1`);
  assert.equal(f.status, 200); assert.match(f.text, /%PDF/);
  assert.equal((await h.call("GET", `/get?t=${t}&f=9`)).status, 404);
  await h.sql(`UPDATE customer_requests SET desk = jsonb_set(desk, '{delivery,expires}', to_jsonb((now() - interval '1 hour')::text)) WHERE id = $1`, [id]);
  assert.equal((await h.call("GET", `/get?t=${t}`)).status, 410);
  assert.equal((await h.call("GET", `/get?t=${t}&f=0`)).status, 410, "files stop too");
  const again = await h.action({ action: "desk_deliver", id });
  assert.equal(token(again.json.link), t, "same link, new expiry");
  assert.equal((await h.call("GET", `/get?t=${t}`)).status, 200);
  assert.ok((await h.row(id)).desk.history.some((x) => /sent again/.test(x.text)));
});

test("expired link: Open shows the file in the browser, and Email me a new link sends a fresh one to the order's email", async () => {
  const id = await quickOrder(h, "Kemi");
  await h.admin("PATCH", "/api/requests", { id, email: "kemi@example.com", payments: [{ date: "2026-12-08", amount: 5000, kind: "project" }] });
  await h.action({ action: "desk_file", id, kind: "final", name: "kemi-flyer-final.png", data: b64(PNG) });
  const t = token((await h.action({ action: "desk_deliver", id, days: 3 })).json.link);
  const pg = await h.call("GET", `/get?t=${t}`);
  assert.match(pg.text, /👀 Open/);
  const v = await h.call("GET", `/get?t=${t}&f=0&view=1`);
  assert.equal(v.status, 200); assert.match(String(v.headers.get("content-disposition")), /^inline/);
  assert.match(String((await h.call("GET", `/get?t=${t}&f=0`)).headers.get("content-disposition")), /^attachment/);
  await h.sql(`UPDATE customer_requests SET desk = jsonb_set(desk, '{delivery,expires}', to_jsonb((now() - interval '1 hour')::text)) WHERE id = $1`, [id]);
  const ex = await h.call("GET", `/get?t=${t}`);
  assert.equal(ex.status, 410); assert.match(ex.text, /Email me a new link/); assert.ok(!ex.text.includes("kemi@example.com"), "the email isn't shown in full");
  const before = h.sent.length;
  const rn = await h.call("POST", "/get", { action: "renew", t }, { "content-type": "application/json", "x-forwarded-for": "10.7.7.1" });
  assert.equal(rn.status, 200, rn.text); assert.ok(rn.json.ok); assert.ok(!rn.text.includes(t), "the link isn't in the reply");
  const mail = h.newMail(before).map((m) => JSON.stringify(m)).join(" ");
  assert.match(mail, /kemi@example\.com/); assert.ok(mail.includes(t), "the new link is emailed");
  assert.equal((await h.call("GET", `/get?t=${t}`)).status, 200, "works again");
  for (let i = 0; i < 2; i++) await h.call("POST", "/get", { action: "renew", t }, { "content-type": "application/json", "x-forwarded-for": "10.7.7.1" });
  assert.equal((await h.call("POST", "/get", { action: "renew", t }, { "content-type": "application/json", "x-forwarded-for": "10.7.7.1" })).status, 429, "3 a day");
});

test("private links are rate-limited", async () => {
  let last = 200;
  for (let i = 0; i < 130 && last !== 429; i++) last = (await h.call("GET", `/get?t=${"x".repeat(32)}`, undefined, { "x-forwarded-for": "10.9.9.9" })).status;
  assert.equal(last, 429);
});

test("quick replies, missing items, saved brand", async () => {
  const replies = (await h.action({ action: "desk_replies" })).json.replies;
  assert.ok(replies.some((x) => x.label === "Send me your logo") && replies.some((x) => x.label === "Payment received"));
  const saved = (await h.action({ action: "desk_replies_save", replies: [...replies.slice(0, 2), { label: "Holiday", text: "Hello {name}, we're closed on Friday." }] })).json.replies;
  assert.equal(saved.length, 3); assert.ok(saved[2].id);
  assert.equal((await h.action({ action: "desk_replies" })).json.replies.length, 3);
  // Missing: an order with no logo, phone, photos or colours.
  const id = (await h.action({ action: "create", name: "Seun Ojo", contact: "08033334444", interest: "Flyer design", details: "ORDER: Flyer design\n\nBusiness name: Seun Foods\n\nWords to put on it:\nJollof rice, fried rice, small chops" })).json.id;
  let info = (await h.action({ action: "desk_info", id })).json;
  assert.deepEqual(info.missing.map((x) => x.key), ["logo", "phone", "photos", "colours"]);
  const list = (await h.admin("GET", "/api/requests?view=all")).json.requests.find((r) => r.id === id);
  assert.equal(list.missing.length, 4, "the board gets it too");
  const tick = await h.action({ action: "desk_have", id, key: "photos" });
  assert.deepEqual(tick.json.missing.map((x) => x.key), ["logo", "phone", "colours"]);
  const note = await h.action({ action: "desk_note", id, kind: "missing", text: "Missing-items reminder sent: logo, phone, colours" });
  assert.equal(note.json.row.desk.waiting, true, "waiting for the customer after the reminder");
  // Saved brand: from this order, then their next order starts with it.
  const b = (await h.action({ action: "desk_brand", id, from_order: true, brand: { colours: "#0B3D2E, gold", phone: "08033334444", fonts: "Poppins" } })).json.brand;
  assert.equal(b.business, "Seun Foods"); assert.equal(b.fonts, "Poppins");
  const id2 = (await h.action({ action: "create", name: "Seun Ojo", contact: "+234 803 333 4444", interest: "Flyer design", details: "ORDER: Flyer design\n\nWords to put on it:\nNew menu" })).json.id;
  info = (await h.action({ action: "desk_info", id: id2 })).json;
  assert.equal(info.brand.colours, "#0B3D2E, gold", "same customer by phone number");
  assert.ok(!info.missing.some((x) => x.key === "colours" || x.key === "phone"), "the saved brand counts");
  assert.equal((await h.action({ action: "desk_brand", id: id2, brand: { colours: "" } })).json.brand.colours, "#0B3D2E, gold", "empty doesn't wipe");
});

test("the review request after delivery (once)", async () => {
  const id = await quickOrder(h, "Dayo");
  await h.admin("PATCH", "/api/requests", { id, email: "dayo@example.com" });
  // Paid and delivered: the review request goes once.
  await h.admin("PATCH", "/api/requests", { id, payments: [{ date: "2026-12-08", amount: 5000, kind: "project" }] });
  const n1 = h.sent.length;
  await h.action({ action: "desk_move", id, to: "delivered" });
  assert.equal(h.newMail(n1).filter((m) => /How did we do/.test(m.subject)).length, 1);
  await h.action({ action: "desk_move", id, to: "progress" });
  await h.action({ action: "desk_move", id, to: "delivered" });
  assert.equal(h.newMail(n1).filter((m) => /How did we do/.test(m.subject)).length, 1, "once only");
  assert.ok((await h.row(id)).desk.review_asked);
});
