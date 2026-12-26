// 💹 Money view (Phase 8): profit per order (money received minus your costs on that order), profit per service,
// month and customer, an expense log with categories, and a monthly profit and loss summary.
// Costs on an order: what you type (printing, ad spend, freelancer, other), plus, worked out for you: the commission
// on the order (when it's assigned), the printing cost from the print price list, and Paystack's fee on each online
// payment (from the fee settings below, which you can change to match your Paystack plan).
import { q, ensureSchema, getMeta, setMeta, getRequest, reference } from "./store.mjs";

const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });
const clip = (v, n) => String(v ?? "").replace(/[\u0000-\u001f<>]/g, " ").trim().slice(0, n);
export const COST_TYPES = { printing: "Printing", ad_spend: "Ad spend for this order", freelancer: "Freelancer", commission: "Commission", payment_fee: "Payment fees", materials: "Materials", other: "Other" };
export const EXPENSE_CATS = ["Advertising", "Printing", "Freelancers", "Commission", "Payment fees", "Software & hosting", "Domains", "Data & airtime", "Transport", "Rent & power", "Salaries", "Equipment", "Bank charges", "Other"];

let ready = false;
async function schema() {
  if (ready) return;
  await ensureSchema();
  await q(`CREATE TABLE IF NOT EXISTS expenses (id SERIAL PRIMARY KEY, day DATE NOT NULL, category TEXT NOT NULL, amount INTEGER NOT NULL, note TEXT NOT NULL DEFAULT '',
    request_id INTEGER, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), created_by TEXT)`);
  ready = true;
}

// ---------- Paystack fee estimate (editable: check your Paystack plan) ----------
export async function feeSettings() {
  let s = {};
  try { s = JSON.parse((await getMeta(["pay_fees"])).pay_fees || "{}") || {}; } catch { s = {}; }
  const n = (v, d) => (Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : d);
  return { pct: n(s.pct, 1.5), flat: n(s.flat, 100), flat_waived_under: n(s.flat_waived_under, 2500), cap: n(s.cap, 2000) };
}
export async function saveFeeSettings(input = {}) {
  const out = {};
  for (const [k, max] of [["pct", 20], ["flat", 100000], ["flat_waived_under", 10000000], ["cap", 10000000]]) {
    const v = Number(String(input[k] ?? "").replace(/[^\d.]/g, ""));
    if (!(v >= 0 && v <= max)) throw bad("Fee settings: numbers only.");
    out[k] = v;
  }
  await setMeta("pay_fees", JSON.stringify(out));
  return out;
}
export const paystackFee = (amount, f) => { if (!(amount > 0)) return 0; let fee = amount * f.pct / 100 + (amount >= f.flat_waived_under ? f.flat : 0); if (f.cap > 0) fee = Math.min(fee, f.cap); return Math.round(fee); };

// ---------- Costs on an order ----------
export async function setCosts(id, costs) {
  const r = await getRequest(Number(id));
  if (!r) throw bad("Not found", 404);
  const list = (Array.isArray(costs) ? costs : []).slice(0, 30).map((c) => {
    const type = COST_TYPES[c.type] ? c.type : "other";
    const amount = Math.round(Number(String(c.amount ?? "").replace(/[^\d.]/g, "")));
    if (!(amount >= 0 && amount <= 100_000_000)) throw bad("Each cost needs an amount in naira.");
    return { type, amount, note: clip(c.note, 120) };
  }).filter((c) => c.amount > 0);
  await q(`UPDATE customer_requests SET desk = jsonb_set(desk, '{costs}', $2::jsonb) WHERE id = $1`, [r.id, JSON.stringify(list)]);
  return getRequest(r.id);
}
/** Income, every cost (typed and worked out) and profit for one order. */
export function orderProfit(r, fees) {
  const pays = Array.isArray(r.payments) ? r.payments : [];
  const received = pays.filter((p) => Number(p.amount) > 0).reduce((s, p) => s + Number(p.amount), 0);
  const refunded = -pays.filter((p) => Number(p.amount) < 0).reduce((s, p) => s + Number(p.amount), 0);
  const costs = (r.desk?.costs || []).map((c) => ({ ...c, label: COST_TYPES[c.type] || "Other", auto: false }));
  const typed = (t) => costs.some((c) => c.type === t);
  if (!typed("commission") && Number(r.desk?.commission) > 0 && r.assigned_to) costs.push({ type: "commission", label: "Commission", amount: Number(r.desk.commission), auto: true, note: "from the assignment" });
  if (!typed("printing") && r.desk?.print?.cost > 0) costs.push({ type: "printing", label: "Printing", amount: Number(r.desk.print.cost), auto: true, note: "from the print price list" });
  if (!typed("payment_fee")) {
    const online = pays.filter((p) => Number(p.amount) > 0 && p.ref);
    const fee = online.reduce((s, p) => s + paystackFee(Number(p.amount), fees), 0);
    if (fee) costs.push({ type: "payment_fee", label: "Payment fees", amount: fee, auto: true, note: `Paystack estimate on ${online.length} online payment${online.length > 1 ? "s" : ""}` });
  }
  const totalCosts = costs.reduce((s, c) => s + c.amount, 0);
  const income = received - refunded;
  return { income, received, refunded, costs, total_costs: totalCosts, profit: income - totalCosts, margin: income > 0 ? Math.round((income - totalCosts) / income * 100) : null };
}

