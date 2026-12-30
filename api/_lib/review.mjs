// 🔍 AI check before sending: a second pair of eyes on finished work (a CV, designs, a QR poster).
// It compares the work with what the customer sent on their order and lists anything to fix, to check or to
// improve. It never changes the work: staff decide. Nothing is saved.
import { pickProvider, friendlyAiError } from "./providers.mjs";
import { orderSources } from "./cv.mjs";
import { purposeOf, purposeBrief, missingFor, PURPOSES, colourAdvice, colourScheme, SCHEME_WORDS, colourFit } from "./engine/purpose.mjs";

// ✨ Fix everything: every problem the check finds comes with one of these, so the system can fix it by itself.
export const FIX_ACTIONS = ["words", "fill", "airy", "photo", "headline", "contrast", "colours", "layout", "decor", "fonts"];

const clip = (v, n) => String(v ?? "").replace(/\r/g, "").trim().slice(0, n);

const COMMON = `You are SIRRADDO's quality checker in Nigeria. A staff member is about to send finished work to a paying customer.
Compare the work with what the customer sent on their order (text and files). Be specific and practical; quote the exact words you mean.
Report problems in three levels:
- "fix": must be fixed before sending (a wrong or missing phone number, price, name, date or address; a spelling mistake; a grammar or punctuation error; a fact, job, grade, price or claim that is NOT in what the customer sent; text cut off or unreadable; the wrong service).
- "check": ask the customer or look again (unclear facts, [ask] placeholders, anything you can't confirm).
- "tip": would make it better (wording, order, layout, readability), optional.
Do not invent problems. If it's good, say so. Nigerian English and British spelling are correct.
Contact details: the phone numbers, email and handles the customer typed for the design are the ones to show, even if the order was placed from a different number or email (the person ordering is often not the business). Never ask for the order's own phone number or email to be added; a phone number on the design that isn't anywhere in what they sent is a "check", not a "fix".
Social handles: each @handle must have its platform's icon right before it (the Instagram, TikTok, Facebook or X logo). A bare @handle with no icon, or the platform written as a word ("IG", "TikTok") instead of its icon, is a "fix" (where: the handles; fix: show each platform's icon before its handle).
Reply with ONLY JSON: {"verdict":"ready" or "fix first","summary":"one sentence","issues":[{"level":"fix|check|tip","where":"which part","problem":"","fix":"what to do"}],"good":["up to 3 short things done well"]}`;

const KIND = {
  cv: `The work is a CV (and maybe a cover letter) as structured data. Read EVERY line for spelling, grammar and punctuation, and list each mistake separately as a "fix", quoting the wrong words and giving the corrected words (e.g. "recieved" → "received", "Manage a team" → "Managed a team" for a past job). Also catch: wrong tense (past jobs in past tense, the current job in present tense), mixed tenses in one job, missing capital letters (names, schools, companies, months), double spaces or repeated words, inconsistent date formats (e.g. 'Jan 2021' and '01/2022'), full stops used in some bullets but not others, words that are too casual for a CV. Then check: name and contact details match the order; every job, date, school, grade and achievement is supported by what the customer sent; dates are consistent and most recent first; bullet points start with action verbs; no first person "I" in the CV; one clear job target; length suits 1–2 A4 pages; the cover letter names the right job and company from the advert and does not repeat the CV word for word.`,
  design: `The work is one or more designs (pictures) for print or WhatsApp. Read every word on them and list each spelling, grammar or punctuation mistake separately, with the correction. Also check: business name, phone number, prices, dates, times and address are exactly as the customer wrote; nothing is misspelt; text is readable on its background and not cut off or covered; the most important message is the biggest; nothing looks like a mistake (stray symbols, empty boxes, "Your photo here", placeholder text); the design fits what they ordered (e.g. an invitation has RSVP, a menu has prices).`,
  poster: `The work is a QR code poster. Also check: the business name and the words are right and readable; the link printed at the bottom matches what the QR code should open (their WhatsApp number or website); nothing is cut off. You can't scan the code: remind staff to test it with 2 phones.`,
};

