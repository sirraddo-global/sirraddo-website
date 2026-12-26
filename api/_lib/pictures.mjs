// 🖼 Smart picture matching (Phase 9).
// 1. Labelling: each picture on a design order is looked at ONCE by the AI (all of an order's pictures in one call) and
//    the result is saved by its address: label (cake, chinchin, drink…), a short description, confidence and a quality
//    score (sharp, bright, big enough, subject centred). Logos, screenshots and documents are never a main picture.
// 2. Matching: each design in the order (one flyer, or each post of a pack) gets a topic from its words and file
//    names; the best-fitting, best-quality picture wins; designs on the same topic rotate different pictures.
//    Nothing fits → the best non-logo picture, marked "low confidence". No labels (AI off, failed or over the daily
//    limit) → we ask the customer and admin to pick. Never "just the first picture".
// 3. A manual pick (admin or customer) always wins and can be remembered for the order ("always use this for cakes").
import { q, ensureSchema, getMeta, setMeta, getRequest } from "./store.mjs";
import { readImageForAi } from "./platform.mjs";

const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });
export const LABELS = ["cake", "chinchin", "small chops", "pastry", "drink", "food", "product", "clothing", "hair & beauty", "person", "event", "shop front", "logo", "screenshot", "document", "other"];
export const NOT_MAIN = new Set(["logo", "screenshot", "document"]);
// Words that point to a label (from the flyer text, headline, product names, order description or file names).
const TOPIC_WORDS = {
  cake: /\b(cakes?|cupcakes?|birthday cake|wedding cake|bento|cake ?sicles?|red velvet|sponge|frosting|icing)\b/i,
  chinchin: /\b(chin ?-?chin|chinchin)\b/i,
  "small chops": /\b(small ?chops|puff ?-?puff|samosa|spring rolls?|mosa|gizdodo|asun|peppered)\b/i,
  pastry: /\b(pastr(y|ies)|meat ?pies?|doughnuts?|donuts?|bread|croissants?|cookies?|biscuits?|muffins?|scones?|sausage rolls?|pies?)\b/i,
  drink: /\b(drinks?|juices?|zobo|smoothies?|parfaits?|yoghurt|yogurt|tiger ?nut|kunu|cocktails?|mocktails?|wines?|beer|coffee|tea|milkshakes?|water)\b/i,
  food: /\b(food|jollof|fried rice|rice|soups?|egusi|amala|eba|pounded|swallow|stew|beans|plantain|dodo|suya|shawarma|pizza|burgers?|chicken|fish|meals?|catering|kitchen|restaurant|buka|menu|noodles|pasta|spaghetti)\b/i,
  clothing: /\b(cloth(es|ing)|fashion|wears?|dress(es)?|gowns?|ankara|aso ?-?ebi|agbada|kaftans?|shirts?|trousers|jeans|shoes|sneakers|bags?|boutique|tailor(ing)?|fabrics?|lace)\b/i,
  "hair & beauty": /\b(hair|wigs?|braids?|salon|barb(er|ing)|nails?|lashes|makeup|make-up|skin ?care|spa|beauty|cosmetics?|perfumes?)\b/i,
  event: /\b(wedding|party|birthday|anniversary|burial|naming|ceremony|concert|conference|event|programme|crusade|service|vigil|graduation)\b/i,
  "shop front": /\b(shop|store|office|branch|location|visit us|address|warehouse|showroom|plaza|outlet)\b/i,
  person: /\b(ceo|founder|speaker|pastor|imam|guest|celebrant|host|me|my picture|portrait)\b/i,
  product: /\b(products?|gadgets?|phones?|laptops?|electronics?|furniture|items?|goods)\b/i,
};
// A main picture's label fits a topic directly, or as a close family member (food covers small chops…).
const FAMILY = { food: ["small chops", "pastry", "chinchin"], pastry: ["cake", "chinchin"], product: ["clothing", "drink", "cake", "pastry", "chinchin"], event: ["person", "cake"] };

