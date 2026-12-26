// 🎬 Video export queue (Phase 9). The browser draws and records the animation (as before); the server only turns
// the recording into an MP4 that WhatsApp plays (H.264), optionally a GIF, and adds music if there is any.
// Safe for a small server shared with payments and other apps:
//   - one job at a time, in a queue kept in the database (survives a restart), at most `queue_max` waiting;
//   - ffmpeg (from npm, nothing installed on the server) runs at the lowest priority (nice 19) on ONE CPU thread;
//   - a time limit per job (killed if it runs over), retries on failure, progress shown in admin;
//   - finished files go into the order's final files, delivered with the existing private, expiring download link;
//     the recording and music are deleted once done, and the videos when their download link has expired.
import { spawn } from "node:child_process";
import { mkdtemp, writeFile, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { q, ensureSchema, getRequest } from "./store.mjs";
import { putPrivateFile, getPrivateFile, deletePrivateFile } from "./platform.mjs";

const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });
const MAX_IN = 12 * 1024 * 1024, MAX_MUSIC = 8 * 1024 * 1024;
const AUDIO = { mp3: "audio/mpeg", m4a: "audio/mp4", aac: "audio/aac", wav: "audio/wav", ogg: "audio/ogg" };
let ready = false, running = false, current = null;
async function schema() {
  if (ready) return;
  await ensureSchema();
  await q(`CREATE TABLE IF NOT EXISTS video_jobs (id SERIAL PRIMARY KEY, request_id INTEGER, status TEXT NOT NULL DEFAULT 'queued', attempts INTEGER NOT NULL DEFAULT 0,
    progress INTEGER NOT NULL DEFAULT 0, input_key TEXT, music_key TEXT, settings JSONB NOT NULL DEFAULT '{}'::jsonb, outputs JSONB NOT NULL DEFAULT '[]'::jsonb, error TEXT,
    name TEXT, created_by TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), started_at TIMESTAMPTZ, finished_at TIMESTAMPTZ, ms INTEGER)`);
  ready = true;
}
export const ffmpegPath = async () => { try { return (await import("ffmpeg-static")).default; } catch { return null; } };

/** Checks the start of a recording: WebM/Matroska or MP4. */
function videoKind(buf) {
  if (buf.length > 4 && buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) return "webm";
  if (buf.length > 12 && buf.slice(4, 8).toString() === "ftyp") return "mp4";
  return null;
}
function audioKind(name, buf) {
  const ext = (String(name).match(/\.([a-z0-9]{2,4})$/i) || [])[1]?.toLowerCase();
  if (!AUDIO[ext]) return null;
  const head = buf.slice(0, 12);
  const ok = ext === "mp3" ? head.slice(0, 3).toString() === "ID3" || (head[0] === 0xff && (head[1] & 0xe0) === 0xe0)
    : ext === "wav" ? head.slice(0, 4).toString() === "RIFF" && head.slice(8, 12).toString() === "WAVE"
    : ext === "ogg" ? head.slice(0, 4).toString() === "OggS"
    : ext === "aac" ? head[0] === 0xff && (head[1] & 0xf0) === 0xf0
    : head.slice(4, 8).toString() === "ftyp";
  return ok ? ext : null;
}

// ---------- 🔊 built-in sound effects (no music; our own, made in api/_lib/sounds.mjs) ----------
export async function setSound(id, pack, by = "admin", beat) {
  const { cleanSound, cleanBeat } = await import("./sounds.mjs");
  const r = await getRequest(Number(id));
  if (!r) throw bad("Not found", 404);
  // Sound effects and the 🥁 background beat are chosen separately (beat left out = keep the one chosen before).
  const set = cleanSound(pack), bt = beat === undefined ? cleanBeat(r.desk?.sound?.beat) : cleanBeat(beat);
  if (!set && !bt) { await q(`UPDATE customer_requests SET desk = desk - 'sound' WHERE id = $1`, [r.id]); return null; }
  const sound = { pack: set, beat: bt, by: String(by).slice(0, 60), at: new Date().toISOString() };
  await q(`UPDATE customer_requests SET desk = jsonb_set(COALESCE(desk, '{}'::jsonb), '{sound}', $2::jsonb) WHERE id = $1`, [r.id, JSON.stringify(sound)]);
  return sound;
}