/** 🪪 How a business card is judged (the design check and the final files check both use it). */
export const CARD_RULES = `The pictures are the FRONT and, if there is a second one, the BACK of one printed business card (88.9 × 50.8 mm). Judge it as a professional business-card designer would:\n- Clean and spacious is RIGHT for a card: never call empty space a problem, never ask to fill it, never ask for a photo, an offer, a headline or a call to action. Never use the actions "fill" or "photo".\n- What matters: the business name is the clearest thing; the person's name and role (if given) next; phone, email, handle and address easy to read; a clear hierarchy with at most 2 fonts; everything lined up with even margins; nothing closer than about 4 mm to the edge (it gets cut when printed); the smallest text still readable when printed (about 7 pt, roughly 1/45 of the card height); good contrast; colours that suit the business; the back (logo or monogram, QR code) balanced and matching the front.\n- The QR code on the back and a monogram (initials) instead of a logo are normal for a card.\n- Score: 95+ when it is clean, correct and readable; any "fix" means 85 at most.\n- Never ask to remove or replace the QR code, the monogram, the person's name or any contact detail, and never ask to move the slogan onto the back if it is already on the card.`;

export async function reviewWork({ r, kind = "design", cv, images = [], link, fields, labels, strict = false, notes = "" }, budgetMs = 50000) {
  const provider = pickProvider();
  if (!provider) return { ok: false, error: "No AI is set up yet (Admin → Settings → Keys & connections)." };
  if (!KIND[kind]) return { ok: false, error: "Unknown kind of work." };
  const src = r ? await orderSources(r, 3) : { files: [], texts: [], text: "" };
  const pics = (Array.isArray(images) ? images : []).slice(0, 4).map((u) => {
    const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(u || ""));
    return m && m[2].length < 2_800_000 ? { mime: m[1], data: m[2] } : null;
  }).filter(Boolean);
  if (kind !== "cv" && !pics.length) return { ok: false, error: "No pictures of the work were sent to check." };
  const order = r ? `THE ORDER\nService: ${clip(r.interest, 60)}\nCustomer: ${clip(r.name, 80)}${r.business ? ` (${clip(r.business, 80)})` : ""}\nContact on the order: ${clip(r.contact, 80)}${r.email ? `, ${clip(r.email, 100)}` : ""}\nWhat they wrote:\n${src.text || "(nothing)"}${src.texts.length ? `\n\n${src.texts.join("\n\n")}` : ""}`
    : "THE ORDER\n(No order: made in the studio without one. Check spelling, readability and anything that looks wrong.)";
  const work = kind === "cv" ? `THE WORK (CV data)\n${JSON.stringify(cv || {}, null, 1).slice(0, 14000)}` : `THE WORK\n${pics.length} picture(s) attached after the customer's own files${link ? `. The QR code should open: ${clip(link, 200)}` : ""}.${Array.isArray(labels) && labels.length ? `\nWhat each picture is (in order): ${labels.map((l, i) => `${i + 1}) ${clip(l, 300)}`).join("; ")}. Versions of the same design for different screens are the same design, not options to choose between.` : ""}`;
  // The design's own words (editable in the studio): the check also returns them corrected, a score and directions.
  const fx = kind === "design" && fields && typeof fields === "object" ? { business: clip(fields.business, 80), words: clip(fields.words, 900), what: clip(fields.what, 200), purpose: clip(fields.purpose, 12), colours: clip(fields.colours, 200), size: clip(fields.size, 12) } : null;
  // 🪪 A business card is judged as a business card, not as a flyer (a flyer that should be "fully designed" marked every
  // clean card down for its white space, and Fix everything could never make that right).
  const isCard = !!fx && /^card/.test(fx.size || "");
  // 🎯 What the flyer is for: the check judges it against that (what it must show, how full it should be).
  const purpose = fx ? purposeOf({ words: fx.words, business: fx.business, what: fx.what || (r && r.interest) || "", purpose: fx.purpose }) : "";
  const missing = fx && !isCard ? missingFor({ words: fx.words, business: fx.business }, purpose, 1) : [];
  const advice = fx ? colourAdvice({ words: fx.words, business: fx.business, what: fx.what || (r && r.interest) || "" }) : null;
  const scheme = fx ? colourScheme({ words: fx.words, business: fx.business, what: fx.what || (r && r.interest) || "" }, purpose) : "";
  const fixAsk = fx ? `\n\nWHAT THE FLYER IS FOR\n${purposeBrief(purpose)}${missing.length ? `\nThe words don't show yet: ${missing.map((m) => m.label).join("; ")}. Add any of these to "corrected" ONLY if the order states it; never invent it, and list what's still missing as a "check" issue.` : ""}
Judge the layout against what it's for: a flyer that should be fully designed but has big empty areas, or one that should be clean but is cluttered, is a "fix".
COLOURS: judge whether the colours suit this business and what the flyer is for (usually: ${advice.words}), look professional and attractive, and read well together. This kind of flyer looks best with ${SCHEME_WORDS[scheme]}: one flat colour where a third 'pop' colour (or festive colours) would lift the offer, or too many colours where two would look calmer, is a "colours" fix. Colours that don't suit (e.g. cold grey for food, neon for a law firm, gloomy colours for a party) or that clash are a "fix" with action "colours".${fx.colours ? ` The customer's own brand colours are: ${fx.colours}. Keep those as the main colours; only suggest a better accent or how to balance them.` : ""}
Also give "colours": {"fit": true or false, "why": "one short sentence", "suggest": {"main": "#hex (dark main colour)", "accent": "#hex (accent)", "pop": "#hex (third colour for the offer, only if it suits more than two colours)", "name": "e.g. wine, gold and green"}} — suggest only when fit is false.
Judge it the way a professional flyer designer would: one clear focal point; the headline biggest, the offer or price next, the contact easy to find at the bottom; everything lined up on a clear grid with even spacing and margins; at most 2 font families that suit the business; decoration that suits the theme (e.g. ornaments or sparkles for Christmas, fresh fruit tones for food) without covering any words; the logo clear and not stretched; photos sharp and filling their space.
Give EVERY issue an "action": the one change that fixes it, from: "words" (spelling, wording, a missing fact, headline or call to action), "fill" (empty space: fill it), "airy" (crowded: more space), "photo" (needs a photo, or a bigger photo), "headline" (headline not the biggest or clearest), "contrast" (words hard to read on the background), "colours" (colours clash, don't suit, or the wrong number of colours), "layout" (the arrangement doesn't suit what it's for), "decor" (plain where the theme needs decoration), "fonts" (fonts don't suit or too many).

