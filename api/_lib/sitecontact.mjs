// 📇 Contact details on client websites (Phase 13): ONE component for the "Get in touch" block and the footer, so
// they always agree. Every detail on its own line with a small icon, a short label and a tap action:
// each phone number (up to 3), WhatsApp, email (Cloudflare hides it from spam bots on the live site), the address
// (opens directions), opening hours. Social profiles under it: only the platform's logo and the @username, each
// linking to the real profile, in a fixed order. Nothing is invented: an empty field shows no line.
import { esc } from "./store.mjs";

const tel = (p) => String(p || "").replace(/[^\d+]/g, "");
const PHONE = /(?:\+?234|0)[789][01]\d[\s-]?\d{3}[\s-]?\d{4}\b|\+?\d[\d\s()-]{6,18}\d/g;

/** Phone numbers: the new list (up to 3), or the numbers typed into the one phone field ("0810…, 0911…"). */
export function phonesOf(b = {}, fallback = "") {
  const list = Array.isArray(b.phones) && b.phones.filter(Boolean).length ? b.phones : String(b.phone || fallback || "").split(/\s*(?:[,;\/]|\band\b|\bor\b)\s*/i);
  const out = [];
  for (const x of list) { const m = String(x || "").match(PHONE); for (const p of m || []) { const v = p.trim(); if (tel(v).length >= 7 && !out.some((o) => tel(o) === tel(v))) out.push(v); } }
  return out.slice(0, 3);
}

// ---------- social profiles ----------
export const PLATFORMS = [
  { k: "instagram", name: "Instagram", re: /(?:^|\b)(?:ig|insta|instagram)\b/i, host: /instagram\.com/i, url: (h) => `https://www.instagram.com/${h}/` },
  { k: "tiktok", name: "TikTok", re: /(?:^|\b)(?:tiktok|tik tok|tt)\b/i, host: /tiktok\.com/i, url: (h) => `https://www.tiktok.com/@${h}` },
  { k: "facebook", name: "Facebook", re: /(?:^|\b)(?:fb|facebook)\b/i, host: /facebook\.com|fb\.com/i, url: (h) => `https://www.facebook.com/${h}` },
  { k: "x", name: "X", re: /(?:^|\b)(?:x|twitter)\b/i, host: /(?:^|\.|\/)(?:x|twitter)\.com/i, url: (h) => `https://x.com/${h}` },
  { k: "youtube", name: "YouTube", re: /(?:^|\b)(?:yt|youtube)\b/i, host: /youtube\.com|youtu\.be/i, url: (h) => `https://www.youtube.com/@${h}` },
  { k: "linkedin", name: "LinkedIn", re: /(?:^|\b)linkedin\b/i, host: /linkedin\.com/i, url: (h) => `https://www.linkedin.com/in/${h}` },
  { k: "snapchat", name: "Snapchat", re: /(?:^|\b)(?:snap|snapchat)\b/i, host: /snapchat\.com/i, url: (h) => `https://www.snapchat.com/add/${h}` },
  { k: "telegram", name: "Telegram", re: /(?:^|\b)(?:telegram|tg)\b/i, host: /t\.me|telegram\.me/i, url: (h) => `https://t.me/${h}` },
];
const HANDLE = /^[A-Za-z0-9._-]{1,60}$/;
/** "IG @kassy", "TikTok: @kassy_tt", "https://instagram.com/kassy", or the Manage link's { platform, handle } → profile list. */
export function parseSocials(input) {
  const items = Array.isArray(input) ? input : String(input || "").split(/\n|,(?![^(]*\))/);
  const out = [];
  for (const raw of items) {
    if (raw && typeof raw === "object") { const P = PLATFORMS.find((p) => p.k === raw.platform); const h = String(raw.handle || "").replace(/^@/, "").trim(); const u = /^https:\/\//.test(String(raw.url || "")) && P?.host.test(raw.url) ? String(raw.url).slice(0, 300) : ""; if (P && HANDLE.test(h)) out.push({ k: P.k, name: P.name, handle: h, url: u || P.url(h) }); continue; }
    const s = String(raw || "").trim(); if (!s) continue;
    const urlM = s.match(/https?:\/\/[^\s]+|(?:www\.)?(?:instagram|tiktok|facebook|fb|x|twitter|youtube|linkedin|snapchat|t)\.(?:com|me|be)\/[^\s]+/i);
    if (urlM) {
      const u = urlM[0].startsWith("http") ? urlM[0] : "https://" + urlM[0];
      const P = PLATFORMS.find((p) => p.host.test(u));
      let path; try { path = new URL(u).pathname.split("/").filter(Boolean); } catch { continue; }
      if (!P) continue;
      let h = (P.k === "linkedin" || P.k === "snapchat" || P.k === "youtube") && path.length > 1 && /^(in|company|add|c|channel|user)$/.test(path[0]) ? path[1] : path[0];
      h = String(h || "").replace(/^@/, "");
      if (HANDLE.test(h) && h !== "profile.php") out.push({ k: P.k, name: P.name, handle: h, url: u.replace(/[).,;]+$/, "") });
      continue;
    }
    const P = PLATFORMS.find((p) => p.re.test(s));
    const hm = s.match(/@([A-Za-z0-9._-]{1,60})/) || (P ? s.replace(P.re, "").replace(/^[\s:\-–]+/, "").match(/^([A-Za-z0-9._-]{2,60})$/) : null);
    if (P && hm) out.push({ k: P.k, name: P.name, handle: hm[1], url: P.url(hm[1]) });
  }
  const seen = new Set();
  return PLATFORMS.flatMap((P) => out.filter((x) => x.k === P.k)).filter((x) => { const key = x.k + x.handle.toLowerCase(); if (seen.has(key)) return false; seen.add(key); return true; });
}

