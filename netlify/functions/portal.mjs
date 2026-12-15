// Netlify/VPS wrapper for api/portal.mjs (My SIRRADDO: email sign-in link, orders, private-link forwarding).
import handler from "../../api/portal.mjs";
import { adapt } from "../lib/adapter.mjs";

export default adapt(handler);
export const config = { path: ["/my", "/my.html", "/my/go", "/api/portal"] };
