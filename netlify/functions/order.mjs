// Netlify wrapper for api/order.mjs (the handler itself is shared with the tests).
import handler from "../../api/order.mjs";
import { adapt } from "../lib/adapter.mjs";

export default adapt(handler);
export const config = { path: ["/api/order", "/api/design", "/track", "/approve", "/get", "/stop", "/dl", "/admin-share", "/animate"] };
