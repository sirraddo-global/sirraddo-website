// 💬 Phase 16 (h): the AI side of animation editing. The studio understands most requests by itself (free); only the
// ones it doesn't are sent here, with the parts and the current plan. "Check with AI" looks at a few moments of the
// animation (pictures) plus the rule checks. Both share the daily AI limit with Check with AI. Words never change.
import { pickProvider } from "./providers.mjs";
import { getMeta, setMeta } from "./store.mjs";
import { engineSettings } from "./engine/looks.mjs";
import { createRequire } from "node:module";
const M = createRequire(import.meta.url)("../../assets/motion.js");

const clip = (v, n) => String(v ?? "").replace(/\r/g, "").trim().slice(0, n);
const dayKey = () => `motionai:${new Date().toISOString().slice(0, 10)}`;
async function budget() { const s = await engineSettings(), k = dayKey(), used = Number((await getMeta([k]))[k] || 0); return { used, limit: s.aiCheckDaily, k }; }
async function count(b) { await setMeta(b.k, String(b.used + 1)); }
function json(t) { t = String(t || ""); return JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)); }

const CHAT = `ANIMATION CHAT. You change how the parts of a design MOVE in a short social-media video. You never change words, colours or layout.
Entrances: ${Object.keys(M.ENTER).join(", ")}. Movements after: ${Object.keys(M.LOOP).join(", ")} ("zoom-in", "zoom-out", "pan" only for photos; phone/price/date/address parts never move after coming in).
Whole-design effects: ${Object.keys(M.OVERLAY).join(", ")}. movement: 0.3 (calm) to 2 (lively). length: 5–30 seconds. Times in seconds.
Reply with ONLY JSON: {"reply":"one short sentence","changes":[{"part":"#3","enter":"pop","loop":"none","start":0.2,"dur":0.8}],"overlay":"confetti","movement":1,"length":8}
Leave out anything you don't change. If the request is about changing words, say they're kept exactly as the customer typed them.`;

export async function animChat({ text, summary }, ms = 30000) {
  const p = pickProvider();
  if (!p) return { ok: false, reply: "I didn't understand that, and no AI is set up to ask. Try e.g. “make the headline pop in” or “add confetti”." };
  const b = await budget();
  if (b.used >= b.limit) return { ok: false, reply: `I didn't understand that, and today's AI limit (${b.limit}) is used up. Try e.g. “photos zoom slowly”.` };
  try {
    const out = await p.call(p.start([{ role: "user", content: `ANIMATION CHAT\nCURRENT ANIMATION\n${clip(summary, 4000)}\n\nREQUEST: ${clip(text, 500)}` }]), CHAT, [], ms, { maxTokens: 1200, attemptMs: ms - 1500 });
    await count(b);
    const j = json(out.text);
    return { ok: true, reply: clip(j.reply, 300), changes: Array.isArray(j.changes) ? j.changes.slice(0, 30) : [], overlay: j.overlay, movement: j.movement, length: j.length };
  } catch { return { ok: false, reply: "The AI couldn't answer right now. Try a simpler request, e.g. “less movement”." }; }
}

const CHECK = `ANIMATION CHECK. You check a short animated social-media video before a Nigerian design studio sends it to a paying customer.
You get pictures of a few moments (start, middle, end), the plan (what each part does when), and rule checks already measured.
List real problems only: words hard to read or on screen too briefly, phone/price/date/address moving or unreadable, too busy, the important message too late, effects covering words, an effect that doesn't suit the occasion (e.g. confetti on a burial notice).
For each: "level" fix|check|tip, "where", "problem", and "prompt": ONE short instruction for our animation chat (e.g. "Make the headline pop in first", "Less movement", "Remove the confetti", "Make it 9 seconds").
Reply with ONLY JSON: {"score":8,"summary":"","issues":[{"level":"fix","where":"","problem":"","prompt":""}],"good":["up to 3"]}`;

export async function animCheck({ frames, summary, rules, brief }, ms = 40000) {
  const rule = (Array.isArray(rules) ? rules : []).slice(0, 20).map((x) => ({ level: ["fix", "check", "tip"].includes(x?.level) ? x.level : "check", where: clip(x?.where, 80), problem: clip(x?.problem, 300), prompt: clip(x?.prompt, 200), source: "rules" }));
  const fallback = (note) => ({ ok: true, source: "rules", note, score: Math.max(1, 10 - 3 * rule.filter((x) => x.level === "fix").length - rule.filter((x) => x.level === "check").length), summary: rule.length ? `${rule.length} thing(s) from the checklist.` : "The checklist found nothing to fix.", issues: rule, good: [] });
  const imgs = (Array.isArray(frames) ? frames : []).slice(0, 4).map((f) => /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(f || ""))).filter((m) => m && m[2].length < 1_200_000);
  const p = pickProvider();
  if (!p) return fallback("No AI is set up, so this list comes from the checklist.");
  if (!imgs.length) return fallback("No pictures of the animation were sent, so this list comes from the checklist.");
  const b = await budget();
  if (b.used >= b.limit) return fallback(`Today's AI limit (${b.limit}) is used up, so this list comes from the checklist.`);
  try {
    const prompt = `ANIMATION CHECK\n${brief ? `Brief: ${clip(brief, 600)}\n` : ""}PLAN\n${clip(summary, 4000)}\n\nCHECKLIST (measured)\n${rule.map((x) => `- ${x.where}: ${x.problem}`).join("\n") || "(all passed)"}\n\nThe pictures are moments of the animation, in order.`;
    const out = await p.call(p.start([{ role: "user", content: prompt, images: imgs.map((m) => ({ mime: m[1], data: m[2] })) }]), CHECK, [], ms, { maxTokens: 2000, attemptMs: ms - 1500 });
    await count(b);
    const j = json(out.text), order = { fix: 0, check: 1, tip: 2 };
    const ai = (Array.isArray(j.issues) ? j.issues : []).slice(0, 15).map((x) => ({ level: order[x?.level] != null ? x.level : "check", where: clip(x?.where, 80), problem: clip(x?.problem, 300), prompt: clip(x?.prompt, 200), source: "ai" }));
    const must = rule.filter((x) => x.level === "fix" && !ai.some((y) => y.where.toLowerCase() === x.where.toLowerCase()));
    return { ok: true, source: "ai", score: Math.max(1, Math.min(10, Math.round(Number(j.score) || 7))), summary: clip(j.summary, 300), issues: [...must, ...ai].sort((a, c) => order[a.level] - order[c.level]), good: (Array.isArray(j.good) ? j.good : []).slice(0, 3).map((g) => clip(g, 120)), usage: { used: b.used + 1, limit: b.limit } };
  } catch { return fallback("The AI couldn't look at it right now, so this list comes from the checklist."); }
}
