// GET /design-samples and /design-samples/<category>: the samples page, made from api/_lib/samples-config.mjs and
// Admin → Design samples, with today's dates (see api/_lib/samples.mjs). Category pages have their own title,
// description and structured data so they can appear in search on their own.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { renderSamples } from "./_lib/samples.mjs";
import { esc } from "./_lib/store.mjs";

let tpl = null;
async function template() {
  if (tpl && Date.now() - tpl.at < 60000) return tpl.html;
  const html = await readFile(join(process.cwd(), "public", "design-samples.html"), "utf8");
  tpl = { at: Date.now(), html };
  return html;
}
export default async function handler(req, res) {
  if (!["GET", "HEAD"].includes(req.method)) return res.status(405).json({ error: "Method not allowed" });
  // /design-samples?photos=fashion → that sample business's photos (JSON), for the showcase sites.
  const pq = new URL(req.url || "/", "https://x").searchParams.get("photos");
  if (pq) {
    const { setPhotos } = await import("./_lib/samples.mjs");
    const list = await setPhotos(String(pq).replace(/[^a-z]/g, "")).catch(() => []);
    res.setHeader("Content-Type", "application/json"); res.setHeader("Cache-Control", "public, max-age=300");
    return res.end(JSON.stringify({ photos: list }));
  }
  // /design-samples?season=1 → the nearest seasonal pack, for the card on the home page.
  if (new URL(req.url || "/", "https://x").searchParams.get("season")) {
    const { samplesData } = await import("./_lib/samples.mjs");
    const p = (await samplesData()).packs[0];
    res.setHeader("Content-Type", "application/json"); res.setHeader("Cache-Control", "public, max-age=600");
    return res.end(JSON.stringify(p ? { title: p.title, price: p.price ?? null, link: `/design?d=${encodeURIComponent(p.service)}#order`, text: `Festive designs for your business, ready to post.` } : {}));
  }
  if (new URL(req.url || "/", "https://x").searchParams.get("count")) {
    const { samplesData } = await import("./_lib/samples.mjs");
    const n = (await samplesData()).samples.length;
    res.setHeader("Content-Type", "application/json"); res.setHeader("Cache-Control", "public, max-age=300");
    return res.end(JSON.stringify({ count: n }));
  }
  const path = String(req.url || "").split("?")[0].replace(/\/+$/, "").replace(/\.html$/, "");
  const slug = path.startsWith("/design-samples/") ? decodeURIComponent(path.slice("/design-samples/".length)) : "";
  try {
    const page = await renderSamples(slug.replace(/[^a-z0-9-]/g, ""));
    const html = await template();
    if (!page) { res.statusCode = 404; res.setHeader("Content-Type", "text/html; charset=utf-8"); return res.end(html.replace(/<main id="main">[\s\S]*?<\/main>/, `<main id="main"><section class="page-hero"><div class="container"><h1>Page not found</h1><p class="lead"><a href="/design-samples">See all design samples</a></p></div></section></main>`)); }
    const t = esc(page.title), d = esc(page.desc);
    const out = html
      .replace(/<title>[\s\S]*?<\/title>/, `<title>${t}</title>`)
      .replace(/(<meta name="description" content=")[^"]*(">)/, `$1${d}$2`)
      .replace(/(<meta property="og:title" content=")[^"]*(">)/, `$1${t}$2`).replace(/(<meta property="og:description" content=")[^"]*(">)/, `$1${d}$2`)
      .replace(/(<meta name="twitter:title" content=")[^"]*(">)/, `$1${t}$2`).replace(/(<meta name="twitter:description" content=")[^"]*(">)/, `$1${d}$2`)
      .replace(/(<meta property="og:url" content=")[^"]*(">)/, `$1${page.canonical}$2`).replace(/(<link rel="canonical" href=")[^"]*(">)/, `$1${page.canonical}$2`)
      .replace("</head>", `<script type="application/ld+json">${JSON.stringify(page.ld).replace(/</g, "\\u003c")}</script>\n</head>`)
      .replace(/<main id="main">[\s\S]*?<\/main>/, () => page.main);
    res.statusCode = 200;
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=300");
    return res.end(out);
  } catch (e) {
    console.error("samples page failed", e);
    res.statusCode = 500; res.setHeader("Content-Type", "text/plain"); return res.end("Something went wrong. Please try again.");
  }
}
