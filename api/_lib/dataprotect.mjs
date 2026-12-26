// 🛡 Data protection (Nigeria Data Protection Act): data requests, retention, breach log, compliance checklist,
// and what each AI feature sends. Everything here is a working aid, not legal advice; Ridwan checks the rules with a
// lawyer and the NDPC. Money records (invoices, receipts, payments, refunds) are never deleted: when a person's data
// is erased, their order keeps only what the law needs for tax (name, business, what was bought, amounts, dates).
import { q, ensureSchema, getMeta, setMeta, getRequest, deleteRequest, reference } from "./store.mjs";
import { deleteFiles } from "./platform.mjs";
import { maskContact } from "./policies.mjs";

const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });
const clip = (v, n) => String(v ?? "").replace(/[\u0000-\u0008\u000b-\u001f<>]/g, " ").trim().slice(0, n);
const day = (d = new Date()) => new Date(d.getTime() + 3600 * 1000).toISOString().slice(0, 10);
const addDays = (iso, n) => new Date(Date.parse(iso + "T12:00:00Z") + n * 86400000).toISOString().slice(0, 10);

let ready = false;
async function schema() {
  if (ready) return;
  await ensureSchema();
  await q(`CREATE TABLE IF NOT EXISTS data_requests (id SERIAL PRIMARY KEY, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), kind TEXT NOT NULL,
    name TEXT NOT NULL, contact TEXT, email TEXT, details TEXT NOT NULL DEFAULT '', due DATE NOT NULL, status TEXT NOT NULL DEFAULT 'open',
    done_at TIMESTAMPTZ, note TEXT NOT NULL DEFAULT '', handled_by TEXT)`);
  await q(`CREATE TABLE IF NOT EXISTS breaches (id SERIAL PRIMARY KEY, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), title TEXT NOT NULL,
    found_at TIMESTAMPTZ NOT NULL, happened TEXT NOT NULL DEFAULT '', what TEXT NOT NULL DEFAULT '', affected TEXT NOT NULL DEFAULT '',
    data_types TEXT NOT NULL DEFAULT '', people INTEGER, actions TEXT NOT NULL DEFAULT '', steps JSONB NOT NULL DEFAULT '{}'::jsonb,
    reported_at TIMESTAMPTZ, status TEXT NOT NULL DEFAULT 'open', updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
  ready = true;
}

// ---------- Settings: response time, retention, compliance details ----------
export const DEFAULT_DP = {
  response_days: 30,
  retention: { lead_months: 12, unpaid_months: 6, files_months: 24, files_short_months: 6, delivered_months: 72 },
  compliance: {
    registration_status: "", registration_number: "", registration_date: "", registration_renewal: "",
    audit_due: "", audit_last_filed: "", dpo_name: "", dpo_email: "", dpo_phone: "", dpo_appointed: "", dpco_name: "", notes: "",
  },
  processors: [
    { name: "Paystack", role: "Payments (card, transfer, USSD)", data: "Name, email, amount; card details stay with Paystack", where: "Nigeria (Paystack)" },
    { name: "Resend", role: "Sending emails (invoices, receipts, reminders)", data: "Email address, name, email content", where: "USA" },
    { name: "RackNerd", role: "Our server (website and admin)", data: "Everything the website stores, in transit", where: "USA (server location: check your RackNerd plan)" },
    { name: "Neon", role: "Database", data: "Orders, customers, payments, messages", where: "Check the region in your Neon project settings" },
    { name: "Cloudflare", role: "Domains, DNS, customer websites, email forwarding", data: "Website content, visitors' technical data, forwarded emails", where: "Global network" },
    { name: "Google (Gemini AI)", role: "AI writing, chat, design drafts", data: "Only the text and pictures of the task (see AI features)", where: "USA / global" },
    { name: "Anthropic (Claude AI)", role: "AI backup and assistant", data: "Only the text and pictures of the task (see AI features)", where: "USA" },
    { name: "Flutterwave", role: "Payments on store customers' own accounts (if they choose it)", data: "Buyer name, email, amount", where: "Nigeria (Flutterwave)" },
  ],
};
export const REG_STATUSES = ["", "Not started", "Checking if we must register", "Application in progress", "Registered", "Told we don't need to", "Not sure"];
export async function dpSettings() {
  let s = {};
  try { s = JSON.parse((await getMeta(["dp"])).dp || "{}") || {}; } catch { s = {}; }
  return { response_days: s.response_days || DEFAULT_DP.response_days, retention: { ...DEFAULT_DP.retention, ...(s.retention || {}) },
    compliance: { ...DEFAULT_DP.compliance, ...(s.compliance || {}) }, processors: Array.isArray(s.processors) ? s.processors : DEFAULT_DP.processors };
}
export async function saveDp(input = {}) {
  const cur = await dpSettings();
  const n = (v, lo, hi, name) => { const x = Math.round(Number(v)); if (!Number.isFinite(x) || x < lo || x > hi) throw bad(`${name}: ${lo} to ${hi}.`); return x; };
  const D = (v, name) => { const s = clip(v, 10); if (s && !/^\d{4}-\d{2}-\d{2}$/.test(s)) throw bad(`${name}: use the date picker.`); return s; };
  const out = { ...cur };
  if (input.response_days !== undefined) out.response_days = n(input.response_days, 1, 90, "Days to answer a data request");
  if (input.retention) {
    const r = input.retention;
    out.retention = { lead_months: n(r.lead_months ?? cur.retention.lead_months, 1, 120, "Leads that never ordered (months)"),
      unpaid_months: n(r.unpaid_months ?? cur.retention.unpaid_months, 1, 120, "Unpaid orders (months)"),
      files_months: n(r.files_months ?? cur.retention.files_months, 1, 120, "Saved files after delivery, when the customer ticked \"Save my files\" (months)"),
      files_short_months: n(r.files_short_months ?? cur.retention.files_short_months, 1, 120, "Files after delivery, when they didn't tick it (months)"),
      delivered_months: n(r.delivered_months ?? cur.retention.delivered_months, 12, 240, "Customer details on finished orders (months)") };
  }
  if (input.compliance) {
    const c = input.compliance, o = {};
    for (const k of Object.keys(DEFAULT_DP.compliance)) o[k] = clip(c[k] ?? cur.compliance[k], k === "notes" ? 1500 : 120);
    if (!REG_STATUSES.includes(o.registration_status)) o.registration_status = "";
    for (const k of ["registration_date", "registration_renewal", "audit_due", "audit_last_filed", "dpo_appointed"]) o[k] = D(o[k], k.replace(/_/g, " "));
    if (o.dpo_email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(o.dpo_email)) throw bad("DPO email doesn't look right.");
    out.compliance = o;
  }
  if (input.processors) out.processors = (Array.isArray(input.processors) ? input.processors : []).slice(0, 30).map((p) => ({ name: clip(p.name, 60), role: clip(p.role, 120), data: clip(p.data, 200), where: clip(p.where, 120) })).filter((p) => p.name);
  await setMeta("dp", JSON.stringify(out));
  return out;
}

// ---------- What each AI feature sends (shown in admin; keep in step with the code) ----------
export const AI_FEATURES = [
  { feature: "Website chat", sends: "The visitor's chat messages (and photos they attach) and our public price list. Not their saved details." },
  { feature: "Admin Assistant", sends: "Facts about the job you pick (name, business, service, stage, amounts, dates). Phone and email are masked (e.g. 0803****567)." },
  { feature: "Website text and AI design", sends: "The project form answers (business details, products, prices, photos) needed to write and design their site." },
  { feature: "Design studio drafts, AI check, Change with chat", sends: "The order's words and photos, and the change asked for." },
  { feature: "CV maker", sends: "The CV details and the old CV the customer uploaded (it's the job itself)." },
  { feature: "Change requests with AI", sends: "The customer's change request and the current website text." },
  { feature: "Captions, video ads, ideas", sends: "Only the idea or business you type; no customer data." },
];

// ---------- Data requests ----------
export const KINDS = { access: "See a copy of my data", correct: "Correct my data", delete: "Delete my data", stop: "Stop marketing messages", other: "Something else" };
export async function submitRequest(body = {}) {
  await schema();
  const kind = KINDS[body.kind] ? body.kind : "other";
  const name = clip(body.name, 120), contact = clip(body.contact, 40), email = clip(body.email, 200).toLowerCase(), details = clip(body.details, 2000);
  if (name.length < 2) throw bad("Please enter your name.");
  if (contact.replace(/\D/g, "").length < 10 && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw bad("Give the phone number or email you used with us, so we can find your records.");
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw bad("Please check your email.");
  if (kind === "correct" && details.length < 5) throw bad("Tell us what to correct.");
  const s = await dpSettings();
  const [row] = await q(`INSERT INTO data_requests (kind, name, contact, email, details, due) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id, due::text AS due`,
    [kind, name, contact || null, email || null, details, addDays(day(), s.response_days)]);
  try {
    const { alert } = await import("./alerts.mjs");
    await alert("compliance", `Data request DR-${row.id}: ${KINDS[kind]}`, `<p><b>${name.replace(/</g, "&lt;")}</b> asked: ${KINDS[kind]}.</p><p>Answer by <b>${row.due}</b>: Admin → Settings → Data protection → Requests.</p>`);
  } catch { /* the list still shows it */ }
  return { ref: `DR-${row.id}`, due: row.due };
}
export async function listRequests() {
  await schema();
  return q(`SELECT id, created_at, kind, name, contact, email, details, due::text AS due, status, done_at, note, handled_by FROM data_requests ORDER BY (status = 'open') DESC, due, id DESC LIMIT 300`);
}
export async function updateRequest(id, { status, note } = {}, by = "Owner") {
  await schema();
  if (!["open", "done", "refused"].includes(status)) throw bad("Status: open, done or refused.");
  if (status === "refused" && clip(note, 500).length < 5) throw bad("Write why (e.g. we couldn't confirm it was them).");
  const [r] = await q(`UPDATE data_requests SET status = $2, note = $3, done_at = CASE WHEN $2 = 'open' THEN NULL ELSE now() END, handled_by = $4 WHERE id = $1 RETURNING id`, [Number(id), status, clip(note, 1000), clip(by, 60)]);
  if (!r) throw bad("Not found", 404);
}
const digits = (s) => String(s || "").replace(/\D/g, "").slice(-10);
/** The person's orders and leads, found by phone (last 10 digits) or email. */
export async function findRecords({ contact, email } = {}) {
  await ensureSchema();
  const d = digits(contact), e = String(email || "").trim().toLowerCase();
  if (d.length < 10 && !e) return [];
  return q(`SELECT id, created_at, name, business, interest, status, quote_amount, payments, desk->'erased' AS erased FROM customer_requests
    WHERE ($1 <> '' AND right(regexp_replace(contact, '\\D', '', 'g'), 10) = $1) OR ($2 <> '' AND (lower(email) = $2 OR lower(contact) = $2)) ORDER BY id`, [d.length >= 10 ? d : "", e]);
}
/** A copy of their records (for an access request): no private links or tokens. */
export async function exportRecords(ids) {
  const out = [];
  for (const id of ids) {
    const r = await getRequest(Number(id)); if (!r) continue;
    out.push({ reference: reference(r.id), created: r.created_at, name: r.name, phone: r.contact, email: r.email, business: r.business, service: r.interest,
      details: r.details, status: r.status, price: r.quote_amount, payments: (r.payments || []).map((p) => ({ date: p.date, amount: p.amount, refund: p.amount < 0 })),
      project_form: r.brief || null, chat: (r.transcript || []).map((m) => ({ from: m.role === "user" ? "you" : "us", text: m.content })),
      consent: r.desk?.consent || null, order_lines: r.desk?.lines || null, delivery: r.desk?.print ? { address: r.desk.print.address, phone: r.desk.print.phone } : null });
  }
  const consents = ids.length ? await q(`SELECT at, form, kind, granted, version FROM consents WHERE request_id = ANY($1::int[]) ORDER BY at`, [ids.map(Number)]).catch(() => []) : [];
  return { made: new Date().toISOString(), records: out, consents };
}
const hasMoney = (r) => (r.payments || []).length > 0;
/** Erase a person's data. Orders with money records are kept with only what tax law needs; the rest is deleted. */
export async function eraseRecords(ids, by = "Owner", reason = "customer request") {
  const done = { deleted: 0, kept_for_tax: 0 };
  for (const id0 of ids) {
    const id = Number(id0), r = await getRequest(id); if (!r) continue;
    await Promise.all([deleteFiles(`briefs/${id}/`), deleteFiles(`design-refs/${id}/`), deleteFiles(`changes/${id}/`)]).catch(() => {});
    if (!hasMoney(r)) { await deleteRequest(id); done.deleted++; continue; }
    // Their store and website data go too (the store's own buyers and orders aren't our tax records).
    for (const t of ["change_requests", "site_stats", "site_visitors", "greeting_sends", "site_reviews", "store_orders", "store_users", "store_buyers", "stock_alerts", "buyer_carts"])
      await q(`DELETE FROM ${t} WHERE request_id = $1`, [id]).catch(() => {});
    const keep = Object.fromEntries(Object.entries({ lines: r.desk?.lines, invoice_no: r.desk?.invoice_no, invoice_date: r.desk?.invoice_date, vat: r.desk?.vat, credit_notes: r.desk?.credit_notes, scope: r.desk?.scope ? { hash: r.desk.scope.hash, accepted_at: r.desk.scope.accepted_at, total: r.desk.scope.total, payment: r.desk.scope.payment } : undefined }).filter(([, v]) => v != null));
    keep.erased = { at: new Date().toISOString(), by: clip(by, 60), reason: clip(reason, 120) };
    await q(`UPDATE customer_requests SET contact = 'erased', email = NULL, details = '[Personal details erased: ' || $2 || '. Money records kept as the law requires.]',
      transcript = '[]'::jsonb, notes = '', brief = NULL, brief_files = '{}'::jsonb, design_refs = '[]'::jsonb, draft_md = NULL, came_from = NULL,
      desk = $3::jsonb, greetings_off = true, updated_at = now() WHERE id = $1`, [id, clip(reason, 120), JSON.stringify(keep)]);
    done.kept_for_tax++;
  }
  return done;
}

// ---------- Retention: what is due, approved by Ridwan before anything is deleted ----------
export async function retentionDue(now = new Date()) {
  await ensureSchema();
  const R = (await dpSettings()).retention;
  const leads = await q(`SELECT id, name, interest, created_at FROM customer_requests WHERE quote_amount IS NULL AND jsonb_array_length(payments) = 0 AND status <> 'won'
    AND NOT (desk ? 'erased') AND created_at < $1::timestamptz - ($2 || ' months')::interval ORDER BY id LIMIT 500`, [now.toISOString(), String(R.lead_months)]);
  const unpaid = await q(`SELECT id, name, interest, created_at FROM customer_requests WHERE quote_amount IS NOT NULL AND jsonb_array_length(payments) = 0
    AND NOT (desk ? 'erased') AND created_at < $1::timestamptz - ($2 || ' months')::interval ORDER BY id LIMIT 500`, [now.toISOString(), String(R.unpaid_months)]);
  // Files: counted from delivery (design done, or website live). Ticked "Save my files for future work": files_months
  // from delivery or their last "keep 24 more months", and never while their website is still hosted with us.
  // Not ticked: files_short_months from delivery.
  const files = await q(`SELECT id, name, interest, updated_at AS created_at FROM customer_requests
    WHERE (job_stage = 'done' OR project_stage = 'live') AND NOT (desk ? 'files_cleared') AND NOT (desk ? 'erased')
    AND (brief_files <> '{}'::jsonb OR design_refs <> '[]'::jsonb OR desk ? 'files')
    AND CASE WHEN COALESCE(desk->'keep_files'->>'on', 'false') = 'true'
      THEN (renewal_due IS NULL OR renewal_due < $1::date)
        AND GREATEST(updated_at, COALESCE((desk->'keep_files'->>'renewed')::timestamptz, updated_at)) < $1::timestamptz - ($2 || ' months')::interval
      ELSE (project_stage IS DISTINCT FROM 'live' OR renewal_due IS NULL OR renewal_due < $1::date)
        AND updated_at < $1::timestamptz - ($3 || ' months')::interval END
    ORDER BY id LIMIT 500`, [now.toISOString(), String(R.files_months), String(R.files_short_months)]);
  const finished = await q(`SELECT id, name, interest, created_at FROM customer_requests WHERE jsonb_array_length(payments) > 0 AND NOT (desk ? 'erased')
    AND (renewal_due IS NULL OR renewal_due < $1::date) AND updated_at < $1::timestamptz - ($2 || ' months')::interval ORDER BY id LIMIT 500`, [now.toISOString(), String(R.delivered_months)]);
  const row = (x) => ({ id: x.id, ref: reference(x.id), name: x.name, interest: x.interest, since: String(x.created_at instanceof Date ? x.created_at.toISOString() : x.created_at).slice(0, 10) });
  return { made: now.toISOString(), leads: leads.map(row), unpaid: unpaid.map(row), files: files.map(row), finished: finished.map(row) };
}
/** The monthly run (1st of the month): saves the list and emails Ridwan; nothing is deleted until he approves. */
export async function monthlyRetention(now = new Date()) {
  const due = await retentionDue(now);
  await setMeta("retention_due", JSON.stringify(due));
  const n = due.leads.length + due.unpaid.length + due.files.length + due.finished.length;
  if (n) {
    const { alert } = await import("./alerts.mjs");
    await alert("compliance", `Data to review for deletion: ${n}`, `<p>Old leads ${due.leads.length}, unpaid orders ${due.unpaid.length}, uploaded files ${due.files.length}, finished orders' personal details ${due.finished.length}.</p><p>Nothing is deleted until you approve: Admin → Settings → Data protection → Retention.</p>`).catch(() => {});
  }
  return n;
}
export async function savedDue() { try { return JSON.parse((await getMeta(["retention_due"])).retention_due || "null"); } catch { return null; } }
/** Ridwan approves one group. Leads and unpaid orders are deleted; files are removed; finished orders keep money records. */
export async function approveRetention(group, by = "Owner", now = new Date()) {
  const fresh = await retentionDue(now);        // checked again now, so nothing that changed since is touched
  const list = fresh[group];
  if (!Array.isArray(list)) throw bad("Unknown group");
  const ids = list.map((x) => x.id);
  let n = 0;
  if (group === "files") {
    for (const id of ids) {
      await Promise.all([deleteFiles(`briefs/${id}/`), deleteFiles(`design-refs/${id}/`), deleteFiles(`changes/${id}/`)]).catch(() => {});
      await q(`UPDATE customer_requests SET brief_files = '{}'::jsonb, design_refs = '[]'::jsonb, desk = (desk - 'files') || $2::jsonb WHERE id = $1`, [id, JSON.stringify({ files_cleared: { at: now.toISOString(), by } })]);
      n++;
    }
  } else { const r = await eraseRecords(ids, by, `kept longer than the retention period (${group})`); n = r.deleted + r.kept_for_tax; }
  await setMeta("retention_due", JSON.stringify({ ...fresh, [group]: [] }));
  return { group, done: n };
}

