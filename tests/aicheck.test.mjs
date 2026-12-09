// 🤖 Check with AI (Phase 15e): problems with ready chat prompts; the checklist's must-fix items always stay; falls back
// to the checklist when there's no AI, the daily limit is used or the AI fails; "Make it more premium" prompt.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startHarness } from "./harness.mjs";
import { ruleIssues } from "../api/_lib/engine/aicheck.mjs";

let h;
before(async () => { h = await startHarness(); });
after(async () => { await h.close(); });
const IMG = "data:image/jpeg;base64," + Buffer.from("fake-jpeg-bytes").toString("base64");
const parts = [
  { i: 0, type: "rect", name: "Background", x: 0, y: 0, w: 1080, h: 1350, fill: "#FFFFFF", background: true },
  { i: 1, type: "text", name: "Headline", text: "Cake sale", x: 100, y: 120, w: 880, h: 150, size: 120, maxLine: 600, font: "Montserrat", weight: "800", color: "#111111", align: "center" },
  { i: 2, type: "text", name: "Phone", text: "0800 000 0000", x: 100, y: 1200, w: 880, h: 20, size: 14, maxLine: 120, font: "Inter", weight: "400", color: "#111111", align: "center" },
];
const body = (x = {}) => ({ action: "editor_ai_check", image: IMG, parts, background: "#FFFFFF", width: 1080, height: 1350, size: "post", brief: { words: "Cake sale\nCall 0800 000 0000" }, ...x });

test("AI check: each problem has a prompt for the chat; the checklist's must-fix items stay; usage is counted", async () => {
  globalThis.__AICHECK_CALLS__ = 0;
  const r = await h.action(body());
  assert.equal(r.status, 200, r.text);
  const j = r.json;
  assert.equal(j.source, "ai"); assert.equal(globalThis.__AICHECK_CALLS__, 1);
  assert.ok(j.issues.every((x) => x.prompt && x.problem), "every issue has a prompt");
  assert.ok(j.issues.some((x) => x.prompt === "Make the phone number bigger and bold."));
  assert.ok(!j.issues.some((x) => x.problem === "no prompt"), "issues without a prompt are dropped");
  assert.ok(j.issues.some((x) => x.source === "rules" && x.level === "fix"), "measured must-fix items stay in the list");
  assert.equal(j.issues[0].level, "fix", "must-fix first");
  assert.ok(j.score <= 6, "a must-fix keeps the score down");
  assert.match(globalThis.__LAST_AICHECK__, /CHECKLIST \(measured\)/); assert.match(globalThis.__LAST_AICHECK__, /Call 0800 000 0000/);
  assert.match(j.premium, /more premium/); assert.match(j.premium, /Keep every word, price, date and phone number/);
  assert.deepEqual(j.usage, { used: 1, limit: 40 });
});

test("falls back to the checklist: AI failing, the daily limit used, or no picture", async () => {
  globalThis.__AICHECK_FAIL__ = true;
  let j = (await h.action(body())).json;
  assert.equal(j.source, "rules"); assert.match(j.note, /couldn't check it/); assert.ok(j.issues.length && j.issues.every((x) => x.prompt));
  globalThis.__AICHECK_FAIL__ = false;
  j = (await h.action(body({ image: null }))).json; assert.equal(j.source, "rules"); assert.match(j.note, /No picture/);
  await h.action({ action: "engine_settings_save", settings: { aiCheckDaily: 0 } });
  globalThis.__AICHECK_CALLS__ = 0;
  j = (await h.action(body())).json; assert.equal(j.source, "rules"); assert.match(j.note, /limit \(0\) is used up/); assert.equal(globalThis.__AICHECK_CALLS__, 0);
  await h.action({ action: "engine_settings_save", settings: { aiCheckDaily: 40 } });
  assert.deepEqual(ruleIssues({ items: [{ label: "Readable size", severity: "should", status: "fail", problems: [{ i: 2, detail: "Too small", fix: "Make it bigger" }] }, { label: "x", status: "pass", problems: [] }] }),
    [{ level: "tip", where: "Readable size", problem: "Too small", prompt: "Make it bigger", i: 2, source: "rules" }]);
});
