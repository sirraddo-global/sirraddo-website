// Private links for an order (each a long random token, rate-limited, showing only that one order):
//   /approve?t=…  the customer sees the design(s), taps Approve or writes the change they want. Revisions are counted:
//                 a free number (Settings, default 2); extra ones are flagged as paid. Every answer is on the order.
//   /get?t=…      the final files (PNG, PDF, source files) to download. Expires after a number of days (Settings,
//                 default 7); you can send it again (a new expiry). Only for paid orders (or your recorded override).
// And the order's file folder: what the customer sent (from the order) plus the designs and final files you add here.
// Uploads are checked: allowed types only (by their real content, not just the name), 10 MB each, SVGs cleaned.
import { randomBytes } from "node:crypto";
import { q, ensureSchema, getRequest, getSettings, esc, reference, sendEmail, emailConfigured, customerEmail, customerEmailConfigured, sendCustomerEmail } from "./store.mjs";
import { putFile, readStoredFile } from "./platform.mjs";
import { addHistory, setDesk, deliveryCheck, unpaid, columnOf } from "./desk.mjs";
import { COMPANY } from "./docs.mjs";
import { DARK_PAGE_CSS } from "./darkcss.mjs";
import { CONTRAST_JS } from "./sitegen.mjs";
import { greetName } from "./names.mjs";

const clean = (v, max) => String(v ?? "").replace(/[\u0000-\u0008\u000b-\u001f]/g, " ").trim().slice(0, max);
const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });
export const newToken = () => randomBytes(24).toString("base64url"); // 32 characters
const okToken = (t) => /^[A-Za-z0-9_-]{30,64}$/.test(String(t || ""));
export const MAX_FILE = 10 * 1024 * 1024;

// ---------- Rate limits for the private links (per visitor) ----------
const HITS = new Map();
export function limited(ip, kind, max, windowMs = 10 * 60 * 1000) {
  const k = kind + ":" + ip, now = Date.now(), list = (HITS.get(k) || []).filter((t) => now - t < windowMs);
  if (HITS.size > 20000) HITS.clear();
  if (list.length >= max) return true;
  list.push(now); HITS.set(k, list); return false;
}

// ---------- Settings ----------
export async function deskSettings() {
  const s = await getSettings().catch(() => ({}));
  const n = (v, d, lo, hi) => { const x = Math.round(Number(v)); return Number.isFinite(x) && x >= lo && x <= hi ? x : d; };
  return { freeRevisions: n(s.free_revisions, 2, 0, 20), deliveryDays: n(s.delivery_days, 7, 1, 365) };
}

