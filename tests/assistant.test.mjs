import { test } from "node:test";
import assert from "node:assert/strict";
test("the assistant has each switched-on service's order link for messages to businesses", async () => {
  const A = await import("../api/_lib/assistant.mjs");
  const on = await A.orderLinks({ svc_visible: "minisite,flyer" });
  assert.match(on, /Mini website: https?:\/\/\S+\/services#sv-minisite/);
  assert.match(on, /Flyer design: https?:\/\/\S+\/design#ds-flyer/);
  assert.doesNotMatch(on, /#sv-cv\b/, "switched-off services get no link");
  assert.match(on, /\/demo\/<kind> with kind = salon/);
  assert.match(await A.orderLinks({ svc_visible: "none" }), /no side services switched on/);
});