let ready = false;
async function schema() {
  if (ready) return;
  await ensureSchema();
  await q(`CREATE TABLE IF NOT EXISTS picture_labels (url TEXT PRIMARY KEY, request_id INTEGER, name TEXT, label TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
    confidence REAL NOT NULL DEFAULT 0, quality JSONB NOT NULL DEFAULT '{}'::jsonb, score REAL NOT NULL DEFAULT 0, manual BOOLEAN NOT NULL DEFAULT false, source TEXT NOT NULL DEFAULT 'ai',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
  ready = true;
}

// ---------- settings and the daily AI counter ----------
export async function picSettings() {
  let s = {}; try { s = JSON.parse((await getMeta(["pic_settings"])).pic_settings || "{}") || {}; } catch { s = {}; }
  const daily = Number.isFinite(Number(s.daily)) ? Math.max(0, Math.min(2000, Math.round(Number(s.daily)))) : Number(process.env.PICTURE_LABEL_DAILY_LIMIT || 100);
  return { on: s.on !== false, daily, per_order: Number.isFinite(Number(s.per_order)) ? Math.max(1, Math.min(12, Math.round(Number(s.per_order)))) : 6 };
}
export async function savePicSettings(input = {}) {
  const cur = await picSettings();
  const next = { on: input.on === undefined ? cur.on : Boolean(input.on), daily: input.daily === undefined ? cur.daily : Number(input.daily), per_order: input.per_order === undefined ? cur.per_order : Number(input.per_order) };
  if (!(next.daily >= 0 && next.daily <= 2000) || !(next.per_order >= 1 && next.per_order <= 12)) throw bad("Daily limit 0–2000 pictures; per order 1–12.");
  await setMeta("pic_settings", JSON.stringify(next));
  return picSettings();
}
const dayKey = () => `pic_ai:${new Date(Date.now() + 3600e3).toISOString().slice(0, 10)}`;
export async function usage() { const k = dayKey(); const s = await picSettings(); return { used: Number((await getMeta([k]))[k] || 0), limit: s.daily, on: s.on }; }

// ---------- the order's pictures and designs ----------
/** Pictures on an order: "• name: url" lines in the details (samples "◦" are style references, never used). */
export function orderPictures(r) {
  const out = [];
  String(r?.details || "").replace(/^• (.+?): (https?:\/\/\S+)$/gm, (_, name, url) => { if (/\.(jpe?g|png|webp)(\?|$)/i.test(url) || /\.(jpe?g|png|webp)$/i.test(name) || !/\.(pdf|svg|gif|docx?)(\?|$)/i.test(url)) out.push({ name: name.trim(), url }); return _; });
  return out.slice(0, 12);
}
/** The customer's words (after the question line, up to the files list), as the admin studio reads them. */
export function orderWords(r) {
  const L = String(r?.details || "").split("\n");
  let start = -1, end = L.length;
  for (let i = 0; i < L.length; i++) if (/:\s*$/.test(L[i]) && (i === 0 || L[i - 1] === "") && !/^(ORDER|Extras|Size|Needed by|Colours|Style)/.test(L[i])) { start = i + 1; break; }
  if (start >= 0) for (let j = start; j < L.length; j++) if (/^(Files \(\d|Style samples they like)/.test(L[j])) { end = j; break; }
  return start >= 0 ? L.slice(start, end).join("\n").trim() : "";
}
const field = (r, label) => (String(r?.details || "").match(new RegExp(`^${label}:\\s*(.+)$`, "m")) || [])[1] || "";
/** The designs in the order: each post of a social pack (same split as the studio), otherwise one design. */
export function orderDesigns(r) {
  const words = orderWords(r);
  const context = [field(r, "What they sell"), field(r, "Business name"), r?.business || "", field(r, "Style / ideas")].join(" ");
  if (/social|monthly.*posts/i.test(r?.interest || "")) {
    const posts = words.split(/\s*(?:post\s*\d+\s*[:\-–.]|\n)\s*/i).map((x) => x.replace(/[.\s]+$/, "").trim()).filter((x) => x.length > 2);
    if (posts.length > 1) return posts.slice(0, 12).map((t, i) => ({ i, title: `Post ${i + 1}`, text: t, context }));
  }
  return [{ i: 0, title: r?.interest || "Design", text: words || context, context }];
}
export function topicOf(text, fallbackText = "") {
  const hit = (s) => { let best = null, n = 0; for (const [k, re] of Object.entries(TOPIC_WORDS)) { const m = String(s || "").match(new RegExp(re.source, "gi")); if (m && m.length > n) { best = k; n = m.length; } } return best; };
  return hit(text) || hit(fallbackText) || null;
}
const words = (s) => new Set(String(s || "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((w) => w.length > 3));

// ---------- image size (from the file's own header, no extra library) ----------
export function imageSize(buf) {
  try {
    if (buf[0] === 0x89 && buf[1] === 0x50) return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
    if (buf[0] === 0xff && buf[1] === 0xd8) {
      let i = 2;
      while (i < buf.length) { if (buf[i] !== 0xff) { i++; continue; } const m = buf[i + 1], len = buf.readUInt16BE(i + 2); if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) }; i += 2 + len; }
    }
    if (buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") {
      const c = buf.toString("ascii", 12, 16);
      if (c === "VP8X") return { w: 1 + buf.readUIntLE(24, 3), h: 1 + buf.readUIntLE(27, 3) };
      if (c === "VP8 ") return { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff };
      if (c === "VP8L") { const b = buf.readUInt32LE(21); return { w: 1 + (b & 0x3fff), h: 1 + ((b >> 14) & 0x3fff) }; }
    }
  } catch { /* unknown */ }
  return null;
}
/** Quality 0–1 from the AI's view (sharp, bright, centred) and the real size. */
export function qualityScore(qa = {}, size = null) {
  const n = (v) => (Number.isFinite(Number(v)) ? Math.max(0, Math.min(1, Number(v))) : 0.5);
  const px = size ? Math.min(size.w, size.h) : 0;
  const big = !size ? 0.5 : px >= 1000 ? 1 : px >= 700 ? 0.8 : px >= 450 ? 0.55 : 0.25;
  return Math.round((n(qa.sharp) * 0.35 + n(qa.bright) * 0.2 + n(qa.centred) * 0.25 + big * 0.2) * 100) / 100;
}

// ---------- labelling ----------
const PROMPT = (list) => `PICTURE LABELS
You are sorting a customer's uploaded pictures for a flyer designer in Nigeria. For EACH picture (in order), reply with JSON only:
{"pictures":[{"n":1,"label":"<one of: ${LABELS.join(", ")}>","description":"<max 12 words: what is in it>","confidence":0.0-1.0,"sharp":0.0-1.0,"bright":0.0-1.0,"centred":0.0-1.0}]}
- label "logo" for any logo or brand mark (even on a plain background); "screenshot" for phone or computer screenshots (chats, apps, websites); "document" for receipts, letters, IDs, price lists photographed as paper.
- "centred": how cleanly the main subject is centred or cut out (1 = clean, centred, plain background).
- Describe what you see only: never names of people, phone numbers or other personal details.
Pictures: ${list.map((p, i) => `${i + 1}. file name "${String(p.name).slice(0, 60)}"`).join("; ")}`;

const LOCKS = new Map();
/** Label the order's pictures that aren't labelled yet (one AI call). Returns { labelled, skipped, error? }. */
export async function labelOrderPictures(r, { budgetMs = 40000 } = {}) {
  await schema();
  const pics = orderPictures(r);
  if (!pics.length) return { labelled: 0, skipped: 0 };
  const have = new Set((await q(`SELECT url FROM picture_labels WHERE url = ANY($1)`, [pics.map((p) => p.url)])).map((x) => x.url));
  const s = await picSettings();
  let todo = pics.filter((p) => !have.has(p.url)).slice(0, s.per_order);
  if (!todo.length) return { labelled: 0, skipped: 0 };
  if (!s.on) return { labelled: 0, skipped: todo.length, error: "Picture labelling is switched off in Settings." };
  const u = await usage();
  if (u.used + todo.length > u.limit) return { labelled: 0, skipped: todo.length, error: `Today's picture labelling limit (${u.limit}) is used up. It resets tomorrow.` };
  // Read each picture (files that failed the upload checks or aren't images are never read or sent).
  const read = await Promise.all(todo.map(async (p) => ({ p, img: await readImageForAi(p.url).catch(() => null) })));
  const ok = read.filter((x) => x.img);
  if (!ok.length) return { labelled: 0, skipped: todo.length, error: "The pictures couldn't be read." };
  const { pickProvider, ensureAiBackup } = await import("./providers.mjs");
  await ensureAiBackup?.().catch(() => {});
  const provider = pickProvider();
  if (!provider) return { labelled: 0, skipped: ok.length, error: "No AI key is set up." };
  await setMeta(dayKey(), String(u.used + ok.length)); // counted before the call, so a failed call can't be retried for free in a loop
  let j;
  try {
    const out = await provider.call(provider.start([{ role: "user", content: PROMPT(ok.map((x) => x.p)), images: ok.map((x) => x.img) }]), "You label pictures. Reply with JSON only.", [], budgetMs, { maxTokens: 1500, attemptMs: budgetMs - 1500 });
    const t = String(out.text || "");
    j = JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1));
  } catch (e) {
    console.error("picture labelling failed", e?.message);
    return { labelled: 0, skipped: ok.length, error: "The AI couldn't label the pictures right now." };
  }
  const list = Array.isArray(j?.pictures) ? j.pictures : [];
  let n = 0;
  for (let i = 0; i < ok.length; i++) {
    const a = list.find((x) => Number(x?.n) === i + 1) || list[i];
    if (!a) continue;
    const label = LABELS.includes(String(a.label || "").toLowerCase()) ? String(a.label).toLowerCase() : "other";
    const size = imageSize(Buffer.from(ok[i].img.data, "base64"));
    const quality = { sharp: Number(a.sharp) || 0, bright: Number(a.bright) || 0, centred: Number(a.centred) || 0, w: size?.w || null, h: size?.h || null };
    await q(`INSERT INTO picture_labels (url, request_id, name, label, description, confidence, quality, score) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
      ON CONFLICT (url) DO NOTHING`, [ok[i].p.url, r.id, String(ok[i].p.name).slice(0, 80), label, String(a.description || "").replace(/[<>]/g, "").slice(0, 120),
      Math.max(0, Math.min(1, Number(a.confidence) || 0.5)), JSON.stringify(quality), qualityScore(quality, size)]);
    n++;
  }
  return { labelled: n, skipped: todo.length - n };
}
export async function labelsFor(urls) {
  await schema();
  if (!urls.length) return {};
  return Object.fromEntries((await q(`SELECT url, name, label, description, confidence, quality, score, manual FROM picture_labels WHERE url = ANY($1)`, [urls])).map((x) => [x.url, x]));
}
/** Re-label a picture by hand (always wins over the AI, and is reused everywhere). */
export async function setLabel(url, label, requestId = null) {
  await schema();
  const l = String(label || "").toLowerCase().trim().replace(/[^a-z &-]/g, "").slice(0, 30);
  if (!l) throw bad("Choose a label.");
  await q(`INSERT INTO picture_labels (url, request_id, label, manual, source, confidence, score) VALUES ($1,$2,$3,true,'manual',1,0.6)
    ON CONFLICT (url) DO UPDATE SET label = $3, manual = true, source = 'manual', confidence = 1, updated_at = now()`, [String(url), requestId, l]);
}

