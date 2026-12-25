import { sameText } from "./content.mjs";
// The design engine's composer: one layout STRUCTURE (where the photo goes, how text is aligned, where the price and
// contact sit, which accents) + one LOOK (fonts, palette, margins, scale, pattern) + the customer's content →
// a list of simple parts (the same format as the AI drafts), then the editor's format. Text is measured and wrapped
// before it is placed, so nothing overflows or overlaps; facts (prices, phones, dates, names) are never shortened.
import { fit, linesHeight, textWidth, floors } from "./text.mjs";
import { qrTarget, qrDataUrl } from "./qr.mjs";

// ---------- colours ----------
const rgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const lum = (h) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; const [r, g, b] = rgb(h); return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
export const contrastOf = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
/** The most readable of the choices on a background (prefers the earlier ones when they pass). */
export function inkOn(bg, choices, need = 4.5) {
  const all = [...choices, "#111111", "#FFFFFF"];
  return all.find((c) => contrastOf(c, bg) >= need) || all.sort((a, b) => contrastOf(b, bg) - contrastOf(a, bg))[0];
}
export const mix = (a, b, t) => "#" + rgb(a).map((v, i) => Math.round(v + (rgb(b)[i] - v) * t).toString(16).padStart(2, "0")).join("").toUpperCase();

/** Roles for one design: page, panel, accent and the text colour on each (all contrast-checked). */
export function rolesFor(pal, mode) {
  const page = mode === "dark" ? pal.dark : pal.light;
  const panel = mode === "dark" ? pal.light : pal.dark;
  // pop: a third colour (when the flyer suits more than two) for the offer and the decoration; else the accent.
  const r = { page, panel, accent: pal.accent, dark: pal.dark, light: pal.light, pop: pal.pop || pal.accent };
  r.pageInk = inkOn(page, mode === "dark" ? [pal.light, "#FFFFFF"] : [pal.ink, pal.dark]);
  r.pageHead = contrastOf(pal.accent, page) >= 3.2 && mode === "dark" ? pal.accent : r.pageInk;
  r.panelInk = inkOn(panel, mode === "dark" ? [pal.ink, pal.dark] : [pal.light, "#FFFFFF"]);
  r.accentInk = inkOn(pal.accent, [pal.dark, pal.ink, "#FFFFFF"]);
  r.popInk = inkOn(r.pop, [pal.dark, pal.ink, "#FFFFFF"]);
  r.muted = mix(r.pageInk, page, 0.25);
  return r;
}

// ---------- parts (px while composing; converted to percent at the end) ----------
const T = (o) => ({ type: "text", lineHeight: 1.1, align: "left", ...o });
const R = (o) => ({ type: "rect", radius: 0, opacity: 1, ...o });
const CIRC = (o) => ({ type: "circle", opacity: 1, ...o });
const POLY = (o) => ({ type: "polygon", opacity: 1, ...o });
const star = (n, inner = 0.84) => Array.from({ length: n * 2 }, (_, i) => { const a = (Math.PI / n) * i - Math.PI / 2, q = i % 2 ? inner : 1; return [Math.cos(a) * q, Math.sin(a) * q]; });

/** Px parts → the percent format layoutToEditor reads. */
export function toPercent(parts, W, H) {
  return parts.map((p) => {
    const q = { ...p };
    if ("x" in q) q.x = +(q.x / W * 100).toFixed(3);
    if ("y" in q) q.y = +(q.y / H * 100).toFixed(3);
    if ("w" in q) q.w = +(q.w / W * 100).toFixed(3);
    if ("h" in q) q.h = +(q.h / H * 100).toFixed(3);
    if ("r" in q) q.r = +(q.r / W * 100).toFixed(3);
    if ("size" in q) q.size = +(q.size / W * 100).toFixed(3);
    if ("strokeWidth" in q) q.strokeWidth = +(q.strokeWidth / W * 100).toFixed(3);
    if ("width" in q) q.width = +(q.width / W * 100).toFixed(3);
    if ("x1" in q) { q.x1 = +(q.x1 / W * 100).toFixed(3); q.x2 = +(q.x2 / W * 100).toFixed(3); q.y1 = +(q.y1 / H * 100).toFixed(3); q.y2 = +(q.y2 / H * 100).toFixed(3); }
    if (q.points && q.scale) {
      // Fabric puts the middle of a polygon's box at left/top: move it so point (0,0) lands where we meant.
      const xs = q.points.map((p) => p[0]), ys = q.points.map((p) => p[1]);
      const ox = ((Math.min(...xs) + Math.max(...xs)) / 2) * q.scale, oy = ((Math.min(...ys) + Math.max(...ys)) / 2) * q.scale;
      const a = ((q.angle || 0) * Math.PI) / 180, rx = ox * Math.cos(a) - oy * Math.sin(a), ry = ox * Math.sin(a) + oy * Math.cos(a);
      q.x = +((p.x + rx) / W * 100).toFixed(3); q.y = +((p.y + ry) / H * 100).toFixed(3);
      q.points = q.points.map(([a, b]) => [+(a * q.scale / W * 100).toFixed(3), +(b * q.scale / W * 100).toFixed(3)]); delete q.scale;
    }
    return q;
  });
}

// ---------- decoration patterns (a few faint shapes at the edges, never under the main words) ----------
function pattern(kind, box, ro, rand, W) {
  const out = [], u = W / 1080, [x0, y0, x1, y1] = box; // the free corner area to decorate
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, s = Math.min(x1 - x0, y1 - y0);
  if (s < 40 * u) return out;
  const col = [ro.accent, ro.pop !== ro.accent ? ro.pop : ro.light, ro.dark];
  if (kind === "dots") for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) out.push(CIRC({ name: "Pattern", x: x0 + s * (0.2 + i * 0.3), y: y0 + s * (0.2 + j * 0.3), r: s * 0.05, fill: ro.accent, opacity: 0.35 }));
  if (kind === "stripes") for (let i = 0; i < 4; i++) out.push(R({ name: "Pattern", x: x0 + i * s * 0.22, y: y0, w: s * 0.07, h: s, fill: ro.accent, opacity: 0.3, angle: 20 }));
  if (kind === "confetti") for (let i = 0; i < 8; i++) out.push(R({ name: "Pattern", x: x0 + rand() * s, y: y0 + rand() * s, w: s * 0.08, h: s * 0.03, fill: col[i % 3], opacity: 0.7, angle: Math.round(rand() * 180), radius: 40 }));
  if (kind === "sparkle") for (let i = 0; i < 4; i++) out.push(POLY({ name: "Pattern", x: x0 + s * (0.2 + rand() * 0.6), y: y0 + s * (0.2 + rand() * 0.6), points: star(4, 0.3), scale: s * (0.08 + rand() * 0.07), fill: ro.accent, opacity: 0.8 }));
  if (kind === "ankara") {
    for (let i = 3; i >= 1; i--) out.push(CIRC({ name: "Pattern", x: cx, y: cy, r: s * 0.15 * i, fill: i % 2 ? ro.accent : ro.dark, opacity: 0.55 }));
    out.push(POLY({ name: "Pattern", x: cx, y: cy, points: [[0, -1], [1, 0], [0, 1], [-1, 0]], scale: s * 0.12, fill: ro.light, opacity: 0.9 }));
    for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) out.push(POLY({ name: "Pattern", x: cx + dx * s * 0.42, y: cy + dy * s * 0.42, points: [[0, -1], [1, 0], [0, 1], [-1, 0]], scale: s * 0.06, fill: ro.accent, opacity: 0.6 }));
  }
  if (kind === "leaves") for (let i = 0; i < 3; i++) out.push(POLY({ name: "Pattern", x: x0 + s * (0.3 + i * 0.22), y: y0 + s * (0.35 + (i % 2) * 0.25), points: [[0, -1], [0.45, -0.3], [0.35, 0.4], [0, 1], [-0.35, 0.4], [-0.45, -0.3]], scale: s * 0.16, fill: ro.accent, opacity: 0.45, angle: -30 + i * 30 }));
  if (kind === "rays") for (let i = 0; i < 5; i++) out.push(POLY({ name: "Pattern", x: cx, y: y0, points: [[0, 0], [-0.08, 1], [0.08, 1]], scale: s, fill: ro.accent, opacity: 0.12, angle: -50 + i * 25 }));
  return out;
}

// ---------- structures ----------
// photo: where the picture goes. align: text alignment. price: how the offer/price is shown. contact: how the phone
// line is shown. accent: the look's shape used as a structural accent. stack: where the words sit in their area.
export const S = (id, name, kinds, o) => ({ id, name, kinds, orient: o.orient || ["portrait", "square", "landscape"], photo: "none", ps: 0.5, align: "left", price: "badge", contact: "bar", accent: "", stack: "top", mode: "", ...o });

