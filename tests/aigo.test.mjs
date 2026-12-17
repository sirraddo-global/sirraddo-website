// ➡ Take me there, 📝 teach the chat, mini-website handover, sample photos and the sample a customer picked.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startHarness } from "./harness.mjs";
let h;
before(async () => { h = await startHarness(); });
after(async () => { await h?.close(); });

test("GO lines in the admin/staff assistants and the website chat", async () => {
  const { assistantSystem } = await import("../api/_lib/assistant.mjs");
  assert.match(await assistantSystem(null, { role: "owner" }), /GO: settings\/staff \| Settings → Staff/);
  assert.match(await assistantSystem(null, { role: "staff", name: "Ada", perms: ["customers"] }), /TAKE ME THERE/);
  const { SYSTEM_PROMPT } = await import("../api/_lib/knowledge.mjs");
  assert.match(SYSTEM_PROMPT, /GO: \/design#order \| Order a design/); assert.match(SYSTEM_PROMPT, /don't understand/);
});

test("teach the website chat: rephrase and check, save, used by the chat; owner only", async () => {
  const r1 = await h.action({ action: "teach_rephrase", item: { topic: "Mini website", text: "A mini website is a small site for ₦5,000." } });
  assert.equal(r1.status, 200, r1.text); assert.doesNotMatch(r1.json.simple, /\*\*/); assert.match(r1.json.issues[0], /10,000/);
  const r2 = await h.action({ action: "teach_save", item: { topic: "Mini website", text: r1.json.simple } });
  assert.equal(r2.json.items.length, 1);
  const { teachForAi } = await import("../api/_lib/teach.mjs");
  assert.match(await teachForAi(), /OWNER'S OWN EXPLANATIONS[\s\S]*Mini website: A mini website is one page/);
  await h.call("POST", "/api/chat", { sessionId: "t-teach", messages: [{ role: "user", content: "what is a mini website?" }] });
  assert.match(globalThis.__LAST_AI_SYSTEM__ || "", /OWNER'S OWN EXPLANATIONS/);
  assert.equal((await h.action({ action: "teach_delete", tid: r2.json.items[0].id })).json.items.length, 0);
});

test("mini website on our free address: no domain or email steps, so it can be fully handed over", async () => {
  const { handoverChecklist } = await import("../api/_lib/handover-check.mjs");
  const base = { interest: "Mini website", status: "won", quote_amount: 10000, payments: [{ amount: 10000, date: "2026-12-01" }], website_url: "https://kassy.sirraddo.com.ng" };
  const free = handoverChecklist({ ...base, hosting: { sub: true, attached: true, domain: "kassy.sirraddo.com.ng" } }).map((i) => i.key);
  assert.ok(!free.includes("email") && !free.includes("domain"), free.join());
  const own = handoverChecklist({ ...base, website_url: "https://kassytreats.com.ng", hosting: { attached: true, domain: "kassytreats.com.ng" } });
  assert.match(own.find((i) => i.key === "email").label, /0 of 1/);
});

test("sample photos by trade, the sample count, and the sample a customer ordered from", async () => {
  const SM = await import("../api/_lib/samples.mjs");
  assert.equal(SM.setFor("Emily Stitches"), "fashion"); assert.equal(SM.setFor("Bola Cakes"), "bakery");
  await SM.saveSamplesSettings({ photos: { fashion: ["/files/samples/f1.jpg", "/files/samples/f2.jpg"] } });
  const ph = await h.call("GET", "/design-samples?photos=fashion"); assert.deepEqual(ph.json.photos.slice(0, 2), ["/files/samples/f1.jpg", "/files/samples/f2.jpg"]);
  const n = (await h.call("GET", "/design-samples?count=1")).json.count; assert.equal(n, (await SM.samplesData()).samples.length);
  const pv = await h.call("POST", "/api/order", { action: "site_preview", words: "Bridal gowns ₦350,000", business: "Emily Stitches", contact: "08000000000" });
  assert.match(pv.text, /\/files\/samples\/f1\.jpg/);
  // The demo store uses its own per-product photos (Admin → Demo store photos), never the fashion set's.
  const demo = await h.call("GET", "/demo/shop"); assert.doesNotMatch(demo.text, /\/files\/samples\/f1\.jpg/);
  const s = (await SM.samplesData()).samples.find((x) => x.kind === "flyer");
  const o = await h.call("POST", "/api/order", { service: "Flyer design", words: "Sale on all cakes this week", name: "Ada", contact: "08000000000", business: "Ada Cakes", sample: s.id, consent: { terms: true, privacy: true } });
  assert.equal(o.status, 200, o.text);
  const row = (await h.sql("SELECT details FROM customer_requests ORDER BY id DESC LIMIT 1"))[0];
  assert.match(row.details, new RegExp(`Picked from the design samples: design ${s.n} \\(`)); assert.match(row.details, new RegExp(`design-samples#s${s.n}`));
});

test("no street address and no printing in the built site; /print goes to /design; one footer everywhere", async () => {
  const { readdirSync, readFileSync } = await import("node:fs");
  const pub = new URL("../public/", import.meta.url);
  for (const f of readdirSync(pub).filter((x) => x.endsWith(".html"))) {
    const t = readFileSync(new URL(f, pub), "utf8");
    assert.doesNotMatch(t, /Agbaakin|Olowotinfiowosanu|PLT 106|Iwo%20Road|office, Iwo Road/, f);
    assert.doesNotMatch(t, /href="\/print"/, f);
    if (/class="site-footer"/.test(t)) assert.match(t, /<a href="\/terms">Terms<\/a>[\s\S]*<a href="\/my-data">Your data<\/a>/, f);
  }
  const vps = readFileSync(new URL("../server/vps.mjs", import.meta.url), "utf8");
  assert.match(vps, /printService\(\) \? \{\} : \{ "\/print": "\/design"/, "/print → /design (301) while printing is off");
  const sm = readFileSync(new URL("sitemap.xml", pub), "utf8");
  for (const u of ["/templates", "/tools", "/bulk", "/help", "/refunds", "/my-data"]) assert.match(sm, new RegExp(`sirraddo\\.com\\.ng${u}<`), u);
  assert.doesNotMatch(sm, /\/print</);
  const help = await h.call("GET", "/help"); assert.match(help.text, /Template shop/); assert.doesNotMatch(help.text, /printing, payments/);
});

test("pages work without JavaScript: switched-on services, templates and bulk packages are in the HTML", async () => {
  const S = await h.call("GET", "/services");
  assert.equal(S.status, 200);
  const { visibleKeys } = await import("../api/_lib/graphics.mjs");
  const { getSettings } = await import("../api/_lib/store.mjs");
  const on = visibleKeys(await getSettings());
  for (const k of on.filter((k) => S.text.includes(`data-svc="${k}"`))) assert.doesNotMatch(S.text, new RegExp(`data-svc="${k}"[^>]*hidden>`), k);
  const { showServices } = await import("../api/pages.mjs");
  const html = '<article class="card" data-svc="cv" hidden><p class="price">₦3,000</p></article><section data-svc-block="cv" hidden></section><article data-svc="ads" hidden></article>';
  const out = showServices(html, new Set(["cv"]), { cv: 4000 });
  assert.match(out, /<article class="card" data-svc="cv"><p class="price">₦4,000/); assert.match(out, /data-svc-block="cv">/); assert.match(out, /data-svc="ads" hidden>/);
  const T = await h.call("GET", "/templates"); assert.doesNotMatch(T.text, /Loading templates…/);
  const B = await h.call("GET", "/bulk"); assert.doesNotMatch(B.text, /Loading packages…/);
  const D = await h.call("GET", "/design"); assert.match(D.text, /Full Brand Starter Pack/); assert.match(D.text, /"@type":"Service"/);
  const season = await h.call("GET", "/design-samples?season=1"); assert.equal(season.status, 200); assert.ok(season.json.title);
});

test("the chat agrees with the pages: package prices, the published refunds policy; /websites shows the one FAQ", async () => {
  const { readFileSync } = await import("node:fs");
  const { SYSTEM_PROMPT } = await import("../api/_lib/knowledge.mjs");
  const web = readFileSync(new URL("../websites.html", import.meta.url), "utf8");
  for (const [id, name] of [["pkg-starter", "Starter"], ["pkg-business", "Business"], ["pkg-online-store", "Online Store"]]) {
    const price = web.slice(web.indexOf(`id="${id}"`)).match(/₦[\d,]+/)[0];
    assert.match(SYSTEM_PROMPT, new RegExp(`${name}, (from )?${price}`), `${name} ${price} in the chat`);
  }
  await h.call("POST", "/api/chat", { sessionId: "t-refunds", messages: [{ role: "user", content: "can I get a refund for a bulk package?" }] });
  const sys = globalThis.__LAST_AI_SYSTEM__ || "";
  assert.match(sys, /OUR REFUNDS POLICY/); assert.match(sys, /Designs not ordered by the end of the package expire/);
  const { saveFaq } = await import("../api/_lib/support.mjs");
  await saveFaq([{ q: "Do you build websites for churches?", a: "Yes, with service times and giving details.", on: true }]);
  const W = await h.call("GET", "/websites");
  assert.match(W.text, /Do you build websites for churches\?/);
  const T = await h.call("GET", "/terms"); assert.match(T.text, /you may not resell it/i);
  const P = await h.call("GET", "/privacy"); assert.match(P.text, /We don't share your CV with employers/);
});

test("text boxes keep a set text colour: site search, Manage page dropdowns, placeholders", async () => {
  const { readFileSync } = await import("node:fs");
  const css = readFileSync(new URL("../assets/styles.css", import.meta.url), "utf8");
  assert.match(css, /\.ss-row input \{[^}]*background: #FFFFFF; color: #13254F/); assert.match(css, /data-theme="dark"\] \.ss-row input \{[^}]*color: #E9EEF8/);
  assert.match(css, /textarea::placeholder \{ color: var\(--muted/);
  const manage = readFileSync(new URL("../api/manage.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(manage, /background:#fff;color:inherit/); assert.doesNotMatch(manage, /<(select|input|textarea)[^>]*style="[^"]*background:#fff"/, "a white box always says its text colour");
});
