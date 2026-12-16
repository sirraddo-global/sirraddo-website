// POST /api/lead — save a customer's details from a website form before they go to WhatsApp.
// Body: { source: "form" | "contact" | "chat-form", name, contact, email?, business?, interest?, details?, page?, website? }
// "website" is a hidden field real people leave empty; bots fill it in.
// Returns: { ok: true, ref: "SGL-0012" } (ref is missing if the database is unavailable)
import { saveRequest, emailRequest, reference } from "./_lib/store.mjs";
import { acknowledgeLead, applyRules } from "./_lib/automation.mjs";
import { getRequest, updateRequest, ensureDocToken } from "./_lib/store.mjs";
import { payLink } from "./_lib/paystack.mjs";
import { currentOffer } from "./_lib/marketing.mjs";
import { DESIGN_NAMES } from "./_lib/graphics.mjs";

// Fixed-price packages the price picker can start straight away (quote set, deposit paid online).
export const FIXED_PRICES = { "Starter website": 50000, "Business website": 100000 };

const SOURCES = ["form", "contact", "chat-form", "picker"];
const PACKAGES = ["Starter website", "Business website", "Online Store", "Custom app", "Business software", "ZAPPI PAY", ...DESIGN_NAMES, "Other"];

const hits = new Map();
function rateLimited(ip) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < 60 * 60 * 1000);
  list.push(now);
  hits.set(ip, list);
  if (hits.size > 5000) hits.clear();
  return list.length > 10;
}

const str = (v, n) => (typeof v === "string" ? v.trim().slice(0, n) : "");

