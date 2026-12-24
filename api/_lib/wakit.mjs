// 💬 WhatsApp Business setup kit (Admin → a WhatsApp Business setup order → 💬 Setup kit).
// The service is more than a QR poster: on the call we set up the profile, catalogue, greeting and away
// messages, quick replies, labels and the short link. The AI drafts every text from the order (and the chat),
// staff check it with the customer and paste each part into their WhatsApp Business app. Kept per order.
import { createHmac, timingSafeEqual } from "node:crypto";
import { pickProvider, friendlyAiError } from "./providers.mjs";
import { orderSources } from "./cv.mjs";

const clip = (v, n) => String(v ?? "").replace(/\r/g, "").trim().slice(0, n);
const list = (v, n, f) => (Array.isArray(v) ? v : []).slice(0, n).map(f).filter(Boolean);

// WhatsApp Business's own categories (Business tools → Profile → Category).
// WhatsApp Business lets owners search a long category list (it changes between app versions), so these are
// suggestions in WhatsApp's own wording, not a fixed list.
export const WA_CATEGORIES = ["Web Designer", "Graphic Designer", "Information Technology Company", "Advertising/Marketing", "Bakery", "Caterer", "Restaurant",
  "Food & Beverage", "Grocery Store", "Clothing Store", "Fashion Designer", "Tailor/Seamstress", "Beauty Salon", "Hair Salon", "Barber Shop", "Cosmetics Store", "Event Planner",
  "Photographer", "School", "Education", "Hotel", "Real Estate", "Pharmacy / Drugstore", "Medical & Health", "Car Dealership", "Automotive Repair Shop", "Church", "Mosque",
  "Nonprofit Organization", "Shopping & Retail", "Professional Service", "Other Business"];
// WhatsApp's limits, shown as counters in the kit.
// About: WhatsApp now counts it down from 50 characters (it shows in chats). Older texts up to 139 are kept
// so nothing is cut mid-word; the check asks for a shorter one.
export const ABOUT_KEEP = 139;
export const WA_LIMITS = { collection: 30, about: 50, description: 512, greeting: 1000, away: 1000, shortcut: 25, reply: 1000, item_name: 60, item_desc: 300, label: 20 };

