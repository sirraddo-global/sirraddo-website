// Quick services: small fixed-price jobs ordered and paid online (flyers, CVs, Google Maps listing, mini
// websites…). Not the AI website designs in design.mjs. This one list drives the order API, the on/off switches
// (Admin → Packages → Side services), the step-by-step guides in admin, renewals for yearly/monthly ones and the
// tests. Prices also appear on design.html / services.html (a test checks they match).
//
//   key        short id (used for the on/off switch)
//   page       "design" (/design) or "services" (/services)
//   design     true = the order form also asks size, colours, style and deadline
//   recurring  { amount, period: "yearly" | "monthly" } added as a renewal once the first payment is in
//   on         shown on the website when the owner hasn't chosen yet
//
// House rule for every design: the customer gets 2–3 options to choose from (3 logo ideas), then 2 rounds of
// changes on the one they pick. The guides below say how many options to make for each.
export const QUICK_SERVICES = [
  // ---------- Flyers & graphics (/design) ----------
  {
    key: "flyer", workdays: 2, extras: ["express", "animated"], interest: "Flyer design", page: "design", design: true, on: true, price: 5000, days: "1–2 working days",
    what: "2 flyer designs to choose from, for WhatsApp, Instagram or print",
    ask: ["Words to put on it", "e.g. The offer or event, prices, date and venue, the list of things you sell (one per line)"],
    guide: [
      "Read the order on the request card: words, size, colours, deadline, and open the uploaded logo/photos. If they added a style sample (the ◦ links), match its mood, layout and colours, but with only their own words, logo and photos.",
      "Pick the size: square 1080×1080 for posts, 1080×1920 for status, A4/A5 at 300 dpi with 3 mm bleed for print.",
      "Design it (Canva, Adobe Express or Photopea). Use only their logo/photos or free stock photos: never other brands' logos or characters.",
      "Make 2 different designs (different layout and style, same words). A third is a nice bonus when you have time.",
      "Send the options together on WhatsApp as pictures marked Option 1, 2 (3) and ask them to pick one (watermark 'PREVIEW' if they haven't paid).",
      "Make up to 2 rounds of changes on the one they pick. Bigger new ideas after that: quote first.",
      "Send the final PNG (and PDF for print). Mark the request Done in admin and ask them for a review.",
    ],
  },
  {
    key: "social", workdays: 3, extras: ["animated"], interest: "Social media designs", page: "design", design: true, on: true, price: 15000, days: "2–3 working days",
    what: "2 looks to choose from, then 5 matching designs",
    ask: ["What should the 5 designs say?", "e.g. Post 1: our new menu… Post 2: weekend offer… (or tell us the topics and we'll write the words)"],
    guide: [
      "Read the order and files. Agree the 5 topics with them on WhatsApp if they only gave ideas.",
      "Design post 1 in 2 different looks (Option 1 and Option 2) and send both; they pick one.",
      "Make all 5 designs in the chosen look so they match, and write a short caption for each.",
      "Send all 5 as previews; up to 2 rounds of changes.",
      "Send the finals (PNG, right sizes for post/status) and the captions. Mark Done; offer the monthly posts plan.",
    ],
  },
  {
    key: "card", workdays: 2, extras: ["express"], interest: "Business card design", page: "design", design: true, on: true, price: 5000, days: "1–2 working days",
    what: "2 designs to choose from, front and back, print-ready",
    ask: ["Anything else for the card? (optional)", "e.g. A short slogan for the back, a second phone number, or a design note"],
    guide: [
      "Size 3.5 × 2 inches (89 × 51 mm) + 3 mm bleed, 300 dpi, keep text 4 mm inside the edge.",
      "Front: logo and name. Back: contacts (add a WhatsApp QR code if they like).",
      "Make 2 different designs (both sides each) and send them as Option 1 and Option 2; they pick one.",
      "Up to 2 rounds of changes on the chosen one.",
      "Send a print-ready PDF (with bleed) and PNG. Tell them any printer can use the PDF. Mark Done.",
    ],
  },
  {
    key: "logo", workdays: 5, extras: [], interest: "Logo design", page: "design", design: true, on: true, price: 20000, days: "3–5 working days",
    what: "3 ideas, then your favourite refined",
    ask: ["Anything else about the business? (optional)", "e.g. Who your customers are, colours you hate, logos you like the style of"],
    guide: [
      "Ask 3 questions on WhatsApp if needed: who are the customers, which colours, any style they like.",
      "Make 3 different ideas (no copying any brand). Send them together as Option 1, 2, 3; they pick one.",
      "Refine their favourite; up to 2 rounds of changes.",
      "Deliver: colour, white and black versions as PNG (transparent), PDF and SVG, plus the colour codes. Mark Done.",
      "Offer the business card or brand kit next.",
    ],
  },
  {
    key: "brand", workdays: 7, extras: [], interest: "Brand kit", page: "design", design: true, on: true, price: 45000, days: "5–7 working days",
    what: "Logo, business card, letterhead and 3 social templates",
    ask: ["Anything else about the business? (optional)", "e.g. Who your customers are, a slogan, logos you like the style of"],
    guide: [
      "Do the logo first: 3 ideas to choose from (see Logo design), then get the chosen one approved.",
      "Then the business card and letterhead (A4, Word/Google Docs so they can type in it, plus PDF).",
      "Then 3 social media templates in their colours (post, status, announcement). Show 2 looks for the first template and let them pick.",
      "Write a one-page guide: colours (codes), fonts, how to use the logo.",
      "Send everything in one folder (Google Drive link or zip). Up to 2 rounds of changes. Mark Done.",
    ],
  },
  {
    key: "custom", workdays: 3, extras: [], interest: "Something else (we quote)", page: "design", design: true, on: true, price: 0, quote: true, days: "Price sent within a few hours",
    what: "Banners, menus, price lists, packaging, labels, certificates, church programmes… tell us and we quote first",
    ask: ["What do you need designed?", "e.g. A 6ft × 3ft shop banner for my salon, or labels for my zobo bottles (size, how many designs, where it will be printed)"],
    guide: [
      "Read what they need: the item, size, how many designs, and where it will be printed or used.",
      "Work out a fair price (compare with the fixed prices: flyer ₦5,000, social pack ₦15,000) and set the quote on the request.",
      "Send the quote and pay link on WhatsApp (Quote follow-up). Start once it is paid.",
      "Make 2–3 options in the design studio, send them, then up to 2 rounds of changes.",
      "Send the final files in the right size (print-ready PDF for printing). Mark Done.",
    ],
  },
  {
    key: "invite", workdays: 2, extras: ["express", "animated"], interest: "Invitation design", page: "design", design: true, on: false, price: 5000, days: "1–2 working days",
    what: "2 designs to choose from, WhatsApp e-invite + print-ready card",
    ask: ["Event details", "e.g. Type of event, names, date and time, venue, dress code / colours, RSVP numbers, a Bible verse or quote"],
    guide: [
      "Check every name, date, time and venue twice: mistakes on invitations are the most common complaint.",
      "Make the WhatsApp e-invite (1080×1920 or 1080×1350) and the print card (A5 or 5×7 in, 3 mm bleed) in the same design.",
      "Make 2 different designs and send them as Option 1 and Option 2; they pick one.",
      "Up to 2 rounds of changes on the chosen one.",
      "Send PNG for WhatsApp and PDF for print. Video invites: quote separately on WhatsApp. Mark Done.",
    ],
  },
  // ---------- Bundles and seasonal packs (/design) ----------
  {
    key: "launch", workdays: 7, extras: [], interest: "Launch pack", page: "design", design: true, on: false, price: 30000, worth: 37000, days: "5–7 working days",
    what: "Logo + business card + flyer + Google Maps listing",
    ask: ["The first offer for your flyer, and anything else", "e.g. Opening day 10% off everything. Opening hours 8am–8pm, Mon–Sat"],
    guide: [
      "Logo first: 3 ideas to choose from (see Logo design). Get the chosen one approved before anything else.",
      "Business card: 2 options in the new logo's colours (see Business card design).",
      "Flyer: 2 options announcing the business or its first offer (see Flyer design).",
      "Google Maps listing with the new logo and photos (see Google Maps listing).",
      "Deliver everything in one Google Drive folder with mockups, and send the Maps review link. Mark Done.",
    ],
  },
  {
    key: "xmas", workdays: 3, extras: ["express", "animated"], interest: "Christmas & New Year pack", page: "design", design: true, on: false, price: 12000, worth: 15000,
    season: { from: "11-15", to: "01-10", label: "15 Nov – 10 Jan" }, days: "2–3 working days",
    what: "3 festive designs: Christmas sale, season's greetings and Happy New Year",
    ask: ["What should the 3 designs say?", "e.g. Christmas sale: 20% off all cakes till 24 Dec. Greetings: from all of us at Bola's Kitchen. New Year: open again from 3 Jan. Phone/WhatsApp"],
    guide: [
      "Agree the 3 messages: a sale/offer, season's greetings, Happy New Year (or new opening hours).",
      "Make 2 festive looks for the first design (Option 1, Option 2); they pick one and the other 2 follow that look.",
      "Keep it their brand first, festive second: their colours and logo, with tasteful red/gold/green touches. No cartoon characters from films or brands.",
      "Up to 2 rounds of changes. Send WhatsApp sizes (post and status) and print PDF if asked.",
      "Remind them when to post: sale early December, greetings around 20 Dec, New Year on 31 Dec/1 Jan. Mark Done.",
    ],
  },
  {
    key: "ramadan", workdays: 3, extras: ["express", "animated"], interest: "Ramadan pack", page: "design", design: true, on: false, price: 8000, worth: 10000,
    season: { from: "2027-01-20", to: "2027-03-08", label: "20 Jan – 8 Mar 2027" }, days: "2–3 working days",
    what: "2 designs: Ramadan Kareem and a Ramadan offer (iftar packs, new opening hours)",
    ask: ["What should the 2 designs say?", "e.g. Ramadan Kareem from Bola's Kitchen; iftar packs ₦3,500 delivered daily at 6:30pm. Phone/WhatsApp"],
    guide: [
      "Agree the 2 messages: the Ramadan greeting and the offer (iftar packs, opening hours). No Eid greeting here: that's the Sallah pack.",
      "Make 2 looks for the first design; they pick one and the other follows it. Respectful style: crescent, lanterns, geometric patterns, night colours or their own.",
      "Up to 2 rounds of changes. Send post and status sizes.",
      "Next year: update the dates in Admin → Design samples → Seasons (Ramadan moves about 11 days earlier each year). Mark Done.",
    ],
  },
  {
    key: "sallah", workdays: 3, extras: ["express", "animated"], interest: "Sallah (Eid) pack", page: "design", design: true, on: false, price: 8000, worth: 10000,
    season: { from: "2027-02-25", to: "2027-03-20", label: "25 Feb – 20 Mar 2027 (Eid-el-Fitr)", also: [{ from: "2027-04-28", to: "2027-05-22", label: "28 Apr – 22 May 2027 (Eid-el-Kabir)" }] }, days: "2–3 working days",
    what: "2 designs: Eid Mubarak greetings and a Sallah offer",
    ask: ["What should the 2 designs say?", "e.g. Eid Mubarak from Bola's Kitchen; Sallah special: party jollof trays ₦25,000. Phone/WhatsApp"],
    guide: [
      "Agree the 2 messages: Eid Mubarak (Barka da Sallah) and the Sallah offer. No Ramadan greeting here.",
      "Make 2 looks for the first design; they pick one and the other follows it. Eid green and gold, or their own colours.",
      "Up to 2 rounds of changes. Send post and status sizes.",
      "Next year: update the dates in Admin → Design samples → Seasons (both Eids move about 11 days earlier each year). Mark Done.",
    ],
  },
  {
    key: "easter", workdays: 3, extras: ["express", "animated"], interest: "Easter pack", page: "design", design: true, on: false, price: 8000, worth: 10000,
    season: { from: "2027-03-08", to: "2027-03-29", label: "8 – 29 Mar 2027" }, days: "2–3 working days",
    what: "2 designs: an Easter offer and Happy Easter greetings",
    ask: ["What should the 2 designs say?", "e.g. Easter offer: buy 2 get 1 free till Saturday; Happy Easter from Bola's Kitchen. Phone/WhatsApp"],
    guide: [
      "Agree the 2 messages: the Easter offer and the greeting.",
      "Make 2 looks for the first design; they pick one and the other follows it. Fresh spring colours with their brand.",
      "Up to 2 rounds of changes. Send post and status sizes.",
      "Next year: update the dates in api/_lib/graphics.mjs (Easter moves). Mark Done.",
    ],
  },
  {
    key: "independence", workdays: 3, extras: ["express", "animated"], interest: "Independence Day pack", page: "design", design: true, on: false, price: 8000, worth: 10000,
    season: { from: "09-10", to: "10-02", label: "10 Sep – 2 Oct" }, days: "2–3 working days",
    what: "2 designs: an Independence Day offer and Happy Independence Day greetings",
    ask: ["What should the 2 designs say?", "e.g. 1st October sale: 10% off everything; Happy Independence Day from Bola's Kitchen. Phone/WhatsApp"],
    guide: [
      "Agree the 2 messages: the offer and the greeting.",
      "Make 2 looks for the first design in green and white with their brand; they pick one. Use the national colours tastefully; don't use the coat of arms.",
      "Up to 2 rounds of changes. Send post and status sizes. Mark Done.",
    ],
  },
  // ---------- Quick services (/services) ----------
  {
    key: "maps", workdays: 5, extras: [], interest: "Google Maps listing", page: "services", on: false, price: 7000, days: "2–5 days (Google's own check can take longer)",
    what: "Your business on Google Maps and Search",
    ask: ["Business details for Google", "e.g. Business name, full address (or areas you serve), category, opening hours, phone/WhatsApp, website or Instagram"],
    files: "Photos of the shop, products and logo (optional)",
    guide: [
      "Search Google Maps first: if the business is already listed, ask them to 'Claim this business' instead of making a new one.",
      "On WhatsApp, ask for their Gmail and arrange a short call: they must own the listing (our rule: they set up and look after their profile, we guide them; we don't add ourselves as manager).",
      "On the call, guide them at business.google.com/create: name, category, address (or service area), phone, website, hours.",
      "Verification: Google asks for a video of the shop/sign, a phone code or a postcard. Help them record the video if asked.",
      "Add 5–10 good photos and the logo, a short description and the WhatsApp link.",
      "Send them their review link (Ask for reviews button) to share with customers. Mark Done when it shows on Maps.",
    ],
  },
  {
    key: "whatsapp", workdays: 1, extras: [], interest: "WhatsApp Business setup", page: "services", on: false, price: 5000, days: "Same or next day",
    what: "A professional WhatsApp Business profile",
    ask: ["About the business", "e.g. Business name, what you sell (and prices), opening hours, address, and when a video call suits you"],
    files: "Logo and product photos (optional)",
    guide: [
      "Arrange a 30–45 minute video call (or in person). They need the WhatsApp Business app on the phone (it can move their normal WhatsApp number).",
      "Profile: logo, business name, category, description, address, hours, email, website/Instagram.",
      "Catalogue: add their products/services with photos and prices.",
      "Messaging tools: greeting message, away message (outside hours), 5–10 quick replies for common questions, labels (New, Paid, Delivered).",
      "Tap 📱 QR poster on this order: 2 'Scan to chat on WhatsApp' posters in their colours with their logo. Send both; they pick one (print PDF A5/A4, or the WhatsApp status size).",
      "Send a short summary of what you set up. Mark Done; offer flyers or a mini website.",
    ],
  },
  {
    key: "ads", workdays: 3, extras: [], interest: "Social media ad setup", page: "services", on: false, price: 15000, days: "2–3 working days",
    what: "Your first paid ad set up and running, aimed at the right people near you",
    includes: ["Business ad account set up in your name (you own it)", "2 ad designs and the ad words", "Who sees it: area, age and interests", "Budget and how to read the results"],
    ask: ["About the ad", "e.g. What you want to promote, your area (city or radius), who buys from you, how much a day you want to spend (the ad money is paid by you, separately), and your page or WhatsApp number"],
    files: "Logo and photos of the product or shop",
    guide: [
      "Ask for admin access to their business page (they stay the owner) or set it up on a call with them.",
      "Make 2 ad designs in the design studio (square and story) and write 2 short versions of the ad text: what it is, the price or offer, where, and the WhatsApp button.",
      "Audience: their city or a radius around the shop, the age range of their buyers, 2–4 interests. Keep it simple and local.",
      "Budget: what they chose (start small, e.g. ₦1,000–2,000 a day for 5–7 days). They pay the platform themselves with their own card.",
      "Send screenshots of what is set up, and after 3 days a short note on the results (people reached, messages) and one improvement.",
    ],
  },
  {
    key: "catalog", workdays: 2, extras: [], interest: "WhatsApp catalog setup", page: "services", on: false, price: 7000, days: "1–2 working days",
    what: "Your products in a neat WhatsApp catalog, with photos and prices",
    includes: ["Up to 30 products with photos, prices and short descriptions", "Grouped into collections", "Cover photo and catalog link to share", "A status design announcing it"],
    ask: ["Your products", "e.g. Each product: name, price, size or colours, and a short description (or send a list or photo of your price list)"],
    files: "Product photos (clear, on a plain background if possible)",
    guide: [
      "They need the WhatsApp Business app. Arrange a short call or ask them to add you to set it up together (never ask for their WhatsApp code).",
      "Clean up the product photos in the design studio (Remove background, Auto-enhance) and make them square.",
      "Add each product: name, price, short description, link if any. Group them into collections (e.g. Cakes, Small chops).",
      "Share the catalog link and make one status design announcing it. Mark Done.",
    ],
  },
  {
    key: "mplan", workdays: 5, extras: [], interest: "Monthly marketing plan", page: "services", on: false, price: 30000, recurring: { amount: 30000, period: "monthly" }, days: "Plan in 5 working days, then every month",
    what: "A simple monthly plan and the content to go with it",
    includes: ["A one-page plan: goals, offers and dates for the month", "12 post designs with captions", "2 WhatsApp status designs a week", "A short monthly report and next month's ideas"],
    ask: ["About your business and goals", "e.g. What you sell, your best sellers, any offers or events this month, who your customers are, and what you want more of (calls, visits, orders)"],
    files: "Logo, product and shop photos",
    guide: [
      "Ask what worked before and what they want more of. Pick 2–3 simple goals for the month.",
      "Write the one-page plan: 4 weekly themes, the offers and dates, and when to post.",
      "Make the 12 post designs (Social media designs flow) and the status designs; write the captions.",
      "Send the plan and the first week's posts; the rest weekly. At the month's end, a short report and next month's ideas.",
    ],
  },
  {
    key: "cv", workdays: 2, extras: ["express"], interest: "CV design", page: "services", on: false, price: 3000, days: "1–2 working days",
    what: "A clean, professional CV, 2 layouts to choose from",
    ask: ["About you", "e.g. The job you want, education, work experience (company, role, dates, what you did), skills, phone and email"],
    files: "Your old CV (optional)",
    guide: [
      "Open 📄 CV maker on this order and tap ✨ Draft with AI: it reads their details and old CV. Ask on WhatsApp about anything missing (the questions it lists, and every [ask]).",
      "Use a simple one-column layout (2 pages at most): no photos or tables, so company screening software can read it.",
      "Write strong lines with results ('Grew sales by 20%'). AI can help draft; check every fact with them.",
      "Tap 1️⃣ PDF previews: both layouts (Option 1, Option 2), watermarked. Send both; they pick one.",
      "Up to 2 rounds of changes on the chosen one.",
      "Tap 2️⃣ Final PDF and 2️⃣ Final Word (so they can update it) and send both. Mark Done.",
    ],
  },
  {
    key: "cvcover", workdays: 2, extras: ["express"], interest: "CV + cover letter", page: "services", on: false, price: 5000, days: "1–2 working days",
    what: "CV plus a cover letter for the job",
    ask: ["About you and the job", "e.g. The job and company you're applying to (paste the advert), education, experience, skills, contacts"],
    files: "Your old CV and the job advert (optional)",
    guide: [
      "Do the CV as in 'CV design'.",
      "Write a one-page cover letter for that job: why them, 2–3 matching achievements, a polite close.",
      "Send both in 2 layouts to choose from (matching CV and letter); up to 2 rounds of changes on the chosen one.",
      "Send the finals as Word and PDF, and tip them to change the company name for each new job. Mark Done.",
    ],
  },
  {
    key: "minisite", workdays: 3, extras: [], interest: "Mini website", page: "services", on: false, price: 10000, recurring: { amount: 5000, period: "yearly" }, days: "2–3 working days",
    what: "A one-page website / digital business card",
    ask: ["What should the page show?", "e.g. Business name, what you do, prices, opening hours, address, phone/WhatsApp, Instagram"],
    files: "Logo and photos (optional)",
    guide: [
      "Tap 🌐 Build the page from this order: the AI fills the form from what they wrote (with their logo and photos) and writes the one page. Fix anything in Clients → this customer.",
      "Address: the order's WEB ADDRESS line says what they chose. Free: in Go live type theirname.sirraddo.com.ng (works at once, no nameservers). Own domain (paid with the order): buy their 1st choice (2nd if taken) at Whogohost in their name, then Go live with it and set up the email names they asked for.",
      "Optional: AI design for a second look, then send the Preview link; they pick; up to 2 rounds of changes. Offer a 📱 QR poster for their shop.",
      "Publish (Go live). The yearly ₦5,000 renewal is added by itself and reminded by email.",
      "Mark Done. In 2–3 months, offer the full Business website (count what they paid towards it if you like).",
    ],
  },
  {
    key: "domain", workdays: 2, extras: [], interest: "Domain + business email", page: "services", on: false, price: 15000, recurring: { amount: 15000, period: "yearly" }, days: "1–2 working days",
    what: "Your own .com.ng name and email address",
    ask: ["The name you want", "e.g. bolacakes.com.ng (give 2–3 choices), the email names you want (info@, sales@) and the Gmail they should forward to"],
    guide: [
      "Check the name is free (Whogohost) and buy it for 1 year (about ₦7,200), in the customer's name and details.",
      "Add the domain to Cloudflare (free) and change the nameservers at Whogohost.",
      "Turn on Cloudflare Email Routing: info@theirdomain → their Gmail (and any other addresses they asked for). They confirm the email from Cloudflare.",
      "Optional: in their Gmail, set 'Send mail as' so they can reply from info@ (needs a free SMTP service; guide them on a call).",
      "Send them a summary: domain, expiry date, email addresses. The yearly ₦15,000 renewal is added by itself. Mark Done.",
    ],
  },
  {
    key: "qrmenu", workdays: 3, extras: [], interest: "QR menu / price list", page: "services", on: false, price: 10000, recurring: { amount: 5000, period: "yearly" }, days: "2–3 working days",
    what: "Customers scan a QR code to see your menu or prices",
    ask: ["Your menu or price list", "e.g. Business name, categories and items with prices, opening hours, WhatsApp for orders (or upload a photo of your current menu)"],
    files: "Photo of the current menu, logo, food/product photos (optional)",
    guide: [
      "Tap 🌐 Build the page from this order: the AI turns their menu (or the photo of it) into a one-page menu site with every item and price. Go live at theirname.sirraddo.com.ng or their own domain.",
      "Give the owner a way to update prices: My store / Manage link, or they send changes on WhatsApp and you update (agree which).",
      "Tap 📱 QR poster: 2 'Scan to see our menu' designs in their colours with the logo and the site address. They pick one; send the print PDF (A5 for tables).",
      "Test the QR code on 2 phones before sending.",
      "The yearly ₦5,000 renewal is added by itself. Mark Done.",
    ],
  },
  {
    key: "posts", workdays: 3, extras: [], interest: "Monthly social media posts", page: "services", on: false, price: 20000, recurring: { amount: 20000, period: "monthly" }, days: "First posts within 3 working days",
    what: "8 designed posts every month, with captions",
    ask: ["About the business and what to post", "e.g. What you sell, offers coming up, your Instagram/Facebook, colours, how often you want to post"],
    files: "Logo and product photos (optional)",
    guide: [
      "Agree a simple plan on WhatsApp: 8 posts a month (2 a week), topics (products, offers, tips, reviews), their colours. First month: show 2 looks and let them pick the style.",
      "Tap 🎨 on this order: the design studio opens with a set of 8 posts in one style (a different photo on each). Write the captions (Marketing → AI captions helps) and send all 8 for approval at the start of the month.",
      "They post them (or you post if they give access; agree it in writing).",
      "Ask them each month for new photos and offers. Keep a folder per customer.",
      "The monthly ₦20,000 renewal is added by itself and reminded by email; pause the work if it isn't paid. Bigger plan (12 posts) = quote ₦30,000.",
    ],
  },
];

