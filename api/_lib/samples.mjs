// 🎨 /design-samples: the page is made here from api/_lib/samples-config.mjs (one config file) and your settings in
// Admin → Design samples (pack order, hidden packs and sets, season dates, turnaround, photos per set). The words
// and dates are worked out on every visit (cached a minute), so a date is never in the past; the pictures are drawn
// in the browser by the same design tools customers use (assets/samples.js), only when they scroll into view.
import { getMeta, setMeta, esc } from "./store.mjs";
import { SETS, PACKS, TYPES, OCCASIONS, SAMPLES, SAMPLE_PHONE, INVITE_STYLES, fillDates, packOrder, colourFamily, COLOUR_NAMES } from "./samples-config.mjs";
import { QUICK_SERVICES, setSeasonOverrides } from "./graphics.mjs";

const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });
const SITE = "https://www.sirraddo.com.ng";
const ISO = /^\d{4}-\d{2}-\d{2}$|^\d{2}-\d{2}$/;

// ---------- your settings ----------
let cache = null;
export async function samplesSettings() {
  if (cache && Date.now() - cache.at < 60000) return cache.v;
  let s = {}; try { s = JSON.parse((await getMeta(["samples_cfg"])).samples_cfg || "{}") || {}; } catch { s = {}; }
  const v = { order: Array.isArray(s.order) ? s.order : [], hidden: s.hidden || {}, seasons: s.seasons || {}, photos: s.photos || {}, days: s.days || {}, store: s.store || {} };
  cache = { at: Date.now(), v };
  setSeasonOverrides(v.seasons);
  return v;
}
/** Applies your season dates to the order form (called before working out which packs are on sale). */
export async function applySeasons() { await samplesSettings().catch(() => null); }
export async function saveSamplesSettings(input = {}) {
  const cur = await samplesSettings(), next = { ...cur };
  if (input.order !== undefined) next.order = (Array.isArray(input.order) ? input.order : []).filter((id) => PACKS.some((p) => p.id === id));
  if (input.hidden !== undefined) { next.hidden = {}; for (const [k, v] of Object.entries(input.hidden || {})) if (v && (PACKS.some((p) => p.id === k) || SETS.some((x) => x.id === k))) next.hidden[k] = true; }
  if (input.seasons !== undefined) {
    next.seasons = {};
    for (const [k, w] of Object.entries(input.seasons || {})) {
      if (!PACKS.some((p) => p.id === k) || !w || (!w.from && !w.to)) continue;
      if (!ISO.test(String(w.from)) || !ISO.test(String(w.to)) || String(w.from).length !== String(w.to).length) throw bad(`Season dates for ${k}: use YYYY-MM-DD (one year) or MM-DD (every year) for both.`);
      const also = (Array.isArray(w.also) ? w.also : []).filter((a) => a && ISO.test(String(a.from)) && ISO.test(String(a.to))).slice(0, 2).map((a) => ({ from: a.from, to: a.to, label: String(a.label || "").slice(0, 60) }));
      next.seasons[k] = { from: w.from, to: w.to, label: String(w.label || "").replace(/[<>]/g, "").slice(0, 60), ...(also.length ? { also } : {}) };
    }
  }
  if (input.days !== undefined) { next.days = {}; for (const [k, v] of Object.entries(input.days || {})) if (QUICK_SERVICES.some((s) => s.key === k) && String(v).trim()) next.days[k] = String(v).replace(/[<>]/g, "").trim().slice(0, 40); }
  if (input.photos !== undefined) {
    next.photos = {};
    for (const [k, list] of Object.entries(input.photos || {})) if (SETS.some((x) => x.id === k)) next.photos[k] = (Array.isArray(list) ? list : []).filter((u) => /^(https:\/\/|\/files\/|\/assets\/|http:\/\/(localhost|127\.0\.0\.1))/.test(String(u))).slice(0, 8);
  }
  // Demo online store: one photo per product (by its place in the list, 0–7).
  if (input.store !== undefined) {
    next.store = {};
    for (const [k, u] of Object.entries(input.store || {})) if (/^[0-7]$/.test(k) && /^(https:\/\/|\/files\/|\/assets\/|http:\/\/(localhost|127\.0\.0\.1))/.test(String(u || ""))) next.store[k] = String(u);
  }
  await setMeta("samples_cfg", JSON.stringify({ order: next.order, hidden: next.hidden, seasons: next.seasons, photos: next.photos, days: next.days, store: next.store }));
  cache = null;
  return samplesSettings();
}

