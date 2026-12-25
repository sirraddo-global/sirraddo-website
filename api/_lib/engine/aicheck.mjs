// 🤖 Check with AI (Phase 15e): a second pair of eyes on a design in the editor. The AI looks at the picture of the
// design, the order's words and the rule-based checklist, and lists problems with a FIX PROMPT for each: a short
// instruction our design chat can carry out ("Make the phone number bigger and bold"). It never changes the design.
// No AI set up, the daily limit used, or the AI failing → the same list is made from the rule-based checks instead.
import { pickProvider, friendlyAiError } from "../providers.mjs";
import { getMeta, setMeta } from "../store.mjs";
import { engineSettings } from "./looks.mjs";

const clip = (v, n) => String(v ?? "").replace(/\r/g, "").trim().slice(0, n);
const dayKey = () => `aicheck:${new Date().toISOString().slice(0, 10)}`;
export async function aiCheckUsage() { const s = await engineSettings(); const k = dayKey(); return { used: Number((await getMeta([k]))[k] || 0), limit: s.aiCheckDaily }; }

export const PREMIUM_PROMPT = "Make this design look more premium: more space around everything, at most 2 or 3 colours taken from the ones already used, one elegant headline style, line everything up neatly, thinner lines and small refined accents, no crowding. Keep every word, price, date and phone number exactly as it is.";

const SYSTEM = `DESIGN CHECK. You are SIRRADDO's senior designer in Nigeria checking a design before it goes to a paying customer.
You get: the order's words (the facts), a rule-based checklist already measured on the design, and a picture of the design.
List real problems only, most important first. For each one give:
- "level": "fix" (must fix: a wrong or missing phone, price, name, date or address; a spelling mistake; unreadable or cut-off words; placeholder text; something clearly broken), "check" (look again or ask the customer) or "tip" (would make it look better).
- "where": which part (e.g. "Headline", "Phone number", "Price badge").
- "problem": what is wrong, quoting the exact words.
- "prompt": ONE short instruction for our design chat, which can change words, sizes, colours, fonts, positions and layers of the parts (e.g. "Make the phone number bigger and bold, and move it above the address"). Never ask it to change a price, phone number, date or name unless that exact fact is wrong in the design compared with the order.
Also give "score" (1–10, how ready it is to send) and "summary" (one sentence).
Do not invent problems or repeat the checklist word for word; if it's good, say so. Nigerian English and British spelling are correct.
Reply with ONLY JSON: {"score":8,"summary":"","issues":[{"level":"fix|check|tip","where":"","problem":"","prompt":""}],"good":["up to 3 short things done well"]}`;

/** The rule-based list (also the fallback): every failing check, with its fix as the chat prompt. */
export function ruleIssues(rules) {
  const out = [];
  for (const it of rules?.items || []) {
    if (it.status !== "fail") continue;
    for (const p of it.problems || []) out.push({ level: it.severity === "must" ? "fix" : "tip", where: it.label, problem: clip(p.detail, 300), prompt: clip(p.fix, 400), i: p.i ?? null, source: "rules" });
  }
  return out;
}
function scoreFrom(rules) { return Math.max(1, Math.min(10, 10 - 3 * (rules?.mustFails || 0) - (rules?.shouldFails || 0))); }