export function validContact(c) {
  return /^\+?[\d\s()-]{10,20}$/.test(c) && c.replace(/\D/g, "").length >= 10 || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c);
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  // Unsubscribe from the quote emails (link at the bottom of them).
  if (req.method === "GET" && (req.query || {}).unsub) {
    const Q = await import("./_lib/smartquote.mjs");
    const id = Q.unsubId(String(req.query.unsub));
    if (id) await (await import("./_lib/store.mjs")).markSent(id, "unsub").catch(() => {});
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    return res.status(200).end(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Unsubscribed · SIRRADDO</title><body style="font-family:system-ui,sans-serif;max-width:520px;margin:40px auto;padding:0 16px;color:#13254F"><h1 style="font-size:1.3rem">${id ? "Done: no more quote emails" : "This link isn't valid"}</h1><p>${id ? "We won't email you about this quote again. Receipts for anything you pay for still come as usual." : "Please message us on WhatsApp and we'll stop the emails."}</p><p><a href="/">Back to sirraddo.com.ng</a></p></body>`);
  }
  // "Keep my files 24 more months" (link in the 30-day reminder): a page with a button, so email scanners that open
  // links can't renew on their own; the button posts back here.
  const kq = (req.query || {}).keepfiles;
  if (kq) {
    const D = await import("./_lib/dataprotect.mjs");
    const id = D.keepId(String(kq));
    const page = (title, body) => { res.setHeader("Content-Type", "text/html; charset=utf-8"); res.setHeader("X-Robots-Tag", "noindex"); res.setHeader("Referrer-Policy", "no-referrer");
      return res.status(200).end(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${title} · SIRRADDO</title><body style="font-family:system-ui,sans-serif;max-width:520px;margin:40px auto;padding:0 16px;color:#13254F;background:#fff"><h1 style="font-size:1.3rem">${title}</h1>${body}<p><a href="/" style="color:#13254F">Back to sirraddo.com.ng</a></p></body>`); };
    if (!id) return page("This link isn't valid", "<p>Please message us on WhatsApp and we'll help.</p>");
    if (req.method === "POST") {
      const until = await D.renewKeepFiles(id);
      return page(until ? "Done: your files stay saved" : "We couldn't do that", until ? `<p>We'll keep your saved files until <b>${until.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}</b>. You can ask us to delete them anytime on <a href="/my-data" style="color:#13254F">Your data</a>.</p>` : "<p>These files may already have been removed. Please message us on WhatsApp.</p>");
    }
    return page("Keep your files saved?", `<p>We'll keep your logos, photos and design files for another 24 months, so future edits, reprints or new projects are easy.</p><form method="post"><button type="submit" style="background:#D9A21B;color:#13254F;border:0;border-radius:10px;padding:14px 18px;font:inherit;font-weight:700;min-height:48px">Keep my files 24 more months</button></form><p style="font-size:14px">Don't need them? Do nothing: they'll be deleted on the date in our email.</p>`);
  }
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }
  let body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch { body = null; }
  }
  body = body && typeof body === "object" ? body : {};

  if (str(body.website, 200)) return res.status(200).json({ ok: true }); // bot: pretend it worked

  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "unknown";
  if (rateLimited(ip)) return res.status(429).json({ error: "Too many requests. Please message us on WhatsApp." });

  if (body.action === "smart_quote") return smartQuote(body, res);
  if (body.action === "site_check") return siteCheck(body, req, res);
  const source = SOURCES.includes(body.source) ? body.source : "form";
  const name = str(body.name, 120);
  const contact = str(body.contact, 120);
  const interest = PACKAGES.includes(body.interest) ? body.interest : "Other";
  if (name.length < 2) return res.status(400).json({ error: "Please enter your name." });
  if (!validContact(contact)) return res.status(400).json({ error: "Please enter a valid phone number or email." });
  let email = str(body.email, 200).toLowerCase();
  if (!email && /@/.test(contact)) email = contact.toLowerCase();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: "Please check your email address." });

  const r = {
    // One request per person, form and day: tapping the same button twice updates it instead of duplicating.
    sessionId: `${source}-${contact.toLowerCase().replace(/[^\da-z@.]/g, "")}-${new Date().toISOString().slice(0, 10)}`,
    source,
    name,
    contact,
    business: str(body.business, 200),
    cameFrom: str(body.from, 80),
    email: email || null,
    interest,
    details: str(body.details, 1500),
    page: str(body.page, 200),
    transcript: [],
  };

  let saved = null;
  let isNew = true;
  try {
    saved = await saveRequest(r);
    if (saved) { isNew = saved.inserted; r.ref = reference(saved.id); }
    // Consent: the privacy notice they saw and the separate marketing opt-in (never ticked for them).
    if (saved) await (await import("./_lib/policies.mjs")).recordConsent({ form: `lead:${str(body.source, 20) || "form"}`, requestId: saved.id, contact: r.contact, consent: body.consent });
  } catch (err) {
    console.error("lead save failed", err);
  }
  let mailed = null;
  try {
    mailed = await emailRequest(r, isNew);
  } catch (err) {
    console.error("lead email failed", err);
  }
  if (!saved && !mailed) return res.status(503).json({ error: "Couldn't save right now. Please message us on WhatsApp." });
  if (saved?.inserted && r.email) await acknowledgeLead({ ...r, id: saved.id, auto_sent: {} }); // "we got your request" email
  // "Start now" in the price picker: the package price becomes the quote, and they go straight to paying the deposit.
  // Only for fixed prices, only with an email (Paystack needs it), never over a quote or payment we already have,
  // and not while an offer runs (the offer price is set by us on the quote).
  if (body.start === true && saved && FIXED_PRICES[interest] && email) {
    try {
      const offer = await currentOffer().catch(() => null);
      let row = await getRequest(saved.id);
      if (!offer && row && row.quote_amount == null && !(row.payments || []).length) {
        row = await updateRequest(saved.id, { quote_amount: FIXED_PRICES[interest] });
        row = (await applyRules(row, { quote_amount: FIXED_PRICES[interest] })) || row;
      }
      if (row?.quote_amount && !(row.payments || []).length) {
        row = (await ensureDocToken(saved.id)) || row;
        const pay = payLink(row, "deposit");
        if (pay) return res.status(200).json({ ok: true, ref: r.ref, pay: pay.replace(/^https?:\/\/[^/]+/, "") });
      }
    } catch (e) { console.error("picker start failed", e); }
  }
  return res.status(200).json({ ok: true, ref: r.ref });
}

