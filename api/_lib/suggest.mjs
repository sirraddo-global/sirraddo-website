// ✨ Suggestions for form fields a customer may not have an answer for yet (a slogan, colours, opening hours…).
// The AI reads THEIR business (name, what they do, services, area) and suggests only what fits that kind of
// business: a bakery gets bakery slogans, a law firm gets law-firm slogans. Never facts we can't know.
import { chatProviders, CHAT_MODELS, friendlyAiError, ensureAiBackup } from "./providers.mjs";

const clip = (v, n) => String(v || "").replace(/\s+/g, " ").trim().slice(0, n);

// key → what to write. mode: "set" replaces the box, "add" adds to it, "row" adds a service row.
export const SUGGEST = {
  tagline: { mode: "set", need: "name", ask: "4 short slogans (3–8 words each) for this exact kind of business, each from a different angle (quality, convenience or speed, trust, what makes customers happy). Specific to what they sell, never generic lines that would fit any business." },
  description: { mode: "set", need: "about", ask: "3 versions (2–4 sentences each, first person plural \"we\") of what the business does and who it serves, for the website's About section. Use ONLY facts in the details (what they sell, services, area). Never invent years, awards, staff numbers, certificates or prices." },
  colours: { mode: "set", need: "name", ask: "4 brand colour pairs that suit this kind of business and feel trustworthy in Nigeria. Each value written like \"navy and gold\" and with two hex codes in \"hex\".", hex: true },
  hours: { mode: "set", need: "name", ask: "3 typical opening-hours options for this kind of business in Nigeria, written like \"Mon–Sat 8am–6pm\" or \"Mon–Fri 9am–5pm, Sat 10am–2pm\"." },
  domain_ideas: { mode: "add", need: "name", ask: "4 domain names ending in .com.ng made from the business name (short, easy to spell, lowercase letters, numbers or dashes only, under 25 characters before .com.ng; one may add the city or what they sell)." },
  domain_ideas_any: { mode: "add", need: "name", ask: "4 domain names made from the business name: three ending in .com.ng and one ending in .com (short, easy to spell, lowercase letters, numbers or dashes only, under 25 characters before the ending)." },
  email_names: { mode: "set", need: "name", ask: "4 business email names (the part before @, ending with @) that suit this business, e.g. info@, orders@, bookings@, hello@ or a short name like adasalon@." },
  email_names_5: { mode: "add", need: "name", ask: "5 business email names (the part before @, ending with @) that suit this business's work, e.g. info@, orders@, bookings@, admissions@, accounts@." },
  gbp_category: { mode: "set", need: "name", ask: "3 Google Business Profile categories (the real category names Google uses, e.g. \"Bakery\", \"Hair salon\", \"Law firm\") that match this business, best first." },
  gbp_area: { mode: "set", need: "place", ask: "3 ways to write the areas this business serves, based ONLY on the city or address given (e.g. \"Ibadan\", \"Ibadan and Oyo State\", \"Bodija, UI and Agodi, Ibadan\")." },
  blog_topics: { mode: "add", need: "name", ask: "5 blog post topics their customers would actually search for, specific to what this business sells (helpful, not salesy), one short title each." },
  wa_about: { mode: "set", need: "name", ask: "3 short WhatsApp Business \"About\" lines (at most 50 characters each, WhatsApp's limit) saying what this business offers. Only what the details say; no prices or claims." },
  wa_desc: { mode: "set", need: "name", ask: "3 WhatsApp Business profile descriptions (2–4 sentences, under 500 characters each, \"we\"): what the business does, who it serves and how to order on WhatsApp. Only what the details say; no prices, years or claims." },
  wa_greeting: { mode: "set", need: "name", ask: "3 WhatsApp Business greeting messages for a customer's first chat (2–4 short lines each, under 400 characters, warm and professional, may invite them to see the catalogue or say what they need)." },
  wa_away: { mode: "set", need: "name", ask: "3 WhatsApp Business away messages for outside opening hours (1–3 short lines each, under 300 characters): thank them, say they'll get a reply when the business opens, invite them to leave their question." },
  post_ideas: { mode: "add", need: "name", ask: "5 social media post ideas for this exact business (one short line each, e.g. \"Behind the scenes: how we bake a 3-tier cake\"). Helpful and varied; no made-up offers, prices or dates." },
  services: { mode: "row", need: "name", ask: "6 services or products this kind of business commonly offers, each with a short description (max 12 words). Only typical offerings for this exact business; no prices." },
};

// What the customer has told us so far, as a short block for the AI.
export function contextFrom(a = {}) {
  const s = Array.isArray(a.services) ? a.services.map((x) => clip(x?.name, 40)).filter(Boolean).slice(0, 12) : [];
  const p = Array.isArray(a.products) ? a.products.map((x) => clip(x?.name, 40)).filter(Boolean).slice(0, 12) : [];
  const parts = [
    ["Business name", clip(a.business_name || a.business, 80)],
    ["Type of business", clip(a.gbp_category || a.kind, 60)],
    ["What they do, in their words", clip(a.description || a.sell, 500)],
    ["Services", s.join(", ")], ["Products", p.join(", ")],
    ["Area or address", clip(a.gbp_area || a.address, 160)],
    ["Other details they gave", clip(a.notes, 600)],
    ["This is for their order of", clip(a.for, 60)],
    ["Slogan they have", clip(a.tagline, 100)],
    ["Style they like", clip(a.style, 40)],
  ].filter((x) => x[1]);
  return parts.map((x) => `${x[0]}: ${x[1]}`).join("\n");
}

