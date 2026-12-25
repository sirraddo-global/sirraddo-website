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

const CHECK = `ANIMATION CHECK. You are a senior motion designer checking a short animated social-media video (a flyer brought to life) before a Nigerian design studio sends it to a paying customer.
You get pictures of a few moments (start, middle, end), the flyer's look and what it's for, the plan (what each part does when), and rule checks already measured.
Judge it the way a professional would:
1. Does the WAY it moves suit the flyer's look and purpose? (elegant/minimal/classic → calm fades, reveals and slow zooms; loud promo → pops, quick slides, a flash; food → photos zoom slowly, steam on hot food; burial → barely moves; confetti only for celebrations, hearts for love, snow for Christmas.)
2. Is it easy to read? Headline first within 1–2 s, words on screen long enough, phone/price/date/address still and sharp, effects never over words.
3. Is it tidy? A clear order (photo or headline, then details, then contact), not everything at once, not too many parts moving.
List real problems only. For each: "level" fix|check|tip, "where", "problem", and "prompt": ONE short instruction for our animation chat (e.g. "Make the headline fade in first", "Less movement", "Remove the confetti", "Make it 9 seconds").
Also give "changes": the exact changes that would make it 100, in this form (parts by number): [{"part":"#3","enter":"reveal","loop":"none","start":0.2,"dur":0.8}], plus "overlay", "movement" (0.3–2) and "length" (5–30) only if they should change.
Effects you may use — entrances: ${Object.keys(M.ENTER).join(", ")}; movements after: ${Object.keys(M.LOOP).join(", ")}; whole-design: ${Object.keys(M.OVERLAY).join(", ")}.
"style": {"fit": true or false, "why": "one short sentence: does the movement suit this flyer's look and purpose"}.
"score": 0–100 (100 = you would send it as it is; any "fix" means 85 at most; movement that doesn't suit the look means 80 at most).
Reply with ONLY JSON: {"score":90,"summary":"","style":{"fit":true,"why":""},"issues":[{"level":"fix","where":"","problem":"","prompt":""}],"changes":[],"good":["up to 3"]}`;

