// ✏️ The customer's changes, made for you: their words ("make the phone bigger, use our green, change the date to
// 20 December") + the design's own editable file → exact edits (text, colour, size, font, hide, background), applied.
// You check the result in the editor before anything goes back to them. It never invents facts: a new phone number,
// price, date or name is only used if the customer wrote it; anything it can't do (a new photo, a logo they haven't
// sent) is listed for you.
import { getMeta, setMeta } from "./store.mjs";
import { iconize, iconStyles, withIcons } from "./engine/content.mjs";
import { pickProvider, friendlyAiError, ensureAiBackup } from "./providers.mjs";

const clip = (v, n) => String(v ?? "").replace(/\r/g, "").trim().slice(0, n);
const LIMIT = () => Number(process.env.AI_HELPER_DAILY_LIMIT || 60);
const dayKey = () => `ai_changes:${new Date(Date.now() + 3600000).toISOString().slice(0, 10)}`;
const HEX = /^#[0-9a-f]{6}$/i;
const isText = (o) => /^(textbox|i-?text|text)$/i.test(String(o?.type || ""));
const FACT = /(\+?\d[\d\s-]{6,}\d)|(₦\s?[\d,.]+[km]?)|(\b\d{1,2}(st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w*)|(@[\w.]{2,})/gi;
const digits = (s) => String(s).replace(/[^\d₦@a-z]/gi, "").toLowerCase();

/** The parts of a design the AI may change, numbered. */
export function designParts(data) {
  return (data?.objects || []).map((o, n) => ({ n, o })).filter(({ o }) => isText(o) || o.name || o.type === "Image").map(({ n, o }) => ({
    n, kind: isText(o) ? "text" : o.type === "Image" ? "photo" : "shape", name: clip(o.name, 40),
    ...(isText(o) ? { text: clip(o.text, 300), size: Math.round(o.fontSize || 0), font: clip(o.fontFamily, 40), weight: o.fontWeight || "" } : {}),
    ...(HEX.test(o.fill || "") ? { colour: o.fill } : {}),
  }));
}

const RULES = `DESIGN CHANGES. You are SIRRADDO's designer. A customer asked for changes to their design. You get the design's parts (numbered) and their request.
Make exactly what they asked, nothing else. Edits you can make: "text" (new words for a text part), "colour" (#hex fill of a text or shape), "size" (a multiplier for a text part, 0.6–1.8: bigger = 1.25, much bigger = 1.5, smaller = 0.8), "font" (only a font already used in the design), "hide": true (remove a part), and "background" (#hex) for the whole design.
Never invent facts: a phone number, price, date, @handle or name may only appear if it's already on the design or the customer wrote it.
Social handles: write the platform before each handle ("IG @name", "TikTok @name"); the system turns that into the platform's icon.
Anything you can't do with these edits (a new or different photo, their logo file, moving things around, a new layout) goes in "cannot", in plain words for the designer.
Reply with ONLY JSON: {"summary":"one sentence","edits":[{"n":3,"text":"","colour":"#hex","size":1.25,"font":"","hide":false}],"background":"#hex or empty","cannot":["short"],"reply":"a short, warm WhatsApp message to the customer from SIRRADDO saying their changes are done and the new version is coming to check (mention anything we need from them)"}`;

/** Apply edits safely: unknown parts, bad colours, invented facts are skipped (and said). */
export function applyEdits(data, j, request) {
  const D = JSON.parse(JSON.stringify(data)), done = [], skipped = [];
  const objs = D.objects || [], fonts = new Set(objs.filter(isText).map((o) => o.fontFamily).filter(Boolean));
  const known = digits(objs.filter(isText).map((o) => o.text).join(" ") + " " + request);
  const label = (o) => (isText(o) ? `“${clip(o.text, 30)}”` : o.name || o.type);
  for (const e of (Array.isArray(j.edits) ? j.edits : []).slice(0, 40)) {
    const o = objs[Math.round(Number(e?.n))]; if (!o) continue;
    if (e.hide === true) { o.visible = false; done.push(`Removed ${label(o)}`); continue; }
    if (isText(o) && typeof e.text === "string" && e.text.trim() && e.text !== o.text) {
      const facts = (e.text.match(FACT) || []).filter((f) => !known.includes(digits(f)));
      if (facts.length) skipped.push(`Didn't put “${facts[0]}” on the design: it isn't on the design or in their message`);
      else { done.push(`${label(o)} → “${clip(e.text, 60)}”`); o.text = clip(e.text, 2000); }
    }
    if (HEX.test(e.colour || "") && e.colour !== o.fill) { o.fill = e.colour; done.push(`${label(o)}: colour ${e.colour}`); }
    const k = Number(e.size); if (isText(o) && Number.isFinite(k) && k !== 1 && k >= 0.6 && k <= 1.8) { o.fontSize = Math.round((o.fontSize || 40) * k); done.push(`${label(o)}: ${k > 1 ? "bigger" : "smaller"}`); }
    if (isText(o) && e.font && fonts.has(e.font) && e.font !== o.fontFamily) { o.fontFamily = e.font; done.push(`${label(o)}: font ${e.font}`); }
  }
  // 📱 Handles written with their platform ("IG @name") get the platform icon instead, styled with the icon font.
  for (const o of objs) if (isText(o) && /@/.test(o.text || "")) { const t2 = iconize(o.text); if (t2 !== o.text) { o.text = t2; done.push("Social handles: platform icons added"); } }
  iconStyles(D);
  if (HEX.test(j.background || "")) { D.background = j.background; objs.filter((o) => o.name === "Background").forEach((o) => { o.fill = j.background; }); done.push(`Background ${j.background}`); }
  return { data: D, done, skipped };
}

const PHONE_RE = /(\+?234|0)[789][01]\d[\s-]?\d{3}[\s-]?\d{4}/;
const bareOf = (h) => (String(h).match(/(?<![\w.+-])@[\w.]{2,}/) || [""])[0].toLowerCase();
/** The handles to put on: ones written in the request ("IG @x"), or, when the request is about social handles/icons,
 * the order's Social handles box. Each with its platform icon. */
export function wantedHandles(request, order) {
  const ask = String(request || ""), fromAsk = withIcons((ask.match(/\b(?:ig|insta|instagram|tiktok|tik tok|tt|fb|facebook|x|twitter|snap|snapchat|yt|youtube|threads|linkedin|whatsapp|wa)\s*[:\-]?\s*@[\w.]{2,}/gi) || []).join(", "));
  if (fromAsk.length) return fromAsk;
  if (!/social|handle|instagram|tiktok|facebook|\bicons?\b|@/i.test(ask)) return [];
  return withIcons(((String(order?.details || "").match(/^Social handles:\s*(.+)$/m) || [])[1] || "")).filter((h) => /@/.test(h));
}
/** 📱 Puts the handles on the design (deterministic, no AI): a bare "@x" already there gets its icon; missing ones go
 * on a line under the phone number (a bit smaller), with the phone line, the line above it and the contact bar moved
 * up so nothing falls off the bottom. */
/** A handles line that's already on the design but too long for its box (it wraps and gets cut off) is made to fit one line. */
export function fitHandleLines(D) {
  const done = [], texts = (D.objects || []).filter(isText);
  // A handles line that's already there but too long for its box (it wraps and gets cut off) is made to fit one line.
  for (const o of texts) {
    const rows = String(o.text || "").split("\n"), boxW = (o.width || 900) * (o.scaleX || 1);
    rows.forEach((row, li) => {
      if (!/[\ue000-\uf8ff]\u00a0@/.test(row)) return;
      const cur = (o.styles && o.styles[li] && o.styles[li][0] && o.styles[li][0].fontSize) || o.fontSize || 40, fit = Math.max(14, Math.floor(boxW / ([...row].length * 0.56)));
      if (fit >= cur) return;
      o.styles = o.styles || {}; const st = {}; [...row].forEach((ch, k) => { st[k] = { ...((o.styles[li] || {})[k] || {}), fontSize: fit }; }); o.styles[li] = st;
      if (rows.length > 1 && /phone|contact/i.test(o.name || "")) { o.text = rows.map((r, k) => (k === li ? r.replace(/\s{2,}|\u2003+/g, "\u2003\u2003") : r)).join("\n"); }
      done.push("Social handles made to fit on one line");
    });
  }
  return [...new Set(done)];
}
/** 📱 Social handles always sit on their own line under the phone number, side by side with a clear gap, each with
 * its icon, sized to fit one line: never joined to the phone number ("… 1193 | @name"), never one hidden. Handles found
 * anywhere in the words (with or without icons) are taken out and put back on that line. Returns what it did. */
export function normalizeHandles(D, hint = []) {
  const objs = D.objects || [], texts = objs.filter(isText), done = [];
  const phone = objs.find((o) => isText(o) && o.visible !== false && /phone|contact/i.test(o.name || "")) || [...texts].reverse().find((o) => PHONE_RE.test(o.text || ""));
  if (!phone) return done;
  const TOK = /(?:[\ue000-\uf8ff][\s\u00a0]*)?(?<![\w.+-])@[A-Za-z0-9._]{2,}/g, byBare = new Map(hint.map((h) => [bareOf(h), h]));
  const found = [];
  for (const o of texts) for (const m of String(o.text || "").matchAll(TOK)) {
    const b = bareOf(m[0]); if (!b || found.some((x) => bareOf(x) === b)) continue;
    const icon = (m[0].match(/[\ue000-\uf8ff]/) || [])[0];
    found.push(icon ? icon + "\u00a0" + m[0].replace(/^[^@]*/, "") : byBare.get(b) || m[0]);
  }
  for (const h of hint) if (!found.some((x) => bareOf(x) === bareOf(h))) found.push(h);
  if (!found.length) return done;
  const rows0 = String(phone.text || "").split("\n");
  const ONE = new RegExp(TOK.source), handleRow = (r) => String(r || "").replace(TOK, "").replace(/[\s\u00a0\u2003|·•,]+/g, "") === "" && ONE.test(r);
  const elsewhere = texts.some((o) => o !== phone && new RegExp(TOK.source).test(o.text || ""));
  const good = !elsewhere && rows0.filter((r) => /@/.test(r)).length === 1 && handleRow(rows0[rows0.length - 1]) && [...String(rows0[rows0.length - 1]).matchAll(TOK)].length === found.length && /\u2003\u2003/.test(rows0[rows0.length - 1]) === (found.length > 1);
  if (good) return fitHandleLines(D);
  // Take the handles out wherever they are (with the "|", "·" or commas around them), then one clean line under the phone.
  const strip = (t) => String(t || "").split("\n").map((r) => r.replace(TOK, " ").replace(/\s*[|•]\s*(?=[|•]|$)/g, "").replace(/^\s*[|•·,]\s*/, "").replace(/\s*[|•·,]\s*$/, "").replace(/[ \u00a0\u2003]{2,}/g, " ").trim()).filter((r) => r.length);
  for (const o of texts) if (o !== phone && new RegExp(TOK.source).test(o.text || "")) { o.text = strip(o.text).join("\n"); o.styles = {}; }
  const rows = strip(phone.text), line = found.join("\u2003\u2003"), boxW = (phone.width || 900) * (phone.scaleX || 1);
  const fs = Math.max(14, Math.round(Math.min((phone.fontSize || 40) * 0.8, boxW / ([...line].length * 0.56)))), lh = fs * (phone.lineHeight || 1.16);
  phone.text = rows.concat(line).join("\n");
  phone.styles = {}; const st = {}; [...line].forEach((ch, k) => { st[k] = { fontSize: fs }; }); phone.styles[rows.length] = st;
  const grow = rows.length + 1 - rows0.length;
  if (grow > 0) {
    const top = phone.top || 0, dy = lh * grow;
    for (const o of objs) {
      if (o === phone) continue;
      const t = o.top || 0, hgt = (o.height || 0) * (o.scaleY || 1);
      if (o.type === "Rect" && /contact bar/i.test(o.name || "") && t <= top && t + hgt >= top) { o.top = t - dy; o.height = (o.height || 0) + dy / (o.scaleY || 1); }
      else if (!isText(o) && o.type !== "Image" && hgt > 0 && hgt <= 20 && t < top && t > top - 90) o.top = t - dy;
    }
    phone.top = top - dy;
  }
  done.push("Social handles on their own line under the phone number, spaced apart: " + found.map(bareOf).join(", "));
  return done;
}
export function addHandles(D, handles) {
  const objs = D.objects || [], done = [];
  if (!handles.length) return done;
  const texts = objs.filter(isText);
  for (const h of handles) for (const o of texts) {
    const b = bareOf(h); if (!b) continue;
    const re = new RegExp("(^|[^\\w\u00a0])" + b.replace(/[.]/g, "\\.") + "(?![\\w.])", "i");
    if (re.test(o.text || "") && !(o.text || "").toLowerCase().includes("\u00a0" + b)) { o.text = o.text.replace(re, (m, pre) => pre + h); done.push(`Icon added to ${b}`); }
  }
  const all = texts.map((o) => String(o.text || "").toLowerCase()).join("\n");
  const missing = handles.filter((h) => bareOf(h) && !all.includes(bareOf(h)));
  done.push(...fitHandleLines(D));
  if (!missing.length) return done;
  const phone = objs.find((o) => isText(o) && o.visible !== false && /phone|contact/i.test(o.name || "")) || [...texts].reverse().find((o) => PHONE_RE.test(o.text || ""));
  if (phone) {
    // One line that fits the box: a bit smaller than the phone number, and smaller still if the handles are long
    // (about 0.56 of the font size per letter, icons included), so nothing wraps under the bar.
    const line = missing.join("\u2003\u2003"), boxW = (phone.width || 900) * (phone.scaleX || 1);
    const fs = Math.max(14, Math.round(Math.min((phone.fontSize || 40) * 0.8, boxW / ([...line].length * 0.56)))), lh = fs * (phone.lineHeight || 1.16), lines = String(phone.text || "").split("\n").length;
    phone.text = String(phone.text || "") + "\n" + missing.join("\u2003\u2003");
    phone.styles = phone.styles || {}; const row = {}; [...missing.join("\u2003\u2003")].forEach((ch, k) => { row[k] = { fontSize: fs }; }); phone.styles[lines] = row;
    const top = phone.top || 0;
    for (const o of objs) {
      if (o === phone) continue;
      const t = o.top || 0, hgt = (o.height || 0) * (o.scaleY || 1);
      if (o.type === "Rect" && /contact bar/i.test(o.name || "") && t <= top && t + hgt >= top) { o.top = t - lh; o.height = (o.height || 0) + lh / (o.scaleY || 1); }
      else if (!isText(o) && o.type !== "Image" && hgt > 0 && hgt <= 20 && t < top && t > top - 90) o.top = t - lh;
    }
    phone.top = top - lh;
    done.push("Social handles added under the phone number: " + missing.map(bareOf).join(", "));
  } else {
    const W = D.width || objs.find((o) => o.name === "Background")?.width || 1080, H = D.height || objs.find((o) => o.name === "Background")?.height || 1350, ref = texts[0] || {};
    objs.push({ type: "Textbox", name: "Social handles", text: missing.join("\u2003\u2003"), left: 76, top: H - 120, width: W - 152, fontSize: 30, fontFamily: ref.fontFamily || "Poppins", fontWeight: "600", fill: ref.fill || "#111111", textAlign: "center", lineHeight: 1.16 });
    done.push("Social handles added at the bottom: " + missing.map(bareOf).join(", "));
  }
  return done;
}

export async function makeChanges({ data, request, order }, budgetMs = 40000) {
  const ask = clip(request, 2000);
  if (ask.length < 3) throw Object.assign(new Error("There's no change request to make."), { status: 400 });
  // 📱 Social handles are added without the AI, so that part never fails (no AI, the limit used, or a bad answer).
  const wh = wantedHandles(ask, order);
  const handlesOnly = () => { const D = JSON.parse(JSON.stringify(data || {})); const done = addHandles(D, wh); if (!done.length) return null; iconStyles(D); return { data: D, done, cannot: [], summary: done.join("; ") }; };
  // Only about the handles (separate them, space them, put them on their own line, show both…): no AI needed.
  const orderHandles = withIcons(((String(order?.details || "").match(/^Social handles:\s*(.+)$/m) || [])[1] || "")).filter((h) => /@/.test(h));
  if (/handle|social|instagram|tiktok|\big\b|@/i.test(ask) && !/name|headline|colou?r|font|photo|price|word|spell|bigger|smaller|move|remove/i.test(ask.replace(/@\S+/g, ""))) {
    const D = JSON.parse(JSON.stringify(data || {})); const did = [...addHandles(D, wh.length ? wh : orderHandles), ...normalizeHandles(D, wh.length ? wh : orderHandles)];
    if (did.length) { iconStyles(D); return { data: D, done: [...new Set(did)], cannot: [], summary: did.join("; ") }; }
  }
  try { const out = await aiChanges(ask, data, order, budgetMs, wh); const nh = normalizeHandles(out.data, wh.length ? wh : orderHandles); if (nh.length) { iconStyles(out.data); out.done.push(...nh); } return out; }
  catch (e) { const h = wh.length ? handlesOnly() : null; if (h) return { ...h, cannot: [`The other changes need the AI: ${e.message}`].filter(() => !/^\s*(add|put)\b.*@/i.test(ask)) }; throw e; }
}
async function aiChanges(ask, data, order, budgetMs, wh) {
  const used = Number((await getMeta([dayKey()]))[dayKey()] || 0);
  if (used >= LIMIT()) throw Object.assign(new Error(`Today's AI limit (${LIMIT()}) is used up. It resets tomorrow.`), { status: 429 });
  await ensureAiBackup();
  const provider = pickProvider();
  if (!provider) throw Object.assign(new Error("No AI is set up yet (Admin → Settings → Keys & connections)."), { status: 400 });
  await setMeta(dayKey(), String(used + 1));
  const parts = designParts(data);
  const prompt = `DESIGN CHANGES\nOrder: ${clip(order?.interest, 60)} for ${clip(order?.business || order?.name, 80)}\nBackground: ${clip(data?.background, 20)}\nPARTS\n${parts.map((p) => JSON.stringify(p)).join("\n")}\n\nTHE CUSTOMER'S REQUEST\n${ask}`;
  let out;
  try { out = await provider.call(provider.start([{ role: "user", content: prompt }]), RULES, [], budgetMs, { maxTokens: 2500, attemptMs: budgetMs - 1500 }); }
  catch (e) { throw Object.assign(new Error(friendlyAiError(e)), { status: 400 }); }
  const t = String(out.text || ""); let j;
  try { j = JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)); } catch { throw Object.assign(new Error("The AI didn't return usable changes. Try again."), { status: 400 }); }
  const res = applyEdits(data, j, ask);
  const hd = addHandles(res.data, wh);
  if (!wh.length) { const fit = fitHandleLines(res.data); if (fit.length) { iconStyles(res.data); res.done.push(...fit); } }
  if (hd.length) { iconStyles(res.data); res.done.push(...hd); j.cannot = (Array.isArray(j.cannot) ? j.cannot : []).filter((x) => !/social|handle|@/i.test(String(x))); }
  return { data: res.data, done: res.done, cannot: [...(Array.isArray(j.cannot) ? j.cannot : []).map((x) => clip(x, 200)).filter(Boolean).slice(0, 8), ...res.skipped], summary: clip(j.summary, 300), reply: clip(j.reply, 1200), usage: { used: used + 1, limit: LIMIT() } };
}
