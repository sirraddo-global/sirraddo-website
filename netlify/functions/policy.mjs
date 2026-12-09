// Netlify wrapper for api/policy.mjs (editable policy pages and the form notice).
import handler from "../../api/policy.mjs";
import { adapt } from "../lib/adapter.mjs";

export default adapt(handler);
export const config = { path: ["/privacy", "/privacy.html", "/terms", "/terms.html", "/refunds", "/refunds.html", "/help", "/help.html", "/api/policy", "/dpa"] };
