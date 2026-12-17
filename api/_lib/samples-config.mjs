// 🎨 The design samples page (/design-samples): every sample in ONE place. Edit the wording, add a sample or a set
// here; Admin → Design samples changes the order of the seasonal packs, hides any pack or set, changes season dates and
// adds photos to a set (upload, or make them with the AI picture tool). Samples are drawn live by the same design tools
// customers use, so dates are always in the future and every fix reaches every sample.
// Sample contacts: always 08000000000 and "yourbusiness" addresses; they get a faint SAMPLE mark on the page.
// Words can hold dates that never go stale: {date:sat+3} = a Saturday at least 3 weeks from today ("Saturday 9 January
// 2027"), {short:fri+3} = "Fri 8 Jan", {year} = the coming New Year from November, otherwise this year.

export const SAMPLE_PHONE = "08000000000";

// Businesses: each set has its own name, wording, colours and fonts. photos: files we have the right to use
// (Kassy Treats' own product photos), plus any added in admin. prompts: what the AI picture tool makes for the set.
export const SETS = [
  { id: "bakery", about: "a bakery and small chops business", title: "Bakery and small chops", business: "Kassy Treats & More", place: "Ibadan", colours: "#4A2417, #D9A85B, #FBF5EC", fonts: { head: "DM Serif Display", body: "Poppins" },
    photos: ["/assets/samples-photos/cake.webp", "/assets/samples-photos/meat-pie.webp", "/assets/samples-photos/parfait.webp", "/assets/samples-photos/snacks.webp", "/assets/samples-photos/plantain-chips.webp", "/assets/samples-photos/zobo.webp"],
    prompts: ["a chocolate birthday cake with gold drip on a cake stand, bakery counter, soft light", "a tray of golden meat pies and sausage rolls on a wooden table"] },
  { id: "church", about: "a church", title: "Church and ministry", business: "Grace Assembly Ibadan", place: "Agodi, Ibadan", colours: "#2B124C, #E0B354, #F7F2FB", fonts: { head: "Cinzel", body: "Poppins" },
    prompts: ["a joyful church choir in purple robes singing in a bright church hall, no text", "a church hall with raised hands in worship, warm stage lights, no text"] },
  { id: "school", about: "a school", title: "School admission", business: "Brightpath Academy", place: "Bodija, Ibadan", colours: "#0B4F6C, #F4C430, #EEF6FA", fonts: { head: "Montserrat", body: "Montserrat" },
    prompts: ["smiling Nigerian primary school pupils in blue uniforms in a bright classroom", "a clean modern school building with a playground, sunny day, no text"] },
  { id: "realestate", about: "a real estate company", title: "Real estate", business: "Crestline Homes & Properties", place: "Akobo, Ibadan", colours: "#0B2545, #D4AF37, #F8F5EE", fonts: { head: "Playfair Display", body: "Montserrat" },
    prompts: ["a modern two-storey duplex with a gate and paved compound in a Nigerian estate, blue sky, no text", "a dry plot of land with beacons in a quiet estate road, no text"] },
  { id: "salon", about: "a hair and beauty salon", title: "Salon and beauty", business: "Glow Haven Salon", place: "Bodija, Ibadan", colours: "#5B1E4F, #E6B89C, #FCEAF1", fonts: { head: "DM Serif Display", body: "Poppins" },
    prompts: ["a Nigerian woman with neat knotless braids, smiling, salon background", "a manicurist painting gel nails in a clean salon"] },
  { id: "fashion", about: "a fashion designer", title: "Fashion and tailoring", business: "Zainab Stitches", place: "Ring Road, Ibadan", colours: "#8E1F4E, #F1D3A1, #FFF1F5", fonts: { head: "Cormorant Garamond", body: "Montserrat" },
    prompts: ["a Nigerian woman in an elegant ankara gown, studio portrait", "a tailor measuring fabric on a cutting table with colourful ankara fabrics"] },
  { id: "fuel", about: "a filling station and gas plant", title: "Filling station and gas plant", business: "PrimeFuel Station & Gas", place: "Ring Road, Ibadan", colours: "#0E5A3A, #F4C430, #EEF7F0", fonts: { head: "Oswald", body: "Montserrat" },
    prompts: ["a clean modern filling station forecourt with pumps at dusk, no brand names, no text", "a row of LPG gas cylinders at a gas plant, clean and safe, no text"] },
  { id: "phones", about: "a phone and gadget shop", title: "Phones and electronics", business: "Gadget Corner Ibadan", place: "Dugbe, Ibadan", colours: "#1E2229, #B8E04A, #F2F4F0", fonts: { head: "Bebas Neue", body: "Oswald" },
    prompts: ["a modern smartphone and wireless earbuds on a dark surface, no logos, no text", "a neat phone accessories shop counter with chargers and cases, no brand names"] },
  { id: "pharmacy", about: "a pharmacy and clinic", title: "Pharmacy and clinic", business: "OliveCare Pharmacy & Clinic", place: "Challenge, Ibadan", colours: "#0B4F6C, #7FD1A8, #F2FAF6", fonts: { head: "Montserrat", body: "Montserrat" },
    prompts: ["a friendly Nigerian pharmacist in a white coat at a clean pharmacy counter", "a nurse checking a patient's blood pressure in a bright clinic room"] },
  { id: "restaurant", about: "a restaurant", title: "Restaurant and food vendor", business: "Mama Tee's Kitchen", place: "Mokola, Ibadan", colours: "#9A2A0C, #FDCB3C, #FFF4E6", fonts: { head: "DM Serif Display", body: "Poppins" },
    prompts: ["a plate of smoky party jollof rice with fried plantain and chicken, top view", "a bowl of egusi soup with pounded yam on a wooden table"] },
  { id: "events", about: "an events and DJ business", title: "Events and DJ", business: "DJ Spinz Events", place: "Ibadan", colours: "#1B1033, #FF4FA3, #F6F0FF", fonts: { head: "Bebas Neue", body: "Montserrat" },
    prompts: ["a DJ booth with colourful party lights and a dancing crowd, no text", "an elegant event hall decorated with gold chairs and flowers"] },
  { id: "law", about: "a law firm", title: "Lawyer and consultant", business: "Adebayo & Co.", place: "Jericho, Ibadan", colours: "#121417, #C9A227, #F7F5EE", fonts: { head: "Cinzel", body: "Inter" },
    prompts: ["a confident Nigerian lawyer in a suit in a modern office with law books", "two professionals shaking hands across a desk in a bright office"] },
];

