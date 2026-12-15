// 🧮 Smart quote (/websites#quote): 4 questions → the best matching package from the real price list, with one
// sentence why. The AI only chooses WHICH package and writes the reason; the price always comes from the data here.
// Saves the lead (status new), alerts the owner (email, and Telegram if a bot token is set), and emails the visitor a
// plain quote summary if they gave an email (one reminder after 2 days while still new, then nothing).
import { createHmac } from "node:crypto";
import { FIXED_PRICES } from "../lead.mjs";
import { pickProvider } from "./providers.mjs";

export const TYPES = ["Shop or store", "Restaurant or food", "Salon, beauty or fashion", "Church or ministry", "School", "Real estate", "Clinic or pharmacy", "Hotel or short-let", "Services or consulting", "Other"];
export const NEEDS = ["Just a simple page with my details", "Be found on Google", "Show my products and prices", "Take orders and payments online", "Bookings or enquiries", "Not sure yet"];
export const BUDGETS = ["Under ₦50,000", "₦50,000 – ₦100,000", "₦100,000 – ₦150,000", "Above ₦150,000", "Not sure"];
export const WHEN = ["This week", "This month", "In 1–3 months", "Just checking prices"];

/** The packages the suggestion can choose from, with prices from the site's data (never from the AI). */
export async function packages() {
  let mini = 10000;
  try { const C = await import("./catalog.mjs"); const { QUICK_SERVICES } = await import("./graphics.mjs"); const s = QUICK_SERVICES.find((x) => x.key === "minisite"); mini = C.priceOf(s, await C.getCatalog()); } catch { /* default */ }
  return {
    minisite: { name: "Mini website", price: mini, from: true, link: "/services#sv-minisite" },
    starter: { name: "Starter website", price: FIXED_PRICES["Starter website"], from: false, link: "/websites#pkg-starter" },
    business: { name: "Business website", price: FIXED_PRICES["Business website"], from: false, link: "/websites#pkg-business" },
    store: { name: "Online Store", price: 150000, from: true, link: "/websites#pkg-online-store" },
  };
}
const naira = (n) => "₦" + Number(n).toLocaleString("en-NG");
export const priceText = (p) => `${p.from ? "from " : ""}${naira(p.price)}`;

/** A plain rule when the AI can't answer. */
export function ruleSuggest(a) {
  if (/orders and payments/.test(a.need) || a.type === "Shop or store" && /products/.test(a.need)) return { key: "store", reason: "You want customers to order and pay online, which needs an online store." };
  if (/simple page/.test(a.need) || a.budget === "Under ₦50,000") return { key: "minisite", reason: "A one-page site with your details, prices and WhatsApp button fits a simple need and a small budget." };
  if (/Google|Bookings/.test(a.need) || /100,000|150,000/.test(a.budget)) return { key: "business", reason: "Being found on Google and taking enquiries works best with more pages and Google setup." };
  return { key: "starter", reason: "A Starter website gives you a professional site of up to 5 pages to begin with." };
}
const clean = (s) => String(s || "").replace(/[^.!?]*(₦|\bN\d|\d+\s?%|naira|\bdays?\b|\bweeks?\b)[^.!?]*[.!?]?/gi, "").replace(/\s{2,}/g, " ").trim().slice(0, 220);

/** The AI picks one package key and writes a reason (prices, percentages and deadlines are stripped from it). */
export async function suggest(a, budgetMs = 15000) {
  const pk = await packages();
  const provider = pickProvider();
  if (provider) {
    try {
      const prompt = `SMART QUOTE: choose ONE package for this business from the list and give one short reason (no prices, no deadlines, no discounts).
Business type: ${a.type}${a.what ? ` (${a.what})` : ""}
What they need: ${a.need}
Budget: ${a.budget}
When: ${a.when}
Packages: minisite = one page with details, prices and WhatsApp (simplest); starter = up to 5 pages; business = up to 10 pages + Google Business setup; store = online store with cart and online payment.
Reply as JSON only: {"key":"minisite|starter|business|store","reason":"one sentence"}`;
      const out = await provider.call(provider.start([{ role: "user", content: prompt }]), "You match small Nigerian businesses to the right website package. JSON only.", [], budgetMs, { maxTokens: 200, attemptMs: budgetMs - 1000 });
      const raw = String(out.text || ""); const j = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1));
      if (pk[j.key]) return { key: j.key, reason: clean(j.reason) || ruleSuggest(a).reason, by: "ai" };
    } catch { /* rules below */ }
  }
  return { ...ruleSuggest(a), by: "rules" };
}

// Unsubscribe link for the quote emails (no login: a signed token for that lead only).
const SECRET = () => process.env.CRON_SECRET || process.env.ADMIN_PASSWORD || "sirraddo";
export const unsubToken = (id) => `${id}.${createHmac("sha256", SECRET()).update(`unsub:${id}`).digest("hex").slice(0, 16)}`;
export function unsubId(t) { const id = Number(String(t).split(".")[0]); return Number.isInteger(id) && unsubToken(id) === String(t) ? id : null; }

/** Telegram alert, only when TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID are set on the server. */
export async function telegram(text) {
  const tok = process.env.TELEGRAM_BOT_TOKEN, chat = process.env.TELEGRAM_CHAT_ID;
  if (!tok || !chat) return false;
  try { const r = await fetch(`https://api.telegram.org/bot${tok}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: chat, text: String(text).slice(0, 3500), disable_web_page_preview: true }) }); return r.ok; } catch { return false; }
}

/** The fixed-wording quote emails (summary now, one reminder later). */
export function quoteEmail(r, kind, sug, SITE) {
  const p = sug.pkg;
  const lines = kind === "summary"
    ? [`Thank you for using our quick quote. Based on your answers, we suggest the <b>${p.name}</b>, ${p.from ? "from " : ""}<b>${naira(p.price)}</b>.`, `Why: ${sug.reason}`, `Your reference is <b>${r.ref}</b>. We will contact you on WhatsApp, usually the same working day. The final price is confirmed on your written quote.`]
    : [`A quick reminder about your quote for the <b>${p.name}</b> (reference <b>${r.ref}</b>).`, "If you'd like to go ahead or have questions, reply to this email or message us on WhatsApp. This is the only reminder we'll send."];
  return { lines, button: { url: `${SITE}${p.link}`, label: `See the ${p.name}` }, foot: `<p style="color:#4A5568;font-size:12px">You got this because you asked for a quote on sirraddo.com.ng. <a href="${SITE}/api/lead?unsub=${unsubToken(r.id)}">Stop these emails</a>.</p>` };
}