THE WORDS USED FOR THE DESIGN (staff can change these)\nBusiness name: ${fx.business}\nWords:\n${fx.words}\n\nAlso give, in the same JSON:
"score": 0–100, how professional this design is as it stands (100 = ready for a paying customer: correct, readable, nothing empty or cramped, clear headline and call to action). Score strictly, like a senior designer: any "fix" means 85 at most; a large empty area, the business name written twice, text too small to read on a phone, or colours that don't suit mean 80 at most; 95+ only when you would send it as it is;
"corrected": {"business":"the business name written once, consistently, in normal capitals","words":"the words corrected and improved: fix spelling, capitals and punctuation; write phone numbers like 0810 838 3146 and separate two with ' · '; if there is no headline, add one short headline built ONLY from what they sell or offer; never repeat the business name as a line (it's shown already) and never repeat a line; if the order gives their town (e.g. Ibadan) or social handles and the words don't, add them on the contact line; keep one item per line and every fact, price, date and number"} — use "" for a part that needs no change;
"directions": ["up to 5 short, ordered steps a designer should take to make this design 100 (e.g. 'Make the headline the biggest text', 'Fill the empty space under the photos with the product list')"].
Judge ONLY this one design. Other things in the order (an animated status, other sizes, a logo, printing) are made separately: never mention them. Every issue and step must be a concrete change you can SEE on this design: no general advice like "proofread before sending", "check the export resolution" or "double-check alignment". If nothing visible needs changing, give no steps and score 100.` : "";
  // 🔬 The last check before a customer gets it: the strictest level, every small thing a senior designer would mark.
  const strictAsk = strict ? `\n\nSTRICTEST CHECK (the final files a paying customer will get)\nCheck like a senior designer doing the last proof before delivery. Report EVERYTHING you can see, even small things: spelling, capitals, punctuation, spacing between words and lines, uneven margins, items not lined up, text too close to an edge or to another item, anything cut off or cropped badly, small or hard-to-read text, low contrast, icons touching text, inconsistent separators, a blurry or stretched photo, crowded or empty areas, and any difference in words between the pictures. Use "fix" for anything wrong or inconsistent, "check" for anything a professional would improve, and "tip" for small polish. Every item needs a concrete fix. Don't hold back small items; don't invent ones you can't see. Before reporting that two texts differ, read both letter by letter: report it only when they really differ, and quote both exactly. A social icon (Instagram, TikTok…) before a handle is correct, not a problem.` : "";
  // How to judge these pictures (one post of a set…): given in full, never cut short like a picture's label.
  const cardAsk = isCard ? `\n\nTHIS IS A BUSINESS CARD (this overrides everything above about flyers)\n${CARD_RULES}` : "";
  const notesAsk = notes ? `\n\nHOW TO JUDGE THESE PICTURES (this overrides anything above)\n${clip(notes, 1800)}` : "";
  // 📇 Details written in the order are the customer's own (sample orders use example.com, 0800 000 0000 and the like):
  // a finding that calls one of them a placeholder is dropped.
  const orderText = `${r ? `${r.name || ""} ${r.business || ""} ${r.contact || ""} ${r.email || ""} ${src.text || ""} ${JSON.stringify(r.desk?.info || r.info || {})}` : ""} ${fx ? `${fx.business} ${fx.words}` : ""}`.toLowerCase();
  const squash = (t) => String(t || "").toLowerCase().replace(/[\s·.\-()]/g, "");
  const ownDetail = (x) => /place ?holder|template|sample|dummy|generic|fake|example|not (?:the |a )?real|actual (?:email|phone|number|handle|address)/i.test(`${x.problem} ${x.fix}`)
    && [...`${x.problem}`.matchAll(/['"‘’“”]([^'"‘’“”]{3,60})['"‘’“”]/g)].some((m) => squash(m[1]).length >= 3 && squash(orderText).includes(squash(m[1])));
  const ownAsk = "\n\nCONTACT DETAILS: the phone numbers, emails, handles and addresses written in the order are the customer's real details, even when they look like samples (example.com, 0800 000 0000): never call them placeholders.";
  const prompt = `${order}${ownAsk}${fixAsk}${cardAsk}${strictAsk}${notesAsk}\n\n${src.files.length ? `(The first ${src.files.length} attached file(s) are what the customer sent: old CV, job advert or photos.)\n\n` : ""}${work}\n\nCheck it now.`;
  const model = provider.name === "anthropic" ? process.env.ANTHROPIC_DESIGN_MODEL || "claude-haiku-5-5" : undefined;
  try {
    const out = await provider.call(provider.start([{ role: "user", content: prompt, images: [...src.files, ...pics] }]), `${COMMON}\n\n${KIND[kind]}`, [], budgetMs, { maxTokens: 3500, attemptMs: budgetMs - 1500, model, ...(strict ? { temperature: 0 } : {}) }); // the strict check answers the same way each time
    const t = String(out.text || ""); let j;
    try { j = JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)); } catch { return { ok: false, error: "The AI didn't return a usable check. Please try again." }; }
    const issues = (Array.isArray(j.issues) ? j.issues : []).slice(0, 30).map((x) => ({
      level: ["fix", "check", "tip"].includes(x?.level) ? x.level : "check", where: clip(x?.where, 80), problem: clip(x?.problem, 300), fix: clip(x?.fix, 300),
      ...(fx ? { action: FIX_ACTIONS.includes(x?.action) ? x.action : "words" } : {}),
    })).filter((x) => x.problem && !(isCard && /^(fill|photo)$/.test(x.action || "")) && !ownDetail(x));
    const order2 = { fix: 0, check: 1, tip: 2 }; issues.sort((a, b) => order2[a.level] - order2[b.level]);
    const extra = fx ? {
      purpose: isCard ? { key: "card", label: "Business card", density: "airy", missing: [] } : { key: purpose, label: PURPOSES[purpose].label, density: PURPOSES[purpose].density, missing },
      actions: [...new Set(issues.filter((x) => x.level !== "check").map((x) => x.action))],
      colours: (() => {
        const c = j.colours && typeof j.colours === "object" ? j.colours : {}, H = /^#[0-9a-f]{6}$/i, sg = c.suggest || {};
        const fit = c.fit !== false && !issues.some((x) => x.action === "colours" && x.level === "fix");
        // Not fitting but no usable suggestion from the AI: the palette that suits this kind of business.
        let suggest = !fit ? (H.test(sg.main) && H.test(sg.accent) ? { main: sg.main.toUpperCase(), accent: sg.accent.toUpperCase(), ...(H.test(sg.pop) ? { pop: sg.pop.toUpperCase() } : {}), name: clip(sg.name, 40) } : advice.palette ? { ...advice.palette, name: "" } : null) : null;
        if (suggest && scheme === "duo") delete suggest.pop; // calm flyers keep to two colours
        return { fit, why: clip(c.why, 200), suggest, scheme, brand: Boolean(fx.colours) };
      })(),
      score: Math.max(0, Math.min(100, Math.round(Number(j.score) || 0))) || null,
      corrected: { business: clip(j.corrected && j.corrected.business, 80), words: clip(j.corrected && j.corrected.words, 900) },
      directions: (Array.isArray(j.directions) ? j.directions : []).slice(0, 5).map((d) => clip(d, 200)).filter(Boolean),
    } : {};
    // 🎨 Measured colours: the design's real colours judged by rule, so a cold food flyer is caught even when the AI
    // calls it fine (brand colours the customer chose are left alone).
    if (fx && !fx.colours) {
      const pal = await usedPalette(fields);
      const m = pal ? colourFit(pal, { words: fx.words, business: fx.business, what: fx.what || (r && r.interest) || "" }) : null;
      if (m && !m.fit) {
        if (!issues.some((x) => x.action === "colours" && x.level === "fix")) issues.unshift({ level: "fix", where: "Colours", problem: m.why, fix: `Use ${advice.words.split(" (")[0]}.`, action: "colours" });
        extra.colours = { ...extra.colours, fit: false, why: extra.colours.why && extra.colours.fit === false ? extra.colours.why : m.why, suggest: extra.colours.suggest || (m.suggest ? { ...m.suggest, name: "" } : null) };
        if (extra.colours.suggest && scheme === "duo") delete extra.colours.suggest.pop;
        if (!extra.actions.includes("colours")) extra.actions.push("colours");
        extra.score = Math.min(extra.score || 80, 80);
        if (!extra.directions.some((d) => /colou?r/i.test(d))) extra.directions.unshift("Change the colours to ones that suit this flyer (✨ Fix everything does it)");
        extra.directions = extra.directions.slice(0, 5);
      }
    }
    if (fx) { if (extra.corrected.business === fx.business) extra.corrected.business = ""; if (extra.corrected.words === fx.words) extra.corrected.words = ""; }
    const verdict = issues.some((x) => x.level === "fix") ? "fix first" : "ready";
    return { ok: true, verdict, summary: clip(j.summary, 240), issues, ...extra, good: (Array.isArray(j.good) ? j.good : []).slice(0, 3).map((g) => clip(g, 160)).filter(Boolean) };
  } catch (err) {
    console.error("review failed", err.code, err.message);
    return { ok: false, error: friendlyAiError(err) };
  }
}

