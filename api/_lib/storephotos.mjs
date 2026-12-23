// 🛍 Product photos for an online store (Admin → Clients → the store → 🛍 Product photos).
// One clean photo per product: ✨ an AI studio picture in one matching style, your own upload, or none.
// Also trims a long demo list to N products per category. Changes go into the store's project form
// (products + product photos), so a later publish (yours or the 7am refresh) keeps them.
import { q, getRequest, getBriefById, mergeBrief } from "./store.mjs";

const slug = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "product";
const bad = (m) => Object.assign(new Error(m), { status: 400 });
export const isAiUrl = (u) => /\/ai-pictures\//.test(String(u || ""));

// The style every AI product photo shares, so the shop looks like one professional catalogue.
export function productPrompt(p, style = "") {
  const what = [p.name, p.category ? `(${p.category})` : "", p.details ? `: ${String(p.details).slice(0, 200)}` : ""].join(" ").replace(/\s+/g, " ").trim();
  return `${what}. A professional e-commerce studio photo of only this one product, centred, filling most of the square, on a plain light grey (#F2F2F2) background, soft even lighting, gentle shadow, sharp focus. ${style ? style + ". " : ""}No people, no hands, no text, no labels, no logos, no brand names, nothing else in the picture.`;
}

async function load(id) {
  const r = await getRequest(Number(id)); if (!r) throw bad("Not found");
  if (!/store/i.test(String(r.interest || ""))) throw bad("Product photos are for online stores.");
  const b = (await getBriefById(r.id))?.brief || {};
  const [row] = await q(`SELECT brief_files FROM customer_requests WHERE id = $1`, [r.id]);
  return { r, products: Array.isArray(b.products) ? b.products : [], files: (row?.brief_files && row.brief_files.product_photos) || [] };
}
// A product's photo: the one chosen for it, else a photo named after it (how uploads are matched).
function photoOf(p, files) {
  if (p.photo) return p.photo;
  const s = slug(p.name), f = files.find((x) => slug(String(x.name || "").replace(/\.[a-z0-9]+$/i, "")).replace(/-\d+$/, "") === s);
  return f ? f.url : "";
}

export async function listProducts(id) {
  const { products, files } = await load(id);
  const list = products.map((p, i) => ({ i, name: String(p.name || ""), category: String(p.category || ""), price: String(p.price || ""), photo: photoOf(p, files) })).filter((x) => x.name);
  const cats = {}; for (const p of list) cats[p.category || "Other"] = (cats[p.category || "Other"] || 0) + 1;
  return { products: list, categories: cats, ai: list.filter((p) => isAiUrl(p.photo)).length, none: list.filter((p) => !p.photo).length };
}

/** Puts a photo on product i (url already stored), replacing its old photo in the list. */
export async function setPhoto(id, i, url) {
  const { r, products, files } = await load(id);
  const p = products[Number(i)]; if (!p || !p.name) throw bad("That product isn't there any more. Reload the list.");
  const old = photoOf(p, files);
  const keepOld = old && products.some((x, k) => k !== Number(i) && photoOf(x, files) === old);
  const next = files.filter((f) => keepOld || f.url !== old).concat([{ url, name: `${slug(p.name)}${/\.png(\?|$)/i.test(url) ? ".png" : ".webp"}`, type: /\.png(\?|$)/i.test(url) ? "image/png" : "image/webp" }]);
  const prods = products.map((x, k) => (k === Number(i) ? { ...x, photo: url } : x));
  await mergeBrief(r.id, { products: prods });
  await q(`UPDATE customer_requests SET brief_files = jsonb_set(COALESCE(brief_files, '{}'::jsonb), '{product_photos}', $2::jsonb) WHERE id = $1`, [r.id, JSON.stringify(next)]);
  return listProducts(id);
}

/** ✨ One AI studio photo for product i. */
export async function aiPhoto(id, i, { style = "", by = "Owner" } = {}, budgetMs = 50000) {
  const { products } = await load(id);
  const p = products[Number(i)]; if (!p || !p.name) throw bad("That product isn't there any more. Reload the list.");
  const IG = await import("./imagegen.mjs");
  const out = await IG.generatePictures({ description: productPrompt(p, style), count: 1, aspect: "1:1", by }, budgetMs);
  const url = out.pictures?.[0]?.url; if (!url) throw bad("The AI didn't make a picture. Please try again.");
  return { ...(await setPhoto(id, i, url)), usage: out.usage };
}

/** Removes product i (and its photo, unless another product uses it). */
export async function removeProduct(id, i) {
  const { r, products, files } = await load(id);
  const p = products[Number(i)]; if (!p) throw bad("That product isn't there any more. Reload the list.");
  const old = photoOf(p, files), prods = products.filter((_, k) => k !== Number(i));
  await mergeBrief(r.id, { products: prods });
  if (old && !prods.some((x) => photoOf(x, files) === old)) await q(`UPDATE customer_requests SET brief_files = jsonb_set(COALESCE(brief_files, '{}'::jsonb), '{product_photos}', $2::jsonb) WHERE id = $1`, [r.id, JSON.stringify(files.filter((f) => f.url !== old))]);
  return listProducts(id);
}

/** Keeps the first n products of each category (a long demo list → a tidy shop). */
export async function keepPerCategory(id, n) {
  const k = Math.max(1, Math.min(100, Math.round(Number(n) || 0))); if (!k) throw bad("How many per category?");
  const { r, products, files } = await load(id);
  const seen = {}, keep = products.filter((p) => { const c = String(p.category || "Other"); seen[c] = (seen[c] || 0) + 1; return seen[c] <= k; });
  const used = new Set(keep.map((p) => photoOf(p, files)));
  await mergeBrief(r.id, { products: keep });
  // Photos of removed products go; photos not tied to any product (shop or gallery extras) stay.
  const gone = new Set(products.filter((p) => !keep.includes(p)).map((p) => photoOf(p, files)).filter((u) => u && !used.has(u)));
  await q(`UPDATE customer_requests SET brief_files = jsonb_set(COALESCE(brief_files, '{}'::jsonb), '{product_photos}', $2::jsonb) WHERE id = $1`, [r.id, JSON.stringify(files.filter((f) => !gone.has(f.url)))]);
  return { ...(await listProducts(id)), removed: products.length - keep.length };
}