function enough(spec, a) {
  if (spec.need === "place") return clip(a.gbp_area || a.address || a.notes, 160) ? "" : "Add your business address (or the city you work in) first, then tap again.";
  if (!clip(a.business_name || a.business, 80)) return "Type your business name first, then tap again.";
  if (spec.need === "about" && !(clip(a.description || a.sell, 500) || (Array.isArray(a.services) && a.services.some((x) => clip(x?.name, 40))))) return "Write a few words about what you do (or add your services), then tap again. We'll turn them into polished versions.";
  if (!clip(a.description || a.sell || a.notes, 500) && !clip(a.gbp_category || a.kind, 60) && !(Array.isArray(a.services) && a.services.some((x) => clip(x?.name, 40)))) {
    // The name alone often says the trade ("Kassy Treats & More"); otherwise ask for one line about the business.
    if (!/(bak|cake|treat|food|kitchen|salon|hair|beauty|church|ministr|school|academ|college|clinic|pharm|hospital|hotel|suites|law|legal|chambers|propert|homes|estate|realt|fuel|gas|oil|energy|fashion|stitch|tailor|wear|boutique|phone|gadget|electron|event|dj|photo|print|logist|travel|auto|motor|farm|agro|spa|gym|fitness|consult|tech|cafe|restaurant|bar|lounge|store|shop|mart|supermarket)/i.test(String(a.business_name || a.business)))
      return "Tell us what your business does first (one line in \"What do you do\"), then tap again, so the ideas fit your business.";
  }
  return "";
}

/** { ok, options: [{ value, note?, hex? } | { name, details }] } or { ok:false, error } */
export async function suggestFor(field, answers = {}, budgetMs = 20000) {
  const spec = SUGGEST[field];
  if (!spec) return { ok: false, error: "No suggestions for that box." };
  const why = enough(spec, answers); if (why) return { ok: false, error: why };
  await ensureAiBackup().catch(() => {});
  const providers = chatProviders();
  if (!providers.length) return { ok: false, error: "Suggestions aren't switched on yet. Please type your own for now." };
  const current = clip(answers[field], 200);
  const shape = spec.mode === "row" ? '{"options":[{"name":"…","details":"…"}, …]}' : spec.hex ? '{"options":[{"value":"…","hex":["#RRGGBB","#RRGGBB"]}, …]}' : '{"options":[{"value":"…"}, …]}';
  const prompt = `FORM SUGGESTIONS FOR ONE NIGERIAN BUSINESS
${contextFrom(answers)}
${current ? `What they typed in this box so far: "${current}" (keep its idea if it's a good start).\n` : ""}
Write ${spec.ask}
First work out exactly what kind of business this is from the details, and make every suggestion fit THAT business only. Plain, professional Nigerian English; no slang; no other companies' names or slogans; never invent facts (years, awards, prices, places, numbers) that aren't in the details.
Reply with JSON only: ${shape}`;
  let lastErr = null;
  for (const provider of providers) {
    try {
      const opts = { maxTokens: 700, models: provider.name === "gemini" ? CHAT_MODELS.gemini : undefined, model: provider.name === "anthropic" ? CHAT_MODELS.anthropic : undefined };
      const out = await provider.call(provider.start([{ role: "user", content: prompt }]), "You help small Nigerian businesses fill in forms with short, fitting, honest suggestions. Reply with JSON only.", [], budgetMs, opts);
      const t = String(out.text || ""); let list = [];
      try { list = JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)).options || []; } catch { list = []; }
      const options = cleanOptions(field, spec, list);
      if (options.length) return { ok: true, mode: spec.mode, options };
    } catch (err) { lastErr = err; console.error("suggest failed", provider.name, field, err.code, err.message); }
  }
  return { ok: false, error: lastErr ? friendlyAiError(lastErr) : "No suggestions came back. Please try again." };
}

export function cleanOptions(field, spec, list) {
  const seen = new Set(), out = [];
  for (const x of Array.isArray(list) ? list : []) {
    if (spec.mode === "row") {
      const name = clip(x?.name, 60), details = clip(x?.details, 120);
      if (!name || seen.has(name.toLowerCase())) continue; seen.add(name.toLowerCase()); out.push({ name, details });
      continue;
    }
    let value = clip(typeof x === "string" ? x : x?.value, field === "description" ? 700 : field === "wa_about" ? 50 : field === "wa_desc" ? 512 : field === "wa_greeting" ? 500 : field === "wa_away" ? 400 : 120).replace(/^["“]|["”]$/g, "");
    if (/^domain_ideas/.test(field)) { value = value.toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, ""); if (!/^[a-z0-9-]{2,30}\.(com\.ng|com)$/.test(value)) continue; }
    if (/^email_names/.test(field)) { value = value.toLowerCase().replace(/@.*$/, "").replace(/[^a-z0-9._-]/g, ""); if (!value) continue; value += "@"; }
    if (!value || seen.has(value.toLowerCase())) continue; seen.add(value.toLowerCase());
    const o = { value };
    if (spec.hex && Array.isArray(x?.hex)) o.hex = x.hex.filter((hx) => /^#[0-9a-f]{6}$/i.test(String(hx))).slice(0, 2);
    out.push(o);
  }
  return out.slice(0, spec.mode === "row" ? 6 : ["blog_topics", "email_names_5", "post_ideas"].includes(field) ? 5 : 4);
}
