// ✨ AI layout drafts: the AI's plan becomes an editable design (real text, shapes, photo spots), checked value by value.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startHarness } from "./harness.mjs";
import { permFor } from "../api/_lib/staff.mjs";
import { layoutToEditor, missingFacts } from "../api/_lib/layout-ai.mjs";

let h;
before(async () => { h = await startHarness(); });
after(async () => { await h.close(); });

const PLAN = { designs: [
  { name: "Big photo", background: { from: "#111111", to: "#3B2416", angle: 90 }, parts: [
    { type: "photo", x: 0, y: 0, w: 100, h: 55, slot: 1, shape: "rect" },
    { type: "logo", x: 40, y: 3, w: 20, h: 8 },
    { type: "rect", x: 6, y: 60, w: 88, h: 30, fill: "#E8B230", radius: 10 },
    { type: "badge", x: 82, y: 50, r: 11, fill: "#B91C1C", points: 14 },
    { type: "line", x1: 10, y1: 58, x2: 30, y2: 58, stroke: "#E8B230", width: 0.6 },
    { type: "text", text: "Christmas\\ncake sale", x: 8, y: 62, w: 84, size: 11, font: "Comic Sans", weight: 650, color: "red", align: "center", upper: true },
    { type: "text", text: "Call 0800 000 0000", x: 8, y: 85, w: 84, size: 99, font: "Montserrat", weight: 700, color: "#FFFFFF", align: "sideways", shadow: true },
    { type: "script", text: "<img src=x onerror=alert(1)>" },
  ] },
  { name: "No words", parts: [{ type: "rect", x: 0, y: 0, w: 10, h: 10 }] },
] };

test("an AI plan becomes the editor's own format, every value checked", () => {
  const d = layoutToEditor(PLAN.designs[0], 1080, 1350, ["https://www.sirraddo.com.ng/files/cake.jpg"], "https://www.sirraddo.com.ng/files/logo.png");
  const types = d.objects.map((o) => o.type);
  assert.deepEqual(types, ["Rect", "Rect", "Rect", "Rect", "Polygon", "Rect", "Textbox", "Textbox"], "gradient background, photo, logo, box, badge, line, 2 texts; unknown parts dropped");
  assert.equal(d.objects[0].fill.type, "linear");
  assert.equal(d.objects[1].slot.url, "https://www.sirraddo.com.ng/files/cake.jpg", "photo spot gets the order's photo");
  assert.equal(d.objects[2].slot.shape, "contain", "the logo is shown whole");
  const [head, call] = d.objects.filter((o) => o.type === "Textbox");
  assert.equal(head.text, "CHRISTMAS\nCAKE SALE", "line breaks and capitals");
  assert.equal(head.fontFamily, "Poppins", "unknown fonts fall back to one of ours");
  assert.equal(head.fill, "#111111", "only real colours");
  assert.equal(call.fontWeight, "800", "nearest weight we have for the font");
  assert.ok(call.fontSize <= 1080 * 0.22, "font size capped");
  assert.equal(call.textAlign, "left");
  assert.ok(call.shadow);
  assert.equal(head.left, 1080 * 0.08);
  assert.equal(head.top, 1350 * 0.62);
});

test("phone numbers and prices left off the draft are listed", () => {
  const designs = [{ objects: [{ type: "Textbox", text: "Call 0800 000 0000 · now ₦5,000" }] }];
  assert.deepEqual(missingFacts("Call 08000000000 or 08031234567. Cakes ₦5,000, chops ₦3,500", designs), ["08031234567", "₦3,500"]);
});

