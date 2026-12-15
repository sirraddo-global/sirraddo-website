// Phase 7: income boosters. Prices and add-ons from admin (server totals), codes, reminders, paid downloads, printing, packages.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startHarness } from "./harness.mjs";

let h;
before(async () => { h = await startHarness(); });
after(async () => { await h.close(); });
const J = { "content-type": "application/json" };
export const order = (h, body) => h.call("POST", "/api/order", { name: "Ada Obi", contact: "08000000000", ...body }, J);

test("prices and add-ons: edited in admin, totals worked out on the server, each add-on on the invoice, rush changes the deadline", async () => {
  const cat = (await h.action({ action: "catalog_get" })).json;
  assert.equal(cat.prices.flyer, 5000);
  assert.ok(cat.addons.find((a) => a.id === "express").on); assert.equal(cat.addons.find((a) => a.id === "rush24").on, false, "new add-ons start off");
  const addons = cat.addons.map((a) => a.id === "rush24" ? { ...a, on: true, price: 4000 } : a.id === "revisions" ? { ...a, on: true } : a);
  const saved = await h.action({ action: "catalog_save", catalog: { prices: { flyer: 6000 }, addons } });
  assert.equal(saved.status, 200, saved.text);
  assert.match((await h.action({ action: "catalog_save", catalog: { prices: { flyer: "abc" } } })).json.error, /whole number/);
  const pub = (await h.call("GET", "/api/order")).json.catalog;
  assert.equal(pub.prices.flyer, 6000); assert.ok(pub.addons.some((a) => a.id === "rush24"));
  assert.ok(!pub.addons.some((a) => a.id === "source"), "switched-off add-ons aren't offered");
  // The browser's price is ignored; unknown / switched-off / other-service add-ons are ignored.
  const o = await order(h, { service: "Flyer design", words: "Christmas sale this weekend", extras: ["rush24", "revisions", "source", "nope"], total: 10, price: 1 });
  assert.equal(o.status, 200, o.text);
  const id = Number(o.json.ref.replace(/\D/g, ""));
  let r = await h.row(id);
  assert.equal(r.quote_amount, 6000 + 4000 + 2000);
  assert.deepEqual(r.desk.lines.map((l) => [l.label, l.amount]), [["Flyer design", 6000], ["Rush delivery (24 hours)", 4000], ["2 extra revisions", 2000]]);
  assert.equal(r.desk.rush, true); assert.equal(r.desk.extra_revisions, 2);
  assert.match(r.details, /Extras: Rush delivery \(24 hours\) \(\+₦4,000\), 2 extra revisions \(\+₦2,000\) · Total ₦12,000/);
  const inv = await h.call("GET", `/doc?t=${r.doc_token}&type=invoice`);
  assert.match(inv.text, /Rush delivery \(24 hours\)/); assert.match(inv.text, /2 extra revisions/);
  // Rush: once paid, the promised date is 1 working day away (normal flyers: 2).
  await h.admin("PATCH", "/api/requests", { id, payments: [{ date: "2026-12-08", amount: 12000, kind: "project" }] });
  r = await h.row(id);
  const { addWorkdays } = await import("../api/_lib/graphics.mjs");
  assert.equal(r.deliver_by, addWorkdays(new Date(Date.now() + 3600000).toISOString().slice(0, 10), 1));
  // Logos don't get flyer-only add-ons.
  const l = await order(h, { service: "Logo design", business: "Ada Foods", words: "", extras: ["express"], contact: "08000000001" });
  assert.equal((await h.row(Number(l.json.ref.replace(/\D/g, "")))).quote_amount, 20000);
  // Staff can't change prices.
  assert.equal((await h.call("POST", "/api/requests", { action: "catalog_get" }, J)).status, 401);
});

