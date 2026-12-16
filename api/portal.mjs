// 👤 My SIRRADDO (/my): a client's orders in one place. Sign-in is by email link only (no passwords): the link is sent
// ONLY to an email already on one of their orders, works once, for 30 minutes, then a private cookie keeps them signed
// in for 7 days. The page never contains a private link: every button goes through /my/go, which checks the session
// and the order, then forwards. Tokens are never logged, never put in the page, never sent to analytics.
//
// GET  /my               the page (or, with ?k=…, signs in and forwards to /my so the key leaves the address bar)
// GET  /my/go?id=&to=    manage | change | preview | invoice | review | track → forwards to the order's own link
// GET  /api/portal       the signed-in client's orders (no tokens)
// POST /api/portal       { action: "signin", email } | { action: "new_manage", id } | { action: "signout" }
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { q, getRequest, getMeta, setMeta, reference, customerEmail, customerEmailConfigured, sendCustomerEmail, esc } from "./_lib/store.mjs";
import { PUBLIC_DIR } from "./_lib/policies.mjs";

const SECRET = () => process.env.PORTAL_SECRET || process.env.CRON_SECRET || process.env.ADMIN_PASSWORD || "sirraddo";
const sign = (s) => createHmac("sha256", SECRET()).update("my:" + s).digest("base64url").slice(0, 32);
const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && timingSafeEqual(x, y); };
const KEY_MIN = 30, SESSION_DAYS = 7, COOKIE = "my_s";
const STAGE = { content: "Collecting your details", building: "Building", review: "Ready for your review", live: "Live" };
const naira = (n) => "₦" + Number(n || 0).toLocaleString("en-NG");

// ---------- small limits (per server; enough against guessing and email bombing) ----------
const hits = new Map();
function limited(key, max, ms) {
  const now = Date.now(), l = (hits.get(key) || []).filter((t) => now - t < ms);
  if (l.length >= max) { hits.set(key, l); return true; }
  l.push(now); hits.set(key, l); if (hits.size > 10000) hits.clear(); return false;
}
export const _reset = () => hits.clear();

// ---------- keys and sessions ----------
export function signinKey(email, now = Date.now()) {
  const body = Buffer.from(JSON.stringify({ e: email, x: now + KEY_MIN * 60000, n: randomBytes(6).toString("base64url") })).toString("base64url");
  return `${body}.${sign(body)}`;
}
function readKey(k) {
  const [body, mac] = String(k || "").split(".");
  if (!body || !mac || body.length > 400 || !same(mac, sign(body))) return null;
  try { const v = JSON.parse(Buffer.from(body, "base64url").toString()); return v.x > Date.now() && typeof v.e === "string" ? v : null; } catch { return null; }
}
function session(req) {
  const m = String(req.headers.cookie || "").match(/(?:^|;\s*)my_s=([^;]+)/);
  if (!m) return null;
  const [body, mac] = m[1].split(".");
  if (!body || !mac || !same(mac, sign("s" + body))) return null;
  try { const v = JSON.parse(Buffer.from(body, "base64url").toString()); return v.x > Date.now() ? v.e : null; } catch { return null; }
}
function cookieFor(req, email) {
  const body = Buffer.from(JSON.stringify({ e: email, x: Date.now() + SESSION_DAYS * 86400000 })).toString("base64url");
  const secure = /https/.test(String(req.headers["x-forwarded-proto"] || "")) || process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${COOKIE}=${body}.${sign("s" + body)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}${secure}`;
}
const PRIVATE = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "no-referrer" };
const head = (res) => { for (const [k, v] of Object.entries(PRIVATE)) res.setHeader(k, v); };

// ---------- the client's orders ----------
export async function ordersFor(email) {
  const e = String(email || "").trim().toLowerCase();
  if (!e) return [];
  const rows = await q(`SELECT id FROM customer_requests WHERE status = 'won' AND (lower(email) = $1 OR lower(contact) = $1) ORDER BY created_at DESC LIMIT 30`, [e]);
  return (await Promise.all(rows.map((x) => getRequest(x.id)))).filter((r) => r && (customerEmail(r) || "").toLowerCase() === e);
}
async function viewOf(r) {
  const D = await import("./_lib/docs.mjs"), C = await import("./_lib/changes.mjs"), { isQuick } = await import("./_lib/graphics.mjs").catch(() => ({ isQuick: () => false }));
  const quick = (() => { try { return isQuick(r.interest); } catch { return false; } })();
  // A quick service that became a web page (Mini website, QR menu…) is a website here: change requests, link, renewal.
  const site = !quick || Boolean(r.website_url || r.live_on);
  const paid = D.projectPaid(r), bal = D.balance(r);
  const changes = !site ? [] : (await C.listChanges(r.id, 10).catch(() => [])).map((c) => ({ text: String(c.body || "").slice(0, 140), status: c.status === "done" ? "Done" : c.status === "open" ? "Open" : String(c.status || ""), at: c.created_at }));
  const m = r.shop?.manage || {};
  const live = r.project_stage === "live" || (quick && Boolean(r.live_on));
  const rated = await q(`SELECT 1 FROM site_reviews WHERE client_id = $1 LIMIT 1`, [r.id]).then((x) => x.length > 0).catch(() => false);
  return {
    id: r.id, ref: reference(r.id), what: r.interest, business: r.business || "",
    stage: quick ? (live ? "Live" : r.job_stage || "In progress") : STAGE[r.project_stage] || "Getting started", live,
    website: live ? (r.website_url || (r.hosting?.domain ? `https://${r.hosting.domain}` : "")) : "",
    total: r.quote_amount != null ? naira(r.quote_amount) : null, paid: naira(paid), balance: bal != null ? naira(bal) : null, paidUp: bal === 0,
    renewal: site && r.renewal_due ? r.renewal_due : null, renewalAmount: site && r.renewal_amount ? naira(r.renewal_amount) : null,
    can: { manage: !quick && live && !(m.revoked && !m.token) && r.shop?.manageOff !== true, change: site && Boolean(r.live_on || live || r.preview_token), preview: !quick && Boolean(r.preview_token) && !live,
      invoice: r.quote_amount != null, review: live && !rated, track: quick && !live && Boolean(r.doc_token), newManage: !quick && live && Boolean(m.token) },
    revoked: Boolean(m.revoked && !m.token), changes,
    wa: `https://wa.me/2348167550937?text=${encodeURIComponent(`Hello SIRRADDO, about my order ${reference(r.id)} (${r.interest}).`)}`,
  };
}
const mask = (e) => String(e).replace(/^(.)[^@]*(@.).*(\..+)$/, "$1***$2***$3");

