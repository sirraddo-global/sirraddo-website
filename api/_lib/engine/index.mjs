import * as CT from "./content.mjs";
// 🧩 The design engine: from a customer's brief it builds a POOL of new, different, editable designs by combining
// independent parts — a layout structure, a look (fonts, palette, margins, scale, pattern) and an image treatment —
// instead of filling one fixed template. No AI is needed (free, instant, works when the AI is down).
// Rules: no two designs in a pool share a layout; colours and typography vary too (unless the customer has their
// own brand colours/logo, which then stay the same across their designs while the layouts change); and the
// variety guard avoids layout + look pairs given to the last customers in the same business type.
import { createHash } from "node:crypto";
import { q, ensureSchema } from "../store.mjs";
import { EDITOR_SIZES } from "../editor.mjs";
import { layoutToEditor } from "../layout-ai.mjs";
import { readContent } from "./content.mjs";
import { STRUCTURES, compose, toPercent, orientOf, contrastOf, mix, MAX_PHOTOS } from "./compose.mjs";
import { LOGO_STRUCTURES, MARKS, composeLogo } from "./logos.mjs";
import { usableLooks, engineSettings, getLooks } from "./looks.mjs";
import { floors } from "./text.mjs";
import { checkDesign, partsFromEditor, minSizes } from "./checks.mjs";
import { licensedFonts } from "./rights.mjs";
import { cleanLook } from "./looks.mjs";

export const CATEGORIES = {
  flyer: { label: "Flyer", sizes: ["a4", "a5", "post", "square"], kind: "flyer" },
  post: { label: "Social post", sizes: ["post", "square"], kind: "post" },
  status: { label: "WhatsApp status", sizes: ["story"], kind: "status" },
  menu: { label: "Menu / price list", sizes: ["a4", "post", "story"], kind: "menu" },
  card: { label: "Business card", sizes: ["card"], kind: "card" },
  logo: { label: "Logo", sizes: ["logo"], kind: "logo" },
  letterhead: { label: "Letterhead", sizes: ["a4"], kind: "letterhead" },
  banner: { label: "Banner", sizes: ["banner"], kind: "banner" },
  invitation: { label: "Invitation", sizes: ["a5", "post", "story", "square"], kind: "invitation" },
  label: { label: "Label / sticker", sizes: ["label"], kind: "label" },
  certificate: { label: "Certificate", sizes: ["a4l"], kind: "certificate" },
};
/** The categories a size can be used for (the editor asks after the size is picked). */
export const categoriesFor = (size) => Object.entries(CATEGORIES).filter(([, c]) => c.sizes.includes(size)).map(([k, c]) => ({ key: k, label: c.label }));

