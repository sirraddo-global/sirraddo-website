// 📁 Case studies: seeded with ZAPPI PAY only; hidden (noindex, not in sitemap) until 2 are on; admin add/edit; no
// numbers or results field is ever stored; unsafe links and screenshots are refused.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startHarness } from "./harness.mjs";
let h;
before(async () => { h = await startHarness(); });
after(async () => { await h?.close(); });

test("one case study: shown on the page but hidden from Google and the sitemap", async () => {
  const p = await h.call("GET", "/case-studies");
  assert.equal(p.status, 200); assert.match(p.text, /ZAPPI PAY/); assert.match(p.text, /zappipay\.com\.ng/);
  assert.match(p.text, /<meta name="robots" content="noindex">/);
  assert.doesNotMatch((await h.call("GET", "/sitemap.xml")).text, /case-studies/);
  assert.doesNotMatch((await h.call("GET", "/")).text, /href="\/case-studies"/, "no menu link");
});

test("admin adds a second: page goes live and joins the sitemap; extra fields and bad links dropped", async () => {
  const g = await h.admin("POST", "/api/requests", { action: "case_studies" });
  assert.equal(g.json.list.length, 1);
  const list = [...g.json.list, { name: "Bright School", client: "School", services: "Business website", problem: "Parents couldn't find term dates.", built: "A school website with a calendar page.", link: "javascript:alert(1)", shot: "/assets/../admin.html", results: "300% more sales", rating: 5 }];
  const s = await h.admin("POST", "/api/requests", { action: "case_studies", list });
  assert.equal(s.status, 200, s.text);
  const b = s.json.list[1]; assert.equal(b.link, ""); assert.equal(b.shot, ""); assert.equal(b.results, undefined); assert.equal(b.rating, undefined);
  const p = await h.call("GET", "/case-studies");
  assert.match(p.text, /Bright School/); assert.doesNotMatch(p.text, /noindex/); assert.doesNotMatch(p.text, /300%/);
  assert.match((await h.call("GET", "/sitemap.xml")).text, /\/case-studies<\/loc>/);
  assert.equal((await h.admin("POST", "/api/requests", { action: "case_studies", list: [{ name: "" }] })).status, 400);
  // Switch one off → hidden again.
  await h.admin("POST", "/api/requests", { action: "case_studies", list: [s.json.list[0], { ...s.json.list[1], on: false }] });
  assert.match((await h.call("GET", "/case-studies")).text, /noindex/);
  assert.doesNotMatch((await h.call("GET", "/sitemap.xml")).text, /case-studies/);
});