// ---------- Breach log ----------
export const BREACH_STEPS = [
  ["contain", "Stop it: change passwords and keys, lock the account or close the gap"],
  ["assess", "Work out what data, whose, how many people, and the risk to them"],
  ["evidence", "Keep evidence: screenshots, logs, emails, times"],
  ["ndpc", "Report to the NDPC if required (within 72 hours of finding it)"],
  ["people", "Tell the people affected without undue delay if it is likely to put them at high risk"],
  ["partners", "Tell affected partners (Paystack, store owners) if their data or accounts are involved"],
  ["fix", "Fix the cause so it can't happen again"],
  ["review", "Write what you learned and update this log"],
];
const deadline = (found) => new Date(new Date(found).getTime() + 72 * 3600 * 1000).toISOString();
export async function listBreaches() {
  await schema();
  return (await q(`SELECT * FROM breaches ORDER BY (status = 'open') DESC, found_at DESC LIMIT 200`)).map((b) => ({ ...b, deadline: deadline(b.found_at) }));
}
export async function saveBreach(b = {}) {
  await schema();
  const title = clip(b.title, 120); if (title.length < 3) throw bad("Give it a short title (e.g. Staff phone lost).");
  const found = b.found_at ? new Date(b.found_at) : new Date(); if (Number.isNaN(found.getTime())) throw bad("When was it found?");
  const steps = Object.fromEntries(BREACH_STEPS.map(([k]) => [k, Boolean(b.steps?.[k])]));
  const people = b.people === "" || b.people == null ? null : Math.max(0, Math.round(Number(b.people)) || 0);
  const vals = [title, found.toISOString(), clip(b.happened, 300), clip(b.what, 3000), clip(b.affected, 1000), clip(b.data_types, 500), people, clip(b.actions, 3000), JSON.stringify(steps),
    b.reported_at ? new Date(b.reported_at).toISOString() : null, b.status === "closed" ? "closed" : "open"];
  if (b.id) {
    const [r] = await q(`UPDATE breaches SET title=$2, found_at=$3, happened=$4, what=$5, affected=$6, data_types=$7, people=$8, actions=$9, steps=$10::jsonb, reported_at=$11, status=$12, updated_at=now() WHERE id=$1 RETURNING id`, [Number(b.id), ...vals]);
    if (!r) throw bad("Not found", 404);
    return r.id;
  }
  const [r] = await q(`INSERT INTO breaches (title, found_at, happened, what, affected, data_types, people, actions, steps, reported_at, status) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$11) RETURNING id`, vals);
  return r.id;
}

