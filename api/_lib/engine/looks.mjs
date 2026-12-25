// The style library: "looks" the design engine combines with layouts. Each look fixes what it may use (2–3 font
// pairings, a few palettes, margins, how big the headline and price are, its shapes, pattern and photo treatment),
// so variety comes from combining approved parts, never random invention.
// Looks have a status: Draft, Approved or Retired. Only Approved looks are used for customer designs once you have
// approved at least 3; until then Draft looks are used and every option says so. The owner edits everything in
// Admin → Settings → Design engine (saved in meta "engine_looks"; the built-in list below is only the starting point).
import { getMeta, setMeta } from "../store.mjs";
import { LAYOUT_FONTS } from "../layout-ai.mjs";

// Font pairings: [headline font, headline weight, body font, body weight, headline in capitals?]
const P = (head, hw, body, bw, upper = false) => ({ head, hw, body, bw, upper });
// Palettes: dark (main colour), accent, light (paper), ink (text on light). Text colours on each part are checked for contrast.
const C = (dark, accent, light, ink = "#1F2937") => ({ dark, accent, light, ink });

export const BUILTIN_LOOKS = [
  { key: "classic", name: "Classic & elegant", tags: ["boutique", "fashion", "event", "wedding", "general"], fonts: [P("Playfair Display", 700, "Inter", 500), P("Cormorant Garamond", 600, "Montserrat", 500), P("Lora", 700, "Inter", 400)],
    palettes: [C("#1F2A44", "#C9A24B", "#F7F3EA"), C("#3B2416", "#B08D57", "#FAF6EF"), C("#20302A", "#C8A86B", "#F5F4EE")], margin: 7, headline: 1, price: 1, shapes: ["line", "frame"], pattern: "none", photo: ["rounded", "rect"], dark: 0.4 },
  { key: "luxury", name: "Luxury (dark & gold)", tags: ["luxury", "perfume", "jewellery", "hotel", "lounge", "real estate", "premium", "fashion"], fonts: [P("Cinzel", 600, "Montserrat", 500, true), P("Playfair Display", 900, "Montserrat", 500)],
    palettes: [C("#111111", "#D4AF37", "#F5EFE0"), C("#0E1A2B", "#C9A24B", "#F4EFE3"), C("#1A0F14", "#D8B26E", "#F6EEE6")], margin: 8, headline: 0.95, price: 1, shapes: ["frame", "line", "circle"], pattern: "none", photo: ["rect", "circle"], dark: 0.85 },
  { key: "bold", name: "Bold & loud promo", tags: ["sale", "promo", "discount", "phone", "gadget", "market", "supermarket", "store"], fonts: [P("Bebas Neue", 400, "Oswald", 500, true), P("Montserrat", 900, "Inter", 600, true), P("Oswald", 700, "Inter", 500, true)],
    palettes: [C("#141414", "#FF5A1F", "#FFF4E8"), C("#B91C1C", "#FACC15", "#FFF7E0"), C("#1D4ED8", "#FDE047", "#EFF6FF")], margin: 5, headline: 1.2, price: 1.25, shapes: ["badge", "slant", "pill"], pattern: "stripes", photo: ["rect", "full"], dark: 0.6 },
  { key: "minimal", name: "Clean minimal", tags: ["clinic", "pharmacy", "consult", "law", "spa", "architect", "general"], fonts: [P("Montserrat", 800, "Inter", 400), P("Inter", 800, "Inter", 400)],
    palettes: [C("#111827", "#0EA5E9", "#FFFFFF"), C("#1F2937", "#10B981", "#FAFAFA"), C("#27272A", "#F97316", "#FFFFFF")], margin: 9, headline: 0.9, price: 0.9, shapes: ["line", "pill"], pattern: "none", photo: ["rect", "rounded"], dark: 0.15 },
  { key: "corporate", name: "Corporate", tags: ["company", "consult", "finance", "logistics", "school", "training", "conference", "tech"], fonts: [P("Montserrat", 800, "Inter", 500), P("Poppins", 700, "Inter", 400)],
    palettes: [C("#0B3C5D", "#3FC1C9", "#F3F7FA"), C("#13254F", "#E8B230", "#F4F6FA"), C("#1E3A2F", "#4ADE80", "#F2F7F4")], margin: 7, headline: 0.95, price: 0.95, shapes: ["bar", "line", "pill"], pattern: "none", photo: ["rect", "rounded"], dark: 0.5 },
  { key: "playful", name: "Playful & colourful", tags: ["kids", "party", "birthday", "toys", "ice cream", "school", "fun"], fonts: [P("Fredoka", 700, "Poppins", 500), P("Poppins", 800, "Poppins", 500)],
    palettes: [C("#3A0CA3", "#FFD60A", "#FFF9E6"), C("#FF6B6B", "#FFD23F", "#E3F6FF"), C("#06D6A0", "#EF476F", "#FFFBEA")], margin: 6, headline: 1.1, price: 1.1, shapes: ["circle", "pill", "badge"], pattern: "confetti", photo: ["circle", "rounded"], dark: 0.5 },
  { key: "xmas", name: "Festive: Christmas", tags: ["christmas", "xmas", "new year", "december"], fonts: [P("Playfair Display", 900, "Poppins", 500), P("Great Vibes", 400, "Montserrat", 500)],
    palettes: [C("#8B0000", "#FFD166", "#FFF7EB"), C("#0F4D2E", "#E9C46A", "#F4FAF6")], margin: 7, headline: 1, price: 1, shapes: ["badge", "frame", "circle"], pattern: "sparkle", photo: ["rounded", "circle"], dark: 0.75, occasion: "xmas" },
  { key: "sallah", name: "Festive: Sallah & Ramadan", tags: ["sallah", "eid", "ramadan", "iftar"], fonts: [P("Playfair Display", 700, "Montserrat", 500), P("Cinzel", 600, "Poppins", 500, true)],
    palettes: [C("#0B5D3B", "#E9C46A", "#F3FAF6"), C("#1B2A4A", "#D4AF37", "#F7F5EE")], margin: 8, headline: 1, price: 1, shapes: ["frame", "circle"], pattern: "sparkle", photo: ["rounded", "circle"], dark: 0.8, occasion: "sallah" },
  { key: "easter", name: "Festive: Easter", tags: ["easter", "resurrection"], fonts: [P("Playfair Display", 700, "Poppins", 500), P("Lora", 700, "Inter", 400)],
    palettes: [C("#5B3F8F", "#F7C948", "#FBF7FF"), C("#2F6B4F", "#F4A7B9", "#F6FBF8")], margin: 8, headline: 1, price: 1, shapes: ["circle", "line"], pattern: "dots", photo: ["rounded", "circle"], dark: 0.5, occasion: "easter" },
  { key: "naija", name: "Festive: Independence", tags: ["independence", "october 1", "naija", "nigeria"], fonts: [P("Montserrat", 900, "Inter", 500, true), P("Oswald", 700, "Inter", 500, true)],
    palettes: [C("#008751", "#FFFFFF", "#F2FAF6", "#0B3D2A"), C("#0B3D2A", "#7FD1A8", "#F2FAF6")], margin: 6, headline: 1.1, price: 1, shapes: ["bar", "slant"], pattern: "stripes", photo: ["rect"], dark: 0.7, occasion: "independence" },
  { key: "ankara", name: "Traditional Nigerian (ankara & aso-oke inspired)", tags: ["fashion", "tailor", "fabric", "ankara", "lace", "aso ebi", "owambe", "traditional", "wedding", "culture"], fonts: [P("DM Serif Display", 400, "Poppins", 500), P("Playfair Display", 900, "Poppins", 500)],
    palettes: [C("#1B4332", "#F4A300", "#FFF8E7"), C("#7A1F1F", "#F2C14E", "#FFF6E9"), C("#2B124C", "#E0B354", "#FBF5EC")], margin: 7, headline: 1, price: 1, shapes: ["circle", "badge", "frame"], pattern: "ankara", photo: ["circle", "rounded"], dark: 0.7 },
  { key: "fresh", name: "Fresh & natural", tags: ["juice", "zobo", "smoothie", "farm", "organic", "skin care", "health", "pharmacy", "food", "vegetables"], fonts: [P("Poppins", 800, "Poppins", 500), P("Lora", 700, "Poppins", 400)],
    palettes: [C("#2D6A4F", "#B7E4C7", "#F1FAF3"), C("#386641", "#F2E8CF", "#FBFAF5"), C("#0F766E", "#FDE68A", "#F0FDFA")], margin: 7, headline: 1, price: 1, shapes: ["circle", "pill"], pattern: "leaves", photo: ["rounded", "circle"], dark: 0.35 },
  { key: "tech", name: "Tech", tags: ["tech", "phone", "gadget", "laptop", "repair", "software", "computer", "solar", "electronics"], fonts: [P("Montserrat", 800, "Inter", 500), P("Oswald", 700, "Inter", 400, true)],
    palettes: [C("#0D0221", "#00D1FF", "#EEF6FF"), C("#0A1931", "#22D3EE", "#F0F9FF"), C("#111827", "#A3E635", "#F7FEE7")], margin: 6, headline: 1, price: 1.05, shapes: ["slant", "bar", "pill"], pattern: "dots", photo: ["rect", "rounded"], dark: 0.85 },
  { key: "bakery", name: "Warm food & bakery", tags: ["bakery", "cake", "pastry", "small chops", "restaurant", "food", "catering", "chinchin", "snacks", "kitchen"], fonts: [P("DM Serif Display", 400, "Poppins", 500), P("Great Vibes", 400, "Poppins", 600), P("Playfair Display", 900, "Poppins", 500)],
    palettes: [C("#6B3E26", "#F4A261", "#FBF5EC"), C("#4A2417", "#D9A85B", "#FFF8EF"), C("#9A2A0C", "#FDCB3C", "#FFF4E6")], margin: 7, headline: 1.05, price: 1.1, shapes: ["badge", "circle", "pill"], pattern: "dots", photo: ["rounded", "circle", "full"], dark: 0.55 },
  { key: "faith", name: "Faith & calm", tags: ["church", "ministry", "mosque", "crusade", "program", "service", "prayer", "fellowship"], fonts: [P("Playfair Display", 700, "Lora", 500), P("Cinzel", 600, "Lora", 500, true)],
    palettes: [C("#2F4A3A", "#9DBF9E", "#F6F7F2"), C("#1E2A5A", "#E6C46B", "#F5F4EF"), C("#4A1D3F", "#E7B36A", "#FBF4F2")], margin: 8, headline: 1, price: 0.9, shapes: ["line", "frame", "circle"], pattern: "rays", photo: ["rounded", "circle"], dark: 0.6 },
  { key: "beauty", name: "Beauty boutique", tags: ["salon", "hair", "wig", "nails", "lashes", "makeup", "beauty", "spa", "skin care"], fonts: [P("Cormorant Garamond", 600, "Poppins", 500), P("Great Vibes", 400, "Montserrat", 500), P("Playfair Display", 700, "Poppins", 400)],
    palettes: [C("#5B1E4F", "#C9A227", "#FCEAF1"), C("#8E1F4E", "#FFC2D1", "#FFF1F5"), C("#2B2B2B", "#E8B4B8", "#FFF6F6")], margin: 8, headline: 1, price: 1, shapes: ["circle", "frame", "line"], pattern: "none", photo: ["circle", "rounded"], dark: 0.5 },
  { key: "street", name: "Street & sporty", tags: ["gym", "fitness", "sport", "barber", "streetwear", "club", "music", "show", "concert"], fonts: [P("Bebas Neue", 400, "Inter", 600, true), P("Oswald", 700, "Inter", 500, true)],
    palettes: [C("#0A1931", "#00D1FF", "#EEF6FF"), C("#141414", "#B8E04A", "#F2F4F0"), C("#1E1B4B", "#F43F5E", "#FFF1F2")], margin: 5, headline: 1.2, price: 1.1, shapes: ["slant", "bar", "badge"], pattern: "stripes", photo: ["full", "rect"], dark: 0.9 },
];