// Paid extras the customer can tick on the order form (only for services that list them in `extras`).
export const EXTRAS = {
  express: { label: "Same-day delivery", price: 2000, note: "Order and pay by 12 noon, get your options the same day" },
  animated: { label: "Animated WhatsApp status version", price: 3000, note: "A 10–15 second moving version for your status" },
};
export const EXTRA_GUIDES = {
  express: "Same-day: paid by 12 noon → send the options by 6 pm and the final the same evening. Paid later → by 12 noon the next working day. Start it before anything else.",
  animated: "Animated status: open the order in the design studio (Instant draft), pick the option they chose, tap \"Make animated status video\" and keep the screen open for 12 seconds. Download the MP4, check it plays on your phone, then send it on WhatsApp.",
};
// Checked before ANY design is sent (shown under every design guide in admin).
export const QUALITY_CHECKS = [
  "Spelling and grammar checked twice; names, dates and prices exactly as the customer wrote them.",
  "Phone/WhatsApp number dialled or tapped once to be sure it's right.",
  "Readable on a phone: look at it at 30% size. Main message readable in 3 seconds.",
  "Their logo is sharp (not blurry or stretched) and their colours are used.",
  "Print files: CMYK-safe colours, 300 dpi, 3 mm bleed, text 4 mm from the edge.",
  "Each option shown on a mockup (Admin → Packages → Side services → Mockup maker) and labelled Option 1, 2, 3.",
  "Nothing copied: no other brands' logos, characters or paid photos without a licence. If they sent a style sample, yours matches its mood, layout and colours but uses only their own words, logo and photos.",
];
export const ON_TIME_PROMISE = "If we deliver after the promised date, you get 20% off your next order.";

