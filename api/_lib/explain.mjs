// 🗣 Explaining our services in simple words, fitted to the customer's own business. Used by the website chat
// (customers), the admin assistant (Ridwan) and staff, so a fashion designer hears about a lookbook, a baker about
// cakes and orders, a shop about products and prices. Prices are NOT here: they come from the price list/facts.

/** What each service is, in one simple line a customer understands. */
const SERVICES = {
  "Mini website": "one simple page with your name, what you sell, photos, prices and buttons to call or WhatsApp you, plus a QR code of the link",
  "Business website": "a full website with several pages (about, services, prices, photos, reviews, contact), your own .com.ng name and business email",
  "Online store": "a website where people see all your products with prices, add to cart and pay online or order on WhatsApp; you get a Manage link to change prices and mark items sold out",
  "QR menu": "your menu or price list on a page people open by scanning a QR code on the table, counter or door",
  "Flyer": "a designed flyer for WhatsApp status, Instagram, or print-ready for any printer, made from your words and photos; you pick from options (we design; we don't print)",
  "Social media pack": "a set of matching designs for your posts and status, in your colours",
  "Logo / brand kit": "a logo in your colours, plus matching business card, letterhead and social designs so everything looks like one brand",
  "Business card": "a card with your details on the front and your logo and a QR code to your WhatsApp on the back",
  "Google Maps listing": "your business on Google Maps so people who search near you find your address, hours and phone",
  "WhatsApp Business setup": "your WhatsApp set up properly: business profile, catalogue, quick replies and away message",
  "Domain + business email": "your own name like yourbusiness.com.ng and an email like info@yourbusiness.com.ng",
  "CV": "a clean, professional CV (and cover letter) made from your old CV or details",
  "Monthly posts": "ready designs for your social media every month, so your page stays active",
};

/** How it helps, by kind of business: the picture to paint for them. Keys are matched loosely to what they do. */
const ANGLES = [
  { k: /fashion|tailor|designer|boutique|cloth|ankara|aso|wear|bridal/i, who: "fashion designer / tailor / boutique",
    say: "Customers stop asking for pictures one by one: you send one link with all your styles (a lookbook), they pick and it comes to your WhatsApp with the style name. A QR code in the shop lets walk-in customers browse on their own phone instead of yours. Show prices or 'price on request', sizes and delivery." },
  { k: /cake|bak|pastr|small chops|chinchin|snack|dessert|treat/i, who: "baker / cakes & small chops",
    say: "One link shows your cakes and small chops with photos and prices, birthday and party packages, and how many days' notice you need; orders come to your WhatsApp with the cake picked. Great before festive seasons; a QR code on your packaging brings repeat orders." },
  { k: /restaurant|food|kitchen|eatery|buka|caterer|cater|grill|suya|shawarma|amala|jollof/i, who: "restaurant / food vendor / caterer",
    say: "Your menu with today's prices online and on a QR code on the tables and counter; people order or book on WhatsApp, see your hours and get directions. Easy to update a price or mark a dish 'finished'." },
  { k: /shop|store|supermarket|provision|mart|sell|retail|wholesale|gadget|phone|electronics|perfume|cosmetic/i, who: "shop / store / seller",
    say: "All your products with photos and prices in one place, a search, and an order or cart that comes to your WhatsApp (or online payment). You mark items sold out or change prices yourself; customers outside your area can buy too." },
  { k: /salon|barb|hair|wig|nail|lash|beauty|spa|makeup|skincare/i, who: "salon / barber / beauty",
    say: "Your styles and price list with photos, booking on WhatsApp, opening hours and directions; a QR code at the mirror or door so customers save your link and come back." },
  { k: /church|ministry|mosque|parish|fellowship|crusade/i, who: "church / ministry",
    say: "Service times, programmes and events, live stream or sermon links, giving details shared the right way, and a page for visitors to find you and get directions." },
  { k: /school|college|academy|tutor|lesson|creche|nursery/i, who: "school / tutor",
    say: "Admission details, fees or 'enquire', photos of the school, the calendar and a contact form; parents can apply or ask on WhatsApp any time." },
  { k: /real estate|property|land|estate|agent|shortlet|apartment|rent/i, who: "real estate / shortlet",
    say: "Each property with photos, location, price and an enquire-on-WhatsApp button; share one link per property in groups and statuses instead of many pictures." },
  { k: /pharm|clinic|hospital|lab|health|dental|optic/i, who: "pharmacy / clinic",
    say: "Opening hours, services, location and booking or enquiry on WhatsApp; people searching nearby find you on Google Maps." },
  { k: /logistic|dispatch|delivery|courier|haulage|transport/i, who: "logistics / dispatch",
    say: "Your delivery areas and prices, a book-a-pickup button to WhatsApp and a professional look that wins business customers." },
  { k: /photo|video|event|planner|decor|dj|mc|rental/i, who: "photographer / events",
    say: "Your best work in a gallery, packages and prices, and booking on WhatsApp; one link you share instead of sending many pictures." },
  { k: /mechanic|auto|car|spare|vulcan|garage/i, who: "auto / mechanic / spare parts",
    say: "Services and parts with prices, location on Google Maps and a WhatsApp button for quick quotes." },
];

