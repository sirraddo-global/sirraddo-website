// 🎯 What a flyer is FOR decides what it must show and how full it should be.
// A promo or food flyer is fully designed: a big photo or offer, decoration, almost no empty space.
// A notice, hiring or corporate flyer breathes: clean, lots of space, easy to read.
// Used by the design engine (which layouts it tries first), the 🔍 AI check (what it judges the design against)
// and ✨ Fix everything (what it adds or changes).
import { readContent } from "./content.mjs";

// density: "full" (fully designed, filled), "balanced", "airy" (clean, generous space).
// needs: what this kind of flyer must show; each is tested on the words by `has`.
export const PURPOSES = {
  promo: { label: "Promo / sale", density: "full", photo: true, needs: ["offer", "deadline", "cta", "contact"],
    about: "a sales promotion: the offer or price is the hero, with a clear end date and a strong call to action" },
  event: { label: "Event / programme", density: "full", photo: false, needs: ["date", "time", "venue", "contact"],
    about: "an event: the event name, date, time and venue must stand out; guests or speakers if any" },
  food: { label: "Food / menu", density: "full", photo: true, needs: ["photo", "price", "order", "contact"],
    about: "food: a mouth-watering photo, the dish names and prices, and how to order (WhatsApp, delivery, pickup)" },
  product: { label: "Product", density: "full", photo: true, needs: ["photo", "price", "order", "contact"],
    about: "a product: a clear product photo, the price, and how to buy" },
  property: { label: "Real estate / land", density: "balanced", photo: true, needs: ["price", "location", "size", "title", "contact"],
    about: "property or land: a strong property photo, the price, location, size, title document and the agent's contact, laid out as clear facts" },
  service: { label: "Services list", density: "balanced", photo: false, needs: ["services", "cta", "contact"],
    about: "a business's services: a short headline, the list of services (with prices if given), the logo and how to contact them" },
  education: { label: "School / lessons", density: "balanced", photo: false, needs: ["what", "when", "contact"],
    about: "a school, lessons or exam prep: what's taught or offered, when it starts or the classes, and how to register" },
  notice: { label: "Notice / hiring / announcement", density: "airy", photo: false, needs: ["what", "when", "contact"],
    about: "a notice, announcement or job opening: plain, calm and very easy to read, with lots of space" },
};

const RX = {
  promo: /\b(promo|sale|discount|\d{1,2}\s?%|off\b|deal|awoof|black friday|clearance|slash|buy\s?\d+\s?get|free\s+\w+|limited|offer)\b/i,
  event: /\b(event|concert|party|programme|program|crusade|conference|summit|seminar|workshop|wedding|birthday|launch|show|festival|hangout|service time|vigil|anniversary|rsvp|tickets?)\b/i,
  food: /\b(food|kitchen|chops|cake|parfait|pastr|bak(e|ery|ing)|menu|restaurant|cater|grill|shawarma|pizza|jollof|smoothie|drinks?|zobo|snacks?|meal|chef)\b/i,
  property: /\b(plots?|land|estate|apartment|duplex|bungalow|flat|bedroom|c\s?of\s?o|sqm|acre|realtor|real estate|property|properties|lease|rent)\b/i,
  education: /\b(school|lessons?|tutor|tutorial|classes|jamb|waec|neco|admission|academy|training|course|bootcamp|students?)\b/i,
  notice: /\b(notice|hiring|vacancy|we are hiring|job|apply|announcement|closing|relocat|holiday|public notice|meeting)\b/i,
  service: /\b(services?|we offer|we do|design|flyers?|logos?|websites?|cv|branding|repairs?|installation|cleaning|consult|printing|logistics|makeup|salon|barb|laundry)\b/i,
  product: /\b(available|in stock|shop|buy|order|wholesale|retail|fabrics?|shoes|bags|clothing|wears?|perfume|gadgets?|phones?)\b/i,
};

