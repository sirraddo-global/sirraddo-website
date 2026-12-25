// ✅ The design checklist (Phase 15b). The same checks run on every new design before it is shown (designs failing a
// "Must fix" check are dropped and replaced) and in the editor on any design (the ✅ Checklist button), where a failing
// item must be confirmed before the design is added to the order for the customer.
// Input is a flat list of "parts" with real sizes in px — the editor measures them with the real fonts; for new
// designs we measure them here (partsFromEditor). Every problem names the element and comes with a ready-to-paste
// fix for "Change with chat" that never changes the customer's words, prices, phone numbers, names or dates.
import { LAYOUT_FONTS } from "../layout-ai.mjs";
import { wrap, textWidth, linesHeight } from "./text.mjs";
import { readContent, PHONE_RE } from "./content.mjs";
import { licensedFonts } from "./rights.mjs";

export const CHECKS = [
  { key: "fits", label: "Text fits (nothing cut off or overflowing)", severity: "must" },
  { key: "size", label: "Text big enough to read", severity: "must" },
  { key: "contrast", label: "Contrast (every word readable on what's behind it)", severity: "must" },
  { key: "overlap", label: "No overlapping elements", severity: "must" },
  { key: "facts", label: "Prices and phone numbers exactly as the customer wrote them", severity: "must" },
  { key: "socials", label: "Social handles show their platform's icon (not just @)", severity: "should" },
  { key: "hierarchy", label: "Clear hierarchy: headline, then offer/price, then contact", severity: "should" },
  { key: "margins", label: "Margins and safe zones", severity: "should" },
  { key: "photos", label: "Photos filled, never stretched", severity: "should" },
  { key: "logo", label: "Logo clear space, not distorted", severity: "should" },
  { key: "crowded", label: "Not too crowded", severity: "should" },
  { key: "limits", label: "Fonts and colours within limits (2 fonts, few colours)", severity: "should" },
  { key: "brand", label: "Brand consistency (their colours)", severity: "should" },
  { key: "print", label: "Print ready (background to the edge, safe area)", severity: "should" },
];

const HEX = /^#[0-9a-f]{6}$/i;
const rgb = (c) => { c = String(c || ""); let m = /^#([0-9a-f]{6})$/i.exec(c); if (m) return [parseInt(m[1].slice(0, 2), 16), parseInt(m[1].slice(2, 4), 16), parseInt(m[1].slice(4), 16), 1];
  m = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+))?\)$/i.exec(c); return m ? [+m[1], +m[2], +m[3], m[4] == null ? 1 : +m[4]] : null; };
const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const hex = (c) => "#" + c.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, "0")).join("").toUpperCase();
const snip = (t) => { const s = String(t || "").replace(/\s+/g, " ").trim(); return s.length > 28 ? s.slice(0, 26) + "…" : s; };
const r0 = (n) => Math.round(n);

