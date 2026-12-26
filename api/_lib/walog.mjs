// 💬 WhatsApp cost control (Phase 8). Today every WhatsApp message is a free wa.me link that opens on your phone; we
// don't connect to the paid WhatsApp Business Platform. To be ready for it, every message opened from admin is logged
// with a category (utility = order updates and reminders, marketing = offers and greetings, service = replies in a
// conversation the customer started), and you can set what each would cost per message (from the platform's price
// list), see this month's estimate, and set a monthly limit. canAutoSend() is what any future automatic sender must
// ask first: it refuses when the limit is reached or the person opted out of marketing.
import { q, ensureSchema, getMeta, setMeta } from "./store.mjs";
import { maskContact } from "./policies.mjs";

export const CATEGORIES = { utility: "Utility (order updates, payment reminders)", marketing: "Marketing (offers, greetings)", service: "Service (replies to customers)" };
const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });
let ready = false;
async function schema() {
  if (ready) return;
  await ensureSchema();
  await q(`CREATE TABLE IF NOT EXISTS wa_log (id SERIAL PRIMARY KEY, at TIMESTAMPTZ NOT NULL DEFAULT now(), request_id INTEGER, who TEXT, category TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT '', mode TEXT NOT NULL DEFAULT 'link', sent_by TEXT, cost INTEGER NOT NULL DEFAULT 0)`);
  await q(`CREATE INDEX IF NOT EXISTS wa_log_at ON wa_log (at)`);
  ready = true;
}

export async function waSettings() {
  let s = {};
  try { s = JSON.parse((await getMeta(["wa_costs"])).wa_costs || "{}") || {}; } catch { s = {}; }
  const n = (v) => (Number.isFinite(Number(v)) && Number(v) >= 0 ? Math.round(Number(v) * 100) / 100 : 0);
  return { utility: n(s.utility), marketing: n(s.marketing), service: n(s.service), monthly_limit: Math.round(n(s.monthly_limit)), auto_on: false };
}
export async function saveWaSettings(input = {}) {
  const out = {};
  for (const k of ["utility", "marketing", "service", "monthly_limit"]) {
    const v = input[k] === "" || input[k] == null ? 0 : Number(String(input[k]).replace(/[^\d.]/g, ""));
    if (!(v >= 0 && v <= (k === "monthly_limit" ? 10_000_000 : 10_000))) throw bad(`${k === "monthly_limit" ? "Monthly limit" : CATEGORIES[k]}: a naira amount.`);
    out[k] = v;
  }
  await setMeta("wa_costs", JSON.stringify(out));
  return waSettings();
}
const monthStart = (d = new Date()) => { const l = new Date(d.getTime() + 3600e3); return new Date(Date.UTC(l.getUTCFullYear(), l.getUTCMonth(), 1) - 3600e3).toISOString(); };

/** Logs one message (opened as a wa.me link, or sent automatically in future). Numbers are kept masked. */
export async function logWa({ requestId = null, to = "", category = "service", kind = "", by = "", mode = "link" } = {}) {
  await schema();
  const cat = CATEGORIES[category] ? category : "service";
  const s = await waSettings();
  await q(`INSERT INTO wa_log (request_id, who, category, kind, mode, sent_by, cost) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [Number.isInteger(requestId) ? requestId : null, maskContact(to), cat, String(kind).slice(0, 60), mode === "auto" ? "auto" : "link", String(by).slice(0, 60), Math.round(s[cat] || 0)]);
}
/** This month: messages and estimated cost per category (what it would cost on the paid platform). */
export async function monthUsage(now = new Date()) {
  await schema();
  const rows = await q(`SELECT category, mode, count(*)::int AS n FROM wa_log WHERE at >= $1 GROUP BY category, mode`, [monthStart(now)]);
  const s = await waSettings();
  const by = Object.fromEntries(Object.keys(CATEGORIES).map((k) => [k, { messages: 0, auto: 0, estimate: 0 }]));
  for (const r of rows) { const x = by[r.category] || (by[r.category] = { messages: 0, auto: 0, estimate: 0 }); x.messages += r.n; if (r.mode === "auto") x.auto += r.n; }
  let estimate = 0;
  for (const [k, x] of Object.entries(by)) { x.estimate = Math.round(x.messages * (s[k] || 0)); estimate += x.estimate; }
  const autoSpent = Object.entries(by).reduce((t, [k, x]) => t + Math.round(x.auto * (s[k] || 0)), 0);
  return { month: monthStart(now).slice(0, 7), by, estimate, auto_spent: autoSpent, limit: s.monthly_limit };
}
/** Any automatic WhatsApp sending must ask this first: false when the monthly limit is reached or they opted out. */
export async function canAutoSend({ category = "utility", requestId = null } = {}, now = new Date()) {
  const s = await waSettings();
  if (requestId) {
    const [r] = await q(`SELECT desk, greetings_off FROM customer_requests WHERE id = $1`, [requestId]);
    if (r?.desk?.no_reminders && category !== "service") return { ok: false, why: "They asked us to stop reminders." };
    if (category === "marketing" && !(r?.desk?.consent?.marketing === true)) return { ok: false, why: "They haven't agreed to marketing messages." };
  }
  const u = await monthUsage(now);
  const next = s[category] || 0;
  if (s.monthly_limit > 0 && u.auto_spent + next > s.monthly_limit) return { ok: false, why: `Monthly WhatsApp limit reached (₦${s.monthly_limit.toLocaleString("en-NG")}).` };
  return { ok: true };
}
export async function recentLog(limit = 100) {
  await schema();
  return q(`SELECT id, at, request_id, who, category, kind, mode, sent_by, cost FROM wa_log ORDER BY at DESC LIMIT $1`, [Math.min(500, limit)]);
}
/** For the admin: is this number someone who said no to marketing? (so a marketing message can be held back) */
export async function marketingAllowed(to) {
  await ensureSchema();
  const d = String(to || "").replace(/\D/g, "").slice(-10);
  if (d.length < 10) return true;
  const rows = await q(`SELECT desk FROM customer_requests WHERE right(regexp_replace(contact, '\\D', '', 'g'), 10) = $1`, [d]);
  if (!rows.length) return true;
  return !rows.some((r) => r.desk?.consent && r.desk.consent.marketing !== true) || rows.some((r) => r.desk?.consent?.marketing === true);
}

// 🗄️ Lets a restore create these tables before putting rows back.
export const ensureTables = () => schema();
