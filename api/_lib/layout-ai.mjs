// ✨ AI layout drafts for the design editor. From what the customer wants (and optionally their sample picture or the
// order's photos), the AI plans a design as simple parts (text, boxes, circles, lines, badges, photo spots) in
// percentages of the page. We check every value and turn it into the editor's own format, so the draft opens in the
// editor with real, editable text: words, prices and phone numbers are never part of a picture.
import { pickProvider, friendlyAiError } from "./providers.mjs";
import { orderSources } from "./cv.mjs";
import { getMeta, setMeta } from "./store.mjs";
import { EDITOR_SIZES } from "./editor.mjs";

// Our own fonts (free Google Fonts, licence files in assets/fonts) and the weights we have for each.
export const LAYOUT_FONTS = {
  Inter: { w: [400, 500, 600, 700, 800, 900], note: "clean modern sans (body text)" },
  Poppins: { w: [500, 700, 800], note: "friendly rounded sans" },
  Montserrat: { w: [500, 800, 900], note: "strong geometric sans (headlines, capitals)" },
  "Playfair Display": { w: [700, 900], note: "elegant high-contrast serif (luxury, events)" },
  "DM Serif Display": { w: [400], note: "warm display serif (food, bakery)" },
  "Bebas Neue": { w: [400], note: "tall condensed capitals (bold promos, sport)" },
  Oswald: { w: [500, 700], note: "condensed sans (sales, street)" },
  Lora: { w: [500, 700], note: "readable book serif (church, school)" },
  "Great Vibes": { w: [400], note: "flowing script (weddings, names; only short words, never small)" },
  Fredoka: { w: [600, 700], note: "playful round (kids, parties)" },
  Cinzel: { w: [600], note: "classic Roman capitals (royal, formal)" },
  "Cormorant Garamond": { w: [500, 600], note: "refined serif (fashion, beauty)" },
};
const DAILY = () => Number(process.env.EDITOR_AI_DAILY_LIMIT || 60);
const clip = (v, n) => String(v ?? "").replace(/\r/g, "").trim().slice(0, n);
const num = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
const HEX = /^#[0-9a-f]{6}$/i;
const colour = (c, d) => { c = String(c || "").trim(); if (/^(none|transparent)$/i.test(c)) return "rgba(0,0,0,0)"; if (/^#[0-9a-f]{3}$/i.test(c)) c = "#" + c.slice(1).split("").map((x) => x + x).join(""); return HEX.test(c) ? c.toUpperCase() : d; };

const SYSTEM = (W, H, count) => `You are a senior graphic designer in Nigeria making print and WhatsApp designs for small businesses.
Plan ${count} clearly different design option(s) as JSON. The page is ${W} x ${H} pixels. ALL positions and sizes are PERCENT: x and w of the page WIDTH, y and h of the page HEIGHT; text "size" is the font size in percent of the page WIDTH (headline 7-14, subheading 4-6, body 2.6-4, small print 2-2.6).
Rules for a professional result:
- Use the customer's own words EXACTLY for the business name, phone numbers, prices, dates, times and addresses. Never invent a price, phone number, address or date. You may shorten or polish the other wording, and write a short headline from what they want.
- Clear hierarchy: one big headline, then the offer or key detail, then contact. Keep 5-7% margins; nothing outside the page. Text boxes must not overlap each other.
- Circles and badges must fit fully on the page and must not be cut by boxes. Their r is a percent of the WIDTH: on a wide, short page (a business card) keep r under ${Math.round(40 * H / W)} so the circle fits the height.
- Never put a phone number inside a small badge or circle: give it its own box or line.
- Every box, circle and badge must clearly stand out from what is behind it (never gold on gold or a slightly darker shade of the same colour).
- Words must sit fully INSIDE the box, circle or badge they are on (with padding; a circle is narrower near its top and bottom), and no shape may cover any word. A badge or circle must not overlap a text unless the text is meant to be inside it.
- Words must NEVER overlap other words. Leave room for every line: one line of text is about size x ${(W/H).toFixed(2)} x lineHeight percent of the page HEIGHT tall, and a text wider than its box wraps onto more lines (each character is roughly 0.55 x size percent of the width; capitals and bold wider). Put the next text below the previous one's last line with a small gap. Keep headlines short enough to fit the lines you planned.
- At most 2 fonts per design, from: ${Object.entries(LAYOUT_FONTS).map(([f, x]) => `${f} (${x.note}; weights ${x.w.join("/")})`).join("; ")}.
- Strong contrast is a MUST: every word must be easy to read on what is directly behind it. Light text only on dark areas, dark text only on light or bright areas (gold, yellow, cream, white are LIGHT: use dark text on them). Never white or pale text on gold/yellow. Small text needs even more contrast. Put text on a solid box if it sits over a photo spot. Avoid faint see-through boxes behind text.
- Use the customer's colours if given, otherwise colours that suit the business. 2-3 main colours plus white/black.
- Text that sits on a photo spot needs a box behind it. Use "photo" parts for pictures (the editor puts the customer's photos in them, in order: photo 1, 2...); use "logo" for the logo spot if they have a logo. Do not draw pictures with shapes.
- Each option must differ in layout (e.g. big photo top, split, framed, bold type poster), not only colour.
Parts you can use (all numbers are percent as above; angle in degrees; opacity 0-1):
{"type":"rect","x":0,"y":0,"w":100,"h":40,"fill":"#13254F","radius":0,"opacity":1,"stroke":"","strokeWidth":0,"angle":0}
{"type":"circle","x":50,"y":30,"r":20,"fill":"#E8B230"}  (x,y = centre; r in percent of WIDTH)
{"type":"line","x1":10,"y1":50,"x2":40,"y2":50,"stroke":"#E8B230","width":0.6}  (width in percent of WIDTH)
{"type":"badge","x":80,"y":20,"r":10,"fill":"#E8B230","points":12}  (a star-burst sticker behind an offer; x,y centre)
{"type":"photo","x":0,"y":0,"w":100,"h":55,"slot":1,"shape":"rect|rounded|circle"}
{"type":"logo","x":40,"y":4,"w":20,"h":8}
{"type":"text","text":"...","x":8,"y":60,"w":84,"size":9,"font":"Montserrat","weight":800,"color":"#FFFFFF","align":"left|center|right","lineHeight":1.05,"spacing":0,"upper":false,"stroke":"","strokeWidth":0,"shadow":false}  (shadow only for white or light words over a photo; never on dark words)
Parts are drawn in order (first = at the back). Use "\\n" for a line break in text.
Reply with ONLY JSON: {"designs":[{"name":"short name of the idea","background":"#hex" or {"from":"#hex","to":"#hex","angle":90},"parts":[...]}]}`;

// One option → the editor's JSON (Fabric.js 6). Photo and logo spots become placeholders the editor fills.
export function layoutToEditor(d, W, H, photos = [], logo = null, opts = {}) {
  const objects = [];
  const px = (v) => (num(v, -10, 110, 0) / 100) * W, py = (v) => (num(v, -10, 110, 0) / 100) * H;
  const pw = (v, lo = 0.2) => (num(v, lo, 120, 10) / 100) * W, ph = (v, lo = 0.2) => (num(v, lo, 120, 10) / 100) * H;
  const common = (p) => ({ originX: "left", originY: "top", angle: num(p.angle, -360, 360, 0), opacity: num(p.opacity, 0.05, 1, 1) });
  const bg = d.background;
  let background = "#FFFFFF";
  if (bg && typeof bg === "object" && colour(bg.from) && colour(bg.to)) {
    const a = (num(bg.angle, 0, 360, 90) * Math.PI) / 180, cx = W / 2, cy = H / 2, r = Math.max(W, H) / 2;
    objects.push({ type: "Rect", name: "Background", locked: true, left: 0, top: 0, width: W, height: H, originX: "left", originY: "top", strokeWidth: 0,
      fill: { type: "linear", gradientUnits: "pixels", coords: { x1: cx - Math.cos(a) * r, y1: cy - Math.sin(a) * r, x2: cx + Math.cos(a) * r, y2: cy + Math.sin(a) * r },
        colorStops: [{ offset: 0, color: colour(bg.from) }, { offset: 1, color: colour(bg.to) }], offsetX: 0, offsetY: 0 } });
    background = colour(bg.from);
  } else background = colour(bg, "#FFFFFF");
  let slotN = 0;
  for (const p of (Array.isArray(d.parts) ? d.parts : []).slice(0, opts.maxParts || 40)) {
    if (!p || typeof p !== "object") continue;
    const t = String(p.type || "");
    if (t === "rect") {
      const w = pw(p.w), h = ph(p.h), r = Math.min(w, h) / 2 * num(p.radius, 0, 100, 0) / 50;
      objects.push({ type: "Rect", name: clip(p.name, 30) || "Box", left: px(p.x), top: py(p.y), width: w, height: h, rx: r, ry: r, fill: colour(p.fill, "#E8B230"),
        stroke: colour(p.stroke, null), strokeWidth: colour(p.stroke) ? (num(p.strokeWidth, 0, 5, 0) / 100) * W : 0, ...common(p) });
    } else if (t === "circle") {
      const r = pw(p.r, 0.5);
      objects.push({ type: "Circle", name: clip(p.name, 30) || "Circle", left: px(p.x), top: py(p.y), radius: r, fill: colour(p.fill, "#E8B230"), stroke: colour(p.stroke, null), strokeWidth: colour(p.stroke) ? (num(p.strokeWidth, 0, 5, 0) / 100) * W : 0,
        ...common(p), originX: "center", originY: "center" });
    } else if (t === "line") {
      const x1 = px(p.x1), y1 = py(p.y1), x2 = px(p.x2), y2 = py(p.y2), len = Math.hypot(x2 - x1, y2 - y1);
      if (len < 2) continue;
      objects.push({ type: "Rect", name: "Line", left: (x1 + x2) / 2, top: (y1 + y2) / 2, width: len, height: Math.max(2, (num(p.width, 0.1, 5, 0.5) / 100) * W), fill: colour(p.stroke, "#111111"), strokeWidth: 0,
        ...common(p), originX: "center", originY: "center", angle: (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI });
    } else if (t === "badge") {
      const R = pw(p.r, 1), n = Math.round(num(p.points, 6, 24, 12)), pts = [];
      for (let i = 0; i < n * 2; i++) { const a = (Math.PI / n) * i - Math.PI / 2, q = i % 2 ? R * 0.84 : R; pts.push({ x: +(Math.cos(a) * q).toFixed(2), y: +(Math.sin(a) * q).toFixed(2) }); }
      objects.push({ type: "Polygon", name: "Badge", points: pts, left: px(p.x), top: py(p.y), fill: colour(p.fill, "#E8B230"), strokeWidth: 0, ...common(p), originX: "center", originY: "center" });
    } else if (t === "polygon") {
      // A simple shape (design engine): points are percent of the WIDTH around the centre x,y (like a badge).
      const pts = (Array.isArray(p.points) ? p.points : []).slice(0, 40).map((q) => ({ x: +((num(q?.[0], -60, 60, 0) / 100) * W).toFixed(2), y: +((num(q?.[1], -60, 60, 0) / 100) * W).toFixed(2) }));
      if (pts.length < 3) continue;
      const sc = colour(p.stroke);
      objects.push({ type: "Polygon", name: clip(p.name, 30) || "Shape", points: pts, left: px(p.x), top: py(p.y), fill: colour(p.fill, "#E8B230"),
        stroke: sc || null, strokeWidth: sc ? (num(p.strokeWidth, 0, 5, 0) / 100) * W : 0, ...common(p), originX: "center", originY: "center" });
    } else if (t === "qr" && /^data:image\/svg\+xml;base64,[A-Za-z0-9+/=]+$/.test(String(p.url || ""))) {
      // A QR code (made by the engine): a picture spot filled with it, kept whole.
      objects.push({ type: "Rect", name: "QR code", left: px(p.x), top: py(p.y), width: pw(p.w, 2), height: ph(p.h, 2), rx: 0, ry: 0, fill: "#FFFFFF", strokeWidth: 0, slot: { url: String(p.url), shape: "contain", as: "QR code" }, ...common(p) });
    } else if (t === "photo" || t === "logo") {
      const isLogo = t === "logo";
      const url = isLogo ? logo : photos.length ? photos[(Math.round(num(p.slot, 1, 20, slotN + 1)) - 1) % photos.length] : null;
      slotN++;
      const shape = ["rect", "rounded", "circle"].includes(p.shape) ? p.shape : "rect";
      objects.push({ type: "Rect", name: isLogo ? "Logo spot" : "Photo spot", left: px(p.x), top: py(p.y), width: pw(p.w, 2), height: ph(p.h, 2), rx: 0, ry: 0,
        fill: isLogo ? "rgba(255,255,255,0.35)" : "#D9DEE7", strokeWidth: 0, slot: { url: url || "", shape: isLogo ? "contain" : shape, ...(!isLogo && url && opts.labels?.[url] ? { label: String(opts.labels[url]).slice(0, 40) } : {}) }, ...common(p) });
    } else if (t === "text") {
      let text = clip(p.text, 400).replace(/\\n/g, "\n");
      if (!text) continue;
      if (p.upper) text = text.toUpperCase();
      const font = LAYOUT_FONTS[p.font] ? p.font : "Poppins";
      const want = num(p.weight, 100, 900, 700), weights = LAYOUT_FONTS[font].w;
      const weight = weights.reduce((a, b) => (Math.abs(b - want) < Math.abs(a - want) ? b : a), weights[0]);
      const size = (num(p.size, 1.6, 22, 5) / 100) * W;
      const sc = colour(p.stroke);
      objects.push({ type: "Textbox", name: clip(p.name, 30) || "Text", text, left: px(p.x), top: py(p.y), width: pw(p.w, 5), fontSize: size, fontFamily: font, fontWeight: String(weight),
        fill: colour(p.color, "#111111"), textAlign: ["left", "center", "right"].includes(p.align) ? p.align : "left", lineHeight: num(p.lineHeight, 0.8, 2, 1.1),
        charSpacing: num(p.spacing, -50, 600, 0), stroke: sc || null, strokeWidth: sc ? Math.max(1, (num(p.strokeWidth, 0, 3, 0.4) / 100) * W) : 0, paintFirst: "stroke",
        shadow: p.shadow ? { color: "rgba(0,0,0,0.35)", blur: size * 0.08, offsetX: 0, offsetY: size * 0.03 } : null, ...common(p) });
    }
  }
  if (opts.fix !== false) { fixShapes(objects, background, W, H); fixContrast(objects, background, W); }
  tidyShadows(objects);
  return { version: "6.9.1", background, objects };
}

// ---------- Readable words: every text is checked against what sits behind it ----------
const rgb = (c) => {
  c = String(c || "");
  let m = /^#([0-9a-f]{6})$/i.exec(c); if (m) return [parseInt(m[1].slice(0, 2), 16), parseInt(m[1].slice(2, 4), 16), parseInt(m[1].slice(4), 16), 1];
  m = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+))?\)$/i.exec(c); if (m) return [+m[1], +m[2], +m[3], m[4] == null ? 1 : +m[4]];
  return null;
};
const toHex = (c) => "#" + c.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, "0")).join("").toUpperCase();
const lumOf = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
export const contrast = (a, b) => { const x = lumOf(a), y = lumOf(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
// The colour under a point: the top shape that covers it (see-through shapes mixed with what's beneath).
function colourAt(objects, upTo, x, y, background) {
  for (let i = upTo - 1; i >= 0; i--) {
    const o = objects[i];
    if (o.type === "Textbox" || o.name === "Line") continue;
    let inside = false;
    if (o.type === "Rect") inside = x >= o.left && x <= o.left + o.width && y >= o.top && y <= o.top + o.height;
    else if (o.type === "Circle") inside = Math.hypot(x - o.left, y - o.top) <= o.radius;
    else if (o.type === "Polygon") inside = Math.hypot(x - o.left, y - o.top) <= Math.max(...o.points.map((p) => Math.hypot(p.x, p.y))) * 0.9;
    if (!inside) continue;
    if (o.slot) return o.name === "Logo spot" ? colourAt(objects, i, x, y, background) : null; // a photo: unknown, needs a box
    let c = o.fill && typeof o.fill === "object" ? (() => { const a = rgb(o.fill.colorStops[0].color), b = rgb(o.fill.colorStops[1].color); return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, 1]; })() : rgb(o.fill);
    if (!c) continue;
    const alpha = c[3] * (o.opacity ?? 1);
    if (alpha >= 0.98) return c;
    const under = colourAt(objects, i, x, y, background);
    if (!under) return null;
    return [0, 1, 2].map((k) => c[k] * alpha + under[k] * (1 - alpha)).concat(1);
  }
  return rgb(background) || [255, 255, 255, 1];
}
// Boxes, circles and badges must stand out from what's behind them (a darker gold badge on gold disappears).
// A shape that blends in gets the design's own colour that stands out most (its words are re-checked after).
// Big panels (over 60% of the page), see-through shapes, photo spots and shapes with a clear border are left alone.
export function fixShapes(objects, background, W, H) {
  const palette = [...new Set([background, ...objects.map((o) => (typeof o.fill === "string" ? o.fill : null))].filter((c) => rgb(c) && rgb(c)[3] === 1).map((c) => toHex(rgb(c))))];
  objects.forEach((o, i) => {
    if (o.type === "Textbox" || o.slot || o.name === "Line" || o.name === "Background" || /^QR/.test(o.name || "") || typeof o.fill !== "string") return; // a QR stays on white
    const fc = rgb(o.fill); if (!fc || fc[3] * (o.opacity ?? 1) < 0.6) return;
    const area = o.type === "Circle" ? Math.PI * o.radius ** 2 : o.type === "Polygon" ? Math.PI * Math.max(...o.points.map((p) => Math.hypot(p.x, p.y))) ** 2 * 0.8 : o.width * o.height;
    if (area > W * H * 0.6) return;
    const cx = o.type === "Rect" ? o.left + o.width / 2 : o.left, cy = o.type === "Rect" ? o.top + o.height / 2 : o.top;
    const under = colourAt(objects, i, cx, cy, background); if (!under) return;
    const sc = rgb(o.stroke);
    if (sc && o.strokeWidth >= W * 0.003 && contrast(sc, under) >= 2) return;
    if (contrast(fc, under) >= 1.6 || Math.hypot(fc[0] - under[0], fc[1] - under[1], fc[2] - under[2]) >= 110) return; // brighter/darker, or clearly another colour (red on green)
    const best = palette.map((c) => ({ c, r: contrast(rgb(c), under) })).filter((x) => x.c !== toHex(fc)).sort((a, b) => b.r - a.r)[0];
    o.fill = best && best.r >= 1.6 ? best.c : (lumOf(under) > 0.4 ? "#1F2937" : "#FFFFFF");
  });
}
// A shadow only helps light words (on photos or dark colours). Under dark words it looks like a blur: removed.
function tidyShadows(objects) {
  for (const t of objects) if (t.type === "Textbox" && t.shadow) { const c = rgb(t.fill); if (!c || lumOf(c) < 0.45) t.shadow = null; }
}
export function fixContrast(objects, background, W) {
  const palette = [...new Set(objects.flatMap((o) => [typeof o.fill === "string" ? o.fill : null, o.type === "Textbox" ? null : o.stroke]).filter((c) => rgb(c) && rgb(c)[3] === 1).map((c) => toHex(rgb(c))))];
  objects.forEach((t, i) => {
    if (t.type !== "Textbox") return;
    const lines = String(t.text).split("\n").length, h = t.fontSize * (t.lineHeight || 1.1) * 1.13 * lines;
    // Where the letters are: the longest line's rough width, placed by the alignment (not the whole text box).
    const longest = Math.max(...String(t.text).split("\n").map((l) => l.length)), wide = Math.min(t.width, longest * t.fontSize * 0.62);
    const x0 = t.textAlign === "center" ? t.left + (t.width - wide) / 2 : t.textAlign === "right" ? t.left + t.width - wide : t.left;
    const pts = [[x0 + wide / 2, t.top + h / 2], [x0 + wide * 0.2, t.top + h / 2], [x0 + wide * 0.8, t.top + h / 2]];
    const bgs = pts.map(([x, y]) => colourAt(objects, i, x, y, background));
    if (bgs.some((b) => !b)) return; // over a photo: the prompt asks for a box there
    const fg = rgb(t.fill); if (!fg) return;
    const need = t.fontSize >= W * 0.045 || (t.fontSize >= W * 0.03 && Number(t.fontWeight) >= 700) ? 3.2 : 4.5;
    const worst = (c) => Math.min(...bgs.map((b) => contrast(c, b)));
    if (worst(fg) >= need) return;
    // Prefer the design's own colours, then near-black / white: the most readable one that passes.
    const choices = [...palette, "#111111", "#FFFFFF"].map((c) => ({ c, r: worst(rgb(c)) }));
    const ok = choices.filter((x) => x.r >= need);
    const pick = (ok.length ? ok.filter((x) => palette.includes(x.c)).sort((a, b) => b.r - a.r)[0] || ok.sort((a, b) => b.r - a.r)[0] : choices.sort((a, b) => b.r - a.r)[0]).c;
    t.fill = pick;
    if (t.stroke && contrast(rgb(t.stroke) || [0, 0, 0, 1], rgb(pick)) < 1.5) { t.stroke = null; t.strokeWidth = 0; }
  });
}

// Phone numbers and naira amounts the customer typed that the draft left out (so staff can add them).
export function missingFacts(brief, designs) {
  const text = designs.map((d) => d.objects.filter((o) => o.type === "Textbox").map((o) => o.text).join(" ")).join(" ").replace(/[\s-]/g, "");
  const facts = [...new Set([...(String(brief).match(/(?:\+?234|0)[789][01]\d[\s-]?\d{3}[\s-]?\d{4}/g) || []), ...(String(brief).match(/₦\s?\d[\d,]*\d(?:\.\d+)?k?|₦\s?\d/gi) || [])])];
  return facts.filter((f) => !text.includes(f.replace(/[\s-]/g, "")));
}

export async function aiLayouts({ r, brief, size, sample, count = 2, photos = [], logo = null }, budgetMs = 50000) {
  const provider = pickProvider();
  if (!provider) return { ok: false, error: "No AI is set up yet (Admin → Settings → Keys & connections)." };
  const z = EDITOR_SIZES[size];
  if (!z) return { ok: false, error: "Pick a size for the design." };
  brief = clip(brief, 4000);
  if (brief.length < 4) return { ok: false, error: "Type what the customer wants first." };
  count = Math.round(num(count, 1, 3, 2));
  const day = `editor_ai:${new Date().toISOString().slice(0, 10)}`;
  const used = Number((await getMeta([day]))[day] || 0);
  if (used >= DAILY()) return { ok: false, error: `Today's AI draft limit (${DAILY()}) is used up. It resets tomorrow.` };
  const pics = [];
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(sample || ""));
  if (m && m[2].length < 2_800_000) pics.push({ mime: m[1], data: m[2] });
  const src = r ? await orderSources(r, 2) : { files: [], texts: [], text: "" };
  const prompt = `WHAT THE CUSTOMER WANTS\n${brief}\n\n${r ? `ORDER: ${clip(r.interest, 60)} for ${clip(r.name, 80)}${r.business ? ` (${clip(r.business, 80)})` : ""}\n` : ""}` +
    `DESIGN SIZE: ${z.label}, ${z.w} x ${z.h} px.\nPHOTOS AVAILABLE FOR PHOTO SPOTS: ${photos.length}${logo ? "; the customer has a LOGO (use one logo spot)" : "; no logo (write the business name as text instead)"}.\n` +
    (pics.length ? "The LAST attached picture is the customer's SAMPLE: follow its layout idea, mood and colours, but make it original with their words. Do not copy other businesses' names or logos.\n" : "") +
    (src.files.length ? `The first ${src.files.length} attached picture(s) are from the order (their photos or files).\n` : "") + `\nPlan ${count} option(s) now.`;
  const model = provider.name === "anthropic" ? process.env.ANTHROPIC_DESIGN_MODEL || "claude-haiku-5-5" : undefined;
  try {
    const out = await provider.call(provider.start([{ role: "user", content: prompt, images: [...src.files, ...pics] }]), SYSTEM(z.w, z.h, count), [], budgetMs, { maxTokens: 7000, attemptMs: budgetMs - 1500, model });
    await setMeta(day, String(used + 1));
    const t = String(out.text || "");
    let j; try { j = JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)); } catch { return { ok: false, error: "The AI didn't return a usable layout. Please try again." }; }
    const designs = (Array.isArray(j.designs) ? j.designs : []).slice(0, count).map((d) => ({ name: clip(d?.name, 60) || "AI draft", data: layoutToEditor(d || {}, z.w, z.h, photos, logo) }))
      .filter((d) => d.data.objects.some((o) => o.type === "Textbox"));
    if (!designs.length) return { ok: false, error: "The AI's layout had no words in it. Please try again." };
    return { ok: true, size, width: z.w, height: z.h, designs, missing: missingFacts(brief, designs.map((d) => d.data)), used: used + 1, limit: DAILY() };
  } catch (err) {
    console.error("ai layout failed", err.code, err.message);
    return { ok: false, error: friendlyAiError(err) };
  }
}
