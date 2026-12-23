// Side services (/services + /design): on/off switches in admin, hidden ones can't be ordered, yearly/monthly
// ones add their renewal once paid, every service has a guide, and the pages show the catalog prices.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { startHarness, PAYSTACK_KEY, ROOT } from "./harness.mjs";
import { QUICK_SERVICES, visibleKeys, cleanOrder } from "../api/_lib/graphics.mjs";

let h;
before(async () => { h = await startHarness(); });
after(async () => { await h.close(); });
const signed = (obj) => { const body = JSON.stringify(obj); return [body, { "content-type": "application/json", "x-paystack-signature": createHmac("sha512", PAYSTACK_KEY).update(body).digest("hex") }]; };
const naira = (n) => "₦" + n.toLocaleString("en-NG");

test("catalog: unique keys, a guide for each, prices on the pages, new ones start hidden", () => {
  const keys = QUICK_SERVICES.map((s) => s.key);
  assert.equal(new Set(keys).size, keys.length);
  for (const s of QUICK_SERVICES) {
    assert.ok(s.guide.length >= 3, `${s.key} guide`);
    const page = readFileSync(join(ROOT, `${s.page}.html`), "utf8");
    assert.ok(page.includes(`<option value="${s.interest.replace("&", "&amp;")}" data-svc="${s.key}"`), `${s.key} in the ${s.page} form`);
    assert.match(page, new RegExp(`<article[^>]*data-svc="${s.key}"`), `${s.key} card`);
    if (!s.quote) assert.ok(page.includes(naira(s.price)), `${s.key} price`);
  }
  assert.deepEqual(visibleKeys({}), ["flyer", "social", "card", "logo", "brand", "custom"]);
  assert.deepEqual(visibleKeys({ svc_visible: "none" }), []);
  assert.deepEqual(visibleKeys({ svc_visible: "cv,maps,nope" }), ["maps", "cv"]);
});

test("switches: hidden services can't be ordered; switched on, a yearly one adds its renewal once paid", async () => {
  let g = await h.call("GET", "/api/order");
  assert.equal(g.status, 200); assert.equal(g.json.pages.services, false); assert.ok(!g.json.visible.includes("minisite"));
  const order = { name: "Bola", contact: "08022223333", email: "bola@example.com", service: "Mini website", words: "Bola Cakes, cakes and small chops in Ibadan" };
  assert.equal((await h.call("POST", "/api/order", order)).status, 400, "hidden: refused");

  const set = await h.action({ action: "settings", settings: { svc_visible: "flyer,minisite,cv" } });
  assert.equal(set.status, 200, set.text);
  g = await h.call("GET", "/api/order");
  assert.deepEqual(g.json.visible, ["flyer", "cv", "minisite"]); assert.equal(g.json.pages.services, true);
  assert.equal((await h.call("POST", "/api/order", { ...order, service: "Logo design" })).status, 400, "logo now switched off");
  assert.equal((await h.call("GET", "/services")).status, 200);

  const all = await h.admin("GET", "/api/requests?view=all");
  assert.equal(all.json.quick.length, QUICK_SERVICES.length, "admin gets the catalog with guides");

  const res = await h.call("POST", "/api/order", order);
  assert.equal(res.status, 200, res.text);
  const id = Number(res.json.ref.replace(/\D/g, ""));
  let r = await h.row(id);
  assert.equal(r.source, "service"); assert.equal(r.quote_amount, 10000); assert.equal(r.deposit_pct, 100);
  assert.match(r.details, /ORDER: Mini website \(₦10,000, then ₦5,000 a year\)/);
  assert.doesNotMatch(r.details, /Size/);

  const t = new URL("http://x" + res.json.pay).searchParams.get("t");
  const start = await h.call("POST", "/api/pay", { agree: true, t, email: "bola@example.com", for: "deposit" });
  assert.equal(start.status, 200, start.text);
  const [body, headers] = signed({ event: "charge.success", data: { reference: new URL(start.json.url).searchParams.get("ref") } });
  assert.equal((await h.call("POST", "/api/paystack-webhook", body, headers)).status, 200);
  r = await h.row(id);
  assert.equal(r.status, "won"); assert.equal(r.brief_token, null);
  assert.equal(r.services.length, 1);
  assert.equal(r.services[0].name, "Mini website"); assert.equal(r.services[0].amount, 5000); assert.equal(r.services[0].period, "yearly");
  assert.ok(r.services[0].next_due > r.services[0].started);

  await h.action({ action: "settings", settings: { svc_visible: "none" } });
  assert.deepEqual((await h.call("GET", "/api/order")).json.visible, []);
  assert.equal((await h.call("POST", "/api/design", { ...order, service: "Flyer design" })).status, 400, "all off");
});