/** The purpose of a flyer from its words (or the one staff picked). */
export function purposeOf(brief = {}) {
  if (brief.purpose && PURPOSES[brief.purpose]) return brief.purpose;
  const t = [brief.words, brief.what, brief.occasion, brief.style].join(" \n ");
  const c = readContent(brief);
  // The most telling signals first: a promo can be for food, but its offer is the point.
  if (RX.property.test(t)) return "property"; // a land promo is still a property flyer: its facts lead
  if (RX.promo.test(t) && (c.offer || /\b\d{1,2}\s?%|promo|sale|discount|awoof/i.test(t))) return "promo";
  if (RX.notice.test(t)) return "notice";
  if (RX.event.test(t) && (c.date || c.venue)) return "event";
  if (RX.food.test(t)) return "food";
  if (RX.education.test(t)) return "education";
  if (RX.service.test(t)) return "service";
  if (RX.product.test(t) && (c.items.length || c.offer)) return "product";
  if (c.details.length + c.items.length >= 3) return "service";
  return RX.promo.test(t) ? "promo" : "product";
}

const NEED_LABEL = {
  offer: "the offer or price", deadline: "when it ends (a date)", cta: "a call to action (e.g. Order now on WhatsApp)", contact: "a phone number or WhatsApp",
  date: "the date", time: "the time", venue: "the venue", photo: "a photo", price: "the price(s)", order: "how to order (WhatsApp, delivery or pickup)",
  location: "the location", size: "the size (e.g. 400 sqm)", title: "the title document (e.g. C of O)", services: "the list of services",
  what: "what it is about", when: "when (date or start)",
};
const CTA = /\b(order|call|whatsapp|dm|book|register|apply|visit|shop|buy|contact|reach|send|get yours|get in touch|enrol|enroll|rsvp|chat)\b/i;
const HAS = {
  offer: (c, t) => Boolean(c.offer || c.items.length || /₦|\bN\d|\d{1,2}\s?%/.test(t)),
  deadline: (c, t) => Boolean(c.date) || /\b(ends?|till|until|deadline|last day|valid)\b/i.test(t),
  cta: (c, t) => CTA.test(t),
  contact: (c) => Boolean(c.phones.length || c.contact || c.handles.length),
  date: (c) => Boolean(c.date),
  time: (c, t) => /\b\d{1,2}([:.]\d{2})?\s*(am|pm)\b|\b\d{1,2}[:.]\d{2}\b/i.test(t),
  venue: (c, t) => Boolean(c.venue) || /\b(venue|at |hall|centre|center|church|hotel|street|road|close|avenue)\b/i.test(t),
  photo: (c, t, n) => n > 0,
  price: (c, t) => Boolean(c.offer || c.items.length || /₦|\bN\d/.test(t)),
  order: (c, t) => /\b(order|whatsapp|delivery|deliver|pickup|pick up|dm|call)\b/i.test(t),
  location: (c, t) => Boolean(c.venue) || /\b(location|lagos|ibadan|abuja|ogun|oyo|state|road|estate)\b/i.test(t),
  size: (c, t) => /\b\d+\s?(sqm|m2|acres?|plots?|bedroom|bed)\b/i.test(t),
  title: (c, t) => /\b(c\s?of\s?o|deed|survey|gazette|governor'?s consent|title)\b/i.test(t),
  services: (c) => c.items.length + c.details.length >= 3,
  what: (c) => Boolean(c.headline),
  when: (c, t) => Boolean(c.date) || /\b(starts?|from|resum|begins?)\b/i.test(t),
};

/** What this kind of flyer should show that the words don't have yet. */
export function missingFor(brief = {}, purpose = purposeOf(brief), photoCount = 0) {
  const P = PURPOSES[purpose] || PURPOSES.product, c = readContent(brief), t = [brief.words, brief.contact].join("\n");
  return P.needs.filter((k) => !(HAS[k] && HAS[k](c, t, photoCount))).map((k) => ({ key: k, label: NEED_LABEL[k] || k }));
}

/** The purpose in a few lines, for the AI check and the words writer. */
export function purposeBrief(purpose) {
  const P = PURPOSES[purpose] || PURPOSES.product;
  const d = P.density === "full" ? "FULLY DESIGNED: the space is filled with the photo, the offer, shapes or decoration; large empty areas are a fault."
    : P.density === "airy" ? "CLEAN AND AIRY: generous space around the words is correct here; clutter, decoration and crowding are faults."
      : "BALANCED: well filled but organised, facts easy to scan; neither big empty areas nor crowding.";
  return `This flyer is for ${P.about}. Layout expected: ${d} It must show: ${P.needs.map((k) => NEED_LABEL[k] || k).join("; ")}.`;
}

export const purposeList = () => Object.entries(PURPOSES).map(([key, p]) => ({ key, label: p.label, density: p.density }));

// 🎨 Colours that suit the kind of business and flyer (what the check judges colours by, and the fallback when the AI
// suggests none). Each: words for the AI, and a ready palette (main dark colour + accent) for ✨ Fix everything.
const COLOUR_RULES = [
  [/christmas|xmas|festive|new year/i, "festive red, deep green and gold on cream or deep red", ["#8B0000", "#D4AF37", "#0F5132"]],
  [/sallah|eid|ramadan/i, "deep green, gold and cream", ["#0B5D3B", "#D4AF37", "#7A1E2B"]],
  [/food|kitchen|chops|cake|parfait|pastr|bak|restaurant|cater|grill|shawarma|pizza|jollof|snack|meal|chef/i, "warm, appetising colours: tomato red, orange, mustard yellow, chocolate brown or wine with cream (avoid cold greys and dull blues for food)", ["#7A1E2B", "#F4A300", "#2E7D32"]],
  [/plot|land|estate|apartment|property|realtor|real estate|bedroom|c of o/i, "trustworthy navy, deep blue or forest green with gold or white", ["#0F2A4A", "#C9A227"]],
  [/school|lesson|tutor|jamb|waec|neco|academy|training|students?/i, "confident blue with orange or yellow, on white", ["#1D3B8B", "#F59E0B", "#10B981"]],
  [/clinic|hospital|pharma|health|dental|medical|care/i, "clean teal, medical blue or green with white", ["#0E6E73", "#36B37E"]],
  [/salon|beauty|hair|makeup|lash|nail|spa|skincare/i, "elegant rose, blush pink, plum or black with gold", ["#5B1A3A", "#E8A0B4", "#D4AF37"]],
  [/fabric|lace|ankara|fashion|boutique|clothing|wears|tailor/i, "rich royal purple, wine or emerald with gold", ["#4B145A", "#D4AF37", "#B91C1C"]],
  [/church|ministry|crusade|gospel|worship|mosque|islamic/i, "royal purple, deep blue or wine with gold and white", ["#2E1A5C", "#E5B53A"]],
  [/tech|software|app|website|design|digital|it services|gadgets?|phones?/i, "modern deep blue, violet or near-black with a bright accent (electric blue, orange or lime)", ["#111827", "#3B82F6", "#F97316"]],
  [/logistics|delivery|haulage|transport/i, "strong navy or black with orange or yellow", ["#14213D", "#FCA311"]],
  [/hiring|vacancy|notice|announcement|corporate|consult|law|account/i, "calm navy, charcoal or deep green with one restrained accent", ["#1F2A44", "#4F9DDE"]],
];
export function colourAdvice(brief = {}) {
  const t = [brief.words, brief.what, brief.business, brief.occasion, brief.style].join(" ");
  const hit = COLOUR_RULES.find(([rx]) => rx.test(t));
  return hit ? { words: hit[1], palette: { main: hit[2][0], accent: hit[2][1], ...(hit[2][2] ? { pop: hit[2][2] } : {}) } } : { words: "two or three harmonious colours with strong contrast; one dark main colour and one bright accent", palette: null };
}

// 🎨 How many colours suit it, as a professional designer would choose:
//  duo   – 2 colours (dark + one accent): calm and trustworthy (notices, property, corporate, clinics);
//  trio  – a third "pop" colour for the offer or price badge (most promos, food, products, schools, services);
//  multi – festive or playful: three colours plus colourful decoration (Christmas, Sallah, parties, kids, fabric collections).
export function colourScheme(brief = {}, purpose = purposeOf(brief)) {
  const t = [brief.words, brief.what, brief.business, brief.occasion, brief.style].join(" ");
  if (/christmas|xmas|festive|new year|sallah|eid|party|birthday|kids|children|carnival|festival|fabrics?|ankara|lace|colourful|colorful/i.test(t)) return "multi";
  if (["notice", "property"].includes(purpose) || /law|legal|account|audit|clinic|hospital|consult|corporate|funeral|burial|condolence/i.test(t)) return "duo";
  return "trio";
}
export const SCHEME_WORDS = { duo: "two colours: one dark main colour and one accent (calm, trustworthy)", trio: "three colours: a dark main colour, an accent, and a third 'pop' colour only for the offer or price", multi: "festive/playful: three colours plus colourful decoration, still with one dominant colour" };
// 🎨 Measured colour fit (no AI needed): the actual colours of a design judged against the kind of business, so a
// cold blue or teal food flyer is always caught, by the engine before it shows a design and by the check after.
//  food  → no cold blues, teals or cyans (dark, accent, pop, or a blue/teal-tinted background);
//  party → not all dull/grey.
function hsl(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || "")); if (!m) return null;
  const n = parseInt(m[1], 16), r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (!d) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = mx === r ? 60 * (((g - b) / d) % 6) : mx === g ? 60 * ((b - r) / d + 2) : 60 * ((r - g) / d + 4);
  return { h: (h + 360) % 360, s, l };
}
export const isCold = (hex) => { const c = hsl(hex); return Boolean(c && c.h >= 165 && c.h <= 265 && c.s >= 0.22 && c.l >= 0.18 && c.l <= 0.985); };
const isDull = (hex) => { const c = hsl(hex); return !c || c.s < 0.25; };
const FOOD = /food|kitchen|chops|cake|parfait|pastr|bak|restaurant|cater|grill|shawarma|pizza|jollof|snack|meal|chef|treats?\b|zobo|tigernut|meat ?pie|burger|spaghetti/i;
const PARTY = /birthday|party|kids|children|carnival|festival|christmas|xmas|sallah|eid/i;
/** pal: { dark, accent, light, pop }. → { fit, why, suggest } (suggest: the palette that suits, for ✨ Fix everything). */
export function colourFit(pal = {}, brief = {}) {
  const t = [brief.words, brief.what, brief.business, brief.occasion].join(" ");
  const advice = colourAdvice(brief);
  if (FOOD.test(t) && !/christmas|xmas|sallah|eid/i.test(t)) {
    const cold = [["main colour", pal.dark], ["accent", pal.accent], ["third colour", pal.pop], ["background", pal.light]].filter(([, c]) => c && isCold(c)).map(([k]) => k);
    if (cold.length) return { fit: false, why: `Cold blue/teal ${cold.join(" and ")} ${cold.length > 1 ? "make" : "makes"} food look less appetising: warm colours (red, orange, mustard, chocolate, cream) sell food better.`, suggest: advice.palette };
  }
  if (PARTY.test(t) && [pal.dark, pal.accent, pal.pop].filter(Boolean).every(isDull)) return { fit: false, why: "All the colours are dull or grey: a celebration needs rich, happy colours.", suggest: advice.palette };
  return { fit: true, why: "", suggest: null };
}

// 🏆 What would fit best, in plain words: shown when a set of designs isn't up to standard yet, with "Make 6 more that fit".
const KIND_BEST = {
  logo: "A strong logo is simple: one clear mark or wordmark that still reads when tiny (a WhatsApp profile picture), in two colours at most",
  card: "A professional business card is calm: the name, title and phone easy to read at arm's length, the logo small, lots of space",
  letterhead: "A letterhead is quiet: the logo and name at the top, the contact details in a thin footer, the middle left white for the letter",
};
const DENSITY_WORDS = { full: "fully designed with almost no empty space", balanced: "well filled but organised, facts easy to scan", airy: "clean and calm with plenty of space" };
export function bestFit(brief = {}, key = "promo", category = "flyer") {
  const cat = String(category || "").toLowerCase();
  if (KIND_BEST[cat]) return `${KIND_BEST[cat]}; colours: ${colourAdvice(brief).words.split(" (")[0]}.`;
  const P = PURPOSES[key] || PURPOSES.promo;
  return `A ${P.label.toLowerCase()} flyer works best ${DENSITY_WORDS[P.density]}${P.photo ? ", led by a big clear photo" : ""}: ${P.about}; colours: ${colourAdvice(brief).words.split(" (")[0]}.`;
}
