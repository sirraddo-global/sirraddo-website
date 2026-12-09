// Phase 13: menu photos (checked, resized, cleaned), three menu layouts, placeholders, the larger view, Manage upload.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ffmpeg from "ffmpeg-static";
import { startHarness } from "./harness.mjs";
import { sniffImage, checkPhoto, makeCopies, suggestPhotos } from "../api/_lib/menuphotos.mjs";
import { imageSize } from "../api/_lib/pictures.mjs";
import { buildSiteModel, renderPage } from "../api/_lib/sitegen.mjs";

let h;
before(async () => { h = await startHarness(); });
after(async () => { await h.close(); });

const dir = mkdtempSync(join(tmpdir(), "mp-test-"));
function photo(w = 1600, h2 = 1200, ext = "jpg") {
  const f = join(dir, `p${w}x${h2}.${ext}`);
  execFileSync(ffmpeg, ["-loglevel", "error", "-y", "-f", "lavfi", "-i", `testsrc=s=${w}x${h2}`, "-frames:v", "1", f]);
  return readFileSync(f);
}
// A phone photo with location data: an EXIF block carrying GPS words, right after the JPEG start.
function withGps(jpg) {
  const exif = Buffer.concat([Buffer.from("Exif\0\0"), Buffer.from("MM\0*\0\0\0\x08GPSLatitude 7.3775N GPSLongitude 3.9470E SECRET-SPOT", "binary")]);
  const len = Buffer.alloc(2); len.writeUInt16BE(exif.length + 2);
  return Buffer.concat([jpg.subarray(0, 2), Buffer.from([0xff, 0xe1]), len, exif, jpg.subarray(2)]);
}

