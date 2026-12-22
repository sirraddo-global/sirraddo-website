// 🔍 Delivery check (admin only): a professional website audit before a website is handed over, and for any address.
// It checks what a professional reviewer, Google Lighthouse or another website checker would look at:
// content (placeholders, wrong or sample numbers, dead buttons), SEO, phones and speed, security, accessibility,
// trust and legal pages, Google Lighthouse (performance, accessibility, best practices, SEO) and, when an AI key
// is set, spelling and grammar. Every finding says WHERE (page and the exact bit) and HOW and WHERE to fix it.
//
// Sources: our own websites are checked from exactly what we deliver (sitegen export) plus the live address when
// there is one; any other address is crawled (same safety rules as the free website check: public addresses only).
import tls from "node:tls";
import dns from "node:dns";
import { safeGet, privateIp } from "./sitecheck.mjs";

export const AREAS = ["Content", "SEO", "Phones & speed", "Security", "Accessibility", "Trust & legal", "Google Lighthouse", "Spelling"];
const SEV_W = { must: 10, should: 4, tip: 1 };
const SAMPLE_PAGE = /(^|\/)(design-samples|samples?|demos?|templates?|examples?)(\/|\.html|$)/i;

// Where to fix it in admin, for websites we build.
export const PLACE = {
  text: "Requests → their card → Website text (AI draft) → Edit text (find the page and section), then Go live → Update live site",
  form: "Requests → their card → Project form → Open form to edit → Save, then Go live → Update live site",
  photos: "Requests → their card → Project form → Open form to edit → Photos, then Go live → Update live site",
  golive: "Requests → their card → Go live (address, Cloudflare DNS and SSL)",
  builder: "The website builder itself (affects every website): send this finding to Claude to fix in the code",
  host: "Their hosting / Cloudflare settings (not something in our admin)",
  here: "Right here: type it in the box below and Save, then Update live site (if it's about the page text, use Website text → Edit text)",
  order: "Tap the ✨ button here, or ask them for a new photo, add it to the order, then 🛠 Make it → Rebuild the page",
};

// Scripts, styles, comments and anything marked hidden (not shown to visitors) are left out.
const strip = (h) => String(h || "").replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<!--[\s\S]*?-->/gi, " ")
  .replace(/<(p|div|span|section|li|small|aside)\b[^>]*\shidden(?=[\s=>])[^>]*>[\s\S]*?<\/\1>/gi, " ");
const textOf = (h) => strip(h).replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&rsquo;/g, "'").replace(/&quot;/g, '"').replace(/&[a-z]+;/g, " ").replace(/\s+/g, " ").trim();
const attr = (tag, name) => { const m = tag.match(new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, "i")); return m ? (m[2] ?? m[3] ?? m[4] ?? "") : null; };
const cut = (s, n = 90) => { const t = String(s || "").replace(/\s+/g, " ").trim(); return t.length > n ? t.slice(0, n - 1) + "…" : t; };
const digits = (s) => String(s || "").replace(/\D/g, "");
const last10 = (s) => digits(s).slice(-10);
// Text cut to a limit at a word boundary (never mid-word, or the AI "corrects" the cut).
const wholeWords = (t, n) => { if (t.length <= n) return t; const c = t.slice(0, n); return c.slice(0, c.lastIndexOf(" ")) + " …"; };
const around = (txt, i, n = 70) => cut(txt.slice(Math.max(0, i - n / 2), i + n / 2), n + 2);

