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
  // ✓ "I've received my handover" from the customer's private handover link (rate-limited; once).
  if (req.method === "POST") {
    const { limited } = await import("./_lib/desk-links.mjs");
    const ip = String(req.headers?.["x-forwarded-for"] || req.socket?.remoteAddress || "").split(",")[0].trim();
    res.setHeader("Content-Type", "application/json");
    if (limited(ip, "handover_ok", 10)) { res.statusCode = 429; return res.end(JSON.stringify({ error: "Too many tries. Please wait a few minutes." })); }
    let b = req.body; if (typeof b === "string") { try { b = JSON.parse(b); } catch { b = {}; } }
    const r = b?.action === "handover_received" ? await getByDocToken(String(b.t || "").slice(0, 100)).catch(() => null) : null;
    if (!r || r.quote_amount == null) { res.statusCode = 404; return res.end(JSON.stringify({ error: "This link is not valid" })); }
    if (!r.desk?.handover_received_at) {
      const { q } = await import("./_lib/store.mjs");
      await q(`UPDATE customer_requests SET desk = jsonb_set(desk, '{handover_received_at}', to_jsonb($2::text)) WHERE id = $1`, [r.id, new Date().toISOString()]);
      const { addHistory } = await import("./_lib/desk.mjs");
      await addHistory(r.id, { what: "note", by: "Customer", text: "Confirmed they received the handover pack." }).catch(() => {});
    }
    res.statusCode = 200; return res.end(JSON.stringify({ ok: true }));
  }

  const type = DOC_TYPES.includes(query.type) ? query.type : "receipt";
  // 🔳 Their website's QR code as a picture (shown in the handover pack; &dl=1 downloads it).
  if (query.qr) {
    const r = await getByDocToken(String(query.t || "")).catch(() => null);
    const { siteUrl, siteQrPng } = await import("./_lib/siteqr.mjs");
    const url = r && siteUrl(r);
    if (!url) return message(res, 404, "This QR code isn't ready yet");
    const png = await siteQrPng(url);
    res.statusCode = 200; res.setHeader("Content-Type", "image/png");
    const host = url.replace(/^https?:\/\//, "").replace(/[^a-z0-9.-]+/gi, "-").replace(/-+$/, "");
    if (query.dl) res.setHeader("Content-Disposition", `attachment; filename="${host}-qr-code.png"`);
    return res.end(png);
  }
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
    if (type === "handover") opts.confirm = { t: String(query.t), at: r.desk?.handover_received_at || null };
    res.end(docPage(doc, r, opts));
  } catch (err) {
    console.error("doc failed", err);
    return message(res, 500, "Something went wrong");
  }
}
