// 💬 WhatsApp Business setup kit: the parts are kept per order and cleaned to WhatsApp's limits; Build permission;
// the chat keeps the business NAME (never the person's name) so tools don't put the person's name on designs.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startHarness } from "./harness.mjs";
import { cleanKit, WA_LIMITS, ABOUT_KEEP } from "../api/_lib/wakit.mjs";
import { permFor } from "../api/_lib/staff.mjs";
import { SAVE_TOOL } from "../api/_lib/knowledge.mjs";

let h;
before(async () => { h = await startHarness(); });
after(async () => { await h.close(); });

test("the kit is kept to WhatsApp's limits", () => {
  const k = cleanKit({ profile: { name: "Kassy Treats", about: "a".repeat(300), category: "Food and grocery" }, quick: [{ shortcut: "/Price List", message: "Our prices" }, { shortcut: "x" }], labels: ["Paid", "", "x".repeat(40)], evil: 1, done: { profile: true, "<b>": true } });
  assert.equal(k.profile.about.length, ABOUT_KEEP); // kept whole; the check asks for 50
  assert.equal(k.quick.length, 1); assert.equal(k.quick[0].shortcut, "pricelist");
  assert.equal(k.labels[1].length, WA_LIMITS.label);
  assert.deepEqual(k.done, { profile: true }); assert.ok(!("evil" in k));
});

