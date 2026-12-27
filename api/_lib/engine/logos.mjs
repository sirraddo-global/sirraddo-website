// Logos from rules: a simple mark drawn by us (geometric shapes + the brand's initials) combined with an arrangement
// of the name and tagline. Nothing comes from other brands or from the 18 instant logos: those stay extra options.
// Every part is editable in the editor (the name is real text, the mark is shapes).
import { fit, linesHeight, textWidth } from "./text.mjs";
import { inkOn, contrastOf } from "./compose.mjs";

const poly = (pts) => pts.map(([x, y]) => [x, y]);
const N = (n, r0 = 0) => Array.from({ length: n }, (_, i) => { const a = (Math.PI * 2 * i) / n - Math.PI / 2 + r0; return [Math.cos(a), Math.sin(a)]; });
export const MARKS = {
  ring: { name: "Ring", tags: [] },
  disc: { name: "Solid circle", tags: [] },
  square: { name: "Rounded square", tags: ["tech", "app", "studio"] },
  diamond: { name: "Diamond", tags: ["jewellery", "luxury", "beauty", "fashion"] },
  hexagon: { name: "Hexagon", tags: ["tech", "engineering", "construction", "solar", "honey"] },
  shield: { name: "Shield", tags: ["school", "security", "law", "insurance", "academy", "church"] },
  seal: { name: "Seal", tags: ["food", "bakery", "quality", "farm", "certified"] },
  crown: { name: "Crown", tags: ["royal", "luxury", "king", "queen", "boutique", "hair"] },
  house: { name: "House", tags: ["real estate", "property", "homes", "construction", "estate", "interior"] },
  drop: { name: "Drop", tags: ["water", "oil", "gas", "cleaning", "laundry", "perfume", "skin"] },
  leaf: { name: "Leaf", tags: ["organic", "farm", "fresh", "juice", "herbal", "pharmacy", "health", "spa"] },
  bars: { name: "Rising bars", tags: ["finance", "consult", "business", "logistics", "agency", "invest"] },
  rings2: { name: "Linked circles", tags: ["events", "wedding", "partners", "community", "ministry"] },
  sun: { name: "Rising sun", tags: ["solar", "energy", "church", "school", "morning", "travel"] },
  slash: { name: "Monogram with a stripe", tags: ["fashion", "media", "sport", "gym", "brand"] },
  dot: { name: "Wordmark with a dot", tags: [] },
  mono2: { name: "Interlocked initials", tags: ["fashion", "boutique", "beauty", "luxury", "hair", "jewellery", "perfume", "events"] },
  laurel: { name: "Laurel crest", tags: ["luxury", "royal", "school", "academy", "events", "catering", "hotel", "lounge", "premium"] },
  script: { name: "Signature script", tags: ["fashion", "beauty", "bakery", "cakes", "makeup", "nails", "boutique", "perfume", "events", "bridal"] },
};
/** 🧭 The kind of logo each mark makes: from the name's letters, a symbol of what they do, a badge, the name alone, or
 *  the bold, rich Nigerian style (gold, deep colours, crowns, crests and elegant letters). */
export const APPROACHES = {
  letters: { name: "From the letters of the name", short: "Letter logo" },
  symbol: { name: "A symbol of what they do", short: "Symbol" },
  emblem: { name: "A badge or crest", short: "Badge" },
  word: { name: "The name alone, styled", short: "Name logo" },
  naija: { name: "Nigerian style: bold, rich and fashionable", short: "Naija style" },
};
const APPROACH_OF = { ring: "letters", disc: "letters", square: "letters", diamond: "letters", hexagon: "letters", slash: "letters", mono2: "letters",
  house: "symbol", drop: "symbol", leaf: "symbol", bars: "symbol", sun: "symbol", rings2: "symbol", crown: "symbol", shield: "emblem", seal: "emblem", laurel: "emblem", dot: "word", script: "word" };
