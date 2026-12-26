// 🤖 AI motion (Phase 16i, OPTIONAL, OFF by default): a photo made to move by an AI video model (a person blinks and
// smiles, steam rises, fabric moves). Everything else stays our own rule-based animation.
//   - Off until the owner turns it on (Settings → Order desk → AI motion), with a daily limit and a cost estimate.
//   - Every request needs permission ticks: the customer agreed to their photo going to our AI provider; every person
//     in it agreed; if a child (under 18) is in it, a parent or guardian agreed. Kept with the job and the order.
//   - One at a time, in the background. If the AI fails, refuses or is too slow → "fallback": the studio keeps the
//     rule-based animation for that photo (nothing is lost, nothing is charged twice).
//   - Every result waits for the admin: Approve (goes into the order's designs, still behind approval and payment,
//     never auto-delivered) or Reject (deleted). Inputs are deleted when the job ends.
import { q, ensureSchema, getMeta, setMeta, getRequest } from "./store.mjs";
import { putPrivateFile, getPrivateFile, deletePrivateFile } from "./platform.mjs";

const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });
const DEF = { on: false, daily: 5, model: "gemini-omni-1.1-flash", resolution: "720p", usd_per_sec: 0.10, seconds: 8, timeout_s: 300 };
const clip = (v, n) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
let ready = false, running = false, current = null;
async function schema() {
  if (ready) return;
  await ensureSchema();
  await q(`CREATE TABLE IF NOT EXISTS ai_motion_jobs (id SERIAL PRIMARY KEY, request_id INTEGER, status TEXT NOT NULL DEFAULT 'queued', prompt TEXT, aspect TEXT,
    input_key TEXT, output_key TEXT, consent JSONB NOT NULL DEFAULT '{}'::jsonb, error TEXT, cost_usd NUMERIC, created_by TEXT, reviewed_by TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(), finished_at TIMESTAMPTZ, ms INTEGER)`);
  ready = true;
}

export async function settings() {
  let s = {}; try { s = JSON.parse((await getMeta(["ai_motion"])).ai_motion || "{}") || {}; } catch { s = {}; }
  const n = (v, lo, hi, d) => { const x = Number(v); return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d; };
  return { on: s.on === true, daily: n(s.daily, 0, 100, DEF.daily), model: /^[a-z0-9.\-]{3,60}$/.test(s.model || "") ? s.model : DEF.model, resolution: ["360p", "720p", "1080p"].includes(s.resolution) ? s.resolution : DEF.resolution,
    usd_per_sec: n(s.usd_per_sec, 0, 5, DEF.usd_per_sec), seconds: n(s.seconds, 3, 10, DEF.seconds), timeout_s: n(s.timeout_s, 60, 900, DEF.timeout_s) };
}
export async function saveSettings(x = {}) { const cur = await settings(); const next = { ...cur, ...x, on: x.on === undefined ? cur.on : x.on === true }; await setMeta("ai_motion", JSON.stringify(next)); return settings(); }
export async function usage() { await schema(); const s = await settings(); const [r] = await q(`SELECT count(*)::int AS n FROM ai_motion_jobs WHERE created_at > date_trunc('day', now()) AND status <> 'refused'`); return { used: r.n, limit: s.daily, on: s.on, estimate_usd: +(s.usd_per_sec * s.seconds).toFixed(2) }; }

