// Site settings. Change a value here, push to main, and Netlify rebuilds the site with it.

// The site's public address, with no slash at the end.
// When you move to your own domain, change only this line, e.g. "https://sirraddo.com.ng".
// Used for canonical links, og:url, og:image, sitemap.xml and robots.txt.
export const SITE_URL = "https://www.sirraddo.com.ng";

// Show the Restaurant / School / Shop demo cards under "Our work" on /websites.
// Set to true when the demos are ready.
export const SHOW_DEMO_CARDS = false;

// Pages listed in sitemap.xml (clean URLs, as visitors see them).
export const SITEMAP_PAGES = ["/", "/websites", "/design", "/design-samples", "/demo", "/services", "/agents", "/school-websites-nigeria", "/real-estate-websites-nigeria", "/ecommerce-online-store-nigeria", "/clinic-hospital-websites-nigeria", "/hotel-websites-nigeria", "/filling-station-websites-nigeria", "/links", "/templates", "/tools", "/invoices", "/bulk", "/help", "/about", "/contact", "/website-check", "/refunds", "/my-data", "/privacy", "/terms"];

// 🖨 Printing as a service: we don't print and have no pickup point (15 Dec 2026). While false, /print redirects to
// /design (301), print orders and quotes are refused, and it's left out of the footer, sitemap, Help and the chat.
// The code and any old print orders stay. To bring it back: PRINT_SERVICE=on in the server's .env (and switch it on in
// Admin → Packages → Printing), then put the footer link and sitemap entry back.
export const printService = () => process.env.PRINT_SERVICE === "on";
