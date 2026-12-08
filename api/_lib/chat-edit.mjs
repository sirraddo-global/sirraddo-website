// 💬 Change with chat (admin): describe a change in plain words, or paste the customer's feedback, and the AI makes it.
// Websites: the change becomes exact edits (the same engine as "Do it with AI" on change requests) shown on a
// preview; nothing goes live until Publish. Designs (the editor): the AI returns edits to the layout (text, colours,
// fonts, positions, sizes, new parts), checked here and applied in the editor, which keeps every change as a version.
// One daily limit for both, with a counter.
import { q, ensureSchema, getMeta, setMeta } from "./store.mjs";
import { putFile } from "./platform.mjs";
import { pickProvider, friendlyAiError, ensureAiBackup } from "./providers.mjs";
import { LAYOUT_FONTS, layoutToEditor } from "./layout-ai.mjs";

export const CHAT_DAILY = () => Number(process.env.CHAT_EDIT_DAILY_LIMIT || 100);
const clip = (v, n) => String(v ?? "").replace(/\r/g, "").trim().slice(0, n);
const num = (v, lo, hi) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : undefined; };
const colour = (c) => { c = String(c || "").trim(); if (/^#[0-9a-f]{3}$/i.test(c)) c = "#" + c.slice(1).split("").map((x) => x + x).join(""); return /^#[0-9a-f]{6}$/i.test(c) ? c.toUpperCase() : undefined; };

const dayKey = () => `chat_edit:${new Date().toISOString().slice(0, 10)}`;
export async function chatUsage() { const k = dayKey(); return { used: Number((await getMeta([k]))[k] || 0), limit: CHAT_DAILY() }; }
async function useOne() {
  const u = await chatUsage();
  if (u.used >= u.limit) throw new Error(`Today's chat-change limit (${u.limit}) is used up. It resets tomorrow (CHAT_EDIT_DAILY_LIMIT).`);
  await setMeta(dayKey(), String(u.used + 1));
  return { used: u.used + 1, limit: u.limit };
}

// Pictures attached in the chat (screenshots, photos): stored with the site's change files. { url, name }[]
const PIC = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
export async function storeChatFiles(id, files) {
  const out = [];
  for (const f of (Array.isArray(files) ? files : []).slice(0, 3)) {
    const type = String(f?.type || ""); if (!PIC[type]) continue;
    const buf = Buffer.from(String(f.data || ""), "base64");
    if (!buf.length || buf.length > 6 * 1024 * 1024) continue;
    const name = (String(f.name || "picture").replace(/\.[a-z0-9]+$/i, "").replace(/[^\w\- ]+/g, "_").slice(0, 50) || "picture") + "." + PIC[type];
    const { url } = await putFile(`changes/${id}/${name}`, buf, { contentType: type });
    out.push({ url, name });
  }
  return out;
}

// ---------- Websites ----------
export async function siteChat(row, { message, feedback, files }) {
  const text = clip(message, 3500);
  if (text.length < 3) throw new Error("Type what should change first.");
  const usage = await useOne();
  // A store with Staff & sales records: "add staff Ade as cashier", "show each person's sales this week" go to the
  // staff module's checked functions (done at once, no preview), never to the website text.
  if (!feedback && row.shop?.staffModule) {
    const ss = await import("./storestaff.mjs");
    if (ss.STAFF_CHAT_RE.test(text)) return { staff: await ss.staffChat(row.id, text), usage };
  }
  const { addChange } = await import("./changes.mjs");
  const { planChange, changeViewUrl } = await import("./ai-change.mjs");
  const att = await storeChatFiles(row.id, files);
  const body = `💬 ${feedback ? "Customer feedback" : "Owner"}: ${text}`;
  const c = await addChange(row, body, att, { quiet: true, noLimit: true });
  const plan = await planChange(row.id, c.id);
  if (feedback) plan.understood = plan.understood ? `From the customer's message: ${plan.understood}` : plan.understood;
  return { change_id: c.id, plan, preview_url: plan.lines.length ? changeViewUrl(plan) : null, files: att, usage };
}
// Publish: the edits go on the live site (a new version). Discard: the chat change is closed, nothing changes.
export async function sitePublish(id, changeId) {
  const { applyChange, listVersions } = await import("./ai-change.mjs");
  const out = await applyChange(id, changeId, { tell: false, by: "chat" });
  await q(`UPDATE change_requests SET status = 'done', done_at = now(), note = COALESCE(note, 'Made with Change with chat.') WHERE id = $1 AND request_id = $2`, [changeId, id]);
  return { ...out, versions: await listVersions(id) };
}
export async function siteDiscard(id, changeId) {
  await ensureSchema();
  await q(`UPDATE change_requests SET status = 'done', done_at = now(), note = 'Not used (Change with chat).' WHERE id = $1 AND request_id = $2 AND NOT (plan ? 'applied_at')`, [changeId, id]);
}

// ---------- Designs (the editor) ----------
const DESIGN_RULES = (W, H) => `You change an existing design (${W} x ${H} px) exactly as asked. You get its parts as a numbered list.
Positions and sizes are PERCENT: x and w of the WIDTH, y and h of the HEIGHT; text "size" is the font size in percent of the WIDTH.
Reply with ONLY JSON: {"understood":"one sentence","ops":[...],"not_done":["anything you couldn't do, in plain words"]}
Edits:
{"op":"set","i":3, ...only what changes: "text","font","size","weight","color","align","x","y","w","h","angle","opacity","stroke","strokeWidth","spacing","lineHeight","shadow":true|false}
   (for boxes/circles/badges "color" is the fill; "x","y" are the top-left corner; to move a part keep its w/h)
{"op":"add_text","text":"...","x":8,"y":60,"w":84,"size":5,"font":"Montserrat","weight":700,"color":"#FFFFFF","align":"center"}
{"op":"add_shape","type":"rect|circle|badge|line", ...like: "x","y","w","h","fill","radius" (rect); "x","y","r","fill" (circle/badge, x,y = centre); "x1","y1","x2","y2","stroke","width" (line)}
{"op":"remove","i":2}
{"op":"layer","i":2,"to":"front|back"}
{"op":"background","color":"#hex"}
{"op":"picture","i":4,"change":"outfit|background|edit","text":"what it should become"}   (ONLY for parts marked "AI picture")
Rules:
- Do exactly what is asked, nothing else. Keep every word, price, phone number, date and name exactly as it is unless asked to change it.
- "More modern / elegant / bold" etc.: change fonts, colours, sizes and spacing of the existing parts (no new facts).
- Keep words readable (dark on light, light on dark) and inside the page; don't make words overlap.
- Fonts only from: ${Object.keys(LAYOUT_FONTS).join(", ")}.
- "Change the colour behind / the background of a word" means the box, circle or badge BEHIND that word (set its "color"), never the word's own colour and never a new part on top. A part named "Background" (locked photo) is a flat picture and can't be recoloured: if the colour behind the word is in that picture, add a shape the size of that spot (it is put behind the words automatically).
- Never make a word the same colour as what is behind it.
- Photos (not AI pictures) can't be redrawn: you can move, resize, remove or layer them; put a new photo request in not_done.
- If something is unclear, don't guess: put it in not_done. If a reference picture is attached, follow its look.`;

const SET_KEYS = ["text", "font", "size", "weight", "color", "align", "x", "y", "w", "h", "angle", "opacity", "stroke", "strokeWidth", "spacing", "lineHeight", "shadow"];
// One edit, checked: unknown fields dropped, numbers kept in range, only our fonts and real colours.
export function cleanDesignOp(o, n, W, H) {
  if (!o || typeof o !== "object") return null;
  const i = Number.isInteger(o.i) && o.i >= 0 && o.i < n ? o.i : null;
  if (o.op === "set" && i !== null) {
    const p = { op: "set", i };
    for (const k of SET_KEYS) if (o[k] !== undefined) p[k] = o[k];
    if (p.text !== undefined) p.text = clip(p.text, 400).replace(/\\n/g, "\n");
    if (p.font !== undefined && !LAYOUT_FONTS[p.font]) delete p.font;
    if (p.font) { const ws = LAYOUT_FONTS[p.font].w, want = num(p.weight, 100, 900) || ws[ws.length - 1]; p.weight = String(ws.reduce((a, b) => (Math.abs(b - want) < Math.abs(a - want) ? b : a))); }
    else if (p.weight !== undefined) p.weight = String(num(p.weight, 100, 900) || 700);
    for (const k of ["color", "stroke"]) if (p[k] !== undefined) { const c = colour(p[k]); if (c) p[k] = c; else delete p[k]; }
    const lim = { size: [1.6, 25], x: [-10, 110], y: [-10, 110], w: [0.5, 120], h: [0.5, 120], angle: [-360, 360], opacity: [0.05, 1], strokeWidth: [0, 5], spacing: [-50, 800], lineHeight: [0.7, 2.5] };
    for (const k of Object.keys(lim)) if (p[k] !== undefined) { const v = num(p[k], ...lim[k]); if (v === undefined) delete p[k]; else p[k] = v; }
    if (p.align !== undefined && !["left", "center", "right"].includes(p.align)) delete p.align;
    if (p.shadow !== undefined) p.shadow = Boolean(p.shadow);
    return Object.keys(p).length > 2 ? p : null;
  }
  if (o.op === "add_text" || o.op === "add_shape") {
    const part = o.op === "add_text" ? { ...o, type: "text" } : { ...o, type: ["rect", "circle", "badge", "line"].includes(o.type) ? o.type : "rect" };
    const made = layoutToEditor({ background: "#FFFFFF", parts: [part] }, W, H, [], null, { fix: false }).objects[0];
    return made ? { op: "add", object: made } : null;
  }
  if (o.op === "remove" && i !== null) return { op: "remove", i };
  if (o.op === "layer" && i !== null) return { op: "layer", i, to: o.to === "back" ? "back" : "front" };
  if (o.op === "background") { const c = colour(o.color); return c ? { op: "background", color: c } : null; }
  if (o.op === "picture" && i !== null) return { op: "picture", i, change: ["outfit", "background"].includes(o.change) ? o.change : "edit", text: clip(o.text, 400) };
  return null;
}

// parts: the editor's list of parts (see assets/editor.js partsForChat). Returns { understood, ops, not_done, usage }.
export async function designChat({ message, feedback, parts, width, height, background, image, selected }, budgetMs = 50000) {
  const text = clip(message, 3000);
  if (text.length < 2) throw new Error("Type what should change first.");
  const W = num(width, 100, 6000) || 1080, H = num(height, 100, 6000) || 1080;
  const list = (Array.isArray(parts) ? parts : []).slice(0, 80);
  await ensureAiBackup();
  const provider = pickProvider();
  if (!provider) throw new Error("No AI is set up yet (Admin → Settings → Keys & connections).");
  const usage = await useOne();
  const pics = [];
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(image || ""));
  if (m && m[2].length < 2_800_000) pics.push({ mime: m[1], data: m[2] });
  const lines = list.map((p, i) => `${i}. ${clip(JSON.stringify(p), 500)}`).join("\n");
  const prompt = `THE DESIGN: ${W} x ${H} px, background ${clip(background, 30) || "white"}.\nPARTS (first = at the back):\n${lines || "(empty)"}\n` +
    (Number.isInteger(selected) && selected >= 0 && selected < list.length ? `\nThe user has part ${selected} selected: "this", "it" or "the selected" means part ${selected}.\n` : "") +
    `\n${feedback ? "THE CUSTOMER'S FEEDBACK (turn it into changes; ignore greetings and thanks)" : "THE CHANGE"}:\n${text}` + (pics.length ? "\n\n(A reference picture is attached.)" : "");
  let out;
  try {
    out = await provider.call(provider.start([{ role: "user", content: prompt, images: pics }]), DESIGN_RULES(W, H), [], budgetMs, { maxTokens: 4000, attemptMs: budgetMs - 1500 });
  } catch (e) { throw new Error(friendlyAiError(e)); }
  const t = String(out.text || "");
  let j; try { j = JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)); } catch { throw new Error("The AI didn't return usable changes. Please try again or say it another way."); }
  const ops = (Array.isArray(j.ops) ? j.ops : []).slice(0, 40).map((o) => cleanDesignOp(o, list.length, W, H)).filter(Boolean)
    .filter((o) => o.op !== "picture" || list[o.i]?.kind === "AI picture");
  return { understood: clip(j.understood, 300), ops, not_done: (Array.isArray(j.not_done) ? j.not_done : []).map((x) => clip(x, 200)).filter(Boolean).slice(0, 8), usage };
}

