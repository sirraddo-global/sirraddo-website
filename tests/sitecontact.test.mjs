// Phase 13: contact block and footer on client websites (one shared component).
import { test } from "node:test";
import assert from "node:assert/strict";
import { phonesOf, parseSocials, contactBlock, contactSectionBody } from "../api/_lib/sitecontact.mjs";
import { buildSiteModel, renderPage } from "../api/_lib/sitegen.mjs";

const row = (brief, draft) => ({ id: 7, interest: "Mini website", name: "Kassy", business: "Kassy", contact: "08108383146", created_at: "2026-12-01", brief_files: {}, hosting: {},
  brief: { business_name: "KASSYtreats&more", description: "Cakes", services: [{ name: "Cakes" }], ...brief },
  draft_md: draft || "# Website text\n## Page: Home\n### Hero\n**Heading:** Fresh treats\nCakes and snacks.\n### Get in Touch\nReady to order? We'd love to hear from you.\nCall 08108383146 or 09118061193, or follow @kassy_treatsmore on Instagram.\n" });
const page = (brief, draft) => renderPage(buildSiteModel(row(brief, draft)), "index", { mode: "export", link: (s) => s + ".html" });

test("phones: each number on its own; the second one only if it exists; up to 3", () => {
  assert.deepEqual(phonesOf({ phone: "08108383146, 09118061193" }), ["08108383146", "09118061193"]);
  assert.deepEqual(phonesOf({ phone: "0810 838 3146" }), ["0810 838 3146"]);
  assert.deepEqual(phonesOf({ phones: ["08108383146", "", "08031234567", "07012345678", "09099999999"] }), ["08108383146", "08031234567", "07012345678"]);
  assert.deepEqual(phonesOf({ phone: "08108383146 / 08108383146" }), ["08108383146"], "no repeats");
});

test("socials: platform logo + @username with a working link, fixed order, nothing invented", () => {
  const s = parseSocials("TikTok @kassytreatsmore\nIG @kassy_treatsmore\nhttps://x.com/kassy\nfacebook.com/kassypage\nhttps://www.youtube.com/@kassytv\nhttps://www.linkedin.com/company/kassy-ltd\nSnapchat: kassysnap\nt.me/kassychat\nsome random text\nhttps://example.com/x");
  assert.deepEqual(s.map((x) => x.k), ["instagram", "tiktok", "facebook", "x", "youtube", "linkedin", "snapchat", "telegram"]);
  assert.equal(s[0].url, "https://www.instagram.com/kassy_treatsmore/"); assert.equal(s[1].url, "https://www.tiktok.com/@kassytreatsmore");
  assert.equal(s.find((x) => x.k === "linkedin").handle, "kassy-ltd");
  assert.deepEqual(parseSocials([{ platform: "tiktok", handle: "@a b" }]), [], "usernames with spaces are refused");
  const html = contactBlock({ socialLinks: s.slice(0, 2) });
  assert.match(html, /<a href="https:\/\/www.instagram.com\/kassy_treatsmore\/" target="_blank" rel="noopener me" aria-label="Instagram: @kassy_treatsmore"><svg/);
  assert.match(html, /<span class="ci-v">@kassy_treatsmore<\/span>/);
  assert.doesNotMatch(html.replace(/aria-label="[^"]*"/g, ""), /Instagram|Insta\b|TikTok/, "no platform words shown, only the logo");
  assert.doesNotMatch(html, /<img|https:\/\/[^"]*\.(svg|png)|fonts\.googleapis/, "inline logos only");
});

test("the Get in touch section: every detail on its own line with a tap action; the owner's other words stay", () => {
  const html = page({ phone: "08108383146, 09118061193", email: "hi@kassy.ng", address: "Oloya Apete, Ibadan", hours: "Mon–Sat 8am–7pm", socials: "IG @kassy_treatsmore\nTikTok @kassytreatsmore" });
  const sec = html.match(/<h2>Get in Touch<\/h2>[\s\S]*?<\/section>/)[0];
  assert.match(sec, /love to hear from you/);
  assert.doesNotMatch(sec, /<p>Call 08108383146 or/, "the run-on paragraph is replaced");
  assert.match(sec, /href="tel:08108383146"/); assert.match(sec, /href="tel:09118061193"/);
  assert.match(sec, /href="mailto:hi@kassy.ng"/);
  assert.match(sec, /href="https:\/\/www.google.com\/maps\/dir\/\?api=1&amp;destination=Oloya%20Apete%2C%20Ibadan"/);
  assert.match(sec, /Mon–Sat 8am–7pm/);
  assert.equal((sec.match(/<li class="ci-l/g) || []).length, 2 + 1 + 1 + 1 + 1 + 2, "2 phones, WhatsApp, email, address, hours, 2 socials");
  // Footer: the same block, no dots between different details; share, © and credit each on their own line.
  const foot = html.match(/<footer>[\s\S]*?<\/footer>/)[0];
  assert.match(foot, /class="ci ci--foot"/); assert.match(foot, /href="tel:09118061193"/); assert.match(foot, /@kassytreatsmore/);
  assert.match(foot, /ci-hours/); assert.match(foot, /Mon–Sat 8am–7pm/); assert.match(foot, /class="ci-l ci-whatsapp"/, "WhatsApp and opening hours are in the footer too");
  assert.doesNotMatch(foot.replace(/<[^>]+>/g, "\n"), /\d{11}\s*·|·\s*\S+@\S+/, "no · between details");
  assert.match(foot, /<span class="credit">Website by <a[^>]*>SIRRADDO<\/a><\/span>/);
  assert.match(foot, /© \d{4} KASSYtreats&amp;more/);
});

test("empty fields show no line; one phone only; sites without contact sections render as before", () => {
  const html = page({ phone: "08108383146", email: "", address: "", hours: "", socials: "" });
  const sec = html.match(/<h2>Get in Touch<\/h2>[\s\S]*?<\/section>/)[0];
  assert.equal((sec.match(/class="ci-l ci-call"/g) || []).length, 1);
  assert.doesNotMatch(sec, /ci-email|ci-map|ci-hours|ci-social/);
  const plain = page({ phone: "08108383146" }, "# Website text\n## Page: Home\n### Hero\n**Heading:** Fresh treats\nCakes and snacks.\n");
  assert.match(plain, /<footer>/); assert.match(plain, /class="ci ci--foot"/); assert.match(plain, /href="https:\/\/wa.me\/2348108383146"/, "one WhatsApp number");
  assert.deepEqual(contactSectionBody(["Hello there", "Call 08031234567", "Email us at a@b.com", "We open daily"], { address: "" }), ["Hello there", "We open daily"]);
});
