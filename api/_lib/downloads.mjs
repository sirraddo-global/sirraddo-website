// 🛍 Template shop and paid downloads.
// Templates are made in the design studio and published in admin (Marketing → Templates) with a title, price, category
// and picture. The public shop (/templates) only ever shows a small preview with PREVIEW marks across it; the clean file
// is kept under "private/" (never served by /files/). Buying makes an order (paid in full on the usual /pay page,
// verified with Paystack on the server). Once it is fully paid, the order gets a private download link
// (/dl?t=<long random token>) that expires after the days you set and can be sent again from admin.
import { randomBytes } from "node:crypto";
import { q, ensureSchema, getMeta, setMeta, saveRequest, getRequest, updateRequest, ensureDocToken, customerEmail,
  customerEmailConfigured, sendCustomerEmail, reference, esc } from "./store.mjs";
import { putPrivateFile, getPrivateFile } from "./platform.mjs";
import { saveDataImage } from "./showcase.mjs";
import { projectPaid } from "./docs.mjs";
import { greetName } from "./names.mjs";

const clip = (v, n) => String(v ?? "").replace(/[\u0000-\u001f<>]/g, " ").trim().slice(0, n);
const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });
export const TEMPLATE_CATS = ["Flyers", "Social posts", "WhatsApp status", "Business cards", "CV templates", "Menus & price lists", "Invitations", "Church & mosque", "Sales & offers", "Other"];
export const DEFAULT_DL = { days: 7, max_downloads: 20, cv_price: 1500, qr_price: 1000, tools_on: true };

