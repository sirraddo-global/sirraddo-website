// 🧾 SIRRADDO Invoices (Phase 17): a self-serve quote and invoice maker for small businesses.
//  - A business signs up with phone + password and adds its letterhead (logo, lines), bank details and, optionally,
//    its OWN Paystack secret key (encrypted). Money from their customers goes straight to them, never through SIRRADDO.
//  - Quotes and invoices with lines (qty × price), discount and optional VAT, numbered per business per year.
//    The customer opens a private link: a quote can be accepted (it becomes an invoice); an invoice can be paid by
//    bank transfer or, if the business connected Paystack, online. Part payments, balances, receipts (COPY when
//    made again more than 10 minutes after the first).
//  - Plans: Free = 5 invoices a month (documents carry a small "Made with SIRRADDO Invoices" line);
//    Pro = ₦2,000 a month or ₦20,000 a year, paid to SIRRADDO through SIRRADDO's Paystack.
//  - Nothing is ever emailed to the businesses' own customers (company email is only for SIRRADDO's customers):
//    documents go out as links, on WhatsApp, or as PDF/print from the link.
// All money is kept in kobo (whole numbers).
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { q, ensureSchema } from "./store.mjs";
import { hashPass, passOk, passwordProblem } from "./staff.mjs";
import { sealKey, openKey } from "./shop.mjs";

export const FREE_INVOICES_PER_MONTH = 5;
export const PRO_PRICES = { month: 200000, year: 2000000 }; // kobo: ₦2,000 / ₦20,000
export const PRO_DAYS = { month: 31, year: 366 };
export const AGENT_RATE = 10; // % of a business's first Pro payment, to the agent who brought them
const SESSION_DAYS = 30;
const COPY_AFTER_MS = 10 * 60 * 1000;
const PS = "https://api.paystack.co";

export class InvError extends Error { constructor(msg, status = 400) { super(msg); this.status = status; } }
const bad = (m, s = 400) => { throw new InvError(m, s); };

