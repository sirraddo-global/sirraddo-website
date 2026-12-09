// GET /privacy, /terms, /refunds: the built page, with the text saved in Admin → Settings → Policies & notices
// (when there is one) in place of the built-in text. GET /api/policy?notice=1: the short form notice + opt-in wording.
import { policyPage, formNotice } from "./_lib/policies.mjs";

const PAGES = { "/privacy": "privacy", "/privacy.html": "privacy", "/terms": "terms", "/terms.html": "terms", "/refunds": "refunds", "/refunds.html": "refunds" };

export default async function handler(req, res) {
  const path = String(req.url || "").split("?")[0].replace(/\/$/, "") || "/";
  if (path === "/api/policy") {
    res.setHeader("Cache-Control", "public, max-age=300");
    try { return res.status(200).json(await formNotice()); } catch { return res.status(200).json({ notice: 'We use your details only to reply and do your order. See our <a href="/privacy">Privacy Policy</a>.', notice_v: 1, optin: "Yes, send me occasional offers. I can stop them at any time.", optin_v: 1 }); }
  }
  const doc = PAGES[path];
  if (!doc || !["GET", "HEAD"].includes(req.method)) return res.status(404).json({ error: "Not found" });
  const html = await policyPage(doc).catch(() => null);
  if (!html) return res.status(404).json({ error: "Not found" });
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "public, max-age=120");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.statusCode = 200;
  return res.end(html);
}