// Facts filled once and used everywhere: the AI writes these exact [placeholders] where a fact is missing,
// and each fact replaces its placeholder in every text (profile, messages, quick replies, catalogue).
export const FACTS = [
  ["hours", "[opening hours]", 160], ["bank", "[bank name]", 60], ["account_name", "[account name]", 80], ["account_number", "[account number]", 10],
  ["delivery", "[delivery fee]", 160], ["area", "[delivery areas]", 200], ["address", "[address]", 200],
];
const isPrice = (v) => /\d/.test(String(v || "")); // "₦…", "₦...", "TBD" are not prices
const titleCase = (s) => String(s || "").toLowerCase().replace(/(^|[\s'-])([a-z])/g, (m, a, b) => a + b.toUpperCase());

// 🖼 Pictures: one per catalogue item (🎨 a designed card, ✨ an AI photo, or their own photo), the cover photo and
// the logo. Only files stored on our own site are kept.
export const isOurFile = (u) => /^https?:\/\/[^\s"'<>]+\/(files|__blob)\/[\w./-]+$/.test(String(u || "")) && String(u).length < 400;
const PHOTO_KINDS = ["card", "ai", "own"];
// photo_price: the price drawn on a 🎨 card (when "price on cards" is on), so an old price on a picture is caught.
const pic = (x) => (x && isOurFile(x.photo) ? { photo: String(x.photo), photo_kind: PHOTO_KINDS.includes(x.photo_kind) ? x.photo_kind : "own", ...(x.photo_kind === "card" && x.photo_price ? { photo_price: clip(x.photo_price, 40) } : {}) } : {});
// Services get a designed card; things you can hold get a photo.
const SERVICE_WORDS = /\b(design|designs|website|web|site|online store|store setup|domain|email|cover letter|letter|setup|set up|listing|service|services|repair|cleaning|consult\w*|training|class|classes|lesson|tutor\w*|cv|resume|logo|branding|install\w*|hosting|writing|editing|marketing|management|delivery|photography|video\w*|printing|print|plan|package|subscription|care|support|booking|session|registration|setup|makeover|styling|coaching|audit|seo|ads?)\b/i;
const SERVICE_BIZ = /design|agency|consult|service|printing|print|marketing|software|it\b|web|tech|media|training|school|repair|clean|logistic|photograph|studio|salon|event|account|legal|lawyer|real estate|travel/i;
export const pictureKind = (name, category = "") => (SERVICE_WORDS.test(String(name || "")) || SERVICE_BIZ.test(String(category || "")) ? "card" : "ai");
const HEX = /^#[0-9a-f]{6}$/i;
// Two services use this kit: "WhatsApp Business setup" (everything) and "WhatsApp catalog setup" (the catalogue
// only: up to 30 items in collections, pictures, the catalogue link and a status picture announcing it).
export const scopeFor = (r) => (/catalog/i.test(String((r && r.interest) || "")) ? "catalog" : "full");
export function cleanKit(k = {}) {
  const c = k && typeof k === "object" ? k : {};
  const p = c.profile && typeof c.profile === "object" ? c.profile : {};
  const f = c.facts && typeof c.facts === "object" ? c.facts : {};
  const cu = c.customer && typeof c.customer === "object" ? c.customer : {};
  const iso = (v) => (/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(String(v || "")) ? String(v) : null);
  return {
    facts: Object.fromEntries(FACTS.map(([key, , n]) => [key, key === "account_number" ? String(f[key] || "").replace(/\D/g, "").slice(0, 10) : clip(f[key], n)])),
    customer: { sent_at: iso(cu.sent_at), filled_at: iso(cu.filled_at), guide_at: iso(cu.guide_at), auto: (Array.isArray(cu.auto) ? cu.auto : []).filter((x) => ["about", "description", "item descriptions"].includes(x)) },
    profile: {
      name: clip(p.name, 75), category: clip(p.category, 60),
      about: clip(p.about, ABOUT_KEEP), description: clip(p.description, WA_LIMITS.description),
      hours: clip(p.hours, 160), address: clip(p.address, 200), email: clip(p.email, 120), website: clip(p.website, 160),
    },
    catalogue: list(c.catalogue, 30, (x) => x && clip(x.name, WA_LIMITS.item_name) ? { name: clip(x.name, WA_LIMITS.item_name), price: isPrice(x.price) ? clip(x.price, 40) : "", description: clip(x.description, WA_LIMITS.item_desc), collection: clip(x.collection, WA_LIMITS.collection), ...pic(x) } : null),
    greeting: clip(c.greeting, WA_LIMITS.greeting), away: clip(c.away, WA_LIMITS.away),
    quick: list(c.quick, 12, (x) => x && clip(x.message, WA_LIMITS.reply) ? { shortcut: clip(String(x.shortcut || "").replace(/^\/+/, "").replace(/\s+/g, ""), WA_LIMITS.shortcut).toLowerCase(), message: clip(x.message, WA_LIMITS.reply) } : null),
    labels: list(c.labels, 10, (x) => clip(x, WA_LIMITS.label) || null),
    link_text: clip(c.link_text, 200),
    scope: c.scope === "catalog" ? "catalog" : "full",
    pictures: (() => { const g = c.pictures && typeof c.pictures === "object" ? c.pictures : {};
      return { cover: isOurFile(g.cover) ? String(g.cover) : "", status: isOurFile(g.status) ? String(g.status) : "", logo: isOurFile(g.logo) ? String(g.logo) : "", color: HEX.test(g.color) ? g.color : "", accent: HEX.test(g.accent) ? g.accent : "", price_on_cards: g.price_on_cards === true }; })(),
    done: c.done && typeof c.done === "object" ? Object.fromEntries(Object.entries(c.done).filter(([key, v]) => /^[a-z_]{2,20}$/.test(key) && v === true)) : {},
  };
}

const SYSTEM = `You write the texts for setting up a Nigerian small business's WhatsApp Business app.
Use ONLY facts from the order: never invent prices, addresses, years, awards, staff names or opening hours. Where a fact is missing, leave that field empty ("") rather than guess; for catalogue items with no price given, leave price "".
The BUSINESS name is the name of the company or shop (e.g. "Kassy Treats & More"), never the person who placed the order, unless the order says they trade under their own name. Write it in normal capitals (e.g. "Sirraddo Global Limited", not ALL CAPS), keeping short abbreviations like "SGL" or "NG" in capitals.
Plain, warm, professional Nigerian English, no slang. Never name other companies.
Reply with JSON only:
{"profile":{"name":"business name","category":"the closest category as WhatsApp Business lists it, e.g. one of: CATS","about":"at most 50 characters (WhatsApp's limit), e.g. \"Websites, online stores & flyers\"","description":"under 512 characters: what they do, who for, how to order","hours":"","address":"","email":"","website":""},
"catalogue":[{"name":"","price":"₦…","description":"one or two short lines","collection":"a short group name such as Cakes or Websites (same name for items that belong together)"}],
"greeting":"welcome message for a first-time chat (2–4 short lines; may invite them to see the catalogue)",
"away":"message outside opening hours (say when they will reply)",
"quick":[{"shortcut":"price","message":"…"}],
"labels":["New customer","Paid","Delivered"],
"link_text":"the message a customer's chat starts with when they tap the link, e.g. Hello, I'd like to order"}
Write 6–8 quick replies for the questions this kind of business gets most (prices, location or delivery, payment, opening hours, how to order, thank you after payment). A quick reply is the BUSINESS's answer that it sends to a customer, written as "we" (e.g. /hours: "We're open [opening hours]. Message us any time and we'll reply when we open."), never the customer's question.
Make each reply complete enough to send as it is: /price lists the main items with their prices (when prices are known) and the website for full details; /payment gives the bank name, account name and account number and asks them to send the payment receipt in this chat (and mentions paying on the website if there is one); /order says how to order and gives the website if there is one.
Where a text needs a fact the order doesn't give, write EXACTLY one of these placeholders (they are filled in once, everywhere): [opening hours], [bank name], [account name], [account number], [delivery fee], [delivery areas], [address]. Use no other square brackets.`;

/** { ok, kit } or { ok:false, error } */
export async function waKitDraft(r, budgetMs = 45000, prev = null, mode = "fill") {
  const provider = pickProvider();
  if (!provider) return { ok: false, error: "No AI is set up yet (Admin → Settings → Keys & connections)." };
  const { text } = await orderSources(r, 0).catch(() => ({ text: String(r.details || "") }));
  const ideas = r.chat_ideas && typeof r.chat_ideas === "object" ? Object.entries(r.chat_ideas).filter(([, v]) => typeof v === "string" && v.trim()).map(([k, v]) => `${k}: ${clip(v, 300)}`).join("\n") : "";
  const said = (Array.isArray(r.transcript) ? r.transcript : []).filter((m) => m && m.role === "user" && typeof m.content === "string").map((m) => clip(m.content, 300)).join("\n").slice(-2000);
  let prompt = `Person who ordered: ${clip(r.name, 80)}\nBusiness name on the order: ${clip(r.business, 120) || "(not given)"}\nService: ${clip(r.interest, 60)}\nEmail: ${clip(r.email, 100)}\n\nOrder details:\n${clip(text || r.details, 6000)}${ideas ? `\n\nFrom the chat:\n${ideas}` : ""}${said ? `\n\nWhat they typed in the chat:\n${said}` : ""}`;
  const model = provider.name === "anthropic" ? process.env.ANTHROPIC_DESIGN_MODEL || "claude-haiku-5-5" : undefined;
  if (prev) prompt += currentKitText(prev, mode);
  try {
    const out = await provider.call(provider.start([{ role: "user", content: prompt }]), SYSTEM.replace("CATS", WA_CATEGORIES.join(", ")), [], budgetMs, { maxTokens: 3500, attemptMs: budgetMs - 1500, model });
    const t = String(out.text || ""); let kit;
    try { kit = JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)); } catch { return { ok: false, error: "The AI didn't return a usable kit. Please try again." }; }
    const clean = cleanKit(kit);
    if (!clean.profile.name) clean.profile.name = clip(r.business || r.chat_ideas?.business_name, 75);
    if (!clean.profile.email && r.email) clean.profile.email = clip(r.email, 120);
    if (prev) { clean.facts = cleanKit(prev).facts; clean.customer = cleanKit(prev).customer; clean.done = cleanKit(prev).done; }
    const merged = ensurePriceReply(applyFacts(mergeDraft(prev, clean, mode)));
    // The catalogue-only service keeps just the catalogue (and the pictures); the rest isn't part of the job.
    if (scopeFor(r) === "catalog") { const base = cleanKit(prev || {}); return { ok: true, kit: { ...base, scope: "catalog", profile: { ...base.profile, name: base.profile.name || merged.profile.name }, catalogue: merged.catalogue }, by: out.provider || provider.name }; }
    return { ok: true, kit: merged, by: out.provider || provider.name };
  } catch (err) {
    console.error("wa kit failed", err.code, err.message);
    return { ok: false, error: friendlyAiError(err) };
  }
}

const TEXT_PATHS = (k) => [[k.profile, "about"], [k.profile, "description"], [k, "greeting"], [k, "away"], [k, "link_text"]]
  .concat(k.quick.map((q) => [q, "message"]), k.catalogue.map((x) => [x, "description"]));

/** Puts every filled fact into its [placeholder] in all texts, and into the profile (hours, address). */
// Gaps written in other words ("[opening time] to [closing time], [days of the week]", "[Account No]") are
// matched by meaning, so a fact fills them too; a run of hour gaps becomes the hours once.
const HOUR_GAP = String.raw`\[[^\]]*(?:open|clos|hour|time|day|week)[^\]]*\]`;
const FACT_WORDS = { bank: /bank/i, account_name: /account\s*name/i, account_number: /account\s*(?:no|num)/i, delivery: /deliver[^\]]*fee|fee/i, area: /area|location|cover/i, address: /address/i };
export function applyFacts(kit) {
  const k = cleanKit(kit);
  for (const [key, ph] of FACTS) {
    const v = k.facts[key]; if (!v) continue;
    const re = new RegExp(ph.replace(/[[\]]/g, "\\$&"), "gi");
    for (const [o, f] of TEXT_PATHS(k)) if (o[f]) o[f] = o[f].replace(re, v);
  }
  const hourRun = new RegExp(`${HOUR_GAP}(?:\\s*(?:,|to|-|–|and|from|on|every)?\\s*${HOUR_GAP})*`, "gi");
  for (const [o, f] of TEXT_PATHS(k)) {
    if (!o[f]) continue;
    if (k.facts.hours) o[f] = o[f].replace(hourRun, k.facts.hours);
    o[f] = o[f].replace(/\[[^\]]{2,40}\]/g, (m) => { for (const [key, re] of Object.entries(FACT_WORDS)) if (k.facts[key] && re.test(m) && !(key === "bank" && /account/i.test(m))) return k.facts[key]; return m; });
  }
  // The facts are where hours and address are kept: the profile shows the same.
  if (k.facts.hours) k.profile.hours = k.facts.hours;
  if (k.facts.address && !k.profile.address) k.profile.address = k.facts.address;
  return k;
}

