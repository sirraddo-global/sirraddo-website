// 🧑🏾 AI pictures for the design editor (admin only): people, scenes and backgrounds from a description, made with
// Google's Nano Banana image model on the Gemini key we already have (paid tier: about $0.034 a picture at 1K).
// Rules built in: never any words, letters or numbers in the picture (the real flyer text goes on top in the editor),
// any flyer, board or paper held in the picture is blank, no lookalikes of real people. Every picture is recorded
// (ai_pictures) so we always know which pictures were made by AI. Daily limit with a counter.
// If the Gemini key has no billing (free tier can't make pictures), the backup AI key from Admin → Settings → AI backup
// makes them instead: OpenRouter (Nano Banana through OpenRouter) or OpenAI (gpt-image-1-mini).
import { q, ensureSchema, getMeta, setMeta } from "./store.mjs";
import { putFile, readImageForAi } from "./platform.mjs";
import { ensureAiBackup } from "./providers.mjs";

export const IMAGE_MODELS = () => (process.env.GEMINI_IMAGE_MODEL || "gemini-nano-banana-2.1,gemini-2.5-flash-image").split(",").map((m) => m.trim()).filter(Boolean);
export const PICTURE_DAILY = () => Number(process.env.AI_PICTURE_DAILY_LIMIT || 40);
export const PRICE_USD = 0.034; // per 1K picture, for the counter (Google's price list, Dec 2026)
export const ASPECTS = ["1:1", "3:4", "4:3", "4:5", "9:16", "16:9", "2:3", "3:2"];

// Quick picks: each adds a few words to the description.
export const PICKS = {
  age: ["child", "teenager", "young adult (20s)", "adult (30s)", "middle-aged (40s-50s)", "elderly"],
  person: ["Nigerian woman", "Nigerian man", "Nigerian couple", "Nigerian family", "group of young Nigerians", "no people"],
  outfit: ["NYSC khaki uniform and green cap", "agbada", "ankara dress", "aso oke and gele", "kaftan", "school uniform", "office suit", "chef's white jacket", "nurse's uniform", "casual T-shirt and jeans", "graduation gown and cap", "wedding attire"],
  pose: ["standing, smiling at the camera", "holding a blank board up to the camera", "holding a blank flyer in both hands", "pointing to the side (space for text)", "thumbs up", "arms folded, confident", "sitting at a desk", "walking"],
  setting: ["plain studio background", "school gate", "busy Nigerian market", "modern office", "shop counter", "kitchen", "church hall", "outdoor garden", "Lagos street", "event hall with decorations"],
  shot: ["full body", "waist up", "close-up portrait", "natural daylight", "warm golden hour", "bright studio lighting", "phone-photo style"],
};

const RULES = `Make ONE photorealistic, professional, well-lit picture for a business flyer.
Absolute rules:
- NO text of any kind in the picture: no words, letters, numbers, logos, signs with writing, watermarks or captions.
- Nobody holds a flyer, board, card, paper or screen unless THE PICTURE below asks for it. If it does, it must be completely BLANK (plain white or plain colour), facing the camera, so a real design can be placed on it later.
- Do not depict any real, famous or identifiable person; everyone shown is a fictional person.
- Natural, respectful, dignified depiction of Nigerian people, accurate skin tones and correct hands and faces.`;

// Asks for a lookalike of a real, named person (refused before anything is sent).
const LOOKALIKE = /\b(look(s|ing)?\s+(just\s+)?like|lookalike|look-alike|resembl\w*|celebrit\w*|famous|deepfake|face of)\b/i;
export function checkDescription(text) {
  const t = String(text || "").trim();
  if (t.length < 3) return "Describe the picture first.";
  if (LOOKALIKE.test(t)) return "Pictures can't look like a real or famous person. Describe a fictional person instead (age, look, clothes, pose).";
  return null;
}
export function buildPrompt(description, picks = {}) {
  const extra = Object.keys(PICKS).map((k) => (PICKS[k].includes(picks?.[k]) ? picks[k] : "")).filter(Boolean);
  return `${RULES}\n\nTHE PICTURE: ${String(description || "").trim().slice(0, 1500)}${extra.length ? `\nAlso: ${extra.join(", ")}.` : ""}`;
}