// The AI picture record for a picture's address (so "change the outfit" can make new versions of it).
export async function pictureIdFor(url) {
  await ensureSchema();
  const u = String(url || ""); if (!u) return null;
  const path = (() => { try { return new URL(u, "https://x").pathname; } catch { return u; } })();
  const rows = await q(`SELECT id FROM ai_pictures WHERE url = $1 OR url LIKE $2 ORDER BY id DESC LIMIT 1`, [u, `%${path}`]).catch(() => []);
  return rows[0]?.id || null;
}

// ---------- Other tools (Design studio drafts and logos, QR posters, CV maker): the AI changes their settings ----------
// Each tool sends its settings as fields: { key, label, type: text|choice|colour|yesno, value, options?: [{ value, text }], max? }.
// The AI returns new values for the fields that should change; each value is checked here. The tool then redraws.
const FORM_RULES = `You change an existing design by changing its settings (the fields of the form that draws it). You get the fields with their current values.
Reply with ONLY JSON: {"understood":"one sentence","set":{"<field key>":<new value>, ...},"not_done":["anything you couldn't do, in plain words"]}
Rules:
- Change only the fields needed for what is asked. Leave every other field out of "set".
- Text fields: give the whole new text of that field. Keep every word, price, phone number, date and name exactly as it is unless asked to change it. Never invent facts (prices, phone numbers, dates, awards, jobs, schools).
- Choice fields: use one of the listed option values exactly.
- Colour fields: a #RRGGBB code. Yes/no fields: true or false.
- "More modern / elegant / bold" etc.: change the look fields (layout, look, fonts, colours, size), not the facts.
- If something can't be done with these fields, or is unclear, don't guess: put it in not_done.`;

