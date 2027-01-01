// What goes on the design, read from the customer's words. Nothing is reworded: every line is placed exactly as they
// typed it. We only sort lines into roles (headline, offer, price list, date/venue, contact) so layouts can give each
// role its place in the hierarchy: headline → offer/price → details → contact.

export const PHONE_RE = /(?:\+?234[\s-]?|0)[789][01]\d[\s-]?\d{3}[\s-]?\d{4}/g;
const PRICE_RE = /(₦|\bN(?=\s?\d)|\bNGN\b)\s?\d[\d,]*(?:\.\d+)?k?|\b\d{1,3}(?:,\d{3})+\b|\b\d+k\b/i;
const DATE_RE = /\b(mon|tue|wed|thu|fri|sat|sun)[a-z]*\b|\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s*\d|\b\d{1,2}(st|nd|rd|th)\b|\b\d{1,2}[:.]\d{2}\s*(am|pm)?\b|\b\d{1,2}\s*(am|pm)\b|\b(today|tomorrow|tonight)\b/i;
const VENUE_RE = /^(venue|address|location|at|place|where)\b\s*[:\-]?/i;
const OFFER_RE = /\b\d{1,2}\s?%|\bbuy\s?\d+\s?get\s?\d+|\bfree\s+(delivery|gift|drink|item)/i;
const PRICE_ONLY = /^(from\s+|only\s+|now\s+)?((₦|N(?=\s?\d)|NGN)\s?\d[\d,]*(\.\d+)?k?|\d{1,3}(,\d{3})+)(\s*(each|only|per\s+\w+))?$/i;
const LABEL_RE = /^(headline|title|heading|offer|price|prices|contact|call|phone|whatsapp|tel|details|date|time|venue|address|business|name)\s*[:\-]\s*/i;

const clean = (s) => String(s ?? "").replace(/\r/g, "").replace(/[ \t]+/g, " ").trim();
/** The same words, ignoring capitals, spaces and punctuation ("KASSY TREAT & MORE" = "Kassy Treat & More" = "KASSYtreats&more"). */
const norm = (s) => String(s || "").toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]/g, "").replace(/s(?=and|$)/g, "");
export const sameText = (a, b) => Boolean(norm(a)) && norm(a) === norm(b);

/** Splits "Meatpie - ₦1,500" / "Meatpie ₦1,500" / "Meatpie: 1500" into { name, price }; null if no price. */
export function priceLine(line) {
  const m = String(line).match(/^(.*?)[\s:–—-]*((?:₦|N(?=\s?\d)|NGN)\s?\d[\d,]*(?:\.\d+)?k?|\d{1,3}(?:,\d{3})+|\d+k)\s*(each|per\s+\w+|\/\w+)?\s*$/i);
  if (!m || !m[1].trim()) return null;
  return { name: m[1].replace(/[\s:–—.-]+$/, "").trim(), price: (m[2] + (m[3] ? " " + m[3] : "")).trim() };
}

// 📱 Social handles show the platform's icon, never its name: "IG @kassy, TikTok @kassy2" → " @kassy", " @kassy2".
// The icon is a character of the brand-icon font (Font Awesome Free brands, CC BY 4.0), styled by iconStyles().
export const SOCIAL_ICONS = { ig: "\uf16d", tiktok: "\ue07b", fb: "\uf39e", x: "\ue61b", snap: "\uf2ab", yt: "\uf167", threads: "\ue618", li: "\uf0e1", wa: "\uf232" };
const SOCIAL_WORDS = [[/\b(ig|insta|instagram)\b/i, "ig"], [/\b(tiktok|tik tok|tt)\b/i, "tiktok"], [/\b(fb|facebook)\b/i, "fb"], [/\b(x|twitter)\b/i, "x"], [/\b(snap|snapchat)\b/i, "snap"], [/\b(yt|youtube)\b/i, "yt"], [/\bthreads\b/i, "threads"], [/\blinkedin\b/i, "li"], [/\b(wa|whatsapp)\b/i, "wa"]];
export function withIcons(text) {
  const out = [], re = /(?<![\w.+-])@[A-Za-z0-9._]{2,}/g; let m, last = 0;
  while ((m = re.exec(text))) { const before = text.slice(last, m.index); last = m.index + m[0].length;
    // A handle with no platform named ("@bolaskitchen") is shown as Instagram, the platform most handles here are for.
    const hit = SOCIAL_WORDS.find(([r]) => r.test(before)); out.push((hit ? SOCIAL_ICONS[hit[1]] : SOCIAL_ICONS.ig) + "\u00a0" + m[0]); }
  return out;
}
/** "IG @name" / "TikTok: @name" written in a design's words → the platform icon before the handle. */
export function iconize(text) {
  return String(text || "").replace(/\b(ig|insta|instagram|tiktok|tik tok|tt|fb|facebook|x|twitter|snap|snapchat|yt|youtube|threads|linkedin)\s*[:\-]?\s*(@[A-Za-z0-9._]{2,})/gi, (all, w) => withIcons(all)[0] || all);
}
/** Fabric text styles so the icon characters use the icon font (everything else keeps its own font). */
export function iconStyles(data) {
  for (const o of data?.objects || []) {
    if (!/^(textbox|i-?text|text)$/i.test(String(o.type || "")) || !/[\ue000-\uf8ff]/.test(o.text || "")) continue;
    // Keeps other styles already set (e.g. a smaller handles line); only the icon characters get the icon font.
    const old = o.styles && typeof o.styles === "object" ? o.styles : {}, styles = {};
    String(o.text).split("\n").forEach((ln, li) => { [...ln].forEach((ch, ci) => { const keep = old[li] && old[li][ci] && { ...old[li][ci] }; if (keep) delete keep.fontFamily; const icon = /[\ue000-\uf8ff]/.test(ch) ? { fontFamily: "SirIcons", fontWeight: "normal", fontStyle: "normal" } : null; if (keep && Object.keys(keep).length || icon) (styles[li] = styles[li] || {})[ci] = { ...(keep || {}), ...(icon || {}) }; }); });
    o.styles = styles;
  }
  return data;
}
/**
 * brief: { words, business, tagline, what, occasion, contact, handles }
 * → { business, tagline, headline, sub, offer, items[], details[], date, venue, phones[], contact, handles[] }
 */
