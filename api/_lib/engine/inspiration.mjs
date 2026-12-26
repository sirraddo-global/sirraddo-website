// 🖼 Inspiration library (Phase 15c): designs YOU admire, saved privately for your own reference. Nothing is ever
// fetched or crawled: only what you add yourself (a picture, or a link kept as a note). Pictures are stored in private
// storage (never at a public address), are never shown to customers and never go into a design or an export.
// For each picture the AI writes STYLE NOTES in words and numbers (layout, hierarchy, palette, mood, font style mapped
// to our own fonts, spacing, shapes, photo treatment, amount of text, what makes it work). A new Look is built from
// those notes only — never from the picture — and starts as Draft until you test and approve it.
// Customers' own references (with an order) are kept with that order only and deleted after the retention period.
import { createHash } from "node:crypto";
import { q, ensureSchema, getMeta, setMeta } from "../store.mjs";
import { putPrivateFile, getPrivateFile, deletePrivateFile } from "../platform.mjs";
import { pickProvider, friendlyAiError } from "../providers.mjs";
import { LAYOUT_FONTS } from "../layout-ai.mjs";
import { checkPhoto, makeCopies } from "../menuphotos.mjs";
import { fingerprint, similarity } from "./similar.mjs";
import { PATTERNS, SHAPES, PHOTO_STYLES, saveLook, getLooks } from "./looks.mjs";

export const CATEGORIES = ["Flyer", "Social post", "WhatsApp status", "Menu / price list", "Business card", "Logo", "Letterhead", "Banner", "Invitation", "Label", "Certificate", "Website", "Other"];
export const LICENCES = { style: "Style reference only (default)", own: "My own design", bought: "Purchased template (terms below)", free: "Free licence (terms below)" };
export const DEFAULTS = { aiDaily: 30, threshold: 0.86, customerRefDays: 90, inboxDays: 30 };
const bad = (m, s = 400) => Object.assign(new Error(m), { status: s });
const clip = (v, n) => String(v ?? "").replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
const clipText = (v, n) => String(v ?? "").replace(/[\u0000-\u0009\u000b-\u001f<>]/g, " ").trim().slice(0, n);

let ready = null;
async function schema() {
  await ensureSchema();
  ready ||= q(`CREATE TABLE IF NOT EXISTS inspirations (
    id SERIAL PRIMARY KEY, request_id INTEGER, title TEXT NOT NULL DEFAULT '', category TEXT NOT NULL DEFAULT '', tags TEXT NOT NULL DEFAULT '', my_notes TEXT NOT NULL DEFAULT '',
    link TEXT NOT NULL DEFAULT '', licence TEXT NOT NULL DEFAULT 'style', licence_terms TEXT NOT NULL DEFAULT '', image_key TEXT, thumb_key TEXT, image_hash TEXT, fp JSONB,
    notes JSONB, status TEXT NOT NULL DEFAULT 'inbox', source TEXT NOT NULL DEFAULT 'upload', look_key TEXT, by_name TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`, [])
    .then(() => q(`CREATE INDEX IF NOT EXISTS inspirations_req ON inspirations (request_id, created_at DESC)`, [])).catch((e) => { ready = null; throw e; });
  return ready;
}
export async function inspSettings() {
  let s = {}; try { s = JSON.parse((await getMeta(["insp_settings"])).insp_settings || "{}") || {}; } catch { s = {}; }
  const out = { ...DEFAULTS };
  for (const k of Object.keys(DEFAULTS)) if (Number.isFinite(Number(s[k]))) out[k] = Number(s[k]);
  out.threshold = Math.min(0.99, Math.max(0.6, out.threshold));
  return out;
}
export async function saveInspSettings(input = {}) {
  const cur = await inspSettings();
  for (const k of Object.keys(DEFAULTS)) if (k in input && Number.isFinite(Number(input[k]))) cur[k] = Number(input[k]);
  await setMeta("insp_settings", JSON.stringify(cur));
  return inspSettings();
}

const view = (r) => r && ({ id: r.id, request_id: r.request_id, title: r.title, category: r.category, tags: r.tags, my_notes: r.my_notes, link: r.link, licence: r.licence, licence_terms: r.licence_terms,
  has_image: Boolean(r.image_key), notes: r.notes, status: r.status, source: r.source, look_key: r.look_key, created_at: r.created_at, updated_at: r.updated_at });