/** 🔍 Professional check of the kit: what's missing or would look unprofessional on their WhatsApp. */
export function kitCheck(kit) {
  const k = cleanKit(kit), out = [];
  const add = (sev, where, title, fix) => out.push({ sev, where, title, fix });
  if (k.scope === "catalog") return catalogCheck(k, out, add);
  const p = k.profile;
  if (!p.name) add("must", "profile.name", "Business name is empty", "Type the business name exactly as on their sign or CAC papers.");
  // WhatsApp's naming rules: normal capitals (not ALL CAPS, unless a short abbreviation like SGL), no emoji or symbols.
  else {
    const words = p.name.split(/\s+/), shout = words.filter((w) => /[A-Z]{2}/.test(w) && w === w.toUpperCase() && w.replace(/[^A-Za-z]/g, "").length > 4);
    if (shout.length) add("should", "profile.name", "Business name is in CAPITALS", `WhatsApp warns about names in all capitals and may not mark the account as official. Write it as "${words.map((w) => (shout.includes(w) ? titleCase(w) : w)).join(" ")}"; CAC papers can stay in capitals.`);
    if (/[\p{Extended_Pictographic}!*#@$%^~|<>]/u.test(p.name)) add("should", "profile.name", "Business name has emoji or symbols", "WhatsApp's naming rules allow only the real name: remove emoji and symbols.");
  }
  if (!p.category) add("must", "profile.category", "No category chosen", "Pick the category customers would expect.");
  if (!p.about) add("must", "profile.about", "About line is empty", "Tap ✨ for ideas, or write one line about what they offer.");
  if (!p.description) add("should", "profile.description", "Description is empty", "Tap ✨ for ideas: what they do, who for, how to order.");
  else if (p.description.length < 80) add("tip", "profile.description", "Description is very short", "2–4 sentences tell customers more (what, who for, how to order).");
  if (!p.hours) add("should", "facts.hours", "No opening hours", "Add their hours (or ask them with the form). The away message depends on them.");
  if (!p.email) add("tip", "profile.email", "No email on the profile", "Add their business email if they have one.");
  if (!k.catalogue.length) add("should", "catalogue", "Catalogue is empty", "Add their main products or services; customers order straight from it.");
  const noPrice = k.catalogue.filter((x) => !x.price);
  if (noPrice.length) add("should", "catalogue", `${noPrice.length} catalogue item${noPrice.length > 1 ? "s have" : " has"} no price`, `Add prices (or "From ₦…") for: ${noPrice.map((x) => x.name).slice(0, 5).join(", ")}. Items with prices get more orders.`);
  const noPic = k.catalogue.filter((x) => !x.photo);
  if (noPic.length) add("tip", "catalogue", `${noPic.length} catalogue item${noPic.length > 1 ? "s have" : " has"} no picture`, "WhatsApp needs a picture for each item: tap 🖼 Make all pictures, or upload their photos.");
  const aiPics = k.catalogue.filter((x) => x.photo_kind === "ai");
  if (aiPics.length) add("tip", "catalogue", `${aiPics.length} item${aiPics.length > 1 ? "s use" : " uses"} a sample AI photo`, "Fine to start with; ask the customer for real photos of what they sell (buyers trust real photos more).");
  if (!k.pictures.cover && k.catalogue.length) add("tip", "profile.cover", "No cover photo", "Tap 🎨 Make the cover photo: it shows at the top of their profile.");
  cardPriceFindings(k, add);
  const noDesc = k.catalogue.filter((x) => !x.description);
  if (noDesc.length) add("tip", "catalogue", `${noDesc.length} catalogue item${noDesc.length > 1 ? "s have" : " has"} no description`, "One line each: what it is, size, what's included.");
  if (!k.greeting) add("should", "greeting", "No greeting message", "Tap ✨ for a welcome message.");
  if (!k.away) add("should", "away", "No away message", "Tap ✨ for one; customers outside hours then know when you'll reply.");
  else if (p.hours && !/\d|morning|tomorrow|open/i.test(k.away)) add("tip", "away", "Away message doesn't say when they'll reply", "Mention when they open again, e.g. \"We reply from 9am\".");
  if (k.quick.length < 4) add("should", "quick", `Only ${k.quick.length} quick repl${k.quick.length === 1 ? "y" : "ies"}`, "Add replies for prices, location, payment, hours and thank-you; they save time every day.");
  const seen = {}, dup = k.quick.filter((q) => q.shortcut && (seen[q.shortcut] = (seen[q.shortcut] || 0) + 1) === 2);
  if (dup.length) add("must", "quick", "Two quick replies share a shortcut", `Change one of: /${dup.map((q) => q.shortcut).join(", /")}. WhatsApp won't save both.`);
  const noCut = k.quick.filter((q) => !q.shortcut);
  if (noCut.length) add("must", "quick", `${noCut.length} quick repl${noCut.length > 1 ? "ies have" : "y has"} no shortcut`, "Give each one a short word (e.g. price, pay).");
  const pq = k.quick.find((q) => PRICE_CUT.test(q.shortcut));
  if (pq && priceListReply(k) && ensurePriceReply(k).quick !== k.quick) add("should", "quick." + k.quick.indexOf(pq), /₦\s?\d/.test(pq.message) ? `/${pq.shortcut} reply leaves out the yearly renewal` : `/${pq.shortcut} reply has no prices`, "Customers ask for prices first: list them. Tap ✍️ Rewrite the wording and it's written from your catalogue.");
  // A quick reply is the business's answer, not the customer's question ("Hello, how do I pay for my order?").
  const asked = k.quick.filter((q) => /^(hello|hi|good \w+|please)?[,!\s]*(how|what|where|when|can|do|is|are|please|i would|i want|i'd)\b[^.]*\?\s*$/i.test(q.message) || /\b(my order|my receipt|send my)\b/i.test(q.message));
  if (asked.length) add("must", "quick." + k.quick.indexOf(asked[0]), `${asked.length} quick repl${asked.length > 1 ? "ies read" : "y reads"} like the customer's question`, `A quick reply is your answer to the customer, e.g. /payment: "You can pay into …". Fix: /${asked.map((q) => q.shortcut).join(", /")}.`);
  if (!k.labels.length) add("tip", "labels", "No labels", "Labels (New customer, Paid, Delivered) keep chats sorted.");
  const brackets = []; let firstAt = "";
  const where = [["profile.about"], ["profile.description"], ["greeting"], ["away"], ["link"]].concat(k.quick.map((_, i) => ["quick." + i]), k.catalogue.map((_, i) => ["catalogue." + i]));
  TEXT_PATHS(k).forEach(([o, f], i) => { for (const m of String(o[f] || "").match(/\[[^\]]{2,40}\]/g) || []) { if (!firstAt) firstAt = where[i][0]; if (!brackets.includes(m)) brackets.push(m); } });
  if (brackets.length) add("must", firstAt || "facts", `${brackets.length} gap${brackets.length > 1 ? "s" : ""} still in [brackets]`, `Fill ${brackets.slice(0, 5).join(", ")}: add the fact in "Facts" (used everywhere), or type over the gap in the text. Go there opens the first one.`);
  if (!k.link_text) add("tip", "link", "The chat link has no starting message", "A ready message (e.g. \"Hello, I'd like to order\") gets more people to send the first message.");
  if ((p.about || "").length > WA_LIMITS.about) add("must", "profile.about", `About is ${p.about.length} characters: WhatsApp allows ${WA_LIMITS.about}`, "Shorten it (e.g. \"Websites, online stores & flyers\"), or tap ✨ Ideas for short ones.");
  if ((p.description || "").length > WA_LIMITS.description) add("must", "profile.description", `Description is too long for WhatsApp`, `Keep it under ${WA_LIMITS.description} characters.`);
  const W = { must: 10, should: 4, tip: 1 };
  const score = Math.max(0, 100 - out.reduce((s, x) => s + W[x.sev], 0));
  return { score, must: out.filter((x) => x.sev === "must").length, findings: out };
}


// With "price on cards" on: a card showing an old price, or made before prices were shown on cards.
function cardPriceFindings(k, add) {
  if (!k.pictures.price_on_cards) return;
  const cards = k.catalogue.filter((x) => x.photo_kind === "card" && x.price);
  const old = cards.filter((x) => x.photo_price && x.photo_price !== x.price), none = cards.filter((x) => !x.photo_price);
  if (old.length) add("should", "catalogue." + k.catalogue.indexOf(old[0]), `${old.length} card${old.length > 1 ? "s show" : " shows"} an old price`, `The price changed after the card was made (${old.map((x) => x.name).slice(0, 3).join(", ")}). Tap 🎨 Redo all cards.`);
  if (none.length) add("tip", "catalogue", `${none.length} card${none.length > 1 ? "s don't" : " doesn't"} show the price yet`, "They were made before prices went on cards: tap 🎨 Redo all cards.");
}
// The catalogue-only service: every item needs a name, price and picture; collections once there are several.
function catalogCheck(k, out, add) {
  if (!k.catalogue.length) add("must", "catalogue", "No products yet", "Add their products (up to 30), or send the customer the form to list them.");
  const noPrice = k.catalogue.filter((x) => !x.price);
  if (noPrice.length) add("should", "catalogue", `${noPrice.length} item${noPrice.length > 1 ? "s have" : " has"} no price`, `Add prices (or "From ₦…") for: ${noPrice.map((x) => x.name).slice(0, 4).join(", ")}.`);
  const noPic = k.catalogue.filter((x) => !x.photo);
  if (noPic.length) add("should", "catalogue", `${noPic.length} item${noPic.length > 1 ? "s have" : " has"} no picture`, "Every item needs a clear picture: upload their photos, or tap 🖼 Make all pictures.");
  const aiPics = k.catalogue.filter((x) => x.photo_kind === "ai");
  if (aiPics.length) add("tip", "catalogue", `${aiPics.length} item${aiPics.length > 1 ? "s use" : " uses"} a sample AI photo`, "Ask the customer for real photos of these: buyers trust real photos more.");
  const noDesc = k.catalogue.filter((x) => !x.description);
  if (noDesc.length) add("tip", "catalogue", `${noDesc.length} item${noDesc.length > 1 ? "s have" : " has"} no description`, "One line each: size, colours, what's included.");
  cardPriceFindings(k, add);
  if (k.catalogue.length >= 6 && !k.catalogue.some((x) => x.collection)) add("should", "catalogue", "Items aren't grouped into collections", "Type a collection for each item (e.g. Cakes, Small chops, Drinks) so buyers find things fast.");
  const gaps = k.catalogue.filter((x) => /\[[^\]]{2,40}\]/.test(x.description));
  if (gaps.length) add("must", "catalogue." + k.catalogue.indexOf(gaps[0]), `${gaps.length} item description${gaps.length > 1 ? "s have" : " has"} a [gap]`, "Type the real detail over the [gap].");
  if (!k.pictures.status && k.catalogue.length) add("tip", "status", "No status picture yet", "Tap 🎨 Make the status picture: they post it to tell customers the catalogue is ready.");
  const W = { must: 10, should: 4, tip: 1 };
  const score = Math.max(0, 100 - out.reduce((s, x) => s + W[x.sev], 0));
  return { score, must: out.filter((x) => x.sev === "must").length, findings: out };
}

// ---------- The customer's form (/wa-details?t=…): they fill only what we don't know ----------
const formSecret = () => process.env.CRON_SECRET || process.env.ADMIN_PASSWORD || "sirraddo-wa";
const formSign = (id) => createHmac("sha256", formSecret()).update(`wa-form:${id}`).digest("base64url").slice(0, 20);
export const formToken = (id) => `${id}.${formSign(id)}`;
export function formId(token) {
  const m = /^(\d{1,9})\.([\w-]{20})$/.exec(String(token || ""));
  if (!m) return null;
  const a = Buffer.from(m[2]), b = Buffer.from(formSign(Number(m[1])));
  return a.length === b.length && timingSafeEqual(a, b) ? Number(m[1]) : null;
}
/** What the customer sees: their texts to check and the facts still missing. */
export function customerView(kit, r = {}) {
  const k = cleanKit(kit);
  const gaps = new Set(FACTS.map(([key]) => key).filter((key) => !k.facts[key]));
  return { business: k.profile.name || r.business || "", first: titleCase(String(r.name || "").split(" ")[0]), about: k.profile.about, description: k.profile.description,
    email: k.profile.email, website: k.profile.website, facts: k.facts, catalogue: k.catalogue.map((x) => ({ name: x.name, price: x.price, description: x.description, collection: x.collection, photo: x.photo_kind === "own" ? x.photo : "" })), logo: k.pictures.logo, scope: k.scope,
    needs: { payment: [...gaps].some((g) => /bank|account/.test(g)), delivery: gaps.has("delivery") || gaps.has("area") }, filled_at: k.customer.filled_at };
}
/** Merges what the customer typed into the kit (only these fields), then fills the placeholders. */
export function applyCustomer(kit, b = {}) {
  const k = cleanKit(kit);
  const f = b.facts && typeof b.facts === "object" ? b.facts : {};
  for (const [key, , n] of FACTS) if (typeof f[key] === "string" && f[key].trim()) k.facts[key] = key === "account_number" ? f[key].replace(/\D/g, "").slice(0, 10) : clip(f[key], n);
  if (typeof b.about === "string" && b.about.trim()) k.profile.about = clip(b.about, ABOUT_KEEP);
  if (typeof b.description === "string" && b.description.trim()) k.profile.description = clip(b.description, WA_LIMITS.description);
  if (typeof b.email === "string") { const e = clip(b.email, 120).toLowerCase(); if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) k.profile.email = e; }
  if (typeof b.website === "string" && b.website.trim()) k.profile.website = clip(b.website, 160);
  if (Array.isArray(b.catalogue)) {
    // Their own photo is used first; otherwise an item keeps the picture it already had.
    const items = list(b.catalogue, 30, (x) => x && clip(x.name, WA_LIMITS.item_name) ? { name: clip(x.name, WA_LIMITS.item_name), price: clip(x.price, 40), description: clip(x.description, WA_LIMITS.item_desc), collection: clip(x.collection, WA_LIMITS.collection),
      ...(isOurFile(x.photo) ? { photo: String(x.photo), photo_kind: "own" } : pic(k.catalogue.find((y) => y.name.toLowerCase() === clip(x.name, WA_LIMITS.item_name).toLowerCase()))) } : null);
    if (items.length) k.catalogue = items;
  }
  if (isOurFile(b.logo)) k.pictures.logo = String(b.logo);
  if (k.facts.hours) k.profile.hours = k.facts.hours;
  if (k.facts.address) k.profile.address = k.facts.address;
  k.customer.filled_at = new Date().toISOString();
  return applyFacts(k);
}

// ---------- ✨ The form's helper: the customer says a little about their business, the AI fills the boxes ----------
const HELP_SYSTEM = `You help a Nigerian small-business owner fill the form for setting up their WhatsApp Business.
From what they wrote (and what is already in the form), suggest what to put in each box. Use ONLY what they said: never invent prices, opening hours, places, years or claims. Plain, warm, professional Nigerian English; never name other companies.
Reply with JSON only:
{"hours":"e.g. Mon–Sat 8am–6pm, only if they said when they open, else \"\"",
"items":[{"name":"product or service","price":"₦… only if they gave it, else \"\"","description":"one short line: what it is, size or what's included"}],
"about":"one line of at most 50 characters (WhatsApp's limit): what they offer",
"description":"2–4 sentences under 500 characters: what they do, who for, how to order on WhatsApp",
"delivery":"their delivery fee in their words, or \"\"","area":"where they deliver or serve, or \"\"",
"questions":["up to 3 short, friendly questions for what is still missing and matters most (e.g. a price, opening hours)"]}
Keep items they already listed (same names), improve their descriptions, and add others they mention. At most 12 items.`;

/** { ok, fill } or { ok:false, error } — suggestions only; the customer checks them before sending. */
export async function formHelp(kit, said, budgetMs = 25000) {
  const provider = pickProvider();
  if (!provider) return { ok: false, error: "The assistant isn't available right now. Please fill in what you can; we'll go through the rest on our call." };
  const k = cleanKit(kit), words = clip(said, 1500);
  if (words.length < 8) return { ok: false, error: "Tell us a little about your business first (what you sell, where, when you open)." };
  const now = `Business: ${k.profile.name}\nAbout now: ${k.profile.about}\nHours now: ${k.facts.hours}\nItems now: ${k.catalogue.map((x) => `${x.name}${x.price ? ` (${x.price})` : ""}`).join("; ")}`;
  const model = provider.name === "anthropic" ? process.env.ANTHROPIC_DESIGN_MODEL || "claude-haiku-5-5" : undefined;
  try {
    const out = await provider.call(provider.start([{ role: "user", content: `${now}\n\nWhat the owner wrote:\n${words}` }]), HELP_SYSTEM, [], budgetMs, { maxTokens: 1800, attemptMs: budgetMs - 1500, model });
    const t = String(out.text || ""); let j;
    try { j = JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)); } catch { return { ok: false, error: "The assistant got muddled. Please try again." }; }
    return { ok: true, fill: {
      hours: clip(j.hours, 160), about: clip(j.about, WA_LIMITS.about), description: clip(j.description, WA_LIMITS.description), delivery: clip(j.delivery, 160), area: clip(j.area, 200),
      items: list(j.items, 12, (x) => x && clip(x.name, WA_LIMITS.item_name) ? { name: clip(x.name, WA_LIMITS.item_name), price: isPrice(x.price) ? clip(x.price, 40) : "", description: clip(x.description, WA_LIMITS.item_desc) } : null),
      questions: list(j.questions, 3, (q) => clip(q, 160) || null),
    } };
  } catch (err) {
    console.error("wa form help failed", err.code, err.message);
    return { ok: false, error: friendlyAiError(err) };
  }
}