// Seasonal packs (the season dates come from the price list, Admin → Design samples → Seasons can change them).
export const PACKS = [
  { id: "xmas", service: "xmas", title: "Christmas & New Year pack", slug: "christmas" },
  { id: "ramadan", service: "ramadan", title: "Ramadan pack", slug: "ramadan" },
  { id: "sallah", service: "sallah", title: "Sallah (Eid) pack", slug: "sallah" },
  { id: "easter", service: "easter", title: "Easter pack", slug: "easter" },
  { id: "independence", service: "independence", title: "Independence Day pack", slug: "independence-day" },
];

// Design types (filters, sections and their own pages).
export const TYPES = [
  { id: "flyer", title: "Flyers", slug: "flyers", intro: "Promo flyers in many looks: each with its own layout, colours and fonts." },
  { id: "menu", title: "Menus and price lists", slug: "menus", intro: "List 4 or more items with their prices and we design them as a menu or price list, with a clear price column." },
  { id: "social", title: "Social media posts", slug: "social-media", intro: "A set of posts in one style, each with its own message." },
  { id: "invite", title: "Invitations and programmes", slug: "invitations", intro: "Weddings, birthdays, naming ceremonies, funerals, graduations and anniversaries." },
  { id: "card", title: "Business cards", slug: "business-cards", intro: "Front and back in one picture. The back has a QR code that opens your WhatsApp or website." },
  { id: "logo", title: "Logos", slug: "logos", intro: "Logos made from the business name, shown in other colours, on dark, in black and white, and on simple mockups." },
  { id: "label", title: "Labels and stickers", slug: "labels", intro: "Product labels and round stickers. Claims and registration numbers are placeholders: you supply your own." },
  { id: "banner", title: "Banners", slug: "banners", intro: "Wide banners for shop fronts, events and roll-up stands." },
  { id: "letterhead", title: "Letterheads", slug: "letterheads", intro: "A4 letterheads with the business details at the top and bottom." },
  { id: "status", title: "Animated status and TikTok videos", slug: "status-videos", intro: "Moving designs for WhatsApp status and TikTok, in our animation styles." },
];
export const OCCASIONS = [
  ["christmas", "Christmas"], ["ramadan", "Ramadan"], ["sallah", "Sallah"], ["easter", "Easter"], ["independence", "Independence"], ["wedding", "Wedding"],
  ["birthday", "Birthday"], ["naming", "Naming"], ["funeral", "Funeral"], ["graduation", "Graduation"], ["anniversary", "Anniversary"], ["opening", "Opening"], ["promo", "Promo"],
];