/** Adds a reference: a picture (checked, made smaller, location data removed, stored privately) and/or a link kept as a note. */
export async function addInspiration({ image, title, category, tags, my_notes, link, licence, licence_terms, source = "upload", requestId = null, by = "" } = {}) {
  await schema();
  let image_key = null, thumb_key = null, image_hash = null, fp = null;
  if (image) {
    const buf = Buffer.isBuffer(image) ? image : Buffer.from(String(image).replace(/^data:[^,]*,/, ""), "base64");
    checkPhoto(buf); // a real JPG/PNG/WebP, not too big, not too small
    image_hash = createHash("sha1").update(buf).digest("hex");
    // The same picture again (tapped twice, or sent twice): keep the one we have.
    const same = (await q(`SELECT * FROM inspirations WHERE image_hash = $1 AND request_id IS NOT DISTINCT FROM $2 LIMIT 1`, [image_hash, requestId]))[0];
    if (same) return { ...view(same), duplicate: true };
    const c = await makeCopies(buf); // ≤1400 px WebP, no hidden data
    image_key = await putPrivateFile(`inspiration/${requestId ? "order-" + requestId : "library"}/large`, c.large.buf, "image/webp");
    thumb_key = await putPrivateFile(`inspiration/${requestId ? "order-" + requestId : "library"}/thumb`, c.thumb.buf, "image/webp");
    fp = await fingerprint(c.thumb.buf).catch(() => null);
  }
  const ln = clip(link, 500);
  if (ln && !/^https?:\/\/[^\s]+$/i.test(ln)) throw bad("A link must start with http:// or https://");
  if (!image && !ln) throw bad("Add a picture (screenshot) or a link.");
  const lic = LICENCES[licence] ? licence : "style";
  // Nearly the same picture (resized or re-saved): also a duplicate.
  if (fp) {
    const near = (await q(`SELECT * FROM inspirations WHERE fp IS NOT NULL AND request_id IS NOT DISTINCT FROM $1`, [requestId])).find((r) => similarity(fp, r.fp) >= DUP_SCORE);
    if (near) { for (const k of [image_key, thumb_key]) if (k) await deletePrivateFile(k).catch(() => {}); return { ...view(near), duplicate: true }; }
  }
  const rows = await q(`INSERT INTO inspirations (request_id, title, category, tags, my_notes, link, licence, licence_terms, image_key, thumb_key, image_hash, fp, status, source, by_name)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13,$14,$15) RETURNING *`,
    [requestId, clip(title, 120), CATEGORIES.includes(category) ? category : "", clip(tags, 200), clipText(my_notes, 2000), ln, lic, clipText(licence_terms, 1000), image_key, thumb_key, image_hash, fp ? JSON.stringify(fp) : null,
      title && category ? "ready" : "inbox", clip(source, 20), clip(by, 60)]);
  return view(rows[0]);
}
export async function listInspirations({ status = "", requestId = null } = {}) {
  await schema();
  const rows = requestId ? await q(`SELECT * FROM inspirations WHERE request_id = $1 ORDER BY created_at DESC`, [requestId])
    : await q(`SELECT * FROM inspirations WHERE request_id IS NULL ${status === "inbox" ? "AND status = 'inbox'" : status === "library" ? "AND status <> 'inbox'" : ""} ORDER BY created_at DESC LIMIT 300`, []);
  return rows.map(view);
}
async function one(id) { await schema(); const r = (await q(`SELECT * FROM inspirations WHERE id = $1`, [Number(id)]))[0]; if (!r) throw bad("That reference wasn't found.", 404); return r; }
export async function updateInspiration(id, input = {}) {
  const r = await one(id);
  const notes = input.notes && typeof input.notes === "object" ? cleanNotes(input.notes) : r.notes;
  const title = "title" in input ? clip(input.title, 120) : r.title, category = "category" in input && (CATEGORIES.includes(input.category) || input.category === "") ? input.category : r.category;
  const status = r.status === "inbox" && title && category ? "ready" : r.status;
  const rows = await q(`UPDATE inspirations SET title = $2, category = $3, tags = $4, my_notes = $5, licence = $6, licence_terms = $7, notes = $8::jsonb, status = $9, updated_at = now() WHERE id = $1 RETURNING *`,
    [r.id, title, category, "tags" in input ? clip(input.tags, 200) : r.tags, "my_notes" in input ? clipText(input.my_notes, 2000) : r.my_notes, LICENCES[input.licence] ? input.licence : r.licence,
      "licence_terms" in input ? clipText(input.licence_terms, 1000) : r.licence_terms, notes ? JSON.stringify(notes) : null, status]);
  return view(rows[0]);
}
const DUP_SCORE = 0.97;
/** 🧹 The library's duplicates: groups of the same (or nearly the same) picture; the oldest of each is kept. */
export async function findDuplicates() {
  await schema();
  const rows = await q(`SELECT id, title, image_hash, fp, created_at FROM inspirations WHERE request_id IS NULL AND (image_hash IS NOT NULL OR fp IS NOT NULL) ORDER BY created_at, id`, []);
  const keep = [], extra = [];
  for (const r of rows) {
    const twin = keep.find((k) => (r.image_hash && k.image_hash === r.image_hash) || (r.fp && k.fp && similarity(r.fp, k.fp) >= DUP_SCORE));
    if (twin) extra.push({ id: r.id, keep: twin.id }); else keep.push(r);
  }
  return { extra, groups: new Set(extra.map((x) => x.keep)).size };
}
export async function removeDuplicates() {
  const { extra } = await findDuplicates();
  for (const x of extra) await deleteInspiration(x.id).catch(() => {});
  return { removed: extra.length };
}
export async function deleteInspiration(id) {
  const r = await one(id);
  for (const k of [r.image_key, r.thumb_key]) if (k) await deletePrivateFile(k).catch(() => {});
  await q(`DELETE FROM inspirations WHERE id = $1`, [r.id]);
  return { ok: true };
}
/** The small picture, for the admin page only (sent through the logged-in API, never a public address). */
export async function inspirationImage(id, large = false) {
  const r = await one(id);
  const f = await getPrivateFile(large ? r.image_key : r.thumb_key);
  return f ? `data:${f.type || "image/webp"};base64,${Buffer.from(f.data).toString("base64")}` : null;
}

