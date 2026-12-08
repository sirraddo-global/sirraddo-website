// 🤖 AI helper for orders: paste a long, messy customer message and get (1) a clear brief and (2) a reply draft
// for you to check. It NEVER sends anything to a customer: you copy the draft or tap WhatsApp yourself.
// A daily limit (AI_HELPER_DAILY_LIMIT, default 60) with a counter.
import { getMeta, setMeta } from "./store.mjs";
import { pickProvider, friendlyAiError, ensureAiBackup } from "./providers.mjs";

const clip = (v, n) => String(v ?? "").replace(/\r/g, "").trim().slice(0, n);
export const HELPER_DAILY = () => Number(process.env.AI_HELPER_DAILY_LIMIT || 60);
const dayKey = () => `ai_helper:${new Date(Date.now() + 3600000).toISOString().slice(0, 10)}`;
export async function helperUsage() { const k = dayKey(); return { used: Number((await getMeta([k]))[k] || 0), limit: HELPER_DAILY() }; }

const RULES = `You help the owner of SIRRADDO GLOBAL LIMITED (designs, CVs, websites; Ibadan, Nigeria) handle a customer's message.
Reply with ONLY JSON:
{"brief":{"summary":"one sentence: what they want","service":"","business":"","words":"the exact words to put on the design, cleaned up (keep their spelling of names, prices, phone numbers)","colours":"","size":"","deadline":"","other":["anything else they asked for"]},
 "missing":["what we still need from them, short"],
 "questions":["short questions to ask them, only if something important is unclear"],
 "reply":"a short, warm WhatsApp reply in plain English from SIRRADDO: confirm what they want, ask for what's missing (one tidy list), say what happens next. No promises about price or dates that aren't given. Sign as SIRRADDO."}
Rules: never invent facts (prices, dates, phone numbers, names). Leave a field empty if they didn't say it. Keep the reply under 120 words.`;

export async function tidyMessage({ message, order }, budgetMs = 40000) {
  const text = clip(message, 6000);
  if (text.length < 5) throw Object.assign(new Error("Paste the customer's message first."), { status: 400 });
  const u = await helperUsage();
  if (u.used >= u.limit) throw Object.assign(new Error(`Today's AI helper limit (${u.limit}) is used up. It resets tomorrow (AI_HELPER_DAILY_LIMIT).`), { status: 429 });
  await ensureAiBackup();
  const provider = pickProvider();
  if (!provider) throw Object.assign(new Error("No AI is set up yet (Admin → Settings → Keys & connections)."), { status: 400 });
  await setMeta(dayKey(), String(u.used + 1));
  const ctx = order ? `THEIR ORDER: ${clip(order.interest, 60)} for ${clip(order.name, 80)}${order.business ? " (" + clip(order.business, 80) + ")" : ""}. What they sent with the order:\n${clip(order.details, 1500)}\n\n` : "";
  let out;
  try { out = await provider.call(provider.start([{ role: "user", content: `${ctx}THE CUSTOMER'S MESSAGE:\n${text}` }]), RULES, [], budgetMs, { maxTokens: 2000, attemptMs: budgetMs - 1500 }); }
  catch (e) { throw Object.assign(new Error(friendlyAiError(e)), { status: 400 }); }
  const t = String(out.text || "");
  let j; try { j = JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)); } catch { throw Object.assign(new Error("The AI didn't return a usable brief. Try again."), { status: 400 }); }
  const b = j.brief && typeof j.brief === "object" ? j.brief : {};
  const list = (x, n) => (Array.isArray(x) ? x : []).map((v) => clip(v, 200)).filter(Boolean).slice(0, n);
  return {
    brief: { summary: clip(b.summary, 300), service: clip(b.service, 80), business: clip(b.business, 120), words: clip(b.words, 2000), colours: clip(b.colours, 120), size: clip(b.size, 80), deadline: clip(b.deadline, 80), other: list(b.other, 8) },
    missing: list(j.missing, 8), questions: list(j.questions, 6), reply: clip(j.reply, 1500), usage: { used: u.used + 1, limit: u.limit },
  };
}