test("kit actions need Build; the chat tool knows the quick services and asks for the business NAME", () => {
  for (const a of ["wa_kit", "wa_kit_get", "wa_kit_save"]) assert.equal(permFor(a), "build");
  assert.ok(SAVE_TOOL.input_schema.properties.interest.enum.includes("WhatsApp Business setup"));
  assert.match(SAVE_TOOL.input_schema.properties.business.description, /Never the person's own name/);
});

test("kit saved and read back per order", async () => {
  const id = (await h.action({ action: "create", name: "Ridwan Adeyemo", contact: "09011653172", business: "SIRRADDO GLOBAL LIMITED", interest: "WhatsApp Business setup" })).json.id;
  assert.equal((await h.action({ action: "wa_kit_get", id })).json.kit, null);
  const s = (await h.action({ action: "wa_kit_save", id, kit: { profile: { name: "SIRRADDO GLOBAL LIMITED" }, greeting: "Welcome" } })).json;
  assert.equal(s.ok, true);
  const g = (await h.action({ action: "wa_kit_get", id })).json;
  assert.equal(g.kit.profile.name, "SIRRADDO GLOBAL LIMITED"); assert.equal(g.kit.greeting, "Welcome"); assert.ok(g.categories.includes("Web Designer"));
});

test("facts fill their [gaps] everywhere; placeholder prices are dropped; the check lists what's missing", async () => {
  const { applyFacts, kitCheck } = await import("../api/_lib/wakit.mjs");
  const k = applyFacts({ profile: { name: "Kassy" }, quick: [{ shortcut: "pay", message: "Pay to [Account Number], [bank name]" }, { shortcut: "pay", message: "x" }], catalogue: [{ name: "Cake", price: "₦…" }], facts: { account_number: "0123-456-789", hours: "Mon–Sat 9am–6pm" } });
  assert.equal(k.quick[0].message, "Pay to 0123456789, [bank name]");
  assert.equal(k.profile.hours, "Mon–Sat 9am–6pm");
  assert.equal(k.catalogue[0].price, "");
  const c = kitCheck(k), titles = c.findings.map((f) => f.title).join(" | ");
  assert.match(titles, /share a shortcut/); assert.match(titles, /1 gap still in \[brackets\]/); assert.match(titles, /no price/); assert.match(titles, /No category/);
  assert.ok(c.score < 60 && c.must >= 3);
});

test("the customer's form: signed link, shows only their kit, saves facts and prices, wrong links refused", async () => {
  const { formToken } = await import("../api/_lib/wakit.mjs");
  const id = (await h.action({ action: "create", name: "ADA OBI", contact: "08031112222", business: "Ada Foods", interest: "WhatsApp Business setup" })).json.id;
  await h.action({ action: "wa_kit_save", id, kit: { profile: { name: "Ada Foods", about: "Home-cooked meals" }, quick: [{ shortcut: "hours", message: "We open [opening hours]" }], catalogue: [{ name: "Jollof rice" }] } });
  const link = (await h.action({ action: "wa_kit_link", id })).json;
  assert.match(link.url, new RegExp(`/wa-details\\?t=${id}\\.`)); assert.ok(link.kit.customer.sent_at);
  assert.equal((await h.call("GET", `/api/site?wa_form=${id}.AAAAAAAAAAAAAAAAAAAA`)).status, 404);
  const t = formToken(id), view = (await h.call("GET", `/api/site?wa_form=${t}`)).json;
  assert.equal(view.business, "Ada Foods"); assert.equal(view.first, "Ada"); assert.equal(view.catalogue[0].name, "Jollof rice"); assert.ok(view.needs.payment);
  const post = await h.call("POST", `/api/site?wa_form=${t}`, { facts: { hours: "Mon–Sat 8am–7pm", account_number: "0123456789", bank: "Any Bank" }, catalogue: [{ name: "Jollof rice", price: "₦2,500" }], email: "ada@example.com" });
  assert.equal(post.status, 200, post.text);
  const kit = (await h.action({ action: "wa_kit_get", id })).json.kit;
  assert.equal(kit.quick[0].message, "We open Mon–Sat 8am–7pm"); assert.equal(kit.catalogue[0].price, "₦2,500"); assert.equal(kit.profile.email, "ada@example.com"); assert.ok(kit.customer.filled_at);
  assert.ok((await h.row(id)).desk.history.some((x) => /WhatsApp setup details/.test(x.text)));
  assert.equal((await h.call("GET", "/wa-details?t=" + t)).status, 200);
});

test("Delivery check on a WhatsApp setup includes the kit's check", async () => {
  const id = (await h.action({ action: "create", name: "Tunde", contact: "08031113333", business: "Tunde Autos", interest: "WhatsApp Business setup" })).json.id;
  let r = (await h.action({ action: "procheck", id })).json.result;
  assert.ok(r.findings.some((f) => f.key === "wakit_none" && f.go === "wakit"));
  await h.action({ action: "wa_kit_save", id, kit: { profile: { name: "Tunde Autos" } } });
  r = (await h.action({ action: "procheck", id })).json.result;
  assert.ok(r.findings.some((f) => /No category/.test(f.title) && f.spot === "profile.category"));
});

test("gaps in other words are filled by meaning; the check points at the text holding the gap", async () => {
  const { applyFacts, kitCheck } = await import("../api/_lib/wakit.mjs");
  const k = applyFacts({ quick: [{ shortcut: "hours", message: "Open [opening time] to [closing time], [days of the week]." }, { shortcut: "pay", message: "[Bank Name], [Account Number], [account name] [delivery fee]" }],
    facts: { hours: "Mon–Sat 8am–6pm", bank: "Any Bank", account_number: "0123456789", account_name: "Ada Foods" } });
  assert.equal(k.quick[0].message, "Open Mon–Sat 8am–6pm.");
  assert.equal(k.quick[1].message, "Any Bank, 0123456789, Ada Foods [delivery fee]");
  assert.equal(k.profile.hours, "Mon–Sat 8am–6pm");
  assert.equal(kitCheck(k).findings.find((f) => /gap/.test(f.title)).where, "quick.1");
});

test("the check warns about an ALL CAPS business name (WhatsApp's naming rules), not short abbreviations", async () => {
  const { kitCheck } = await import("../api/_lib/wakit.mjs");
  const f = kitCheck({ profile: { name: "SIRRADDO GLOBAL LIMITED " } }).findings.find((x) => /CAPITALS/.test(x.title));
  assert.ok(f); assert.match(f.fix, /"Sirraddo Global Limited"/);
  assert.ok(!kitCheck({ profile: { name: "SGL Prints NG" } }).findings.some((x) => /CAPITALS/.test(x.title)));
  assert.ok(kitCheck({ profile: { name: "Kassy Treats 🎂" } }).findings.some((x) => /emoji/.test(x.title)));
});

test("the do-it-yourself guide shows the finished texts (gaps filled); ✨ help needs a few words; guide link from admin", async () => {
  const { formToken } = await import("../api/_lib/wakit.mjs");
  const id = (await h.action({ action: "create", name: "bola ade", contact: "08031114444", business: "Bola Prints", interest: "WhatsApp Business setup" })).json.id;
  const t = formToken(id);
  assert.equal((await h.call("GET", `/api/site?wa_form=${t}&guide=1`)).json.ready, false);
  await h.action({ action: "wa_kit_save", id, kit: { profile: { name: "Bola Prints", about: "Prints", category: "Printing Service" }, greeting: "Hi", quick: [{ shortcut: "hours", message: "Open [opening hours]" }], facts: { hours: "Mon–Fri 9am–5pm" } } });
  const g = (await h.call("GET", `/api/site?wa_form=${t}&guide=1`)).json;
  assert.equal(g.ready, true); assert.equal(g.first, "Bola"); assert.equal(g.quick[0].message, "Open Mon–Fri 9am–5pm"); assert.equal(g.profile.hours, "Mon–Fri 9am–5pm");
  assert.ok(!("facts" in g) && !("customer" in g));
  const short = await h.call("POST", `/api/site?wa_form=${t}&help=1`, { said: "hi" });
  assert.equal(short.status, 400); assert.match(short.json.error, /little about your business|isn't available/);
  const link = (await h.action({ action: "wa_kit_link", id, guide: true })).json;
  assert.match(link.url, /\/wa-guide\?t=/); assert.ok(link.kit.customer.guide_at);
  assert.equal((await h.call("GET", "/wa-guide?t=" + t)).status, 200);
});

test("the form can't be sent without the * boxes (hours, a price for every item)", async () => {
  const { formToken, formMissing } = await import("../api/_lib/wakit.mjs");
  assert.match(formMissing({ catalogue: [{ name: "Cake", price: "₦5,000" }] }), /opening hours/);
  assert.match(formMissing({ facts: { hours: "Mon–Sat 9am–6pm" }, catalogue: [{ name: "Cake" }] }), /price for: Cake/);
  assert.equal(formMissing({ facts: { hours: "Mon–Sat 9am–6pm" }, catalogue: [{ name: "Cake", price: "From ₦5,000" }] }), "");
  const id = (await h.action({ action: "create", name: "Femi", contact: "08031115555", business: "Femi Shoes", interest: "WhatsApp Business setup" })).json.id;
  const t = formToken(id);
  const bad = await h.call("POST", `/api/site?wa_form=${t}`, { facts: { hours: "Mon–Sat 9am–6pm" }, catalogue: [{ name: "Sneakers" }] });
  assert.equal(bad.status, 400); assert.match(bad.json.error, /price for: Sneakers/);
  assert.equal((await h.action({ action: "wa_kit_get", id })).json.kit, null);
  const ok = await h.call("POST", `/api/site?wa_form=${t}`, { facts: { hours: "Mon–Sat 9am–6pm" }, catalogue: [{ name: "Sneakers", price: "₦25,000" }] });
  assert.equal(ok.status, 200, ok.text);
  const kit = (await h.action({ action: "wa_kit_get", id })).json.kit;
  assert.equal(kit.catalogue[0].price, "₦25,000"); assert.ok(Array.isArray(kit.customer.auto));
});

test("✨ improve answers: endpoint answers (suggestions, or a friendly 'send as they are' when no AI)", async () => {
  const { formToken } = await import("../api/_lib/wakit.mjs");
  const id = (await h.action({ action: "create", name: "Ngozi", contact: "08031116666", business: "Ngozi Hair", interest: "WhatsApp Business setup" })).json.id;
  const r = await h.call("POST", `/api/site?wa_form=${formToken(id)}&help=improve`, { about: "we do hair", catalogue: [{ name: "Braids", price: "₦8,000" }] });
  assert.ok(r.status === 200 || r.status === 400, r.text);
  if (r.status === 400) assert.match(r.json.error, /sent as they are|isn't available|muddled|busy|try/i); else assert.ok(r.json.improve);
});

test("order forms: ✨ improve endpoint needs answers; design, services and brief pages load the form helpers", async () => {
  const r = await h.call("POST", "/api/order", { action: "improve", fields: [{ key: "ds-words", label: "Words", value: "" }] });
  assert.equal(r.status, 400); assert.match(r.json.error, /Fill in some answers/);
  for (const p of ["/design", "/services", "/brief"]) assert.match((await h.call("GET", p)).text, /\/assets\/formkit\.js/);
});

test("design gallery: AI check accepts the design's words; ✨ fuller words answers (or says the AI isn't set up)", async () => {
  const { permFor } = await import("../api/_lib/staff.mjs");
  assert.equal(permFor("engine_words"), "build");
  const id = (await h.action({ action: "create", name: "Kassy", contact: "08108383146", business: "Kassy Treats", interest: "Flyer design" })).json.id;
  const w = await h.action({ action: "engine_words", id, business: "Kassy Treats", what: "cakes", words: "Money bouquet" });
  assert.ok(w.json.words || /AI|muddled|set up|try/i.test(w.json.error || ""), JSON.stringify(w.json));
  const r = await h.action({ action: "review_work", id, kind: "design", images: [], fields: { business: "Kassy", words: "Cakes" } });
  assert.ok(r.json.error, "no pictures → a clear error, not a crash");
});

test("✨ AI redraft keeps items, prices, hours and contacts; 'fill' writes only gaps; 'rewrite' only wording", async () => {
  const { mergeDraft } = await import("../api/_lib/wakit.mjs");
  const prev = { profile: { name: "Ada Cakes", about: "Our cakes", email: "ada@example.com" }, catalogue: [{ name: "Cake", price: "₦15,000", description: "" }, { name: "Chops", price: "₦5,000", description: "Mine" }], quick: [{ shortcut: "mine", message: "My own reply" }], facts: { hours: "Mon–Sat 9am–6pm" } };
  const ai = { profile: { name: "ADA CAKES LTD", about: "AI about", description: "AI desc", email: "x@y.z" }, catalogue: [{ name: "Cake", price: "", description: "AI cake" }, { name: "Chops", description: "AI chops" }, { name: "Invented", price: "₦1" }], greeting: "Hi", quick: [{ shortcut: "price", message: "Prices" }] };
  const f = mergeDraft(prev, ai, "fill");
  assert.equal(f.profile.name, "Ada Cakes"); assert.equal(f.profile.about, "Our cakes"); assert.equal(f.profile.description, "AI desc"); assert.equal(f.profile.email, "ada@example.com");
  assert.deepEqual(f.catalogue.map((x) => [x.name, x.price, x.description]), [["Cake", "₦15,000", "AI cake"], ["Chops", "₦5,000", "Mine"]]);
  assert.equal(f.quick[0].shortcut, "mine"); assert.equal(f.greeting, "Hi");
  const w = mergeDraft(prev, ai, "rewrite");
  assert.equal(w.profile.about, "AI about"); assert.equal(w.catalogue[1].description, "AI chops"); assert.equal(w.catalogue[1].price, "₦5,000");
  assert.ok(w.quick.some((q) => q.shortcut === "price") && w.quick.some((q) => q.shortcut === "mine"));
});

test("versions: kept before the customer's send, can be put back; the customer's form saves as they type", async () => {
  const { formToken } = await import("../api/_lib/wakit.mjs");
  const id = (await h.action({ action: "create", name: "Yemi", contact: "08031117777", business: "Yemi Prints", interest: "WhatsApp Business setup" })).json.id;
  const t = formToken(id);
  await h.action({ action: "wa_kit_save", id, kit: { profile: { name: "Yemi Prints", about: "Prints" }, catalogue: [{ name: "Banner", price: "₦8,000" }] } });
  // Draft: saved, returned on load, cleared after sending.
  assert.equal((await h.call("POST", `/api/site?wa_form=${t}&draft=1`, { facts: { hours: "Mon–Fri 9–5" }, catalogue: [{ name: "Banner", price: "₦9,000" }], said: "we print" })).status, 200);
  const v = (await h.call("GET", `/api/site?wa_form=${t}`)).json;
  assert.equal(v.draft.facts.hours, "Mon–Fri 9–5"); assert.equal(v.draft.catalogue[0].price, "₦9,000"); assert.equal(v.draft.said, "we print");
  assert.equal((await h.call("POST", `/api/site?wa_form=${t}`, { facts: { hours: "Mon–Fri 9am–5pm" }, catalogue: [{ name: "Banner", price: "₦9,000" }] })).status, 200);
  assert.equal((await h.call("GET", `/api/site?wa_form=${t}`)).json.draft, null);
  const vs = (await h.action({ action: "wa_kit_history", id })).json.versions;
  assert.ok(vs.length >= 1 && /customer sent/.test(vs[0].why), JSON.stringify(vs));
  const back = (await h.action({ action: "wa_kit_restore", id, n: 0 })).json;
  assert.equal(back.kit.catalogue[0].price, "₦8,000");
  assert.ok(back.versions.some((x) => /restore/i.test(x.why)), "the replaced version is kept too");
});

test("the check catches quick replies written as the customer's question", async () => {
  const { kitCheck } = await import("../api/_lib/wakit.mjs");
  const f = kitCheck({ quick: [{ shortcut: "payment", message: "Hello, how do I make payment for my order?" }, { shortcut: "thanks", message: "Thank you for your payment. Please send my receipt." }, { shortcut: "hours", message: "We're open Mon–Sat 8am–6pm." }] }).findings.find((x) => /customer's question/.test(x.title));
  assert.ok(f); assert.match(f.title, /^2 quick replies/); assert.equal(f.where, "quick.0");
});

test("About: WhatsApp's 50 characters; a longer one is kept but flagged with a short example", async () => {
  const { kitCheck, WA_LIMITS } = await import("../api/_lib/wakit.mjs");
  assert.equal(WA_LIMITS.about, 50);
  const f = kitCheck({ profile: { name: "Sirraddo Global Limited", about: "We build professional websites and design flyers for your business." } }).findings.find((x) => x.where === "profile.about");
  assert.ok(f); assert.match(f.title, /67 characters: WhatsApp allows 50/);
  assert.ok(!kitCheck({ profile: { about: "Websites, online stores & flyers" } }).findings.some((x) => x.where === "profile.about"));
});

test("the guide waits until the kit has nothing to fix (no wrong texts to copy)", async () => {
  const { guideView } = await import("../api/_lib/wakit.mjs");
  const base = { profile: { name: "Ada Cakes", category: "Bakery", about: "Cakes and small chops in Ibadan" }, greeting: "Welcome" };
  assert.equal(guideView({ ...base, quick: [{ shortcut: "pay", message: "Hello, how do I make payment for my order?" }] }).ready, false);
  assert.equal(guideView({ ...base, quick: [{ shortcut: "pay", message: "You can pay into our account." }] }).ready, true);
});

test("a rewrite never drops prices, account details, links or the receipt request", async () => {
  const { mergeDraft } = await import("../api/_lib/wakit.mjs");
  const prev = { profile: { name: "Sirraddo Global Limited" }, quick: [
    { shortcut: "price", message: "Our prices: Mini website ₦10,000 · Starter website ₦50,000. Full details: www.sirraddo.com.ng" },
    { shortcut: "payment", message: "Pay into Moniepoint MFB, 4006335587. Please send your payment receipt here." },
    { shortcut: "hours", message: "We're open Monday to Saturday, 8am-6pm." }] };
  const ai = { profile: { name: "Sirraddo Global Limited" }, quick: [
    { shortcut: "price", message: "Our prices depend on the service you need. Tell us what you want." },
    { shortcut: "payment", message: "You can pay into Moniepoint MFB, account number 4006335587." },
    { shortcut: "hours", message: "We are open Mon–Sat, 8am–6pm. Message us any time." },
    { shortcut: "delivery", message: "We deliver everything online." }] };
  const out = mergeDraft(prev, ai, "rewrite");
  const by = Object.fromEntries(out.quick.map((q) => [q.shortcut, q.message]));
  assert.match(by.price, /₦10,000/, "prices kept");
  assert.match(by.payment, /receipt/, "receipt request kept");
  assert.match(by.hours, /Mon–Sat/, "wording rewritten when nothing is lost");
  assert.ok(by.delivery, "new reply added");
});

test("/price with no prices is written from the catalogue, and the check flags it", async () => {
  const { ensurePriceReply, kitCheck } = await import("../api/_lib/wakit.mjs");
  const k = { profile: { name: "Sirraddo Global Limited", website: "https://www.sirraddo.com.ng/" },
    catalogue: [{ name: "Mini website", price: "₦10,000" }, { name: "Flyer design", price: "From ₦5,000" }, { name: "Logo", price: "" }],
    quick: [{ shortcut: "price", message: "Our prices depend on the service you need." }] };
  assert.ok(kitCheck(k).findings.some((f) => /has no prices/.test(f.title)));
  const m = ensurePriceReply(k).quick[0].message;
  assert.match(m, /Mini website ₦10,000 · Flyer design from ₦5,000\./); assert.match(m, /www\.sirraddo\.com\.ng$/); assert.doesNotMatch(m, /Logo/);
  const ok = { ...k, quick: [{ shortcut: "price", message: "Mini website ₦10,000" }] };
  assert.equal(ensurePriceReply(ok), ok);
  assert.ok(!kitCheck(ok).findings.some((f) => /has no prices/.test(f.title)));
});

test("🖼 pictures: card/upload/remove on items, cover and logo; the customer's own photo and logo; shown in the guide", async () => {
  const { formToken, pictureKind, cleanKit } = await import("../api/_lib/wakit.mjs");
  assert.equal(pictureKind("Flyer design"), "card"); assert.equal(pictureKind("WhatsApp Business setup"), "card"); assert.equal(pictureKind("Chocolate cake"), "ai"); assert.equal(pictureKind("Online store"), "card"); assert.equal(pictureKind("Chocolate cake", "Web Designer"), "card");
  assert.equal(cleanKit({ catalogue: [{ name: "A", photo: "https://evil.example/x.png" }] }).catalogue[0].photo, undefined, "only our own files");
  const id = (await h.action({ action: "create", name: "tola ade", contact: "08031115555", business: "Tola Cakes", interest: "WhatsApp Business setup" })).json.id;
  assert.equal((await h.action({ action: "wa_pic_set", id, target: "cover", data: "" })).status, 400, "kit first");
  await h.action({ action: "wa_kit_save", id, kit: { profile: { name: "Tola Cakes", about: "Cakes in Ibadan", category: "Bakery" }, greeting: "Hi", quick: [{ shortcut: "hours", message: "We open at 9am." }], catalogue: [{ name: "Birthday cake", price: "₦15,000" }, { name: "Cake design class", price: "₦20,000" }] } });
  const png = "data:image/png;base64," + Buffer.from("fakepng").toString("base64");
  let j = (await h.action({ action: "wa_pic_set", id, target: "item", i: 1, data: png, kind: "card" })).json;
  assert.equal(j.kit.catalogue[1].photo_kind, "card"); assert.match(j.kit.catalogue[1].photo, /\/__blob\//);
  assert.ok(j.check.findings.some((f) => /1 catalogue item has no picture/.test(f.title)));
  j = (await h.action({ action: "wa_pic_set", id, target: "cover", data: png })).json; assert.ok(j.kit.pictures.cover);
  assert.equal((await h.action({ action: "wa_pic_set", id, target: "item", i: 9, data: png })).status, 400);
  assert.equal((await h.action({ action: "wa_pic_set", id, target: "item", i: 0, data: "data:text/html;base64,AAAA" })).status, 400);
  // The customer's own photo for the cake and their logo
  const t = formToken(id);
  const up = (await h.call("POST", `/api/site?wa_form=${t}&photo=1`, { data: png, target: "item" })).json;
  const logo = (await h.call("POST", `/api/site?wa_form=${t}&photo=1`, { data: png, target: "logo" })).json;
  assert.match(up.url, /\/__blob\//);
  assert.equal((await h.call("POST", `/api/site?wa_form=${t}&photo=1`, { data: "nope" })).status, 400);
  const sent = await h.call("POST", `/api/site?wa_form=${t}`, { facts: { hours: "Mon–Sat 9am–6pm" }, logo: logo.url, catalogue: [{ name: "Birthday cake", price: "₦15,000", photo: up.url }, { name: "Cake design class", price: "₦20,000" }] });
  assert.equal(sent.status, 200, JSON.stringify(sent.json));
  const kit = (await h.action({ action: "wa_kit_get", id })).json.kit;
  assert.equal(kit.catalogue[0].photo, up.url); assert.equal(kit.catalogue[0].photo_kind, "own");
  assert.equal(kit.catalogue[1].photo_kind, "card", "the card made earlier stays");
  assert.equal(kit.pictures.logo, logo.url); assert.ok(kit.pictures.cover);
  const g = (await h.call("GET", `/api/site?wa_form=${t}&guide=1`)).json;
  assert.equal(g.cover, kit.pictures.cover); assert.equal(g.logo, logo.url); assert.equal(g.catalogue[0].photo, up.url);
  // Remove an item's picture
  j = (await h.action({ action: "wa_pic_set", id, target: "item", i: 1, data: "" })).json;
  assert.equal(j.kit.catalogue[1].photo, undefined);
});

test("🛍 WhatsApp catalog setup orders get the catalogue-only kit, form and guide", async () => {
  const { formToken } = await import("../api/_lib/wakit.mjs");
  const id = (await h.action({ action: "create", name: "bisi ola", contact: "08031117777", business: "Bisi Cakes", interest: "WhatsApp catalog setup" })).json.id;
  let j = (await h.action({ action: "wa_kit_save", id, kit: { profile: { name: "Bisi Cakes" }, greeting: "Hi", catalogue: [{ name: "Birthday cake", price: "₦15,000" }] } })).json;
  assert.equal(j.kit.scope, "catalog");
  const titles = j.check.findings.map((f) => f.title).join(" | ");
  assert.doesNotMatch(titles, /category|About|greeting|quick|label/i, "nothing from the full setup");
  assert.match(titles, /no picture/); assert.equal(j.check.must, 0);
  // The form: products only, no hours needed
  const t = formToken(id);
  const v = (await h.call("GET", `/api/site?wa_form=${t}`)).json; assert.equal(v.scope, "catalog");
  const items = ["Birthday cake", "Wedding cake", "Cupcakes", "Small chops", "Zobo", "Chapman"].map((n, i) => ({ name: n, price: "₦" + (i + 1) + ",000", collection: i < 3 ? "Cakes" : i < 4 ? "Small chops" : "Drinks" }));
  const sent = await h.call("POST", `/api/site?wa_form=${t}`, { catalogue: items });
  assert.equal(sent.status, 200, JSON.stringify(sent.json));
  const kit = (await h.action({ action: "wa_kit_get", id })).json.kit;
  assert.equal(kit.catalogue.length, 6); assert.equal(kit.catalogue[4].collection, "Drinks");
  const g = (await h.call("GET", `/api/site?wa_form=${t}&guide=1`)).json;
  assert.equal(g.scope, "catalog"); assert.equal(g.ready, true);
  // 6 items with no collections → asked to group them
  j = (await h.action({ action: "wa_kit_save", id, kit: { ...kit, catalogue: kit.catalogue.map((x) => ({ ...x, collection: "" })) } })).json;
  assert.ok(j.check.findings.some((f) => /collections/.test(f.title)));
  // A full setup order still needs hours
  const id2 = (await h.action({ action: "create", name: "kemi a", contact: "08031118888", business: "Kemi Hair", interest: "WhatsApp Business setup" })).json.id;
  assert.equal((await h.call("POST", `/api/site?wa_form=${formToken(id2)}`, { catalogue: [{ name: "Braids", price: "₦5,000" }] })).status, 400);
});

test("/price keeps yearly renewals with their prices", async () => {
  const { ensurePriceReply, kitCheck } = await import("../api/_lib/wakit.mjs");
  const k = { profile: { name: "S" }, catalogue: [{ name: "Mini website", price: "₦10,000 (then ₦5,000/year)" }, { name: "Flyer design", price: "₦5,000" }],
    quick: [{ shortcut: "price", message: "Our prices: Mini website ₦10,000 · Flyer design ₦5,000." }] };
  assert.ok(kitCheck(k).findings.some((f) => /yearly renewal/.test(f.title)));
  assert.match(ensurePriceReply(k).quick[0].message, /Mini website ₦10,000 \(then ₦5,000\/year\) · Flyer design ₦5,000\./);
});

test("price on cards: the price shown is kept, and an old price on a card is flagged", async () => {
  const id = (await h.action({ action: "create", name: "seun a", contact: "08031119999", business: "Seun Designs", interest: "WhatsApp Business setup" })).json.id;
  await h.action({ action: "wa_kit_save", id, kit: { profile: { name: "Seun Designs" }, pictures: { price_on_cards: true }, catalogue: [{ name: "Starter website", price: "₦50,000 (then ₦25,000/year)" }] } });
  const png = "data:image/png;base64," + Buffer.from("x").toString("base64");
  let j = (await h.action({ action: "wa_pic_set", id, target: "item", i: 0, data: png, kind: "card", price_shown: "₦50,000 (then ₦25,000/year)" })).json;
  assert.equal(j.kit.catalogue[0].photo_price, "₦50,000 (then ₦25,000/year)"); assert.equal(j.kit.pictures.price_on_cards, true);
  assert.ok(!j.check.findings.some((f) => /old price/.test(f.title)));
  j = (await h.action({ action: "wa_kit_save", id, kit: { ...j.kit, catalogue: [{ ...j.kit.catalogue[0], price: "₦60,000 (then ₦25,000/year)" }] } })).json;
  assert.ok(j.check.findings.some((f) => /1 card shows an old price/.test(f.title)));
  // An upload drops the old card price
  j = (await h.action({ action: "wa_pic_set", id, target: "item", i: 0, data: png, kind: "own" })).json;
  assert.equal(j.kit.catalogue[0].photo_price, undefined);
});

test("✨ AI photo for a service asks for a scene of the service, not a product shot", async () => {
  const { servicePrompt } = await import("../api/_lib/wakit.mjs");
  const p = servicePrompt({ name: "Online store", description: "Online store" });
  assert.match(p, /shows this service/); assert.doesNotMatch(p, /\(Online store\)/, "a description that repeats the name isn't added twice"); assert.match(p, /No readable text/);
});
