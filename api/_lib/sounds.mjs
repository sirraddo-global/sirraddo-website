// 🔊 Built-in sound effects for animated designs (no music). Every sound is made here from plain maths (sine waves,
// noise and envelopes), so they are our own and free to use anywhere: no licence, no outside files, nothing to download.
// A "sound set" places the effects on the animation's own timing: the picture and words arriving, then a finish.
// WAV (16-bit mono, 44.1 kHz) is made on demand for the ▶ Listen previews and for the video export.

const RATE = 44100;
const TAU = Math.PI * 2;

// A tiny repeatable random (same sound every time).
function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
const buf = (sec) => new Float32Array(Math.max(1, Math.round(sec * RATE)));

// ---------- the effects ----------
const FX = {
  /** Air rushing past: noise through a filter that opens then closes. */
  whoosh(d = 0.6) {
    const out = buf(d), r = rng(7); let lp = 0, lp2 = 0;
    for (let i = 0; i < out.length; i++) {
      const t = i / out.length, env = Math.sin(Math.PI * Math.pow(t, 0.8)) ** 2, k = 0.02 + 0.25 * Math.sin(Math.PI * t);
      lp += k * ((r() * 2 - 1) - lp); lp2 += k * (lp - lp2); out[i] = lp2 * env * 3.2;
    }
    return out;
  },
  /** A soft bubble pop: a quick downward pitch. */
  pop(d = 0.14) {
    const out = buf(d); let ph = 0;
    for (let i = 0; i < out.length; i++) { const t = i / RATE, f = 160 + 620 * Math.exp(-t * 38); ph += TAU * f / RATE; out[i] = Math.sin(ph) * Math.exp(-t * 26) * (1 - Math.exp(-t * 900)); }
    return out;
  },
  /** A bright chime: three bell notes ringing out. */
  chime(d = 1.6) {
    const out = buf(d), notes = [[1046.5, 0], [1318.5, 0.09], [1568, 0.18]];
    for (const [f, at] of notes) { const s = Math.round(at * RATE); for (let i = s; i < out.length; i++) { const t = (i - s) / RATE; out[i] += (Math.sin(TAU * f * t) + 0.3 * Math.sin(TAU * f * 2.01 * t)) * Math.exp(-t * 3.2) * (1 - Math.exp(-t * 400)) * 0.38; } }
    return out;
  },
  /** Sparkles: tiny high twinkles. */
  sparkle(d = 0.8) {
    const out = buf(d), r = rng(21);
    for (let n = 0; n < 9; n++) { const s = Math.round(r() * (d - 0.15) * RATE), f = 2200 + r() * 2600; for (let i = s; i < Math.min(out.length, s + 0.15 * RATE); i++) { const t = (i - s) / RATE; out[i] += Math.sin(TAU * f * t) * Math.exp(-t * 32) * 0.32; } }
    return out;
  },
  /** One typewriter key: a short click. */
  click(d = 0.03) {
    const out = buf(d), r = rng(3);
    for (let i = 0; i < out.length; i++) { const t = i / RATE; out[i] = ((r() * 2 - 1) * 0.6 + Math.sin(TAU * 1800 * t) * 0.4) * Math.exp(-t * 260); }
    return out;
  },
  /** A clear bell ding. */
  ding(d = 1.4) {
    const out = buf(d);
    for (let i = 0; i < out.length; i++) { const t = i / RATE; out[i] = (Math.sin(TAU * 1318.5 * t) + 0.45 * Math.sin(TAU * 1318.5 * 2.76 * t) * Math.exp(-t * 4)) * Math.exp(-t * 2.6) * (1 - Math.exp(-t * 500)) * 0.55; }
    return out;
  },
  /** A rising swell (builds up before the reveal). */
  rise(d = 0.9) {
    const out = buf(d), r = rng(11); let ph = 0, lp = 0;
    for (let i = 0; i < out.length; i++) { const t = i / out.length, f = 180 + 700 * t * t; ph += TAU * f / RATE; lp += 0.08 * ((r() * 2 - 1) - lp); out[i] = (Math.sin(ph) * 0.5 + lp * 1.2) * Math.pow(t, 1.6) * (1 - Math.pow(t, 12)); }
    return out;
  },
  /** A deep, soft boom. */
  boom(d = 0.9) {
    const out = buf(d), r = rng(5); let ph = 0, lp = 0;
    for (let i = 0; i < out.length; i++) { const t = i / RATE, f = 48 + 70 * Math.exp(-t * 12); ph += TAU * f / RATE; lp += 0.05 * ((r() * 2 - 1) - lp); out[i] = (Math.sin(ph) * 0.9 + lp * 2) * Math.exp(-t * 4.2) * (1 - Math.exp(-t * 700)); }
    return out;
  },
  /** A gentle glass tap (for calm designs). */
  soft(d = 1.2) {
    const out = buf(d);
    for (let i = 0; i < out.length; i++) { const t = i / RATE; out[i] = (Math.sin(TAU * 784 * t) * 0.6 + Math.sin(TAU * 1175 * t) * 0.25) * Math.exp(-t * 3.4) * (1 - Math.exp(-t * 120)) * 0.5; }
    return out;
  },
};

