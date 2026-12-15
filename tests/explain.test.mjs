// 🗣 The AIs explain each service in simple words fitted to the customer's business, and the admin assistant puts
// ready-to-send messages in [SEND] blocks written in WhatsApp's own formatting.
import { test } from "node:test";
import assert from "node:assert/strict";
import { explainGuide, ANGLES } from "../api/_lib/explain.mjs";
import { SYSTEM_PROMPT } from "../api/_lib/knowledge.mjs";

test("service explanations by business: in the website chat (plain) and the admin assistant (with [SEND] rules)", async () => {
  const plain = explainGuide({ plain: true });
  assert.doesNotMatch(plain, /\*/, "the website chat is plain text only");
  for (const k of ["fashion designer", "baker", "restaurant", "shop / store", "salon", "church", "school", "real estate"]) assert.ok(plain.includes(k), k);
  assert.match(plain, /Never reuse another trade's example/);
  assert.ok(SYSTEM_PROMPT.includes("EXPLAINING OUR SERVICES"));
  const find = (t) => ANGLES.find((a) => a.k.test(t))?.who;
  assert.match(find("I sell cakes and small chops"), /baker/); assert.match(find("Bola Fashion House"), /fashion/); assert.match(find("Grace Supermarket"), /store/);
  const { startHarness } = await import("./harness.mjs"); const h = await startHarness();
  try {
    const { assistantSystem } = await import("../api/_lib/assistant.mjs");
    const s = await assistantSystem(null, { role: "owner" });
    assert.match(s, /\[SEND\]/); assert.match(s, /single asterisks/); assert.match(s, /EXPLAINING OUR SERVICES/);
  } finally { await h.close(); }
});
