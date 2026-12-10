// 🤖 Phase 16 (i): AI motion is optional and OFF by default; permission ticks (parent/guardian for children); daily
// limit; every result waits for the admin; failures fall back to the normal animation.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startHarness } from "./harness.mjs";
import * as AM from "../api/_lib/aimotion.mjs";
let h;
before(async () => { h = await startHarness(); });
after(async () => { await h.close(); });
const IMG = "data:image/jpeg;base64," + Buffer.from("fake-jpeg-bytes").toString("base64");
const ok = { customer: true, people: true, child: false };
async function order() { return (await h.call("POST", "/api/order", { name: "Ada Obi", contact: "08000000000", interest: "Flyer design", email: "ada@gmail.com" })).json.id ?? (await h.action({ action: "create", name: "Ada", contact: "08000000000", interest: "Flyer design" })).json.id; }
const start = (id, x = {}) => h.action({ action: "ai_motion_start", id, image: IMG, prompt: "She smiles and blinks", consent: ok, ...x });

test("off by default; needs the ticks (a child needs a parent/guardian); daily limit", async () => {
  const s = (await h.action({ action: "ai_motion_settings" })).json;
  assert.equal(s.settings.on, false); assert.equal(s.usage.estimate_usd, 0.8, "8 s at $0.10/s");
  const id = await order();
  assert.match((await start(id)).json.error, /off/);
  await h.action({ action: "ai_motion_settings", settings: { on: true, daily: 2 } });
  assert.match((await start(id, { consent: { people: true, child: false } })).json.error, /customer agreed/);
  assert.match((await start(id, { consent: { customer: true, child: false } })).json.error, /every person/);
  assert.match((await start(id, { consent: { customer: true, people: true } })).json.error, /child/);
  assert.match((await start(id, { consent: { customer: true, people: true, child: true } })).json.error, /parent or guardian/);
  globalThis.__AIMOTION_CALLS__ = 0;
  const a = await start(id, { consent: { customer: true, people: true, child: true, guardian: true } });
  assert.equal(a.status, 200, a.text); assert.equal(a.json.job.consent.guardian, true);
  await AM.idle();
  assert.equal(globalThis.__AIMOTION_CALLS__, 1); assert.equal(globalThis.__LAST_AIMOTION__.response_format.aspect_ratio, "9:16"); assert.match(globalThis.__LAST_AIMOTION__.input[1].text, /smiles and blinks/);
  await start(id); await AM.idle();
  assert.match((await start(id)).json.error, /limit \(2\)/);
  await h.action({ action: "ai_motion_settings", settings: { daily: 5 } });
});

test("every result waits for review: approve → into the order's designs; reject → deleted; failure → falls back", async () => {
  await h.action({ action: "ai_motion_settings", settings: { on: true, daily: 20 } });
  const id = await order();
  const j1 = (await start(id)).json.job; await AM.idle();
  let v = (await h.action({ action: "ai_motion_view", job: j1.id })).json.job;
  assert.equal(v.status, "review"); assert.equal(v.has_video, true);
  assert.equal(((await h.row(id)).desk?.files?.design || []).length, 0, "nothing used before review");
  const vid = (await h.action({ action: "ai_motion_video", job: j1.id })).json.video; assert.match(vid, /^data:video\/mp4;base64,/);
  v = (await h.action({ action: "ai_motion_review", job: j1.id, decision: "approve" })).json.job; assert.equal(v.status, "approved");
  assert.ok((await h.row(id)).desk.files.design.some((d) => d.name === `ai-motion-${j1.id}.mp4`));
  const j2 = (await start(id)).json.job; await AM.idle();
  v = (await h.action({ action: "ai_motion_review", job: j2.id, decision: "reject" })).json.job; assert.equal(v.status, "rejected"); assert.equal(v.has_video, false);
  globalThis.__AIMOTION_FAIL__ = true;
  try { const j3 = (await start(id)).json.job; await AM.idle(); v = (await h.action({ action: "ai_motion_view", job: j3.id })).json.job; assert.equal(v.status, "fallback"); assert.match(v.error, /normal animation/); }
  finally { globalThis.__AIMOTION_FAIL__ = false; }
  assert.equal((await h.action({ action: "ai_motion_review", job: j2.id, decision: "approve" })).status, 400, "only results waiting for review");
  const hist = (await h.row(id)).desk.history.map((x) => x.text).join("\n"); assert.match(hist, /permission ticked/); assert.match(hist, /approved/); assert.match(hist, /rejected and deleted/);
});