const COLOUR_WORDS = { red: "#B91C1C", maroon: "#7F1D1D", wine: "#5B1A2A", orange: "#C2410C", yellow: "#FACC15", gold: "#D4AF37", green: "#15803D", "dark green": "#14532D", lime: "#84CC16", teal: "#0F766E", blue: "#1D4ED8", "sky blue": "#0EA5E9", navy: "#13254F", purple: "#6D28D9", violet: "#7C3AED", pink: "#DB2777", rose: "#E11D48", black: "#111111", brown: "#7C4A21", cream: "#F7EFDC", white: "#FFFFFF", grey: "#4B5563", gray: "#4B5563", silver: "#9CA3AF", peach: "#F4A261", "baby pink": "#F9A8D4" };
const lumOf = (h) => { const v = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
/** The customer's own colours (words or hex) → a palette, or null. */
/** The opposite hue of a colour, rich and mid-light (a pop colour that stands out on dark and light). */
export function complementOf(hex) {
  const n = parseInt(String(hex).slice(1), 16), r = (n >> 16 & 255) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b); let h = 0;
  if (mx !== mn) { const d = mx - mn; h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; }
  h = (h + 150 + 360) % 360; const s = 0.72, l = 0.5, c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
  const [R, G, B] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return "#" + [R, G, B].map((v) => Math.round((v + m) * 255).toString(16).padStart(2, "0")).join("").toUpperCase();
}
export function brandPalette(text) {
  const t = String(text || "").toLowerCase();
  const found = [];
  for (const m of t.matchAll(/#[0-9a-f]{6}\b/g)) found.push(m[0].toUpperCase());
  for (const w of Object.keys(COLOUR_WORDS).sort((a, b) => b.length - a.length)) { const re = new RegExp(`\\b${w}\\b`); if (re.test(t)) { found.push(COLOUR_WORDS[w]); } }
  const cols = [...new Set(found)].filter((c) => c !== "#FFFFFF");
  if (!cols.length) return null;
  const darks = cols.filter((c) => lumOf(c) < 0.25), lights = cols.filter((c) => lumOf(c) >= 0.25);
  const dark = darks[0] || mix(cols[0], "#000000", 0.55);
  const accent = cols.find((c) => c !== dark && contrastOf(c, dark) >= 2) || lights[0] || "#D4AF37";
  // A third colour they named (e.g. "purple, gold and red") becomes the pop colour for the offer and decoration.
  const pop = cols.find((c) => c !== dark && c !== accent);
  return { dark, accent, light: mix(dark, "#FFFFFF", 0.94), ink: "#1F2937", brand: true, ...(pop ? { pop } : {}) };
}

const OCCASIONS = { xmas: /christmas|xmas|new year/i, sallah: /sallah|eid|ramadan|iftar/i, easter: /easter/i, independence: /independence|october\s*1/i };
export const occasionOf = (text) => Object.keys(OCCASIONS).find((k) => OCCASIONS[k].test(String(text || ""))) || "";
/** A short business type for the variety guard ("bakery", "salon"…), from the words. */
export function businessTypeOf(text) {
  const t = String(text || "").toLowerCase();
  const types = ["bakery", "cake", "restaurant", "food", "salon", "hair", "fashion", "boutique", "church", "school", "pharmacy", "clinic", "hospital", "phone", "gadget", "real estate", "property", "hotel", "event", "wedding", "filling station", "gas", "laundry", "gym", "spa", "supermarket", "logistics", "printing", "photography", "tailor", "barber", "juice", "catering"];
  return types.find((w) => t.includes(w)) || "general";
}
function lookScore(L, text, occ) {
  let s = 0;
  // Whole words only: "spaghetti" is not "spa", "Money Bouquet" is not a boutique.
  for (const tag of L.tags) if (tag !== "general" && new RegExp(`(^|[^a-z])${tag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}s?([^a-z]|$)`).test(text)) s += tag.length > 5 ? 2 : 1;
  if (occ && L.occasion === occ) s += 10;
  if (!occ && L.occasion) s -= 6; // festive looks only for festive briefs (unless the words ask for them)
  if (occ && L.occasion && L.occasion !== occ) s -= 20; // and never another festival's look (no Easter look on a Christmas promo)
  return s;
}
const hash = (s) => parseInt(createHash("sha1").update(s).digest("hex").slice(0, 8), 16) || 1;

let ready = null;
async function schema() {
  await ensureSchema();
  ready ||= q(`CREATE TABLE IF NOT EXISTS engine_log (id SERIAL PRIMARY KEY, request_id INTEGER, business_type TEXT NOT NULL DEFAULT 'general', category TEXT NOT NULL,
    structure TEXT NOT NULL, look TEXT NOT NULL, palette TEXT NOT NULL DEFAULT '', by_name TEXT NOT NULL DEFAULT '', at TIMESTAMPTZ NOT NULL DEFAULT now())`, [])
    .then(() => q(`CREATE INDEX IF NOT EXISTS engine_log_type ON engine_log (business_type, at DESC)`, [])).catch((e) => { ready = null; throw e; });
  return ready;
}
/** Layout + look pairs the last N customers in this business type received (picked options). */
export async function recentPairs(type, n) {
  if (!n) return new Map();
  await schema();
  const rows = await q(`SELECT structure, look FROM engine_log WHERE business_type = $1 ORDER BY at DESC LIMIT $2`, [type, n]);
  const m = new Map(); for (const r of rows) { const k = r.structure + "|" + r.look; m.set(k, (m.get(k) || 0) + 1); m.set(r.structure, (m.get(r.structure) || 0) + 1); }
  return m;
}
/** Records the option you opened (or sent) so the variety guard and the variety report know about it. */
export async function logPick({ requestId = null, type = "general", category, structure, look, palette = "", by = "" }) {
  await schema();
  await q(`INSERT INTO engine_log (request_id, business_type, category, structure, look, palette, by_name) VALUES ($1,$2,$3,$4,$5,$6,$7)`, [requestId, String(type).slice(0, 40), String(category).slice(0, 20), String(structure).slice(0, 60), String(look).slice(0, 40), String(palette).slice(0, 40), String(by).slice(0, 60)]);
}

/** The structures a category can use at a size. */
export function structuresFor(category, size) {
  const cat = CATEGORIES[category], z = EDITOR_SIZES[size];
  if (!cat || !z) return [];
  if (cat.kind === "logo") return LOGO_STRUCTURES;
  const ori = orientOf(z.w, z.h);
  return STRUCTURES.filter((s) => s.kinds.includes(cat.kind) && s.orient.includes(ori));
}

/**
 * Builds a pool of designs.
 * brief: { words, business, tagline, what, occasion, colours, style, contact, handles }
 * opts: { category, size, count, photos[], logo, exclude[] (structure ids already shown), brand ({ look, palette, fonts }), requestId, attempt }
 */
export async function buildPool(brief = {}, opts = {}) {
  const set = await engineSettings();
  const category = CATEGORIES[opts.category] ? opts.category : "flyer";
  const cat = CATEGORIES[category];
  const size = cat.sizes.includes(opts.size) ? opts.size : cat.sizes[0];
  const z = EDITOR_SIZES[size];
  const count = Math.round(Math.min(set.poolMax, Math.max(set.poolMin, Number(opts.count) || set.poolDefault)));
  const content = readContent(brief);
  if (!content.headline && !content.business) throw Object.assign(new Error("Type the words for the design (or at least the business name) first."), { status: 400 });
  const text = [brief.what, brief.business, brief.words, brief.style, brief.occasion].join(" ").toLowerCase();
  const occ = occasionOf(text), type = businessTypeOf(text);
  // 🎯 What the flyer is for: a promo or food flyer is fully designed, a notice breathes. ✨ Fix everything can push
  // further: opts.fix = { photo, fill, airy, avoid: [layouts that had problems] }.
  const PU = await import("./purpose.mjs");
  const purpose = PU.purposeOf(brief), P = PU.PURPOSES[purpose];
  const fix = opts.fix && typeof opts.fix === "object" ? opts.fix : {};
  const FULL = new Set(["photo-full", "photo-full-center", "photo-full-top", "photo-split-slant", "photo-top", "type-poster", "type-stripe", "photo-band", "type-bottom-heavy", "type-corners"]);
  const AIRY = new Set(["type-center", "type-right", "type-sidebar", "photo-inset", "photo-left", "photo-right", "photo-top-center", "type-card"]);
  const avoid = new Set(Array.isArray(fix.avoid) ? fix.avoid.map(String) : []);
  // 🎨 How many colours: 2 (duo), 3 with a pop colour for the offer (trio), or festive/playful (multi).
  const scheme = PU.colourScheme(brief, purpose), advice = PU.colourAdvice(brief);
  const withPop = (pal) => {
    if (scheme === "duo") { const { pop, ...rest } = pal; return rest; }
    if (pal.pop) return pal;
    // A pop colour that goes with this palette: the suggested one for this kind of business if it suits, else the
    // accent's opposite on the colour wheel, made rich enough to stand out on both the dark and the light colour.
    const cand = advice.palette && advice.palette.pop && contrastOf(advice.palette.pop, pal.accent) >= 1.5 ? advice.palette.pop : complementOf(pal.accent);
    return { ...pal, pop: cand };
  };
  let { looks: usable, draftsUsed } = await usableLooks();
  // The rights record: a font pairing with a font that has no licence on record is never used.
  const okFonts = licensedFonts();
  usable = usable.map((L) => ({ ...L, fonts: L.fonts.filter((f) => okFonts.has(f.head) && okFonts.has(f.body)) })).filter((L) => L.fonts.length);
  // The customer's reference design: a look made from its style NOTES only (never the picture), used for every option.
  let refLook = null;
  if (opts.testLook) { const tl = (await getLooks()).find((L) => L.key === opts.testLook); if (tl) { refLook = { ...tl, fonts: tl.fonts.filter((f) => okFonts.has(f.head) && okFonts.has(f.body)) }; if (!refLook.fonts.length) refLook = null; } }
  if (opts.styleNotes && !refLook) { const { lookFromNotes } = await import("./inspiration.mjs"); try { refLook = cleanLook({ ...lookFromNotes(opts.styleNotes, { key: "their-reference", name: "Their reference (style only)" }), status: "draft" }); refLook.fonts = refLook.fonts.filter((f) => okFonts.has(f.head) && okFonts.has(f.body)); if (!refLook.fonts.length) refLook = null; } catch { refLook = null; } }
  if (!usable.length) throw Object.assign(new Error("No looks are available: approve some in Admin → Settings → Design engine."), { status: 409 });
  // Photos: every one the customer sent (up to 12), main ones first; logos, screenshots and documents left out when labelled.
  let photos = [...new Set((opts.photos || []).filter(Boolean))], labels = opts.labels || {};
  if (!opts.labels && photos.length) { try { const P = await import("../pictures.mjs"); const L = await P.labelsFor(photos); labels = Object.fromEntries(Object.entries(L || {}).map(([k, v]) => [k, v && v.label])); photos = photos.filter((u) => !P.NOT_MAIN.has(labels[u])); } catch { /* not labelled yet */ } }
  photos = photos.slice(0, MAX_PHOTOS);
  const logo = opts.logo || null;
  const brandPal = brandPalette(brief.colours);
  const seed0 = hash(JSON.stringify([text, category, size, opts.attempt || 0, (opts.exclude || []).length]));
  let seed = seed0; const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  // Layouts: distinct, not already shown, suited to the content, least used by recent customers of this type.
  const recent = await recentPairs(type, set.recentOrders).catch(() => new Map());
  const exclude = new Set([...(opts.exclude || []), ...avoid]);
  const posterKind = ["flyer", "post", "status", "invitation", "banner", "menu"].includes(cat.kind);
  // Several photos: shown side by side, never one washed out under a colour panel (full-photo layouts are left out).
  const fullOut = posterKind && photos.length >= 2 && structuresFor(category, size).filter((s) => s.photo !== "full" && !exclude.has(s.id)).length >= 8;
  const structs = structuresFor(category, size).filter((s) => !exclude.has(s.id) && !(fullOut && s.photo === "full")).map((s) => {
    let score = rand() * 2;
    if (posterKind) {
      const isPhoto = s.photo && s.photo !== "none" && !String(s.photo).startsWith("logo");
      if (P.density === "full") score += FULL.has(s.id) ? 1.2 : AIRY.has(s.id) ? -0.6 : 0;
      if (P.density === "airy") score += AIRY.has(s.id) ? 1.2 : FULL.has(s.id) ? -0.8 : 0;
      if (P.photo && isPhoto && photos.length) score += 0.8;
      if (fix.fill) score += FULL.has(s.id) ? 3 : AIRY.has(s.id) ? -2 : 0;
      if (fix.airy) score += AIRY.has(s.id) ? 3 : FULL.has(s.id) ? -2 : 0;
      if (fix.photo && photos.length) score += isPhoto ? 3 : -2;
    }
    if (s.photo && s.photo !== "none" && !String(s.photo).startsWith("logo")) score += photos.length ? 1.5 : -3; // photo layouts need a photo
    if (content.items.length > 6 && ["circle", "band", "full"].includes(s.photo)) score -= 2;

    if (cat.kind === "logo" && MARKS[s.mark]?.tags.some((t) => text.includes(t))) score += 3;
    // 🧭 The kinds of logo the advice recommends for this business come first.
    if (cat.kind === "logo" && Array.isArray(opts.prefer) && opts.prefer.includes(s.approach)) score += 2 - opts.prefer.indexOf(s.approach) * 0.4;
    score -= (recent.get(s.id) || 0) * 1.2;
    return { s, score };
  }).sort((a, b) => b.score - a.score).map((x) => x.s);
  // 🧭 Logos, spread: every kind of logo gets its turn (letters, symbol, badge, name, Nigerian style), best first in
  // each, so the set always has a few of every kind to compare and the best of each can go to the customer.
  if (cat.kind === "logo" && opts.spread) {
    const groups = {}; for (const s0 of structs) (groups[s0.approach || "letters"] = groups[s0.approach || "letters"] || []).push(s0);
    const order = [...new Set([...(Array.isArray(opts.prefer) ? opts.prefer : []), "letters", "symbol", "naija", "emblem", "word"])].filter((k) => groups[k]);
    const spread = []; for (let r = 0; spread.length < structs.length; r++) { let any = false; for (const k of order) if (groups[k][r]) { spread.push(groups[k][r]); any = true; } if (!any) break; }
    structs.splice(0, structs.length, ...spread);
  }
  // Looks: the ones that suit the business/occasion first; every look gets a turn before one repeats.
  const ranked = usable.map((L) => ({ L, sc: lookScore(L, text, occ) + rand() + (fix.decor && L.pattern && L.pattern !== "none" ? 4 : 0) + (scheme === "multi" && L.pattern && L.pattern !== "none" ? 1 : 0) })).sort((a, b) => b.sc - a.sc).map((x) => x.L);
  // ⭐ "Best from the whole library": every layout with two looks (every suitable look gets a turn), all scored, and
  // only the best `count` shown. Otherwise: the looks that suit the brief best, one set of `count`.
  const whole = Boolean(opts.whole);
  // Looks made for another trade (a fabric look on a food flyer) are left out when at least 3 looks suit this one.
  const fitting = ranked.filter((L) => lookScore(L, text, occ) > 0 || (L.tags || []).includes("general"));
  const pool = fitting.length >= 3 ? fitting : ranked;
  const top = whole ? pool.filter((L) => lookScore(L, text, occ) > -10) : pool.slice(0, Math.max(3, Math.min(pool.length, Math.ceil(count * 0.75))));
  const target = whole ? Math.min(48, structs.length * 2) : count, loop = whole ? structs.concat(structs) : structs;
  const out = [], backup = [];
  let tried = 0;
  // Up to 3 rounds of replacements: then we show what passed and say so.
  for (let i = 0; i < loop.length && out.length < target && tried < target * 4; i++) {
    const st = loop[i];
    const brandLook = refLook || (opts.brand?.look ? usable.find((L) => L.key === opts.brand.look) || null : null);
    let L = brandLook || top[(out.length + (whole && i >= structs.length ? Math.ceil(top.length / 2) : 0)) % top.length];
    // The variety guard: if recent customers in this business type got this layout with this look, try another look.
    if (!brandLook && (recent.get(st.id + "|" + L.key) || 0) > 0) L = top.find((x) => !(recent.get(st.id + "|" + x.key))) || L;
    let palIdx = opts.brand?.palette != null && Number.isFinite(Number(opts.brand.palette)) ? Number(opts.brand.palette) % L.palettes.length : (out.length + Math.floor(rand() * 3)) % L.palettes.length;
    // A look used twice in one set gets different colours the second time, so the 6 designs are 6 different styles.
    if (!(opts.brand?.palette != null)) { const used = new Set(out.filter((c) => c.look === L.key).map((c) => String(c.palette))); for (let k = 0; k < L.palettes.length && used.has(String(palIdx)); k++) palIdx = (palIdx + 1) % L.palettes.length; }
    let palTag = brandPal ? "brand" : String(palIdx);
    let pal = posterKind ? withPop(brandPal || L.palettes[palIdx]) : brandPal || L.palettes[palIdx];
    // 🎨 Colours that don't suit the business (cold blue on a food flyer) are never shown: another palette of the
    // same look, else the colours that suit this kind of business on a warm light background.
    if (!brandPal && posterKind && !PU.colourFit(pal, brief).fit) {
      const ai = L.palettes.findIndex((x) => PU.colourFit(withPop(x), brief).fit), alt = ai >= 0 ? withPop(L.palettes[ai]) : null;
      palTag = ai >= 0 ? String(ai) : "suits";
      const sg = PU.colourFit(pal, brief).suggest;
      pal = alt || (sg ? withPop({ dark: sg.main, accent: sg.accent, light: "#FFF8EF", ink: L.palettes[0].ink || "#1F2937", ...(sg.pop ? { pop: sg.pop } : {}) }) : pal);
      if (!PU.colourFit(pal, brief).fit && pal.pop && PU.isCold(pal.pop)) pal = { ...pal, pop: (sg && sg.pop) || "#C0392B" };
    }
    const fontIdx = opts.brand?.fonts != null ? Number(opts.brand.fonts) % L.fonts.length : (out.length + i) % L.fonts.length;
    const fonts = L.fonts[fontIdx];
    const mode = st.mode || (rand() < L.dark ? "dark" : "light");
    const ms = minSizes(z.w, z.h, z.mm, size);
    const ctx = { W: z.w, H: z.h, kind: cat.kind, st, look: L, pal, fonts, mode, content, hasPhotos: photos.length > 0, photoCount: photos.length, logo: Boolean(logo), seed: seed0 + i * 7919, safe: ms.safe };
    floors.min = ms.min; floors.key = ms.key; // fits never go below readable sizes
    // Crowded? Try again with a smaller photo (up to 3 rounds) before giving up on this layout.
    let res = cat.kind === "logo" ? composeLogo(ctx) : compose(ctx);
    for (const shrink of [0.8, 0.65]) { if (cat.kind === "logo" || !res.warnings.includes("crowded") || !ctx.hasPhotos) break; res = compose({ ...ctx, shrink }); }
    floors.min = 0; floors.key = 0;
    const data = layoutToEditor({ background: res.background, parts: toPercent(res.parts, z.w, z.h) }, z.w, z.h, photos, logo, { maxParts: 160, labels });
    const back = res.back ? layoutToEditor({ background: res.back.background, parts: toPercent(res.back.parts, z.w, z.h) }, z.w, z.h, [], logo, { maxParts: 40 }) : null;
    // The checklist runs before anything is shown: a design failing a Must fix check is dropped and replaced.
    CT.iconStyles(data); if (back) CT.iconStyles(back);
    const pf = partsFromEditor(data, z.w, z.h);
    const check = checkDesign({ ...pf, W: z.w, H: z.h, mm: z.mm, size, brief, category, brandColours: brandPal ? [brandPal.dark, brandPal.accent] : null, maxColours: set.maxColours + (posterKind && scheme !== "duo" ? 1 : 0) });
    tried++;
    (res.warnings.includes("crowded") || !check.passed ? backup : out).push({
      id: `${st.id}.${L.key}.${palIdx}.${fontIdx}.${mode}`, name: `${st.name} · ${L.name}`, structure: st.id, structureName: st.name, approach: st.approach || undefined, look: L.key, lookName: L.name,
      lookStatus: L.status, palette: palTag, pal: { dark: pal.dark, accent: pal.accent, light: pal.light, ...(pal.pop ? { pop: pal.pop } : {}) }, fonts: fontIdx, fontNames: [fonts.head, fonts.body], mode, warnings: res.warnings, data, ...(back ? { back } : {}),
      reference: Boolean(refLook && opts.styleNotes),
      checks: { passed: check.passed, mustFails: check.mustFails, shouldFails: check.shouldFails, failing: check.items.filter((x) => x.status === "fail").map((x) => x.key) },
    });
  }
  // ⭐ Recommended: the best few of this set. Score = passed every check, fewest things to check, an approved look,
  // how often you picked this look for this kind of business (last 180 days) and its feedback. Shown first and marked.
  if (out.length && (set.recommendCount > 0 || whole)) {
    const picks = new Map((await q(`SELECT look, count(*)::int AS n FROM engine_log WHERE business_type = $1 AND at > now() - interval '180 days' GROUP BY look`, [type]).catch(() => [])).map((r) => [r.look, r.n]));
    const maxPick = Math.max(1, ...picks.values());
    // Your Good / Poor and the customers' choices nudge the looks that work up (and the weak ones down).
    const boost = await (await import("./feedback.mjs")).lookBoost().catch(() => new Map());
    for (const c of out) c.score = Math.round(((c.checks.passed ? 10 : 0) - c.checks.shouldFails * 2 + (c.lookStatus === "approved" ? 2 : 0) + 3 * ((picks.get(c.look) || 0) / maxPick) + 3 * (boost.get(c.look) || 0) + (c.reference ? 1 : 0)) * 10) / 10;
    if (whole) { out.sort((a, b) => b.score - a.score); out.length = Math.min(out.length, count); }
    [...out].sort((a, b) => b.score - a.score).slice(0, set.recommendCount).forEach((c) => { c.recommended = true; });
  }
  // Crowded designs (words that don't fit) are never shown; the pool says how many were left out.
  return {
    category, size, width: z.w, height: z.h, businessType: type, occasion: occ, brand: Boolean(brandPal), draftsUsed,
    purpose: { key: purpose, label: P.label, density: P.density, scheme, photo: !!P.photo, best: PU.bestFit(brief, purpose, opts.category), missing: posterKind ? PU.missingFor(brief, purpose, photos.length) : [] },
    // Too few passed: a shorter version of their words (the extra lines left out, facts kept) for you to approve.
    shorter: out.length < count ? shorterWords(content) : "",
    candidates: out, whole, skipped: backup.length, built: tried, passedCount: out.length, short: out.length < count, layoutsLeft: Math.max(0, structs.length - out.length), settings: { poolDefault: set.poolDefault, moreCount: set.moreCount, sameBrandCount: set.sameBrandCount, aiCompare: set.aiCompare },
  };
}

/** Their words without the optional lines (subheading, extra details): never changes prices, phones, dates or names. */
export function shorterWords(c) {
  return [c.headline, c.offer, ...c.items.map((i) => `${i.name} - ${i.price}`), c.date, c.venue, c.contact, ...c.handles].filter(Boolean).join("\n");
}
/** For the admin: per category, how many layouts, looks and combinations exist and how many different ones customers got. */
export async function varietyReport() {
  const set = await engineSettings();
  const looks = (await getLooks()).filter((L) => L.status !== "retired");
  await schema();
  const got = await q(`SELECT category, count(DISTINCT structure || '|' || look)::int AS n, count(*)::int AS total FROM engine_log WHERE at > now() - interval '30 days' GROUP BY category`, []);
  return Object.entries(CATEGORIES).map(([k, c]) => {
    const ids = new Set(c.sizes.flatMap((s) => structuresFor(k, s).map((x) => x.id)));
    const minPerSize = Math.min(...c.sizes.map((s) => structuresFor(k, s).length));
    const styles = looks.reduce((t, L) => t + L.palettes.length * L.fonts.length * 2, 0);
    const g = got.find((x) => x.category === k);
    return { category: k, label: c.label, layouts: ids.size, minPerSize, looks: looks.length, combinations: ids.size * styles, received30: g ? g.n : 0, picked30: g ? g.total : 0, warn: minPerSize < set.minLayoutsWarn };
  });
}

// 🗄️ Lets a restore create these tables before putting rows back.
export const ensureTables = () => schema();
