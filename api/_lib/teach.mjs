// 📝 Your own explanations for the website chat: a topic and how YOU explain it (e.g. "Mini website: …"). The AI
// can rewrite yours in simpler words and says if anything doesn't match what we really offer. The website chat
// uses them when a visitor doesn't understand, the admin and staff assistants know them too.
import { getMeta, setMeta } from "./store.mjs";
import { pickProvider, friendlyAiError, ensureAiBackup } from "./providers.mjs";

const MAX = 40;
const s = (v, n) => String(v ?? "").replace(/\r/g, "").trim().slice(0, n);
export async function listTeach() {
  try { const v = JSON.parse((await getMeta(["chat_teach"])).chat_teach || "[]"); return Array.isArray(v) ? v : []; } catch { return []; }
}
export async function saveTeach(raw = {}) {
  const topic = s(raw.topic, 80), text = s(raw.text, 1200);
  if (topic.length < 2 || text.length < 10) throw Object.assign(new Error("Add a topic and your explanation."), { status: 400 });
  const list = await listTeach(), id = s(raw.id, 20) || Date.now().toString(36);
  const item = { id, topic, text, at: new Date().toISOString() };
  const i = list.findIndex((x) => x.id === id);
  if (i >= 0) list[i] = item; else { if (list.length >= MAX) throw Object.assign(new Error(`Up to ${MAX} explanations. Delete one first.`), { status: 400 }); list.unshift(item); }
  await setMeta("chat_teach", JSON.stringify(list));
  return list;
}
export async function deleteTeach(id) {
  const next = (await listTeach()).filter((x) => x.id !== id);
  await setMeta("chat_teach", JSON.stringify(next));
  return next;
}
/** For the AI prompts. */
export async function teachForAi() {
  const list = await listTeach();
  if (!list.length) return "";
  return `\n\nTHE OWNER'S OWN EXPLANATIONS (use them, in simple words and fitted to the visitor's business, when someone asks about that topic or says they don't understand; never add prices or promises that aren't in the facts):\n` +
    list.map((x) => `- ${x.topic}: ${x.text.replace(/\n+/g, " ")}`).join("\n");
}
/** ✨ Rewrites his explanation in simple words and checks it against what we really offer. */
export async function rephraseTeach({ topic, text }, facts, budgetMs = 25000) {
  topic = s(topic, 80); text = s(text, 1200);
  if (text.length < 10) throw Object.assign(new Error("Type your explanation first."), { status: 400 });
  await ensureAiBackup();
  const provider = pickProvider();
  if (!provider) throw new Error("No AI key is set (Admin → Settings → Keys & connections).");
  const prompt = `TEACH: EXPLANATION CHECK
Topic: ${topic || "(not given)"}
His explanation:
${text}

OUR REAL FACTS (what we offer, prices, rules):
${String(facts || "").slice(0, 9000)}

Do two things and reply with JSON only: {"simple": "...", "issues": ["..."]}
- simple: his explanation rewritten for a customer who didn't understand: everyday words, short sentences, 3–6 lines, a small example, plain text (no asterisks, no markdown). Keep his meaning.
- issues: anything in his explanation that doesn't match the facts (wrong price, a feature we don't offer, a promise we can't keep), each as one short sentence with the correct fact. Empty list if it all fits.`;
  let out;
  try { out = await provider.call(provider.start([{ role: "user", content: prompt }]), "You help a small Nigerian web-design company explain its services simply and accurately. JSON only.", [], budgetMs, { maxTokens: 900, attemptMs: Math.max(8000, budgetMs - 1500) }); }
  catch (e) { throw new Error(friendlyAiError(e)); }
  const raw = String(out.text || "").replace(/^```(?:json)?|```$/gm, "").trim();
  let j = null; try { j = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1)); } catch { j = null; }
  if (!j || !j.simple) return { simple: raw.replace(/[*#]/g, "").slice(0, 1200), issues: [] };
  return { simple: s(j.simple, 1200).replace(/\*\*/g, ""), issues: (Array.isArray(j.issues) ? j.issues : []).map((x) => s(x, 300)).filter(Boolean).slice(0, 6) };
}