// 🧮 The 4-question smart quote on /websites#quote (see api/_lib/smartquote.mjs).
async function smartQuote(body, res) {
  const Q = await import("./_lib/smartquote.mjs");
  const pick = (v, list) => (list.includes(v) ? v : "");
  const a = { type: pick(body.type, Q.TYPES), what: str(body.what, 120), need: pick(body.need, Q.NEEDS), budget: pick(body.budget, Q.BUDGETS), when: pick(body.when, Q.WHEN) };
  if (!a.type || !a.need || !a.budget || !a.when) return res.status(400).json({ error: "Please answer the 4 questions." });
  const name = str(body.name, 120), contact = str(body.contact, 120);
  if (name.length < 2) return res.status(400).json({ error: "Please enter your name." });
  if (!validContact(contact) || /@/.test(contact)) return res.status(400).json({ error: "Please enter your WhatsApp number." });
  const email = str(body.email, 200).toLowerCase();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: "Please check your email address." });
  const sug = await Q.suggest(a);
  const pk = (await Q.packages())[sug.key];
  const r = {
    sessionId: `quote-${contact.replace(/\D/g, "")}-${new Date().toISOString().slice(0, 10)}`, source: "smart-quote", name, contact, email: email || null,
    business: a.what || a.type, interest: pk.name, page: "/websites#quote", transcript: [], cameFrom: str(body.from, 80),
    details: [`SMART QUOTE (4 questions)`, `Business: ${a.type}${a.what ? ` (${a.what})` : ""}`, `Needs: ${a.need}`, `Budget: ${a.budget}`, `When: ${a.when}`, `Suggested: ${pk.name} ${Q.priceText(pk)} (${sug.by === "ai" ? "AI" : "rules"}): ${sug.reason}`].join("\n"),
  };
  let saved = null;
  try {
    saved = await saveRequest(r);
    if (saved) { r.ref = reference(saved.id); r.id = saved.id; await (await import("./_lib/policies.mjs")).recordConsent({ form: "lead:smart-quote", requestId: saved.id, contact, consent: body.consent }); }
  } catch (e) { console.error("smart quote save failed", e); }
  let mailed = null;
  try { mailed = await emailRequest(r, saved?.inserted !== false); } catch (e) { console.error("smart quote email failed", e); }
  if (!saved && !mailed) return res.status(503).json({ error: "Couldn't save right now. Please message us on WhatsApp." });
  await Q.telegram(`New smart quote ${r.ref || ""}: ${name} (${contact}) · ${a.type} · ${a.need} · ${a.budget} · ${a.when} → ${pk.name} ${Q.priceText(pk)}`);
  if (saved?.inserted && email && await (await import("./_lib/autopilot.mjs")).mayEmail()) {
    try {
      const A = await import("./_lib/automation.mjs");
      const e = Q.quoteEmail(r, "summary", { ...sug, pkg: pk }, A.SITE);
      await A.sendOnce({ ...r, auto_sent: {} }, "quote", `Your website quote (${r.ref})`, A.customerHtml(r, e.lines, e.button) + e.foot);
    } catch (e) { console.error("quote summary email failed", e); }
  }
  const wa = `Hi SIRRADDO, I'd like the ${pk.name} (${Q.priceText(pk)}). I'm a ${a.what || a.type.toLowerCase()}${a.when ? `, ${a.when.toLowerCase()}` : ""}.${r.ref ? ` My reference is ${r.ref}.` : ""}`;
  return res.status(200).json({ ok: true, ref: r.ref, package: pk.name, price: Q.priceText(pk), link: pk.link, reason: sug.reason, wa });
}

