// 🔍 Delivery check for every kind of order (websites have their own, in procheck.mjs):
//   designs (flyers, cards, logos, social posts, packs, invitations, ads, monthly posts) → the AI looks at the files
//     about to be delivered and compares every word with the order; CV / cover letter → the AI reads the CV;
//   domain + email → real DNS checks (the domain opens, email forwarding records are in place);
//   setup services (Google Maps, WhatsApp Business, catalog, ads, marketing plan, monthly posts) → the service's own
//     steps as a checklist you tick, so nothing is forgotten.
// Same report shape as the website check, so the admin shows it the same way and "Deliver" can wait for it.
import dns from "node:dns";

const DESIGN = new Set(["flyer", "social", "card", "logo", "brand", "custom", "invite", "launch", "xmas", "ramadan", "sallah", "easter", "independence", "ads", "posts", "mplan"]);
const STEPS = new Set(["maps", "whatsapp", "ads", "catalog", "mplan", "posts", "domain"]);
const W = { must: 10, should: 4, tip: 1 };
const cut = (s, n = 120) => { const t = String(s || "").replace(/\s+/g, " ").trim(); return t.length > n ? t.slice(0, n - 1) + "…" : t; };

export async function serviceOf(r) {
  const { QUICK_SERVICES } = await import("./graphics.mjs");
  return QUICK_SERVICES.find((s) => s.interest === r.interest) || null;
}
/** What the Delivery check does for this order. */
export async function planFor(r) {
  const s = await serviceOf(r);
  const key = s?.key || "";
  if (!s || (r.draft_md && (key === "minisite" || key === "qrmenu"))) return { kind: "website", key }; // website packages, and one-page sites once written
  return { kind: "work", key, design: DESIGN.has(key), cv: key === "cv" || key === "cvcover", domain: key === "domain", steps: STEPS.has(key) ? (s.guide || []) : [] };
}