// 📸 The photos you made for a sample business, reused wherever we show that trade (website previews, demos,
// showcase sites) instead of drawings. Matched by words in the business name or text.
export const TRADE_SETS = [
  [/cake|chip|snack|chops|bak|pastr|bread|treat|parfait|zobo/i, "bakery"],
  [/fashion|cloth|wears?\b|boutique|tailor|stitch|fabric|atelier|couture|ankara|adire/i, "fashion"],
  [/salon|hair|beauty|spa|nail|lash|make ?up|barb|wig/i, "salon"],
  [/kitchen|food|grill|suya|cater|restaurant|eatery|buka|amala|jollof|menu/i, "restaurant"],
  [/church|ministr|assembly|chapel|parish/i, "church"],
  [/school|academy|college|nursery|montessori|tutor/i, "school"],
  [/home|propert|realt|estate|land|apartment|crestline/i, "realestate"],
  [/pharm|clinic|hospital|health|medic|lab\b|dental/i, "pharmacy"],
  [/gas|fuel|petrol|filling/i, "fuel"],
  [/phone|gadget|electronic|laptop/i, "phones"],
  [/event|dj\b|party|decor/i, "events"],
  [/law|legal|solicitor|consult/i, "law"],
];
export function setFor(text) { return (TRADE_SETS.find(([re]) => re.test(String(text || ""))) || [])[1] || ""; }
/** Your photos for one sample business (newest first), or [] when there are none or it is hidden. */
export async function setPhotos(id) {
  if (!id) return [];
  const cfg = await samplesSettings().catch(() => ({ photos: {}, hidden: {} }));
  const built = SETS.find((x) => x.id === id)?.photos || [];
  return [...(cfg.photos?.[id] || []), ...built].map((u) => (typeof u === "string" ? u : u?.url)).filter(Boolean).slice(0, 12);
}

/** Demo online store photos: { 0: url, … } by product place (only the ones you added). */
export async function storePhotos() { return (await samplesSettings().catch(() => ({ store: {} }))).store || {}; }