// ---------- Daily reminders (requests due, breach deadline, compliance dates) ----------
export async function dailyReminders(now = new Date()) {
  const lines = [];
  try {
    await schema();
    const today = day(now), soon = addDays(today, 5);
    const due = await q(`SELECT id, kind, due::text AS due FROM data_requests WHERE status = 'open' AND due <= $1 ORDER BY due`, [soon]);
    for (const d of due) lines.push(`Data request DR-${d.id} (${KINDS[d.kind] || d.kind}) is due ${d.due <= today ? "<b>now</b>" : d.due}.`);
    const open = await q(`SELECT id, title, found_at, reported_at, steps FROM breaches WHERE status = 'open'`);
    for (const b of open) if (!b.reported_at && !b.steps?.ndpc) { const dl = deadline(b.found_at); lines.push(`Incident "${b.title}": check if it must be reported to the NDPC by <b>${dl.slice(0, 16).replace("T", " ")} UTC</b>.`); }
    const c = (await dpSettings()).compliance, soon30 = addDays(today, 30);
    for (const [k, label] of [["registration_renewal", "NDPC registration renewal"], ["audit_due", "Data protection audit return"]]) if (c[k] && c[k] <= soon30 && c[k] >= today) lines.push(`${label} due ${c[k]}.`);
    if (now.getUTCDate() === 1) await monthlyRetention(now);
    if (lines.length) { const { alert } = await import("./alerts.mjs"); await alert("compliance", "Data protection: things due", `<ul>${lines.map((l) => `<li>${l}</li>`).join("")}</ul><p>Admin → Settings → Data protection.</p>`); }
  } catch (e) { console.error("data protection reminders failed", e); }
  return lines.length;
}
export { maskContact };