// ---------- Files ----------
// What we accept, checked by the first bytes of the file (a renamed .exe is refused).
const KINDS = {
  png: { mime: "image/png", magic: (b) => b[0] === 0x89 && b.slice(1, 4).toString() === "PNG", image: true },
  jpg: { mime: "image/jpeg", magic: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff, image: true },
  jpeg: { mime: "image/jpeg", magic: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff, image: true },
  webp: { mime: "image/webp", magic: (b) => b.slice(0, 4).toString() === "RIFF" && b.slice(8, 12).toString() === "WEBP", image: true },
  gif: { mime: "image/gif", magic: (b) => b.slice(0, 3).toString() === "GIF", image: true },
  pdf: { mime: "application/pdf", magic: (b) => b.slice(0, 5).toString() === "%PDF-" },
  svg: { mime: "image/svg+xml", magic: (b) => /<svg[\s>]/i.test(b.slice(0, 2000).toString()), image: true },
  zip: { mime: "application/zip", magic: (b) => b[0] === 0x50 && b[1] === 0x4b },
  psd: { mime: "image/vnd.adobe.photoshop", magic: (b) => b.slice(0, 4).toString() === "8BPS" },
  ai: { mime: "application/postscript", magic: (b) => b.slice(0, 5).toString() === "%PDF-" || b.slice(0, 4).toString() === "%!PS" },
  eps: { mime: "application/postscript", magic: (b) => b.slice(0, 4).toString() === "%!PS" || (b[0] === 0xc5 && b[1] === 0xd0) },
  cdr: { mime: "application/vnd.corel-draw", magic: (b) => b.slice(0, 4).toString() === "RIFF" },
  docx: { mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", magic: (b) => b[0] === 0x50 && b[1] === 0x4b },
  mp4: { mime: "video/mp4", magic: (b) => b.slice(4, 8).toString() === "ftyp" },
};
export const ALLOWED = Object.keys(KINDS);
// An SVG with no way to run code (scripts, event handlers, links to scripts, embedded HTML).
function cleanSvg(text) {
  return text.replace(/<script[\s\S]*?<\/script\s*>/gi, "").replace(/<script[^>]*\/>/gi, "").replace(/<foreignObject[\s\S]*?<\/foreignObject\s*>/gi, "")
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "").replace(/(href|xlink:href)\s*=\s*("|')\s*(javascript|data:text\/html)[^"']*\2/gi, "")
    .replace(/<!ENTITY[^>]*>/gi, "");
}
// How a design option was made (its look, colours and fonts; for a logo, its see-through picture), so the customer's
// pick can set the brand for the rest of the order ("brand lock").
function cleanBrand(b) {
  if (!b || typeof b !== "object") return null;
  const out = { look: clean(b.look, 40), palette: /^(\d{1,2}|brand)$/.test(String(b.palette ?? "")) ? String(b.palette) : "", fonts: Number.isInteger(Number(b.fonts)) ? Math.max(0, Math.min(20, Number(b.fonts))) : 0 };
  if (/^https?:\/\/\S{4,490}$/.test(String(b.logo_url || ""))) out.logo_url = String(b.logo_url);
  return out.look ? out : null;
}
export function checkFile(name, data) {
  const nm = clean(name, 120).replace(/[^\w.\- ()]+/g, "_") || "file";
  const ext = (nm.match(/\.([a-z0-9]{2,5})$/i) || [])[1]?.toLowerCase();
  if (!ext || !KINDS[ext]) throw bad(`"${nm}": only ${ALLOWED.join(", ").toUpperCase()} files`);
  let buf = Buffer.isBuffer(data) ? data : Buffer.from(String(data || ""), "base64");
  if (!buf.length) throw bad(`"${nm}" is empty`);
  if (buf.length > MAX_FILE) throw bad(`"${nm}" is too big (10 MB each at most)`);
  if (!KINDS[ext].magic(buf)) throw bad(`"${nm}" isn't really a ${ext.toUpperCase()} file`);
  if (ext === "svg") buf = Buffer.from(cleanSvg(buf.toString("utf8")));
  return { name: nm, ext, mime: KINDS[ext].mime, image: Boolean(KINDS[ext].image), buf };
}
// kind: "design" (for approval) or "final" (to deliver).
export async function addFile(id, kind, { name, data, part, option, brand, group, page, src, src_back, size, for_part, from_url, variant, pkg }, by) {
  if (!["design", "final"].includes(kind)) throw bad("Unknown folder");
  const r = await getRequest(id); if (!r) throw bad("Not found", 404);
  const f = checkFile(name, data);
  const list = (r.desk?.files?.[kind] || []);
  if (list.filter((x) => kind !== "final" || x.name !== f.name).length >= 40) throw bad("40 files at most here. Remove some first.");
  const { url } = await putFile(`orders/${r.id}/${kind}/${f.name}`, f.buf, { contentType: f.mime });
  const entry = { url, name: f.name, type: f.mime, image: f.image, size: f.buf.length, at: new Date().toISOString(), version: kind === "design" ? (r.desk?.design_round || 0) + 1 : undefined,
    // A choice for the customer: which part of the order it's an option for (Logo, Business card…) and its label.
    ...(kind === "design" && part ? { part: clean(part, 40), option: clean(option || "", 60), ...(cleanBrand(brand) ? { brand: cleanBrand(brand) } : {}) } : {}),
    // The pages of one PDF, as pictures: shown together as ONE design on the approval link (page 1, 2…).
    ...(kind === "design" && group && f.image ? { group: clean(group, 120), page: Math.max(1, Math.min(50, Math.round(Number(page) || 1))) } : {}),
    ...(by === "Video export" ? { from: "video", ...(variant ? { variant: clean(variant, 20) } : {}) } : {}),
    // ✏️ A corrected version of their choice: which part it replaces (the approval page still shows it as one design).
    ...(kind === "design" && !part && for_part ? { for_part: clean(for_part, 40) } : {}),
    // 📦 A final made from a design: which design it came from (a newer choice replaces it).
    ...(kind === "final" && from_url ? { from_url: clean(from_url, 500) } : {}),
    // 🧩 One of the files a part of the order delivers (studio steps): which part (Logo, Business card…) and which file
    // of its package (logo-white, print-pdf…). The download page shows exactly these.
    ...(kind === "final" && pkg ? { part: clean(part || "", 40), pkg: clean(pkg, 30) } : {}) };
  // ✏️ The design's own editable file (from the studio or the editor), kept privately: the customer's changes can
  // then be made on it automatically. Never shown to the customer.
  if ((kind === "design" || kind === "final") && typeof src === "string" && src.length > 20 && src.length < 4_000_000) {
    try { const js = JSON.parse(src); if (js && Array.isArray(js.objects)) { const { putPrivateFile } = await import("./platform.mjs"); entry.src = await putPrivateFile(`orders/${r.id}/src/${f.name}.json`, Buffer.from(JSON.stringify(js)), "application/json"); entry.src_size = clean(size || "", 20);
      // A business card's back, kept with its front so the card can be corrected and printed later.
      if (typeof src_back === "string" && src_back.length > 20 && src_back.length < 4_000_000) { try { const jb = JSON.parse(src_back); if (jb && Array.isArray(jb.objects)) entry.src_back = await putPrivateFile(`orders/${r.id}/src/${f.name}.back.json`, Buffer.from(JSON.stringify(jb)), "application/json"); } catch { /* no back */ } } } } catch { /* not a design file: the picture is still added */ }
  }
  // A final file with the same name as one already there is its new version: it replaces the old one.
  const kept = kind === "final" ? list.filter((x) => x.name !== entry.name) : list;
  const files = { ...(r.desk?.files || {}), [kind]: [...kept, entry] };
  await setDesk(id, { files });
  await addHistory(id, { what: "file", by, text: `${kind === "design" ? "Design for approval" : "Final file"} added: ${f.name}` });
  return entry;
}
// 🧹 Several files out at once (a new video replacing the last one; tidying final files down to what's sent).
export async function removeWhere(id, kind, drop, by) {
  const r = await getRequest(id); if (!r) throw bad("Not found", 404);
  const list = r.desk?.files?.[kind] || [], keep = list.filter((f, i) => !drop(f, i)), gone = list.length - keep.length;
  if (!gone) return list;
  await setDesk(id, { files: { ...(r.desk?.files || {}), [kind]: keep } });
  await addHistory(id, { what: "file", by, text: `Removed ${gone} ${kind === "design" ? "design" : "final"} file${gone > 1 ? "s" : ""} (tidied)` });
  return keep;
}
export async function removeFile(id, kind, i, by) {
  const r = await getRequest(id); if (!r) throw bad("Not found", 404);
  const list = [...(r.desk?.files?.[kind] || [])];
  const gone = list.splice(Number(i), 1)[0]; if (!gone) throw bad("File not found", 404);
  await setDesk(id, { files: { ...(r.desk?.files || {}), [kind]: list } });
  await addHistory(id, { what: "file", by, text: `Removed ${gone.name}` });
  return list;
}
// What the customer sent with their order ("• Logo: https://…" lines in the order details).
export function customerFiles(r) {
  const out = []; String(r.details || "").replace(/^[•◦] (.+?): (https?:\/\/\S+)$/gm, (_, name, url) => { out.push({ name, url }); return _; });
  return out;
}

// ---------- Approval link ----------
// Send the current designs for approval: a new round; the link stays the same for the whole order.
export async function sendForApproval(id, by) {
  await ensureSchema();
  let r = await getRequest(id); if (!r) throw bad("Not found", 404);
  const designs = r.desk?.files?.design || [];
  const round = (r.desk?.design_round || 0) + 1;
  if (!designs.some((d) => (d.version || 1) >= round)) throw bad("Add the design (picture or PDF) for this round first.");
  if (!r.approve_token) await q(`UPDATE customer_requests SET approve_token = $2 WHERE id = $1 AND approve_token IS NULL`, [r.id, newToken()]);
  await setDesk(id, { design_round: round, approval: { round, sent_at: new Date().toISOString(), answer: null }, reply: null, waiting: false });
  await q(`UPDATE customer_requests SET job_stage = 'options', updated_at = now() WHERE id = $1`, [r.id]);
  await addHistory(id, { what: "approval_sent", by, text: `Design round ${round} sent for approval` });
  r = await getRequest(id);
  // 📤 Auto-send (Settings → Design engine, off by default): options to choose from are emailed to the customer at once.
  let emailed = null;
  const parts = [...new Set(designs.filter((d) => (d.version || 1) === round && d.part).map((d) => d.part))];
  if (parts.length) {
    const { engineSettings } = await import("./engine/looks.mjs");
    if ((await engineSettings()).autoSend) {
      const { customerEmail, customerEmailConfigured, sendCustomerEmail } = await import("./store.mjs");
      const to = customerEmail(r);
      if (to && customerEmailConfigured()) {
        try {
          const { customerHtml } = await import("./automation.mjs");
          await sendCustomerEmail(to, `Pick your favourite designs (${reference(r.id)})`, customerHtml(r, [`Your design options are ready: ${esc(parts.join(", "))}. Tap below and pick the one you like best in each group. You can add a note for small changes.`], { url: approveUrl(r), label: "Pick my favourites" }));
          emailed = to;
          await addHistory(id, { what: "approval_sent", by: "Auto-send", text: `Options to choose from emailed to ${to}` });
        } catch (e) { console.error("auto-send failed", e.message); }
      }
    }
  }
  return { row: r, link: approveUrl(r), emailed };
}
export const approveUrl = (r) => `${process.env.URL || "https://www.sirraddo.com.ng"}/approve?t=${r.approve_token}`;
export const getUrl = (r) => `${process.env.URL || "https://www.sirraddo.com.ng"}/get?t=${r.deliver_token}`;

export async function byToken(col, t) {
  if (!okToken(t)) return null;
  await ensureSchema();
  const [row] = await q(`SELECT id FROM customer_requests WHERE ${col} = $1`, [String(t)]);
  return row ? getRequest(row.id) : null;
}
// The customer's answer. Revisions after the free ones are flagged as paid (we confirm the cost with them).
export async function answerApproval(t, { action, text, picks, pick }) {
  const r = await byToken("approve_token", t);
  if (!r) throw bad("This link is not valid.", 404);
  const a = r.desk?.approval;
  if (!a?.round) throw bad("There is nothing to approve yet.", 409);
  if (a.answer === "chosen") throw bad("We have your choices. Thank you! We'll send the finished designs to check on this same link.", 409);
  // ⭐ Options to choose from (one per part: logo, card, flyer…): the customer's picks, with an optional note. Choosing
  // isn't a revision.
  if (action === "choices") {
    const designs = (r.desk?.files?.design || []).map((d, i) => ({ ...d, i })).filter((d) => (d.version || 1) === a.round && d.part);
    const parts = [...new Set(designs.map((d) => d.part))];
    if (!parts.length) throw bad("There is nothing to choose here.", 409);
    const chosen = {};
    for (const p of parts) {
      const i = Number((picks || {})[p]);
      const d = designs.find((x) => x.part === p && x.i === i);
      if (!d) throw bad(`Please choose one for: ${p}.`);
      chosen[p] = { i: d.i, name: d.option || d.name, url: d.url, ...(d.brand ? { brand: d.brand } : {}) };
    }
    const note = clean(text, 2000), now = new Date().toISOString();
    const summary = parts.map((p) => `${p}: ${chosen[p].name}`).join(" · ");
    await setDesk(r.id, { approval: { ...a, answer: "chosen", at: now, picks: chosen, note }, picks: chosen, reply: { kind: "chosen", text: `Chose ${summary}${note ? ` — note: ${note}` : ""}`, at: now }, ...(note ? { corrections: remember(r, note, "Customer") } : {}) });
    await addHistory(r.id, { what: "chosen", by: "Customer", text: `Chose ${summary}${note ? ` (note: ${note})` : ""}` });
    // Chosen: the job leaves "Waiting for the customer" and goes back to In progress (finish the chosen design).
    if (r.job_stage === "options") await q(`UPDATE customer_requests SET job_stage = 'designing', updated_at = now() WHERE id = $1 AND job_stage = 'options'`, [r.id]);
    await (await import("./engine/feedback.mjs")).recordChoices(r, designs, chosen).catch(() => {}); // 👍 which looks customers pick
    await notifyOwner(r, `⭐ ${r.name} chose their designs`, `<p><b>${esc(r.name)}</b> chose: ${esc(summary)}.</p>${note ? `<blockquote style="border-left:3px solid #D9A21B;margin:0;padding:4px 12px;white-space:pre-wrap">${esc(note)}</blockquote>` : ""}<p>Finish them in Admin → the order → design studio.</p>`, "reply");
    return { message: "Thank you! We have your choices. We'll finish them and send them to you to check on this same link." };
  }
  if (a.answer) throw bad(a.answer === "approved" ? "You already approved this design. Thank you!" : "We have your changes and are working on them. You'll get a new link to check.", 409);
  const freeRevisions = (await deskSettings()).freeRevisions + (Number(r.desk?.extra_revisions) || 0); // + any "extra revisions" add-on bought
  if (action === "approved") {
    // Several designs to look at: they say which one they approve (Design 1, 2…).
    const round = (r.desk?.files?.design || []).map((d, i) => ({ ...d, i })).filter((d) => (d.version || 1) === a.round && !d.part);
    const pics = designUnits(round);
    let which = null;
    if (pics.length > 1) {
      const n = Number(pick);
      if (!Number.isInteger(n) || n < 1 || n > pics.length) throw bad("Please choose which design you approve.");
      which = { n, name: pics[n - 1].name, url: pics[n - 1].url, ...(pics[n - 1].group ? { group: pics[n - 1].group } : {}) };
    }
    const what = which ? `Design ${which.n} (${which.name})` : `design round ${a.round}`;
    await setDesk(r.id, { approval: { ...a, answer: "approved", at: new Date().toISOString(), ...(which ? { pick: which } : {}) }, approved_at: new Date().toISOString(), reply: { kind: "approved", text: `Approved ${what} ✓`, at: new Date().toISOString() } });
    await addHistory(r.id, { what: "approved", by: "Customer", text: `Approved ${what}` });
    await notifyOwner(r, `✅ ${r.name} approved their design`, `<p><b>${esc(r.name)}</b> approved ${esc(what)} for their ${esc(r.interest)}. Deliver it from Admin → Orders.</p>`, "approval");
    const due = unpaid(r) && r.doc_token;
    return { message: due ? "Thank you! You approved the design. Pay now and we'll send your full files (no watermark)." : "Thank you! You approved the design. We'll send your final files shortly.", ...(due ? { pay: `/pay?t=${r.doc_token}` } : {}) };
  }
  const change = clean(text, 2000);
  if (change.length < 3) throw bad("Please write what you want changed.");
  const used = (r.desk?.revisions || 0) + 1;
  const paidRev = used > freeRevisions;
  await setDesk(r.id, { approval: { ...a, answer: "changes", at: new Date().toISOString() }, revisions: used, paid_revisions: (r.desk?.paid_revisions || 0) + (paidRev ? 1 : 0),
    reply: { kind: "changes", text: `Revision ${used}${paidRev ? " (PAID: over the " + freeRevisions + " free)" : ""}: ${change}`, request: change, at: new Date().toISOString() }, corrections: remember(r, change, "Customer") });
  await q(`UPDATE customer_requests SET job_stage = 'changes', updated_at = now() WHERE id = $1`, [r.id]);
  await addHistory(r.id, { what: "changes", by: "Customer", text: `Revision ${used}${paidRev ? " (paid)" : ""}: ${change}` });
  await notifyOwner(r, `✏️ ${r.name} asked for changes (revision ${used}${paidRev ? ", paid" : ""})`, `<p><b>${esc(r.name)}</b> wants changes to their ${esc(r.interest)}:</p><blockquote style="border-left:3px solid #D9A21B;margin:0;padding:4px 12px;white-space:pre-wrap">${esc(change)}</blockquote><p>Revision ${used}; ${freeRevisions} free${paidRev ? " — <b>this one is paid</b>: agree the cost with them" : ""}.</p>`, "reply");
  return { message: paidRev ? `Thank you! We have your changes. Your order includes ${freeRevisions} free revision${freeRevisions === 1 ? "" : "s"}, so this one has a small charge: we'll confirm it on WhatsApp before we start.` : "Thank you! We have your changes and will send you a new version to check." };
}
// Owner alerts (switches in Settings → Alerts come with the alerts part; email for now).
async function notifyOwner(r, subject, html, type) {
  try { const { alert } = await import("./alerts.mjs"); return await alert(type, `${subject} (${reference(r.id)})`, html); }
  catch { if (emailConfigured()) await sendEmail(`${subject} (${reference(r.id)})`, html).catch(() => {}); }
}

// ---------- Delivery link ----------
// Paid orders only (or your recorded override). Sending again gives a fresh expiry.
export async function sendDelivery(id, by, opts = {}) {
  let r = await getRequest(id); if (!r) throw bad("Not found", 404);
  if (!(r.desk?.files?.final || []).length) throw bad("Add the final files first (PNG, PDF and any source files).");
  const err = deliveryCheck(r, opts); if (err) throw err;
  if (unpaid(r)) await addHistory(id, { what: "override", by, text: `Download link sent before payment: ${clean(opts.reason, 300)}` });
  const { deliveryDays } = await deskSettings();
  const days = Math.max(1, Math.min(365, Math.round(Number(opts.days) || deliveryDays)));
  if (!r.deliver_token) await q(`UPDATE customer_requests SET deliver_token = $2 WHERE id = $1 AND deliver_token IS NULL`, [r.id, newToken()]);
  const expires = new Date(Date.now() + days * 86400000).toISOString();
  const again = Boolean(r.desk?.delivery?.sent_at);
  await setDesk(id, { delivery: { sent_at: new Date().toISOString(), expires, days, times: (r.desk?.delivery?.times || 0) + 1 }, waiting: false, reply: null });
  await addHistory(id, { what: "delivery", by, text: `${again ? "Download link sent again" : "Download link sent"} (works ${days} day${days === 1 ? "" : "s"})` });
  if (columnOf(r) !== "delivered") {
    await q(`UPDATE customer_requests SET job_stage = 'done', updated_at = now() WHERE id = $1`, [r.id]);
    const { applyRules } = await import("./automation.mjs");
    r = await getRequest(id); await applyRules(r, { job_stage: "done" }).catch((e) => console.error("rules after delivery failed", e));
    await afterDelivered(await getRequest(id)).catch((e) => console.error("after delivered failed", e));
  }
  r = await getRequest(id);
  return { row: r, link: getUrl(r), expires, days };
}
// After delivery (any way): the review request, once (filled in by the reminders part).
export async function afterDelivered(r) {
  const care = await import("./desk-care.mjs");
  // Keep their brand for repeat orders (what this order had; nothing saved is wiped).
  await care.saveBrand(r, care.brandFromOrder(r)).catch(() => {});
  await care.askReview(r).catch((e) => console.error("review request failed", r.id, e.message));
}

// ---------- The customer's pages ----------
function page(res, code, body, title = "Your order") {
  res.statusCode = code;
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Frame-Options", "DENY");
  res.end(`<!doctype html><html lang="en-NG"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>${esc(title)} · SIRRADDO</title>
<style>body{margin:0;background:#F5F7FB;font-family:Inter,system-ui,Arial,sans-serif;color:#1B2433;line-height:1.5}.w{max-width:560px;margin:0 auto;padding:20px 16px}.c{background:#fff;border:1px solid #E1E6EF;border-radius:16px;padding:20px}
.logo{font-weight:900;font-size:24px;letter-spacing:-1px}.ln{color:#13254F}.logo b{color:#D9A21B}h1{color:#13254F;font-size:1.3rem;margin:12px 0 4px}.muted{color:#4A5568;font-size:.92rem}
.pic{display:block;width:100%;border-radius:12px;border:1px solid #E1E6EF;margin:12px 0;background:#eee}.dz{margin:14px 0;padding:0}.dz figcaption{font-weight:800;color:#13254F;margin:0 0 -4px}.dz .pic{margin:8px 0 4px}.zoom{display:inline-block;font-size:14px;color:#13254F;margin:2px 0 6px;min-height:32px;line-height:32px}.pickr{display:flex;gap:10px;align-items:center;border:2px solid #E1E6EF;border-radius:12px;padding:10px 12px;font-weight:700;cursor:pointer;min-height:44px;box-sizing:border-box}.pickr input{width:22px;height:22px;flex:none;accent-color:#13254F}.pickr:has(input:checked){border-color:#D9A21B;background:#FFF8E6}.file{display:flex;justify-content:space-between;align-items:center;gap:10px;border:1px solid #E1E6EF;border-radius:12px;padding:12px;margin:8px 0}
.btn{display:block;width:100%;box-sizing:border-box;text-align:center;margin-top:12px;background:#127A3E;color:#fff;font:inherit;font-weight:800;border:0;border-radius:12px;padding:15px;text-decoration:none;cursor:pointer}
.anb{border:1px solid #E1E6EF;border-radius:12px;padding:14px;margin:16px 0}.anf{display:grid;gap:8px;margin:8px 0}.anf select{width:100%;box-sizing:border-box;min-width:0;min-height:44px;font:inherit;font-size:16px;border-radius:10px;border:1px solid #C8D0DC;padding:0 10px;background:#fff}.ans{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}.an{display:grid;gap:4px;justify-items:center;padding:6px;border:2px solid #E1E6EF;border-radius:12px;background:#fff;font:inherit;font-size:.8rem;font-weight:600;color:#1B2433;cursor:pointer}.an.on{border-color:#D9A21B}.an canvas{width:100%;height:auto;border-radius:8px;background:#13254F}.ansn{margin-top:12px}.ansn select{width:100%;box-sizing:border-box;min-height:44px;font:inherit;font-size:16px;border-radius:10px;border:1px solid #C8D0DC;padding:0 10px;background:#fff;margin-bottom:8px}.ansn .btn2{width:auto;display:inline-block}.anmu{margin-top:12px}.anmu summary{cursor:pointer;font-weight:700;min-height:36px}.anmu input[type=file]{width:100%;margin:6px 0}.rt{display:flex;gap:8px;align-items:center}.rt input{width:22px;height:22px}.btn2{background:#13254F}.btn3{background:#fff;color:#13254F;border:2px solid #13254F;width:auto;display:inline-block;margin:0;padding:10px 14px}textarea{width:100%;box-sizing:border-box;min-height:110px;padding:12px;border:1px solid #C8D0DC;border-radius:10px;font:inherit;margin-top:8px}
.note{background:#FFF8E6;border:1px solid #F0D58A;border-radius:12px;padding:12px;margin-top:14px}.ok{background:#EAF6EE;border:1px solid #9BD3AE;border-radius:12px;padding:12px;margin-top:14px}
${DARK_PAGE_CSS}</style><script src="/assets/theme.js"></script></head><body><div class="w"><div class="c"><div class="logo"><span class="ln">SI</span><b>RR</b><span class="ln">A</span><b>DD</b><span class="ln">O</span></div>
${body}</div><p class="muted" style="text-align:center">${COMPANY.name} · ${COMPANY.rc}</p></div><script>${CONTRAST_JS}</script></body></html>`);
}
// 🧠 The order's corrections, remembered (their notes and change requests, and any you add): the next design for the
// same order (another size, the status, the card) gets them in one tap. Last 20 kept.
export function remember(r, text, by) {
  const t = clean(text, 600); const list = Array.isArray(r.desk?.corrections) ? r.desk.corrections : [];
  if (!t || list.some((c) => c.text === t)) return list;
  return [...list, { text: t, by: clean(by, 40), at: new Date().toISOString() }].slice(-20);
}
// One design = one picture or video, or all the pages of one PDF (pictures with the same group), in page order.
export function designUnits(list) {
  const units = [], seen = new Map();
  for (const d of list) {
    if (d.group && d.image) { if (!seen.has(d.group)) { const u = { group: d.group, name: d.group, pages: [], image: true }; seen.set(d.group, u); units.push(u); } seen.get(d.group).pages.push(d); }
    else if (d.image || /^video\//.test(d.type || "")) units.push({ name: d.name, pages: [d], image: Boolean(d.image), video: !d.image });
  }
  units.forEach((u) => { u.pages.sort((a, b) => (a.page || 0) - (b.page || 0)); u.first = u.pages[0]; u.url = u.first.url; });
  return units;
}
// 🛡 Until the order is paid in full, design pictures on the approval link are proofs: smaller (1000 px) with
// "PREVIEW · SIRRADDO" across the whole picture, so a saved copy or screenshot isn't usable. Paid → the clean file.
// (Videos are already short, small and watermarked; final files only go out with the download link.)
export const needsProof = (r) => !(r.quote_amount != null && Number(r.quote_amount) > 0 && !unpaid(r));
const proofCache = new Map();
export async function proofImage(buf) {
  const { execFile } = await import("node:child_process"), { writeFile, readFile, rm, mkdtemp } = await import("node:fs/promises");
  const { join, dirname } = await import("node:path"), { tmpdir } = await import("node:os"), { fileURLToPath } = await import("node:url");
  const ffmpeg = (await import("ffmpeg-static")).default, mark = join(dirname(fileURLToPath(import.meta.url)), "proof-mark.png");
  const dir = await mkdtemp(join(tmpdir(), "proof-")), src = join(dir, "in"), out = join(dir, "out.jpg");
  try {
    await writeFile(src, buf);
    await new Promise((ok, bad) => execFile(ffmpeg, ["-loglevel", "error", "-y", "-i", src, "-i", mark, "-filter_complex",
      "[0:v]scale=1000:-2[b];[b][1:v]overlay=0:0,format=yuvj420p", "-frames:v", "1", "-q:v", "5", out], { timeout: 20000 }, (e) => (e ? bad(e) : ok())));
    return await readFile(out);
  } finally { rm(dir, { recursive: true, force: true }).catch(() => {}); }
}
async function streamProof(res, f) {
  let jpg = proofCache.get(f.url);
  if (!jpg) {
    const data = await readStoredFile(f.url);
    if (!data) { res.statusCode = 404; return res.end("Not found"); }
    try { jpg = await proofImage(data); } catch (e) { console.error("proof failed", e.message); res.statusCode = 503; return res.end("Preview not available right now"); } // never the clean file by mistake
    proofCache.set(f.url, jpg); if (proofCache.size > 60) proofCache.delete(proofCache.keys().next().value);
  }
  res.statusCode = 200; res.setHeader("Content-Type", "image/jpeg"); res.setHeader("Cache-Control", "private, no-store"); res.setHeader("Content-Disposition", "inline; filename=preview.jpg");
  return res.end(jpg);
}
async function streamFile(res, f, inline, req) {
  let data = await readStoredFile(f.url);
  if (!data) { res.statusCode = 404; return res.end("Not found"); }
  res.statusCode = 200;
  // Phones (iPhone especially) play videos in parts: answer "Range" requests.
  res.setHeader("Accept-Ranges", "bytes");
  const rg = /^bytes=(\d*)-(\d*)$/.exec(String(req?.headers?.range || ""));
  if (rg && (rg[1] || rg[2])) {
    const size = data.length, start = rg[1] ? Number(rg[1]) : Math.max(0, size - Number(rg[2])), end = rg[1] && rg[2] ? Math.min(size - 1, Number(rg[2])) : size - 1;
    if (start >= size || start > end) { res.statusCode = 416; res.setHeader("Content-Range", `bytes */${size}`); return res.end(); }
    res.statusCode = 206; res.setHeader("Content-Range", `bytes ${start}-${end}/${size}`); data = data.subarray(start, end + 1);
  }
  const byExt = { mp4: "video/mp4", webm: "video/webm", gif: "image/gif", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", pdf: "application/pdf" }[String(f.name || "").split(".").pop().toLowerCase()];
  res.setHeader("Content-Type", (f.type && f.type !== "application/octet-stream" ? f.type : "") || byExt || "application/octet-stream");
  res.setHeader("Content-Disposition", `${inline ? "inline" : "attachment"}; filename="${String(f.name).replace(/["\\]/g, "_")}"`);
  res.setHeader("X-Content-Type-Options", "nosniff");
  // media-src: opened on its own (👀 Open), a video plays in the browser's own player, which loads it as media.
  res.setHeader("Content-Security-Policy", "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; sandbox");
  res.setHeader("Cache-Control", "private, no-store");
  return res.end(data);
}
const first = (r) => greetName(r.name || "");
// 🎬 Animated orders: moving previews of THEIR design (the images sent for approval) in every style; one style for
// all designs or one per design, and the video shape. Saved straight away and remembered for their next order.
function animBox(t, r, designs) {
  const js = (x) => JSON.stringify(x).replace(/</g, "\\u003c");
  const imgs = designs.filter((d) => d.image).map((d) => `/approve?t=${encodeURIComponent(t)}&f=${d.i}`);
  if (!imgs.length) return "";
  return `<div class="anb" id="anb"><b>🎬 How should your animated video move?</b><p class="muted">Moving previews of your own design. Tap the style you like.</p>
<div class="anf"><select id="anfor" aria-label="Which design">${imgs.length > 1 ? `<option value="all">All designs</option>${imgs.map((_, i) => `<option value="${i}">Only design ${i + 1}</option>`).join("")}` : `<option value="all">My design</option>`}</select><select id="anfmt" aria-label="Video shape"></select></div>
<div class="ans" id="ans"></div><p class="muted" id="anm"></p>
<div class="ansn"><b>🥁 Beat and 🔊 sound effects (free)</b><p class="muted">Drums and beats (African drums, Afrobeats, Amapiano…) and whooshes, pops and chimes, made by us for your video advert.</p><select id="bt" aria-label="Background beat"><option value="">No beat</option></select><select id="snd" aria-label="Sound effects"><option value="">No sound effects</option></select> <button class="btn btn2" type="button" id="sndp">▶ Listen</button><p class="muted" id="sndm"></p></div>
<details class="anmu"><summary>🎵 Add music or a voiceover (optional)</summary><p class="muted">Only music you have the right to use: your own recording, music you bought with a licence, or free-to-use music. Songs from the radio or artists aren't allowed.${r.desk?.music ? ` Now: <b>${esc(r.desk.music.name)}</b>.` : ""}</p>
<input type="file" id="mf" accept="audio/mpeg,audio/mp4,audio/aac,audio/wav,audio/ogg,.mp3,.m4a,.aac,.wav,.ogg"><label class="muted rt"><input type="checkbox" id="mok"> I have the right to use this music</label><button class="btn btn2" type="button" id="mup">Add music</button><p class="muted" id="mmsg"></p></details></div>
<script src="/assets/anim.js"></script>
<script>(function(){var T=${js(String(t))},IM=${js(imgs)},A=window.SirAnim,cur=${js(r.desk?.anim ? { all: r.desk.anim.all, per: r.desk.anim.per || {} } : null)},sug=A.suggest(${js([r.business, r.interest, r.details].join(" ").slice(0, 600))});
cur=cur||{all:A.clean({style:sug}),per:{}};var row=document.getElementById('ans'),fo=document.getElementById('anfor'),fm=document.getElementById('anfmt'),m=document.getElementById('anm'),imgs=[],stops=[];
Object.keys(A.FORMATS).forEach(function(k){var o=document.createElement('option');o.value=k;o.textContent=A.FORMATS[k].label;fm.appendChild(o);});
function now(){return fo.value==='all'?cur.all:(cur.per[fo.value]||cur.all);}
function draw(){stops.forEach(function(x){x.stop();});stops=[];row.innerHTML='';var a=A.clean(now()),F=A.FORMATS[a.format],img=imgs[fo.value==='all'?0:+fo.value]||imgs[0];fm.value=a.format;if(!img)return;
A.styles().forEach(function(S){if(S.id==='none')return;var b=document.createElement('button');b.type='button';b.className='an'+(S.id===a.style?' on':'');var c=document.createElement('canvas');c.width=120;c.height=Math.round(120*F.h/F.w);b.appendChild(c);var l=document.createElement('span');l.textContent=S.label+(S.id===sug?' ⭐':'');b.appendChild(l);
b.onclick=function(){set({style:S.id});m.textContent='✓ '+S.label+' saved'+(fo.value==='all'?' for all designs':' for design '+(+fo.value+1))+'.';};row.appendChild(b);var L={flat:img,bg:'#13254F'},st=Object.assign({},a,{style:S.id});if(S.id===a.style)stops.push(A.preview(c,L,st));else A.frame(c.getContext('2d'),c.width,c.height,L,Object.assign(st,{loop:false}),0.45);});}
function set(p){var k=fo.value,n=A.clean(Object.assign({},now(),p));if(k==='all')cur.all=n;else cur.per[k]=n;draw();
fetch('/approve',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({t:T,action:'anim',anim:cur})}).then(function(r){if(!r.ok)throw 0;}).catch(function(){m.textContent='Could not save. Please try again.';});}
document.getElementById('mup').onclick=function(){var f=document.getElementById('mf').files[0],mm=document.getElementById('mmsg');if(!f){mm.textContent='Choose a music file first.';return;}if(!document.getElementById('mok').checked){mm.textContent='Please tick that you have the right to use it.';return;}if(f.size>8*1048576){mm.textContent='8 MB at most.';return;}mm.textContent='Uploading\u2026';var rd=new FileReader();rd.onload=function(){fetch('/approve',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({t:T,action:'music',name:f.name,data:String(rd.result).split(',')[1],rights:true})}).then(function(r){return r.json().then(function(j){if(!r.ok)throw new Error(j.error||'Could not upload.');mm.textContent='\u2713 '+j.music.name+' added. We\u2019ll put it in your video.';});}).catch(function(e){mm.textContent=e.message;});};rd.readAsDataURL(f);};
fo.onchange=draw;fm.onchange=function(){set({format:fm.value});};
var sd=document.getElementById('snd'),bt=document.getElementById('bt'),sm=document.getElementById('sndm'),au=null,SND=${js(r.desk?.sound?.pack || "")},BT=${js(r.desk?.sound?.beat || "")};
sd.onchange=bt.onchange=function(){fetch('/approve',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({t:T,action:'sound',pack:sd.value,beat:bt.value})}).then(function(r){if(!r.ok)throw 0;sm.textContent=sd.value||bt.value?'\u2713 Saved. We\u2019ll add it to your video.':'No beat or sound effects.';}).catch(function(){sm.textContent='Could not save. Please try again.';});};
document.getElementById('sndp').onclick=function(){if(!sd.value&&!bt.value){sm.textContent='Pick a beat or a sound first.';return;}var a=A.clean(now());if(au)au.pause();au=new Audio('/api/order?sound='+encodeURIComponent(sd.value)+'&beat='+encodeURIComponent(bt.value)+'&style='+encodeURIComponent(a.style)+'&speed='+a.speed+'&first='+a.first+'&gap='+a.gap+'&length='+Math.min(12,a.length));au.play().catch(function(){sm.textContent='Turn your sound up and tap again.';});};
fetch('/api/order?anim=1').then(function(r){return r.json();}).then(function(j){A.setStyles(j.custom,j.off);(j.sounds||[]).forEach(function(x){var op=document.createElement('option');op.value=x.id;op.textContent='🔊 '+x.label;sd.appendChild(op);});sd.value=SND;(j.beats||[]).forEach(function(x){var op=document.createElement('option');op.value=x.id;op.textContent='🥁 '+x.label;bt.appendChild(op);});bt.value=BT;}).catch(function(){}).then(function(){var n=0;IM.forEach(function(u,i){var im=new Image();im.onload=function(){imgs[i]=im;if(++n===IM.length)draw();};im.onerror=function(){if(++n===IM.length)draw();};im.src=u;});});})();</script>`;
}
export async function approvePage(req, res, ip) {
  const qy = req.query || {};
  if (limited(ip, "approve", 120)) return page(res, 429, `<h1>Please wait a little</h1><p class="muted">Too many tries. Try again in a few minutes.</p>`);
  const r = await byToken("approve_token", qy.t).catch(() => null);
  if (!r) return page(res, 404, `<h1>Link not found</h1><p class="muted">Please check the link, or message us on WhatsApp.</p>`);
  const a = r.desk?.approval || {}, round = a.round || 0;
  const designs = (r.desk?.files?.design || []).map((d, i) => ({ ...d, i })).filter((d) => (d.version || 1) === round);
  if (qy.f !== undefined) { const f = designs.find((d) => d.i === Number(qy.f)); if (!f) { res.statusCode = 404; return res.end("Not found"); } if (needsProof(r) && !f.image && !/^video\//.test(f.type || "")) { res.statusCode = 403; return res.end("This file comes with your final files after payment."); } return needsProof(r) && f.image ? streamProof(res, f) : streamFile(res, f, true, req); }
  const freeRevisions = (await deskSettings()).freeRevisions + (Number(r.desk?.extra_revisions) || 0);
  const used = r.desk?.revisions || 0;
  const parts = [...new Set(designs.filter((d) => d.part).map((d) => d.part))];
  if (parts.length) return choicesPage(res, qy.t, r, a, designs, parts);
  const shown = designUnits(designs), many = shown.length > 1, T0 = encodeURIComponent(qy.t), locked = needsProof(r);
  // Each design numbered (when there are several), tap to see it full size, and a "this one" choice. A PDF's pages show
  // together as one design; the PDF file itself comes with the final files after payment.
  const fig = (u, n) => {
    const body = u.video ? `<video class="pic" src="/approve?t=${T0}&amp;f=${u.first.i}" controls playsinline loop muted autoplay preload="metadata"></video><p class="muted">👀 A short preview with a watermark. After you approve and pay, you get the full video without it.</p>`
      : u.pages.map((d, k) => `${u.pages.length > 1 ? `<p class="muted">Page ${k + 1} of ${u.pages.length}</p>` : ""}<img class="pic" src="/approve?t=${T0}&amp;f=${d.i}" alt="${esc(u.name)}${u.pages.length > 1 ? ` page ${k + 1}` : ""}"><a class="zoom" href="/approve?t=${T0}&amp;f=${d.i}" target="_blank" rel="noopener">🔍 See it full size</a>`).join("");
    return `<figure class="dz">${many ? `<figcaption>Design ${n}</figcaption>` : ""}${body}${many && !a.answer ? `<label class="pickr"><input type="radio" name="pick" value="${n}"> I choose Design ${n}</label>` : ""}</figure>`; };
  const files = designs.filter((d) => !d.image && !/^video\//.test(d.type || "")).map((d) => locked
    ? `<div class="file"><span>📄 ${esc(d.name)}</span><span class="muted">🔒 Comes with your final files after payment.</span></div>`
    : `<div class="file"><span>📄 ${esc(d.name)}</span><a class="btn btn3" href="/approve?t=${T0}&amp;f=${d.i}" target="_blank" rel="noopener">Open</a></div>`).join("");
  const pics = shown.map((u, k) => fig(u, k + 1)).join("") + files;
  const payBtn = unpaid(r) && r.doc_token ? `<a class="btn" href="/pay?t=${encodeURIComponent(r.doc_token)}">Pay now to get the full files</a>` : "";
  const answered = a.answer === "approved" ? `<div class="ok"><b>✅ You approved this design.</b> ${payBtn ? "Pay below and we'll send your full files (no watermark)." : "We'll send your final files shortly."}</div>${payBtn}`
    : a.answer === "changes" ? `<div class="note"><b>✏️ We have your changes</b> and are working on them. You'll get a new version to check on this same link.</div>` : "";
  const left = Math.max(0, freeRevisions - used);
  return page(res, 200, `<h1>Hello ${esc(first(r))}, here is your ${esc(r.interest)}</h1><p class="muted">Order ${esc(reference(r.id))}${round > 1 ? ` · version ${round}` : ""}. Look at it closely, then approve it or tell us what to change.</p>
${pics || `<p class="note">Your design isn't ready yet. We'll message you when it is.</p>`}
${(r.desk?.addons || []).includes("animated") ? animBox(qy.t, r, designs) : ""}
${!answered && pics ? `<div class="note"><b>What happens next:</b> 1. ${many ? "Choose the design you like and approve it" : "Approve it"}, or tell us what to change. 2. ${unpaid(r) && r.doc_token ? "Pay the balance online. 3. " : ""}We send your final files${unpaid(r) && r.doc_token ? "" : " shortly"} on WhatsApp and email.</div>` : ""}
${answered || (pics ? `<form id="f"><button class="btn" type="button" id="ok">✅ ${many ? "Approve the design I chose" : "Approve this design"}</button>
<p class="muted" style="margin-top:18px"><b>Want something changed?</b> ${left ? `You have ${left} free revision${left === 1 ? "" : "s"} left.` : `Your ${freeRevisions} free revision${freeRevisions === 1 ? " is" : "s are"} used: more changes have a small charge (we confirm it first).`}</p>
<textarea id="tx" maxlength="2000" placeholder="e.g. Make the phone number bigger, use our green, change the date to 20 December"></textarea>
<button class="btn btn2" type="button" id="ch">Send my changes</button><p class="muted" id="m"></p></form>
<script>(function(){var m=document.getElementById('m');function go(action){if(action==='approved'&&document.querySelector('input[name=pick]')&&!document.querySelector('input[name=pick]:checked')){m.textContent='Tap "I choose Design …" under the one you like first.';return;}m.textContent='Sending…';fetch('/approve',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({t:${JSON.stringify(String(qy.t))},action:action,text:document.getElementById('tx').value,pick:(document.querySelector('input[name=pick]:checked')||{}).value})})
.then(function(r){return r.json().then(function(j){if(!r.ok)throw new Error(j.error||'Could not send.');document.getElementById('f').innerHTML='<div class="'+(action==='approved'?'ok':'note')+'"><b>'+(action==='approved'?'✅ ':'✏️ ')+'</b>'+j.message.replace(/</g,'&lt;')+'</div>'+(j.pay?'<a class="btn" href="'+j.pay.replace(/"/g,'')+'">Pay now</a>':'');});}).catch(function(e){m.textContent=e.message;});}
document.getElementById('ok').onclick=function(){var c=document.querySelector('input[name=pick]:checked');if(document.querySelector('input[name=pick]')&&!c){m.textContent='Tap "I choose Design …" under the one you like first.';return;}if(confirm(c?'Approve Design '+c.value+'? We will prepare your final files.':'Approve this design? We will prepare your final files.'))go('approved');};document.getElementById('ch').onclick=function(){if(document.getElementById('tx').value.trim().length<3){m.textContent='Please write what you want changed.';return;}go('changes');};})();</script>` : "")}`, "Approve your design");
}
// ⭐ The customer picks one option for each part of their order (logo, business card, flyer…).
function choicesPage(res, t, r, a, designs, parts) {
  const T = encodeURIComponent(t), js = (x) => JSON.stringify(x).replace(/</g, "\\u003c");
  const groups = parts.map((p, n) => {
    const opts = designs.filter((d) => d.part === p);
    const chosen = a.picks?.[p]?.i;
    return `<section class="grp"><h2>${n + 1}. ${esc(p)} <span class="muted">· ${opts.length} option${opts.length === 1 ? "" : "s"}</span></h2>
<div class="opts">${opts.map((d) => `<button type="button" class="opt${chosen === d.i ? " on" : ""}" data-p="${esc(p)}" data-i="${d.i}" aria-pressed="${chosen === d.i}">${d.image ? `<img src="/approve?t=${T}&amp;f=${d.i}" alt="${esc(d.option || d.name)}" loading="lazy">` : `<span>📄 ${esc(d.name)}</span>`}<b>${esc(d.option || d.name)}</b><span class="tick">✓ Chosen</span></button>`).join("")}</div></section>`;
  }).join("");
  // 🎬 A moving preview made for this round (watermarked): shown with the choices, to watch.
  const vids = designs.filter((d) => !d.part && /^video\//.test(d.type || "")).map((d) => `<figure class="dz"><video class="pic" src="/approve?t=${T}&amp;f=${d.i}" controls playsinline loop muted autoplay preload="metadata"></video><p class="muted">👀 The moving version (a short preview with a watermark). After you choose and pay, you get the full video without it.</p></figure>`).join("");
  const done = a.answer === "chosen" ? `<div class="ok"><b>⭐ We have your choices:</b> ${esc(parts.map((p) => `${p}: ${a.picks?.[p]?.name || "-"}`).join(" · "))}. We'll finish them and send them here for you to check.</div>` : "";
  return page(res, 200, `<h1>Hello ${esc(first(r))}, pick your favourites</h1><p class="muted">Order ${esc(reference(r.id))} · ${esc(r.interest)}. Tap the one you like best in each group. You can add a note for small changes.${needsProof(r) ? " These are previews marked PREVIEW: your final files come clean and full size after payment." : ""}</p>
<style>.grp{margin:18px 0}.grp h2{font-size:1.05rem;color:#13254F;margin:0 0 8px}.opts{display:grid;grid-template-columns:repeat(2,1fr);gap:10px}.opt{display:grid;gap:6px;justify-items:center;padding:8px;border:2px solid #E1E6EF;border-radius:14px;background:#fff;font:inherit;color:#1B2433;cursor:pointer;text-align:center}.opt img{width:100%;border-radius:8px;background:#eee}.opt b{font-size:.85rem}.opt .tick{display:none;color:#127A3E;font-weight:800;font-size:.85rem}.opt.on{border-color:#127A3E;box-shadow:0 0 0 3px #CDEBD8}.opt.on .tick{display:block}</style>
${groups}${vids}${(r.desk?.addons || []).includes("animated") ? animBox(t, r, designs.filter((d) => d.image && d.part)) : ""}${done || `<form id="f"><textarea id="tx" maxlength="2000" placeholder="Optional note, e.g. Use the logo from option 2 but in our green"></textarea>
<button class="btn" type="button" id="ok">⭐ Send my choices</button><p class="muted" id="m"></p></form>
<script>(function(){var P=${js(parts)},picks={},m=document.getElementById('m');
[].forEach.call(document.querySelectorAll('.opt'),function(b){b.onclick=function(){var p=b.getAttribute('data-p');picks[p]=+b.getAttribute('data-i');[].forEach.call(document.querySelectorAll('.opt'),function(x){if(x.getAttribute('data-p')===p){var on=x===b;x.classList.toggle('on',on);x.setAttribute('aria-pressed',on);}});m.textContent='';};});
document.getElementById('ok').onclick=function(){var miss=P.filter(function(p){return picks[p]==null;});if(miss.length){m.textContent='Please choose one for: '+miss.join(', ')+'.';return;}m.textContent='Sending…';
fetch('/approve',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({t:${js(String(t))},action:'choices',picks:picks,text:document.getElementById('tx').value})}).then(function(r){return r.json().then(function(j){if(!r.ok)throw new Error(j.error||'Could not send.');document.getElementById('f').innerHTML='<div class="ok"><b>⭐ </b>'+j.message.replace(/</g,'&lt;')+'</div>';});}).catch(function(e){m.textContent=e.message;});};})();</script>`}`, "Choose your designs");
}
// 📦 What each delivered file is for, shown with its picture on the download page (in plain words).
const PKG_USE = {
  front: { order: 10, icon: "🪪", title: "Business card: front", where: ["Send it in chats as your digital card", "Your WhatsApp Business profile or catalogue"] },
  back: { order: 11, icon: "🪪", title: "Business card: back", where: ["Send it with the front as your digital card"] },
  "print-pdf": { order: 12, icon: "🖨", title: "Business card: print file (PDF)", where: ["Give it to a print shop: front and back, with 3 mm bleed for cutting"] },
  logo: { order: 0, icon: "🔤", title: "Your logo (full colour, see-through background)", where: ["Put it on photos, flyers, packaging and your website", "It has no background, so it sits on any light colour"] },
  "logo-white": { order: 1, tall: false, icon: "⚪", title: "Your logo in white", where: ["On dark or busy backgrounds and photos", "Dark packaging, shirts and signboards"], dark: true },
  "logo-black": { order: 2, icon: "⚫", title: "Your logo in black (one colour)", where: ["Stamps, receipts, photocopies and one-colour printing"] },
  icon: { order: 2.5, icon: "🔣", title: "Your logo icon (no name)", where: ["App icon, website tab icon and favicon", "Stamps, stickers, watermarks and very small spaces"] },
  profile: { order: 3, icon: "👤", title: "Profile picture", where: ["WhatsApp, Instagram, Facebook and TikTok profile picture", "Made square, so nothing is cut off"] },
  "brand-sheet": { order: 4, icon: "🎨", title: "Brand sheet (colours, fonts, logo rules)", where: ["Give it to anyone who makes things for your business: printers, sign makers, designers", "Keeps every flyer and sign looking like one brand"] },
  letterhead: { order: 20, icon: "📄", title: "Letterhead", where: ["Letters, invoices and quotes", "Type on it in Word or print it blank"] },
  "letterhead-pdf": { order: 21, icon: "🖨", title: "Letterhead: print file (PDF, A4)", where: ["Print it on A4 paper at any print shop"] },
  post: { order: 30, icon: "📱", title: "Social media template: post (4:5)", where: ["Instagram and Facebook feed posts"] },
  square: { order: 31, icon: "📱", title: "Social media template: square", where: ["Facebook, WhatsApp Business catalogue, X"] },
  status: { order: 32, tall: true, icon: "📱", title: "Social media template: status (tall)", where: ["WhatsApp status, Instagram and Facebook Stories, TikTok"] },
  "e-invite": { order: 50, tall: true, icon: "💌", title: "WhatsApp e-invite", where: ["Send it to guests on WhatsApp", "Post it as your WhatsApp status", "Instagram and Facebook Stories"] },
  "print-card": { order: 51, icon: "💌", title: "Invitation card (picture)", where: ["Send it in chats and email", "Preview of the printed card"] },
  menu: { order: 40, icon: "📋", title: "Your menu", where: ["Post it on WhatsApp, Instagram and Facebook", "Show it on a phone or tablet at the counter"] },
  "menu-pdf": { order: 41, icon: "🖨", title: "Menu: print file (PDF)", where: ["Print it at any print shop"] },
};
export function useFor(f) {
  // 5 posts: post-1…post-5 and their status versions.
  const pm = /^(post|status)-(\d)$/.exec(f.pkg || "");
  if (pm && /^posts$/i.test(f.part || "")) return pm[1] === "post" ? { order: 60 + Number(pm[2]), icon: "📱", title: `Post ${pm[2]}`, where: ["Instagram and Facebook feed", "WhatsApp Business catalogue and chats"] } : { order: 70 + Number(pm[2]), tall: true, icon: "📱", title: `Post ${pm[2]}: status version (tall)`, where: ["WhatsApp status", "Instagram and Facebook Stories, TikTok"] };
  const dm = /^(design|status)-(\d)$/.exec(f.pkg || "");
  if (dm && /^designs$/i.test(f.part || "")) return dm[1] === "design" ? { order: 80 + Number(dm[2]), icon: "🎉", title: `Design ${dm[2]}`, where: ["Post it on WhatsApp, Instagram and Facebook", "Send it to customers in chats and groups"] } : { order: 90 + Number(dm[2]), tall: true, icon: "📱", title: `Design ${dm[2]}: status version (tall)`, where: ["WhatsApp status", "Instagram and Facebook Stories"] };
  if (/^design$/i.test(f.part || "") && f.pkg === "design") return { order: 100, icon: "🧩", title: "Your design", where: ["Share it in chats and online", "The picture of the print file"] };
  if (/^design$/i.test(f.part || "") && f.pkg === "design-pdf") return { order: 101, icon: "🖨", title: "Print file (PDF, exact size)", where: ["Give it to a print shop or sign maker"] };
  if (f.pkg === "print-pdf" && /^invitation$/i.test(f.part || "")) return { order: 52, icon: "🖨", title: "Invitation: print file (PDF, A5)", where: ["Give it to a print shop for printed cards, with 3 mm bleed for cutting"] };
  if (f.pkg && !/^flyer$/i.test(f.part || "") && PKG_USE[f.pkg]) return PKG_USE[f.pkg].title === PKG_USE.status.title && f.part === "Menu" ? { order: 42, tall: true, icon: "📱", title: "Menu: status picture (tall)", where: ["WhatsApp status and Stories"] } : PKG_USE[f.pkg];
  const n = String(f.name || "").toLowerCase(), vid = /\.(mp4|webm)$/.test(n), status = /-status\.(mp4|webm|jpe?g|png)$/.test(n);
  if (status && vid) return { order: 3, tall: true, icon: "📱", title: "Status video (tall, moving)", where: ["WhatsApp status: post it as a video status", "Instagram Reels and Stories, TikTok, Facebook Stories", "It fills the whole phone screen"] };
  if (status) return { order: 1, tall: true, icon: "📱", title: "Status picture (tall)", where: ["WhatsApp status and WhatsApp Business status", "Instagram and Facebook Stories", "Made for the full phone screen, nothing cut off"] };
  if (vid) return { order: 2, icon: "🎬", title: "Moving flyer (video)", where: ["Post it on your Instagram, Facebook and TikTok page", "Send it to customers in chats and groups", "Videos catch more eyes than still pictures"] };
  if (f.from === "video" && /\.(jpe?g|png)$/.test(n)) return { order: 2.5, icon: "🖼", title: "Still picture from the video", where: ["Use it where a video can't go: a printed copy, a profile cover", "Send it in chats as a picture"] };
  if (/\.gif$/.test(n)) return { order: 4, icon: "✨", title: "Moving picture (GIF, no sound)", where: ["Chats and email: it moves without pressing play", "Your website or online shop"] };
  if (/logo/.test(n)) return { order: 0, icon: "🔤", title: "Your logo", where: ["Profile picture on WhatsApp, Instagram and Facebook", "Signboard, packaging, stickers, receipts", "Every flyer and post you make"] };
  if (/\.pdf$/.test(n)) return { order: 5, icon: "📄", title: "Print-ready file (PDF)", where: ["Give it to a print shop for paper copies", "Email it or attach it to documents"] };
  if (/card/.test(n)) return { order: 0, icon: "🪪", title: "Business card", where: ["Give a print shop the file for cards", "Send it in chats as your digital card"] };
  return { order: 0, icon: "🖼", title: "Your design", where: ["Post it on WhatsApp, Instagram and Facebook", "Send it to customers and groups in chats", "A print shop can print it for paper copies"] };
}
/** 📦 What the customer gets on the download page. A flyer finished in the studio's steps gets exactly its package:
 *  the newest flyer, status picture, moving flyer and status video (the last two only when made). Older versions,
 *  video stills and GIFs stay with the order for staff and are never piled up for the customer. Other orders get
 *  every final file (the newest of each name). Each file keeps its index `i` for the /get?f= link. */
export function deliveryFiles(r) {
  const all = (r.desk?.files?.final || []).map((f, i) => ({ ...f, i }));
  const files = all.filter((f) => !all.some((g) => g.i > f.i && g.name === f.name));
  // Parts finished in the studio's steps: each part's package (newest of each file), in the order's part order, plus
  // the flyer's videos. A part made before the steps (no package yet) falls back to the flyer rule below.
  const pk = files.filter((f) => f.pkg);
  if (pk.length) {
    const seen = new Set(), out = [];
    for (const f of pk.slice().reverse()) { const k = (f.part || "") + "|" + f.pkg; if (!seen.has(k)) { seen.add(k); out.unshift(f); } }
    const vids = files.filter((f) => /\.mp4$/i.test(f.name || ""));
    const nv = (list) => list.reduce((m, f) => (!m || String(f.at || "") >= String(m.at || "") ? f : m), null);
    const flyerPk = out.some((f) => /^(flyer|posts|invitation|designs)$/i.test(f.part || "")); // the parts that can be animated
    const v = nv(vids.filter((f) => !/-status\.mp4$/i.test(f.name))), sv = nv(vids.filter((f) => /-status\.mp4$/i.test(f.name)));
    return out.concat(flyerPk ? [v, sv].filter(Boolean) : []);
  }
  const pic = (f) => /\.(png|jpe?g|webp)$/i.test(f.name || "") && f.from !== "video";
  const newest = (list) => list.reduce((m, f) => (!m || String(f.at || "") > String(m.at || "") || (String(f.at || "") === String(m.at || "") && f.i > m.i) ? f : m), null);
  const flyer = newest(files.filter((f) => pic(f) && /-final\./i.test(f.name)));
  if (!flyer) return files;
  const status = newest(files.filter((f) => pic(f) && /-status\./i.test(f.name)));
  const video = newest(files.filter((f) => /\.mp4$/i.test(f.name) && !/-status\.mp4$/i.test(f.name)));
  const svideo = newest(files.filter((f) => /-status\.mp4$/i.test(f.name)));
  return [flyer, status, video, svideo].filter(Boolean);
}
/** ✉ "Email me a new link" from an expired download page: the same files, a fresh expiry, emailed only to the address on
 *  the order. At most 3 a day per order; the private link never appears in the reply. */
export async function renewLink(t, ip) {
  if (limited(ip, "renew", 6)) return { status: 429, error: "Too many tries. Please wait a few minutes." };
  const r = await byToken("deliver_token", t).catch(() => null);
  if (!r || !r.desk?.delivery?.sent_at) return { status: 404, error: "Link not found." };
  if (r.desk?.files_cleared || !deliveryFiles(r).length) return { status: 410, error: "The files from this order are no longer kept. Message us on WhatsApp." };
  const to = customerEmail(r);
  if (!to || !customerEmailConfigured()) return { status: 400, error: "There's no email on this order. Message us on WhatsApp for a new link." };
  const today = new Date().toISOString().slice(0, 10), tries = (r.desk.delivery.renewed || []).filter((d) => String(d).slice(0, 10) === today);
  if (tries.length >= 3) return { status: 429, error: "A new link was already sent today. Check your email, or message us on WhatsApp." };
  const { deliveryDays } = await deskSettings();
  const days = Math.max(1, Math.min(365, Math.round(Number(r.desk.delivery.days) || deliveryDays)));
  const expires = new Date(Date.now() + days * 86400000).toISOString();
  await setDesk(r.id, { delivery: { ...r.desk.delivery, expires, renewed: [...(r.desk.delivery.renewed || []), new Date().toISOString()].slice(-20) } });
  const row = await getRequest(r.id);
  const { customerHtml } = await import("./automation.mjs");
  await sendCustomerEmail(to, `Your new download link: ${r.interest} (${reference(r.id)})`, customerHtml(row, [
    `Here is a new link to your ${r.interest} files. It works until ${new Date(expires).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Lagos" })}.`,
    "Open it on your phone or computer and save the files where you'll find them again.",
  ], { url: getUrl(row), label: "Get your files" }));
  await addHistory(r.id, { what: "delivery", by: "Customer", text: `New download link emailed from the expired page (works ${days} day${days === 1 ? "" : "s"})` });
  return { status: 200, ok: true };
}
export async function getPage(req, res, ip) {
  const qy = req.query || {};
  if (limited(ip, "get", 120)) return page(res, 429, `<h1>Please wait a little</h1><p class="muted">Too many tries. Try again in a few minutes.</p>`);
  const r = await byToken("deliver_token", qy.t).catch(() => null);
  if (!r || !r.desk?.delivery?.sent_at) return page(res, 404, `<h1>Link not found</h1><p class="muted">Please check the link, or message us on WhatsApp.</p>`);
  if (new Date(r.desk.delivery.expires) < new Date()) {
    // ✉ The files are still kept: a fresh link goes to the email on their order (never shown here, only part of it).
    if (r.desk?.files_cleared || !deliveryFiles(r).length) return page(res, 410, `<h1>This link has expired</h1><p class="muted">The files from this order are no longer kept. Message us on WhatsApp if you need them made again.</p>`);
    const mail = customerEmail(r), canMail = Boolean(mail) && customerEmailConfigured();
    const hint = mail ? mail.replace(/^(.).*?(@.).*$/, (m, a, b) => `${a}•••${b}`) + "•••" : "";
    return page(res, 410, `<h1>This link has expired</h1><p class="muted">For your safety, download links stop working after a few days. Your files are still saved.</p>${canMail
      ? `<button class="btn" id="renew" type="button">✉ Email me a new link</button><p class="muted" id="rmsg" role="status">It goes to the email on your order (${esc(hint)}).</p>
<script>(function(){var b=document.getElementById('renew'),m=document.getElementById('rmsg');b.onclick=function(){b.disabled=true;m.textContent='Sending…';fetch('/get',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'renew',t:${JSON.stringify(String(qy.t || "")).replace(/</g, "\\u003c")}})}).then(function(x){return x.json().catch(function(){return{};});}).then(function(j){m.textContent=j.ok?'✅ Sent. Check your email (and the spam folder) for the new link.':'⚠ '+(j.error||'It could not be sent. Message us on WhatsApp.');if(!j.ok)b.disabled=false;}).catch(function(){b.disabled=false;m.textContent='⚠ No connection. Try again.';});};})();</script>`
      : `<p class="muted">Message us on WhatsApp and we'll send a new one.</p>`}`);
  }
  // Same file name twice → only the newest is offered (an older version never reaches the customer).
  const files = deliveryFiles(r);
  if (qy.f !== undefined) {
    const f = files.find((d) => d.i === Number(qy.f)); if (!f) { res.statusCode = 404; return res.end("Not found"); }
    // 👀 Open a video: our own small page with a player (a video file opened on its own can't play under the file's
    // strict safety rules), plus Download and Back.
    if (qy.view === "1" && /\.(mp4|webm)$/i.test(f.name || "")) {
      const src = `/get?t=${encodeURIComponent(qy.t)}&amp;f=${f.i}`, u = useFor(f);
      return page(res, 200, `<h1>${u.icon} ${esc(u.title)}</h1><video src="${src}" controls autoplay muted playsinline loop preload="auto" style="width:100%;max-height:72vh;border-radius:14px;background:#000"></video>
<p class="muted">${esc(f.name)}</p><span class="fbtns"><a class="btn" href="${src}">Download</a><a class="btn btn3" href="/get?t=${encodeURIComponent(qy.t)}">← All your files</a></span>
<style>.fbtns{display:flex;flex-wrap:wrap;gap:8px}.fbtns .btn{flex:1 1 auto;text-align:center;min-height:44px}</style>`, "Your files");
    }
    return streamFile(res, f, qy.view === "1", req);
  }
  const kb = (n) => n > 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB";
  // 📲 "Share the video on WhatsApp" (Settings → Order desk → Animate your flyer page → share button; off by default).
  let share = ""; try { const AP = await import("./animatepage.mjs"); const s0 = await AP.settings(); if (s0.share_on) share = s0.share_text; } catch { share = ""; }
  return page(res, 200, `<h1>Your files are ready, ${esc(first(r))} 🎉</h1><p class="muted">${esc(r.interest)} · order ${esc(reference(r.id))}. Save them on your phone or computer. This link works until ${new Date(r.desk.delivery.expires).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}.</p>
<style>.fprev.dark{background:#13254F;border-radius:12px}.fbtns{display:flex;flex-wrap:wrap;gap:8px}.fbtns .btn{flex:1 1 auto;text-align:center;min-height:44px}.fcards{display:grid;gap:14px;margin:14px 0}.fcard{display:grid;grid-template-columns:116px 1fr;gap:12px;align-items:start;padding:12px;border:1px solid #E1E6EF;border-radius:16px;background:#fff}.fprev{width:116px;border-radius:10px;overflow:hidden;background:#F2F4F8;display:grid;place-items:center}.fprev img,.fprev video{width:100%;display:block}.fprev.tall{width:84px;margin:0 auto;border:5px solid #13254F;border-radius:16px}.fprev .doc{font-size:2rem;padding:24px 0}.fcard h3{margin:0 0 4px;font-size:1rem;color:#13254F}.fcard .use{margin:4px 0 8px;font-size:.88rem;line-height:1.45}.fcard .use li{margin:2px 0}.fcard .use ul{margin:0;padding-left:18px}@media(max-width:360px){.fcard{grid-template-columns:90px 1fr}.fprev{width:90px}.fprev.tall{width:70px}}</style>
<div class="fcards">${files.map((f) => ({ f, u: useFor(f) })).sort((a, b) => a.u.order - b.u.order).map(({ f, u }) => { const src = `/get?t=${encodeURIComponent(qy.t)}&amp;f=${f.i}`; return `<div class="fcard"><div class="fprev${u.tall ? " tall" : ""}${u.dark ? " dark" : ""}">${/\.(mp4|webm)$/i.test(f.name) ? `<video src="${src}" muted playsinline loop autoplay preload="metadata"></video>` : f.image || /\.gif$/i.test(f.name) ? `<img src="${src}" alt="${esc(u.title)}" loading="lazy">` : `<span class="doc">📄</span>`}</div>
<div><h3>${u.icon} ${esc(u.title)}</h3><div class="use"><b>Where to use it:</b><ul>${u.where.map((w) => `<li>${esc(w)}</li>`).join("")}</ul></div><span class="muted">${esc(f.name)} · ${kb(f.size || 0)}</span><br><span class="fbtns"><a class="btn btn3" href="${src}&amp;view=1" target="_blank" rel="noopener">👀 Open</a><a class="btn btn3" href="${src}">Download</a></span></div></div>${share && /\.mp4$/i.test(f.name) ? `<button class="btn btn2 shr" type="button" data-f="${f.i}" data-n="${esc(f.name)}">📲 Share the video on WhatsApp</button>` : ""}`; }).join("")}
</div>
${share && files.some((f) => /\.mp4$/i.test(f.name)) ? `<p class="muted" id="shm"></p><script>(function(){var txt=${JSON.stringify(share).replace(/</g, "\\u003c")};Array.prototype.forEach.call(document.querySelectorAll('.shr'),function(b){b.onclick=function(){var m=document.getElementById('shm');m.textContent='Getting the video ready…';fetch('/get?t='+encodeURIComponent(${JSON.stringify(String(qy.t || ""))})+'&f='+b.getAttribute('data-f')).then(function(r){return r.blob();}).then(function(bl){var file=new File([bl],b.getAttribute('data-n'),{type:'video/mp4'});if(navigator.canShare&&navigator.canShare({files:[file]})){m.textContent='';return navigator.share({files:[file],text:txt});}m.textContent='Your phone can’t share it straight from here: tap Download, then share it from your gallery to WhatsApp.';}).catch(function(e){if(e&&e.name==='AbortError'){m.textContent='';return;}m.textContent='Tap Download, then share it from your gallery to WhatsApp.';});};});})();</script>` : ""}
${r.doc_token ? `<a class="btn btn2" href="/track?t=${encodeURIComponent(r.doc_token)}">See your order and leave a review</a>` : ""}`, "Your files");
}