/** The smallest readable text (px) for a page: print sizes by points, screens by pixels. */
export function minSizes(W, H, mm, size) {
  const pxPerMm = mm ? W / mm[0] : null, pt = (n) => (n / 72) * 25.4 * pxPerMm;
  const min = pxPerMm ? pt(size === "card" || size === "label" ? 6.5 : 7) : (22 * Math.sqrt(W * H)) / 1208;
  const small = size === "card" || size === "label"; // small print: 6.5pt text, 7.5pt phone numbers and prices
  return { min, key: pxPerMm ? pt(small ? 7.5 : 9) : min * 1.3, safe: pxPerMm ? (small ? 3 : 4) * pxPerMm : Math.min(W, H) * 0.03 };
}
/** Parts sent by the editor (measured with the real fonts): checked and limited before they are used. */
export function cleanParts(list) {
  const n = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
  return (Array.isArray(list) ? list : []).slice(0, 400).map((p, i) => ({
    i: Number.isInteger(p?.i) ? p.i : i, type: ["text", "rect", "circle", "poly", "image"].includes(p?.type) ? p.type : "rect", name: String(p?.name || "").slice(0, 40),
    text: String(p?.text || "").slice(0, 600), x: n(p?.x), y: n(p?.y), w: Math.max(0, n(p?.w)), h: Math.max(0, n(p?.h)), size: Math.max(0, n(p?.size)), font: String(p?.font || "").slice(0, 60), weight: String(p?.weight || "400").slice(0, 4),
    color: typeof p?.color === "string" ? p.color.slice(0, 40) : null, fill: typeof p?.fill === "string" ? p.fill.slice(0, 40) : null, maxLine: Math.max(0, n(p?.maxLine)), lines: n(p?.lines, 1), align: ["left", "center", "right", "justify"].includes(p?.align) ? p.align : "left",
    opacity: Math.min(1, Math.max(0, n(p?.opacity, 1))), photo: Boolean(p?.photo), logo: Boolean(p?.logo), empty: Boolean(p?.empty), stretch: n(p?.stretch, 1) || 1, background: Boolean(p?.background), angle: n(p?.angle),
  }));
}
/** Parts from the editor's format, measured here (used for new designs, before they are shown). */
export function partsFromEditor(data, W, H) {
  const out = [];
  (data?.objects || []).forEach((o, i) => {
    const sx = o.scaleX || 1, sy = o.scaleY || 1;
    if (o.type === "Textbox" || o.type === "IText" || o.type === "Text") {
      const size = o.fontSize * sy, w = (o.width || 0) * sx;
      const lines = wrap(String(o.text || ""), w, size, o.fontFamily, o.fontWeight, false);
      const maxLine = Math.max(...lines.map((l) => textWidth(l, size, o.fontFamily, o.fontWeight, false)));
      out.push({ i, type: "text", name: o.name || "Text", text: String(o.text || ""), x: o.left, y: o.top, w, h: linesHeight(lines.length, size, o.lineHeight || 1.16), size, font: o.fontFamily, weight: String(o.fontWeight || 400),
        color: typeof o.fill === "string" ? o.fill : null, maxLine, lines: lines.length, align: o.textAlign || "left", opacity: o.opacity ?? 1, angle: o.angle || 0 });
      return;
    }
    let x = o.left, y = o.top, w = (o.width || 0) * sx, h = (o.height || 0) * sy, kind = "rect";
    if (o.type === "Circle") { const r = (o.radius || 0) * sx; x = o.originX === "center" ? o.left - r : o.left; y = o.originY === "center" ? o.top - r : o.top; w = h = r * 2; kind = "circle"; }
    else if (o.type === "Polygon") { const R = Math.max(1, ...(o.points || []).map((p) => Math.hypot(p.x, p.y))) * sx; x = o.left - R; y = o.top - R; w = h = R * 2; kind = "poly"; }
    else if (o.originX === "center") { x = o.left - w / 2; y = o.top - h / 2; }
    const photo = !/^QR/i.test(o.name || "") && (Boolean(o.slot) && o.name !== "Logo spot" || (o.type === "Image" && !/logo/i.test(o.name || "")));
    const logo = o.name === "Logo spot" || /logo/i.test(o.name || "") && (o.type === "Image" || o.slot);
    out.push({ i, type: o.type === "Image" ? "image" : kind, name: o.name || kind, x, y, w, h, fill: typeof o.fill === "string" ? o.fill : o.fill && o.fill.colorStops ? o.fill.colorStops[0].color : null,
      stroke: o.stroke || null, opacity: o.opacity ?? 1, photo: photo && !logo, logo, empty: Boolean(o.slot) && !o.slot.url, stretch: o.type === "Image" ? sx / sy : 1, angle: o.angle || 0, background: o.name === "Background" });
  });
  return { parts: out, background: data?.background || "#FFFFFF" };
}