export async function aiCheck({ thumb, rules, brief, r }, budgetMs = 40000) {
  const fallback = (why) => {
    const issues = ruleIssues(rules);
    return { ok: true, source: "rules", note: why, score: scoreFrom(rules), summary: issues.length ? `${issues.length} thing(s) from the checklist to fix.` : "The checklist found nothing to fix.", issues, good: [], usage: null };
  };
  const provider = pickProvider();
  if (!provider) return fallback("No AI is set up (Admin → Settings → Keys & connections), so this list comes from the checklist.");
  const use = await aiCheckUsage();
  if (use.used >= use.limit) return fallback(`Today's AI check limit (${use.limit}) is used up, so this list comes from the checklist. It resets tomorrow (Settings → Design engine).`);
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(thumb || ""));
  if (!m || m[2].length > 2_800_000) return fallback("No picture of the design was sent, so this list comes from the checklist.");
  const facts = [brief?.business ? `Business: ${clip(brief.business, 120)}` : "", r ? `Order: ${clip(r.interest, 60)} for ${clip(r.name, 80)}` : "", `Words the customer gave:\n${clip(brief?.words, 3000) || "(none given)"}`].filter(Boolean).join("\n");
  const list = (rules?.items || []).map((x) => `- ${x.label}: ${x.status}${x.status === "fail" ? ` (${x.severity}) ${x.problems.map((p) => p.detail).join("; ")}` : ""}`).join("\n");
  const prompt = `DESIGN CHECK\n${facts}\n\nCHECKLIST (measured)\n${list}\n\nThe design is the attached picture. Check it now.`;
  try {
    const out = await provider.call(provider.start([{ role: "user", content: prompt, images: [{ mime: m[1], data: m[2] }] }]), SYSTEM, [], budgetMs, { maxTokens: 2500, attemptMs: budgetMs - 1500 });
    await setMeta(dayKey(), String(use.used + 1));
    const t = String(out.text || ""); let j;
    try { j = JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)); } catch { return fallback("The AI's answer couldn't be read, so this list comes from the checklist."); }
    const order = { fix: 0, check: 1, tip: 2 };
    const ai = (Array.isArray(j.issues) ? j.issues : []).slice(0, 20).map((x) => ({ level: order[x?.level] != null ? x.level : "check", where: clip(x?.where, 80), problem: clip(x?.problem, 300), prompt: clip(x?.prompt || x?.fix, 400), source: "ai" })).filter((x) => x.problem && x.prompt);
    // Must-fix items the checklist measured always stay in the list (the AI may not see small print).
    const must = ruleIssues(rules).filter((x) => x.level === "fix" && !ai.some((y) => y.where.toLowerCase() === x.where.toLowerCase()));
    const issues = [...must, ...ai].sort((a, b) => order[a.level] - order[b.level]);
    const score = Math.max(1, Math.min(10, Math.round(Number(j.score) || scoreFrom(rules))));
    return { ok: true, source: "ai", score: must.length ? Math.min(score, 6) : score, summary: clip(j.summary, 240), issues, good: (Array.isArray(j.good) ? j.good : []).slice(0, 3).map((g) => clip(g, 160)).filter(Boolean), usage: { used: use.used + 1, limit: use.limit } };
  } catch (e) {
    console.error("ai check failed", e.message);
    return fallback(`The AI couldn't check it (${friendlyAiError(e)}), so this list comes from the checklist.`);
  }
}

