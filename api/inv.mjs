// The customer's side of SIRRADDO Invoices: GET /i/TOKEN (the quote or invoice), /i/TOKEN?r=ID (a receipt),
// /i/TOKEN?ref=… (back from Paystack), and POST /api/inv { action: accept | claim | pay, t }.
import { dbConfigured } from "./_lib/store.mjs";
import { SITE_URL } from "../site.config.mjs";
import { limited } from "./_lib/desk-links.mjs";
import * as I from "./_lib/invoices.mjs";
import { docPage, receiptPage, notFoundPage } from "./_lib/invoices-page.mjs";

const SITE = () => (process.env.URL || process.env.SITE_URL || SITE_URL).replace(/\/$/, "");
const body = (req) => { let b = req.body; if (typeof b === "string") { try { b = JSON.parse(b); } catch { b = null; } } return b && typeof b === "object" ? b : {}; };
const DONE = { accept: "Thank you. The quote is accepted and your invoice is below.", claim: "Thank you. The business has been told and will confirm your payment.", paid: "Payment received. Thank you." };

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  res.setHeader("Referrer-Policy", "no-referrer");
  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "unknown";
  if (!dbConfigured()) return res.status(503).send(notFoundPage());
  if (req.method === "POST") {
    const b = body(req);
    if (limited(ip, "inv_" + b.action, 20)) return res.status(429).json({ error: "Too many tries. Please wait a few minutes." });
    try {
      if (b.action === "accept") { const inv = await I.customerAccept(b.t); return res.json({ ok: true, url: `/i/${inv.token}?done=accept` }); }
      if (b.action === "claim") return res.json(await I.customerClaim(b.t, b));
      if (b.action === "pay") return res.json(await I.customerPayStart(b.t, b, SITE()));
      return res.status(400).json({ error: "Unknown action" });
    } catch (e) {
      if (!e.status) console.error("inv", b.action, e.message);
      return res.status(e.status || 500).json({ error: e.status ? e.message : "Something went wrong. Please try again." });
    }
  }
  const u = new URL(req.url, "http://x");
  const t = decodeURIComponent(u.pathname.replace(/^\/i\//, "").replace(/\/$/, ""));
  if (limited(ip, "inv_view", 240)) return res.status(429).send(notFoundPage());
  const x = await I.byToken(t).catch(() => null);
  if (!x) return res.status(404).send(notFoundPage());
  const pro = I.isPro(x.b);
  let msg = DONE[u.searchParams.get("done")] || "", err = "";
  if (u.searchParams.get("ref")) {
    const r = await I.customerPayCheck(t, u.searchParams.get("ref")).catch(() => ({ ok: false }));
    if (r.ok) msg = DONE.paid; else err = "We couldn't confirm the payment yet. If money left your account, the business will confirm it.";
  }
  const fresh = await I.byToken(t);
  const v = await I.docView(fresh.b, fresh.d);
  const rid = u.searchParams.get("r");
  if (rid) {
    const p = v.payments.find((x) => String(x.id) === String(rid));
    if (!p) return res.status(404).send(notFoundPage());
    const copy = await I.receiptIssued(p.id);
    return res.send(receiptPage({ b: fresh.b, v, p, copy, pro }));
  }
  if (v.kind === "quote" && v.invoice_id) {
    const [inv] = await (await import("./_lib/store.mjs")).q(`SELECT token FROM inv_docs WHERE id = $1`, [v.invoice_id]);
    v.invoice_token = inv?.token || "";
  }
  await I.customerViewed(fresh.d).catch(() => {});
  return res.send(docPage({ b: fresh.b, v, pro, msg, err, payOnline: Boolean(fresh.b.ps_key) }));
}
