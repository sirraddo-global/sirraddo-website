// 🧭 Logo advice: what the business is, and which kinds of logo would suit it, before the logos are made.
// It never stops the logos being made: every kind is still made, the recommended kinds come first, and the best of each
// kind goes to the customer to choose from. The AI is used when it's set up; otherwise rules give the same shape.
import { pickProvider } from "../providers.mjs";
import { initialsOf, MARKS, APPROACHES, naijaPalette } from "./logos.mjs";

const clip = (s, n) => String(s == null ? "" : s).replace(/\s+/g, " ").trim().slice(0, n);
const KINDS = Object.keys(APPROACHES);

/** Rules only: the kind of business from its words, the symbol that suits it, and the order of logo kinds. */
export function rulesPlan({ business = "", what = "", words = "" } = {}) {
  const t = [business, what, words].join(" ").toLowerCase();
  const ini = initialsOf(business);
  const words0 = String(business || "").trim().split(/\s+/).filter(Boolean);
  const sym = Object.entries(MARKS).filter(([, m]) => m.tags.some((g) => t.includes(g))).map(([k, m]) => ({ key: k, name: m.name }));
  const fashion = /fashion|boutique|beauty|hair|makeup|nails|perfume|jewel|bridal|cake|events|luxury|lounge/.test(t);
  const formal = /school|academy|church|ministry|law|insurance|security|hospital|clinic|consult/.test(t);
  const prefer = [];
  if (fashion) prefer.push("naija", "letters", "word");
  else if (formal) prefer.push("emblem", "letters", "symbol");
  else if (sym.length) prefer.push("symbol", "letters", "naija");
  else prefer.push("letters", "naija", "symbol");
  if (words0.length === 1 && business.length <= 10 && !prefer.includes("word")) prefer.splice(1, 0, "word");
  const why = {
    letters: ini.length >= 2 ? `"${ini}" from ${business} makes a short, memorable mark that still reads when small.` : `The first letter of ${business} makes a simple mark that reads when small.`,
    symbol: sym.length ? `A ${sym[0].name.toLowerCase()} says what the business does at a glance.` : "A simple symbol of what they do helps people remember it.",
    emblem: "A badge looks established and trustworthy, good for schools, churches and services.",
    word: `${business} is short enough to be the logo on its own, in a strong style.`,
    naija: `Nigerian customers like bold, rich and fashionable: deep ${naijaPalette(t).name} with elegant capitals.`,
  };
  return { source: "rules", type: fashion ? "fashion, beauty or lifestyle" : formal ? "formal service" : sym.length ? "trade with a clear symbol" : "general business",
    deals: clip(what || words, 140), initials: ini, best: prefer[0], recommend: [...new Set(prefer.concat(KINDS))].map((k) => ({ approach: k, name: APPROACHES[k].name, why: why[k] })),
    naija: why.naija, avoid: [] };
}

/** With the AI (falls back to rules): the same shape, written for this business. */
export async function planLogo(brief = {}, budgetMs = 20000) {
  const base = rulesPlan(brief);
  const provider = pickProvider();
  if (!provider) return base;
  const system = `You are a senior brand designer in Nigeria advising on a logo before it is designed. Read the business name and what it does.
Answer in JSON only: {"type":"the kind of business in a few words","deals":"what it sells or does, one short line","best":"letters|symbol|emblem|word|naija","recommend":[{"approach":"letters|symbol|emblem|word|naija","why":"one short sentence for THIS business"}],"naija":"one sentence: how a fashionable Nigerian version should look for this business (colours, letters, feel)","avoid":["up to 3 short things to avoid for this business"]}
The approaches: letters = a mark made from the letters of the name (initials, monogram); symbol = a simple picture of what they do; emblem = a badge or crest; word = the name alone, styled; naija = the bold, rich, fashionable Nigerian style (deep colours with gold, crowns, crests, elegant capitals or script).
Put all five in "recommend", best first. Plain English, no jargon, never name other brands.`;
  try {
    const out = await provider.call(provider.start([{ role: "user", content: `Business name: ${clip(brief.business, 80)}\nWhat they do: ${clip(brief.what, 300)}\nTheir words:\n${clip(brief.words, 900)}` }]), system, [], budgetMs, { maxTokens: 700, attemptMs: budgetMs - 1500 });
    const t = String(out.text || ""), j = JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1));
    const rec = (Array.isArray(j.recommend) ? j.recommend : []).filter((x) => KINDS.includes(x?.approach)).map((x) => ({ approach: x.approach, name: APPROACHES[x.approach].name, why: clip(x.why, 200) }));
    const seen = new Set(rec.map((x) => x.approach));
    for (const x of base.recommend) if (!seen.has(x.approach)) rec.push(x);
    return { source: "ai", type: clip(j.type, 60) || base.type, deals: clip(j.deals, 140) || base.deals, initials: base.initials, best: KINDS.includes(j.best) ? j.best : rec[0].approach,
      recommend: rec.slice(0, 5), naija: clip(j.naija, 220) || base.naija, avoid: (Array.isArray(j.avoid) ? j.avoid : []).map((x) => clip(x, 100)).filter(Boolean).slice(0, 3) };
  } catch { return base; }
}
