// 👓 Readable text everywhere: every client-site page, the Manage page and the order pages carry the contrast guard,
// and the site look changed so live sites are republished with it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { demoRow } from "../api/_lib/demos.mjs";
import { buildSiteModel, renderPage, CONTRAST_JS, SITE_LOOK, SITE_LOOK_NOTES } from "../api/_lib/sitegen.mjs";

test("contrast guard on every client-site page (all surfaces, with a custom design), valid script; live sites get it", () => {
  assert.doesNotThrow(() => new Function(CONTRAST_JS));
  assert.match(CONTRAST_JS, /r<1\.8/, "only fixes text that's really hard to read");
  for (const surface of ["tinted", "dark", "cream", "light"]) {
    const row = demoRow("shop", { surface }); row.design_css = "body{background:#F3F5F9}";
    const html = renderPage(buildSiteModel(row), "index", { mode: "export", link: (s) => "/" + s });
    assert.ok(html.includes(CONTRAST_JS), surface);
  }
  assert.equal(SITE_LOOK, "2026-12-10a"); assert.match(SITE_LOOK_NOTES[SITE_LOOK][0], /easy to read/);
});