async function signinEmail(to, key) {
  const A = await import("./_lib/automation.mjs");
  const url = `${A.SITE}/my?k=${key}`;
  await sendCustomerEmail(to, "Your sign-in link for My SIRRADDO", A.customerHtml({ name: "there" }, [
    "Tap the button to see your orders, invoices and website links in My SIRRADDO.",
    `The link works once, for ${KEY_MIN} minutes. If you didn't ask for it, you can ignore this email.`,
  ], { url, label: "Open My SIRRADDO" }), undefined, undefined, { keep: false });
}

export default async function handler(req, res) {
  const url = new URL(req.url || "/", "http://x");
  const path = url.pathname.replace(/\.html$/, "").replace(/\/$/, "");
  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "unknown";
  head(res);

  if (req.method === "GET" && path === "/my") {
    const k = url.searchParams.get("k");
    if (k) {
      const v = readKey(k);
      const used = v ? (await getMeta([`my_used_${v.n}`]).catch(() => ({})))[`my_used_${v.n}`] : null;
      res.statusCode = 303;
      if (v && !used && !limited("key:" + ip, 20, 3600000)) {
        await setMeta(`my_used_${v.n}`, "1").catch(() => {});
        res.setHeader("Set-Cookie", cookieFor(req, v.e)); res.setHeader("Location", "/my"); return res.end();
      }
      res.setHeader("Location", "/my?expired=1"); return res.end();
    }
    const html = await readFile(join(PUBLIC_DIR(), "my.html"), "utf8").catch(() => null);
    if (!html) { res.statusCode = 404; return res.end("Not found"); }
    res.statusCode = 200; res.setHeader("Content-Type", "text/html; charset=utf-8"); return res.end(html);
  }

  if (req.method === "GET" && path === "/my/go") {
    const email = session(req);
    const id = Number(url.searchParams.get("id")), to = url.searchParams.get("to");
    const back = (why) => { res.statusCode = 303; res.setHeader("Location", `/my?${why}=1`); return res.end(); };
    if (!email) return back("signin");
    const r = Number.isInteger(id) ? await getRequest(id) : null;
    if (!r || r.status !== "won" || (customerEmail(r) || "").toLowerCase() !== email) return back("notfound");
    const v = await viewOf(r);
    let target = null;
    const SITE = (await import("./_lib/automation.mjs")).SITE;
    if (to === "manage" && v.can.manage) target = (await (await import("./_lib/manage.mjs")).manageLink(r.id, { by: "Customer (My SIRRADDO)" })).url;
    else if (to === "change" && v.can.change) target = await (await import("./_lib/changes.mjs")).changeLink(r.id);
    else if (to === "preview" && v.can.preview) target = `${SITE}/preview?t=${r.preview_token}`;
    else if (to === "invoice" && v.can.invoice) { const { ensureDocToken } = await import("./_lib/store.mjs"); const row = await ensureDocToken(r.id); target = `${SITE}/doc?t=${row.doc_token}&type=invoice`; }
    else if (to === "track" && v.can.track) target = `${SITE}/track?t=${r.doc_token}`;
    else if (to === "review" && v.can.review) target = await (await import("./_lib/reviews.mjs")).clientReviewUrl(r.id);
    if (!target) return back("notfound");
    res.statusCode = 303; res.setHeader("Location", target); return res.end();
  }

  if (path !== "/api/portal") { res.statusCode = 404; return res.end("Not found"); }
  res.setHeader("Content-Type", "application/json");
  const send = (code, o) => { res.statusCode = code; return res.end(JSON.stringify(o)); };

  if (req.method === "GET") {
    const email = session(req);
    if (!email) return send(401, { error: "Please sign in." });
    const list = await ordersFor(email);
    return send(200, { email: mask(email), orders: await Promise.all(list.map(viewOf)) });
  }
  if (req.method !== "POST") return send(405, { error: "Method not allowed" });
  let body = req.body;
  if (typeof body === "string") { try { body = JSON.parse(body); } catch { body = {}; } }
  body = body && typeof body === "object" ? body : {};

  if (body.action === "signout") { res.setHeader("Set-Cookie", `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`); return send(200, { ok: true }); }

  if (body.action === "signin") {
    const SAME = { ok: true, note: "If that email is on one of your orders, we've sent you a sign-in link. It works for 30 minutes. Check your spam folder too." };
    if (typeof body.website === "string" && body.website.trim()) return send(200, SAME); // honeypot
    const email = String(body.email || "").trim().toLowerCase().slice(0, 200);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return send(400, { error: "Please type the email you used for your order." });
    if (limited("ip:" + ip, 6, 3600000)) return send(429, { error: "Too many tries. Please wait an hour, or WhatsApp us." });
    if (limited("em:" + email, 3, 3600000)) return send(200, SAME);
    if (!customerEmailConfigured()) return send(503, { error: "Sign-in by email isn't available right now. Please WhatsApp us." });
    const list = await ordersFor(email).catch(() => []);
    if (list.length) await signinEmail(email, signinKey(email)).catch((e) => console.error("my sirraddo email failed", e.message));
    return send(200, SAME); // same answer either way: never says whether an email has orders
  }

  if (body.action === "new_manage") {
    const email = session(req);
    if (!email) return send(401, { error: "Please sign in." });
    const r = await getRequest(Number(body.id));
    if (!r || r.status !== "won" || (customerEmail(r) || "").toLowerCase() !== email) return send(404, { error: "Not found" });
    const m = r.shop?.manage || {};
    if (!m.token) return send(400, { error: "Please WhatsApp us for a new link." });
    if (limited("nm:" + r.id, 3, 86400000)) return send(429, { error: "You've asked for 3 new links today. Please try tomorrow, or WhatsApp us." });
    const M = await import("./_lib/manage.mjs"), A = await import("./_lib/automation.mjs");
    const { url: link } = await M.manageLink(r.id, { renew: true, by: "Customer (My SIRRADDO)", why: "asked for a new link" });
    const to = customerEmail(r);
    await sendCustomerEmail(to, `Your new "${M.manageTitle(r)}" link (${reference(r.id)})`, A.customerHtml(r, [
      `Here is your new private link to manage your ${r.interest === "Online Store" ? "store" : "website"}. Your old link has stopped working.`,
      "Keep this link private: anyone with it can change your website's details.",
    ], { url: link, label: M.manageTitle(r) }), undefined, undefined, { keep: false });
    try { (await import("./_lib/desk.mjs")).addHistory(r.id, { what: "manage-link-renewed", by: "Customer (My SIRRADDO)" }); } catch { /* history is optional */ }
    return send(200, { ok: true, note: "We've emailed a new link to the email on your order. Your old link has stopped working." });
  }
  return send(400, { error: "Unknown action" });
}
void esc;
