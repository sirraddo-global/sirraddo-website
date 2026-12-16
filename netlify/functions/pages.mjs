// Netlify/VPS wrapper for api/pages.mjs (design, services, templates and bulk pages with their lists in the HTML).
import handler from "../../api/pages.mjs";
import { adapt } from "../lib/adapter.mjs";

export default adapt(handler);
export const config = { path: ["/websites", "/websites.html", "/design", "/design.html", "/services", "/services.html", "/templates", "/templates.html", "/bulk", "/bulk.html", "/case-studies", "/case-studies.html", "/invoices", "/invoices.html", "/sitemap.xml"] };