test("extras add to the price; seasonal packs only in season; paid order gets a promised date and a tracker", async () => {
  const { inSeason, QUICK_SERVICES: Q, orderTotal, addWorkdays } = await import("../api/_lib/graphics.mjs");
  const xmas = Q.find((s) => s.key === "xmas");
  assert.equal(inSeason(xmas, "2026-12-20"), true); assert.equal(inSeason(xmas, "2027-01-05"), true); assert.equal(inSeason(xmas, "2027-02-01"), false);
  assert.equal(orderTotal(Q.find((s) => s.key === "logo"), ["express"]).total, 20000, "logo has no same-day option");
  assert.equal(addWorkdays("2026-11-27", 1), "2026-11-30", "Friday + 1 working day = Monday");

  await h.action({ action: "settings", settings: { svc_visible: "flyer,easter" } });
  assert.deepEqual((await h.call("GET", "/api/order")).json.visible.includes("easter"), false, "Easter pack hidden out of season");

  const res = await h.call("POST", "/api/order", { name: "Ife", contact: "08077778888", email: "ife@example.com", service: "Flyer design",
    words: "Ife Fabrics: new Ankara arrivals this week", extras: ["animated", "bogus"],
    samples: [{ url: "https://example.com/liked.jpg", name: "liked.jpg" }, { url: "javascript:alert(1)", name: "bad" }, { url: "https://example.com/3.jpg", name: "3" }] });
  assert.equal(res.status, 200, res.text);
  assert.match(res.json.track, /^\/track\?t=/);
  const id = Number(res.json.ref.replace(/\D/g, ""));
  let r = await h.row(id);
  assert.equal(r.quote_amount, 8000, "₦5,000 + ₦3,000 animated");
  assert.match(r.details, /Extras: Animated WhatsApp status version \(\+₦3,000\) · Total ₦8,000/);
  assert.match(r.details, /Style samples they like \(1\)/);
  assert.match(r.details, /^◦ liked\.jpg: https:\/\/example\.com\/liked\.jpg$/m);
  assert.doesNotMatch(r.details, /javascript:|3\.jpg/);

  let page = await h.call("GET", res.json.track);
  assert.equal(page.status, 200); assert.match(page.text, /Order received/); assert.match(page.text, /Pay ₦8,000 now/);

  const t = new URL("http://x" + res.json.pay).searchParams.get("t");
  const start = await h.call("POST", "/api/pay", { agree: true, t, email: "ife@example.com", for: "deposit" });
  const [body, headers] = signed({ event: "charge.success", data: { reference: new URL(start.json.url).searchParams.get("ref") } });
  await h.call("POST", "/api/paystack-webhook", body, headers);
  r = await h.row(id);
  assert.equal(r.status, "won"); assert.match(r.deliver_by, /^\d{4}-\d{2}-\d{2}$/);
  assert.doesNotMatch((await h.call("GET", res.json.track)).text, /Pay ₦/, "no pay button once paid");

  assert.equal((await h.call("PATCH", "/api/requests", { id, job_stage: "nonsense" }, { authorization: "Bearer testpassword123" })).status, 400);
  // Delivered late -> note about 20% off next order
  await h.call("PATCH", "/api/requests", { id, deliver_by: "2026-01-02" }, { authorization: "Bearer testpassword123" });
  const done = await h.call("PATCH", "/api/requests", { id, job_stage: "done" }, { authorization: "Bearer testpassword123" });
  assert.equal(done.status, 200, done.text);
  r = await h.row(id);
  assert.equal(r.job_stage, "done"); assert.match(r.notes, /owes 20% off their next order/);
  page = await h.call("GET", res.json.track);
  assert.match(page.text, /Delivered/);
  assert.equal((await h.call("GET", "/track?t=nope")).status, 404);
});

test("design form boxes: business name, phone, card name… become labelled lines; card words can be left empty", () => {
  const o = cleanOrder({ service: "Business card design", words: "", business: "SIRRADDO GLOBAL LIMITED",
    info: { person: "Adeyemo Ridwan", title: "Managing Director", phone: "08112999073", bizmail: "info@sirraddo.com.ng", address: "Iwo Road, Ibadan", junk: "x" } });
  assert.match(o.details, /^Business name: SIRRADDO GLOBAL LIMITED$/m);
  assert.match(o.details, /^Name on card: Adeyemo Ridwan$/m);
  assert.match(o.details, /^Job title: Managing Director$/m);
  assert.match(o.details, /^Phone on design: 08112999073$/m);
  assert.match(o.details, /^Email on design: info@sirraddo.com.ng$/m);
  assert.ok(!/junk|Anything else/.test(o.details));
  assert.throws(() => cleanOrder({ service: "Flyer design", words: "" }), /Words to put on it/);
});