// Season dates you set in Admin → Design samples → Seasons replace the ones above (pack id → { from, to, label, also }).
const BUILT_SEASONS = {};
export function setSeasonOverrides(map = {}) {
  for (const svc of QUICK_SERVICES) {
    if (!svc.season && !BUILT_SEASONS[svc.key]) continue;
    if (!BUILT_SEASONS[svc.key]) BUILT_SEASONS[svc.key] = svc.season;
    const o = map[svc.key];
    svc.season = o && o.from && o.to ? { ...o } : BUILT_SEASONS[svc.key];
  }
}
/** Is a seasonal pack in its selling window today? (MM-DD windows repeat every year and may cross New Year.) */
export function inSeason(svc, today = new Date(Date.now() + 3600 * 1000).toISOString().slice(0, 10)) {
  if (!svc.season) return true;
  if ((svc.season.also || []).some((w) => inSeason({ season: w }, today))) return true;
  const { from, to } = svc.season;
  if (from.length === 10) return today >= from && today <= to;
  const md = today.slice(5);
  return from <= to ? md >= from && md <= to : md >= from || md <= to;
}

/** The order's total and the extras chosen (unknown or not-offered extras are ignored). */
export function orderTotal(svc, extras = []) {
  const chosen = (Array.isArray(extras) ? extras : []).filter((x, i, a) => a.indexOf(x) === i && (svc.extras || []).includes(x) && EXTRAS[x]);
  return { chosen, total: svc.price + chosen.reduce((n, x) => n + EXTRAS[x].price, 0) };
}