test("discount codes: percent or fixed, dates, minimum, services, total and per-customer uses, on/off; server only; rate-limited", async () => {
  const save = (code, isNew = true) => h.action({ action: "mk_code_save", isNew, code });
  assert.equal((await save({ code: "xmas-15", kind: "percent", value: 15, ends: "2099-12-31", max_uses: 2, per_customer: 1, services: ["flyer"] })).status, 200);
  assert.equal((await save({ code: "XMAS15", kind: "percent", value: 15 })).status, 400, "already exists");
  await save({ code: "TAKE1000", kind: "fixed", value: 1000, min_order: 10000 });
  await save({ code: "LATER", kind: "percent", value: 10, starts: "2099-01-01" });
  await save({ code: "OLD", kind: "percent", value: 10, ends: "2020-01-01" });
  await save({ code: "OFFCODE", kind: "percent", value: 10, on: false });
  const check = (code, extra = {}, ip = "10.1.1.1") => h.call("POST", "/api/order", { action: "code_check", code, service: "Flyer design", contact: "08011112222", ...extra }, { ...J, "x-forwarded-for": ip });
  let c = await check("xmas15");
  assert.equal(c.status, 200, c.text); assert.equal(c.json.subtotal, 6000); assert.equal(c.json.discount, 900); assert.equal(c.json.total, 5100);
  assert.match((await check("XMAS15", { service: "Logo design" })).json.error, /isn't for this service/);
  assert.match((await check("TAKE1000")).json.error, /at least ₦10,000/);
  assert.match((await check("LATER")).json.error, /isn't active yet/);
  assert.match((await check("OLD")).json.error, /ended/);
  assert.match((await check("OFFCODE")).json.error, /isn't valid/);
  // An order with the code: the discount is on the order, its lines and the invoice.
  const o = await order(h, { service: "Flyer design", words: "Christmas sale", code: "XMAS15", contact: "08011112222" });
  assert.equal(o.status, 200, o.text);
  const r = await h.row(Number(o.json.ref.replace(/\D/g, "")));
  assert.equal(r.quote_amount, 5100);
  assert.match(r.details, /Discount code: XMAS15 \(15% off, −₦900\)/);
  assert.match((await h.call("GET", `/doc?t=${r.doc_token}&type=invoice`)).text, /Discount \(code XMAS15/);
  // Per customer: once. Total: 2.
  assert.match((await check("XMAS15", {}, "10.1.1.2")).json.error, /already used/);
  assert.equal((await order(h, { service: "Flyer design", words: "Another sale", code: "XMAS15", contact: "08033334444" })).status, 200);
  assert.match((await check("XMAS15", { contact: "08055556666" }, "10.1.1.3")).json.error, /fully used/);
  const list = (await h.action({ action: "mk_codes" })).json.codes;
  assert.equal(list.find((x) => x.code === "XMAS15").uses, 2);
  // Referral code for a customer: orders counted per code.
  const ref = (await h.action({ action: "mk_code_referral", type: "customer", id: r.id })).json.codes.find((x) => x.owner_id === r.id);
  assert.ok(ref && ref.owner_type === "customer");
  const o2 = await order(h, { service: "Flyer design", words: "Referred sale", code: ref.code, contact: "08077778888" });
  assert.match((await h.row(Number(o2.json.ref.replace(/\D/g, "")))).details, /referred by/);
  assert.equal((await h.action({ action: "mk_codes" })).json.codes.find((x) => x.code === ref.code).uses, 1);
  assert.equal((await h.action({ action: "mk_code_delete", code: "XMAS15" })).status, 400, "used codes are switched off, not deleted");
  // Guessing is rate-limited.
  let last = 200; for (let i = 0; i < 12 && last !== 429; i++) last = (await check("GUESS" + i, {}, "10.9.9.8")).status;
  assert.equal(last, 429);
});

test("seasonal offers: scheduled ahead, shown only between their days", async () => {
  const today = new Date(Date.now() + 3600000).toISOString().slice(0, 10);
  await h.action({ action: "mk_offers_save", scheduled: [{ title: "Back to school: 10% off CVs", starts: "2099-01-01", until: "2099-01-31" }, { title: "Christmas 15% off flyers", starts: "2020-12-01", until: today }] });
  const site = (await h.call("GET", "/api/site?greeting=1")).json;
  assert.equal(site.offer?.title, "Christmas 15% off flyers");
  assert.match((await h.action({ action: "mk_offers_save", scheduled: [{ title: "Bad", starts: "2099-02-01", until: "2099-01-01" }] })).json.error, /before the first day/);
  await h.action({ action: "mk_offers_save", scheduled: [{ title: "Old one", starts: "2020-01-01", until: "2020-01-31" }] });
  assert.equal((await h.call("GET", "/api/site?greeting=1")).json.offer, null, "gone by itself when it ends");
});

test("follow-up: reminders on the schedule (3 at most), email by itself, WhatsApp by one tap, stop link, never after payment", async () => {
  const F = await import("../api/_lib/followup.mjs");
  assert.match((await h.action({ action: "fu_settings_save", settings: { hours: "1, 24, 72, 100" } })).json.error, /3 reminders at most/);
  assert.equal((await h.action({ action: "fu_settings_save", settings: { hours: "1, 24, 72", channel: "both" } })).status, 200);
  const o = await order(h, { service: "Flyer design", words: "Sallah sale", email: "tunde@example.com", contact: "08099990000" });
  const id = Number(o.json.ref.replace(/\D/g, ""));
  const n0 = h.sent.length;
  assert.equal((await F.runFollowups(new Date())).emailed, 0, "not yet: 1 hour after the order");
  const at = (hours) => new Date(Date.now() + hours * 3600000);
  assert.equal((await F.runFollowups(at(1.1))).emailed, 1);
  const mail = h.newMail(n0).find((m) => /waiting for payment/.test(m.subject));
  assert.ok(mail && /\/pay\?t=/.test(mail.html) && /\/stop\?t=/.test(mail.html), "pay button for this order and a stop link");
  assert.doesNotMatch(mail.html, /only \d+ left|hurry|last chance/i, "honest wording");
  assert.equal((await F.runFollowups(at(2))).emailed, 0, "the next one waits for 24 hours");
  // Remind now by WhatsApp: the message to send, with this order's pay link; it counts.
  const w = await h.action({ action: "fu_remind", id, channel: "whatsapp" });
  assert.equal(w.status, 200, w.text); assert.match(w.json.whatsapp, /\/pay\?t=/); assert.match(w.json.whatsapp, /No more reminders: .*\/stop\?t=/);
  assert.equal((await F.runFollowups(at(73))).emailed, 1, "the third");
  assert.match((await h.action({ action: "fu_remind", id, channel: "email" })).json.error, /3 reminders already sent/);
  assert.equal((await h.row(id)).desk.reminders.length, 3);
  assert.ok((await h.action({ action: "fu_list" })).json.list.some((x) => x.id === id && x.sent === 3));
  // The customer stops reminders (a page with a button, then POST): nothing more, for their other orders too.
  const o2 = await order(h, { service: "Flyer design", words: "Another one", email: "tunde@example.com", contact: "08099990000" });
  const id2 = Number(o2.json.ref.replace(/\D/g, ""));
  const stopUrl = new URL(mail.html.match(/href="([^"]*\/stop\?t=[^"]+)"/)[1].replace(/&amp;/g, "&"));
  const pg = await h.call("GET", stopUrl.pathname + stopUrl.search);
  assert.match(pg.text, /Stop reminders\?/);
  assert.equal(await F.optedOut(await h.row(id2)), false, "opening the link alone doesn't stop them");
  assert.match((await h.call("POST", stopUrl.pathname + stopUrl.search, "")).text, /no more reminders/);
  assert.equal((await F.runFollowups(at(5))).emailed, 0);
  assert.match((await h.action({ action: "fu_remind", id: id2, channel: "email" })).json.error, /no more reminders/);
  // Paid: never reminded.
  const o3 = await order(h, { service: "Flyer design", words: "Paid one", email: "bola@example.com", contact: "08011110000" });
  const id3 = Number(o3.json.ref.replace(/\D/g, ""));
  await h.admin("PATCH", "/api/requests", { id: id3, payments: [{ date: "2026-12-08", amount: 99999, kind: "project" }] });
  assert.match((await h.action({ action: "fu_remind", id: id3, channel: "email" })).json.error, /Nothing to remind/);
  // Waiting on the customer: a reminder listing what's missing.
  const id4 = (await h.action({ action: "create", name: "Wale", contact: "08022220000", interest: "Flyer design", email: "wale@example.com", details: "ORDER: Flyer design\n\nWords to put on it:\nPromo" })).json.id;
  await h.admin("PATCH", "/api/requests", { id: id4, quote_amount: 6000, payments: [{ date: "2026-12-08", amount: 6000, kind: "project" }] });
  await h.action({ action: "desk_move", id: id4, to: "waiting" });
  const n1 = h.sent.length;
  await F.runFollowups(at(2));
  const wm = h.newMail(n1).find((m) => /waiting for a few things/.test(m.subject));
  assert.ok(wm && /logo/i.test(wm.html), "lists what is missing");
});

test("template shop: preview only in public, clean file locked until paid, private expiring link, re-send, sales per template", async () => {
  const png = "data:image/png;base64," + Buffer.from("CLEAN-DESIGN-BYTES").toString("base64");
  const prev = "data:image/jpeg;base64," + Buffer.from("PREVIEW-MARKED").toString("base64");
  const tpl = { title: "Birthday flyer, gold", cat: "Flyers", price: "2,500", image: png, preview: prev, edit: { name: "birthday.pdf", data: "data:application/pdf;base64," + Buffer.from("%PDF-1").toString("base64") } };
  assert.match((await h.action({ action: "tpl_save", template: tpl })).json.error, /commercial use/, "must confirm fonts and photos are safe to sell");
  const s = await h.action({ action: "tpl_save", template: { ...tpl, licence: true } });
  assert.equal(s.status, 200, s.text);
  const t = s.json.templates[0];
  assert.equal(t.price, 2500); assert.equal(t.sales, 0);
  // Public list: the preview only, never the clean file's key.
  const shop = await h.call("GET", "/api/order?shop=1");
  assert.equal(shop.json.templates.length, 1);
  assert.ok(!/private\/|file_key|CLEAN/.test(shop.text));
  const { getPrivateFile } = await import("../api/_lib/platform.mjs");
  const [row0] = await h.sql(`SELECT file_key FROM shop_templates WHERE id = $1`, [t.id]);
  assert.match(row0.file_key, /^private\//);
  const { getFileResponse } = await import("../api/_lib/platform.mjs");
  assert.equal(await getFileResponse(row0.file_key), null, "/files/ never serves private files");
  assert.equal(String((await getPrivateFile(row0.file_key)).data), "CLEAN-DESIGN-BYTES");
  // Buy: the price comes from the server.
  const b = await h.call("POST", "/api/order", { action: "template_buy", id: t.id, name: "Tolu Ade", contact: "08000000000", email: "tolu@example.com", price: 1 }, J);
  assert.equal(b.status, 200, b.text);
  const id = Number(b.json.ref.replace(/\D/g, ""));
  let r = await h.row(id);
  assert.equal(r.quote_amount, 2500); assert.equal(r.desk.download.ref, t.id);
  assert.equal(r.desk.download.token, undefined, "no download link before payment");
  // Pay on Paystack (verified on the server), then the link appears and is emailed.
  const mail0 = h.sent.length;
  const start = await h.call("POST", "/api/pay", { agree: true, t: r.doc_token, for: "deposit", email: "tolu@example.com" });
  assert.equal(start.status, 200, start.text);
  const ref = start.json.url.split("ref=")[1];
  const back = await h.call("GET", `/pay?t=${r.doc_token}&reference=${ref}`);
  assert.match(back.text, /Download now/);
  r = await h.row(id);
  const tok = r.desk.download.token;
  assert.ok(tok.length >= 30); assert.equal(r.job_stage, "done");
  assert.ok(h.sent.slice(mail0).some((m) => m.to.includes("tolu@example.com") && m.html.includes(`/dl?t=${tok}`)));
  const page = await h.call("GET", `/dl?t=${tok}`);
  assert.match(page.text, /Download the design/); assert.match(page.text, /editable copy/);
  const file = await h.call("GET", `/dl?t=${tok}&f=file`);
  assert.equal(file.status, 200); assert.equal(file.text, "CLEAN-DESIGN-BYTES");
  assert.equal((await h.call("GET", `/dl?t=${tok}&f=edit`)).text, "%PDF-1");
  assert.equal((await h.call("GET", `/dl?t=wrong${tok.slice(5)}&f=file`)).status, 404);
  // Expired: locked; sending again gives a fresh link and the old one stops.
  await h.sql(`UPDATE customer_requests SET desk = jsonb_set(desk, '{download,expires}', '"2020-01-01T00:00:00Z"') WHERE id = $1`, [id]);
  assert.equal((await h.call("GET", `/dl?t=${tok}&f=file`)).status, 410);
  const again = await h.action({ action: "dl_resend", id });
  assert.equal(again.status, 200, again.text);
  assert.notEqual(again.json.link.split("t=")[1], tok);
  assert.equal((await h.call("GET", `/dl?t=${tok}&f=file`)).status, 404);
  assert.equal((await h.call("GET", `${again.json.link.replace(/^https?:\/\/[^/]+/, "")}&f=file`)).status, 200);
  // Sales per template; a sold template can't be deleted (only switched off).
  const list = (await h.action({ action: "tpl_list" })).json.templates;
  assert.equal(list[0].sales, 1); assert.equal(list[0].revenue, 2500);
  assert.match((await h.action({ action: "tpl_delete", id: t.id })).json.error, /switch it off/);
});

test("paid downloads: an unpaid order never gets the clean file", async () => {
  const png = "data:image/png;base64," + Buffer.from("X").toString("base64");
  const s = await h.action({ action: "tpl_save", template: { title: "Menu, green", cat: "Menus & price lists", price: 1500, image: png, preview: png, licence: true } });
  const t = s.json.templates.find((x) => x.title === "Menu, green");
  const b = await h.call("POST", "/api/order", { action: "template_buy", id: t.id, name: "Bayo", contact: "08000000000", email: "bayo@example.com" }, J);
  const id = Number(b.json.ref.replace(/\D/g, ""));
  assert.equal((await h.action({ action: "dl_resend", id })).status, 409, "locked until paid");
  // A part payment recorded by hand: still locked.
  await h.admin("PATCH", "/api/requests", { id, payments: [{ date: "2026-12-08", amount: 500, kind: "project" }] });
  assert.equal((await h.row(id)).desk.download.token, undefined);
  // Paid in full by transfer, recorded in admin: the link is made.
  await h.admin("PATCH", "/api/requests", { id, payments: [{ date: "2026-12-08", amount: 500, kind: "project" }, { date: "2026-12-08", amount: 1000, kind: "project" }] });
  const r = await h.row(id);
  assert.ok(r.desk.download.token);
  // Refunded / cancelled (lost): locked again.
  await h.admin("PATCH", "/api/requests", { id, status: "lost" });
  assert.equal((await h.call("GET", `/dl?t=${r.desk.download.token}&f=file`)).status, 402);
});

test("free tools: CV and QR poster previews are free; the clean files are made or released on the server only after payment, at the admin price", async () => {
  assert.deepEqual((await h.call("GET", "/api/order?tools=1")).json, { cv: 1500, qr: 1000, on: true });
  const set = await h.action({ action: "dl_settings_save", settings: { cv_price: "2,000", qr_price: 800 } });
  assert.equal(set.status, 200, set.text);
  assert.equal((await h.call("GET", "/api/order?tools=1")).json.cv, 2000);
  // CV: nothing is made before payment; the browser's price is ignored.
  const cv = { name: "Ada Obi", headline: "Accountant", contact: { phone: "08000000000", email: "ada@example.com" }, summary: "Careful accountant with 5 years in retail.",
    experience: [{ role: "Accountant", company: "Shoprite", dates: "2020 - now", bullets: ["Closed the books every month"] }], education: [{ qualification: "BSc Accounting", school: "UI", dates: "2019" }], skills: ["Excel"] };
  assert.match((await h.call("POST", "/api/order", { action: "tool_buy", tool: "cv", cv: { name: "A" }, name: "Ada", email: "ada@example.com" }, J)).json.error, /full name/);
  const b = await h.call("POST", "/api/order", { action: "tool_buy", tool: "cv", cv, layout: "modern", name: "Ada Obi", contact: "08000000000", email: "ada@example.com", price: 1 }, J);
  assert.equal(b.status, 200, b.text);
  const id = Number(b.json.ref.replace(/\D/g, ""));
  let r = await h.row(id);
  assert.equal(r.quote_amount, 2000); assert.equal(r.interest, "CV download");
  assert.equal(r.desk.download.file_key, undefined, "no clean file before payment");
  const start = await h.call("POST", "/api/pay", { agree: true, t: r.doc_token, for: "deposit", email: "ada@example.com" });
  const back = await h.call("GET", `/pay?t=${r.doc_token}&reference=${start.json.url.split("ref=")[1]}`);
  assert.match(back.text, /Download now/);
  r = await h.row(id);
  const tok = r.desk.download.token;
  const page = await h.call("GET", `/dl?t=${tok}`);
  assert.match(page.text, /Download my CV \(PDF\)/); assert.match(page.text, /Word file/);
  const pdf = await h.call("GET", `/dl?t=${tok}&f=file`);
  assert.match(pdf.text, /^%PDF-/); assert.ok(!pdf.text.includes("PREVIEW"), "the paid PDF has no PREVIEW mark");
  const docx = await h.call("GET", `/dl?t=${tok}&f=edit`);
  assert.match(docx.text, /^PK/);
  // QR poster: the picture must be the real size; kept private and released (with a print PDF) only after payment.
  const { deflateSync } = await import("node:zlib");
  const png = (w, hgt) => { // a real, tiny-content PNG of the given size (one grey row repeated)
    const crc = (buf) => { let c, t = []; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } let x = 0xffffffff; for (const v of buf) x = t[(x ^ v) & 255] ^ (x >>> 8); return (x ^ 0xffffffff) >>> 0; };
    const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
    const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(hgt, 4); ihdr[8] = 8; ihdr[9] = 0;
    const raw = Buffer.alloc((w + 1) * hgt, 200); for (let y = 0; y < hgt; y++) raw[y * (w + 1)] = 0;
    return "data:image/png;base64," + Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]).toString("base64");
  };
  assert.match((await h.call("POST", "/api/order", { action: "tool_buy", tool: "qr", poster: { size: "a5", png: png(100, 100) }, name: "Bisi", email: "bisi@example.com" }, J)).json.error, /make the poster again/, "wrong size refused");
  const q = await h.call("POST", "/api/order", { action: "tool_buy", tool: "qr", poster: { size: "a5", design: "Bold", png: png(1748, 2480), business: "Bisi Foods" }, name: "Bisi", email: "bisi@example.com" }, J);
  assert.equal(q.status, 200, q.text);
  const qid = Number(q.json.ref.replace(/\D/g, ""));
  r = await h.row(qid);
  assert.equal(r.quote_amount, 800); assert.ok(r.desk.download.pending_key.startsWith("private/"));
  assert.equal((await h.action({ action: "dl_resend", id: qid })).status, 409, "locked until paid");
  await h.admin("PATCH", "/api/requests", { id: qid, payments: [{ date: "2026-12-08", amount: 800, kind: "project" }] });
  r = await h.row(qid);
  const qt = r.desk.download.token;
  assert.match((await h.call("GET", `/dl?t=${qt}`)).text, /PDF \(to print\)/);
  const pngOut = await h.call("GET", `/dl?t=${qt}&f=file`);
  assert.equal(pngOut.status, 200);
  assert.match((await h.call("GET", `/dl?t=${qt}&f=edit`)).text, /^%PDF-/);
});

test("printing: admin price list and delivery areas, server price and date, full payment before printing, Printing → Ready → Delivered with who did it", async () => {
  // Printing isn't offered (15 Dec 2026): orders and quotes are refused while PRINT_SERVICE isn't "on".
  assert.equal((await h.call("POST", "/api/order", { action: "print_quote", item: "flyers" })).status, 410);
  process.env.PRINT_SERVICE = "on"; // the kept code still works if it's ever switched back on
  // Off with no prices until set.
  assert.equal((await h.call("GET", "/api/order?print=1")).json.on, false);
  const cur = (await h.action({ action: "print_get" })).json.print;
  const flyers = cur.items.find((i) => i.id === "flyers");
  flyers.rows = [{ size: "A5", paper: "130gsm gloss", qty: 100, cost: 9000, price: 15000 }, { size: "A5", paper: "130gsm gloss", qty: 500, cost: 30000, price: 45000 }];
  assert.match((await h.action({ action: "print_save", print: { ...cur, items: [{ ...flyers, rows: [{ size: "A5", paper: "130gsm gloss", qty: 100, cost: 9000, price: 5000 }] }] } })).json.error, /below your cost/);
  const saved = await h.action({ action: "print_save", print: { ...cur, on: true, min_days: 3, printer_whatsapp: "08000000000", items: [flyers, ...cur.items.filter((i) => i.id !== "flyers")],
    areas: [{ label: "Ibadan (in town)", fee: 1500, days: 1 }, { label: "Lagos", fee: 5000, days: 2 }] } });
  assert.equal(saved.status, 200, saved.text);
  const pub = (await h.call("GET", "/api/order?print=1")).json;
  assert.equal(pub.on, true); assert.equal(pub.items.length, 1, "only items with prices show");
  assert.ok(!JSON.stringify(pub).includes("9000"), "never shows your cost");
  // Quote: server price; delivery fee and days by area; never fewer days than allowed.
  const qd = await h.call("POST", "/api/order", { action: "print_quote", item: "flyers", size: "A5", paper: "130gsm gloss", qty: 100, method: "delivery", area: "lagos", total: 10 }, J);
  assert.equal(qd.json.total, 20000); assert.equal(qd.json.days, 5);
  assert.equal((await h.call("POST", "/api/order", { action: "print_quote", item: "flyers", size: "A5", paper: "130gsm gloss", qty: 100, method: "pickup" }, J)).json.days, 3);
  assert.equal((await h.call("POST", "/api/order", { action: "print_quote", item: "flyers", size: "A4", paper: "130gsm gloss", qty: 100, method: "pickup" }, J)).status, 400);
  // Order: needs a design and an address for delivery.
  const base = { action: "print_order", item: "flyers", size: "A5", paper: "130gsm gloss", qty: 500, method: "delivery", area: "ibadan-in-town", name: "Kemi", phone: "08000000000", email: "kemi@example.com" };
  assert.match((await h.call("POST", "/api/order", { ...base, address: "12 Ring Road, Ibadan" }, J)).json.error, /Upload your design/);
  assert.match((await h.call("POST", "/api/order", { ...base, files: [{ url: "https://x.test/f.pdf", name: "f.pdf" }] }, J)).json.error, /address/);
  const o = await h.call("POST", "/api/order", { ...base, address: "12 Ring Road, Ibadan", files: [{ url: "https://x.test/flyer.pdf", name: "flyer.pdf" }] }, J);
  assert.equal(o.status, 200, o.text);
  const id = Number(o.json.ref.replace(/\D/g, ""));
  let r = await h.row(id);
  assert.equal(r.quote_amount, 46500); assert.equal(r.deposit_pct, 100); assert.equal(r.interest, "Printing");
  assert.equal(r.deliver_by, null, "no date until paid");
  // Can't start printing before full payment (no override).
  assert.match((await h.action({ action: "desk_move", id, to: "printing", who: "Ade Prints", override_unpaid: true, override_reason: "trust" })).json.error, /full payment/);
  assert.match((await h.action({ action: "desk_move", id, to: "progress" })).json.error, /Print orders go/);
  await h.admin("PATCH", "/api/requests", { id, payments: [{ date: "2026-12-09", amount: 20000, kind: "project" }] });
  assert.equal((await h.row(id)).deliver_by, null, "part-paid: still no date");
  assert.equal((await h.action({ action: "desk_move", id, to: "printing", who: "Ade Prints" })).status, 409);
  await h.admin("PATCH", "/api/requests", { id, payments: [{ date: "2026-12-09", amount: 20000, kind: "project" }, { date: "2026-12-09", amount: 26500, kind: "project" }] });
  r = await h.row(id);
  const { addWorkdays } = await import("../api/_lib/graphics.mjs");
  const today = new Date(Date.now() + 3600 * 1000).toISOString().slice(0, 10);
  assert.equal(r.deliver_by, addWorkdays(today, 4), "3 days allowed + 1 for the area");
  // Order sheet for the printer.
  const sheet = await h.action({ action: "print_sheet", id });
  assert.match(sheet.json.text, /Size: A5/); assert.match(sheet.json.text, /Quantity: 500/); assert.match(sheet.json.text, /flyer\.pdf/); assert.match(sheet.json.text, /12 Ring Road/);
  assert.equal(sheet.json.printer_whatsapp, "08000000000");
  // Stages with who did it.
  assert.match((await h.action({ action: "desk_move", id, to: "printing" })).json.error, /Who is printing/);
  { const m = await h.action({ action: "desk_move", id, to: "printing", who: "Ade Prints" }); assert.equal(m.status, 200, m.text); }
  assert.equal((await h.action({ action: "desk_move", id, to: "ready" })).status, 200);
  assert.equal((await h.action({ action: "desk_move", id, to: "delivered", who: "Musa (rider)" })).status, 200);
  r = await h.row(id);
  assert.equal(r.job_stage, "done"); assert.equal(r.desk.print.printed_by, "Ade Prints"); assert.equal(r.desk.print.delivered_by, "Musa (rider)");
  assert.ok(r.desk.history.some((x) => /printed by Ade Prints/.test(x.text)));
  // The customer's tracker shows the print steps only.
  const tr = await h.call("GET", `/track?t=${r.doc_token}`);
  assert.match(tr.text, /Printing/); assert.ok(!/Options sent/.test(tr.text));
  delete process.env.PRINT_SERVICE;
});

test("bulk packages: built in admin from services and add-ons, ordered or quoted, linked jobs with progress, used and left, last piece needs full payment", async () => {
  assert.match((await h.action({ action: "bulk_save", packages: [{ name: "School term pack", items: [{ key: "nope", qty: 1 }], price: 50000 }] })).json.error, /choose a service/);
  const s = await h.action({ action: "bulk_save", packages: [{ name: "School term pack", audience: "Schools", price: 30000, deposit_pct: 50, valid_days: 90,
    show_saving: true, items: [{ key: "flyer", qty: 3, label: "flyers" }, { key: "social", qty: 2, label: "social posts" }] }] });
  assert.equal(s.status, 200, s.text);
  const pub = (await h.call("GET", "/api/order?bulk=1")).json.packages[0];
  assert.equal(pub.price, 30000); assert.equal(pub.lines.length, 2);
  assert.ok(pub.worth > 0 && pub.saving === Math.max(0, pub.worth - 30000), "saving from live prices");
  await h.action({ action: "bulk_save", packages: [{ ...(await h.action({ action: "bulk_get" })).json.packages[0], show_saving: false }] });
  assert.equal((await h.call("GET", "/api/order?bulk=1")).json.packages[0].saving, 0, "saving hidden unless you choose to show it");
  // Quote request (nothing to pay).
  const qt = await h.call("POST", "/api/order", { action: "bulk_quote", name: "Mrs Ade", contact: "08000000000", need: "40 flyers and 2 banners for our school's end of year", audience: "Schools" }, J);
  assert.equal(qt.status, 200, qt.text);
  assert.equal((await h.row(Number(qt.json.ref.replace(/\D/g, "")))).interest, "Bulk package quote");
  // Order: server price and deposit; no jobs until the deposit is paid.
  const o = await h.call("POST", "/api/order", { action: "bulk_order", id: pub.id, name: "Grace College", contact: "08000000000", email: "grace@example.com", price: 1 }, J);
  assert.equal(o.status, 200, o.text);
  const id = Number(o.json.ref.replace(/\D/g, ""));
  let r = await h.row(id);
  assert.equal(r.quote_amount, 30000); assert.equal(r.deposit_pct, 50); assert.equal(r.desk.package.jobs, undefined);
  await h.admin("PATCH", "/api/requests", { id, payments: [{ date: "2026-12-09", amount: 15000, kind: "project" }] });
  r = await h.row(id);
  assert.equal(r.desk.package.jobs.length, 2, "one linked job per line");
  const [fj, sj] = r.desk.package.jobs;
  assert.equal((await h.row(fj)).desk.pkg_line.qty, 3);
  // Can't just mark a linked job delivered; +1 done counts up.
  assert.match((await h.action({ action: "desk_move", id: fj, to: "delivered" })).json.error, /\+1 done/);
  for (let i = 0; i < 3; i++) assert.equal((await h.action({ action: "bulk_done", id: fj, delta: 1 })).status, 200);
  assert.equal((await h.action({ action: "bulk_done", id: fj, delta: 1 })).json.child.desk.pkg_line.done, 3, "never more than the quantity");
  assert.equal((await h.row(fj)).job_stage, "done");
  await h.action({ action: "bulk_done", id: sj, delta: 1 });
  let pr = (await h.action({ action: "bulk_progress", id })).json.progress;
  assert.deepEqual(pr.lines.map((l) => [l.done, l.left]), [[3, 0], [1, 1]]);
  // The very last piece needs the package paid in full.
  const last = await h.action({ action: "bulk_done", id: sj, delta: 1 });
  assert.equal(last.status, 409); assert.match(last.json.error, /Not paid yet/);
  await h.admin("PATCH", "/api/requests", { id, payments: [{ date: "2026-12-09", amount: 15000, kind: "project" }, { date: "2026-12-10", amount: 15000, kind: "project" }] });
  assert.equal((await h.action({ action: "bulk_done", id: sj, delta: 1 })).status, 200);
  assert.equal((await h.row(id)).job_stage, "done");
  // The customer's tracker shows used and left.
  const tr = await h.call("GET", `/track?t=${(await h.row(id)).doc_token}`);
  assert.match(tr.text, /3 of 3 done/); assert.match(tr.text, /School term pack/);
  // Admin sees orders and money per package.
  const ad = (await h.action({ action: "bulk_get" })).json.packages[0];
  assert.equal(ad.orders, 1); assert.equal(ad.revenue, 30000);
});

test("the admin Assistant knows every income feature, the samples, and what is on and off right now", async () => {
  const A = await import("../api/_lib/assistant.mjs");
  const s = await A.assistantSystem(null, { role: "owner" });
  for (const want of ["HOW TO TEACH", "8. PRINTING", "SAMPLE ROWS", "9. BULK PACKAGES", "6. TEMPLATE SHOP", "7. FREE TOOLS", "3. DISCOUNT CODES", "LIVE STATUS OF THE INCOME FEATURES", "Side services OFF", "Printing: "]) assert.ok(s.includes(want), want);
  assert.match(s, /Social media ad setup/);
  await h.action({ action: "print_save", print: { on: false } });
  assert.match(await (await import("../api/_lib/guide-income.mjs")).incomeStatus(), /Printing: OFF/);
});
