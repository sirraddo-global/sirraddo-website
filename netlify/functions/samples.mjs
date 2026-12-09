// Netlify wrapper for api/samples.mjs (the design samples page and its category pages).
import handler from "../../api/samples.mjs";
import { adapt } from "../lib/adapter.mjs";

export default adapt(handler);
export const config = { path: ["/design-samples", "/design-samples.html", "/design-samples/*"] };