// ---------- sound sets ----------
// arrive: the effect when the picture and the words come in; finish: once everything is in place.
export const SOUND_SETS = [
  { id: "auto", label: "Match the animation (automatic)", hint: "Whoosh for slides, pop for pop-ins, clicks for typewriter, then a finish." },
  { id: "whoosh-chime", label: "Whoosh + chime", arrive: "whoosh", finish: "chime" },
  { id: "pop-sparkle", label: "Pop + sparkle", arrive: "pop", finish: "sparkle" },
  { id: "type-ding", label: "Typewriter clicks + ding", arrive: "click", finish: "ding", typing: true },
  { id: "rise-boom", label: "Rise + boom (bold promos)", arrive: "rise", finish: "boom", before: true },
  { id: "soft", label: "Soft chimes (calm: clinics, churches)", arrive: "soft", finish: "chime", quiet: true },
  { id: "sparkle", label: "Sparkles only", arrive: "sparkle", finish: "sparkle" },
];
export const SOUND_IDS = SOUND_SETS.map((s) => s.id);
export const cleanSound = (id) => (SOUND_IDS.includes(String(id)) ? String(id) : "");

const AUTO = { "slide-left": "whoosh-chime", "slide-right": "whoosh-chime", "slide-bottom": "whoosh-chime", wipe: "whoosh-chime", "zoom-in": "rise-boom", bounce: "pop-sparkle", "pop-in": "pop-sparkle", typewriter: "type-ding", fade: "soft", none: "soft" };
const DUR = { bounce: 1, typewriter: 1.6 };
const num = (v, lo, hi, d) => { const x = Number(v); return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d; };

/** When things arrive in the animation (the same timing as assets/anim.js). */
export function timing(anim = {}) {
  const style = String(anim.style || "fade"), speed = num(anim.speed, 0.5, 2, 1), gap = num(anim.gap, 0, 2, 0.3), len = num(anim.length, 3, 30, 10);
  const d = (DUR[style] || (/^c-/.test(style) ? num(anim.dur, 0.3, 3, 0.8) : 0.8)) / speed, a = 0.15, b = a + d * 0.6 + gap;
  const pic = anim.first === "text" ? b : a, text = anim.first === "text" ? a : b, textDur = style === "typewriter" ? d * 1.6 : d;
  // Short videos speed the entrances up so everything is in place by 85% of the length.
  const end = Math.max(pic + d, text + textDur), k = end > len * 0.85 ? (len * 0.85) / end : 1;
  return { picture: pic * k, text: text * k, dur: d * k, textDur: textDur * k, end: end * k, length: len, style };
}

function mixIn(out, fx, at, vol = 1) { const s = Math.round(at * RATE); for (let i = 0; i < fx.length && s + i < out.length; i++) if (s + i >= 0) out[s + i] += fx[i] * vol; }

/** The sound track for one video: the chosen set placed on the animation's timing. Float32 samples, peak 0.8. */
export function soundtrack(setId, anim = {}) {
  const T = timing(anim), out = buf(T.length);
  let set = SOUND_SETS.find((s) => s.id === setId);
  if (!set) return out;
  if (set.id === "auto") set = SOUND_SETS.find((s) => s.id === (AUTO[T.style] || "whoosh-chime"));
  const v = set.quiet ? 0.6 : 1;
  const arrive = (at) => {
    if (set.typing) { const n = Math.max(4, Math.round(T.textDur * 11)); const c = FX.click(); for (let i = 0; i < n; i++) mixIn(out, c, at + (i * T.textDur) / n + (i % 3) * 0.006, 0.55 * v); return; }
    const fx = FX[set.arrive]();
    mixIn(out, fx, set.before ? at - fx.length / RATE * 0.85 : set.arrive === "whoosh" ? at - 0.12 : at, v * (set.arrive === "pop" ? 0.9 : 1));
  };
  // The picture's arrival is a little quieter than the words'; typewriter clicks only on the words.
  if (set.typing) { mixIn(out, FX.pop(), T.picture, 0.5 * v); arrive(T.text); }
  else { arrive(T.picture); if (Math.abs(T.text - T.picture) > 0.12) arrive(T.text); }
  mixIn(out, FX[set.finish](), Math.min(T.end + 0.12, T.length - 0.4), v);
  let peak = 0; for (let i = 0; i < out.length; i++) peak = Math.max(peak, Math.abs(out[i]));
  if (peak > 0) { const g = (set.quiet ? 0.55 : 0.8) / peak; for (let i = 0; i < out.length; i++) out[i] *= g; }
  return out;
}

/** 16-bit mono WAV. */
export function wav(samples) {
  const b = Buffer.alloc(44 + samples.length * 2);
  b.write("RIFF", 0); b.writeUInt32LE(36 + samples.length * 2, 4); b.write("WAVE", 8); b.write("fmt ", 12);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(RATE, 24); b.writeUInt32LE(RATE * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write("data", 36); b.writeUInt32LE(samples.length * 2, 40);
  for (let i = 0; i < samples.length; i++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), 44 + i * 2);
  return b;
}
export const soundWav = (setId, anim) => wav(soundtrack(setId, anim));
