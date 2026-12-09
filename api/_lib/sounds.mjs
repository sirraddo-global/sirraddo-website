// 🔊 Built-in sound effects and 🥁 background beats for animated designs (no songs). Every sound is made here from plain maths (sine waves,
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

// ---------- 🥁 background beats (our own: every drum and chord is made here; loops, no melody from anyone) ----------
const HIT = {
  kick(v = 1) { const out = buf(0.4); let ph = 0; for (let i = 0; i < out.length; i++) { const t = i / RATE, f = 45 + 80 * Math.exp(-t * 28); ph += TAU * f / RATE; out[i] = Math.tanh(Math.sin(ph) * 1.6) * Math.exp(-t * 9) * v; } return out; },
  clap(v = 1) { const out = buf(0.25), r = rng(17); let hp = 0, prev = 0; for (let i = 0; i < out.length; i++) { const t = i / RATE, n = r() * 2 - 1; hp = 0.85 * (hp + n - prev); prev = n; const burst = t < 0.03 ? (Math.floor(t / 0.01) % 2 ? 0.5 : 1) : 1; out[i] = hp * Math.exp(-Math.max(0, t - 0.02) * 22) * burst * 0.55 * v; } return out; },
  snare(v = 1) { const out = buf(0.22), r = rng(23); for (let i = 0; i < out.length; i++) { const t = i / RATE; out[i] = ((r() * 2 - 1) * 0.6 * Math.exp(-t * 20) + Math.sin(TAU * 185 * t) * 0.5 * Math.exp(-t * 30)) * v; } return out; },
  hat(v = 1) { const out = buf(0.05), r = rng(29); let prev = 0; for (let i = 0; i < out.length; i++) { const t = i / RATE, n = r() * 2 - 1; out[i] = (n - prev) * 0.35 * Math.exp(-t * 90) * v; prev = n; } return out; },
  shaker(v = 1) { const out = buf(0.09), r = rng(31); let prev = 0; for (let i = 0; i < out.length; i++) { const t = i / RATE, n = r() * 2 - 1; out[i] = (n - prev) * 0.22 * Math.sin(Math.PI * Math.min(1, t / 0.09)) * v; prev = n; } return out; },
  conga(v = 1, f = 300) { const out = buf(0.3); for (let i = 0; i < out.length; i++) { const t = i / RATE; out[i] = Math.sin(TAU * f * t * (1 + 0.15 * Math.exp(-t * 40))) * Math.exp(-t * 14) * 0.7 * v; } return out; },
  // Djembe: a deep bass, a round tone, or a sharp slap.
  djembe(v = 1, kind = "tone") { const out = buf(0.35), r = rng(37), f = kind === "bass" ? 75 : kind === "slap" ? 360 : 210; for (let i = 0; i < out.length; i++) { const t = i / RATE; out[i] = (Math.sin(TAU * f * t) * Math.exp(-t * (kind === "bass" ? 8 : 16)) + (kind === "slap" ? (r() * 2 - 1) * 0.5 * Math.exp(-t * 45) : 0)) * 0.8 * v; } return out; },
  // Talking drum: the pitch bends like speech.
  talking(v = 1, up = true) { const out = buf(0.35); let ph = 0; for (let i = 0; i < out.length; i++) { const t = i / RATE, f = up ? 140 + 110 * Math.min(1, t / 0.12) : 250 - 110 * Math.min(1, t / 0.12); ph += TAU * f / RATE; out[i] = Math.sin(ph) * Math.exp(-t * 7) * (1 - Math.exp(-t * 300)) * 0.75 * v; } return out; },
  // Amapiano log drum: a deep, round, gliding bass hit.
  log(v = 1, f = 55) { const out = buf(0.6); let ph = 0; for (let i = 0; i < out.length; i++) { const t = i / RATE, fr = f * (1 + 0.25 * Math.exp(-t * 18)); ph += TAU * fr / RATE; out[i] = Math.tanh(Math.sin(ph) * 2.2) * Math.exp(-t * 4.5) * 0.7 * v; } return out; },
  // Agogo bell (highlife).
  bell(v = 1, high = true) { const out = buf(0.3), f = high ? 880 : 660; for (let i = 0; i < out.length; i++) { const t = i / RATE; out[i] = (Math.sin(TAU * f * t) + 0.5 * Math.sin(TAU * f * 2.4 * t)) * Math.exp(-t * 16) * 0.35 * v; } return out; },
};
// A soft chord (for the calm and corporate beats): notes in Hz, held for `d` seconds.
function pad(notes, d, v = 1) {
  const out = buf(d);
  for (let i = 0; i < out.length; i++) { const t = i / RATE, env = Math.min(1, t / 0.25) * Math.min(1, (d - t) / 0.3); let x = 0; for (const f of notes) x += Math.sin(TAU * f * t) + 0.3 * Math.sin(TAU * f * 2 * t) + 0.12 * Math.sin(TAU * f * 3 * t); out[i] = x / notes.length * 0.28 * env * v; }
  return out;
}
const CH = { C: [261.6, 329.6, 392], Am: [220, 261.6, 329.6], F: [174.6, 220, 261.6], G: [196, 246.9, 293.7], Dm: [146.8, 174.6, 220], Em: [164.8, 196, 246.9] };
// Patterns: 16 steps a bar. "x" = hit, "." = rest; per beat a list of [instrument, pattern, options].
export const BEATS = [
  { id: "afro-drums", label: "African drums (djembe + talking drum)", bpm: 100, bars: 2, parts: [
    ["djembe", "x.....x...x.....x.....x...x.....", { kind: "bass" }], ["djembe", "..x.x...x.x..x....x.x...x.x..x..", { kind: "tone", v: 0.7 }], ["djembe", "......x.......x.......x.......xx", { kind: "slap", v: 0.6 }],
    ["talking", "x...........x.x.......x.........", { up: true, v: 0.7 }], ["talking", "........x...............x...x...", { up: false, v: 0.6 }], ["shaker", "x.x.x.x.x.x.x.x.x.x.x.x.x.x.x.x.", { v: 0.6 }]] },
  { id: "afrobeats", label: "Afrobeats groove", bpm: 104, bars: 1, parts: [
    ["kick", "x.....x...x.....", {}], ["clap", "....x.......x...", { v: 0.8 }], ["shaker", "xxxxxxxxxxxxxxxx", { v: 0.5 }], ["conga", "..x..x.....x.x..", { f: 320, v: 0.6 }], ["conga", "...........x....", { f: 240, v: 0.5 }], ["hat", "..x...x...x...x.", { v: 0.6 }]] },
  { id: "amapiano", label: "Amapiano (log drum)", bpm: 112, bars: 2, parts: [
    ["kick", "x...x...x...x...x...x...x...x...", { v: 0.8 }], ["log", "x.....x...x.x.....x.....x..x..x.", { f: 55, v: 0.9 }], ["clap", "....x.......x.......x.......x...", { v: 0.5 }], ["shaker", "x.xxx.xxx.xxx.xxx.xxx.xxx.xxx.xx", { v: 0.45 }], ["hat", "..x...x...x...x...x...x...x...x.", { v: 0.5 }]] },
  { id: "highlife", label: "Highlife percussion (bell + congas)", bpm: 120, bars: 1, parts: [
    ["bell", "x.x.xx.x.x.x.xx.", { high: true, v: 0.8 }], ["bell", "....x.......x...", { high: false, v: 0.6 }], ["conga", "x..x..x.x..x..x.", { f: 300, v: 0.6 }], ["conga", "..x.....x.x.....", { f: 220, v: 0.6 }], ["kick", "x.......x.......", { v: 0.7 }], ["shaker", "x.x.x.x.x.x.x.x.", { v: 0.5 }]] },
  { id: "celebration", label: "Celebration (drums + claps)", bpm: 124, bars: 2, parts: [
    ["kick", "x...x...x...x...x...x...x...x...", {}], ["clap", "x...x...x...x...x...x...x...x...", { v: 0.7 }], ["snare", "............................xxxx", { v: 0.6 }], ["djembe", "..x...x...x...x...x...x...x.....", { kind: "tone", v: 0.6 }], ["shaker", "xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx", { v: 0.45 }]] },
  { id: "corporate", label: "Clean corporate pulse", bpm: 100, bars: 4, chords: ["C", "Am", "F", "G"], parts: [
    ["kick", "x.......x.......x.......x.......x.......x.......x.......x.......", { v: 0.7 }], ["clap", "....x.......x.......x.......x.......x.......x.......x.......x...", { v: 0.4 }], ["hat", "..x...x...x...x...x...x...x...x...x...x...x...x...x...x...x...x.", { v: 0.5 }]] },
  { id: "calm", label: "Calm pulse (clinics, churches)", bpm: 80, bars: 4, chords: ["F", "C", "Dm", "C"], parts: [
    ["kick", "x...............x...............x...............x...............", { v: 0.5 }], ["shaker", "....x.......x.......x.......x.......x.......x.......x.......x...", { v: 0.35 }]] },
];
export const BEAT_IDS = BEATS.map((b) => b.id);
export const cleanBeat = (id) => (BEAT_IDS.includes(String(id)) ? String(id) : "");