// Simple, recognisable logos drawn inline (no image or font requests), in the site's own colour (currentColor).
const ICONS = {
  instagram: '<rect x="3" y="3" width="18" height="18" rx="5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="4.2" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="17.4" cy="6.6" r="1.3" fill="currentColor"/>',
  tiktok: '<path fill="currentColor" d="M14.5 3h3c.2 1.7 1.5 3.1 3.3 3.3v3a6.5 6.5 0 0 1-3.3-1V15a5.8 5.8 0 1 1-5.8-5.8c.3 0 .6 0 .9.1v3.1a2.8 2.8 0 1 0 1.9 2.6V3z"/>',
  facebook: '<path fill="currentColor" d="M13.5 21v-7.5h2.6l.4-3h-3V8.6c0-.9.3-1.5 1.6-1.5h1.6V4.4c-.3 0-1.2-.1-2.3-.1-2.3 0-3.9 1.4-3.9 4v2.2H8v3h2.5V21h3z"/>',
  x: '<path fill="currentColor" d="M4 3.5h4.6l4.1 5.6 4.8-5.6h2.3l-6 7 6.7 9.5h-4.6l-4.4-6.1-5.3 6.1H4l6.5-7.5L4 3.5zm3 1.7 9.4 13.1h1.4L8.4 5.2H7z"/>',
  youtube: '<path fill="currentColor" d="M21.6 7.2a2.6 2.6 0 0 0-1.8-1.8C18.2 5 12 5 12 5s-6.2 0-7.8.4A2.6 2.6 0 0 0 2.4 7.2 27 27 0 0 0 2 12a27 27 0 0 0 .4 4.8 2.6 2.6 0 0 0 1.8 1.8C5.8 19 12 19 12 19s6.2 0 7.8-.4a2.6 2.6 0 0 0 1.8-1.8A27 27 0 0 0 22 12a27 27 0 0 0-.4-4.8zM10 15V9l5.2 3L10 15z"/>',
  linkedin: '<path fill="currentColor" d="M5 3.5a2 2 0 1 1 0 4 2 2 0 0 1 0-4zM3.3 9h3.4v11.5H3.3V9zm5.6 0h3.3v1.6h.1c.5-.9 1.6-1.9 3.3-1.9 3.5 0 4.2 2.3 4.2 5.3v6.5h-3.4v-5.8c0-1.4 0-3.1-1.9-3.1s-2.2 1.5-2.2 3v5.9H8.9V9z"/>',
  snapchat: '<path fill="currentColor" d="M12 3c3 0 5.2 2.3 5.2 5.3v2.3c.4.2 1 .1 1.5-.1.5-.2 1 .4.6.8-.5.5-1.4.8-2 1 .4 1.4 1.7 2.8 3.3 3.4.4.2.3.7-.1.8-.8.2-1.5.3-1.8.6-.2.3-.1.9-.5 1-.7.2-1.8-.3-3 .4-.9.5-1.6 1.5-3.2 1.5s-2.3-1-3.2-1.5c-1.2-.7-2.3-.2-3-.4-.4-.1-.3-.7-.5-1-.3-.3-1-.4-1.8-.6-.4-.1-.5-.6-.1-.8 1.6-.6 2.9-2 3.3-3.4-.6-.2-1.5-.5-2-1-.4-.4.1-1 .6-.8.5.2 1.1.3 1.5.1V8.3C6.8 5.3 9 3 12 3z"/>',
  telegram: '<path fill="currentColor" d="M21.5 4.2 2.9 11.4c-1 .4-1 1.6.1 1.9l4.6 1.4 1.8 5.6c.2.7 1.1.9 1.6.4l2.6-2.4 4.8 3.5c.7.5 1.6.1 1.8-.7l3.1-15.4c.2-1-.8-1.8-1.8-1.5zM9.6 14.4l8.6-7.4-6.6 8.6-.3 3.1-1.7-4.3z"/>',
  call: '<path fill="currentColor" d="M6.6 10.8a15 15 0 0 0 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1A17 17 0 0 1 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.3.2 2.5.6 3.6.1.3 0 .7-.2 1L6.6 10.8z"/>',
  whatsapp: '<path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15l-1.4 5 5.2-1.4A10 10 0 1 0 12 2zm5.8 14.2c-.2.7-1.4 1.3-2 1.4-.5.1-1.2.1-1.9-.1a17 17 0 0 1-1.7-.6 13.4 13.4 0 0 1-5.2-4.6c-.4-.6-1.4-1.9-1.4-3.6s.9-2.6 1.2-2.9c.3-.4.7-.5.9-.5h.7c.2 0 .5 0 .8.6l1 2.4c.1.2.1.4 0 .6l-.4.6-.5.5c-.2.2-.3.4-.1.7.2.4.9 1.4 1.9 2.3 1.3 1.2 2.4 1.5 2.7 1.7.4.2.6.1.8-.1l1.1-1.3c.2-.3.5-.3.8-.2l2.3 1.1c.3.2.6.3.6.4.1.2.1.8-.1 1.6z"/>',
  email: '<path fill="currentColor" d="M3 5h18c.6 0 1 .4 1 1v12c0 .6-.4 1-1 1H3c-.6 0-1-.4-1-1V6c0-.6.4-1 1-1zm1.6 2 7.4 5.5L19.4 7H4.6zM20 8.5l-7.4 5.5c-.4.3-.8.3-1.2 0L4 8.5V17h16V8.5z"/>',
  map: '<path fill="currentColor" d="M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z"/>',
  hours: '<path fill="currentColor" d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16zm.8-13h-1.6v5.6l4.6 2.8.8-1.3-3.8-2.3V7z"/>',
  link: '<path fill="currentColor" d="M10.6 13.4a1 1 0 0 1 0-1.4l3-3a1 1 0 1 1 1.4 1.4l-3 3a1 1 0 0 1-1.4 0zM8 18a3 3 0 0 1-2.1-5.1l2.3-2.3 1.4 1.4-2.3 2.3a1 1 0 0 0 1.4 1.4l2.3-2.3 1.4 1.4-2.3 2.3A3 3 0 0 1 8 18zm8-12a3 3 0 0 1 2.1 5.1l-2.3 2.3-1.4-1.4 2.3-2.3a1 1 0 0 0-1.4-1.4l-2.3 2.3-1.4-1.4 2.3-2.3A3 3 0 0 1 16 6z"/>',
};
export const icon = (k) => `<svg class="ci-ic" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">${ICONS[k] || ICONS.link}</svg>`;