export const PATTERNS = ["none", "dots", "stripes", "confetti", "sparkle", "ankara", "leaves", "rays"];
export const SHAPES = ["line", "frame", "badge", "slant", "pill", "circle", "bar"];
export const PHOTO_STYLES = ["rect", "rounded", "circle", "full"];
export const STATUSES = ["draft", "approved", "retired"];
export const DEFAULT_SETTINGS = { poolDefault: 6, poolMin: 4, poolMax: 12, moreCount: 6, sameBrandCount: 3, recentOrders: 20, minLayoutsWarn: 15, maxColours: 5, recommendCount: 3, aiCheckDaily: 40, aiCompare: 1, aiCompareDaily: 40, autoSend: 0, setsOf6: 1 };

const HEX = /^#[0-9a-f]{6}$/i;
const hex = (v, d) => (HEX.test(String(v || "").trim()) ? String(v).trim().toUpperCase() : d);
const clip = (v, n) => String(v ?? "").replace(/[\u0000-\u001f<>]/g, " ").trim().slice(0, n);
const numIn = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };

/** Checks one look (from the admin or the built-in list) and returns a safe copy, or throws a plain-words error. */
export function cleanLook(L = {}, { strict = true } = {}) {
  const key = clip(L.key, 40).toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-|-$/g, "");
  if (!key) throw new Error("A look needs a short key (letters and numbers).");
  const fonts = (Array.isArray(L.fonts) ? L.fonts : []).slice(0, 3).map((f) => {
    if (!LAYOUT_FONTS[f?.head] || !LAYOUT_FONTS[f?.body]) { if (strict) throw new Error(`${L.name || key}: fonts must be from our commercial-safe list (${Object.keys(LAYOUT_FONTS).join(", ")}).`); return null; }
    const w = (font, want) => LAYOUT_FONTS[font].w.reduce((a, b) => (Math.abs(b - want) < Math.abs(a - want) ? b : a), LAYOUT_FONTS[font].w[0]);
    return { head: f.head, hw: w(f.head, numIn(f.hw, 100, 900, 700)), body: f.body, bw: w(f.body, numIn(f.bw, 100, 900, 400)), upper: Boolean(f.upper) };
  }).filter(Boolean);
  if (fonts.length < 1) throw new Error(`${L.name || key}: give it at least one font pairing.`);
  const palettes = (Array.isArray(L.palettes) ? L.palettes : []).slice(0, 4).map((p) => ({ dark: hex(p?.dark, null), accent: hex(p?.accent, null), light: hex(p?.light, "#FFFFFF"), ink: hex(p?.ink, "#1F2937") })).filter((p) => p.dark && p.accent);
  if (!palettes.length) throw new Error(`${L.name || key}: give it at least one colour palette (main and accent colours).`);
  return {
    key, name: clip(L.name, 60) || key, tags: (Array.isArray(L.tags) ? L.tags : String(L.tags || "").split(",")).map((t) => clip(t, 30).toLowerCase()).filter(Boolean).slice(0, 20),
    fonts, palettes, margin: numIn(L.margin, 3, 14, 7), headline: numIn(L.headline, 0.7, 1.4, 1), price: numIn(L.price, 0.7, 1.5, 1),
    shapes: (Array.isArray(L.shapes) ? L.shapes : []).filter((s) => SHAPES.includes(s)).slice(0, 4), pattern: PATTERNS.includes(L.pattern) ? L.pattern : "none",
    photo: ((Array.isArray(L.photo) ? L.photo : []).filter((s) => PHOTO_STYLES.includes(s)).slice(0, 4)).concat([]).filter((x, i, a) => a.indexOf(x) === i),
    dark: numIn(L.dark, 0, 1, 0.5), occasion: clip(L.occasion, 20), status: STATUSES.includes(L.status) ? L.status : "draft", builtin: Boolean(L.builtin),
    from: L.from ? clip(L.from, 80) : "", // e.g. "inspiration #12" (the style notes it was made from)
  };
}