const KIND_POSTER = ["flyer", "post", "status", "invitation", "banner", "menu"];
export const STRUCTURES = [
  // Photo-led posters
  S("photo-top", "Big photo on top", KIND_POSTER, { photo: "top", ps: 0.55, price: "badge", contact: "bar" }),
  S("photo-top-center", "Photo on top, centred words", KIND_POSTER, { photo: "top", ps: 0.5, align: "center", price: "pill", contact: "pill", accent: "line" }),
  S("photo-bottom", "Headline first, photo below", KIND_POSTER, { photo: "bottom", ps: 0.45, price: "circle", contact: "line", orient: ["portrait", "square"] }),
  S("photo-left", "Photo left, words right", KIND_POSTER, { photo: "left", ps: 0.48, price: "pill", contact: "line", orient: ["square", "landscape", "portrait"] }),
  S("photo-right", "Words left, photo right", KIND_POSTER, { photo: "right", ps: 0.46, price: "big", contact: "pill", accent: "bar" }),
  S("photo-full", "Full photo with a panel", KIND_POSTER, { photo: "full", align: "left", price: "badge", contact: "bar", stack: "bottom" }),
  S("photo-full-center", "Full photo, centred panel", KIND_POSTER, { photo: "full", align: "center", price: "pill", contact: "pill", stack: "middle", panel: "card" }),
  S("photo-circle", "Round photo, centred", KIND_POSTER, { photo: "circle", align: "center", price: "badge", contact: "bar", accent: "circle", orient: ["portrait", "square"] }),
  S("photo-inset", "Framed photo", KIND_POSTER, { photo: "inset", ps: 0.46, align: "left", price: "tag", contact: "line", accent: "frame" }),
  S("photo-band", "Photo band across the middle", KIND_POSTER, { photo: "band", ps: 0.34, align: "center", price: "pill", contact: "bar", orient: ["portrait", "square"] }),
  S("photo-split-slant", "Slanted colour block over photo", KIND_POSTER, { photo: "top", ps: 0.6, align: "left", price: "badge", contact: "pill", accent: "slant" }),
  // Type-led posters (great with or without a photo)
  S("type-poster", "Big type poster", KIND_POSTER, { photo: "none", align: "left", price: "big", contact: "bar", accent: "bar", stack: "spread" }),
  S("type-center", "Centred classic", KIND_POSTER, { photo: "none", align: "center", price: "pill", contact: "line", accent: "frame", stack: "middle" }),
  S("type-card", "Card on a colour field", KIND_POSTER, { photo: "none", align: "center", price: "circle", contact: "pill", panel: "card", stack: "middle" }),
  S("type-sidebar", "Colour sidebar", KIND_POSTER, { photo: "none", align: "left", price: "tag", contact: "line", accent: "sidebar", stack: "middle" }),
  S("type-bottom-heavy", "Headline at the bottom", KIND_POSTER, { photo: "none", align: "left", price: "badge", contact: "bar", stack: "bottom", accent: "circle" }),
  S("type-stripe", "Headline on a stripe", KIND_POSTER, { photo: "none", align: "center", price: "big", contact: "bar", accent: "stripe", stack: "middle" }),
  S("type-right", "Right-aligned editorial", KIND_POSTER, { photo: "none", align: "right", price: "pill", contact: "line", accent: "line", stack: "spread" }),
  // Business cards
  ...["left", "center", "right"].flatMap((al) => [
    S(`card-band-${al}`, `Colour band, ${al} text`, ["card"], { photo: "logo-left", align: al, accent: "band-top", contact: "lines", price: "none" }),
    S(`card-side-${al}`, `Side block, ${al} text`, ["card"], { photo: "logo-block", align: al, accent: "side-block", contact: "lines", price: "none" }),
    S(`card-plain-${al}`, `Clean, ${al} text`, ["card"], { photo: "logo-top", align: al, accent: "line", contact: "lines", price: "none" }),
    S(`card-bottom-${al}`, `Bottom bar, ${al} text`, ["card"], { photo: "logo-top", align: al, accent: "band-bottom", contact: "lines", price: "none" }),
    S(`card-split-${al}`, `Two halves, ${al} text`, ["card"], { photo: "logo-half", align: al, accent: "half", contact: "lines", price: "none" }),
    S(`card-frame-${al}`, `Framed, ${al} text`, ["card"], { photo: "logo-top", align: al, accent: "frame", contact: "lines", price: "none", mode: "dark" }),
  ]),
  // Letterheads
  ...["left", "center", "right"].flatMap((al) => [
    S(`lh-top-${al}`, `Header line, ${al}`, ["letterhead"], { align: al, accent: "line", contact: "footer-line" }),
    S(`lh-band-${al}`, `Colour header band, ${al}`, ["letterhead"], { align: al, accent: "band-top", contact: "footer-bar" }),
    S(`lh-side-${al}`, `Side stripe, ${al}`, ["letterhead"], { align: al, accent: "sidebar", contact: "footer-line" }),
    S(`lh-corner-${al}`, `Corner shapes, ${al}`, ["letterhead"], { align: al, accent: "corners", contact: "footer-bar" }),
    S(`lh-frame-${al}`, `Thin frame, ${al}`, ["letterhead"], { align: al, accent: "frame", contact: "footer-line" }),
    S(`lh-split-${al}`, `Split footer, ${al}`, ["letterhead"], { align: al, accent: "band-bottom", contact: "footer-columns" }),
  ]),
  // Certificates
  ...["center", "left"].flatMap((al) => [
    S(`cert-frame-${al}`, `Double frame, ${al}`, ["certificate"], { align: al, accent: "frame2", price: "seal-bottom" }),
    S(`cert-ribbon-${al}`, `Ribbon corner, ${al}`, ["certificate"], { align: al, accent: "ribbon", price: "seal-right" }),
    S(`cert-band-${al}`, `Side band, ${al}`, ["certificate"], { align: al, accent: "sidebar", price: "seal-bottom" }),
    S(`cert-top-${al}`, `Top band, ${al}`, ["certificate"], { align: al, accent: "band-top", price: "seal-right" }),
    S(`cert-corners-${al}`, `Corner ornaments, ${al}`, ["certificate"], { align: al, accent: "corners", price: "seal-bottom" }),
    S(`cert-dark-${al}`, `Dark & gold, ${al}`, ["certificate"], { align: al, accent: "frame", price: "seal-right", mode: "dark" }),
    S(`cert-line-${al}`, `Minimal lines, ${al}`, ["certificate"], { align: al, accent: "line", price: "seal-bottom" }),
    S(`cert-pattern-${al}`, `Patterned border, ${al}`, ["certificate"], { align: al, accent: "pattern-edge", price: "seal-right" }),
  ]),
  // Labels (photo optional)
  ...["left", "center"].flatMap((al) => [
    S(`label-band-${al}`, `Colour band, ${al}`, ["label"], { align: al, accent: "band-top", photo: "none", price: "pill", contact: "line" }),
    S(`label-photo-${al}`, `Photo side, ${al}`, ["label"], { align: al, photo: "left", ps: 0.38, price: "pill", contact: "line" }),
    S(`label-circle-${al}`, `Round seal, ${al}`, ["label"], { align: al, accent: "circle", photo: "none", price: "circle", contact: "line" }),
    S(`label-frame-${al}`, `Framed, ${al}`, ["label"], { align: al, accent: "frame", photo: "none", price: "tag", contact: "line", mode: "dark" }),
    S(`label-stripe-${al}`, `Stripe, ${al}`, ["label"], { align: al, accent: "stripe", photo: "none", price: "big", contact: "line" }),
    S(`label-side-${al}`, `Side block, ${al}`, ["label"], { align: al, accent: "sidebar", photo: "none", price: "pill", contact: "line" }),
    S(`label-full-${al}`, `Photo background, ${al}`, ["label"], { align: al, photo: "full", price: "badge", contact: "line", panel: "card" }),
    S(`label-minimal-${al}`, `Minimal, ${al}`, ["label"], { align: al, accent: "line", photo: "none", price: "big", contact: "line" }),
  ]),
];
// Extra poster variations so every poster category (portrait, square and landscape) has at least 15 structures.
for (const [id, name, o] of [
  ["photo-top-dark", "Photo on top, dark panel", { photo: "top", ps: 0.5, price: "tag", contact: "line", mode: "dark", accent: "line" }],
  ["photo-left-card", "Photo left with a card", { photo: "left", ps: 0.55, price: "badge", contact: "pill", panel: "card", orient: ["square", "landscape", "portrait"] }],
  ["photo-right-center", "Photo right, centred words", { photo: "right", ps: 0.42, align: "center", price: "circle", contact: "line", orient: ["square", "landscape"] }],
  ["photo-full-top", "Full photo, words at the top", { photo: "full", align: "center", price: "badge", contact: "bar", stack: "top" }],
  ["type-landscape-split", "Two-colour split", { photo: "none", align: "left", price: "circle", contact: "pill", accent: "half", stack: "middle", orient: ["landscape", "square"] }],
  ["type-corners", "Corner shapes", { photo: "none", align: "center", price: "badge", contact: "line", accent: "corners", stack: "middle" }],
]) STRUCTURES.push(S(id, name, KIND_POSTER, o));

