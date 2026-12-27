// Quick-service orders from /design and /services (flyers, CVs, Google Maps listing, mini websites…).
// GET  /api/order            → { visible: [keys] }  which services are switched on (Admin → Packages → Side services)
// POST /api/order (or /api/design)
// Body: { name, contact, email?, business?, service, words, size?, colours?, style?, deadline?, files?: [{url,name}], from?, website? }
// Files are uploaded first with /api/chat-upload (s = the form's session id). With an email the price is set as the
// quote (full payment, deposit_pct 100) and the reply has the payment link; without one we follow up on WhatsApp.
// Returns { ok, ref, pay?, track? }  (track = the customer's order tracker page)
// GET /track?t=…  → the tracker page (stages, promised date, pay button while unpaid).
import { SITE_URL, printService } from "../site.config.mjs";
import { saveRequest, emailRequest, reference, getRequest, updateRequest, ensureDocToken } from "./_lib/store.mjs";
import { acknowledgeLead, applyRules } from "./_lib/automation.mjs";
import { payLink } from "./_lib/paystack.mjs";
import { cleanOrder, visibleKeys, QUICK_SERVICES } from "./_lib/graphics.mjs";
import { trackPage } from "./_lib/track.mjs";
import { listGallery, listReviews, addReview } from "./_lib/showcase.mjs";
import { getByDocToken } from "./_lib/store.mjs";
import { getSettings } from "./_lib/store.mjs";
import { validContact } from "./lead.mjs";

const hits = new Map();
function rateLimited(ip) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < 60 * 60 * 1000);
  list.push(now); hits.set(ip, list);
  if (hits.size > 5000) hits.clear();
  return list.length > 8;
}
const str = (v, n) => (typeof v === "string" ? v.trim().slice(0, n) : "");

