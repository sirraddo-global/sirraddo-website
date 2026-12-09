// The rights record (Phase 15c): the source and licence of every font, pattern, mark and picture kind the design
// engine can use. A font with no licence file on record is blocked (never used, and flagged by the checklist).
import { existsSync } from "node:fs";
import { join } from "node:path";
import { LAYOUT_FONTS } from "../layout-ai.mjs";
import { PATTERNS } from "./looks.mjs";
import { MARKS } from "./logos.mjs";

const ROOT = process.cwd();
const FONT_FILES = {
  Inter: "assets/fonts/LICENSE-Inter.txt", Poppins: "assets/fonts/looks/LICENSE-poppins-5.3.0.txt", Montserrat: "assets/fonts/looks/LICENSE-montserrat-5.3.0.txt",
  "Playfair Display": "assets/fonts/looks/LICENSE-playfair-display-5.3.0.txt", "DM Serif Display": "assets/fonts/looks/LICENSE-dm-serif-display-5.3.0.txt", "Bebas Neue": "assets/fonts/looks/LICENSE-bebas-neue-5.3.0.txt",
  Oswald: "assets/fonts/looks/LICENSE-oswald-5.3.0.txt", Lora: "assets/fonts/looks/LICENSE-lora-5.3.0.txt", "Great Vibes": "assets/fonts/looks/LICENSE-great-vibes-5.3.0.txt",
  Fredoka: "assets/fonts/looks/LICENSE-fredoka.txt", Cinzel: "assets/fonts/looks/LICENSE-cinzel-5.3.0.txt", "Cormorant Garamond": "assets/fonts/looks/LICENSE-cormorant-garamond-5.3.0.txt",
};
let cached = null;
/** Fonts with a licence file on record (the only ones the engine and the checklist accept). */
export function licensedFonts() {
  if (!cached) cached = new Set(Object.keys(LAYOUT_FONTS).filter((f) => FONT_FILES[f] && existsSync(join(ROOT, FONT_FILES[f]))));
  return cached;
}
export function rightsRecord() {
  const ok = licensedFonts();
  return [
    ...Object.keys(LAYOUT_FONTS).map((f) => ({ kind: "Font", name: f, source: "Google Fonts (served from our own server)", licence: "SIL Open Font License 1.1: free for commercial use, can be embedded in PDFs", file: FONT_FILES[f] || "", ok: ok.has(f) })),
    ...PATTERNS.filter((p) => p !== "none").map((p) => ({ kind: "Pattern", name: p, source: "Drawn by SIRRADDO (shapes made in code)", licence: "Our own work", file: "api/_lib/engine/compose.mjs", ok: true })),
    ...Object.values(MARKS).map((m) => ({ kind: "Logo mark", name: m.name, source: "Drawn by SIRRADDO (shapes made in code)", licence: "Our own work; the customer owns the finished logo", file: "api/_lib/engine/logos.mjs", ok: true })),
    { kind: "Photos", name: "Customer photos", source: "Uploaded by the customer with their order", licence: "The customer confirms they own them or have permission (upload notice)", file: "", ok: true },
    { kind: "Photos", name: "AI pictures", source: "Made in the editor (🧑🏾 AI picture)", licence: "Made for this design; no real people's likeness; recorded as AI-made", file: "", ok: true },
    { kind: "Icons", name: "Contact icons on websites", source: "Drawn by SIRRADDO (inline SVG)", licence: "Our own work", file: "api/_lib/sitecontact.mjs", ok: true },
  ];
}