let ready = false;
async function schema() {
  if (ready) return;
  await ensureSchema();
  await q(`CREATE TABLE IF NOT EXISTS shop_templates (
    id SERIAL PRIMARY KEY, title TEXT NOT NULL, cat TEXT NOT NULL DEFAULT 'Other', price INTEGER NOT NULL,
    preview_url TEXT NOT NULL, file_key TEXT NOT NULL, file_type TEXT NOT NULL DEFAULT 'image/png', file_name TEXT NOT NULL DEFAULT 'design.png',
    edit_key TEXT, edit_type TEXT, edit_name TEXT, edit_link TEXT, note TEXT NOT NULL DEFAULT '',
    licence TEXT NOT NULL DEFAULT '', on_ BOOLEAN NOT NULL DEFAULT true, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
  ready = true;
}

// ---------- Settings (Marketing → Templates) ----------
export async function dlSettings() {
  let s = {};
  try { s = JSON.parse((await getMeta(["downloads"])).downloads || "{}"); } catch { s = {}; }
  const n = (v, d, lo, hi) => { const x = Math.round(Number(v)); return Number.isFinite(x) && x >= lo && x <= hi ? x : d; };
  return { days: n(s.days, DEFAULT_DL.days, 1, 90), max_downloads: n(s.max_downloads, DEFAULT_DL.max_downloads, 1, 200),
    cv_price: n(s.cv_price, DEFAULT_DL.cv_price, 100, 1000000), qr_price: n(s.qr_price, DEFAULT_DL.qr_price, 100, 1000000), tools_on: s.tools_on !== false };
}
export async function saveDlSettings(s = {}) {
  const n = (v, lo, hi, name) => { const x = Math.round(Number(v)); if (!Number.isFinite(x) || x < lo || x > hi) throw bad(`${name}: ${lo} to ${hi}.`); return x; };
  const cur = await dlSettings();
  const out = { days: n(s.days ?? cur.days, 1, 90, "Link lasts (days)"), max_downloads: n(s.max_downloads ?? cur.max_downloads, 1, 200, "Downloads per link"),
    cv_price: n(String(s.cv_price ?? cur.cv_price).replace(/[^\d]/g, ""), 100, 1000000, "Free CV maker: clean download price"),
    qr_price: n(String(s.qr_price ?? cur.qr_price).replace(/[^\d]/g, ""), 100, 1000000, "QR poster maker: clean download price"),
    tools_on: s.tools_on === undefined ? cur.tools_on : s.tools_on !== false };
  await setMeta("downloads", JSON.stringify(out));
  return out;
}

// ---------- Templates ----------
const pub = (t) => ({ id: t.id, title: t.title, cat: t.cat, price: t.price, preview: t.preview_url, note: t.note, editable: Boolean(t.edit_key || t.edit_link) });
export async function shopList() {
  await schema();
  return (await q(`SELECT * FROM shop_templates WHERE on_ ORDER BY id DESC LIMIT 300`)).map(pub);
}
// Admin: every template with its sales (paid orders) and money taken.
export async function adminTemplates() {
  await schema();
  const list = await q(`SELECT * FROM shop_templates ORDER BY id DESC LIMIT 500`);
  const orders = await q(`SELECT id, quote_amount, payments, desk FROM customer_requests WHERE desk->'download'->>'kind' = 'template'`);
  return list.map((t) => {
    const mine = orders.filter((o) => Number(o.desk?.download?.ref) === t.id);
    const paid = mine.filter((o) => o.quote_amount != null && projectPaid(o) >= Number(o.quote_amount));
    return { ...pub(t), on: t.on_, licence: t.licence, created_at: t.created_at, edit_name: t.edit_name || "", edit_link: t.edit_link || "",
      orders: mine.length, sales: paid.length, revenue: paid.reduce((s, o) => s + projectPaid(o), 0) };
  });
}

const IMG = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/;
const EDIT = /^data:(application\/pdf|image\/svg\+xml|application\/zip|application\/x-zip-compressed|image\/png|image\/jpeg|application\/octet-stream);base64,([A-Za-z0-9+/=]+)$/;
function dataFile(dataUrl, re, max, what) {
  const m = String(dataUrl || "").match(re);
  if (!m) throw bad(`${what}: please choose the file again.`);
  const buf = Buffer.from(m[2], "base64");
  if (!buf.length || buf.length > max) throw bad(`${what} is too big (max ${Math.round(max / 1048576)} MB).`);
  return { type: m[1], buf };
}
const EXT = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf", "image/svg+xml": "svg", "application/zip": "zip", "application/x-zip-compressed": "zip" };

/** Adds or changes a template. New: needs the clean picture, the PREVIEW-marked picture and the commercial-use tick. */
export async function saveTemplate(t = {}, { by = "Owner" } = {}) {
  await schema();
  const title = clip(t.title, 80), cat = TEMPLATE_CATS.includes(t.cat) ? t.cat : "Other", note = clip(t.note, 300);
  const price = Math.round(Number(String(t.price ?? "").replace(/[^\d.]/g, "")));
  if (title.length < 3) throw bad("Give it a title (e.g. Birthday flyer, gold).");
  if (!(price >= 100 && price <= 1000000)) throw bad("Price: ₦100 to ₦1,000,000.");
  const editLink = clip(t.edit_link, 400);
  if (editLink && !/^https:\/\/[^\s]+$/.test(editLink)) throw bad("The editable copy link must start with https://");
  const id = Number(t.id) || 0;
  if (!id) {
    if (t.licence !== true) throw bad("Tick the box: you made it, and its fonts, photos and icons are safe to sell (commercial use).");
    if (!t.preview) throw bad("The preview picture is missing.");
    const clean = dataFile(t.image, IMG, 12 * 1048576, "The design");
    const preview = await saveDataImage(t.preview, "shop");
    if (!preview) throw bad("The preview picture is missing.");
    const slug = title.toLowerCase().replace(/\W+/g, "-").replace(/^-|-$/g, "") || "design";
    const fileKey = await putPrivateFile(`shop/${slug}.${EXT[clean.type]}`, clean.buf, clean.type);
    let editKey = null, editType = null, editName = null;
    if (t.edit) {
      const e = dataFile(t.edit.data, EDIT, 10 * 1048576, "The editable copy");
      editName = clip(t.edit.name, 80).replace(/[^\w. -]+/g, "_") || `${slug}-editable.${EXT[e.type] || "bin"}`;
      editType = e.type; editKey = await putPrivateFile(`shop/${slug}-editable`, e.buf, e.type);
    }
    const [row] = await q(`INSERT INTO shop_templates (title, cat, price, note, preview_url, file_key, file_type, file_name, edit_key, edit_type, edit_name, edit_link, licence)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`,
      [title, cat, price, note, preview, fileKey, clean.type, `${slug}.${EXT[clean.type]}`, editKey, editType, editName, editLink || null,
        `Commercial use confirmed by ${clip(by, 60)} on ${new Date().toISOString().slice(0, 10)}`]);
    return row.id;
  }
  const [cur] = await q(`SELECT id FROM shop_templates WHERE id = $1`, [id]);
  if (!cur) throw bad("Template not found.", 404);
  await q(`UPDATE shop_templates SET title=$2, cat=$3, price=$4, note=$5, edit_link=$6, on_=$7 WHERE id=$1`, [id, title, cat, price, note, editLink || null, t.on !== false]);
  return id;
}
export async function deleteTemplate(id) {
  await schema();
  const [{ n }] = await q(`SELECT count(*)::int AS n FROM customer_requests WHERE desk->'download'->>'kind' = 'template' AND desk->'download'->>'ref' = $1`, [String(Number(id))]);
  if (n) throw bad("It has orders: switch it off instead, so buyers' links and your sales report keep working.", 409);
  await q(`DELETE FROM shop_templates WHERE id = $1`, [Number(id)]);
}

// ---------- Buying ----------
/** A customer buys a template: an order paid in full on /pay. Returns { ref, pay } (pay = the payment page). */
export async function buyTemplate({ id, name, contact, email } = {}) {
  await schema();
  const [t] = await q(`SELECT * FROM shop_templates WHERE id = $1 AND on_`, [Number(id)]);
  if (!t) throw bad("This template isn't on sale any more.", 404);
  name = clip(name, 120); contact = clip(contact, 120); email = clip(email, 200).toLowerCase();
  if (name.length < 2) throw bad("Please enter your name.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw bad("Please enter your email: your download link goes there.");
  const details = `TEMPLATE ORDER: ${t.title} (#${t.id}, ${t.cat})\nPrice: ₦${t.price.toLocaleString("en-NG")}\nDelivered by a private download link once paid${t.edit_key || t.edit_link ? " (with an editable copy)" : ""}.`;
  const saved = await saveRequest({ sessionId: `tpl-${t.id}-${(contact || email).toLowerCase().replace(/[^\da-z@.]/g, "")}-${new Date().toISOString().slice(0, 10)}`,
    source: "shop", name, contact, email, interest: "Design template", details, page: "/templates", transcript: [] });
  if (!saved) throw bad("Couldn't save right now. Please message us on WhatsApp.", 503);
  let row = await getRequest(saved.id);
  if (!(row.payments || []).length) {
    await q(`UPDATE customer_requests SET desk = desk || $2::jsonb WHERE id = $1`, [saved.id, JSON.stringify({
      download: { kind: "template", ref: t.id, title: t.title }, lines: [{ label: `Design template: ${t.title}`, amount: t.price }] })]);
    row = await updateRequest(saved.id, { quote_amount: t.price, deposit_pct: 100 });
  }
  row = (await ensureDocToken(saved.id)) || row;
  return { ref: reference(saved.id), pay: `/pay?t=${row.doc_token}`, id: saved.id };
}

// ---------- After payment: the private link ----------
const paidInFull = (r) => r.quote_amount != null && Number(r.quote_amount) > 0 && projectPaid(r) >= Number(r.quote_amount);
const SITE = () => (process.env.SITE_URL || process.env.URL || "https://www.sirraddo.com.ng").replace(/\/$/, "");
export const downloadLink = (r) => (r?.desk?.download?.token ? `${SITE()}/dl?t=${r.desk.download.token}` : "");

/** Fully paid and not delivered yet: make the private link, mark the order delivered, email the link. Safe to call twice. */
export async function afterPaid(id) {
  const r = await getRequest(id);
  const dl = r?.desk?.download;
  if (!dl || dl.token || !paidInFull(r)) return r;
  if (dl.kind !== "template" && !dl.file_key) {
    try { await makeToolFiles(r); }
    catch (e) {
      console.error("download files failed", r.id, e);
      try { const { recordFailure } = await import("./alerts.mjs"); await recordFailure("download", `${r.name} paid for ${dl.title} (${reference(r.id)}) but the file couldn't be made: ${e.message}. Open the order and tap Send link again.`); } catch { /* ignore */ }
      return r;
    }
  }
  return issueLink(await getRequest(id), { by: "Automatic (paid)" });
}
async function issueLink(r, { by, email = true } = {}) {
  const s = await dlSettings();
  const token = randomBytes(24).toString("base64url");
  const expires = new Date(Date.now() + s.days * 86400000).toISOString();
  const dl = { ...r.desk.download, token, expires, count: 0, sent: [...(r.desk.download.sent || []), { at: new Date().toISOString(), by }].slice(-20) };
  await q(`UPDATE customer_requests SET desk = desk || $2::jsonb, updated_at = now() WHERE id = $1`, [r.id, JSON.stringify({ download: dl })]);
  let row = await getRequest(r.id);
  if (row.job_stage !== "done") row = (await updateRequest(r.id, { job_stage: "done" })) || row;
  const { addHistory } = await import("./desk.mjs");
  await addHistory(r.id, { what: "delivered", by, text: `Download link ${r.desk.download.token ? "sent again" : "sent"} (lasts ${s.days} days, until ${expires.slice(0, 10)}).` });
  if (email) await emailLink(row).catch((e) => console.error("download email failed", e));
  return row;
}
async function emailLink(row) {
  const to = customerEmail(row);
  if (!to || !customerEmailConfigured()) return false;
  const { customerHtml } = await import("./automation.mjs");
  const dl = row.desk.download;
  await sendCustomerEmail(to, `Your download: ${dl.title} (${reference(row.id)})`, customerHtml(row, [
    `Thank you for your payment. Your <b>${esc(dl.title)}</b> is ready to download.`,
    `The link is private to you and works until <b>${new Date(dl.expires).toLocaleDateString("en-NG", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Lagos" })}</b>. If it runs out, message us and we'll send a new one.`,
  ], { url: downloadLink(row), label: "Download my design" }));
  return true;
}
/** Admin: send the link again with a fresh expiry (the old link stops). Returns the new link (for WhatsApp). */
export async function resendLink(id, { by = "Owner", email = true } = {}) {
  const r = await getRequest(id);
  if (!r?.desk?.download) throw bad("This order has no download.", 404);
  if (!paidInFull(r)) throw bad("Not fully paid yet: the download stays locked until it is.", 409);
  if (r.desk.download.kind !== "template" && !r.desk.download.file_key) await makeToolFiles(r);
  const row = await issueLink(await getRequest(id), { by, email });
  return { link: downloadLink(row), expires: row.desk.download.expires, emailed: Boolean(email && customerEmail(row) && customerEmailConfigured()) };
}

// ---------- The download itself ----------
async function byToken(t) {
  if (!/^[\w-]{30,64}$/.test(String(t || ""))) return null;
  await ensureSchema();
  const [r] = await q(`SELECT * FROM customer_requests WHERE desk->'download'->>'token' = $1`, [String(t)]);
  return r || null;
}
/** What the /dl page shows: { state: "ok" | "expired" | "unpaid" | "none", ... } (only this one order). */
export async function downloadInfo(t) {
  const r = await byToken(t);
  if (!r) return { state: "none" };
  const dl = r.desk.download, s = await dlSettings();
  if (!paidInFull(r) || r.status === "lost") return { state: "unpaid" };
  if (Date.parse(dl.expires) < Date.now()) return { state: "expired", ref: reference(r.id), title: dl.title };
  let edit = false, link = "";
  if (dl.kind === "template") { await schema(); const [tp] = await q(`SELECT edit_key, edit_link FROM shop_templates WHERE id = $1`, [Number(dl.ref)]); edit = Boolean(tp?.edit_key); link = tp?.edit_link || ""; }
  else edit = Boolean(dl.edit_key);
  return { state: "ok", ref: reference(r.id), title: dl.title, expires: dl.expires, left: Math.max(0, s.max_downloads - (dl.count || 0)), edit, editLink: link, name: greetName(r.name || ""),
    fileLabel: dl.file_label || "Download the design", editLabel: dl.edit_label || "Download the editable copy" };
}
/** The file: { data, type, name } or an error with status. which: "file" | "edit". Counts each download. */
export async function downloadFile(t, which = "file") {
  const r = await byToken(t);
  if (!r) throw bad("Link not found.", 404);
  const dl = r.desk.download, s = await dlSettings();
  if (!paidInFull(r) || r.status === "lost") throw bad("This download is locked until the order is paid.", 402);
  if (Date.parse(dl.expires) < Date.now()) throw bad("This link has expired. Message us for a new one.", 410);
  if ((dl.count || 0) >= s.max_downloads) throw bad("This link has been used too many times. Message us for a new one.", 429);
  let key, type, name;
  if (dl.kind === "template") {
    await schema();
    const [tp] = await q(`SELECT * FROM shop_templates WHERE id = $1`, [Number(dl.ref)]);
    if (!tp) throw bad("This design is no longer stored. Message us.", 404);
    [key, type, name] = which === "edit" ? [tp.edit_key, tp.edit_type, tp.edit_name] : [tp.file_key, tp.file_type, tp.file_name];
  } else {
    [key, type, name] = which === "edit" ? [dl.edit_key, dl.edit_type, dl.edit_name] : [dl.file_key, dl.file_type, dl.file_name];
  }
  if (!key) throw bad("Not available for this order.", 404);
  const f = await getPrivateFile(key);
  if (!f) throw bad("The file is missing. Message us and we'll send it.", 404);
  await q(`UPDATE customer_requests SET desk = jsonb_set(desk, '{download,count}', to_jsonb($2::int)) WHERE id = $1`, [r.id, (dl.count || 0) + 1]);
  return { data: f.data, type: type || f.type || "application/octet-stream", name: name || "download" };
}

// ---------- Free tools, paid download (/tools: CV maker, QR poster) ----------
// The customer sees a PREVIEW-marked result for free. "Get the clean file" makes an order at the price you set.
// CV: the clean PDF and Word file are made HERE on the server, only after payment, from the CV they typed.
// QR poster: their browser draws it (the QR code and their colours) and sends it with the order; it is kept
// private and only released, with a print PDF made here, after payment.
let toolsCtx = null;
export async function cvEngine() {
  if (toolsCtx) return toolsCtx;
  const vm = await import("node:vm"), { readFileSync } = await import("node:fs"), { join, dirname } = await import("node:path"), { fileURLToPath } = await import("node:url");
  const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "assets");
  const ctx = { console, setTimeout, clearTimeout, TextEncoder, TextDecoder, atob, btoa, Uint8Array, ArrayBuffer, Blob, URL, navigator: { userAgent: "node" },
    document: { createElement: () => ({ getContext: () => null, style: {} }), createTextNode: () => ({}) } };
  ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(readFileSync(join(root, "vendor", "jspdf.umd.min.js"), "utf8"), ctx);
  vm.runInContext(readFileSync(join(root, "cvmaker.js"), "utf8"), ctx);
  return (toolsCtx = ctx);
}
export async function cvFiles(cv, layout = "classic") {
  const ctx = await cvEngine();
  const pdf = Buffer.from(ctx.SirCV._toPdf(cv, layout, ["cv"], false).output("arraybuffer"));
  const docx = Buffer.from(await ctx.SirCV._toDocx(cv, layout, "cv").arrayBuffer());
  return { pdf, docx };
}
async function pngPdf(png, mm) {
  const ctx = await cvEngine();
  const doc = new ctx.jspdf.jsPDF({ unit: "mm", format: mm });
  doc.addImage(new Uint8Array(png), "PNG", 0, 0, mm[0], mm[1]);
  return Buffer.from(doc.output("arraybuffer"));
}
const QR_SIZES = { a5: { w: 1748, h: 2480, mm: [148, 210], label: "A5" }, a4: { w: 2480, h: 3508, mm: [210, 297], label: "A4" }, status: { w: 1080, h: 1920, mm: null, label: "WhatsApp status" } };
const pngSize = (b) => (b.length > 24 && b.readUInt32BE(0) === 0x89504e47 ? { w: b.readUInt32BE(16), h: b.readUInt32BE(20) } : null);

async function makeToolFiles(r) {
  const dl = r.desk.download, slug = String(r.name || "file").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "file";
  let patch;
  if (dl.kind === "cv") {
    const { pdf, docx } = await cvFiles(dl.data.cv, dl.data.layout);
    patch = { file_key: await putPrivateFile(`tools/cv-${r.id}.pdf`, pdf, "application/pdf"), file_type: "application/pdf", file_name: `${slug}-cv.pdf`, file_label: "Download my CV (PDF)",
      edit_key: await putPrivateFile(`tools/cv-${r.id}.docx`, docx, "application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
      edit_type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", edit_name: `${slug}-cv.docx`, edit_label: "Word file (to edit)" };
  } else if (dl.kind === "qr") {
    const f = await getPrivateFile(dl.pending_key);
    if (!f) throw bad("The poster file is missing.", 500);
    const S = QR_SIZES[dl.data.size] || QR_SIZES.a5;
    patch = { file_key: dl.pending_key, file_type: "image/png", file_name: `${slug}-qr-poster.png`, file_label: "Download the poster (PNG)" };
    if (S.mm) Object.assign(patch, { edit_key: await putPrivateFile(`tools/qr-${r.id}.pdf`, await pngPdf(f.data, S.mm), "application/pdf"), edit_type: "application/pdf", edit_name: `${slug}-qr-poster.pdf`, edit_label: "PDF (to print)" });
  } else return;
  await q(`UPDATE customer_requests SET desk = jsonb_set(desk, '{download}', (desk->'download') || $2::jsonb) WHERE id = $1`, [r.id, JSON.stringify(patch)]);
}

/** A free-tool customer wants the clean file: an order at your price. tool: "cv" | "qr". Returns { ref, pay }. */
export async function buyTool({ tool, name, contact, email, cv, layout, poster } = {}) {
  const s = await dlSettings();
  if (!s.tools_on) throw bad("Clean downloads are paused right now. Please message us on WhatsApp.", 503);
  name = clip(name, 120); contact = clip(contact, 120); email = clip(email, 200).toLowerCase();
  if (name.length < 2) throw bad("Please enter your name.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw bad("Please enter your email: your download link goes there.");
  let interest, price, title, data, pendingKey = null;
  if (tool === "cv") {
    const { cleanCv } = await import("./cv.mjs");
    const c = cleanCv(cv || {});
    if (c.name.length < 2) throw bad("Put your full name on the CV.");
    if (!c.summary && !c.experience.length && !c.education.length) throw bad("Add a few details (about you, work or education) first.");
    delete c.letter; delete c.questions;
    layout = layout === "modern" ? "modern" : "classic";
    interest = "CV download"; price = s.cv_price; title = `CV (${layout === "modern" ? "Modern" : "Classic"} layout)`; data = { cv: c, layout };
  } else if (tool === "qr") {
    const p = poster || {}, size = QR_SIZES[p.size] ? p.size : "a5", S = QR_SIZES[size];
    const m = String(p.png || "").match(/^data:image\/png;base64,([A-Za-z0-9+/=]+)$/);
    if (!m) throw bad("Please make the poster again.");
    const png = Buffer.from(m[1], "base64"), dim = pngSize(png);
    if (!dim || dim.w !== S.w || dim.h !== S.h || png.length > 12 * 1048576) throw bad("Please make the poster again.");
    const design = clip(p.design, 20) || "Poster";
    pendingKey = await putPrivateFile(`tools/qr-${size}.png`, png, "image/png");
    interest = "QR poster download"; price = s.qr_price; title = `QR poster (${design}, ${S.label})`;
    data = { size, design, business: clip(p.business, 80), link: clip(p.link, 300) };
  } else throw bad("Unknown tool.");
  const details = `FREE TOOL DOWNLOAD: ${title}\nPrice: ₦${price.toLocaleString("en-NG")}\nMade by the customer on /tools. The clean file is released by a private download link once paid.`;
  const saved = await saveRequest({ sessionId: `tool-${tool}-${(contact || email).toLowerCase().replace(/[^\da-z@.]/g, "")}-${randomBytes(4).toString("hex")}`,
    source: "tools", name, contact, email, interest, details, page: "/tools", transcript: [] });
  if (!saved) throw bad("Couldn't save right now. Please message us on WhatsApp.", 503);
  await q(`UPDATE customer_requests SET desk = desk || $2::jsonb WHERE id = $1`, [saved.id, JSON.stringify({
    download: { kind: tool, title, data, ...(pendingKey ? { pending_key: pendingKey } : {}) }, lines: [{ label: title, amount: price }] })]);
  await updateRequest(saved.id, { quote_amount: price, deposit_pct: 100 });
  const row = await ensureDocToken(saved.id);
  return { ref: reference(saved.id), pay: `/pay?t=${row.doc_token}`, id: saved.id };
}
export async function toolPrices() { const s = await dlSettings(); return { cv: s.cv_price, qr: s.qr_price, on: s.tools_on }; }

// 🗄️ Lets a restore create this table before putting rows back.
export const ensureTables = () => schema();