/** The do-it-yourself guide (/wa-guide?t=…): every finished text for the customer to paste into their own app. */
export function guideView(kit, r = {}) {
  const k = applyFacts(kit || {});
  return { business: k.profile.name || r.business || "", first: titleCase(String(r.name || "").split(" ")[0]), profile: k.profile, catalogue: k.catalogue, cover: k.pictures.cover, logo: k.pictures.logo, status: k.pictures.status, scope: k.scope,
    greeting: k.greeting, away: k.away, quick: k.quick.filter((q) => q.shortcut), labels: k.labels, link_text: k.link_text,
    // Shown only once the professional check has nothing to fix, so customers never copy a wrong text.
    ready: (k.scope === "catalog" ? k.catalogue.length > 0 : Boolean(k.profile.name && (k.greeting || k.quick.length))) && kitCheck(k).must === 0 };
}

/** What the customer must give (only they know it): hours, and a price for every item. "" when complete. */
export function formMissing(kit) {
  const k = cleanKit(kit);
  if (!k.facts.hours && k.scope !== "catalog") return "Please add your opening hours.";
  if (!k.catalogue.length) return "Please add at least one product or service with its price.";
  const np = k.catalogue.filter((x) => !x.price).map((x) => x.name);
  return np.length ? `Please add a price for: ${np.slice(0, 4).join(", ")} (or remove it).` : "";
}

