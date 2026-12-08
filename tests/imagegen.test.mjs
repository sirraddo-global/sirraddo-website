// 🧑🏾 AI pictures for the design editor: Nano Banana on the Gemini key, no words, blank boards, no lookalikes,
// a record of every AI picture, a daily limit, edits that keep the person.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startHarness } from "./harness.mjs";
import { permFor } from "../api/_lib/staff.mjs";
import { buildPrompt, checkDescription } from "../api/_lib/imagegen.mjs";

let h;
before(async () => { h = await startHarness(); });
after(async () => { await h.close(); delete process.env.AI_PICTURE_DAILY_LIMIT; });

const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
function fake(handler) {
  const prev = globalThis.fetch, calls = [];
  globalThis.fetch = async (u, o) => {
    if (String(u).includes(":generateContent") && String(o?.body || "").includes('"IMAGE"')) { const b = JSON.parse(o.body); calls.push({ url: String(u), body: b }); return handler(String(u), b, calls.length); }
    return prev(u, o);
  };
  return { calls, restore: () => { globalThis.fetch = prev; } };
}
const okImage = () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ inlineData: { mimeType: "image/png", data: PNG } }] }, finishReason: "STOP" }] }), { status: 200 });

test("the prompt forbids words, keeps boards blank, adds quick picks; lookalikes refused", () => {
  const p = buildPrompt("young woman at a school gate", { outfit: "NYSC khaki uniform and green cap", pose: "holding a blank board up to the camera", age: "made up" });
  assert.match(p, /NO text of any kind/);
  assert.match(p, /completely BLANK/);
  assert.match(p, /NYSC khaki uniform and green cap, holding a blank board/);
  assert.doesNotMatch(p, /made up/, "only our own quick picks are added");
  assert.ok(checkDescription("a man who looks like a famous footballer"));
  assert.ok(checkDescription("resembling the governor"));
  assert.equal(checkDescription("smiling Nigerian chef in a kitchen"), null);
});

test("makes 2-4 versions, stores and records them, uses the right model and shape", async () => {
  const f = fake((u, b, n) => (n === 1 && u.includes("nano-banana") ? new Response("not found", { status: 404 }) : okImage()));
  try {
    const r = await h.action({ action: "picture_generate", description: "Nigerian chef smiling in a kitchen", picks: { shot: "waist up" }, count: 9, aspect: "4:5" });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.pictures.length, 4, "at most 4");
    assert.equal(r.json.usage.used, 4);
    assert.equal(f.calls[0].body.generationConfig.imageConfig.aspectRatio, "4:5");
    assert.ok(f.calls.some((c) => c.url.includes("gemini-2.5-flash-image")), "falls back to the next model when one is missing");
    const list = await h.action({ action: "picture_list" });
    assert.equal(list.json.pictures.length, 4, "every AI picture is recorded");
    assert.ok(list.json.picks.outfit.length);

    // Change only the outfit: the picture goes back with the instruction to keep the person.
    const e = await h.action({ action: "picture_edit", picture_id: list.json.pictures[0].id, change: "outfit", text: "blue agbada", count: 2 });
    assert.equal(e.status, 200, e.text);
    assert.equal(e.json.pictures[0].kind, "outfit");
    const last = f.calls.at(-1).body.contents[0].parts;
    assert.ok(last[0].inline_data, "the picture itself is sent");
    assert.match(last[1].text, /Change ONLY the clothing\/outfit to blue agbada[\s\S]*same person/);
    assert.equal(e.json.usage.used, 6);
  } finally { f.restore(); }
});

test("refusals, no picture, billing off, and the daily limit", async () => {
  const look = await h.action({ action: "picture_generate", description: "someone who looks like a famous singer" });
  assert.equal(look.status, 400);
  assert.match(look.json.error, /real or famous/);

  let f = fake(() => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "no" }] }, finishReason: "IMAGE_SAFETY" }] }), { status: 200 }));
  try {
    const r = await h.action({ action: "picture_generate", description: "a market scene", count: 2 });
    assert.equal(r.status, 400); assert.match(r.json.error, /safety/);
  } finally { f.restore(); }
  const before = (await h.action({ action: "picture_list" })).json.usage.used;
  assert.equal(before, 6, "pictures that weren't made don't count");

  f = fake(() => new Response(JSON.stringify({ error: { status: "FAILED_PRECONDITION", message: "billing required" } }), { status: 400 }));
  try {
    const r = await h.action({ action: "picture_generate", description: "a market scene" });
    assert.match(r.json.error, /billing/);
  } finally { f.restore(); }

  process.env.AI_PICTURE_DAILY_LIMIT = "7";
  const over = await h.action({ action: "picture_generate", description: "a market scene", count: 2 });
  assert.equal(over.status, 400); assert.match(over.json.error, /Only 1/);
  for (const a of ["picture_list", "picture_generate", "picture_edit"]) assert.equal(permFor(a), "build");
});