// ---------- matching ----------
function fit(label, topic) { if (!topic || !label) return 0; if (label === topic) return 3; if ((FAMILY[topic] || []).includes(label) || (FAMILY[label] || []).includes(topic)) return 1.5; return 0; }
/** Choose a main picture for each design. Pure: give it the pictures (with labels), the designs and the saved state. */
export function matchDesigns(pics, designs, saved = {}) {
  const rules = saved.rules || {}, manual = Object.fromEntries((saved.designs || []).filter((d) => d.manual && pics.some((p) => p.url === d.url)).map((d) => [d.i, d]));
  const usable = pics.filter((p) => p.label && !NOT_MAIN.has(p.label));
  const labelled = pics.some((p) => p.label);
  const usedFor = {}; // topic → urls already given to a design (to rotate)
  return designs.map((d) => {
    const topic = topicOf(d.text, d.context);
    const label = topic ? topic.replace(/&/g, "and") : "";
    const post = /^Post \d+$/.test(d.title), noun = post ? d.title.toLowerCase() : String(d.title || "design").toLowerCase().replace(/\s*designs?$/, "") || "design";
    const what = post ? (topic ? `${noun} (${topic})` : noun) : topic ? `the ${topic} ${noun}` : `your ${noun}`;
    if (manual[d.i]) return { ...d, topic, url: manual[d.i].url, label: pics.find((p) => p.url === manual[d.i].url)?.label || "", confidence: "high", manual: true, why: "Chosen by hand", what };
    if (topic && rules[topic] && pics.some((p) => p.url === rules[topic])) return { ...d, topic, url: rules[topic], label: pics.find((p) => p.url === rules[topic])?.label || "", confidence: "high", manual: true, why: `Always used for ${topic} (chosen by hand)`, what };
    if (!labelled) return { ...d, topic, url: null, confidence: "ask", why: "The pictures aren't labelled yet, so we ask which one to use", what };
    const fname = words(d.text);
    const scored = usable.map((p) => {
      const lab = fit(p.label, topic);
      const desc = [...words(p.description)].filter((w) => fname.has(w)).length * 0.8;
      const file = [...words(p.name)].filter((w) => fname.has(w) || (topic && w.includes(topic.split(" ")[0]))).length * 0.6;
      return { p, m: lab + Math.min(2, desc) + Math.min(1.2, file) };
    });
    const matches = scored.filter((x) => x.m >= 1.2).sort((a, b) => b.m - a.m || (b.p.score || 0) - (a.p.score || 0));
    if (matches.length) {
      const top = matches.filter((x) => x.m >= matches[0].m - 0.6).sort((a, b) => (b.p.score || 0) - (a.p.score || 0));
      const key = topic || "_";
      const seen = usedFor[key] || (usedFor[key] = []);
      const pick = top.find((x) => !seen.includes(x.p.url)) || top[seen.length % top.length];
      seen.push(pick.p.url);
      const strong = pick.m >= 3 && (pick.p.confidence ?? 0.5) >= 0.6;
      const shared = top.length < seen.length; // more designs on this topic than matching pictures
      return { ...d, topic, url: pick.p.url, label: pick.p.label, confidence: shared ? "medium" : strong ? "high" : "medium",
        why: `${pick.p.label === topic ? `Labelled "${pick.p.label}"` : `Close match ("${pick.p.label}")`} for ${topic ? `"${topic}" in the words` : "the words"}${top.length > 1 ? `; best quality of ${top.length}` : ""}${shared ? "; same picture as another design" : ""}`, what };
    }
    const best = usable.slice().sort((a, b) => (b.score || 0) - (a.score || 0))[0];
    if (!best) return { ...d, topic, url: null, confidence: "ask", why: "Only logos, screenshots or documents were sent", what };
    return { ...d, topic, url: best.url, label: best.label, confidence: "low", why: `Nothing labelled ${topic ? `"${topic}"` : "for these words"}; best-quality picture instead`, what };
  });
}
/** Label (if needed) and match an order's pictures; saves desk.pictures. Manual picks and rules are kept. */
export async function runMatching(id, { label = true } = {}) {
  if (LOCKS.get(id)) return LOCKS.get(id);
  const p = (async () => {
    let r = await getRequest(Number(id));
    if (!r) throw bad("Not found", 404);
    const pics0 = orderPictures(r);
    if (!pics0.length) return { designs: [], pictures: [] };
    const lab = label ? await labelOrderPictures(r) : { labelled: 0 };
    const labels = await labelsFor(pics0.map((x) => x.url));
    const pics = pics0.map((x) => ({ ...x, ...(labels[x.url] || {}), name: x.name }));
    const saved = r.desk?.pictures || {};
    const designs = matchDesigns(pics, orderDesigns(r), saved).map(({ text, context, ...d }) => d);
    const state = { at: new Date().toISOString(), rules: saved.rules || {}, designs, note: lab.error || "" };
    await q(`UPDATE customer_requests SET desk = jsonb_set(desk, '{pictures}', $2::jsonb) WHERE id = $1`, [r.id, JSON.stringify(state)]);
    return { ...state, pictures: pics };
  })();
  LOCKS.set(id, p);
  try { return await p; } finally { LOCKS.delete(id); }
}
/** A manual choice (admin or customer): wins over the AI; remember=true keeps it for every design on that topic. */
export async function choosePicture(id, i, url, { remember = false, by = "admin" } = {}) {
  const r = await getRequest(Number(id));
  if (!r) throw bad("Not found", 404);
  if (!orderPictures(r).some((p) => p.url === url)) throw bad("That picture isn't on this order.");
  const saved = r.desk?.pictures || { designs: [], rules: {} };
  const designs = (saved.designs || []).map((d) => (d.i === Number(i) ? { ...d, url, manual: true, by } : d));
  if (!designs.some((d) => d.i === Number(i))) designs.push({ i: Number(i), url, manual: true, by });
  const topic = designs.find((d) => d.i === Number(i))?.topic;
  const rules = { ...(saved.rules || {}) };
  if (remember && topic) rules[topic] = url;
  await q(`UPDATE customer_requests SET desk = jsonb_set(desk, '{pictures}', $2::jsonb) WHERE id = $1`, [r.id, JSON.stringify({ ...saved, designs, rules })]);
  return runMatching(r.id, { label: false });
}
/** What the admin and the customer see: designs with their picture, the alternatives, and what needs a choice. */
export async function pictureView(id) {
  const r = await getRequest(Number(id));
  if (!r) throw bad("Not found", 404);
  const pics0 = orderPictures(r);
  const labels = await labelsFor(pics0.map((x) => x.url));
  const pictures = pics0.map((x) => ({ url: x.url, name: x.name, ...(labels[x.url] ? { label: labels[x.url].label, description: labels[x.url].description, confidence: labels[x.url].confidence, score: labels[x.url].score, manual: labels[x.url].manual } : {}) }));
  const designs = (r.desk?.pictures?.designs || []);
  const counts = {}; for (const d of designs) if (d.url) counts[d.url] = (counts[d.url] || 0) + 1;
  const ask = designs.filter((d) => !d.manual && (d.confidence === "low" || d.confidence === "ask" || (counts[d.url] > 1 && d.confidence !== "high")));
  return { pictures, designs, rules: r.desk?.pictures?.rules || {}, ask: ask.map((d) => d.i), note: r.desk?.pictures?.note || "", usage: await usage() };
}

// 🗄️ Lets a restore create these tables before putting rows back.
export const ensureTables = () => schema();
