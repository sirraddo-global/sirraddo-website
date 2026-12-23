// ✨ Check and improve my answers (order forms, the website brief): better wording for what the customer typed,
// like a professional would write it. Every fact, price, name, date and number is kept; nothing is invented.
// Suggestions only: the customer taps "Use this" or keeps theirs.
import { pickProvider, friendlyAiError } from "./providers.mjs";

const clip = (v, n) => String(v ?? "").replace(/\r/g, "").trim().slice(0, n);
const SYSTEM = `You review a Nigerian small-business customer's answers on an order form and suggest better wording, like a professional designer or website builder would.
Keep every fact exactly: names, prices, dates, times, phone numbers, addresses, handles, numbers. Never add facts, prices, years, awards or claims they didn't give. Plain, warm, professional Nigerian English; never name other companies.
Suggest a change only where it is clearly better (clearer, fixes spelling, capitals or grammar, reads more professionally, better order for a design). Leave out answers that are already good, short facts (a name, a phone number) and anything you'd only reword for the sake of it.
Reply with JSON only: {"suggest":{"<key>":"better text"},"tips":["up to 3 short tips for facts only they can add, e.g. 'Add the date and venue of the event'"]}`;

/** fields: [{key, label, value, max}] → { ok, suggest:{key:text}, tips:[] } */
export async function improveAnswers(fields, ctx = {}, budgetMs = 20000) {
  const list = (Array.isArray(fields) ? fields : []).slice(0, 20).map((f) => ({ key: clip(f && f.key, 60), label: clip(f && f.label, 80), value: clip(f && f.value, 1500), max: Math.max(20, Math.min(2000, Number(f && f.max) || 1500)) }))
    .filter((f) => /^[\w.-]{1,60}$/.test(f.key) && f.value.length >= 3);
  if (!list.length) return { ok: false, error: "Fill in some answers first, then we can check them." };
  const provider = pickProvider();
  if (!provider) return { ok: false, error: "The assistant isn't available right now. Your answers can still be sent as they are." };
  const text = `Service: ${clip(ctx.service, 60)}\nBusiness: ${clip(ctx.business, 80)}\n\n` + list.map((f) => `[${f.key}] ${f.label} (max ${f.max} characters):\n${f.value}`).join("\n\n");
  const model = provider.name === "anthropic" ? process.env.ANTHROPIC_DESIGN_MODEL || "claude-haiku-5-5" : undefined;
  try {
    const out = await provider.call(provider.start([{ role: "user", content: text }]), SYSTEM, [], budgetMs, { maxTokens: 2500, attemptMs: budgetMs - 1500, model });
    const t = String(out.text || ""); const j = JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1));
    const same = (a, b) => String(a || "").trim().toLowerCase().replace(/\s+/g, " ") === String(b || "").trim().toLowerCase().replace(/\s+/g, " ");
    const suggest = {};
    for (const f of list) { const v = clip(j.suggest && j.suggest[f.key], f.max); if (v && !same(v, f.value)) suggest[f.key] = v; }
    const tips = (Array.isArray(j.tips) ? j.tips : []).slice(0, 3).map((x) => clip(x, 160)).filter(Boolean);
    return { ok: true, suggest, tips };
  } catch (err) {
    console.error("improve answers failed", err.code, err.message);
    return { ok: false, error: err instanceof SyntaxError ? "The assistant got muddled. Your answers can still be sent as they are." : friendlyAiError(err) };
  }
}
