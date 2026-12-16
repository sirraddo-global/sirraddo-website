// 🔎 Free website check (/website-check): REAL measurements by code, never guesses. Every line of the report and the
// emails comes from a measurement below (fixed wording per result) or from the admin-editable solution map; no AI.
//
// Safety: only public http(s) addresses. Every hop (including redirects) is resolved and refused if it points to a
// private, loopback, link-local or internal address; the connection itself uses the checked IP (no DNS rebinding).
// 8-second timeout per request, 1.5 MB page limit, at most 5 redirects.
import http from "node:http";
import https from "node:https";
import dns from "node:dns";
import net from "node:net";

const TIMEOUT = Number(process.env.SITECHECK_TIMEOUT_MS) > 0 ? Number(process.env.SITECHECK_TIMEOUT_MS) : 8000, MAX_BYTES = 1.5 * 1024 * 1024, MAX_REDIRECTS = 5;
const UA = "Mozilla/5.0 (compatible; SIRRADDO-WebsiteCheck/1.0; +https://www.sirraddo.com.ng/website-check)";

/** Private / internal addresses are never fetched. */
export function privateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127) || a >= 224 || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19));
  }
  const x = ip.toLowerCase();
  if (x.startsWith("::ffff:")) return privateIp(x.slice(7));
  return x === "::" || x === "::1" || x.startsWith("fc") || x.startsWith("fd") || x.startsWith("fe80") || x.startsWith("ff");
}
const allowLocal = () => process.env.SITECHECK_ALLOW_LOCAL === "1" && process.env.NODE_ENV !== "production"; // tests only
// Refused addresses. The test flag lets ONLY the local loopback test server through; every other private range stays blocked.
const refused = (ip) => privateIp(ip) && !(allowLocal() && (ip === "127.0.0.1" || ip === "::1"));