// 🔎 Free website check (/website-check): measured report on screen; with email + consent, the report by email and
// ONE follow-up 2 days later (see api/_lib/sitecheck.mjs). Saved as a lead; you get the usual alert.
async function siteCheck(body, req, res) {
  const S = await import("./_lib/sitecheck.mjs"), Q = await import("./_lib/smartquote.mjs");
  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "unknown";
  if (S.tooMany(ip)) return res.status(429).json({ error: "You've run a few checks already. Please try again in an hour, or WhatsApp us." });
  const name = str(body.name, 120), contact = str(body.contact, 120), site = str(body.site, 300);
  if (name.length < 2) return res.status(400).json({ error: "Please enter your name." });
  if (!validContact(contact) || /@/.test(contact)) return res.status(400).json({ error: "Please enter your WhatsApp number." });
  const email = str(body.email, 200).toLowerCase();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: "Please check your email address." });
  try { S.cleanUrl(site); } catch (e) { return res.status(400).json({ error: e.message }); }
  if (S.overDaily()) return res.status(429).json({ error: "We've run a lot of checks today. Please try again tomorrow, or WhatsApp us." });
  let result;
  try { result = await S.checkSite(site); } catch (e) { return res.status(e.status || 400).json({ error: e.status ? e.message : "We couldn't check that website right now. Please try again later." }); }
  const fixes = await S.suggestedFixes(result);
  const emailOk = Boolean(email && body.emailOk === true);
  const lines = (st) => result.items.filter((x) => x.state === st).map((x) => `- ${x.label}: ${x.detail}`);
  const r = {
    sessionId: `check-${contact.replace(/\D/g, "")}-${new Date().toISOString().slice(0, 10)}`, source: "site-check", name, contact, email: email || null,
    business: new URL(result.finalUrl || result.url).hostname, interest: fixes[0]?.name || "Other", page: "/website-check", transcript: [], cameFrom: str(body.from, 80),
    details: [`WEBSITE CHECK: ${result.finalUrl || result.url}`, `Email report and one follow-up: ${emailOk ? "yes (ticked)" : "no"}`, "", "Needs work:", ...lines("work"), "", "Could not check:", ...lines("unknown"), "", "Passed:", ...lines("pass"), "", "Suggested fixes (from the solution map):", ...fixes.map((f) => `- ${f.name} ${f.price}: ${f.fixes.join(", ")}`)].join("\n").slice(0, 3800),
  };
  let saved = null;
  try {
    saved = await saveRequest(r);
    if (saved) {
      r.ref = reference(saved.id); r.id = saved.id;
      await (await import("./_lib/desk.mjs")).setDesk(saved.id, { sitecheck: { result, fixes, emailOk } });
      await (await import("./_lib/policies.mjs")).recordConsent({ form: "lead:site-check", requestId: saved.id, contact, consent: body.consent });
    }
  } catch (e) { console.error("site check save failed", e.message); }
  try { await checkAlert(r, result, fixes, emailOk); } catch (e) { console.error("site check alert failed", e.message); }
  await Q.telegram(`New website check ${r.ref || ""}: ${name} (${contact}) · ${result.finalUrl || result.url} · ${result.items.filter((x) => x.state === "work").length} to fix`);
  const wa = S.waText(name, result);
  let emailed = false;
  if (saved && emailOk) {
    try {
      const A = await import("./_lib/automation.mjs"), P = await import("./_lib/autopilot.mjs");
      if (await P.mayEmail()) emailed = await A.sendOnce({ ...r, auto_sent: {} }, "check1", `Your website check: ${new URL(result.finalUrl || result.url).hostname}`, checkEmail(r, result, fixes, wa, "first", A, { reportHtml: S.reportHtml, unsubToken: Q.unsubToken }));
    } catch (e) { console.error("check email failed", e.message); }
  }
  const { esc } = await import("./_lib/store.mjs");
  return res.status(200).json({ ok: true, ref: r.ref, report: S.reportHtml(result, fixes, { esc }), items: result.items, fixes, wa, emailed });
}

