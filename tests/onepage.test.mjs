// One-page sites from quick-service orders (Mini website, QR menu): AI fills the form, the page is written,
// and it goes live on a free name.sirraddo.com.ng address without touching anything else in our zone.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startHarness } from "./harness.mjs";

let h, id;
before(async () => { h = await startHarness(); });
after(async () => { await h.close(); });

test("Mini website: form filled from the order, one page written", async () => {
  const prev = globalThis.fetch;
  globalThis.fetch = async (u, o) => {
    if (String(u).includes("generativelanguage") && String(o?.body || "").includes("Fill in the form.")) {
      const reply = JSON.stringify({ business_name: "Kassy Treats", description: "Cakes and small chops in Ibadan.", phone: "08000000000", address: "Bodija, Ibadan",
        services: [{ name: "Birthday cake", price: "₦15,000" }, { name: "Small chops tray", price: "₦8,000" }, { name: "" }] });
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: reply }] }, finishReason: "STOP" }] }), { status: 200 });
    }
    return prev(u, o);
  };
  try {
    id = (await h.action({ action: "create", name: "Kassy", contact: "08000000000", interest: "Mini website", details: "ORDER: Mini website\nWhat should the page show?:\nCakes ₦15,000, small chops ₦8,000. Bodija." })).json.id;
    const b = await h.action({ action: "onepage_brief", id });
    assert.equal(b.status, 200, b.text);
    assert.deepEqual(b.json.brief.pages, ["Home"]);
    assert.equal(b.json.brief.services.length, 2, "empty rows dropped");
    assert.match(b.json.brief.description, /one-page website/);
    assert.ok(b.json.row.brief_submitted_at, "form counts as received");
  } finally { globalThis.fetch = prev; }
  const d = await h.action({ action: "write_draft", id });
  assert.equal(d.status, 200, d.text);
  assert.ok(d.json.has_draft || d.json.draft_md, "page written");
});

