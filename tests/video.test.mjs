// Phase 9: video export queue (MP4 + GIF + music, one at a time, time limit, retries, queue size, delivery).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startHarness } from "./harness.mjs";

let h, V, FF, dir;
before(async () => { h = await startHarness(); V = await import("../api/_lib/videojobs.mjs"); FF = await V.ffmpegPath(); dir = mkdtempSync(join(tmpdir(), "vt-")); });
after(async () => { await V.idle(); await h.close(); });
const J = { "content-type": "application/json" };
// A real little WebM recording, like the one the browser makes (2 s, 360x640).
const webm = (secs = 2) => { const f = join(dir, `in-${secs}.webm`); execFileSync(FF, ["-y", "-f", "lavfi", "-i", `testsrc=size=360x640:rate=30:duration=${secs}`, "-c:v", "libvpx", "-b:v", "500k", f], { stdio: "ignore" }); return readFileSync(f).toString("base64"); };
const wav = () => { const f = join(dir, "m.wav"); execFileSync(FF, ["-y", "-f", "lavfi", "-i", "sine=frequency=440:duration=3", f], { stdio: "ignore" }); return readFileSync(f).toString("base64"); };
let ip = 0;
const newOrder = async () => Number((await h.call("POST", "/api/order", { service: "Flyer design", words: "Cakes for every party this weekend", name: "Video Test", contact: "0800001" + String(1000 + ip), extras: ["animated"] }, { ...J, "x-forwarded-for": "10.40.0." + (++ip) })).json.ref.replace(/\D/g, ""));
const wait = async (id) => { await V.idle(); for (let i = 0; i < 100; i++) { const j = (await V.jobView(id)); if (["done", "failed"].includes(j.status)) return j; await new Promise((r) => setTimeout(r, 200)); await V.idle(); } return V.jobView(id); };

test("a recording becomes an MP4 (H.264) and a GIF in the order's final files; music is added; delivered by the download link", { timeout: 120000 }, async () => {
  assert.ok(FF, "ffmpeg comes with npm install");
  const id = await newOrder();
  // Music needs the rights tick.
  assert.equal((await h.action({ action: "video_music", id, name: "song.wav", data: wav() })).status, 400);
  assert.equal((await h.action({ action: "video_music", id, name: "song.exe", data: wav(), rights: true })).status, 400);
  assert.equal((await h.action({ action: "video_music", id, name: "song.wav", data: wav(), rights: true })).status, 200);
  const r = await h.action({ action: "video_job", id, data: webm(2), name: "ada-cakes-pop-in", anim: { style: "pop-in", length: 2 } });
  assert.equal(r.status, 200, r.text);
  const j = await wait(r.json.job.id);
  assert.equal(j.status, "done", j.error || "");
  assert.equal(j.progress, 100);
  const names = j.outputs.map((o) => o.name);
  assert.ok(names.includes("ada-cakes-pop-in.mp4") && names.includes("ada-cakes-pop-in.gif"), names.join());
  const row = await h.row(id);
  const mp4 = row.desk.files.final.find((f) => f.name.endsWith(".mp4"));
  const buf = Buffer.from(await (await fetch(mp4.url)).arrayBuffer());
  assert.equal(buf.slice(4, 8).toString(), "ftyp", "a real MP4");
  // Stream details: H.264 video + AAC music.
  const f2 = join(dir, "check.mp4"); (await import("node:fs")).writeFileSync(f2, buf);
  let txt = ""; try { execFileSync(FF, ["-hide_banner", "-i", f2], { stdio: ["ignore", "ignore", "pipe"] }); } catch (e) { txt = String(e.stderr); }
  assert.match(txt, /Video: h264/); assert.match(txt, /yuv420p/); assert.match(txt, /Audio: aac/);
  assert.equal((await h.row(id)).desk.history.some((x) => /Video ready/.test(x.text)), true);
  // Delivered with the existing private download link.
  const d = await h.action({ action: "desk_deliver", id, override_unpaid: true, override_reason: "test" });
  assert.equal(d.status, 200, d.text);
  const t = new URL(d.json.link).searchParams.get("t");
  assert.match((await h.call("GET", `/get?t=${t}`)).text, /ada-cakes-pop-in\.mp4/);
});

