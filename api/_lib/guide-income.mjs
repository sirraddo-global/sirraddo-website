// What the admin Assistant knows about the Phase 7 money-makers (add-ons, codes, offers, reminders, template shop,
// free tools, printing, bulk packages, side services), with a sample filling for every box, plus what is ON and OFF
// right now (read live from the settings), so Ridwan can ask "how do I switch on X?" and be walked through it.
import { getSettings, q } from "./store.mjs";
import { QUICK_SERVICES } from "./graphics.mjs";

export const INCOME_GUIDE = `INCOME FEATURES: HOW EACH ONE WORKS, HOW TO SWITCH IT ON, AND A SAMPLE FOR EVERY BOX (added 9 Dec 2026)

HOW TO TEACH (when he asks how something works, how to switch it on, or what to put in a box):
- Answer in this order: 1) what it is and who sees it, in one or two lines; 2) is it ON or OFF right now (use LIVE STATUS below); 3) the exact path (tab → card → button); 4) every box he must fill, one per line, as "Box name: what it means. Example: …"; 5) what happens after he saves (what the customer sees, what he does next); 6) how to test it safely (e.g. order it once himself, then refund or delete).
- The samples below are EXAMPLES to learn from, not our real prices: say so, and tell him to use his own costs and prices. Never invent a price as if it were already set; use LIVE STATUS for what is set.
- One feature at a time, short steps, phone-friendly. Offer "Want the next one?" at the end. If he says "teach me everything", go feature by feature, starting with the ones that are OFF.
- Money rules to repeat when relevant: totals are always worked out on the server; nothing is printed, delivered or downloaded before it is paid as required; don't name competitors in any wording; no fake urgency.

1. SIDE SERVICES (Packages → Side services, the switches under "Flyers & graphics", "Packs" and "Quick services", then "Save switches")
- What: fixed-price jobs customers order and pay for online: designs on /design, the rest on /services. A switched-off service disappears from the website, the order form and the chat. Seasonal packs (Christmas, Sallah, Easter, Independence) only show in their dates even when on.
- Switch on: tick the service → Save switches. Then set its price in "💰 Prices & add-ons" (same tab) if it should differ.
- New marketing services (all start OFF): Social media ad setup (₦15,000): we set up their ads account, audience and 1–2 ads, they pay the ad money to the platform themselves. WhatsApp catalog setup (₦7,000): their products in the WhatsApp Business catalogue. Monthly marketing plan (₦30,000 a month): a monthly content plan and posts. Google Maps listing (₦7,000) was already there.
- Before switching on: make sure you can deliver it in the days shown, and read its guide on the order card.

2. PRICES & ADD-ONS AT CHECKOUT (Packages → Side services → 💰 Prices & add-ons, owner only)
- Prices: one box per service. Example: Flyer design → 5000.
- Add-on boxes: Name: what the customer sees. Example: Rush delivery (24 hours). Price (₦): Example: 3000. Note: one short line under it. Example: Ready the next working day if paid by 12 noon. Rush: deadline in working days: only for a rush add-on, leave empty otherwise. Example: 1 (0 = same day if paid by 12 noon). Extra revisions: only for a revisions add-on. Example: 2. Tick the services it shows on. Example: Flyer design, Business card, Social media designs. "On" switch.
- Ready-made add-ons: Same-day delivery and Animated WhatsApp status version are on; Rush 24h, Extra revisions, Source files, Extra sizes and Print-ready files start OFF. Sample prices to think about (yours to decide): Rush 24h ₦3,000 (rush days 1); Extra revisions ₦2,000 (2 revisions); Source files ₦5,000; Extra sizes ₦2,000 (note: WhatsApp status, A4, Instagram post and story); Print-ready files ₦2,000 (note: with bleed, for the printer).
- After saving: the order form shows them as one-tap choices; the invoice, receipt and order list each add-on; a rush add-on moves the promised date and shows a ⚡ badge on the board.

3. DISCOUNT CODES (Marketing → Codes → ＋ New code, owner)
- Boxes: Code: letters/numbers customers type. Example: XMAS10. Type: "% off" or "₦ off". Amount: Example: 10 (for 10%) or 2000 (₦2,000 off). Starts / Ends: dates. Example: 2026-12-15 to 2026-12-31. Minimum order (₦): Example: 10000. Services (none ticked = all): tick the ones it works on. Total uses: Example: 50. Uses per customer: Example: 1. On.
- Referral codes: type the customer reference (e.g. SGL-0042) → "Make their referral code (10% off)"; agents get theirs from Marketing → Agents. The list shows uses, paid orders and discount given per code.
- Checks: the server checks every code; 10 wrong tries in 10 minutes from one phone is blocked; a used code can't be deleted (switch it off).

4. SEASONAL OFFERS (Marketing → Offer → 📅 Scheduled offers)
- Boxes: Title: Example: Christmas offer. Offer: Example: 10% off flyers and social media designs. Detail: Example: Use code XMAS10 at checkout. First day / Last day: Example: 2026-12-15 / 2026-12-31. On.
- It shows as the gold bar with a countdown on the site during those days and disappears by itself after the last day. A banner you set by hand wins over a scheduled one. Only promise what the code really gives.

5. FOLLOW-UP ON UNPAID ORDERS (Settings → Order desk → 💸 Follow-up on unpaid orders; list in Orders → 💸 Unpaid & waiting). ON by default.
- Boxes: On. Hours after the order: up to 3. Example: 1, 24, 72 (= after 1 hour, 1 day, 3 days). Send by: email, WhatsApp or both. Also remind orders "Waiting for customer": on/off.
- Email goes by itself; WhatsApp is one tap ("Remind now") because WhatsApp messages are sent from your phone. Every reminder has the pay button for that order and a "stop reminders" link. Never more than 3; never after payment, cancellation or "stop".

6. TEMPLATE SHOP (/templates; admin: Marketing → Templates, owner)
- Publish: Packages → Side services → Open design studio → make the design → 🛍 Sell as template (it opens the Templates tab with the picture), or upload a picture in "＋ New template".
- Boxes: Title: Example: Birthday flyer, gold. Price (₦): Example: 2000. Category: Flyers, Social posts, WhatsApp status, Business cards, CV templates, Menus & price lists, Invitations, Church & mosque, Sales & offers, Other. Note for buyers: Example: A4 and WhatsApp status sizes; change the words in any phone editor. Design picture (clean, full size). Editable copy file (optional): Example: the PDF or SVG. Editable copy link (optional): an https:// link. Tick "I made this, and every font, photo and icon is safe to sell" (required: use only your own photos or free-for-commercial-use ones; our fonts are free for commercial use).
- ⚙️ Download links and free tools: Link lasts (days): Example: 7. Downloads per link: Example: 20.
- After publishing: buyers see only a small preview with PREVIEW marks; they pay in full; the private download link shows on the thank-you page and goes by email; the order marks itself Delivered. Sales and money per template show in the list. "Send link again" on the order makes a fresh link (old one stops). A sold template can only be switched off, not deleted.

7. FREE TOOLS, PAID DOWNLOAD (/tools: CV maker and QR poster maker; settings in Marketing → Templates → ⚙️ Download links and free tools)
- Boxes: Free CV maker: clean PDF + Word (₦): Example: 1500. Free QR poster maker: clean picture + PDF (₦): Example: 1000. "Sell clean downloads" on/off (the free previews stay either way).
- Customers type their details and see the result with PREVIEW marks for free. Paying gives: CV → clean PDF + Word file, made on our server after payment; QR poster → clean picture + print PDF, kept locked on our server until payment. The page links to the paid CV writing and WhatsApp Business setup services.

8. PRINTING: NOT OFFERED (switched off 15 Dec 2026: we design and give print-ready files; /print redirects to /design; PRINT_SERVICE=on in the server .env brings it back). Never offer printing, pickup or delivery to customers. (Admin: Packages → 🖨 Printing, kept for later.)
- Top boxes: "Take print orders on the website" (switch on LAST). Fewest working days you allow: from full payment to ready. Example: 3. Pickup address: (none: we have no pickup point). Your printer's WhatsApp: Example: 08000000000. Your printer's email: Example: printer@example.com. "Customers can pick up (free)".
- Each item (Flyers, Business cards, Banners, Stickers; ＋ New item to add one): Name: Example: Flyers. Extra working days: added for this item. Example: 0 for flyers, 1 for banners. Sizes (commas): Example: A6, A5, A4. Papers (commas): Example: 130gsm gloss, 150gsm matt. Offer this item.
- Price rows (＋ Price row), one per size + paper + quantity: Size, Paper, Qty, Cost ₦ (what the printer charges you), Price ₦ (what the customer pays; must not be below cost). Only rows with a price show to customers. SAMPLE ROWS to learn from (ask your printer for real costs): Flyers A5, 130gsm gloss, 100 pcs: cost 9000, price 15000 · Flyers A5, 130gsm gloss, 500 pcs: cost 30000, price 45000 · Business cards Standard, 300gsm matt, 100 pcs: cost 4000, price 7000 · Banners 3 × 6 ft, Flex banner, 1 pc: cost 9000, price 15000 · Stickers 5 cm round, Gloss vinyl, 100 pcs: cost 6000, price 10000. Admin shows profit (price − cost) on each order.
- Delivery areas (＋ Delivery area): Area: Example: Ibadan (in town). Fee ₦: Example: 1500. + days: Example: 1. More examples: Ibadan (outskirts) 2500, +1 · Lagos 5000, +2.
- Order flow: customer picks item, size, paper, quantity, uploads the design (or gives the order number of a design we made), pickup or delivery + address + phone, and sees total and "ready within N working days after payment". It is paid in FULL on the pay page. The promised date counts from payment (never fewer days than you allow). On the board: New → Printing (asks who is printing) → Ready for delivery or pickup → Delivered (asks who delivered or handed it over); these are refused until fully paid, no override. 📄 Order sheet (board card or order) has the design files, size, paper, quantity, address and phone, to send to your printer by WhatsApp or email or copy. No print company is connected automatically.
- Switch-on checklist: 1) get real costs from your printer; 2) fill rows for what you will really offer; 3) add delivery areas or keep pickup only; 4) add printer contacts; 5) tick "Take print orders on the website" → Save printing; 6) open sirraddo.com.ng/print and check the prices.

9. BULK PACKAGES (/bulk; admin: Packages → 📦 Bulk packages, owner). NONE YET until he makes one.
- ＋ New package boxes: Name: Example: School term pack. For: Schools, Churches & mosques, Events, Shops with branches, Anyone. Package price (₦): Example: 60000. Deposit to start (%): Example: 50. Valid for (days after payment): Example: 90. Note: Example: Flyers and posts for the whole term. Lines (＋ Line): Service, How many, Short name, and any add-ons offered on that service. Example lines: Flyer design × 10 "flyers"; Business card × 1 "business card"; Invitation design × 2 "invitations". On the website.
- More samples: Church programme pack: 8 flyers + 4 invitations, ₦45,000, 50% deposit, 120 days. Shop branches pack: 10 flyers + 3 business cards, ₦60,000, 50%, 90 days. Event pack: 1 invitation + 4 flyers + 1 Social media designs, ₦35,000, 100%, 30 days.
- "Show separately ₦… · you save ₦…": OFF by default. Only switch on when each line really equals that many separate orders (e.g. flyers). Not fair for "Social media designs", which is already a set.
- Flow: customers order (pay the deposit on the pay page) or "Ask for a quote" (a "Bulk package quote" request for you to price). When the deposit is paid, each line becomes a linked job on the board ("📦 flyers: 6 of 10 done · 4 left · valid until …") with "+1 done" and "−1". The last piece of the whole package needs full payment (or your recorded reason). The customer's tracker shows done and left.

CUSTOMER PAGES ADDED: /templates (template shop), /tools (free CV and QR poster makers), /bulk (bulk packages and quotes); all are in the site footer. Private links: /dl (downloads), /pay (payment), /track (order progress), /stop (stop reminders).

MONEY VIEW: PROFIT, EXPENSES AND PROFIT & LOSS (Admin → Money)
- Costs on an order: open the order → "💹 Costs & profit" → "+ Add a cost", pick the type (Printing, Ad spend for this order, Freelancer, Commission, Payment fees, Materials, Other), type the naira amount and an optional note → Save costs. Sample: Freelancer ₦10,000 "Tunde did the illustration"; Printing ₦8,000 "200 flyers, A5 gloss".
- Worked out for you (shown with "type your own below to replace it"): commission when the order is assigned, the printing cost from the print price list, and Paystack fees on each online payment (estimate from Money → Expenses & P&L → ⚙️ Paystack fee estimate: percent, flat fee, no flat fee under, cap; check your Paystack plan and match them).
- Money → Profit: profit by service, month, customer or per order for a year, with a CSV. Profit = money received after refunds − costs on the order. Orders count in the month of their first payment.
- Money → Expenses & P&L: log costs that are not tied to one order. Boxes: Category (Advertising, Printing, Freelancers, Commission, Payment fees, Software & hosting, Domains, Data & airtime, Transport, Rent & power, Salaries, Equipment, Bank charges, Other), Amount, Date, Note, For an order? (optional, e.g. SGL-0012). Sample: Data & airtime ₦4,000, "MTN data for the month". The monthly P&L shows money in, profit, order costs, expenses and ad spend (from Marketing → Ad spend), with CSVs for your accountant.
- These are your own working figures, not tax or accounting advice; your accountant decides what goes in your tax returns.

SUPPORT, UPTIME AND HANDOVER
- Support tickets: customers tap "Need help with this order?" on their tracking page (/track link). You get an email (alert "New support ticket or reply"). Reply in Admin → Questions → 🎫 Support tickets; the customer gets your reply by email and on their page. "Mark solved" closes it; a customer reply opens it again.
- FAQ: Admin → Settings → FAQ. Each row: Question, Answer, Show, Common (up to 5 Common ones show under the order forms). Shown at /help. Sample: Q "Do you deliver printed flyers outside Ibadan?" A "Yes, anywhere in Nigeria. The delivery fee shows before you pay."
- Uptime: Dashboard → 🟢 Uptime. Every live website is checked every 5 minutes; 2 failed checks → an email, and another when it's back. Care-plan customers (a "Website care plan" monthly service on their client card) get their uptime % by email on the 1st.
- Handover pack link: shows the customer a Done / In progress checklist and an "I've received my handover" button; their confirmation is noted on the order.

PICTURE MATCHING (design orders, added 9 Dec 2026)
- When a design order comes in with pictures, the AI looks at all of them once (one call) and labels each: cake, chinchin, small chops, pastry, drink, food, product, clothing, hair & beauty, person, event, shop front, logo, screenshot, document or other, with a short description and a quality score. Logos, screenshots and documents are never used as the main picture.
- Each design (a flyer, or each post of a social pack) gets the picture that fits its words ("10% off cakes" → the cake picture), best quality first; posts on the same thing get different pictures. Nothing fits → the best picture, marked "Low confidence". AI off, failed or over the daily limit → nothing is guessed: you or the customer pick.
- Where: the order → "🖼 Pictures": each design's picture with why and how sure (Sure / Fairly sure / Low confidence / Needs a choice); "Change picture" (tick "Always use this for cakes in this order"); correct a label with the box under each picture; "↻ Re-run matching". A hand choice always wins.
- The customer sees "Which picture should we use for …?" on their tracking page when we're unsure, and can tap one.
- The design studio and the editor start with the matched picture (editor photo spot 1 = design 1's picture).
- Limits: Settings → Order desk → 🖼 Picture matching (on/off, pictures per day, per order); a counter shows today's use. About ₦1–3 a picture on a paid AI key. The privacy policy and form notice say pictures go to the AI provider (if you edited your own Privacy Policy or form notice in Settings → Policies, add that sentence yourself).

ANIMATION STYLES AND VIDEO EXPORT (added 9 Dec 2026)
- Styles (any style on any design): none, fade, slide from left / right / bottom, zoom in, bounce, pop-in, typewriter text, reveal wipe, plus his own. Settings → Order desk → 🎬 Animation styles: tick to switch a style off; "＋ Add your own style": Name, Movement (stays / from left / right / top / bottom), How far, Size (grows from small…), Easing (smooth stop, gentle, overshoots, bounces, steady), Wipe, Seconds, Fades in. Sample: "Slide up slowly" = from the bottom, half way, grows a little, overshoots a little, 1.4 s.
- Per design: speed, picture or words first, delay, loop (previews), format 9:16 (status, TikTok) / 1:1 (Instagram) / 16:9, length. One style for all designs or per post.
- Customers choose from moving previews of their own design: on the order form when they tick the animated extra (⭐ = suggestion for their trade: playful for bakeries, calm for clinics…), and on their approval link (all designs or per design, plus music upload). Their choice wins and is remembered for their next order.
- Making the video: the order → 🎨 Instant draft (studio) → 🎬 Animation → pick/adjust → "Make the video". The phone/computer records it (keep the screen open), then the server makes an MP4 for WhatsApp (and a GIF), adds the music, and puts them in the order's final files: send the download link as usual. Progress shows; "Try again" if it failed.
- Sound effects: studio "🔊 Sound effects" or the customer's approval link; built-in whooshes, pops, chimes and clicks made by us (no music, free to use), timed to the animation and added to the MP4 (on top of any music).
- Music: studio "🎵 Music or voiceover" or the customer's approval link; only music they have the right to use (own recording, licensed, or free-to-use), with a tick.
- Load and limits: one video at a time, lowest priority on one CPU core (payments and other apps first); a 15 s video takes about 5–20 s and ₦0 extra. Limits in the same Settings card: longest video (default 15 s, up to 30), time per job (90 s), retries (2), most waiting (20), GIF on/off and width. Videos are removed once the download link expires.

DESIGN SAMPLES PAGE (/design-samples, added 9 Dec 2026)
- Every sample is drawn live by the design tools, so dates are always in the future (a Saturday 3–4 weeks ahead) and every design fix reaches every sample. Wording lives in api/_lib/samples-config.mjs (ask Claude to change or add samples).
- 12 sample businesses (bakery, church, school, real estate, salon, fashion, filling station & gas, phones, pharmacy & clinic, restaurant, events & DJ, law) with flyers, menus with prices, posts, invitations (wedding, birthday, naming, funeral, graduation, anniversary), business cards, logos (colour options, on dark, black & white, signboard/profile/box mockups), labels and stickers (claims are placeholders), banners, letterheads and animated status samples.
- Filters at the top (business, occasion, colour, design type); each category has its own page (e.g. /design-samples/menus, /design-samples/christmas, /design-samples/church). "Order this look" opens the order form with the service, look, layout and size (and animation) chosen. Prices come from Packages → Side services.
- Admin → Settings → Design samples: seasonal pack order (nearest season first by default) and hide; season dates (these also decide when a pack is on sale on the order form; Ramadan and Eid move about 11 days earlier each year); delivery times shown; per business: hide, add photos (upload, made smaller to WebP on the phone) or ✨ make one with the AI picture tool. Flyers, posts and status samples for a business only show once it has photos (no empty photo boxes); only the bakery has photos built in.`;

