// Order desk, the small jobs that save time every day:
//  - Quick replies: your own message templates (add, edit, delete) filled in with the customer's name, order link…
//  - Missing items: what an order still needs from the customer (logo, phone number, photos, colours, text).
//  - Saved brand per customer (logo, colours, fonts, business details), to pre-fill their repeat orders.
//  - Gentle payment reminders for unpaid orders (email, at most 2, 2 days apart) and the review request after delivery
//    (email, once). WhatsApp can't be sent by itself: those are one tap from the order (quick replies).
import { q, ensureSchema, getMeta, setMeta, getRequest, customerEmail, customerEmailConfigured, sendCustomerEmail, reference, ensureDocToken } from "./store.mjs";
import { addHistory, setDesk, unpaid } from "./desk.mjs";
import { isQuick, quickByInterest } from "./graphics.mjs";
import { balance } from "./docs.mjs";

const clean = (v, max) => String(v ?? "").replace(/[\u0000-\u0008\u000b-\u001f]/g, " ").trim().slice(0, max);
const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });
const SITE = () => (process.env.URL || "https://www.sirraddo.com.ng").replace(/\/$/, "");

// ---------- Quick replies ----------
export const DEFAULT_REPLIES = [
  { id: "logo", label: "Send me your logo", text: "Hello {name}, thank you for your {service} order ({ref}). Please send us your logo (a clear picture or PDF) so we can start. You can follow your order here: {track_link}" },
  { id: "missing", label: "Still missing", text: "Hello {name}, to finish your {service} we still need:\n{missing}\nPlease send them here on WhatsApp. Thank you!" },
  { id: "ready", label: "Your design is ready", text: "Hello {name}, your {service} is ready to check 🎨 {approve_link}\nTap Approve, or tell us what to change." },
  { id: "paid", label: "Payment received", text: "Hello {name}, we have received your payment for your {service}, thank you! ✅ Your order: {track_link}" },
  { id: "remind", label: "Payment reminder", text: "Hello {name}, a gentle reminder: your {service} ({ref}) is waiting for payment of {balance}. You can pay here: {track_link}\nThank you!" },
  { id: "files", label: "Your files are ready", text: "Hello {name}, your final files are ready 🎉 Download them here: {download_link}\nThank you for choosing SIRRADDO!" },
  { id: "review", label: "Ask for a review", text: "Hello {name}, thank you for choosing SIRRADDO! If you're happy with your {service}, would you leave a quick review? It really helps us: {track_link}" },
];
export async function getReplies() {
  const m = await getMeta(["quick_replies"]).catch(() => ({}));
  try { const list = JSON.parse(m.quick_replies || "null"); if (Array.isArray(list)) return list; } catch { /* use the defaults */ }
  return DEFAULT_REPLIES;
}
export async function saveReplies(list) {
  if (!Array.isArray(list)) throw bad("Send a list of quick replies");
  if (list.length > 40) throw bad("40 quick replies at most");
  const out = list.map((x, i) => ({ id: clean(x?.id, 30).replace(/[^\w-]/g, "") || "r" + Date.now().toString(36) + i, label: clean(x?.label, 50), text: String(x?.text ?? "").replace(/\r/g, "").slice(0, 1200).trim() }))
    .filter((x) => x.label && x.text);
  await setMeta("quick_replies", JSON.stringify(out));
  return out;
}