/** A beat looped for `len` seconds, faded in and out at the ends. */
export function beatTrack(id, len = 10) {
  const b = BEATS.find((x) => x.id === id), out = buf(Math.max(1, len));
  if (!b) return out;
  const step = 60 / b.bpm / 4, steps = b.bars * 16, cache = new Map();
  const hit = (name, o) => { const k = name + JSON.stringify(o); if (!cache.has(k)) cache.set(k, name === "djembe" ? HIT.djembe(o.v ?? 1, o.kind) : name === "talking" ? HIT.talking(o.v ?? 1, o.up !== false) : name === "conga" ? HIT.conga(o.v ?? 1, o.f) : name === "log" ? HIT.log(o.v ?? 1, o.f) : name === "bell" ? HIT.bell(o.v ?? 1, o.high !== false) : HIT[name](o.v ?? 1)); return cache.get(k); };
  const total = Math.floor(len / step);
  for (let n = 0; n < total; n++) {
    const s = n % steps, at = n * step;
    // A little swing on the off-beats, as players do.
    const swing = s % 2 ? step * 0.08 : 0;
    for (const [name, pat, o] of b.parts) if (pat[s % pat.length] === "x") mixIn(out, hit(name, o), at + swing, 1);
    if (b.chords && s % 16 === 0) mixIn(out, pad(CH[b.chords[(Math.floor(s / 16)) % b.chords.length]], step * 16 + 0.2, 1), at, 1);
  }
  const fadeIn = 0.25 * RATE, fadeOut = 1.2 * RATE;
  for (let i = 0; i < out.length; i++) { if (i < fadeIn) out[i] *= i / fadeIn; const left = out.length - i; if (left < fadeOut) out[i] *= left / fadeOut; }
  let peak = 0; for (let i = 0; i < out.length; i++) peak = Math.max(peak, Math.abs(out[i]));
  if (peak > 0) { const g = 0.8 / peak; for (let i = 0; i < out.length; i++) out[i] *= g; }
  return out;
}

/** The video's whole track: the beat underneath (softer) and the sound effects on top. */
export function fullTrack({ pack = "", beat = "" } = {}, anim = {}) {
  const len = timing(anim).length, out = buf(len);
  if (cleanBeat(beat)) { const b = beatTrack(beat, len); for (let i = 0; i < out.length; i++) out[i] += b[i] * 0.6; }
  if (cleanSound(pack)) { const f = soundtrack(pack, anim); for (let i = 0; i < out.length; i++) out[i] += f[i] * 0.9; }
  let peak = 0; for (let i = 0; i < out.length; i++) peak = Math.max(peak, Math.abs(out[i]));
  if (peak > 0.9) { const g = 0.9 / peak; for (let i = 0; i < out.length; i++) out[i] *= g; }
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
export const soundWav = (setId, anim, beat = "") => wav(beat ? fullTrack({ pack: setId, beat }, anim) : soundtrack(setId, anim));
