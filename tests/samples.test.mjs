// Phase 10: the design samples page (dates never stale, nearest season first, Order this look, filters, no photo boxes).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { startHarness } from "./harness.mjs";

let h, C, SM;
const lib = createRequire(import.meta.url)("../assets/samples-lib.js");
before(async () => { h = await startHarness(); C = await import("../api/_lib/samples-config.mjs"); SM = await import("../api/_lib/samples.mjs"); });
after(async () => { await h.close(); });

test("sample dates are worked out from today and are always in the future", () => {
  for (const day of ["2026-12-09T10:00:00Z", "2027-02-27T22:30:00Z", "2027-06-30T23:30:00Z"]) {
    const now = new Date(day);
    const sat = C.relDate("sat+3", now), fri = C.relDate("fri+3", now), sun = C.relDate("sun+3", now);
    assert.equal(sat.getUTCDay(), 6); assert.equal(fri.getUTCDay(), 5); assert.equal(sun.getUTCDay(), 0);
    assert.ok((sat - now) / 86400000 >= 20, "at least 3 weeks away");
    assert.equal((sun - fri) / 86400000, 2, "Friday to Sunday of one weekend");
    const text = C.fillDates("Wedding on {date:sat+4} · {short:fri+3} – {short:sun+3} · New Year {year}", now);
    assert.doesNotMatch(text, /\{/);
  }
  assert.match(C.fillDates("{date:sat+3}", new Date("2026-12-09T10:00:00Z")), /^Saturday 2 January 2027$/);
  assert.equal(C.fillDates("{year}", new Date("2026-12-09T10:00:00Z")), "2027", "from November, New Year means next year");
  assert.equal(C.fillDates("{year}", new Date("2027-03-01T10:00:00Z")), "2027");
});

test("seasonal packs: nearest season first; your order and hidden packs win", () => {
  const W = { xmas: { from: "11-15", to: "01-10" }, ramadan: { from: "2027-01-20", to: "2027-03-08" }, sallah: { from: "2027-02-25", to: "2027-03-20", also: [{ from: "2027-04-28", to: "2027-05-22" }] }, easter: { from: "2027-03-08", to: "2027-03-29" }, independence: { from: "09-10", to: "10-02" } };
  const ids = (now, opt) => C.packOrder(C.PACKS, W, new Date(now), opt).map((p) => p.id);
  assert.deepEqual(ids("2026-12-09T10:00:00Z"), ["xmas", "ramadan", "sallah", "easter", "independence"]);
  assert.equal(ids("2027-02-01T10:00:00Z")[0], "ramadan");
  assert.equal(ids("2027-03-12T10:00:00Z")[0], "sallah");
  assert.equal(ids("2027-04-20T10:00:00Z")[0], "sallah", "Eid-el-Kabir window is next");
  assert.equal(ids("2027-08-20T10:00:00Z")[0], "independence");
  assert.deepEqual(ids("2026-12-09T10:00:00Z", { order: ["easter", "xmas"] }).slice(0, 2), ["easter", "xmas"]);
  assert.ok(!ids("2026-12-09T10:00:00Z", { hidden: { ramadan: true } }).includes("ramadan"));
});

test("the page: live samples with Order this look, details toggle, prices from the admin, no stale dates, no stray commas, label placeholders", async () => {
  await h.action({ action: "catalog_save", catalog: { prices: { flyer: 6500 } } });
  const r = await h.call("GET", "/design-samples");
  assert.equal(r.status, 200);
  const html = r.text;
  assert.match(html, /<b>Flyers<\/b><small>\d+ designs · from ₦6,500/, "price from the admin, on the Flyers tile");
  assert.match((await h.call("GET", "/design-samples/flyers")).text, /Flyer design<\/b> from ₦6,500/, "type pages keep the price list");
  assert.match(html, /Order this look/); assert.match(html, /<summary>Show details<\/summary>/);
  assert.match(html, /<details class="dsx-sum">/, "summary table behind its toggle");
  assert.match(html, /"@type":"CollectionPage"/);
  for (const id of ["flyer", "menu", "card", "logo", "invite", "xmas", "launch", "more", "sizes"]) assert.match(html, new RegExp(`id="${id}"`), `old link #${id} still works`);
  assert.doesNotMatch(html, /₦[\d,]+,(?=[\s"<])/, "no price with a trailing comma");
  assert.doesNotMatch(html, /NAFDAC Reg|100% Natural|No artificial preservatives/);
  assert.match(html, /NAFDAC No: ____/);
  // Every date on the page is in the future.
  const today = new Date(); today.setUTCHours(0, 0, 0, 0);
  const dates = [...html.matchAll(/(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday) (\d{1,2} \w+ \d{4})/g)].map((m) => new Date(m[1] + " UTC"));
  assert.ok(dates.length >= 4); assert.ok(dates.every((d) => d > today), "no stale dates");
  // The browser gets the sample data; Order this look carries the look, layout and size.
  const data = JSON.parse(html.match(/<script type="application\/json" id="dsx-data">([\s\S]*?)<\/script>/)[1]);
  const menu = data.samples.find((s) => s.id === "bakery-menu-1");
  assert.equal(menu.price, 6500);
  const u = new URL(menu.order, "https://x");
  assert.equal(u.pathname, "/design"); assert.equal(u.searchParams.get("d"), "flyer"); assert.equal(u.searchParams.get("layout"), "Classic menu"); assert.equal(u.searchParams.get("look"), "Warm bakery");
  const p = lib.parseOrder(u.search);
  assert.equal(p.svc, "flyer"); assert.equal(p.layout, "Classic menu"); assert.equal(p.look, "Warm bakery"); assert.equal(p.sizeLabel, "WhatsApp / Instagram post (square)");
  const st = data.samples.find((s) => s.kind === "status");
  const ps = lib.parseOrder(new URL(st.order, "https://x").search);
  assert.equal(ps.animated, true); assert.equal(ps.anim, st.anim); assert.equal(ps.sizeLabel, "WhatsApp / Instagram status (tall)");
  assert.equal(lib.parseOrder("?d=flyer&size=giant&layout=%3Cscript%3E").sizeLabel, ""); assert.doesNotMatch(lib.parseOrder("?layout=<b>x").layout, /</);
  // Sample contacts only.
  assert.ok(data.samples.every((s) => !/\b0[789][01]\d{8}\b/.test(s.words) || /08000000000/.test(s.words)));
});

test("filters: business type, occasion, colour and design type", async () => {
  const data = JSON.parse((await h.call("GET", "/design-samples")).text.match(/id="dsx-data">([\s\S]*?)<\/script>/)[1]);
  const S = data.samples;
  const count = (f) => S.filter((s) => lib.match(s, f)).length;
  assert.equal(count({}), S.length);
  assert.ok(count({ type: "menu" }) >= 5); assert.ok(S.filter((s) => lib.match(s, { type: "menu" })).every((s) => s.type === "menu"));
  assert.ok(count({ biz: "salon" }) >= 2);
  assert.ok(count({ occ: "wedding" }) >= 1);
  assert.ok(count({ occ: "christmas" }) >= 1);
  assert.equal(count({ biz: "salon", type: "letterhead" }), 0);
  const col = S[0].colour; assert.ok(count({ col }) >= 1 && S.filter((s) => lib.match(s, { col })).every((s) => s.colour === col));
  for (const t of ["flyer", "menu", "card", "logo", "label", "status", "invite", "banner", "letterhead"]) assert.ok(count({ type: t }) >= 1, t);
  for (const o of ["birthday", "naming", "funeral", "graduation", "anniversary"]) assert.ok(count({ occ: o }) >= 1, o);
});

test("category pages have their own title and description; unknown ones are 404", async () => {
  const m = await h.call("GET", "/design-samples/menus");
  assert.equal(m.status, 200);
  assert.match(m.text, /<title>Menus and price lists: sample designs \| SIRRADDO<\/title>/);
  assert.match(m.text, /<link rel="canonical" href="https:\/\/www.sirraddo.com.ng\/design-samples\/menus">/);
  const data = JSON.parse(m.text.match(/id="dsx-data">([\s\S]*?)<\/script>/)[1]);
  assert.ok(data.samples.length >= 5 && data.samples.every((s) => s.type === "menu"));
  assert.equal((await h.call("GET", "/design-samples/christmas")).status, 200);
  assert.equal((await h.call("GET", "/design-samples/church")).status, 200);
  assert.equal((await h.call("GET", "/design-samples/nonsense")).status, 404);
});

test("admin: designs needing photos show once a business has photos; packs can be hidden; season dates reach the order form", async () => {
  const before = JSON.parse((await h.call("GET", "/design-samples/church")).text.match(/id="dsx-data">([\s\S]*?)<\/script>/)[1]).samples;
  assert.ok(!before.some((s) => s.kind === "flyer"), "no flyers (photo boxes) without photos");
  const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
  const up = await h.action({ action: "samples_photo", set: "church", data: PNG });
  assert.equal(up.status, 200, up.text);
  assert.equal(up.json.settings.photos.church.length, 1);
  await new Promise((r) => setTimeout(r, 0));
  const after = JSON.parse((await h.call("GET", "/design-samples/church")).text.match(/id="dsx-data">([\s\S]*?)<\/script>/)[1]).samples;
  assert.ok(after.some((s) => s.kind === "flyer"), "flyers appear with photos");
  // Hide a pack; your order.
  await h.action({ action: "samples_save", settings: { hidden: { easter: true }, order: ["easter", "independence", "xmas"] } });
  const page = (await h.call("GET", "/design-samples")).text;
  assert.doesNotMatch(page, /id="easter"/); assert.ok(page.indexOf('id="independence"') < page.indexOf('id="xmas"'));
  // Season dates: Easter on sale from today in the order form.
  const today = new Date(Date.now() + 3600e3).toISOString().slice(0, 10);
  assert.equal((await h.action({ action: "samples_save", settings: { seasons: { easter: { from: "2026-13-01", to: "x" } } } })).status, 400);
  await h.action({ action: "settings", settings: { svc_visible: "flyer,easter" } });
  let vis = (await h.call("GET", "/api/order")).json.visible;
  assert.ok(!vis.includes("easter"), "not in its season");
  await h.action({ action: "samples_save", settings: { hidden: {}, order: [], seasons: { easter: { from: today, to: today, label: "Today only" } } } });
  vis = (await h.call("GET", "/api/order")).json.visible;
  assert.ok(vis.includes("easter"), "your season dates are used");
  await h.action({ action: "samples_save", settings: { seasons: {} } });
  await h.action({ action: "settings", settings: { svc_visible: "" } });
  assert.equal((await h.call("POST", "/api/requests", { action: "samples_get" }, { "content-type": "application/json" })).status, 401);
});

test("sample page wording speaks to the customer and fits each business", async () => {
  const menus = await SM.renderSamples("menus");
  assert.doesNotMatch(menus.main, /When a customer lists|the customer supplies|customer's own colours/);
  assert.match(menus.main, /List 4 or more items with their prices/);
  const ev = await SM.renderSamples("events");
  assert.match(ev.main, /for DJ Spinz Events, our sample events and DJ business\./);
  assert.doesNotMatch(ev.main, /events and dj\b/);
  const law = await SM.renderSamples("law");
  assert.doesNotMatch(law.main, /Co\.\./);
  for (const s of C.SAMPLES) assert.doesNotMatch(s.words || "", /\[price\]|\[today|Black Friday/i, s.id);
});

test("audit 17 Dec: /demo list has the site menu and footer; assistant knows the template shop, bulk packages and free tools", async () => {
  const r = await h.call("GET", "/demo");
  assert.equal(r.status, 200);
  assert.match(r.text, /class="site-header"/); assert.match(r.text, /class="site-footer"/);
  assert.match(r.text, /<title>9 Live Demo Websites for Nigerian Businesses \| SIRRADDO<\/title>/);
  assert.match(r.text, /rel="canonical" href="https:\/\/www\.sirraddo\.com\.ng\/demo"/);
  assert.match(r.text, /href="\/demo\/salon"/);
  const { SYSTEM_PROMPT } = await import("../api/_lib/knowledge.mjs");
  for (const k of ["/templates (Template shop)", "/bulk (Bulk packages)", "/tools (Free tools)"]) assert.ok(SYSTEM_PROMPT.includes(k), k);
});

test("demo online store: one photo per product from Admin; products without one keep their drawing; fashion photos never land on the wrong product", async () => {
  const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
  // Fashion sample photos no longer go onto store products.
  await SM.saveSamplesSettings({ photos: { fashion: ["/assets/samples-photos/cake.webp"] }, store: {} });
  let page = (await h.call("GET", "/demo/shop/shop")).text;
  assert.doesNotMatch(page, /samples-photos\/cake\.webp/);
  const v = (await h.action({ action: "samples_get" })).json;
  assert.equal(v.store.length, 8); assert.equal(v.store[2].name, "Men's Kaftan"); assert.match(v.store[2].prompt, /kaftan/i);
  const up = (await h.action({ action: "samples_store_photo", idx: 2, data: png })).json;
  const url = up.store[2].url; assert.ok(url, JSON.stringify(up.store[2]));
  assert.equal(up.store[0].url, "");
  page = (await h.call("GET", "/demo/shop/shop")).text;
  assert.ok(page.includes(url.replace(/^https?:\/\/[^/]+/, "")) || page.includes(url), "the kaftan photo shows");
  assert.match(page, /\/assets\/demo\/p1\.svg/, "the dress keeps its drawing");
  const rm = (await h.action({ action: "samples_store_remove", idx: 2 })).json;
  assert.equal(rm.store[2].url, "");
  await SM.saveSamplesSettings({ photos: {}, store: {} });
});

test("main design samples page: type tiles, the best 2 of each with See all; type pages show everything", async () => {
  const hub = await SM.renderSamples("");
  assert.match(hub.main, /class="dsx-tiles"/); assert.match(hub.main, /href="\/design-samples\/flyers"/);
  assert.match(hub.main, /See all \d+ menus and price lists →/);
  // Every section on the main page shows at most 2 designs without filtering (the rest are marked extra).
  for (const sec of hub.main.split('<section class="section dsx-sec').slice(1)) {
    if (/dsx-sec--later/.test(sec.slice(0, 60))) continue;
    const figs = (sec.match(/<figure class="dsx-fig(?! dsx-extra)/g) || []).length;
    assert.ok(figs <= 2, "best 2 only: " + sec.slice(0, 80));
  }
  const flyers = await SM.renderSamples("flyers");
  assert.doesNotMatch(flyers.main, /dsx-extra|class="dsx-tiles"/);
});

test("about and contact pages: real pages with the menu, footer, facts and the contact form; links point to them", async () => {
  const a = await h.call("GET", "/about"), c = await h.call("GET", "/contact");
  assert.equal(a.status, 200); assert.equal(c.status, 200);
  assert.match(a.text, /RC 9939920/); assert.match(a.text, /id="compliance"/); assert.match(a.text, /"@type":"AboutPage"/); assert.match(a.text, /Adeyemo Ridwan/);
  assert.match(c.text, /id="contact-form"/); assert.match(c.text, /info@sirraddo\.com\.ng/); assert.match(c.text, /"@type":"ContactPage"/);
  const home = (await h.call("GET", "/")).text;
  assert.match(home, /href="\/about"/); assert.match(home, /href="\/contact"/);
});