/** Cleans what the visitor typed into a public URL, or throws a friendly error. */
export function cleanUrl(input) {
  let s = String(input || "").trim();
  if (!s) throw bad("Please type your website address.");
  if (!/^https?:\/\//i.test(s)) s = "https://" + s;
  let u; try { u = new URL(s); } catch { throw bad("That doesn't look like a website address. Example: yourbusiness.com.ng"); }
  if (!/^https?:$/.test(u.protocol)) throw bad("Only website addresses (http or https) can be checked.");
  if (u.username || u.password) throw bad("Please type the address without a username or password.");
  const host = u.hostname.toLowerCase();
  if (!allowLocal() && (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal") || net.isIP(host) || !host.includes("."))) throw bad("Please type a public website address, like yourbusiness.com.ng.");
  if (u.port && !["80", "443"].includes(u.port) && !allowLocal()) throw bad("Please type the website address without a port number.");
  u.hash = "";
  return u.toString();
}
const bad = (m) => Object.assign(new Error(m), { status: 400 });

function safeLookup(hostname, opts, cb) {
  dns.lookup(hostname, { all: true }, (err, list) => {
    if (err) return cb(err);
    const ok = (list || []).filter((x) => !refused(x.address));
    if (!ok.length) return cb(Object.assign(new Error("private address"), { code: "PRIVATE" }));
    if (opts && opts.all) return cb(null, ok);
    cb(null, ok[0].address, ok[0].family);
  });
}

/** One GET with the safety rules; follows redirects itself (each hop checked). */
export function safeGet(url, { maxBytes = MAX_BYTES, hops = 0 } = {}) {
  return new Promise((resolve) => {
    const started = Date.now();
    let u; try { u = new URL(url); } catch { return resolve({ error: "bad-url" }); }
    const ipHost = u.hostname.replace(/^\[|\]$/g, "");
    if (!/^https?:$/.test(u.protocol)) return resolve({ error: "bad-url" });
    if (net.isIP(ipHost) && refused(ipHost)) return resolve({ error: "private" }); // IP literals skip DNS lookup
    const lib = u.protocol === "https:" ? https : http;
    const req = lib.get(u, { lookup: safeLookup, timeout: TIMEOUT, headers: { "user-agent": UA, accept: "text/html,application/xhtml+xml,*/*;q=0.8" } }, (res) => {
      const loc = res.headers.location;
      if (res.statusCode >= 300 && res.statusCode < 400 && loc) {
        res.resume();
        if (hops >= MAX_REDIRECTS) return resolve({ error: "too-many-redirects" });
        let next; try { next = new URL(loc, u).toString(); } catch { return resolve({ error: "bad-redirect" }); }
        if (!/^https?:/.test(next)) return resolve({ error: "bad-redirect" });
        return safeGet(next, { maxBytes, hops: hops + 1 }).then((r) => resolve({ ...r, redirected: true, hops: (r.hops || 0) + 1 }));
      }
      const chunks = []; let size = 0, cut = false;
      res.on("data", (c) => { size += c.length; if (size > maxBytes) { cut = true; req.destroy(); } else chunks.push(c); });
      const done = () => resolve({ status: res.statusCode, url: u.toString(), headers: res.headers, body: Buffer.concat(chunks).toString("utf8"), bytes: size, cut, ms: Date.now() - started });
      res.on("end", done); res.on("close", done);
    });
    req.on("timeout", () => { req.destroy(Object.assign(new Error("timeout"), { code: "TIMEOUT" })); });
    req.on("error", (e) => resolve({ error: e.code === "PRIVATE" ? "private" : e.code === "TIMEOUT" ? "timeout" : e.code === "ENOTFOUND" ? "not-found" : "unreachable", ms: Date.now() - started }));
  });
}

// ---------- the measurements ----------
const strip = (h) => String(h || "").replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ");
const tag = (h, re) => (strip(h).match(re) || [])[1];
/** Shortens long text at a word boundary (never mid-word or mid-number), with "…". */
export function clipWords(s, max) {
  const t = String(s || "").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max + 1), sp = cut.lastIndexOf(" ");
  return (sp > max * 0.5 ? cut.slice(0, sp) : t.slice(0, max)).replace(/[\s,;:.\-·]+$/, "") + "…";
}
const text = (s) => String(s || "").replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

/** Runs every check. Returns { url, finalUrl, items: [{ key, label, state: pass|work|unknown, detail }] }. */
export async function checkSite(input) {
  const url = cleanUrl(input);
  const items = [];
  const add = (key, label, state, detail) => items.push({ key, label, state, detail });
  const page = await safeGet(url);
  if (page.error || !page.status) {
    const why = { private: "That address points to a private network, so we don't check it.", timeout: `The website took longer than ${Math.round(TIMEOUT / 1000)} seconds to answer.`, "not-found": "That website address doesn't exist (no DNS record).", "too-many-redirects": "The website redirects too many times." }[page.error] || "We couldn't connect to the website.";
    add("reachable", "Website opens", page.error === "timeout" ? "work" : "unknown", why);
    return { url, finalUrl: url, items, at: new Date().toISOString() };
  }
  if (page.status === 403 || page.status === 401 || page.status === 429 || (page.status === 503 && /cloudflare|captcha|challenge/i.test(page.body))) {
    add("reachable", "Website opens", "unknown", `The website blocked our automatic check (it answered ${page.status}). This is common with security services; it doesn't mean visitors are blocked.`);
    return { url, finalUrl: page.url, items, at: new Date().toISOString() };
  }
  if (page.status >= 400) { add("reachable", "Website opens", "work", `The website answered with an error (${page.status}).`); return { url, finalUrl: page.url, items, at: new Date().toISOString() }; }
  add("reachable", "Website opens", "pass", `It opened (answer ${page.status}).`);
  const finalHttps = page.url.startsWith("https://");
  add("https", "Secure address (https)", finalHttps ? "pass" : "work", finalHttps ? "It uses https (the padlock)." : "It opens without https, so browsers can show \"Not secure\".");
  const s = (page.ms / 1000).toFixed(1);
  add("speed", "First response time", page.ms <= 1500 ? "pass" : "work", `The page started arriving after ${s} seconds${page.ms > 1500 ? " (over 1.5 seconds; visitors on mobile data notice this)" : ""}.`);
  const kb = Math.round(page.bytes / 1024);
  add("size", "Page size (HTML only)", page.cut ? "work" : kb <= 300 ? "pass" : "work", page.cut ? "The page's HTML is larger than 1.5 MB." : `The page's HTML is ${kb} KB${kb > 300 ? " (heavy for mobile data)" : ""}. Pictures are not counted.`);
  const h = page.body;
  const vp = /<meta[^>]+name=["']viewport["'][^>]*>/i.test(strip(h));
  add("viewport", "Fits phone screens (viewport tag)", vp ? "pass" : "work", vp ? "It has the viewport tag phones need." : "It has no viewport tag, so phones may show it tiny or zoomed out.");
  const title = text(tag(h, /<title[^>]*>([\s\S]*?)<\/title>/i));
  add("title", "Page title", title ? "pass" : "work", title ? `"${clipWords(title, 120)}" (${title.length} characters)` : "The page has no title (the text shown in browser tabs and search results).");
  const desc = (strip(h).match(/<meta[^>]+name=["']description["'][^>]*content=["']([^"']*)["']/i) || strip(h).match(/<meta[^>]+content=["']([^"']*)["'][^>]*name=["']description["']/i) || [])[1];
  add("description", "Page description", desc && desc.trim() ? "pass" : "work", desc && desc.trim() ? `"${clipWords(text(desc), 200)}" (${text(desc).length} characters)` : "The page has no meta description (the short summary search results can show).");
  const h1 = (strip(h).match(/<h1[\s>]/gi) || []).length;
  add("h1", "Main heading (H1)", h1 === 1 ? "pass" : "work", h1 === 1 ? "It has one main heading." : h1 === 0 ? "The page has no main heading (H1)." : `The page has ${h1} main headings (H1); one is usual.`);
  const imgs = strip(h).match(/<img\b[^>]*>/gi) || [];
  const noAlt = imgs.filter((i) => !/\balt\s*=/i.test(i)).length;
  add("alt", "Picture descriptions (alt text)", imgs.length === 0 ? "pass" : noAlt === 0 ? "pass" : "work", imgs.length === 0 ? "No pictures found in the page's HTML." : noAlt === 0 ? `All ${imgs.length} pictures have a description.` : `${noAlt} of ${imgs.length} pictures have no description (alt text).`);
  const contact = /href=["'](tel:|https?:\/\/(wa\.me|api\.whatsapp\.com|chat\.whatsapp\.com|wa\.link))/i.test(h);
  add("contact", "Tap-to-call or WhatsApp link", contact ? "pass" : "work", contact ? "It has a link visitors can tap to call or WhatsApp." : "No tap-to-call (tel:) or WhatsApp link found on the page.");
  const origin = new URL(page.url).origin;
  const [sm, rb] = await Promise.all([safeGet(origin + "/sitemap.xml", { maxBytes: 512 * 1024 }), safeGet(origin + "/robots.txt", { maxBytes: 128 * 1024 })]);
  if (sm.error) add("sitemap", "Sitemap (sitemap.xml)", "unknown", "We couldn't open /sitemap.xml.");
  else add("sitemap", "Sitemap (sitemap.xml)", sm.status === 200 && /<(urlset|sitemapindex)/i.test(sm.body) ? "pass" : "work", sm.status === 200 && /<(urlset|sitemapindex)/i.test(sm.body) ? "It has a sitemap.xml." : "No sitemap.xml found.");
  if (rb.error) add("robots", "robots.txt", "unknown", "We couldn't open /robots.txt.");
  else add("robots", "robots.txt", rb.status === 200 && !/<html/i.test(rb.body) ? "pass" : "work", rb.status === 200 && !/<html/i.test(rb.body) ? "It has a robots.txt." : "No robots.txt found.");
  const ps = await pageSpeed(page.url);
  if (ps.score == null) add("pagespeed", "Mobile speed score (Google PageSpeed)", "unknown", "Google's speed tool did not respond. Please try again later.");
  else add("pagespeed", "Mobile speed score (Google PageSpeed)", ps.score >= 50 ? "pass" : "work", `Google's mobile speed score: ${ps.score} out of 100.`);
  return { url, finalUrl: page.url, items, at: new Date().toISOString() };
}

/** Google PageSpeed Insights (mobile). Uses PAGESPEED_API_KEY from the server's .env when set (recommended: without a
 *  key Google allows only a few anonymous checks and often answers "quota exceeded"). Tries twice.
 *  Returns { score } or { error: "no-key-quota" | "no-response" }. */
async function pageSpeed(url) {
  const key = process.env.PAGESPEED_API_KEY;
  if (process.env.SITECHECK_NO_PAGESPEED === "1") return { error: "off" };
  let last = "no-response";
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), attempt ? 15000 : 22000);
      const r = await fetch(`https://www.googleapis.com/pagespeedonline/v5/runPagespeed?url=${encodeURIComponent(url)}&strategy=mobile&category=performance${key ? `&key=${encodeURIComponent(key)}` : ""}`, { signal: ctl.signal });
      clearTimeout(t);
      if (r.ok) { const j = await r.json(); const sc = j?.lighthouseResult?.categories?.performance?.score; if (typeof sc === "number") return { score: Math.round(sc * 100) }; }
      else { last = r.status === 429 && !key ? "no-key-quota" : "no-response"; if (r.status !== 429 && r.status < 500) { console.error("pagespeed", r.status); break; } }
    } catch { last = "no-response"; }
    if (!attempt) await new Promise((res) => setTimeout(res, 1500));
  }
  return { error: last };
}

// ---------- the solution map (admin-editable): finding → a real service, price from our price data ----------
export const SERVICES = { minisite: "Mini website", starter: "Starter website", business: "Business website", store: "Online Store", maps: "Google Maps listing", whatsapp: "WhatsApp Business setup" };
export const DEFAULT_MAP = {
  reachable: { svc: "business", note: "A new, reliable website on our hosting." },
  https: { svc: "business", note: "Every website we build has https (the padlock) included." },
  speed: { svc: "business", note: "A light, fast website built for mobile data." },
  size: { svc: "business", note: "A light, fast website built for mobile data." },
  viewport: { svc: "business", note: "A website made for phones first." },
  title: { svc: "business", note: "Basic SEO is included: titles and descriptions on every page." },
  description: { svc: "business", note: "Basic SEO is included: titles and descriptions on every page." },
  h1: { svc: "business", note: "Basic SEO is included: clear headings on every page." },
  alt: { svc: "business", note: "Every picture gets a description." },
  contact: { svc: "minisite", note: "Tap-to-call and WhatsApp buttons on every page." },
  sitemap: { svc: "business", note: "Basic SEO is included: sitemap.xml and robots.txt." },
  robots: { svc: "business", note: "Basic SEO is included: sitemap.xml and robots.txt." },
  pagespeed: { svc: "business", note: "A light, fast website built for mobile data." },
};
const naira = (n) => "₦" + Number(n).toLocaleString("en-NG");
export async function getMap() {
  const { getMeta } = await import("./store.mjs");
  let saved = {}; try { saved = JSON.parse((await getMeta(["sitecheck_map"])).sitecheck_map || "{}") || {}; } catch { saved = {}; }
  const out = {};
  for (const [k, d] of Object.entries(DEFAULT_MAP)) { const s = saved[k] || {}; out[k] = { svc: SERVICES[s.svc] ? s.svc : d.svc, note: typeof s.note === "string" && s.note.trim() ? s.note.trim().slice(0, 160) : d.note }; }
  return out;
}
export async function saveMap(input = {}) {
  const { setMeta } = await import("./store.mjs");
  const clean = {};
  for (const k of Object.keys(DEFAULT_MAP)) { const v = input[k] || {}; if (SERVICES[v.svc] || v.note) clean[k] = { svc: SERVICES[v.svc] ? v.svc : DEFAULT_MAP[k].svc, note: String(v.note || "").replace(/[<>]/g, "").trim().slice(0, 160) }; }
  await setMeta("sitecheck_map", JSON.stringify(clean));
  return getMap();
}
/** Price of each mapped service, from the site's own data (packages + side-service catalog). */
export async function servicePrices() {
  const { FIXED_PRICES } = await import("../lead.mjs");
  const p = { starter: { price: FIXED_PRICES["Starter website"], from: false }, business: { price: FIXED_PRICES["Business website"], from: false }, store: { price: 150000, from: true } };
  try {
    const C = await import("./catalog.mjs"); const { QUICK_SERVICES } = await import("./graphics.mjs"); const cat = await C.getCatalog();
    for (const k of ["minisite", "maps", "whatsapp"]) { const s = QUICK_SERVICES.find((x) => x.key === k); if (s) p[k] = { price: C.priceOf(s, cat), from: k === "minisite" }; }
  } catch { /* packages only */ }
  return p;
}
/** The suggested fixes for the findings that need work (one line per service, the notes under it). */
export async function suggestedFixes(result) {
  const map = await getMap(), prices = await servicePrices();
  const by = new Map();
  for (const it of result.items.filter((x) => x.state === "work")) {
    const m = map[it.key]; if (!m || !prices[m.svc]) continue;
    const e = by.get(m.svc) || { svc: m.svc, name: SERVICES[m.svc], price: `${prices[m.svc].from ? "from " : ""}${naira(prices[m.svc].price)}`, notes: new Set(), fixes: [] };
    e.notes.add(m.note); e.fixes.push(it.label); by.set(m.svc, e);
  }
  return [...by.values()].map((e) => ({ ...e, notes: [...e.notes] }));
}

/** A short WhatsApp message from their site and the top findings (no AI). */
export function waText(name, result) {
  const top = result.items.filter((x) => x.state === "work").slice(0, 3).map((x) => x.label.toLowerCase());
  return `Hi SIRRADDO, I'm ${name}. I ran the free website check on ${result.finalUrl || result.url}.${top.length ? ` It flagged: ${top.join(", ")}.` : " It passed the checks."} Can you help me?`.slice(0, 500);
}

/** The plain report (HTML), used on screen and in the emails: only measured results and map-based suggestions. */
export function reportHtml(result, fixes, { esc }) {
  const group = (state, title) => { const l = result.items.filter((x) => x.state === state); return l.length ? `<h3 style="margin:16px 0 6px;font-size:16px">${title} (${l.length})</h3><ul style="padding-left:18px;margin:0">${l.map((x) => `<li><b>${esc(x.label)}</b>: ${esc(x.detail)}</li>`).join("")}</ul>` : ""; };
  const anyWork = result.items.some((x) => x.state === "work");
  return `<p style="font-size:13px;color:#4A5568">Automatic check, not a full review. Checked ${esc(result.finalUrl || result.url)} on ${esc(checkedAt(result.at))}.</p>`
    + group("work", "Needs work") + group("pass", "Passed") + group("unknown", "Could not check")
    + (fixes.length ? `<h3 style="margin:16px 0 6px;font-size:16px">Suggested fixes</h3><ul style="padding-left:18px;margin:0">${fixes.map((f) => `<li><b>${esc(f.name)}</b> (${esc(f.price)}): ${esc(f.notes.join(" "))}</li>`).join("")}</ul><p style="font-size:13px;color:#4A5568">A suggested fix, not a promise. The final price is confirmed on your written quote.</p>`
      : !anyWork ? (result.items.some((x) => x.state === "pass") ? `<h3 style="margin:16px 0 6px;font-size:16px">No fixes needed</h3><p style="margin:0">Everything we could check passed.</p>` : `<p style="margin:16px 0 0">We couldn't check the website, so there are no suggestions yet. You can try again later or message us on WhatsApp.</p>`) : "");
}
/** "16 Dec 2026, 19:05 WAT" */
export const checkedAt = (at) => new Date(at).toLocaleString("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) + " WAT";

// ---------- limits and the kill switch ----------
const perIp = new Map();
export function tooMany(ip, now = Date.now()) {
  const list = (perIp.get(ip) || []).filter((t) => now - t < 3600000);
  if (list.length >= 5) return true;
  list.push(now); perIp.set(ip, list); if (perIp.size > 5000) perIp.clear();
  return false;
}
const daily = { key: "", n: 0 };
export function overDaily(now = new Date()) {
  const k = now.toISOString().slice(0, 10);
  if (daily.key !== k) { daily.key = k; daily.n = 0; }
  const cap = Number(process.env.SITECHECK_DAILY_CAP) > 0 ? Number(process.env.SITECHECK_DAILY_CAP) : 300;
  if (daily.n >= cap) return true;
  daily.n++; return false;
}
export const _reset = () => { perIp.clear(); daily.key = ""; daily.n = 0; };