/** The guidance block for the AI prompts. plain = customer chat (no formatting at all). */
export function explainGuide({ plain = false } = {}) {
  const b = plain ? "" : "*";
  return `
EXPLAINING OUR SERVICES IN SIMPLE WORDS (fit it to THEIR business)
- First find out (or use what you know) what they do. Then explain what the service does FOR THAT BUSINESS in everyday words: the problem it removes (e.g. passing your phone around, answering "how much?" again and again), what their customers will do, and what they get. Never reuse another trade's example (a baker doesn't have a "lookbook"; a church doesn't have "products").
- Keep it short: 3–5 short lines or a 3-point list, then one clear question ("Shall I start it for you?" / "Which of your products should go on it?"). Only prices and timings from the facts; never invent.
- What each service is: ${Object.entries(SERVICES).map(([k, v]) => `${k}: ${v}`).join(" · ")}.
- How it helps by business (use the matching one, in your own words): ${ANGLES.map((a) => `${b}${a.who}${b}: ${a.say}`).join(" | ")}
- Any other business: name 2–3 things THEIR customers do today (ask, call, visit) and show how the service makes that easier.
`;
}
/** How the admin and staff assistants write a message to send ([SEND] blocks, WhatsApp formatting). */
export const SEND_RULE = `MESSAGES TO SEND (WhatsApp, email, status): when you write a message he (or staff) will send to a customer, put ONLY the message itself between a line "[SEND]" and a line "[/SEND]" — no quotes around it, no advice inside. Inside, write it as it should look on WhatsApp: *single asterisks* for bold (never **double**), _underscores_ for italics, plain numbered lines or "•" bullets, short lines, a few emojis at most, no headings, no tables, no "***" lines. Your advice or "why this is better" goes outside the block (before or after it), briefly. Two different versions = two blocks. If the business type is known, fit the message to it (see EXPLAINING OUR SERVICES). If the customer wrote in Pidgin, Yoruba, Hausa or Igbo (or he asks for it), write the message in that language, simple and natural, keeping prices, links and names exactly as they are.`;

/** "Take me there": the admin and staff assistants add GO lines; the admin shows each as a button that opens that place. */
export const GO_RULE_ADMIN = `TAKE ME THERE: when your answer sends him (or staff) to a place in the admin, add at the very end one line per place (at most 3), exactly like this: "GO: settings/staff | Settings → Staff". The admin turns each into a button that opens it. Places: dashboard, board (Orders), requests, clients, questions, chats, assistant, designs, playbook, money, access (My access), job (the customer picked in "About": opens their card), marketing/<today|ads|video|showcase|reviews|festive|offer|codes|templates|referrals|agents|spend>, packages/<quick|standard|custom|database|demand|prices>, settings/<business|messages|orders|policies|faq|samples|engine|health|security|activity|dataprot|wa|handover|notices|reviews|email|keys|storelogins|ai|greetings|staff|docs|backup>. A page of our public website: "GO: /design-samples | Design samples". Never invent other places. Still write the steps; the button is extra.`;

/** The website chat: a button to the page it mentions. */
export const GO_RULE_CHAT = `TAKE ME THERE: when you point the visitor to one of our pages, add at the very end of your reply one line per page (at most 2), exactly like: GO: /design#order | Order a design. Only these pages: / (home), /#contact, /websites, /websites#packages, /websites#quote, /websites#showcase, /services, /services#sv-minisite, /services#sv-qrmenu, /services#sv-maps, /services#sv-whatsapp, /services#sv-domain, /services#sv-cv, /services#order, /design, /design#order, /design-samples, /demo, /templates, /print, /bulk, /tools, /invoices, /agents, /help, /my-data, /privacy, /terms, /refunds. The chat shows each as a button.`;

export { SERVICES, ANGLES };