// ---------- music (yours or the customer's; only music you have the right to use) ----------
export async function setMusic(id, { name, data, rights } = {}, by = "admin") {
  const r = await getRequest(Number(id));
  if (!r) throw bad("Not found", 404);
  if (data === null) { if (r.desk?.music?.key) await deletePrivateFile(r.desk.music.key).catch(() => {}); await q(`UPDATE customer_requests SET desk = desk - 'music' WHERE id = $1`, [r.id]); return null; }
  if (rights !== true) throw bad("Tick that you have the right to use this music (your own, bought with a licence, or free to use).");
  const buf = Buffer.from(String(data || "").replace(/^data:[^,]*,/, ""), "base64");
  if (!buf.length) throw bad("The music file is empty.");
  if (buf.length > MAX_MUSIC) throw bad("Music: 8 MB at most.");
  const ext = audioKind(name, buf);
  if (!ext) throw bad("Music: MP3, M4A, AAC, WAV or OGG files only.");
  if (r.desk?.music?.key) await deletePrivateFile(r.desk.music.key).catch(() => {});
  const key = await putPrivateFile(`music/${r.id}/audio.${ext}`, buf, AUDIO[ext]);
  const music = { key, name: String(name).replace(/[^\w.\- ()]+/g, "_").slice(0, 80), by, rights: true, at: new Date().toISOString(), size: buf.length };
  await q(`UPDATE customer_requests SET desk = jsonb_set(desk, '{music}', $2::jsonb) WHERE id = $1`, [r.id, JSON.stringify(music)]);
  return { name: music.name, by, at: music.at };
}