test("editor_ai: drafts from the order with its photos; limit and errors", async () => {
  const prev = globalThis.fetch; let body = null; let reply = JSON.stringify(PLAN);
  globalThis.fetch = async (u, o) => {
    if (String(u).includes("generativelanguage") && String(o?.body || "").includes("senior graphic designer")) {
      body = JSON.parse(o.body);
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: reply }] }, finishReason: "STOP" }] }), { status: 200 });
    }
    return prev(u, o);
  };
  try {
    const id = (await h.action({ action: "create", name: "Kemi", contact: "08000000000", interest: "Flyer design",
      details: "ORDER: Flyer design\nBusiness name: Kemi Cakes\n\nFiles (2):\n• cake.jpg: https://www.sirraddo.com.ng/files/briefs/1/cake.jpg\n• my logo.png: https://www.sirraddo.com.ng/files/briefs/1/logo.png" })).json.id;
    const r = await h.action({ action: "editor_ai", id, size: "post", brief: "Christmas cake sale, call 08000000000", count: 5, sample: "data:image/jpeg;base64,/9j/AAAA" });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.designs.length, 1, "a plan with no words is dropped");
    assert.equal(r.json.width, 1080);
    const spot = r.json.designs[0].data.objects.find((o) => o.name === "Photo spot");
    assert.match(spot.slot.url, /cake\.jpg$/, "the order's photo, not its logo");
    assert.match(r.json.designs[0].data.objects.find((o) => o.name === "Logo spot").slot.url, /logo\.png$/);
    assert.deepEqual(r.json.missing, [], "0800 000 0000 on the draft is the same number as 08000000000 in the brief");
    assert.match(JSON.stringify(body), /Plan 3 option/, "at most 3 options");
    assert.match(JSON.stringify(body), /customer has a LOGO/);
    assert.match(JSON.stringify(body), /SAMPLE/, "their sample picture is sent");

    assert.equal((await h.action({ action: "editor_ai", id, size: "huge", brief: "x y z w" })).status, 400);
    assert.equal((await h.action({ action: "editor_ai", id, size: "post", brief: "" })).status, 400);
    reply = "sorry, no";
    const bad = await h.action({ action: "editor_ai", size: "a4", brief: "Church crusade flyer" });
    assert.equal(bad.status, 400);
    assert.match(bad.json.error, /usable layout/);

    process.env.EDITOR_AI_DAILY_LIMIT = "2";
    const lim = await h.action({ action: "editor_ai", size: "a4", brief: "Church crusade flyer" });
    assert.equal(lim.status, 400);
    assert.match(lim.json.error, /limit/);
  } finally { globalThis.fetch = prev; delete process.env.EDITOR_AI_DAILY_LIMIT; }
  assert.equal(permFor("editor_ai"), "build");
});

test("words the AI put in a colour you can't read are given a readable one", async () => {
  const { contrast } = await import("../api/_lib/layout-ai.mjs");
  const d = layoutToEditor({ background: "#0B3D2E", parts: [
    { type: "rect", x: 10, y: 10, w: 80, h: 80, fill: "#E8B230" },
    { type: "text", text: "KASSY TREATS & MORE", x: 15, y: 14, w: 70, size: 3, font: "Montserrat", weight: 500, color: "#FFFFFF", align: "center" },
    { type: "text", text: "Merry Christmas", x: 15, y: 25, w: 70, size: 12, font: "Playfair Display", weight: 900, color: "#0B3D2E", align: "center" },
    { type: "rect", x: 25, y: 70, w: 50, h: 8, fill: "#FFFFFF", opacity: 0.15 },
    { type: "text", text: "Dec 15 to 25", x: 25, y: 71, w: 50, size: 4, font: "Poppins", weight: 500, color: "#FFFFFF", align: "center" },
    { type: "text", text: "On the green", x: 2, y: 95, w: 6, size: 2, font: "Poppins", color: "#FFFFFF" },
    { type: "photo", x: 0, y: 0, w: 5, h: 5 },
  ] }, 2480, 3508);
  const t = d.objects.filter((o) => o.type === "Textbox");
  const gold = [0xE8, 0xB2, 0x30];
  const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  assert.notEqual(t[0].fill, "#FFFFFF", "white on gold is changed");
  assert.ok(contrast(hex(t[0].fill), gold) >= 4.5);
  assert.equal(t[1].fill, "#0B3D2E", "already readable: kept");
  assert.ok(contrast(hex(t[2].fill), gold) >= 3.2, "a faint box behind it is mixed with the gold");
  assert.equal(t[3].fill, "#FFFFFF", "white on dark green stays");
});

