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
  if (saved?.inserted && email) {
    try {
      const A = await import("./_lib/automation.mjs");
      const e = Q.quoteEmail(r, "summary", { ...sug, pkg: pk }, A.SITE);
      await A.sendOnce({ ...r, auto_sent: {} }, "quote", `Your website quote (${r.ref})`, A.customerHtml(r, e.lines, e.button) + e.foot);
    } catch (e) { console.error("quote summary email failed", e); }
  }
  const wa = `Hi SIRRADDO, I'd like the ${pk.name} (${Q.priceText(pk)}). I'm a ${a.what || a.type.toLowerCase()}${a.when ? `, ${a.when.toLowerCase()}` : ""}.${r.ref ? ` My reference is ${r.ref}.` : ""}`;
  return res.status(200).json({ ok: true, ref: r.ref, package: pk.name, price: Q.priceText(pk), link: pk.link, reason: sug.reason, wa });
}