// One field's new value, checked; undefined = not allowed.
export function cleanFormValue(f, v) {
  if (!f) return undefined;
  if (f.type === "yesno") return typeof v === "boolean" ? v : v === "true" ? true : v === "false" ? false : undefined;
  if (f.type === "colour") return colour(v);
  if (f.type === "choice") { const s = String(v ?? ""); const opt = (f.options || []).find((o) => String(o.value) === s) || (f.options || []).find((o) => String(o.text).toLowerCase() === s.toLowerCase()); return opt ? String(opt.value) : undefined; }
  if (v === null || typeof v === "object") return undefined;
  return clip(v, Math.min(6000, Number(f.max) || 2000));
}

export async function formChat({ tool, message, feedback, fields, context, image }, budgetMs = 50000) {
  const text = clip(message, 3000);
  if (text.length < 2) throw new Error("Type what should change first.");
  const list = (Array.isArray(fields) ? fields : []).slice(0, 80).map((f) => ({
    key: clip(f?.key, 40), label: clip(f?.label, 120), type: ["text", "choice", "colour", "yesno"].includes(f?.type) ? f.type : "text",
    value: f?.type === "yesno" ? Boolean(f.value) : clip(f?.value, 6000), max: num(f?.max, 1, 6000),
    options: Array.isArray(f?.options) ? f.options.slice(0, 60).map((o) => ({ value: clip(o?.value, 80), text: clip(o?.text ?? o?.value, 80) })) : undefined,
  })).filter((f) => /^[\w.-]+$/.test(f.key));
  if (!list.length) throw new Error("Nothing here can be changed with chat yet.");
  await ensureAiBackup();
  const provider = pickProvider();
  if (!provider) throw new Error("No AI is set up yet (Admin → Settings → Keys & connections).");
  const usage = await useOne();
  const pics = [];
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(image || ""));
  if (m && m[2].length < 2_800_000) pics.push({ mime: m[1], data: m[2] });
  const lines = list.map((f) => `- ${f.key} (${f.label}; ${f.type}${f.options ? ": " + f.options.map((o) => o.value === o.text ? JSON.stringify(o.value) : `${JSON.stringify(o.value)} = ${o.text}`).join(", ") : ""}): ${JSON.stringify(f.value)}`).join("\n");
  const prompt = `THE TOOL: ${clip(tool, 80) || "design"}\n${context ? `ABOUT IT: ${clip(context, 1500)}\n` : ""}FIELDS (key (label; type): current value):\n${lines}\n\n` +
    `${feedback ? "THE CUSTOMER'S FEEDBACK (turn it into changes; ignore greetings and thanks)" : "THE CHANGE"}:\n${text}` + (pics.length ? "\n\n(A reference picture is attached: follow its look.)" : "");
  let out;
  try {
    out = await provider.call(provider.start([{ role: "user", content: prompt, images: pics }]), FORM_RULES, [], budgetMs, { maxTokens: 6000, attemptMs: budgetMs - 1500 });
  } catch (e) { throw new Error(friendlyAiError(e)); }
  const t = String(out.text || "");
  let j; try { j = JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)); } catch { throw new Error("The AI didn't return usable changes. Please try again or say it another way."); }
  const set = {};
  const notDone = (Array.isArray(j.not_done) ? j.not_done : []).map((x) => clip(x, 200)).filter(Boolean).slice(0, 8);
  for (const [k, v] of Object.entries(j.set && typeof j.set === "object" ? j.set : {})) {
    const f = list.find((x) => x.key === k);
    const c = cleanFormValue(f, v);
    if (c === undefined) { if (f) notDone.push(`${f.label}: "${clip(v, 60)}" isn't an allowed value`); continue; }
    if (c !== f.value) set[k] = c;
  }
  return { understood: clip(j.understood, 300), set, not_done: notDone.slice(0, 8), usage };
}