/** Starts a job. consent: { customer, people, child: true|false, guardian }. */
export async function start(id, { image, prompt, aspect, consent = {} } = {}, by = "admin") {
  await schema();
  const s = await settings();
  if (!s.on) throw bad("AI motion is off. The owner can turn it on in Settings → Order desk → AI motion.");
  if (!process.env.GEMINI_API_KEY) throw bad("No Gemini key is set up (Settings → Keys & connections).");
  const r = await getRequest(Number(id)); if (!r) throw bad("Order not found", 404);
  if (consent.customer !== true) throw bad("Tick that the customer agreed to their photo being sent to our AI provider.");
  if (consent.people !== true) throw bad("Tick that every person in the photo agreed (or it's a product/food/place photo with no people).");
  if (consent.child !== true && consent.child !== false) throw bad("Say whether a child (under 18) is in the photo.");
  if (consent.child === true && consent.guardian !== true) throw bad("A child is in the photo: tick that a parent or guardian agreed.");
  const u = await usage(); if (u.used >= u.limit) throw bad(`Today's AI motion limit (${u.limit}) is used up. It resets tomorrow.`);
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(image || ""));
  if (!m) throw bad("Send the photo as JPEG or PNG."); const buf = Buffer.from(m[2], "base64"); if (buf.length > 6 * 1024 * 1024) throw bad("The photo is too big (6 MB at most).");
  const key = await putPrivateFile(`ai-motion-in/${r.id}-${Date.now()}.${m[1] === "image/png" ? "png" : "jpg"}`, buf, m[1]);
  const c = { customer: true, people: true, child: consent.child === true, guardian: consent.child === true ? true : null, by, at: new Date().toISOString() };
  const [j] = await q(`INSERT INTO ai_motion_jobs (request_id, prompt, aspect, input_key, consent, created_by, cost_usd) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
    [r.id, clip(prompt, 500) || "Gentle, natural movement only. Keep the people, faces and everything in the photo the same. Slow camera push-in.", aspect === "16:9" ? "16:9" : "9:16", key, JSON.stringify(c), by, s.usd_per_sec * s.seconds]);
  const { addHistory } = await import("./desk.mjs");
  await addHistory(r.id, { what: "note", by, text: `🤖 AI motion asked for a photo (permission ticked: customer, people${c.child ? ", parent/guardian for a child" : ""}).` }).catch(() => {});
  kick();
  return view(j.id);
}

export async function view(id) { await schema(); const [j] = await q(`SELECT id, request_id, status, prompt, aspect, consent, error, cost_usd, created_by, reviewed_by, created_at, finished_at, ms, output_key IS NOT NULL AS has_video FROM ai_motion_jobs WHERE id = $1`, [Number(id)]); return j || null; }
export async function list({ status, requestId } = {}) { await schema(); return q(`SELECT id, request_id, status, prompt, consent, error, cost_usd, created_at, finished_at FROM ai_motion_jobs WHERE ($1::text IS NULL OR status = $1) AND ($2::int IS NULL OR request_id = $2) ORDER BY id DESC LIMIT 50`, [status || null, requestId || null]); }
export async function video(id) { const [j] = await q(`SELECT output_key FROM ai_motion_jobs WHERE id = $1`, [Number(id)]); if (!j?.output_key) return null; const f = await getPrivateFile(j.output_key); return f ? Buffer.from(f.data) : null; }

/** The admin's decision. Approved → the clip goes into the order's designs (approval and payment as usual). */
export async function review(id, decision, by = "admin") {
  await schema();
  const [j] = await q(`SELECT * FROM ai_motion_jobs WHERE id = $1`, [Number(id)]); if (!j) throw bad("Not found", 404);
  if (j.status !== "review") throw bad("This one isn't waiting for review.");
  if (decision === "approve") {
    const buf = await video(j.id); if (!buf) throw bad("The video is missing.");
    const { addFile } = await import("./desk-links.mjs");
    await addFile(j.request_id, "design", { name: `ai-motion-${j.id}.mp4`, data: buf }, by);
    await q(`UPDATE ai_motion_jobs SET status = 'approved', reviewed_by = $2 WHERE id = $1`, [j.id, by]);
  } else {
    if (j.output_key) await deletePrivateFile(j.output_key).catch(() => {});
    await q(`UPDATE ai_motion_jobs SET status = 'rejected', reviewed_by = $2, output_key = NULL WHERE id = $1`, [j.id, by]);
  }
  const { addHistory } = await import("./desk.mjs");
  await addHistory(j.request_id, { what: "note", by, text: decision === "approve" ? "🤖 AI motion clip approved: added to designs (approval and payment as usual)." : "🤖 AI motion clip rejected and deleted." }).catch(() => {});
  return view(j.id);
}

export function kick() {
  if (running) return current;
  running = true;
  current = (async () => {
    try {
      await schema();
      await q(`UPDATE ai_motion_jobs SET status = 'queued' WHERE status = 'running' AND created_at < now() - interval '30 minutes'`);
      for (let g = 0; g < 50; g++) {
        const [j] = await q(`UPDATE ai_motion_jobs SET status = 'running' WHERE id = (SELECT id FROM ai_motion_jobs WHERE status = 'queued' ORDER BY id LIMIT 1) RETURNING *`);
        if (!j) break;
        await run(j);
      }
    } catch (e) { console.error("ai motion queue failed", e); }
    finally { running = false; }
  })();
  return current;
}
export const idle = () => current || Promise.resolve();

async function run(j) {
  const s = await settings(), t0 = Date.now(), done = async (status, extra = {}) => {
    await q(`UPDATE ai_motion_jobs SET status = $2, error = $3, output_key = $4, finished_at = now(), ms = $5 WHERE id = $1`, [j.id, status, extra.error || null, extra.key || null, Date.now() - t0]);
    if (j.input_key) await deletePrivateFile(j.input_key).catch(() => {});
  };
  try {
    const f = await getPrivateFile(j.input_key); if (!f) return done("fallback", { error: "The photo was missing." });
    const base = "https://generativelanguage.googleapis.com/v1beta", H = { "x-goog-api-key": process.env.GEMINI_API_KEY, "Content-Type": "application/json" };
    const r = await fetch(`${base}/interactions`, { method: "POST", headers: H, signal: AbortSignal.timeout(s.timeout_s * 1000),
      body: JSON.stringify({ model: s.model, input: [{ type: "image", data: Buffer.from(f.data).toString("base64"), mime_type: f.type || "image/jpeg" }, { type: "text", text: `${j.prompt} About ${s.seconds} seconds. Do not add text, logos or new people.` }],
        response_format: { type: "video", aspect_ratio: j.aspect || "9:16", resolution: s.resolution }, generation_config: { video_config: { task: "image_to_video" } } }) });
    if (!r.ok) { const t = await r.text().catch(() => ""); return done("fallback", { error: `The AI said no (${r.status}): ${clip(t, 200)}. Using the normal animation instead.` }); }
    const out = await r.json();
    let vid = null;
    for (const step of out.steps || []) for (const c of step.content || []) if (c?.type === "video") vid = c;
    let buf = null;
    if (vid?.data) buf = Buffer.from(vid.data, "base64");
    else if (vid?.uri) {
      const fid = String(vid.uri).split("/files/")[1]?.split(/[/?:]/)[0];
      for (let n = 0; fid && n < 60 && Date.now() - t0 < s.timeout_s * 1000; n++) {
        const st = await (await fetch(`${base}/files/${fid}`, { headers: H })).json().catch(() => ({}));
        if (st.state === "ACTIVE") { const d = await fetch(`${base}/files/${fid}:download?alt=media`, { headers: H }); if (d.ok) buf = Buffer.from(await d.arrayBuffer()); break; }
        if (st.state === "FAILED") break;
        await new Promise((ok) => setTimeout(ok, process.env.NODE_ENV === "test" ? 5 : 5000));
      }
    }
    if (!buf || buf.length < 100 || buf.subarray(4, 8).toString() !== "ftyp") return done("fallback", { error: "The AI didn't send a video back. Using the normal animation instead." });
    if (buf.length > 40 * 1024 * 1024) return done("fallback", { error: "The AI's video was too big. Using the normal animation instead." });
    const key = await putPrivateFile(`ai-motion-out/${j.id}.mp4`, buf, "video/mp4");
    return done("review", { key });
  } catch (e) { return done("fallback", { error: (/timeout|abort/i.test(String(e?.name || e?.message)) ? "The AI took too long" : "The AI failed") + ". Using the normal animation instead." }); }
}

// 🗄️ Lets a restore create these tables before putting rows back.
export const ensureTables = () => schema();
