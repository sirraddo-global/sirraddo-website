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

test("without Gemini billing, the AI backup key makes the pictures (OpenRouter, then OpenAI)", async () => {
  delete process.env.AI_PICTURE_DAILY_LIMIT;
  const { resetPictureServices } = await import("../api/_lib/imagegen.mjs");
  resetPictureServices();
  const prev = globalThis.fetch, seen = [];
  globalThis.fetch = async (u, o) => {
    u = String(u);
    if (u.includes(":generateContent") && String(o?.body || "").includes('"IMAGE"')) { seen.push("gemini"); return new Response(JSON.stringify({ error: { code: 429, message: "Quota exceeded, limit: 0 (free tier)" } }), { status: 429 }); }
    if (u.startsWith("https://openrouter.ai/api/v1/chat/completions")) { const b = JSON.parse(o.body); seen.push("openrouter:" + b.model + ":" + b.image_config.aspect_ratio + ":" + b.modalities.join("+") + ":" + b.messages[0].content.map((c) => c.type).join("+"));
      return new Response(JSON.stringify({ choices: [{ message: { content: "", images: [{ type: "image_url", image_url: { url: "data:image/png;base64," + PNG } }] } }] }), { status: 200 }); }
    if (u === "https://api.openai.com/v1/images/generations") { const b = JSON.parse(o.body); seen.push("openai:" + b.model + ":" + b.size); return new Response(JSON.stringify({ data: [{ b64_json: PNG }] }), { status: 200 }); }
    if (u === "https://api.openai.com/v1/images/edits") { seen.push("openai-edit:" + (o.body instanceof FormData && o.body.get("image") ? "file" : "none")); return new Response(JSON.stringify({ data: [{ b64_json: PNG }] }), { status: 200 }); }
    return prev(u, o);
  };
  try {
    const save = await h.action({ action: "ai_backup_save", service: "openrouter", key: "sk-or-v1-abcdefghijklmnopqrstuvwxyz", model: "openai/gpt-4.1-mini" });
    assert.equal(save.status, 200, save.text);
    const r = await h.action({ action: "picture_generate", description: "a busy Nigerian market", count: 2, aspect: "9:16" });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.pictures.length, 2);
    const g = seen.filter((x) => x === "gemini").length;
    assert.ok(g <= 2, "Gemini is tried once per version at most");
    assert.ok(seen.includes("openrouter:google/gemini-2.5-flash-image:9:16:image+text:text"));
    const e = await h.action({ action: "picture_edit", picture_id: r.json.pictures[0].id, change: "background", text: "plain gold studio", count: 1 });
    assert.equal(e.status, 200, e.text);
    assert.ok(seen.some((x) => x.endsWith(":image_url+text")), "an edit sends the picture too");
    assert.equal(seen.filter((x) => x === "gemini").length, g, "after Gemini says 'no billing' it is skipped for an hour");

    await h.action({ action: "ai_backup_save", service: "openai", key: "sk-proj-abcdefghijklmnopqrstuvwxyz", model: "gpt-4.1-mini" });
    const o2 = await h.action({ action: "picture_generate", description: "a smiling chef", count: 1, aspect: "3:4" });
    assert.equal(o2.status, 200, o2.text);
    assert.ok(seen.includes("openai:gpt-image-1-mini:1024x1536"));
    const oe = await h.action({ action: "picture_edit", picture_id: o2.json.pictures[0].id, change: "outfit", text: "chef's white jacket", count: 1 });
    assert.equal(oe.status, 200, oe.text);
    assert.ok(seen.includes("openai-edit:file"));
    assert.match((await h.action({ action: "picture_list" })).json.pictures[0].url, /./);
  } finally { globalThis.fetch = prev; await h.action({ action: "ai_backup_save", remove: true }); }
});
