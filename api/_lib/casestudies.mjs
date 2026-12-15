// 📁 Case studies (/case-studies): only real projects you add in Admin → Marketing → Case studies. Each card has ONLY:
// project name, client type, services used, the problem (short), what we built, a link and/or a screenshot. No
// results line and no numbers field. With fewer than 2 published, the page is hidden (noindex, out of the sitemap,
// no menu link) and shows a short note instead.
import { getMeta, setMeta, esc } from "./store.mjs";

export const MIN_PUBLIC = 2;
const SEED = [{
  id: "zappi-pay", name: "ZAPPI PAY", client: "Our own product (SIRRADDO GLOBAL LIMITED)", services: "Web app, payments setup, hosting",
  problem: "Customers needed one place to buy airtime and data and pay bills.",
  built: "A bill payment app for airtime, data, electricity, cable TV and exam PINs.",
  link: "https://zappipay.com.ng", shot: "/assets/work/zappi-pay.jpg", on: true,
}];
const clip = (v, n) => String(v ?? "").replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, n);
const okLink = (v) => { const s = String(v || "").trim(); try { const u = new URL(s); return /^https:$/.test(u.protocol) ? u.toString() : ""; } catch { return ""; } };
const okShot = (v) => { const s = String(v || "").trim(); return /^\/assets\/[\w./-]+\.(jpg|jpeg|png|webp)$/i.test(s) && !s.includes("..") ? s : okLink(s) && /\.(jpg|jpeg|png|webp)(\?|$)/i.test(s) ? okLink(s) : ""; };

export function clean(x = {}) {
  const c = { id: clip(x.id, 40).replace(/[^\w-]/g, "") || "cs-" + Date.now().toString(36), name: clip(x.name, 80), client: clip(x.client, 80), services: clip(x.services, 160),
    problem: clip(x.problem, 240), built: clip(x.built, 300), link: okLink(x.link), shot: okShot(x.shot), on: x.on !== false };
  if (c.name.length < 2 || c.built.length < 5) throw Object.assign(new Error("Add at least the project name and what we built."), { status: 400 });
  return c;
}
export async function getStudies() {
  const m = await getMeta(["case_studies"]).catch(() => ({}));
  if (m.case_studies == null) return SEED.map((x) => ({ ...x }));
  try { const l = JSON.parse(m.case_studies); return Array.isArray(l) ? l : []; } catch { return []; }
}
export async function saveStudies(list) {
  const out = (Array.isArray(list) ? list : []).slice(0, 40).map(clean);
  await setMeta("case_studies", JSON.stringify(out));
  return out;
}
export const published = (list) => list.filter((x) => x.on);
export async function isPublic() { return published(await getStudies()).length >= MIN_PUBLIC; }

export function cardsHtml(list) {
  return list.map((c) => `<article class="cs-card">
  ${c.shot ? `<img src="${esc(c.shot)}" alt="Screenshot of ${esc(c.name)}" width="960" height="600" loading="lazy" decoding="async">` : ""}
  <div class="cs-body"><h2>${esc(c.name)}</h2>
  <dl>${c.client ? `<div><dt>Client</dt><dd>${esc(c.client)}</dd></div>` : ""}${c.services ? `<div><dt>Services</dt><dd>${esc(c.services)}</dd></div>` : ""}${c.problem ? `<div><dt>The problem</dt><dd>${esc(c.problem)}</dd></div>` : ""}<div><dt>What we built</dt><dd>${esc(c.built)}</dd></div></dl>
  ${c.link ? `<a class="card-link" href="${esc(c.link)}" target="_blank" rel="noopener">Visit ${esc(new URL(c.link).hostname)}<span class="visually-hidden"> (opens in a new tab)</span> →</a>` : ""}</div>
</article>`).join("\n");
}
