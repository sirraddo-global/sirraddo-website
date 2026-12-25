// 🎬 Animation settings (Phase 9): a style library (built-ins + styles you add in admin, each switchable), the
// settings per order (one for all designs, or per design), the customer's choice remembered for repeat orders,
// and the export limits. The drawing itself is assets/anim.js (same styles everywhere).
import { getMeta, setMeta, q, getRequest } from "./store.mjs";
import { createRequire } from "node:module";

const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });
export const BUILT_IN = ["none", "fade", "slide-left", "slide-right", "slide-bottom", "zoom-in", "bounce", "pop-in", "typewriter", "wipe"];
export const FORMATS = ["design", "story", "square", "portrait", "wide"];
const EASES = ["smooth", "out", "back", "bounce", "linear"];
const n = (v, lo, hi, d) => { const x = Number(v); return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d; };

export async function library() {
  let s = {}; try { s = JSON.parse((await getMeta(["anim_styles"])).anim_styles || "{}") || {}; } catch { s = {}; }
  return { custom: Array.isArray(s.custom) ? s.custom : [], off: s.off && typeof s.off === "object" ? s.off : {} };
}
const slug = (t) => String(t || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30);
/** A style you add: where it comes from, how far, start size and see-through, easing, wipe. */
export function cleanStyle(x = {}) {
  const label = String(x.label || "").replace(/[<>]/g, "").trim().slice(0, 40);
  if (!label) throw bad("Give the style a name.");
  const id = "c-" + (slug(x.id && String(x.id).startsWith("c-") ? String(x.id).slice(2) : label) || "style");
  const dir = { left: { x: -1 }, right: { x: 1 }, top: { y: -1 }, bottom: { y: 1 } }[x.direction] || {};
  const dist = n(x.distance, 0, 1.5, 1);
  const from = {};
  if (dir.x) from.x = dir.x * dist; if (dir.y) from.y = dir.y * dist;
  const sc = n(x.start_size, 10, 200, 100); if (sc !== 100) from.scale = sc / 100;
  if (x.fade !== false) from.alpha = 0;
  return { id, label, from, ease: EASES.includes(x.ease) ? x.ease : "out", dur: n(x.seconds, 0.3, 3, 0.8), ...(["left", "right", "down"].includes(x.wipe) ? { wipe: x.wipe } : {}),
    direction: x.direction || "", distance: dist, start_size: sc, fade: x.fade !== false, seconds: n(x.seconds, 0.3, 3, 0.8) };
}
export async function saveLibrary({ custom, off } = {}) {
  const list = (Array.isArray(custom) ? custom : []).slice(0, 30).map(cleanStyle);
  const ids = new Set(); for (const s of list) { if (ids.has(s.id)) throw bad(`Two styles are called "${s.label}".`); ids.add(s.id); }
  const offMap = {}; for (const [k, v] of Object.entries(off || {})) if (v && k !== "none" && (BUILT_IN.includes(k) || ids.has(k))) offMap[k] = true;
  await setMeta("anim_styles", JSON.stringify({ custom: list, off: offMap }));
  return library();
}
export async function limits() {
  let s = {}; try { s = JSON.parse((await getMeta(["anim_limits"])).anim_limits || "{}") || {}; } catch { s = {}; }
  return { max_len: n(s.max_len, 5, 30, 15), gif: s.gif !== false, gif_width: n(s.gif_width, 240, 720, 480), job_seconds: n(s.job_seconds, 30, 300, 90), retries: n(s.retries, 0, 3, 2), queue_max: n(s.queue_max, 1, 100, 20), max_mb: n(s.max_mb, 2, 50, 10), auto_deliver: s.auto_deliver === true };
}
export async function saveLimits(x = {}) {
  const cur = await limits(), next = { ...cur };
  for (const [k, lo, hi] of [["max_len", 5, 30], ["gif_width", 240, 720], ["job_seconds", 30, 300], ["retries", 0, 3], ["queue_max", 1, 100], ["max_mb", 2, 50]]) {
    if (x[k] === undefined || x[k] === "") continue;
    const v = Number(x[k]); if (!(v >= lo && v <= hi)) throw bad(`${k.replace("_", " ")}: ${lo}–${hi}.`); next[k] = Math.round(v);
  }
  if (x.gif !== undefined) next.gif = Boolean(x.gif);
  if (x.auto_deliver !== undefined) next.auto_deliver = x.auto_deliver === true;
  await setMeta("anim_limits", JSON.stringify(next));
  return next;
}
/** One design's animation settings, checked against the library and the limits. */
export async function cleanSettings(s = {}, lib, lim) {
  lib = lib || (await library()); lim = lim || (await limits());
  const ids = [...BUILT_IN, ...lib.custom.map((c) => c.id)].filter((id) => !lib.off[id] || id === "none");
  return { style: ids.includes(s.style) ? s.style : "slide-bottom", speed: n(s.speed, 0.5, 2, 1), first: s.first === "text" ? "text" : "picture", gap: n(s.gap, 0, 2, 0.3),
    loop: s.loop !== false, format: FORMATS.includes(s.format) ? s.format : "design", length: n(s.length, 3, lim.max_len, Math.min(10, lim.max_len)) };
}
/** { all, per: { "0": {...} } } for an order. */
export async function cleanOrderAnim(a = {}) {
  const lib = await library(), lim = await limits();
  const out = { all: await cleanSettings(a.all || a, lib, lim), per: {} };
  for (const [k, v] of Object.entries(a.per || {}).slice(0, 12)) if (/^\d{1,2}$/.test(k) && v) out.per[k] = await cleanSettings(v, lib, lim);
  return out;
}
const prefKey = (contact) => { const d = String(contact || "").replace(/\D/g, "").slice(-10); return d.length >= 7 ? `anim_pref:${d}` : null; };
export async function rememberFor(contact, anim) { const k = prefKey(contact); if (k) await setMeta(k, JSON.stringify(anim)); }
export async function prefFor(contact) { const k = prefKey(contact); if (!k) return null; try { return JSON.parse((await getMeta([k]))[k] || "null"); } catch { return null; } }
/** Save an order's animation (admin or customer) and remember it for the customer's next orders. */
export async function saveOrderAnim(id, a, by = "admin") {
  const r = await getRequest(Number(id));
  if (!r) throw bad("Not found", 404);
  const anim = { ...(await cleanOrderAnim(a)), by, at: new Date().toISOString() };
  await q(`UPDATE customer_requests SET desk = jsonb_set(desk, '{anim}', $2::jsonb) WHERE id = $1`, [r.id, JSON.stringify(anim)]);
  await rememberFor(r.contact, { all: anim.all, per: anim.per });
  return anim;
}
/** What the browser needs to draw: the styles that are on, your own styles, limits. */
export async function publicLibrary() { const lib = await library(), lim = await limits(), { SOUND_SETS, BEATS } = await import("./sounds.mjs"); return { custom: lib.custom, off: lib.off, max_len: lim.max_len, sounds: SOUND_SETS.map((x) => ({ id: x.id, label: x.label })), beats: BEATS.map((x) => ({ id: x.id, label: x.label })) }; }