/** Working days after a date (Mon–Fri). */
export function addWorkdays(date, n) {
  const d = new Date(date + "T12:00:00Z");
  let left = n;
  while (left > 0) { d.setUTCDate(d.getUTCDate() + 1); const w = d.getUTCDay(); if (w !== 0 && w !== 6) left--; }
  return d.toISOString().slice(0, 10);
}

export const QUICK_KEYS = QUICK_SERVICES.map((s) => s.key);
export const QUICK_NAMES = QUICK_SERVICES.map((s) => s.interest);
// Old names still work for orders made before a pack was renamed or split.
const OLD_NAMES = { "Ramadan & Sallah pack": "Sallah (Eid) pack" };
export const quickByInterest = (interest) => QUICK_SERVICES.find((s) => s.interest === (OLD_NAMES[interest] || interest)) || null;
// Paid downloads (template shop, free tools' clean files): small orders too, paid in full, delivered by a private link.
export const DOWNLOAD_INTERESTS = ["Design template", "CV download", "QR poster download"];
export const isDownload = (interest) => DOWNLOAD_INTERESTS.includes(interest);
export const isQuick = (interest) => !!quickByInterest(interest) || isDownload(interest) || interest === "Printing" || interest === "Bulk package";
export const quickPrice = (interest) => quickByInterest(interest)?.price ?? null;