// ---------- 🤖 AI comparison for ⭐ Recommended ----------
// The best-scoring designs of a set (up to 10, as small pictures) go to the AI once; it picks the best 3 for this
// customer, with a short reason each. No AI, the daily limit used, or a failure → the score's picks stay.
const cmpKey = () => `aicompare:${new Date().toISOString().slice(0, 10)}`;
export async function aiCompareUsage() { const s = await engineSettings(); const k = cmpKey(); return { used: Number((await getMeta([k]))[k] || 0), limit: s.aiCompareDaily, on: Boolean(s.aiCompare) }; }
const CMP_SYSTEM = `DESIGN COMPARE + SET CHECK. You are SIRRADDO's senior designer in Nigeria. You get a customer's brief, what the work is for, and a set of finished design options (numbered pictures).
1. Score EVERY option 0–100 the way a professional would before showing it to a paying customer: does it suit the purpose and the business (layout, fullness, photo, colours), is every word readable, nothing cut off or crowded, a clear order (headline, details, contact). 90+ = you'd send it as it is.
2. Pick the best 3 for THIS customer, best first (prefer variety, not three that look alike).
3. Judge the SET: "standard" true if at least one option is 90+. If not, describe in one or two plain sentences the design that WOULD fit best for this work (layout, how full, photo, colours, mood), and set the levers for making more like it.
Reply with ONLY JSON: {"scores":[{"n":1,"score":84,"note":"short"}],"best":[{"n":1,"why":"one short reason"}],"standard":false,"more":{"describe":"","fill":false,"airy":false,"photo":false,"decor":false,"colours":{"main":"#hex","accent":"#hex","pop":"#hex"} or null}}`;
export async function aiCompare({ images = [], brief = {}, category = "" }, budgetMs = 40000) {
  const use = await aiCompareUsage();
  if (!use.on) return { ok: false, reason: "off" };
  if (use.used >= use.limit) return { ok: false, reason: "limit", usage: use };
  const provider = pickProvider();
  if (!provider) return { ok: false, reason: "no-ai" };
  const pics = (Array.isArray(images) ? images : []).slice(0, 10).map((u) => /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(u || ""))).map((m) => (m && m[2].length < 600_000 ? { mime: m[1], data: m[2] } : null));
  if (pics.filter(Boolean).length < 2 || pics.some((x) => !x)) return { ok: false, reason: "pictures" };
  const PU = await import("./purpose.mjs");
  const purpose = PU.purposeOf(brief), best = PU.bestFit(brief, purpose, category);
  const prompt = `DESIGN COMPARE\nBusiness: ${clip(brief.business, 120) || "(not given)"}\nWhat they do: ${clip(brief.what, 200) || "(not given)"}\nKind of work: ${clip(category, 40) || "flyer"} · made for: ${PU.PURPOSES[purpose].label}\nWhat fits best for this kind of work: ${best}\nTheir words:\n${clip(brief.words, 2000) || "(none)"}\n\nThere are ${pics.length} options, numbered 1 to ${pics.length} in the order of the pictures. Score each, pick the best 3 and judge the set.`;
  try {
    const out = await provider.call(provider.start([{ role: "user", content: prompt, images: pics }]), CMP_SYSTEM, [], budgetMs, { maxTokens: 1500, attemptMs: budgetMs - 1500 });
    await setMeta(cmpKey(), String(use.used + 1));
    const t = String(out.text || ""); let j;
    try { j = JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)); } catch { return { ok: false, reason: "answer" }; }
    const seen = new Set();
    const best = (Array.isArray(j.best) ? j.best : []).map((x) => ({ n: Math.round(Number(x?.n)), why: clip(x?.why, 160) })).filter((x) => x.n >= 1 && x.n <= pics.length && !seen.has(x.n) && seen.add(x.n)).slice(0, 3);
    if (!best.length) return { ok: false, reason: "answer" };
    const sn = new Set();
    const scores = (Array.isArray(j.scores) ? j.scores : []).map((x) => ({ n: Math.round(Number(x?.n)), score: Math.max(0, Math.min(100, Math.round(Number(x?.score)))), note: clip(x?.note, 120) })).filter((x) => x.n >= 1 && x.n <= pics.length && Number.isFinite(x.score) && !sn.has(x.n) && sn.add(x.n));
    const top = scores.length ? Math.max(...scores.map((x) => x.score)) : null;
    const m = j.more && typeof j.more === "object" ? j.more : {}, HEX = /^#[0-9a-f]{6}$/i, c = m.colours && typeof m.colours === "object" && HEX.test(m.colours.main || "") && HEX.test(m.colours.accent || "") ? { main: m.colours.main, accent: m.colours.accent, ...(HEX.test(m.colours.pop || "") ? { pop: m.colours.pop } : {}) } : null;
    const fitC = c && PU.colourFit({ dark: c.main, accent: c.accent, pop: c.pop }, brief).fit ? c : (c ? PU.colourAdvice(brief).palette : null); // never suggest colours that don't suit
    const standard = top != null ? top >= 90 : j.standard === true;
    const more = { describe: clip(m.describe, 400) || best, fill: m.fill === true, airy: m.airy === true && m.fill !== true, photo: m.photo === true, decor: m.decor === true, colours: fitC };
    return { ok: true, best, scores, top, standard, more, purpose: { key: purpose, label: PU.PURPOSES[purpose].label, best }, usage: { used: use.used + 1, limit: use.limit } };
  } catch (e) { console.error("ai compare failed", e.message); return { ok: false, reason: "failed" }; }
}
