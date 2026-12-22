// POST /api/chat — the website assistant.
// Body: { sessionId, page, messages: [{ role: "user" | "assistant", content: "..." }] }
// Returns: { reply, saved }
import { FUNCTION_BUDGET_MS, readImageForAi } from "./_lib/platform.mjs";
import { SYSTEM_PROMPT as BASE_PROMPT, SAVE_TOOL, QUESTION_TOOL } from "./_lib/knowledge.mjs";
// The FAQ published on our website (the one edited in Admin → Settings → FAQ), word for word, so the chat agrees with it.
const chatPrompt = async () => `${BASE_PROMPT}${await refundsText()}\n\nOUR WEBSITE FAQ (published on www.sirraddo.com.ng/help; answers must agree with it):\n${await (await import("./_lib/support.mjs")).faqText()}`;
import { currentNotices } from "./_lib/notices.mjs";
// The refunds policy as published on /refunds (your saved text if you edited it), so the chat never disagrees with it.
async function refundsText() {
  try {
    const { policyPage } = await import("./_lib/policies.mjs");
    const html = await policyPage("refunds");
    const body = (html.match(/<!--policy-->([\s\S]*?)<!--\/policy-->/) || [])[1] || "";
    const t = body.replace(/<li>/g, "\n- ").replace(/<h2[^>]*>/g, "\n\n").replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
    return t ? `\n\nOUR REFUNDS POLICY (as published on www.sirraddo.com.ng/refunds; your answers about refunds and cancelling must agree with it, word for word where it matters):\n${t.slice(0, 6000)}` : "";
  } catch { return ""; }
}
import { saveRequest, emailRequest, logChat, addUnanswered, reference } from "./_lib/store.mjs";
import { chatProviders, CHAT_MODELS, ensureAiBackup } from "./_lib/providers.mjs";
import { acknowledgeLead } from "./_lib/automation.mjs";
import { cleanIdeas } from "./_lib/ideas.mjs";

const MAX_MESSAGES = 30; // per conversation
const MAX_CHARS = 1500; // per message
const FALLBACK =
  "Sorry, I can't answer right now. Please chat with our team on WhatsApp: https://wa.me/2349011653172";

// Simple per-IP limit (per server instance). Set a monthly spend limit in the Anthropic Console too.
const hits = new Map();
function rateLimited(ip) {
  const now = Date.now();
  const windowMs = 10 * 60 * 1000;
  const list = (hits.get(ip) || []).filter((t) => now - t < windowMs);
  list.push(now);
  hits.set(ip, list);
  if (hits.size > 5000) hits.clear();
  return list.length > 40;
}

function cleanMessages(raw) {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_MESSAGES) return null;
  const msgs = [];
  for (const m of raw) {
    if (!m || (m.role !== "user" && m.role !== "assistant") || typeof m.content !== "string") return null;
    const content = m.content.trim().slice(0, MAX_CHARS);
    if (!content) continue;
    // The API needs alternating roles; merge repeats.
    if (msgs.length && msgs[msgs.length - 1].role === m.role) msgs[msgs.length - 1].content += "\n" + content;
    else msgs.push({ role: m.role, content });
  }
  while (msgs.length && msgs[0].role !== "user") msgs.shift();
  if (!msgs.length || msgs[msgs.length - 1].role !== "user") return null;
  return msgs;
}

const str = (v, n) => (typeof v === "string" ? v.trim().slice(0, n) : "");

async function handleSave(input, ctx) {
  const r = {
    sessionId: ctx.sessionId,
    page: ctx.page,
    cameFrom: ctx.cameFrom,
    transcript: ctx.transcript,
    name: str(input.name, 120),
    contact: str(input.contact, 120),
    // The business NAME (never the person's name): the chat's business_name idea wins when both are given.
    business: (() => { const b = str(input.ideas?.business_name, 200) || str(input.business, 200); return b && b.toLowerCase() !== str(input.name, 120).toLowerCase() ? b : ""; })(),
    email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(str(input.email, 200)) ? str(input.email, 200).toLowerCase() : null,
    interest: str(input.interest, 60) || "Other",
    details: str(input.details, 2000),
    ideas: cleanIdeas({ ...(input.ideas || {}), recommended: input.recommended }),
    wants: ["customer_accounts", "custom_system"].includes(input.needs) ? input.needs : null,
  };
  if (!r.name || !(/\d{7,}/.test(r.contact.replace(/\D/g, "")) || /\S+@\S+\.\S+/.test(r.contact))) {
    return { ok: false, text: "Not saved: a name and a valid phone number or email are needed. Ask the visitor for them." };
  }
  let dbOk = null;
  let mailOk = null;
  let isNew = true;
  try {
    const saved = await saveRequest(r);
    if (saved) {
      dbOk = true; isNew = saved.inserted; r.ref = reference(saved.id);
      if (saved.inserted && r.email) await acknowledgeLead({ ...r, id: saved.id, auto_sent: {} });
    }
  } catch (err) {
    dbOk = false;
    console.error("save failed", err);
  }
  try {
    mailOk = await emailRequest(r, isNew);
  } catch (err) {
    mailOk = false;
    console.error("email failed", err);
  }
  if (dbOk || mailOk) return { ok: true, text: "Saved. The team has the request and will follow up." };
  return {
    ok: false,
    text: "Saving failed. Apologise and ask the visitor to send their request on WhatsApp: https://wa.me/2349011653172",
  };
}