// Kept for existing imports (the design page).
export const DESIGN_SERVICES = QUICK_SERVICES.filter((s) => s.page === "design");
export const DESIGN_NAMES = QUICK_NAMES; // every quick service is a valid package name
export const isDesign = isQuick;
export const designPrice = quickPrice;

/** Which services the website shows: the owner's choice (setting svc_visible, keys separated by commas) or the defaults. */
export function visibleKeys(settings = {}, today) {
  const raw = settings.svc_visible;
  let keys;
  if (raw == null || raw === "") keys = QUICK_SERVICES.filter((s) => s.on).map((s) => s.key);
  else if (raw === "none") keys = [];
  else { const want = new Set(String(raw).split(",").map((k) => k.trim())); keys = QUICK_KEYS.filter((k) => want.has(k)); }
  // Seasonal packs only show in their window, even when switched on.
  return keys.filter((k) => inSeason(QUICK_SERVICES.find((s) => s.key === k), today));
}

export const DESIGN_SIZES = [
  "WhatsApp / Instagram post (square)", "WhatsApp / Instagram status (tall)", "Facebook post", "A4 print", "A5 print (handbill)",
  "Banner / roll-up", "Business card", "Not sure: please advise",
];

const str = (v, n) => (typeof v === "string" ? v.replace(/\r/g, "").trim().slice(0, n) : "");
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const naira = (n) => "₦" + Number(n).toLocaleString("en-NG");