const AUTO_SYSTEM = `You finish a Nigerian small business's WhatsApp Business profile from the facts they gave.
Write only what is asked, from the facts given; never invent prices, hours, places, years, awards or claims. Plain, warm, professional Nigerian English; never name other companies.
Reply with JSON only: {"about":"at most 50 characters (WhatsApp's limit)","description":"2–4 sentences under 500 characters: what they do, who for, how to order on WhatsApp","items":[{"name":"exactly as given","description":"one short line: what it is, size or what's included, without the price"}]}`;

/** After the customer sends: the assistant writes what they left empty (item descriptions, About, description).
 *  Prices and hours are never touched. Returns the kit, with customer.auto listing what was written. */
export async function autoComplete(kit, r = {}, budgetMs = 20000) {
  const k = cleanKit(kit);
  const cat = k.scope === "catalog", needItems = k.catalogue.filter((x) => !x.description), needAbout = !cat && !k.profile.about, needDesc = !cat && !k.profile.description;
  if (!needItems.length && !needAbout && !needDesc) return k;
  const provider = pickProvider(); if (!provider) return k;
  const facts = `Business: ${k.profile.name || r.business || ""}\nCategory: ${k.profile.category}\nAbout: ${k.profile.about}\nDescription: ${k.profile.description}\nHours: ${k.facts.hours}\nArea: ${k.facts.area || k.profile.address}\nDelivery: ${k.facts.delivery}\nItems: ${k.catalogue.map((x) => `${x.name} (${x.price})${x.description ? ": " + x.description : ""}`).join("; ")}\nOrder notes: ${clip(r.details, 800)}`;
  const ask = [needAbout ? "about" : "", needDesc ? "description" : "", needItems.length ? `item descriptions for: ${needItems.map((x) => x.name).join(", ")}` : ""].filter(Boolean).join("; ");
  const model = provider.name === "anthropic" ? process.env.ANTHROPIC_DESIGN_MODEL || "claude-haiku-5-5" : undefined;
  try {
    const out = await provider.call(provider.start([{ role: "user", content: `${facts}\n\nWrite: ${ask}` }]), AUTO_SYSTEM, [], budgetMs, { maxTokens: 1500, attemptMs: budgetMs - 1500, model });
    const t = String(out.text || ""); const j = JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1));
    const auto = [];
    if (needAbout && clip(j.about, WA_LIMITS.about)) { k.profile.about = clip(j.about, WA_LIMITS.about); auto.push("about"); }
    if (needDesc && clip(j.description, WA_LIMITS.description)) { k.profile.description = clip(j.description, WA_LIMITS.description); auto.push("description"); }
    for (const it of Array.isArray(j.items) ? j.items : []) {
      const row = k.catalogue.find((x) => !x.description && x.name.toLowerCase() === String(it && it.name || "").toLowerCase());
      if (row && clip(it.description, WA_LIMITS.item_desc)) { row.description = clip(it.description, WA_LIMITS.item_desc); if (!auto.includes("item descriptions")) auto.push("item descriptions"); }
    }
    k.customer.auto = auto;
  } catch (err) { console.error("wa auto-complete failed", err.code, err.message); }
  return k;
}