export const orientOf = (W, H) => (H / W > 1.15 ? "portrait" : W / H > 1.3 ? "landscape" : "square");

// ---------- the composer ----------
export const MAX_PHOTOS = 12;
/** Cells for n photos inside box [x0,y0,x1,y1]: 3 = one big + two; otherwise the grid whose cells are closest to
 *  square, with a short last row stretched to fill the width (no empty holes). */
export function collage(box, n, gap = 0) {
  const [x0, y0, x1, y1] = box, w = x1 - x0, h = y1 - y0, out = [];
  if (n <= 1) return [box];
  if (n === 3) {
    if (w >= h) { const bw = (w - gap) * 0.58; out.push([x0, y0, x0 + bw, y1]); const hh = (h - gap) / 2; out.push([x0 + bw + gap, y0, x1, y0 + hh], [x0 + bw + gap, y0 + hh + gap, x1, y1]); }
    else { const bh = (h - gap) * 0.58; out.push([x0, y0, x1, y0 + bh]); const hw = (w - gap) / 2; out.push([x0, y0 + bh + gap, x0 + hw, y1], [x0 + hw + gap, y0 + bh + gap, x1, y1]); }
    return out;
  }
  let best = null;
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols), cw = (w - gap * (cols - 1)) / cols, ch = (h - gap * (rows - 1)) / rows;
    const score = Math.abs(Math.log(cw / ch)) + (rows * cols - n) * 0.15;
    if (!best || score < best.score) best = { cols, rows, score };
  }
  const { cols, rows } = best, ch = (h - gap * (rows - 1)) / rows;
  for (let r = 0, k = 0; r < rows; r++) {
    const inRow = Math.min(cols, n - k), cw = (w - gap * (inRow - 1)) / inRow;
    for (let c = 0; c < inRow; c++, k++) out.push([x0 + c * (cw + gap), y0 + r * (ch + gap), x0 + c * (cw + gap) + cw, y0 + r * (ch + gap) + ch]);
  }
  return out;
}

/**
 * One design. ctx: { W, H, kind, st (structure), look, pal, fonts, mode, content, hasPhotos, logo, seed }
 * Returns { parts (px), background, warnings[] }.
 */