/** Checks an order from the form and writes it up as the request's details (what we need to do the job). */
// Form boxes → order lines. The admin design studio reads these labels back.
export const INFO_FIELDS = [
  ["sell", "What they sell", 200], ["person", "Name on card", 60], ["title", "Job title", 60],
  ["phone", "Phone on design", 60], ["bizmail", "Email on design", 100], ["web", "Website", 100],
  ["address", "Address / area", 150], ["socials", "Social handles", 120],
  // What the design studio's words were corrected to (the big words, the smaller lines joined with " / ", the badge).
  ["headline", "Headline on design", 120], ["lines", "Smaller text on design", 400], ["badge", "Badge on design", 40],
];
// The design studio's "Save details to the order": replace (or add, or remove when empty) the labelled info lines.
const INFO_LABELS = ["Business name", ...INFO_FIELDS.map(([, label]) => label)];
export function setOrderInfo(details, info = {}) {
  let lines = String(details || "").split("\n");
  for (const label of INFO_LABELS) {
    if (!(label in info)) continue;
    const max = (INFO_FIELDS.find(([, l]) => l === label) || [0, 0, 200])[2];
    const v = String(info[label] ?? "").replace(/[\r\n]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
    const at = lines.findIndex((l) => l.startsWith(label + ":"));
    if (at >= 0) { if (v) lines[at] = `${label}: ${v}`; else lines.splice(at, 1); continue; }
    if (!v) continue;
    // New line: after the other info lines, or before the first blank line (the end of the order summary).
    let pos = -1; lines.forEach((l, i) => { if (INFO_LABELS.some((x) => l.startsWith(x + ":"))) pos = i; });
    if (pos < 0) { pos = lines.findIndex((l) => !l.trim()); pos = pos < 0 ? lines.length : pos; } else pos += 1;
    lines.splice(pos, 0, `${label}: ${v}`);
  }
  return lines.join("\n");
}
const OPTIONAL_WORDS = new Set(["card", "logo", "brand"]);
// cat: the price list from admin (api/_lib/catalog.mjs); without it the built-in prices and extras are used.
export function cleanOrder(body = {}, allowed = QUICK_KEYS, cat = null) {
  const svc = quickByInterest(body.service);
  if (!svc) throw Object.assign(new Error("Please choose a service."), { status: 400 });
  if (!allowed.includes(svc.key)) throw Object.assign(new Error("That service isn't available right now. Please message us on WhatsApp."), { status: 400 });
  const words = str(body.words, 1500);
  // Separate boxes from the form (business name, what they sell, phone to show…), one labelled line each.
  const raw = body.info && typeof body.info === "object" ? body.info : {};
  const info = INFO_FIELDS.map(([k, label, max]) => [label, str(raw[k], max)]).filter(([, v]) => v);
  const business = str(body.business, 200);
  if (words.length < 5 && !(info.length || business)) throw Object.assign(new Error(`Please fill in "${svc.ask[0]}".`), { status: 400 });
  if (words.length < 5 && !OPTIONAL_WORDS.has(svc.key) && !info.length) throw Object.assign(new Error(`Please fill in "${svc.ask[0]}".`), { status: 400 });
  const size = svc.design ? (DESIGN_SIZES.includes(body.size) ? body.size : "Not sure: please advise") : "";
  const colours = svc.design ? str(body.colours, 200) : "";
  const style = svc.design ? str(body.style, 300) : "";
  const deadline = ISO.test(String(body.deadline || "")) ? body.deadline : "";
  const files = (Array.isArray(body.files) ? body.files : []).slice(0, maxFilesFor(svc.key))
    .map((f) => ({ url: str(f?.url, 400), name: str(f?.name, 60) || "file" }))
    .filter((f) => /^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1)/.test(f.url));
  let chosen, total, extraLabels, base = svc.price, priceLines = null, rushDays = null, extraRevisions = 0;
  if (cat) {
    const { priceService } = CATALOG;
    const p = priceService(svc, body.extras, cat);
    base = p.base; total = p.total; chosen = p.chosen.map((a) => a.id); priceLines = p.lines; rushDays = p.rushDays; extraRevisions = p.extraRevisions;
    extraLabels = p.chosen.map((a) => `${a.label} (+${naira(a.price)})`);
  } else {
    ({ chosen, total } = orderTotal(svc, body.extras));
    extraLabels = chosen.map((x) => `${EXTRAS[x].label} (+${naira(EXTRAS[x].price)})`);
    priceLines = [{ label: svc.interest, amount: svc.price }, ...chosen.map((x) => ({ label: EXTRAS[x].label, amount: EXTRAS[x].price, addon: x }))];
  }
  // 🌐 Mini website: the free SIRRADDO address (one name) or their own domain (.com.ng / .com, 2 name choices, priced).
  let address = null;
  // (The order form always sends one; older links and packages without it still work, the address is agreed later.)
  if (ADDRESS_KEYS.includes(svc.key) && body.address !== undefined && body.address !== null) {
    address = cleanAddress(body.address);
    if (address.type === "own") {
      total += address.price;
      priceLines = [...(priceLines || []), { label: `Own domain (${address.tld}) + business email, first year`, amount: address.price }];
    }
  }
  // Samples of a design they like: used for the style only (lines start with ◦ so the studio doesn't treat them as photos).
  const samples = (Array.isArray(body.samples) ? body.samples : []).slice(0, 2)
    .map((f) => ({ url: str(f?.url, 400), name: str(f?.name, 60) || "sample" }))
    .filter((f) => /^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1)/.test(f.url));
  const lines = [
    `ORDER: ${svc.interest} (${naira(base)}${svc.recurring ? `, then ${naira(svc.recurring.amount)} ${svc.recurring.period === "monthly" ? "a month" : "a year"}` : ""})`,
    chosen.length ? `Extras: ${extraLabels.join(", ")} · Total ${naira(total)}` : null,
    size && `Size / where it's used: ${size}`,
    deadline && `Needed by: ${deadline}`,
    colours && `Colours: ${colours}`,
    style && `Style / ideas: ${style}`,
    address && (address.type === "free"
      ? `WEB ADDRESS: Free SIRRADDO address · ${address.sub}.sirraddo.com.ng`
      : `WEB ADDRESS: Their own domain (${address.tld}, ${naira(address.price)} a year incl. business email) · 1st choice: ${address.names[0]} · 2nd choice: ${address.names[1] || "-"}${address.emails ? ` · Email names: ${address.emails}` : ""}${address.forward ? ` · Forward emails to: ${address.forward}` : ""}`),
    address && address.type === "own" ? `Total with domain: ${naira(total)}` : null,
    str(body.sampleNote, 300) && `Picked from the design samples: ${str(body.sampleNote, 300)}`,
    str(body.look, 80) && `Look they picked in the preview: ${str(body.look, 80)}`,
    info.length || business ? "" : null,
    business && `Business name: ${business}`,
    ...info.map(([label, v]) => `${label}: ${v}`),
    ...(words ? ["", `${svc.ask[0]}:`, words] : []),
    files.length ? "" : null,
    files.length ? `Files (${files.length}):` : null,
    ...files.map((f) => `• ${f.name}: ${f.url}`),
    samples.length ? "" : null,
    samples.length ? `Style samples they like (${samples.length}): match the look, never copy their words, logos or pictures` : null,
    ...samples.map((f) => `◦ ${f.name}: ${f.url}`),
  ].filter((x) => x !== null && x !== false);
  return { svc, samples, extras: chosen, total, lines: priceLines, rushDays, extraRevisions, service: svc.interest, size, deadline, details: lines.join("\n").replace(/\n{3,}/g, "\n\n").slice(0, 3800), files, address };
}
export const cleanDesignOrder = (body) => cleanOrder(body);
// Filled in by catalog.mjs (it imports this file, so it can't be imported back here).
export const CATALOG = {};

