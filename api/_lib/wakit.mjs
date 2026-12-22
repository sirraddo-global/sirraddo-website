// 💬 WhatsApp Business setup kit (Admin → a WhatsApp Business setup order → 💬 Setup kit).
// The service is more than a QR poster: on the call we set up the profile, catalogue, greeting and away
// messages, quick replies, labels and the short link. The AI drafts every text from the order (and the chat),
// staff check it with the customer and paste each part into their WhatsApp Business app. Kept per order.
import { pickProvider, friendlyAiError } from "./providers.mjs";
import { orderSources } from "./cv.mjs";

const clip = (v, n) => String(v ?? "").replace(/\r/g, "").trim().slice(0, n);
const list = (v, n, f) => (Array.isArray(v) ? v : []).slice(0, n).map(f).filter(Boolean);

// WhatsApp Business's own categories (Business tools → Profile → Category).
export const WA_CATEGORIES = ["Automotive service", "Beauty, cosmetic & personal care", "Clothing and apparel", "Education", "Entertainment", "Event planning and service",
  "Finance and banking", "Food and grocery", "Public service", "Hotel and lodging", "Medical and health", "Non-profit", "Professional services", "Shopping and retail",
  "Travel and transportation", "Restaurant", "Other"];
// WhatsApp's limits, shown as counters in the kit.
export const WA_LIMITS = { about: 139, description: 512, greeting: 1000, away: 1000, shortcut: 25, reply: 1000, item_name: 60, item_desc: 300, label: 20 };

export function cleanKit(k = {}) {
  const c = k && typeof k === "object" ? k : {};
  const p = c.profile && typeof c.profile === "object" ? c.profile : {};
  return {
    profile: {
      name: clip(p.name, 75), category: WA_CATEGORIES.includes(p.category) ? p.category : clip(p.category, 60),
      about: clip(p.about, WA_LIMITS.about), description: clip(p.description, WA_LIMITS.description),
      hours: clip(p.hours, 160), address: clip(p.address, 200), email: clip(p.email, 120), website: clip(p.website, 160),
    },
    catalogue: list(c.catalogue, 30, (x) => x && clip(x.name, WA_LIMITS.item_name) ? { name: clip(x.name, WA_LIMITS.item_name), price: clip(x.price, 40), description: clip(x.description, WA_LIMITS.item_desc) } : null),
    greeting: clip(c.greeting, WA_LIMITS.greeting), away: clip(c.away, WA_LIMITS.away),
    quick: list(c.quick, 12, (x) => x && clip(x.message, WA_LIMITS.reply) ? { shortcut: clip(String(x.shortcut || "").replace(/^\/+/, "").replace(/\s+/g, ""), WA_LIMITS.shortcut).toLowerCase(), message: clip(x.message, WA_LIMITS.reply) } : null),
    labels: list(c.labels, 10, (x) => clip(x, WA_LIMITS.label) || null),
    link_text: clip(c.link_text, 200),
    done: c.done && typeof c.done === "object" ? Object.fromEntries(Object.entries(c.done).filter(([key, v]) => /^[a-z_]{2,20}$/.test(key) && v === true)) : {},
  };
}

const SYSTEM = `You write the texts for setting up a Nigerian small business's WhatsApp Business app.
Use ONLY facts from the order: never invent prices, addresses, years, awards, staff names or opening hours. Where a fact is missing, leave that field empty ("") rather than guess; for catalogue items with no price given, leave price "".
The BUSINESS name is the name of the company or shop (e.g. "Kassy Treats & More"), never the person who placed the order, unless the order says they trade under their own name.
Plain, warm, professional Nigerian English, no slang. Never name other companies.
Reply with JSON only:
{"profile":{"name":"business name","category":"one of: CATS","about":"under 139 characters: what they offer","description":"under 512 characters: what they do, who for, how to order","hours":"","address":"","email":"","website":""},
"catalogue":[{"name":"","price":"₦…","description":"one or two short lines"}],
"greeting":"welcome message for a first-time chat (2–4 short lines; may invite them to see the catalogue)",
"away":"message outside opening hours (say when they will reply)",
"quick":[{"shortcut":"price","message":"…"}],
"labels":["New customer","Paid","Delivered"],
"link_text":"the message a customer's chat starts with when they tap the link, e.g. Hello, I'd like to order"}
Write 6–8 quick replies for the questions this kind of business gets most (prices, location or delivery, payment, opening hours, how to order, thank you after payment). Where a reply needs a fact the order doesn't give (account number, delivery fee), write [square brackets] for the owner to fill in on the call.`;

/** { ok, kit } or { ok:false, error } */
export async function waKitDraft(r, budgetMs = 45000) {
  const provider = pickProvider();
  if (!provider) return { ok: false, error: "No AI is set up yet (Admin → Settings → Keys & connections)." };
  const { text } = await orderSources(r, 0).catch(() => ({ text: String(r.details || "") }));
  const ideas = r.chat_ideas && typeof r.chat_ideas === "object" ? Object.entries(r.chat_ideas).filter(([, v]) => typeof v === "string" && v.trim()).map(([k, v]) => `${k}: ${clip(v, 300)}`).join("\n") : "";
  const said = (Array.isArray(r.transcript) ? r.transcript : []).filter((m) => m && m.role === "user" && typeof m.content === "string").map((m) => clip(m.content, 300)).join("\n").slice(-2000);
  const prompt = `Person who ordered: ${clip(r.name, 80)}\nBusiness name on the order: ${clip(r.business, 120) || "(not given)"}\nService: ${clip(r.interest, 60)}\nEmail: ${clip(r.email, 100)}\n\nOrder details:\n${clip(text || r.details, 6000)}${ideas ? `\n\nFrom the chat:\n${ideas}` : ""}${said ? `\n\nWhat they typed in the chat:\n${said}` : ""}`;
  const model = provider.name === "anthropic" ? process.env.ANTHROPIC_DESIGN_MODEL || "claude-haiku-5-5" : undefined;
  try {
    const out = await provider.call(provider.start([{ role: "user", content: prompt }]), SYSTEM.replace("CATS", WA_CATEGORIES.join(", ")), [], budgetMs, { maxTokens: 3500, attemptMs: budgetMs - 1500, model });
    const t = String(out.text || ""); let kit;
    try { kit = JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)); } catch { return { ok: false, error: "The AI didn't return a usable kit. Please try again." }; }
    const clean = cleanKit(kit);
    if (!clean.profile.name) clean.profile.name = clip(r.business || r.chat_ideas?.business_name, 75);
    if (!clean.profile.email && r.email) clean.profile.email = clip(r.email, 120);
    return { ok: true, kit: clean, by: out.provider || provider.name };
  } catch (err) {
    console.error("wa kit failed", err.code, err.message);
    return { ok: false, error: friendlyAiError(err) };
  }
}