const IMPROVE_SYSTEM = `You review a Nigerian small business's answers for their WhatsApp Business profile and suggest better wording, like a professional setting it up would.
Keep every fact exactly (prices, hours, places, item names); never add facts, prices, years or claims they didn't give. Plain, warm, professional Nigerian English; never name other companies.
Only suggest a change where it is clearly better (clearer, more inviting, fixes spelling or capitals, fits WhatsApp's limits). Leave out anything already good.
Reply with JSON only:
{"about":"better line of at most 50 characters (WhatsApp's limit; shorten it if theirs is longer), or \"\"","description":"better 2–4 sentences under 500 characters, or \"\"",
"items":[{"name":"exactly as given","description":"better one-line description, or omit the item"}],
"tips":["up to 3 short tips for facts only they can add, e.g. 'Add the size of each cake'"]}`;

/** ✨ Check and improve my answers: better wording for what they wrote, shown for them to accept or not. */
export async function formImprove(b = {}, budgetMs = 25000) {
  const provider = pickProvider();
  if (!provider) return { ok: false, error: "The assistant isn't available right now. Your answers can still be sent as they are." };
  const items = list(b.catalogue, 30, (x) => x && clip(x.name, WA_LIMITS.item_name) ? { name: clip(x.name, WA_LIMITS.item_name), price: clip(x.price, 40), description: clip(x.description, WA_LIMITS.item_desc) } : null);
  const text = `Business: ${clip(b.business, 75)}\nHours: ${clip(b.hours, 160)}\nAbout: ${clip(b.about, 200)}\nDescription: ${clip(b.description, 600)}\nDelivery: ${clip(b.delivery, 160)} ${clip(b.area, 200)}\nItems:\n${items.map((x) => `- ${x.name} | ${x.price} | ${x.description}`).join("\n")}`;
  const model = provider.name === "anthropic" ? process.env.ANTHROPIC_DESIGN_MODEL || "claude-haiku-5-5" : undefined;
  try {
    const out = await provider.call(provider.start([{ role: "user", content: text }]), IMPROVE_SYSTEM, [], budgetMs, { maxTokens: 1800, attemptMs: budgetMs - 1500, model });
    const t = String(out.text || ""); const j = JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1));
    const same = (a, c) => String(a || "").trim().toLowerCase() === String(c || "").trim().toLowerCase();
    const about = clip(j.about, WA_LIMITS.about), description = clip(j.description, WA_LIMITS.description);
    return { ok: true, improve: {
      about: about && !same(about, b.about) ? about : "", description: description && !same(description, b.description) ? description : "",
      items: list(j.items, 30, (x) => { const it = items.find((i) => same(i.name, x && x.name)); const d = clip(x && x.description, WA_LIMITS.item_desc); return it && d && !same(d, it.description) ? { name: it.name, description: d } : null; }),
      tips: list(j.tips, 3, (q) => clip(q, 160) || null),
    } };
  } catch (err) {
    console.error("wa form improve failed", err.code, err.message);
    return { ok: false, error: "The assistant got muddled. Your answers can still be sent as they are." };
  }
}

