// ⭐ Your templates (save a design to start new ones from, without the customer's details) and ⭐ Best from the whole
// library (every layout with the looks, all scored, only the best shown).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startHarness } from "./harness.mjs";
import { templateData, cleanDesignData } from "../api/_lib/editor.mjs";

let h;
before(async () => { h = await startHarness(); });
after(async () => { await h.close(); });

const design = { version: "6.9.1", objects: [
  { type: "Rect", name: "Background", left: 0, top: 0, width: 1080, height: 1350, fill: "#FFFFFF" },
  { type: "Textbox", name: "Phone", text: "Call 0803 111 2222 or ada@gmail.com", left: 100, top: 1200, width: 800, fontSize: 40 },
  { type: "Image", name: "Photo", src: "https://www.sirraddo.com.ng/files/orders/1/cake.jpg", left: 540, top: 500, originX: "center", originY: "center", width: 1000, height: 800, scaleX: 0.5, scaleY: 0.5 },
  { type: "Image", name: "Logo", src: "https://www.sirraddo.com.ng/files/orders/1/logo.png", left: 100, top: 100, width: 200, height: 200 },
  { type: "Image", name: "QR code", src: "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=", left: 800, top: 1100, width: 200, height: 200 },
] };

test("templates never carry the customer's details: photos, logo and QR become empty spots; phones and emails become samples", () => {
  const d = templateData(design);
  const by = Object.fromEntries(d.objects.map((o) => [o.name, o]));
  assert.equal(by.Phone.text, "Call 08000000000 or hello@example.com");
  assert.equal(by["Photo spot"].type, "Rect"); assert.equal(by["Photo spot"].slot.url, ""); assert.equal(by["Photo spot"].left, 290); assert.equal(by["Photo spot"].width, 500);
  assert.equal(by["Logo spot"].slot.url, ""); assert.equal(by["QR code"].slot.as, "QR code"); assert.equal(by["QR code"].slot.url, "");
  assert.doesNotMatch(JSON.stringify(d), /cake\.jpg|logo\.png|0803 111 2222|ada@gmail/);
  // Saving a design with a QR code (our own small SVG) is allowed; other pasted pictures still must be uploaded first.
  assert.doesNotThrow(() => cleanDesignData(design));
  assert.throws(() => cleanDesignData({ objects: [{ type: "Image", src: "data:image/png;base64,AAAA" }] }), /hasn't finished uploading/);
});

test("save, list by size, open and delete a template (Build permission)", async () => {
  const s = await h.action({ action: "editor_tpl_save", template: { title: "Kassy promo", size: "post", data: design, thumb: "data:image/jpeg;base64,AAAA" } });
  assert.equal(s.status, 200, s.text);
  assert.equal((await h.action({ action: "editor_tpl_list", size: "post" })).json.templates[0].title, "Kassy promo");
  assert.equal((await h.action({ action: "editor_tpl_list", size: "story" })).json.templates.length, 0);
  const g = await h.action({ action: "editor_tpl_get", template_id: s.json.template.id });
  assert.equal(g.json.template.data.objects.find((o) => o.name === "Phone").text, "Call 08000000000 or hello@example.com");
  await h.action({ action: "editor_tpl_delete", template_id: s.json.template.id });
  assert.equal((await h.action({ action: "editor_tpl_get", template_id: s.json.template.id })).status, 404);
  const { permFor } = await import("../api/_lib/staff.mjs");
  assert.equal(permFor("editor_tpl_save"), "build");
});

test("⭐ Best from the whole library: many more designs tried, only the best shown, best first", async () => {
  const brief = { business: "Kassy", what: "bakery", words: "Cake sale\n20% OFF\nCall 08000000000" };
  const normal = (await h.action({ action: "engine_pool", category: "post", size: "post", count: 6, brief })).json;
  const best = (await h.action({ action: "engine_pool", category: "post", size: "post", count: 6, whole: true, brief })).json;
  assert.equal(best.whole, true); assert.equal(best.candidates.length, 6);
  assert.ok(best.built > normal.built * 2, `${best.built} vs ${normal.built}`);
  const scores = best.candidates.map((c) => c.score);
  assert.deepEqual(scores, [...scores].sort((a, b) => b - a), "best first");
  assert.ok(Math.min(...scores) >= Math.min(...normal.candidates.map((c) => c.score)));
  assert.ok(new Set(best.candidates.map((c) => c.look)).size >= 2, "still more than one look");
});