export function compose(ctx) {
  const { W, H, st, look, pal, fonts, content: c } = ctx;
  const u = W / 1080, U = Math.min(W, H) / 1080; // u: width units, U: small-side units (cards/labels)
  const ori = orientOf(W, H);
  let seed = ctx.seed || 1; const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const mode = st.mode || ctx.mode || "light";
  const ro = rolesFor(pal, mode);
  const parts = [], warnings = [];
  const m = Math.round(Math.min(W, H) * look.margin / 100);
  const head = { font: fonts.head, weight: fonts.hw, upper: fonts.upper };
  const body = { font: fonts.body, weight: fonts.bw };
  const bold = { font: fonts.body, weight: Math.min(900, Math.max(fonts.bw, 700)) };
  const logo = ctx.logo;

  if (ctx.kind === "letterhead") return letterhead(ctx, ro, m, head, body, bold, warnings);
  if (ctx.kind === "certificate") return certificate(ctx, ro, m, head, body, bold, warnings);
  if (ctx.kind === "card") { const front = businessCard(ctx, ro, m, head, body, bold, warnings); front.back = cardBack(ctx, ro, m, head, body); return front; }

  // 1) Photo and text areas.
  let area = [m, m, W - m, H - m]; // x0, y0, x1, y1 for the words
  let onPhoto = false, photoBox = null;
  const photo = ctx.hasPhotos ? st.photo : "none";
  const ps = st.ps * (ctx.shrink || 1);
  if (photo === "top") { photoBox = [0, 0, W, H * ps]; area = [m, H * ps + m * 0.8, W - m, H - m]; }
  else if (photo === "bottom") { photoBox = [0, H * (1 - ps), W, H]; area = [m, m, W - m, H * (1 - ps) - m * 0.6]; }
  else if (photo === "left") { photoBox = [0, 0, W * ps, H]; area = [W * ps + m, m, W - m, H - m]; }
  else if (photo === "right") { photoBox = [W * (1 - ps), 0, W, H]; area = [m, m, W * (1 - ps) - m, H - m]; }
  else if (photo === "full") { photoBox = [0, 0, W, H]; onPhoto = true; }
  else if (photo === "circle") { const d = Math.min(W - 2 * m, H * 0.42 * (ctx.shrink || 1)); photoBox = [(W - d) / 2, m * 1.4, (W + d) / 2, m * 1.4 + d]; area = [m, m * 1.4 + d + m * 0.7, W - m, H - m]; }
  else if (photo === "inset") { photoBox = [m, m, W - m, m + (H - 2 * m) * ps]; area = [m, m + (H - 2 * m) * ps + m * 0.7, W - m, H - m]; }
  else if (photo === "band") { const bh = H * ps, by = H * 0.86 - bh; photoBox = [0, by, W, by + bh]; area = [m, m, W - m, by - m * 0.5]; }
  // Landscape: a top/bottom photo becomes a side photo (so the words keep their width).
  if (ori === "landscape" && (photo === "top" || photo === "bottom" || photo === "band" || photo === "inset" || photo === "circle")) {
    const left = photo === "bottom"; photoBox = left ? [0, 0, W * 0.42, H] : [W * 0.58, 0, W, H]; area = left ? [W * 0.42 + m, m, W - m, H - m] : [m, m, W * 0.58 - m, H - m];
  }
  // WhatsApp / Instagram status: their buttons cover the top and bottom 10%, so the words stay in the middle.
  let cStyleOverride = null;
  if (ctx.kind === "status") { area[1] = Math.max(area[1], H * 0.1); area[3] = Math.min(area[3], H * 0.9); if (st.contact === "bar") cStyleOverride = "pill"; }
  // 2) Background, accents and the photo itself.
  parts.push(R({ name: "Background", x: 0, y: 0, w: W, h: H, fill: ro.page }));
  const accentShape = st.accent || "";
  if (accentShape === "sidebar") { parts.push(R({ name: "Accent", x: 0, y: 0, w: m * 0.9, h: H, fill: ro.accent })); area[0] = Math.max(area[0], m * 1.6); }
  if (accentShape === "half") { const hw = ori === "landscape" ? W * 0.4 : W; const hh = ori === "landscape" ? H : H * 0.42; parts.push(R({ name: "Accent", x: 0, y: 0, w: hw, h: hh, fill: ro.dark === ro.page ? ro.accent : ro.dark })); }
  if (accentShape === "circle") parts.push(CIRC({ name: "Accent", x: W * (st.align === "right" ? 0.1 : 0.92), y: H * 0.1, r: Math.min(W, H) * 0.32, fill: ro.accent, opacity: 0.22 }));
  if (accentShape === "stripe") { const sy = area[1] + (area[3] - area[1]) * 0.18; parts.push(R({ name: "Accent", x: 0, y: sy, w: W, h: (area[3] - area[1]) * 0.3, fill: ro.dark === ro.page ? ro.accent : ro.dark, opacity: 0.95 })); }
  if (accentShape === "corners") for (const [x, y] of [[0, 0], [W, H]]) parts.push(POLY({ name: "Accent", x, y, points: [[-1, -1], [1, -1], [-1, 1]].map(([a, b]) => [x ? -a : a, y ? -b : b]), scale: Math.min(W, H) * 0.28, fill: ro.accent, opacity: 0.9 }));
  if (accentShape === "band-top") { parts.push(R({ name: "Accent", x: 0, y: 0, w: W, h: H * 0.16, fill: ro.dark === ro.page ? ro.accent : ro.dark })); area[1] = Math.max(area[1], H * 0.16 + m * 0.6); }
  if (photoBox) {
    const [px0, py0, px1, py1] = photoBox;
    const shape = photo === "circle" ? "circle" : photo === "inset" ? "rounded" : (look.photo || []).includes("rounded") && !["full", "top", "bottom", "left", "right", "band"].includes(photo) ? "rounded" : "rect";
    if (photo === "inset" && (look.shapes || []).includes("frame")) parts.push(R({ name: "Photo frame", x: px0 - 8 * u, y: py0 - 8 * u, w: px1 - px0 + 16 * u, h: py1 - py0 + 16 * u, fill: ro.accent, radius: 6 }));
    const n = Math.max(1, Math.min(MAX_PHOTOS, ctx.photoCount || 1));
    if (n === 1) {
      if (photo === "circle") parts.push(CIRC({ name: "Photo ring", x: (px0 + px1) / 2, y: (py0 + py1) / 2, r: (px1 - px0) / 2 + 10 * u, fill: ro.accent }));
      parts.push({ type: "photo", name: "Photo", x: px0, y: py0, w: px1 - px0, h: py1 - py0, slot: 1, shape });
    } else if (photo === "circle" && n <= 3) {
      // 2–3 round photos side by side in the same space (each with its ring).
      const gap = 18 * u, d = Math.min(py1 - py0, (W - 2 * m - gap * (n - 1)) / n) * 0.96, y = (py0 + py1) / 2, x0 = (W - (d * n + gap * (n - 1))) / 2;
      for (let k = 0; k < n; k++) { const cx = x0 + d / 2 + k * (d + gap); parts.push(CIRC({ name: "Photo ring", x: cx, y, r: d / 2 + 7 * u, fill: ro.accent })); parts.push({ type: "photo", name: "Photo " + (k + 1), x: cx - d / 2, y: y - d / 2, w: d, h: d, slot: k + 1, shape: "circle" }); }
    } else {
      // A collage: every photo gets a cell (one big + two for three photos; an even grid otherwise).
      const gap = (photo === "full" ? 4 : 10) * u;
      collage([px0, py0, px1, py1], n, gap).forEach((c, k) => parts.push({ type: "photo", name: "Photo " + (k + 1), x: c[0], y: c[1], w: c[2] - c[0], h: c[3] - c[1], slot: k + 1, shape: shape === "circle" ? "rounded" : shape }));
    }
    if (photo === "full") parts.push(R({ name: "Photo shade", x: 0, y: 0, w: W, h: H, fill: ro.dark, opacity: 0.35 }));
    if (accentShape === "slant" && photo === "top" && ori !== "landscape") parts.push(R({ name: "Accent", x: -W * 0.1, y: py1 - H * 0.06, w: W * 1.2, h: H * 0.12, fill: ro.page, angle: -5 }));
  }
  if (accentShape === "frame") parts.push(R({ name: "Frame", x: m * 0.45, y: m * 0.45, w: W - m * 0.9, h: H - m * 0.9, fill: "none", stroke: ro.accent, strokeWidth: Math.max(3, 4 * u) }));
  // 3) The words. Contact first (it sits at the bottom), then the stack from the top.
  const contactText = [c.contact, c.handles.join("\u2003\u2003")].filter(Boolean).join("\n");
  let contactTop = area[3];
  const cStyle = cStyleOverride || st.contact;
  // Panels behind words that sit on a photo (never small text straight on a busy image).
  let panel = null;
  if (onPhoto) {
    const pw = st.panel === "card" ? Math.min(W - 2 * m, W * 0.86) : W, ph = H * (ori === "landscape" ? 1 : 0.62);
    const px = st.panel === "card" ? (W - pw) / 2 : 0, py = st.stack === "top" ? 0 : st.stack === "middle" ? (H - ph * 0.9) / 2 : H - ph;
    panel = [px, py, px + pw, py + (st.stack === "middle" ? ph * 0.9 : ph)];
    if (ori === "landscape") panel = st.align === "right" ? [W * 0.45, 0, W, H] : [0, 0, W * 0.55, H];
    parts.push(R({ name: "Text panel", x: panel[0], y: panel[1], w: panel[2] - panel[0], h: panel[3] - panel[1], fill: ro.dark, opacity: 0.86, radius: st.panel === "card" ? 4 : 0 }));
    area = [panel[0] + m, panel[1] + m, panel[2] - m, panel[3] - m];
    if (ctx.kind === "status") { area[1] = Math.max(area[1], H * 0.1); area[3] = Math.min(area[3], H * 0.9); }
  } else if (st.panel === "card") {
    // A card around the words' own area (never over the photo).
    const pad = m * 0.7; panel = [Math.max(m * 0.4, area[0] - pad * 0.3), Math.max(m * 0.4, area[1] - pad * 0.3), Math.min(W - m * 0.4, area[2] + pad * 0.3), Math.min(H - m * 0.4, area[3] + pad * 0.3)];
    parts.push(R({ name: "Card", x: panel[0], y: panel[1], w: panel[2] - panel[0], h: panel[3] - panel[1], fill: ro.dark === ro.page ? ro.light : ro.dark, radius: 6 }));
    area = [panel[0] + pad, panel[1] + pad, panel[2] - pad, panel[3] - pad];
  }
  const width = area[2] - area[0];
  const ink = onPhoto ? inkOn(ro.dark, [ro.light, "#FFFFFF"]) : panel ? inkOn(ro.dark === ro.page ? ro.light : ro.dark, [ro.pageInk === "#FFFFFF" ? ro.dark : ro.light, ro.ink || "#1F2937"]) : ro.pageInk;
  const headInk = onPhoto || panel ? (contrastOf(ro.accent, onPhoto ? ro.dark : ro.dark === ro.page ? ro.light : ro.dark) >= 3.2 ? ro.accent : ink) : ro.pageHead;
  const stripeInk = accentShape === "stripe" ? inkOn(ro.dark === ro.page ? ro.accent : ro.dark, [ro.light, "#FFFFFF", ro.dark]) : null;

  if (contactText) {
    const cs = Math.max(26 * U, Math.min(40 * u, 44 * U)) * (ctx.kind === "status" ? 1.15 : 1);
    let f = fit(contactText, (cStyle === "bar" && !panel ? W - 2 * m - 40 * u : cStyle === "line" ? width : (width - 90 * u) / 1.12), cs, Math.max(22 * U, 18), contactText.split("\n").length, bold.font, bold.weight, false, true);
    if (!f.ok) f = fit(contactText, (cStyle === "bar" && !panel ? W - 2 * m - 40 * u : cStyle === "line" ? width : (width - 90 * u) / 1.12), cs, Math.max(20 * U, 16), 3, bold.font, bold.weight, false, true);
    const h = linesHeight(f.lines.length, f.size, 1.15);
    if (!f.ok) warnings.push("contact-long", "crowded");
    if (cStyle === "bar" && !panel) {
      const pad = Math.max(22 * u, (ctx.safe || 0) + 6 * u), bh = h + pad * 2, by = H - bh;
      parts.push(R({ name: "Contact bar", x: 0, y: by, w: W, h: bh, fill: ro.accent }));
      parts.push(T({ name: "Phone", text: f.lines.join("\n"), x: m, y: by + pad, w: W - 2 * m, size: f.size, font: bold.font, weight: bold.weight, color: ro.accentInk, align: "center", lineHeight: 1.15 }));
      contactTop = Math.min(area[3], by - m * 0.6);
      if (photoBox && photo !== "full" && photoBox[3] > by) warnings.push("contact-over-photo");
    } else if (cStyle === "pill" || (cStyle === "bar" && panel)) {
      const pwid = Math.min(width, Math.max(...f.lines.map((l) => textWidth(l, f.size, bold.font, bold.weight))) * 1.12 + 80 * u), ph = h + 36 * u;
      const px = st.align === "center" ? area[0] + (width - pwid) / 2 : st.align === "right" ? area[2] - pwid : area[0];
      parts.push(R({ name: "Contact pill", x: px, y: area[3] - ph, w: pwid, h: ph, fill: ro.accent, radius: 100 }));
      parts.push(T({ name: "Phone", text: f.lines.join("\n"), x: px + 40 * u, y: area[3] - ph + 18 * u, w: pwid - 80 * u, size: f.size, font: bold.font, weight: bold.weight, color: ro.accentInk, align: "center", lineHeight: 1.15 }));
      contactTop = area[3] - ph - m * 0.5;
    } else {
      const lw = Math.min(width, 220 * u);
      parts.push(R({ name: "Line", x: st.align === "center" ? area[0] + (width - lw) / 2 : st.align === "right" ? area[2] - lw : area[0], y: area[3] - h - 26 * u, w: lw, h: Math.max(3, 4 * u), fill: ro.accent }));
      parts.push(T({ name: "Phone", text: f.lines.join("\n"), x: area[0], y: area[3] - h, w: width, size: f.size, font: bold.font, weight: bold.weight, color: ink, align: st.align, lineHeight: 1.15 }));
      contactTop = area[3] - h - 26 * u - m * 0.5;
    }
  }
  // The stack: business, headline, sub, offer, list, date/venue, details.
  const blocks = [];
  const maxH = (ctx.kind === "banner" ? 130 : ctx.kind === "status" ? 150 : 140) * u * look.headline * (ori === "landscape" ? Math.min(1, H / W * 2.4) : 1);
  const left = area[0], avail = () => contactTop - area[1];
  if (logo) blocks.push({ kind: "logo", h: Math.min(110 * u, avail() * 0.14), w: Math.min(260 * u, width * 0.45) });
  // The small business-name line is left out when the headline IS the name (never the name twice).
  else if (c.business && !sameText(c.business, c.headline)) blocks.push({ kind: "text", name: "Business name", text: c.business, max: 34 * u, min: 18 * u, lines: 2, ...bold, upper: true, color: onPhoto || panel ? ink : ro.muted, spacing: 120, lh: 1.1 });
  if (c.headline) blocks.push({ kind: "text", name: "Headline", text: c.headline, max: maxH, min: 40 * u, lines: ori === "landscape" ? 3 : 4, ...head, color: accentShape === "stripe" ? stripeInk : headInk, lh: 1.02, stripe: accentShape === "stripe" });
  if (st.accent === "line" || (look.shapes || []).includes("line")) blocks.push({ kind: "rule" });
  if (c.sub) blocks.push({ kind: "text", name: "Subheading", text: c.sub, max: 52 * u, min: 26 * u, lines: 3, ...body, weight: Math.max(body.weight, 500), color: ink, lh: 1.2 });
  if (c.offer && st.price !== "none") blocks.push({ kind: "offer", text: c.offer });
  if (c.items.length) blocks.push({ kind: "items", items: c.items });
  if (c.date) blocks.push({ kind: "text", name: "Date", text: c.date, max: 46 * u, min: 24 * u, lines: 3, ...bold, color: onPhoto || panel ? ink : ro.pageHead === ro.pageInk ? ink : ro.pageHead, lh: 1.15 });
  if (c.venue) blocks.push({ kind: "text", name: "Venue", text: c.venue, max: 36 * u, min: 22 * u, lines: 3, ...body, color: ink, lh: 1.2 });
  if (c.details.length) blocks.push({ kind: "text", name: "Details", text: c.details.join("\n"), max: 34 * u, min: 22 * u, lines: 6, ...body, color: ink, lh: 1.3, optional: true });

  // Measure every block; shrink step by step until the stack fits.
  const gap = 26 * u;
  const measure = (k) => blocks.map((b) => {
    if (b.kind === "logo") return { ...b, hh: b.h };
    if (b.kind === "rule") return { ...b, hh: Math.max(4, 6 * u) };
    if (b.kind === "offer") {
      const size = Math.max(30 * u, 74 * u * look.price * k);
      const f = fit(b.text, st.price === "badge" || st.price === "circle" ? Math.min(width, 300 * u) : st.price === "big" ? width : (width - 90 * u) / 1.1, size, 26 * u, 2, head.font, 900, head.upper, true);
      // A badge/circle is exactly as tall as its diameter, so it never covers the next line.
      const tw = Math.max(...f.lines.map((l) => textWidth(l, f.size, head.font, 900, head.upper))) * 1.1, th = linesHeight(f.lines.length, f.size, 1.05);
      const r = Math.max(tw / 2 + 40 * u, th / 2 + 50 * u, f.size * 1.4);
      const hh = st.price === "badge" || st.price === "circle" ? r * 2 : th + (st.price === "big" ? 0 : 44 * u);
      return { ...b, f, hh, r, tw };
    }
    if (b.kind === "items") {
      const n = b.items.length, cols = n > 7 && width > 700 * u ? 2 : 1, rows = Math.ceil(n / cols), cw = (width - (cols - 1) * 40 * u) / cols;
      let size = Math.min(54 * u, Math.max(22 * u, ((avail() * 0.6) / rows) / 1.6)) * k;
      size = Math.max(18 * u, size, floors.key);
      // Smaller until every name fits beside its price (names wrap, but a word is never cut).
      const fits = (sz) => b.items.every((it) => fit(it.name, Math.max(80 * u, cw - textWidth(it.price, sz, bold.font, bold.weight) - 24 * u), sz, sz, 3, body.font, Math.max(500, body.weight)).ok);
      while (size > Math.max(18 * u, floors.key) && !fits(size)) size *= 0.93;
      size = Math.max(size, floors.key);
      const rowH = (it) => { const pw = textWidth(it.price, size, bold.font, bold.weight) + 24 * u; const ln = fit(it.name, Math.max(80 * u, cw - pw), size, size, 3, body.font, Math.max(500, body.weight), false, true).lines.length; return linesHeight(ln, size, 1.15) + size * 0.55; };
      const hh = Math.max(...Array.from({ length: cols }, (_, ci) => b.items.filter((_, i) => i % cols === ci).reduce((t, it) => t + rowH(it), 0)));
      return { ...b, size, cols, cw, rowH, hh };
    }
    // Letter spacing (in 1/1000 em per letter) makes a line wider: measure in a narrower box.
    const f = fit(b.text, width / (1 + (b.spacing || 0) / 1000 / 0.6), Math.max(b.min, b.max * k), b.min, b.lines, b.font, b.weight, b.upper);
    return { ...b, f, hh: linesHeight(f.lines.length, f.size, b.lh) };
  });
  let k = 1, M = measure(k), total = () => M.reduce((t, b) => t + b.hh, 0) + gap * (M.length - 1);
  while (total() > avail() && k > 0.45) { k -= 0.05; M = measure(k); }
  if (total() > avail()) { const i = blocks.findIndex((b) => b.optional); if (i >= 0) { blocks.splice(i, 1); M = measure(k); warnings.push("details-dropped"); } }
  // Still too much: smaller still (never below readable sizes), then the subheading goes (it's never a fact).
  if (total() > avail()) { for (const b of blocks) if (b.min) b.min *= 0.8; while (total() > avail() && k > 0.32) { k -= 0.04; M = measure(k); } }
  if (total() > avail()) { const i = blocks.findIndex((b) => b.name === "Subheading"); if (i >= 0) { blocks.splice(i, 1); M = measure(k); warnings.push("sub-dropped"); } }
  if (total() > avail()) warnings.push("crowded");
  if (M.some((b) => b.f && !b.f.ok)) warnings.push("text-long", "crowded");
  // Place the stack.
  const free = Math.max(0, avail() - total());
  let y = area[1] + (st.stack === "middle" ? free / 2 : st.stack === "bottom" ? free : 0);
  const spread = st.stack === "spread" && M.length > 1 ? free / (M.length - 1) : 0;
  const xFor = (w) => (st.align === "center" ? left + (width - w) / 2 : st.align === "right" ? area[2] - w : left);
  for (const b of M) {
    if (b.kind === "logo") parts.push({ type: "logo", name: "Logo", x: xFor(b.w), y, w: b.w, h: b.hh });
    else if (b.kind === "rule") parts.push(R({ name: "Line", x: xFor(Math.min(160 * u, width)), y, w: Math.min(160 * u, width), h: b.hh, fill: ro.accent }));
    else if (b.kind === "offer") {
      const f = b.f, tw = b.tw, th = linesHeight(f.lines.length, f.size, 1.05);
      if (st.price === "badge" || st.price === "circle") {
        const r = b.r, cx = xFor(r * 2) + r, cy = y + r;
        parts.push(st.price === "badge" ? POLY({ name: "Price badge", x: cx, y: cy, points: star(14, 0.88), scale: r, fill: ro.pop }) : CIRC({ name: "Price circle", x: cx, y: cy, r, fill: ro.pop }));
        parts.push(T({ name: "Price", text: f.lines.join("\n"), x: cx - r + 20 * u, y: cy - th / 2, w: r * 2 - 40 * u, size: f.size, font: head.font, weight: 900, upper: head.upper, color: ro.popInk, align: "center", lineHeight: 1.05 }));
      } else if (st.price === "big") {
        parts.push(T({ name: "Price", text: f.lines.join("\n"), x: left, y, w: width, size: f.size, font: head.font, weight: 900, upper: head.upper, color: [ro.pop, ro.accent].find((c) => contrastOf(c, onPhoto || panel ? ro.dark : ro.page) >= 3) || ink, align: st.align, lineHeight: 1.05 })); // the pop colour when it reads well
      } else {
        const pw = Math.min(width, tw + 90 * u), x = xFor(pw);
        parts.push(R({ name: st.price === "tag" ? "Price tag" : "Price pill", x, y, w: pw, h: b.hh, fill: ro.pop, radius: st.price === "tag" ? 4 : 100, angle: st.price === "tag" ? -2 : 0 }));
        parts.push(T({ name: "Price", text: f.lines.join("\n"), x: x + 45 * u, y: y + 22 * u, w: pw - 90 * u, size: f.size, font: head.font, weight: 900, upper: head.upper, color: ro.popInk, align: "center", lineHeight: 1.05 }));
      }
    } else if (b.kind === "items") {
      const colY = Array(b.cols).fill(y);
      b.items.forEach((it, i) => {
        const ci = i % b.cols, x = left + ci * (b.cw + 40 * u), pw = textWidth(it.price, b.size, bold.font, bold.weight) + 24 * u, rh = b.rowH(it);
        parts.push(T({ name: "Item", text: it.name, x, y: colY[ci], w: Math.max(80 * u, b.cw - pw), size: b.size, font: body.font, weight: Math.max(500, body.weight), color: ink, lineHeight: 1.15 }));
        parts.push(T({ name: "Item price", text: it.price, x: x + b.cw - pw, y: colY[ci], w: pw, size: b.size, font: bold.font, weight: bold.weight, color: onPhoto || panel ? ink : contrastOf(ro.accent, ro.page) >= 4.5 ? ro.accent : ink, align: "right", lineHeight: 1.15 }));
        colY[ci] += rh;
      });
    } else {
      const f = b.f;
      // The stripe hugs the headline (however many lines it ended up with), so no word spills onto the page colour.
      if (b.stripe) { const sp = parts.find((p) => p.name === "Accent" && p.type === "rect" && p.x === 0 && p.w === W); if (sp) { const pad = 34 * u; sp.y = y - pad; sp.h = b.hh + pad * 2; } }
      parts.push(T({ name: b.name, text: f.lines.join("\n"), x: left, y, w: width, size: f.size, font: b.font, weight: b.weight, upper: b.upper, color: b.color, align: st.align, lineHeight: b.lh, spacing: b.spacing || 0 }));
    }
    y += b.hh + gap + spread;
  }
  // 4) A pattern in a free corner (opposite the words' alignment), never over the photo.
  if (look.pattern !== "none" && !onPhoto) {
    const s = Math.min(W, H) * 0.22, corner = st.align === "right" ? [m * 0.3, m * 0.3] : [W - s - m * 0.3, photoBox && photoBox[1] < 1 && photo !== "left" ? Math.max(m * 0.3, (photoBox[3] || 0) + m * 0.3) : m * 0.3];
    const bx = [corner[0], corner[1], corner[0] + s, corner[1] + s];
    const hitsPhoto = photoBox && !(bx[2] < photoBox[0] || bx[0] > photoBox[2] || bx[3] < photoBox[1] || bx[1] > photoBox[3]);
    if (!hitsPhoto && bx[3] < contactTop) parts.splice(parts.findIndex((p) => p.type === "text") >= 0 ? parts.findIndex((p) => p.type === "text") : parts.length, 0, ...pattern(look.pattern, bx, ro, rand, W));
  }
  return { parts, background: ro.page, warnings };
}

