// Follow-up on unpaid orders and orders waiting on the customer (Settings → Order desk → Follow-up).
//  - Unpaid: an order with a price that isn't paid (and isn't delivered or lost), from its start time.
//  - Waiting: an order on "Waiting for customer", from when it went there (the reminder lists what is still missing).
// Reminders go after the hours you set (default 1 hour, 1 day, 3 days), at most 3 per order, by email (sent by itself)
// and/or WhatsApp (one tap from the Unpaid list: the system can't send WhatsApp by itself). Each has a button to this
// order's own payment page and a "stop reminders" link. Never to anyone who has paid, cancelled or opted out.
// Honest wording only: no fake urgency, no "only 2 left".
import { randomBytes } from "node:crypto";
import { q, ensureSchema, getMeta, setMeta, getRequest, listRequests, customerEmail, customerEmailConfigured, sendCustomerEmail, reference, ensureDocToken, esc } from "./store.mjs";
import { addHistory, setDesk, unpaid } from "./desk.mjs";
import { isQuick } from "./graphics.mjs";
import { balance } from "./docs.mjs";
import { greetName } from "./names.mjs";

const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });
const SITE = () => (process.env.URL || "https://www.sirraddo.com.ng").replace(/\/$/, "");
export const MAX_REMINDERS = 3;
const who = (r) => { const d = String(r.contact || "").replace(/\D/g, "").slice(-10); return d.length === 10 ? "p:" + d : "e:" + String(customerEmail(r) || r.contact || "").toLowerCase(); };

// ---------- Settings ----------
export const DEFAULT_FOLLOWUP = { on: true, hours: [1, 24, 72], channel: "both", waiting_on: true };
export async function followupSettings() {
  let s = {}; try { s = JSON.parse((await getMeta(["followup"])).followup || "{}") || {}; } catch { s = {}; }
  const hours = Array.isArray(s.hours) ? s.hours.map(Number).filter((h) => h > 0 && h <= 24 * 30).slice(0, MAX_REMINDERS) : DEFAULT_FOLLOWUP.hours;
  return { on: s.on !== false, hours: hours.length ? hours.sort((a, b) => a - b) : DEFAULT_FOLLOWUP.hours, channel: ["email", "whatsapp", "both"].includes(s.channel) ? s.channel : "both", waiting_on: s.waiting_on !== false };
}
export async function saveFollowup(input = {}) {
  const hours = String(Array.isArray(input.hours) ? input.hours.join(",") : input.hours ?? "").split(/[\s,]+/).filter(Boolean).map(Number);
  if (!hours.length || hours.some((h) => !(h > 0 && h <= 720))) throw bad("Hours after the order: e.g. 1, 24, 72 (from 1 to 720)");
  if (hours.length > MAX_REMINDERS) throw bad(`${MAX_REMINDERS} reminders at most`);
  const s = { on: input.on !== false, hours: hours.sort((a, b) => a - b), channel: ["email", "whatsapp", "both"].includes(input.channel) ? input.channel : "both", waiting_on: input.waiting_on !== false };
  await setMeta("followup", JSON.stringify(s));
  return s;
}

