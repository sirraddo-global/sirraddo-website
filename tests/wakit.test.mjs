// 💬 WhatsApp Business setup kit: the parts are kept per order and cleaned to WhatsApp's limits; Build permission;
// the chat keeps the business NAME (never the person's name) so tools don't put the person's name on designs.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startHarness } from "./harness.mjs";
import { cleanKit, WA_LIMITS } from "../api/_lib/wakit.mjs";
import { permFor } from "../api/_lib/staff.mjs";
import { SAVE_TOOL } from "../api/_lib/knowledge.mjs";

let h;
before(async () => { h = await startHarness(); });
after(async () => { await h.close(); });

test("the kit is kept to WhatsApp's limits", () => {
  const k = cleanKit({ profile: { name: "Kassy Treats", about: "a".repeat(300), category: "Food and grocery" }, quick: [{ shortcut: "/Price List", message: "Our prices" }, { shortcut: "x" }], labels: ["Paid", "", "x".repeat(40)], evil: 1, done: { profile: true, "<b>": true } });
  assert.equal(k.profile.about.length, WA_LIMITS.about);
  assert.equal(k.quick.length, 1); assert.equal(k.quick[0].shortcut, "pricelist");
  assert.equal(k.labels[1].length, WA_LIMITS.label);
  assert.deepEqual(k.done, { profile: true }); assert.ok(!("evil" in k));
});

test("kit actions need Build; the chat tool knows the quick services and asks for the business NAME", () => {
  for (const a of ["wa_kit", "wa_kit_get", "wa_kit_save"]) assert.equal(permFor(a), "build");
  assert.ok(SAVE_TOOL.input_schema.properties.interest.enum.includes("WhatsApp Business setup"));
  assert.match(SAVE_TOOL.input_schema.properties.business.description, /Never the person's own name/);
});

test("kit saved and read back per order", async () => {
  const id = (await h.action({ action: "create", name: "Ridwan Adeyemo", contact: "09011653172", business: "SIRRADDO GLOBAL LIMITED", interest: "WhatsApp Business setup" })).json.id;
  assert.equal((await h.action({ action: "wa_kit_get", id })).json.kit, null);
  const s = (await h.action({ action: "wa_kit_save", id, kit: { profile: { name: "SIRRADDO GLOBAL LIMITED" }, greeting: "Welcome" } })).json;
  assert.equal(s.ok, true);
  const g = (await h.action({ action: "wa_kit_get", id })).json;
  assert.equal(g.kit.profile.name, "SIRRADDO GLOBAL LIMITED"); assert.equal(g.kit.greeting, "Welcome"); assert.ok(g.categories.includes("Professional services"));
});