export async function animCheck({ frames, summary, rules, brief, look, facts }, ms = 40000) {
  const st = M.styleFor(brief || "", look || "");
  const rule = (Array.isArray(rules) ? rules : []).slice(0, 20).map((x) => ({ level: ["fix", "check", "tip"].includes(x?.level) ? x.level : "check", where: clip(x?.where, 80), problem: clip(x?.problem, 300), prompt: clip(x?.prompt, 200), source: "rules", ...(x?.style ? { style: true } : {}) }));
  const styleOk = !rule.some((x) => x.style && x.level !== "tip");
  const fallback = (note) => ({ ok: true, source: "rules", note, score: Math.max(10, 100 - 15 * rule.filter((x) => x.level === "fix").length - 7 * rule.filter((x) => x.level === "check").length - 2 * rule.filter((x) => x.level === "tip").length), style: { fit: styleOk, key: st.key, label: st.label, why: styleOk ? `Moves in a way that suits ${st.why}.` : `It should feel ${st.label} to suit ${st.why}.` }, summary: rule.length ? `${rule.length} thing(s) from the checklist.` : "The checklist found nothing to fix.", issues: rule, changes: [], good: [] });
  const imgs = (Array.isArray(frames) ? frames : []).slice(0, 4).map((f) => /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(f || ""))).filter((m) => m && m[2].length < 1_200_000);
  const p = pickProvider();
  if (!p) return fallback("No AI is set up, so this list comes from the checklist.");
  if (!imgs.length) return fallback("No pictures of the animation were sent, so this list comes from the checklist.");
  const b = await budget();
  if (b.used >= b.limit) return fallback(`Today's AI limit (${b.limit}) is used up, so this list comes from the checklist.`);
  try {
    const fx = facts && typeof facts === "object" ? facts : {}, hs = Number(fx.headline);
    const factLines = [Number.isFinite(hs) && hs <= 1 ? `The headline comes in at ${hs} s: that is first and correct, don't ask to move it.` : "", fx.protectedStill ? "Phone numbers, prices, dates and addresses already stay perfectly still after they appear (a built-in rule): don't ask for that." : ""].filter(Boolean).join("\n");
    const prompt = `ANIMATION CHECK\n${factLines ? `MEASURED FACTS (true; never list these as problems)\n${factLines}\n` : ""}${brief ? `Brief: ${clip(brief, 600)}\n` : ""}Flyer look: ${clip(look, 60) || "(a finished picture)"}\nThe movement style that suits it: ${st.label} (because of ${st.why}); effects that suit: ${st.overlays.join(", ")}.\nPLAN\n${clip(summary, 4000)}\n\nCHECKLIST (measured)\n${rule.map((x) => `- ${x.where}: ${x.problem}`).join("\n") || "(all passed)"}\n\nThe pictures are moments of the animation, in order.`;
    const out = await p.call(p.start([{ role: "user", content: prompt, images: imgs.map((m) => ({ mime: m[1], data: m[2] })) }]), CHECK, [], ms, { maxTokens: 2500, attemptMs: ms - 1500 });
    await count(b);
    const j = json(out.text), order = { fix: 0, check: 1, tip: 2 };
    // Held to the facts: a "problem" that the measurements say is already right is dropped (no endless nitpicks).
    const wrong = (x) => { const t = `${x.where} ${x.problem} ${x.prompt}`.toLowerCase();
      if (Number.isFinite(hs) && hs <= 1 && /headline/.test(t) && /(earlier|enter|start|first|0\.\d\s*s|timing|lead)/.test(t)) return true;
      if (fx.protectedStill && /(phone|price|date|address|number)/.test(t) && /(static|still|stop moving|not move|stay)/.test(t)) return true;
      return false; };
    const ai = (Array.isArray(j.issues) ? j.issues : []).slice(0, 15).map((x) => ({ level: order[x?.level] != null ? x.level : "check", where: clip(x?.where, 80), problem: clip(x?.problem, 300), prompt: clip(x?.prompt, 200), source: "ai" })).filter((x) => !wrong(x));
    const dropped = (Array.isArray(j.issues) ? j.issues.length : 0) - ai.length;
    const must = rule.filter((x) => (x.level === "fix" || x.style) && !ai.some((y) => y.where.toLowerCase() === x.where.toLowerCase()));
    const issues = [...must, ...ai].sort((a, c) => order[a.level] - order[c.level]);
    const aiFit = !(j.style && j.style.fit === false), fit = aiFit && styleOk;
    let score = Math.max(1, Math.min(100, Math.round(Number(j.score) || 75)));
    if (Number(j.score) > 0 && Number(j.score) <= 10) score = Math.round(Number(j.score) * 10); // answered out of 10
    if (dropped > 0 && !issues.length) score = Math.max(score, 95); // its only "problems" were already right
    if (issues.some((x) => x.level === "fix")) score = Math.min(score, 85);
    if (!fit) score = Math.min(score, 80);
    const changes = (Array.isArray(j.changes) ? j.changes : []).slice(0, 30).filter((c) => c && typeof c === "object");
    return { ok: true, source: "ai", score, summary: clip(j.summary, 300), style: { fit, key: st.key, label: st.label, why: clip(j.style && j.style.why, 200) || (fit ? `Suits ${st.why}.` : `It should feel ${st.label} to suit ${st.why}.`) },
      issues, changes, overlay: M.OVERLAY[j.overlay] ? j.overlay : undefined, movement: typeof j.movement === "number" ? j.movement : undefined, length: typeof j.length === "number" ? j.length : undefined,
      good: (Array.isArray(j.good) ? j.good : []).slice(0, 3).map((g) => clip(g, 120)), usage: { used: b.used + 1, limit: b.limit } };
  } catch { return fallback("The AI couldn't look at it right now, so this list comes from the checklist."); }
}