// The colour under a point: the top shape covering it (see-through ones mixed with what's beneath); null = a photo.
function colourAt(parts, upTo, x, y, bg) {
  for (let k = upTo - 1; k >= 0; k--) {
    const p = parts[k];
    if (p.type === "text" || p.name === "Line") continue;
    let inside = x >= p.x && x <= p.x + p.w && y >= p.y && y <= p.y + p.h;
    if (inside && (p.type === "circle" || p.type === "poly")) inside = Math.hypot(x - (p.x + p.w / 2), y - (p.y + p.h / 2)) <= (p.w / 2) * (p.type === "poly" ? 0.9 : 1);
    if (!inside) continue;
    if (p.background && p.type === "image") return undefined; // a ready-made design's flat background: its words were drawn for it
    if (p.photo || p.type === "image") return null;
    if (p.logo) continue;
    const c = rgb(p.fill); if (!c) continue;
    const a = c[3] * (p.opacity ?? 1);
    if (a < 0.02) continue;
    if (a >= 0.98) return c;
    const under = colourAt(parts, k, x, y, bg); if (!under) return under === undefined ? c : a >= 0.8 ? c : null; // a near-solid panel over a photo counts as the panel
    return [0, 1, 2].map((j) => c[j] * a + under[j] * (1 - a)).concat(1);
  }
  return rgb(bg) || [255, 255, 255, 1];
}
const textBox = (t) => { const lw = Math.min(t.w, t.maxLine); const x = t.align === "center" ? t.x + (t.w - lw) / 2 : t.align === "right" ? t.x + t.w - lw : t.x; return { x, y: t.y, w: lw, h: t.h }; };
const overlapArea = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
const isPrice = (t) => /price|offer/i.test(t.name) || /₦\s?\d|\b\d{1,2}\s?%/.test(t.text);
const isPhone = (t) => /phone|contact/i.test(t.name) || PHONE_RE.test(t.text.replace(/ /g, " ")) || ((PHONE_RE.lastIndex = 0), false);

/**
 * Runs the checklist. ctx: { parts, background, W, H, mm ([w, h] for print sizes), size (key), brief, brandColours }
 * → { items: [{ key, label, severity, status: pass|fail|na, problems: [{ i, name, detail, fix }] }], mustFails, shouldFails, passed }
 */
