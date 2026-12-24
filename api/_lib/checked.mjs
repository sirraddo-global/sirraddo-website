// ✅ Checked designs: every design that had a 🔍 AI check (or came out of ✨ Fix everything) is kept with its score,
// per order, on the server, so staff can come back on any phone, compare, shortlist and send. Newest check of a design
// replaces the older one. Kept small: 24 per order, the design itself plus a small picture.
import { getMeta, setMeta } from "./store.mjs";

const MAX = 24;
const keyOf = (id) => `dchecked:${Number(id)}`;
const clip = (v, n) => String(v ?? "").replace(/[\r\n]+/g, " ").trim().slice(0, n);
const num = (v, lo, hi) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : null; };

export async function listChecked(id) {
  const k = keyOf(id);
  try { const v = JSON.parse((await getMeta([k]))[k] || "[]"); return Array.isArray(v) ? v : []; } catch { return []; }
}

function clean(x) {
  if (!x || typeof x !== "object") throw Object.assign(new Error("Nothing to keep."), { status: 400 });
  const key = clip(x.key, 160).replace(/[^\w.|:-]/g, "");
  if (!key) throw Object.assign(new Error("That design has no id."), { status: 400 });
  const thumb = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(String(x.thumb || "")) && String(x.thumb).length < 160000 ? String(x.thumb) : "";
  if (!thumb) throw Object.assign(new Error("The design's picture is missing or too big."), { status: 400 });
  const data = x.data && typeof x.data === "object" ? x.data : null, back = x.back && typeof x.back === "object" ? x.back : null;
  if (!data || JSON.stringify(data).length > 400000 || (back && JSON.stringify(back).length > 300000)) throw Object.assign(new Error("That design is too big to keep."), { status: 400 });
  const b = x.brand && typeof x.brand === "object" ? x.brand : {};
  return {
    key, name: clip(x.name, 80), look: clip(x.look, 80), size: clip(x.size, 20), category: clip(x.category, 20),
    score: num(x.score, 0, 100), verdict: x.verdict === "ready" ? "ready" : "fix first", summary: clip(x.summary, 240), fixes: num(x.fixes, 0, 99) || 0,
    fixed: x.fixed === true, before: x.fixed === true ? num(x.before, 0, 100) : null,
    brand: { lookKey: clip(b.lookKey, 60), palette: clip(b.palette, 12), fonts: num(b.fonts, 0, 50) || 0 },
    width: num(x.width, 50, 10000), height: num(x.height, 50, 10000), thumb, data, back, at: new Date().toISOString(),
  };
}

export async function saveChecked(id, item) {
  const it = clean(item);
  const list = (await listChecked(id)).filter((x) => x.key !== it.key);
  list.unshift(it);
  // Keep the best: if there are too many, the lowest scores (oldest first among equals) go.
  while (list.length > MAX) { let worst = list.length - 1; for (let i = list.length - 1; i >= 0; i--) if ((list[i].score ?? 0) < (list[worst].score ?? 0)) worst = i; list.splice(worst, 1); }
  await setMeta(keyOf(id), JSON.stringify(list));
  return list;
}

export async function removeChecked(id, key) {
  const list = (await listChecked(id)).filter((x) => x.key !== String(key || ""));
  await setMeta(keyOf(id), JSON.stringify(list));
  return list;
}