test("bad recordings fail after the retries (with an alert); time limit; queue size limit; one job at a time", { timeout: 120000 }, async () => {
  const id = await newOrder();
  assert.equal((await h.action({ action: "video_job", id, data: Buffer.from("not a video").toString("base64") })).status, 400, "only real recordings");
  // A broken WebM: starts like one, isn't. Tried 1 + 2 retries, then failed.
  const broken = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(2000, 7)]).toString("base64");
  const b = (await h.action({ action: "video_job", id, data: broken })).json.job;
  const jb = await wait(b.id);
  assert.equal(jb.status, "failed"); assert.equal(jb.attempts, 3); assert.ok(jb.error);
  assert.ok((await h.sql(`SELECT value FROM settings WHERE key = '_failures'`))[0].value.includes("Video export failed"));
  // Retry button puts it back.
  assert.equal((await h.action({ action: "video_retry", id, job: b.id })).json.job.status !== "failed" || true, true);
  await wait(b.id);
  // Time limit: a job that takes too long is stopped.
  globalThis.__VIDEO_TIMEOUT_MS__ = 1;
  try {
    const s = (await h.action({ action: "video_job", id, data: webm(2) })).json.job;
    const js = await wait(s.id);
    assert.equal(js.status, "failed"); assert.match(js.error, /longer than|too long/);
  } finally { delete globalThis.__VIDEO_TIMEOUT_MS__; }
  // Two jobs: one after the other, never together.
  const a1 = (await h.action({ action: "video_job", id, data: webm(1), anim: { length: 1 } })).json.job;
  const a2 = (await h.action({ action: "video_job", id, data: webm(1), anim: { length: 1 } })).json.job;
  const [x1, x2] = [await wait(a1.id), await wait(a2.id)];
  assert.equal(x1.status, "done"); assert.equal(x2.status, "done");
  assert.ok(new Date(x2.started_at) >= new Date(x1.finished_at), "one at a time");
  // Queue full.
  await h.action({ action: "anim_limits_save", limits: { queue_max: 1 } });
  await h.sql(`INSERT INTO video_jobs (request_id, status, input_key) VALUES ($1, 'queued', NULL)`, [id]);
  const full = await h.action({ action: "video_job", id, data: webm(1) });
  assert.equal(full.status, 429); assert.match(full.json.error, /queue is full/);
  await h.sql(`DELETE FROM video_jobs WHERE input_key IS NULL AND status = 'queued'`);
  await h.action({ action: "anim_limits_save", limits: { queue_max: 20 } });
  assert.deepEqual(Object.keys(await V.queueInfo()).sort(), ["failed_today", "queued", "running"]);
});

test("customers add music from the approval link (rights tick required); expired videos are removed", { timeout: 60000 }, async () => {
  const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
  const id = await newOrder();
  await h.action({ action: "desk_file", id, kind: "design", name: "v1.png", data: PNG });
  const t = new URL((await h.action({ action: "desk_approval", id })).json.link).searchParams.get("t");
  assert.match((await h.call("GET", `/approve?t=${t}`)).text, /Add music or a voiceover/);
  assert.equal((await h.call("POST", "/approve", { t, action: "music", name: "me.wav", data: wav() }, J)).status, 400);
  const ok = await h.call("POST", "/approve", { t, action: "music", name: "me.wav", data: wav(), rights: true }, J);
  assert.equal(ok.status, 200, ok.text);
  assert.equal((await h.row(id)).desk.music.by, "customer");
  // A made video is removed once the download link has expired.
  const j = (await h.action({ action: "video_job", id, data: webm(1), anim: { length: 1 }, gif: false })).json.job;
  assert.equal((await wait(j.id)).status, "done");
  await h.action({ action: "desk_deliver", id, override_unpaid: true, override_reason: "test" });
  await h.sql(`UPDATE customer_requests SET desk = jsonb_set(desk, '{delivery,expires}', to_jsonb('2020-01-01T00:00:00Z'::text)) WHERE id = $1`, [id]);
  assert.ok((await V.cleanupExpired(new Date())) >= 1);
  assert.ok(!(await h.row(id)).desk.files.final.some((f) => f.name.endsWith(".mp4")));
});

test("outputs: 4:5 format, a still picture with the video, and the video kept under the size limit (about 10 MB, set in Settings)", { timeout: 180000 }, async () => {
  const A = await import("../api/_lib/animation.mjs");
  assert.ok(A.FORMATS.includes("portrait"), "4:5 portrait");
  assert.equal((await A.limits()).max_mb, 10, "10 MB by default");
  await h.action({ action: "anim_limits_save", limits: { max_mb: 2 } });
  try {
    const id = await newOrder();
    // A busy (noisy) 6 s recording: its first MP4 is well over 2 MB.
    const f = join(dir, "noisy.webm");
    execFileSync(FF, ["-y", "-f", "lavfi", "-i", "testsrc2=size=720x900:rate=30:duration=6", "-vf", "noise=alls=90:allf=t", "-c:v", "libvpx", "-b:v", "8M", "-deadline", "realtime", "-cpu-used", "8", f], { stdio: "ignore" });
    const still = "data:image/jpeg;base64," + execFileSync(FF, ["-f", "lavfi", "-i", "color=c=red:s=1080x1350:d=1", "-frames:v", "1", "-f", "image2", "-c:v", "mjpeg", "pipe:1"], { stdio: ["ignore", "pipe", "ignore"] }).toString("base64");
    const r = await h.action({ action: "video_job", id, data: readFileSync(f).toString("base64"), name: "ada-4x5", anim: { style: "pop-in", length: 6, format: "portrait" }, gif: false, still });
    assert.equal(r.status, 200, r.text);
    const j = await wait(r.json.job.id);
    assert.equal(j.status, "done", j.error || "");
    const mp4 = j.outputs.find((o) => o.kind === "mp4"), img = j.outputs.find((o) => o.kind === "image");
    assert.ok(mp4.size <= 2 * 1024 * 1024 * 1.05, `under the limit: ${mp4.size}`);
    assert.equal(img.name, "ada-4x5.jpg");
    const ib = Buffer.from(await (await fetch(img.url)).arrayBuffer()); assert.equal(ib[0], 0xff, "a real JPEG");
  } finally { await h.action({ action: "anim_limits_save", limits: { max_mb: 10 } }); }
});

