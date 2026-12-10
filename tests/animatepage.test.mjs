// 🎬 The public "Animate your flyer" page: OFF by default (page not found), the owner's test link works, an order
// gets the full video into the final files (never sent before payment), and the share button is optional.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startHarness } from "./harness.mjs";
let h, V, video;
before(async () => {
  h = await startHarness(); V = await import("../api/_lib/videojobs.mjs");
  const FF = await V.ffmpegPath(), dir = mkdtempSync(join(tmpdir(), "ap-")), f = join(dir, "r.webm");
  execFileSync(FF, ["-y", "-f", "lavfi", "-i", "testsrc=size=360x640:rate=30:duration=2", "-c:v", "libvpx", "-b:v", "400k", f], { stdio: "ignore" });
  video = "data:video/webm;base64," + readFileSync(f).toString("base64");
});
after(async () => { await V.idle(); await h.close(); });
const J = { "content-type": "application/json" };
const FLYER = "data:image/jpeg;base64," + Buffer.from("ffd8ffe000104a464946", "hex").toString("base64");

test("off by default: /animate is 'not found', orders refused; the owner's test link opens it", async () => {
  const s = (await h.action({ action: "animate_page_settings" })).json.settings;
  assert.equal(s.on, false); assert.equal(s.share_on, false); assert.match(s.try_key, /^[a-f0-9]{24}$/);
  assert.equal((await h.call("GET", "/animate")).status, 404);
  assert.equal((await h.call("POST", "/api/order", { action: "animate_order", name: "Ada", contact: "08000000000", flyer: FLYER, video }, J)).status, 404);
  const pg = await h.call("GET", `/animate?try=${s.try_key}`);
  assert.equal(pg.status, 200); assert.match(pg.text, /Make your flyer/); assert.match(pg.text, /noindex/); assert.match(pg.text, /assets\/animate\.js/);
  assert.match((await h.action({ action: "animate_page_settings", settings: { on: true } })).json.error, /price/);
});

test("an order: details checked, priced, approved from the preview, full video to the final files, pay link; AI needs permission", async () => {
  const s = (await h.action({ action: "animate_page_settings", settings: { price: 3000, ai_on: false } })).json.settings;
  const base = { action: "animate_order", t: s.try_key, name: "Ada Obi", contact: "08000000000", occasion: "Birthday", format: "story", look: "🎂 Birthday", plan: "Length 8 s", length: 6, flyer: FLYER, video };
  assert.match((await h.call("POST", "/api/order", { ...base, contact: "080" }, J)).json.error, /WhatsApp/);
  assert.match((await h.call("POST", "/api/order", { ...base, video: "data:video/webm;base64," + Buffer.from("x".repeat(2000)).toString("base64") }, J)).json.error, /didn't come through/);
  const r = await h.call("POST", "/api/order", base, J);
  assert.equal(r.status, 200, r.text); assert.equal(r.json.price, 3000); assert.match(r.json.pay, /^\/pay\?t=/);
  await V.idle();
  const row = await h.row(r.json.id);
  assert.equal(row.interest, "Animated flyer"); assert.equal(row.quote_amount, 3000); assert.equal(row.desk.approval.answer, "approved");
  assert.match(row.details, /Occasion: Birthday/); assert.match(row.details, /Their flyer: http/);
  assert.ok(row.desk.files.final.some((f) => /\.mp4$/.test(f.name)), "full video in the final files");
  assert.ok(!row.desk.delivery, "not sent: they haven't paid and you haven't sent it");
  // AI motion only when offered, and then only with permission.
  const plain = await h.call("POST", "/api/order", { ...base, kind: "ai" }, J); assert.match((await h.row(plain.json.id)).details, /Type: Standard/);
  await h.action({ action: "animate_page_settings", settings: { ai_on: true, ai_price: 6000 } });
  assert.match((await h.call("POST", "/api/order", { ...base, kind: "ai", consent: { customer: true, people: true, child: true } }, J)).json.error, /parent or guardian/);
  const ai = await h.call("POST", "/api/order", { ...base, kind: "ai", consent: { customer: true, people: true, child: false } }, J);
  assert.equal(ai.json.price, 6000); assert.match((await h.row(ai.json.id)).details, /AI permission: customer ✓/);
  await V.idle();
});

test("the download page's 'Share on WhatsApp' button only when switched on", async () => {
  const id = (await h.action({ action: "create", name: "Ada", contact: "08000000000", interest: "Animated flyer" })).json.id;
  await h.action({ action: "desk_file", id, kind: "final", name: "invite.mp4", data: Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypisom"), Buffer.alloc(200)]).toString("base64") });
  const d = await h.action({ action: "desk_deliver", id, override_unpaid: true, reason: "test" }); assert.equal(d.status, 200, d.text);
  const link = new URL(d.json.link), page = () => h.call("GET", link.pathname + link.search);
  assert.doesNotMatch((await page()).text, /Share the video on WhatsApp/);
  await h.action({ action: "animate_page_settings", settings: { share_on: true, share_text: "You're invited to Ada's party!" } });
  const t = (await page()).text; assert.match(t, /📲 Share the video on WhatsApp/); assert.match(t, /You're invited to Ada's party!/);
});