test("the readability check looks where the letters are, not across the whole text box", () => {
  const d = layoutToEditor({ background: "#1A0A0A", parts: [
    { type: "rect", x: 6, y: 6, w: 88, h: 88, fill: "#E8B230" },
    { type: "circle", x: 50, y: 22, r: 14, fill: "#8B0A2A" },
    { type: "text", text: "MERRY\\nCHRISTMAS", x: 25, y: 18, w: 50, size: 4, font: "Montserrat", weight: 900, color: "#FFFFFF", align: "center" },
  ] }, 1080, 1350);
  assert.equal(d.objects.find((o) => o.type === "Textbox").fill, "#FFFFFF", "white on the red circle stays white");
});

test("a badge or box that blends into what's behind it gets a colour that stands out", async () => {
  const { contrast } = await import("../api/_lib/layout-ai.mjs");
  const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  const d = layoutToEditor({ background: "#8B0A0A", parts: [
    { type: "rect", x: 5, y: 5, w: 90, h: 90, fill: "#E8B230" },
    { type: "badge", x: 50, y: 45, r: 20, fill: "#D4A82A" },
    { type: "text", text: "10% OFF", x: 35, y: 42, w: 30, size: 6, font: "Montserrat", weight: 900, color: "#8B0A0A", align: "center" },
    { type: "rect", x: 10, y: 70, w: 80, h: 10, fill: "#FFFFFF" },
    { type: "circle", x: 20, y: 20, r: 5, fill: "#E9B331", stroke: "#8B0A0A", strokeWidth: 0.6 },
    { type: "rect", x: 10, y: 85, w: 30, h: 5, fill: "#FFFFFF", opacity: 0.2 },
  ] }, 1080, 1350);
  const [panel, badge, , box, ring, faint] = d.objects;
  assert.equal(panel.fill, "#E8B230", "a big panel is left alone");
  assert.notEqual(badge.fill, "#D4A82A");
  assert.ok(contrast(hex(badge.fill), hex("#E8B230")) >= 1.6, "the badge now stands out from the gold");
  assert.ok(contrast(hex(d.objects[2].fill), hex(badge.fill)) >= 3.2, "and its words are still readable on the new colour");
  assert.equal(box.fill, "#FFFFFF", "white on gold already stands out");
  assert.equal(ring.fill, "#E9B331", "a clear border is enough");
  assert.equal(faint.fill, "#FFFFFF", "see-through boxes are left alone");
});

test("shadows stay only under light words, and are tight so the letters stay sharp", () => {
  const d = layoutToEditor({ background: "#F7EFDC", parts: [
    { type: "text", text: "kassy treats & more", x: 10, y: 10, w: 80, size: 6, font: "Playfair Display", color: "#0B3D2E", shadow: true },
    { type: "rect", x: 0, y: 40, w: 100, h: 60, fill: "#0B3D2E" },
    { type: "text", text: "10% OFF", x: 10, y: 50, w: 80, size: 10, font: "Montserrat", weight: 900, color: "#FFFFFF", shadow: true },
  ] }, 1080, 1350);
  const [dark, light] = d.objects.filter((o) => o.type === "Textbox");
  assert.equal(dark.shadow, null, "no shadow under dark words");
  assert.ok(light.shadow && light.shadow.blur <= light.fontSize * 0.1, "a light word keeps a tight shadow");
});

test("a red shape on green is clearly another colour: kept", () => {
  const d = layoutToEditor({ background: "#14532D", parts: [{ type: "rect", x: 20, y: 50, w: 60, h: 18, fill: "#C8102E" }, { type: "circle", x: 50, y: 17, r: 9, fill: "#C8102E" }] }, 1080, 1350);
  assert.equal(d.objects[0].fill, "#C8102E");
  assert.equal(d.objects[1].fill, "#C8102E");
});