test("free address: name.sirraddo.com.ng, safe names only, no www", async () => {
  h.CF.zones.push({ id: "zown", name: "sirraddo.com.ng", status: "active", name_servers: [] });
  h.CF.dns.push({ id: "taken1", zone: "zown", type: "A", name: "taken.sirraddo.com.ng", content: "1.2.3.4" });
  const bad = async (domain, re) => { const r = await h.action({ action: "host_domain", id, domain }); assert.equal(r.status, 400, domain); assert.match(r.json.error, re, domain); };
  h.CF.denyDns = true;
  await bad("kassytreats.sirraddo.com.ng", /isn't allowed to add records[\s\S]*Zone · DNS · Edit/);
  h.CF.denyDns = false;
  assert.ok(!h.CF.dns.some((r) => /_sirraddo-check/.test(r.name)), "the test record is always removed");
  await bad("sirraddo.com.ng", /our own website/);
  await bad("admin.sirraddo.com.ng", /kept for SIRRADDO/);
  await bad("a.b.sirraddo.com.ng", /one simple name/);
  await bad("taken.sirraddo.com.ng", /already in use/);
  assert.ok(h.CF.dns.some((r) => r.id === "taken1"), "an existing record is never touched");
  const ok = await h.action({ action: "host_domain", id, domain: "KassyTreats.sirraddo.com.ng" });
  assert.equal(ok.status, 200, ok.text);
  assert.equal(ok.json.row.hosting.domain, "kassytreats.sirraddo.com.ng");
  assert.equal(ok.json.row.hosting.sub, true);
  const pub = await h.action({ action: "host_publish", id, force: true });
  assert.equal(pub.status, 200, pub.text);
  const r = (await h.action({ action: "host_check", id })).json.row;
  assert.ok(r.hosting.attached, "attached at once (no nameservers to wait for)");
  const recs = h.CF.dns.filter((x) => x.zone === "zown");
  assert.ok(recs.some((x) => x.name === "kassytreats.sirraddo.com.ng" && x.type === "CNAME" && /\.pages\.dev$/.test(x.content)));
  assert.ok(!recs.some((x) => x.name === "www.kassytreats.sirraddo.com.ng"), "no www. record for a free address");
  const em = await h.action({ action: "host_email", id, locals: "info", to: "kassy@gmail.com" });
  assert.equal(em.status, 400);
  assert.match(em.json.error, /don't include email/);
});

test("live preview on /services: their one page from what they typed, prices become the list", async () => {
  const r = await h.call("POST", "/api/order", { action: "site_preview", kind: "qrmenu", business: "Mama Tee's Kitchen", contact: "08000000000", words: "Home-cooked meals\nAmala & Ewedu - ₦3,500\nJollof rice N4000\nZobo 800 naira" });
  assert.equal(r.status, 200);
  const j = r.json;
  assert.match(j.html, /Our menu/);
  for (const t of ["Amala &amp; Ewedu", "₦3,500", "Jollof rice", "₦4,000", "Zobo", "₦800"]) assert.ok(j.html.includes(t), t);
  assert.match(j.html, /Live preview/);
});

test("Mini website: every photo stays on the page (6 shown, the rest behind See all photos)", async () => {
  const photos = Array.from({ length: 15 }, (_, i) => ({ url: `https://files.example.com/p${i}.jpg`, name: `p${i}.jpg`, type: "image/jpeg" }));
  await h.sql(`UPDATE customer_requests SET brief_files = jsonb_set(COALESCE(brief_files, '{}'::jsonb), '{photos}', $2::jsonb), preview_token = COALESCE(preview_token, 'pv-onepage-0123456789abcdef') WHERE id = $1`, [id, JSON.stringify(photos)]);
  const t = (await h.row(id)).preview_token;
  const p = await h.call("GET", `/preview?t=${t}`);
  assert.equal(p.status, 200, p.text.slice(0, 200));
  for (let i = 0; i < 15; i++) assert.ok(p.text.includes(`p${i}.jpg`), `photo ${i} on the page`);
  assert.match(p.text, /See all 14 photos/);
});

test("Mini website top photos: new ones show as Just added; the owner can pin up to 3 (Featured) by change request", async () => {
  const { topPhotosOf } = await import("../api/_lib/sitegen.mjs");
  const P = (n, x = {}) => ({ url: `https://files.example.com/t${n}.jpg`, name: `t${n}.jpg`, ...x });
  assert.deepEqual(topPhotosOf([P(0), P(1), P(2)]).list, [], "a new site: no strip");
  const auto = topPhotosOf([P(0), P(1), P(2, { added: "2026-12-10" }), P(3, { added: "2026-12-12" }), P(4, { added: "2026-12-11" }), P(5, { added: "2026-12-01" })]);
  assert.deepEqual(auto.list.map((p) => p.name), ["t3.jpg", "t4.jpg", "t2.jpg"], "newest 3 first"); assert.equal(auto.pinned, false);
  const pin = topPhotosOf([P(0), P(1, { top: true }), P(2, { added: "2026-12-12" })]);
  assert.deepEqual(pin.list.map((p) => p.name), ["t1.jpg"]); assert.equal(pin.pinned, true, "the owner's choice wins");

  // Live Mini website with 10 photos; the customer sends 2 new photos and asks to pin G3.
  const photos = Array.from({ length: 10 }, (_, i) => ({ url: `https://files.example.com/m${i}.jpg`, name: `m${i}.jpg`, type: "image/jpeg" }));
  await h.sql(`UPDATE customer_requests SET brief_files = jsonb_set(COALESCE(brief_files, '{}'::jsonb), '{photos}', $2::jsonb), live_on = CURRENT_DATE - 3 WHERE id = $1`, [id, JSON.stringify(photos)]);
  const t = new URL((await h.action({ action: "changes", id })).json.link).searchParams.get("t");
  const a1 = (await h.call("POST", `/api/site?upload=1&t=${t}&name=new-cake.jpg&type=image/jpeg`, new Uint8Array([255, 216, 1, 2]), { "content-type": "application/octet-stream" })).json;
  const a2 = (await h.call("POST", `/api/site?upload=1&t=${t}&name=new-chops.jpg&type=image/jpeg`, new Uint8Array([255, 216, 1, 3]), { "content-type": "application/octet-stream" })).json;
  globalThis.__AI_CHANGE_REPLY__ = JSON.stringify({ understood: "Add 2 photos.", ops: [{ op: "add_photo", photo: "A1" }, { op: "add_photo", photo: "A2" }] });
  await h.call("POST", "/api/site", { t, text: "Please add these 2 new photos.", files: [a1, a2] });
  let c = (await h.action({ action: "changes", id })).json.changes[0];
  const ap = await h.action({ action: "change_ai_apply", id, change_id: c.id });
  const rowOf = async () => (await h.sql(`SELECT brief_files, preview_token FROM customer_requests WHERE id = $1`, [id]))[0];
  let r = await rowOf();
  assert.equal(ap.status, 200, ap.text);
  assert.ok(r.brief_files.photos.filter((p) => p.added).length === 2, "new photos carry the date they were added");
  let pv = (await h.call("GET", `/preview?t=${r.preview_token}`)).text;
  assert.match(pv, /<section class="top-pics">[\s\S]*Just added[\s\S]*new-cake\.jpg/);
  assert.equal((pv.match(/new-cake\.jpg/g) || []).length >= 1, true);
  // Pin: G3 (m2) goes to Featured; the Just added strip gives way.
  globalThis.__AI_CHANGE_REPLY__ = JSON.stringify({ understood: "Pin photo 3 at the top.", ops: [{ op: "top_photo", photo: "G3", on: true }] });
  await h.call("POST", "/api/site", { t, text: "Put my third photo at the top please." });
  c = (await h.action({ action: "changes", id })).json.changes[0];
  assert.match(globalThis.__LAST_AI_PROMPT__, /top_photo/);
  assert.equal((await h.action({ action: "change_ai_apply", id, change_id: c.id })).status, 200);
  r = await rowOf();
  assert.equal(r.brief_files.photos.find((p) => p.name === "m2.jpg").top, true);
  pv = (await h.call("GET", `/preview?t=${r.preview_token}`)).text;
  const strip = pv.slice(pv.indexOf('<section class="top-pics">'), pv.indexOf("</section>", pv.indexOf('<section class="top-pics">')));
  assert.match(strip, /Featured/); assert.match(strip, /m2\.jpg/); assert.doesNotMatch(strip, /new-cake/);
  const after = pv.slice(pv.indexOf("</section>", pv.indexOf('<section class="top-pics">')));
  assert.doesNotMatch(after, /m2\.jpg/, "a top photo isn't repeated in the gallery");
  delete globalThis.__AI_CHANGE_REPLY__;
});

test("New badge lasts 30 days; the live page is published again when it ends", async () => {
  const { topPhotosOf, newBadgeEnded } = await import("../api/_lib/sitegen.mjs");
  const now = Date.parse("2026-12-16T12:00:00Z"), day = 86400000;
  const P = (n, x = {}) => ({ url: `https://files.example.com/n${n}.jpg`, name: `n${n}.jpg`, ...x });
  const old = new Date(now - 31 * day).toISOString(), recent = new Date(now - 5 * day).toISOString();
  assert.deepEqual(topPhotosOf([P(0), P(1, { added: old })], now).list, [], "after 30 days: no Just added row");
  assert.deepEqual(topPhotosOf([P(0), P(1, { added: old }), P(2, { added: recent })], now).list.map((p) => p.name), ["n2.jpg"]);
  assert.equal(topPhotosOf([P(0), P(1, { added: old, top: true })], now).pinned, true, "pinned photos stay");
  assert.equal(newBadgeEnded([P(1, { added: new Date(now - 31 * day).toISOString() })], new Date(now - 2 * day).toISOString(), now), true);
  assert.equal(newBadgeEnded([P(1, { added: recent })], new Date(now - 2 * day).toISOString(), now), false, "still new");
  assert.equal(newBadgeEnded([P(1, { added: old })], new Date(now - 0.5 * day).toISOString(), now), false, "already gone when last published");

  // Daily check: this live Mini website gets published again once its newest photo is 30 days old.
  const { getRequest } = await import("../api/_lib/store.mjs");
  const { dailyHosting } = await import("../api/_lib/golive.mjs");
  const bf = (await h.sql(`SELECT brief_files FROM customer_requests WHERE id = $1`, [id]))[0].brief_files;
  const t0 = Date.now();
  const photos = (bf.photos || []).map((p) => ({ ...p, top: false, added: p.added ? new Date(t0 - 29 * day).toISOString() : undefined }));
  await h.sql(`UPDATE customer_requests SET brief_files = jsonb_set(brief_files, '{photos}', $2::jsonb), hosting = jsonb_set(hosting, '{publishedAt}', to_jsonb($3::text)) WHERE id = $1`, [id, JSON.stringify(photos), new Date(t0 + 60000).toISOString()]);
  let out = await dailyHosting([await getRequest(id)], new Date(t0));
  const tried = (o) => o.refreshed.some((x) => x.id === id) || o.errors.some((e) => e.r.id === id); // (test photos aren't real files, so the upload itself may fail)
  assert.ok(!tried(out), "day 29: nothing to do");
  out = await dailyHosting([await getRequest(id)], new Date(t0 + 2 * day));
  assert.ok(tried(out), "day 31: published again so New goes");
});
