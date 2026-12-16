// The website chat knows the SIRRADDO Invoices page's FAQ (even when the owner has edited the main FAQ), it stays off
// the Websites FAQ, and site search finds the Invoices page.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { startHarness } from "./harness.mjs";
let h;
before(async () => { h = await startHarness(); });
after(async () => { await h?.close(); });

test("chat knows the Invoices FAQ; Websites FAQ and admin list don't show it; search finds it", async () => {
  const S = await import("../api/_lib/support.mjs");
  S.clearFaqCache();
  assert.match(await S.faqText(), /SIRRADDO Invoices \(\/invoices\): What happens when I reach 5 invoices/);
  assert.ok(!(await S.getFaq()).list.some((x) => /Invoices/.test(x.q)));
  await S.saveFaq((await S.getFaq()).list.slice(0, 2)); S.clearFaqCache();
  assert.match(await S.faqText(), /Can I cancel Pro/, "still known after you edit your own FAQ");
  assert.doesNotMatch((await h.call("GET", "/websites")).text, /cancel Pro/);
  const k = readFileSync(new URL("../api/_lib/knowledge.mjs", import.meta.url), "utf8"); assert.match(k, /SIRRADDO Invoices/);
  assert.match(readFileSync(new URL("../assets/search.js", import.meta.url), "utf8"), /'\/invoices'/);
});

test("chat knowledge and search cover the 15–16 Dec updates", async () => {
  const k = readFileSync(new URL("../api/_lib/knowledge.mjs", import.meta.url), "utf8");
  for (const re of [/\/website-check/, /My SIRRADDO/, /up to 20 photos/, /up to 10 photos per request/, /Just added/, /Save my files for future work/, /24 months/, /12 months/]) assert.match(k, re);
  const s = readFileSync(new URL("../assets/search.js", import.meta.url), "utf8");
  assert.match(s, /'\/website-check'/); assert.match(s, /'\/my'/);
});