// The colours a design really uses: sent by the editor (new designs), else worked out from its look and palette number.
const HEX = /^#[0-9a-f]{6}$/i;
async function usedPalette(f = {}) {
  const p = f.pal && typeof f.pal === "object" ? f.pal : null;
  if (p && HEX.test(p.dark) && HEX.test(p.accent)) return { dark: p.dark, accent: p.accent, light: HEX.test(p.light) ? p.light : null, pop: HEX.test(p.pop) ? p.pop : null };
  if (!f.look || f.palette == null || !Number.isFinite(Number(f.palette))) return null;
  try { const { getLooks } = await import("./engine/looks.mjs"); const L = (await getLooks()).find((x) => x.key === String(f.look)); return L ? L.palettes[Number(f.palette) % L.palettes.length] || null : null; } catch { return null; }
}

// ✨ Too few words: the design fills its space badly. Fuller words built only from what the customer gave.
export async function fullerWords({ business = "", what = "", words = "", purpose = "" }, budgetMs = 20000) {
  const pu = purposeOf({ words, business, what, purpose });
  const provider = pickProvider();
  if (!provider) return { ok: false, error: "No AI is set up yet (Admin → Settings → Keys & connections)." };
  const system = `You write the words for a Nigerian small business's flyer. Use ONLY the facts given: never invent prices, dates, places, discounts or claims.
Write: a short headline (what they offer, inviting), then one line per product or service they mentioned, then a call to action line ("Order now on WhatsApp" or similar), then the phone number(s) written like 0810 838 3146 (two separated by " · "). Keep every fact, price and number exactly. Normal capitals for the business name. 5–9 lines in all.
${purposeBrief(pu)} Put the lines in the order that suits it (e.g. an event: name, date, time, venue; a promo: offer, end date, call to action). If something it must show isn't in the facts, leave it out: never make it up.
Reply with JSON only: {"words":"the lines, separated by \\n"}`;
  const model = provider.name === "anthropic" ? process.env.ANTHROPIC_DESIGN_MODEL || "claude-haiku-5-5" : undefined;
  try {
    const out = await provider.call(provider.start([{ role: "user", content: `Business: ${clip(business, 80)}\nWhat they sell or do: ${clip(what, 300)}\nTheir words now:\n${clip(words, 900)}` }]), system, [], budgetMs, { maxTokens: 800, attemptMs: budgetMs - 1500, model });
    const t = String(out.text || ""); const j = JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1));
    const w = clip(j.words, 900);
    return w ? { ok: true, words: w } : { ok: false, error: "The AI didn't return any words. Please try again." };
  } catch (err) { return { ok: false, error: err instanceof SyntaxError ? "The AI got muddled. Please try again." : friendlyAiError(err) }; }
}