// ---------- Versions: nothing the customer or you filled is ever lost ----------
// A copy is kept before every AI redraft, every customer send and every restore, and otherwise at most
// every 15 minutes of editing. The last 10 can be restored from the kit (🕘 Earlier versions).
const WHY = { ai: "Before ✨ the AI wrote it", rewrite: "Before ✨ the AI rewrote the wording", customer: "Before the customer sent the form", edit: "Your edits", restore: "Before a restore" };
export async function saveKit(id, kit, why = "edit", prev) {
  const { getMeta, setMeta } = await import("./store.mjs");
  const key = `wakit:${id}`, hk = `wakithist:${id}`;
  const m = await getMeta([key, hk]);
  const before = prev !== undefined ? prev : (() => { try { return JSON.parse(m[key] || "null"); } catch { return null; } })();
  let hist = []; try { hist = JSON.parse(m[hk] || "[]"); } catch { hist = []; }
  const last = hist[0] ? Date.parse(hist[0].at) : 0;
  const filled = (k) => k && ((k.catalogue || []).length || (k.profile && (k.profile.about || k.profile.name)) || (k.quick || []).length);
  if (filled(before) && (why !== "edit" || Date.now() - last > 15 * 60000)) {
    hist = [{ at: new Date().toISOString(), why: WHY[why] || WHY.edit, kit: cleanKit(before) }, ...hist].slice(0, 10);
    await setMeta(hk, JSON.stringify(hist));
  }
  await setMeta(key, JSON.stringify(kit));
  return kit;
}
export async function kitHistory(id) {
  const { getMeta } = await import("./store.mjs"); const hk = `wakithist:${id}`;
  let hist = []; try { hist = JSON.parse((await getMeta([hk]))[hk] || "[]"); } catch { hist = []; }
  return hist;
}
export const historyList = (hist) => hist.map((h, i) => ({ n: i, at: h.at, why: h.why, items: (h.kit.catalogue || []).length, priced: (h.kit.catalogue || []).filter((x) => x.price).length, score: kitCheck(h.kit).score }));