test("only real JPG, PNG and WebP photos are accepted (by their bytes, not their names)", () => {
  assert.equal(sniffImage(photo(400, 300)), "jpeg");
  assert.equal(sniffImage(photo(400, 300, "png")), "png");
  assert.equal(sniffImage(photo(400, 300, "webp")), "webp");
  for (const evil of [Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>'), Buffer.from("<html><script>alert(1)</script></html>"), Buffer.from("GIF89a" + "x".repeat(40)), Buffer.from("%PDF-1.4 " + "x".repeat(40))])
    assert.throws(() => checkPhoto(evil), /Please choose a photo/);
  assert.throws(() => checkPhoto(Buffer.alloc(9 * 1024 * 1024, 0xff)), /too big/);
  assert.throws(() => checkPhoto(photo(80, 80)), /too small/);
  const fakeHuge = Buffer.from(photo(400, 300, "png")); fakeHuge.writeUInt32BE(30000, 16); fakeHuge.writeUInt32BE(30000, 20);
  assert.throws(() => checkPhoto(fakeHuge), /too large/);
});

test("resizing: a small and a larger WebP copy, no location or camera data left", async () => {
  const src = withGps(photo(2400, 1800));
  assert.ok(src.includes("SECRET-SPOT"));
  const c = await makeCopies(src);
  assert.equal(sniffImage(c.thumb.buf), "webp"); assert.equal(sniffImage(c.large.buf), "webp");
  assert.equal(imageSize(c.thumb.buf).w, 480); assert.equal(imageSize(c.large.buf).w, 1400);
  for (const b of [c.thumb.buf, c.large.buf]) { assert.ok(!b.includes("SECRET-SPOT") && !b.includes("GPS") && !b.includes("Exif")); }
  assert.ok(c.thumb.buf.length < src.length / 3);
  const small = await makeCopies(photo(300, 300));
  assert.equal(imageSize(small.large.buf).w, 300, "never made bigger");
});

const row = (brief) => ({ id: 11, interest: "Business website", name: "Kassy", business: "Kassy Treats", contact: "08108383146", created_at: "2026-12-01", hosting: {},
  brief_files: { photos: [{ url: "https://x/files/shop.jpg", name: "shop.jpg", type: "image/jpeg" }, { url: "https://x/files/meatpie.jpg", name: "meatpie.jpg", type: "image/jpeg" }] },
  brief: { business_name: "Kassy Treats", description: "Cakes, small chops and snacks bakery in Ibadan", gbp_category: "Bakery", phone: "08108383146", ...brief },
  draft_md: "# Website text\n## Page: Home\n### Hero\n**Heading:** Fresh treats\nCakes and snacks.\n## Page: Gallery\n### Gallery\nOur work.\n" });
const ph = (n) => ({ thumb: `https://x/files/menu/${n}-thumb.webp`, large: `https://x/files/menu/${n}.webp`, tw: 480, th: 360, w: 1400, h: 1050 });
const items = [{ name: "Meatpie", price: "1500", photo: { ...ph("meatpie"), from: "https://x/files/meatpie.jpg" } }, { name: "Zobo", price: "500" }, { name: "Cake", photo: ph("cake") }];
const home = (brief) => renderPage(buildSiteModel(row(brief)), "index", { mode: "export", link: (s) => s + ".html" });

test("three layouts: names only (as before), list with small photos + placeholders, photo cards (no-photo items as a list)", () => {
  const names = home({ services: items });
  assert.doesNotMatch(names, /class="mq-th|class="mq-cards|class="mzb"/, "names only: looks as before");
  assert.doesNotMatch(home({ services: [{ name: "Zobo" }] }), /class="mq-th|<button type="button" class="[^"]*mz"/, "no-photo sites render as before");
  const list = home({ services: items, menu_layout: "list" });
  assert.match(list, /<button type="button" class="mq-th mz" data-z="0" aria-label="See a bigger photo of Meatpie"><img src="https:\/\/x\/files\/menu\/meatpie-thumb.webp" alt="Meatpie" width="480" height="360" loading="lazy" decoding="async"><\/button>/);
  assert.match(list, /<span class="mq-th mq-ph" aria-hidden="true">Z<\/span>/, "placeholder, never a broken or stock picture");
  assert.match(list, /class="mzb" hidden role="dialog" aria-modal="true"/); assert.match(list, /e.key==='Escape'/); assert.match(list, /touchstart/);
  assert.match(list, /"src":"https:\/\/x\/files\/menu\/cake.webp","alt":"Cake"/, "the larger view uses the bigger copy");
  const cards = home({ services: items, menu_layout: "cards" });
  assert.match(cards, /<ul class="mq-cards"><li class="mq-card">.*Meatpie.*Cake/s);
  assert.match(cards, /<ul class="mq"><li class="mq-row"><div class="mq-name"><b>Zobo/, "items without a photo fall back to the names list");
  assert.match(cards, /data-l="Meatpie \(₦1,500\)"/, "the order button and message stay the same");
});

test("menu photos reuse in the gallery without duplicates; suggestions need the owner's tick", () => {
  const g = renderPage(buildSiteModel(row({ services: items, menu_layout: "list" })), "gallery", { mode: "export", link: (s) => s + ".html" });
  assert.match(g, /files\/menu\/cake.webp/); assert.doesNotMatch(g, /files\/menu\/meatpie.webp/, "made from a gallery photo: not added twice");
  const s = suggestPhotos([{ i: 0, name: "Meat pie" }, { i: 1, name: "Zobo drink" }, { i: 2, name: "Cake", photo: ph("c") }],
    [{ url: "u1", name: "meat-pie-tray.jpg" }, { url: "u2", name: "IMG_2231.jpg" }, { url: "u3", name: "IMG_9.jpg" }], { u2: { label: "drink", description: "a bottle of zobo" } });
  assert.deepEqual(s, { 0: { url: "u1", why: "named after it" }, 1: { url: "u2", why: "named after it" } });
});

test("Manage link: upload a photo (checked + resized), choose a layout, confirm a suggestion, remove a photo", async () => {
  const id = (await h.action({ action: "create", name: "Kassy", contact: "08108383146", interest: "Business website", email: "kassy@gmail.com" })).json.id;
  const shop = await globalThis.__TEST_BLOB__.put("briefs/x/photos/zobo-bottle.jpg", photo(900, 700), { contentType: "image/jpeg" });
  await h.sql(`UPDATE customer_requests SET brief = $1::jsonb, brief_files = $2::jsonb WHERE id = $3`, [JSON.stringify({ business_name: "Kassy Treats", gbp_category: "Bakery", description: "Bakery", phone: "08108383146", services: [{ name: "Meatpie", price: "1500" }, { name: "Zobo" }] }), JSON.stringify({ photos: [{ url: shop.url, name: "zobo-bottle.jpg", type: "image/jpeg" }] }), id]);
  const path = "/manage?" + (await h.action({ action: "manage_link", id })).json.url.split("?")[1];
  const page = (await h.call("GET", path)).text;
  assert.match(page, /Photo cards/); assert.match(page, /Only add photos you took or have permission/);
  assert.match(page, new RegExp(`name="sv_use_1" value="${shop.url.replace(/[/.]/g, "\\$&")}"`), "suggested for Zobo, not used yet");
  const upload = (buf) => fetch(h.base + path + "&photo=0", { method: "POST", headers: { "content-type": "application/octet-stream" }, body: buf }).then(async (r) => ({ status: r.status, j: await r.json() }));
  const svg = await upload(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'));
  assert.equal(svg.status, 400); assert.match(svg.j.error, /JPG, PNG or WebP/);
  const ok = await upload(withGps(photo(1600, 1200)));
  assert.equal(ok.status, 200, JSON.stringify(ok.j)); assert.match(ok.j.thumb, /\/__blob\//);
  const thumb = Buffer.from(await (await fetch(ok.j.thumb)).arrayBuffer());
  assert.equal(sniffImage(thumb), "webp"); assert.ok(!thumb.includes("SECRET-SPOT"));
  let b = (await h.sql(`SELECT brief FROM customer_requests WHERE id = $1`, [id]))[0].brief;
  assert.match(b.services[0].photo.original, /^private\//, "the original is kept private");
  const post = (extra) => fetch(h.base + path, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ sv_on: "1", show_prices: "1", menu_layout: "list", sv_price_0: "1500", sv_price_1: "", ...extra }) }).then((r) => r.text());
  const saved = await post({ sv_use_1: shop.url });
  assert.match(saved, /Saved ✓/);
  b = (await h.sql(`SELECT brief FROM customer_requests WHERE id = $1`, [id]))[0].brief;
  assert.equal(b.menu_layout, "list"); assert.equal(b.services[1].photo.from, shop.url); assert.equal(b.menu_photos_pending, false);
  assert.match(await post({ sv_use_0: "https://evil.example/x.jpg" }), /Nothing changed|Saved/, "only their own photos can be used");
  b = (await h.sql(`SELECT brief FROM customer_requests WHERE id = $1`, [id]))[0].brief;
  assert.doesNotMatch(JSON.stringify(b), /evil\.example/);
  assert.match(await post({ sv_rmph_0: "1" }), /Saved ✓/);
  b = (await h.sql(`SELECT brief FROM customer_requests WHERE id = $1`, [id]))[0].brief;
  assert.equal(b.services[0].photo, undefined); assert.ok(b.services[1].photo);
});