// The samples. kind: flyer | menu | social | invite | card | logo | label | banner | letterhead | status | pack (seasonal).
// layout/look: the design tool's names. photo: true = needs a photo (shown only once the set has photos).
export const SAMPLES = [
  // ---------- Bakery (Kassy Treats) ----------
  { id: "bakery-flyer-1", set: "bakery", kind: "flyer", occasion: "promo", layout: "Bold photo", look: "Warm bakery", photo: true, words: "Birthday cakes baked to order\nOrder 3 days ahead\nWe deliver across Ibadan\n10% off this month" },
  { id: "bakery-flyer-2", set: "bakery", kind: "flyer", occasion: "promo", layout: "Product showcase", look: "Luxury showcase", photo: true, words: "Fresh meat pies every morning\nBox of 6 – ₦4,500\nParty orders welcome" },
  { id: "bakery-flyer-3", set: "bakery", kind: "flyer", occasion: "promo", layout: "Polaroid", look: "Party pop", photo: true, words: "Weekend parfait special\nBuy 2, get 1 free\nThis Saturday only" },
  { id: "bakery-menu-1", set: "bakery", kind: "menu", layout: "Classic menu", look: "Warm bakery", photo: true, words: "Our menu:\nBirthday cake (8 inch) – ₦25,000\nCupcakes, box of 6 – ₦6,000\nMeat pie – ₦800\nSausage roll – ₦600\nParfait cup – ₦2,500\nSmall chops pack – ₦3,500\nZobo (50cl) – ₦700\nOrder on WhatsApp. We deliver." },
  { id: "bakery-menu-2", set: "bakery", kind: "menu", layout: "Dark menu", look: "Night glow", words: "Price list:\nPuff-puff (20 pcs) – ₦1,500\nSamosa (10 pcs) – ₦2,500\nSpring rolls (10 pcs) – ₦2,500\nPeppered gizzard – ₦3,000\nParty tray (50 guests) – ₦45,000\nBook 2 days ahead." },
  { id: "bakery-social-1", set: "bakery", kind: "social", occasion: "promo", layout: "Diagonal sticker", look: "Bold street", photo: true, words: "New flavour: red velvet cupcakes\nBox of 6 – ₦6,500\nDM to order" },
  { id: "bakery-card", set: "bakery", kind: "card", layout: "Classic card", words: "Kassy Adeyemo\nCEO\nCakes, small chops and drinks", info: { person: "Kassy Adeyemo", title: "CEO", email: "hello@yourbusiness.com.ng", web: "yourbusiness.com.ng" } },
  { id: "bakery-logo", set: "bakery", kind: "logo", what: "cakes and pastries" },
  { id: "bakery-label", set: "bakery", kind: "label", words: "Hibiscus Zobo Drink\n[your claim]\nServe chilled · 50cl\nNAFDAC No: ____\nBest before: see cap" },
  { id: "bakery-status", set: "bakery", kind: "status", occasion: "promo", layout: "Centered hero", look: "Warm bakery", photo: true, anim: "pop-in", words: "Cupcakes are back!\nBox of 6 – ₦6,000\nOrder on WhatsApp" },

  // ---------- Church ----------
  { id: "church-flyer-1", set: "church", kind: "flyer", occasion: "event", layout: "Poster type", look: "Royal", photo: true, words: "3-Day Power & Prophetic Conference\nTheme: Open Doors\n{short:fri+3} – {short:sun+3}, 5pm daily\nFree bus pick-up available" },
  { id: "church-flyer-2", set: "church", kind: "flyer", occasion: "event", layout: "Editorial", look: "Faith & calm", photo: true, words: "Sunday Thanksgiving Service\n{date:sun+3}, 8am\nCome and give thanks with us" },
  { id: "church-invite", set: "church", kind: "invite", occasion: "wedding", business: "Funmi & Dayo", words: "Holy matrimony of Funmi & Dayo\n{date:sat+4}, 10am\nGrace Assembly, Agodi\nReception follows" },
  { id: "church-banner", set: "church", kind: "banner", words: "Crossover Night Service\n31 December, 10pm till dawn\nAll are welcome" },
  { id: "church-letterhead", set: "church", kind: "letterhead", words: "Grace Assembly Ibadan\nAgodi, Ibadan · 08000000000 · info@yourbusiness.com.ng" },
  { id: "church-logo", set: "church", kind: "logo", what: "church" },

  // ---------- School ----------
  { id: "school-flyer-1", set: "school", kind: "flyer", occasion: "promo", layout: "Split", look: "Clean corporate", photo: true, words: "Admission is in progress\nCreche, Nursery and Primary\nSmall classes, qualified teachers\nSchool bus available" },
  { id: "school-flyer-2", set: "school", kind: "flyer", occasion: "promo", layout: "Side band", look: "Kids fun", photo: true, words: "Entrance exam\n{date:sat+3}, 9am\nRegister at the school office" },
  { id: "school-banner", set: "school", kind: "banner", words: "Admission in progress\nCreche · Nursery · Primary\nSmall classes, qualified teachers" },
  { id: "school-letterhead", set: "school", kind: "letterhead", words: "Brightpath Academy\nBodija, Ibadan · 08000000000 · admin@yourbusiness.com.ng" },
  { id: "school-card", set: "school", kind: "card", layout: "Split card", words: "Mrs Bisi Ola\nHead Teacher", info: { person: "Mrs Bisi Ola", title: "Head Teacher", email: "admin@yourbusiness.com.ng", web: "yourbusiness.com.ng" } },

  // ---------- Real estate ----------
  { id: "realestate-flyer-1", set: "realestate", kind: "flyer", occasion: "promo", layout: "Bold photo", look: "Luxury showcase", photo: true, words: "Royal Palm Estate, Akobo\n600sqm dry land with C of O\nOutright: ₦3.5M\n6-month payment plan\nFree site inspection every Saturday" },
  { id: "realestate-flyer-2", set: "realestate", kind: "flyer", occasion: "promo", layout: "Magazine cover", look: "Luxury gold", photo: true, words: "4-bedroom duplex for sale\nBQ, fitted kitchen, gated estate\n₦85M" },
  { id: "realestate-card", set: "realestate", kind: "card", layout: "Luxury foil card", words: "Tobi Alade\nSales Manager", info: { person: "Tobi Alade", title: "Sales Manager", email: "sales@yourbusiness.com.ng", web: "yourbusiness.com.ng" } },
  { id: "realestate-banner", set: "realestate", kind: "banner", words: "Land for sale: Royal Palm Estate\n600sqm · C of O · Payment plan\nFree site inspection every Saturday" },
  { id: "realestate-logo", set: "realestate", kind: "logo", what: "real estate" },

  // ---------- Salon ----------
  { id: "salon-menu", set: "salon", kind: "menu", layout: "Dark menu", look: "Sweet boutique", words: "Our services:\nKnotless braids – ₦25,000\nFrontal wig install – ₦15,000\nNatural hair treatment – ₦8,000\nGel nails & pedicure – ₦10,000\nLashes – ₦7,000\nHome service available. Book on WhatsApp." },
  { id: "salon-flyer-1", set: "salon", kind: "flyer", occasion: "promo", layout: "Full-bleed overlay", look: "Sweet boutique", photo: true, words: "Braids that last\n20% off every Tuesday\nBook your slot today" },
  { id: "salon-status", set: "salon", kind: "status", occasion: "promo", layout: "Clean frame", look: "Elegant script", photo: true, anim: "wipe", words: "New: gel nails\nFrom ₦10,000\nBook on WhatsApp" },
  { id: "salon-card", set: "salon", kind: "card", layout: "Minimal card", words: "Ada Okafor\nLead Stylist", info: { person: "Ada Okafor", title: "Lead Stylist", email: "book@yourbusiness.com.ng", web: "yourbusiness.com.ng" } },
  { id: "salon-logo", set: "salon", kind: "logo", what: "hair salon" },

  // ---------- Fashion ----------
  { id: "fashion-flyer-1", set: "fashion", kind: "flyer", occasion: "promo", layout: "Magazine cover", look: "Afro print", photo: true, words: "Aso-ebi made to measure\nReady in 7 days\nBook a fitting" },
  { id: "fashion-menu", set: "fashion", kind: "menu", layout: "Classic menu", look: "Afro print", words: "Price list:\nAnkara gown – ₦18,000\nAgbada (3 pieces) – ₦45,000\nKaftan – ₦15,000\nAlterations – from ₦2,000\nBring your fabric or choose ours." },
  { id: "fashion-label", set: "fashion", kind: "label", words: "Zainab Stitches\nHandmade in Ibadan\nSize: ____\nCare: hand wash" },
  { id: "fashion-logo", set: "fashion", kind: "logo", what: "fashion" },

  // ---------- Filling station and gas ----------
  { id: "fuel-flyer-1", set: "fuel", kind: "flyer", occasion: "promo", layout: "Split", look: "Sporty", photo: true, words: "Gas refill: fair price, full measure\n12.5kg refill – ₦15,000\nOpen 6am – 10pm daily" },
  { id: "fuel-menu", set: "fuel", kind: "menu", layout: "Dark menu", look: "Night glow", words: "Price list:\nPetrol (PMS) – ₦950/litre\nDiesel (AGO) – ₦1,100/litre\nCooking gas – ₦1,200/kg\nKerosene – ₦1,300/litre\nPrices change daily. Bulk supply available." },
  { id: "fuel-banner", set: "fuel", kind: "banner", words: "Cooking gas available\nRefill · New cylinders · Delivery\nOpen daily 6am – 10pm" },
  { id: "fuel-logo", set: "fuel", kind: "logo", what: "filling station" },

  // ---------- Phones ----------
  { id: "phones-flyer-1", set: "phones", kind: "flyer", occasion: "promo", layout: "Diagonal sticker", look: "Bold street", photo: true, words: "New and UK-used phones\nLaptops and accessories\n3-month warranty\nSwap your old phone" },
  { id: "phones-menu", set: "phones", kind: "menu", layout: "Dark menu", look: "Bold street", words: "Our products:\nFast charger – ₦6,500\nWireless earbuds – ₦15,000\nPower bank (20,000mAh) – ₦18,000\nScreen guard – ₦2,500\nPhone pouch – ₦3,000\nRepairs while you wait." },
  { id: "phones-sticker", set: "phones", kind: "label", shape: "round", words: "Gadget Corner\nWarranty: 3 months\nIbadan" },
  { id: "phones-status", set: "phones", kind: "status", occasion: "promo", layout: "Poster type", look: "Bold street", photo: true, anim: "slide-left", words: "Weekend deals\nUp to 20% off accessories\nThis weekend only" },

  // ---------- Pharmacy and clinic ----------
  { id: "pharmacy-flyer-1", set: "pharmacy", kind: "flyer", occasion: "promo", layout: "Clean frame", look: "Clean corporate", photo: true, words: "Free blood pressure check\nEvery Saturday, 9am – 1pm\nTalk to our pharmacist" },
  { id: "pharmacy-letterhead", set: "pharmacy", kind: "letterhead", words: "OliveCare Pharmacy & Clinic\nChallenge, Ibadan · 08000000000 · care@yourbusiness.com.ng" },
  { id: "pharmacy-card", set: "pharmacy", kind: "card", layout: "Monogram card", words: "Pharm. Kemi Bello\nSuperintendent Pharmacist", info: { person: "Pharm. Kemi Bello", title: "Superintendent Pharmacist", email: "care@yourbusiness.com.ng", web: "yourbusiness.com.ng" } },
  { id: "pharmacy-logo", set: "pharmacy", kind: "logo", what: "pharmacy" },

  // ---------- Restaurant ----------
  { id: "restaurant-menu-1", set: "restaurant", kind: "menu", layout: "Classic menu", look: "Warm bakery", photo: true, words: "Our menu:\nParty jollof & chicken – ₦3,500\nFried rice & turkey – ₦4,000\nEgusi & pounded yam – ₦3,000\nAmala & ewedu – ₦2,500\nPepper soup (goat) – ₦3,000\nChapman – ₦1,500\nDelivery within Mokola." },
  { id: "restaurant-flyer-1", set: "restaurant", kind: "flyer", occasion: "promo", layout: "Bold photo", look: "Festive", photo: true, words: "Weekend jollof special\nParty tray for 10 – ₦30,000\nOrder by Friday" },
  { id: "restaurant-status", set: "restaurant", kind: "status", occasion: "promo", layout: "Full-bleed overlay", look: "Warm bakery", photo: true, anim: "slide-bottom", words: "Hot amala is ready!\nFrom ₦2,500\nWe deliver" },
  { id: "restaurant-banner", set: "restaurant", kind: "banner", words: "Mama Tee's Kitchen\nHome-cooked meals · Catering · Delivery\nOpen daily 8am – 9pm" },

  // ---------- Events ----------
  { id: "events-flyer-1", set: "events", kind: "flyer", occasion: "event", layout: "Poster type", look: "Night glow", photo: true, words: "Owambe Night Live\n{date:sat+3}, 8pm\nDJ, MC and live band\nTables from ₦50,000" },
  { id: "events-menu", set: "events", kind: "menu", layout: "Dark menu", look: "Party pop", words: "Our services:\nDJ (5 hours) – ₦80,000\nMC – ₦60,000\nSound & lights – ₦120,000\nChairs & canopy (100 guests) – ₦70,000\nDecor – from ₦150,000\nBook 2 weeks ahead." },
  { id: "events-status", set: "events", kind: "status", occasion: "event", layout: "Poster type", look: "Party pop", photo: true, anim: "bounce", words: "This Saturday!\nOwambe Night Live\nTickets selling fast" },

  // ---------- Law ----------
  { id: "law-card", set: "law", kind: "card", layout: "Luxury foil card", words: "Barr. Tunde Adebayo\nPrincipal Partner\nCorporate & Property Law", info: { person: "Barr. Tunde Adebayo", title: "Principal Partner", email: "info@yourbusiness.com.ng", web: "yourbusiness.com.ng" } },
  { id: "law-letterhead", set: "law", kind: "letterhead", words: "Adebayo & Co.\nBarristers & Solicitors · Jericho, Ibadan · 08000000000 · info@yourbusiness.com.ng" },
  { id: "law-flyer-1", set: "law", kind: "flyer", occasion: "promo", layout: "Editorial", look: "Clean corporate", photo: true, words: "Buying land? Check the title first\nC of O, survey and deed checks\nBook a consultation" },
  { id: "law-logo", set: "law", kind: "logo", what: "law firm" },

  // ---------- Invitations (more than weddings) ----------
  { id: "invite-wedding", set: "events", kind: "invite", occasion: "wedding", layout: "Editorial", look: "Elegant script", business: "Bola & Tunde", words: "Wedding of Bola & Tunde\n{date:sat+4}, 11am\nRoyal Gardens, Ibadan\nColours of the day: gold and wine" },
  { id: "invite-birthday", set: "events", kind: "invite", occasion: "birthday", layout: "Polaroid", look: "Party pop", business: "Tolu is 40!", words: "Join us to celebrate Tolu's 40th birthday\n{date:sat+3}, 4pm\nThe Garden Lounge, Bodija\nDress code: all white" },
  { id: "invite-naming", set: "events", kind: "invite", occasion: "naming", layout: "Clean frame", look: "Fresh & natural", business: "Naming ceremony", words: "Please join us to welcome our baby girl\n{date:sat+3}, 10am\nOur home, Oluyole, Ibadan\nCome and rejoice with us" },
  { id: "invite-funeral", set: "events", kind: "invite", occasion: "funeral", layout: "Ticket", look: "Faith & calm", business: "Celebration of life", words: "Funeral service for our dear mother\n{date:fri+4}, 10am\nGrace Assembly, Agodi\nReception follows" },
  { id: "invite-graduation", set: "events", kind: "invite", occasion: "graduation", layout: "Side band", look: "Royal", business: "Graduation party", words: "Celebrate with Dami: B.Sc. Accounting\n{date:sat+3}, 3pm\nOld Bodija, Ibadan\nRSVP to the number below" },
  { id: "invite-anniversary", set: "events", kind: "invite", occasion: "anniversary", layout: "Centered hero", look: "Luxury gold", business: "25 years of love", words: "Silver wedding anniversary of Mr & Mrs Ojo\n{date:sat+4}, 12 noon\nRoyal Gardens, Ibadan" },

  // ---------- Seasonal packs ----------
  { id: "pack-xmas-1", set: "bakery", kind: "pack", pack: "xmas", occasion: "christmas", layout: "Centered hero", photo: true, words: "Christmas cake sale\n20% off all cakes\nTill 24 December" },
  { id: "pack-xmas-2", set: "bakery", kind: "pack", pack: "xmas", occasion: "christmas", layout: "Poster type", words: "Season's greetings\nfrom all of us at Kassy Treats & More\nThank you for a wonderful year" },
  { id: "pack-xmas-3", set: "church", kind: "pack", pack: "xmas", occasion: "christmas", layout: "Editorial", own: true, words: "Happy New Year {year}\nCrossover service: 31 December, 10pm\nAll are welcome" },
  { id: "pack-ramadan-1", set: "bakery", kind: "pack", pack: "ramadan", occasion: "ramadan", layout: "Poster type", words: "Ramadan Kareem\nIftar packs from ₦3,500\nDelivered daily at 6:30pm" },
  { id: "pack-ramadan-2", set: "bakery", kind: "pack", pack: "ramadan", occasion: "ramadan", layout: "Clean frame", own: true, words: "Ramadan Kareem\nFrom all of us at Kassy Treats\nSuhoor and iftar orders open" },
  { id: "pack-sallah-1", set: "bakery", kind: "pack", pack: "sallah", occasion: "sallah", layout: "Poster type", words: "Eid Mubarak\nBarka da Sallah from Kassy Treats & More\nWishing you and your family joy and peace" },
  { id: "pack-sallah-2", set: "bakery", kind: "pack", pack: "sallah", occasion: "sallah", layout: "Centered hero", own: true, words: "Sallah special\nParty jollof trays – ₦25,000\nOrder 2 days ahead" },
  { id: "pack-easter-1", set: "bakery", kind: "pack", pack: "easter", occasion: "easter", layout: "Centered hero", words: "Happy Easter\nfrom Kassy Treats & More" },
  { id: "pack-easter-2", set: "fashion", kind: "pack", pack: "easter", occasion: "easter", layout: "Editorial", own: true, words: "Easter offer\nBuy 2 outfits, get 10% off\nTill Easter Monday" },
  { id: "pack-independence-1", set: "bakery", kind: "pack", pack: "independence", occasion: "independence", layout: "Poster type", words: "Happy Independence Day\n1st October sale: 10% off all cakes" },
  { id: "pack-independence-2", set: "school", kind: "pack", pack: "independence", occasion: "independence", layout: "Clean frame", own: true, words: "Happy 1st October\nfrom the Brightpath Academy family" },
  { id: "launch-1", set: "restaurant", kind: "flyer", occasion: "opening", layout: "Diagonal sticker", look: "Festive", words: "Grand opening!\n{date:sat+3}\nFree drink with every meal on opening day" },
];