// 🎞 Animation presets by occasion and business (Phase 16f). The defaults live in assets/motion.js (the same code the
// browser runs); your edits are kept here: a changed default, one turned off, or your own new ones.
const MOTION = createRequire(import.meta.url)("../../assets/motion.js");
export async function presets() {
  let saved = []; try { saved = JSON.parse((await getMeta(["motion_presets"])).motion_presets || "[]") || []; } catch { saved = []; }
  const byKey = new Map(saved.map((p) => [p.key, p]));
  const list = MOTION.PRESETS.map((d) => ({ ...MOTION.cleanPreset(byKey.get(d.key) || d), builtIn: true, changed: byKey.has(d.key) }));
  for (const p of saved) if (!MOTION.PRESETS.some((d) => d.key === p.key)) list.push({ ...MOTION.cleanPreset(p), builtIn: false });
  return list;
}
export async function savePresets(list = []) {
  if (!Array.isArray(list) || list.length > 60) throw Object.assign(new Error("Too many presets (60 at most)."), { status: 400 });
  const seen = new Set(), out = [];
  for (const raw of list) {
    const p = MOTION.cleanPreset(raw);
    if (seen.has(p.key)) continue; seen.add(p.key);
    const d = MOTION.PRESETS.find((x) => x.key === p.key);
    if (d && !raw.reset && JSON.stringify(MOTION.cleanPreset(d)) === JSON.stringify(p)) continue; // unchanged default: not stored
    if (d && raw.reset) continue;
    out.push(p);
  }
  await setMeta("motion_presets", JSON.stringify(out));
  return presets();
}