/** Runs the audit. pages: [{ name, path, html }]; files: { "robots.txt": text, … } (export) ; live: base URL or "". */
export async function proCheck({ pages = [], files = {}, live = "", row = null, images = [], ai = true, budgetMs = 60000, look: opts_look = "" } = {}) {
  const started = Date.now();
  const findings = [], passes = [];
  const add = (key, area, sev, title, where, fix, place, extra = {}) => findings.push({ key, area, sev, title, where: [].concat(where || []).filter(Boolean).slice(0, 8), fix, place: place || "",
    go: ours ? ({ here: "", order: "desk" })[Object.keys(PLACE).find((k) => PLACE[k] === place)] ?? (Object.keys(PLACE).find((k) => PLACE[k] === place) || "") : "", ...extra });
  const ok = (area, title) => passes.push({ area, title });
  const ours = !!row;
  // The slow parts run alongside everything else: Google Lighthouse (up to 45 s) and the AI proofreading.
  const lhP = live ? runLighthouse(new URL(live).origin + "/") : Promise.resolve(null);
  // Jobs without a project form (mini websites, QR menus): details are corrected here in the check, photos on the order.
  const noForm = ours && !row.brief_token;
  const P = (k) => (!ours ? "" : noForm && k === "form" ? PLACE.here : noForm && k === "photos" ? PLACE.order : PLACE[k]);
  const html = pages.filter((p) => /\.html$|^\/|^$/.test(p.name || p.path || "") || /<html/i.test(p.html));
  const main = html.filter((p) => !/404|order\.html/.test(p.name || ""));
  const home = main.find((p) => /^(index\.html|\/)$/.test(p.name || p.path)) || main[0];
  const label = (p) => p.label || (p.name === "index.html" || p.path === "/" ? "Home" : (p.name || p.path).replace(/\.html$/, ""));
  const aiP = ai && main.length ? proofread(main.map((p) => ({ page: label(p), text: wholeWords(textOf(p.html), 2500) })), Math.min(30000, budgetMs - 10000)) : null;

  // ---------- Content ----------
  const PH = [
    [/\[ADD:[^\]]*\]/i, "an [ADD: …] note from the AI draft"], [/lorem ipsum/i, "\"lorem ipsum\" dummy text"], [/\{\{[^}]*\}\}/, "a {{ }} template code"],
    [/\b(TODO|TBD|FIXME)\b/, "a TODO/TBD note"], [/\[your business[^\]]*\]|\bYour Business Name\b|\byourbusiness\.(com|ng)/, "sample \"your business\" text"],
    [/\bexample\.com\b/i, "example.com"], [/\bplaceholder\b/i, "the word \"placeholder\""], [/\bxxx+\b/i, "xxx filler"],
  ];
  let phHits = [], gapFix = false;
  for (const p of html) {
    const t = textOf(p.html);
    if (SAMPLE_PAGE.test(p.path || p.name || "")) continue; // sample/demo galleries use sample businesses on purpose
    for (const [re, what] of PH) { const m = t.match(re); if (m && !/(^|\W)(e\.g\.|eg|like|such as|example|for instance)(\W|$)/i.test(t.slice(Math.max(0, m.index - 28), m.index))) phHits.push(`${label(p)}: ${what}: "${around(t, m.index)}"`); }
    const raw = p.html.match(/(?:href|src)=["'][^"']*(?:\[ADD|\{\{)/i); if (raw) phHits.push(`${label(p)}: a link with a placeholder: ${cut(raw[0], 80)}`);
  }
  // Gaps the AI left in the website text ([ADD: …]): the live site hides those sentences, so the info is missing.
  if (row && row.draft_md) {
    const gaps = []; let pg = "Home";
    for (const line of String(row.draft_md).split("\n")) { const m = line.match(/^##\s*Page:\s*(.+)/i); if (m) pg = m[1].trim(); for (const g of line.matchAll(/\[ADD:\s*([^\]]*)\]/g)) gaps.push(`${pg}: ${cut(g[1], 70)}`); }
    if (gaps.length) { phHits.unshift(...gaps.map((g) => `${g} (an [ADD: …] gap: the live site leaves this sentence out)`)); gapFix = true; }
  }
  if (phHits.length) add("placeholder", "Content", "must", "Placeholder or unfinished text is showing", phHits, "Replace each one with the real wording (Go there), or remove it. Removing an [ADD: …] gap deletes that sentence, exactly as the live site already hides it.", P("text"), gapFix ? { auto: { kind: "gaps" }, autoLabel: "✨ Remove the gaps" } : {});
  else ok("Content", "No placeholder, dummy or unfinished text");

  const sample = html.filter((p) => !SAMPLE_PAGE.test(p.path || p.name || "") && /0?8000000000|2348000000000/.test(strip(p.html)));
  if (sample.length) add("sample_phone", "Content", "must", "The sample phone number 0800 000 0000 is on the site", sample.map(label), "Put the business's real phone/WhatsApp number in.", P("form"), ours ? { edit: [{ key: "phone", label: "Phone", value: String(row.brief?.phone || ""), hint: "e.g. 0803 123 4567" }, { key: "whatsapp", label: "WhatsApp", value: String(row.brief?.whatsapp || "") }] } : {});

  const soon = html.filter((p) => /\bcoming soon\b|\bunder construction\b/i.test(textOf(p.html)));
  if (soon.length) add("coming_soon", "Content", "should", "\"Coming soon\" or \"Under construction\" text", soon.map(label), "Remove the section, or fill it in. Unfinished sections make a new website look abandoned.", P("text"));

  const thin = main.filter((p) => textOf(p.html).split(" ").length < 80);
  if (thin.length) add("thin", "Content", "should", "Pages with very little text (under 80 words)", thin.map((p) => `${label(p)} (${textOf(p.html).split(" ").length} words)`), "Add a few useful sentences (what you offer, for whom, why choose you). Google ranks thin pages lower.", P("text"));

  const priceZero = html.filter((p) => /₦\s?0(?![\d,.])/.test(textOf(p.html).replace(/\bfree\W{0,12}₦\s?0(?![\d,.])/gi, "")));
  if (priceZero.length) add("price_zero", "Content", "should", "A price shows as ₦0", priceZero.map((p) => { const t = textOf(p.html), i = t.search(/₦\s?0(?![\d,.])/); return `${label(p)}: "${around(t, i)}"`; }), "Put the real price, or leave the price out (\"Ask for price\").", P("form"));

  const dbl = []; for (const p of main) { const m = strip(p.html).replace(/<[^>]+>/g, "¦").replace(/&nbsp;/g, " ").match(/\b([A-Za-z]{2,})[ \t]+\1\b/i); if (m && !/^(bye|ha|no|very|so|knock|tut)$/i.test(m[1])) dbl.push(`${label(p)}: "${m[0]}"`); }
  if (dbl.length) add("double_word", "Spelling", "should", "Repeated words", dbl, "Delete the extra word.", P("text"));

  const year = new Date().getFullYear();
  const old = html.filter((p) => { const m = textOf(p.html).match(/©\s*(\d{4})(?!\s*[–-]\s*\d)/); return m && Number(m[1]) < year; });
  if (old.length) add("copyright", "Content", "tip", `The © year is older than ${year}`, old.map(label), `Show ${year} (or "2024–${year}"). An old year makes a site look unmaintained.`, P("builder"));

  // Links that do nothing, and phone/WhatsApp/email links that can't work.
  const dead = [], badWa = [], badTel = [], badMail = [], rootSocial = [];
  for (const p of html) {
    const sh = strip(p.html), scripts = (p.html.match(/<script\b[^>]*>[\s\S]*?<\/script>/gi) || []).join(" ");
    for (const m of sh.matchAll(/<a\b[^>]*>/gi)) {
      const href = attr(m[0], "href"), tx = cut(textOf(sh.slice(m.index, m.index + 300).replace(/<\/a>[\s\S]*/i, "")), 40);
      if (href == null) continue;
      // A "#" link that the page's own script fills in or handles (e.g. the WhatsApp order button) is fine.
      const hooks = [...(attr(m[0], "class") || "").split(/\s+/), attr(m[0], "id") || ""].filter((x) => x.length > 2);
      if ((href === "" || href === "#" || /^javascript:/i.test(href)) && hooks.some((c) => scripts.includes(c))) continue;
      if (href === "" || href === "#" || /^javascript:/i.test(href)) { if (!/data-|role=|aria-controls/i.test(m[0])) dead.push(`${label(p)}: "${tx || cut(m[0], 60)}"`); continue; }
      const wa = href.match(/wa\.me\/(\d*)|api\.whatsapp\.com\/send\?phone=(\d*)/i);
      if (wa) { const n = wa[1] ?? wa[2] ?? ""; if (n && !/^234[789][01]\d{8}$/.test(n) && !/^[1-9]\d{9,14}$/.test(n)) badWa.push(`${label(p)}: ${cut(href, 60)}`); else if (!n && !/text=/.test(href)) badWa.push(`${label(p)}: ${cut(href, 60)} (no number)`); }
      if (/^tel:/i.test(href) && digits(href).length < 10) badTel.push(`${label(p)}: ${href}`);
      if (/^mailto:/i.test(href) && !/^mailto:[^@\s]+@[^@\s]+\.[a-z]{2,}/i.test(href)) badMail.push(`${label(p)}: ${href}`);
      if (/^https?:\/\/(www\.)?(facebook|instagram|twitter|x|tiktok|linkedin|youtube)\.com\/?$/i.test(href)) rootSocial.push(`${label(p)}: ${href}`);
    }
  }
  if (dead.length) add("dead_link", "Content", "must", "Buttons or links that go nowhere (# or empty)", [...new Set(dead)], "Point each one to the right page, number or profile, or remove it.", P("text"));
  if (badWa.length) add("bad_wa", "Content", "must", "WhatsApp links with a wrong number", [...new Set(badWa)], "Use the full number in international form without + or 0, e.g. wa.me/2348012345678.", P("form"));
  if (badTel.length) add("bad_tel", "Content", "must", "Call links with an incomplete number", [...new Set(badTel)], "Use the full number, e.g. tel:+2348012345678.", P("form"));
  if (badMail.length) add("bad_mail", "Content", "must", "Email links that aren't a valid address", [...new Set(badMail)], "Fix the email address.", P("form"));
  if (rootSocial.length) add("social_root", "Content", "should", "Social links go to the site's home page, not the business's profile", [...new Set(rootSocial)], "Link to the business's own page (e.g. instagram.com/theirname), or remove the icon.", P("form"), ours ? { edit: [{ key: "socials", label: "Social links (one per line)", value: String(row.brief?.socials || ""), long: true }] } : {});
  if (!dead.length && !badWa.length && !badTel.length && !badMail.length) ok("Content", "Every call, WhatsApp, email and button link has a proper target");

  const anyContact = html.some((p) => /href=["'](tel:|https?:\/\/(wa\.me|api\.whatsapp\.com))/i.test(strip(p.html)));
  if (!anyContact) add("no_contact", "Content", "must", "No tap-to-call or WhatsApp link anywhere", [], "Add the business phone/WhatsApp so visitors can reach them in one tap.", P("form"));

  // The project form answers must match what's on the site (name, phone, WhatsApp, email).
  if (row && row.brief) {
    const b = row.brief, all = html.map((p) => p.html).join(" "), allText = html.map((p) => textOf(p.html)).join(" ");
    const name = String(b.business_name || "").trim();
    if (name && !allText.toLowerCase().includes(name.toLowerCase().replace(/&/g, "&"))) add("brief_name", "Content", "must", `The business name "${name}" isn't on the site`, [], "Check the spelling of the name in the text and the logo.", P("text"));
    for (const [k, what] of [["phone", "phone number"], ["whatsapp", "WhatsApp number"]]) {
      const n = last10(b[k]); if (n.length === 10 && !digits(all).includes(n)) add("brief_" + k, "Content", "must", `The ${what} from the project form (${b[k]}) isn't on the site`, [], `Make sure the site shows ${b[k]} (a different number means calls go to the wrong person).`, P("form"));
    }
    const em = String(b.email || "").trim().toLowerCase();
    if (/@/.test(em) && !all.toLowerCase().includes(em)) add("brief_email", "Content", "should", `The email from the project form (${em}) isn't on the site`, [], "Show it on the Contact section, or confirm with the customer that they don't want it shown.", P("form"));
    if (b.cac && !allText.includes(String(b.cac).replace(/^\s*(RC|BN)\s*/i, "").trim())) add("brief_cac", "Trust & legal", "tip", `Their registration number (${b.cac}) isn't shown`, [], "Showing the CAC number in the footer builds trust.", P("form"));
  }

  // ---------- SEO ----------
  const titles = new Map(), descs = new Map(), noTitle = [], noDesc = [], longT = [], longD = [], h1s = [], noLang = [], noOg = [], noFav = [], zoomOff = [], noVp = [];
  for (const p of main) {
    const h = p.html, s = strip(h);
    const t = textOf((s.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || "");
    if (!t) noTitle.push(label(p)); else { titles.set(t, [...(titles.get(t) || []), label(p)]); if (t.length < 25 || t.length > 65) longT.push(`${label(p)}: "${cut(t, 70)}" (${t.length} characters)`); }
    const dTag = (s.match(/<meta[^>]+name=["']description["'][^>]*>/i) || [])[0]; const d = dTag ? textOf(attr(dTag, "content") || "") : "";
    if (!d) noDesc.push(label(p)); else { descs.set(d, [...(descs.get(d) || []), label(p)]); if (d.length < 70 || d.length > 165) longD.push(`${label(p)}: ${d.length} characters`); }
    const n = (s.match(/<h1[\s>]/gi) || []).length; if (n !== 1) h1s.push(`${label(p)}: ${n} main headings`);
    if (!/<html[^>]*\blang=/i.test(h)) noLang.push(label(p));
    if (!/property=["']og:(image)["']/i.test(h) || !/property=["']og:title["']/i.test(h)) noOg.push(label(p));
    if (!/rel=["'][^"']*icon[^"']*["']/i.test(h)) noFav.push(label(p));
    const vp = (s.match(/<meta[^>]+name=["']viewport["'][^>]*>/i) || [])[0];
    if (!vp) noVp.push(label(p)); else if (/user-scalable\s*=\s*(no|0)|maximum-scale\s*=\s*1(\.0)?\b/i.test(vp)) zoomOff.push(label(p));
  }
  if (noTitle.length) add("title", "SEO", "must", "Pages without a title", noTitle, "Give every page a title: \"What it is | Business name\" (30–65 characters).", P("text"), ours ? { auto: { kind: "seo" }, autoLabel: "✨ Write them for me" } : {});
  if (longT.length) add("title_len", "SEO", "should", "Titles too short or too long for Google", longT, "Aim for 30–65 characters so Google shows it in full.", P("text"), ours ? { auto: { kind: "seo" }, autoLabel: "✨ Write them for me" } : {});
  const dupT = [...titles.entries()].filter(([, v]) => v.length > 1).map(([k, v]) => `"${cut(k, 60)}" on ${v.join(", ")}`);
  if (dupT.length) add("title_dup", "SEO", "should", "Several pages share the same title", dupT, "Each page needs its own title (Google treats copies as one page).", P("text"), ours ? { auto: { kind: "seo" }, autoLabel: "✨ Write them for me" } : {});
  if (noDesc.length) add("desc", "SEO", "must", "Pages without a Google description", noDesc, "Add a meta description (70–160 characters) that says what the page offers and where.", P("text"), ours ? { auto: { kind: "seo" }, autoLabel: "✨ Write them for me" } : {});
  if (longD.length) add("desc_len", "SEO", "should", "Descriptions too short or too long", longD, "Aim for 70–160 characters.", P("text"), ours ? { auto: { kind: "seo" }, autoLabel: "✨ Write them for me" } : {});
  const dupD = [...descs.entries()].filter(([, v]) => v.length > 1).map(([, v]) => v.join(", "));
  if (dupD.length) add("desc_dup", "SEO", "should", "Several pages share the same description", dupD, "Write a different description for each page.", P("text"), ours ? { auto: { kind: "seo" }, autoLabel: "✨ Write them for me" } : {});
  if (!noTitle.length && !longT.length && !dupT.length) ok("SEO", "Every page has its own title of a good length");
  if (!noDesc.length && !longD.length && !dupD.length) ok("SEO", "Every page has its own description of a good length");
  if (h1s.length) add("h1", "SEO", "should", "Pages without exactly one main heading (H1)", h1s, "Each page should have one main heading that says what the page is about.", P("builder")); else ok("SEO", "One main heading per page");
  if (noLang.length) add("lang", "Accessibility", "should", "The page language isn't set", noLang, "Set <html lang=\"en-NG\"> so screen readers and Google read it correctly.", P("builder"));
  if (noOg.length) add("og", "SEO", "should", "No share preview (Open Graph) for WhatsApp/Facebook", noOg, "Add og:title, og:description and og:image so shared links show a picture and title.", P("builder")); else ok("SEO", "Links shared on WhatsApp/Facebook show a picture and title");
  if (noFav.length) add("favicon", "SEO", "should", "No site icon (favicon)", noFav, "Add the business logo as the site icon (shows in browser tabs and Google results).", P("photos"));
  if (noVp.length) add("viewport", "Phones & speed", "must", "Not set up for phone screens (no viewport tag)", noVp, "Add <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">.", P("builder"));
  if (zoomOff.length) add("zoom", "Accessibility", "should", "Zooming is blocked on phones", zoomOff, "Remove user-scalable=no / maximum-scale=1: people with poor sight need to zoom.", P("builder"));
  if (!noVp.length && !zoomOff.length) ok("Phones & speed", "Set up for phone screens, zoom allowed");

  // Structured data (helps Google show the business: name, phone, address, hours).
  if (home) {
    const blocks = [...home.html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
    const bad = blocks.filter((b) => { try { JSON.parse(b); return false; } catch { return true; } });
    if (bad.length) add("schema_bad", "SEO", "must", "Broken structured data (JSON-LD) on the home page", [cut(bad[0], 80)], "Fix the JSON (Google ignores broken structured data).", P("builder"));
    else if (!blocks.some((b) => /"@type"\s*:\s*"[^"]*(LocalBusiness|Organization|Store|Restaurant|School|Church|Hotel|[A-Za-z]+Business)"/.test(b))) add("schema", "SEO", "should", "No business details for Google (LocalBusiness structured data)", ["Home"], "Add LocalBusiness JSON-LD with name, phone, address/area, hours and logo.", P("builder"));
    else ok("SEO", "Business details for Google (structured data)");
  }

  // Links between pages, and pictures.
  const names = new Set(pages.map((p) => (p.name || "").replace(/^\//, "")));
  if (!live && names.size) {
    const broken = [];
    for (const p of html) for (const m of p.html.matchAll(/href=["']([^"'#?]+\.html)(?:[#?][^"']*)?["']/gi)) { const n = m[1].replace(/^\.?\//, ""); if (!/^https?:/i.test(n) && !names.has(n)) broken.push(`${label(p)} → ${n}`); }
    if (broken.length) add("broken_page", "SEO", "must", "Links to pages that don't exist", [...new Set(broken)], "Fix or remove the link.", P("builder")); else ok("SEO", "All links between pages work");
  }
  const imgs = []; for (const p of html) for (const m of strip(p.html).matchAll(/<img\b[^>]*>/gi)) imgs.push({ p, tag: m[0] });
  const noAlt = imgs.filter((i) => attr(i.tag, "alt") == null).map((i) => `${label(i.p)}: ${cut(attr(i.tag, "src"), 60)}`);
  if (noAlt.length) add("alt", "Accessibility", "should", "Pictures without a description (alt text)", [...new Set(noAlt)], "Describe each picture in a few words (alt text). Screen readers and Google read it.", P("builder")); else if (imgs.length) ok("Accessibility", "Every picture has a description");
  const unlabeled = []; for (const p of html) { const sh = strip(p.html); for (const m of sh.matchAll(/<(input|select|textarea)\b[^>]*>/gi)) { const t = m[0]; const before = sh.slice(0, m.index); if ((before.match(/<label\b/gi) || []).length > (before.match(/<\/label>/gi) || []).length) continue; if (/type=["']?(hidden|submit|button|checkbox|radio)/i.test(t) || /tabindex=["']?-1/.test(t)) continue; const id = attr(t, "id"); if (!/aria-label|aria-labelledby/i.test(t) && !(id && new RegExp(`for=["']${id}["']`).test(p.html)) && !new RegExp(`for=["']${id}["']`).test(sh)) unlabeled.push(`${label(p)}: ${cut(attr(t, "name") || attr(t, "placeholder") || t, 50)}`); } }
  if (unlabeled.length) add("labels", "Accessibility", "should", "Form boxes without a label", [...new Set(unlabeled)], "Give each box a visible label (placeholder text alone disappears when typing).", P("builder"));
  const emptyBtn = []; for (const p of html) for (const m of strip(p.html).matchAll(/<(a|button)\b[^>]*>([\s\S]*?)<\/\1>/gi)) { if (!textOf(m[2]) && !/aria-label|title=|aria-hidden=["']true|tabindex=["']-1/i.test(m[0]) && !/<img[^>]+alt=["'][^"']+/i.test(m[2])) emptyBtn.push(`${label(p)}: ${cut(m[0], 60)}`); }
  if (emptyBtn.length) add("link_name", "Accessibility", "should", "Buttons or links with no words (icon only, no label)", [...new Set(emptyBtn)].slice(0, 6), "Add aria-label (e.g. \"Chat on WhatsApp\") to icon-only buttons.", P("builder"));

  // ---------- Phones & speed (HTML) ----------
  const heavy = main.filter((p) => Buffer.byteLength(p.html) > 300 * 1024).map((p) => `${label(p)}: ${Math.round(Buffer.byteLength(p.html) / 1024)} KB`);
  if (heavy.length) add("html_size", "Phones & speed", "should", "Heavy pages (over 300 KB of HTML)", heavy, "Move big inline pictures/data out of the page.", P("builder"));
  const blocking = main.filter((p) => ((p.html.match(/<head[\s\S]*?<\/head>/i) || [""])[0].match(/<script\b(?![^>]*\b(defer|async|type=["']application\/ld\+json["']|type=["']module["']))[^>]*\bsrc=/gi) || []).length >= 2).map(label);
  if (blocking.length) add("blocking_js", "Phones & speed", "tip", "Scripts that stop the page showing until they load", blocking, "Add defer to scripts in <head>.", P("builder"));
  const lazyMiss = imgs.filter((i, k) => k > 2 && !/loading=["']lazy/i.test(i.tag)).length;
  if (lazyMiss > 3) add("lazy", "Phones & speed", "tip", `${lazyMiss} pictures load before they're needed`, [], "Add loading=\"lazy\" to pictures below the first screen (saves data).", P("builder"));
  const fontFam = home ? ((home.html.match(/fonts\.googleapis\.com\/css2?\?([^"']+)/) || [])[1] || "").split("family=").length - 1 : 0;
  if (fontFam > 3) add("fonts", "Phones & speed", "tip", `${fontFam} web fonts load on the home page`, [], "Use at most 2 font families.", P("builder"));

  // Picture files: missing or too big.
  if (images.length) {
    const list = images.slice(0, 40), heavyImg = [], missing = [];
    await Promise.all(list.map(async (u) => { const r = await safeGet(u, { maxBytes: 3 * 1024 * 1024 }); if (r.error || r.status >= 400) missing.push(cut(u, 70)); else if (r.bytes > 400 * 1024 || r.cut) heavyImg.push({ url: u, label: `${cut(u.split("/").pop(), 40)}: ${r.cut ? "over 3 MB" : Math.round(r.bytes / 1024) + " KB"}` }); }));
    if (missing.length) add("img_missing", "Content", "must", "Pictures that don't load", missing, "Upload the picture again.", P("photos"));
    if (heavyImg.length) add("img_heavy", "Phones & speed", "should", "Very large picture files (over 400 KB)", heavyImg.map((x) => x.label), "Upload smaller photos (under 400 KB; 1600 px wide is plenty). Big photos are slow on mobile data.", P("photos"), ours ? { auto: { kind: "shrink", urls: heavyImg.map((x) => x.url) }, autoLabel: "✨ Make them smaller" } : {});
    if (!missing.length && !heavyImg.length) ok("Phones & speed", `All ${list.length} pictures load and are a sensible size`);
  }

  // ---------- Trust & legal ----------
  const allNames = pages.map((p) => (p.name || p.path || "").toLowerCase()).join(" ");
  const allText2 = html.map((p) => textOf(p.html).toLowerCase()).join(" ");
  const hasForm = html.some((p) => /<form\b/i.test(p.html)), isStore = row ? /store|shop/i.test(String(row.interest || "")) || pages.some((p) => p.name === "order.html") : /add to cart|checkout|my cart/i.test(allText2);
  if (hasForm && !/privacy/.test(allNames + allText2)) add("privacy", "Trust & legal", "should", "Forms collect details but there's no privacy notice", [], "Add a short privacy notice (what's collected and why). Nigeria's data protection law (NDPA) expects it.", P("text"));
  if (isStore && !/refund|return/.test(allNames + allText2)) add("refunds", "Trust & legal", "must", "An online store without a refund/returns policy", [], "Add a refund and returns policy page and link it from the footer.", P("form"));
  if (isStore && !/deliver/.test(allText2)) add("delivery", "Trust & legal", "should", "No delivery information", [], "Say where they deliver, how long it takes and what it costs.", P("form"));
  if (!/(street|road|close|avenue|estate|lagos|abuja|ibadan|port harcourt|kano|nigeria|area|address)/i.test(allText2)) add("address", "Trust & legal", "should", "No address or area shown", [], "Show at least the area/city they serve (people trust a business with a location).", P("form"), ours ? { edit: [{ key: "address", label: "Area or address", value: String(row.brief?.address || ""), hint: "e.g. Bodija, Ibadan" }] } : {});
  if (!/(mon|tue|wed|thu|fri|sat|sun)[a-z]*\b.{0,30}\d/i.test(allText2) && !/opening hours|open (daily|24)/i.test(allText2)) add("hours", "Trust & legal", "tip", "No opening hours", [], "Show opening hours (visitors check before calling or visiting).", P("form"), ours ? { edit: [{ key: "hours", label: "Opening hours", value: String(row.brief?.hours || ""), hint: "e.g. Mon–Sat 8am–7pm" }] } : {});

  // ---------- Exported robots/sitemap/404 ----------
  if (!live && Object.keys(files).length) {
    if (!files["robots.txt"]) add("robots", "SEO", "should", "No robots.txt", [], "Add robots.txt (Allow: / and the sitemap address).", P("builder"));
    else if (/Disallow:\s*\/\s*$/im.test(files["robots.txt"])) add("robots_block", "SEO", "must", "robots.txt blocks Google from the whole site", [files["robots.txt"].split("\n").find((l) => /Disallow/i.test(l))], "Change it to Allow: /.", P("builder"));
    if (!files["sitemap.xml"]) add("sitemap", "SEO", "should", "No sitemap.xml (it's made once the site has its address)", [], "Set the website address in Go live; the sitemap is created with it.", P("golive"));
    else { const miss = main.filter((p) => p.name !== "index.html" && !files["sitemap.xml"].includes(p.name.replace(/\.html$/, ""))).map(label); if (miss.length) add("sitemap_miss", "SEO", "should", "Pages missing from the sitemap", miss, "Every page should be in sitemap.xml.", P("builder")); else ok("SEO", "Sitemap lists every page"); }
    if (!pages.some((p) => p.name === "404.html")) add("page404", "SEO", "should", "No \"page not found\" page", [], "Add a friendly 404 page with links back.", P("builder"));
  }

  // ---------- Live address: security, redirects, headers, Google ----------
  let lighthouse = null;
  if (live) {
    const u = new URL(live), base = u.origin;
    const first = await safeGet(base + "/");
    if (first.error || first.status >= 400) add("live_down", "Security", "must", "The live address doesn't open", [first.error || `answer ${first.status}`], "Check Go live / DNS.", P("golive"));
    else {
      const hd = first.headers || {};
      if (!first.url.startsWith("https://")) add("https", "Security", "must", "Not on https (browsers show \"Not secure\")", [first.url], "Turn on SSL / Always Use HTTPS in Cloudflare.", P("golive")); else ok("Security", "Opens on https (padlock)");
      if (first.ms > 1500) add("ttfb", "Phones & speed", "should", `Slow first answer (${(first.ms / 1000).toFixed(1)} s)`, [], "Use a CDN/caching (Cloudflare proxy on) and a closer server.", P("host")); else ok("Phones & speed", `Fast first answer (${(first.ms / 1000).toFixed(1)} s)`);
      const enc = await encodingOf(first.url);
      if (enc !== null && !/gzip|br|zstd|deflate/.test(enc) && first.bytes > 20000) add("compress", "Phones & speed", "should", "Pages aren't compressed", [], "Turn on gzip/Brotli (Cloudflare does this when the proxy is on).", P("host"));
      if (/noindex/i.test(String(hd["x-robots-tag"] || "")) || /<meta[^>]+name=["']robots["'][^>]+noindex/i.test(first.body)) add("noindex", "SEO", "must", "The live site tells Google not to list it (noindex)", [base], "Remove noindex before delivery (it's only for previews).", P("builder"));
      const secH = [["strict-transport-security", "HSTS"], ["x-content-type-options", "X-Content-Type-Options"], ["referrer-policy", "Referrer-Policy"]].filter(([k]) => !hd[k]).map(([, n]) => n);
      if (!hd["x-frame-options"] && !/frame-ancestors/.test(String(hd["content-security-policy"] || ""))) secH.push("X-Frame-Options");
      if (secH.length) add("sec_headers", "Security", secH.length > 2 ? "should" : "tip", "Missing security headers", secH, "Add them on the host (Cloudflare → Rules → Transform rules, or the server config).", P("host")); else ok("Security", "Security headers set");
      const mixed = (first.body.match(/<(img|script|link|iframe|source)\b[^>]+(?:src|href)=["']http:\/\/[^"']+/gi) || []).map((m) => cut(m, 70));
      if (first.url.startsWith("https://") && mixed.length) add("mixed", "Security", "must", "Insecure (http://) files on a secure page", mixed, "Change them to https:// (browsers block or warn).", P("builder"));
      // http → https, and www/no-www both work.
      const plain = await safeGet("http://" + u.host + "/", { maxBytes: 64 * 1024 });
      if (!plain.error && plain.url && !plain.url.startsWith("https://")) add("http_redirect", "Security", "must", "http:// doesn't move to https://", ["http://" + u.host], "Turn on Always Use HTTPS (Cloudflare → SSL/TLS → Edge Certificates).", P("golive"));
      const other = u.host.startsWith("www.") ? u.host.slice(4) : "www." + u.host;
      const bare = u.hostname.replace(/^www\./, ""), labels = bare.split(".").length, reg = /\.(com|org|net|gov|edu|sch|name)\.ng$/.test(bare) ? 3 : 2;
      if (labels <= reg) { const alt = await safeGet("https://" + other + "/", { maxBytes: 64 * 1024 }); if (alt.error || alt.status >= 400) add("www", "Security", "should", `${other} doesn't open`, [], `Add a DNS record for ${other} that redirects to ${u.host} (people type both).`, P("golive")); }
      const cert = await certDays(u.hostname);
      if (cert != null) { if (cert < 14) add("ssl", "Security", "must", `The SSL certificate ends in ${cert} days`, [], "Renew it (Cloudflare renews automatically when the proxy is on).", P("golive")); else ok("Security", `SSL certificate valid for ${cert} more days`); }
      for (const f of ["/.env", "/.git/config"]) { const r = await safeGet(base + f, { maxBytes: 16 * 1024 }); if (r.status === 200 && /=|\[core\]/.test(r.body) && !/<html/i.test(r.body)) add("exposed", "Security", "must", `A private file is public: ${f}`, [base + f], "Delete it from the server or block it. It can contain passwords.", P("host")); }
      const nf = await safeGet(base + "/this-page-does-not-exist-" + Date.now().toString(36), { maxBytes: 64 * 1024 });
      if (nf.status === 200) add("soft404", "SEO", "should", "Missing pages answer \"200 OK\" instead of 404", [], "Make unknown addresses return a real 404 (Google calls this a soft 404).", P("host"));
      const [sm, rb] = await Promise.all([safeGet(base + "/sitemap.xml", { maxBytes: 512 * 1024 }), safeGet(base + "/robots.txt", { maxBytes: 64 * 1024 })]);
      if (!(sm.status === 200 && /<urlset|<sitemapindex/i.test(sm.body))) add("sitemap_live", "SEO", "should", "No sitemap.xml on the live site", [base + "/sitemap.xml"], "Upload the sitemap and submit it in Google Search Console.", P("golive")); else ok("SEO", "Live sitemap.xml");
      if (!(rb.status === 200 && !/<html/i.test(rb.body))) add("robots_live", "SEO", "should", "No robots.txt on the live site", [base + "/robots.txt"], "Upload robots.txt.", P("golive"));
      else if (/Disallow:\s*\/\s*$/im.test(rb.body) && !/Allow:\s*\/\s*$/im.test(rb.body)) add("robots_block_live", "SEO", "must", "robots.txt blocks Google from the whole site", [base + "/robots.txt"], "Change it to Allow: /.", P("golive"));
    }
    lighthouse = await lhP;
    if (lighthouse && lighthouse.scores) {
      const s = lighthouse.scores;
      const low = Object.entries(s).filter(([k, v]) => v != null && v < (k === "performance" ? 80 : 90));
      if (low.length) add("lh_scores", "Google Lighthouse", s.performance != null && s.performance < 50 ? "must" : "should", "Lighthouse scores below a professional level", low.map(([k, v]) => `${LH_NAMES[k]}: ${v}/100`), "Fix the Lighthouse items listed below, then check again. Professionals aim for 90+ (80+ for mobile speed).", P("builder"));
      else ok("Google Lighthouse", `Lighthouse: ${Object.entries(s).map(([k, v]) => `${LH_NAMES[k]} ${v}`).join(", ")}`);
      const stale = ours && row.hosting?.publishedAt && (row.hosting.look || "") !== opts_look;
      for (const a of lighthouse.audits) add("lh_" + a.id, "Google Lighthouse", a.weight >= 5 ? "should" : "tip", `${a.title}${a.value ? ` (${a.value})` : ""}`, a.where, stale ? a.fix + " Our builder has been improved since this site was published: update the live site first, then check again." : a.fix, stale ? PLACE.golive : P("builder"), stale ? { auto: { kind: "publish" }, autoLabel: "✨ Update live site" } : {});
    } else if (lighthouse) add("lh_off", "Google Lighthouse", "tip", "Google Lighthouse didn't answer", [lighthouse.error], "Add PAGESPEED_API_KEY on the server and check again.", "");
  }

  // ---------- Spelling and grammar (AI) ----------
  let aiUsed = false;
  if (aiP) {
    const r = await aiP;
    if (r && r.length) { aiUsed = true; const pairs = [...new Map(r.map((x) => [x.wrong, x])).values()]; add("spelling", "Spelling", "should", "Spelling, grammar or unclear wording (AI suggestions: check each one)", pairs.map((x) => `${x.page}: "${x.wrong}" → "${x.right}"`), "Correct the wording.", P("text"), ours ? { auto: { kind: "spelling", pairs: pairs.map((x) => ({ wrong: x.wrong, right: x.right })) }, autoLabel: "✨ Correct all" } : {}); }
    else if (r) { aiUsed = true; ok("Spelling", "No spelling or grammar mistakes found (AI)"); }
  }

  // The live site was built before our latest builder improvements: republishing applies them.
  if (row && row.hosting?.publishedAt && !row.hosting?.pausedAt && opts_look && (row.hosting.look || "") !== opts_look)
    add("old_build", "Content", "should", "The live site was built with an older version of our website builder", [`Built with ${row.hosting.look || "an earlier version"}; latest is ${opts_look}`], "Update the live site to get the latest improvements (readable buttons, privacy page, security settings, better Google titles).", PLACE.golive, { auto: { kind: "publish" }, autoLabel: "✨ Update live site" });

  // ---------- Score ----------
  findings.sort((a, b) => SEV_W[b.sev] - SEV_W[a.sev] || AREAS.indexOf(a.area) - AREAS.indexOf(b.area));
  const lost = findings.reduce((n, f) => n + SEV_W[f.sev], 0);
  const score = Math.max(0, 100 - lost);
  const must = findings.filter((f) => f.sev === "must").length, should = findings.filter((f) => f.sev === "should").length;
  const verdict = must ? "Not ready: fix the must-fix items first" : should > 2 ? "Nearly ready: fix the should-fix items for a professional finish" : "Ready to deliver";
  return { at: new Date().toISOString(), score, verdict, ready: !must && should <= 2, counts: { must, should, tip: findings.length - must - should, pass: passes.length }, findings, passes, pages: main.map(label), live: live || "", lighthouse: lighthouse && lighthouse.scores ? lighthouse.scores : null, ai: aiUsed, ms: Date.now() - started };
}

// What compression the site uses when the browser says it accepts it ("" = none, null = couldn't tell).
async function encodingOf(url) {
  try { const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 8000); const r = await fetch(url, { headers: { "accept-encoding": "br, gzip", "user-agent": "Mozilla/5.0 SIRRADDO-DeliveryCheck" }, signal: ctl.signal, redirect: "follow" }); clearTimeout(t); r.body?.cancel?.(); return String(r.headers.get("content-encoding") || ""); } catch { return null; }
}
const LH_NAMES = { performance: "Mobile speed", accessibility: "Accessibility", "best-practices": "Best practices", seo: "SEO" };
async function certDays(host) {
  try {
    const addrs = await dns.promises.lookup(host, { all: true });
    if (!addrs.length || addrs.some((a) => privateIp(a.address))) return null;
    return await new Promise((resolve) => {
      const s = tls.connect({ host: addrs[0].address, port: 443, servername: host, timeout: 8000 }, () => { const c = s.getPeerCertificate(); s.end(); resolve(c && c.valid_to ? Math.floor((new Date(c.valid_to) - Date.now()) / 86400000) : null); });
      s.on("error", () => resolve(null)); s.on("timeout", () => { s.destroy(); resolve(null); });
    });
  } catch { return null; }
}

/** Google Lighthouse through PageSpeed Insights (mobile): 4 scores and the failing checks with the exact element. */
async function runLighthouse(url) {
  if (process.env.SITECHECK_NO_PAGESPEED === "1") return null;
  const key = process.env.PAGESPEED_API_KEY;
  try {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 45000);
    const q = ["performance", "accessibility", "best-practices", "seo"].map((c) => "&category=" + c).join("");
    const r = await fetch(`https://www.googleapis.com/pagespeedonline/v5/runPagespeed?url=${encodeURIComponent(url)}&strategy=mobile${q}${key ? `&key=${encodeURIComponent(key)}` : ""}`, { signal: ctl.signal });
    clearTimeout(t);
    if (!r.ok) return { error: r.status === 429 ? "Google's free limit reached (add PAGESPEED_API_KEY)" : `Google answered ${r.status}` };
    const j = await r.json(), lh = j.lighthouseResult || {};
    const scores = {}; for (const [k, c] of Object.entries(lh.categories || {})) scores[k] = c.score == null ? null : Math.round(c.score * 100);
    const weight = {}; for (const c of Object.values(lh.categories || {})) for (const ref of c.auditRefs || []) weight[ref.id] = Math.max(weight[ref.id] || 0, ref.weight || 0);
    const audits = Object.values(lh.audits || {}).filter((a) => a.score != null && a.score < 0.9 && a.scoreDisplayMode !== "informative" && a.scoreDisplayMode !== "notApplicable" && a.scoreDisplayMode !== "manual" && (weight[a.id] || 0) > 0)
      .sort((a, b) => (weight[b.id] || 0) - (weight[a.id] || 0)).slice(0, 15)
      .map((a) => ({ id: a.id, title: a.title, value: a.displayValue || "", weight: weight[a.id] || 0, fix: cut(String(a.description || "").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1"), 220),
        where: ((a.details && a.details.items) || []).slice(0, 4).map((it) => cut((it.node && (it.node.snippet || it.node.nodeLabel)) || it.url || it.source?.url || "", 90)).filter(Boolean) }));
    return { scores, audits };
  } catch { return { error: "Google didn't answer in time" }; }
}

/** Spelling/grammar by AI: only clear mistakes, quoted exactly, so they can be found and fixed. */
async function proofread(pages, budgetMs) {
  let providers = [];
  let CM = {};
  try { const PV = await import("./providers.mjs"); providers = PV.chatProviders(); CM = PV.CHAT_MODELS || {}; } catch { return null; }
  if (!providers.length || budgetMs < 5000) return null;
  const system = "You proofread Nigerian business websites before delivery. Find ONLY clear spelling mistakes, grammar mistakes, wrong words and confusing sentences in the text. Nigerian and British English are correct (colour, programme, ₦ prices, local names and Yoruba/Igbo/Hausa words are fine). Never rewrite style, never comment on facts. A page's text may stop mid-sentence where it was shortened (marked …): that is not a mistake. Return JSON only: {\"items\":[{\"page\":\"<page name>\",\"wrong\":\"<exact words copied from the text, max 8 words>\",\"right\":\"<corrected words>\"}]} with at most 12 items, or {\"items\":[]}.";
  const user = pages.map((p) => `PAGE: ${p.page}\n${p.text}`).join("\n\n").slice(0, 9000);
  for (const pr of providers) {
    try {
      const out = await pr.call(pr.start([{ role: "user", content: user }]), system, [], budgetMs, { maxTokens: 1200, models: pr.name === "gemini" ? CM.gemini : undefined, model: pr.name === "anthropic" ? CM.anthropic : undefined });
      const txt = typeof out === "string" ? out : out?.text || "";
      const j = JSON.parse((txt.match(/\{[\s\S]*\}/) || ["{}"])[0]);
      const all = pages.map((p) => p.text).join(" ").toLowerCase();
      // Not a mistake: a suggestion that only adds words after the quote (the text was cut there), or the quote is the
      // last words of a cut page.
      const cutEnds = pages.map((p) => p.text.replace(/ …$/, "").slice(-60).toLowerCase());
      return (Array.isArray(j.items) ? j.items : []).filter((x) => x && x.wrong && x.right && x.wrong !== x.right && all.includes(String(x.wrong).toLowerCase())
        && !String(x.right).toLowerCase().startsWith(String(x.wrong).toLowerCase()) && !cutEnds.some((e) => e.endsWith(String(x.wrong).toLowerCase())))
        .slice(0, 12).map((x) => ({ page: cut(x.page, 30), wrong: cut(x.wrong, 80), right: cut(x.right, 80) }));
    } catch { /* next provider */ }
  }
  return null;
}

/** For our own website jobs: exactly what we deliver (every page, robots, sitemap) + the live address if set. */
export async function checkRequest(row, opts = {}) {
  const { buildSiteModel, exportFiles, SITE_LOOK } = await import("./sitegen.mjs");
  const site = buildSiteModel(row);
  const ex = exportFiles(site);
  const pages = ex.pages.filter((p) => /\.html$/.test(p.name));
  const files = Object.fromEntries(ex.pages.filter((p) => !/\.html$/.test(p.name)).map((p) => [p.name, p.html]));
  const live = /^https:\/\//.test(row.website_url || "") && row.site_status !== "down" ? row.website_url.replace(/\/+$/, "") : "";
  return proCheck({ pages, files, live: opts.live === false ? "" : live, row, images: ex.images.map((i) => i.url), look: SITE_LOOK, ...opts });
}

/** Any address: crawls up to 15 pages of the same site. */
export async function checkUrl(url, opts = {}) {
  const { cleanUrl } = await import("./sitecheck.mjs");
  const start = cleanUrl(url);
  const first = await safeGet(start);
  if (first.error || !first.status || first.status >= 400) return { error: first.error === "private" ? "That address points to a private network." : "The website didn't open." };
  const origin = new URL(first.url).origin, seen = new Set([new URL(first.url).pathname, "/", "/index"]), pages = [{ name: new URL(first.url).pathname, path: new URL(first.url).pathname, html: first.body }];
  const queue = [...first.body.matchAll(/href=["']([^"'#]+)["']/gi)].map((m) => { try { const x = new URL(m[1], first.url); x.pathname = x.pathname.replace(/\/index\.html$/, "/").replace(/\.html$/, ""); return x; } catch { return null; } })
    .filter((x) => x && x.origin === origin && !/\.(png|jpe?g|webp|gif|svg|pdf|zip|xml|txt|css|js|ico)$/i.test(x.pathname));
  for (const u of queue) { if (pages.length >= 15) break; if (seen.has(u.pathname)) continue; seen.add(u.pathname); const r = await safeGet(u.origin + u.pathname); if (!r.error && r.status < 400 && /<html/i.test(r.body)) pages.push({ name: u.pathname, path: u.pathname, html: r.body }); else if (r.status >= 400) pages.push({ name: u.pathname, path: u.pathname, html: "", broken: r.status }); }
  const broken = pages.filter((p) => p.broken);
  const imgs = [...new Set(pages.flatMap((p) => [...p.html.matchAll(/<img\b[^>]*\bsrc=["']([^"']+)["']/gi)].map((m) => { try { return new URL(m[1], origin + p.path).toString(); } catch { return ""; } })).filter((x) => /^https?:/.test(x)))];
  const res = await proCheck({ pages: pages.filter((p) => !p.broken).map((p) => ({ ...p, label: p.path === "/" ? "Home" : p.path })), live: origin, images: imgs, ...opts });
  if (broken.length) { res.findings.unshift({ key: "broken_live", area: "SEO", sev: "must", title: "Links to pages that don't open", where: broken.map((p) => `${p.path} (${p.broken})`), fix: "Fix or remove those links.", place: "" }); res.counts.must++; res.score = Math.max(0, res.score - 10); res.ready = false; res.verdict = "Not ready: fix the must-fix items first"; }
  return res;
}


// ---------- One-tap fixes (our own websites) ----------
async function fetchPublicImage(url) {
  try {
    const u = new URL(url); if (u.protocol !== "https:") return null;
    const addrs = await dns.promises.lookup(u.hostname, { all: true });
    if (!addrs.length || addrs.some((a) => privateIp(a.address))) return null;
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 15000);
    const r = await fetch(u, { signal: ctl.signal, redirect: "error" }); clearTimeout(t);
    if (!r.ok || !/^image\//.test(r.headers.get("content-type") || "")) return null;
    const b = Buffer.from(await r.arrayBuffer()); return b.length <= 8 * 1024 * 1024 ? b : null;
  } catch { return null; }
}
const jsonSafe = (t) => !/["\\\u0000-\u001f]/.test(t);
/** Replaces text everywhere the website is built from (website text, project form answers, design notes). */
async function replaceEverywhere(id, from, to) {
  const { q } = await import("./store.mjs");
  const rows = await q(`UPDATE customer_requests SET draft_md = replace(draft_md, $2, $3), brief = replace(brief::text, $2, $3)::jsonb,
    desk = replace(desk::text, $2, $3)::jsonb, shop = CASE WHEN shop IS NULL THEN NULL ELSE replace(shop::text, $2, $3)::jsonb END,
    brief_files = replace(brief_files::text, $2, $3)::jsonb, details = replace(coalesce(details, ''), $2, $3), draft_at = now(), updated_at = now()
    WHERE id = $1 AND (strpos(coalesce(draft_md, ''), $2) > 0 OR strpos(brief::text, $2) > 0 OR strpos(desk::text, $2) > 0 OR strpos(coalesce(shop::text, ''), $2) > 0 OR strpos(brief_files::text, $2) > 0 OR strpos(coalesce(details, ''), $2) > 0) RETURNING id`, [id, from, to]);
  return rows.length > 0;
}
export async function applyFix(id, auto = {}) {
  if (auto.kind === "spelling") {
    let n = 0;
    for (const p of (auto.pairs || []).slice(0, 20)) {
      const w = String(p.wrong || "").slice(0, 120), r = String(p.right || "").slice(0, 160);
      if (w.length < 3 || !r || w === r || !jsonSafe(w) || !jsonSafe(r)) continue;
      if (await replaceEverywhere(id, w, r)) n++;
    }
    return { fixed: n, note: n ? `Corrected ${n} wording mistake${n === 1 ? "" : "s"}.` : "Nothing to correct: the words may have changed already." };
  }
  if (auto.kind === "shrink") {
    const { readStoredFile, putFile } = await import("./platform.mjs");
    const { makeCopies } = await import("./menuphotos.mjs");
    let n = 0, saved = 0; const why = [];
    for (const url of (auto.urls || []).slice(0, 20)) {
      const name = String(url).split("/").pop().slice(0, 40);
      // Ours, or (older uploads kept elsewhere) downloaded from its public address; the smaller copy is stored with us.
      const data = await readStoredFile(url).catch((e) => { console.error("shrink read", url, e); return null; }) || await fetchPublicImage(url);
      if (!data) { why.push(`${name}: couldn't be opened (upload it again in their form)`); continue; }
      const buf = Buffer.isBuffer(data) ? data : Buffer.from(data.data || data);
      let c = null; try { c = await makeCopies(buf); } catch (e) { console.error("shrink convert", url, e); why.push(`${name}: ${e.message || "couldn't be converted"}`); continue; }
      if (!c || c.large.buf.length >= buf.length) { why.push(`${name}: already as small as it can be`); continue; }
      const { url: fresh } = await putFile(`brief/${id}/photo.webp`, c.large.buf, { contentType: "image/webp" });
      const path = (u) => u.replace(/^https?:\/\/[^/]+/, "");
      if (await replaceEverywhere(id, url, fresh) || await replaceEverywhere(id, path(url), fresh)) { n++; saved += buf.length - c.large.buf.length; }
      else why.push(`${name}: made smaller, but it isn't in this job's form or text (it may come from the design or store settings)`);
    }
    return { fixed: n, note: (n ? `Made ${n} photo${n === 1 ? "" : "s"} smaller (saved ${Math.round(saved / 1024)} KB). They look the same.` : "Couldn't make the photos smaller.") + (why.length ? " " + why.join(" · ") : "") };
  }
  if (auto.kind === "details") {
    const OKK = { hours: 120, address: 200, socials: 600, phone: 30, whatsapp: 30, email: 120 };
    const set = {};
    for (const [k, v] of Object.entries(auto.values || {})) if (OKK[k] != null) set[k] = String(v || "").replace(/[\u0000-\u0008\u000b-\u001f]/g, "").trim().slice(0, OKK[k]);
    if (!Object.keys(set).length) throw new Error("Nothing to save.");
    const { q } = await import("./store.mjs");
    await q(`UPDATE customer_requests SET brief = coalesce(brief, '{}'::jsonb) || $2::jsonb, updated_at = now() WHERE id = $1`, [id, JSON.stringify(set)]);
    return { fixed: 1, note: `Saved: ${Object.keys(set).join(", ")}. Update the live site to show it.` };
  }
  if (auto.kind === "seo") return writeSeo(id);
  if (auto.kind === "gaps") {
    const { getPreviewById, saveDraft } = await import("./store.mjs");
    const { dropTodo } = await import("./sitegen.mjs");
    const row = await getPreviewById(id);
    const md = String(row?.draft_md || ""); const n = (md.match(/\[ADD:[^\]]*\]/g) || []).length;
    if (!n) return { fixed: 0, note: "No gaps left." };
    await saveDraft(id, md.split("\n").map((l) => (/\[ADD:/.test(l) ? dropTodo(l) : l)).join("\n"));
    return { fixed: n, note: `Removed ${n} unfinished sentence${n === 1 ? "" : "s"} from Website text (the live site already hid them).` };
  }
  if (auto.kind === "publish") {
    const { publish } = await import("./golive.mjs");
    await publish(id);
    return { fixed: 1, note: "The live site was updated with the latest builder." };
  }
  throw new Error("That can't be fixed automatically.");
}

/** AI writes a Google title and description for every page that lacks a good one, in the website text. */
async function writeSeo(id) {
  const { getPreviewById } = await import("./store.mjs");
  const { parseDraft } = await import("./sitegen.mjs");
  const { saveDraft } = await import("./store.mjs");
  const row = await getPreviewById(id);
  if (!row?.draft_md) throw new Error("Write the website text first.");
  const { pages } = parseDraft(row.draft_md);
  const titles = pages.map((p) => p.title);
  const need = pages.filter((p) => !p.title || p.title.length < 25 || p.title.length > 65 || !p.meta || p.meta.length < 70 || p.meta.length > 165 || titles.filter((t) => t && t === p.title).length > 1);
  if (!need.length) return { fixed: 0, note: "Every page already has a good title and description." };
  const PV = await import("./providers.mjs");
  const providers = PV.chatProviders();
  if (!providers.length) throw new Error("No AI is set up (Settings → Keys & connections).");
  const b = row.brief || {};
  const text = need.map((p) => `PAGE: ${p.name}\n${p.sections.flatMap((s) => [s.name, ...Object.values(s.fields || {}), ...(s.body || [])]).join(" ").replace(/\[ADD:[^\]]*\]/g, "").slice(0, 700)}`).join("\n\n");
  const prompt = `Business: ${b.business_name || row.name}\nWhat they do: ${String(b.description || b.tagline || "").slice(0, 300)}\nArea: ${String(b.address || "").slice(0, 120)}\n\n${text}\n\nFor EACH page above write a Google title (30–60 characters, ends with " | ${b.business_name || row.name}" when it fits, says what the page offers, different for every page) and a meta description (120–155 characters, plain Nigerian English, what the page offers and where, a gentle call to action). Use ONLY facts given; no prices or claims not in the text. Reply JSON only: {"pages":[{"page":"<page name exactly>","title":"","description":""}]}`;
  for (const pr of providers) {
    try {
      const out = await pr.call(pr.start([{ role: "user", content: prompt }]), "You write search titles and descriptions for small Nigerian business websites. JSON only.", [], 30000, { maxTokens: 1500, models: pr.name === "gemini" ? PV.CHAT_MODELS?.gemini : undefined, model: pr.name === "anthropic" ? PV.CHAT_MODELS?.anthropic : undefined });
      const t = String(out.text || ""); const j = JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1));
      let md = row.draft_md, n = 0;
      for (const x of j.pages || []) {
        const pg = need.find((p) => p.name.toLowerCase() === String(x.page || "").toLowerCase().trim());
        const title = String(x.title || "").replace(/\s+/g, " ").trim().slice(0, 70), desc = String(x.description || "").replace(/\s+/g, " ").trim().slice(0, 165);
        if (!pg || title.length < 20 || desc.length < 60) continue;
        md = setPageSeo(md, pg.name, title, desc); n++;
      }
      if (!n) continue;
      await saveDraft(id, md);
      return { fixed: n, note: `Wrote a Google title and description for ${n} page${n === 1 ? "" : "s"} (in Website text; edit them any time).` };
    } catch { /* next provider */ }
  }
  throw new Error("The AI couldn't write them right now. Try again in a minute.");
}
/** Puts "**SEO title:**" / "**Meta description:**" right under "## Page: <name>", replacing old ones. */
export function setPageSeo(md, name, title, desc) {
  const lines = String(md).split("\n"); const out = [];
  let inPage = false;
  for (const line of lines) {
    const m = line.match(/^##\s+Page:\s*(.+)/i);
    if (m) { inPage = m[1].trim().toLowerCase() === name.toLowerCase(); out.push(line); if (inPage) out.push(`**SEO title:** ${title}`, `**Meta description:** ${desc}`); continue; }
    if (/^##\s/.test(line)) inPage = false;
    if (inPage && /^(?:\*\*)?(SEO title|Meta description):?(?:\*\*)?:?/i.test(line)) continue;
    out.push(line);
  }
  return out.join("\n");
}