// Nigerian-style colours: rich and deep with gold, chosen for the kind of business.
const NAIJA_PALETTES = [
  { dark: "#111111", accent: "#C9A227", light: "#FBF6E9", name: "black and gold" },
  { dark: "#0B5D3B", accent: "#D4AF37", light: "#F3F7EF", name: "emerald and gold" },
  { dark: "#6B0F1A", accent: "#D4AF37", light: "#FBF1EE", name: "wine and gold" },
  { dark: "#3B1F5C", accent: "#D4AF37", light: "#F6F1FA", name: "royal purple and gold" },
];
export function naijaPalette(text = "", n = 0) {
  const t = String(text).toLowerCase();
  const pref = /farm|organic|herbal|pharm|health|school|church|fresh|green/.test(t) ? 1 : /food|kitchen|cake|bakery|chops|catering|restaurant|wine|lounge|bridal/.test(t) ? 2 : /royal|king|queen|luxury|ministry|events/.test(t) ? 3 : 0;
  return NAIJA_PALETTES[(pref + n) % NAIJA_PALETTES.length];
}
// Logo structures: a mark + how the name sits with it.
export const LOGO_STRUCTURES = [
  ["ring", "stack"], ["disc", "stack"], ["square", "inline"], ["diamond", "stack"], ["hexagon", "inline"], ["shield", "stack"], ["seal", "stack"], ["crown", "stack"],
  ["house", "inline"], ["drop", "stack"], ["leaf", "inline"], ["bars", "inline"], ["rings2", "stack"], ["sun", "stack"], ["slash", "inline"], ["dot", "word"], ["disc", "inline"], ["ring", "inline"],
  ["mono2", "stack"], ["mono2", "inline"], ["laurel", "stack"], ["script", "word"],
].map(([mark, arr], i) => ({ id: `logo-${mark}-${arr}`, name: `${MARKS[mark].name}, ${arr === "stack" ? "name below" : arr === "inline" ? "name beside" : "wordmark"}`, kinds: ["logo"], mark, arr, orient: ["square"], approach: APPROACH_OF[mark] || "letters" }))
  // 🇳🇬 The Nigerian-style versions: the same drawing rules in deep colours with gold and elegant letters.
  .concat([["crown", "stack"], ["laurel", "stack"], ["mono2", "stack"], ["script", "word"], ["seal", "stack"], ["diamond", "stack"]].map(([mark, arr]) => ({
    id: `logo-naija-${mark}-${arr}`, name: `Nigerian style: ${MARKS[mark].name.toLowerCase()}`, kinds: ["logo"], mark, arr, orient: ["square"], approach: "naija", naija: true })));

export const initialsOf = (name) => String(name || "").split(/[\s&+-]+/).filter((w) => /^[A-Za-z]/.test(w) && !/^(and|of|the|ltd|limited|enterprises?|ventures?|global|nig|nigeria|co|company|services?)$/i.test(w)).slice(0, 2).map((w) => w[0].toUpperCase()).join("") || String(name || "?").trim().slice(0, 1).toUpperCase();

