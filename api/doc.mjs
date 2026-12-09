// GET /doc?t=TOKEN&type=receipt|invoice|renewal — the customer's invoice or receipt as a web page
// they can open from WhatsApp or email, print, or save as PDF. (served at /doc by netlify/functions/doc.mjs.)
import { getByDocToken, getSettings, esc } from "./_lib/store.mjs";
import { buildDoc, docPage, DOC_TYPES, naira } from "./_lib/docs.mjs";
import { addHandoverExtras } from "./_lib/handover.mjs";
import { amountDue, paystackConfigured } from "./_lib/paystack.mjs";

function message(res, code, text) {
  res.statusCode = code;
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.end(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>SIRRADDO GLOBAL LIMITED</title><div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:40px auto;padding:0 16px;color:#1B2433">
<h1 style="color:#13254F">${esc(text)}</h1><p>Please ask us for a new link on <a href="https://wa.me/2348167550937">WhatsApp</a>.</p></div>`);
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  res.setHeader("Referrer-Policy", "no-referrer");
  const query = req.query || Object.fromEntries(new URL(req.url, "http://x").searchParams);
  const type = DOC_TYPES.includes(query.type) ? query.type : "receipt";
  try {
    const r = await getByDocToken(String(query.t || ""));
    if (!r) return message(res, 404, "This link is not valid");
    if (type === "handover") await addHandoverExtras(r);
    const sid = String(query.s || "");
    const A = await import("./_lib/accounts.mjs");
    const row = type === "invoice" ? await A.ensureInvoiceNo(r) : r;
    const doc = buildDoc(row, type, { ...(await getSettings()), sid, cn: String(query.n || "") });
    if (doc.error) return message(res, 404, "This document is not ready yet");
    res.statusCode = 200;
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    // Invoices get a "Pay online" button when Paystack is set up and something is due.
    let opts = {};
    if (paystackConfigured() && (type === "invoice" || type === "renewal" || type === "service")) {
      const due = amountDue(r, type === "renewal" ? "renewal" : type === "service" ? "service-" + sid : "");
      if (due && (type !== "invoice" || due.for === "deposit" || due.for === "balance")) opts = { payUrl: `/pay?t=${encodeURIComponent(String(query.t))}&for=${due.for}`, payAmount: naira(due.amount) };
    }
    res.end(docPage(doc, r, opts));
  } catch (err) {
    console.error("doc failed", err);
    return message(res, 500, "Something went wrong");
  }
}
