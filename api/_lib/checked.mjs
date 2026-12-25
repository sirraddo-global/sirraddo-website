// ✅ Checked designs: every design that had a 🔍 AI check (or came out of ✨ Fix everything) is kept with its score,
// per order, on the server, so staff can come back on any phone, compare, shortlist and send. Newest check of a design
// replaces the older one. Kept small: 24 per order, the design itself plus a small picture.
import { getMeta, setMeta, q } from "./store.mjs";

const MAX = 24;
const keyOf = (id) => `dchecked:${Number(id)}`;
const clip = (v, n) => String(v ?? "").replace(/[\r\n]+/g, " ").trim().slice(0, n);
const num = (v, lo, hi) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : null; };

export async function listChecked(id) {
  const k = keyOf(id);
  try { const v = JSON.parse((await getMeta([k]))[k] || "[]"); return Array.isArray(v) ? v : []; } catch { return []; }
}

function clean(x) {
  if (!x || typeof x !== "object") throw Object.assign(new Error("Nothing to keep."), { status: 400 });
  const key = clip(x.key, 160).replace(/[^\w.|:-]/g, "");
  if (!key) throw Object.assign(new Error("That design has no id."), { status: 400 });
  const thumb = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(String(x.thumb || "")) && String(x.thumb).length < 160000 ? String(x.thumb) : "";
  if (!thumb) throw Object.assign(new Error("The design's picture is missing or too big."), { status: 400 });
  const data = x.data && typeof x.data === "object" ? x.data : null, back = x.back && typeof x.back === "object" ? x.back : null;
  if (!data || JSON.stringify(data).length > 400000 || (back && JSON.stringify(back).length > 300000)) throw Object.assign(new Error("That design is too big to keep."), { status: 400 });
  const b = x.brand && typeof x.brand === "object" ? x.brand : {};
  return {
    key, name: clip(x.name, 80), look: clip(x.look, 80), size: clip(x.size, 20), category: clip(x.category, 20),
    score: num(x.score, 0, 100), verdict: x.verdict === "ready" ? "ready" : "fix first", summary: clip(x.summary, 240), fixes: num(x.fixes, 0, 99) || 0,
    fixed: x.fixed === true, before: x.fixed === true ? num(x.before, 0, 100) : null,
    brand: { lookKey: clip(b.lookKey, 60), palette: clip(b.palette, 12), fonts: num(b.fonts, 0, 50) || 0 },
    pal: x.pal && typeof x.pal === "object" ? Object.fromEntries(["dark", "accent", "light", "pop"].filter((k) => /^#[0-9a-f]{6}$/i.test(x.pal[k] || "")).map((k) => [k, x.pal[k]])) : null,
    width: num(x.width, 50, 10000), height: num(x.height, 50, 10000), thumb, data, back, at: new Date().toISOString(),
    // What the check said: what to fix, the steps to 100, the colours verdict and the corrected words.
    issues: (Array.isArray(x.issues) ? x.issues : []).slice(0, 12).map((i) => ({ level: ["fix", "check", "tip"].includes(i && i.level) ? i.level : "check", where: clip(i && i.where, 80), problem: clip(i && i.problem, 300), fix: clip(i && i.fix, 300), action: clip(i && i.action, 12) })).filter((i) => i.problem),
    directions: (Array.isArray(x.directions) ? x.directions : []).slice(0, 5).map((d) => clip(d, 200)).filter(Boolean),
    colours: x.colours && typeof x.colours === "object" ? { fit: x.colours.fit !== false, why: clip(x.colours.why, 200), suggest: x.colours.suggest && /^#[0-9a-f]{6}$/i.test(x.colours.suggest.main || "") ? { main: clip(x.colours.suggest.main, 7), accent: clip(x.colours.suggest.accent, 7), pop: clip(x.colours.suggest.pop, 7), name: clip(x.colours.suggest.name, 40) } : null } : null,
    corrected: x.corrected && typeof x.corrected === "object" ? { business: clip(x.corrected.business, 80), words: String(x.corrected.words || "").slice(0, 900) } : null,
    actions: (Array.isArray(x.actions) ? x.actions : []).slice(0, 10).map((a) => clip(a, 12)),
    purpose: x.purpose && typeof x.purpose === "object" ? { key: clip(x.purpose.key, 12), label: clip(x.purpose.label, 40), density: clip(x.purpose.density, 10), missing: (Array.isArray(x.purpose.missing) ? x.purpose.missing : []).slice(0, 6).map((m) => ({ key: clip(m && m.key, 12), label: clip(m && m.label, 60) })) } : null,
  };
}

export async function saveChecked(id, item) {
  const it = clean(item);
  const list = (await listChecked(id)).filter((x) => x.key !== it.key);
  list.unshift(it);
  // Keep the best: if there are too many, the lowest scores (oldest first among equals) go.
  while (list.length > MAX) { let worst = list.length - 1; for (let i = list.length - 1; i >= 0; i--) if ((list[i].score ?? 0) < (list[worst].score ?? 0)) worst = i; list.splice(worst, 1); }
  await setMeta(keyOf(id), JSON.stringify(list));
  return list;
}

export async function removeChecked(id, key) {
  const list = (await listChecked(id)).filter((x) => x.key !== String(key || ""));
  await setMeta(keyOf(id), JSON.stringify(list));
  return list;
}

// 📊 What the checks keep saying, across every order: the problems that come up again and again are the ones to fix
// in the design engine itself, once for all designs (rather than design by design).
const ACTION_LABEL = { words: "Words", fill: "Empty space", airy: "Too crowded", photo: "Photo", headline: "Headline / hierarchy", contrast: "Readability / contrast", colours: "Colours", layout: "Layout", decor: "Decoration", fonts: "Fonts" };
export async function checksReport() {
  const rows = await q(`SELECT key, value FROM settings WHERE key LIKE '\\_dchecked:%'`, []).catch(() => []);
  const items = [];
  for (const r of rows) { try { for (const x of JSON.parse(r.value || "[]")) items.push(x); } catch { /* skip */ } }
  const withDetail = items.filter((x) => Array.isArray(x.issues));
  const by = new Map(), dirs = new Map();
  for (const x of withDetail) {
    const seen = new Set();
    for (const i of x.issues) {
      if (i.level === "check") continue; // a question for the customer, not a design fault
      const a = i.action || "words", g = by.get(a) || { action: a, label: ACTION_LABEL[a] || a, designs: 0, fixes: 0, tips: 0, examples: new Map() };
      if (!seen.has(a)) { g.designs++; seen.add(a); }
      g[i.level === "fix" ? "fixes" : "tips"]++;
      const k = String(i.problem || "").toLowerCase().replace(/['"‘’“”]/g, "").replace(/\s+/g, " ").slice(0, 70);
      const e = g.examples.get(k) || { problem: i.problem, fix: i.fix, n: 0 }; e.n++; g.examples.set(k, e);
      by.set(a, g);
    }
    for (const d of x.directions || []) { const k = String(d).toLowerCase().slice(0, 70); const e = dirs.get(k) || { text: d, n: 0 }; e.n++; dirs.set(k, e); }
  }
  const scores = items.map((x) => x.score).filter((n) => n != null);
  return {
    designs: items.length, withDetail: withDetail.length, orders: rows.length,
    average: scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null,
    perfect: scores.filter((n) => n >= 100).length,
    problems: [...by.values()].sort((a, b) => b.designs - a.designs).map((g) => ({ action: g.action, label: g.label, designs: g.designs, fixes: g.fixes, tips: g.tips, share: withDetail.length ? Math.round((g.designs / withDetail.length) * 100) : 0, examples: [...g.examples.values()].sort((a, b) => b.n - a.n).slice(0, 4) })),
    directions: [...dirs.values()].sort((a, b) => b.n - a.n).slice(0, 10),
  };
}