// ---------- Missing items ----------
// What an order still needs, from what they sent with it (and anything you ticked as received).
const LABEL = { logo: "Your logo", phone: "The phone number to put on it", photos: "Photos (product, shop or you)", colours: "Your brand colours", text: "The words to write on it" };
export function missingItems(r) {
  const q = quickByInterest(r.interest);
  if (!q || !q.design) return [];
  const d = String(r.details || ""), have = r.desk?.have || {};
  const field = (label) => (d.match(new RegExp("^" + label + ":\\s*(.+)$", "m")) || [])[1]?.trim() || "";
  const files = []; d.replace(/^• (.+?): (https?:\/\/\S+)$/gm, (_, name) => { files.push(name); return _; });
  const words = (() => { const L = d.split("\n"); let s = -1, e = L.length; for (let i = 0; i < L.length; i++) if (/:\s*$/.test(L[i]) && (i === 0 || L[i - 1] === "") && !/^(ORDER|Extras|Size|Needed by|Colours|Style)/.test(L[i])) { s = i + 1; break; } if (s >= 0) for (let j = s; j < L.length; j++) if (/^(Files \(\d|Style samples they like)/.test(L[j])) { e = j; break; } return s >= 0 ? L.slice(s, e).join("\n").trim() : ""; })();
  const brand = r.brand || {};
  const out = [];
  const isLogoJob = /logo|brand kit|launch pack/i.test(r.interest);
  if (!isLogoJob && !files.some((f) => /logo/i.test(f)) && !brand.logo && !have.logo) out.push("logo");
  if (!field("Phone on design") && !/\b0[789][01]\d{8}\b|\+?234\d{10}/.test(words) && !brand.phone && !have.phone) out.push("phone");
  if (!isLogoJob && !files.some((f) => !/logo/i.test(f)) && !have.photos) out.push("photos");
  if (!field("Colours") && !brand.colours && !have.colours) out.push("colours");
  if (words.replace(/\s/g, "").length < 4 && !have.text) out.push("text");
  return out.map((k) => ({ key: k, label: LABEL[k] }));
}
export async function setHave(id, key, on, by) {
  if (!LABEL[key]) throw bad("Unknown item");
  const r = await getRequest(id); if (!r) throw bad("Not found", 404);
  await setDesk(id, { have: { ...(r.desk?.have || {}), [key]: Boolean(on) } });
  await addHistory(id, { what: "missing", by, text: `${LABEL[key]}: ${on ? "received" : "still missing"}` });
}
export const missingText = (items) => items.map((x) => "• " + x.label).join("\n");

// ---------- Saved brand per customer (by phone number, else email) ----------
async function brandSchema() {
  await ensureSchema();
  await q(`CREATE TABLE IF NOT EXISTS customer_brands (key TEXT PRIMARY KEY, data JSONB NOT NULL DEFAULT '{}'::jsonb, updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
}
export function brandKey(r) {
  const d = String(r?.contact || "").replace(/\D/g, "").slice(-10);
  if (d.length === 10) return "p:" + d;
  const e = customerEmail(r || {}); return e ? "e:" + e.toLowerCase() : null;
}
const BRAND_FIELDS = { business: 80, colours: 120, fonts: 120, phone: 60, email: 120, address: 160, socials: 200, website: 120, logo: 400, tagline: 120 };
export function brandFromOrder(r) {
  const d = String(r.details || ""), f = (label) => (d.match(new RegExp("^" + label + ":\\s*(.+)$", "m")) || [])[1]?.trim() || "";
  const logo = (d.match(/^• ([^\n]*logo[^\n]*?): (https?:\/\/\S+)$/im) || [])[2] || "";
  return { business: f("Business name") || r.business || "", colours: f("Colours"), fonts: f("Fonts"), phone: f("Phone on design"), email: f("Email on design"), address: f("Address \\/ area"), socials: f("Social handles"), website: f("Website"), logo };
}
export async function getBrand(r) {
  const k = brandKey(r); if (!k) return null;
  await brandSchema();
  const [row] = await q(`SELECT data, updated_at FROM customer_brands WHERE key = $1`, [k]);
  return row ? { ...row.data, updated_at: row.updated_at } : null;
}
// Saves what is given (empty values don't wipe what is saved). from: "order" fills it from the order's details.
export async function saveBrand(r, input = {}) {
  const k = brandKey(r); if (!k) throw bad("This customer has no phone number or email to keep a brand under.");
  await brandSchema();
  const cur = (await getBrand(r)) || {};
  const next = { ...cur };
  for (const [f, n] of Object.entries(BRAND_FIELDS)) { const v = clean(input[f], n); if (v) next[f] = v; }
  if (next.logo && !/^https:\/\//.test(next.logo) && !/\/__blob\//.test(next.logo)) delete next.logo;
  delete next.updated_at;
  await q(`INSERT INTO customer_brands (key, data, updated_at) VALUES ($1, $2::jsonb, now()) ON CONFLICT (key) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`, [k, JSON.stringify(next)]);
  return next;
}

// ---------- Review request (once, after delivery) ----------
export async function askReview(r0) {
  let r = r0;
  if (!r || !isQuick(r.interest) || r.desk?.review_asked) return false;
  const to = customerEmail(r);
  if (!to || !customerEmailConfigured()) return false; // no email: the order shows "Ask for a review" (WhatsApp, one tap)
  if (!r.doc_token) r = (await ensureDocToken(r.id)) || r;
  const { customerHtml } = await import("./automation.mjs");
  await sendCustomerEmail(to, `How did we do with your ${r.interest}?`, customerHtml(r, [
    `Thank you for choosing SIRRADDO for your ${r.interest}! We hope you love it.`,
    "Would you leave a short review? It takes a minute and really helps other small businesses find us.",
  ], { url: `${SITE()}/track?t=${r.doc_token}`, label: "Leave a review" }));
  await setDesk(r.id, { review_asked: new Date().toISOString() });
  await addHistory(r.id, { what: "review", by: "System", text: "Review request emailed" });
  return true;
}

// ---------- The daily run: gentle payment reminders ----------
// Unpaid quick orders, at least a day old, not delivered: an email (if they gave one) at most twice, 2+ days apart.
export async function dailyDesk(all, now = new Date()) {
  const out = { paymentReminders: 0, deadlines: 0 };
  // Deadlines within the next 24 hours (and anything already late): one alert to you.
  const day = (t) => new Date(t + 3600000).toISOString().slice(0, 10);
  const today = day(now.getTime()), tomorrow = day(now.getTime() + 86400000);
  const soon = all.filter((r) => isQuick(r.interest) && r.status !== "lost" && r.job_stage !== "done" && r.deliver_by && r.deliver_by <= tomorrow)
    .sort((a, b) => String(a.deliver_by).localeCompare(String(b.deliver_by)));
  if (soon.length) {
    const { alert } = await import("./alerts.mjs");
    const line = (r) => `<li><b>${r.name.replace(/</g, "&lt;")}</b> · ${r.interest} · ${r.deliver_by < today ? `<b style="color:#C62828">LATE (was due ${r.deliver_by})</b>` : r.deliver_by === today ? "due TODAY" : "due tomorrow"}${unpaid(r) ? " · unpaid" : ""}</li>`;
    if (await alert("deadline", `${soon.length} order${soon.length === 1 ? "" : "s"} due within 24 hours`, `<ul>${soon.map(line).join("")}</ul><p><a href="${SITE()}/admin">Open the Orders board</a></p>`).catch(() => false)) out.deadlines = soon.length;
  }
  if (!customerEmailConfigured()) return out;
  const { customerHtml } = await import("./automation.mjs");
  for (let r of all) {
    if (!isQuick(r.interest) || r.status === "lost" || r.job_stage === "done" || !unpaid(r)) continue;
    if (Date.parse(r.created_at) > now.getTime() - 86400000) continue;
    const sent = r.desk?.pay_reminders || [];
    if (sent.length >= 2 || (sent.length && Date.parse(sent[sent.length - 1]) > now.getTime() - 2 * 86400000)) continue;
    const to = customerEmail(r); if (!to) continue;
    if (!r.doc_token) r = (await ensureDocToken(r.id)) || r;
    await sendCustomerEmail(to, `A gentle reminder about your ${r.interest} (${reference(r.id)})`, customerHtml(r, [
      `Your ${r.interest} is waiting for payment of ₦${(balance(r) || 0).toLocaleString("en-NG")}. We start (or deliver) as soon as it's paid.`,
      "Already paid? Thank you, and please ignore this. If you have any question, just reply or message us on WhatsApp.",
    ], { url: `${SITE()}/track?t=${r.doc_token}`, label: "See your order and pay" })).catch((e) => console.error("payment reminder failed", r.id, e.message));
    await setDesk(r.id, { pay_reminders: [...sent, now.toISOString()] });
    await addHistory(r.id, { what: "reminder", by: "System", text: `Payment reminder ${sent.length + 1} emailed` });
    out.paymentReminders++;
  }
  return out;
}