/** All looks with their status: the built-in ones (with any edits you made) plus your own. */
export async function getLooks() {
  let saved = {};
  try { saved = JSON.parse((await getMeta(["engine_looks"])).engine_looks || "{}") || {}; } catch { saved = {}; }
  const list = [];
  for (const b of BUILTIN_LOOKS) {
    const edit = saved[b.key];
    try { list.push(cleanLook({ ...b, ...(edit || {}), key: b.key, builtin: true }, { strict: false })); } catch { list.push(cleanLook({ ...b, builtin: true }, { strict: false })); }
  }
  for (const [k, v] of Object.entries(saved)) if (!BUILTIN_LOOKS.some((b) => b.key === k) && v && !v.deleted) { try { list.push(cleanLook({ ...v, key: k })); } catch { /* skip a broken one */ } }
  return list;
}
export async function saveLook(input) {
  const look = cleanLook(input);
  let saved = {};
  try { saved = JSON.parse((await getMeta(["engine_looks"])).engine_looks || "{}") || {}; } catch { saved = {}; }
  const { builtin, ...rest } = look;
  saved[look.key] = rest;
  await setMeta("engine_looks", JSON.stringify(saved));
  return getLooks();
}
export async function setLookStatus(key, status) {
  if (!STATUSES.includes(status)) throw new Error("Status must be draft, approved or retired.");
  const looks = await getLooks();
  const L = looks.find((x) => x.key === key);
  if (!L) throw new Error("That look wasn't found.");
  return saveLook({ ...L, status });
}
/** The looks the engine may use: Approved ones once you have 3 or more, otherwise Approved + Draft (marked). */
export async function usableLooks() {
  const all = (await getLooks()).filter((L) => L.status !== "retired");
  const approved = all.filter((L) => L.status === "approved");
  return approved.length >= 3 ? { looks: approved, draftsUsed: false } : { looks: all, draftsUsed: true };
}