// Invitations are drawn as printed invitation cards (no photo needed): colours and fonts by occasion.
export const INVITE_STYLES = {
  wedding: { colours: "#5B1A2A, #C9A24B, #FBF5EC", fonts: { head: "Great Vibes", body: "Playfair Display" } },
  birthday: { colours: "#6D28D9, #F472B6, #FAF5FF", fonts: { head: "Fredoka", body: "Poppins" } },
  naming: { colours: "#2F6B4F, #E9C46A, #F3FAF6", fonts: { head: "Playfair Display", body: "Lora" } },
  funeral: { colours: "#1F2937, #C9A24B, #F9FAFB", fonts: { head: "Cormorant Garamond", body: "Lora" } },
  graduation: { colours: "#13254F, #E8B230, #F4F1E8", fonts: { head: "Cinzel", body: "Montserrat" } },
  anniversary: { colours: "#334155, #64748B, #F8FAFC", fonts: { head: "Great Vibes", body: "Playfair Display" } },
};

// ---------- dates that never go stale ----------
const DAYS = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };
const lagosDate = (now) => new Date(now.getTime() + 3600e3);
/** The given weekday at least `weeks` weeks after today (Lagos time). */
export function relDate(spec, now = new Date()) {
  const m = /^(sun|mon|tue|wed|thu|fri|sat)\+(\d{1,2})$/.exec(String(spec || ""));
  if (!m) return null;
  // A Sunday goes with the Friday of the same weekend ("Fri 8 – Sun 10 Jan").
  if (m[1] === "sun") { const f = relDate(`fri+${m[2]}`, now); f.setUTCDate(f.getUTCDate() + 2); return f; }
  const t = lagosDate(now), d = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate() + Number(m[2]) * 7));
  while (d.getUTCDay() !== DAYS[m[1]]) d.setUTCDate(d.getUTCDate() + 1);
  return d;
}
const WD = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"], MO = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const fmtLong = (d) => `${WD[d.getUTCDay()]} ${d.getUTCDate()} ${MO[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
const fmtShort = (d) => `${WD[d.getUTCDay()].slice(0, 3)} ${d.getUTCDate()} ${MO[d.getUTCMonth()].slice(0, 3)}`;
export function fillDates(text, now = new Date()) {
  const t = lagosDate(now), year = t.getUTCMonth() >= 10 ? t.getUTCFullYear() + 1 : t.getUTCFullYear(); // from November, "New Year" means next year
  return String(text || "").replace(/\{(date|short):([a-z]{3}\+\d{1,2})\}/g, (_, k, spec) => { const d = relDate(spec, now); return d ? (k === "date" ? fmtLong(d) : fmtShort(d)) : ""; }).replace(/\{year\}/g, String(year));
}