/** What is ON and OFF right now, in plain lines (no costs to staff without money access). */
export async function incomeStatus({ money = true } = {}) {
  const lines = [];
  const safe = async (fn) => { try { return await fn(); } catch { return null; } };
  const settings = (await safe(() => getSettings())) || {};
  const sel = String(settings.svc_visible || "");
  const chosen = sel && sel !== "none" ? new Set(sel.split(",")) : sel === "none" ? new Set() : new Set(QUICK_SERVICES.filter((s) => s.on).map((s) => s.key));
  const svcOn = QUICK_SERVICES.filter((s) => chosen.has(s.key)).map((s) => s.interest), svcOff = QUICK_SERVICES.filter((s) => !chosen.has(s.key)).map((s) => s.interest);
  lines.push(`- Side services ON (${svcOn.length}): ${svcOn.join(", ") || "none"}`);
  lines.push(`- Side services OFF (${svcOff.length}): ${svcOff.join(", ") || "none"}`);
  const cat = await safe(async () => (await import("./catalog.mjs")).getCatalog());
  if (cat) {
    const a = cat.addons || [];
    lines.push(`- Add-ons ON: ${a.filter((x) => x.on).map((x) => `${x.label}${money ? ` ₦${Number(x.price).toLocaleString("en-NG")}` : ""}`).join(", ") || "none"}; OFF: ${a.filter((x) => !x.on).map((x) => x.label).join(", ") || "none"}`);
  }
  const codes = await safe(async () => (await import("./codes.mjs")).listCodes());
  if (codes) lines.push(`- Discount/referral codes: ${codes.length} (${codes.filter((c) => c.on).length} on)`);
  const sch = await safe(async () => (await import("./marketing.mjs")).getScheduled());
  if (sch) lines.push(`- Scheduled offers: ${sch.length ? sch.map((o) => `${o.title} ${o.starts}→${o.until}${o.on ? "" : " (off)"}`).join("; ") : "none"}`);
  const fu = await safe(async () => (await import("./followup.mjs")).followupSettings());
  if (fu) lines.push(`- Follow-up reminders: ${fu.on ? "ON" : "OFF"}, after ${fu.hours.join(", ")} hours, by ${fu.channel}`);
  const D = await safe(() => import("./downloads.mjs"));
  if (D) {
    const s = await safe(() => D.dlSettings()), t = await safe(() => D.adminTemplates());
    if (t) lines.push(`- Template shop: ${t.length} templates (${t.filter((x) => x.on).length} on sale), ${t.reduce((n, x) => n + x.sales, 0)} sold`);
    if (s) lines.push(`- Free tools clean downloads: ${s.tools_on ? "ON" : "OFF"}${money ? ` (CV ₦${s.cv_price.toLocaleString("en-NG")}, QR poster ₦${s.qr_price.toLocaleString("en-NG")})` : ""}; links last ${s.days} days, ${s.max_downloads} downloads`);
  }
  const P = await safe(async () => (await import("./printing.mjs")).getPrint());
  if (P) {
    const priced = P.items.map((i) => `${i.label}${i.on ? "" : " (off)"}: ${i.rows.filter((r) => r.price > 0).length} priced rows`).join(", ");
    lines.push(`- Printing: ${P.on ? "ON" : "OFF"}; ${priced}; delivery areas: ${P.areas.length ? P.areas.map((a) => a.label).join(", ") : "none"}; pickup ${P.pickup ? "on" : "off"}; printer contacts ${P.printer_whatsapp || P.printer_email ? "set" : "not set"}; fewest days ${P.min_days}`);
  }
  const B = await safe(async () => (await import("./bulk.mjs")).getBulk());
  if (B) lines.push(`- Bulk packages: ${B.length ? B.map((p) => `${p.name}${money ? ` ₦${p.price.toLocaleString("en-NG")}` : ""}${p.on ? "" : " (off)"}`).join("; ") : "none yet"}`);
  const open = await safe(() => q(`SELECT interest, count(*)::int AS n FROM customer_requests WHERE interest IN ('Printing','Bulk package','Bulk package quote','Design template','CV download','QR poster download') AND status <> 'lost' GROUP BY interest`));
  if (open?.length) lines.push(`- Orders so far: ${open.map((o) => `${o.interest} ${o.n}`).join(", ")}`);
  return lines.join("\n");
}