/** The two fixed-wording emails: the report + suggested fixes, and one short follow-up. H = { reportHtml, unsubToken }. */
export function checkEmail(r, result, fixes, wa, kind, A, H) {
  const esc = (x) => String(x ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const waUrl = `https://wa.me/2348167550937?text=${encodeURIComponent(wa)}`;
  const work = result.items.filter((x) => x.state === "work");
  const body = kind === "first"
    ? [`Here is the automatic check of <b>${esc(result.finalUrl || result.url)}</b> you asked for. It's an automatic check, not a full review.`, H.reportHtml(result, fixes, { esc })]
    : [`A short follow-up on your website check of <b>${esc(result.finalUrl || result.url)}</b>: ${work.length ? `${work.length} item${work.length === 1 ? "" : "s"} needed work.` : "it passed the checks we ran."}`,
       fixes.length ? `Suggested fixes: ${fixes.map((f) => `${esc(f.name)} (${esc(f.price)})`).join(", ")}. A suggested fix, not a promise; the final price is on your written quote.` : work.length ? "" : result.items.some((x) => x.state === "pass") ? "No fixes needed." : "", "This is the only follow-up we'll send."].filter(Boolean);
  return A.customerHtml(r, body, { url: waUrl, label: "Continue on WhatsApp" })
    + `<p style="color:#4A5568;font-size:12px">You got this because you ticked "Email me my report and one follow-up" on sirraddo.com.ng. <a href="${A.SITE}/api/lead?unsub=${H.unsubToken(r.id)}">Stop these emails</a>.</p>`;
}

/** Your alert for a website check lead: its own subject and layout, one fact per line, and a link to the lead. */
async function checkAlert(r, result, fixes, emailOk) {
  const { sendEmail, esc, emailConfigured } = await import("./_lib/store.mjs");
  if (!emailConfigured()) return null;
  const A = await import("./_lib/automation.mjs"), S = await import("./_lib/sitecheck.mjs");
  const by = (st) => result.items.filter((x) => x.state === st);
  const list = (l) => (l.length ? `<ul style="margin:4px 0 10px;padding-left:18px">${l.map((x) => `<li><b>${esc(x.label)}</b>: ${esc(x.detail)}</li>`).join("")}</ul>` : "<p style=\"margin:4px 0 10px\">None</p>");
  const due = emailOk ? new Date(Date.now() + 2 * 86400000).toLocaleDateString("en-GB", { timeZone: "Africa/Lagos", weekday: "short", day: "numeric", month: "short", year: "numeric" }) : null;
  const html = `<h2 style="margin:0 0 8px">Website check lead</h2>
    <p style="margin:0 0 12px;color:#4A5568">${esc(r.ref || "")} · ${esc(S.checkedAt(result.at))}</p>
    <p style="margin:0;line-height:1.7"><b>Name:</b> ${esc(r.name)}<br><b>WhatsApp:</b> ${esc(r.contact)}<br><b>Email:</b> ${esc(r.email || "none")}<br><b>Website:</b> ${esc(result.finalUrl || result.url)}<br><b>Passed:</b> ${by("pass").length} of ${result.items.length}<br><b>Consent to email report + one follow-up:</b> ${emailOk ? "yes" : "no"}${due ? `<br><b>Follow-up email:</b> due ${esc(due)}, about 7am WAT, if the lead is still "new"` : ""}</p>
    <h3 style="margin:14px 0 0;font-size:15px">Needs work (${by("work").length})</h3>${list(by("work"))}
    <h3 style="margin:6px 0 0;font-size:15px">Could not check (${by("unknown").length})</h3>${list(by("unknown"))}
    <h3 style="margin:6px 0 0;font-size:15px">Suggested fixes</h3>${fixes.length ? `<ul style="margin:4px 0 10px;padding-left:18px">${fixes.map((f) => `<li><b>${esc(f.name)}</b> (${esc(f.price)}): ${esc(f.fixes.join(", "))}</li>`).join("")}</ul>` : `<p style="margin:4px 0 10px">${by("work").length ? "None from the solution map" : by("pass").length ? "No fixes needed" : "None: the website couldn't be checked"}</p>`}
    <p><a href="${A.SITE}/admin.html#req=${esc(r.ref || "")}" style="display:inline-block;background:#13254F;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none">Open the lead in admin</a></p>`;
  return sendEmail(`New website check lead (${r.ref || "new"})`, html);
}
