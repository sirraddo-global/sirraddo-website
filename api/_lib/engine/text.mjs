// Text sizing for the design engine: words are measured (roughly, per font) and wrapped BEFORE anything is placed,
// so a layout always leaves room for every line and nothing overflows or overlaps. The editor re-fits on open too.

// Average character width of each font, as a share of the font size (measured on mixed-case English text).
const WIDTH = {
  Inter: 0.55, Poppins: 0.6, Montserrat: 0.62, "Playfair Display": 0.55, "DM Serif Display": 0.53, "Bebas Neue": 0.4, Oswald: 0.46,
  Lora: 0.55, "Great Vibes": 0.44, Fredoka: 0.56, Cinzel: 0.7, "Cormorant Garamond": 0.48,
};
const CAPS_ONLY = new Set(["Bebas Neue", "Cinzel"]); // these fonts draw capitals anyway

/** Width of a string in px at a font size (px). */
export function textWidth(s, size, font = "Inter", weight = 400, upper = false) {
  const base = WIDTH[font] ?? 0.57;
  let w = 0;
  for (const ch of upper ? String(s).toUpperCase() : String(s)) {
    let k = base;
    if (ch === " ") k = base * 0.5;
    else if (/[ilI.,:;'|!1]/.test(ch)) k = base * 0.55;
    else if (/[mwMW@₦]/.test(ch)) k = base * 1.45;
    else if ((upper || CAPS_ONLY.has(font) || /[A-Z0-9]/.test(ch)) && !CAPS_ONLY.has(font)) k = base * 1.18;
    w += k;
  }
  if (Number(weight) >= 700) w *= 1.05;
  if (Number(weight) >= 850) w *= 1.03;
  return w * size;
}

/** Greedy word wrap into lines no wider than maxW (px). Explicit "\n" breaks are kept. */
// Phone numbers never break across lines: their spaces become non-breaking ones (the editor keeps them together too).
const PHONE = /(?:\+?234[\s-]?|0)[789][01]\d[\s-]?\d{3}[\s-]?\d{4}/g;
export const keepPhones = (s) => String(s).replace(PHONE, (m) => m.replace(/ /g, "\u00A0"));
export function wrap(text, maxW, size, font, weight, upper) {
  const out = [];
  for (const para of keepPhones(text).split("\n")) {
    const words = para.split(/ +/).filter(Boolean);
    let line = "";
    for (const w of words) {
      const t = line ? line + " " + w : w;
      if (!line || textWidth(t, size, font, weight, upper) <= maxW) line = t;
      else { out.push(line); line = w; }
    }
    out.push(line);
  }
  return out;
}

/**
 * The biggest size (px) from max down to min where the text fits in maxLines lines of width maxW, with no word
 * wider than the box. Returns { size, lines, ok } — ok=false means even the smallest size needs more lines
 * (the caller then shortens or drops optional text; the words are never cut).
 */
// The smallest readable sizes for the design being built (set by the engine from the page and print size):
// min for any text, key for phone numbers and prices. Fits never go below them.
export const floors = { min: 0, key: 0 };
export function fit(text, maxW, maxSize, minSize, maxLines, font, weight, upper, key = false) {
  minSize = Math.max(minSize, key ? floors.key : floors.min); maxSize = Math.max(maxSize, minSize);
  let size = maxSize;
  while (size >= minSize) {
    const lines = wrap(text, maxW, size, font, weight, upper);
    const widest = Math.max(...lines.map((l) => textWidth(l, size, font, weight, upper)));
    if (lines.length <= maxLines && widest <= maxW * 1.001) return { size, lines, ok: true };
    size = size > 40 ? size * 0.94 : size - 1;
  }
  const lines = wrap(text, maxW, minSize, font, weight, upper);
  return { size: minSize, lines, ok: lines.length <= maxLines && Math.max(...lines.map((l) => textWidth(l, minSize, font, weight, upper))) <= maxW * 1.001 };
}

/** Height (px) of n lines as Fabric draws them: each line fontSize x 1.13 x lineHeight, the last without lineHeight. */
export const linesHeight = (n, size, lh) => size * 1.13 * ((Math.max(1, n) - 1) * lh + 1);