// ---------- style notes ----------
const HEX = /^#[0-9a-f]{6}$/i;
const pickFont = (f, d) => (LAYOUT_FONTS[f] ? f : d);
/** Keeps only style words and numbers (no quoted text from the picture, no names). */
export function cleanNotes(n = {}) {
  const words = (v, k) => clip(String(v ?? "").replace(/["“”'‘’][^"“”'‘’]{0,80}["“”'‘’]/g, "").replace(/@\w+|https?:\/\/\S+/g, ""), k);
  const num = (v, lo, hi, d) => { const x = Number(v); return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d; };
  return {
    layout: words(n.layout, 400), hierarchy: words(n.hierarchy, 300),
    palette: (Array.isArray(n.palette) ? n.palette : []).map((p) => (typeof p === "string" ? { hex: p, role: "" } : { hex: p?.hex, role: words(p?.role, 30) })).filter((p) => HEX.test(String(p.hex || "").trim())).slice(0, 6).map((p) => ({ hex: p.hex.trim().toUpperCase(), role: p.role })),
    mood: (Array.isArray(n.mood) ? n.mood : String(n.mood || "").split(",")).map((m) => words(m, 24).toLowerCase()).filter(Boolean).slice(0, 8),
    fonts: { headline: pickFont(n.fonts?.headline, "Montserrat"), body: pickFont(n.fonts?.body, "Inter"), style: words(n.fonts?.style, 120), upper: Boolean(n.fonts?.upper) },
    spacing: ["generous", "balanced", "tight"].includes(n.spacing) ? n.spacing : "balanced", margin: num(n.margin, 3, 14, 7), headline: num(n.headline, 0.7, 1.4, 1), price: num(n.price, 0.7, 1.5, 1), dark: num(n.dark, 0, 1, 0.5),
    shapes: (Array.isArray(n.shapes) ? n.shapes : []).filter((s) => SHAPES.includes(s)).slice(0, 4), pattern: PATTERNS.includes(n.pattern) ? n.pattern : "none",
    photo: (Array.isArray(n.photo) ? n.photo : [n.photo]).filter((s) => PHOTO_STYLES.includes(s)).slice(0, 3), text_amount: ["little", "medium", "lots"].includes(n.text_amount) ? n.text_amount : "medium",
    works: words(n.works, 400),
  };
}
const SYSTEM = `You are a senior graphic designer. You study a design's STYLE and describe it in words and numbers so another designer can make an ORIGINAL design in a similar style.
Describe only the style. NEVER copy or mention any text, business names, brand names, logos, slogans, phone numbers, people, characters or artwork from the picture.
Map the type to the closest of OUR fonts: ${Object.keys(LAYOUT_FONTS).join(", ")}.
Reply with ONLY this JSON:
{"layout":"grid and where the parts sit (photo, headline, offer, contact), in plain words","hierarchy":"what is biggest to smallest","palette":[{"hex":"#RRGGBB","role":"background|main|accent|text"}],
"mood":["3-6 words"],"fonts":{"headline":"one of our fonts","body":"one of our fonts","style":"e.g. condensed bold capitals","upper":true|false},"spacing":"generous|balanced|tight","margin":7,
"headline":1.0,"price":1.0,"dark":0.5,"shapes":[from: ${SHAPES.join(", ")}],"pattern":"one of: ${PATTERNS.join(", ")}","photo":[from: ${PHOTO_STYLES.join(", ")}],"text_amount":"little|medium|lots","works":"what makes it work, in one or two sentences"}
margin = page margin in percent (3-14); headline and price = how big they are compared with a normal flyer (0.7-1.4); dark = how dark the background is (0 light - 1 dark).`;