// ---------- small helpers ----------
export const todayLagos = () => new Date(Date.now() + 3600e3).toISOString().slice(0, 10);
export const monthLagos = () => todayLagos().slice(0, 7);
export const normPhone = (v) => {
  let d = String(v ?? "").replace(/\D/g, "");
  if (d.startsWith("234")) d = "0" + d.slice(3);
  if (d.length === 10 && !d.startsWith("0")) d = "0" + d;
  return d;
};
const text = (v, max = 200) => String(v ?? "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim().slice(0, max);
const lines = (v, maxLines, maxLen) => String(v ?? "").replace(/\r/g, "").split("\n").map((l) => text(l, maxLen)).filter(Boolean).slice(0, maxLines).join("\n");
// "50,000" / "₦1,250.50" / 1250 → kobo. Empty → 0 when allowed.
export function toKobo(v, label = "Amount", { allowZero = true } = {}) {
  if (typeof v === "number" && Number.isFinite(v)) v = String(v);
  const s = String(v ?? "").replace(/[₦,\s]/g, "");
  if (s === "") { if (allowZero) return 0; bad(`${label} is missing`); }
  if (!/^\d{1,12}(\.\d{1,2})?$/.test(s)) bad(`${label} must be a number, like 50,000`);
  const [n, k = ""] = s.split(".");
  const kobo = Number(n) * 100 + Number((k + "00").slice(0, 2));
  if (!allowZero && kobo <= 0) bad(`${label} must be more than 0`);
  return kobo;
}
export const fmt = (k) => { const n = Math.round(Number(k) || 0); const s = (Math.abs(n) / 100).toLocaleString("en-NG", { minimumFractionDigits: n % 100 ? 2 : 0, maximumFractionDigits: 2 }); return (n < 0 ? "-" : "") + s; };
export const naira = (k) => "₦" + fmt(k);
// A date from the database as "YYYY-MM-DD" (the driver may give a Date at local midnight, or text).
const pad = (n) => String(n).padStart(2, "0");
export const ds = (v) => (v == null || v === "" ? null : v instanceof Date ? `${v.getFullYear()}-${pad(v.getMonth() + 1)}-${pad(v.getDate())}` : String(v).slice(0, 10));
const day = (v, label) => {
  const s = String(v ?? "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || isNaN(new Date(s + "T00:00:00Z"))) bad(`${label}: pick a date`);
  return s;
};
const token = () => randomBytes(18).toString("base64url");
const secret = () => process.env.INVOICES_SECRET || process.env.ADMIN_PASSWORD || process.env.CRON_SECRET || "";
const sign = (s) => createHmac("sha256", "sgl-invoices:" + secret()).update(s).digest("base64url");
const same = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

// ---------- tables ----------
let ready = false;
export async function schema() {
  if (ready) return;
  await ensureSchema();
  await q(`CREATE TABLE IF NOT EXISTS inv_businesses (
    id SERIAL PRIMARY KEY, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), phone TEXT NOT NULL UNIQUE, name TEXT NOT NULL, email TEXT,
    pass_hash TEXT NOT NULL, letterhead TEXT, footer TEXT, logo_url TEXT, bank JSONB NOT NULL DEFAULT '{}'::jsonb,
    ps_key TEXT, ps_end TEXT, ps_mode TEXT, terms TEXT, vat_pct NUMERIC NOT NULL DEFAULT 0,
    pro_until DATE, came_from TEXT, active BOOLEAN NOT NULL DEFAULT true, note TEXT, last_seen_at TIMESTAMPTZ, pass_changed_at TIMESTAMPTZ)`);
  await q(`CREATE TABLE IF NOT EXISTS inv_customers (
    id SERIAL PRIMARY KEY, business_id INTEGER NOT NULL REFERENCES inv_businesses(id) ON DELETE CASCADE, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    name TEXT NOT NULL, phone TEXT, email TEXT, address TEXT)`);
  await q(`CREATE INDEX IF NOT EXISTS inv_customers_b ON inv_customers (business_id)`);
  await q(`CREATE TABLE IF NOT EXISTS inv_docs (
    id SERIAL PRIMARY KEY, business_id INTEGER NOT NULL REFERENCES inv_businesses(id) ON DELETE CASCADE, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    kind TEXT NOT NULL, number TEXT NOT NULL, year INTEGER NOT NULL, seq INTEGER NOT NULL, customer_id INTEGER REFERENCES inv_customers(id) ON DELETE SET NULL,
    customer JSONB NOT NULL DEFAULT '{}'::jsonb, items JSONB NOT NULL DEFAULT '[]'::jsonb, discount BIGINT NOT NULL DEFAULT 0, vat_pct NUMERIC NOT NULL DEFAULT 0,
    subtotal BIGINT NOT NULL DEFAULT 0, vat BIGINT NOT NULL DEFAULT 0, total BIGINT NOT NULL DEFAULT 0, issued_on DATE NOT NULL, due_on DATE, notes TEXT,
    token TEXT NOT NULL UNIQUE, status TEXT NOT NULL DEFAULT 'open', accepted_at TIMESTAMPTZ, from_quote INTEGER, invoice_id INTEGER, voided_at TIMESTAMPTZ,
    sent_at TIMESTAMPTZ, viewed_at TIMESTAMPTZ, reminded_at TIMESTAMPTZ, updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE (business_id, kind, year, seq))`);
  await q(`CREATE INDEX IF NOT EXISTS inv_docs_b ON inv_docs (business_id, kind, created_at)`);
  await q(`CREATE TABLE IF NOT EXISTS inv_payments (
    id SERIAL PRIMARY KEY, business_id INTEGER NOT NULL REFERENCES inv_businesses(id) ON DELETE CASCADE, doc_id INTEGER NOT NULL REFERENCES inv_docs(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(), amount BIGINT NOT NULL, paid_on DATE NOT NULL, method TEXT NOT NULL DEFAULT 'transfer', reference TEXT,
    note TEXT, ps_ref TEXT UNIQUE, receipt_year INTEGER NOT NULL, receipt_seq INTEGER NOT NULL, first_issued_at TIMESTAMPTZ, deleted_at TIMESTAMPTZ,
    UNIQUE (business_id, receipt_year, receipt_seq))`);
  await q(`CREATE INDEX IF NOT EXISTS inv_payments_d ON inv_payments (doc_id)`);
  // Pro plan payments to SIRRADDO.
  await q(`CREATE TABLE IF NOT EXISTS inv_subs (
    id SERIAL PRIMARY KEY, business_id INTEGER NOT NULL REFERENCES inv_businesses(id) ON DELETE CASCADE, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    ref TEXT NOT NULL UNIQUE, period TEXT NOT NULL, amount BIGINT NOT NULL, paid_at TIMESTAMPTZ, until DATE, by_admin BOOLEAN NOT NULL DEFAULT false)`);
  // Owner emails: weekly summary (can be turned off) and "Pro ends soon".
  await q(`ALTER TABLE inv_businesses ADD COLUMN IF NOT EXISTS weekly_email BOOLEAN NOT NULL DEFAULT true`);
  await q(`ALTER TABLE inv_businesses ADD COLUMN IF NOT EXISTS weekly_sent_on DATE`);
  await q(`ALTER TABLE inv_businesses ADD COLUMN IF NOT EXISTS pro_warned_for DATE`);
  // "I've paid by transfer" messages from customers, for the business to confirm.
  await q(`CREATE TABLE IF NOT EXISTS inv_claims (
    id SERIAL PRIMARY KEY, doc_id INTEGER NOT NULL REFERENCES inv_docs(id) ON DELETE CASCADE, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    amount BIGINT NOT NULL, name TEXT, note TEXT, done_at TIMESTAMPTZ)`);
  ready = true;
}

// ---------- plans ----------
export const isPro = (b, today = todayLagos()) => Boolean(b?.pro_until && ds(b.pro_until) >= today);
export async function invoicesThisMonth(bid) {
  const [r] = await q(`SELECT count(*)::int AS n FROM inv_docs WHERE business_id = $1 AND kind = 'invoice' AND to_char(created_at AT TIME ZONE 'Africa/Lagos', 'YYYY-MM') = $2`, [bid, monthLagos()]);
  return r?.n || 0;
}
export async function planOf(b) {
  const used = await invoicesThisMonth(b.id);
  const pro = isPro(b);
  return { pro, until: b.pro_until ? ds(b.pro_until) : null, used, limit: pro ? null : FREE_INVOICES_PER_MONTH, left: pro ? null : Math.max(0, FREE_INVOICES_PER_MONTH - used), prices: PRO_PRICES };
}

// ---------- businesses and logins ----------
export const pubBusiness = (b) => b && {
  id: b.id, name: b.name, phone: b.phone, email: b.email || "", letterhead: b.letterhead || "", footer: b.footer || "", logo_url: b.logo_url || "",
  bank: b.bank || {}, paystack: { connected: Boolean(b.ps_key), end: b.ps_end || "", mode: b.ps_mode || null }, terms: b.terms || "", vat_pct: Number(b.vat_pct || 0),
  created_at: b.created_at, active: b.active, weekly_email: b.weekly_email !== false,
};
async function byId(id) { const [b] = await q(`SELECT * FROM inv_businesses WHERE id = $1`, [Number(id)]); return b || null; }

export function sessionToken(b, days = SESSION_DAYS) {
  const exp = Date.now() + days * 864e5;
  const body = `${b.id}.${exp}.${String(b.pass_hash).slice(-10)}`;
  return `iv1.${b.id}.${exp}.${sign(body)}`;
}
export async function fromToken(t) {
  await schema();
  const m = String(t || "").match(/^iv1\.(\d+)\.(\d+)\.([\w-]+)$/);
  if (!m || Number(m[2]) < Date.now()) return null;
  const b = await byId(m[1]);
  if (!b || !b.active) return null;
  if (!same(m[3], sign(`${b.id}.${m[2]}.${String(b.pass_hash).slice(-10)}`))) return null;
  return b;
}

export async function signUp({ name, phone, password, email, came_from }) {
  await schema();
  if (!(await serviceOn())) bad("New accounts aren't open right now. Please check back soon.", 503);
  const n = text(name, 80);
  if (n.length < 2) bad("Enter your business name");
  const p = normPhone(phone);
  if (!/^0\d{10}$/.test(p)) bad("Enter a Nigerian phone number, like 0803 123 4567");
  const pw = String(password || "");
  const problem = passwordProblem(pw);
  if (problem) bad(problem);
  const [taken] = await q(`SELECT id FROM inv_businesses WHERE phone = $1`, [p]);
  if (taken) bad("This phone number already has an account. Log in instead.", 409);
  const em = text(email, 120).toLowerCase();
  if (em && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) bad("That email doesn't look right");
  const [b] = await q(`INSERT INTO inv_businesses (name, phone, email, pass_hash, letterhead, came_from, pass_changed_at) VALUES ($1, $2, $3, $4, $5, $6, now()) RETURNING *`,
    [n, p, em || null, hashPass(pw), n, text(came_from, 80) || null]);
  return { token: sessionToken(b), business: pubBusiness(b) };
}

export async function logIn(phone, password) {
  await schema();
  const [b] = await q(`SELECT * FROM inv_businesses WHERE phone = $1`, [normPhone(phone)]);
  if (!b || !passOk(String(password || ""), b.pass_hash)) bad("Wrong phone number or password", 401);
  if (!b.active) bad("This account is paused. Please contact SIRRADDO on WhatsApp.", 403);
  await q(`UPDATE inv_businesses SET last_seen_at = now() WHERE id = $1`, [b.id]);
  return { token: sessionToken(b), business: pubBusiness(b) };
}

export async function changePassword(b, current, next) {
  if (!passOk(String(current || ""), b.pass_hash)) bad("Your current password is wrong", 401);
  const problem = passwordProblem(String(next || ""));
  if (problem) bad(problem);
  const [row] = await q(`UPDATE inv_businesses SET pass_hash = $1, pass_changed_at = now() WHERE id = $2 RETURNING *`, [hashPass(String(next)), b.id]);
  return { token: sessionToken(row) }; // other phones are signed out
}

export async function saveProfile(b, input) {
  const name = text(input.name ?? b.name, 80);
  if (name.length < 2) bad("Enter your business name");
  const em = text(input.email ?? b.email ?? "", 120).toLowerCase();
  if (em && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) bad("That email doesn't look right");
  const bank = input.bank && typeof input.bank === "object" ? input.bank : b.bank || {};
  const acct = String(bank.number ?? "").replace(/\D/g, "");
  if (acct && acct.length !== 10) bad("Account number must be 10 digits");
  const cleanBank = { bank: text(bank.bank, 60), number: acct, name: text(bank.name, 80) };
  const vat = Number(input.vat_pct ?? b.vat_pct ?? 0);
  if (!(vat >= 0 && vat <= 25)) bad("VAT must be between 0 and 25%");
  const weekly = input.weekly_email === undefined ? b.weekly_email !== false : Boolean(input.weekly_email);
  const [row] = await q(`UPDATE inv_businesses SET name = $1, email = $2, letterhead = $3, footer = $4, bank = $5, terms = $6, vat_pct = $7, weekly_email = $9 WHERE id = $8 RETURNING *`,
    [name, em || null, lines(input.letterhead ?? b.letterhead, 5, 70), lines(input.footer ?? b.footer, 2, 100), JSON.stringify(cleanBank), lines(input.terms ?? b.terms, 8, 200), vat, b.id, weekly]);
  return { business: pubBusiness(row) };
}

export async function setLogo(b, url) {
  const [row] = await q(`UPDATE inv_businesses SET logo_url = $1 WHERE id = $2 RETURNING *`, [url ? String(url).slice(0, 500) : null, b.id]);
  return { business: pubBusiness(row) };
}

// Their own Paystack secret key: checked with Paystack, kept encrypted, never shown again (only the last 4).
export async function connectPaystack(b, key) {
  const k = String(key || "").trim();
  if (!k) { const [row] = await q(`UPDATE inv_businesses SET ps_key = NULL, ps_end = NULL, ps_mode = NULL WHERE id = $1 RETURNING *`, [b.id]); return { business: pubBusiness(row) }; }
  if (!/^sk_(live|test)_[A-Za-z0-9]{20,}$/.test(k)) bad("That isn't a Paystack secret key. It starts with sk_live_ (or sk_test_ for testing)");
  try { await ps(k, "/transaction?perPage=1"); } catch { bad("Paystack didn't accept that key. Copy it again from Paystack → Settings → API Keys"); }
  const [row] = await q(`UPDATE inv_businesses SET ps_key = $1, ps_end = $2, ps_mode = $3 WHERE id = $4 RETURNING *`, [sealKey(k), k.slice(-4), k.startsWith("sk_live_") ? "live" : "test", b.id]);
  return { business: pubBusiness(row) };
}

async function ps(key, path, body) {
  const res = await fetch(PS + path, { method: body ? "POST" : "GET", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.status === false) throw new InvError(j.message || `Paystack ${res.status}`, 502);
  return j.data;
}

// ---------- customers ----------
export async function listCustomers(b) {
  return q(`SELECT c.*, COALESCE((SELECT count(*) FROM inv_docs d WHERE d.customer_id = c.id), 0)::int AS docs FROM inv_customers c WHERE c.business_id = $1 ORDER BY lower(c.name)`, [b.id]);
}
function cleanCustomer(c) {
  const name = text(c?.name, 80);
  if (!name) bad("Enter the customer's name");
  const em = text(c?.email, 120).toLowerCase();
  if (em && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) bad("The customer's email doesn't look right");
  return { name, phone: text(c?.phone, 30), email: em, address: lines(c?.address, 3, 100) };
}
export async function saveCustomer(b, c) {
  const x = cleanCustomer(c);
  if (c.id) {
    const [row] = await q(`UPDATE inv_customers SET name = $1, phone = $2, email = $3, address = $4 WHERE id = $5 AND business_id = $6 RETURNING *`, [x.name, x.phone, x.email, x.address, Number(c.id), b.id]);
    if (!row) bad("Customer not found", 404);
    return row;
  }
  const [row] = await q(`INSERT INTO inv_customers (business_id, name, phone, email, address) VALUES ($1, $2, $3, $4, $5) RETURNING *`, [b.id, x.name, x.phone, x.email, x.address]);
  return row;
}
export async function deleteCustomer(b, id) {
  await q(`DELETE FROM inv_customers WHERE id = $1 AND business_id = $2`, [Number(id), b.id]);
  return { ok: true };
}

// ---------- documents ----------
const PREFIX = { quote: "QUO", invoice: "INV" };
export function totals(items, discount, vatPct) {
  const subtotal = items.reduce((s, i) => s + Math.round(i.qty * i.price), 0);
  const after = Math.max(0, subtotal - discount);
  const vat = Math.round((after * Number(vatPct || 0)) / 100);
  return { subtotal, vat, total: after + vat };
}
function cleanItems(list) {
  const items = (Array.isArray(list) ? list : []).slice(0, 60).map((i, n) => {
    const desc = text(i?.desc, 200);
    const qty = Number(String(i?.qty ?? 1).replace(/,/g, ""));
    if (!desc && !i?.price) return null;
    if (!desc) bad(`Line ${n + 1}: say what it is`);
    if (!(qty > 0 && qty <= 1e6)) bad(`Line ${n + 1}: quantity must be more than 0`);
    return { desc, qty: Math.round(qty * 100) / 100, price: toKobo(i.price, `Line ${n + 1} price`) };
  }).filter(Boolean);
  if (!items.length) bad("Add at least one line");
  return items;
}
async function nextSeq(bid, kind, year) {
  const [r] = await q(`SELECT COALESCE(max(seq), 0)::int + 1 AS n FROM inv_docs WHERE business_id = $1 AND kind = $2 AND year = $3`, [bid, kind, year]);
  return r.n;
}
async function customerFor(b, input) {
  if (input.customer_id) {
    const [c] = await q(`SELECT * FROM inv_customers WHERE id = $1 AND business_id = $2`, [Number(input.customer_id), b.id]);
    if (!c) bad("Customer not found", 404);
    return { id: c.id, snap: { name: c.name, phone: c.phone || "", email: c.email || "", address: c.address || "" } };
  }
  const c = await saveCustomer(b, input.customer || {});
  return { id: c.id, snap: { name: c.name, phone: c.phone || "", email: c.email || "", address: c.address || "" } };
}

// Create or change a quote/invoice. A paid (or part-paid) invoice can't be changed, only voided and redone.
export async function saveDoc(b, input) {
  const kind = input.kind === "quote" ? "quote" : input.kind === "invoice" ? "invoice" : bad("Choose quote or invoice");
  const items = cleanItems(input.items);
  const discount = toKobo(input.discount, "Discount");
  const vatPct = input.vat_pct === undefined || input.vat_pct === "" ? Number(b.vat_pct || 0) : Number(input.vat_pct);
  if (!(vatPct >= 0 && vatPct <= 25)) bad("VAT must be between 0 and 25%");
  const t = totals(items, discount, vatPct);
  if (t.total <= 0) bad("The total must be more than ₦0");
  const issued = input.issued_on ? day(input.issued_on, "Date") : todayLagos();
  const due = input.due_on ? day(input.due_on, kind === "quote" ? "Valid until" : "Due date") : null;
  const notes = lines(input.notes, 10, 300);
  const cust = await customerFor(b, input);
  if (input.id) {
    const d = await docOf(b, input.id);
    if (d.voided_at) bad("This one was cancelled");
    if (d.kind === "invoice" && (await paidOn(d.id)) > 0) bad("This invoice already has payments. Cancel it and make a new one if it must change.");
    if (d.kind === "quote" && d.accepted_at) bad("This quote was accepted. Change the invoice made from it instead.");
    await q(`UPDATE inv_docs SET customer_id = $1, customer = $2, items = $3, discount = $4, vat_pct = $5, subtotal = $6, vat = $7, total = $8, issued_on = $9, due_on = $10, notes = $11, updated_at = now() WHERE id = $12`,
      [cust.id, JSON.stringify(cust.snap), JSON.stringify(items), discount, vatPct, t.subtotal, t.vat, t.total, issued, due, notes, d.id]);
    return docView(b, await docOf(b, d.id));
  }
  if (kind === "invoice" && !isPro(b) && (await invoicesThisMonth(b.id)) >= FREE_INVOICES_PER_MONTH) {
    bad(`The free plan has ${FREE_INVOICES_PER_MONTH} invoices a month and you've used them. Go Pro (₦2,000 a month) for unlimited invoices.`, 402);
  }
  return insertDoc(b, kind, { customer_id: cust.id, customer: cust.snap, items, discount, vat_pct: vatPct, ...t, issued_on: issued, due_on: due, notes });
}
async function insertDoc(b, kind, d, extra = {}) {
  const year = Number(String(d.issued_on).slice(0, 4));
  for (let attempt = 0; attempt < 3; attempt++) {
    const seq = await nextSeq(b.id, kind, year);
    const number = `${PREFIX[kind]}-${year}-${String(seq).padStart(4, "0")}`;
    try {
      const [row] = await q(`INSERT INTO inv_docs (business_id, kind, number, year, seq, customer_id, customer, items, discount, vat_pct, subtotal, vat, total, issued_on, due_on, notes, token, from_quote)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) RETURNING *`,
        [b.id, kind, number, year, seq, d.customer_id, JSON.stringify(d.customer), JSON.stringify(d.items), d.discount, d.vat_pct, d.subtotal, d.vat, d.total, d.issued_on, d.due_on, d.notes, token(), extra.from_quote || null]);
      return docView(b, row);
    } catch (e) {
      if (!/unique|duplicate/i.test(String(e.message))) throw e;
    }
  }
  bad("Please try again", 409);
}
export async function docOf(b, id) {
  const [d] = await q(`SELECT * FROM inv_docs WHERE id = $1 AND business_id = $2`, [Number(id), b.id]);
  if (!d) bad("Not found", 404);
  return d;
}
async function paidOn(docId) {
  const [r] = await q(`SELECT COALESCE(sum(amount), 0)::bigint AS s FROM inv_payments WHERE doc_id = $1 AND deleted_at IS NULL`, [docId]);
  return Number(r.s);
}
const receiptNo = (p) => `RCT-${p.receipt_year}-${String(p.receipt_seq).padStart(4, "0")}`;
export function stateOf(d, paid, today = todayLagos()) {
  if (d.voided_at) return "cancelled";
  if (d.kind === "quote") return d.accepted_at ? "accepted" : d.due_on && ds(d.due_on) < today ? "expired" : "open";
  if (paid >= Number(d.total)) return "paid";
  if (d.due_on && ds(d.due_on) < today) return "overdue";
  return paid > 0 ? "part" : "unpaid";
}
export async function docView(b, d) {
  const pays = d.kind === "invoice" ? await q(`SELECT * FROM inv_payments WHERE doc_id = $1 AND deleted_at IS NULL ORDER BY paid_on, id`, [d.id]) : [];
  const paid = pays.reduce((s, p) => s + Number(p.amount), 0);
  const [claim] = d.kind === "invoice" ? await q(`SELECT * FROM inv_claims WHERE doc_id = $1 AND done_at IS NULL ORDER BY id DESC LIMIT 1`, [d.id]) : [];
  return {
    id: d.id, kind: d.kind, number: d.number, customer_id: d.customer_id, customer: d.customer, items: d.items, discount: Number(d.discount), vat_pct: Number(d.vat_pct),
    subtotal: Number(d.subtotal), vat: Number(d.vat), total: Number(d.total), issued_on: ds(d.issued_on), due_on: ds(d.due_on),
    notes: d.notes || "", token: d.token, state: stateOf(d, paid), paid, balance: Math.max(0, Number(d.total) - paid), accepted_at: d.accepted_at, from_quote: d.from_quote,
    invoice_id: d.invoice_id, voided_at: d.voided_at, sent_at: d.sent_at, viewed_at: d.viewed_at, created_at: d.created_at,
    payments: pays.map((p) => ({ id: p.id, amount: Number(p.amount), paid_on: ds(p.paid_on), method: p.method, reference: p.reference || "", note: p.note || "", receipt: receiptNo(p), online: Boolean(p.ps_ref) })),
    claim: claim ? { id: claim.id, amount: Number(claim.amount), name: claim.name || "", note: claim.note || "", at: claim.created_at } : null,
  };
}

export async function listDocs(b, { kind = "", state = "", search = "" } = {}) {
  const rows = await q(`SELECT d.*, COALESCE((SELECT sum(amount) FROM inv_payments p WHERE p.doc_id = d.id AND p.deleted_at IS NULL), 0)::bigint AS paid
    FROM inv_docs d WHERE d.business_id = $1 ${kind ? "AND d.kind = $2" : ""} ORDER BY d.created_at DESC LIMIT 500`, kind ? [b.id, kind] : [b.id]);
  const s = text(search, 60).toLowerCase();
  return rows
    .map((d) => ({ id: d.id, kind: d.kind, number: d.number, customer: d.customer?.name || "", total: Number(d.total), paid: Number(d.paid), balance: Math.max(0, Number(d.total) - Number(d.paid)),
      state: stateOf(d, Number(d.paid)), issued_on: ds(d.issued_on), due_on: ds(d.due_on) }))
    .filter((d) => (!state || d.state === state) && (!s || d.customer.toLowerCase().includes(s) || d.number.toLowerCase().includes(s)));
}

export async function voidDoc(b, id) {
  const d = await docOf(b, id);
  if (d.kind === "invoice" && (await paidOn(d.id)) > 0) bad("Remove its payments first, or keep it: money was received on it");
  await q(`UPDATE inv_docs SET voided_at = now(), updated_at = now() WHERE id = $1`, [d.id]);
  return docView(b, await docOf(b, d.id));
}
export async function markSent(b, id) {
  await q(`UPDATE inv_docs SET sent_at = COALESCE(sent_at, now()) WHERE id = $1 AND business_id = $2`, [Number(id), b.id]);
  return { ok: true };
}

// A quote becomes an invoice (by the business, or by the customer tapping Accept). Accepting never fails on the
// free plan's limit: the customer said yes, so the invoice is made.
export async function quoteToInvoice(b, quoteId, { byCustomer = false } = {}) {
  const qd = await docOf(b, quoteId);
  if (qd.kind !== "quote") bad("That isn't a quote");
  if (qd.voided_at) bad("This quote was cancelled");
  if (qd.invoice_id) return docView(b, await docOf(b, qd.invoice_id));
  if (!byCustomer && !isPro(b) && (await invoicesThisMonth(b.id)) >= FREE_INVOICES_PER_MONTH) bad(`The free plan has ${FREE_INVOICES_PER_MONTH} invoices a month and you've used them. Go Pro for unlimited invoices.`, 402);
  const inv = await insertDoc(b, "invoice", { customer_id: qd.customer_id, customer: qd.customer, items: qd.items, discount: Number(qd.discount), vat_pct: Number(qd.vat_pct), subtotal: Number(qd.subtotal), vat: Number(qd.vat), total: Number(qd.total), issued_on: todayLagos(), due_on: null, notes: qd.notes }, { from_quote: qd.id });
  await q(`UPDATE inv_docs SET accepted_at = COALESCE(accepted_at, now()), invoice_id = $1, updated_at = now() WHERE id = $2`, [inv.id, qd.id]);
  return inv;
}

// ---------- payments and receipts ----------
async function nextReceipt(bid, year) {
  const [r] = await q(`SELECT COALESCE(max(receipt_seq), 0)::int + 1 AS n FROM inv_payments WHERE business_id = $1 AND receipt_year = $2`, [bid, year]);
  return r.n;
}
export async function addPayment(b, docId, input, { psRef = null } = {}) {
  const d = await docOf(b, docId);
  if (d.kind !== "invoice") bad("Payments go on invoices");
  if (d.voided_at) bad("This invoice was cancelled");
  const amount = toKobo(input.amount, "Amount", { allowZero: false });
  const paid = await paidOn(d.id);
  if (!psRef && paid + amount > Number(d.total)) bad(`That's more than the balance (${naira(Number(d.total) - paid)})`);
  const on = input.paid_on ? day(input.paid_on, "Date paid") : todayLagos();
  const method = ["transfer", "cash", "pos", "online", "other"].includes(input.method) ? input.method : "transfer";
  const year = Number(on.slice(0, 4));
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const [p] = await q(`INSERT INTO inv_payments (business_id, doc_id, amount, paid_on, method, reference, note, ps_ref, receipt_year, receipt_seq) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
        [b.id, d.id, amount, on, method, text(input.reference, 80), text(input.note, 200), psRef, year, await nextReceipt(b.id, year)]);
      if (input.claim_id) await q(`UPDATE inv_claims SET done_at = now() WHERE id = $1 AND doc_id = $2`, [Number(input.claim_id), d.id]);
      return { payment_id: p.id, doc: await docView(b, d) };
    } catch (e) {
      if (/inv_payments_ps_ref|ps_ref/i.test(String(e.message))) return { payment_id: null, doc: await docView(b, d), again: true };
      if (!/unique|duplicate/i.test(String(e.message))) throw e;
    }
  }
  bad("Please try again", 409);
}
export async function deletePayment(b, paymentId) {
  const [p] = await q(`UPDATE inv_payments SET deleted_at = now() WHERE id = $1 AND business_id = $2 AND deleted_at IS NULL RETURNING *`, [Number(paymentId), b.id]);
  if (!p) bad("Not found", 404);
  return docView(b, await docOf(b, p.doc_id));
}
export async function dismissClaim(b, claimId) {
  await q(`UPDATE inv_claims SET done_at = now() WHERE id = $1 AND doc_id IN (SELECT id FROM inv_docs WHERE business_id = $2)`, [Number(claimId), b.id]);
  return { ok: true };
}

// The first receipt for a payment is the original; one made more than 10 minutes later is a COPY.
export async function receiptIssued(paymentId) {
  const [p] = await q(`UPDATE inv_payments SET first_issued_at = COALESCE(first_issued_at, now()) WHERE id = $1 RETURNING first_issued_at`, [Number(paymentId)]);
  return Boolean(p && Date.now() - new Date(p.first_issued_at).getTime() > COPY_AFTER_MS);
}

// ---------- the money picture: who owes me ----------
export async function summary(b) {
  const rows = await listDocs(b, { kind: "invoice" });
  const live = rows.filter((d) => d.state !== "cancelled");
  const owing = live.filter((d) => d.balance > 0).sort((x, y) => (x.due_on || "9") < (y.due_on || "9") ? -1 : 1);
  const m = monthLagos();
  const [r] = await q(`SELECT COALESCE(sum(amount), 0)::bigint AS s FROM inv_payments WHERE business_id = $1 AND deleted_at IS NULL AND to_char(paid_on, 'YYYY-MM') = $2`, [b.id, m]);
  const quotes = (await listDocs(b, { kind: "quote" })).filter((d) => d.state === "open").length;
  const claims = await q(`SELECT c.id, c.amount, c.name, c.created_at, d.id AS doc_id, d.number, d.customer->>'name' AS customer FROM inv_claims c JOIN inv_docs d ON d.id = c.doc_id WHERE d.business_id = $1 AND c.done_at IS NULL ORDER BY c.id DESC`, [b.id]);
  return {
    owed: owing.reduce((s, d) => s + d.balance, 0), overdue: owing.filter((d) => d.state === "overdue").reduce((s, d) => s + d.balance, 0),
    owing: owing.slice(0, 50), receivedThisMonth: Number(r.s), openQuotes: quotes,
    claims: claims.map((c) => ({ id: c.id, amount: Number(c.amount), name: c.name || "", at: c.created_at, doc_id: c.doc_id, number: c.number, customer: c.customer })),
  };
}

// ---------- the customer's side (private link) ----------
export async function byToken(t) {
  await schema();
  if (!/^[\w-]{20,40}$/.test(String(t || ""))) return null;
  const [d] = await q(`SELECT * FROM inv_docs WHERE token = $1`, [String(t)]);
  if (!d) return null;
  const b = await byId(d.business_id);
  if (!b || !b.active) return null;
  return { b, d };
}
export async function customerViewed(d) {
  if (!d.viewed_at) await q(`UPDATE inv_docs SET viewed_at = now() WHERE id = $1`, [d.id]);
}
export async function customerAccept(t) {
  const x = await byToken(t);
  if (!x) bad("This link is not valid", 404);
  if (x.d.kind !== "quote") bad("Only quotes can be accepted");
  const st = stateOf(x.d, 0);
  if (st === "cancelled") bad("This quote was cancelled");
  if (st === "expired") bad("This quote has expired. Please ask for a new one.");
  return quoteToInvoice(x.b, x.d.id, { byCustomer: true });
}
export async function customerClaim(t, { amount, name, note }) {
  const x = await byToken(t);
  if (!x || x.d.kind !== "invoice" || x.d.voided_at) bad("This link is not valid", 404);
  const v = await docView(x.b, x.d);
  if (v.balance <= 0) bad("This invoice is already paid");
  const k = toKobo(amount, "Amount", { allowZero: false });
  if (k > v.balance) bad(`That's more than the balance (${naira(v.balance)})`);
  const [open] = await q(`SELECT count(*)::int AS n FROM inv_claims WHERE doc_id = $1 AND done_at IS NULL`, [x.d.id]);
  if (open.n >= 3) bad("The business hasn't confirmed your earlier message yet. Please contact them.");
  await q(`INSERT INTO inv_claims (doc_id, amount, name, note) VALUES ($1, $2, $3, $4)`, [x.d.id, k, text(name, 80), text(note, 200)]);
  return { ok: true };
}
// Online payment straight to the business's own Paystack.
export async function customerPayStart(t, { email, amount }, siteUrl) {
  const x = await byToken(t);
  if (!x || x.d.kind !== "invoice" || x.d.voided_at) bad("This link is not valid", 404);
  if (!x.b.ps_key) bad("This business takes bank transfer only");
  const v = await docView(x.b, x.d);
  if (v.balance <= 0) bad("This invoice is already paid");
  const k = amount ? toKobo(amount, "Amount", { allowZero: false }) : v.balance;
  if (k > v.balance) bad(`That's more than the balance (${naira(v.balance)})`);
  const em = text(email, 120).toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) bad("Enter your email for the Paystack receipt");
  const ref = `SGI${x.d.id}-${randomBytes(6).toString("hex")}`;
  const data = await ps(openKey(x.b.ps_key), "/transaction/initialize", {
    email: em, amount: k, currency: "NGN", reference: ref, callback_url: `${siteUrl}/i/${x.d.token}?ref=${ref}`,
    metadata: { sgl_invoice: x.d.id, custom_fields: [{ display_name: "Invoice", variable_name: "invoice", value: x.d.number }] },
  });
  return { url: data.authorization_url };
}
export async function customerPayCheck(t, ref) {
  const x = await byToken(t);
  if (!x || !x.b.ps_key) return { ok: false };
  if (!new RegExp(`^SGI${x.d.id}-[0-9a-f]{12}$`).test(String(ref || ""))) return { ok: false };
  let tx;
  try { tx = await ps(openKey(x.b.ps_key), `/transaction/verify/${encodeURIComponent(ref)}`); } catch { return { ok: false }; }
  if (tx?.status !== "success" || tx.currency !== "NGN") return { ok: false };
  const r = await addPayment(x.b, x.d.id, { amount: String(Number(tx.amount) / 100), paid_on: new Date(new Date(tx.paid_at || Date.now()).getTime() + 3600e3).toISOString().slice(0, 10), method: "online", reference: ref }, { psRef: ref });
  return { ok: true, payment_id: r.payment_id };
}

// ---------- Pro plan (paid to SIRRADDO) ----------
export async function startPro(b, period, email, siteUrl) {
  if (!PRO_PRICES[period]) bad("Choose monthly or yearly");
  if (!/^sk_(live|test)_/.test(process.env.PAYSTACK_SECRET_KEY || "")) bad("Online payment isn't available right now. Please pay on WhatsApp.", 503);
  const em = text(email || b.email, 120).toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) bad("Enter your email for the Paystack receipt");
  const ref = `SGLINV${b.id}-${period.slice(0, 1).toUpperCase()}-${randomBytes(5).toString("hex")}`;
  await q(`INSERT INTO inv_subs (business_id, ref, period, amount) VALUES ($1, $2, $3, $4)`, [b.id, ref, period, PRO_PRICES[period]]);
  const data = await ps(process.env.PAYSTACK_SECRET_KEY, "/transaction/initialize", {
    email: em, amount: PRO_PRICES[period], currency: "NGN", reference: ref, callback_url: `${siteUrl}/invoices-app?pro=${ref}`,
    metadata: { sgl_invoices_pro: b.id, period, custom_fields: [{ display_name: "For", variable_name: "for", value: `SIRRADDO Invoices Pro (${period === "year" ? "1 year" : "1 month"})` }] },
  });
  return { url: data.authorization_url };
}
// Adds the paid time (from today, or from the end of the time already paid) and pays the agent on the first payment.
export async function finishPro(ref, { byAdmin = false } = {}) {
  await schema();
  const [s] = await q(`SELECT * FROM inv_subs WHERE ref = $1`, [String(ref || "")]);
  if (!s) bad("Payment not found", 404);
  if (s.paid_at) return { ok: true, until: ds(s.until), already: true };
  if (!byAdmin) {
    let tx;
    try { tx = await ps(process.env.PAYSTACK_SECRET_KEY, `/transaction/verify/${encodeURIComponent(s.ref)}`); } catch { bad("We couldn't confirm the payment yet. Try again in a minute.", 409); }
    if (tx?.status !== "success" || Number(tx.amount) < Number(s.amount)) bad("The payment isn't complete yet", 409);
  }
  const b = await byId(s.business_id);
  const from = isPro(b) ? ds(b.pro_until) : todayLagos();
  const until = new Date(new Date(from + "T00:00:00Z").getTime() + PRO_DAYS[s.period] * 864e5).toISOString().slice(0, 10);
  const [first] = await q(`SELECT count(*)::int AS n FROM inv_subs WHERE business_id = $1 AND paid_at IS NOT NULL`, [b.id]);
  const [done] = await q(`UPDATE inv_subs SET paid_at = now(), until = $1, by_admin = $2 WHERE id = $3 AND paid_at IS NULL RETURNING id`, [until, byAdmin, s.id]);
  if (!done) return { ok: true, already: true };
  await q(`UPDATE inv_businesses SET pro_until = $1 WHERE id = $2`, [until, b.id]);
  if (first.n === 0 && /^agent:/.test(b.came_from || "")) await agentReward(b, Number(s.amount)).catch((e) => console.error("invoices agent reward", e.message));
  return { ok: true, until };
}
async function agentReward(b, amountKobo) {
  const code = b.came_from.slice(6);
  const [a] = await q(`SELECT id, phone FROM agents WHERE lower(code) = lower($1) AND status = 'active'`, [code]).catch(() => []);
  if (!a || normPhone(a.phone) === b.phone) return; // their own business never counts
  const naira = Math.trunc((amountKobo / 100) * AGENT_RATE / 100);
  if (naira > 0) await q(`INSERT INTO agent_bonuses (agent_id, amount, note) VALUES ($1, $2, $3)`, [a.id, naira, `SIRRADDO Invoices: ${AGENT_RATE}% of ${b.name}'s first Pro payment`]);
}

// ---------- admin ----------
// The service switch (Admin → Marketing → Invoices app). Off: the /invoices page says it's not open and new sign-ups
// are refused; businesses that already have an account keep working, so their customers' links never break.
export async function serviceOn() {
  const { getMeta } = await import("./store.mjs");
  return (await getMeta(["invoices_off"]).catch(() => ({}))).invoices_off !== "1";
}
export async function setServiceOn(on) {
  const { setMeta } = await import("./store.mjs");
  await setMeta("invoices_off", on ? "0" : "1");
  return { on: Boolean(on) };
}
export async function adminList() {
  await schema();
  const rows = await q(`SELECT b.*, (SELECT count(*) FROM inv_docs d WHERE d.business_id = b.id AND d.kind = 'invoice')::int AS invoices,
      (SELECT count(*) FROM inv_docs d WHERE d.business_id = b.id AND d.kind = 'quote')::int AS quotes,
      (SELECT COALESCE(sum(amount), 0) FROM inv_subs s WHERE s.business_id = b.id AND s.paid_at IS NOT NULL)::bigint AS paid_us
    FROM inv_businesses b ORDER BY b.created_at DESC`);
  const today = todayLagos();
  return {
    businesses: rows.map((b) => ({ id: b.id, name: b.name, phone: b.phone, email: b.email || "", created_at: b.created_at, last_seen_at: b.last_seen_at, active: b.active, pro: isPro(b, today),
      pro_until: b.pro_until ? ds(b.pro_until) : null, invoices: b.invoices, quotes: b.quotes, paid_us: Number(b.paid_us), came_from: b.came_from || "", paystack: Boolean(b.ps_key), note: b.note || "" })),
    totals: { businesses: rows.length, pro: rows.filter((b) => isPro(b, today)).length, income: rows.reduce((s, b) => s + Number(b.paid_us), 0) },
  };
}
export async function adminUpdate(id, { active, note, give_days }) {
  await schema();
  const b = await byId(id);
  if (!b) bad("Not found", 404);
  if (active !== undefined) await q(`UPDATE inv_businesses SET active = $1 WHERE id = $2`, [Boolean(active), b.id]);
  if (note !== undefined) await q(`UPDATE inv_businesses SET note = $1 WHERE id = $2`, [text(note, 300), b.id]);
  if (give_days) {
    const days = Math.max(1, Math.min(400, Number(give_days) || 0));
    const from = isPro(b) ? ds(b.pro_until) : todayLagos();
    const until = new Date(new Date(from + "T00:00:00Z").getTime() + days * 864e5).toISOString().slice(0, 10);
    await q(`UPDATE inv_businesses SET pro_until = $1 WHERE id = $2`, [until, b.id]);
  }
  return (await adminList()).businesses.find((x) => x.id === b.id);
}
// A temporary password for a business that forgot theirs (sent to them on WhatsApp by SIRRADDO).
export async function adminResetPassword(id) {
  await schema();
  const pw = "inv-" + randomBytes(6).toString("base64url").replace(/[-_]/g, "x");
  const [row] = await q(`UPDATE inv_businesses SET pass_hash = $1, pass_changed_at = now() WHERE id = $2 RETURNING id, phone, name`, [hashPass(pw), Number(id)]);
  if (!row) bad("Not found", 404);
  return { password: pw, phone: row.phone, name: row.name };
}

// ---------- emails to business owners (SIRRADDO's own customers; never to their customers) ----------
const nairaK = (k) => "₦" + (Number(k) / 100).toLocaleString("en-NG", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const escH = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
function ownerMail(title, body, site) {
  return `<div style="font-family:Arial,Helvetica,sans-serif;color:#1B2433;font-size:14px;line-height:1.5;max-width:560px">
    <h2 style="margin:0 0 8px;color:#13254F">${title}</h2>${body}
    <p style="margin:18px 0"><a href="${site}/invoices-app" style="background:#13254F;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;display:inline-block">Open SIRRADDO Invoices</a></p>
    <p style="color:#6B7280;font-size:12px">SIRRADDO Invoices by SIRRADDO GLOBAL LIMITED. You get this because you have an account. Turn the weekly email off in the app: Settings → Weekly email.</p></div>`;
}

// Runs from the daily job. Monday: weekly summary to owners with an email and something to report.
// Every day: a heads-up 3 days before Pro ends. At most `max` emails a run.
export async function ownerEmails(now = new Date(), { send, site, max = 60 } = {}) {
  await schema();
  const today = new Date(now.getTime() + 3600e3).toISOString().slice(0, 10);
  const out = { weekly: 0, proEnding: 0 };
  if (!send) return out;
  let left = max;
  const inThree = new Date(Date.parse(today + "T12:00:00Z") + 3 * 864e5).toISOString().slice(0, 10);
  const ending = await q(`SELECT * FROM inv_businesses WHERE active AND email IS NOT NULL AND pro_until = $1 AND (pro_warned_for IS NULL OR pro_warned_for <> $1) ORDER BY id LIMIT $2`, [inThree, left]);
  for (const b of ending) {
    try {
      await send(b.email, "Your SIRRADDO Invoices Pro ends in 3 days", ownerMail("Pro ends in 3 days",
        `<p>Hi ${escH(b.name)}, your Pro plan ends on <b>${inThree}</b>. After that you're back on the free plan (${FREE_INVOICES_PER_MONTH} invoices a month, with the "Made with" line).</p><p>To keep unlimited invoices, open the app and tap <b>Go Pro</b>: ${nairaK(PRO_PRICES.month)} a month or ${nairaK(PRO_PRICES.year)} a year. The new time adds on from your current end date.</p>`, site));
      await q(`UPDATE inv_businesses SET pro_warned_for = $1 WHERE id = $2`, [inThree, b.id]);
      out.proEnding++; left--;
    } catch (e) { console.error("invoices pro-ending email failed", b.id, e.message); }
  }
  const monday = new Date(today + "T12:00:00Z").getUTCDay() === 1;
  if (!monday || left <= 0) return out;
  const rows = await q(`SELECT * FROM inv_businesses WHERE active AND weekly_email AND email IS NOT NULL AND (weekly_sent_on IS NULL OR weekly_sent_on < $1) ORDER BY id LIMIT $2`, [today, left * 3]);
  const weekAgo = new Date(Date.parse(today + "T12:00:00Z") - 7 * 864e5).toISOString().slice(0, 10);
  for (const b of rows) {
    if (left <= 0) break;
    try {
      const s = await summary(b);
      const [w] = await q(`SELECT COALESCE(sum(amount), 0)::bigint AS s, count(*)::int AS n FROM inv_payments WHERE business_id = $1 AND deleted_at IS NULL AND paid_on > $2 AND paid_on <= $3`, [b.id, weekAgo, today]);
      const got = Number(w.s);
      await q(`UPDATE inv_businesses SET weekly_sent_on = $1 WHERE id = $2`, [today, b.id]);
      if (!s.owed && !got && !s.claims.length && !s.openQuotes) continue; // nothing to say
      const top = s.owing.slice(0, 8).map((d) => `<li>${escH(d.customer || "Customer")} · ${escH(d.number)} · <b>${nairaK(d.balance)}</b>${d.state === "overdue" ? ' <span style="color:#B42318">overdue</span>' : d.due_on ? ` · due ${escH(ds(d.due_on))}` : ""}</li>`).join("");
      const body = `<p>Hi ${escH(b.name)}, here's your week.</p>
        <table style="border-collapse:collapse;margin:8px 0 12px">
          <tr><td style="padding:4px 14px 4px 0">Received (last 7 days)</td><td><b>${nairaK(got)}</b>${w.n ? ` from ${w.n} payment(s)` : ""}</td></tr>
          <tr><td style="padding:4px 14px 4px 0">Owed to you</td><td><b>${nairaK(s.owed)}</b>${s.overdue ? ` (<span style="color:#B42318">${nairaK(s.overdue)} overdue</span>)` : ""}</td></tr>
          ${s.openQuotes ? `<tr><td style="padding:4px 14px 4px 0">Quotes waiting</td><td><b>${s.openQuotes}</b></td></tr>` : ""}
          ${s.claims.length ? `<tr><td style="padding:4px 14px 4px 0">"I've paid" to confirm</td><td><b>${s.claims.length}</b></td></tr>` : ""}
        </table>${top ? `<p style="margin:0 0 4px"><b>Who owes you</b></p><ul style="margin:0;padding-left:18px">${top}</ul><p style="color:#4A5568">Tap a name in the app to send a WhatsApp reminder.</p>` : ""}`;
      await send(b.email, `Your week: ${nairaK(got)} received, ${nairaK(s.owed)} owed`, ownerMail("Your SIRRADDO Invoices week", body, site));
      out.weekly++; left--;
    } catch (e) { console.error("invoices weekly email failed", b.id, e.message); }
  }
  return out;
}

// 🗄️ Lets a restore create these tables before putting rows back.
export const ensureTables = () => schema();