/** One logo design (1000 x 1000 px parts). */
export function composeLogo(ctx) {
  const { W, H, st, content: c } = ctx;
  let { pal, fonts } = ctx;
  // 🇳🇬 Nigerian style: deep colour with gold, Cinzel or Playfair capitals (a script for the signature style).
  if (st.naija) {
    const np = naijaPalette([c.business, c.headline, c.words].join(" "), (ctx.seed || 0) % 2);
    pal = { ...pal, dark: np.dark, accent: np.accent, light: np.light };
    fonts = st.mark === "script" ? { head: "Great Vibes", hw: 400, body: "Cinzel", bw: 400, upper: false } : { head: (ctx.seed || 0) % 2 ? "Playfair Display" : "Cinzel", hw: 700, body: "Montserrat", bw: 500, upper: true };
  } else if (st.mark === "script") fonts = { ...fonts, head: "Great Vibes", hw: 400, upper: false };
  const name = c.business || c.headline || "Your Brand", tag = c.tagline || "";
  const ini = initialsOf(name);
  const P = pal.dark, A = pal.accent, bg = "#FFFFFF";
  const parts = [], warnings = [];
  const markInk = inkOn(P, [pal.light, "#FFFFFF", A]);
  const head = { font: fonts.head, weight: fonts.hw, upper: fonts.upper };
  const arr = st.arr;
  // The mark: centred on (mx, my), size s.
  const s = arr === "inline" ? 300 : arr === "word" ? 0 : 380;
  const mx = arr === "inline" ? 60 + s / 2 : W / 2, my = arr === "inline" ? H / 2 : 90 + s / 2;
  const iniText = (size, color, y = my) => parts.push({ type: "text", name: "Initials", text: ini, x: mx - s / 2, y: y - size * 0.58, w: s, size, font: head.font, weight: head.weight, color, align: "center", lineHeight: 1, upper: true });
  const iniSize = Math.min(s * 0.46, (s * 0.72) / Math.max(1, textWidth(ini, 1, head.font, head.weight, true)));
  const ps = (pts, fill, extra = {}) => parts.push({ type: "polygon", name: "Mark", x: mx, y: my, points: poly(pts), scale: s / 2, fill, ...extra });
  switch (st.mark) {
    case "ring": parts.push({ type: "circle", name: "Mark", x: mx, y: my, r: s / 2, fill: "none", stroke: P, strokeWidth: s * 0.06 }); iniText(iniSize, P); break;
    case "disc": parts.push({ type: "circle", name: "Mark", x: mx, y: my, r: s / 2, fill: P }); parts.push({ type: "circle", name: "Mark", x: mx + s * 0.3, y: my - s * 0.3, r: s * 0.1, fill: A }); iniText(iniSize, markInk); break;
    case "square": parts.push({ type: "rect", name: "Mark", x: mx - s / 2, y: my - s / 2, w: s, h: s, fill: P, radius: 40 }); iniText(iniSize, markInk); break;
    case "diamond": ps([[0, -1], [1, 0], [0, 1], [-1, 0]], P); iniText(iniSize * 0.8, markInk); break;
    case "hexagon": ps(N(6, Math.PI / 6), P); iniText(iniSize * 0.9, markInk); break;
    case "shield": ps([[-0.85, -0.9], [0.85, -0.9], [0.85, 0.05], [0, 1], [-0.85, 0.05]], P); iniText(iniSize * 0.82, markInk, my - s * 0.08); break;
    case "seal": ps(Array.from({ length: 40 }, (_, i) => { const a = (Math.PI / 20) * i - Math.PI / 2, q = i % 2 ? 0.9 : 1; return [Math.cos(a) * q, Math.sin(a) * q]; }), A);
      parts.push({ type: "circle", name: "Mark", x: mx, y: my, r: s * 0.38, fill: P }); iniText(iniSize * 0.75, markInk); break;
    case "crown": ps([[-1, 0.55], [-0.95, -0.45], [-0.45, 0.05], [0, -0.75], [0.45, 0.05], [0.95, -0.45], [1, 0.55]], A); parts.push({ type: "rect", name: "Mark", x: mx - s / 2, y: my + s * 0.33, w: s, h: s * 0.1, fill: P }); break;
    case "house": ps([[0, -1], [1, -0.1], [0.75, -0.1], [0.75, 0.9], [-0.75, 0.9], [-0.75, -0.1], [-1, -0.1]], P); parts.push({ type: "rect", name: "Mark", x: mx - s * 0.12, y: my + s * 0.15, w: s * 0.24, h: s * 0.3, fill: A }); break;
    case "drop": ps([[0, -1], [0.45, -0.3], [0.65, 0.2], [0.55, 0.6], [0.25, 0.88], [0, 0.95], [-0.25, 0.88], [-0.55, 0.6], [-0.65, 0.2], [-0.45, -0.3]], P); iniText(iniSize * 0.7, markInk, my + s * 0.12); break;
    case "leaf": ps([[0, -1], [0.55, -0.45], [0.6, 0.15], [0.3, 0.7], [0, 1], [-0.3, 0.7], [-0.6, 0.15], [-0.55, -0.45]], P, { angle: 25 }); parts.push({ type: "rect", name: "Mark", x: mx - s * 0.02, y: my - s * 0.4, w: s * 0.04, h: s * 0.85, fill: A, angle: 25 }); break;
    case "bars": [0.35, 0.6, 0.9].forEach((h, i) => parts.push({ type: "rect", name: "Mark", x: mx - s / 2 + i * s * 0.36, y: my + s / 2 - s * h, w: s * 0.26, h: s * h, fill: i === 2 ? A : P, radius: 10 })); break;
    case "rings2": parts.push({ type: "circle", name: "Mark", x: mx - s * 0.18, y: my, r: s * 0.32, fill: "none", stroke: P, strokeWidth: s * 0.06 }); parts.push({ type: "circle", name: "Mark", x: mx + s * 0.18, y: my, r: s * 0.32, fill: "none", stroke: A, strokeWidth: s * 0.06 }); break;
    case "sun": parts.push({ type: "circle", name: "Mark", x: mx, y: my + s * 0.2, r: s * 0.3, fill: A });
      for (let i = 0; i < 7; i++) { const a = Math.PI + (Math.PI / 6) * i; parts.push({ type: "rect", name: "Mark", x: mx + Math.cos(a) * s * 0.45 - s * 0.02, y: my + s * 0.2 + Math.sin(a) * s * 0.45 - s * 0.08, w: s * 0.04, h: s * 0.16, fill: P, angle: (a * 180) / Math.PI + 90 }); }
      parts.push({ type: "rect", name: "Mark", x: mx - s / 2, y: my + s * 0.2, w: s, h: s * 0.3, fill: "#FFFFFF" }); parts.push({ type: "rect", name: "Mark", x: mx - s / 2, y: my + s * 0.2, w: s, h: s * 0.05, fill: P }); break;
    case "mono2": {
      // Two initials overlapping, the second in the accent colour, inside a thin ring.
      const [a, b] = [ini[0] || "", ini[1] || ini[0] || ""], z = iniSize * 1.15;
      parts.push({ type: "circle", name: "Mark", x: mx, y: my, r: s / 2, fill: "none", stroke: A, strokeWidth: s * 0.025 });
      parts.push({ type: "text", name: "Initials", text: a, x: mx - s * 0.42, y: my - z * 0.62, w: s * 0.5, size: z, font: head.font, weight: head.weight, color: P, align: "center", lineHeight: 1 });
      parts.push({ type: "text", name: "Initials", text: b, x: mx - s * 0.08, y: my - z * 0.5, w: s * 0.5, size: z, font: head.font, weight: head.weight, color: A, align: "center", lineHeight: 1 });
      break;
    }
    case "laurel": {
      // A crest: a ring with laurel leaves on both sides, the initials inside, a small star on top.
      parts.push({ type: "circle", name: "Mark", x: mx, y: my, r: s * 0.36, fill: P });
      for (const side of [-1, 1]) for (let k = 0; k < 6; k++) { const a = Math.PI / 2 + side * (0.55 + k * 0.32); parts.push({ type: "polygon", name: "Mark", x: mx + Math.cos(a) * s * 0.46, y: my + Math.sin(a) * s * 0.46, points: poly([[0, -1], [0.45, 0], [0, 1], [-0.45, 0]]), scale: s * 0.06, fill: A, angle: (a * 180) / Math.PI }); }
      parts.push({ type: "polygon", name: "Mark", x: mx, y: my - s * 0.47, points: poly(N(10).map(([x, y], i) => (i % 2 ? [x * 0.45, y * 0.45] : [x, y]))), scale: s * 0.05, fill: A });
      iniText(iniSize * 0.72, markInk); break;
    }
    case "slash": iniText(iniSize * 1.25, P); parts.push({ type: "rect", name: "Mark", x: mx - s * 0.04, y: my - s * 0.55, w: s * 0.08, h: s * 1.1, fill: A, angle: 20 }); break;
    default: break;
  }
  // The name (and tagline).
  const ink = inkOn(bg, [P, "#1F2937"]);
  const tagInk = contrastOf(A, bg) >= 3 ? A : ink;
  if (arr === "stack") {
    const nf = fit(name, W - 120, 110, 44, 2, head.font, head.weight, head.upper), nh = linesHeight(nf.lines.length, nf.size, 1.05);
    const ny = my + s / 2 + 40;
    parts.push({ type: "text", name: "Business name", text: nf.lines.join("\n"), x: 60, y: ny, w: W - 120, size: nf.size, font: head.font, weight: head.weight, upper: head.upper, color: ink, align: "center", lineHeight: 1.05 });
    if (tag) { const tf = fit(tag, (W - 160) / 1.2, 44, 24, 2, fonts.body, fonts.bw, true); parts.push({ type: "text", name: "Tagline", text: tf.lines.join("\n"), x: 80, y: ny + nh + 22, w: W - 160, size: tf.size, font: fonts.body, weight: fonts.bw, color: tagInk, align: "center", lineHeight: 1.15, spacing: 120, upper: true }); }
    if (ny + nh > H - 40) warnings.push("crowded");
  } else if (arr === "inline") {
    const x = mx + s / 2 + 40, w = W - x - 40;
    const nf = fit(name, w, 120, 40, 3, head.font, head.weight, head.upper), nh = linesHeight(nf.lines.length, nf.size, 1.02);
    const tf = tag ? fit(tag, w / 1.13, 40, 22, 2, fonts.body, fonts.bw, true) : null, th = tf ? linesHeight(tf.lines.length, tf.size, 1.15) + 18 : 0;
    const y0 = H / 2 - (nh + th) / 2;
    parts.push({ type: "text", name: "Business name", text: nf.lines.join("\n"), x, y: y0, w, size: nf.size, font: head.font, weight: head.weight, upper: head.upper, color: ink, align: "left", lineHeight: 1.02 });
    if (tf) parts.push({ type: "text", name: "Tagline", text: tf.lines.join("\n"), x, y: y0 + nh + 18, w, size: tf.size, font: fonts.body, weight: fonts.bw, color: tagInk, align: "left", lineHeight: 1.15, upper: true, spacing: 80 });
  } else {
    // Wordmark: the name big, a dot in the accent colour, a thin line and the tagline.
    const nf = fit(name, W - 160, 170, 50, 2, head.font, head.weight, head.upper), nh = linesHeight(nf.lines.length, nf.size, 1);
    const y0 = H / 2 - nh / 2 - (tag ? 40 : 0);
    parts.push({ type: "text", name: "Business name", text: nf.lines.join("\n"), x: 80, y: y0, w: W - 160, size: nf.size, font: head.font, weight: head.weight, upper: head.upper, color: ink, align: "center", lineHeight: 1 });
    const lastW = textWidth(nf.lines[nf.lines.length - 1], nf.size, head.font, head.weight, head.upper);
    // The signature style ends with a fine swash under the name; the others with a dot in the accent colour.
    if (st.mark === "script") parts.push({ type: "rect", name: "Mark", x: W / 2 - Math.min(W - 200, lastW) / 2, y: y0 + nh + 8, w: Math.min(W - 200, lastW), h: 5, fill: A, radius: 3, angle: -2 });
    else parts.push({ type: "circle", name: "Mark", x: Math.min(W - 50, W / 2 + lastW / 2 + nf.size * 0.18), y: y0 + nh - nf.size * 0.22, r: nf.size * 0.1, fill: A });
    if (tag) { parts.push({ type: "rect", name: "Line", x: W / 2 - 80, y: y0 + nh + 30, w: 160, h: 6, fill: A }); const tf = fit(tag, (W - 200) / 1.2, 44, 24, 2, fonts.body, fonts.bw, true); parts.push({ type: "text", name: "Tagline", text: tf.lines.join("\n"), x: 100, y: y0 + nh + 60, w: W - 200, size: tf.size, font: fonts.body, weight: fonts.bw, color: tagInk, align: "center", lineHeight: 1.15, upper: true, spacing: 120 }); }
  }
  return { parts, background: bg, warnings };
}
