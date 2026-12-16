// /api/invoices — the SIRRADDO Invoices app for businesses (the page is /invoices-app).
//   POST { action, ... } with "Authorization: Bearer iv1.…" (from signup / login).
import { dbConfigured } from "./_lib/store.mjs";
import { putFile, filesEnabled } from "./_lib/platform.mjs";
import { SITE_URL } from "../site.config.mjs";
import * as I from "./_lib/invoices.mjs";

const SITE = () => (process.env.URL || process.env.SITE_URL || SITE_URL).replace(/\/$/, "");
const fails = new Map();
function tooMany(ip, add = false) {
  const now = Date.now(), list = (fails.get(ip) || []).filter((t) => now - t < 15 * 60 * 1000);
  if (add) list.push(now);
  fails.set(ip, list);
  if (fails.size > 5000) fails.clear();
  return list.length >= 10;
}
const body = (req) => { let b = req.body; if (typeof b === "string") { try { b = JSON.parse(b); } catch { b = null; } } return b && typeof b === "object" ? b : {}; };

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  if (!dbConfigured()) return res.status(503).json({ error: "Not available right now" });
  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "unknown";
  const b = body(req);
  const a = String(b.action || "");
  try {
    await I.schema();
    if (a === "signup" || a === "login") {
      if (tooMany(ip)) return res.status(429).json({ error: "Too many tries. Wait 15 minutes and try again." });
      try {
        return res.json(a === "signup" ? await I.signUp(b) : await I.logIn(b.phone, b.password));
      } catch (e) { if (e.status === 401 || a === "signup") tooMany(ip, true); throw e; }
    }
    const me = await I.fromToken(String(req.headers.authorization || "").replace(/^Bearer\s+/i, ""));
    if (!me) return res.status(401).json({ error: "Please log in again" });
    switch (a) {
      case "me": return res.json({ business: I.pubBusiness(me), plan: await I.planOf(me), summary: await I.summary(me) });
      case "profile": return res.json(await I.saveProfile(me, b));
      case "password": return res.json(await I.changePassword(me, b.current, b.next));
      case "paystack": return res.json(await I.connectPaystack(me, b.key));
      case "logo": {
        if (!b.data) return res.json(await I.setLogo(me, null));
        if (!filesEnabled()) return res.status(503).json({ error: "Logo upload isn't available right now" });
        const type = String(b.type || "");
        if (!["image/png", "image/jpeg", "image/webp"].includes(type)) return res.status(415).json({ error: "Use a PNG or JPG picture" });
        const buf = Buffer.from(String(b.data).replace(/^data:[^,]+,/, ""), "base64");
        if (buf.length > 600 * 1024) return res.status(413).json({ error: "That picture is too big (600 KB at most)" });
        const { url } = await putFile(`invoices/${me.id}/logo.${type === "image/png" ? "png" : type === "image/webp" ? "webp" : "jpg"}`, buf, { contentType: type });
        return res.json(await I.setLogo(me, url));
      }
      case "customers": return res.json({ customers: await I.listCustomers(me) });
      case "customer_save": return res.json({ customer: await I.saveCustomer(me, b.customer || {}) });
      case "customer_delete": return res.json(await I.deleteCustomer(me, b.id));
      case "docs": return res.json({ docs: await I.listDocs(me, b) });
      case "doc": return res.json({ doc: await I.docView(me, await I.docOf(me, b.id)), link: `${SITE()}/i/` });
      case "doc_save": return res.json({ doc: await I.saveDoc(me, b.doc || {}), plan: await I.planOf(me) });
      case "doc_void": return res.json({ doc: await I.voidDoc(me, b.id) });
      case "doc_sent": return res.json(await I.markSent(me, b.id));
      case "to_invoice": return res.json({ doc: await I.quoteToInvoice(me, b.id), plan: await I.planOf(me) });
      case "pay_add": return res.json(await I.addPayment(me, b.id, b.payment || {}));
      case "pay_delete": return res.json({ doc: await I.deletePayment(me, b.payment_id) });
      case "claim_dismiss": return res.json(await I.dismissClaim(me, b.id));
      case "pro_start": return res.json(await I.startPro(me, b.period, b.email, SITE()));
      case "pro_finish": return res.json({ ...(await I.finishPro(b.ref)), plan: await I.planOf(await I.fromToken(String(req.headers.authorization || "").replace(/^Bearer\s+/i, ""))) });
      default: return res.status(400).json({ error: "Unknown action" });
    }
  } catch (e) {
    if (!e.status) console.error("invoices", a, e.message);
    return res.status(e.status || 500).json({ error: e.status ? e.message : "Something went wrong. Please try again." });
  }
}