// ---------- Reports ----------
const lagosMonth = (d) => new Date(new Date(d).getTime() + 3600e3).toISOString().slice(0, 7);
/** Profit by service, by month and by customer for a year (orders counted in the month of their first payment). */
export async function profitReport(year) {
  const fees = await feeSettings();
  const rows = await q(`SELECT id, name, business, contact, interest, payments, desk, assigned_to FROM customer_requests WHERE jsonb_array_length(payments) > 0`);
  const orders = [];
  for (const r of rows) {
    const first = (r.payments || []).filter((p) => Number(p.amount) > 0).map((p) => String(p.date).slice(0, 10)).sort()[0];
    if (!first || first.slice(0, 4) !== String(year)) continue;
    const p = orderProfit(r, fees);
    orders.push({ id: r.id, ref: reference(r.id), customer: r.business || r.name, key: (r.contact || "").replace(/\D/g, "").slice(-10) || `id${r.id}`, service: r.interest, month: first.slice(0, 7), ...p });
  }
  const group = (key) => { const m = {}; for (const o of orders) { const k = o[key]; const g = m[k] || (m[k] = { [key]: k, orders: 0, income: 0, costs: 0, profit: 0 }); g.orders++; g.income += o.income; g.costs += o.total_costs; g.profit += o.profit; if (key === "key") g.customer = o.customer; } return Object.values(m).sort((a, b) => b.profit - a.profit); };
  return { year, orders: orders.sort((a, b) => b.profit - a.profit), by_service: group("service"), by_month: group("month").sort((a, b) => (a.month < b.month ? -1 : 1)), by_customer: group("key").slice(0, 100) };
}

// ---------- Expense log ----------
export async function listExpenses({ from, to } = {}) {
  await schema();
  const D = (v, d) => (/^\d{4}-\d{2}-\d{2}$/.test(v || "") ? v : d);
  return q(`SELECT id, day::text AS day, category, amount, note, request_id, created_by FROM expenses WHERE day BETWEEN $1 AND $2 ORDER BY day DESC, id DESC LIMIT 1000`, [D(from, "2000-01-01"), D(to, "2999-12-31")]);
}
export async function addExpense(e = {}, by = "Owner") {
  await schema();
  const day = /^\d{4}-\d{2}-\d{2}$/.test(String(e.day || "")) ? e.day : new Date(Date.now() + 3600e3).toISOString().slice(0, 10);
  const category = EXPENSE_CATS.includes(e.category) ? e.category : "Other";
  const amount = Math.round(Number(String(e.amount ?? "").replace(/[^\d.]/g, "")));
  if (!(amount > 0 && amount <= 100_000_000)) throw bad("Type how much you spent, in naira.");
  const rid = Number(String(e.order || "").replace(/\D/g, "")) || null;
  await q(`INSERT INTO expenses (day, category, amount, note, request_id, created_by) VALUES ($1,$2,$3,$4,$5,$6)`, [day, category, amount, clip(e.note, 200), rid, clip(by, 60)]);
}
export async function deleteExpense(id) { await schema(); await q(`DELETE FROM expenses WHERE id = $1`, [Number(id)]); }

/** Profit and loss per month: money in (received − refunds) − order costs − expenses − ad spend. */
export async function profitAndLoss(year) {
  await schema();
  const fees = await feeSettings();
  const months = Array.from({ length: 12 }, (_, i) => ({ month: `${year}-${String(i + 1).padStart(2, "0")}`, income: 0, order_costs: 0, expenses: 0, ad_spend: 0, profit: 0 }));
  const at = (iso) => months[Number(String(iso).slice(5, 7)) - 1];
  const rows = await q(`SELECT id, payments, desk, assigned_to FROM customer_requests WHERE jsonb_array_length(payments) > 0`);
  for (const r of rows) {
    for (const p of r.payments || []) { const d = String(p.date).slice(0, 10); if (d.slice(0, 4) === String(year)) at(d).income += Number(p.amount) || 0; }
    const first = (r.payments || []).filter((p) => Number(p.amount) > 0).map((p) => String(p.date).slice(0, 10)).sort()[0];
    if (first && first.slice(0, 4) === String(year)) at(first).order_costs += orderProfit(r, fees).total_costs;
  }
  for (const e of await q(`SELECT day::text AS day, amount FROM expenses WHERE day BETWEEN $1 AND $2`, [`${year}-01-01`, `${year}-12-31`])) at(e.day).expenses += e.amount;
  for (const a of await q(`SELECT day::text AS day, amount FROM ad_spend WHERE day BETWEEN $1 AND $2`, [`${year}-01-01`, `${year}-12-31`]).catch(() => [])) at(a.day).ad_spend += a.amount;
  const byCat = {};
  for (const e of await q(`SELECT category, sum(amount)::int AS amount FROM expenses WHERE day BETWEEN $1 AND $2 GROUP BY category`, [`${year}-01-01`, `${year}-12-31`])) byCat[e.category] = e.amount;
  for (const m of months) m.profit = m.income - m.order_costs - m.expenses - m.ad_spend;
  const total = months.reduce((t, m) => ({ income: t.income + m.income, order_costs: t.order_costs + m.order_costs, expenses: t.expenses + m.expenses, ad_spend: t.ad_spend + m.ad_spend, profit: t.profit + m.profit }), { income: 0, order_costs: 0, expenses: 0, ad_spend: 0, profit: 0 });
  return { year, months, total, by_category: byCat };
}
export { lagosMonth };

// 🗄️ Lets a restore create this table before putting rows back.
export const ensureTables = () => schema();
