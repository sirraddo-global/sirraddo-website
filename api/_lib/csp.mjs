// 🛡️ Script protection (Content-Security-Policy) for the website's own pages and admin. Only our own scripts (and
// Google sign-in) may run; no plugins; forms only post to us. Mode in Admin → Settings → Security:
// "on" (blocks), "report" (only reports what it would block), "off". Browsers send what was blocked to
// /api/site?csp=1; the last 40 different reports show in admin.
export const POLICY = [
  "default-src 'self'",
  "script-src 'self' https://accounts.google.com",
  "style-src 'self' 'unsafe-inline' https://accounts.google.com",
  "img-src 'self' data: blob: https:",
  "media-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' https:",
  "frame-src 'self' https:",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
  "report-uri /api/site?csp=1",
].join("; ");
export const MODES = ["on", "report", "off"];

let cache = { v: "on", at: 0 };
export function resetCspCache() { cache.at = 0; }
export async function currentMode() {
  if (Date.now() - cache.at < 30000) return cache.v;
  try { const { getSettings } = await import("./store.mjs"); const m = (await getSettings()).csp_mode; cache = { v: MODES.includes(m) ? m : "on", at: Date.now() }; }
  catch { cache = { v: cache.v, at: Date.now() }; }
  return cache.v;
}
/** [header name, value] for this mode, or null when off. */
export function cspHeader(mode) {
  if (mode === "off") return null;
  return [mode === "report" ? "content-security-policy-report-only" : "content-security-policy", POLICY];
}

const clip = (s, n) => String(s || "").replace(/[\u0000-\u001f]/g, " ").slice(0, n);
/** Keeps a short, de-duplicated list of what browsers blocked (never query strings: they can hold private links). */
export async function recordReport(body) {
  const r = body?.["csp-report"] || (Array.isArray(body) ? body[0]?.body : body?.body) || body || {};
  const strip = (u) => { const s = clip(u, 300); if (!/^https?:/.test(s)) return s.slice(0, 40); try { const x = new URL(s); return x.origin + x.pathname; } catch { return ""; } };
  const item = { dir: clip(r["violated-directive"] || r.effectiveDirective || r["effective-directive"], 40), blocked: strip(r["blocked-uri"] || r.blockedURL), page: strip(r["document-uri"] || r.documentURL), at: new Date().toISOString(), n: 1 };
  if (!item.dir) return;
  const { getMeta, setMeta } = await import("./store.mjs");
  let list = []; try { list = JSON.parse((await getMeta(["csp_reports"])).csp_reports || "[]"); } catch {}
  const same = list.find((x) => x.dir === item.dir && x.blocked === item.blocked && x.page === item.page);
  if (same) { same.n++; same.at = item.at; } else list.unshift(item);
  await setMeta("csp_reports", JSON.stringify(list.slice(0, 40)));
}
export async function listReports() {
  const { getMeta } = await import("./store.mjs");
  try { return JSON.parse((await getMeta(["csp_reports"])).csp_reports || "[]"); } catch { return []; }
}
export async function clearReports() { const { setMeta } = await import("./store.mjs"); await setMeta("csp_reports", "[]"); }
