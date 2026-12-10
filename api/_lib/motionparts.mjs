// 🖌 Phase 16 (g): animating a FLAT picture (a flyer someone sent as one JPEG/PNG, no separate parts).
// The AI looks at it and lists the parts worth moving (headline, photos, logo, badges) and the ones that must stay
// sharp (phone, price, date, address), each as a box in % of the picture. Admin checks and corrects them with the
// brush in the studio; nothing moves until they say so. No AI / daily limit used → we say so and they brush by hand.
import { pickProvider } from "./providers.mjs";
import { getMeta, setMeta } from "./store.mjs";
import { engineSettings } from "./engine/looks.mjs";

const TYPES = ["headline", "text", "photo", "logo", "badge", "shape", "phone", "price", "date", "address"];
const dayKey = () => `motionparts:${new Date().toISOString().slice(0, 10)}`;
export async function partsUsage() { const s = await engineSettings(); const k = dayKey(); return { used: Number((await getMeta([k]))[k] || 0), limit: s.aiCheckDaily }; }

const SYSTEM = `ANIMATED PARTS. You look at a finished flyer or social media design (one flat picture) for a Nigerian design studio.
List the separate parts a motion designer would animate, and the small print that must stay still.
For each part give "type": one of ${TYPES.join(", ")} ("phone", "price", "date", "address" for those words, which never move),
"label": a few words (quote short text exactly), and "box": [left, top, width, height] in percent of the picture (0–100), tight around the part.
Leave out the plain background. At most 14 parts, biggest and most important first.
Reply with ONLY JSON: {"parts":[{"type":"headline","label":"Happy Birthday Ada","box":[10,8,80,14]}],"note":"one short sentence on how easy this picture is to animate"}`;

const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : NaN; };
/** Boxes made safe: known types, inside the picture, not tiny. */
export function cleanParts(list) {
  const out = [];
  for (const p of Array.isArray(list) ? list.slice(0, 20) : []) {
    const type = TYPES.includes(p?.type) ? p.type : "shape", b = (Array.isArray(p?.box) ? p.box : []).map(num);
    if (b.length !== 4 || b.some((x) => !Number.isFinite(x))) continue;
    let [x, y, w, h] = b; x = Math.max(0, Math.min(100, x)); y = Math.max(0, Math.min(100, y)); w = Math.min(100 - x, Math.max(0, w)); h = Math.min(100 - y, Math.max(0, h));
    if (w < 1.5 || h < 1 || w * h > 9000) continue;
    out.push({ type, label: String(p.label || type).replace(/\s+/g, " ").trim().slice(0, 60), box: [x, y, w, h].map((v) => Math.round(v * 10) / 10) });
  }
  return out.slice(0, 14);
}

export async function suggestParts({ image }, budgetMs = 40000) {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(image || ""));
  if (!m || m[2].length > 2_800_000) return { ok: false, parts: [], note: "Send a picture (JPEG or PNG, under 2 MB)." };
  const provider = pickProvider();
  if (!provider) return { ok: false, parts: [], note: "No AI is set up (Settings → Keys & connections). Brush the moving parts yourself." };
  const use = await partsUsage();
  if (use.used >= use.limit) return { ok: false, parts: [], note: `Today's AI limit (${use.limit}) is used up. Brush the parts yourself, or try tomorrow.` };
  try {
    const out = await provider.call(provider.start([{ role: "user", content: "ANIMATED PARTS\nFind the parts of the attached design.", images: [{ mime: m[1], data: m[2] }] }]), SYSTEM, [], budgetMs, { maxTokens: 1500, attemptMs: budgetMs - 1500 });
    await setMeta(dayKey(), String(use.used + 1));
    const t = String(out.text || ""); const j = JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1));
    const parts = cleanParts(j.parts);
    return { ok: parts.length > 0, parts, note: String(j.note || "").slice(0, 200) || (parts.length ? "" : "The AI didn't find parts. Brush them yourself."), usage: { used: use.used + 1, limit: use.limit } };
  } catch (e) { return { ok: false, parts: [], note: "The AI couldn't look at it right now. Brush the parts yourself." }; }
}
