// Discount and referral codes (Marketing → Codes). A code takes a percentage or a fixed amount off, between a start
// and end date, above a minimum order, on the services you choose, with a total number of uses and uses per customer,
// and can be switched off. A referral code belongs to a customer or an agent: you see how many orders came from it.
// Codes are checked and discounts worked out on the SERVER only; tries are rate-limited per visitor (no guessing).
import { q, ensureSchema } from "./store.mjs";

const clean = (v, max) => String(v ?? "").replace(/[\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });
const today = () => new Date(Date.now() + 3600000).toISOString().slice(0, 10);
export const normCode = (c) => String(c || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 20);
const contactKey = (c) => { const d = String(c || "").replace(/\D/g, "").slice(-10); return d.length === 10 ? "p:" + d : "e:" + String(c || "").trim().toLowerCase(); };

let ready = null;
async function schema() {
  await ensureSchema();
  if (!ready) ready = (async () => {
    await q(`CREATE TABLE IF NOT EXISTS promo_codes (code TEXT PRIMARY KEY, kind TEXT NOT NULL DEFAULT 'percent', value INTEGER NOT NULL, starts DATE, ends DATE,
      min_order INTEGER NOT NULL DEFAULT 0, services TEXT[] NOT NULL DEFAULT '{}', max_uses INTEGER, per_customer INTEGER, on_ BOOLEAN NOT NULL DEFAULT true,
      owner_type TEXT, owner_id INTEGER, owner_name TEXT, note TEXT NOT NULL DEFAULT '', created_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
    await q(`CREATE TABLE IF NOT EXISTS code_uses (id SERIAL PRIMARY KEY, code TEXT NOT NULL, request_id INTEGER, who TEXT NOT NULL, amount INTEGER NOT NULL DEFAULT 0, at TIMESTAMPTZ NOT NULL DEFAULT now())`);
    await q(`CREATE INDEX IF NOT EXISTS code_uses_code ON code_uses (code)`);
  })().catch((e) => { ready = null; throw e; });
  return ready;
}

// ---------- Rate limit (per visitor): 10 tries every 10 minutes ----------
const TRIES = new Map();
export function tooManyTries(ip) {
  const now = Date.now(), list = (TRIES.get(ip) || []).filter((t) => now - t < 600000);
  if (TRIES.size > 20000) TRIES.clear();
  if (list.length >= 10) return true;
  list.push(now); TRIES.set(ip, list); return false;
}

// ---------- Admin ----------
export async function listCodes() {
  await schema();
  const rows = await q(`SELECT c.*, c.starts::text AS starts, c.ends::text AS ends, (SELECT COUNT(*) FROM code_uses u WHERE u.code = c.code)::int AS uses,
      (SELECT COUNT(*) FROM code_uses u JOIN customer_requests r ON r.id = u.request_id WHERE u.code = c.code AND jsonb_array_length(COALESCE(r.payments, '[]'::jsonb)) > 0)::int AS paid_orders,
      (SELECT COALESCE(SUM(u.amount), 0) FROM code_uses u WHERE u.code = c.code)::int AS discount_given
    FROM promo_codes c ORDER BY c.created_at DESC`);
  return rows.map(pub);
}
const pub = (c) => ({ code: c.code, kind: c.kind, value: c.value, starts: c.starts ? String(c.starts).slice(0, 10) : "", ends: c.ends ? String(c.ends).slice(0, 10) : "", min_order: c.min_order, services: c.services || [],
  max_uses: c.max_uses, per_customer: c.per_customer, on: c.on_, owner_type: c.owner_type, owner_id: c.owner_id, owner_name: c.owner_name, note: c.note, uses: c.uses ?? 0, paid_orders: c.paid_orders ?? 0, discount_given: c.discount_given ?? 0 });
const date = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || "")) ? String(v) : null);
const num = (v, lo, hi) => { if (v === "" || v === null || v === undefined) return null; const n = Math.round(Number(v)); if (!Number.isFinite(n) || n < lo || n > hi) throw bad(`A number from ${lo} to ${hi}`); return n; };
export async function saveCode(input = {}, { isNew = false } = {}) {
  await schema();
  const code = normCode(input.code);
  if (code.length < 3) throw bad("Code: at least 3 letters or numbers, e.g. XMAS10");
  const kind = input.kind === "fixed" ? "fixed" : "percent";
  const value = num(input.value, 1, kind === "percent" ? 90 : 5_000_000); if (!value) throw bad(kind === "percent" ? "Percentage off: 1 to 90" : "Amount off: in naira");
  const starts = date(input.starts), ends = date(input.ends);
  if (starts && ends && ends < starts) throw bad("The end date is before the start date");
  const vals = [code, kind, value, starts, ends, num(input.min_order, 0, 50_000_000) || 0, (Array.isArray(input.services) ? input.services : []).map((s) => clean(s, 20)).filter(Boolean),
    num(input.max_uses, 1, 1_000_000), num(input.per_customer, 1, 1000), input.on !== false, ["customer", "agent"].includes(input.owner_type) ? input.owner_type : null,
    Number(input.owner_id) || null, clean(input.owner_name, 80) || null, clean(input.note, 200)];
  if (isNew) {
    const [exists] = await q(`SELECT 1 FROM promo_codes WHERE code = $1`, [code]);
    if (exists) throw bad(`The code ${code} already exists`);
  }
  const [row] = await q(`INSERT INTO promo_codes (code, kind, value, starts, ends, min_order, services, max_uses, per_customer, on_, owner_type, owner_id, owner_name, note)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
    ON CONFLICT (code) DO UPDATE SET kind = $2, value = $3, starts = $4, ends = $5, min_order = $6, services = $7, max_uses = $8, per_customer = $9, on_ = $10, owner_type = $11, owner_id = $12, owner_name = $13, note = $14 RETURNING *, starts::text AS starts, ends::text AS ends`, vals);
  return pub(row);
}
export async function deleteCode(code) {
  await schema();
  const [u] = await q(`SELECT COUNT(*)::int AS n FROM code_uses WHERE code = $1`, [normCode(code)]);
  if (u.n) throw bad("This code has been used: switch it off instead, so its report stays.");
  await q(`DELETE FROM promo_codes WHERE code = $1`, [normCode(code)]);
}

// ---------- Checking a code (server only) ----------
// Returns { code, discount, label } or throws a plain message. subtotal: the order before the discount.
export async function checkCode(raw, { svcKey, subtotal, contact }) {
  await schema();
  const code = normCode(raw);
  const [c] = code ? await q(`SELECT *, starts::text AS starts, ends::text AS ends FROM promo_codes WHERE code = $1`, [code]) : [];
  const no = (msg) => { throw bad(msg); };
  if (!c || !c.on_) no("That code isn't valid. Please check it.");
  const t = today();
  if (c.starts && String(c.starts).slice(0, 10) > t) no("That code isn't active yet.");
  if (c.ends && String(c.ends).slice(0, 10) < t) no("That code has ended.");
  if ((c.services || []).length && !c.services.includes(svcKey)) no("That code isn't for this service.");
  if (subtotal < (c.min_order || 0)) no(`That code needs an order of at least ₦${c.min_order.toLocaleString("en-NG")}.`);
  if (c.max_uses) { const [u] = await q(`SELECT COUNT(*)::int AS n FROM code_uses WHERE code = $1`, [code]); if (u.n >= c.max_uses) no("That code has been fully used."); }
  if (c.per_customer && contact) { const [u] = await q(`SELECT COUNT(*)::int AS n FROM code_uses WHERE code = $1 AND who = $2`, [code, contactKey(contact)]); if (u.n >= c.per_customer) no("You have already used this code."); }
  const discount = Math.min(subtotal, c.kind === "percent" ? Math.round(subtotal * c.value / 100) : c.value);
  return { code, discount, label: c.kind === "percent" ? `${c.value}% off` : `₦${c.value.toLocaleString("en-NG")} off`, owner: c.owner_type ? { type: c.owner_type, id: c.owner_id, name: c.owner_name } : null };
}
export async function recordUse(code, requestId, contact, amount) {
  await schema();
  await q(`INSERT INTO code_uses (code, request_id, who, amount) VALUES ($1, $2, $3, $4)`, [normCode(code), requestId, contactKey(contact), amount]);
}
// A referral code for a customer (their business name + order number) or an agent (their agent code).
export async function referralCode({ type, id, name, value = 10, kind = "percent" }) {
  await schema();
  const [has] = await q(`SELECT *, starts::text AS starts, ends::text AS ends FROM promo_codes WHERE owner_type = $1 AND owner_id = $2 LIMIT 1`, [type, Number(id)]);
  if (has) return pub(has);
  const base = normCode(String(name || "").replace(/\b(ltd|limited|enterprises?|ventures?)\b/gi, "")).slice(0, 8) || "FRIEND";
  let code = base + id;
  for (let i = 0; (await q(`SELECT 1 FROM promo_codes WHERE code = $1`, [code])).length && i < 20; i++) code = base + id + String.fromCharCode(65 + i);
  return saveCode({ code, kind, value, owner_type: type, owner_id: id, owner_name: name, note: "Referral code" }, { isNew: true });
}

// 🗄️ Lets a restore create this table before putting rows back.
export const ensureTables = () => schema();
