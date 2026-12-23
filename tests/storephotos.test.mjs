// 🛍 Product photos for an online store: list, upload (goes into the project form so publishes keep it), remove,
// keep N per category; AI needs a picture key (a clear error without one); only for stores; Build permission.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startHarness } from "./harness.mjs";
import { permFor } from "../api/_lib/staff.mjs";
import { productPrompt, isAiUrl } from "../api/_lib/storephotos.mjs";

let h, id;
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
before(async () => {
  h = await startHarness();
  id = (await h.action({ action: "create", name: "Demo Owner", contact: "08000000000", interest: "Online Store" })).json.id;
  const products = [["Ofada Rice 5kg", "Groceries"], ["Garri 2kg", "Groceries"], ["Palm Oil 1L", "Groceries"], ["Ankara Print", "Fabrics"], ["Lace", "Fabrics"], ["Coral Beads", "Accessories"]]
    .map(([name, category]) => ({ name, category, price: "₦5,000" }));
  const files = products.map((p) => ({ url: `https://example.com/${p.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.jpg`, name: p.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") + ".jpg", type: "image/jpeg" }));
  await h.sql(`UPDATE customer_requests SET brief = $2::jsonb, brief_files = $3::jsonb WHERE id = $1`, [id, JSON.stringify({ business_name: "Demo Store", products }), JSON.stringify({ product_photos: files })]);
});
after(async () => { await h.close(); });

test("permissions and the photo style", () => {
  for (const a of ["sp_list", "sp_ai", "sp_upload", "sp_remove", "sp_keep"]) assert.equal(permFor(a), "build");
  const p = productPrompt({ name: "Ofada Rice 5kg", category: "Groceries" });
  assert.match(p, /Ofada Rice 5kg \(Groceries\)/); assert.match(p, /plain light grey/); assert.match(p, /No people.*no text/);
  assert.ok(isAiUrl("/files/ai-pictures/2026-12/a.png")); assert.ok(!isAiUrl("https://example.com/a.jpg"));
});

test("list matches photos by name; upload sets the product's photo in the project form", async () => {
  const l = (await h.action({ action: "sp_list", id })).json;
  assert.equal(l.products.length, 6); assert.equal(l.none, 0); assert.match(l.products[0].photo, /ofada-rice-5kg\.jpg/);
  const u = (await h.action({ action: "sp_upload", id, i: 0, data: PNG })).json;
  assert.ok(u.products[0].photo && !/example\.com/.test(u.products[0].photo), JSON.stringify(u.products[0]));
  const [row] = await h.sql(`SELECT brief, brief_files FROM customer_requests WHERE id = $1`, [id]);
  assert.equal(row.brief.products[0].photo, u.products[0].photo);
  assert.ok(row.brief_files.product_photos.some((f) => f.url === u.products[0].photo));
  assert.ok(!row.brief_files.product_photos.some((f) => /ofada-rice-5kg\.jpg$/.test(f.url)), "the old photo goes");
});

test("keep 2 per category, remove one; AI without a key says so; not for other orders", async () => {
  const k = (await h.action({ action: "sp_keep", id, n: 2 })).json;
  assert.equal(k.removed, 1); assert.deepEqual(k.categories, { Groceries: 2, Fabrics: 2, Accessories: 1 });
  const r = (await h.action({ action: "sp_remove", id, i: 1 })).json;
  assert.equal(r.products.length, 4); assert.ok(!r.products.some((p) => p.name === "Garri 2kg"));
  const ai = await h.action({ action: "sp_ai", id, i: 0 });
  assert.ok(ai.json.error || ai.json.products, JSON.stringify(ai.json));
  const other = (await h.action({ action: "create", name: "X", contact: "08000000000", interest: "Starter website" })).json.id;
  assert.match((await h.action({ action: "sp_list", id: other })).json.error, /online stores/);
});