test("tracker: order again, referral ₦1,000 off, reviews need approval before showing", async () => {
  await h.action({ action: "settings", settings: { svc_visible: "flyer,card" } });
  const a = await h.call("POST", "/api/order", { name: "Bola Ade", contact: "08011112222", email: "bola@example.com", service: "Business card design", words: "",
    business: "Bola Prints", info: { person: "Bola Ade", title: "CEO", phone: "08011112222" } }, { "x-forwarded-for": "10.9.0.1" });
  assert.equal(a.status, 200, a.text);
  const ta = a.json.track.split("t=")[1], idA = Number(a.json.ref.replace(/\D/g, ""));
  const again = await h.call("GET", "/api/order?again=" + ta);
  assert.equal(again.json.service, "Business card design"); assert.equal(again.json.business, "Bola Prints"); assert.equal(again.json.info.title, "CEO");

  // Referral only from a paying customer, never yourself
  const unpaid = await h.call("POST", "/api/order", { name: "Tolu", contact: "08033334444", email: "t@example.com", service: "Flyer design", words: "Grand opening this Saturday", ref: a.json.ref }, { "x-forwarded-for": "10.9.0.2" });
  assert.equal((await h.row(Number(unpaid.json.ref.replace(/\D/g, "")))).quote_amount, 5000, "no discount: referrer hasn't paid");
  await h.sql(`UPDATE customer_requests SET payments = '[{"amount":5000}]'::jsonb WHERE id = $1`, [idA]);
  const friend = await h.call("POST", "/api/order", { name: "Kemi", contact: "08055556666", email: "k@example.com", service: "Flyer design", words: "Cake sale this weekend", ref: a.json.ref }, { "x-forwarded-for": "10.9.0.3" });
  const rowF = await h.row(Number(friend.json.ref.replace(/\D/g, "")));
  assert.equal(rowF.quote_amount, 4000); assert.match(rowF.details, /Referred by: SGL-\d+ \(₦1,000 off/);
  assert.match((await h.row(idA)).notes || "", /Referral: owes ₦1,000 off/);
  const self = await h.call("POST", "/api/order", { name: "Bola", contact: "+2348011112222", email: "b2@example.com", service: "Flyer design", words: "My own flyer please", ref: a.json.ref }, { "x-forwarded-for": "10.9.0.4" });
  assert.equal((await h.row(Number(self.json.ref.replace(/\D/g, "")))).quote_amount, 5000, "can't refer yourself");

  // Reviews
  assert.equal((await h.call("POST", "/api/order", { action: "review", t: ta, stars: 9 })).status, 400);
  assert.equal((await h.call("POST", "/api/order", { action: "review", t: ta, stars: 5, text: "Lovely cards <b>!" })).status, 200);
  assert.equal((await h.call("POST", "/api/order", { action: "review", t: ta, stars: 4 })).status, 409, "one review per order");
  assert.equal((await h.call("GET", "/api/order")).json.reviews.length, 0, "not shown until approved");
  const list = await h.action({ action: "sc_reviews" });
  const rid = list.json.reviews[0].id;
  await h.action({ action: "sc_review_set", id: rid, do: "approve" });
  const pub = (await h.call("GET", "/api/order")).json.reviews;
  assert.equal(pub.length, 1); assert.equal(pub[0].name, "Bola"); assert.doesNotMatch(pub[0].text, /</); assert.equal(pub[0].req, undefined, "no internal ids");
});

test("Mini website order keeps up to 20 photos; other designs 6", async () => {
  await h.action({ action: "settings", settings: { svc_visible: "flyer,minisite" } });
  const files = Array.from({ length: 25 }, (_, i) => ({ url: `https://files.example.com/p${i}.jpg`, name: `p${i}.jpg` }));
  const J = { "x-forwarded-for": "198.51.100.91" };
  const m = await h.call("POST", "/api/order", { service: "Mini website", words: "Mama Put Kitchen, rice and stew, Bodija", name: "Mini Photos", contact: "08000000911", files, address: { type: "free", sub: "mamaput" } }, J);
  const f = await h.call("POST", "/api/order", { service: "Flyer design", words: "Christmas sale this weekend", name: "Flyer Photos", contact: "08000000912", files }, J);
  assert.equal(m.status, 200, m.text); assert.equal(f.status, 200, f.text);
  const rm = await h.row(Number(m.json.ref.replace(/\D/g, ""))), rf = await h.row(Number(f.json.ref.replace(/\D/g, "")));
  assert.match(rm.details, /Files \(20\):/); assert.match(rf.details, /Files \(6\):/);
});


test("Mini website web address: free (one name) or own domain (.com.ng ₦15,000 / .com ₦25,000, 2 choices) priced and saved", async () => {
  await h.action({ action: "settings", settings: { svc_visible: "flyer,minisite" } });
  const J = { "x-forwarded-for": "198.51.100.93" };
  const base = { service: "Mini website", words: "Kassy Treats, cakes and drinks, Ibadan", contact: "08000000931" };
  const none = await h.call("POST", "/api/order", { ...base, name: "No Address", address: {} }, J);
  assert.equal(none.status, 400); assert.match(none.json.error, /choose your web address/);
  assert.equal((await h.call("POST", "/api/order", { ...base, name: "Empty Free", address: { type: "free", sub: "" } }, J)).status, 400);
  const free = await h.call("POST", "/api/order", { ...base, name: "Free Addr", address: { type: "free", sub: "Kassy Treats!" } }, J);
  assert.equal(free.status, 200, free.text);
  const rf = await h.row(Number(free.json.ref.replace(/\D/g, "")));
  assert.equal(rf.quote_amount, 10000); assert.match(rf.details, /WEB ADDRESS: Free SIRRADDO address · kassytreats\.sirraddo\.com\.ng/); assert.deepEqual(rf.desk.address, { type: "free", sub: "kassytreats" });
  const own = await h.call("POST", "/api/order", { ...base, name: "Own Addr", contact: "08000000932", address: { type: "own", tld: ".com", names: ["kassytreats", "kassycakes.com"], emails: "info, sales", forward: "kassy@gmail.com" } }, J);
  assert.equal(own.status, 200, own.text);
  const ro = await h.row(Number(own.json.ref.replace(/\D/g, "")));
  assert.equal(ro.quote_amount, 35000, "₦10,000 + ₦25,000");
  assert.match(ro.details, /1st choice: kassytreats\.com · 2nd choice: kassycakes\.com · Email names: info, sales · Forward emails to: kassy@gmail\.com/);
  assert.equal(ro.desk.address.price, 25000); assert.ok(ro.desk.lines.some((l) => /Own domain \(\.com\)/.test(l.label) && l.amount === 25000));
  const ng = await h.call("POST", "/api/order", { ...base, name: "Own Ng", contact: "08000000933", address: { type: "own", tld: ".com.ng", names: ["bolacakes"] } }, J);
  assert.equal((await h.row(Number(ng.json.ref.replace(/\D/g, "")))).quote_amount, 25000, "₦10,000 + ₦15,000");
  // Paid: the yearly domain renewal is added next to the Mini website one.
  const id = Number(own.json.ref.replace(/\D/g, ""));
  await h.admin("PATCH", "/api/requests", { id, payments: [{ amount: 35000, date: "2026-12-17" }] });
  const sv = (await h.row(id)).services || [];
  assert.ok(sv.some((x) => x.name === "Mini website" && x.amount === 5000)); assert.ok(sv.some((x) => /Own domain \(\.com\)/.test(x.name) && x.amount === 25000 && x.period === "yearly"));
  // Other services don't ask for an address.
  assert.equal((await h.call("POST", "/api/order", { service: "Flyer design", words: "Christmas promo this weekend", name: "Flyer No Addr", contact: "08000000934" }, J)).status, 200);
});

test("handover pack: a free .sirraddo.com.ng address never says it was registered or expires", async () => {
  const { handoverAuto } = await import("../api/_lib/docs.mjs");
  const free = handoverAuto({ interest: "Mini website", live_on: "2026-12-01", hosting: { sub: "kassytreats", domain: "kassytreats.sirraddo.com.ng" } }, { default_registrar: "Whogohost" });
  assert.equal(free.registrar, undefined); assert.equal(free.domain_expires, undefined);
  const own = handoverAuto({ interest: "Mini website", live_on: "2026-12-01", hosting: { domain: "kassytreats.com.ng" } }, { default_registrar: "Whogohost" });
  assert.equal(own.registrar, "Whogohost"); assert.equal(own.domain_expires, "2027-12-01");
  // No mailboxes on a free address, so no logins in the pack even if the box was ticked before.
  assert.equal(handoverAuto({ handover: { has_logins: true }, hosting: { sub: "kassytreats", domain: "kassytreats.sirraddo.com.ng" } }).has_logins, false);
  assert.equal(handoverAuto({ handover: { has_logins: true }, hosting: { domain: "kassytreats.com.ng" } }).has_logins, true);
});

test("handover pack: a free address never promises a domain they own, a transfer code or business email", async () => {
  const { buildDoc } = await import("../api/_lib/docs.mjs");
  const base = { id: 7, name: "Kassy", interest: "Mini website", status: "won", website_url: "https://kassytreats.sirraddo.com.ng", live_on: "2026-12-01", renewal_amount: 5000, quote_amount: 10000, payments: [{ amount: 10000 }] };
  const html = (x) => { const d = buildDoc(x, "handover", {}); return typeof d === "string" ? d : d.html || JSON.stringify(d); };
  const free = html({ ...base, hosting: { sub: "kassytreats", domain: "kassytreats.sirraddo.com.ng" } });
  assert.doesNotMatch(free, /domain transfer code|Your domain name|Domain, hosting, SSL/);
  assert.match(free, /can't be transferred/);
  assert.match(free, /keeps your free web address, hosting, SSL certificate and backups running/); assert.doesNotMatch(free, /keeps your domain, hosting/);
  const own = html({ ...base, website_url: "https://kassytreats.com.ng", hosting: { domain: "kassytreats.com.ng" } });
  assert.match(own, /domain transfer code/); assert.match(own, /keeps your domain, hosting, SSL certificate, business email/); assert.match(own, /Domain, hosting, SSL/);
});

test("free address: the form checks a name is free, suggests others, and a taken name can't be ordered", async () => {
  await h.action({ action: "settings", settings: { svc_visible: "flyer,minisite" } });
  const J = { "x-forwarded-for": "198.51.100.95" };
  const chk = (sub) => h.call("POST", "/api/order", { action: "address_check", sub }, J);
  assert.equal((await chk("brightbakes")).json.ok, true);
  assert.match((await chk("ab")).json.error, /at least 3/);
  assert.match((await chk("admin")).json.error, /kept for SIRRADDO/);
  const base = { service: "Mini website", words: "Bright Bakes, cakes, Ibadan", contact: "08000000951" };
  const first = await h.call("POST", "/api/order", { ...base, name: "First Bright", address: { type: "free", sub: "brightbakes" } }, J);
  assert.equal(first.status, 200, first.text);
  const taken = (await chk("brightbakes")).json;
  assert.equal(taken.ok, false); assert.match(taken.error, /already taken/); assert.ok(taken.suggestions.length >= 1 && !taken.suggestions.includes("brightbakes"));
  const second = await h.call("POST", "/api/order", { ...base, name: "Second Bright", contact: "08000000952", address: { type: "free", sub: "BrightBakes" } }, J);
  assert.equal(second.status, 400); assert.match(second.json.error, /already taken/);
  // A live site holds its name too.
  await h.sql(`UPDATE customer_requests SET hosting = '{"domain":"livebakes.sirraddo.com.ng","sub":true}'::jsonb WHERE id = $1`, [Number(first.json.ref.replace(/\D/g, ""))]);
  assert.equal((await chk("livebakes")).json.ok, false);
  // An order that was lost frees its name again.
  await h.sql(`UPDATE customer_requests SET status = 'lost', hosting = '{}'::jsonb WHERE id = $1`, [Number(first.json.ref.replace(/\D/g, ""))]);
  assert.equal((await chk("brightbakes")).json.ok, true);
});

test("✨ suggestions: only boxes we allow, need the business first, options cleaned to the right shape", async () => {
  const SG = await import("../api/_lib/suggest.mjs");
  assert.ok(SG.SUGGEST.tagline && SG.SUGGEST.colours && SG.SUGGEST.services && !SG.SUGGEST.testimonials, "never suggests reviews");
  assert.match((await SG.suggestFor("tagline", {})).error, /business name first/);
  assert.match((await SG.suggestFor("tagline", { business_name: "AB Ventures" })).error, /what your business does/);
  assert.match((await SG.suggestFor("gbp_area", { business_name: "Kassy Treats" })).error, /address/);
  assert.match((await SG.suggestFor("description", { business_name: "Kassy Treats" })).error, /few words about what you do/);
  const ctx = SG.contextFrom({ business_name: "Kassy Treats & More", description: "Cakes and small chops", services: [{ name: "Birthday cakes" }], address: "Bodija, Ibadan" });
  assert.match(ctx, /Kassy Treats/); assert.match(ctx, /Birthday cakes/); assert.match(ctx, /Bodija/);
  assert.deepEqual(SG.cleanOptions("domain_ideas", SG.SUGGEST.domain_ideas, [{ value: "https://www.KassyTreats.com.ng" }, { value: "kassy treats.com.ng" }, { value: "kassytreats.com.ng" }]), [{ value: "kassytreats.com.ng" }]);
  assert.deepEqual(SG.cleanOptions("email_names", SG.SUGGEST.email_names, [{ value: "Orders@kassy.com" }, { value: "info" }]), [{ value: "orders@" }, { value: "info@" }]);
  assert.deepEqual(SG.cleanOptions("colours", SG.SUGGEST.colours, [{ value: "pink and gold", hex: ["#F4A7B9", "#D4A017", "red"] }])[0].hex, ["#F4A7B9", "#D4A017"]);
  assert.deepEqual(SG.cleanOptions("services", SG.SUGGEST.services, [{ name: "Birthday cakes", details: "Custom cakes" }, { name: "birthday cakes" }]), [{ name: "Birthday cakes", details: "Custom cakes" }]);
  // The design order form only offers colours and slogans, rate-limited.
  const J = { "x-forwarded-for": "198.51.100.140" };
  assert.equal((await h.call("POST", "/api/order", { action: "suggest", field: "description", business: "X" }, J)).status, 400);
  assert.match((await h.call("POST", "/api/order", { action: "suggest", field: "colours", business: "" }, J)).json.error, /business name first/);
});

test("✨ services form ideas: allowed boxes only, and the service is never mistaken for the business type", async () => {
  const SG = await import("../api/_lib/suggest.mjs");
  assert.ok(SG.SUGGEST.wa_about && SG.SUGGEST.post_ideas);
  const ctx = SG.contextFrom({ business: "Kassy Treats", notes: "Cakes and small chops in Bodija", for: "Mini website" });
  assert.match(ctx, /This is for their order of: Mini website/); assert.doesNotMatch(ctx, /Type of business: Mini website/);
  assert.match((await SG.suggestFor("tagline", { business: "AB Ventures", for: "Mini website" })).error, /what your business does/);
  assert.equal(SG.cleanOptions("wa_about", SG.SUGGEST.wa_about, [{ value: "x".repeat(200) }])[0].value.length, 50); // WhatsApp About limit
  const J = { "x-forwarded-for": "198.51.100.141" };
  assert.equal((await h.call("POST", "/api/order", { action: "suggest", field: "services", business: "X" }, J)).status, 400);
  assert.match((await h.call("POST", "/api/order", { action: "suggest", field: "gbp_category", business: "" }, J)).json.error, /business name first/);
  const page = await (await fetch(h.base + "/services")).text();
  for (const f of ["tagline", "hours", "gbp_category", "wa_about", "domain_ideas_any", "post_ideas"]) assert.match(page, new RegExp(`data-suggest="${f}"`));
});

test("📞 business phone: new number everywhere, and Admin → Settings can change it for pages and emails", async () => {
  const B = await import("../api/_lib/bizphone.mjs");
  assert.equal(B.DEFAULT_PHONE, "09011653172");
  assert.equal(B.normPhone("+234 812 345 6789"), "08123456789"); assert.equal(B.normPhone("12345"), "");
  const t = 'Call 0901 165 3172 or +234 901 165 3172, <a href="https://wa.me/2349011653172">WA</a> tel:+2349011653172 (09011653172)';
  assert.equal(B.swapPhone(t, "08123456789"), 'Call 0812 345 6789 or +234 812 345 6789, <a href="https://wa.me/2348123456789">WA</a> tel:+2348123456789 (08123456789)');
  assert.equal(B.swapPhone(t, ""), t);
  const home = await (await fetch(h.base + "/")).text();
  assert.match(home, /wa\.me\/2349011653172/); assert.doesNotMatch(home, /8167550937|816 755 0937/);
  assert.match((await h.action({ action: "settings", settings: { business_phone: "0900" } })).json.error, /doesn't look right/);
  const ok = await h.action({ action: "settings", settings: { business_phone: "+234 812 345 6789" } });
  assert.equal(ok.json.settings.business_phone, "08123456789");
  B.resetPhoneCache(); assert.equal(await B.currentPhone(), "08123456789");
  await h.action({ action: "settings", settings: { business_phone: "" } }); B.resetPhoneCache();
});

test("🏁 professional basics: home-screen icons, breadcrumbs, fresh CSS/JS after a phone change", async () => {
  const B = await import("../api/_lib/bizphone.mjs");
  assert.equal(B.swapPhone('<script src="/assets/chat.js?v=abc123ef" defer>', "08123456789"), '<script src="/assets/chat.js?v=abc123ef-6789" defer>');
  const help = await (await fetch(h.base + "/help")).text();
  assert.match(help, /rel="manifest" href="\/assets\/site\.webmanifest"/); assert.match(help, /apple-touch-icon/);
  assert.match(help, /"@type":"BreadcrumbList"/);
  const admin = await (await fetch(h.base + "/admin")).text();
  assert.match(admin, /admin\.webmanifest/); assert.doesNotMatch(admin, /site\.webmanifest/);
  const m = JSON.parse(await (await fetch(h.base + "/assets/site.webmanifest")).text());
  assert.equal(m.short_name, "SIRRADDO"); assert.ok(m.icons.some((i) => i.purpose === "maskable"));
});

test("🛡️ script protection: policy, admin switch, blocked list, and the one-page preview from its own address", async () => {
  const C = await import("../api/_lib/csp.mjs");
  assert.match(C.POLICY, /script-src 'self' https:\/\/accounts\.google\.com;/); assert.doesNotMatch(C.POLICY, /script-src[^;]*unsafe-inline/);
  assert.equal(C.cspHeader("off"), null); assert.equal(C.cspHeader("report")[0], "content-security-policy-report-only");
  assert.match((await h.action({ action: "settings", settings: { csp_mode: "maybe" } })).json.error, /on, report or off/);
  await h.call("POST", "/api/site?csp=1", { "csp-report": { "violated-directive": "script-src-elem", "blocked-uri": "https://evil.example/x.js?token=secret", "document-uri": "https://www.sirraddo.com.ng/pay?t=private" } });
  const r = (await h.action({ action: "csp_reports" })).json;
  assert.equal(r.reports[0].blocked, "https://evil.example/x.js"); assert.equal(r.reports[0].page, "https://www.sirraddo.com.ng/pay", "no query strings kept");
  assert.equal((await h.action({ action: "csp_reports", clear: true })).json.reports.length, 0);
  const pv = await h.call("POST", "/api/order", { action: "site_preview", kind: "minisite", business: "Kassy Treats", contact: "08000000000", words: "Cakes\nBirthday cake ₦18,000" });
  assert.match(pv.json.url, /^\/api\/order\?pv=/);
  const page = await h.call("GET", pv.json.url); assert.equal(page.status, 200); assert.match(page.text, /Kassy Treats/);
  assert.equal((await h.call("GET", "/api/order?pv=nope")).status, 404);
  const home = await (await fetch(h.base + "/")).text(); assert.doesNotMatch(home, /<script>\s/, "no inline scripts on our pages");
});

test("🔍 delivery check: finds placeholders, wrong numbers, dead links and SEO gaps with where and how to fix", async () => {
  process.env.SITECHECK_NO_PAGESPEED = "1";
  const PC = await import("../api/_lib/procheck.mjs");
  const page = (title, body, extra = "") => `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title>${extra}</head><body>${body}</body></html>`;
  const words = "We bake fresh cakes, small chops and pastries for birthdays, weddings and office parties across Ibadan. ".repeat(6);
  const r = await PC.proCheck({ ai: false, row: { interest: "Business website", brief: { business_name: "Kassy Treats", phone: "08123456789" } }, files: { "robots.txt": "User-agent: *\nDisallow: /" },
    pages: [{ name: "index.html", html: page("Kassy Treats", `<h1>Kassy Treats</h1><p>${words} [ADD: opening hours]</p><a href="#">Order now</a><a href="https://wa.me/08000000000">WhatsApp</a><a href="about.html">About</a><img src="a.jpg">`) },
            { name: "contact.html", html: page("Kassy Treats", `<h1>Contact</h1><p>${words}</p><a href="tel:+234800">Call</a><form><input name="phone" placeholder="Phone"></form>`) }] });
  const k = new Set(r.findings.map((f) => f.key));
  for (const key of ["placeholder", "sample_phone", "dead_link", "bad_wa", "bad_tel", "brief_phone", "title_dup", "desc", "broken_page", "robots_block", "alt", "labels", "privacy"]) assert.ok(k.has(key), key);
  const ph = r.findings.find((f) => f.key === "placeholder");
  assert.match(ph.where[0], /Home: an \[ADD: …\] note/); assert.match(ph.place, /Website text/);
  assert.equal(r.ready, false); assert.ok(r.score < 50); assert.match(r.verdict, /Not ready/);
  // A clean page passes those.
  const good = await PC.proCheck({ ai: false, pages: [{ name: "index.html", html: page("Kassy Treats | Cakes and small chops in Ibadan", `<h1>Kassy Treats</h1><p>${words} Bodija, Ibadan. Open Mon–Sat 8am–6pm.</p><a href="https://wa.me/2348123456789">WhatsApp</a>`, `<meta name="description" content="Fresh cakes, small chops and pastries for birthdays, weddings and parties in Bodija, Ibadan. Order on WhatsApp."><meta property="og:title" content="Kassy Treats"><meta property="og:image" content="https://x/og.jpg"><link rel="icon" href="/i.png"><script type="application/ld+json">{"@type":"Bakery"}</script>`) }] });
  assert.equal(good.counts.must, 0, JSON.stringify(good.findings.filter((f) => f.sev === "must")));
  // Admin: our own job (from what we deliver) and any address.
  const brief = { business_name: "Tola Fabrics", whatsapp: "08031112222", products: [{ name: "Ankara 6 yards", price: "₦12,500" }] };
  const id = (await h.action({ action: "create", name: "Tola Ade", contact: "08031112222", interest: "Online Store", email: "tola@gmail.com" })).json.id;
  assert.match((await h.action({ action: "procheck", id })).json.error, /website text first/);
  await h.sql(`UPDATE customer_requests SET brief = $1::jsonb, draft_md = $2 WHERE id = $3`, [JSON.stringify(brief), "# Website text\n## Page: Home\n### Hero\nFabrics [ADD: years in business]\nIbadan.\n## Page: Shop\n### Products\nOur fabrics.", id]);
  const run = (await h.action({ action: "procheck", id })).json.result;
  assert.ok(run.findings.some((f) => f.key === "placeholder" && /Website text/.test(f.place)));
  assert.ok(run.findings.some((f) => f.key === "refunds"), "store without a refund policy");
  assert.equal((await h.action({ action: "procheck_get", id })).json.result.score, run.score, "saved for next time");
});

test("🔍 delivery check: no false alarms for normal wording, examples, free plans or hidden notes; empty sections unlinked", async () => {
  const PC = await import("../api/_lib/procheck.mjs");
  const words = "We design flyers, menus and websites for businesses across Ibadan and all of Nigeria, fast and at fair prices. ".repeat(6);
  const html = `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width"><title>Websites and flyers in Ibadan | SIRRADDO</title></head><body><h1>Hi</h1><p>${words} We use your business name in the design. Addresses like info@yourbusiness.com.ng forward to you. Pricing: Free ₦0, Pro ₦2,000.</p><p class="x" hidden>New services are coming soon.</p></body></html>`;
  const r = await PC.proCheck({ ai: false, pages: [{ name: "index.html", html }, { name: "/design-samples", path: "/design-samples", html: html.replace("Hi", "Samples").replace("</p>", " Call 08000000000.</p>") }] });
  const keys = r.findings.map((f) => f.key);
  for (const k of ["placeholder", "sample_phone", "price_zero", "coming_soon"]) assert.ok(!keys.includes(k), k);
  const E = await import("../api/_lib/emptylinks.mjs");
  const page = `<ul><li><a href="/templates">Template shop</a></li><li><a href="/tools">Tools</a></li></ul><p>More: <a href="/templates">Template shop</a> · <a href="/bulk">Bulk packages</a> · <a href="/tools">Free tools</a></p><url><loc>https://x/templates</loc><priority>0.5</priority></url>`;
  const out = E.hideLinks(page, ["templates"]);
  assert.doesNotMatch(out, /templates/); assert.match(out, /<a href="\/bulk">Bulk packages<\/a> · <a href="\/tools">/);
});

test("🔍 delivery check fixes: spelling corrected everywhere the site is built from; Google titles placed under their page", async () => {
  const brief = { business_name: "Kassy Treats", whatsapp: "08031112233", services: [{ name: "Smal Chops", price: "₦5,000" }] };
  const id = (await h.action({ action: "create", name: "Kassy", contact: "08031112233", interest: "Mini website" })).json.id;
  await h.sql(`UPDATE customer_requests SET brief = $1::jsonb, draft_md = $2 WHERE id = $3`, [JSON.stringify(brief), "# Website text\n## Page: Home\n### Menu\nSmal Chops for parties.", id]);
  const out = (await h.action({ action: "procheck_fix", id, auto: { kind: "spelling", pairs: [{ wrong: "Smal Chops", right: "Small Chops" }, { wrong: 'a"b', right: "x" }] } })).json;
  assert.equal(out.fixed, 1); assert.match(out.note, /Corrected 1/);
  const [row] = await h.sql(`SELECT draft_md, brief FROM customer_requests WHERE id = $1`, [id]);
  assert.match(row.draft_md, /Small Chops for parties/); assert.equal(row.brief.services[0].name, "Small Chops");
  assert.match((await h.action({ action: "procheck_fix", id, auto: { kind: "nope" } })).json.error, /can't be fixed automatically/);
  const shrink = (await h.action({ action: "procheck_fix", id, auto: { kind: "shrink", urls: ["https://elsewhere.com/a.png"] } })).json;
  assert.equal(shrink.fixed, 0, "only photos we store");
  const PC = await import("../api/_lib/procheck.mjs");
  const md = PC.setPageSeo("## Page: Home\n**SEO title:** Old\n### Hero\nHi\n## Page: About\n### Us\nText", "Home", "Kassy Treats | Cakes in Ibadan", "Fresh cakes and small chops in Bodija, Ibadan. Order on WhatsApp today.");
  assert.match(md, /^## Page: Home\n\*\*SEO title:\*\* Kassy Treats \| Cakes in Ibadan\n\*\*Meta description:\*\* Fresh cakes/); assert.doesNotMatch(md, /Old/); assert.match(md, /## Page: About\n### Us/);
});

test("🔍 delivery check for every order: setup steps to tick, designs need files, gaps removed, deliver waits for it", async () => {
  const maps = (await h.action({ action: "create", name: "Ade", contact: "08031110001", interest: "Google Maps listing" })).json.id;
  const r1 = (await h.action({ action: "procheck", id: maps })).json.result;
  assert.equal(r1.kind, "work"); assert.ok(r1.plan.steps.length >= 4); assert.equal(r1.findings[0].key, "steps"); assert.equal(r1.ready, false);
  const all = Object.fromEntries(r1.plan.steps.map((_, i) => [i, true]));
  const r2 = (await h.action({ action: "procheck", id: maps, ticks: all })).json.result;
  assert.equal(r2.counts.must, 0); assert.equal(r2.ready, true);
  assert.deepEqual(Object.keys((await h.action({ action: "procheck_get", id: maps })).json.result.ticks).length, r1.plan.steps.length, "ticks kept");
  const flyer = (await h.action({ action: "create", name: "Bisi", contact: "08031110002", interest: "Flyer design" })).json.id;
  const r3 = (await h.action({ action: "procheck", id: flyer })).json.result;
  assert.equal(r3.findings[0].key, "no_files"); assert.equal(r3.findings[0].go, "desk");
  const dom = (await h.action({ action: "create", name: "Chi", contact: "08031110003", interest: "Domain + business email" })).json.id;
  const r4 = (await h.action({ action: "procheck", id: dom })).json.result;
  assert.ok(r4.plan.domain); assert.ok(r4.findings.some((f) => f.key === "no_domain"));
  // [ADD: …] gaps removed in one tap.
  const site = (await h.action({ action: "create", name: "Dayo", contact: "08031110004", interest: "Business website" })).json.id;
  await h.sql(`UPDATE customer_requests SET brief = $1::jsonb, draft_md = $2 WHERE id = $3`, [JSON.stringify({ business_name: "Dayo Prints" }), "## Page: Home\n### About\nWe print fast. We started in [ADD: year]. Call us.", site]);
  const g = (await h.action({ action: "procheck_fix", id: site, auto: { kind: "gaps" } })).json;
  assert.equal(g.fixed, 1);
  const [row] = await h.sql(`SELECT draft_md FROM customer_requests WHERE id = $1`, [site]);
  assert.doesNotMatch(row.draft_md, /\[ADD/); assert.match(row.draft_md, /We print fast\./);
});

test("🔍 delivery check: big photos made smaller and swapped everywhere; reasons shown when it can't", async () => {
  const { putFile } = await import("../api/_lib/platform.mjs");
  const { execFileSync } = await import("node:child_process");
  let bin = ""; try { bin = (await import("ffmpeg-static")).default; } catch {}
  const id = (await h.action({ action: "create", name: "Photo Test", contact: "08031119999", interest: "Business website" })).json.id;
  const none = (await h.action({ action: "procheck_fix", id, auto: { kind: "shrink", urls: ["https://elsewhere.com/x/a.png"] } })).json;
  assert.equal(none.fixed, 0); assert.match(none.note, /a\.png: couldn.t be opened/);
  if (!bin) return;
  const fs = await import("node:fs"), os = await import("node:os"), path = await import("node:path");
  const f = path.join(os.tmpdir(), "big-" + Date.now() + ".png");
  execFileSync(bin, ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "testsrc2=s=1800x1200:d=1", "-frames:v", "1", f]);
  const { url } = await putFile(`brief/${id}/big.png`, fs.readFileSync(f), { contentType: "image/png" });
  await h.sql(`UPDATE customer_requests SET brief = $1::jsonb, draft_md = 'x' WHERE id = $2`, [JSON.stringify({ business_name: "P", photos: [{ url }] }), id]);
  const r = (await h.action({ action: "procheck_fix", id, auto: { kind: "shrink", urls: [url] } })).json;
  assert.equal(r.fixed, 1, r.note); assert.match(r.note, /Made 1 photo smaller/);
  const [row] = await h.sql(`SELECT brief FROM customer_requests WHERE id = $1`, [id]);
  assert.notEqual(row.brief.photos[0].url, url, "every reference now points to the smaller copy");
});

test("🔍 delivery check: details corrected in the check (no form needed); photos found in order files too", async () => {
  const id = (await h.action({ action: "create", name: "Mini", contact: "08031118888", interest: "Mini website" })).json.id;
  await h.sql(`UPDATE customer_requests SET brief = $1::jsonb, brief_files = $2::jsonb, draft_md = $3 WHERE id = $4`, [JSON.stringify({ business_name: "Mini Bakes" }), JSON.stringify({ photos: ["https://x/files/a.png"] }), "## Page: Home\n### Hero\nCakes in Ibadan.", id]);
  const r = (await h.action({ action: "procheck", id })).json.result;
  const hours = r.findings.find((f) => f.key === "hours");
  assert.ok(hours.edit && hours.edit[0].key === "hours"); assert.match(hours.place, /Right here/);
  const s = (await h.action({ action: "procheck_fix", id, auto: { kind: "details", values: { hours: "Mon–Sat 8am–7pm", evil: "x" } } })).json;
  assert.equal(s.fixed, 1);
  const [row] = await h.sql(`SELECT brief FROM customer_requests WHERE id = $1`, [id]);
  assert.equal(row.brief.hours, "Mon–Sat 8am–7pm"); assert.equal(row.brief.evil, undefined); assert.equal(row.brief.business_name, "Mini Bakes");
});