// ✨ Proofread once, before any design is made: the customer's words with spelling, punctuation and capitals fixed,
// lines typed twice removed, phone numbers spaced (0810 838 3146), and their town and social handles from the order
// added to the contact line. Never adds a price, date or claim; never drops a fact. Every design then starts clean.
export async function proofWords({ r, business = "", words = "" }, budgetMs = 25000) {
  const provider = pickProvider();
  if (!provider) return { ok: false, error: "No AI is set up yet (Admin → Settings → Keys & connections)." };
  const src = r ? await orderSources(r, 0) : { text: "", texts: [] };
  const system = `You proofread the words for a Nigerian small business's flyer, like a careful senior designer would before designing.
Fix: spelling, punctuation (no comma straight after "including"), capitals (business name in normal capitals, e.g. "Kassy Treats & More", never all caps or squashed together), "Nation wide" → "Nationwide" and similar; write phone numbers like 0810 838 3146 (two separated by " · "); remove a line or phrase that repeats another; keep one item or idea per line.
Add, only if the order gives them and the words don't: their town/area and social handles (e.g. "IG @name · TikTok @name") on the contact line.
NEVER add a price, date, discount, claim or anything not in the order. NEVER remove a fact, price, phone number or product. Keep the customer's meaning and order of lines. Nigerian English and British spelling are correct.
Reply with JSON only: {"words":"the lines, separated by \\n","business":"the business name, corrected","changes":["each change in a few words, e.g. 'Nation wide → Nationwide'"]}`;
  const model = provider.name === "anthropic" ? process.env.ANTHROPIC_DESIGN_MODEL || "claude-haiku-5-5" : undefined;
  try {
    const out = await provider.call(provider.start([{ role: "user", content: `THE ORDER (for town and handles only)\n${clip(src.text, 3000)}\n\nBusiness name: ${clip(business, 80)}\nWords for the flyer:\n${clip(words, 1500)}` }]), system, [], budgetMs, { maxTokens: 1200, attemptMs: budgetMs - 1500, model });
    const t = String(out.text || ""); const j = JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1));
    const w = String(j.words || "").replace(/\r/g, "").trim().slice(0, 1500);
    if (!w) return { ok: false, error: "The AI didn't return the words. Please try again." };
    // Safety: every phone number and price in their words must still be there (digits compared).
    const digits = (x) => (String(x).match(/\d[\d\s]{6,}\d|₦\s?\d[\d,]*/g) || []).map((d) => d.replace(/[^\d]/g, ""));
    const lost = digits(words).filter((d) => !digits(w).includes(d));
    if (lost.length) return { ok: true, words, business, changes: [], kept: "A number would have changed, so the words were left as typed." };
    return { ok: true, words: w, business: clip(j.business, 80) || business, changes: (Array.isArray(j.changes) ? j.changes : []).slice(0, 12).map((c) => clip(c, 120)).filter(Boolean) };
  } catch (err) { return { ok: false, error: err instanceof SyntaxError ? "The AI got muddled. Please try again." : friendlyAiError(err) }; }
}