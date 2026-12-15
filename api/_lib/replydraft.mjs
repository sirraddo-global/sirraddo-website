// ✍️ "Draft reply" on a lead in admin: a short, friendly Nigerian-English reply from the lead's details and the site's
// own price list, FAQ and refunds policy. It is only a draft: nothing is sent. Prices not in the site's data are
// taken out (same check as the website chat), and anything about money, refunds, deadlines, custom prices or a
// complaint is flagged "Check before sending".
import { pickProvider, friendlyAiError, ensureAiBackup } from "./providers.mjs";
import { allowedFrom, guardReply } from "./chatguard.mjs";

const CHECK = [
  [/₦|\bhow much|\bprice|\bcost|\bpay(ment)?\b|\bdeposit|\bbalance|\binvoice/i, "money"],
  [/\brefund|\bmoney back|\bcancel/i, "refunds"],
  [/\b(today|tomorrow|by (monday|tuesday|wednesday|thursday|friday|saturday|sunday)|within \d+|\d+\s*(working )?days?|deadline|deliver(ed)? by)\b/i, "deadline"],
  [/\b(custom|special) (price|quote)|\bdiscount|\bquote\b/i, "custom price"],
  [/\b(angry|scam|fraud|disappointed|complain|useless|bad service|refund my|nonsense|not happy|wicked)\b/i, "complaint"],
];
export function checkFlags(...texts) {
  const t = texts.join(" \n ");
  return [...new Set(CHECK.filter(([re]) => re.test(t)).map(([, k]) => k))];
}

async function siteFacts() {
  const { SYSTEM_PROMPT } = await import("./knowledge.mjs");
  let side = "";
  try {
    const g = await import("./graphics.mjs"); const { getSettings } = await import("./store.mjs"); const C = await import("./catalog.mjs");
    const on = new Set(g.visibleKeys(await getSettings())); const cat = await C.getCatalog();
    side = g.QUICK_SERVICES.filter((x) => on.has(x.key)).map((x) => `- ${x.interest}: ₦${C.priceOf(x, cat).toLocaleString("en-NG")}${x.recurring ? `, then ₦${x.recurring.amount.toLocaleString("en-NG")} ${x.recurring.period === "monthly" ? "a month" : "a year"}` : ""}`).join("\n");
  } catch { /* the facts alone */ }
  const faq = await (await import("./support.mjs")).faqText().catch(() => "");
  return `${SYSTEM_PROMPT}\n\nSIDE SERVICES AVAILABLE NOW:\n${side || "(none)"}\n\nFAQ:\n${faq}`;
}

export async function draftReply(r, budgetMs = 25000) {
  await ensureAiBackup();
  const provider = pickProvider();
  if (!provider) throw new Error("No AI key is set (Admin → Settings → Keys & connections).");
  const facts = await siteFacts();
  const chat = Array.isArray(r.transcript) ? r.transcript.slice(-8).map((m) => `${m.role === "user" ? "Customer" : "Our chat"}: ${String(m.content || "").slice(0, 400)}`).join("\n") : "";
  const prompt = `REPLY DRAFT for a lead of SIRRADDO GLOBAL LIMITED. Write the WhatsApp reply Ridwan will check and send himself.
Customer: ${r.name}${r.business ? ` (${r.business})` : ""} · interested in: ${r.interest} · status: ${r.status}
What they sent us:
${String(r.details || "").slice(0, 1500)}
${chat ? `Their website chat:\n${chat}\n` : ""}${r.notes ? `Our notes: ${String(r.notes).slice(0, 400)}\n` : ""}
Rules: friendly Nigerian English, warm and short (3–6 lines), greet them by first name, answer what they asked, end with one clear next step or question. Use ONLY prices, packages, refund rules and timings written in OUR FACTS below; never invent a price, discount, refund or deadline: if unsure, write that we'll confirm. Never offer printing (we design only). No markdown, no asterisks, at most one emoji.
Reply with the message text only.

OUR FACTS:
${facts}`;
  let out;
  try { out = await provider.call(provider.start([{ role: "user", content: prompt }]), "You draft short, accurate WhatsApp replies for a small Nigerian web and design company. Plain text only.", [], budgetMs, { maxTokens: 500, attemptMs: Math.max(8000, budgetMs - 1500) }); }
  catch (e) { throw new Error(friendlyAiError(e)); }
  const raw = String(out.text || "").replace(/\*\*/g, "").replace(/^["“]|["”]$/g, "").trim();
  const g = guardReply(raw, allowedFrom(facts), { notes: false });
  const flags = checkFlags(g.reply, r.details || "", chat);
  return { draft: g.reply, flags, removed: g.flags, check: flags.length > 0 || g.flags.length > 0 };
}