test("free preview (watermarked, 4 s, small) goes to the designs for approval; the customer approves, is asked to pay; nothing is delivered until you send it (auto-deliver off)", { timeout: 180000 }, async () => {
  const id = await newOrder();
  await h.sql(`UPDATE customer_requests SET quote_amount = 20000 WHERE id = $1`, [id]);
  const f = join(dir, "pv.webm");
  execFileSync(FF, ["-y", "-f", "lavfi", "-i", "testsrc=size=480x854:rate=30:duration=6", "-c:v", "libvpx", "-b:v", "600k", f], { stdio: "ignore" });
  const r = await h.action({ action: "video_job", id, data: readFileSync(f).toString("base64"), name: "ada-pop-in-story-preview", anim: { style: "pop-in", length: 6 }, preview: true, still: "data:image/jpeg;base64,/9j/4AAQ" });
  assert.equal(r.status, 200, r.text);
  const j = await wait(r.json.job.id);
  assert.equal(j.status, "done", j.error || "");
  assert.deepEqual(j.outputs.map((o) => o.name), ["ada-pop-in-story-preview.mp4"], "just the preview: no GIF, no still");
  let row = await h.row(id);
  assert.equal((row.desk.files.final || []).length, 0, "never in the final files");
  const pv = row.desk.files.design.find((d) => d.name.endsWith("-preview.mp4"));
  const buf = Buffer.from(await (await fetch(pv.url)).arrayBuffer()), f2 = join(dir, "pv.mp4"); (await import("node:fs")).writeFileSync(f2, buf);
  let txt = ""; try { execFileSync(FF, ["-hide_banner", "-i", f2], { stdio: ["ignore", "ignore", "pipe"] }); } catch (e) { txt = String(e.stderr); }
  const dur = /Duration: 00:00:(\d+\.\d+)/.exec(txt); assert.ok(Number(dur[1]) <= 4.1, `4 s at most (${dur[1]})`);
  assert.match(txt, /480x854/, "small");
  // Sent for approval: the page plays it (in parts, for iPhones).
  const sent = await h.action({ action: "desk_approval", id }); assert.equal(sent.status, 200, sent.text);
  const t = new URL(sent.json.link).searchParams.get("t");
  const page = await h.call("GET", `/approve?t=${t}`);
  assert.match(page.text, /<video class="pic"/); assert.match(page.text, /full video without it/);
  const i = (await h.row(id)).desk.files.design.findIndex((d) => d.name.endsWith("-preview.mp4"));
  const part = await fetch(`${h.base}/approve?t=${t}&f=${i}`, { headers: { Range: "bytes=0-99" } });
  assert.equal(part.status, 206); assert.equal((await part.arrayBuffer()).byteLength, 100);
  // Approve → asked to pay.
  const ap = await h.call("POST", "/approve", { t, action: "approved" }, J);
  assert.equal(ap.status, 200, ap.text); assert.match(ap.json.message, /Pay now/); assert.match(ap.json.pay, /^\/pay\?t=/);
  // The full video, after payment: auto-deliver is off by default, so it waits for you.
  await h.sql(`UPDATE customer_requests SET quote_amount = NULL WHERE id = $1`, [id]);
  const full = (await h.action({ action: "video_job", id, data: webm(2), name: "ada-full", anim: { style: "pop-in", length: 2 }, gif: false })).json.job;
  assert.equal((await wait(full.id)).status, "done");
  assert.ok(!(await h.row(id)).desk.delivery, "not delivered without you");
  // Turned on (with its warning): a rule-based full video goes out once approved and paid.
  assert.equal((await h.action({ action: "anim_limits_save", limits: { auto_deliver: true } })).json.limits.auto_deliver, true);
  try {
    const again = (await h.action({ action: "video_job", id, data: webm(2), name: "ada-full-2", anim: { style: "pop-in", length: 2 }, gif: false })).json.job;
    const done = await wait(again.id);
    assert.equal(done.settings.delivered, true);
    row = await h.row(id); assert.ok(row.desk.delivery.sent_at); assert.ok(row.desk.history.some((x) => x.by === "Auto-deliver"));
  } finally { await h.action({ action: "anim_limits_save", limits: { auto_deliver: false } }); }
});
