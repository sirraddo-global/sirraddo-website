// 🎫 Support (Phase 8): tickets the customer opens from their private order link (/track?t=…), your replies from
// admin (they get an email with the link), open / closed; and an FAQ you edit in admin, shown at /help, with a few
// "common questions" on the order forms.
import { q, ensureSchema, getMeta, setMeta, getByDocToken, getRequest, reference, esc, customerEmail, customerEmailConfigured, sendCustomerEmail } from "./store.mjs";

const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });
const clip = (v, n) => String(v ?? "").replace(/[\u0000-\u0008\u000b-\u001f<>]/g, " ").replace(/[ \t]+/g, " ").trim().slice(0, n);
let ready = false;
async function schema() {
  if (ready) return;
  await ensureSchema();
  await q(`CREATE TABLE IF NOT EXISTS tickets (id SERIAL PRIMARY KEY, request_id INTEGER NOT NULL, subject TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'open',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), waiting_on TEXT NOT NULL DEFAULT 'us', closed_by TEXT)`);
  await q(`CREATE TABLE IF NOT EXISTS ticket_messages (id SERIAL PRIMARY KEY, ticket_id INTEGER NOT NULL, from_customer BOOLEAN NOT NULL, by_name TEXT, text TEXT NOT NULL, at TIMESTAMPTZ NOT NULL DEFAULT now())`);
  await q(`CREATE INDEX IF NOT EXISTS tickets_request ON tickets (request_id)`);
  ready = true;
}
export const TICKET_NO = (id) => `T-${String(id).padStart(4, "0")}`;

async function withMessages(tickets) {
  if (!tickets.length) return [];
  const msgs = await q(`SELECT id, ticket_id, from_customer, by_name, text, at FROM ticket_messages WHERE ticket_id = ANY($1) ORDER BY at, id`, [tickets.map((t) => t.id)]);
  return tickets.map((t) => ({ ...t, no: TICKET_NO(t.id), messages: msgs.filter((m) => m.ticket_id === t.id).map(({ ticket_id, ...m }) => m) }));
}

// ---------- Customer side (private order link) ----------
async function byToken(t) {
  const r = await getByDocToken(String(t || "").slice(0, 100)).catch(() => null);
  if (!r) throw bad("This link is not valid.", 404);
  return r;
}
/** The customer's tickets (staff names show as "SIRRADDO"). */
export async function customerTickets(t) {
  await schema();
  const r = await byToken(t);
  const list = await withMessages(await q(`SELECT id, subject, status, created_at, updated_at, waiting_on FROM tickets WHERE request_id = $1 ORDER BY updated_at DESC LIMIT 20`, [r.id]));
  return list.map((x) => ({ ...x, messages: x.messages.map((m) => ({ from_customer: m.from_customer, by: m.from_customer ? "You" : "SIRRADDO", text: m.text, at: m.at })) }));
}
export async function openTicket(t, { subject, text } = {}) {
  await schema();
  const r = await byToken(t);
  const s = clip(subject, 120), body = clip(text, 2000);
  if (!body || body.length < 3) throw bad("Tell us what you need help with.");
  const [{ n }] = await q(`SELECT count(*)::int AS n FROM tickets WHERE request_id = $1 AND status = 'open'`, [r.id]);
  if (n >= 5) throw bad("You already have 5 open tickets. Please reply on one of them.");
  const [tk] = await q(`INSERT INTO tickets (request_id, subject) VALUES ($1, $2) RETURNING id`, [r.id, s || body.slice(0, 60)]);
  await q(`INSERT INTO ticket_messages (ticket_id, from_customer, by_name, text) VALUES ($1, true, $2, $3)`, [tk.id, clip(r.name, 60), body]);
  await tellOwner(r, tk.id, s || body.slice(0, 60), body, true);
  return customerTickets(t);
}
export async function customerReply(t, ticketId, text) {
  await schema();
  const r = await byToken(t);
  const body = clip(text, 2000);
  if (!body) throw bad("Type your message.");
  const [tk] = await q(`SELECT id, subject FROM tickets WHERE id = $1 AND request_id = $2`, [Number(ticketId), r.id]);
  if (!tk) throw bad("Ticket not found.", 404);
  await q(`INSERT INTO ticket_messages (ticket_id, from_customer, by_name, text) VALUES ($1, true, $2, $3)`, [tk.id, clip(r.name, 60), body]);
  await q(`UPDATE tickets SET status = 'open', waiting_on = 'us', updated_at = now(), closed_by = NULL WHERE id = $1`, [tk.id]);
  await tellOwner(r, tk.id, tk.subject, body, false);
  return customerTickets(t);
}
async function tellOwner(r, id, subject, text, isNew) {
  const { alert } = await import("./alerts.mjs");
  await alert("ticket", `${isNew ? "New support ticket" : "Reply on ticket"} ${TICKET_NO(id)} · ${r.name}`, `<p><b>${esc(subject)}</b> (${esc(reference(r.id))} · ${esc(r.interest)})</p><p style="white-space:pre-wrap">${esc(text)}</p><p>Reply in Admin → Questions → 🎫 Support tickets.</p>`).catch(() => {});
}