/** How many logo/photo files each design order can send: a Mini website needs more (a gallery); others 6. */
export const maxFilesFor = (key) => (key === "minisite" ? 20 : 6);

// ---------- 🌐 Web address for one-page sites (Mini website) ----------
export const ADDRESS_KEYS = ["minisite"];
export const DOMAIN_PRICES = { ".com.ng": 15000, ".com": 25000 }; // first year incl. business email; the same each year to renew
const slugName = (v) => String(v || "").toLowerCase().trim().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\.sirraddo\.com\.ng$/, "").replace(/(\.com\.ng|\.com|\.ng)$/, "").replace(/[^a-z0-9-]+/g, "").replace(/^-+|-+$/g, "").slice(0, 40);
/** { type: "free", sub } or { type: "own", tld, price, names: [1st, 2nd], emails, forward }. Throws a friendly 400. */
export function cleanAddress(a = {}) {
  const bad = (m) => Object.assign(new Error(m), { status: 400 });
  if (!a || typeof a !== "object" || !["free", "own"].includes(a.type)) throw bad("Please choose your web address: a free SIRRADDO address or your own domain.");
  if (a.type === "free") {
    const sub = slugName(a.sub);
    if (sub.length < 2) throw bad("Please type the name for your free address (e.g. kassytreats).");
    if (["www", "admin", "api", "mail", "app", "my", "staff"].includes(sub)) throw bad("That name isn't available. Please try another.");
    return { type: "free", sub };
  }
  const tld = DOMAIN_PRICES[a.tld] ? a.tld : ".com.ng";
  const names = (Array.isArray(a.names) ? a.names : []).map(slugName).filter((x) => x.length >= 2).slice(0, 2).map((x) => x + tld);
  if (!names.length) throw bad("Please type the domain name you want (e.g. kassytreats).");
  const emails = String(a.emails || "").replace(/[^a-z0-9@,. _-]/gi, "").slice(0, 120).trim();
  const forward = String(a.forward || "").trim().slice(0, 120);
  if (forward && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(forward)) throw bad("Please check the email where your business emails should arrive.");
  return { type: "own", tld, price: DOMAIN_PRICES[tld], names, emails, forward };
}
