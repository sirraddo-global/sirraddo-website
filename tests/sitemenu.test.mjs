// Phase 13: menu prices (optional), sold out, the WhatsApp order basket, and editing contacts/menu from the Manage link.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startHarness } from "./harness.mjs";
import { formatPrice, menuItems, orderLine, basketMessage } from "../api/_lib/sitemenu.mjs";
import { buildSiteModel, renderPage } from "../api/_lib/sitegen.mjs";

let h;
before(async () => { h = await startHarness(); });
after(async () => { await h.close(); });

test("price formats: ₦5,000 · from ₦5,000 · ranges · notes · empty shows nothing · the owner's own words stay", () => {
  assert.equal(formatPrice("5000"), "₦5,000");
  assert.equal(formatPrice("₦5,000"), "₦5,000");
  assert.equal(formatPrice("from 5000"), "from ₦5,000");
  assert.equal(formatPrice("5000", "from"), "from ₦5,000");
  assert.equal(formatPrice("3000-8000"), "₦3,000 – ₦8,000");
  assert.equal(formatPrice("₦3,000 – ₦8,000"), "₦3,000 – ₦8,000");
  assert.equal(formatPrice("3000 to 8000"), "₦3,000 – ₦8,000");
  assert.equal(formatPrice("1500", "each"), "₦1,500 each");
  assert.equal(formatPrice("12000", "tray"), "₦12,000 per tray");
  assert.equal(formatPrice("5000", "size"), "₦5,000 (depends on size)");
  assert.equal(formatPrice(""), ""); assert.equal(formatPrice("  "), "");
  assert.equal(formatPrice("Call for price"), "Call for price");
});

test("menu items: switch hides every price; Ask for price only when chosen; order line has the price only when shown", () => {
  const items = [{ name: "Meatpie", price: "1500", price_note: "each" }, { name: "Cake", ask_price: true }, { name: "Zobo" }, { name: "Small chops", price: "from 5000", sold_out: true }, { name: "" }];
  const on = menuItems(items, true);
  assert.equal(on.length, 4, "unnamed items are dropped");
  assert.equal(orderLine(on[0]), "Meatpie (₦1,500 each)");
  assert.equal(on[1].askPrice, true); assert.equal(on[2].askPrice, false); assert.equal(on[2].priceText, "");
  assert.equal(on[3].soldOut, true); assert.equal(on[3].amount, null, "'from' prices never go into a total");
  const off = menuItems(items, false);
  assert.ok(off.every((s) => !s.priceText && !s.amount)); assert.equal(orderLine(off[0]), "Meatpie");
  assert.equal(basketMessage("Kassy", [{ ...on[0], q: 2 }, { ...on[2], q: 1 }]), "Hello Kassy, I'd like to order:\n- 2 × Meatpie (₦1,500 each)\n- 1 × Zobo\nTotal: ₦3,000 (plus items whose price you will confirm)");
  assert.equal(basketMessage("Kassy", [{ ...off[0], q: 2 }]), "Hello Kassy, I'd like to order:\n- 2 × Meatpie", "no total when prices are hidden");
});

const foodRow = (brief) => ({ id: 9, interest: "Business website", name: "Kassy", business: "Kassy Treats", contact: "08108383146", created_at: "2026-12-01", brief_files: {}, hosting: {},
  brief: { business_name: "Kassy Treats", description: "Cakes, small chops and snacks bakery in Ibadan", gbp_category: "Bakery", phone: "08108383146", ...brief },
  draft_md: "# Website text\n## Page: Home\n### Hero\n**Heading:** Fresh treats\nCakes and snacks.\n" });
const home = (brief) => renderPage(buildSiteModel(foodRow(brief)), "index", { mode: "export", link: (s) => s + ".html" });

