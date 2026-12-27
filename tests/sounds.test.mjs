// 🔊 Built-in sound effects (our own, no music): timed to the animation, ▶ Listen previews, saved per order
// (admin or the customer's approval link) and mixed into the MP4 (alone or on top of music).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startHarness } from "./harness.mjs";
import { SOUND_SETS, BEATS, beatTrack, fullTrack, soundtrack, timing, soundWav } from "../api/_lib/sounds.mjs";

let h, V, FF, dir;
before(async () => { h = await startHarness(); V = await import("../api/_lib/videojobs.mjs"); FF = await V.ffmpegPath(); dir = mkdtempSync(join(tmpdir(), "snd-")); });
after(async () => { await V.idle(); await h.close(); });
const J = { "content-type": "application/json" };
let ip = 0;
const newOrder = async () => Number((await h.call("POST", "/api/order", { service: "Flyer design", words: "Cakes for every party", name: "Sound Test", contact: "0800002" + String(1000 + ip), extras: ["animated"] }, { ...J, "x-forwarded-for": "10.41.0." + (++ip) })).json.ref.replace(/\D/g, ""));
const webm = (secs) => { const f = join(dir, `in-${secs}.webm`); execFileSync(FF, ["-y", "-f", "lavfi", "-i", `testsrc=size=360x640:rate=30:duration=${secs}`, "-c:v", "libvpx", "-b:v", "500k", f], { stdio: "ignore" }); return readFileSync(f).toString("base64"); };
const wait = async (id) => { await V.idle(); for (let i = 0; i < 100; i++) { const j = await V.jobView(id); if (["done", "failed"].includes(j.status)) return j; await new Promise((r) => setTimeout(r, 200)); await V.idle(); } return V.jobView(id); };
const rms = (s, a, b) => { let x = 0; for (let i = a; i < b; i++) x += s[i] * s[i]; return Math.sqrt(x / Math.max(1, b - a)); };

test("every sound set makes sound on the animation's timing, the length of the video, never too loud", () => {
  for (const set of SOUND_SETS) {
    for (const style of ["fade", "slide-left", "pop-in", "typewriter", "zoom-in"]) {
      const s = soundtrack(set.id, { style, length: 6 });
      assert.equal(s.length, 6 * 44100);
      let peak = 0; for (const v of s) peak = Math.max(peak, Math.abs(v));
      assert.ok(peak > 0.3 && peak <= 0.81, `${set.id}/${style} peak ${peak}`);
    }
  }
  // Pop + sparkle: the pop lands when the picture arrives; quiet before it.
  const T = timing({ style: "pop-in", length: 8 }), s = soundtrack("pop-sparkle", { style: "pop-in", length: 8 });
  assert.ok(rms(s, Math.round((T.picture) * 44100), Math.round((T.picture + 0.1) * 44100)) > 0.05);
  assert.ok(rms(s, Math.round((T.end + 1.8) * 44100), Math.round((T.end + 2.5) * 44100)) < 0.02, "silence after the finish");
  // Words first moves the arrivals.
  const tt = timing({ style: "fade", first: "text", length: 8 }); assert.ok(tt.text < tt.picture);
  // Short videos: everything (and the finish) is inside the length.
  const short = timing({ style: "typewriter", speed: 0.5, length: 3 }); assert.ok(short.end <= 3 * 0.85 + 1e-9);
  assert.equal(soundtrack("music-from-the-radio", { length: 3 }).every((v) => v === 0), true, "unknown sets are silent");
  assert.equal(soundWav("auto", { style: "bounce", length: 3 }).slice(0, 4).toString(), "RIFF");
});

test("▶ Listen: the website serves a WAV for any set; the list comes with the animation styles", async () => {
  const r = await fetch(h.base + "/api/order?sound=whoosh-chime&style=slide-left&speed=1&first=picture&gap=0.3&length=99");
  assert.equal(r.status, 200); assert.equal(r.headers.get("content-type"), "audio/wav");
  const b = Buffer.from(await r.arrayBuffer());
  assert.equal(b.slice(0, 4).toString(), "RIFF"); assert.equal(b.length, 44 + 12 * 44100 * 2, "previews are 12 s at most");
  assert.equal((await fetch(h.base + "/api/order?sound=nope")).status, 404);
  const lib = await (await fetch(h.base + "/api/order?anim=1")).json();
  assert.deepEqual(lib.sounds.map((x) => x.id), SOUND_SETS.map((x) => x.id));
});