async function handleQuestion(input, ctx) {
  const question = str(input.question, 500);
  if (!question) return { ok: false, text: "No question given." };
  try {
    await addUnanswered(ctx.sessionId, question);
  } catch (err) {
    console.error("question save failed", err);
  }
  // Tell the model it worked either way: the visitor's reply doesn't depend on it.
  return { ok: true, text: "Noted for the team. Tell the visitor the team will confirm on WhatsApp." };
}

// Keep the conversation (with the reply) for the admin page. Never blocks or breaks the reply.
async function record(ctx, reply, fallback, leadSaved) {
  try {
    await logChat({
      sessionId: ctx.sessionId,
      page: ctx.page,
      messages: [...ctx.transcript, { role: "assistant", content: reply }],
      fallback,
      leadSaved,
    });
  } catch (err) {
    console.error("chat log failed", err);
  }
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }
  await ensureAiBackup();
  const providers = chatProviders();
  if (!providers.length) return res.status(200).json({ reply: FALLBACK, saved: false });

  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "unknown";
  if (rateLimited(ip)) {
    return res.status(429).json({ reply: "You're sending messages too fast. Please wait a few minutes, or chat with us on WhatsApp: https://wa.me/2349011653172" });
  }

  let body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch { body = null; }
  }
  const messages = cleanMessages(body?.messages);
  if (!messages) return res.status(400).json({ error: "Invalid conversation" });

  const ctx = {
    sessionId: str(body.sessionId, 64) || `anon-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    page: str(body.page, 200),
    cameFrom: str(body.from, 80),
    transcript: messages,
  };

  const deadline = Date.now() + FUNCTION_BUDGET_MS() - 4000; // stay under the host's time limit
  // Photos and PDFs the visitor sent in recent messages (📎, "[photo] URL" / "[file] URL" lines): the AI reads up to
  // 2 of them, so it can still answer about a file sent a message or two ago.
  const last = messages[messages.length - 1];
  const recent = messages.slice(-5).filter((m) => m.role === "user").map((m) => m.content).reverse().join("\n");
  const shotUrls = [...recent.matchAll(/\[(?:photo|file)\] (https?:\/\/\S+)/g)].map((m) => m[1]).filter((u) => /\/files\/chats\/|\/__blob\//.test(u)).slice(0, 2);
  const images = (await Promise.all(shotUrls.map(readImageForAi))).filter(Boolean);
  const withImages = images.length ? [...messages.slice(0, -1), { ...last, images }] : messages;
  // Service notices showing now (planned upgrade, service problem, holiday): the assistant can mention them.
  const notices = await currentNotices().catch(() => []);
  const SYSTEM_PROMPT = await chatPrompt();
  const taught = await import("./_lib/teach.mjs").then((m) => m.teachForAi()).catch(() => "");
  let system = notices.length ? `${SYSTEM_PROMPT}\n\nSERVICE NOTICES SHOWING ON THE WEBSITE NOW (mention them when relevant, e.g. if someone asks about delays, payments or availability):\n${notices.map((n) => `- ${n.title}: ${n.message}`).join("\n")}` : SYSTEM_PROMPT;
  system += taught;
  // Side services switched on in admin (Packages → Side services): only these may be offered.
  try {
    const g = await import("./_lib/graphics.mjs");
    const { getSettings } = await import("./_lib/store.mjs");
    const on = new Set(g.visibleKeys(await getSettings()));
    const cat = await import("./_lib/catalog.mjs").then((m) => m.getCatalog()).catch(() => null);
    const lines = g.QUICK_SERVICES.filter((x) => on.has(x.key)).map((x) => ({ ...x, price: cat?.prices?.[x.key] ?? x.price })).map((x) => `- ${x.interest}: ₦${x.price.toLocaleString("en-NG")}${x.recurring ? `, then ₦${x.recurring.amount.toLocaleString("en-NG")} ${x.recurring.period === "monthly" ? "a month" : "a year"}` : ""} (${x.what}; ${x.days}). Order at sirraddo.com.ng/${x.page === "design" ? "design" : "services"}`);
    system += `\n\nSIDE SERVICES AVAILABLE NOW:\n${lines.length ? lines.join("\n") : "(none right now)"}`;
  } catch { /* the chat still works without the list */ }
  // A special offer running now (Admin → Marketing → Offer): the assistant mentions it when it fits.
  const offer = await import("./_lib/marketing.mjs").then((m) => m.currentOffer()).catch(() => null);
  if (offer) system += `\n\nSPECIAL OFFER RUNNING NOW (mention it when someone asks about prices or is deciding; the team applies it on the quote; don't invent other discounts): ${offer.title}${offer.text ? ` (${offer.text})` : ""}. Last day: ${offer.until}.`;
  // Away mode: the team answers; replies can be slower. Never say the founder is away or travelling (safety).
  const away = await import("./_lib/notices.mjs").then((m) => m.awayStatus()).catch(() => null);
  if (away) system += `\n\nTEAM MODE UNTIL ${away.nice.toUpperCase()}: our team is answering requests and replies may take a little longer. Save their request as usual and tell them the team will reply on WhatsApp. If they ask for Ridwan by name, say the team is handling requests and will pass on their message. Never say anyone is away, travelling or out of town.`;
  // Language the visitor picked in the chat ("Chat in: Pidgin" etc.).
  const LANGS = { pcm: "Nigerian Pidgin", yo: "Yoruba", ha: "Hausa", ig: "Igbo" };
  if (LANGS[body?.lang]) system += `\n\nLANGUAGE: the visitor chose to chat in ${LANGS[body.lang]}. Reply in simple, natural ${LANGS[body.lang]} (mix in English words people commonly use, e.g. website, domain, deposit). Keep prices, package names, references and links exactly as they are. If they write in English, you may answer in English.`;
  // Daily cap on AI calls: past it, a polite note and WhatsApp (nothing is sent to the AI).
  const G = await import("./_lib/chatguard.mjs");
  const wa = G.waSummary(messages);
  if (G.overDailyCap()) return res.status(200).json({ reply: "Our chat is very busy right now. Please message our team on WhatsApp and we'll reply quickly: https://wa.me/2349011653172", saved: false, wa });
  const allowed = G.allowedFrom(system);
  const lastQ = messages[messages.length - 1]?.content || "";
  const finish = async (text) => { const g = G.guardReply(text, allowed); if (g.flags.length) await G.logRemoved(lastQ, g); return g.reply; };
  let saved = false;
  let lastErr = null;
  // Cheapest first; if it fails, the next one answers (saving is safe to repeat: same chat, same request).
  for (const provider of providers) {
    try {
      const opts = { maxTokens: 600, models: provider.name === "gemini" ? CHAT_MODELS.gemini : undefined, model: provider.name === "anthropic" ? CHAT_MODELS.anthropic : undefined };
      const convo = provider.start(withImages);
      for (let step = 0; step < 3; step++) {
        const left = deadline - Date.now();
        if (left < 5000) throw Object.assign(new Error("Out of time"), { code: "timeout" });
        const out = await provider.call(convo, system, [SAVE_TOOL, QUESTION_TOOL], Math.min(25000, left), opts);
        if (out.toolCalls.length === 0) {
          const reply = out.text ? await finish(out.text) : FALLBACK;
          await record(ctx, reply, !out.text, saved);
          return res.status(200).json({ reply, saved, wa });
        }
        const results = [];
        for (const t of out.toolCalls) {
          const r =
            t.name === SAVE_TOOL.name ? await handleSave(t.input, ctx)
            : t.name === QUESTION_TOOL.name ? await handleQuestion(t.input, ctx)
            : { ok: false, text: "Unknown tool" };
          if (r.ok && t.name === SAVE_TOOL.name) saved = true;
          results.push({ id: t.id, name: t.name, ok: r.ok, text: r.text });
        }
        provider.addToolResults(convo, out.raw, results);
      }
      await record(ctx, FALLBACK, true, saved);
      return res.status(200).json({ reply: FALLBACK, saved, wa });
    } catch (err) {
      console.error(`chat failed (${provider.name})`, err.code || "", err.message);
      lastErr = err;
      if (deadline - Date.now() < 8000) break;
    }
  }
  await record(ctx, FALLBACK, true, saved);
  // A short code (e.g. "gemini_429", "timeout") helps diagnose problems; it holds no secrets.
  return res.status(200).json({ reply: FALLBACK, saved, wa, error: lastErr?.code || "error" });
}