let ready = null;
async function schema() {
  await ensureSchema();
  if (!ready) ready = (async () => {
    await q(`CREATE TABLE IF NOT EXISTS ai_pictures (id SERIAL PRIMARY KEY, url TEXT NOT NULL, prompt TEXT NOT NULL DEFAULT '', model TEXT NOT NULL DEFAULT '',
      kind TEXT NOT NULL DEFAULT 'new', parent_id INTEGER, aspect TEXT NOT NULL DEFAULT '', by_name TEXT NOT NULL DEFAULT '', created_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
  })().catch((e) => { ready = null; throw e; });
  await ready;
}
const dayKey = () => `ai_pics:${new Date().toISOString().slice(0, 10)}`;
export async function pictureUsage() {
  const k = dayKey(); const used = Number((await getMeta([k]))[k] || 0);
  return { used, limit: PICTURE_DAILY(), price_usd: PRICE_USD };
}

// One picture: { mime, data, model } or throws a friendly error. parts: [{ text }] or [{ inline_data }, { text }].
let geminiNoBilling = 0; // when Gemini said "billing needed", skip it for an hour
export function resetPictureServices() { geminiNoBilling = 0; }
async function oneImage(parts, aspect, ms) {
  const deadline = Date.now() + ms;
  let reason = "";
  if (process.env.GEMINI_API_KEY && Date.now() - geminiNoBilling > 3600_000) {
    try { return await geminiImage(parts, aspect, ms); }
    catch (e) { if (e.final && !e.billing) throw e; if (e.billing) geminiNoBilling = Date.now(); reason = e.message; }
  }
  const cfg = await ensureAiBackup().catch(() => null);
  const left = deadline - Date.now();
  if (cfg?.key && left > 5000) {
    if (/api\.openai\.com/.test(cfg.base || "")) return openaiImage(cfg, parts, aspect, left);
    if (/openrouter\.ai/.test(cfg.base || "")) return openrouterImage(cfg, parts, aspect, left);
  }
  if (reason) throw Object.assign(new Error(reason), { final: true });
  throw new Error("AI pictures need either billing on the Gemini key, or an OpenRouter or OpenAI key in Admin → Settings → AI backup.");
}
async function timed(url, opts, ms) {
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), ms);
  try { return await fetch(url, { ...opts, signal: ctrl.signal }); }
  catch (e) { throw new Error(e.name === "AbortError" ? "The picture took too long. Please try again." : "The picture service couldn't be reached. Please try again."); }
  finally { clearTimeout(t); }
}
const dataUrl = (u) => { const m = /^data:([\w/+.-]+);base64,(.+)$/.exec(String(u || "")); return m ? { mime: m[1], data: m[2] } : null; };

async function geminiImage(parts, aspect, ms) {
  let last = "";
  for (const model of IMAGE_MODELS()) {
    let res;
    try {
      res = await timed(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        method: "POST", headers: { "x-goog-api-key": process.env.GEMINI_API_KEY, "Content-Type": "application/json" },
        body: JSON.stringify({ contents: [{ role: "user", parts }], generationConfig: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio: aspect } } }),
      }, ms);
    } catch (e) { last = `${model}: ${e.message}`; continue; }
    if (res.status === 404 || res.status >= 500) { last = `${model}: ${res.status}`; continue; }
    const body = await res.text();
    if (res.status === 429 || /billing|FAILED_PRECONDITION|free tier|quota|limit: 0/i.test(res.ok ? "" : body)) throw Object.assign(new Error("Pictures need billing switched on for your Gemini key (Google AI Studio → Billing), or an OpenRouter or OpenAI key in Admin → Settings → AI backup."), { final: true, billing: true });
    if (!res.ok) throw Object.assign(new Error(`The picture service refused (${res.status}). Try again, or change the description.`), { final: true });
    const cand = JSON.parse(body).candidates?.[0];
    const img = (cand?.content?.parts || []).map((p) => p.inlineData || p.inline_data).find((d) => d?.data);
    if (!img) throw Object.assign(new Error(cand?.finishReason && cand.finishReason !== "STOP" ? "The picture service wouldn't make that picture (it may break its safety rules). Change the description." : "No picture came back. Try again or change the description."), { final: true });
    return { mime: img.mimeType || img.mime_type || "image/png", data: img.data, model };
  }
  console.error("gemini picture failed", last);
  throw new Error("The picture service is busy or not available right now. Please try again in a minute.");
}
// OpenRouter: chat completions with image output (Google's Nano Banana by default).
async function openrouterImage(cfg, parts, aspect, ms) {
  const model = process.env.PICTURE_OPENROUTER_MODEL || "google/gemini-2.5-flash-image";
  const content = parts.map((p) => (p.inline_data ? { type: "image_url", image_url: { url: `data:${p.inline_data.mime_type};base64,${p.inline_data.data}` } } : { type: "text", text: p.text }));
  const res = await timed(`${cfg.base.replace(/\/$/, "")}/chat/completions`, {
    method: "POST", headers: { Authorization: `Bearer ${cfg.key}`, "Content-Type": "application/json", "HTTP-Referer": "https://www.sirraddo.com.ng", "X-Title": "SIRRADDO" },
    body: JSON.stringify({ model, modalities: ["image", "text"], image_config: { aspect_ratio: aspect }, messages: [{ role: "user", content }] }),
  }, ms);
  const body = await res.text();
  if (res.status === 402) throw Object.assign(new Error("Your OpenRouter credit is used up. Add credit at openrouter.ai, then try again."), { final: true });
  if (!res.ok) { console.error("openrouter picture failed", res.status, body.slice(0, 300)); throw Object.assign(new Error(`The picture service (OpenRouter) refused (${res.status}). Try again or change the description.`), { final: true }); }
  const msg = JSON.parse(body).choices?.[0]?.message || {};
  const img = (msg.images || []).map((i) => dataUrl(i.image_url?.url || i.imageUrl?.url)).find(Boolean);
  if (!img) { console.error("openrouter picture: no image", String(msg.content || "").slice(0, 200)); throw Object.assign(new Error("No picture came back from the AI this time. Try again, or use 🎨 Card for this item."), { final: true }); }
  return { ...img, model: `openrouter:${model}` };
}
// OpenAI: the Images API (gpt-image-1-mini by default); edits send the picture as a file.
async function openaiImage(cfg, parts, aspect, ms) {
  const model = process.env.PICTURE_OPENAI_MODEL || "gpt-image-1-mini";
  const [w, h] = aspect.split(":").map(Number);
  const size = w === h ? "1024x1024" : w < h ? "1024x1536" : "1536x1024";
  const prompt = parts.filter((p) => p.text).map((p) => p.text).join("\n").slice(0, 30000);
  const src = parts.find((p) => p.inline_data);
  let res;
  const headers = { Authorization: `Bearer ${cfg.key}` };
  if (src) {
    const form = new FormData();
    form.append("model", model); form.append("prompt", prompt); form.append("size", size); form.append("quality", "medium");
    form.append("image", new Blob([Buffer.from(src.inline_data.data, "base64")], { type: src.inline_data.mime_type }), "picture." + (src.inline_data.mime_type.split("/")[1] || "png"));
    res = await timed("https://api.openai.com/v1/images/edits", { method: "POST", headers, body: form }, ms);
  } else {
    res = await timed("https://api.openai.com/v1/images/generations", { method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify({ model, prompt, size, quality: "medium", n: 1 }) }, ms);
  }
  const body = await res.text();
  if (!res.ok) {
    console.error("openai picture failed", res.status, body.slice(0, 300));
    if (/billing|insufficient_quota|credit/i.test(body)) throw Object.assign(new Error("Your OpenAI credit is used up. Add credit at platform.openai.com → Billing, then try again."), { final: true });
    if (/moderation|safety|content_policy/i.test(body)) throw Object.assign(new Error("The picture service wouldn't make that picture (its safety rules). Change the description."), { final: true });
    throw Object.assign(new Error(`The picture service (OpenAI) refused (${res.status}). Try again or change the description.`), { final: true });
  }
  const b64 = JSON.parse(body).data?.[0]?.b64_json;
  if (!b64) throw Object.assign(new Error("No picture came back. Try again or change the description."), { final: true });
  return { mime: "image/png", data: b64, model: `openai:${model}` };
}

async function store(img, { prompt, kind, parent, aspect, by }) {
  const ext = /jpe?g/.test(img.mime) ? "jpg" : img.mime.includes("webp") ? "webp" : "png";
  const { url } = await putFile(`ai-pictures/${new Date().toISOString().slice(0, 7)}/ai-picture.${ext}`, Buffer.from(img.data, "base64"), { contentType: img.mime });
  const rows = await q(`INSERT INTO ai_pictures (url, prompt, model, kind, parent_id, aspect, by_name) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id, url, kind, created_at`,
    [url, prompt.slice(0, 2000), img.model, kind, parent || null, aspect, String(by || "").slice(0, 60)]);
  return rows[0];
}
async function reserve(n) {
  const k = dayKey(); const used = Number((await getMeta([k]))[k] || 0);
  if (used + n > PICTURE_DAILY()) throw new Error(used >= PICTURE_DAILY() ? `Today's AI picture limit (${PICTURE_DAILY()}) is used up. It resets tomorrow (change AI_PICTURE_DAILY_LIMIT to allow more).` : `Only ${PICTURE_DAILY() - used} AI picture(s) left today. Ask for fewer.`);
  await setMeta(k, String(used + n));
  return async (made) => { if (made < n) { const now = Number((await getMeta([k]))[k] || 0); await setMeta(k, String(Math.max(0, now - (n - made)))); } };
}

// 2-4 new pictures from a description (+ quick picks).
export async function generatePictures({ description, picks, count = 2, aspect = "1:1", by }, budgetMs = 50000) {
  await schema();
  const bad = checkDescription(description); if (bad) throw new Error(bad);
  if (!ASPECTS.includes(aspect)) aspect = "1:1";
  const n = Math.min(4, Math.max(1, Math.round(Number(count) || 2)));
  const settle = await reserve(n);
  const prompt = buildPrompt(description, picks);
  const results = await Promise.allSettled(Array.from({ length: n }, () => oneImage([{ text: prompt }], aspect, budgetMs - 2000)));
  const ok = results.filter((r) => r.status === "fulfilled");
  await settle(ok.length);
  if (!ok.length) throw results[0].reason;
  const pictures = [];
  for (const r of ok) pictures.push(await store(r.value, { prompt: description, kind: "new", aspect, by }));
  return { pictures, failed: n - ok.length, usage: await pictureUsage() };
}

// Change one part of an AI picture (outfit, background, or anything described), keeping the person the same.
export async function editPicture({ id, change, text, count = 2, by }, budgetMs = 50000) {
  await schema();
  const rows = await q(`SELECT * FROM ai_pictures WHERE id = $1`, [Number(id)]);
  const src = rows[0]; if (!src) throw new Error("That picture no longer exists.");
  const bad = checkDescription(text); if (bad) throw new Error(bad === "Describe the picture first." ? "Describe the change first." : bad);
  const what = change === "outfit" ? "Change ONLY the clothing/outfit to" : change === "background" ? "Change ONLY the background/setting to" : "Make only this change:";
  const img = await readImageForAi(src.url);
  if (!img) throw new Error("That picture couldn't be read. Make a new one instead.");
  const n = Math.min(4, Math.max(1, Math.round(Number(count) || 2)));
  const settle = await reserve(n);
  const prompt = `${RULES}\n\nEdit the attached picture. ${what} ${String(text).trim().slice(0, 800)}.\nKeep everything else exactly the same: the same person (face, skin tone, hair, body), pose, framing, lighting and camera angle.`;
  const results = await Promise.allSettled(Array.from({ length: n }, () => oneImage([{ inline_data: { mime_type: img.mime, data: img.data } }, { text: prompt }], src.aspect || "1:1", budgetMs - 2000)));
  const ok = results.filter((r) => r.status === "fulfilled");
  await settle(ok.length);
  if (!ok.length) throw results[0].reason;
  const pictures = [];
  for (const r of ok) pictures.push(await store(r.value, { prompt: `${src.prompt} → ${what} ${text}`, kind: change === "outfit" || change === "background" ? change : "edit", parent: src.id, aspect: src.aspect, by }));
  return { pictures, failed: n - ok.length, usage: await pictureUsage() };
}

export async function listPictures(limit = 30) {
  await schema();
  const rows = await q(`SELECT id, url, prompt, kind, parent_id, created_at, by_name FROM ai_pictures ORDER BY id DESC LIMIT $1`, [limit]);
  return { pictures: rows, usage: await pictureUsage(), picks: PICKS };
}
// Is this one of our AI pictures? (so a design can be labelled "contains AI-made pictures")
export async function isAiPicture(url) {
  await schema();
  return (await q(`SELECT 1 FROM ai_pictures WHERE url = $1 LIMIT 1`, [String(url)])).length > 0;
}

// 🗄️ Lets a restore create these tables before putting rows back.
export const ensureTables = () => schema();