const PREVIEWS = new Map();
const PV_PAGES = new Map();
const IDEAS = new Map();
export const REFERRAL_OFF = 1000;
// "Order again" from the tracking page: the service and the details to fill the form with (no personal data beyond their own order).
async function againOrder(token) {
  const row = await getByDocToken(token.slice(0, 100)).catch(() => null);
  if (!row) return {};
  const d = String(row.details || ""), f = (label) => (d.match(new RegExp("^" + label + ":\\s*(.+)$", "m")) || [])[1] || "";
  return { service: row.interest, business: f("Business name") || row.business || "", colours: f("Colours"), style: f("Style / ideas"),
    info: { sell: f("What they sell"), person: f("Name on card"), title: f("Job title"), phone: f("Phone on design"), bizmail: f("Email on design"), web: f("Website"), address: f("Address / area"), socials: f("Social handles") } };
}
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  let visible;
  await (await import("./_lib/samples.mjs")).applySeasons().catch(() => {});
  try { visible = visibleKeys(await getSettings()); } catch { visible = visibleKeys({}); }
  const ip0 = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "unknown";
  const path = new URL(String(req.url || "/"), "https://x").pathname;
  // Live one-page preview (Mini website, QR menu), shown in a sandboxed frame on the order form. Kept 10 minutes.
  if (req.method === "GET" && (req.query || {}).pv) {
    const hit = PV_PAGES.get(String(req.query.pv));
    res.setHeader("X-Robots-Tag", "noindex"); res.setHeader("Referrer-Policy", "no-referrer");
    if (!hit || Date.now() - hit.at > 600000) { res.statusCode = 404; res.setHeader("Content-Type", "text/html; charset=utf-8"); return res.end("<!doctype html><meta charset=utf-8><p style=\"font-family:sans-serif;padding:20px\">This preview has expired. Change a word on the form to see it again.</p>"); }
    res.statusCode = 200; res.setHeader("Content-Type", "text/html; charset=utf-8");
    return res.end(hit.html);
  }
  // "Stop reminders" from a reminder: a page with one button (link previews in chat apps don't stop them by accident).
  if (path === "/stop") {
    const { limited } = await import("./_lib/desk-links.mjs");
    if (limited(ip0, "stop", 30)) return res.status(429).json({ error: "Too many tries." });
    const t = String((req.query || {}).t || "");
    const pageOut = (h1, p, form) => { res.statusCode = 200; res.setHeader("Content-Type", "text/html; charset=utf-8"); res.setHeader("X-Robots-Tag", "noindex"); res.setHeader("Cache-Control", "no-store");
      res.end(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Reminders · SIRRADDO</title><body style="margin:0;background:#F5F7FB;font-family:Inter,system-ui,Arial,sans-serif;color:#1B2433"><div style="max-width:480px;margin:40px auto;padding:24px;background:#fff;border:1px solid #E1E6EF;border-radius:16px"><h1 style="color:#13254F;font-size:1.3rem">${h1}</h1><p>${p}</p>${form || ""}</div></body>`); };
    if (req.method === "POST") {
      const { stopByToken } = await import("./_lib/followup.mjs");
      const r = await stopByToken(t).catch(() => null);
      return r ? pageOut("Done: no more reminders", "We won't send you more reminders. If you still want your order, just message us on WhatsApp.") : pageOut("Link not found", "Please message us on WhatsApp.");
    }
    return pageOut("Stop reminders?", "Tap below and we won't send you more reminders about your orders.", `<form method="post" action="/stop?t=${encodeURIComponent(t)}"><button style="font:inherit;font-weight:700;background:#13254F;color:#fff;border:0;border-radius:10px;padding:12px 18px">Stop reminders</button></form>`);
  }
  // 🛍 Private download link for a paid order (template shop, free tools' clean files): /dl?t=…[&f=file|edit]
  if (path === "/dl") {
    const { limited } = await import("./_lib/desk-links.mjs");
    const D = await import("./_lib/downloads.mjs");
    const t = String((req.query || {}).t || ""), f = (req.query || {}).f;
    res.setHeader("X-Robots-Tag", "noindex, nofollow"); res.setHeader("Referrer-Policy", "no-referrer"); res.setHeader("Cache-Control", "no-store");
    const html = (code, h1, body) => { res.statusCode = code; res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.end(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Download · SIRRADDO</title><body style="margin:0;background:#F5F7FB;font-family:Inter,system-ui,Arial,sans-serif;color:#1B2433;line-height:1.5"><div style="max-width:480px;margin:32px auto;padding:24px;background:#fff;border:1px solid #E1E6EF;border-radius:16px"><h1 style="color:#13254F;font-size:1.3rem;margin-top:0">${h1}</h1>${body}<p style="color:#4A5568;font-size:.9rem">Questions? <a href="https://wa.me/2349011653172">WhatsApp us</a>.</p></div></body>`); };
    if (limited(ip0, "dl", 40)) return html(429, "Too many tries", "<p>Please wait a few minutes and try again.</p>");
    if (f === "file" || f === "edit") {
      try {
        const file = await D.downloadFile(t, f);
        res.statusCode = 200; res.setHeader("Content-Type", file.type); res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
        res.setHeader("Content-Disposition", `attachment; filename="${String(file.name).replace(/[^\w. -]+/g, "_")}"`);
        return res.end(file.data);
      } catch (e) { return html(e.status || 500, "Can't download", `<p>${e.status ? e.message : "Something went wrong. Please try again."}</p>`); }
    }
    const i = await D.downloadInfo(t).catch(() => ({ state: "none" }));
    if (i.state === "none") return html(404, "Link not found", "<p>Please check the link in your email, or message us.</p>");
    if (i.state === "unpaid") return html(402, "Not paid yet", "<p>This download unlocks once the order is paid.</p>");
    if (i.state === "expired") return html(410, "This link has expired", `<p>Message us with your order number <b>${i.ref}</b> and we'll send a new link.</p>`);
    const btn = (href, text, light) => `<a href="${href}" style="display:block;text-align:center;margin:12px 0;padding:14px;border-radius:12px;font-weight:800;text-decoration:none;${light ? "background:#13254F;color:#fff" : "background:#D9A21B;color:#13254F"}">${text}</a>`;
    const q = encodeURIComponent(t);
    return html(200, `Your download is ready${i.name ? ", " + i.name.replace(/[<>&"]/g, "") : ""}`, `<p><b>${String(i.title).replace(/[<>&"]/g, "")}</b> · order ${i.ref}</p>
${btn(`/dl?t=${q}&f=file`, i.fileLabel)}${i.edit ? btn(`/dl?t=${q}&f=edit`, i.editLabel, true) : ""}${i.editLink ? btn(i.editLink.replace(/"/g, "%22"), "Open the editable copy", true) : ""}
<p style="color:#4A5568;font-size:.9rem">This link is private to you. It works until ${new Date(i.expires).toLocaleDateString("en-NG", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Lagos" })} (${i.left} downloads left).</p>`);
  }
  // 📤 Share to library without the Admin app's helper running yet (first share, or it was cleared): nothing is kept
  // here (no login on a share); the app explains how to share again.
  // 🎬 The public "Animate your flyer" page: "not found" while switched off (except the owner's private test link).
  if (path === "/animate") {
    const AP = await import("./_lib/animatepage.mjs");
    const tk = String((req.query || {}).try || "").slice(0, 40), s = await AP.allowed(tk);
    res.setHeader("Content-Type", "text/html; charset=utf-8"); res.setHeader("Cache-Control", "no-store");
    if (!s) { res.statusCode = 404; return res.end(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Not found · SIRRADDO</title><body style="font-family:system-ui;padding:40px 20px;text-align:center"><h1>Page not found</h1><p><a href="/">Go to the home page</a></p>`); }
    if (!s.on) res.setHeader("X-Robots-Tag", "noindex, nofollow");
    res.statusCode = 200; return res.end(AP.pageHtml(s, s.on ? "" : tk));
  }
  if (path === "/admin-share") { res.setHeader("Cache-Control", "no-store"); return res.redirect(303, "/admin?share=nosw"); }
  // Private links: long random tokens, rate-limited, only that one order.
  if (path === "/approve" || path === "/get") {
    const L = await import("./_lib/desk-links.mjs");
    if (req.method === "GET") return path === "/approve" ? L.approvePage(req, res, ip0) : L.getPage(req, res, ip0);
    if (path === "/get" && req.method === "POST") {
      let b = req.body; if (typeof b === "string") { try { b = JSON.parse(b); } catch { b = {}; } }
      if (b?.action !== "renew") return res.status(400).json({ error: "Unknown action" });
      const out = await L.renewLink(String(b.t || ""), ip0).catch((e) => ({ status: 500, error: "It could not be sent. Message us on WhatsApp." , _e: console.error("renew failed", e.message) }));
      return res.status(out.status || 200).json(out.ok ? { ok: true } : { error: out.error });
    }
    if (path === "/approve" && req.method === "POST") {
      if (L.limited(ip0, "approve-post", 15)) return res.status(429).json({ error: "Too many tries. Please wait a few minutes." });
      let b = req.body; if (typeof b === "string") { try { b = JSON.parse(b); } catch { b = {}; } }
      if (b?.action === "music") {
        const r0 = await L.byToken("approve_token", b.t).catch(() => null);
        if (!r0 || !(r0.desk?.addons || []).includes("animated")) return res.status(404).json({ error: "Link not found" });
        try { const V = await import("./_lib/videojobs.mjs"); return res.status(200).json({ music: await V.setMusic(r0.id, { name: b.name, data: b.data === null ? null : b.data, rights: b.rights === true }, "customer") }); }
        catch (e) { return res.status(e.status || 500).json({ error: e.status ? e.message : "Something went wrong. Please try again." }); }
      }
      if (b?.action === "sound") {
        const r0 = await L.byToken("approve_token", b.t).catch(() => null);
        if (!r0 || !(r0.desk?.addons || []).includes("animated")) return res.status(404).json({ error: "Link not found" });
        try { const V = await import("./_lib/videojobs.mjs"); return res.status(200).json({ sound: await V.setSound(r0.id, b.pack, "customer", b.beat) }); }
        catch (e) { return res.status(e.status || 500).json({ error: e.status ? e.message : "Something went wrong. Please try again." }); }
      }
      if (b?.action === "anim") {
        const r0 = await L.byToken("approve_token", b.t).catch(() => null);
        if (!r0) return res.status(404).json({ error: "Link not found" });
        try { const AN = await import("./_lib/animation.mjs"); return res.status(200).json({ anim: await AN.saveOrderAnim(r0.id, b.anim || {}, "customer") }); }
        catch (e) { return res.status(e.status || 500).json({ error: e.status ? e.message : "Something went wrong. Please try again." }); }
      }
      try { return res.status(200).json(await L.answerApproval(b?.t, { action: b?.action === "approved" ? "approved" : b?.action === "choices" ? "choices" : "changes", text: b?.text, picks: b?.picks, pick: b?.pick })); }
      catch (e) { return res.status(e.status || 500).json({ error: e.status ? e.message : "Something went wrong. Please try again." }); }
    }
    return res.status(405).json({ error: "Method not allowed" });
  }
  if (req.method === "GET" && /\/track/.test(String(req.url || ""))) {
    const { limited } = await import("./_lib/desk-links.mjs");
    if (limited(ip0, "track", 120)) { res.statusCode = 429; res.setHeader("Content-Type", "text/plain"); return res.end("Too many tries. Please wait a few minutes."); }
    return trackPage(req, res);
  }
  if (req.method === "GET" && (req.query || {}).bulk) { res.setHeader("Cache-Control", "public, max-age=60"); const B = await import("./_lib/bulk.mjs"); return res.status(200).json(await B.publicBulk()); }
  if (req.method === "GET" && (req.query || {}).print && !printService()) return res.status(200).json({ on: false, items: [], areas: [] });
  if (req.method === "GET" && (req.query || {}).print) { res.setHeader("Cache-Control", "public, max-age=60"); const P = await import("./_lib/printing.mjs"); return res.status(200).json(await P.publicPrint()); }
  // 🔊 ▶ Listen: built-in sound effects and/or a 🥁 beat on an animation's timing (our own sounds, made on the fly; WAV).
  if (req.method === "GET" && ((req.query || {}).sound || (req.query || {}).beat)) {
    const S = await import("./_lib/sounds.mjs"), qy = req.query, id = S.cleanSound(qy.sound), beat = S.cleanBeat(qy.beat);
    if (!id && !beat) return res.status(404).json({ error: "Not found" });
    const anim = { style: String(qy.style || "fade").slice(0, 40), speed: qy.speed, first: qy.first, gap: qy.gap, length: Math.min(12, Number(qy.length) || 8) };
    const w = S.wav(S.fullTrack({ pack: id, beat }, anim));
    res.setHeader("Content-Type", "audio/wav"); res.setHeader("Cache-Control", "public, max-age=86400");
    return res.status(200).send(w);
  }
  if (req.method === "GET" && (req.query || {}).anim) { res.setHeader("Cache-Control", "public, max-age=60"); const AN = await import("./_lib/animation.mjs"); return res.status(200).json(await AN.publicLibrary()); }
  if (req.method === "GET" && (req.query || {}).tools) { res.setHeader("Cache-Control", "public, max-age=60"); const D = await import("./_lib/downloads.mjs"); return res.status(200).json(await D.toolPrices()); }
  if (req.method === "GET" && (req.query || {}).shop) { res.setHeader("Cache-Control", "public, max-age=60"); const D = await import("./_lib/downloads.mjs"); return res.status(200).json({ templates: await D.shopList().catch(() => []), cats: D.TEMPLATE_CATS }); }
  if (req.method === "GET" && (req.query || {}).again) return res.status(200).json(await againOrder(String(req.query.again)));
  if (req.method === "GET") { res.setHeader("Cache-Control", "public, max-age=60"); const [gallery, reviews, st] = await Promise.all([listGallery().catch(() => []), listReviews().catch(() => []), getSettings().catch(() => ({}))]); const google = { review: /^https:\/\//.test(st.google_review || "") ? st.google_review : "", maps: /^https:\/\//.test(st.google_maps || "") ? st.google_maps : "" }; const catalog = await import("./_lib/catalog.mjs").then((m) => m.publicCatalog()).catch(() => null); return res.status(200).json({ visible, catalog, gallery, reviews, google, pages: { design: QUICK_SERVICES.some((x) => x.page === "design" && visible.includes(x.key)), services: QUICK_SERVICES.some((x) => x.page === "services" && visible.includes(x.key)) } }); }
  if (req.method !== "POST") { res.setHeader("Allow", "GET, POST"); return res.status(405).json({ error: "Method not allowed" }); }
  let body = req.body;
  if (typeof body === "string") { try { body = JSON.parse(body); } catch { body = null; } }
  body = body && typeof body === "object" ? body : {};
  if (str(body.website, 200)) return res.status(200).json({ ok: true }); // bot
  // Consent record for an order made on a form (the notice version shown and the separate marketing opt-in).
  const noteConsent = async (ref, form) => { const id = Number(String(ref || "").replace(/\D/g, "")); if (id) await (await import("./_lib/policies.mjs")).recordConsent({ form, requestId: id, contact: body.contact || body.phone || body.email, consent: body.consent }); };

  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "unknown";
  // 🎬 An order from the "Animate your flyer" page (only while it's on, or with the owner's test link).
  if (body.action === "animate_order") {
    const { limited } = await import("./_lib/desk-links.mjs");
    if (limited(ip, "animord", 8)) return res.status(429).json({ error: "Too many tries. Please wait a few minutes." });
    const AP = await import("./_lib/animatepage.mjs");
    try { return res.status(200).json(await AP.order(body, String(body.t || "").slice(0, 40))); }
    catch (e) { if (e.status) return res.status(e.status).json({ error: e.message }); throw e; }
  }
  // 🎨 Live preview on the order form: 3 drafts from our design engine (rule-based: free, no AI) as they type.
  // Their photos never leave the phone for this: the designs get numbered photo spots, filled in their browser.
  if (body.action === "engine_preview") {
    const { limited } = await import("./_lib/desk-links.mjs");
    if (limited(ip, "engpv", 60)) return res.status(429).json({ error: "Too many tries. Please wait a few minutes." });
    const EN = await import("./_lib/engine/index.mjs");
    const size = ["post", "story", "square", "card"].includes(body.size) ? body.size : "post";
    const category = size === "card" ? "card" : size === "story" ? "status" : "post";
    const n = Math.max(0, Math.min(6, Math.floor(Number(body.photos) || 0)));
    const photos = Array.from({ length: n }, (_, i) => `https://photo.local/${i}.jpg`);
    const brief = { words: str(body.words, 1500), business: str(body.business, 80), colours: str(body.colours, 120), contact: str(body.contact, 120), what: str(body.what, 160) };
    if (!brief.words && !brief.business) return res.status(400).json({ error: "Type a few words first." });
    try {
      const pool = await EN.buildPool(brief, { category, size, count: 6, photos, labels: Object.fromEntries(photos.map((u) => [u, "photo"])) });
      const list = [...pool.candidates].sort((a, c) => (c.score || 0) - (a.score || 0)).slice(0, 3)
        .map((c) => ({ id: c.id, name: c.structureName || c.name, look: c.lookName, data: c.data, back: c.back || null }));
      return res.status(200).json({ width: pool.width, height: pool.height, candidates: list });
    } catch (e) { console.error("engine preview failed", e?.message); return res.status(200).json({ candidates: [] }); }
  }
  // 🖼 "Which picture should we use?" from the customer's private order link.
  if (body.action === "pic_options" || body.action === "pic_pick") {
    const { limited } = await import("./_lib/desk-links.mjs");
    if (limited(ip, "pic", 40)) return res.status(429).json({ error: "Too many tries. Please wait a few minutes." });
    const row = await getByDocToken(String(body.t || "").slice(0, 100)).catch(() => null);
    if (!row) return res.status(404).json({ error: "This link is not valid." });
    const P = await import("./_lib/pictures.mjs");
    try {
      if (body.action === "pic_pick") {
        await P.choosePicture(row.id, body.i, String(body.url || ""), { remember: Boolean(body.remember), by: "customer" });
        const { addHistory } = await import("./_lib/desk.mjs");
        await addHistory(row.id, { what: "note", by: "Customer", text: `Chose the main picture for design ${Number(body.i) + 1}.` }).catch(() => {});
      }
      const v = await P.pictureView(row.id);
      return res.status(200).json({ pictures: v.pictures.filter((p) => !["logo", "screenshot", "document"].includes(p.label)).map(({ url, label }) => ({ url, label: label || "" })), designs: v.designs.map(({ i, title, topic, url, manual, what }) => ({ i, title, topic, url, manual, what })), ask: v.ask });
    } catch (e) { return res.status(e.status || 500).json({ error: e.status ? e.message : "Something went wrong. Please try again." }); }
  }
  // 🎫 Support tickets from the customer's private order link (rate-limited).
  if (/^ticket_(list|open|reply)$/.test(String(body.action || ""))) {
    const { limited } = await import("./_lib/desk-links.mjs");
    if (limited(ip, "ticket", body.action === "ticket_list" ? 60 : 12)) return res.status(429).json({ error: "Too many messages. Please wait a few minutes, or WhatsApp us." });
    const S = await import("./_lib/support.mjs");
    try {
      if (body.action === "ticket_open") return res.status(200).json({ tickets: await S.openTicket(body.t, body) });
      if (body.action === "ticket_reply") return res.status(200).json({ tickets: await S.customerReply(body.t, body.ticket_id, body.text) });
      return res.status(200).json({ tickets: await S.customerTickets(body.t) });
    } catch (e) { return res.status(e.status || 500).json({ error: e.status ? e.message : "Something went wrong. Please try again." }); }
  }
  if (body.action === "review") {
    try { return res.status(200).json(await addReview(body.t, body)); } catch (e) { return res.status(e.status || 500).json({ error: e.message }); }
  }
  // Headline ideas for the order form (AI), a few per visitor per hour.
  // Live preview of a one-page site (Mini website, QR menu) from what they typed: no AI, nothing saved.
  if (body.action === "site_preview") {
    const now = Date.now(), list = (PREVIEWS.get(ip) || []).filter((t) => now - t < 600000);
    if (list.length >= 60) return res.status(429).json({ error: "Too many previews for now." });
    list.push(now); PREVIEWS.set(ip, list);
    const { onePagePreview } = await import("./_lib/onepage-preview.mjs");
    const SM = await import("./_lib/samples.mjs");
    const photos = await SM.setPhotos(SM.setFor(`${str(body.business, 80)} ${str(body.words, 2000)}`)).catch(() => []);
    const html = onePagePreview({ words: str(body.words, 2000), business: str(body.business, 80), contact: str(body.contact, 30), kind: body.kind === "qrmenu" ? "qrmenu" : "minisite", photos });
    // Served from its own address, so the page's own scripts run in the frame and the form page stays protected.
    const id = (await import("node:crypto")).randomBytes(12).toString("base64url");
    for (const [k, v] of PV_PAGES) if (now - v.at > 600000 || PV_PAGES.size > 2000) PV_PAGES.delete(k);
    PV_PAGES.set(id, { html, at: now });
    return res.status(200).json({ html, url: "/api/order?pv=" + id });
  }
  // ✨ Suggest colours or a slogan on the design order form, fitted to the business they typed (a few per visitor per hour).
  if (body.action === "suggest") {
    if ((await import("./_lib/desk-links.mjs")).limited(ip, "suggest", 20, 3600000)) return res.status(429).json({ error: "That's enough ideas for now. Pick one or type your own." });
    // Design form: colours, slogan. Services form (Mini website, QR menu, Google Maps, WhatsApp, domain, posts): the rest.
    const field = ["colours", "tagline", "hours", "gbp_category", "gbp_area", "wa_about", "domain_ideas_any", "email_names_5", "post_ideas"].includes(body.field) ? body.field : "";
    if (!field) return res.status(400).json({ error: "No suggestions for that box." });
    const { suggestFor } = await import("./_lib/suggest.mjs");
    const r = await suggestFor(field, { business: str(body.business, 80), sell: str(body.sell, 200), notes: str(body.words, 600), for: str(body.service, 60), colours: str(body.colours, 120) }, 15000);
    return res.status(r.ok ? 200 : 400).json(r.ok ? { options: r.options } : { error: r.error });
  }
  // ✨ Check and improve my answers (design/services order forms and the website brief): suggestions only.
  if (body.action === "improve") {
    if ((await import("./_lib/desk-links.mjs")).limited(ip, "improve", 10, 3600000)) return res.status(429).json({ error: "The assistant needs a short break. Please try again in a few minutes, or send your answers as they are." });
    const { improveAnswers } = await import("./_lib/improve.mjs");
    const r = await improveAnswers(body.fields, { service: str(body.service, 60), business: str(body.business, 80) }, 20000);
    return res.status(r.ok ? 200 : 400).json(r.ok ? { suggest: r.suggest, tips: r.tips } : { error: r.error });
  }
  if (body.action === "ideas") {
    const now = Date.now(), list = (IDEAS.get(ip) || []).filter((t) => now - t < 3600000);
    if (list.length >= 6) return res.status(429).json({ error: "That's enough ideas for now. Pick one or write your own." });
    list.push(now); IDEAS.set(ip, list);
    const { headlineIdeas } = await import("./_lib/logos.mjs");
    const r = await headlineIdeas({ business: str(body.business, 80), what: str(body.what, 200), words: str(body.words, 600) }, 15000);
    return res.status(r.ok ? 200 : 400).json(r.ok ? { ideas: r.ideas } : { error: r.error });
  }
  // Mini website free address: is theirname.sirraddo.com.ng still free? (and a couple that are, if not)
  if (body.action === "address_check") {
    if ((await import("./_lib/desk-links.mjs")).limited(ip, "addr", 60)) return res.status(429).json({ error: "Too many tries. Please wait a few minutes." });
    const sub = String(body.sub || "").toLowerCase().replace(/[^a-z0-9-]+/g, "").replace(/^-+|-+$/g, "").slice(0, 40);
    return res.status(200).json(await (await import("./_lib/freeaddress.mjs")).checkFreeName(sub));
  }
  // Discount code: the new total, worked out here (tries are rate-limited per visitor).
  if (body.action === "code_check") {
    const C = await import("./_lib/codes.mjs");
    if (C.tooManyTries(ip)) return res.status(429).json({ error: "Too many tries. Please wait a few minutes." });
    try {
      const { getCatalog } = await import("./_lib/catalog.mjs");
      const o = cleanOrder({ ...body, words: body.words || "code check", business: "x" }, visible, await getCatalog());
      const c = await C.checkCode(body.code, { svcKey: o.svc.key, subtotal: o.total, contact: str(body.contact, 120) });
      return res.status(200).json({ code: c.code, label: c.label, subtotal: o.total, discount: c.discount, total: o.total - c.discount });
    } catch (e) { return res.status(e.status || 400).json({ error: e.message }); }
  }
  // 📦 Bulk packages (/bulk): order a package (price from admin) or ask for a quote.
  if (body.action === "bulk_order" || body.action === "bulk_quote") {
    if ((await import("./_lib/desk-links.mjs")).limited(ip, "bulk", 8, 3600000)) return res.status(429).json({ error: "Too many requests for now. Please message us on WhatsApp." });
    const B = await import("./_lib/bulk.mjs");
    try {
      if (body.action === "bulk_quote") { const o = await B.quoteBulk(body); await noteConsent(o.ref, "bulk quote"); return res.status(200).json({ ok: true, ref: o.ref }); }
      const o = await B.orderBulk(body); await noteConsent(o.ref, "bulk order"); return res.status(200).json({ ok: true, ref: o.ref, pay: o.pay });
    } catch (e) { if (!e.status) console.error("bulk order failed", e); return res.status(e.status || 500).json({ error: e.status ? e.message : "Couldn't save right now. Please message us on WhatsApp." }); }
  }
  // 🖨 Printing (/print): price and date worked out here; full payment before printing.
  if (body.action === "print_quote" || body.action === "print_order") {
    if (!printService()) return res.status(410).json({ error: "We don't offer printing. You get print-ready files that any printer can use. Order your design at sirraddo.com.ng/design." });
    const P = await import("./_lib/printing.mjs");
    try {
      if (body.action === "print_quote") { const qd = await P.printQuote(body); return res.status(200).json({ lines: qd.lines, total: qd.total, days: qd.days }); }
      if ((await import("./_lib/desk-links.mjs")).limited(ip, "print-order", 10, 3600000)) return res.status(429).json({ error: "Too many orders for now. Please message us on WhatsApp." });
      const o = await P.printOrder(body);
      await noteConsent(o.ref, "print order");
      return res.status(200).json({ ok: true, ref: o.ref, pay: o.pay, total: o.total, days: o.days });
    } catch (e) { if (!e.status) console.error("print order failed", e); return res.status(e.status || 500).json({ error: e.status ? e.message : "Couldn't save right now. Please message us on WhatsApp." }); }
  }
  // Free tools (/tools): the clean CV or QR poster, at the price set in admin; released only after payment.
  if (body.action === "tool_buy") {
    if ((await import("./_lib/desk-links.mjs")).limited(ip, "tool-buy", 10, 3600000)) return res.status(429).json({ error: "Too many orders for now. Please message us on WhatsApp." });
    if (str(body.contact, 120) && !validContact(str(body.contact, 120))) return res.status(400).json({ error: "Please check your WhatsApp number." });
    try { const D = await import("./_lib/downloads.mjs"); const o = await D.buyTool(body); await noteConsent(o.ref, "free tool"); return res.status(200).json({ ok: true, ref: o.ref, pay: o.pay }); }
    catch (e) { if (!e.status) console.error("tool buy failed", e); return res.status(e.status || 500).json({ error: e.status ? e.message : "Couldn't save right now. Please message us on WhatsApp." }); }
  }
  // 🛍 Buy a template: an order paid in full on the payment page; the clean file unlocks only after payment.
  if (body.action === "template_buy") {
    if ((await import("./_lib/desk-links.mjs")).limited(ip, "tpl-buy", 10, 3600000)) return res.status(429).json({ error: "Too many orders for now. Please message us on WhatsApp." });
    if (str(body.contact, 120) && !validContact(str(body.contact, 120))) return res.status(400).json({ error: "Please check your WhatsApp number." });
    try { const D = await import("./_lib/downloads.mjs"); const o = await D.buyTemplate(body); await noteConsent(o.ref, "template shop"); return res.status(200).json({ ok: true, ref: o.ref, pay: o.pay }); }
    catch (e) { return res.status(e.status || 500).json({ error: e.status ? e.message : "Couldn't save right now. Please message us on WhatsApp." }); }
  }
  if (rateLimited(ip)) return res.status(429).json({ error: "Too many orders for now. Please message us on WhatsApp." });

  const name = str(body.name, 120), contact = str(body.contact, 120);
  if (name.length < 2) return res.status(400).json({ error: "Please enter your name." });
  if (!validContact(contact)) return res.status(400).json({ error: "Please enter your WhatsApp number." });
  let email = str(body.email, 200).toLowerCase();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: "Please check your email address." });
  let order;
  // "Order this look" on /design-samples: which sample they picked (number, type, business) and a link to see it.
  if (str(body.sample, 40)) {
    try {
      const SM = await import("./_lib/samples.mjs");
      const x = (await SM.samplesData()).samples.find((s) => s.id === str(body.sample, 40));
      if (x) body = { ...body, sampleNote: `design ${x.n} (${x.kind === "logo" ? "Logo" : x.layout || x.kind}${x.look ? " · " + x.look : ""}, made for ${x.business}) · see it: ${SITE_URL}/design-samples#s${x.n}` };
    } catch { /* the order still goes in */ }
  }
  try { const { getCatalog } = await import("./_lib/catalog.mjs"); order = cleanOrder(body, visible, await getCatalog()); } catch (e) { return res.status(e.status || 400).json({ error: e.message }); }
  if (order.address?.type === "free" && await (await import("./_lib/freeaddress.mjs")).freeTaken(order.address.sub))
    return res.status(400).json({ error: `${order.address.sub}.sirraddo.com.ng is already taken. Please pick another name for your free address.` });

  // A discount or referral code: checked and worked out here, shown on the order, invoice and receipt.
  let promo = null;
  if (str(body.code, 40)) {
    const C = await import("./_lib/codes.mjs");
    if (C.tooManyTries(ip)) return res.status(429).json({ error: "Too many code tries. Please wait a few minutes." });
    try { promo = await C.checkCode(body.code, { svcKey: order.svc.key, subtotal: order.total, contact }); }
    catch (e) { return res.status(e.status || 400).json({ error: e.message }); }
    order.total -= promo.discount;
    order.lines = [...(order.lines || []), { label: `Discount (code ${promo.code}: ${promo.label})`, amount: -promo.discount }];
    order.details = order.details.replace(/\n/, `\nDiscount code: ${promo.code} (${promo.label}, −₦${promo.discount.toLocaleString("en-NG")}) · Total now ₦${order.total.toLocaleString("en-NG")}${promo.owner ? ` · referred by ${promo.owner.name || promo.owner.type}` : ""}\n`).slice(0, 3800);
  }
  // A friend's referral link (?ref=SGL-0017): ₦1,000 off this order; the friend is owed ₦1,000 off their next one.
  let referrer = null;
  const refId = Number((String(body.ref || "").match(/^SGL-(\d{1,7})$/i) || [])[1]);
  if (refId) {
    const rr = await getRequest(refId).catch(() => null);
    const digits = (x) => String(x || "").replace(/\D/g, "").slice(-10);
    if (rr && (rr.payments || []).length && digits(rr.contact) !== digits(contact)) {
      referrer = rr;
      order.total = Math.max(0, order.total - REFERRAL_OFF);
      order.details = order.details.replace(/\n/, `\nReferred by: ${reference(rr.id)} (₦${REFERRAL_OFF.toLocaleString("en-NG")} off this order) · Total now ₦${order.total.toLocaleString("en-NG")}\n`);
    }
  }

  const r = {
    sessionId: `design-${contact.toLowerCase().replace(/[^\da-z@.]/g, "")}-${order.service.toLowerCase().replace(/\W+/g, "-")}-${new Date().toISOString().slice(0, 10)}`,
    source: order.svc.page === "design" ? "design" : "service", name, contact, email: email || null, business: str(body.business, 200),
    cameFrom: str(body.from, 80), interest: order.service, details: order.details, page: order.svc.page === "design" ? "/design" : "/services", transcript: [],
  };
  let saved = null, isNew = true;
  try { saved = await saveRequest(r); if (saved) { isNew = saved.inserted; r.ref = reference(saved.id); await noteConsent(r.ref, "order");
    if (body.keep_files === true && saved.inserted) { const at = new Date().toISOString(); await (await import("./_lib/desk.mjs")).setDesk(saved.id, { keep_files: { on: true, at, renewed: at } });
      await (await import("./_lib/policies.mjs")).recordConsent({ form: "order:keep-files", requestId: saved.id, contact: body.contact, consent: { keep_files: true, at } }).catch(() => {}); } } } catch (e) { console.error("design save failed", e); }
  let mailed = null;
  // The new-order email is an alert you can switch off (Settings → Order desk); it is always sent if saving failed.
  let wantMail = true;
  if (saved) { try { const { alertOn } = await import("./_lib/alerts.mjs"); wantMail = await alertOn("new_order"); } catch { wantMail = true; } }
  try { if (wantMail) mailed = await emailRequest(r, isNew); } catch (e) { console.error("design email failed", e); }
  if (!saved && !mailed) return res.status(503).json({ error: "Couldn't save right now. Please message us on WhatsApp." });
  if (!saved) return res.status(200).json({ ok: true });
  if (referrer && saved.inserted) {
    try { await updateRequest(referrer.id, { notes: `${referrer.notes ? referrer.notes + "\n" : ""}Referral: owes ₦${REFERRAL_OFF.toLocaleString("en-NG")} off their next order once their friend's order ${reference(saved.id)} is paid.` }); } catch (e) { console.error("referral note failed", e); }
  }

  let pay = null, track = null;
  try {
    let row = await getRequest(saved.id);
    // Fixed price, paid in full before we start (small jobs): never over a quote or payment we already have.
    // The price lines (service + each add-on) for the invoice and receipt, and what the add-ons change (rush deadline, revisions).
    if (row && saved.inserted && promo) { const C = await import("./_lib/codes.mjs"); await C.recordUse(promo.code, saved.id, contact, promo.discount).catch((e) => console.error("code use not recorded", e)); }
    if (row && saved.inserted) {
      const { setDesk } = await import("./_lib/desk.mjs");
      await setDesk(saved.id, { ...(order.address ? { address: order.address } : {}), lines: order.lines, addons: order.extras, ...(order.rushDays !== null && order.rushDays !== undefined ? { rush_days: order.rushDays, rush: true } : {}), ...(order.extraRevisions ? { extra_revisions: order.extraRevisions } : {}) });
      row = await getRequest(saved.id);
      // 🎬 Animated extra: the style the customer picked (or, on a repeat order, the one they picked last time).
      if ((order.extras || []).includes("animated")) {
        try { const AN = await import("./_lib/animation.mjs"); const a = body.anim && typeof body.anim === "object" ? body.anim : await AN.prefFor(contact); if (a) await AN.saveOrderAnim(saved.id, a, body.anim ? "customer" : "last order"); }
        catch (e) { console.error("animation choice not saved", e?.message); }
      }
      // 🖼 Label the pictures once and match one to each design (in the background; the customer doesn't wait).
      if (order.svc.design && (order.files || []).length) import("./_lib/pictures.mjs").then((P) => P.runMatching(saved.id)).catch((e) => console.error("picture matching failed", e?.message));
    }
    if (row && !order.svc.quote && row.quote_amount == null && !(row.payments || []).length) {
      const price = order.total;
      row = await updateRequest(saved.id, { quote_amount: price, deposit_pct: 100 });
      row = (await applyRules(row, { quote_amount: price })) || row;
    }
    if (saved.inserted && email) await acknowledgeLead({ ...r, id: saved.id, auto_sent: {} });
    row = (await ensureDocToken(saved.id)) || row;
    if (row?.doc_token) track = `/track?t=${row.doc_token}`;
    if (email && row?.quote_amount && !(row.payments || []).length) {
      const link = payLink(row, "deposit");
      if (link) pay = link.replace(/^https?:\/\/[^/]+/, "");
    }
  } catch (e) { console.error("design price/pay failed", e); }
  return res.status(200).json({ ok: true, ref: r.ref, ...(order.svc.quote ? { quote: true } : {}), ...(pay ? { pay } : {}), ...(track ? { track } : {}) });
}