// ---------- Opt-out ----------
let ready = null;
async function schema() {
  await ensureSchema();
  if (!ready) ready = q(`CREATE TABLE IF NOT EXISTS reminder_optouts (who TEXT PRIMARY KEY, at TIMESTAMPTZ NOT NULL DEFAULT now())`).catch((e) => { ready = null; throw e; });
  return ready;
}
export async function optedOut(r) { await schema(); return Boolean(r.desk?.no_reminders) || (await q(`SELECT 1 FROM reminder_optouts WHERE who = $1`, [who(r)])).length > 0; }
async function stopToken(r) {
  if (r.desk?.stop_token) return r.desk.stop_token;
  const t = randomBytes(24).toString("base64url");
  await setDesk(r.id, { stop_token: t });
  return t;
}
export async function stopByToken(t) {
  if (!/^[A-Za-z0-9_-]{30,64}$/.test(String(t || ""))) return null;
  await schema();
  const [row] = await q(`SELECT id FROM customer_requests WHERE desk->>'stop_token' = $1`, [String(t)]);
  if (!row) return null;
  const r = await getRequest(row.id);
  await setDesk(r.id, { no_reminders: true });
  await q(`INSERT INTO reminder_optouts (who) VALUES ($1) ON CONFLICT DO NOTHING`, [who(r)]);
  await addHistory(r.id, { what: "optout", by: "Customer", text: "Asked for no more reminders" });
  return r;
}
export async function setStopped(id, on, by) {
  const r = await getRequest(id); if (!r) throw bad("Not found", 404);
  await setDesk(id, { no_reminders: Boolean(on) });
  if (!on) await q(`DELETE FROM reminder_optouts WHERE who = $1`, [who(r)]).catch(() => {});
  await addHistory(id, { what: "optout", by, text: on ? "Reminders stopped" : "Reminders allowed again" });
}

// ---------- Who is due ----------
const isUnpaidOrder = (r) => r.status !== "lost" && r.job_stage !== "done" && unpaid(r) && (isQuick(r.interest) || (r.payments || []).length === 0);
export function kindOf(r) {
  if (isUnpaidOrder(r)) return "unpaid";
  if (r.desk?.waiting && r.status !== "lost" && r.job_stage !== "done") return "waiting";
  return null;
}
export function dueInfo(r, s, now = Date.now()) {
  const kind = kindOf(r); if (!kind) return null;
  const sent = (r.desk?.reminders || []).filter((x) => x.kind === kind);
  const from = Date.parse(kind === "waiting" ? r.desk?.waiting_since || r.updated_at : r.created_at);
  const next = sent.length < Math.min(MAX_REMINDERS, s.hours.length) ? from + s.hours[sent.length] * 3600000 : null;
  return { kind, sent: sent.length, last: sent.length ? sent[sent.length - 1].at : null, next: next ? new Date(next).toISOString() : null, due: Boolean(next && next <= now) };
}