test("food menu on the website: prices, Ask for price, sold out + Ask on WhatsApp, the basket; no-price menus still render", () => {
  const html = home({ services: [{ name: "Meatpie", price: "1500", price_note: "each" }, { name: "Birthday cake", ask_price: true }, { name: "Parfait" }, { name: "Small chops", price: "5000", sold_out: true }] });
  assert.match(html, /<span class="mq-price">₦1,500 each<\/span>/);
  assert.match(html, /mq-price mq-ask">Ask for price/);
  assert.match(html, /Hello%20Kassy%20Treats%2C%20I'd%20like%20to%20order%3A%20Meatpie%20\(%E2%82%A61%2C500%20each\)/, "order message includes the shown price");
  assert.match(html, /data-l="Parfait"/, "no price invented");
  assert.match(html, /<span class="mq-sold">Sold out<\/span>/); assert.match(html, /is%20Small%20chops%20available%20again/);
  assert.doesNotMatch(html, /data-n="Small chops"/, "sold-out items can't go in the basket");
  assert.match(html, /class="mq-bag" hidden/); assert.match(html, />Send order on WhatsApp</);
  const off = home({ show_prices: false, services: [{ name: "Meatpie", price: "1500" }, { name: "Parfait" }] });
  assert.doesNotMatch(off, /₦1,500/); assert.match(off, /data-l="Meatpie" data-a=""/);
  const none = home({ services: [{ name: "Meatpie" }, { name: "Zobo" }] });
  assert.match(none, /data-l="Meatpie"/); assert.doesNotMatch(none, /class="mq-price/);
});

test("Manage link: phones (up to 3), email, address, socials and menu; checked before saving; live preview", async () => {
  const id = (await h.action({ action: "create", name: "Kassy", contact: "08108383146", interest: "Business website", email: "kassy@gmail.com" })).json.id;
  await h.sql(`UPDATE customer_requests SET brief = $1::jsonb WHERE id = $2`, [JSON.stringify({ business_name: "Kassy Treats", gbp_category: "Bakery", phone: "08108383146", socials: "IG @old_ig", services: [{ name: "Meatpie", price: "1500" }, { name: "Zobo" }] }), id]);
  const path = "/manage?" + (await h.action({ action: "manage_link", id })).json.url.split("?")[1];
  const page = (await h.call("GET", path)).text;
  assert.match(page, /My menu \(2\)/); assert.match(page, /Show prices on my menu/); assert.match(page, /name="phone2"/);
  assert.match(page, /id="so_instagram"[^>]*value="old_ig"/); assert.match(page, /id="pv"/);
  const post = (extra, q = "") => fetch(h.base + path + q, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ cd_on: "1", sv_on: "1", phone0: "08108383146", phone1: "", phone2: "", email: "", address: "", show_prices: "1", sv_price_0: "1500", sv_note_0: "", sv_details_0: "", sv_price_1: "", sv_note_1: "", sv_details_1: "", ...extra }) }).then((r) => r.text());
  // A mistake saves nothing.
  assert.match(await post({ phone1: "abc", address: "Somewhere" }), /isn(&#39;|')t a phone number/);
  assert.match(await post({ so_tiktok: "my name" }), /usernames have no spaces/);
  assert.match(await post({ so_tiktok: "https://www.instagram.com/kassy" }), /isn(&#39;|')t a TikTok profile/);
  assert.match(await post({ email: "kassy@" }), /doesn(&#39;|')t look like an email/);
  const before = (await h.sql(`SELECT brief FROM customer_requests WHERE id = $1`, [id]))[0].brief;
  assert.equal(before.address, undefined);
  // Live preview: nothing saved, shows the edits as the site would.
  const pv = await post({ phone1: "09118061193", so_instagram: "@kassy_treatsmore", so_tiktok: "kassytreatsmore", sv_price_1: "500", sv_note_0: "each" }, "&preview=1");
  assert.match(pv, /href="tel:09118061193"/); assert.match(pv, /aria-label="TikTok: @kassytreatsmore"/); assert.match(pv, /₦1,500 each/); assert.match(pv, /₦500/);
  assert.equal((await h.sql(`SELECT brief FROM customer_requests WHERE id = $1`, [id]))[0].brief.phones, undefined, "preview saves nothing");
  // Save.
  const ok = await post({ phone1: "09118061193", email: "Hello@KassyTreats.ng", address: "Oloya Apete, Ibadan", so_instagram: "@kassy_treatsmore", so_tiktok: "https://www.tiktok.com/@kassytreatsmore", sv_note_0: "each", sv_sold_1: "1", sv_details_1: "Chilled, 50cl" });
  assert.match(ok, /Saved ✓/);
  const b = (await h.sql(`SELECT brief FROM customer_requests WHERE id = $1`, [id]))[0].brief;
  assert.deepEqual(b.phones, ["08108383146", "09118061193"]); assert.equal(b.email, "hello@kassytreats.ng"); assert.equal(b.address, "Oloya Apete, Ibadan");
  assert.deepEqual(b.social_list.map((x) => x.platform + ":" + x.handle), ["instagram:kassy_treatsmore", "tiktok:kassytreatsmore"]);
  assert.equal(b.services[0].price_note, "each"); assert.equal(b.services[1].sold_out, true); assert.equal(b.services[1].details, "Chilled, 50cl");
  // Removing every social is respected (the old free-text line doesn't come back); hiding prices.
  assert.match(await post({ phone1: "09118061193", email: "hello@kassytreats.ng", address: "Oloya Apete, Ibadan", show_prices: "", sv_note_0: "each" }), /Saved ✓/);
  const b2 = (await h.sql(`SELECT brief FROM customer_requests WHERE id = $1`, [id]))[0].brief;
  assert.deepEqual(b2.social_list, []); assert.equal(b2.show_prices, false);
  const site = buildSiteModel({ ...(await h.row(id)), brief: b2, brief_files: {} });
  assert.deepEqual(site.socialLinks, []); assert.ok(site.services.every((s) => !s.priceText)); assert.equal(site.email, "hello@kassytreats.ng");
});

test("other businesses get the WhatsApp basket on their service cards; hidden items never show", async () => {
  const row = { id: 12, interest: "Business website", name: "Tola", business: "Tola Hair", contact: "08000000000", created_at: "2026-12-01", brief_files: {}, hosting: {},
    brief: { business_name: "Tola Hair Studio", description: "Hair salon in Ibadan for braids and wigs", gbp_category: "Hair salon", phone: "08000000000", whatsapp: "08000000000",
      services: [{ name: "Knotless braids", price: "15000" }, { name: "Wig install", sold_out: true }, { name: "Old service", hidden: true }] },
    draft_md: "# Website text\n## Page: Home\n### Hero\n**Heading:** Hair\nBraids.\n## Page: Services\n### Services\nWhat we do.\n" };
  const site = buildSiteModel(row);
  assert.deepEqual(site.services.map((s) => s.name), ["Knotless braids", "Wig install"], "hidden items are left out");
  const html = renderPage(site, "services", { mode: "export", link: (s) => s + ".html" });
  assert.match(html, /class="wa-add mq-add"[^>]*data-l="Knotless braids \(₦15,000\)"[^>]*>\+ Add to my WhatsApp request</);
  assert.match(html, /I'm%20interested%20in%3A%20Knotless%20braids/);
  assert.match(html, /class="wa-add mq-askwa"[^>]*>Ask on WhatsApp</);
  assert.match(html, /class="mq-bag" hidden role="region" aria-label="Your request"/); assert.match(html, />Send on WhatsApp</);
  assert.doesNotMatch(html, /Old service/);
  assert.equal((html.match(/class="mq-bag"/g) || []).length, 1); assert.match(html, /if\(window.__mqB\)return;/, "two lists on one page never count twice");
  const { isSoldOut } = await import("../api/_lib/shop.mjs");
  assert.equal(isSoldOut({ name: "x", hidden: true }), true, "a hidden product can't be ordered");
  assert.ok(!buildSiteModel({ ...row, brief: { ...row.brief, products: [{ name: "A", price: "1" }, { name: "B", price: "2", hidden: true }] } }).products.some((p) => p.name === "B"));
});

test("Manage link: hide a menu item or product and show it again", async () => {
  const id = (await h.action({ action: "create", name: "Kassy", contact: "08108383146", interest: "Business website", email: "kassy@gmail.com" })).json.id;
  await h.sql(`UPDATE customer_requests SET brief = $1::jsonb WHERE id = $2`, [JSON.stringify({ business_name: "Kassy Treats", gbp_category: "Bakery", phone: "08108383146", services: [{ name: "Meatpie" }, { name: "Zobo" }] }), id]);
  const path = "/manage?" + (await h.action({ action: "manage_link", id })).json.url.split("?")[1];
  const post = (extra) => fetch(h.base + path, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ sv_on: "1", show_prices: "1", ...extra }) }).then((r) => r.text());
  assert.match(await post({ sv_hide_1: "1" }), /Saved ✓/);
  let b = (await h.sql(`SELECT brief FROM customer_requests WHERE id = $1`, [id]))[0].brief;
  assert.equal(b.services[1].hidden, true); assert.equal(b.services[1].name, "Zobo", "kept, only hidden");
  assert.match((await h.call("GET", path)).text, /name="sv_hide_1" value="1" checked/);
  assert.match(await post({}), /Saved ✓/);
  b = (await h.sql(`SELECT brief FROM customer_requests WHERE id = $1`, [id]))[0].brief;
  assert.equal(b.services[1].hidden, undefined);
});