// ---------- the queue ----------
export async function enqueue(id, { data, name, anim = {}, gif, still, preview } = {}, by = "admin") {
  await schema();
  const r = await getRequest(Number(id));
  if (!r) throw bad("Not found", 404);
  const { limits } = await import("./animation.mjs");
  const lim = await limits();
  const [{ n }] = await q(`SELECT count(*)::int AS n FROM video_jobs WHERE status IN ('queued','running')`);
  if (n >= lim.queue_max) throw bad(`The video queue is full (${lim.queue_max} waiting). Try again in a few minutes.`, 429);
  const buf = Buffer.from(String(data || "").replace(/^data:[^,]*,/, ""), "base64");
  if (!buf.length) throw bad("The recording is empty.");
  if (buf.length > MAX_IN) throw bad("The recording is too big (12 MB at most). Make it shorter.");
  const kind = videoKind(buf);
  if (!kind) throw bad("That isn't a video recording.");
  const key = await putPrivateFile(`video-in/${r.id}/recording.${kind}`, buf, kind === "webm" ? "video/webm" : "video/mp4");
  // 🖼 The still picture (the finished design at full size) goes with the video.
  let stillKey = null;
  const sm = String(still || "").match(/^data:image\/(jpeg|png);base64,([A-Za-z0-9+/=]+)$/);
  if (sm && !preview) { const sb = Buffer.from(sm[2], "base64"); if (sb.length > 6 * 1024 * 1024) throw bad("The still picture is too big."); stillKey = await putPrivateFile(`video-in/${r.id}/still.${sm[1] === "png" ? "png" : "jpg"}`, sb, `image/${sm[1]}`); }
  // 👀 A preview: 4 s at most, small, no GIF or still; it goes to the designs for approval (never to the final files).
  // steps: made on the studio's Animation step: it's sent from the Send page after both checks, never auto-delivered.
  const settings = { preview: Boolean(preview), steps: anim.steps === true, rule_based: anim.ai !== true, still_key: stillKey, max_mb: preview ? 2 : lim.max_mb, length: preview ? Math.min(4, Math.max(2, Number(anim.length) || 4)) : Math.min(lim.max_len, Math.max(3, Number(anim.length) || 10)), gif: preview || anim.variant === "status" ? false : gif === undefined ? lim.gif : Boolean(gif) && lim.gif, gif_width: lim.gif_width,
    style: String(anim.style || "").slice(0, 40), format: String(anim.format || "design").slice(0, 10), variant: anim.variant === "status" ? "status" : "",
    speed: Number(anim.speed) || 1, first: anim.first === "text" ? "text" : "picture", gap: Number(anim.gap) || 0, sound: r.desk?.sound?.pack || "", beat: r.desk?.sound?.beat || "" };
  const base = String(name || `${r.business || r.name || "design"}-${settings.style || "video"}`).replace(/\.[a-z0-9]+$/i, "").replace(/[^\w-]+/g, "-").replace(/-+/g, "-").toLowerCase().slice(0, 60) || "video";
  const [job] = await q(`INSERT INTO video_jobs (request_id, input_key, music_key, settings, name, created_by) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
    [r.id, key, r.desk?.music?.key || null, JSON.stringify(settings), base, String(by).slice(0, 60)]);
  kick();
  return jobView(job.id);
}
export async function jobView(id) {
  await schema();
  const [j] = await q(`SELECT id, request_id, status, attempts, progress, outputs, error, name, created_at, started_at, finished_at, ms, settings FROM video_jobs WHERE id = $1`, [Number(id)]);
  if (!j) return null;
  const [{ ahead }] = await q(`SELECT count(*)::int AS ahead FROM video_jobs WHERE status IN ('queued','running') AND id < $1`, [j.id]);
  return { ...j, ahead: j.status === "queued" ? ahead : 0 };
}
export async function jobsFor(requestId) { await schema(); return q(`SELECT id, status, attempts, progress, outputs, error, name, created_at, finished_at, ms FROM video_jobs WHERE request_id = $1 ORDER BY id DESC LIMIT 20`, [Number(requestId)]); }
export async function queueInfo() { await schema(); const [x] = await q(`SELECT count(*) FILTER (WHERE status='queued')::int AS queued, count(*) FILTER (WHERE status='running')::int AS running, count(*) FILTER (WHERE status='failed' AND finished_at > now() - interval '1 day')::int AS failed_today FROM video_jobs`); return x; }
export async function retry(id) { await schema(); await q(`UPDATE video_jobs SET status = 'queued', attempts = 0, error = NULL, progress = 0 WHERE id = $1 AND status = 'failed' AND input_key IS NOT NULL`, [Number(id)]); kick(); return jobView(id); }

/** Starts working through the queue if it isn't already (one job at a time). */
export function kick(opts = {}) {
  if (running) return current;
  running = true;
  current = (async () => {
    try {
      await schema();
      // A job left "running" by a restart goes back in the queue.
      await q(`UPDATE video_jobs SET status = 'queued' WHERE status = 'running' AND started_at < now() - interval '10 minutes'`);
      for (let guard = 0; guard < 200; guard++) {
        const [j] = await q(`UPDATE video_jobs SET status = 'running', started_at = now(), attempts = attempts + 1, progress = 0
          WHERE id = (SELECT id FROM video_jobs WHERE status = 'queued' ORDER BY id LIMIT 1) RETURNING *`);
        if (!j) break;
        await runJob(j, opts);
      }
    } catch (e) { console.error("video queue failed", e); }
    finally { running = false; }
  })();
  return current;
}
export const idle = () => current || Promise.resolve();

function ff(bin, args, { timeoutMs, onTime }) {
  return new Promise((resolve, reject) => {
    // Lowest CPU priority so payments and the other apps always come first.
    const p = process.platform === "linux" ? spawn("nice", ["-n", "19", bin, ...args], { stdio: ["ignore", "ignore", "pipe"] }) : spawn(bin, args, { stdio: ["ignore", "ignore", "pipe"] });
    let err = "", killed = false;
    const timer = setTimeout(() => { killed = true; p.kill("SIGKILL"); }, timeoutMs);
    p.stderr.on("data", (d) => { const s = d.toString(); err = (err + s).slice(-3000); const m = s.match(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/); if (m && onTime) onTime(Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3])); });
    p.on("error", (e) => { clearTimeout(timer); reject(e); });
    p.on("close", (code) => { clearTimeout(timer); if (killed) reject(Object.assign(new Error("took too long"), { timeout: true })); else if (code === 0) resolve(); else reject(new Error((err.split("\n").filter(Boolean).slice(-2).join(" ") || `ffmpeg exit ${code}`).slice(0, 300))); });
  });
}

async function runJob(j, { jobSecondsOverride } = {}) {
  const { limits } = await import("./animation.mjs");
  const lim = await limits();
  const t0 = Date.now(), timeoutMs = globalThis.__VIDEO_TIMEOUT_MS__ || (jobSecondsOverride || lim.job_seconds) * 1000, st = j.settings || {};
  const dir = await mkdtemp(join(tmpdir(), "sgl-video-"));
  let lastPct = -1;
  const setPct = async (p) => { p = Math.max(0, Math.min(99, Math.round(p))); if (p >= lastPct + 5) { lastPct = p; await q(`UPDATE video_jobs SET progress = $2 WHERE id = $1`, [j.id, p]).catch(() => {}); } };
  try {
    const bin = await ffmpegPath();
    if (!bin) throw new Error("ffmpeg isn't installed (npm install)");
    const input = await getPrivateFile(j.input_key);
    if (!input) throw Object.assign(new Error("The recording is missing"), { final: true });
    const inPath = join(dir, "in" + (videoKind(Buffer.from(input.data)) === "mp4" ? ".mp4" : ".webm"));
    await writeFile(inPath, Buffer.from(input.data));
    let musicPath = null;
    if (j.music_key) { const m = await getPrivateFile(j.music_key); if (m) { musicPath = join(dir, "music"); await writeFile(musicPath, Buffer.from(m.data)); } }
    const len = Number(st.length) || 10, mp4 = join(dir, "out.mp4");
    // 🔊 Sound effects timed to the animation (with music, they're mixed on top).
    let fxPath = null;
    // 🥁 The beat plays under the effects; their own music (if added) replaces the beat.
    const beat = musicPath ? "" : st.beat || "";
    if (st.sound || beat) { const { wav, fullTrack } = await import("./sounds.mjs"); fxPath = join(dir, "fx.wav"); await writeFile(fxPath, wav(fullTrack({ pack: st.sound, beat }, st))); }
    const gifShare = st.gif ? 0.35 : 0;
    const fade = `afade=t=out:st=${Math.max(0, len - 1.5)}:d=1.5`;
    const audio = musicPath && fxPath ? ["-filter_complex", `[1:a]volume=0.7,${fade}[m];[2:a]volume=1[f];[m][f]amix=inputs=2:duration=longest:normalize=0[a]`, "-map", "[a]"]
      : musicPath ? ["-map", "1:a:0", "-af", fade] : fxPath ? ["-map", "1:a:0"] : null;
    // MP4 that WhatsApp, TikTok and Instagram play: H.264, yuv420p, even size, 30 fps, fast start; music faded out at the end.
    const args = ["-hide_banner", "-y", "-i", inPath, ...(musicPath ? ["-i", musicPath] : []), ...(fxPath ? ["-i", fxPath] : []), "-t", String(len), "-map", "0:v:0", ...(audio ? [...audio, "-c:a", "aac", "-b:a", "128k"] : ["-an"]),
      "-vf", st.preview ? "scale='trunc(min(iw,480*iw/min(iw,ih))/2)*2':-2,fps=30,format=yuv420p" : "scale=trunc(iw/2)*2:trunc(ih/2)*2,fps=30,format=yuv420p", "-c:v", "libx264", "-preset", "veryfast", "-crf", "24", "-maxrate", "3500k", "-bufsize", "7000k", "-threads", "1", "-movflags", "+faststart", mp4];
    await ff(bin, args, { timeoutMs: timeoutMs - (Date.now() - t0), onTime: (s) => setPct((s / len) * 100 * (1 - gifShare)) });
    const outputs = [];
    const { addFile, removeWhere } = await import("./desk-links.mjs");
    // A new video replaces the last one (and its still and GIF), so final files don't pile up with every try.
    { const { getRequest: gr } = await import("./store.mjs"); const rr = await gr(j.request_id), next = (rr?.desk?.design_round || 0) + 1;
      if (st.preview) await removeWhere(j.request_id, "design", (f) => f.from === "video" && (f.version || 1) === next, "Video export");
      // The status video (9:16) and the main video each replace only their own older version.
      else await removeWhere(j.request_id, "final", (f) => f.from === "video" && (f.variant || "") === (st.variant || ""), "Video export"); }
    const mp4Buf = await readFile(mp4);
    const addOut = async (fname, buf, kind) => { const e = await addFile(j.request_id, st.preview ? "design" : "final", { name: st.preview && !/-preview\./.test(fname) ? fname.replace(/\.(\w+)$/, "-preview.$1") : fname, data: buf, variant: st.variant || "" }, "Video export"); outputs.push({ name: e.name, url: e.url, size: e.size, kind }); };
    // 📦 About 10 MB at most (Settings): too big → made again at the bitrate that fits, sound kept.
    let outBuf = mp4Buf;
    const cap = (Number(st.max_mb) || 10) * 1024 * 1024;
    if (outBuf.length > cap) {
      const kbps = Math.max(300, Math.floor((cap * 8 * 0.9) / len / 1000) - (audio ? 128 : 0)), small = join(dir, "small.mp4");
      await ff(bin, ["-hide_banner", "-y", "-i", mp4, "-map", "0", "-c:a", "copy", "-c:v", "libx264", "-preset", "veryfast", "-b:v", `${kbps}k`, "-maxrate", `${kbps}k`, "-bufsize", `${kbps * 2}k`, "-threads", "1", "-movflags", "+faststart", small],
        { timeoutMs: Math.max(5000, timeoutMs - (Date.now() - t0)) });
      outBuf = await readFile(small);
    }
    await addOut(`${j.name}.mp4`, outBuf, "mp4");
    if (st.still_key) { const sf = await getPrivateFile(st.still_key); if (sf) await addOut(`${j.name}.${/png$/.test(st.still_key) ? "png" : "jpg"}`, Buffer.from(sf.data), "image"); }
    if (st.gif) {
      const gif = join(dir, "out.gif"), w = Number(st.gif_width) || 480;
      // The GIF starts on the finished design (the end moved to the front), so a phone's thumbnail and the first
      // frame show the whole flyer, not an empty background; it still loops the full animation.
      const T = Math.max(0, len - 2.5).toFixed(2);
      await ff(bin, ["-hide_banner", "-y", "-t", String(len), "-i", mp4, "-filter_complex", `[0:v]split[s1][s2];[s1]trim=start=${T},setpts=PTS-STARTPTS[a];[s2]trim=end=${T},setpts=PTS-STARTPTS[b];[a][b]concat=n=2:v=1:a=0,fps=10,scale=${w}:-2:flags=lanczos,split[x][y];[x]palettegen=max_colors=128[p];[y][p]paletteuse=dither=bayer`, "-threads", "1", gif],
        { timeoutMs: Math.max(5000, timeoutMs - (Date.now() - t0)), onTime: (s) => setPct(65 + (s / len) * 34) });
      const g = await readFile(gif);
      if (g.length <= 10 * 1024 * 1024) await addOut(`${j.name}.gif`, g, "gif");
      else outputs.push({ name: `${j.name}.gif`, skipped: "over 10 MB: make the video shorter or the GIF smaller in Settings" });
    }
    await q(`UPDATE video_jobs SET status = 'done', progress = 100, outputs = $2, finished_at = now(), ms = $3, error = NULL, input_key = NULL WHERE id = $1`, [j.id, JSON.stringify(outputs), Date.now() - t0]);
    await deletePrivateFile(j.input_key).catch(() => {});
    if (st.still_key) await deletePrivateFile(st.still_key).catch(() => {});
    const { addHistory } = await import("./desk.mjs");
    await addHistory(j.request_id, { what: "file", by: "Video export", text: st.preview ? `Preview ready: ${outputs.map((o) => o.name).join(", ")} (in designs for approval)` : `Video ready: ${outputs.filter((o) => o.url).map((o) => o.name).join(", ")} (in final files)` }).catch(() => {});
    // 🚚 Auto-deliver (Settings, off by default): only a full rule-based video, only after they approved and paid.
    if (!st.preview && !st.steps && st.rule_based && lim.auto_deliver) {
      try {
        const r = await getRequest(j.request_id), D = await import("./desk.mjs"), L = await import("./desk-links.mjs");
        if (r?.desk?.approval?.answer === "approved" && !D.unpaid(r)) { await L.sendDelivery(j.request_id, "Auto-deliver"); await q(`UPDATE video_jobs SET settings = settings || '{"delivered":true}'::jsonb WHERE id = $1`, [j.id]); }
      } catch (e) { console.error("auto-deliver failed", e.message); }
    }
  } catch (e) {
    const last = e.final || j.attempts > lim.retries;
    console.error("video job failed", j.id, e.message);
    await q(`UPDATE video_jobs SET status = $2, error = $3, finished_at = CASE WHEN $2 = 'failed' THEN now() ELSE NULL END WHERE id = $1`,
      [j.id, last ? "failed" : "queued", (e.timeout ? `Took longer than ${Math.round(timeoutMs / 1000)} s` : e.message).slice(0, 300)]);
    if (last) { const { recordFailure } = await import("./alerts.mjs"); await recordFailure("video", `Video export failed for order #${j.request_id}: ${e.timeout ? "took too long" : e.message}`).catch(() => {}); }
  } finally { await rm(dir, { recursive: true, force: true }).catch(() => {}); }
}

/** Daily: videos made here are removed from orders whose download link has expired (they're big). */
export async function cleanupExpired(now = new Date()) {
  const rows = await q(`SELECT id, desk FROM customer_requests WHERE desk ? 'delivery' AND (desk->'delivery'->>'expires') IS NOT NULL AND (desk->'delivery'->>'expires')::timestamptz < $1`, [now]).catch(() => []);
  let n = 0;
  for (const r of rows) {
    const list = r.desk?.files?.final || [];
    const keep = list.filter((f) => !(/\.(mp4|gif)$/i.test(f.name) && (r.desk?.history || []).some((h) => h.by === "Video export" && String(h.text).includes(f.name))));
    if (keep.length === list.length) continue;
    n += list.length - keep.length;
    const { deleteFileByUrl } = await import("./platform.mjs");
    for (const f of list) if (!keep.includes(f)) await deleteFileByUrl(f.url).catch(() => {});
    await q(`UPDATE customer_requests SET desk = jsonb_set(desk, '{files,final}', $2::jsonb) WHERE id = $1`, [r.id, JSON.stringify(keep)]);
  }
  return n;
}

// 🗄️ Lets a restore create these tables before putting rows back.
export const ensureTables = () => schema();
