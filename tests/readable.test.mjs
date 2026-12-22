// 👓 Readable text everywhere: every client-site page, the Manage page and the order pages carry the contrast guard,
// and the site look changed so live sites are republished with it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { demoRow } from "../api/_lib/demos.mjs";
import { buildSiteModel, renderPage, exportFiles, CONTRAST_JS, SITE_LOOK, SITE_LOOK_NOTES } from "../api/_lib/sitegen.mjs";

test("contrast guard on every client-site page (all surfaces, with a custom design), valid script; live sites get it", () => {
  assert.doesNotThrow(() => new Function(CONTRAST_JS));
  assert.match(CONTRAST_JS, /r<1\.8/, "only fixes text that's really hard to read");
  for (const surface of ["tinted", "dark", "cream", "light"]) {
    const row = demoRow("shop", { surface }); row.design_css = "body{background:#F3F5F9}";
    const html = renderPage(buildSiteModel(row), "index", { mode: "export", link: (s) => "/" + s });
    assert.ok(html.includes(CONTRAST_JS), surface);
  }
  assert.equal(SITE_LOOK, "2026-12-22c"); assert.match(SITE_LOOK_NOTES["2026-12-10a"][0], /easy to read/); assert.match(SITE_LOOK_NOTES[SITE_LOOK][1], /Privacy page/);
});

test("every customer site has the approved Privacy page, linked in the footer, with only the lines that apply", () => {
  const shop = demoRow("shop"); shop.shop = { ...(shop.shop || {}), key: "k", accounts: true };
  const ex = exportFiles(buildSiteModel(shop));
  const p = ex.pages.find((x) => x.name === "privacy.html").html;
  assert.match(p, /respects your privacy/); assert.match(p, /handled by Paystack/); assert.match(p, /email address if you create an account/);
  assert.match(ex.pages[0].html, /href="privacy.html">Privacy</);
  const church = exportFiles(buildSiteModel(demoRow("church"))).pages.find((x) => x.name === "privacy.html").html;
  assert.doesNotMatch(church, /Payments|delivery address|create an account/);
});
