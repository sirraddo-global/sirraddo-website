// GET /privacy, /terms, /refunds: the built page, with the text saved in Admin → Settings → Policies & notices
// (when there is one) in place of the built-in text. GET /api/policy?notice=1: the short form notice + opt-in wording.
import { policyPage, formNotice, esc } from "./_lib/policies.mjs";

const str = (v) => (typeof v === "string" ? v.trim() : "");

const PAGES = { "/privacy": "privacy", "/privacy.html": "privacy", "/terms": "terms", "/terms.html": "terms", "/refunds": "refunds", "/refunds.html": "refunds" };

export default async function handler(req, res) {
  const path = String(req.url || "").split("?")[0].replace(/\/$/, "") || "/";
  if (path === "/api/policy" && req.method !== "POST" && (req.query || {}).faq) {
    res.setHeader("Cache-Control", "public, max-age=300");
    const S = await import("./_lib/support.mjs");
    if (String(req.query.faq) === "all") return res.status(200).json(await S.allQuestions().catch(() => ({ custom: false, questions: [] })));
    return res.status(200).json({ questions: await S.commonQuestions().catch(() => []) });
  }
  if (path === "/api/policy" && req.method !== "POST") {
    res.setHeader("Cache-Control", "public, max-age=300");
    try { return res.status(200).json(await formNotice()); } catch { return res.status(200).json({ notice: 'We use your details only to reply and do your order. See our <a href="/privacy">Privacy Policy</a>.', notice_v: 1, optin: "Yes, send me occasional offers. I can stop them at any time.", optin_v: 1 }); }
  }
  const ip = String(req.headers?.["x-forwarded-for"] || "").split(",")[0].trim() || "?";
  const { limited } = await import("./_lib/desk-links.mjs");
  const body = typeof req.body === "string" ? (() => { try { return JSON.parse(req.body); } catch { return {}; } })() : req.body || {};
  // Data requests from /my-data (see, correct or delete my data; stop marketing).
  if (path === "/api/policy" && req.method === "POST" && body.action === "data_request") {
    if (str(body.website)) return res.status(200).json({ ok: true });
    if (limited(ip, "data-req", 5, 3600000)) return res.status(429).json({ error: "Too many requests. Please try again later, or email info@sirraddo.com.ng." });
    try { const D = await import("./_lib/dataprotect.mjs"); return res.status(200).json({ ok: true, ...(await D.submitRequest(body)) }); }
    catch (e) { return res.status(e.status || 500).json({ error: e.status ? e.message : "Couldn't save right now. Please email info@sirraddo.com.ng." }); }
  }
  // The data processing agreement for a store owner: /dpa?t=… (read, then accept with name and tick).
  if (path === "/dpa") {
    res.setHeader("X-Robots-Tag", "noindex, nofollow"); res.setHeader("Referrer-Policy", "no-referrer"); res.setHeader("Cache-Control", "no-store");
    if (limited(ip, "dpa", 30)) return res.status(429).json({ error: "Too many tries. Please wait a few minutes." });
    const D = await import("./_lib/dataprotect.mjs");
    const t = String((req.query || {}).t || body.t || "");
    if (req.method === "POST") {
      try { return res.status(200).json(await D.dpaAccept(t, { name: body.name, agree: body.agree === true }, ip)); }
      catch (e) { return res.status(e.status || 500).json({ error: e.status ? e.message : "Something went wrong. Please try again." }); }
    }
    const v = await D.dpaView(t).catch(() => null);
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.statusCode = v ? 200 : 404;
    const page = (inner) => `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Data processing agreement · SIRRADDO</title><body style="margin:0;background:#F5F7FB;font-family:Inter,system-ui,Arial,sans-serif;color:#1B2433;line-height:1.55"><div style="max-width:720px;margin:24px auto;padding:22px;background:#fff;border:1px solid #E1E6EF;border-radius:16px">${inner}</div></body>`;
    if (!v) return res.end(page("<h1>Link not found</h1><p>Please ask SIRRADDO for a new link.</p>"));
    if (v.accepted) return res.end(page(`<p style="background:#E8F6EE;padding:10px 12px;border-radius:10px"><b>✅ Accepted</b> by ${esc(v.by)} on ${new Date(v.at).toLocaleString("en-GB", { timeZone: "Africa/Lagos" })}. Keep this page for your records.</p>${v.html}`));
    return res.end(page(`${v.html}<form id="f" style="margin-top:20px;border-top:1px solid #E1E6EF;padding-top:16px"><label style="display:block;font-weight:700;margin-bottom:6px">Your full name</label><input id="n" autocomplete="name" style="width:100%;box-sizing:border-box;padding:12px;font:inherit;border:1px solid #C8D0DC;border-radius:10px"><label style="display:flex;gap:10px;margin:14px 0"><input type="checkbox" id="a" style="width:22px;height:22px"> I have read this and accept it for ${esc(v.store)}.</label><p id="m" role="alert" style="color:#B42318;font-weight:600"></p><button style="width:100%;padding:14px;border:0;border-radius:12px;background:#D9A21B;color:#13254F;font:inherit;font-weight:800">Accept</button></form>
<script>document.getElementById('f').addEventListener('submit',function(e){e.preventDefault();var m=document.getElementById('m');fetch(location.pathname+location.search,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:document.getElementById('n').value,agree:document.getElementById('a').checked})}).then(function(r){return r.json().then(function(j){if(!r.ok)throw new Error(j.error||'Something went wrong');location.reload();});}).catch(function(er){m.textContent=er.message;});});</script>`));
  }
  // /help: the FAQ you edit in Admin → Settings → FAQ.
  if (path === "/help" || path === "/help.html") {
    const S = await import("./_lib/support.mjs");
    const { readFile } = await import("node:fs/promises"); const { join } = await import("node:path");
    const { PUBLIC_DIR } = await import("./_lib/policies.mjs");
    const file = await readFile(join(PUBLIC_DIR(), "help.html"), "utf8").catch(() => null);
    if (!file) return res.status(404).json({ error: "Not found" });
    const faq = await S.faqHtml().catch(() => null);
    res.setHeader("Content-Type", "text/html; charset=utf-8"); res.setHeader("Cache-Control", "public, max-age=120"); res.statusCode = 200;
    return res.end(faq ? file.replace(/<!--faq-->[\s\S]*?<!--\/faq-->/, `<!--faq-->\n${faq}\n<!--/faq-->`) : file);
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
