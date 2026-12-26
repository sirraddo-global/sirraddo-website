// 🧾 Tax-ready records (Phase 8): invoice numbers in an unbroken sequence per year, optional VAT (off by default; we
// never assume the company's VAT status), credit notes for refunds, every transaction findable by customer and date,
// yearly exports (CSV and PDF) and a monthly sales summary for the accountant. Money records are never deleted.
import { q, ensureSchema, getMeta, setMeta, getRequest, reference } from "./store.mjs";
import { projectPaid } from "./docs.mjs";

const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });
// Orders made before numbering started (the first time this runs on the server) keep the number their invoice
// already showed (SGL-INV-year-order).
export async function numberingFrom() {
  const m = (await getMeta(["inv_numbering_from"])).inv_numbering_from;
  if (m) return m;
  const now = new Date().toISOString();
  await setMeta("inv_numbering_from", now);
  return now;
}

let ready = false;
async function schema() {
  if (ready) return;
  await ensureSchema();
  await q(`CREATE TABLE IF NOT EXISTS doc_counters (kind TEXT NOT NULL, year INTEGER NOT NULL, last INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (kind, year))`);
  await q(`CREATE TABLE IF NOT EXISTS invoice_records (number TEXT PRIMARY KEY, kind TEXT NOT NULL, request_id INTEGER NOT NULL, issued_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    customer TEXT NOT NULL, total INTEGER NOT NULL, vat_rate NUMERIC, vat_amount INTEGER NOT NULL DEFAULT 0, lines JSONB NOT NULL DEFAULT '[]'::jsonb, related TEXT, reason TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
  await q(`CREATE INDEX IF NOT EXISTS invoice_records_req ON invoice_records (request_id)`);
  ready = true;
}

// ---------- VAT settings (Money → Invoices & VAT) ----------
export async function taxSettings() {
  let s = {};
  try { s = JSON.parse((await getMeta(["tax"])).tax || "{}") || {}; } catch { s = {}; }
  return { vat_on: s.vat_on === true, vat_rate: s.vat_rate ?? null, vat_from: s.vat_from || null };
}
export async function saveTax(input = {}) {
  const on = input.vat_on === true;
  let rate = input.vat_rate === "" || input.vat_rate == null ? null : Number(input.vat_rate);
  if (on && !(rate > 0 && rate <= 50)) throw bad("Type the VAT rate your accountant confirmed (e.g. 7.5).");
  if (!on) rate = rate > 0 && rate <= 50 ? rate : null;
  const cur = await taxSettings();
  const out = { vat_on: on, vat_rate: rate, vat_from: on ? (cur.vat_on ? cur.vat_from : new Date().toISOString().slice(0, 10)) : null };
  await setMeta("tax", JSON.stringify(out));
  return out;
}
// Prices on the site are what the customer pays: with VAT on, the invoice shows the VAT inside the total.
export const vatInside = (total, rate) => (rate ? Math.round(Number(total) * rate / (100 + Number(rate))) : 0);

// Always carries on after the highest number already issued, even if the counter was lost (e.g. after a restore).
export async function nextNumber(kind, year) {
  await schema();
  const [m] = await q(`SELECT COALESCE(MAX(CAST(right(number, 5) AS INTEGER)), 0) AS m FROM invoice_records WHERE number LIKE $1 AND right(number, 5) ~ '^[0-9]{5}$'`, [`SGL-${kind}-${year}-%`]);
  const next = Number(m?.m || 0) + 1;
  const [row] = await q(`INSERT INTO doc_counters (kind, year, last) VALUES ($1, $2, $3) ON CONFLICT (kind, year) DO UPDATE SET last = GREATEST(doc_counters.last + 1, $3) RETURNING last`, [kind, year, next]);
  return row.last;
}
const lagosYear = () => Number(new Date(Date.now() + 3600e3).toISOString().slice(0, 4));
const linesOf = (r) => (Array.isArray(r.desk?.lines) && r.desk.lines.length ? r.desk.lines : [{ label: r.interest, amount: r.quote_amount }]);
const customerOf = (r) => (r.business ? `${r.name} (${r.business})` : r.name);

/** Gives the order its invoice number (once) and keeps the invoice record up to date. Returns the row with desk.invoice_no and desk.vat. */
export async function ensureInvoiceNo(r) {
  if (!r || r.quote_amount == null) return r;
  await schema();
  let no = r.desk?.invoice_no, vat = r.desk?.vat;
  if (!no) {
    const createdAt = r.created_at instanceof Date ? r.created_at.toISOString() : new Date(r.created_at).toISOString(), created = createdAt.slice(0, 10);
    if (createdAt < (await numberingFrom())) no = `SGL-INV-${created.slice(0, 4)}-${String(r.id).padStart(4, "0")}`; // already sent with this number
    else { const y = lagosYear(); no = `SGL-INV-${y}-${String(await nextNumber("INV", y)).padStart(5, "0")}`; }
    const t = await taxSettings();
    vat = t.vat_on && t.vat_rate ? { rate: Number(t.vat_rate) } : null;
    // Only one number per order, even if two people open it at the same moment.
    const [u] = await q(`UPDATE customer_requests SET desk = desk || $2::jsonb WHERE id = $1 AND (desk->>'invoice_no') IS NULL RETURNING id`, [r.id, JSON.stringify({ invoice_no: no, vat, invoice_date: new Date(Date.now() + 3600e3).toISOString().slice(0, 10) })]);
    if (!u) { const fresh = await getRequest(r.id); no = fresh.desk.invoice_no; vat = fresh.desk.vat || null; }
  }
  const total = Number(r.quote_amount), vatAmt = vatInside(total, vat?.rate);
  await q(`INSERT INTO invoice_records (number, kind, request_id, customer, total, vat_rate, vat_amount, lines) VALUES ($1,'invoice',$2,$3,$4,$5,$6,$7::jsonb)
    ON CONFLICT (number) DO UPDATE SET customer = EXCLUDED.customer, total = EXCLUDED.total, vat_amount = EXCLUDED.vat_amount, lines = EXCLUDED.lines, updated_at = now()`,
    [no, r.id, customerOf(r), total, vat?.rate ?? null, vatAmt, JSON.stringify(linesOf(r))]);
  const fresh = await getRequest(r.id);
  return { ...r, desk: { ...(r.desk || {}), invoice_no: no, vat, invoice_date: fresh?.desk?.invoice_date || r.desk?.invoice_date } };
}

/** A credit note for every refund on the order (made once per refund). */
export async function syncCreditNotes(id) {
  const r = await getRequest(id);
  if (!r) return [];
  const refunds = (r.payments || []).map((p, i) => ({ ...p, i })).filter((p) => Number(p.amount) < 0);
  const have = Array.isArray(r.desk?.credit_notes) ? r.desk.credit_notes : [];
  if (!refunds.length) return have;
  const withInv = await ensureInvoiceNo(r);
  const notes = [...have];
  for (const p of refunds) {
    const key = `${p.date}|${p.amount}|${p.note || p.reason || ""}`;
    if (notes.some((n) => n.key === key)) continue;
    const y = lagosYear();
    const no = `SGL-CN-${y}-${String(await nextNumber("CN", y)).padStart(5, "0")}`;
    const amount = Math.abs(Number(p.amount)), vat = withInv.desk.vat;
    const reason = String(p.reason || p.note || "Refund").slice(0, 200);
    notes.push({ no, key, date: p.date, amount, reason, invoice_no: withInv.desk.invoice_no });
    await q(`INSERT INTO invoice_records (number, kind, request_id, issued_at, customer, total, vat_rate, vat_amount, lines, related, reason) VALUES ($1,'credit',$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10) ON CONFLICT (number) DO NOTHING`,
      [no, r.id, new Date(String(p.date).slice(0, 10) + "T12:00:00Z").toISOString(), customerOf(r), -amount, vat?.rate ?? null, -vatInside(amount, vat?.rate), JSON.stringify([{ label: `Refund: ${reason}`, amount: -amount }]), withInv.desk.invoice_no, reason]);
  }
  await q(`UPDATE customer_requests SET desk = desk || $2::jsonb WHERE id = $1`, [r.id, JSON.stringify({ credit_notes: notes })]);
  return notes;
}

// ---------- Transactions: every invoice, payment, refund and credit note, by customer and date ----------
export async function transactions({ from, to, who } = {}) {
  await schema();
  const f = /^\d{4}-\d{2}-\d{2}$/.test(from || "") ? from : "2000-01-01", t = /^\d{4}-\d{2}-\d{2}$/.test(to || "") ? to : "2999-12-31";
  const w = String(who || "").trim().toLowerCase(), d = w.replace(/\D/g, "");
  const reqs = await q(`SELECT id, name, business, contact, email, interest, payments, quote_amount, doc_token, desk FROM customer_requests
    WHERE (jsonb_array_length(payments) > 0 OR desk ? 'invoice_no') AND ($1 = '' OR lower(name) LIKE '%' || $1 || '%' OR lower(coalesce(business,'')) LIKE '%' || $1 || '%'
      OR ($2 <> '' AND regexp_replace(contact, '\\D', '', 'g') LIKE '%' || $2 || '%') OR lower(coalesce(email,'')) = $1 OR ('sgl-' || lpad(id::text, 4, '0')) = $1)`, [w, d.length >= 6 ? d : ""]);
  const recs = await q(`SELECT number, kind, request_id, issued_at, total, vat_amount FROM invoice_records WHERE request_id = ANY($1::int[])`, [reqs.map((r) => r.id)]);
  const out = [];
  for (const r of reqs) {
    const base = { ref: reference(r.id), id: r.id, customer: customerOf(r), service: r.interest, token: r.doc_token };
    for (const rec of recs.filter((x) => x.request_id === r.id)) {
      const day = new Date(rec.issued_at.getTime ? rec.issued_at.getTime() + 3600e3 : Date.parse(rec.issued_at) + 3600e3).toISOString().slice(0, 10);
      out.push({ ...base, date: day, type: rec.kind === "credit" ? "Credit note" : "Invoice", number: rec.number, amount: Number(rec.total), vat: Number(rec.vat_amount) });
    }
    (r.payments || []).forEach((p, i) => {
      const a = Number(p.amount);
      out.push({ ...base, date: String(p.date).slice(0, 10), type: a < 0 ? "Refund" : p.kind === "renewal" ? "Payment (renewal)" : p.kind === "service" ? "Payment (service)" : "Payment",
        number: a < 0 ? "" : `SGL-RCT-${String(p.date).slice(0, 4)}-${String(r.id).padStart(4, "0")}-${i + 1}`, amount: a, vat: 0, method: p.ref ? "Paystack" : p.method || "", note: p.ref || p.note || "" });
    });
  }
  return out.filter((x) => x.date >= f && x.date <= t).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.id - a.id));
}
const csvCell = (v) => { const s = String(v ?? ""); return /[",\n]/.test(s) || /^[=+\-@]/.test(s) ? `"${(/^[=+\-@]/.test(s) && !/^-?\d/.test(s) ? "'" : "") + s.replace(/"/g, '""')}"` : s; };
export const toCsv = (rows, cols) => [cols.map((c) => c[1]).join(","), ...rows.map((r) => cols.map((c) => csvCell(r[c[0]])).join(","))].join("\n") + "\n";

/** Monthly summary for a year: invoiced, VAT inside, received, refunds, net received; and by service. */
export async function monthlySummary(year) {
  const rows = await transactions({ from: `${year}-01-01`, to: `${year}-12-31` });
  const months = Array.from({ length: 12 }, (_, i) => ({ month: `${year}-${String(i + 1).padStart(2, "0")}`, invoiced: 0, vat: 0, received: 0, refunds: 0, net: 0, credit_notes: 0 }));
  const services = {};
  for (const x of rows) {
    const m = months[Number(x.date.slice(5, 7)) - 1]; if (!m) continue;
    if (x.type === "Invoice") { m.invoiced += x.amount; m.vat += x.vat; }
    else if (x.type === "Credit note") { m.credit_notes += -x.amount; m.vat += x.vat; }
    else if (x.type === "Refund") m.refunds += -x.amount;
    else { m.received += x.amount; services[x.service] = (services[x.service] || 0) + x.amount; }
  }
  for (const m of months) m.net = m.received - m.refunds;
  const total = months.reduce((s, m) => ({ invoiced: s.invoiced + m.invoiced, vat: s.vat + m.vat, received: s.received + m.received, refunds: s.refunds + m.refunds, net: s.net + m.net }), { invoiced: 0, vat: 0, received: 0, refunds: 0, net: 0 });
  return { year, months, total, services: Object.entries(services).map(([service, amount]) => ({ service, amount })).sort((a, b) => b.amount - a.amount) };
}

/** The year's records as a PDF for the accountant (made here with the same PDF engine as the CV maker). */
export async function yearPdf(year) {
  const { cvEngine } = await import("./downloads.mjs");
  const ctx = await cvEngine();
  const rows = await transactions({ from: `${year}-01-01`, to: `${year}-12-31` });
  const sum = await monthlySummary(year);
  const doc = new ctx.jspdf.jsPDF({ unit: "mm", format: "a4" });
  const N = (n) => "NGN " + Number(n || 0).toLocaleString("en-NG");
  let y = 16;
  const line = (txt, size = 9, bold = false) => { if (y > 280) { doc.addPage(); y = 16; } doc.setFont("helvetica", bold ? "bold" : "normal"); doc.setFontSize(size); doc.text(String(txt).slice(0, 140), 12, y); y += size * 0.5 + 1.8; };
  line("SIRRADDO GLOBAL LIMITED (RC 9939920, TIN 2623092457685)", 12, true);
  line(`Sales records for ${year}: invoices, receipts, refunds and credit notes. Made ${new Date().toISOString().slice(0, 10)}.`, 9);
  y += 2; line("Monthly summary", 11, true);
  line("Month      Invoiced          VAT inside       Received         Refunds          Net received", 8, true);
  for (const m of sum.months) line(`${m.month}    ${N(m.invoiced).padEnd(16)} ${N(m.vat).padEnd(16)} ${N(m.received).padEnd(16)} ${N(m.refunds).padEnd(16)} ${N(m.net)}`, 8);
  line(`Total      ${N(sum.total.invoiced).padEnd(16)} ${N(sum.total.vat).padEnd(16)} ${N(sum.total.received).padEnd(16)} ${N(sum.total.refunds).padEnd(16)} ${N(sum.total.net)}`, 8, true);
  y += 3; line("Every record", 11, true);
  line("Date        Type               Number                  Order      Customer                        Amount", 8, true);
  for (const x of rows.slice().reverse()) line(`${x.date}  ${x.type.padEnd(18)} ${String(x.number || "-").padEnd(23)} ${x.ref}  ${String(x.customer).slice(0, 30).padEnd(31)} ${N(x.amount)}`, 8);
  return Buffer.from(doc.output("arraybuffer"));
}

export const E_INVOICE_NOTE = "If you register for VAT or your turnover reaches the VAT threshold, e-invoicing rules from the tax authority may apply to your invoices. Check the current threshold and rules with your accountant before switching VAT on.";
export { projectPaid };

// 🗄️ Lets a restore create these tables before putting rows back.
export const ensureTables = () => schema();
