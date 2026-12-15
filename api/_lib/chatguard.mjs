// 🛡 Checks on every website-chat reply before it reaches the visitor:
//  • prices and percentages must come from the site's own data (the facts, live side-service prices, offers in the
//    chat's instructions): any other ₦ amount or % is taken out and the visitor is sent to WhatsApp to confirm;
//  • printing is never offered (we design and give print-ready files);
//  • a daily cap on AI calls, so a flood of chats can't run up a bill.
const WA = "https://wa.me/2348167550937";
const num = (s) => { const t = String(s).toLowerCase().replace(/[, ]/g, ""); const k = /k$/.test(t); const n = parseFloat(t.replace(/k$/, "")); return Number.isFinite(n) ? Math.round(k ? n * 1000 : n) : null; };
const MONEY = /(?:₦|\bN(?=\d)|\bNGN\s?)\s?(\d[\d,]*(?:\.\d+)?\s?[kK]?)|(\d[\d,]{2,}(?:\.\d+)?)\s?(?:naira|NGN)\b/g;
const PCT = /(\d{1,3}(?:\.\d+)?)\s?%/g;

// Things a price can belong to, and how a sentence names them.
const ITEMS = [
  ["starter", /\bstarter\b/i], ["business website", /\bbusiness (website|package)\b|\bbusiness\s*\(₦/i], ["online store", /\bonline store|e-?commerce\b/i],
  ["standard store", /\bstandard store\b/i], ["flyer", /\bflyers?\b/i], ["logo", /\blogos?\b/i], ["brand kit", /\bbrand kit\b/i],
  ["business card", /\bbusiness cards?\b/i], ["social media", /\bsocial media (designs?|pack)\b/i], ["invitation", /\binvitations?\b/i],
  ["mini website", /\bmini[- ]?websites?\b/i], ["qr menu", /\bqr menu\b/i], ["cv", /\bcv\b/i], ["google maps", /\bgoogle maps\b/i],
  ["whatsapp business", /\bwhatsapp business\b/i], ["domain", /\bdomain \+ (business )?email\b/i], ["monthly posts", /\bmonthly (social media )?posts\b/i],
];
const itemsIn = (s) => ITEMS.filter(([, re]) => re.test(s)).map(([k]) => k);

/** Every naira amount and percentage written in the chat's own instructions (its source of truth), overall and by item
 *  (a line of the price list that starts with an item's name gives that item's prices). */
export function allowedFrom(text) {
  const money = new Set(), pct = new Set(), byItem = new Map();
  for (const m of String(text).matchAll(MONEY)) { const n = num(m[1] || m[2]); if (n != null) money.add(n); }
  for (const m of String(text).matchAll(PCT)) pct.add(Number(m[1]));
  for (const line of String(text).split("\n")) {
    const head = (line.match(/^\s*[-·•]\s*([^:,(]{2,60})[:,(]/) || [])[1];
    if (!head || !/₦/.test(line)) continue;
    const ks = /^\s*business\s*$/i.test(head) ? ["business website"] : itemsIn(head); if (ks.length !== 1) continue;
    const set = byItem.get(ks[0]) || new Set();
    for (const m of line.matchAll(MONEY)) { const n = num(m[1] || m[2]); if (n != null) set.add(n); }
    byItem.set(ks[0], set);
  }
  // Percentages in a discount (… off, discount) must be the discounts the site states.
  const discountPct = new Set();
  for (const line of String(text).split("\n")) if (/\b(discount|off)\b/i.test(line)) for (const m of line.matchAll(PCT)) { const before = line.slice(Math.max(0, m.index - 40), m.index + 40); if (/\b(discount|off)\b/i.test(before)) discountPct.add(Number(m[1])); }
  return { money, pct, byItem, discountPct };
}
const sentences = (t) => String(t).split(/(?<=[.!?])\s+|\n/);
const PRINT_OFFER = /\b(we|i|our team)\s+(can|will|do|could)\s+(also\s+)?print\b|\bprinting (service|order|price|cost)s?\b|\bprint (it|them|your \w+) for you\b|\b(pick ?up|collect) (it|them|your prints?)\b|\bdeliver(y of)? (the )?prints?\b/i;
// The chat never grants a discount itself ("I can give you 20% off", "I approve ₦50,000 off"): the team does that.
const GRANT = /\b(i|we)\s*(can|will|'ll|could|would|am happy to|'m happy to)\s*(also\s+)?(give|offer|do|approve|apply|knock off|reduce)\b[^.!?]*\b(off|discount|\d+\s?%|cheaper|reduc)/i;
const APPROVE = /\bapprove[sd]?\b[^.!?]*\b(off|discount)\b/i;
const NO_PRINT = /\b(don't|do not|doesn't|never)\s+(offer\s+)?print/i;

/** Returns the reply with anything not backed by the site's data taken out, and what was changed. */
export function guardReply(reply, allowed, { notes = true } = {}) {
  let text = String(reply || ""), flags = [];
  const lines = sentences(text), removed = [];
  const keep = lines.filter((s) => { const ok = check(s); if (!ok) removed.push(s.trim()); return ok; });
  function check(s) {
    if (GRANT.test(s) || APPROVE.test(s)) { flags.push("discount"); return false; }
    const ks = itemsIn(s), own = ks.length === 1 ? allowed.byItem?.get(ks[0]) : null;
    for (const m of s.matchAll(MONEY)) {
      const n = num(m[1] || m[2]); if (n == null || n < 100) continue;
      // A sentence about one item must use that item's own prices; otherwise any price from the site's data.
      if (own ? !own.has(n) : !allowed.money.has(n)) { flags.push(`price ${m[0]}`); return false; }
    }
    const disc = /\b(discount|off)\b/i.test(s);
    for (const m of s.matchAll(PCT)) { const n = Number(m[1]); if (disc ? !allowed.discountPct?.has(n) : !allowed.pct.has(n)) { flags.push(`percent ${m[0]}`); return false; } }
    if (PRINT_OFFER.test(s) && !NO_PRINT.test(s)) { flags.push("printing"); return false; }
    return true;
  }
  if (!flags.length) return { reply: text, flags, removed };
  text = keep.join(" ").replace(/\s{2,}/g, " ").trim();
  if (!notes) return { reply: text, flags, removed };
  if (flags.some((f) => f === "printing")) text += `${text ? "\n\n" : ""}We don't print: we design, and you get print-ready files that any printer can use.`;
  if (flags.includes("discount")) text += `${text ? "\n\n" : ""}Discounts are discussed by our team: please ask on WhatsApp: ${WA}`;
  if (flags.some((f) => f.startsWith("price") || f.startsWith("percent"))) text += `${text ? "\n\n" : ""}Please confirm the exact price on WhatsApp: ${WA}`;
  return { reply: text, flags, removed };
}

// 📋 What the check took out, kept for the 7am email (last 7 days, at most 200; the visitor's question is cut short).
export async function logRemoved(question, g) {
  if (!g.flags.length) return;
  try {
    const { getMeta, setMeta } = await import("./store.mjs");
    let list = []; try { list = JSON.parse((await getMeta(["chat_guard_log"])).chat_guard_log || "[]"); } catch { list = []; }
    const week = Date.now() - 7 * 86400000;
    list = list.filter((x) => Date.parse(x.at) > week);
    list.push({ at: new Date().toISOString(), q: String(question || "").replace(/\[(photo|file)\] \S+/g, "").slice(0, 160), flags: [...new Set(g.flags)], removed: g.removed.map((x) => x.slice(0, 200)).slice(0, 3) });
    await setMeta("chat_guard_log", JSON.stringify(list.slice(-200)));
  } catch (e) { console.error("chat guard log failed", e.message); }
}
export async function removedSince(hours = 24, now = Date.now()) {
  try { const { getMeta } = await import("./store.mjs"); const list = JSON.parse((await getMeta(["chat_guard_log"])).chat_guard_log || "[]"); return list.filter((x) => Date.parse(x.at) > now - hours * 3600000); } catch { return []; }
}

// Daily cap on AI calls for the website chat (CHAT_DAILY_CAP in the server settings; default 800 a day).
const day = { key: "", n: 0 };
export function overDailyCap(now = new Date()) {
  const k = new Date(now.getTime() + 3600000).toISOString().slice(0, 10);
  if (day.key !== k) { day.key = k; day.n = 0; }
  const cap = Number(process.env.CHAT_DAILY_CAP) > 0 ? Number(process.env.CHAT_DAILY_CAP) : 800;
  if (day.n >= cap) return true;
  day.n++;
  return false;
}
export const _resetCap = () => { day.key = ""; day.n = 0; };

/** A short WhatsApp message built from what the visitor typed (no AI), for the "Continue on WhatsApp" button. */
export function waSummary(messages = []) {
  const said = messages.filter((m) => m.role === "user").map((m) => String(m.content || "").replace(/\[(photo|file)\] \S+/g, "").trim()).filter(Boolean);
  const all = said.join(" ");
  const pkg = (all.match(/\b(starter|business|online store|e-?commerce|mini website|qr menu|flyer|logo|brand kit|business card|cv|google maps|whatsapp business)\b/i) || [])[1];
  const name = pkg ? pkg.replace(/^e-?commerce$/i, "online store").toLowerCase() : "";
  const first = (said[0] || "").slice(0, 160);
  return `Hi SIRRADDO, I was chatting on your website.${name ? ` I'm interested in ${/^(starter|business)$/.test(name) ? `the ${name} website` : name}.` : ""}${first ? ` ${first}` : ""}`.slice(0, 400);
}