// What's already in the kit goes to the AI, so a rewrite keeps every price, account detail and link.
function currentKitText(prev, mode) {
  const k = cleanKit(prev), lines = [];
  if (k.catalogue.length) lines.push("Catalogue (use these exact names and prices):\n" + k.catalogue.map((x) => `- ${x.name}${x.price ? ": " + x.price : ""}`).join("\n"));
  if (k.profile.website) lines.push("Website: " + k.profile.website);
  if (mode === "rewrite" && k.quick.length) lines.push("Current quick replies: rewrite the wording only, keep the same shortcuts and EVERY fact in them (prices, bank details, links, times, asking for the receipt):\n" + k.quick.map((q) => `/${q.shortcut}: ${q.message}`).join("\n"));
  return lines.length ? "\n\nAlready in their setup:\n" + clip(lines.join("\n\n"), 4000) : "";
}
// The facts in a text: amounts and long numbers, links, emails, and asking for the receipt.
export function textFacts(t) {
  const s = String(t || "").toLowerCase(), out = new Set();
  for (const m of s.matchAll(/\d[\d,]*/g)) { const n = m[0].replace(/,/g, ""); if (n.length >= 3) out.add(n); }
  for (const m of s.matchAll(/(?:https?:\/\/)?(?:www\.)?([a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|ng|net|org|shop|store|co|io)(?:\.ng)?)\b/g)) out.add(m[1]);
  for (const m of s.matchAll(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g)) out.add(m[0]);
  if (/\breceipt\b/.test(s)) out.add("receipt");
  return out;
}
// /price must show prices: when it has none and the catalogue does, it's written from the catalogue.
const PRICE_CUT = /^(price|prices|pricing|cost|rates?)$/;
const firstAmount = (p) => (String(p || "").match(/₦\s?\d[\d,]*/) || [""])[0].replace(/\s/g, "");
export function priceListReply(k) {
  const items = k.catalogue.filter((x) => x.name && firstAmount(x.price)).slice(0, 12);
  if (!items.length) return "";
  const site = k.profile.website ? ` Full details: ${k.profile.website.replace(/^https?:\/\//, "").replace(/\/$/, "")}` : "";
  // A yearly or monthly renewal stays with its price, so nobody thinks it's a one-off payment.
  const again = (p) => { const m = /then\s*(₦\s?\d[\d,]*)\s*(?:\/|a|per|every)?\s*(year|yr|month|mo)\b/i.exec(String(p || "")); return m ? ` (then ${m[1].replace(/\s/g, "")}/${/^m/i.test(m[2]) ? "month" : "year"})` : ""; };
  return clip(`Our prices: ${items.map((x) => `${x.name} ${/^from\b/i.test(x.price) ? "from " : ""}${firstAmount(x.price)}${again(x.price)}`).join(" · ")}. Tell us what you need and we'll confirm the exact price.${site}`, WA_LIMITS.reply);
}
export function ensurePriceReply(kit) {
  const k = cleanKit(kit), q = k.quick.find((x) => PRICE_CUT.test(x.shortcut));
  const list = priceListReply(k);
  const missesRenewal = /then\s*₦/i.test(list) && !/then|year|yearly|renew|month/i.test(q ? q.message : "");
  if (!q || !list || (/₦\s?\d|\bN\d|\d{1,3},\d{3}/.test(q.message) && !missesRenewal)) return kit;
  return { ...kit, quick: k.quick.map((x) => (x === q ? { ...x, message: list } : x)) };
}

// A rewrite never loses a fact: if the new wording drops one, the old text stays.
const keepsFacts = (oldT, newT) => { const n = textFacts(newT); return [...textFacts(oldT)].every((f) => n.has(f)); };

/** ✨ AI draft merged onto what's there: prices, items, hours, payment and contact details are never replaced.
 *  mode "fill": only empty parts are written. mode "rewrite": the wording is rewritten, facts kept. */
export function mergeDraft(prev, ai, mode = "fill") {
  if (!prev) return cleanKit(ai);
  const p = cleanKit(prev), a = cleanKit(ai), out = cleanKit(prev);
  const words = mode === "rewrite";
  for (const f of ["name", "category", "hours", "address", "email", "website"]) if (!p.profile[f]) out.profile[f] = a.profile[f];
  for (const f of ["about", "description"]) if (!p.profile[f] || (words && a.profile[f] && keepsFacts(p.profile[f], a.profile[f]))) out.profile[f] = a.profile[f] || p.profile[f];
  for (const f of ["greeting", "away", "link_text"]) if (!p[f] || (words && a[f] && keepsFacts(p[f], a[f]))) out[f] = a[f] || p[f];
  if (!p.catalogue.length) out.catalogue = a.catalogue;
  else out.catalogue = p.catalogue.map((x) => { const m = a.catalogue.find((y) => y.name.toLowerCase() === x.name.toLowerCase()); return { ...x, description: (!x.description || words) && m && m.description ? m.description : x.description, collection: x.collection || (m && m.collection) || "" }; });
  if (!p.quick.length || words) {
    // Their own replies (shortcuts the AI didn't write) stay.
    const mine = p.quick.filter((q) => !a.quick.some((y) => y.shortcut === q.shortcut));
    const fresh = a.quick.map((y) => { const was = p.quick.find((q) => q.shortcut === y.shortcut); return was && !keepsFacts(was.message, y.message) ? was : y; });
    out.quick = (p.quick.length && !words ? p.quick : fresh).concat(words ? mine : []).slice(0, 12);
  }
  if (!p.labels.length) out.labels = a.labels;
  return out;
}

// The customer's form saves as they type (/wa-details): they can leave and come back with the same link.
export function cleanFormDraft(b = {}) {
  const f = b.facts && typeof b.facts === "object" ? b.facts : {};
  return { at: new Date().toISOString(), said: clip(b.said, 1500),
    facts: Object.fromEntries(FACTS.map(([key, , n]) => [key, clip(f[key], n)])),
    about: clip(b.about, ABOUT_KEEP), description: clip(b.description, WA_LIMITS.description + 50), email: clip(b.email, 120), website: clip(b.website, 160),
    catalogue: list(b.catalogue, 30, (x) => x && (clip(x.name, 60) || clip(x.price, 40)) ? { name: clip(x.name, WA_LIMITS.item_name), price: clip(x.price, 40), description: clip(x.description, WA_LIMITS.item_desc), collection: clip(x.collection, WA_LIMITS.collection), photo: isOurFile(x.photo) ? String(x.photo) : "" } : null),
    logo: isOurFile(b.logo) ? String(b.logo) : "" };
}

export function servicePrompt(x, k = {}) {
  const what = [x.name, x.description && x.description.toLowerCase() !== String(x.name).toLowerCase() ? `(${String(x.description).slice(0, 160)})` : ""].join(" ").trim();
  return `A clean, modern, professional photo that shows this service for a small business in Nigeria: ${what}. For example a phone or laptop on a tidy desk showing the result, or the finished work in use. Bright natural light, simple uncluttered background, square framing. No readable text, no words, no logos, no brand names, no watermarks.`;
}

/** ✨ An AI studio photo for catalogue item i (things you can hold). Recorded as an AI picture. */
export async function aiItemPhoto(kit, i, by = "Owner", budgetMs = 50000) {
  const k = cleanKit(kit), x = k.catalogue[Number(i)];
  if (!x) throw Object.assign(new Error("That item isn't there any more."), { status: 400 });
  const { productPrompt } = await import("./storephotos.mjs");
  const IG = await import("./imagegen.mjs");
  // A service can't be photographed as a product: it gets a scene that shows the service being used.
  const description = pictureKind(x.name, k.profile.category) === "card" ? servicePrompt(x, k) : productPrompt({ name: x.name, category: k.profile.category, details: x.description });
  const out = await IG.generatePictures({ description, count: 1, aspect: "1:1", by }, budgetMs);
  const url = out.pictures?.[0]?.url;
  if (!url) throw Object.assign(new Error("The AI didn't make a picture. Please try again."), { status: 400 });
  return { url, usage: out.usage };
}