const dayKey = () => `insp_ai:${new Date().toISOString().slice(0, 10)}`;
export async function aiUsage() { const s = await inspSettings(); const k = dayKey(); return { used: Number((await getMeta([k]))[k] || 0), limit: s.aiDaily }; }
/** The AI's style notes for one reference (cached: the same picture is never analysed twice). */
export async function analyseInspiration(id, budgetMs = 45000) {
  const r = await one(id);
  if (!r.image_key) throw bad("This one has no picture yet. Upload a screenshot so the AI can study it.");
  if (r.image_hash) {
    const same = (await q(`SELECT notes FROM inspirations WHERE image_hash = $1 AND notes IS NOT NULL AND id <> $2 LIMIT 1`, [r.image_hash, r.id]))[0];
    if (same) { await q(`UPDATE inspirations SET notes = $2::jsonb, updated_at = now() WHERE id = $1`, [r.id, JSON.stringify(same.notes)]); return { item: view(await one(id)), cached: true, usage: await aiUsage() }; }
  }
  const use = await aiUsage();
  if (use.used >= use.limit) throw bad(`Today's style-analysis limit (${use.limit}) is used up. It resets tomorrow (change it in Settings → Design engine).`, 429);
  const provider = pickProvider();
  if (!provider) throw bad("No AI is set up yet (Admin → Settings → Keys & connections).");
  const f = await getPrivateFile(r.image_key);
  if (!f) throw bad("The picture couldn't be read.");
  try {
    const out = await provider.call(provider.start([{ role: "user", content: "STYLE NOTES for this design (style only, no text from it).", images: [{ mime: f.type || "image/webp", data: Buffer.from(f.data).toString("base64") }] }]), SYSTEM, [], budgetMs, { maxTokens: 1500 });
    await setMeta(dayKey(), String(use.used + 1));
    const t = String(out.text || "");
    let j; try { j = JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)); } catch { throw bad("The AI didn't return usable notes. Please try again."); }
    const notes = cleanNotes(j);
    await q(`UPDATE inspirations SET notes = $2::jsonb, status = CASE WHEN status = 'inbox' AND title <> '' AND category <> '' THEN 'ready' ELSE status END, updated_at = now() WHERE id = $1`, [r.id, JSON.stringify(notes)]);
    return { item: view(await one(id)), cached: false, usage: { used: use.used + 1, limit: use.limit } };
  } catch (e) {
    if (e.status) throw e;
    throw bad(friendlyAiError(e));
  }
}