test("chosen in admin or on the approval link; mixed into the MP4 alone and on top of music", { timeout: 120000 }, async () => {
  const id = await newOrder();
  const s = await h.action({ action: "video_sound", id, pack: "pop-sparkle" });
  assert.equal(s.status, 200, s.text); assert.equal((await h.row(id)).desk.sound.pack, "pop-sparkle");
  await h.action({ action: "video_sound", id, pack: "" }); assert.equal((await h.row(id)).desk.sound, undefined);
  await h.action({ action: "video_sound", id, pack: "whoosh-chime" });
  const j = await wait((await h.action({ action: "video_job", id, data: webm(2), anim: { style: "slide-left", length: 2 }, gif: false })).json.job.id);
  assert.equal(j.status, "done", j.error || "");
  const probe = async () => {
    const mp4 = (await h.row(id)).desk.files.final.filter((f) => f.name.endsWith(".mp4")).pop();
    const f = join(dir, `p${Math.random()}.mp4`); writeFileSync(f, Buffer.from(await (await fetch(mp4.url)).arrayBuffer()));
    let txt = ""; try { execFileSync(FF, ["-hide_banner", "-i", f], { stdio: ["ignore", "ignore", "pipe"] }); } catch (e) { txt = String(e.stderr); } return txt;
  };
  assert.match(await probe(), /Audio: aac/, "sound effects alone");
  // With music too: both mixed.
  const m = join(dir, "m.wav"); execFileSync(FF, ["-y", "-f", "lavfi", "-i", "sine=frequency=330:duration=3", m], { stdio: "ignore" });
  await h.action({ action: "video_music", id, name: "mine.wav", data: readFileSync(m).toString("base64"), rights: true });
  const j2 = await wait((await h.action({ action: "video_job", id, data: webm(2), anim: { style: "pop-in", length: 2 }, gif: false })).json.job.id);
  assert.equal(j2.status, "done", j2.error || ""); assert.match(await probe(), /Audio: aac/);
  // The customer picks on their approval link.
  const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
  await h.action({ action: "desk_file", id, kind: "design", name: "v1.png", data: PNG });
  const t = new URL((await h.action({ action: "desk_approval", id })).json.link).searchParams.get("t");
  assert.doesNotMatch((await h.call("GET", `/approve?t=${t}`)).text, /Beat and 🔊 sound effects/, "customers don't choose sounds; staff add them in the studio");
  const ok = await h.call("POST", "/approve", { t, action: "sound", pack: "type-ding" }, J);
  assert.equal(ok.status, 200, ok.text);
  assert.deepEqual([(await h.row(id)).desk.sound.pack, (await h.row(id)).desk.sound.by], ["type-ding", "customer"]);
  assert.equal((await h.call("POST", "/approve", { t: "bad", action: "sound", pack: "pop-sparkle" }, J)).status, 404);
});

test("🥁 beats: every beat is a steady groove for the whole video (fades in and out), never too loud; with effects on top", () => {
  assert.ok(BEATS.length >= 7); assert.ok(BEATS.some((b) => /African drums/.test(b.label)) && BEATS.some((b) => /Amapiano/.test(b.label)) && BEATS.some((b) => /Afrobeats/.test(b.label)));
  for (const b of BEATS) {
    const s = beatTrack(b.id, 8);
    assert.equal(s.length, 8 * 44100);
    let peak = 0; for (const v of s) peak = Math.max(peak, Math.abs(v));
    assert.ok(peak > 0.5 && peak <= 0.81, `${b.id} peak ${peak}`);
    // Sound all through (every second has something), and quiet at the very end (faded out).
    for (let sec = 0; sec < 7; sec++) assert.ok(rms(s, sec * 44100, (sec + 1) * 44100) > 0.01, `${b.id} silent in second ${sec}`);
    assert.ok(Math.abs(s[s.length - 1]) < 0.01, `${b.id} fades out`);
  }
  const both = fullTrack({ pack: "pop-sparkle", beat: "afrobeats" }, { style: "pop-in", length: 6 });
  let peak = 0; for (const v of both) peak = Math.max(peak, Math.abs(v)); assert.ok(peak <= 0.91);
  assert.equal(fullTrack({ beat: "radio-hit" }, { length: 3 }).every((v) => v === 0), true, "unknown beats are silent");
});

