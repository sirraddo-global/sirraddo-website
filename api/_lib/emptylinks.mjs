// Sections with nothing in them yet (no templates in the Template shop, no Bulk packages) are left out of every
// menu, footer and the sitemap, and their pages are kept out of Google, so the site never points visitors to an
// empty "coming soon" page. They come back by themselves as soon as you add the first one in admin.
let cache = { at: 0, empty: [] };
export async function emptySections() {
  if (Date.now() - cache.at < 60000) return cache.empty;
  const empty = [];
  try { const list = await (await import("./downloads.mjs")).shopList(); if (Array.isArray(list) && !list.length) empty.push("templates"); } catch { /* unknown: keep the link */ }
  try { const b = await (await import("./bulk.mjs")).publicBulk(); if (b && !(b.packages || []).length) empty.push("bulk"); } catch { /* keep */ }
  cache = { at: Date.now(), empty };
  return empty;
}
export function resetEmptySections() { cache.at = 0; }
export function hideLinks(html, empty) {
  for (const k of empty) {
    const a = `<a href="/${k}">[^<]*</a>`;
    html = html.replace(new RegExp(`\\s*<li><a href="/${k}">[^<]*</a></li>`, "g"), "")
      .replace(new RegExp(`${a}\\s*·\\s*`, "g"), "").replace(new RegExp(`\\s*·\\s*${a}`, "g"), "")
      .replace(new RegExp(`\\s*<url><loc>[^<]*/${k}</loc>[\\s\\S]*?</url>`, "g"), "");
  }
  return html;
}
