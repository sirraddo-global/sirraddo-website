// 📞 The business phone customers see (also WhatsApp). The pages and emails are written with DEFAULT_PHONE; when the
// owner sets a different number in Admin → Settings → Business, every page, file and email swaps it as it goes out.
export const DEFAULT_PHONE = "09011653172";

/** "0901 165 3172", "+234 901 165 3172", "2349011653172" → "09011653172"; anything else → "". */
export function normPhone(v) {
  let d = String(v || "").replace(/\D/g, "");
  if (d.startsWith("234")) d = "0" + d.slice(3);
  if (/^[789]\d{9}$/.test(d)) d = "0" + d;
  return /^0[789][01]\d{8}$/.test(d) ? d : "";
}

function forms(p) {
  const n = p.slice(1); // 9011653172
  return [`+234 ${n.slice(0, 3)} ${n.slice(3, 6)} ${n.slice(6)}`, `${p.slice(0, 4)} ${p.slice(4, 7)} ${p.slice(7)}`, `+234${n}`, `234${n}`, p, n];
}
const FROM = forms(DEFAULT_PHONE);
const FIND = new RegExp(FROM.map((f) => f.replace(/[+]/g, "\\+")).join("|"), "g");

/** Swaps every way the standard number is written for the same way of writing `to`. */
export function swapPhone(text, to) {
  const p = normPhone(to);
  if (!p || p === DEFAULT_PHONE || typeof text !== "string") return text;
  const TO = forms(p);
  // Pages also point at fresh copies of their CSS/JS (those are cached for a year by their ?v= address).
  return text.replace(FIND, (m) => TO[FROM.indexOf(m)]).replace(/(\/assets\/[\w.-]+\.(?:css|js)\?v=[0-9a-f]+)(?=["'])/g, `$1-${p.slice(-4)}`);
}

let cache = { v: DEFAULT_PHONE, at: 0 };
export function resetPhoneCache() { cache.at = 0; }
/** The number in use now (checked at most every 30 seconds). */
export async function currentPhone() {
  if (Date.now() - cache.at < 30000) return cache.v;
  try { const { getSettings } = await import("./store.mjs"); cache = { v: normPhone((await getSettings()).business_phone) || DEFAULT_PHONE, at: Date.now() }; }
  catch { cache = { v: cache.v, at: Date.now() }; }
  return cache.v;
}
