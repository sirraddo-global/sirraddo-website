// The price list you edit in admin (Packages → Prices & add-ons): the price of each quick service and the add-ons
// offered at checkout (rush delivery, extra revisions, source files, extra sizes, print-ready files…), each with its
// price, on/off, and the services it shows on. The order form shows them; the SERVER works out every total from here.
import { getMeta, setMeta } from "./store.mjs";
import { QUICK_SERVICES, EXTRAS, CATALOG } from "./graphics.mjs";

const clean = (v, max) => String(v ?? "").replace(/[\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
const bad = (msg) => Object.assign(new Error(msg), { status: 400 });
const money = (v) => { const t = String(v ?? "").replace(/[^\d.]/g, ""); if (!t) return null; const n = Math.round(Number(t)); return Number.isFinite(n) && n >= 0 && n <= 10_000_000 ? n : null; };

// The two extras the site always had keep their ids, prices and services (nothing changes for orders already made).
// The new ones start switched off: price them and switch them on in admin.
const DESIGN_KEYS = QUICK_SERVICES.filter((s) => s.design).map((s) => s.key);
export const DEFAULT_ADDONS = [
  { id: "express", label: EXTRAS.express.label, note: EXTRAS.express.note, price: EXTRAS.express.price, on: true, rush_days: 0, services: QUICK_SERVICES.filter((s) => (s.extras || []).includes("express")).map((s) => s.key) },
  { id: "animated", label: EXTRAS.animated.label, note: EXTRAS.animated.note, price: EXTRAS.animated.price, on: true, services: QUICK_SERVICES.filter((s) => (s.extras || []).includes("animated")).map((s) => s.key) },
  { id: "rush24", label: "Rush delivery (24 hours)", note: "Your final design within one working day", price: 3000, on: false, rush_days: 1, services: DESIGN_KEYS },
  { id: "revisions", label: "2 extra revisions", note: "More rounds of changes after the free ones", price: 2000, on: false, extra_revisions: 2, services: DESIGN_KEYS },
  { id: "source", label: "Source files", note: "The editable design file, so you can change it later", price: 5000, on: false, services: DESIGN_KEYS },
  { id: "sizes", label: "Extra sizes (WhatsApp status, A4, Instagram post and story)", note: "The same design resized for each", price: 3000, on: false, services: DESIGN_KEYS },
  { id: "print", label: "Print-ready files (PDF with bleed)", note: "Ready for any printer: CMYK-safe, 300 dpi, 3 mm bleed", price: 2000, on: false, services: DESIGN_KEYS },
];

export async function getCatalog() {
  let saved = null;
  try { saved = JSON.parse((await getMeta(["catalog"])).catalog || "null"); } catch { saved = null; }
  const prices = Object.fromEntries(QUICK_SERVICES.map((s) => [s.key, s.price]));
  for (const [k, v] of Object.entries(saved?.prices || {})) if (k in prices && money(v) !== null) prices[k] = money(v);
  const addons = Array.isArray(saved?.addons) ? saved.addons : DEFAULT_ADDONS;
  return { prices, addons };
}
export async function saveCatalog(input = {}) {
  const cur = await getCatalog();
  const prices = { ...cur.prices };
  for (const [k, v] of Object.entries(input.prices || {})) {
    if (!(k in prices)) continue;
    const n = money(v); if (n === null) throw bad(`Price for ${k}: a whole number of naira`);
    prices[k] = n;
  }
  let addons = cur.addons;
  if (Array.isArray(input.addons)) {
    if (input.addons.length > 40) throw bad("40 add-ons at most");
    const keys = new Set(QUICK_SERVICES.map((s) => s.key)), ids = new Set();
    addons = input.addons.map((a, i) => {
      const label = clean(a?.label, 80); if (!label) throw bad(`Add-on ${i + 1}: give it a name`);
      const price = money(a?.price); if (price === null) throw bad(`${label}: the price must be a whole number of naira`);
      let id = clean(a?.id, 24).toLowerCase().replace(/[^a-z0-9_-]/g, "") || label.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 20);
      while (ids.has(id)) id += "x"; ids.add(id);
      const out = { id, label, note: clean(a?.note, 160), price, on: a?.on !== false, services: (Array.isArray(a?.services) ? a.services : []).filter((k) => keys.has(k)) };
      if (a?.rush_days !== undefined && a?.rush_days !== null && a?.rush_days !== "") { const d = Math.round(Number(a.rush_days)); if (!(d >= 0 && d <= 10)) throw bad(`${label}: rush delivery days from 0 (same day) to 10`); out.rush_days = d; }
      if (a?.extra_revisions) { const n = Math.round(Number(a.extra_revisions)); if (!(n >= 1 && n <= 20)) throw bad(`${label}: extra revisions from 1 to 20`); out.extra_revisions = n; }
      return out;
    });
  }
  await setMeta("catalog", JSON.stringify({ prices, addons }));
  return { prices, addons };
}
export const priceOf = (svc, cat) => (cat?.prices && svc.key in cat.prices ? cat.prices[svc.key] : svc.price);
export const addonsFor = (key, cat) => (cat?.addons || []).filter((a) => a.on && (a.services || []).includes(key));

// The order's price from the price list: the service, then each add-on chosen (unknown or switched-off ones are ignored).
export function priceService(svc, chosenIds, cat) {
  const offered = addonsFor(svc.key, cat);
  const want = new Set((Array.isArray(chosenIds) ? chosenIds : []).map(String));
  const chosen = offered.filter((a) => want.has(a.id));
  const base = priceOf(svc, cat);
  const lines = [{ label: svc.interest, amount: base }, ...chosen.map((a) => ({ label: a.label, amount: a.price, addon: a.id }))];
  const rush = chosen.filter((a) => a.rush_days !== undefined).map((a) => a.rush_days);
  return { base, chosen, lines, total: lines.reduce((n, l) => n + l.amount, 0), rushDays: rush.length ? Math.min(...rush) : null, extraRevisions: chosen.reduce((n, a) => n + (a.extra_revisions || 0), 0) };
}
// What the order form needs (public): prices and the add-ons per service.
export async function publicCatalog() {
  const cat = await getCatalog();
  return { prices: cat.prices, addons: cat.addons.filter((a) => a.on).map((a) => ({ id: a.id, label: a.label, note: a.note, price: a.price, services: a.services, rush: a.rush_days !== undefined })) };
}

CATALOG.priceService = priceService;