export function checkDesign(ctx) {
  const { parts, background, W, H } = ctx;
  const texts = parts.filter((p) => p.type === "text" && String(p.text).trim());
  const pxPerMm = ctx.mm ? W / ctx.mm[0] : null;
  const { min: minBody, key: minKey, safe } = minSizes(W, H, ctx.mm, ctx.size); // screens: about 22px on a 1080×1350 post; print 7pt (9pt for phones and prices)
  const items = Object.fromEntries(CHECKS.map((c) => [c.key, { ...c, status: "pass", problems: [] }]));
  const add = (key, p, detail, fix) => items[key].problems.push({ i: p?.i ?? null, name: p?.name || "", detail, fix });

  // 1) Fits
  for (const t of texts) {
    if (t.maxLine > t.w * 1.03 + 2) add("fits", t, `"${snip(t.text)}" (${t.name}) is wider than its box.`, `Make the ${t.name.toLowerCase()} "${snip(t.text)}" fit inside its box: reduce its size to about ${r0(t.size * t.w / t.maxLine * 0.95)}px or make the box wider. Don't change the words.`);
    if (t.y + t.h > H + 2 || t.y < -2 || t.x < -2 || t.x + t.w > W + 2) add("fits", t, `"${snip(t.text)}" (${t.name}) goes off the page.`, `Move the ${t.name.toLowerCase()} "${snip(t.text)}" fully inside the page, at least ${r0(safe)}px from every edge. Don't change the words.`);
  }
  // 2) Size
  for (const t of texts) {
    const key = isPhone(t) || isPrice(t), need = key ? minKey : minBody;
    if (t.size < need * 0.98) add("size", t, `"${snip(t.text)}" (${t.name}) is ${r0(t.size)}px; at least ${r0(need)}px is readable${pxPerMm ? ` when printed` : " on a phone"}.`,
      `Make the ${t.name.toLowerCase()} "${snip(t.text)}" larger: at least ${r0(need)}px${key ? " (it's the " + (isPhone(t) ? "phone number" : "price") + ")" : ""}. Don't change the words.`);
  }
  // 3) Contrast
  for (const t of texts) {
    const idx = parts.indexOf(t), b = textBox(t);
    const pts = [[b.x + b.w * 0.15, b.y + b.h / 2], [b.x + b.w / 2, b.y + b.h / 2], [b.x + b.w * 0.85, b.y + b.h / 2], [b.x + b.w / 2, b.y + Math.min(b.h, t.size) / 2]];
    const under = pts.map(([x, y]) => colourAt(parts, idx, x, y, background));
    const fg = rgb(t.color);
    if (!fg || under.some((u) => u === undefined)) continue;
    if (under.some((u) => !u)) {
      if (t.size < minKey * 2.2 || isPhone(t) || isPrice(t)) add("contrast", t, `"${snip(t.text)}" (${t.name}) sits straight on a photo.`, `Add a solid ${lum(fg) > 0.5 ? "dark" : "light"} panel (at least 85% opaque) behind the ${t.name.toLowerCase()} "${snip(t.text)}", with ${r0(Math.max(12, t.size * 0.4))}px padding. Don't change the words.`);
      continue;
    }
    const big = t.size >= W * 0.045 || (t.size >= W * 0.03 && Number(t.weight) >= 700);
    const need = big ? 3 : 4.5, worst = Math.min(...under.map((u) => ratio(fg, u)));
    if (worst < need) {
      const bgc = under.reduce((a, u) => (ratio(fg, u) < ratio(fg, a) ? u : a));
      const pick = lum(bgc) > 0.4 ? "#111111" : "#FFFFFF";
      add("contrast", t, `"${snip(t.text)}" (${t.name}) contrast is ${worst.toFixed(1)}:1; it needs ${need}:1.`, `Change the colour of the ${t.name.toLowerCase()} "${snip(t.text)}" to ${pick} (it sits on ${hex(bgc)}). Don't change the words.`);
    }
  }
  // 4) Overlaps: words on words, or a shape drawn over words
  for (let a = 0; a < texts.length; a++) for (let b = a + 1; b < texts.length; b++) {
    const A = textBox(texts[a]), B = textBox(texts[b]), ov = overlapArea(A, B);
    if (ov > Math.min(A.w * A.h, B.w * B.h) * 0.08) add("overlap", texts[b], `"${snip(texts[b].text)}" (${texts[b].name}) overlaps "${snip(texts[a].text)}" (${texts[a].name}).`, `Move the ${texts[b].name.toLowerCase()} "${snip(texts[b].text)}" so it no longer overlaps the ${texts[a].name.toLowerCase()}: put it ${r0(A.y + A.h - B.y + Math.max(12, texts[b].size * 0.4))}px lower. Don't change the words.`);
  }
  for (const t of texts) {
    const idx = parts.indexOf(t), T = textBox(t);
    for (const p of parts.slice(idx + 1)) {
      if (p.type === "text" || p.background || (p.opacity ?? 1) < 0.35 || p.name === "Pattern" || (p.name === "Mark" && /initials/i.test(t.name))) continue;
      const c = rgb(p.fill); if (!p.photo && !p.logo && (!c || c[3] < 0.35)) continue;
      if (overlapArea(T, p) > T.w * T.h * 0.15) { add("overlap", t, `${p.name} covers "${snip(t.text)}" (${t.name}).`, `Bring the ${t.name.toLowerCase()} "${snip(t.text)}" to the front, or move the ${p.name.toLowerCase()} so it doesn't cover it. Don't change the words.`); break; }
    }
  }
  // 5) Facts: every phone number and price the customer wrote is on the design, exactly.
  if (ctx.brief && !["logo", "card", "letterhead", "certificate"].includes(ctx.category)) {
    const c = readContent(ctx.brief), all = texts.map((t) => t.text).join(" ").replace(/[\s -]/g, "");
    const facts = [...new Set([...c.phones, ...c.items.map((x) => x.price), ...(/₦\s?\d/.test(c.offer) ? [c.offer.match(/₦\s?[\d,.]+\s?[kmb]?/i)[0].trim()] : [])])]; // an offer's amount (its words may sit on another line)
    for (const f of facts) if (!all.includes(f.replace(/[\s -]/g, ""))) add("facts", null, `"${f}" from the customer's words isn't on the design.`, `Add "${f}" exactly as written, as its own line near the ${/₦|\d,\d{3}/.test(f) ? "item it belongs to" : "bottom (contact)"}, at least ${r0(minKey)}px. Don't change any other words.`);
  }
  // 📱 Social handles: an @handle needs its platform icon in front (Instagram, TikTok…), never a bare @ or a written name.
  for (const t of texts) {
    const bare = [...String(t.text).matchAll(/(^|[^\u00a0\ue000-\uf8ff])(@[A-Za-z0-9._]{3,})/g)].filter((m) => !/\.(com|ng|net|org)/i.test(t.text.slice(m.index, m.index + m[0].length + 5)));
    if (bare.length) add("socials", t, `${bare.map((m) => m[2]).join(", ")} has no icon to show which social media it is.`, `Put the platform's icon (Instagram, TikTok, Facebook or X) before ${bare.map((m) => m[2]).join(" and ")}: write the platform before each handle in Social handles (e.g. IG @name) and make the design again, or tap ✨ Fix everything.`);
  }
  // 6) Hierarchy
  const head = texts.find((t) => /headline/i.test(t.name)) || [...texts].sort((a, b) => b.size - a.size)[0];
  if (head) {
    const rivals = texts.filter((t) => t !== head && !/price|initials|business name|recipient/i.test(t.name) && !isPrice(t));
    const big = rivals.find((t) => t.size > head.size * 0.85 && t.text.length > 3);
    if (big) add("hierarchy", big, `"${snip(big.text)}" (${big.name}) is almost as big as the headline, so nothing stands out.`, `Make the headline "${snip(head.text)}" at least ${r0(big.size * 1.4)}px, or make "${snip(big.text)}" smaller (about ${r0(head.size * 0.6)}px). Don't change the words.`);
    const phone = texts.find(isPhone);
    if (phone && phone.size < minKey) { /* covered by the size check */ }
  }
  // 7) Margins and safe zones
  for (const t of texts) {
    const b = textBox(t);
    if (b.x < safe - 1 || b.y < safe - 1 || b.x + b.w > W - safe + 1 || b.y + b.h > H - safe + 1) add("margins", t, `"${snip(t.text)}" (${t.name}) is closer than ${r0(safe)}px${pxPerMm ? " (4 mm)" : ""} to the edge.`, `Move the ${t.name.toLowerCase()} "${snip(t.text)}" inside the safe area: at least ${r0(safe)}px from every edge. Don't change the words.`);
  }
  if (ctx.size === "story") for (const t of texts.filter((t) => /headline|price|phone/i.test(t.name) || isPhone(t))) {
    const b = textBox(t);
    if (b.y < H * 0.1 || b.y + b.h > H * 0.9) add("margins", t, `"${snip(t.text)}" (${t.name}) is under WhatsApp/Instagram's buttons at the ${b.y < H * 0.1 ? "top" : "bottom"} of a status.`, `Move the ${t.name.toLowerCase()} "${snip(t.text)}" into the middle 80% of the status (between ${r0(H * 0.1)}px and ${r0(H * 0.9)}px from the top). Don't change the words.`);
  }
  // 8) Photos
  for (const p of parts.filter((p) => p.photo)) {
    if (p.empty) add("photos", p, `${p.name} has no photo yet.`, `Put one of the customer's photos into the ${p.name.toLowerCase()} (tap it, then "Put a picture here").`);
    if (Math.abs((p.stretch || 1) - 1) > 0.03) add("photos", p, `${p.name} is stretched (${r0((p.stretch || 1) * 100)}% wide).`, `Make the ${p.name.toLowerCase()} keep its shape: equal width and height scaling, crop instead of stretching.`);
  }
  // 9) Logo
  for (const L of parts.filter((p) => p.logo)) {
    if (Math.abs((L.stretch || 1) - 1) > 0.02) add("logo", L, "The logo is stretched.", "Make the logo keep its shape: equal width and height scaling.");
    const pad = Math.min(L.w, L.h) * 0.15;
    const near = texts.find((t) => overlapArea({ x: L.x - pad, y: L.y - pad, w: L.w + pad * 2, h: L.h + pad * 2 }, textBox(t)) > 0);
    if (near) add("logo", near, `"${snip(near.text)}" (${near.name}) is too close to the logo.`, `Leave clear space around the logo: move the ${near.name.toLowerCase()} "${snip(near.text)}" at least ${r0(pad)}px away from it. Don't change the words.`);
  }
  // 10) Crowded
  const textArea = texts.reduce((s, t) => { const b = textBox(t); return s + b.w * b.h; }, 0);
  if (textArea > W * H * 0.42 || texts.length > (pxPerMm && ctx.size !== "card" ? 22 : 16)) add("crowded", null, `Words cover ${r0((textArea / (W * H)) * 100)}% of the page (${texts.length} text boxes): it looks crowded.`, "Make the design calmer: keep one headline, one offer and one contact line, make the details smaller and leave more empty space. Don't change prices, phone numbers, names or dates.");
  // 11) Limits: fonts and colours
  const fonts = [...new Set(texts.map((t) => t.font))];
  const okFonts = licensedFonts();
  const bad = fonts.filter((f) => !LAYOUT_FONTS[f] || !okFonts.has(f));
  if (bad.length) { items.limits.severity = "must"; add("limits", null, `Font${bad.length > 1 ? "s" : ""} with no licence on our record (commercial-safe list): ${bad.join(", ")}.`, `Change every text in ${bad.join(", ")} to Poppins (or another font from our list). Don't change the words.`); }
  if (fonts.length > 2) add("limits", null, `${fonts.length} fonts are used (${fonts.join(", ")}); 2 at most looks professional.`, `Use only 2 fonts: ${fonts[0]} for headlines and ${fonts[1]} for everything else. Don't change the words.`);
  const cols = new Set([background, ...texts.map((t) => t.color), ...parts.filter((p) => p.type !== "text" && !p.photo && !p.logo && (p.opacity ?? 1) >= 0.6 && p.name !== "Pattern").map((p) => p.fill)].filter((c) => HEX.test(c || "")).map((c) => c.toUpperCase()).filter((c) => c !== "#FFFFFF" && c !== "#111111" && c !== "#000000"));
  if (cols.size > (ctx.maxColours || 5)) add("limits", null, `${cols.size} different colours are used; ${ctx.maxColours || 5} at most keeps it clean.`, `Use at most ${ctx.maxColours || 5} colours: keep ${[...cols].slice(0, 3).join(", ")} and change the others to one of these. Don't change the words.`);
  // 12) Brand
  if (ctx.brandColours && ctx.brandColours.length) {
    const used = [...cols, background].map(rgb).filter(Boolean);
    const miss = ctx.brandColours.filter((c) => { const b = rgb(c); return b && !used.some((u) => Math.hypot(u[0] - b[0], u[1] - b[1], u[2] - b[2]) < 48); });
    if (miss.length) add("brand", null, `The customer's colour${miss.length > 1 ? "s" : ""} ${miss.join(", ")} ${miss.length > 1 ? "aren't" : "isn't"} used.`, `Use the customer's colours: ${ctx.brandColours.join(" and ")} for the main shapes and the headline. Don't change the words.`);
  } else items.brand.status = "na";
  // 13) Print
  if (pxPerMm) {
    const full = parts.some((p) => p.background || (p.type === "rect" && p.x <= 1 && p.y <= 1 && p.w >= W - 2 && p.h >= H - 2)) || (background && background !== "transparent");
    if (!full) add("print", null, "The background doesn't reach the edges (a white line may show after trimming).", "Add a background colour that covers the whole page, edge to edge.");
  } else items.print.status = "na";

  const list = CHECKS.map((c) => { const it = items[c.key]; if (it.problems.length) it.status = "fail"; return it; });
  const mustFails = list.filter((x) => x.status === "fail" && x.severity === "must").length;
  return { items: list, mustFails, shouldFails: list.filter((x) => x.status === "fail" && x.severity !== "must").length, passed: mustFails === 0,
    fixAll: list.filter((x) => x.status === "fail" && x.severity === "must").flatMap((x) => x.problems.map((p) => p.fix)).join(" Then: ") };
}
