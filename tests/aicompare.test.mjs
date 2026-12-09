// 🤖 AI comparison for ⭐ Recommended (the AI picks the best 3 of a set's top designs) and 📤 auto-send of options
// to choose from (email, off by default).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ffmpeg from "ffmpeg-static";
import { startHarness } from "./harness.mjs";

let h;
before(async () => { h = await startHarness(); });
after(async () => { await h.close(); });
const IMG = "data:image/jpeg;base64," + Buffer.from("tiny-picture").toString("base64");
const brief = { business: "Kassy", what: "bakery", words: "Cake sale\nCall 08000000000" };

test("the AI picks 3 (no repeats, only real options), counted per day; off, the limit, or too few pictures → the score's picks stay", async () => {
  globalThis.__CMP_CALLS__ = 0;
  const r = await h.action({ action: "engine_ai_compare", images: [IMG, IMG, IMG, IMG], brief });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(r.json.best, [{ n: 3, why: "Bold and clear" }, { n: 1, why: "Warm colours" }, { n: 2, why: "Calm" }]);
  assert.deepEqual(r.json.usage, { used: 1, limit: 40 });
  assert.equal(globalThis.__LAST_CMP_PARTS__.filter((p) => p.inline_data || p.inlineData).length, 4, "the pictures go to the AI");
  assert.equal((await h.action({ action: "engine_ai_compare", images: [IMG], brief })).json.reason, "pictures");
  await h.action({ action: "engine_settings_save", settings: { aiCompare: 0 } });
  assert.equal((await h.action({ action: "engine_ai_compare", images: [IMG, IMG, IMG], brief })).json.reason, "off");
  await h.action({ action: "engine_settings_save", settings: { aiCompare: 1, aiCompareDaily: 1 } });
  assert.equal((await h.action({ action: "engine_ai_compare", images: [IMG, IMG, IMG], brief })).json.reason, "limit");
  await h.action({ action: "engine_settings_save", settings: { aiCompareDaily: 40 } });
  assert.equal(globalThis.__CMP_CALLS__, 1);
  const pool = await h.action({ action: "engine_pool", category: "post", size: "post", count: 6, brief });
  assert.equal(pool.json.settings.aiCompare, 1, "the editor knows to ask");
});

test("📤 auto-send: off by default; on → options to choose from are emailed to the customer with the link", async () => {
  const dir = mkdtempSync(join(tmpdir(), "as-")), jpg = () => { const f = join(dir, "a.jpg"); execFileSync(ffmpeg, ["-loglevel", "error", "-y", "-f", "lavfi", "-i", "testsrc=s=600x400", "-frames:v", "1", f]); return readFileSync(f).toString("base64"); };
  const order = async (n) => Number((await h.call("POST", "/api/order", { service: "Brand kit", words: "Kassy", name: "Ada Test", contact: "ada" + n + "@example.com" }, { "content-type": "application/json", "x-forwarded-for": "10.44.0." + n })).json.ref.replace(/\D/g, ""));
  const id1 = await order(1);
  await h.action({ action: "desk_file", id: id1, kind: "design", name: "logo-1.jpg", data: jpg(), part: "Logo", option: "Option 1" });
  let n0 = h.sent.length;
  const a1 = (await h.action({ action: "desk_approval", id: id1 })).json;
  assert.equal(a1.emailed, null); assert.ok(!h.sent.slice(n0).some((m) => /Pick your favourite/.test(m.subject)), "off by default");
  await h.action({ action: "engine_settings_save", settings: { autoSend: 1 } });
  const id2 = await order(2);
  await h.action({ action: "desk_file", id: id2, kind: "design", name: "logo-1.jpg", data: jpg(), part: "Logo", option: "Option 1" });
  n0 = h.sent.length;
  const a2 = (await h.action({ action: "desk_approval", id: id2 })).json;
  assert.equal(a2.emailed, "ada2@example.com");
  const mail = h.sent.slice(n0).find((m) => /Pick your favourite designs/.test(m.subject));
  assert.ok(mail); assert.ok(mail.html.includes(a2.link)); assert.match(mail.html, /Logo/);
  // A normal approval round (one design, no options) is never auto-sent.
  const id3 = await order(3);
  await h.action({ action: "desk_file", id: id3, kind: "design", name: "final.jpg", data: jpg() });
  assert.equal((await h.action({ action: "desk_approval", id: id3 })).json.emailed, null);
  await h.action({ action: "engine_settings_save", settings: { autoSend: 0 } });
});