// ---------- business card ----------
function businessCard(ctx, ro, m, head, body, bold, warnings) {
  const { W, H, st, content: c } = ctx;
  const U = H / 600, parts = [R({ name: "Background", x: 0, y: 0, w: W, h: H, fill: st.mode === "dark" ? ro.dark : ro.page })];
  const dark = st.mode === "dark", bg = dark ? ro.dark : ro.page, ink = inkOn(bg, dark ? [ro.light] : [ro.pageInk]);
  const al = st.align, logo = ctx.logo;
  let area = [m, m, W - m, H - m];
  const a = st.accent;
  if (a === "band-top") { parts.push(R({ name: "Accent", x: 0, y: 0, w: W, h: H * 0.12, fill: ro.accent })); area[1] = H * 0.12 + m * 0.6; }
  if (a === "band-bottom") { parts.push(R({ name: "Accent", x: 0, y: H * 0.88, w: W, h: H * 0.12, fill: ro.accent })); area[3] = H * 0.88 - m * 0.5; }
  if (a === "side-block") { parts.push(R({ name: "Accent", x: al === "right" ? 0 : W * 0.72, y: 0, w: W * 0.28, h: H, fill: ro.dark === bg ? ro.accent : ro.dark })); if (al === "right") area[0] = W * 0.28 + m; else area[2] = W * 0.72 - m; }
  if (a === "half") { parts.push(R({ name: "Accent", x: 0, y: 0, w: W * 0.4, h: H, fill: ro.dark === bg ? ro.accent : ro.dark })); area[0] = W * 0.4 + m; }
  if (a === "frame") parts.push(R({ name: "Frame", x: m * 0.4, y: m * 0.4, w: W - m * 0.8, h: H - m * 0.8, fill: "none", stroke: ro.accent, strokeWidth: 3 * U }));
  if (a === "line") parts.push(R({ name: "Line", x: area[0], y: H * 0.5, w: W * 0.12, h: 4 * U, fill: ro.accent }));
  // Logo or monogram in its own place.
  const blockArea = a === "half" ? [0, 0, W * 0.4, H] : a === "side-block" ? (al === "right" ? [0, 0, W * 0.28, H] : [W * 0.72, 0, W, H]) : null;
  const ls = Math.min(150 * U, (blockArea ? blockArea[2] - blockArea[0] : W) * 0.5);
  if (blockArea) {
    const cx = (blockArea[0] + blockArea[2]) / 2, cy = H / 2;
    if (logo) parts.push({ type: "logo", name: "Logo", x: cx - ls / 2, y: cy - ls / 2, w: ls, h: ls });
    else parts.push(T({ name: "Initials", text: initials(c.business), x: blockArea[0], y: cy - ls * 0.42, w: blockArea[2] - blockArea[0], size: ls * 0.75, font: head.font, weight: head.weight, upper: true, color: inkOn(ro.dark === bg ? ro.accent : ro.dark, [ro.light, "#FFFFFF"]), align: "center", lineHeight: 1 }));
  } else if (logo) {
    const lw = ls * 1.4, x = al === "center" ? (W - lw) / 2 : al === "right" ? area[2] - lw : area[0];
    parts.push({ type: "logo", name: "Logo", x, y: area[1], w: lw, h: ls * 0.7 }); area[1] += ls * 0.7 + m * 0.4;
  }
  const width = area[2] - area[0];
  const lines = [c.phones.join(" · ") || c.contact, ...c.details.filter((d) => /@|\.com|\.ng|street|road|close|avenue|\d/.test(d)), ...(c.handles || [])].filter(Boolean).slice(0, 5);
  const who = c.details.filter((d) => !lines.includes(d)).slice(0, 2);
  const blocks = [
    { name: "Business name", text: c.business || c.headline, max: 62 * U, min: 28 * U, lines: 2, ...head, color: dark ? (contrastOf(ro.accent, bg) >= 3 ? ro.accent : ink) : ro.pageHead, lh: 1.05 },
    c.tagline || c.sub ? { name: "Tagline", text: c.tagline || c.sub, max: 28 * U, min: 18 * U, lines: 2, ...body, color: ink, lh: 1.2 } : null,
    who.length ? { name: "Name and role", text: who.join("\n"), max: 30 * U, min: 18 * U, lines: 3, ...bold, color: ink, lh: 1.2 } : null,
    lines.length ? { name: "Phone", text: lines.join("\n"), max: 30 * U, min: 18 * U, lines: 5, ...body, color: ink, lh: 1.3, key: true } : null,
  ].filter(Boolean);
  let k = 1, M;
  const measure = () => blocks.map((b) => { const f = fit(b.text, width, Math.max(b.min, b.max * k), b.min, b.lines, b.font, b.weight, b.upper, b.key); return { ...b, f, hh: linesHeight(f.lines.length, f.size, b.lh) }; });
  const gap = 18 * U; M = measure();
  const tot = () => M.reduce((t, b) => t + b.hh, 0) + gap * (M.length - 1);
  while (tot() > area[3] - area[1] && k > 0.5) { k -= 0.06; M = measure(); }
  if (tot() > area[3] - area[1]) warnings.push("crowded");
  let y = area[1] + Math.max(0, (area[3] - area[1] - tot()) / 2);
  for (const b of M) { parts.push(T({ name: b.name, text: b.f.lines.join("\n"), x: area[0], y, w: width, size: b.f.size, font: b.font, weight: b.weight, upper: b.upper, color: b.color, align: al, lineHeight: b.lh })); y += b.hh + gap; }
  return { parts, background: bg, warnings };
}
// The back of the card: the logo (or a big monogram) with the business name and line, on the opposite colour to the
// front, with the same accent touch. Simple and calm, so the front does the talking.
function cardBack(ctx, ro, m, head, body) {
  const { W, H, st, content: c } = ctx;
  const U = H / 600, frontDark = st.mode === "dark", frontBg = frontDark ? ro.dark : ro.page;
  let bg = frontDark ? ro.page : ro.dark;
  if (String(bg).toLowerCase() === String(frontBg).toLowerCase()) bg = frontDark ? "#FFFFFF" : String(ro.accent).toLowerCase() !== String(frontBg).toLowerCase() ? ro.accent : "#1F2937";
  const ink = inkOn(bg, frontDark ? [ro.pageInk, ro.dark] : [ro.light, "#FFFFFF"]), acc = contrastOf(ro.accent, bg) >= 2.2 ? ro.accent : ink;
  const parts = [R({ name: "Background", x: 0, y: 0, w: W, h: H, fill: bg })];
  if (st.accent === "frame") parts.push(R({ name: "Frame", x: m * 0.4, y: m * 0.4, w: W - m * 0.8, h: H - m * 0.8, fill: "none", stroke: acc, strokeWidth: 3 * U }));
  else if (st.accent === "band-top" || st.accent === "band-bottom") parts.push(R({ name: "Accent", x: 0, y: st.accent === "band-top" ? H * 0.94 : 0, w: W, h: H * 0.06, fill: acc }));
  // 🔳 A QR code (WhatsApp chat, or their website) on the right, on a white square so every phone can scan it.
  const qr = ctx.qr !== false ? qrTarget(c) : null;
  const qs = qr ? H * 0.44 : 0, colW = qr ? W - m * 2 - qs - 50 * U : W - m * 2, x0 = m, cx = x0 + colW / 2;
  if (qr) {
    const qx = W - m - qs, qy = (H - qs) / 2 - 18 * U, pad = 12 * U;
    parts.push(R({ name: "QR panel", x: qx - pad, y: qy - pad, w: qs + pad * 2, h: qs + pad * 2, fill: "#FFFFFF", radius: 3 }));
    parts.push({ type: "qr", name: "QR code", x: qx, y: qy, w: qs, h: qs, url: qrDataUrl(qr.url) });
    const lab = fit(qr.label, qs + 60 * U, 18 * U, 15 * U, 2, body.font, 600);
    parts.push(T({ name: "QR label", text: lab.lines.join("\n"), x: qx - 30 * U, y: qy + qs + pad + 10 * U, w: qs + 60 * U, size: lab.size, font: body.font, weight: 600, color: ink, align: "center", lineHeight: 1.15 }));
  }
  const ls = (qr ? 160 : 190) * U, top = H * (qr ? 0.2 : 0.16);
  if (ctx.logo) parts.push({ type: "logo", name: "Logo", x: cx - (ls * 1.4) / 2, y: top, w: ls * 1.4, h: ls });
  else parts.push(T({ name: "Initials", text: initials(c.business || c.headline), x: x0, y: top, w: colW, size: ls * 0.82, font: head.font, weight: head.weight, upper: true, color: acc, align: "center", lineHeight: 1 }));
  let y = top + ls + 26 * U;
  const nm = fit(c.business || c.headline || "", colW, 36 * U, 20 * U, 2, head.font, head.weight, head.upper);
  parts.push(T({ name: "Business name", text: nm.lines.join("\n"), x: x0, y, w: colW, size: nm.size, font: head.font, weight: head.weight, upper: head.upper, color: ink, align: "center", lineHeight: 1.05 }));
  y += linesHeight(nm.lines.length, nm.size, 1.05) + 14 * U;
  parts.push(R({ name: "Line", x: cx - 40 * U, y, w: 80 * U, h: 3 * U, fill: acc }));
  const line = c.tagline || c.sub || (c.items || []).slice(0, 3).map((i) => i.name).join(" · ");
  if (line) { const tg = fit(line, colW, 24 * U, 18 * U, 2, body.font, body.weight); parts.push(T({ name: "Tagline", text: tg.lines.join("\n"), x: x0, y: y + 22 * U, w: colW, size: tg.size, font: body.font, weight: body.weight, color: ink, align: "center", lineHeight: 1.2 })); }
  return { parts, background: bg };
}
const initials = (name) => String(name || "").split(/[\s&]+/).filter((w) => /^[A-Za-z]/.test(w) && !/^(and|of|the|ltd|limited|enterprises?|ventures?|global|nig|nigeria)$/i.test(w)).slice(0, 2).map((w) => w[0].toUpperCase()).join("") || String(name || "?").slice(0, 1).toUpperCase();