/** The lines of the block: [{ k, label, value, href, aria }]. */
export function contactLines(site) {
  const L = [];
  const phones = site.phones && site.phones.length ? site.phones : site.phone ? [site.phone] : [];
  for (const p of phones) if (tel(p).length >= 7) L.push({ k: "call", label: "Call", value: p, href: `tel:${tel(p)}`, aria: `Call ${p}` });
  if (site.whatsapp) L.push({ k: "whatsapp", label: "WhatsApp", value: "Chat with us", href: `https://wa.me/${site.whatsapp}`, aria: "Chat on WhatsApp", ext: true });
  if (site.email) L.push({ k: "email", label: "Email", value: site.email, href: `mailto:${site.email}`, aria: `Email ${site.email}` });
  if (site.address) { const a = String(site.address).replace(/\s*\n\s*/g, ", "); L.push({ k: "map", label: "Address", value: a, href: `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(a)}`, aria: `Directions to ${a}`, ext: true }); }
  if (site.hours) L.push({ k: "hours", label: "Opening hours", value: site.hours });
  return L;
}
/** The shared block. variant "full" (Get in touch, contact page) or "foot" (footer: smaller, on the footer colours). */
export function contactBlock(site, { variant = "full", badge = "" } = {}) {
  const lines = contactLines(site), socials = site.socialLinks || [];
  if (!lines.length && !socials.length) return "";
  const li = lines.map((x) => `<li class="ci-l ci-${x.k}">${x.href ? `<a href="${esc(x.href)}"${x.ext ? ' target="_blank" rel="noopener"' : ""} aria-label="${esc(x.aria || x.label)}">` : "<div>"}${icon(x.k)}<span class="ci-t"><small>${esc(x.label)}</small><span class="ci-v">${esc(x.value)}</span></span>${x.href ? "</a>" : "</div>"}${x.k === "hours" ? badge : ""}</li>`).join("");
  const so = socials.map((s) => `<li class="ci-l ci-so"><a href="${esc(s.url)}" target="_blank" rel="noopener me" aria-label="${esc(s.name)}: @${esc(s.handle)}">${icon(s.k)}<span class="ci-v">@${esc(s.handle)}</span></a></li>`).join("");
  return `<div class="ci ci--${variant}">${li ? `<ul class="ci-list">${li}</ul>` : ""}${so ? `<ul class="ci-list ci-social" aria-label="Social media">${so}</ul>` : ""}</div>`;
}
export const CONTACT_CSS = `.ci{display:grid;gap:12px}.ci-list{list-style:none;margin:0;padding:0;display:grid;gap:6px}
.ci-l>a,.ci-l>div{display:flex;align-items:center;gap:12px;min-height:44px;padding:6px 4px;border-radius:10px;text-decoration:none;color:inherit;overflow-wrap:anywhere}
.ci-l>a:hover,.ci-l>a:focus-visible{background:rgba(127,127,127,.12)}
.ci-ic{flex:none;width:22px;height:22px;color:var(--p,#13254F)}
.ci-t{display:flex;flex-direction:column;min-width:0;line-height:1.3}.ci-t small{font-size:.75rem;opacity:.7;text-transform:uppercase;letter-spacing:.04em}
.ci-v{font-weight:600;min-width:0;overflow-wrap:anywhere;word-break:break-word}
.ci-social{border-top:1px solid rgba(127,127,127,.25);padding-top:10px}.ci-so .ci-v{font-weight:600}
.ci--foot{margin:8px 0;font-size:.92rem}.ci--foot .ci-ic{color:currentColor;opacity:.9}.ci--foot .ci-t small{display:none}.ci--foot .ci-l>a,.ci--foot .ci-l>div{min-height:44px;padding:4px 2px}
.ci .opennow{margin:0 0 0 34px}.contact .ci+.btn{margin-top:14px}`;

// ---------- "Get in touch" sections written in the website text ----------
const CONTACTY = /(?:\+?234|\b0)[789][01]\d[\s-]?\d{3}[\s-]?\d{4}|@[A-Za-z0-9._]{2,}|[\w.+-]+@[\w-]+\.[\w.]+|\b(?:instagram|tiktok|facebook|whatsapp|twitter|youtube|linkedin|snapchat|telegram)\b|\bemail\b|\be-mail\b/i;
export const isContactHeading = (h) => /\b(get in touch|contact( us| info| details)?|reach us|talk to us|find us|visit us|call us|order now)\b/i.test(String(h || ""));
/** Keeps the owner's words that aren't contact details; the details come from the block instead. */
export function contactSectionBody(lines, site) {
  const addr = String(site.address || "").split(/[,\n]/)[0].trim().toLowerCase();
  return (lines || []).filter((l) => { const t = String(l || ""); if (!t.trim()) return true; if (CONTACTY.test(t)) return false; if (addr.length > 4 && t.toLowerCase().includes(addr)) return false; return true; });
}