export function readContent(brief = {}) {
  // A line typed twice (e.g. "Nationwide delivery available" in two places) is shown once.
  const seenLines = new Set();
  const lines = String(brief.words || "").split(/\n+/).map(clean).filter(Boolean).filter((l) => { const k = norm(l); if (!k || seenLines.has(k)) return false; seenLines.add(k); return true; });
  const out = { business: clean(brief.business), tagline: clean(brief.tagline), headline: "", sub: "", offer: "", items: [], details: [], date: "", venue: "", phones: [], handles: [], contact: "" };
  const plain = [];
  for (let raw of lines) {
    let line = raw, label = "";
    const lm = line.match(LABEL_RE);
    if (lm) { label = lm[1].toLowerCase(); line = line.slice(lm[0].length).trim(); if (!line) continue; }
    const phones = line.match(PHONE_RE) || [];
    const handle = line.match(/(?<![\w.+-])@[A-Za-z0-9._]{2,}/g) || [];
    if (phones.length || ["contact", "call", "phone", "whatsapp", "tel"].includes(label)) {
      out.phones.push(...phones.map((p) => p.trim()));
      if (!out.contact) out.contact = line; else out.contact += "  ·  " + line;
      continue;
    }
    if (handle.length && line.replace(/(?<![\w.+-])@[A-Za-z0-9._]{2,}/g, "").replace(/\b(ig|instagram|tiktok|tik tok|tt|facebook|fb|x|twitter|snapchat|snap|youtube|yt|threads|linkedin|whatsapp|wa|follow( us)?( on)?)\b[:\s]*/gi, "").trim().length < 3) { out.handles.push(...withIcons(line)); continue; }
    if (label === "headline" || label === "title" || label === "heading") { out.headline = line; continue; }
    if (label === "business" || label === "name") { if (!out.business) out.business = line; continue; }
    if (label === "venue" || label === "address" || VENUE_RE.test(line)) { out.venue = out.venue ? out.venue + "\n" + line : line; continue; }
    if (label === "date" || label === "time" || (DATE_RE.test(line) && line.length < 60 && !priceLine(line))) { out.date = out.date ? out.date + "\n" + line : line; continue; }
    if (PRICE_ONLY.test(line) && !out.offer) { out.offer = line; continue; } // "₦15,000" on its own line is the price
    const pl = priceLine(line);
    if (pl && pl.name.length <= 50) { out.items.push(pl); continue; }
    // An offer: "20% OFF all cakes", "Buy 2 get 1" (only after the headline, so the first line stays the headline).
    if (label === "offer" || label === "price" || (OFFER_RE.test(line) && line.length <= 40 && !out.offer && (out.headline || plain.length))) { out.offer = line; continue; }
    if (label === "details") { out.details.push(line); continue; }
    plain.push(line);
  }
  if (!out.headline) out.headline = plain.shift() || clean(brief.occasion) || out.business || "";
  // A long list as the first line ("Contact us for Cake, Meat pie, Parfait, Zobo, …") makes a poor headline: the first
  // 4 things become a short headline ("Cake · Meat pie · Parfait · Zobo") and the rest the line under it. Nothing is lost.
  if (out.headline.length > 60) {
    const body = out.headline.replace(/^(contact us for|call us for|we (sell|offer|make|do)|available( now)?|order( now)?( for)?|get your)\s*[:\-]?\s*/i, "");
    const parts = body.split(/\s*,\s*|\s+and\s+|\s*·\s*/i).map((x) => x.replace(/^and\s+/i, "").trim()).filter(Boolean);
    if (parts.length >= 5 && parts.every((x) => x.length <= 30)) {
      out.headline = parts.slice(0, 4).join(" · ");
      plain.unshift(parts.slice(4).join(" · "));
    }
  }
  if (plain.length && plain[0].length <= 90) out.sub = plain.shift();
  out.details.push(...plain);
  // A single "Price" line (₦5,000 with no item name) is the offer.
  if (!out.offer && out.items.length === 1 && /^(price|only|now)$/i.test(out.items[0].name)) out.offer = out.items.shift().price;
  if (!out.contact && clean(brief.contact)) { out.contact = clean(brief.contact); out.phones.push(...(out.contact.match(PHONE_RE) || [])); }
  const bare = (h) => h.replace(/^[\ue000-\uf8ff]\u00a0/, "");
  for (const h of withIcons(String(brief.handles || ""))) { const i = out.handles.findIndex((x) => bare(x) === bare(h)); if (i < 0) out.handles.push(h); else if (h !== out.handles[i] && /^[\ue000-\uf8ff]/.test(h)) out.handles[i] = h; }
  return out;
}

/** Every protected fact on the design (prices, phone numbers, dates, names): used by the checks to make sure none is lost or changed. */
export function protectedFacts(c) {
  return [...c.phones, ...c.items.map((i) => i.price), c.offer && PRICE_RE.test(c.offer) ? c.offer : "", c.business, c.date].filter(Boolean);
}