// ---------- seasons: nearest first ----------
/** Days until a season window starts (0 when it's on now). Windows: { from, to } as YYYY-MM-DD or MM-DD (yearly). */
export function daysUntil(win, now = new Date()) {
  const t = lagosDate(now), today = t.toISOString().slice(0, 10), y = t.getUTCFullYear();
  const day = (s) => Date.parse(s + "T00:00:00Z") / 86400000, td = day(today);
  if (!win || !win.from) return 9999;
  if (win.from.length === 10) { if (today >= win.from && today <= win.to) return 0; return day(win.from) >= td ? day(win.from) - td : 9999; }
  const md = today.slice(5), on = win.from <= win.to ? md >= win.from && md <= win.to : md >= win.from || md <= win.to;
  if (on) return 0;
  let start = day(`${y}-${win.from}`); if (start < td) start = day(`${y + 1}-${win.from}`);
  return start - td;
}
/** Packs sorted by the nearest upcoming season; your order (if set) wins; hidden packs left out. */
export function packOrder(packs, windows, now = new Date(), { order = [], hidden = {} } = {}) {
  const visible = packs.filter((p) => !hidden[p.id]);
  if (order.length) return [...order.map((id) => visible.find((p) => p.id === id)).filter(Boolean), ...visible.filter((p) => !order.includes(p.id))];
  const dist = (p) => Math.min(daysUntil(windows[p.id], now), ...((windows[p.id]?.also) || []).map((w) => daysUntil(w, now)));
  return visible.map((p, i) => ({ p, d: dist(p), i })).sort((a, b) => a.d - b.d || a.i - b.i).map((x) => x.p);
}

// ---------- colour family for the filter ----------
export function colourFamily(hex) {
  const h = String(hex || "").replace("#", ""); if (h.length !== 6) return "other";
  const r = parseInt(h.slice(0, 2), 16) / 255, g = parseInt(h.slice(2, 4), 16) / 255, b = parseInt(h.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  if (l < 0.16 || (d < 0.08 && l < 0.35)) return "dark";
  if (d < 0.1) return l > 0.8 ? "white" : "grey";
  let hue = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4; hue = (hue * 60 + 360) % 360;
  if (hue < 15 || hue >= 340) return l < 0.35 ? "wine" : "red";
  if (hue < 45) return l < 0.35 ? "brown" : "orange";
  if (hue < 70) return "gold";
  if (hue < 170) return "green";
  if (hue < 255) return "blue";
  if (hue < 300) return "purple";
  return "pink";
}
export const COLOUR_NAMES = { dark: "Black & dark", red: "Red", wine: "Wine", brown: "Brown", orange: "Orange", gold: "Gold & yellow", green: "Green", blue: "Blue & navy", purple: "Purple", pink: "Pink", grey: "Grey", white: "White" };
