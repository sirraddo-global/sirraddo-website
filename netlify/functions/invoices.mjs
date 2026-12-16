// Netlify wrapper for api/invoices.mjs (the SIRRADDO Invoices app's API).
import handler from "../../api/invoices.mjs";
import { adapt } from "../lib/adapter.mjs";

export default adapt(handler);
export const config = { path: ["/api/invoices"] };