// ---------- Data processing agreement for store customers (accepted by a private link) ----------
const SITE = () => (process.env.SITE_URL || process.env.URL || "https://www.sirraddo.com.ng").replace(/\/$/, "");
async function dpaText(r, extra = {}) {
  const { getDoc } = await import("./policies.mjs");
  const d = await getDoc("processor");
  const store = r.business || r.name;
  const fill = { store_name: store, version: d.version, date: new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Lagos" }), accepted_by: "____", accepted_at: "____", ...extra };
  return { body: d.body.replace(/\{(\w+)\}/g, (m, k) => (k in fill ? String(fill[k]) : m)), version: d.version };
}
/** The private link for a store owner to read and accept the agreement (made once, kept). */
export async function dpaLink(id) {
  const r = await getRequest(Number(id));
  if (!r) throw bad("Not found", 404);
  let t = r.desk?.dpa?.token;
  if (!t) {
    const { randomBytes } = await import("node:crypto");
    t = randomBytes(24).toString("base64url");
    await q(`UPDATE customer_requests SET desk = desk || $2::jsonb WHERE id = $1`, [r.id, JSON.stringify({ dpa: { ...(r.desk?.dpa || {}), token: t, sent_at: new Date().toISOString() } })]);
  }
  return { link: `${SITE()}/dpa?t=${t}`, status: r.desk?.dpa?.accepted_at ? "accepted" : "waiting", accepted: r.desk?.dpa?.accepted_at ? { at: r.desk.dpa.accepted_at, by: r.desk.dpa.accepted_by, version: r.desk.dpa.version } : null };
}
async function byDpaToken(t) {
  if (!/^[\w-]{30,64}$/.test(String(t || ""))) return null;
  await ensureSchema();
  const [r] = await q(`SELECT id FROM customer_requests WHERE desk->'dpa'->>'token' = $1`, [String(t)]);
  return r ? getRequest(r.id) : null;
}
export async function dpaView(t) {
  const r = await byDpaToken(t);
  if (!r) return null;
  const { toHtml } = await import("./policies.mjs");
  if (r.desk.dpa.accepted_at) return { accepted: true, html: toHtml(r.desk.dpa.copy || ""), at: r.desk.dpa.accepted_at, by: r.desk.dpa.accepted_by, store: r.business || r.name };
  const { body } = await dpaText(r);
  return { accepted: false, html: toHtml(body), store: r.business || r.name };
}
export async function dpaAccept(t, { name, agree } = {}, ip = "") {
  const r = await byDpaToken(t);
  if (!r) throw bad("Link not found.", 404);
  if (r.desk.dpa.accepted_at) return { already: true };
  name = clip(name, 80);
  if (name.length < 3) throw bad("Type your full name.");
  if (agree !== true) throw bad("Tick the box to accept.");
  const at = new Date();
  const when = at.toLocaleString("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const { body, version } = await dpaText(r, { accepted_by: name, accepted_at: when });
  const { createHash } = await import("node:crypto");
  const ipHash = ip ? createHash("sha256").update("dpa:" + ip).digest("hex").slice(0, 16) : null;
  await q(`UPDATE customer_requests SET desk = desk || $2::jsonb WHERE id = $1`, [r.id, JSON.stringify({ dpa: { ...r.desk.dpa, accepted_at: at.toISOString(), accepted_by: name, version, copy: body, ip_hash: ipHash } })]);
  const { addHistory } = await import("./desk.mjs");
  await addHistory(r.id, { what: "note", by: name, text: `Accepted the data processing agreement (version ${version}).` }).catch(() => {});
  return { ok: true };
}

// ---------- "Save my files for future work": the reminder 30 days before saved files are due, and the renewal ----------
import { createHmac as _hmac } from "node:crypto";
const KSECRET = () => process.env.CRON_SECRET || process.env.ADMIN_PASSWORD || "sirraddo";
export const keepToken = (id) => `${id}.${_hmac("sha256", KSECRET()).update(`keepfiles:${id}`).digest("hex").slice(0, 20)}`;
export function keepId(t) { const id = Number(String(t).split(".")[0]); return Number.isInteger(id) && keepToken(id) === String(t) ? id : null; }
const addMonths = (d, m) => { const x = new Date(d); x.setUTCMonth(x.getUTCMonth() + Number(m)); return x; };
/** Orders whose saved files fall due within 30 days (ticked, delivered, not hosted, not cleared). */
export async function keepFilesDueSoon(now = new Date()) {
  await ensureSchema();
  const R = (await dpSettings()).retention;
  const rows = await q(`SELECT id, GREATEST(updated_at, COALESCE((desk->'keep_files'->>'renewed')::timestamptz, updated_at)) AS since, desk->'keep_files'->>'renewed' AS renewed
    FROM customer_requests WHERE (job_stage = 'done' OR project_stage = 'live') AND COALESCE(desk->'keep_files'->>'on', 'false') = 'true'
    AND NOT (desk ? 'files_cleared') AND NOT (desk ? 'erased') AND (brief_files <> '{}'::jsonb OR design_refs <> '[]'::jsonb OR desk ? 'files')
    AND (renewal_due IS NULL OR renewal_due < $1::date) ORDER BY id LIMIT 200`, [now.toISOString()]);
  return rows.map((x) => ({ id: x.id, renewed: x.renewed || "", due: addMonths(x.since, R.files_months) }))
    .filter((x) => x.due > now && x.due - now <= 30 * 86400000);
}
/** The customer pressed "Keep my files 24 more months": counted again from today. */
export async function renewKeepFiles(id, now = new Date()) {
  const { getRequest } = await import("./store.mjs");
  const r = await getRequest(id);
  if (!r || r.desk?.erased || r.desk?.files_cleared || r.desk?.keep_files?.on !== true) return null;
  const at = now.toISOString();
  await (await import("./desk.mjs")).setDesk(id, { keep_files: { ...r.desk.keep_files, on: true, renewed: at } });
  await (await import("./policies.mjs")).recordConsent({ form: "files:keep-renewed", requestId: id, contact: r.contact, consent: { keep_files: true, at } }).catch(() => {});
  return addMonths(at, (await dpSettings()).retention.files_months);
}

// 🗄️ Lets a restore create this table before putting rows back.
export const ensureTables = () => schema();