// ---------- the data for the page ----------
const svcOf = (key) => QUICK_SERVICES.find((s) => s.key === key);
const SERVICE_FOR = { flyer: "flyer", menu: "flyer", social: "social", invite: "invite", card: "card", logo: "logo", label: "custom", banner: "custom", letterhead: "custom", status: "flyer" };
const SIZE_FOR = { flyer: "post", menu: "post", social: "square", invite: "post", card: "card", logo: "", label: "", banner: "", letterhead: "a4", status: "status", pack: "post" };
const SIZE_LABEL = { post: "WhatsApp / Instagram post (square)", square: "WhatsApp / Instagram post (square)", status: "WhatsApp / Instagram status (tall)", a4: "A4 print", card: "Business card" };
export function windows(cfg = { seasons: {} }) {
  const w = {}; for (const p of PACKS) { const s = svcOf(p.service)?.season; w[p.id] = cfg.seasons?.[p.id] || s || null; } return w;
}
/** Everything the page and the browser need, with today's dates filled in. */
export async function samplesData(now = new Date()) {
  const cfg = await samplesSettings();
  let cat = { prices: {} }; try { cat = await (await import("./catalog.mjs")).getCatalog(); } catch { /* defaults */ }
  const price = (key) => (cat.prices && key in cat.prices ? cat.prices[key] : svcOf(key)?.price);
  const days = (key) => cfg.days[key] || svcOf(key)?.days || "";
  const sets = SETS.filter((x) => !cfg.hidden[x.id]).map((x) => ({ ...x, photos: [...(cfg.photos[x.id] || []), ...(x.photos || [])] }));
  const setById = Object.fromEntries(sets.map((x) => [x.id, x]));
  const packs = packOrder(PACKS, windows(cfg), now, { order: cfg.order, hidden: cfg.hidden });
  const packIds = new Set(packs.map((p) => p.id));
  const samples = [];
  for (const s of SAMPLES) {
    const set = setById[s.set];
    if (!set) continue;
    if (s.kind === "pack" && !packIds.has(s.pack)) continue;
    // No empty photo boxes: designs with a photo spot (flyers, posts, packs, status) show once the set has photos.
    const needsPhoto = s.photo || ["flyer", "social", "status", "pack"].includes(s.kind);
    if (needsPhoto && !set.photos.length) continue;
    const words = fillDates(s.words || "", now);
    const pack = s.kind === "pack" ? PACKS.find((p) => p.id === s.pack) : null;
    const svcKey = pack ? pack.service : SERVICE_FOR[s.kind];
    const type = s.kind === "pack" ? "flyer" : s.kind;
    const look = s.kind === "invite" ? INVITE_STYLES[s.occasion] || INVITE_STYLES.wedding : set;
    const main = String(look.colours).split(",")[0].trim();
    samples.push({ ...s, words, business: s.business || set.business, setTitle: s.kind === "invite" ? "Invitations" : set.title, colours: look.colours, fonts: look.fonts, place: set.place, photos: set.photos,
      type, svc: svcKey, service: svcOf(svcKey)?.interest || "", size: s.size || SIZE_FOR[s.kind] || "post", colour: s.kind === "pack" && !s.own ? "season" : colourFamily(main),
      price: price(svcKey), days: days(svcKey), order: orderLink({ ...s, svc: svcKey, size: s.size || SIZE_FOR[s.kind] }) });
  }
  // Number them in page order (packs first, then types), so #s1, #s2… stay put within a visit.
  const ordered = [...packs.flatMap((p) => samples.filter((x) => x.kind === "pack" && x.pack === p.id)), ...TYPES.flatMap((t) => samples.filter((x) => x.kind !== "pack" && x.type === t.id))];
  ordered.forEach((x, i) => { x.n = i + 1; });
  const from = (key) => ({ key, name: svcOf(key)?.interest, price: price(key), days: days(key) });
  return { now: now.toISOString(), packs: packs.map((p) => ({ ...p, window: windows(cfg)[p.id], price: price(p.service), days: days(p.service) })), sets, samples: ordered,
    prices: ["flyer", "social", "card", "logo", "invite"].map(from).filter((x) => x.price != null), phone: SAMPLE_PHONE };
}
/** "Order this look": the order form with the service, look, layout and size chosen. */
export function orderLink(s) {
  const q = new URLSearchParams();
  q.set("d", s.svc || "flyer");
  if (s.layout && s.kind !== "invite") q.set("layout", s.layout);
  if (s.look) q.set("look", s.look);
  if (SIZE_LABEL[s.size]) q.set("size", s.size);
  if (s.kind === "status") { q.set("animated", "1"); if (s.anim) q.set("anim", s.anim); }
  q.set("sample", s.id);
  return `/design?${q.toString()}#order`;
}

// ---------- the page ----------
export const CATEGORIES = [
  ...TYPES.map((t) => ({ slug: t.slug, kind: "type", id: t.id, title: t.title, intro: t.intro })),
  ...PACKS.map((p) => ({ slug: p.slug, kind: "pack", id: p.id, title: p.title, intro: `Seasonal designs for ${p.title.replace(/ pack$/, "")}: most in the season's colours, one in your own colours.` })),
  ...SETS.map((x) => ({ slug: x.id === "realestate" ? "real-estate" : x.id, kind: "set", id: x.id, title: `${x.title} designs`, intro: `Sample designs for ${x.business}, our sample ${x.about.replace(/^an? /, "")}.` })),
];
// "A price list and invitations for DJ Spinz Events, our sample events and DJ business": what that page really shows.
const KIND_WORDS = { flyer: ["a flyer", "flyers"], menu: ["a price list", "price lists"], social: ["a social media post", "social media posts"], invite: ["an invitation", "invitations"], card: ["a business card", "business cards"],
  logo: ["a logo", "logos"], label: ["a label", "labels"], banner: ["a banner", "banners"], letterhead: ["a letterhead", "letterheads"], status: ["an animated status video", "animated status videos"], pack: ["a seasonal design", "seasonal designs"] };