/** Runs the check for a non-website order. ticks: { [stepIndex]: true }, domain: "theirname.com.ng". */
export async function workCheck(r, { ticks = {}, domain = "", budgetMs = 50000, part = "", which = "", kind = "", prev = null } = {}) {
  const plan = await planFor(r);
  // 🖼 / 🎬 One step of a flyer with animation: only its pictures (flyer + tall status picture) or only its videos
  // (the moving flyer + the status video, looked at as frames). Each step is checked on its own page.
  if (part === "pictures" || part === "videos") return partCheck(r, part, budgetMs, which, kind, prev);
  const findings = [], passes = [];
  const add = (key, area, sev, title, where, fix, place, extra = {}) => findings.push({ key, area, sev, title, where: [].concat(where || []).filter(Boolean).slice(0, 8), fix, place, go: extra.go || "", ...extra });
  const ok = (area, title) => passes.push({ area, title });
  const D = r.desk || {}, files = D.files || {};
  let checked = [];

  // ---------- Designs: the AI's eyes on the files about to be sent ----------
  if (plan.design) {
    // The final files when there are any (newest of each name, what the customer gets); otherwise the designs for approval.
    const useFinal = Boolean(files.final && files.final.length), src0 = useFinal ? files.final.filter((f, i, a) => !a.some((g, k) => k > i && g.name === f.name)) : files.design || [];
    const list = src0.filter((f) => f.image || /\.(png|jpe?g|webp)$/i.test(f.name || f.url || ""));
    if (!list.length) add("no_files", "Design", "must", "No design files to check yet", [], "Add the designs (or final files) in Files, approval & delivery, then check again.", "Requests → their card → 📁 Files, approval & delivery", { go: "desk" });
    else {
      // The flyer first, then its tall status version, then anything else; video stills are left out (the flyer covers them).
      const rank = (f) => (/-final\./i.test(f.name) ? 0 : /-status\./i.test(f.name) ? 1 : f.from === "video" ? 9 : 2);
      const pick = list.filter((f) => !(useFinal && f.from === "video" && list.some((g) => g.from !== "video"))).sort((a, b) => rank(a) - rank(b)).slice(0, 4);
      const labels = useFinal ? pick.map((f) => (/-final\./i.test(f.name) ? "the flyer (final file)" : /-status\./i.test(f.name) ? "the same flyer laid out for the tall 9:16 phone screen (WhatsApp status)" : `final file ${f.name}`)) : null;
      const images = await asDataUrls(pick.map((f) => f.url));
      checked.push(`${images.length} design${images.length === 1 ? "" : "s"}${useFinal ? " (final files)" : " (designs for approval)"}`);
      if (images.length) addReview(await review(r, "design", { images, labels }, budgetMs), "Design", "Requests → their card → 📁 Files, approval & delivery → change the design in the studio and upload it again");
      else add("unreadable", "Design", "should", "The design files couldn't be opened for checking", list.map((f) => f.name), "Open each file to make sure it isn't broken, then check again.", "Requests → their card → 📁 Files, approval & delivery", { go: "desk" });
    }
  }

  // ---------- CV / cover letter ----------
  if (plan.cv) {
    const { getMeta } = await import("./store.mjs");
    let cv = null; try { cv = JSON.parse((await getMeta([`cv:${r.id}`]))[`cv:${r.id}`] || "null"); } catch { cv = null; }
    if (!cv) add("no_cv", "CV", "must", "No CV written yet", [], "Open the CV maker on this order and write or draft it, then check again.", "Requests → their card → CV maker", { go: "cv" });
    else { checked.push("the CV" + (plan.key === "cvcover" ? " and cover letter" : "")); addReview(await review(r, "cv", { cv }, budgetMs), "CV", "Requests → their card → CV maker → fix the line → Save"); }
  }

  // ---------- Domain + business email: real DNS checks ----------
  if (plan.domain) {
    const d = String(domain || r.hosting?.domain || String(r.website_url || "").replace(/^https?:\/\//, "") || (String(r.details || "").match(/\b([a-z0-9-]+\.(?:com\.ng|ng|com|org|net))\b/i) || [])[1] || "").replace(/^www\./, "").replace(/\/.*$/, "").toLowerCase();
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(d)) add("no_domain", "Domain & email", "must", "Which domain? Type it above and check again", [], "Type the customer's domain (e.g. theirname.com.ng) in the box at the top.", "");
    else {
      checked.push(d);
      const [ns, a, mx, txt] = await Promise.all([dns.promises.resolveNs(d).catch(() => []), dns.promises.resolve4(d).catch(() => []), dns.promises.resolveMx(d).catch(() => []), dns.promises.resolveTxt(d).catch(() => [])]);
      if (!ns.length && !a.length) add("dns", "Domain & email", "must", `${d} doesn't exist yet (no DNS)`, [], "Finish buying it, or wait up to a few hours after buying.", "The domain company (e.g. Whogohost)");
      else {
        if (ns.some((n) => /cloudflare\.com$/i.test(n))) ok("Domain & email", "Nameservers point to Cloudflare");
        else add("ns", "Domain & email", "must", "Nameservers aren't Cloudflare's yet", ns.slice(0, 2), "At the domain company, change the nameservers to the two Cloudflare gives you. It can take up to 24 hours.", "The domain company (e.g. Whogohost)");
        const cf = mx.filter((m) => /mx\.cloudflare\.net$/i.test(m.exchange));
        if (cf.length) ok("Domain & email", "Email forwarding (Cloudflare) is set up");
        else if (mx.length) add("mx_other", "Domain & email", "should", "Email goes to another service, not Cloudflare forwarding", mx.map((m) => m.exchange).slice(0, 3), "Fine if they chose Zoho or Google Workspace on purpose. Otherwise turn on Cloudflare Email Routing.", "Cloudflare → their domain → Email → Email Routing");
        else add("mx", "Domain & email", "must", "No email records: info@ won't receive anything", [], "Turn on Cloudflare Email Routing and add the addresses they asked for.", "Cloudflare → their domain → Email → Email Routing");
        const spf = txt.map((t) => t.join("")).find((t) => /^v=spf1/i.test(t));
        if (cf.length && !(spf && /_spf\.mx\.cloudflare\.net/.test(spf))) add("spf", "Domain & email", "should", "The email security record (SPF) is missing", [spf || "no SPF record"], "Cloudflare adds it when you enable Email Routing: open Email Routing → Settings and add the missing record.", "Cloudflare → their domain → Email → Email Routing → Settings");
        else if (cf.length) ok("Domain & email", "Email security record (SPF) in place");
      }
    }
  }

  // ---------- Steps of the service (ticked by you) ----------
  if (plan.steps.length) {
    const left = plan.steps.map((t, i) => ({ t, i })).filter((x) => !ticks[x.i]);
    checked.push(`${plan.steps.length} steps`);
    if (left.length) add("steps", "Steps", "must", `${left.length} of ${plan.steps.length} steps not ticked yet`, left.map((x) => `${x.i + 1}. ${cut(x.t, 110)}`), "Do each step and tick it in the checklist above.", "");
    else ok("Steps", `All ${plan.steps.length} steps done`);
  }
  // ---------- WhatsApp Business setup: the setup kit's own professional check ----------
  if (plan.key === "whatsapp") {
    checked.push("setup kit");
    const { getMeta } = await import("./store.mjs"); const wk = await import("./wakit.mjs");
    let kit = null; try { const m = await getMeta([`wakit:${r.id}`]); kit = m[`wakit:${r.id}`] ? JSON.parse(m[`wakit:${r.id}`]) : null; } catch { kit = null; }
    if (!kit) add("wakit_none", "WhatsApp kit", "must", "The setup kit isn't made yet", [], "Open 💬 WhatsApp setup kit, tap ✨ Write it all from the order, and fill the gaps.", "Requests → their card → 🛠 Make it", { go: "wakit" });
    else {
      const c = wk.kitCheck(kit);
      c.findings.forEach((f, i) => add("wakit_" + i, "WhatsApp kit", f.sev, f.title, [], f.fix, "💬 WhatsApp setup kit", { go: "wakit", spot: f.where }));
      if (!c.findings.length) ok("WhatsApp kit", "Profile, catalogue, messages and quick replies complete");
    }
  }
  if (["minisite", "qrmenu"].includes(plan.key) && !r.draft_md) add("no_text", "Website", "must", "The page isn't made yet", [], "Fill the form from the order (one-page builder), write the website text, then check again.", "Requests → their card → 🛠 tools for this job", { go: "desk" });
  else if (!plan.design && !plan.cv && !plan.domain && !plan.steps.length) add("nothing", "Order", "tip", "No automatic check for this kind of order", [], "Look over the work once more before delivering.", "");

  findings.sort((a, b) => W[b.sev] - W[a.sev]);
  const must = findings.filter((f) => f.sev === "must").length, should = findings.filter((f) => f.sev === "should").length;
  return { at: new Date().toISOString(), kind: "work", plan: { design: plan.design, cv: plan.cv, domain: plan.domain, steps: plan.steps }, ticks,
    score: Math.max(0, 100 - findings.reduce((n, f) => n + W[f.sev], 0)), verdict: must ? "Not ready: fix the must-fix items first" : should > 2 ? "Nearly ready: fix the should-fix items for a professional finish" : "Ready to deliver",
    ready: !must && should <= 2, counts: { must, should, tip: findings.length - must - should, pass: passes.length }, findings, passes, pages: checked, live: "", ai: plan.design || plan.cv };

  function addReview(res, area, place) {
    if (!res || !res.ok) { add("ai_off", area, "should", "The AI check couldn't run", [res?.error || ""], "Try again in a minute (Settings → Keys & connections if it keeps failing).", ""); return; }
    const lv = { fix: "must", check: "should", tip: "tip" };
    for (const i of res.issues || []) add("ai_" + findings.length, area, lv[i.level] || "tip", cut(i.problem, 160), [i.where].filter(Boolean).map((w) => cut(w, 120)), cut(i.fix, 220) || "Fix it, then check again.", place, { go: area === "CV" ? "cv" : "desk" });
    for (const g of (res.good || []).slice(0, 3)) ok(area, cut(g, 120));
    if (!(res.issues || []).length) ok(area, cut(res.summary || "Nothing to fix", 140));
  }
}

async function review(r, kind, payload, budgetMs) {
  try { const { reviewWork } = await import("./review.mjs"); return await reviewWork({ r, kind, ...payload }, Math.max(15000, budgetMs - 5000)); }
  catch (e) { return { ok: false, error: e.message }; }
}
/** Our stored pictures as small WebP data URLs for the AI (same look, a fraction of the size). */
/** The newest final file of each name. */
const newestFinals = (r) => { const fl = r.desk?.files?.final || []; return fl.filter((f, i, a) => !a.some((g, k) => k > i && g.name === f.name)); };
/** Which final files belong to a step. */
export function partFiles(r, part, which = "") {
  const fl = newestFinals(r);
  // A part with its own package (studio steps): its files only.
  if (part === "pictures" && which && !/^flyer$/i.test(which)) return fl.filter((f) => f.pkg && f.part === which);
  if (part === "pictures") return fl.filter((f) => f.from !== "video" && /-(final|status)\.(png|jpe?g|webp)$/i.test(f.name || ""));
  if (part === "videos") return fl.filter((f) => /\.mp4$/i.test(f.name || ""));
  return [];
}
/** Two moments of a video as JPEG pictures: while it animates (about 40% in) and how it ends (the last frame). */
async function videoFrames(buf) {
  const { ffmpegPath } = await import("./videojobs.mjs");
  const bin = await ffmpegPath(); if (!bin) return [];
  const { mkdtemp, writeFile, readFile, rm } = await import("node:fs/promises"), { tmpdir } = await import("node:os"), { join } = await import("node:path"), { spawn } = await import("node:child_process");
  const dir = await mkdtemp(join(tmpdir(), "sgl-frames-")), inp = join(dir, "in.mp4");
  const run = (args) => new Promise((ok) => { const p = spawn(bin, args, { stdio: ["ignore", "ignore", "pipe"] }); let e = ""; p.stderr.on("data", (d) => { e = (e + d).slice(-4000); }); const t = setTimeout(() => p.kill("SIGKILL"), 20000); p.on("close", () => { clearTimeout(t); ok(e); }); p.on("error", () => { clearTimeout(t); ok(e); }); });
  try {
    await writeFile(inp, buf);
    const info = await run(["-hide_banner", "-i", inp]);
    const m = info.match(/Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/), dur = m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : 6;
    const out = [];
    for (const [i, t] of [[0, dur * 0.4], [1, Math.max(0, dur - 0.25)]]) {
      const f = join(dir, `f${i}.jpg`);
      await run(["-hide_banner", "-loglevel", "error", "-ss", t.toFixed(2), "-i", inp, "-frames:v", "1", "-vf", "scale='min(1080,iw)':-2", "-q:v", "3", "-y", f]);
      try { out.push(await readFile(f)); } catch { out.push(null); }
    }
    return out;
  } finally { rm(dir, { recursive: true, force: true }).catch(() => {}); }
}
/** A "difference" the AI reports between two quoted texts that are in fact the same (e.g. '@kassytreatsmore' vs
 *  '@kassytreatsmore'): not a real problem, so it's dropped. */
export function falseMismatch(i) {
  const t = `${i?.problem || ""} ${i?.where || ""}`;
  // "08000000000 looks like a placeholder": the number on the design is the one in the order (sample orders use it on purpose).
  if (/place ?holder|dummy|fake|sample|not (a |the )?real|actual (contact|phone)/i.test(`${t} ${i?.fix || ""}`) && /\b0\s?[789]0\d[\s\d]{6,}/.test(t)) return true;
  if (!/\b(but|instead|differ|mismatch|doesn.t match|not match|wrong|should be|written as)\b/i.test(t)) return false;
  const q = [...t.matchAll(/['"\u2018\u2019\u201c\u201d]([^'"\u2018\u2019\u201c\u201d]{2,80})['"\u2018\u2019\u201c\u201d]/g)].map((m) => m[1].trim().toLowerCase());
  return q.length >= 2 && q.every((x) => x === q[0]);
}
/** 🧩 What each kind of design delivers (the files of its package) and what a professional checks on it. */
export const KIT = {
  card: { need: ["front", "back", "print-pdf"], name: "business card", focus: "A business card: the front and the back of the SAME card. Check that every name, title, phone number, email, address, website, handle and QR text is spelt exactly as in the order; text sits at least 4 mm (about 45 px) inside every edge; nothing is smaller than about 7 pt at real size (89 × 51 mm); the logo is sharp; front and back use the same colours and fonts." },
  logo: { need: ["logo", "logo-white", "logo-black", "icon", "profile"], name: "logo", focus: "A logo in several versions of the SAME logo: full colour on a see-through background (shown here on white), white for dark backgrounds (shown on dark), one-colour black, an icon-only version (the symbol or initials without the name, for app icons and small spaces: it must be clear at 32 px), and a square profile picture. Check the business name is spelt exactly as in the order; the logo still reads when small (profile picture size); no thin lines or tiny text that disappear; each version has the same shapes, only the colours change; nothing is cut off in the square profile picture. If a brand sheet is included, check its colour codes and font names match the logo." },
  letterhead: { need: ["letterhead", "letterhead-pdf"], name: "letterhead", focus: "An A4 letterhead: the business name, logo and contact details at the top or bottom, a large clean writing area in the middle. Check every contact detail is spelt exactly as in the order, margins are at least 15 mm, and nothing would be cut by a printer." },
  social: { need: ["post", "square", "status"], name: "social media templates", focus: "Three social media templates of the SAME design in three shapes: post (4:5), square (1:1) and status (9:16). Check the words, logo, colours and fonts are identical across all three; nothing is cut off or squashed in any shape; text is readable on a phone." },
  posts: { need: ["post-1", "post-2", "post-3", "post-4", "post-5", "status-1", "status-2", "status-3", "status-4", "status-5"], name: "5 social media posts", focus: "Five social media posts of ONE set (same look, colours, fonts and layout), each with its own words, plus each post's tall status version. Check every word is spelt right and matches the order; each post says something different (no two the same); the set looks like one brand; the status version of each post has exactly that post's words; nothing is cut off or squashed." },
  invite: { need: ["e-invite", "print-card", "print-pdf"], name: "invitation", focus: "An invitation: a tall WhatsApp e-invite and a print card (A5) of the SAME design. Check EVERY name, date, day of the week, time, venue and RSVP number twice against the order: a wrong detail on an invitation is the most common complaint. The day of the week must match the date. Both versions must have identical details; nothing is cut off; the print card keeps text 5 mm inside the edge." },
  season: { need: [], name: "seasonal designs", focus: "A seasonal set (Christmas, Ramadan, Sallah/Eid, Easter or Independence Day): each design with its own message plus its tall status version. Check the greeting is correct and spelt the accepted way (Merry Christmas, Happy New Year, Ramadan Kareem, Eid Mubarak, Happy Easter, Happy Independence Day), the dates and the year are right, offers and prices are exactly as in the order, the designs look like one set, the tone is respectful for religious seasons, and each status version has exactly its design's words." },
  custom: { need: ["design", "design-pdf"], name: "design", focus: "A custom design (a banner, label, certificate, programme or similar) and its print PDF. Check every word against the order, the size and shape suit what it's for, text is big enough to read at its real size and distance (a banner from across the street), nothing sits near a cut edge." },
  menu: { need: ["menu", "menu-pdf", "status"], name: "menu", focus: "A menu or price list (A4 print, plus a tall status version). Check every item and price is exactly as in the order, prices line up, nothing is cut off, and the status version has the same items and prices." },
};
function kitImages(files) {
  // PDFs aren't pictures: the picture files are checked; a missing or empty PDF is caught by the file list.
  return files.filter((f) => /\.(png|jpe?g|webp)$/i.test(f.name || ""));
}
/**
 * 📱 A set (5 posts, a seasonal pack) is checked ONE POST AT A TIME: each AI look sees one post and its status version
 * with that post's own words and the rules for a set, so it can't miscount or compare posts. A picture that hasn't
 * changed keeps its earlier answer (same picture, same answer): only what was changed is looked at again.
 */
const setDigits = (t) => [...String(t || "").matchAll(/\d[\d\s-]{8,}\d/g)].map((m) => m[0].replace(/\D/g, "")).filter((d) => d.length >= 10);
export function setNoise(i) {
  const t = `${i?.problem || ""} ${i?.fix || ""}`;
  if (/\b(only|just)\b[^.]{0,20}\d+ (of|out of)\b|\bonly \d+\b|\b\d+ (posts|designs)\b[^.]*\b(ordered|requested)\b|\b(other|another|previous|next|all( the)?|every|both|each) (post|design|image post)s?\b|\bthe set\b|inconsisten|\bcount\b/i.test(t)) return true;
  if (/(repeat|repetitive|identical|same|duplicat)/i.test(t) && /(photo|image|picture|grid|collage)/i.test(t)) return true;
  if (/\b(comma|colon|punctuation)\b/i.test(t) && !/\b(spell|typo|misspel)/i.test(t)) return true; // the split at a comma/colon is on purpose
  if (/(instagram|platform|social).{0,40}(logo|icon)|camera icon/i.test(t) && !/broken|box|square|glyph|tofu|\u2612|\u22a0|missing (character|symbol)/i.test(t)) return true;
  const d = setDigits(`${i?.problem || ""} ${i?.where || ""}`); if (d.length >= 2 && d.every((x) => x === d[0])) return true; // 0800 000 0000 vs 08000000000: the same number
  return false;
}
async function setCheck(r, which, kind, files, budgetMs, prev, add, passes) {
  const { createHash } = await import("node:crypto");
  const key = kind === "posts" ? "post-" : "design-", nums = [...new Set(files.map((f) => { const m = new RegExp(`^${key}(\\d+)$`).exec(f.pkg || ""); return m ? Number(m[1]) : 0; }).filter(Boolean))].sort((a, b) => a - b);
  const pw = (r.desk?.posts_words && r.desk.posts_words.part === which ? r.desk.posts_words.words : null) || [];
  const lv = { fix: "must", check: "should", tip: "tip" }, total = Math.max(nums.length, pw.length), out = {}, failed = [];
  const notes = (n) => `You see ONE post of a set of ${total} social media posts: post ${n}, and its tall status version (picture 2), which must say the same as the post. The other posts are checked separately: never mention other posts, how many posts there are, or the set.` +
    `${pw[n - 1] ? ` Post ${n}'s own words are: "${String(pw[n - 1]).replace(/\s+/g, " ").slice(0, 200)}". The order lists the words of every post; only post ${n}'s words belong on it, and it is right that the others are not on it.` : ""}` +
    " The business name, footer, phone number, @handle, photos, colours and fonts are the same on every post on purpose (one look for the whole set): never call that repetitive, and the footer repeating the phone number is fine. The small icon before the @handle IS the Instagram icon (report it only if it shows as an empty box). A phone number written with or without spaces is the same number. The post's words may be split between the headline and the circle (badge) at a comma or colon, which then leaves the comma or colon out on purpose: never ask for it back, as long as every word is there." +
    " Report only what you can SEE on these two pictures: spelling of this post's words, anything cut off, overlapping, too close to an edge, too small to read or badly spaced, and any difference between the post and its status version.";
  await Promise.all(nums.map(async (n) => {
    const main = files.find((f) => f.pkg === key + n), st = files.find((f) => f.pkg === "status-" + n);
    const im = await asDataUrls([main, st].filter(Boolean).map((f) => f.url)); if (!im.length) return;
    const h = createHash("sha1").update(im.join("|")).digest("hex").slice(0, 16), was = prev?.v === CHECK_V && prev?.posts?.[n];
    // A saved answer goes through today's filters too (a false alarm filtered since doesn't stay stuck on a post).
    if (was && was.h === h) { out[n] = { ...was, issues: (was.issues || []).filter((x) => !falseMismatch(x) && !setNoise(x)) }; return; }
    const rv = await review(r, "design", { images: im, labels: [`Post ${n} (the square post)`, `Post ${n}: its tall status version`], notes: notes(n), strict: true }, budgetMs);
    if (!rv || !rv.ok) { failed.push(n); return; }
    out[n] = { h, issues: (rv.issues || []).filter((x) => !falseMismatch(x) && !setNoise(x)).map((x) => ({ level: x.level, problem: x.problem, where: x.where, fix: x.fix })), good: (rv.good || []).slice(0, 2) };
  }));
  for (const n of nums) {
    for (const [i, x] of ((out[n] && out[n].issues) || []).entries()) add(`ai_p${n}_${i}`, lv[x.level] || "tip", `Post ${n}: ${cut(x.problem, 150)}`, [`Post ${n}`, x.where].filter(Boolean).map((w) => cut(w, 120)), cut(x.fix, 220) || "Fix it, then check again.");
    if (out[n] && !out[n].issues.length) passes.push({ area: which, title: `Post ${n}: nothing to fix` });
  }
  if (failed.length) add("ai_down", "should", `The AI couldn't check post ${failed.join(", ")} just now`, [], "Tap 🔍 Professional check again: only what wasn't checked is looked at again.");
  return { posts: out, nums };
}
async function kitCheck(r, which, kind0, budgetMs, prev = null) {
  const kind = String(kind0 || "").split(":")[0], spec = KIT[kind] ? { ...KIT[kind] } : null, findings = [], passes = [], checked = []; let summary = "";
  const area = which || "Files", place = `Studio → ${which || "their choice"} → files → correct it`;
  const add = (key, sev, title, where, fix) => findings.push({ key, area, sev, title, where: [].concat(where || []).filter(Boolean).slice(0, 8), fix, place, go: "" });
  const files = partFiles(r, "pictures", which);
  const setKind = kind === "posts" || kind === "season";
  // Sets: the count is checked here (files present), never by the AI; each post's words being different is the point.
  const SET_RULE = setKind ? " RULES FOR A SET: every post and status version exists (they are counted separately), so never report missing posts or a count. Each post is MEANT to have different words: never call that inconsistent. Judge each picture on its own: its words against the words given for it, its layout (overlaps, cut-off text, spacing, readability) and that the set shares one look. Photo collages inside a post are fine." : "";
  // A seasonal pack: "season:3" → design-1…3 and status-1…3.
  const n = Number(String(kind0 || "").split(":")[1]) || 0;
  if (kind === "season" && n) spec.need = Array.from({ length: n }, (_, i) => "design-" + (i + 1)).concat(Array.from({ length: n }, (_, i) => "status-" + (i + 1)));
  for (const k of (spec?.need || [])) if (!files.some((f) => f.pkg === k)) add("missing_" + k, "must", `Missing: ${k.replace(/-/g, " ")}`, [], "Tap 📦 Make the files again.");
  // At most 4 pictures go to the AI: the ones that matter most for this kind first (a logo: full colour, icon, profile, white).
  const PRI = { season: ["design-1", "design-2", "design-3", "status-1", "status-2", "status-3"], logo: ["logo", "icon", "profile", "logo-white", "brand-sheet", "logo-black"], posts: ["post-1", "post-2", "post-3", "post-4", "post-5", "status-1", "status-2", "status-3", "status-4", "status-5"], invite: ["e-invite", "print-card"] }[kind] || [];
  const pri = (f) => { const k = PRI.indexOf(f.pkg); return k < 0 ? 99 : k; };
  if (setKind) {
    const sc = await setCheck(r, which, kind, files, budgetMs, prev, add, passes);
    const left = sc.nums.filter((n) => findings.some((f) => f.where[0] === `Post ${n}` && f.sev !== "tip"));
    summary = !sc.nums.length ? "" : left.length ? `Each post was checked on its own. To fix: ${left.map((n) => `post ${n}`).join(", ")}.` : `Each of the ${sc.nums.length} posts was checked on its own.`;
    const must = findings.filter((f) => f.sev === "must").length, should = findings.filter((f) => f.sev === "should").length;
    const score = Math.max(0, 100 - findings.reduce((s, f) => s + (W[f.sev] || 0), 0)), newest = files.reduce((m, f) => (f.at && f.at > m ? f.at : m), "");
    return { v: CHECK_V, at: new Date().toISOString(), kind: "work", part: "pictures", which, files_at: newest, plan: { design: true }, ticks: {}, score, summary, posts: sc.posts,
      verdict: must ? "Not ready: fix the must-fix items first" : should ? "Good: the should-fix items would make it better" : "Ready",
      ready: !must, counts: { must, should, tip: findings.length - must - should, pass: passes.length }, findings, passes, pages: [`${which} (${sc.nums.length} posts, one by one)`], live: "", ai: true };
  }
  const pics = kitImages(files).sort((a, b) => pri(a) - pri(b)).slice(0, 4), images = await asDataUrls(pics.map((f) => f.url));
  // 5 posts / seasonal designs: each picture is read against ITS OWN words (saved when the posts were made).
  const pw = (r.desk?.posts_words && r.desk.posts_words.part === which ? r.desk.posts_words.words : null) || [];
  const labelOf = (f) => {
    const m = /^(post|design|status)-(\d)$/.exec(f.pkg || ""), n = m ? Number(m[2]) : 0, w = n && pw[n - 1] ? ` Its words should be: "${String(pw[n - 1]).replace(/\s+/g, " ").slice(0, 200)}".` : "";
    if (m && m[1] !== "status") return `${which}: post ${n} of ${(spec && spec.count) || pw.length || "the set"}.${w}`;
    if (m) return `${which}: the tall status version of post ${n} (same words as post ${n}).${w}`;
    return `${which}: ${String(f.pkg || f.name).replace(/-/g, " ")}${f.pkg === "logo-white" ? " (white logo, shown here on a dark background)" : ""}`;
  };
  const labels = pics.map(labelOf).slice(0, images.length);
  if (spec && labels.length) labels[0] = `${labels[0]}. WHAT THIS IS: ${spec.focus}`;
  // A set bigger than one look: say which part of it this look sees, so nothing is called missing that's checked apart.
  const total = kitImages(files).length;
  if (total > pics.length && labels.length) labels[0] += ` (You see ${pics.length} of the ${total} pictures here; the others are checked in another look. Don't report any of them as missing.)`;
  if (setKind && labels.length) labels[0] += SET_RULE;
  // More pictures than one AI look takes (5 posts and their status versions): checked in groups at the same time.
  const extra = kitImages(files).sort((a, b) => pri(a) - pri(b)).slice(4, 12);
  const more = extra.length ? await Promise.all([0, 4].filter((k) => extra[k]).map(async (k) => {
    const grp = extra.slice(k, k + 4), im = await asDataUrls(grp.map((f) => f.url));
    const lb = grp.map((f, n) => `${labelOf(f)}${n === 0 && spec ? ` WHAT THIS IS: ${spec.focus}${SET_RULE}` : ""}`).slice(0, im.length);
    return im.length ? review(r, "design", { images: im, labels: lb, strict: true }, budgetMs) : null;
  })) : [];
  if (images.length) {
    checked.push(`${which} (${images.length + extra.length} picture${images.length + extra.length === 1 ? "" : "s"})`);
    // 🪪 A business card's final files are judged with the business-card rules (the QR code, monogram and names stay).
    const cardNotes = kind === "card" ? `THIS IS A BUSINESS CARD: the pictures are its front and back.\n${(await import("./review.mjs")).CARD_RULES}` : "";
    const rv0 = await review(r, "design", { images, labels, strict: true, notes: cardNotes }, budgetMs);
    // One result from every group: the issues together (the same problem once), the lowest score.
    const rv = !rv0 || !rv0.ok ? rv0 : more.filter((x) => x && x.ok).reduce((a, x) => ({ ...a, issues: (a.issues || []).concat((x.issues || []).filter((i) => !(a.issues || []).some((y) => y.problem === i.problem))), good: (a.good || []).concat(x.good || []) }), rv0);
    if (!rv || !rv.ok) add("ai_down", "should", "The AI check couldn't run just now", [], (rv && rv.error) || "Try again in a minute.");
    else {
      const lv = { fix: "must", check: "should", tip: "tip" };
      const setNoise = /\bonly \d+\b|\b(missing|lacks?)\b[^.]*\b(posts?|designs?)\b|\b\d+ (posts|designs)\b[^.]*\b(ordered|requested)\b|instead of the (ordered|requested)|inconsisten|\bcollage\b[^.]*\b(posts?|ordered)\b|\bcount\b/i;
      for (const i of (rv.issues || []).filter((x) => !falseMismatch(x) && !(setKind && setNoise.test(`${x.problem || ""} ${x.fix || ""}`)))) add("ai_" + findings.length, lv[i.level] || "tip", cut(i.problem, 160), [i.where].filter(Boolean).map((w) => cut(w, 120)), cut(i.fix, 220) || "Fix it, then check again.");
      for (const g of (rv.good || []).slice(0, 3)) passes.push({ area, title: cut(g, 120) });
      // A set: sentences about the count or "inconsistent" posts are left out of the summary too.
      summary = cut(setKind ? String(rv.summary || "").split(/(?<=[.!?])\s+/).filter((x) => !setNoise.test(x)).join(" ") : rv.summary || "", 220);
    }
  }
  const must = findings.filter((f) => f.sev === "must").length, should = findings.filter((f) => f.sev === "should").length;
  const score = Math.max(0, 100 - findings.reduce((n, f) => n + (W[f.sev] || 0), 0));
  const newest = files.reduce((m, f) => (f.at && f.at > m ? f.at : m), "");
  return { v: CHECK_V, at: new Date().toISOString(), kind: "work", part: "pictures", which, files_at: newest, plan: { design: true }, ticks: {}, score, summary,
    verdict: must ? "Not ready: fix the must-fix items first" : should ? "Good: the should-fix items would make it better" : "Ready",
    ready: !must, counts: { must, should, tip: findings.length - must - should, pass: passes.length }, findings, passes, pages: checked, live: "", ai: true };
}
/** 👍 "Not a problem": a finding staff dismissed stays dismissed on later checks (matched by its words). */
export const dismissKey = (f) => String(f?.title || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().slice(0, 140);
export function applyDismissed(result, dismissed) {
  const ds = [...new Set((dismissed || []).filter(Boolean))].slice(-60);
  result.dismissed = ds; if (!ds.length || !Array.isArray(result.findings)) return result;
  result.findings = result.findings.filter((f) => !(String(f.key || "").startsWith("ai_") && ds.includes(dismissKey(f))));
  const must = result.findings.filter((f) => f.sev === "must").length, should = result.findings.filter((f) => f.sev === "should").length;
  result.score = Math.max(0, 100 - result.findings.reduce((s, f) => s + (W[f.sev] || 0), 0));
  result.counts = { ...(result.counts || {}), must, should, tip: result.findings.length - must - should };
  result.ready = !must; result.verdict = must ? "Not ready: fix the must-fix items first" : should ? "Good: the should-fix items would make it better" : "Ready";
  return result;
}
/** The version of the check: a result saved by an older check is never reused as "the same result". */
export const CHECK_V = 3;
async function partCheck(r, part, budgetMs, which = "", kind = "", prev = null) {
  if (part === "pictures" && which && !/^flyer$/i.test(which)) return kitCheck(r, which, kind, budgetMs, prev);
  const findings = [], passes = [], checked = []; let summary = "";
  const add = (key, area, sev, title, where, fix, place, extra = {}) => findings.push({ key, area, sev, title, where: [].concat(where || []).filter(Boolean).slice(0, 8), fix, place, go: extra.go || "", ...extra });
  const ok = (area, title) => passes.push({ area, title });
  const files = partFiles(r, part), area = part === "pictures" ? "Pictures" : "Animation";
  const place = part === "pictures" ? "Studio → their choice → 1 Pictures → correct it" : "Studio → their choice → 2 Animation → make the videos again";
  const addReview = (rv) => {
    if (!rv || !rv.ok) { add("ai_down", area, "should", "The AI check couldn't run just now", [], (rv && rv.error) || "Try again in a minute.", place); return; }
    const lv = { fix: "must", check: "should", tip: "tip" };
    for (const i of (rv.issues || []).filter((x) => !falseMismatch(x))) add("ai_" + findings.length, area, lv[i.level] || "tip", cut(i.problem, 160), [i.where].filter(Boolean).map((w) => cut(w, 120)), cut(i.fix, 220) || "Fix it, then check again.", place);
    for (const g of (rv.good || []).slice(0, 3)) ok(area, cut(g, 120));
    if (!(rv.issues || []).length) ok(area, cut(rv.summary || "Nothing to fix", 140));
    summary = cut(rv.summary || "", 220);
  };
  let images = [], labels = [];
  if (part === "pictures") {
    const fl = files.filter((f) => /-final\./i.test(f.name)).slice(-1).concat(files.filter((f) => /-status\./i.test(f.name)).slice(-1));
    if (!fl.some((f) => /-final\./i.test(f.name))) add("no_flyer", area, "must", "The flyer isn't in Final files yet", [], "Put their choice in Final files (or make a correction), then check again.", place);
    if (!fl.some((f) => /-status\./i.test(f.name))) add("no_status", area, "should", "The tall status picture isn't made yet", [], "It is made by itself with the flyer; correct the flyer once or check again in a moment.", place);
    // The status picture must be made from this flyer: one older than the flyer still shows the version before the fix.
    const fly = fl.find((f) => /-final\./i.test(f.name)), sta = fl.find((f) => /-status\./i.test(f.name));
    if (fly && sta && String(sta.at || "") < String(fly.at || "")) add("status_old", area, "must", "The status picture is older than the flyer: it still shows the version before the last fix", [sta.name], "Make the status picture again from the flyer (✨ button below).", place, { go: "status" });
    images = await asDataUrls(fl.map((f) => f.url));
    labels = fl.map((f) => (/-final\./i.test(f.name) ? "the flyer (final file)" : "the SAME flyer laid out for the tall 9:16 phone screen (WhatsApp status). Compare it word for word with the flyer: the business name, every word, the phone numbers and the social handles must be exactly the same (same spelling, spacing and capitals). Any difference is a must-fix item that names both versions.")).slice(0, images.length);
  } else {
    const { readStoredFile } = await import("./platform.mjs");
    const main = files.filter((f) => !/-status\.mp4$/i.test(f.name)).slice(-1), st = files.filter((f) => /-status\.mp4$/i.test(f.name)).slice(-1);
    if (!main.length) add("no_video", area, "must", "The moving flyer isn't made yet", [], "Animate their choice, then 🎬 Make the video.", place);
    if (!st.length && !/^invitation$/i.test(which || "")) add("no_status_video", area, "must", "The status video (9:16) isn't made yet", [], "It is recorded by itself right after the moving flyer: keep the screen open until it's done.", place);
    // The checked flyer is the reference; each video is judged by how it ends (the whole design on screen), so the
    // score doesn't swing with half-arrived parts in the middle of the movement (that is the movement check's job).
    const ref = newestFinals(r).filter((f) => /-final\.(png|jpe?g|webp)$/i.test(f.name || "") || (which && f.part === which && /^(e-invite|post-1)$/.test(f.pkg || ""))).slice(-1);
    if (ref.length) { const [u] = await asDataUrls([ref[0].url]); if (u) { images.push(u); labels.push("REFERENCE: the checked flyer the videos are made from (don't review this one; compare the videos with it)"); } }
    for (const [f, name] of [[main[0], "the moving flyer"], [st[0], "the status video (the same flyer re-laid for the tall 9:16 phone screen)"]]) {
      if (!f) continue;
      try {
        const raw = await readStoredFile(f.url); if (!raw) continue;
        const fr = await videoFrames(Buffer.isBuffer(raw) ? raw : Buffer.from(raw.data || raw));
        if (fr[1]) { images.push("data:image/jpeg;base64," + fr[1].toString("base64")); labels.push(`${name}: its last frame, how it ends. Everything must be fully on screen and readable, nothing cut off, every word, number and handle exactly as on the REFERENCE flyer, social icons shown before the handles`); }
      } catch { /* checked below */ }
    }
    if ((main.length || st.length) && !images.length) add("unreadable", area, "should", "The videos couldn't be opened for checking", files.map((f) => f.name), "Make the videos again, then check again.", place);
  }
  if (images.length) { checked.push(`${area.toLowerCase()} (${images.length} picture${images.length === 1 ? "" : "s"})`); addReview(await review(r, "design", { images, labels, strict: true }, budgetMs)); }
  const must = findings.filter((f) => f.sev === "must").length, should = findings.filter((f) => f.sev === "should").length;
  const score = Math.max(0, 100 - findings.reduce((n, f) => n + (W[f.sev] || 0), 0));
  const newest = files.reduce((m, f) => (f.at && f.at > m ? f.at : m), "");
  return { v: CHECK_V, at: new Date().toISOString(), kind: "work", part, files_at: newest, plan: { design: true }, ticks: {}, score, summary,
    verdict: must ? "Not ready: fix the must-fix items first" : should ? "Good: the should-fix items would make it better" : "Ready",
    ready: !must, counts: { must, should, tip: findings.length - must - should, pass: passes.length }, findings, passes, pages: checked, live: "", ai: true };
}

async function asDataUrls(urls) {
  const { readStoredFile } = await import("./platform.mjs");
  const { makeCopies } = await import("./menuphotos.mjs");
  const out = [];
  for (const u of urls) {
    try {
      const raw = await readStoredFile(u); if (!raw) continue;
      const buf = Buffer.isBuffer(raw) ? raw : Buffer.from(raw.data || raw);
      const c = await makeCopies(buf).catch(() => null);
      const b = c ? c.large.buf : buf, type = c ? "image/webp" : /\.png$/i.test(u) ? "image/png" : "image/jpeg";
      if (b.length < 6 * 1024 * 1024) out.push(`data:${type};base64,${b.toString("base64")}`);
    } catch { /* skip */ }
  }
  return out;
}