// ---------- Admin side ----------
export async function adminTickets({ status = "open", requestId } = {}) {
  await schema();
  const where = []; const params = [];
  if (status === "open" || status === "closed") { params.push(status); where.push(`t.status = $${params.length}`); }
  if (requestId) { params.push(Number(requestId)); where.push(`t.request_id = $${params.length}`); }
  const rows = await q(`SELECT t.id, t.request_id, t.subject, t.status, t.created_at, t.updated_at, t.waiting_on, t.closed_by, r.name, r.business, r.interest
    FROM tickets t JOIN customer_requests r ON r.id = t.request_id ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY (t.waiting_on = 'us' AND t.status = 'open') DESC, t.updated_at DESC LIMIT 200`, params);
  const [c] = await q(`SELECT count(*) FILTER (WHERE status = 'open')::int AS open, count(*) FILTER (WHERE status = 'open' AND waiting_on = 'us')::int AS waiting FROM tickets`);
  return { tickets: (await withMessages(rows)).map((t) => ({ ...t, ref: reference(t.request_id) })), counts: c };
}
export async function staffReply(id, text, by = "SIRRADDO", { close = false } = {}) {
  await schema();
  const body = clip(text, 4000);
  const [tk] = await q(`SELECT id, request_id, subject FROM tickets WHERE id = $1`, [Number(id)]);
  if (!tk) throw bad("Ticket not found.", 404);
  if (body) await q(`INSERT INTO ticket_messages (ticket_id, from_customer, by_name, text) VALUES ($1, false, $2, $3)`, [tk.id, clip(by, 60), body]);
  await q(`UPDATE tickets SET waiting_on = 'customer', updated_at = now(), status = $2, closed_by = $3 WHERE id = $1`, [tk.id, close ? "closed" : "open", close ? clip(by, 60) : null]);
  let emailed = false;
  if (body) {
    const r = await getRequest(tk.request_id);
    const to = r && customerEmail(r);
    if (to && customerEmailConfigured() && r.doc_token) {
      const { customerHtml, SITE } = await import("./automation.mjs");
      await sendCustomerEmail(to, `Re: ${tk.subject} (${TICKET_NO(tk.id)})`, customerHtml(r, [`<span style="white-space:pre-wrap">${esc(body)}</span>`,
        close ? "We've marked this as solved. If you still need help, just reply on your order page and it opens again." : "Reply on your order page:"], { url: `${SITE}/track?t=${encodeURIComponent(r.doc_token)}#help`, label: "Open my order page" }))
        .then(() => { emailed = true; }).catch((e) => console.error("ticket email failed", e?.message));
    }
  }
  return { emailed };
}
export async function setTicketStatus(id, status, by = "SIRRADDO") {
  await schema();
  const st = status === "closed" ? "closed" : "open";
  await q(`UPDATE tickets SET status = $2, closed_by = $3, updated_at = now() WHERE id = $1`, [Number(id), st, st === "closed" ? clip(by, 60) : null]);
}