// ---------- letterhead ----------
function letterhead(ctx, ro, m, head, body, bold, warnings) {
  const { W, H, st, content: c } = ctx;
  const u = W / 2480, al = st.align, parts = [R({ name: "Background", x: 0, y: 0, w: W, h: H, fill: "#FFFFFF" })];
  const a = st.accent, headerH = H * 0.11;
  let top = m * 0.8, x0 = m, x1 = W - m;
  const inkW = inkOn("#FFFFFF", [ro.dark, "#1F2937"]);
  let headInk = inkW, subInk = mix(inkW, "#FFFFFF", 0.25);
  if (a === "band-top") { parts.push(R({ name: "Header band", x: 0, y: 0, w: W, h: headerH, fill: ro.dark })); headInk = inkOn(ro.dark, [ro.light, "#FFFFFF"]); subInk = headInk; }
  if (a === "sidebar") { parts.push(R({ name: "Accent", x: al === "right" ? W - 40 * u : 0, y: 0, w: 40 * u, h: H, fill: ro.accent })); }
  if (a === "frame") parts.push(R({ name: "Frame", x: m * 0.4, y: m * 0.4, w: W - m * 0.8, h: H - m * 0.8, fill: "none", stroke: ro.accent, strokeWidth: 6 * u }));
  if (a === "corners") { parts.push(POLY({ name: "Accent", x: W, y: 0, points: [[0, 0], [-1, 0], [0, 1]], scale: W * 0.16, fill: ro.accent })); parts.push(POLY({ name: "Accent", x: 0, y: H, points: [[0, 0], [1, 0], [0, -1]], scale: W * 0.16, fill: ro.dark })); }
  const lw = 380 * u, lh = 190 * u;
  const name = fit(c.business || c.headline || "Your business", x1 - x0 - (ctx.logo && al !== "center" ? lw + 40 * u : 0), 124 * u, 56 * u, 2, head.font, head.weight, head.upper);
  const tag = c.tagline || c.sub ? fit(c.tagline || c.sub, x1 - x0, 40 * u, 28 * u, 2, body.font, body.weight) : null;
  const blockH = Math.max(ctx.logo ? lh : 0, linesHeight(name.lines.length, name.size, 1.05) + (tag ? 16 * u + linesHeight(tag.lines.length, tag.size, 1.2) : 0));
  if (a === "band-top") top = Math.max(top, (headerH - blockH) / 2);
  let tx = x0, tw = x1 - x0, ty = top;
  if (ctx.logo) {
    if (al === "center") { parts.push({ type: "logo", name: "Logo", x: (W - lw) / 2, y: top, w: lw, h: lh }); ty = top + lh + 20 * u; }
    else { parts.push({ type: "logo", name: "Logo", x: al === "right" ? x1 - lw : x0, y: top, w: lw, h: lh }); tw -= lw + 40 * u; if (al !== "right") tx += lw + 40 * u; }
  }
  parts.push(T({ name: "Business name", text: name.lines.join("\n"), x: tx, y: ty, w: tw, size: name.size, font: head.font, weight: head.weight, upper: head.upper, color: headInk, align: al, lineHeight: 1.05 }));
  if (tag) parts.push(T({ name: "Tagline", text: tag.lines.join("\n"), x: tx, y: ty + linesHeight(name.lines.length, name.size, 1.05) + 16 * u, w: tw, size: tag.size, font: body.font, weight: body.weight, color: subInk, align: al, lineHeight: 1.2 }));
  const below = Math.max(a === "band-top" ? headerH : 0, ty + blockH) + 30 * u;
  if (a === "line" || a === "frame" || a === "sidebar" || a === "corners") parts.push(R({ name: "Line", x: x0, y: below, w: x1 - x0, h: 6 * u, fill: ro.accent }));
  // Footer: contact details.
  const foot = [c.contact || c.phones.join(" · "), c.venue, ...c.details.filter((d) => /@|\.com|\.ng|road|street|close|avenue|rc\s?\d/i.test(d)), ...c.handles].filter(Boolean).slice(0, 4);
  if (foot.length) {
    const fs = 30 * u;
    if (st.contact === "footer-columns" && foot.length > 1) {
      const cw = (x1 - x0) / Math.min(3, foot.length), fy = H - m - linesHeight(2, fs, 1.2);
      parts.push(R({ name: "Footer bar", x: 0, y: fy - 40 * u, w: W, h: H - fy + 40 * u, fill: ro.dark }));
      foot.slice(0, 3).forEach((t, i) => { const f = fit(t, cw - 30 * u, fs, 22 * u, 2, body.font, body.weight); parts.push(T({ name: i === 0 ? "Phone" : "Footer", text: f.lines.join("\n"), x: x0 + i * cw, y: fy, w: cw - 30 * u, size: f.size, font: body.font, weight: body.weight, color: inkOn(ro.dark, [ro.light, "#FFFFFF"]), align: "left", lineHeight: 1.2 })); });
    } else {
      const f = fit(foot.join("  ·  "), x1 - x0, fs, 22 * u, 3, body.font, body.weight), fh = linesHeight(f.lines.length, f.size, 1.25), fy = H - m - fh;
      if (st.contact === "footer-bar") { parts.push(R({ name: "Footer bar", x: 0, y: fy - 36 * u, w: W, h: H - fy + 36 * u, fill: ro.dark })); }
      else parts.push(R({ name: "Line", x: x0, y: fy - 30 * u, w: x1 - x0, h: 4 * u, fill: ro.accent }));
      parts.push(T({ name: "Phone", text: f.lines.join("\n"), x: x0, y: fy, w: x1 - x0, size: f.size, font: body.font, weight: body.weight, color: st.contact === "footer-bar" ? inkOn(ro.dark, [ro.light, "#FFFFFF"]) : inkW, align: al === "right" ? "right" : al === "center" ? "center" : "left", lineHeight: 1.25 }));
    }
  }
  return { parts, background: "#FFFFFF", warnings };
}

