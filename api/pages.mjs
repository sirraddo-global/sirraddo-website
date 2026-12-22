// GET /websites, /design, /services, /templates, /bulk: the built page with what JavaScript would fill in already in the HTML,
// so search engines and slow phones see it too: the service cards switched on in admin (with today's prices), the
// template shop list and the bulk packages. The page's own script still runs and takes over as before.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { esc } from "./_lib/store.mjs";
import { PUBLIC_DIR } from "./_lib/policies.mjs";

const PAGES = { "/websites": "websites.html", "/design": "design.html", "/services": "services.html", "/templates": "templates.html", "/bulk": "bulk.html", "/case-studies": "case-studies.html", "/invoices": "invoices.html", "/sitemap.xml": "sitemap.xml" };
const naira = (n) => "₦" + Number(n || 0).toLocaleString("en-NG");

/** Unhides the service cards and blocks that are switched on, with today's price on each card. */
export function showServices(html, on, prices = {}) {
  let any = false;
  html = html.replace(/<article([^>]*?)data-svc="([a-z0-9-]+)"([^>]*?)\shidden>([\s\S]*?)<\/article>/g, (m, a, key, b, inner) => {
    if (!on.has(key)) return m;
    any = true;
    const body = prices[key] != null ? inner.replace(/(<p class="price">)₦[\d,]+/, `$1${naira(prices[key])}`) : inner;
    return `<article${a}data-svc="${key}"${b}>${body}</article>`;
  });
  html = html.replace(/(<[a-z]+[^>]*?data-svc-block="([a-z0-9-]+)"[^>]*?)\shidden>/g, (m, open, key) => (on.has(key) ? `${open}>` : m));
  html = html.replace(/(<[a-z]+[^>]*?data-svc-any="([a-z0-9,-]+)"[^>]*?)\shidden>/g, (m, open, keys) => (keys.split(",").some((k) => on.has(k)) ? `${open}>` : m));
  if (!any) html = html.replace(/(<p class="ds-none" id="ds-none")\shidden>/, "$1>");
  return html;
}
const WA = `<a href="https://wa.me/2349011653172" target="_blank" rel="noopener">WhatsApp us</a>`;
export function templatesList(list) {
  if (!list.length) return `<p class="lead">New templates are coming soon. Want a design now? <a href="/design">Order one</a> or ${WA}.</p>`;
  return `<ul class="tpl-static">${list.map((t) => `<li><b>${esc(t.title)}</b>${t.cat ? ` · ${esc(t.cat)}` : ""} · ${naira(t.price)}${t.note ? `<br><small>${esc(t.note)}</small>` : ""}</li>`).join("")}</ul>`;
}
export function bulkList(list) {
  if (!list.length) return `<p class="lead">Packages are coming soon. Tell us what you need below and we'll quote, or ${WA}.</p>`;
  return `<ul class="tpl-static">${list.map((p) => `<li><b>${esc(p.name)}</b> · ${naira(p.price)}${p.audience ? ` · ${esc(p.audience)}` : ""}<br><small>${(p.lines || []).map((l) => `${l.qty} × ${esc(l.label)}`).join(", ")}${p.valid_days ? ` · use within ${p.valid_days} days` : ""}</small></li>`).join("")}</ul>`;
}

export default async function handler(req, res) {
  const path = String(req.url || "/").split("?")[0].replace(/\.html$/, "").replace(/\/$/, "");
  const file = PAGES[path];
  let html = file ? await readFile(join(PUBLIC_DIR(), file), "utf8").catch(() => null) : null;
  if (!html) { res.statusCode = 404; res.setHeader("Content-Type", "text/plain"); return res.end("Not found"); }
  let type = "text/html; charset=utf-8";
  try {
    if (path === "/sitemap.xml") {
      // The built sitemap, plus /case-studies once 2 or more real case studies are published.
      type = "application/xml; charset=utf-8";
      const C = await import("./_lib/casestudies.mjs");
      if (await C.isPublic().catch(() => false)) { const { SITE_URL } = await import("../site.config.mjs"); html = html.replace("</urlset>", `  <url><loc>${process.env.SITE_URL || SITE_URL}/case-studies</loc></url>\n</urlset>`); }
    } else if (path === "/case-studies") {
      const C = await import("./_lib/casestudies.mjs");
      const list = C.published(await C.getStudies());
      if (list.length) html = html.replace(/(<div class="container cs-grid" data-cases>)[\s\S]*?(<\/div>\s*<\/section>)/, (m, a, b) => `${a}\n${C.cardsHtml(list)}\n      ${b}`);
      if (list.length >= C.MIN_PUBLIC) html = html.replace('  <meta name="robots" content="noindex">\n', "");
      else res.setHeader("X-Robots-Tag", "noindex");
    } else if (path === "/design" || path === "/services") {
      const [{ visibleKeys, QUICK_SERVICES }, { getSettings }, C] = await Promise.all([import("./_lib/graphics.mjs"), import("./_lib/store.mjs"), import("./_lib/catalog.mjs")]);
      const cat = await C.getCatalog().catch(() => null);
      const on = new Set(visibleKeys(await getSettings().catch(() => ({}))));
      const prices = Object.fromEntries(QUICK_SERVICES.map((s) => [s.key, C.priceOf(s, cat)]));
      html = showServices(html, on, prices);
    } else if (path === "/websites") {
      // One FAQ: the list you edit in Admin → Settings → FAQ is also /help's and the chat's.
      const S = await import("./_lib/support.mjs");
      const f = await S.getFaq().catch(() => null);
      if (f?.custom) {
        const items = await S.faqHtml();
        html = html.replace(/(<div class="faq" data-faq-all>)[\s\S]*?(<\/div>\s*<\/div>\s*<\/section>)/, (m, a, b) => `${a}\n${items}\n        ${b}`);
      }
    } else if (path === "/invoices") {
      // Switched off in admin: say so, and keep the page out of search; existing users can still log in.
      if (!(await (await import("./_lib/invoices.mjs")).serviceOn())) {
        html = html.replace(/(<p class="lead">)[\s\S]*?(<\/p>)/, `$1New accounts aren't open right now. Please check back soon. Already have an account? <a href="/invoices-app?login=1" style="color:inherit">Log in</a>.$2`)
          .replace(/<a class="btn btn--gold" href="\/invoices-app">Start free<\/a>/g, "").replace("<head>", '<head>\n  <meta name="robots" content="noindex">');
      }
    } else if (path === "/templates") {
      const list = await (await import("./_lib/downloads.mjs")).shopList().catch(() => null);
      if (list) html = html.replace(/<p class="lead">Loading templates…<\/p>/, () => templatesList(list));
    } else if (path === "/bulk") {
      const b = await (await import("./_lib/bulk.mjs")).publicBulk().catch(() => null);
      if (b) html = html.replace(/<p class="lead">Loading packages…<\/p>/, () => bulkList(b.packages || []));
    }
    // Empty sections: no links to them, and their own page stays out of Google until something is added.
    const E = await import("./_lib/emptylinks.mjs");
    const empty = await E.emptySections();
    if (empty.length) {
      html = E.hideLinks(html, empty);
      if (empty.some((k) => path === "/" + k) && !/name="robots" content="noindex"/.test(html)) html = html.replace("<head>", '<head>\n  <meta name="robots" content="noindex">');
    }
  } catch (e) { console.error("page fill failed", path, e); }
  res.statusCode = 200;
  res.setHeader("Content-Type", type);
  res.setHeader("Cache-Control", "public, max-age=0, must-revalidate");
  return res.end(html);
}
