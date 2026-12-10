// 🧹 Phase 16 (j): previews deleted after 7 days, temporary files straight away, old customer videos only listed
// (deleted when you approve), and the animation numbers in Server health.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, utimes, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startHarness } from "./harness.mjs";
import * as HL from "../api/_lib/health.mjs";
let h;
before(async () => { h = await startHarness(); });
after(async () => { await h.close(); });
const ago = (d) => new Date(Date.now() - d * 86400000).toISOString();

test("retention: old previews go automatically; old customer videos are listed and deleted only when approved; leftovers swept", async () => {
  const id = (await h.action({ action: "create", name: "Ada", contact: "08000000000", interest: "Flyer design" })).json.id;
  const f = (name, d, size = 1000) => ({ name, url: `https://www.sirraddo.com.ng/files/orders/${id}/x/${name}`, type: "video/mp4", size, at: ago(d) });
  const desk = { files: { design: [f("ada-preview.mp4", 10), f("ada2-preview.mp4", 2), { ...f("flyer.png", 30), type: "image/png" }], final: [f("old.mp4", 120, 5e6), f("new.mp4", 5)] } };
  await h.sql(`UPDATE customer_requests SET desk = $2 WHERE id = $1`, [id, JSON.stringify(desk)]);
  // Health numbers
  const hl = (await h.action({ action: "server_health" })).json;
  assert.equal(hl.animation.previews, 2); assert.equal(hl.animation.videos, 2); assert.equal(hl.settings.previewDays, 7); assert.equal(hl.settings.videoDays, 90);
  assert.ok("renderAvgMs" in hl.animation && "aiMotionReview" in hl.animation);
  // Previews after 7 days: automatic (the daily run)
  assert.equal(await HL.expirePreviews(), 1);
  let row = await h.row(id);
  assert.deepEqual(row.desk.files.design.map((x) => x.name), ["ada2-preview.mp4", "flyer.png"]);
  assert.ok(row.desk.history.some((x) => /Preview video deleted after 7 days/.test(x.text)));
  // Old customer videos: listed, never deleted on their own
  await h.daily();
  const list = (await h.action({ action: "old_videos" })).json;
  assert.deepEqual(list.items.map((x) => x.name), ["old.mp4"]); assert.equal(list.days, 90);
  assert.equal((await h.row(id)).desk.files.final.length, 2, "the daily run doesn't touch customer videos");
  const del = (await h.action({ action: "old_videos_delete", items: [{ id, kind: "final", name: "old.mp4" }, { id, kind: "final", name: "new.mp4" }] })).json;
  assert.equal(del.deleted, 1, "only listed ones"); assert.equal(del.bytes, 5e6);
  row = await h.row(id); assert.deepEqual(row.desk.files.final.map((x) => x.name), ["new.mp4"]);
  // Leftovers: old temp folders of videos, recordings of finished jobs
  const old = await mkdtemp(join(tmpdir(), "sgl-video-")), fresh = await mkdtemp(join(tmpdir(), "sgl-video-"));
  await utimes(old, new Date(Date.now() - 7200000), new Date(Date.now() - 7200000));
  await h.sql(`CREATE TABLE IF NOT EXISTS video_jobs (id SERIAL PRIMARY KEY, request_id INTEGER, status TEXT NOT NULL DEFAULT 'queued', attempts INTEGER NOT NULL DEFAULT 0, progress INTEGER NOT NULL DEFAULT 0, input_key TEXT, music_key TEXT, settings JSONB NOT NULL DEFAULT '{}'::jsonb, outputs JSONB NOT NULL DEFAULT '[]'::jsonb, error TEXT, name TEXT, created_by TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), started_at TIMESTAMPTZ, finished_at TIMESTAMPTZ, ms INTEGER)`);
  await h.sql(`INSERT INTO video_jobs (request_id, status, input_key, music_key) VALUES ($1, 'done', 'video-in/x/recording.webm', 'music/keep.mp3'), ($1, 'failed', 'video-in/y/recording.webm', NULL)`, [id]);
  assert.ok(await HL.sweepTemp() >= 2);
  await assert.rejects(stat(old)); await stat(fresh);
  const jobs = await h.sql(`SELECT status, input_key, music_key FROM video_jobs WHERE request_id = $1 ORDER BY id`, [id]);
  assert.equal(jobs[0].input_key, null); assert.equal(jobs[0].music_key, "music/keep.mp3", "the order's music is kept");
  assert.equal(jobs[1].input_key, "video-in/y/recording.webm", "a just-failed job keeps its recording for Retry");
});