// ---------- The message ----------
async function messageFor(r, kind) {
  if (!r.doc_token) r = (await ensureDocToken(r.id)) || r;
  const stop = `${SITE()}/stop?t=${await stopToken(r)}`;
  const first = greetName(r.name || "");
  const pay = `${SITE()}/pay?t=${r.doc_token}`;
  const track = `${SITE()}/track?t=${r.doc_token}`;
  if (kind === "unpaid") {
    const amount = `₦${(balance(r) || 0).toLocaleString("en-NG")}`;
    return { r, link: pay, stop, subject: `Your ${r.interest} is waiting for payment (${reference(r.id)})`,
      paras: [`Hello ${first}, your ${r.interest} order is saved, and it is waiting for payment of ${amount} before we start.`, "If you have already paid, thank you, and please ignore this. If you have a question, just reply or message us on WhatsApp."],
      label: `Pay ${amount} for this order`,
      whatsapp: `Hello ${first}, your ${r.interest} order (${reference(r.id)}) is saved and waiting for payment of ${amount}. You can pay for this order here: ${pay}\nAlready paid? Thank you, please ignore this.\nNo more reminders: ${stop}` };
  }
  const { missingItems } = await import("./desk-care.mjs");
  const miss = missingItems(r).map((m) => m.label);
  const list = miss.length ? miss.map((m) => "• " + m).join("\n") : "the details we asked for on WhatsApp";
  return { r, link: track, stop, subject: `We're waiting for a few things for your ${r.interest} (${reference(r.id)})`,
    paras: [`Hello ${first}, to finish your ${r.interest} we still need: ${miss.length ? miss.join(", ") : "the details we asked for on WhatsApp"}.`, "Please send them on WhatsApp, or reply to this email. Thank you!"],
    label: "See your order",
    whatsapp: `Hello ${first}, to finish your ${r.interest} we still need:\n${list}\nPlease send them here. Your order: ${track}\nNo more reminders: ${stop}` };
}
// One reminder now (from the schedule, or "Remind now"). channel: "email" (sent here) or "whatsapp" (you send it; we
// record it and return the message). Returns { sent, whatsapp } or throws why not.
export async function remind(id, { channel = "email", by = "System", force = false, now = Date.now() } = {}) {
  let r = await getRequest(id); if (!r) throw bad("Not found", 404);
  const kind = kindOf(r);
  if (!kind) throw bad("Nothing to remind about: this order is paid, delivered or cancelled.");
  if (await optedOut(r)) throw bad("This customer asked for no more reminders.");
  const s = await followupSettings();
  const info = dueInfo(r, s, now);
  if (info.sent >= MAX_REMINDERS) throw bad(`${MAX_REMINDERS} reminders already sent for this order.`);
  if (!force && !info.due) throw bad("Not due yet.");
  const m = await messageFor(r, kind); r = m.r;
  if (channel === "email") {
    const to = customerEmail(r);
    if (!to) throw bad("No email for this customer: use WhatsApp.");
    if (!customerEmailConfigured()) throw bad("Customer emails aren't set up.");
    const { customerHtml } = await import("./automation.mjs");
    await sendCustomerEmail(to, m.subject, customerHtml(r, m.paras, { url: m.link, label: m.label }) +
      `<p style="font-family:Arial,sans-serif;font-size:12px;color:#6B7280;text-align:center">Don't want reminders about this order? <a href="${esc(m.stop)}" style="color:#6B7280">Stop reminders</a></p>`);
  }
  const entry = { kind, channel, at: new Date(Math.max(Date.now(), now)).toISOString(), by };
  const fresh = await getRequest(id);
  await setDesk(id, { reminders: [...(fresh.desk?.reminders || []), entry], ...(kind === "unpaid" ? { pay_reminders: [...(fresh.desk?.pay_reminders || []), entry.at] } : {}) });
  await addHistory(id, { what: "reminder", by, text: `${kind === "unpaid" ? "Payment" : "Missing items"} reminder ${info.sent + 1} of ${MAX_REMINDERS} (${channel === "email" ? "email" : "WhatsApp"})` });
  return { sent: entry, whatsapp: channel === "whatsapp" ? m.whatsapp : null };
}

// ---------- The hourly run: emails due reminders by themselves ----------
export async function runFollowups(now = new Date()) {
  const s = await followupSettings();
  const out = { emailed: 0, whatsappDue: 0 };
  if (!s.on) return out;
  const all = await listRequests(5000);
  for (const r of all) {
    const info = dueInfo(r, s, now.getTime());
    if (!info || !info.due || (info.kind === "waiting" && !s.waiting_on)) continue;
    if (await optedOut(r).catch(() => true)) continue;
    if (s.channel !== "whatsapp" && customerEmail(r) && customerEmailConfigured()) {
      try { await remind(r.id, { channel: "email", now: now.getTime() }); out.emailed++; } catch (e) { if (!/Not due|already sent/.test(e.message)) console.error("reminder failed", r.id, e.message); }
    } else out.whatsappDue++; // shows on the Unpaid list for one tap
  }
  return out;
}
// The Unpaid / waiting list for admin, with what was sent and what is next.
export async function followupList() {
  const s = await followupSettings();
  const all = await listRequests(5000), out = [];
  for (const r of all) {
    const info = dueInfo(r, s); if (!info) continue;
    out.push({ id: r.id, name: r.name, interest: r.interest, contact: r.contact, email: customerEmail(r) || "", amount: balance(r) || 0, created_at: r.created_at, ...info,
      stopped: await optedOut(r).catch(() => false), reminders: (r.desk?.reminders || []).slice(-6) });
  }
  return { settings: s, list: out.sort((a, b) => Number(b.due) - Number(a.due) || String(a.next || "z").localeCompare(String(b.next || "z"))) };
}

// 🗄️ Lets a restore create this table before putting rows back.
export const ensureTables = () => schema();