function setIntro(cat, shown) {
  const set = SETS.find((x) => x.id === cat.id) || {}, n = {};
  for (const s of shown) n[s.kind] = (n[s.kind] || 0) + 1;
  const parts = Object.keys(KIND_WORDS).filter((k) => n[k]).map((k) => KIND_WORDS[k][n[k] > 1 ? 1 : 0]);
  if (!parts.length) return cat.intro;
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}` : parts[0];
  return `${list.charAt(0).toUpperCase()}${list.slice(1)} for ${set.business}, our sample ${String(set.about || "business").replace(/^an? /, "")}.`;
}
const lines = (t) => String(t || "").split("\n").map((x) => x.trim()).filter(Boolean);
function fig(s, seenWords) {
  const key = `${s.set}|${s.words}`;
  const first = seenWords.get(key);
  if (!first) seenWords.set(key, s.n);
  const words = [s.business, ...lines(s.words)];
  const name = `${s.n}. ${s.kind === "logo" ? "Logo" : s.kind === "invite" ? `${(OCCASIONS.find(([k]) => k === s.occasion) || [0, "Event"])[1]} invitation` : s.layout || ({ label: "Label", banner: "Banner", letterhead: "Letterhead", card: "Business card" }[s.kind] || "Design")}${s.look && s.kind !== "invite" ? " · " + s.look : ""}`;
  const alt = `${name} for ${s.business} (${s.setTitle}): ${words.join(" · ")}`.slice(0, 400);
  const fonts = [s.fonts?.head, s.fonts?.body].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).join(", ");
  return `<figure class="dsx-fig" id="s${s.n}" data-id="${esc(s.id)}" data-type="${esc(s.type)}" data-occ="${esc(s.occasion || "")}" data-biz="${esc(s.set)}" data-col="${esc(s.colour)}">
  <div class="dsx-canvas dsx-k-${esc(s.kind)}${s.kind === "status" ? " dsx-tall" : ""}" role="img" aria-label="${esc(alt)}"><span class="dsx-load">Drawing…</span></div>
  <figcaption><strong>${esc(name)}</strong><span class="dsx-biz">${esc(s.business)} · ${esc(s.setTitle)}</span>
  <a class="btn btn--gold dsx-order" href="${esc(s.order)}">Order this look</a>
  <details class="dsx-more"><summary>Show details</summary>
  ${first ? `<p class="dsx-meta">Same words as <a href="#s${first}">design ${first}</a>.</p>` : `<p class="dsx-words">${words.map(esc).join("<br>")}</p>`}
  <p class="dsx-meta">Colours: ${esc(s.kind === "pack" && !s.own ? "the season's colours" : s.colours)}${fonts ? ` · Fonts: ${esc(fonts)}` : ""}${s.anim ? ` · Animation: ${esc(s.anim)}` : ""}</p></details>
  </figcaption></figure>`;
}
// The best 2 of a list for the main page: the first, then the next one from a different business (so the two differ).
function bestTwo(list) {
  if (list.length <= 2) return list;
  const a = list[0], b = list.find((x) => x !== a && x.business !== a.business) || list[1];
  return [a, b, ...list.filter((x) => x !== a && x !== b)];
}
// short: { href, label } → only the best 2 show, with a "See all" button; the rest stay on the page (hidden) for the filters.
function section(id, title, intro, list, seen, extra = "", short = null) {
  if (!list.length) return "";
  const items = short ? bestTwo(list) : list;
  const figs = items.map((s, i) => { const h = fig(s, seen); return short && i >= 2 ? h.replace('<figure class="dsx-fig', '<figure class="dsx-fig dsx-extra') : h; }).join("");
  const more = short && list.length > 2 ? `<p class="dsx-seeall"><a class="btn btn--outline" href="${esc(short.href)}">See all ${list.length} ${esc(short.label)} →</a></p>` : "";
  return `<section class="section dsx-sec${short ? " dsx-sec--short" : ""}" id="${esc(id)}"><div class="container"><h2>${esc(title)}</h2>${intro ? `<p class="lead">${esc(intro)}</p>` : ""}${extra}<div class="dsx-grid">${figs}</div>${more}</div></section>`;
}
const TYPE_ICON = { flyer: "📄", menu: "📋", social: "📱", invite: "💌", card: "💳", logo: "✒️", label: "🏷️", banner: "🪧", letterhead: "📝", status: "🎬" };
const naira = (n) => "₦" + Number(n || 0).toLocaleString("en-NG");
export async function renderSamples(slug = "", now = new Date()) {
  const data = await samplesData(now);
  let cat = slug ? CATEGORIES.find((c) => c.slug === slug) : null;
  if (slug && !cat) return null;
  const pick = (s) => !cat || (cat.kind === "type" ? s.type === cat.id && s.kind !== "pack" : cat.kind === "pack" ? s.pack === cat.id : s.set === cat.id);
  const shown = data.samples.filter(pick);
  if (cat && cat.kind === "set") cat = { ...cat, intro: setIntro(cat, shown) };
  const seen = new Map();
  // Main page: a tile for each design type, then the best 2 of each with "See all"; a type's own page shows them all.
  const hub = !cat;
  // On the main page only the season coming up next gets a section; the other seasons are one tap away.
  const packsWith = data.packs.filter((p) => shown.some((s) => s.kind === "pack" && s.pack === p.id));
  const otherSeasons = (p) => { const o = packsWith.filter((x) => x !== p); return o.length ? `<p class="dsx-seasons">Other seasons: ${o.map((x) => `<a href="/design-samples/${esc(x.slug)}">${esc(x.title.replace(/ pack$/, ""))}</a>`).join("")}</p>` : ""; };
  // (The other seasons stay on the main page hidden, so the filters still find them.)
  const packSecs = data.packs.map((p) => [p, section(p.id, p.title, `${p.window?.label ? `On sale ${p.window.label}. ` : ""}${naira(p.price)} · ready in ${p.days}. Most use the season's colours; the last one keeps your own colours.`, shown.filter((s) => s.kind === "pack" && s.pack === p.id), seen, hub ? otherSeasons(p) : "", hub ? { href: `/design-samples/${p.slug}`, label: "designs" } : null)])
    .map(([p, h]) => (hub && packsWith[0] !== p ? h.replace('class="section dsx-sec', 'class="section dsx-sec dsx-sec--later') : h)).join("");
  const typeSecs = TYPES.map((t) => section(t.id, t.title, t.intro, shown.filter((s) => s.kind !== "pack" && s.type === t.id), seen, "", hub ? { href: `/design-samples/${t.slug}`, label: t.title.toLowerCase() } : null)).join("");
  const tile = (href, icon, title, list) => { const lo = Math.min(...list.map((x) => (x.price > 0 ? x.price : Infinity))); return `<a class="dsx-tile" href="${esc(href)}"><span class="dsx-tile-ico" aria-hidden="true">${icon}</span><b>${esc(title)}</b><small>${list.length} design${list.length === 1 ? "" : "s"}${lo < Infinity ? ` · from ${naira(lo)}` : ""}</small></a>`; };
  const tiles = hub ? `<section class="section dsx-tiles-sec" id="types"><div class="container"><h2>Choose a design type</h2><div class="dsx-tiles">${[
    ...(packsWith.length ? [[`#${packsWith[0].id}`, "🎉", "Seasonal packs", shown.filter((s) => s.kind === "pack")]] : []),
    ...TYPES.map((t) => [`/design-samples/${t.slug}`, TYPE_ICON[t.id] || "🎨", t.title, shown.filter((s) => s.kind !== "pack" && s.type === t.id)]),
  ].filter((x) => x[3].length).map((x) => tile(...x)).join("")}</div></div></section>` : "";
  const priceChips = data.prices.map((p) => `<span class="dsx-price"><b>${esc(p.name)}</b> from ${naira(p.price)} · ${esc(p.days)}</span>`).join("");
  const opt = (list) => list.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join("");
  const usedCols = [...new Set(data.samples.map((s) => s.colour))];
  const filters = `<form class="dsx-filters" id="dsx-filters" aria-label="Filter the samples">
  <select name="biz" aria-label="Business type"><option value="">All businesses</option>${opt(data.sets.map((x) => [x.id, x.title]))}</select>
  <select name="occ" aria-label="Occasion"><option value="">All occasions</option>${opt(OCCASIONS.filter(([k]) => data.samples.some((s) => s.occasion === k)))}</select>
  <select name="col" aria-label="Colour"><option value="">All colours</option>${opt(usedCols.map((c) => [c, c === "season" ? "Season colours" : COLOUR_NAMES[c] || c]))}</select>
  <select name="type" aria-label="Design type"><option value="">All design types</option>${opt(TYPES.filter((t) => data.samples.some((s) => s.type === t.id)).map((t) => [t.id, t.title]))}</select>
  <button type="reset" class="btn btn--outline">Clear</button><p class="dsx-count" id="dsx-count" aria-live="polite"></p></form>`;
  const nav = [...data.packs.map((p) => [p.id, p.title]), ...TYPES.map((t) => [t.id, t.title])].filter(([id]) => shown.some((s) => s.pack === id || (s.kind !== "pack" && s.type === id)))
    .map(([id, t]) => `<a href="${cat ? "/design-samples" : ""}#${esc(id)}">${esc(t)}</a>`).join("");
  const cats = CATEGORIES.map((c) => `<a href="/design-samples/${c.slug}"${cat && cat.slug === c.slug ? ' aria-current="page"' : ""}>${esc(c.title)}</a>`).join("");
  const title = cat ? `${cat.title}: sample designs | SIRRADDO` : "Design samples: flyers, menus, business cards, logos and more | SIRRADDO";
  const desc = cat ? `${cat.intro} ${shown.length} samples from SIRRADDO's design studio, with prices and delivery times.`.slice(0, 300)
    : `${data.samples.length} sample designs from SIRRADDO's design studio for ${data.sets.length} kinds of business: flyers, menus, social posts, seasonal packs, invitations, business cards, logos, labels, banners, letterheads and animated status videos.`;
  const rows = shown.map((s) => `<tr><td>${s.n}</td><td>${esc(s.kind === "pack" ? PACKS.find((p) => p.id === s.pack)?.title : TYPES.find((t) => t.id === s.type)?.title)}</td><td>${esc(s.business)}</td><td>${esc(lines(s.words).join(" · "))}</td></tr>`).join("");
  const ld = { "@context": "https://schema.org", "@type": "CollectionPage", name: title.replace(/ \| SIRRADDO$/, ""), description: desc, url: `${SITE}/design-samples${cat ? "/" + cat.slug : ""}`,
    isPartOf: { "@type": "WebSite", name: "SIRRADDO GLOBAL LIMITED", url: SITE },
    mainEntity: { "@type": "ItemList", numberOfItems: shown.length, itemListElement: shown.slice(0, 60).map((s, i) => ({ "@type": "ListItem", position: i + 1, name: `${s.business}: ${lines(s.words)[0] || s.kind}`, url: `${SITE}/design-samples${cat ? "/" + cat.slug : ""}#s${s.n}` })) } };
  const main = `<main id="main">
    <section class="page-hero"><div class="container">
      <p class="eyebrow">Design samples</p>
      <h1>${esc(cat ? cat.title : `${data.samples.length} designs from our design studio`)}</h1>
      <p class="lead">${esc(cat ? cat.intro : "Every design is drawn live by the same design tools our customers use, for sample businesses in Ibadan. Tap “Order this look” on any design to start yours with that look already chosen.")}</p>
      ${hub ? "" : `<div class="dsx-prices">${priceChips}</div>`}
      <p><a class="btn btn--gold" href="/design#order">Order your design</a></p>
    </div></section>
    ${hub ? tiles : `<nav class="dsx-nav" aria-label="Design types"><div class="container">${nav}<a href="#summary">Summary table</a></div></nav>`}
    <div class="container">${hub ? `<h2 class="dsx-best">The best of each type</h2><p class="lead">Two of each to start; tap “See all” for the rest, or filter by business, occasion or colour.</p>` : ""}${filters}</div>
    <span id="launch"></span><span id="sizes"></span><span id="more"></span>
    ${packSecs}${typeSecs}
    <section class="section" id="summary"><div class="container"><h2>All ${shown.length} designs at a glance</h2>
      <details class="dsx-sum"><summary>Show or hide the table</summary><div class="dsx-table"><table><thead><tr><th>No.</th><th>Type</th><th>Business</th><th>Words on the design</th></tr></thead><tbody>${rows}</tbody></table></div></details>
      <p class="dsx-note">Sample businesses and wording for illustration. Phone numbers and addresses marked SAMPLE are not real: never copy them onto a real design. Claims and registration numbers on labels are placeholders: you supply your own.</p>
      <nav class="dsx-cats" aria-label="Sample pages">${cats}</nav>
    </div></section>
    <script type="application/json" id="dsx-data">${JSON.stringify({ samples: shown.map(({ prompts, ...s }) => s), packs: data.packs, phone: data.phone }).replace(/</g, "\\u003c")}</script>
  </main>`;
  return { title, desc, main, ld, canonical: `${SITE}/design-samples${cat ? "/" + cat.slug : ""}`, count: shown.length };
}