// ---------- FAQ (editable) ----------
function defaultFaq(siteFaq) {
  return siteFaq.split(/\n\n(?=Q: )/).map((blk) => { const m = blk.match(/^Q: ([\s\S]*?)\nA: ([\s\S]*)$/); return m ? { q: m[1].trim(), a: m[2].trim() } : null; })
    .filter((x) => x && !/^(Agents:|SIRRADDO Invoices \(\/invoices\):)/.test(x.q)).map((x, i) => ({ ...x, on: true, common: i < 4 || /paid online but|change my mind/i.test(x.q) }));
}
export async function getFaq() {
  const m = await getMeta(["faq_list"]).catch(() => ({}));
  try { const l = JSON.parse(m.faq_list || "null"); if (Array.isArray(l)) return { list: l, custom: true }; } catch { /* default */ }
  const { SITE_FAQ } = await import("./site-faq.generated.mjs");
  return { list: defaultFaq(SITE_FAQ), custom: false };
}
export async function saveFaq(list) {
  if (!Array.isArray(list) || list.length > 120) throw bad("At most 120 questions.");
  const clean = list.map((x) => ({ q: clip(x?.q, 200), a: String(x?.a ?? "").replace(/[<>]/g, "").replace(/\r/g, "").trim().slice(0, 2000), on: x?.on !== false, common: Boolean(x?.common) })).filter((x) => x.q || x.a);
  for (const x of clean) if (!x.q || !x.a) throw bad("Each question needs both the question and the answer.");
  await setMeta("faq_list", JSON.stringify(clean));
  cache = null;
  return getFaq();
}
export async function resetFaq() { cache = null; await q(`DELETE FROM settings WHERE key = '_faq_list'`); return getFaq(); }
/** Add one question (from Admin → Questions, or what customers ask a lot). Starts your own list if needed. */
export async function addFaq({ q: qq, a, common } = {}) {
  const cur = await getFaq();
  return saveFaq([...cur.list, { q: qq, a, on: true, common: Boolean(common) }]);
}
/** The FAQ as text for the website chat and the Assistant: your edited list (shown ones) plus the agents' FAQ. */
let cache = null;
export async function faqText() {
  if (cache && Date.now() - cache.at < 60000) return cache.text;
  const { SITE_FAQ } = await import("./site-faq.generated.mjs");
  const f = await getFaq().catch(() => null);
  let text = SITE_FAQ;
  if (f?.custom) {
    // Agents' and SIRRADDO Invoices' questions come from their own pages and always reach the chat.
    const agents = SITE_FAQ.split(/\n\n(?=Q: )/).filter((b) => /^Q: (Agents:|SIRRADDO Invoices \(\/invoices\):)/.test(b));
    text = [...f.list.filter((x) => x.on).map((x) => `Q: ${x.q}\nA: ${x.a}`), ...agents].join("\n\n");
  }
  cache = { at: Date.now(), text };
  return text;
}
export function clearFaqCache() { cache = null; }
export async function allQuestions() { const f = await getFaq(); return { custom: f.custom, questions: f.list.filter((x) => x.on).map(({ q: qq, a }) => ({ q: qq, a })) }; }
export async function commonQuestions(n = 5) { return (await getFaq()).list.filter((x) => x.on && x.common).slice(0, n).map(({ q: qq, a }) => ({ q: qq, a })); }

const linkify = (s) => esc(s).replace(/\n/g, "<br>").replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1">$1</a>');
/** The FAQ part of /help. */
export async function faqHtml() {
  const list = (await getFaq()).list.filter((x) => x.on);
  return list.map((x, i) => `<details class="faq-item" id="q${i + 1}"><summary>${esc(x.q)}</summary><p>${linkify(x.a)}</p></details>`).join("\n");
}

// 🗄️ Lets a restore create this table before putting rows back.
export const ensureTables = () => schema();