// ---------- notes → a Look (never the picture) ----------
const lumOf = (h) => { const v = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
const sat = (h) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255); return Math.max(r, g, b) - Math.min(r, g, b); };
export function lookFromNotes(notes, { key, name, tags = [] }) {
  const n = cleanNotes(notes || {});
  const cols = n.palette.map((p) => p.hex);
  if (cols.length < 2) throw bad("The notes need at least 2 colours (hex) to make a look.");
  const byLum = [...cols].sort((a, b) => lumOf(a) - lumOf(b));
  const dark = byLum[0], light = lumOf(byLum[byLum.length - 1]) > 0.6 ? byLum[byLum.length - 1] : "#FAFAF7";
  const accent = cols.filter((c) => c !== dark && c !== light).sort((a, b) => sat(b) - sat(a))[0] || byLum[Math.floor(byLum.length / 2)];
  const head = n.fonts.headline, body = n.fonts.body === head ? "Inter" : n.fonts.body;
  return {
    key, name, tags: [...new Set([...n.mood, ...tags.map((t) => String(t).toLowerCase())])].slice(0, 20), status: "draft",
    fonts: [{ head, hw: 800, body, bw: 500, upper: n.fonts.upper }, { head, hw: 800, body: "Inter", bw: 400, upper: n.fonts.upper }],
    palettes: [{ dark, accent, light, ink: "#1F2937" }, { dark: accent && lumOf(accent) < 0.2 ? accent : dark, accent: lumOf(accent) < 0.2 ? light : accent, light, ink: "#1F2937" }],
    margin: n.spacing === "generous" ? Math.max(n.margin, 8) : n.spacing === "tight" ? Math.min(n.margin, 5) : n.margin, headline: n.headline, price: n.price, dark: n.dark,
    shapes: n.shapes.length ? n.shapes : ["line"], pattern: n.pattern, photo: n.photo.length ? n.photo : ["rect", "rounded"],
  };
}
/** Make a Look (Draft) from a reference's notes. Purchased templates: notes only, never the file (you confirm). */
export async function makeLook(id, { confirmLicence = false } = {}) {
  const r = await one(id);
  if (!r.notes) throw bad("Analyse it first (or write the notes): the look is made from the notes.");
  if (r.licence === "bought" && !confirmLicence) throw bad("This is a purchased template. Only its style notes are used (never the file, words or pictures). Confirm to go on.", 409);
  const key = r.look_key || `insp-${r.id}`;
  const look = lookFromNotes(r.notes, { key, name: (r.title || `Reference ${r.id}`) + " (style)", tags: [r.category, ...String(r.tags || "").split(",")].filter(Boolean) });
  const existing = (await getLooks()).find((L) => L.key === key);
  await saveLook({ ...look, status: existing?.status === "approved" ? "approved" : "draft", from: `inspiration #${r.id}` });
  await q(`UPDATE inspirations SET look_key = $2, updated_at = now() WHERE id = $1`, [r.id, key]);
  return { look: (await getLooks()).find((L) => L.key === key), item: view(await one(id)) };
}

// ---------- similarity against every saved reference ----------
/** For each picture (JPEG/PNG/WebP data or buffer): the closest saved reference and whether it is too close. */
export async function checkSimilar(images, { requestId = null } = {}) {
  await schema();
  const s = await inspSettings();
  const refs = (await q(`SELECT id, title, fp, request_id FROM inspirations WHERE fp IS NOT NULL AND (request_id IS NULL OR request_id = $1)`, [requestId])).filter((r) => r.fp);
  const out = [];
  for (const img of images.slice(0, 16)) {
    try {
      const buf = Buffer.isBuffer(img) ? img : Buffer.from(String(img || "").replace(/^data:[^,]*,/, ""), "base64");
      if (buf.length > 3 * 1024 * 1024) throw new Error("too big");
      const fp = await fingerprint(buf);
      let best = { score: 0, id: null, title: "" };
      for (const r of refs) { const sc = similarity(fp, r.fp); if (sc > best.score) best = { score: sc, id: r.id, title: r.request_id ? "the customer's reference" : r.title || `Reference ${r.id}` }; }
      out.push({ ...best, tooClose: best.score >= s.threshold });
    } catch { out.push({ score: 0, id: null, title: "", tooClose: false, error: true }); }
  }
  return { results: out, threshold: s.threshold, references: refs.length };
}

/** Customers' own references: deleted after the retention period (daily clean-up). Returns how many. */
export async function purgeCustomerRefs(now = new Date()) {
  await schema();
  const s = await inspSettings();
  const old = await q(`SELECT id FROM inspirations WHERE request_id IS NOT NULL AND created_at < $1::timestamptz - ($2 || ' days')::interval`, [now.toISOString(), String(s.customerRefDays)]);
  for (const r of old) await deleteInspiration(r.id).catch(() => {});
  return old.length;
}
/** Inbox items left without details for 30+ days: listed for you to delete (nothing is removed without you). */
export async function staleInbox() {
  await schema(); const s = await inspSettings();
  return (await q(`SELECT * FROM inspirations WHERE request_id IS NULL AND status = 'inbox' AND created_at < now() - ($1 || ' days')::interval ORDER BY created_at`, [String(s.inboxDays)])).map(view);
}

// 🗄️ Lets a restore create these tables before putting rows back.
export const ensureTables = () => schema();
