// Netlify wrapper for api/inv.mjs (the private quote/invoice/receipt pages a business's customer opens).
import handler from "../../api/inv.mjs";
import { adapt } from "../lib/adapter.mjs";

export default adapt(handler);
export const config = { path: ["/i/*", "/api/inv"] };