export async function engineSettings() {
  let s = {};
  try { s = JSON.parse((await getMeta(["engine_settings"])).engine_settings || "{}") || {}; } catch { s = {}; }
  const out = { ...DEFAULT_SETTINGS };
  for (const k of Object.keys(DEFAULT_SETTINGS)) if (Number.isFinite(Number(s[k]))) out[k] = Number(s[k]);
  // Sets of 6 (Dec 2026): settings saved before then still had the old default of 8, which becomes 6.
  if (!s.setsOf6) { if (out.poolDefault === 8) out.poolDefault = 6; if (out.moreCount === 8) out.moreCount = 6; out.setsOf6 = 1; }
  out.poolMin = numIn(out.poolMin, 1, 12, 4); out.poolMax = numIn(out.poolMax, out.poolMin, 12, 12); out.poolDefault = numIn(out.poolDefault, out.poolMin, out.poolMax, 6);
  out.moreCount = numIn(out.moreCount, 1, 12, 6); out.sameBrandCount = numIn(out.sameBrandCount, 1, 6, 3); out.recentOrders = numIn(out.recentOrders, 0, 200, 20); out.minLayoutsWarn = numIn(out.minLayoutsWarn, 1, 100, 15); out.maxColours = numIn(out.maxColours, 3, 8, 5); out.recommendCount = numIn(out.recommendCount, 0, 6, 3); out.aiCheckDaily = numIn(out.aiCheckDaily, 0, 500, 40); out.aiCompare = out.aiCompare ? 1 : 0; out.aiCompareDaily = numIn(out.aiCompareDaily, 0, 500, 40); out.autoSend = out.autoSend ? 1 : 0;
  return out;
}
export async function saveEngineSettings(input = {}) {
  const cur = await engineSettings();
  for (const k of Object.keys(DEFAULT_SETTINGS)) if (k in input && Number.isFinite(Number(input[k]))) cur[k] = Number(input[k]);
  await setMeta("engine_settings", JSON.stringify(cur));
  return engineSettings();
}