// ---------- certificate ----------
function certificate(ctx, ro, m, head, body, bold, warnings) {
  const { W, H, st, content: c } = ctx;
  const u = W / 3508, dark = st.mode === "dark", bg = dark ? ro.dark : ro.light;
  const ink = inkOn(bg, dark ? [ro.light] : [ro.ink || "#1F2937", ro.dark]);
  const parts = [R({ name: "Background", x: 0, y: 0, w: W, h: H, fill: bg })];
  const a = st.accent;
  if (a === "frame2" || a === "frame") { parts.push(R({ name: "Frame", x: m * 0.4, y: m * 0.4, w: W - m * 0.8, h: H - m * 0.8, fill: "none", stroke: ro.accent, strokeWidth: 14 * u })); if (a === "frame2") parts.push(R({ name: "Frame", x: m * 0.62, y: m * 0.62, w: W - m * 1.24, h: H - m * 1.24, fill: "none", stroke: ro.accent, strokeWidth: 4 * u })); }
  if (a === "sidebar") parts.push(R({ name: "Accent", x: 0, y: 0, w: W * 0.06, h: H, fill: ro.dark === bg ? ro.accent : ro.dark }));
  if (a === "band-top") parts.push(R({ name: "Accent", x: 0, y: 0, w: W, h: H * 0.07, fill: ro.dark === bg ? ro.accent : ro.dark }));
  if (a === "ribbon") parts.push(POLY({ name: "Accent", x: 0, y: 0, points: [[0, 0], [1, 0], [0, 1]], scale: W * 0.14, fill: ro.accent }));
  if (a === "corners") for (const [x, y] of [[0, 0], [W, 0], [0, H], [W, H]]) parts.push(POLY({ name: "Accent", x, y, points: [[0, 0], [x ? -1 : 1, 0], [0, y ? -1 : 1]], scale: W * 0.07, fill: ro.accent }));
  if (a === "pattern-edge") for (let i = 0; i < 12; i++) { parts.push(POLY({ name: "Pattern", x: (W / 12) * (i + 0.5), y: m * 0.35, points: [[0, -1], [1, 0], [0, 1], [-1, 0]], scale: W * 0.012, fill: ro.accent, opacity: 0.8 })); parts.push(POLY({ name: "Pattern", x: (W / 12) * (i + 0.5), y: H - m * 0.35, points: [[0, -1], [1, 0], [0, 1], [-1, 0]], scale: W * 0.012, fill: ro.accent, opacity: 0.8 })); }
  const x0 = (a === "sidebar" ? W * 0.06 : 0) + m * 1.3, x1 = W - m * 1.3, width = x1 - x0, al = st.align;
  const recipient = c.details.find((d) => /^\[|name/i.test(d)) || "[Recipient's name]";
  const rest = c.details.filter((d) => d !== recipient);
  const blocks = [
    c.business ? { name: "Business name", text: c.business, max: 54 * u * 2, min: 40 * u, lines: 2, ...bold, upper: true, color: dark ? ro.accent : ro.dark, lh: 1.1, spacing: 150 } : null,
    { name: "Headline", text: c.headline || "Certificate of Achievement", max: 190 * u, min: 90 * u, lines: 2, ...head, color: dark ? (contrastOf(ro.accent, bg) >= 3 ? ro.accent : ink) : ro.dark, lh: 1.05 },
    { name: "Subheading", text: c.sub || "This certificate is presented to", max: 70 * u, min: 44 * u, lines: 2, ...body, color: ink, lh: 1.2 },
    { name: "Recipient", text: recipient, max: 170 * u, min: 80 * u, lines: 1, font: head.font === "Great Vibes" ? "Great Vibes" : head.font, weight: head.weight, color: dark ? ro.accent : ro.dark, lh: 1.1 },
    rest.length ? { name: "Details", text: rest.join("\n"), max: 58 * u, min: 38 * u, lines: 4, ...body, color: ink, lh: 1.3 } : null,
    c.date ? { name: "Date", text: c.date, max: 52 * u, min: 36 * u, lines: 2, ...bold, color: ink, lh: 1.2 } : null,
  ].filter(Boolean);
  const sigH = 190 * u, top = m * 1.4, bottom = H - m * 1.3 - sigH;
  let k = 1, M;
  const measure = () => blocks.map((b) => { const f = fit(b.text, width * (al === "left" ? 0.78 : 1) / (1 + (b.spacing || 0) / 1000 / 0.6), Math.max(b.min, b.max * k), b.min, b.lines, b.font, b.weight, b.upper); return { ...b, f, hh: linesHeight(f.lines.length, f.size, b.lh) }; });
  const gap = 46 * u; M = measure();
  const tot = () => M.reduce((t, b) => t + b.hh, 0) + gap * (M.length - 1);
  while (tot() > bottom - top && k > 0.5) { k -= 0.05; M = measure(); }
  let y = top + Math.max(0, (bottom - top - tot()) / 2);
  for (const b of M) { parts.push(T({ name: b.name, text: b.f.lines.join("\n"), x: x0, y, w: width * (al === "left" ? 0.78 : 1), size: b.f.size, font: b.font, weight: b.weight, upper: b.upper, color: b.color, align: al, lineHeight: b.lh, spacing: b.spacing || 0 })); y += b.hh + gap; }
  // Signature lines and the seal.
  const sw = width * 0.3, sy = H - m * 1.3 - 70 * u;
  for (const [i, label] of [[0, "Signature"], [1, "Date"]]) {
    const sx = al === "left" ? x0 + i * (sw + 120 * u) : i === 0 ? x0 : x1 - sw;
    parts.push(R({ name: "Line", x: sx, y: sy, w: sw, h: 4 * u, fill: ink }));
    parts.push(T({ name: "Signature label", text: label, x: sx, y: sy + 20 * u, w: sw, size: 40 * u, font: body.font, weight: body.weight, color: ink, align: "center", lineHeight: 1.1 }));
  }
  const sr = 150 * u, sx = st.price === "seal-right" || al === "left" ? x1 - sr : W / 2, syy = st.price === "seal-right" || al === "left" ? sy - sr * 0.4 : sy - sr * 0.2;
  parts.push(POLY({ name: "Seal", x: sx, y: syy, points: star(18, 0.9), scale: sr, fill: ro.accent }));
  parts.push(CIRC({ name: "Seal", x: sx, y: syy, r: sr * 0.72, fill: "none", stroke: ro.accentInk === "#111111" ? ro.dark : ro.light, strokeWidth: 6 * u }));
  return { parts, background: bg, warnings };
}
