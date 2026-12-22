// Everything that runs by itself: status rules on every change, customer emails, and the daily run
// (morning summary with one-tap WhatsApp links, reminders, client site checks, Monday report + backup).
import tls from "node:tls";
import { quickByInterest, addWorkdays, isQuick } from "./graphics.mjs";
import { servicesOf, addPeriod } from "./services.mjs";
import { randomBytes } from "node:crypto";
import {
  listRequests, getRequest, updateRequest, ensureDocToken, getSettings, markSent, setSiteCheck, listUnansweredSince,
  sendEmail, emailConfigured, sendCustomerEmail, customerEmailConfigured, customerEmail, esc, waLink, cleanup, reference, setMeta, claimMeta , emailUsage, countRefused, cleanupRefused, q } from "./store.mjs";
import { paystackConfigured, payLink, amountDue, depositOf, depositPct } from "./paystack.mjs";
import { dailyHosting, hostingRef } from "./golive.mjs";
import { reconcileOrders } from "./shop.mjs";
import { monthlyReports, cleanupStats } from "./stats.mjs";
import { weeklyBackup } from "./backup.mjs";
import { FUNCTION_BUDGET_MS, deleteOldChatFiles } from "./platform.mjs";
import { handoverChecklist } from "./handover-check.mjs";
import { clientReviewUrl } from "./reviews.mjs";
import { sendBatch as sendGreetingBatch, occurrences, getConfig as getGreetingConfig } from "./greetings.mjs";
const todayIso = () => new Date(Date.now() + 3600 * 1000).toISOString().slice(0, 10);
const addDaysIso = (d, n) => { const t = new Date(d + "T12:00:00Z"); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
import { openChangeCounts } from "./changes.mjs";
import { buildDoc, naira, balance } from "./docs.mjs";
import { generateDraft } from "./drafts.mjs";

import { SITE_URL } from "../../site.config.mjs";
import { greetName } from "./names.mjs";
export const SITE = (process.env.SITE_URL || SITE_URL).replace(/\/$/, "");
const DEFAULT_RENEWAL = { "Starter website": 25000, "Business website": 40000 };

// ---------- Dates (Lagos) ----------
export function todayLagos(now = new Date()) {
  return new Date(now.getTime() + 60 * 60 * 1000).toISOString().slice(0, 10); // Lagos = UTC+1, no DST
}
export function addDays(dateStr, n) {
  const d = new Date(dateStr + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
// Same day next year (29 Feb -> 28 Feb).
export function addYear(dateStr) {
  const [y, m, d] = String(dateStr).slice(0, 10).split("-");
  return `${Number(y) + 1}-${m}-${m === "02" && d === "29" ? "28" : d}`;
}
export function daysBetween(from, to) {
  return Math.round((Date.parse(to + "T12:00:00Z") - Date.parse(from + "T12:00:00Z")) / 86400000);
}
const niceDate = (d) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

// ---------- Message templates (same defaults as the admin page; Settings can override) ----------
export const TEMPLATES = {
  tpl_new: "Hello {name}, this is SIRRADDO GLOBAL LIMITED. Thank you for your interest in our {package} package. Could you tell us a bit more about your business so we can get started?",
  tpl_quoted: "Hello {name}, following up on your {package} quote of {amount}. To start, we need a {deposit_pct} deposit of {deposit}, and the balance when your site is ready. Any questions, just ask.",
  tpl_brief: "Hello {name}, thank you for your deposit! Please fill in your project details here: {brief_link}\nIt takes about 10-15 minutes, and you can save and finish later with the same link.",
  tpl_invoice: "Hello {name}, here is your invoice for the {package} package. Total: {amount}. Paid: {paid}. Balance: {balance}. View or save it here: {doc_link}\nPay online: {pay_link}",
  tpl_preview: "Hello {name}, your website preview is ready! Please look through every page here: {preview_link}\nAt the bottom you can approve it or tell us what to change.",
  tpl_renewal: "Hello {name}, your website renewal of {renewal_amount} is due on {renewal_due}. It covers your domain, hosting, SSL, business email and backups. Please let us know once you have paid so everything keeps running.\nPay online: {pay_link}",
  tpl_review: "Hello {name}, thank you for choosing SIRRADDO! If you are happy with your website, would you rate us? It takes a minute, and you can add your photo or logo: {review_link}",
};
const projectPaid = (r) => (r.payments || []).filter((p) => !p.kind || p.kind === "project").reduce((s, p) => s + Number(p.amount || 0), 0);

export function fill(text, r, extra = {}) {
  const q = r.quote_amount;
  const pay = r.doc_token && paystackConfigured() ? payLink(r) : "";
  if (!pay && !extra.pay_link) text = text.split("\n").filter((l) => !l.includes("{pay_link}")).join("\n"); // no online payment yet
  const vals = {
    name: greetName(r.name || ""), package: r.interest, amount: naira(q),
    deposit: q ? naira(depositOf(r)) : "-", deposit_pct: depositPct(r) + "%", paid: naira(projectPaid(r)), balance: naira(balance(r)),
    renewal_amount: naira(r.renewal_amount), renewal_due: r.renewal_due ? niceDate(r.renewal_due) : "-",
    brief_link: r.brief_token ? `${SITE}/brief?t=${r.brief_token}` : "", doc_link: "",
    preview_link: r.preview_token ? `${SITE}/preview?t=${r.preview_token}` : "", website: r.website_url || "", pay_link: pay, ...extra,
  };
  return text.replace(/\{(\w+)\}/g, (m, k) => (k in vals ? vals[k] : m));
}
const docLink = (r, type, sid) => `${SITE}/doc?t=${r.doc_token}&type=${type}${sid ? "&s=" + sid : ""}`;
function waUrl(r, text) {
  const base = waLink(r.contact);
  return base ? `${base}?text=${encodeURIComponent(text)}` : null;
}

// ---------- Rules applied after every admin change ----------
// Returns the extra fields to save (or null). Never undoes what you set by hand.
export function rulesAfterUpdate(row, changed) {
  const f = {};
  const today = todayLagos();
  const open = row.status === "new" || row.status === "contacted";
  // Quote entered on an open lead -> quoted, follow up in 3 days.
  if ("quote_amount" in changed && row.quote_amount != null && open) {
    f.status = "quoted";
    if (!row.follow_up_on || row.follow_up_on < addDays(today, 3)) f.follow_up_on = addDays(today, 3);
  }
  // Deposit reaches 70% (or any payment without a quote) -> won, with the job's defaults.
  if ("payments" in changed && row.status !== "won" && row.status !== "lost") {
    const paid = projectPaid(row);
    const reached = paid > 0 && (row.quote_amount ? paid >= depositOf(row) : true);
    if (reached) {
      f.status = "won";
      if (row.renewal_amount == null && DEFAULT_RENEWAL[row.interest]) f.renewal_amount = DEFAULT_RENEWAL[row.interest];
      const quick = quickByInterest(row.interest);
      if (quick) {
        f.follow_up_on = today; // quick service: its details came with the order, so it's ready to start today
        // Promised delivery date (shown to the customer on /track). Same-day extra: today if paid by 12 noon.
        if (!row.deliver_by) {
          const hour = new Date(Date.now() + 3600 * 1000).getUTCHours();
          // Rush add-ons (admin → Prices & add-ons) set it: 0 = same day (if paid by 12 noon), N = N working days.
          const rush = Number.isInteger(row.desk?.rush_days) ? row.desk.rush_days : /^Extras:.*Same-day delivery/m.test(row.details || "") ? 0 : null;
          f.deliver_by = rush === 0 ? (hour < 12 ? today : addWorkdays(today, 1))
            : rush ? addWorkdays(today, Math.min(rush, quick.workdays || 3))
            : addWorkdays(today, quick.workdays || 3);
        }
        // Yearly / monthly ones (mini website, domain + email, QR menu, monthly posts): add the renewal once.
        if (quick.recurring && !servicesOf(row).some((x) => x.name === quick.interest)) {
          f.services = [...servicesOf(row), {
            id: randomBytes(5).toString("hex"), name: quick.interest, amount: quick.recurring.amount, period: quick.recurring.period,
            next_due: addPeriod(today, quick.recurring.period), active: true, started: today,
          }];
          // Mini website with their own domain: the domain + business email renews yearly too.
          const ad = row.desk?.address;
          if (ad?.type === "own" && ad.price && !f.services.some((x) => /^Own domain/.test(x.name))) {
            f.services.push({ id: randomBytes(5).toString("hex"), name: `Own domain (${ad.tld}) + business email`, amount: ad.price, period: "yearly", next_due: addPeriod(today, "yearly"), active: true, started: today });
          }
        }
      } else {
        if (!row.project_stage) f.project_stage = "content";
        f.follow_up_on = row.brief_submitted_at ? null : addDays(today, 2); // chase the project form
      }
    }
  }
  // Quick service delivered: no more follow-ups; if it was late, note the 20% off promise for their next order.
  if ("job_stage" in changed && row.job_stage === "done") {
    f.follow_up_on = null;
    if (row.status !== "won" && row.status !== "lost") f.status = "won"; // delivered = a customer
    if (row.deliver_by && today > row.deliver_by && !/Delivered late/.test(row.notes || "")) {
      f.notes = `${row.notes ? row.notes + "\n" : ""}Delivered late (${today}, promised ${row.deliver_by}): owes 20% off their next order.`;
    }
  }
  // Marked won or lost by hand -> no more lead follow-ups.
  if ("status" in changed && (changed.status === "won" || changed.status === "lost") && row.follow_up_on && !f.follow_up_on) {
    if (changed.status === "lost" || row.brief_submitted_at) f.follow_up_on = null;
  }
  // Went live -> live date today, renewal a year on.
  if ("project_stage" in changed && row.project_stage === "live") {
    if (!row.live_on) f.live_on = today;
    if (!row.renewal_due) f.renewal_due = addYear(row.live_on || today);
    f.follow_up_on = null;
  }
  return Object.keys(f).length ? f : null;
}

export async function applyRules(row, changed) {
  const extra = rulesAfterUpdate(row, changed);
  if (!extra) return row;
  return (await updateRequest(row.id, extra)) || row;
}

// ---------- Automatic emails to customers (only when LEAD_EMAIL_FROM is set) ----------
export function customerHtml(r, paragraphs, button) {
  return `<div style="font-family:Arial,Helvetica,sans-serif;color:#1B2433;font-size:15px;line-height:1.55;max-width:560px">
    <div style="font-weight:900;font-size:22px;letter-spacing:-1px"><span style="color:#13254F">SI</span><span style="color:#D9A21B">RR</span><span style="color:#13254F">A</span><span style="color:#D9A21B">DD</span><span style="color:#13254F">O</span></div>
    <div style="font-weight:700;font-size:8px;letter-spacing:4px;color:#13254F;margin-bottom:16px">GLOBAL LIMITED</div>
    <p>Hello ${esc(greetName(r.name || ""))},</p>
    ${paragraphs.map((p) => `<p>${p}</p>`).join("")}
    ${button ? `<p><a href="${button.url}" style="display:inline-block;background:#D9A21B;color:#13254F;font-weight:700;text-decoration:none;padding:12px 18px;border-radius:10px">${esc(button.label)}</a></p>` : ""}
    <p>Questions? Reply to this email or <a href="https://wa.me/2349011653172">WhatsApp us</a>.</p>
    <p style="color:#4A5568;font-size:12px">SIRRADDO GLOBAL LIMITED · RC 9939920 · Ibadan, Nigeria</p></div>`;
}


// The "finish your project details" reminder: progress bar, minutes left and the link.
async function formReminder(r) {
  const { getBrief } = await import("./store.mjs");
  const { briefProgress, kindFor } = await import("./brief-schema.mjs");
  const full = await getBrief(r.brief_token).catch(() => null);
  const p = briefProgress(kindFor(r.interest), full?.brief || {}, full?.brief_files || {});
  const url = `${SITE}/brief?t=${r.brief_token}`;
  const bar = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:360px;margin:6px 0 4px"><tr><td style="background:#EEF1F6;border-radius:99px;height:12px;padding:0"><div style="width:${Math.max(4, p.pct)}%;background:#D9A21B;height:12px;border-radius:99px"></div></td></tr></table><div style="font-size:13px;color:#4A5568">${p.pct}% done · about ${p.minutes} minutes left</div>`;
  if (r.brief_saved_at && p.done > 0) {
    return [`You're ${p.pct}% done: about ${p.minutes} minutes to finish`, customerHtml(r, [
      "Great start on your project details! Here's where you are:", bar,
      "Your answers are saved: open the same link and carry on where you stopped. Tip: tap “Add products from photos” and let “✨ Write it for me” fill in names and descriptions.",
      "As soon as you send it, we start building your website.",
    ], { url, label: "Finish my details" })];
  }
  return ["Your website is waiting for your details", customerHtml(r, [
    "We're ready to start your website as soon as we have your project details.",
    `It takes about 10–15 minutes on your phone, one short step at a time. Anything you told our assistant is already filled in for you, and you can save and finish later.`,
  ], { url, label: "Fill in my project details" })];
}

export async function sendOnce(r, key, subject, html) {
  const to = customerEmail(r);
  if (!to || !customerEmailConfigured() || (r.auto_sent || {})[key]) return false;
  await sendCustomerEmail(to, subject, html);
  await markSent(r.id, key);
  r.auto_sent = { ...(r.auto_sent || {}), [key]: new Date().toISOString() };
  return true;
}

// "We got your request" — right after a website form or the AI saves a new request.
export async function acknowledgeLead(r) {
  try {
    return await sendOnce(r, "ack", `We received your request (${reference(r.id)})`, customerHtml(r, [
      `Thank you for contacting SIRRADDO GLOBAL LIMITED about <b>${esc(r.interest)}</b>.`,
      `Your reference is <b>${reference(r.id)}</b>. We will contact you on WhatsApp shortly, usually the same working day.`,
    ]));
  } catch (err) {
    console.error("ack email failed", err);
    return false;
  }
}

// The project form link, as soon as it exists.
export async function emailBriefLink(r) {
  if (!r.brief_token || isQuick(r.interest) || r.brief_submitted_at || (r.project_stage && r.project_stage !== "content")) return false;
  try {
    return await sendOnce(r, "brief-link", "Next step: your project details", customerHtml(r, [
      "Thank you for your deposit. To build your website we need a few details: your business information, pages, photos and logo.",
      "It takes about 10–15 minutes, and you can save and finish later with the same link.",
    ], { url: `${SITE}/brief?t=${r.brief_token}`, label: "Fill in my project details" }));
  } catch (err) {
    console.error("brief email failed", err);
    return false;
  }
}

// ---------- Client website checks ----------
function sslExpiry(host) {
  return new Promise((resolve) => {
    const socket = tls.connect({ host, port: 443, servername: host, timeout: 8000 }, () => {
      const cert = socket.getPeerCertificate();
      socket.end();
      resolve(cert && cert.valid_to ? new Date(cert.valid_to).toISOString().slice(0, 10) : null);
    });
    socket.on("error", () => resolve(null));
    socket.on("timeout", () => { socket.destroy(); resolve(null); });
  });
}

export async function checkSite(url) {
  let host;
  try { host = new URL(url).hostname; } catch { return { status: "invalid address", ssl: null }; }
  let status;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 10000);
    const res = await fetch(url, { method: "GET", redirect: "follow", signal: ctrl.signal, headers: { "User-Agent": "SIRRADDO site check" } });
    clearTimeout(timer);
    status = res.status < 400 ? "up" : `down (HTTP ${res.status})`;
  } catch (err) {
    status = err.name === "AbortError" ? "down (no answer in 10 s)" : "down (can't connect)";
  }
  const ssl = url.startsWith("https:") ? await sslExpiry(host) : null;
  return { status, ssl };
}

// ---------- The daily run ----------
function item(r, text, wa) {
  const link = wa ? waUrl(r, wa) : null;
  return `<li style="margin:6px 0"><b>${esc(r.name)}</b> · ${esc(r.interest)} · ${reference(r.id)}<br><span style="color:#4A5568">${text}</span>${link ? `<br><a href="${link}" style="color:#1F8A4C;font-weight:700">Send on WhatsApp ›</a>` : ""}</li>`;
}
// 💬 The day's website chats in a few lines: what kind of business, what they asked first, and whether a request was saved.
export async function chatSummary(now = new Date()) {
  const { listChats } = await import("./store.mjs");
  const { ANGLES } = await import("./explain.mjs");
  const since = now.getTime() - 86400000;
  const chats = (await listChats(200)).filter((c) => Date.parse(c.updated_at) > since);
  if (!chats.length) return [];
  const said = (c) => (Array.isArray(c.messages) ? c.messages : []).filter((m) => m.role === "user").map((m) => String(m.content || "").replace(/\[(photo|file)\] \S+/g, "").trim()).filter(Boolean);
  const leads = chats.filter((c) => c.lead_saved).length, failed = chats.filter((c) => c.fallbacks > 0).length;
  const head = `<li style="list-style:none"><b>${chats.length}</b> chat(s) · <b>${leads}</b> saved as a request${failed ? ` · ${failed} where the AI couldn't reply` : ""}. <a href="${SITE}/admin#chats">Read them in Admin → Chats</a></li>`;
  return [head, ...chats.slice(0, 12).map((c) => {
    const words = said(c), all = words.join(" ");
    const trade = ANGLES.find((a) => a.k.test(all))?.who;
    const first = (words[0] || "(photo only)").slice(0, 140);
    return `<li>${trade ? `<b>${esc(trade)}</b> · ` : ""}“${esc(first)}”${words.length > 1 ? ` <span style="color:#4A5568">+${words.length - 1} more</span>` : ""}${c.lead_saved ? " · ✅ request saved" : ""}</li>`;
  })];
}
const section = (title, items) => (items.length ? `<h3 style="margin:18px 0 6px;color:#13254F">${esc(title)} (${items.length})</h3><ul style="padding-left:18px;margin:0">${items.join("")}</ul>` : "");

// once: the scheduled run passes this, so customers and you get one set of reminders a day even if it is
// started twice (e.g. a retry).
export async function runDaily(now = new Date(), { once = false } = {}) {
  if (once && !(await claimMeta(`daily_lock:${todayLagos(now)}`, new Date().toISOString()))) return { skipped: "already ran today" };
  const started = Date.now();
  const budget = FUNCTION_BUDGET_MS(); // Netlify stops a run at 30 s: later steps wait for tomorrow if time runs short
  const today = todayLagos(now);
  const settings = await getSettings();
  const tpl = (k) => settings[k] || TEMPLATES[k];
  const all = await listRequests(5000);
  // A delivered job is never an open lead, even if its status was never set to won.
  const isOpen = (r) => r.status !== "won" && r.status !== "lost" && r.job_stage !== "done";
  const report = { emailed: false, customerEmails: 0, siteChecks: 0 };
  // 0. Paystack payments that were never recorded (page closed, webhook missed): record them before anything else.
  try {
    const ps = await import("./paystack.mjs");
    if (ps.paystackConfigured()) { const s = await ps.syncPayments({ days: 3 }); report.paystackRecovered = s.added.length; if (s.added.length) all.splice(0, all.length, ...(await listRequests(5000))); }
  } catch (e) { console.error("paystack sync failed", e); }

  // Order desk: gentle payment reminders for unpaid design orders (and, with alerts, deadlines in the next 24 hours).
  try { const { cleanupExpired } = await import("./videojobs.mjs"); report.videosRemoved = await cleanupExpired(now); } catch (e) { console.error("video cleanup failed", e); }
  try { const { monthlyUptimeReports } = await import("./uptime.mjs"); report.uptimeReports = await monthlyUptimeReports(now); } catch (e) { console.error("uptime reports failed", e); }
  try { const { dailyReminders } = await import("./dataprotect.mjs"); report.dataProtection = await dailyReminders(now); } catch (e) { console.error("data protection daily failed", e); }
  try { const { dailyDesk } = await import("./desk-care.mjs"); report.desk = await dailyDesk(all, now); } catch (e) { console.error("order desk daily failed", e); }
  // Daily backup on the server (database + uploaded files), kept for the days set in Settings.
  try { const { dailyLocalBackup } = await import("./backup.mjs"); report.localBackup = await dailyLocalBackup(now, Number(settings.backup_keep_days) || 14); if (report.localBackup?.errors?.length) { const { recordFailure } = await import("./alerts.mjs"); await recordFailure("backup", "Daily backup: " + report.localBackup.errors.join("; ")); } }
  catch (e) { console.error("daily backup failed", e); try { const { recordFailure } = await import("./alerts.mjs"); await recordFailure("backup", "Daily backup failed: " + e.message); } catch { /* ignore */ } }
  // 1. New in the last day
  const fresh = all.filter((r) => Date.parse(r.created_at) > now.getTime() - 86400000);
  // 2. Follow-ups due
  const due = all.filter((r) => isOpen(r) && r.follow_up_on && r.follow_up_on <= today);
  // 3. Won but project form not sent back after 2+ days
  const waitingForm = (r) => r.status === "won" && !isQuick(r.interest) && r.brief_token && !r.brief_submitted_at && (!r.project_stage || r.project_stage === "content");
  const formsWaiting = all.filter((r) => waitingForm(r) && r.follow_up_on && r.follow_up_on <= today);
  // 4. Balances owed on finished sites
  const owing = all.filter((r) => r.status === "won" && r.project_stage === "live" && (balance(r) || 0) > 0);
  // 5. Renewals due within 30 days or overdue
  const renewals = all.filter((r) => r.status === "won" && r.renewal_due && daysBetween(today, r.renewal_due) <= 30);
  // 6. Briefs received in the last day
  const briefs = all.filter((r) => r.brief_submitted_at && Date.parse(r.brief_submitted_at) > now.getTime() - 86400000);
  // 7. Leads gone quiet: open, no change for 14+ days, no follow-up date
  const stale = all.filter((r) => isOpen(r) && !r.follow_up_on && Date.parse(r.updated_at) < now.getTime() - 14 * 86400000);

  // Renewal invoices need a document link
  for (const r of renewals) if (!r.doc_token) Object.assign(r, (await ensureDocToken(r.id)) || {});

  // Automatic customer emails (skipped quietly when LEAD_EMAIL_FROM isn't set)
  if (customerEmailConfigured()) {
    for (const r of all) {
      try {
        // project form: link (if never emailed) and one reminder 2 days later
        if (waitingForm(r)) {
          if (await emailBriefLink(r)) report.customerEmails++;
          // Friendly reminders, 2 and 6 days after the link (or after they last saved): how far they are and
          // how long the rest takes. Two at most.
          const sentAt = (r.auto_sent || {})["brief-link"];
          const since = r.brief_saved_at || sentAt;
          const days = since ? (now.getTime() - Date.parse(since)) / 86400000 : 0;
          const first = (r.auto_sent || {})["brief-reminder"];
          const key = !first && days >= 2 ? "brief-reminder"
            : first && !(r.auto_sent || {})["brief-reminder-2"] && days >= 6 && now.getTime() - Date.parse(first) >= 3 * 86400000 ? "brief-reminder-2" : null;
          if (sentAt && key) {
            if (await sendOnce(r, key, ...(await formReminder(r)))) report.customerEmails++;
          }
        }
        // renewal: 30 days, 7 days, due day, 3 days overdue
        if (r.status === "won" && r.renewal_due && r.renewal_amount) {
          const d = daysBetween(today, r.renewal_due);
          const stage = d === 30 || (d < 30 && d > 7) ? "30" : d <= 7 && d > 0 ? "7" : d === 0 || (d < 0 && d > -3) ? "0" : d <= -3 ? "late" : null;
          if (stage && d <= 30) {
            const key = `renewal-${r.renewal_due}-${stage}`;
            const doc = buildDoc(r, "renewal", settings);
            const lead = stage === "late"
              ? `Your website renewal of <b>${naira(r.renewal_amount)}</b> was due on ${niceDate(r.renewal_due)}. Please pay soon so your website and email keep running.`
              : `Your website renewal of <b>${naira(r.renewal_amount)}</b> is due ${d === 0 ? "today" : `on ${niceDate(r.renewal_due)}`}. It covers your domain, hosting, SSL, business email and backups for another year.`;
            if (!doc.error && await sendOnce(r, key, stage === "late" ? "Your website renewal is overdue" : `Website renewal due ${d === 0 ? "today" : niceDate(r.renewal_due)}`,
              customerHtml(r, [lead], paystackConfigured() && amountDue(r, "renewal")
                ? { url: payLink(r, "renewal"), label: `Pay ${naira(r.renewal_amount)} online` }
                : { url: docLink(r, "renewal"), label: "View renewal invoice" }) +
                (paystackConfigured() ? `<p style="font-family:Arial,sans-serif;font-size:13px"><a href="${docLink(r, "renewal")}">View the renewal invoice</a></p>` : ""))) report.customerEmails++;
          }
        }
        // Smart quote: ONE reminder 2+ days after the quote summary while the lead is still "new"; never after unsubscribing.
        const sent = r.auto_sent || {};
        if (r.source === "smart-quote" && r.status === "new" && sent.quote && !sent["quote-reminder"] && !sent.unsub && daysBetween(todayLagos(new Date(sent.quote)), today) >= 2 && await (await import("./autopilot.mjs")).mayEmail(now)) {
          const Q = await import("./smartquote.mjs");
          const pkg = Object.values(await Q.packages()).find((p) => p.name === r.interest);
          if (pkg) {
            const e = Q.quoteEmail({ ...r, ref: reference(r.id) }, "reminder", { pkg }, SITE);
            if (await sendOnce(r, "quote-reminder", `Your website quote (${reference(r.id)})`, customerHtml(r, e.lines, e.button) + e.foot)) report.customerEmails++;
          }
        }
        // Website check: ONE follow-up 2+ days after the report email, only with consent, while still "new", never after
        // unsubscribing; only measured findings and map-based fixes (same as the report). A site with nothing to fix gets
        // no follow-up: there's nothing to follow up on.
        if (r.source === "site-check" && r.status === "new" && sent.check1 && !sent.check2 && !sent.unsub && r.desk?.sitecheck?.emailOk && (r.desk.sitecheck.fixes || []).length && daysBetween(todayLagos(new Date(sent.check1)), today) >= 2) {
          const P = await import("./autopilot.mjs");
          if (await P.mayEmail(now)) {
            const S = await import("./sitecheck.mjs"), Q = await import("./smartquote.mjs"), L = await import("../lead.mjs");
            const sc = r.desk.sitecheck;
            const html = L.checkEmail({ ...r, ref: reference(r.id) }, sc.result, sc.fixes || [], S.waText(r.name, sc.result), "follow-up", { customerHtml, SITE }, { reportHtml: S.reportHtml, unsubToken: Q.unsubToken });
            if (await sendOnce(r, "check2", "Your website check: a short follow-up", html)) report.customerEmails++;
          }
        }
        // Review request: when the site is live and fully paid (from the day it goes live), and ONE reminder 7 days later
        // if they haven't rated us yet; then nothing. Not for very old sites. Only approved reviews are ever shown.
        if (r.status === "won" && r.project_stage === "live" && r.live_on && balance(r) === 0) {
          const since = daysBetween(r.live_on, today), asked = (r.auto_sent || {})["review-ask"];
          const P = await import("./autopilot.mjs");
          if (since >= 0 && since <= 60 && !asked && await P.mayEmail(now) && await sendOnce(r, "review-ask", "How did we do? A quick review for SIRRADDO",
            customerHtml(r, [
              `Your website is live${r.website_url ? ` at <b>${esc(r.website_url)}</b>` : ""}. We hope it helps your business grow.`,
              "Would you take a minute to rate us? A few honest words help other business owners choose with confidence. You can add your photo or logo too.",
            ], { url: await clientReviewUrl(r.id), label: "Rate SIRRADDO" }))) report.customerEmails++;
          else if (asked && !(r.auto_sent || {})["review-reminder"] && daysBetween(todayLagos(new Date(asked)), today) >= 7 && daysBetween(todayLagos(new Date(asked)), today) <= 30) {
            const rated = (await q(`SELECT 1 FROM site_reviews WHERE request_id = 0 AND client_id = $1 LIMIT 1`, [r.id]).catch(() => [])).length > 0;
            if (!rated && await P.mayEmail(now) && await sendOnce(r, "review-reminder", "A quick reminder: rate SIRRADDO",
              customerHtml(r, ["A quick reminder: if you have a minute, we'd love your honest rating. This is the only reminder we'll send."], { url: await clientReviewUrl(r.id), label: "Rate SIRRADDO" }))) report.customerEmails++;
          }
        }
        // monthly / yearly services: 7 days before, due day, 3 days late
        for (const s of (r.status === "won" && Array.isArray(r.services) ? r.services : [])) {
          if (!s.active || !r.doc_token) continue;
          const d = daysBetween(today, s.next_due);
          const stage = d <= 7 && d > 0 ? "7" : d === 0 || (d < 0 && d > -3) ? "0" : d <= -3 && d > -30 ? "late" : null;
          if (!stage) continue;
          const lead = stage === "late"
            ? `Your ${esc(s.name)} fee of <b>${naira(s.amount)}</b> was due on ${niceDate(s.next_due)}. Please pay soon to keep it running.`
            : `Your ${s.period === "yearly" ? "yearly" : "monthly"} ${esc(s.name)} fee of <b>${naira(s.amount)}</b> is due ${d === 0 ? "today" : `on ${niceDate(s.next_due)}`}.`;
          if (await sendOnce(r, `svc-${s.id}-${s.next_due}-${stage}`, stage === "late" ? `${s.name}: payment overdue` : `${s.name}: payment due ${d === 0 ? "today" : niceDate(s.next_due)}`,
            customerHtml(r, [lead], paystackConfigured() && amountDue(r, "service-" + s.id)
              ? { url: payLink(r, "service-" + s.id), label: `Pay ${naira(s.amount)} online` }
              : { url: docLink(r, "service", s.id), label: "View invoice" }))) report.customerEmails++;
        }
      } catch (err) {
        console.error("customer reminder failed", r.id, err);
      }
    }
  }

  // Database usage (Neon): saved for admin, and an email at 70% / 90% of the free plan.
  const neon = await import("./neon-usage.mjs").then((m) => m.checkNeonUsage({ plan: settings.neon_plan || "free", site: SITE })).catch((e) => { console.error("neon usage failed", e.message); return null; });
  const svcDue = all.flatMap((r) => (r.status === "won" && Array.isArray(r.services) ? r.services : []).filter((s) => s.active && daysBetween(today, s.next_due) <= 7).map((s) => ({ r, s, d: daysBetween(today, s.next_due) })));
  for (const x of svcDue) if (!x.r.doc_token) Object.assign(x.r, (await ensureDocToken(x.r.id)) || {});

  // Client website checks
  const sites = all.filter((r) => r.status === "won" && r.website_url);
  const results = await Promise.all(sites.slice(0, 40).map(async (r) => {
    const res = await checkSite(r.website_url);
    await setSiteCheck(r.id, res.status, res.ssl);
    return { r, ...res };
  }));
  report.siteChecks = results.length;
  const siteProblems = results.filter((x) => x.status !== "up" || (x.ssl && daysBetween(today, x.ssl) <= 14));

  const questions = await listUnansweredSince(24);
  const chatItems = await chatSummary(now).catch((e) => { console.error("chat summary failed", e); return []; });
  // 📋 What the chat's check took out (prices not in our data, discounts, printing): a sign the facts or FAQ need a line.
  const guardItems = await import("./chatguard.mjs").then((m) => m.removedSince(24, now.getTime())).then((list) => list.slice(-15).map((x) =>
    `<li><b>${esc(x.flags.join(", "))}</b> · asked: “${esc(x.q)}”<br><span style="color:#4A5568">removed: ${esc(x.removed.join(" / "))}</span></li>`)).catch(() => []);

  // Catch up on website text drafts that didn't get written when the form came in (one per run).
  const needsDraft = all.find((r) => r.brief_submitted_at && !r.has_draft);
  if (needsDraft && Date.now() - started < budget * 0.3) {
    const res = await generateDraft(needsDraft.id, Math.min(30000, budget * 0.5));
    if (res.ok) { needsDraft.has_draft = true; report.draftsWritten = 1; }
  }

  // Customer websites on Cloudflare: domains that went active, pause overdue renewals, restore paid ones.
  const host = Date.now() - started < budget * 0.65 ? await dailyHosting(all, now) : null;
  if (host) {
    for (const r of host.balancePaused) {
      const to = customerEmail(r);
      if (to && customerEmailConfigured()) {
        await sendCustomerEmail(to, "Your website is paused until the balance is paid", customerHtml(r, [
          `Your website has been online for ${7} days, but the balance of <b>${naira(balance(r))}</b> hasn't been paid yet, so we've paused it.`,
          "Nothing is lost. As soon as the balance is paid, your website comes back and goes live on your own domain.",
        ], paystackConfigured() && r.doc_token ? { url: payLink(r), label: `Pay ${naira(balance(r))} now` } : null)).catch(() => {});
      }
    }
    for (const r of host.paused) {
      const to = customerEmail(r);
      if (to && customerEmailConfigured()) {
        await sendCustomerEmail(to, "Your website has been paused", customerHtml(r, [
          `Your website renewal was due on <b>${esc(r.renewal_due)}</b> and hasn't been paid, so your website${r.hosting?.email ? " and business email forwarding are" : " is"} now paused.`,
          "Nothing is deleted. We keep your website for 60 days, and it comes back as soon as the renewal is paid.",
        ], paystackConfigured() && r.doc_token ? { url: payLink(r, "renewal"), label: `Pay ${naira(r.renewal_amount)} and restore` } : null)).catch(() => {});
      }
    }
  }

  // Online Store payments where the buyer closed the page before coming back: confirm and email the order.
  if (Date.now() - started < budget * 0.82) report.storeOrdersConfirmed = await reconcileOrders().catch((e) => { console.error("store reconcile failed", e); return 0; });

  // Monthly visitor reports to customers (1st of the month), tidy old counts, and open change requests.
  if (Date.now() - started < budget * 0.82) report.monthlyReports = await monthlyReports().catch((e) => { console.error("monthly reports failed", e); return 0; });
  await cleanupStats().catch((e) => console.error("stats cleanup failed", e));
  // Festive greeting emails you chose to send go out in daily batches.
  if (Date.now() - started < budget * 0.82) report.greetingEmails = await sendGreetingBatch().catch((e) => { console.error("greeting emails failed", e); return 0; });
  const festive = occurrences(await getGreetingConfig().catch(() => ({}))).filter((o) => o.on && o.from === addDaysIso(todayIso(), 1));
  if (Date.now() - started < budget * 0.82) report.backup = await weeklyBackup().catch((e) => { console.error("weekly backup failed", e); return null; });
  const openChanges = await openChangeCounts().catch(() => []);
  // Paid jobs that still have handover steps for you (same checklist as admin's Handover card).
  const hoSettings = await getSettings().catch(() => ({}));
  // Quick jobs (designs, CVs, mini websites…) due today or late and not marked delivered.
  const jobsDue = all.filter((r) => r.status !== "lost" && isQuick(r.interest) && r.job_stage !== "done" && r.deliver_by && r.deliver_by <= today).slice(0, 20);
  const handoverLeft = all.map((r) => ({ r, left: handoverChecklist(r, hoSettings) }))
    .filter(({ left }) => left.length && left.find((i) => i.key === "paid")?.done)
    .map(({ r, left }) => ({ r, left: left.filter((i) => !i.done && !i.auto) }))
    .filter(({ left }) => left.length);
  const byId = new Map(all.map((r) => [r.id, r]));
  // Email usage (Resend free plan: 100 a day, 3,000 a month for everything). Warn when getting close.
  const eu = await emailUsage(2).catch(() => null);
  await cleanupRefused().catch(() => {});
  const refusedWaiting = await countRefused().catch(() => 0);
  const yday = eu?.days?.[1];
  const emailWarn = eu && ((yday && yday.sent >= eu.limits.day * 0.7) || eu.month.sent >= eu.limits.month * 0.7 || (eu.blocked && Date.now() - Date.parse(eu.blocked.at) < 2 * 86400000));

  // What staff did since yesterday morning (Settings → Staff), grouped by person.
  const staffDid = await q(`SELECT l.staff_name, l.what, l.at, r.name AS customer FROM staff_log l LEFT JOIN customer_requests r ON r.id = l.request_id
    WHERE l.at > now() - interval '24 hours' ORDER BY l.staff_name, l.at`).catch(() => []);
  const staffBy = {};
  for (const l of staffDid) (staffBy[l.staff_name] ||= []).push(l);
  const staffItems = Object.entries(staffBy).map(([who, list]) => `<li><b>${esc(who)}</b> (${list.length}): ${list.slice(0, 12).map((l) => esc(l.what + (l.customer ? " · " + l.customer : ""))).join("; ")}${list.length > 12 ? "; …" : ""}</li>`);
  report.staffActions = staffDid.length;
  // The morning email
  const sections = [
    refusedWaiting ? `<h3 style="margin:18px 0 6px;color:#B45309">${refusedWaiting} email${refusedWaiting === 1 ? "" : "s"} refused by Resend, waiting to be sent again</h3><p style="margin:0">The daily limit has reset: Admin → Settings → Email usage → <b>Send all again</b>.</p>` : "",
    emailWarn ? `<h3 style="margin:18px 0 6px;color:#B45309">Email limit getting close</h3><p style="margin:0">Yesterday: <b>${yday?.sent || 0} of ${eu.limits.day}</b> emails. This month: <b>${eu.month.sent} of ${eu.limits.month}</b>.${eu.blocked && Date.now() - Date.parse(eu.blocked.at) < 2 * 86400000 ? " <b>Resend refused some emails because the limit was reached.</b>" : ""} Details: Admin → Settings → Email usage. Upgrading Resend (Pro) removes the daily limit.</p>` : "",
    festive.length ? `<h3 style="margin:18px 0 6px">${festive.map((o) => o.emoji + " " + o.title).join(", ")} banner starts on your website tomorrow</h3><p style="margin:0">${festive.map((o) => esc(o.message)).join("<br>")}</p><p style="margin:6px 0 0">Want to email it to your customers too? Admin → Settings → Festive greetings → Email everyone.</p>` : "",
    section("Change requests waiting", openChanges.map((c) => item(byId.get(c.request_id) || { id: c.request_id, name: c.name, business: c.business },
      `${c.n} open request${c.n === 1 ? "" : "s"}, oldest from ${niceDate(new Date(c.oldest).toISOString().slice(0, 10))}. Admin → Clients → Change requests.`, null))),
    ...(host ? [
      section("Customer domains now active", host.activated.map((r) => item(r, `${esc(r.hosting.domain)} is active on Cloudflare.${r.hosting.project ? " Their website is now connected to it." : " You can publish their website now."}`, null))),
      section("Ready to go live (approved and paid)", host.ready.map((r) => item(r, "Admin → Clients → Go live → Publish website.", null))),
      section("Websites updated to our new look", (host.refreshed || []).map((r) => item(r, "Republished automatically with the latest website improvements; the owner was emailed what changed.", null))),
      section("New version offered (owner chose Ask me first)", (host.lookAsked || []).map((r) => item(r, "Emailed what's new; they update it from their Manage link when ready.", null))),
      section("Live sites with changes not yet published", host.unpublished.map((r) => item(r, "You edited the text or design after publishing. Tap Update live site.", null))),
      section("Sites paused today (renewal 15+ days overdue)", host.paused.map((r) => item(r, `${esc(r.hosting?.domain || r.website_url || "")} paused. It restores itself when the renewal is paid.`, fill(tpl("tpl_renewal"), r)))),
      section("Sites paused for an unpaid balance (7+ days)", host.balancePaused.map((r) => item(r, `balance ${naira(balance(r))}. It comes back by itself once paid.`, r.doc_token ? fill(tpl("tpl_invoice"), r, { doc_link: docLink(r, "invoice") }) : fill(tpl("tpl_invoice"), r)))),
      section("Sites restored (paid)", host.restored.map((r) => item(r, `${esc(r.hosting?.domain || "")} is back online.`, null))),
      section("Hosting problems", host.errors.map(({ r, msg }) => item(r, esc(msg), null))),
    ] : []),
    section("Jobs due today or late (not marked delivered)", jobsDue.map((r) => item(r, `${r.deliver_by < today ? `<b style="color:#B42318">late since ${niceDate(r.deliver_by)}</b>` : "<b>due today</b>"} · already sent it? <a href="${SITE}/admin.html#deliver=${reference(r.id)}">✅ Mark delivered</a>`, null))),
    section("Paid jobs not fully handed over", handoverLeft.map(({ r, left }) => item(r, `still to do: ${left.map((i) => esc(i.label)).join("; ")}. Admin → Clients → Handover pack (steps and customer messages there).`, null))),
    section("New requests", fresh.map((r) => item(r, `${esc(r.contact)}${r.email ? " · " + esc(r.email) : ""} · ${esc(r.details || "")}`, fill(tpl("tpl_new"), r)))),
    section("Follow up today", due.map((r) => item(r, `${esc(r.status)} · due ${r.follow_up_on === today ? "today" : `since ${niceDate(r.follow_up_on)}`}`,
      fill(tpl(r.status === "quoted" ? "tpl_quoted" : "tpl_new"), r)))),
    section("Project forms not sent back yet", formsWaiting.map((r) => item(r, r.brief_saved_at ? "started but not sent" : "not opened yet", fill(tpl("tpl_brief"), r)))),
    section("Balances still owed on live sites", owing.map((r) => item(r, `balance ${naira(balance(r))}`,
      (r.doc_token ? fill(tpl("tpl_invoice"), r, { doc_link: docLink(r, "invoice") }) : fill(tpl("tpl_invoice"), r))))),
    section("Monthly / yearly service fees due", svcDue.map(({ r, s, d }) => item(r, `${esc(s.name)} · ${naira(s.amount)} · ${d < 0 ? `<b style="color:#B42318">${-d} day(s) overdue</b>` : d === 0 ? "<b>due today</b>" : `due in ${d} day(s)`}`,
      `Hello ${greetName(r.name)}, your ${s.period === "yearly" ? "yearly" : "monthly"} ${s.name} fee of ${naira(s.amount)} is due ${d === 0 ? "today" : "on " + niceDate(s.next_due)}. Invoice and payment: ${docLink(r, "service", s.id)}`))),
    ...(neon && (settings.neon_plan || "free") === "free" && neon.cuh >= 70 ? [section("Database (Neon)", [`<li><b>${neon.cuh} of 100 compute hours</b> used this month. Upgrade to Launch before 100 (admin → Packages → Database).</li>`])] : []),
    section("Renewals", renewals.map((r) => {
      const d = daysBetween(today, r.renewal_due);
      const when = d < 0 ? `<b style="color:#B42318">${-d} day(s) overdue</b>` : d === 0 ? "<b>due today</b>" : `due in ${d} day(s)`;
      const text = fill(tpl("tpl_renewal"), r) + (r.doc_token ? `\nInvoice: ${docLink(r, "renewal")}` : "");
      return item(r, `${naira(r.renewal_amount)} · ${when}. Renew their domain and hosting with your provider too.`, text);
    })),
    section("Customers asked for changes to their preview", all.filter((r) => r.preview_status === "changes").map((r) => {
      const last = (r.preview_feedback || []).slice(-1)[0];
      return item(r, `“${esc(String(last?.text || "").slice(0, 300))}” Edit the text in admin, then send the preview again.`, null);
    })),
    section("Previews waiting for an answer (3+ days)", all.filter((r) => r.preview_status === "sent" && r.project_stage === "review" && r.updated_at && Date.now() - Date.parse(r.updated_at) > 3 * 86400000)
      .map((r) => item(r, "no answer yet. Nudge them to look and approve.", fill(tpl("tpl_preview"), r)))),
    section("Approved: collect the balance and put live", all.filter((r) => r.preview_status === "approved" && r.project_stage !== "live").map((r) => item(r,
      balance(r) > 0 ? `balance ${naira(balance(r))} to pay${r.auto_sent?.balance_invoice ? " (invoice emailed)" : ""}` : "fully paid. Upload the site, connect the domain and mark it Live.",
      balance(r) > 0 ? (r.doc_token ? fill(tpl("tpl_invoice"), r, { doc_link: docLink(r, "invoice") }) : fill(tpl("tpl_invoice"), r)) : null))),
    section("Live sites without a handover pack", all.filter((r) => r.project_stage === "live" && !r.auto_sent?.handover && balance(r) === 0 && r.live_on && daysBetween(r.live_on, today) <= 30)
      .map((r) => item(r, "send the handover pack from admin (Clients → Handover pack), then their logins privately on WhatsApp.", null))),
    section("Project forms received", briefs.map((r) => item(r, r.has_draft ? "ready to build. The AI draft of the website text is in admin (Project form → View text)." : "ready to build. Open View answers in admin.", null))),
    section("Client websites needing attention", siteProblems.map((x) => item(x.r,
      `${esc(x.r.website_url)} · ${esc(x.status)}${x.ssl ? ` · SSL ends ${niceDate(x.ssl)}` : ""}`, null))),
    section("What staff did (last 24 hours)", staffItems),
    section("Website chats (last 24 hours)", chatItems),
    section("Chat check: what it took out (last 24 hours)", guardItems.length ? [...guardItems, `<li style="list-style:none;margin-top:4px">If the chat keeps getting something wrong, add the right answer in <a href="${SITE}/admin#questions">Admin → Settings → FAQ</a> or 📝 Teach the website chat.</li>`] : []),
    section("Questions the assistant couldn't answer", questions.map((q) => `<li>${esc(q.question)}</li>`).concat(questions.length ? [`<li style="list-style:none;margin-top:4px"><a href="${SITE}/admin#questions">Teach the chat: answer them in Admin → Questions → ➕ Add to FAQ</a> (it uses the answer from then on).</li>`] : [])),
    section("Gone quiet (no update for 2+ weeks)", stale.slice(0, 15).map((r) => item(r, `still ${esc(r.status)}. Follow up once more, or mark lost.`, fill(tpl("tpl_new"), r)))),
  ].filter(Boolean);

  // Monday: weekly report + backup of all requests
  const monday = new Date(today + "T12:00:00Z").getUTCDay() === 1;
  let weekly = "";
  let attachments;
  if (monday) {
    const weekAgo = now.getTime() - 7 * 86400000;
    const week = all.filter((r) => Date.parse(r.created_at) > weekAgo);
    const received = all.flatMap((r) => (r.payments || []).filter((p) => Date.parse(p.date + "T12:00:00Z") > weekAgo).map((p) => p.amount)).reduce((s, n) => s + Number(n), 0);
    const wonWeek = all.filter((r) => r.status === "won" && Date.parse(r.updated_at) > weekAgo).length;
    const bySource = {};
    week.forEach((r) => { bySource[r.source] = (bySource[r.source] || 0) + 1; });
    weekly = `<h3 style="margin:18px 0 6px;color:#13254F">Last 7 days</h3><p>${week.length} new request(s) · ${wonWeek} won or updated as won · ${naira(received)} received<br>
      <span style="color:#4A5568">By source: ${Object.entries(bySource).map(([k, v]) => `${esc(k)} ${v}`).join(", ") || "none"}</span></p>
      <p style="color:#4A5568">Attached: a backup of all ${all.length} requests (CSV, opens in Excel or Google Sheets).</p>`;
    const cols = ["id", "created_at", "source", "name", "contact", "email", "business", "interest", "status", "quote_amount", "project_stage", "live_on", "renewal_amount", "renewal_due", "website_url", "details", "notes"];
    const cell = (v) => { let s = v == null ? "" : String(v); if (/^[=+\-@]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
    const csv = "﻿" + [cols.join(",")].concat(all.map((r) => cols.map((c) => cell(c === "created_at" ? new Date(r.created_at).toISOString() : r[c])).join(","))).join("\r\n");
    attachments = [{ filename: `sirraddo-requests-${today}.csv`, content: Buffer.from(csv, "utf8").toString("base64") }];
  }

  if ((sections.length || weekly) && emailConfigured()) {
    const counts = [
      fresh.length && `${fresh.length} new`, due.length && `${due.length} follow-up`, renewals.length && `${renewals.length} renewal`,
      siteProblems.length && `${siteProblems.length} site issue`, briefs.length && `${briefs.length} form received`,
    ].filter(Boolean).join(", ");
    const html = `<div style="font-family:Arial,Helvetica,sans-serif;color:#1B2433;font-size:14px;line-height:1.5;max-width:640px">
      <h2 style="margin:0 0 4px;color:#13254F">SIRRADDO daily summary</h2><p style="color:#4A5568;margin:0 0 8px">${niceDate(today)}${report.customerEmails ? ` · ${report.customerEmails} automatic email(s) sent to customers` : ""}</p>
      ${sections.join("")}${weekly}<p style="margin-top:20px"><a href="${SITE}/admin">Open the admin page</a></p></div>`;
    report.emailed = Boolean(await sendEmail(`SIRRADDO ${monday ? "weekly + daily" : "daily"} summary${counts ? ": " + counts : ""}`, html, attachments));
  }
  // Agents: an email when a business came through their link or a client they brought paid.
  await import("./agents.mjs").then((m) => m.dailyAgentNews(report)).catch((e) => console.error("agent news failed", e));
  // SIRRADDO Invoices: Monday summary and "Pro ends in 3 days" to business owners (our customers only).
  if (customerEmailConfigured()) await import("./invoices.mjs").then((m) => m.ownerEmails(now, { site: SITE, send: (to, subject, html) => sendCustomerEmail(to, subject, html, undefined, "SIRRADDO Invoices") }))
    .then((r) => { report.invoiceEmails = r; }).catch((e) => console.error("invoice owner emails failed", e));
  report.removed = await cleanup(90);
  // "Save my files for future work": ONE email 30 days before saved files fall due (per saving period), with a
  // "Keep my files 24 more months" button. Within the kill switch and the daily automatic-email cap.
  report.keepFilesReminders = 0;
  try {
    const D = await import("./dataprotect.mjs"), P = await import("./autopilot.mjs");
    for (const x of await D.keepFilesDueSoon(now)) {
      const r = await getRequest(x.id); if (!r || !customerEmail(r)) continue;
      const key = "files-reminder-" + (x.renewed || "first").slice(0, 10);
      if (r.auto_sent?.[key] || !(await P.mayEmail(now))) continue;
      const date = x.due.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
      const wa = `https://wa.me/2349011653172?text=${encodeURIComponent(`Hello SIRRADDO, about my saved files for order ${reference(r.id)} (${r.interest}).`)}`;
      if (await sendOnce(r, key, `Your saved files: kept until ${date}`, customerHtml(r, [
        `You asked us to save your files for future work (${esc(r.interest)}). They're due to be deleted on <b>${date}</b>.`,
        "Want us to keep them for another 24 months, so future edits, reprints or new projects are easy? Tap the button below.",
        `Need an update or a new design now? <a href="${wa}">Message us on WhatsApp</a>. Don't need the files? Do nothing: they'll be deleted on that date. You can also ask us to delete them sooner on <a href="${SITE}/my-data">Your data</a>.`,
      ], { url: `${SITE}/api/lead?keepfiles=${D.keepToken(r.id)}`, label: "Keep my files 24 more months" }))) report.keepFilesReminders++;
    }
  } catch (e) { console.error("keep-files reminders failed", e.message); }
  report.chatFilesRemoved = await deleteOldChatFiles(90, now).catch((e) => { console.error("chat files clean-up failed", e); return 0; });
  // Customers' reference designs (style notes for their order) are deleted after the retention period.
  // 🎬 Retention: watermarked previews go after 7 days; leftovers of finished videos straight away.
  try { const HL = await import("./health.mjs"); report.previewsDeleted = await HL.expirePreviews(); report.tempCleaned = await HL.sweepTemp(); }
  catch (e) { console.error("retention failed", e?.message); }
  // 🩺 Server health: disk or memory above the limit → a warning on the Dashboard (and by email).
  try { const H = await (await import("./health.mjs")).serverHealth(); report.serverWarnings = H.warnings; if (H.warnings.length) await (await import("./alerts.mjs")).recordFailure("server", H.warnings.join(" ")); }
  catch (e) { console.error("health check failed", e?.message); }
  report.styleRefsRemoved = await (await import("./engine/inspiration.mjs")).purgeCustomerRefs(now).catch((e) => { console.error("style refs clean-up failed", e); return 0; });
  report.counts = { fresh: fresh.length, due: due.length, formsWaiting: formsWaiting.length, owing: owing.length, renewals: renewals.length, briefs: briefs.length, siteProblems: siteProblems.length, stale: stale.length, questions: questions.length };
  await setMeta("daily_run", new Date().toISOString()).catch(() => {});
  return report;
}