test("🥁 beat: chosen in admin or on the approval link (with or without effects); ▶ Listen; in the MP4; their own music replaces the beat", { timeout: 120000 }, async () => {
  const r = await fetch(h.base + "/api/order?beat=amapiano&length=6");
  assert.equal(r.status, 200); assert.equal(r.headers.get("content-type"), "audio/wav");
  const lib = await (await fetch(h.base + "/api/order?anim=1")).json();
  assert.deepEqual(lib.beats.map((x) => x.id), BEATS.map((x) => x.id));
  const id = await newOrder();
  assert.equal((await h.action({ action: "video_sound", id, pack: "", beat: "afro-drums" })).status, 200);
  assert.deepEqual([(await h.row(id)).desk.sound.pack, (await h.row(id)).desk.sound.beat], ["", "afro-drums"]);
  await h.action({ action: "video_sound", id, pack: "whoosh-chime" }); // beat left out: kept
  assert.equal((await h.row(id)).desk.sound.beat, "afro-drums");
  const j = await wait((await h.action({ action: "video_job", id, data: webm(2), anim: { style: "slide-left", length: 2 }, gif: false })).json.job.id);
  assert.equal(j.status, "done", j.error || "");
  const [job] = await h.sql(`SELECT settings FROM video_jobs WHERE id = $1`, [j.id]); assert.equal(job.settings.beat, "afro-drums");
  const mp4 = (await h.row(id)).desk.files.final.filter((f) => f.name.endsWith(".mp4")).pop();
  const f = join(dir, "beat.mp4"); writeFileSync(f, Buffer.from(await (await fetch(mp4.url)).arrayBuffer()));
  let txt = ""; try { execFileSync(FF, ["-hide_banner", "-i", f], { stdio: ["ignore", "ignore", "pipe"] }); } catch (e) { txt = String(e.stderr); } assert.match(txt, /Audio: aac/);
  const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
  await h.action({ action: "desk_file", id, kind: "design", name: "v1.png", data: PNG });
  const t = new URL((await h.action({ action: "desk_approval", id })).json.link).searchParams.get("t");
  assert.equal((await h.call("POST", "/approve", { t, action: "sound", pack: "", beat: "highlife" }, J)).status, 200);
  assert.equal((await h.row(id)).desk.sound.beat, "highlife");
});

test("📱 the status video (9:16) and the main video each keep their own place in Final files", async () => {
  const id = await newOrder();
  const a = await wait((await h.action({ action: "video_job", id, data: webm(2), name: "kassy-pop-design", anim: { style: "pop-in", length: 2 }, gif: false })).json.job.id);
  assert.equal(a.status, "done");
  const s = await wait((await h.action({ action: "video_job", id, data: webm(2), name: "kassy-pop-status", anim: { style: "pop-in", length: 2, format: "story", variant: "status" }, gif: false })).json.job.id);
  assert.equal(s.status, "done");
  let fin = (await h.row(id)).desk.files.final.map((f) => f.name).filter((n) => /\.mp4$/.test(n));
  assert.deepEqual(fin.sort(), ["kassy-pop-design.mp4", "kassy-pop-status.mp4"]);
  // A new main video replaces only the main one
  await wait((await h.action({ action: "video_job", id, data: webm(2), name: "kassy-slide-design", anim: { style: "slide-left", length: 2 }, gif: false })).json.job.id);
  fin = (await h.row(id)).desk.files.final.map((f) => f.name).filter((n) => /\.mp4$/.test(n));
  assert.deepEqual(fin.sort(), ["kassy-pop-status.mp4", "kassy-slide-design.mp4"]);
});
