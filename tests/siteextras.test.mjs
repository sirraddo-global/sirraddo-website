// Basket words fit each business (only food "orders"), hotel/clinic pick buttons, property enquiries,
// photos picked on the project form's service rows, and My Store editing contacts + socials.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startHarness } from "./harness.mjs";
import { buildSiteModel, renderPage, basketWords } from "../api/_lib/sitegen.mjs";

let h;
before(async () => { h = await startHarness(); });
after(async () => { await h.close(); });
const J = { "content-type": "application/json" };
const page = (brief, slug = "index", files = {}) => {
  const site = buildSiteModel({ id: 21, interest: "Business website", name: "X", business: "X", contact: "08000000000", created_at: "2026-12-01", brief_files: files, hosting: {},
    brief: { phone: "08000000000", whatsapp: "08000000000", ...brief }, draft_md: "# Website text\n## Page: Home\n### Hero\n**Heading:** Hello\nWelcome.\n## Page: Services\n### Services\nWhat we do.\n" });
  return { site, html: renderPage(site, slug, { mode: "export", link: (s) => s + ".html" }) };
};

test("the basket's words fit the business: only food orders", () => {
  const hotel = page({ business_name: "Palm Suites", description: "Hotel and short-let apartments in Ibadan", gbp_category: "Hotel", services: [{ name: "Deluxe room", price: "35000" }, { name: "Suite", sold_out: true }] }, "services");
  assert.equal(basketWords(hotel.site).intro, "I'd like to book:");
  assert.match(hotel.html, /<button type="button" class="wa-add rb-pick" data-s="Deluxe room">Book this room<\/button>/);
  assert.match(hotel.html, /Fully booked/); assert.doesNotMatch(hotel.html, /data-s="Suite"/);
  const text = hotel.html.replace(/<(script|style)[\s\S]*?<\/\1>/g, "").replace(/<[^>]+>/g, " ");
  assert.doesNotMatch(text, /\border\b/i, "no 'order' wording on a hotel page");
  const clinic = page({ business_name: "Grace Clinic", description: "Family clinic and laboratory in Ibadan", gbp_category: "Medical clinic", services: [{ name: "Blood test" }] }, "services");
  assert.match(clinic.html, /class="wa-add bk-pick" data-s="Blood test">Book this</);
  assert.match(clinic.html, /querySelectorAll\('.bk-pick'\)/);
  const prop = page({ business_name: "Ola Homes", description: "Real estate agent: houses for rent and sale, land in Ibadan", gbp_category: "Real estate agency", services: [{ name: "3 bedroom flat for rent in Bodija", price: "1500000" }] }, "services");
  assert.match(prop.html, />\+ Add to my enquiry</); assert.match(prop.html, /aria-label="Your enquiry"/); assert.match(prop.html, /"property","properties"/);
  const food = page({ business_name: "Mama Put", description: "Restaurant and food delivery", gbp_category: "Restaurant", services: [{ name: "Jollof rice", price: "2500" }] }, "services");
  assert.equal(basketWords(food.site).add, "+ Add to WhatsApp order");
});

test("a photo picked on a service row of the project form shows on the menu (only their own uploads)", () => {
  const url = "https://x/files/briefs/9/service_photos/jollof.jpg";
  const { site, html } = page({ business_name: "Mama Put", description: "Restaurant and food delivery", gbp_category: "Restaurant",
    services: [{ name: "Jollof rice", photo: url }, { name: "Fake", photo: "https://evil.example/x.jpg" }, { name: "Plain" }] }, "services", { service_photos: [{ url, name: "jollof.jpg", type: "image/jpeg" }] });
  assert.equal(site.menuLayout, "list", "photos from the form show without changing a setting");
  assert.equal(site.services[0].photo.thumb, url); assert.equal(site.services[1].photo, undefined, "a link that isn't their upload is ignored");
  assert.match(html, new RegExp(`<img src="${url.replace(/[/.]/g, "\\$&")}" alt="Jollof rice"`));
  assert.equal(page({ business_name: "A", services: [{ name: "B" }] }).site.menuLayout, "names", "no photos: as before");
});

test("My Store: the owner edits phones, email, address and social media (checked like the Manage link)", async () => {
  const id = (await h.action({ action: "create", name: "Bimpe", contact: "08031119999", interest: "Online Store", email: "bimpe@gmail.com" })).json.id;
  await h.sql(`UPDATE customer_requests SET brief = $1::jsonb, draft_md = $2 WHERE id = $3`, [JSON.stringify({ business_name: "Bimpe Bags", phone: "08031119999", socials: "IG @bimpebags", products: [{ name: "Tote", price: "8000" }] }), "# Website text\n## Page: Home\n### Hero\nBags\nIbadan.", id]);
  const login = (await h.action({ action: "store_login", id, do: "create" })).json;
  const cred = ["ou", Buffer.from(login.login.username).toString("base64url"), Buffer.from(login.password).toString("base64url")].join(".");
  const tok = (await h.call("POST", "/api/mystore", { action: "my_password", current: login.password, password: "BimpeBags2026" }, { ...J, authorization: "Bearer " + cred })).json.token;
  const my = (action, body = {}) => h.call("POST", "/api/mystore", { action, ...body }, { ...J, authorization: "Bearer " + tok });
  const d = (await my("products")).json.details;
  assert.deepEqual(d.phones, ["08031119999"]); assert.equal(d.socials.instagram, "bimpebags"); assert.equal(d.platforms.length, 8);
  assert.equal((await my("save", { details: { phones: ["08031119999", "hello"] } })).status, 400, "a wrong number is refused");
  const ok = (await my("save", { details: { phones: ["08031119999", "09012345678"], email: "shop@bimpebags.ng", address: "Dugbe, Ibadan", socials: { instagram: "@bimpebags", tiktok: "bimpe.bags" } } })).json;
  assert.ok(ok.changes.length >= 4, JSON.stringify(ok));
  const [{ brief: b }] = await h.sql(`SELECT brief FROM customer_requests WHERE id = $1`, [id]);
  assert.deepEqual(b.phones, ["08031119999", "09012345678"]); assert.equal(b.email, "shop@bimpebags.ng"); assert.equal(b.address, "Dugbe, Ibadan");
  assert.deepEqual(b.social_list.map((x) => x.platform), ["instagram", "tiktok"]);
});