// For staff: how the new orders move on the board (no owner settings, no costs).
export const INCOME_STAFF = `NEW KINDS OF ORDERS (on the Orders board):
- Printing: New → Printing (asks who is printing) → Ready for delivery or pickup → Delivered (asks who delivered or handed it over). Refused until fully paid. "📄 Order sheet" has everything for the printer (send by WhatsApp or email).
- Bulk package: when the deposit is paid, each line becomes a linked job ("📦 flyers: 6 of 10 done"). Tap "+1 done" for each one finished, "−1" to undo. The last piece needs the package fully paid; if not, tell Ridwan.
- Design template, CV download, QR poster download: delivered by a private download link once paid. If a customer lost it or it expired: open the order → "Send link again (new expiry)".
- 💸 Unpaid & waiting (Orders): "Remind now" sends the polite reminder on WhatsApp (3 at most per order). Never remind someone who paid, cancelled or said stop.
- Customer pages: /templates, /tools (free CV and QR poster makers), /bulk (packages and quotes).
- Prices, codes, add-ons, printing prices and packages are set by Ridwan only.`;

// How the Assistant writes FAQ entries for the owner (with the live FAQ and recent unanswered questions).
export const FAQ_WRITING = `WRITING FAQ ENTRIES FOR HIM (Admin → Settings → FAQ, or "➕ Add to FAQ" on a question in Admin → Questions)
When he says customers keep asking something (or pastes a question from Questions or a ticket), give him a ready entry he can copy:
- Question: in the customer's own words, short, as they would type it (e.g. "Can I pay in two parts?").
- Answer: 1 to 4 short sentences in plain Nigerian English. Start with the direct answer (Yes / No / the number), then the one detail that matters (price, days, what to do next, where to tap). Use ₦ amounts and working days exactly as they are in the FAQ, prices and live status below; if you don't know a fact (a price, a time, a policy), say so and ask him instead of guessing.
- Say "Common: yes" if it's one of the top questions people ask before ordering (only 5 Common ones show under the order forms), otherwise "Common: no".
- Check it against the CURRENT FAQ below: if a question already covers it, say which one and give the improved answer to replace it instead of a duplicate. If it contradicts an existing answer, point that out.
- Rules: never name other companies or competitors; no promises we can't keep (no "first page of Google", no guaranteed results); no fake urgency or invented reviews; no legal or tax advice (refunds and data questions point to /refunds and /my-data); keep phone numbers and links as they are on the site.
- Format your reply exactly as:
Question: …
Answer: …
Common: yes/no
(then one short line on where to paste it). Several questions → one block each.
Also: the website chat answers from this FAQ, so a good FAQ answer also fixes the chat's answer.`;

export async function faqContext() {
  const S = await import("./support.mjs");
  const f = await S.getFaq().catch(() => ({ list: [], custom: false }));
  const { q } = await import("./store.mjs");
  const un = await q(`SELECT question FROM unanswered_questions WHERE NOT resolved ORDER BY created_at DESC LIMIT 15`).catch(() => []);
  return `CURRENT FAQ (${f.custom ? "his own edited list" : "the built-in list; he hasn't edited it yet"}; ✓ = shown, ★ = Common):\n` +
    f.list.map((x, i) => `${i + 1}. ${x.on ? "✓" : "✗ hidden"}${x.common ? " ★" : ""} Q: ${x.q}\n   A: ${x.a}`).join("\n") +
    (un.length ? `\n\nRECENT QUESTIONS THE WEBSITE CHAT COULDN'T ANSWER (good FAQ candidates):\n${un.map((u) => "- " + u.question).join("\n")}` : "");
}
