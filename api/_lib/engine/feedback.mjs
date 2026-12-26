// 👍 Feedback on new designs (Phase 15g): your Good / Poor (with a reason) on any design, and the customer's choices
// (the option they picked, and the ones they passed over). From it: a ranking of looks (which ones work), a nudge in
// the ⭐ Recommended score, and a monthly report.
import { q, ensureSchema } from "../store.mjs";
import { getLooks } from "./looks.mjs";

export const REASONS = { crowded: "Too crowded", colours: "Colours don't work", fonts: "Fonts don't work", layout: "Layout doesn't work", style: "Not their style", words: "Words wrong or cut off", other: "Other" };
const clip = (v, n) => String(v ?? "").trim().slice(0, n);

let ready = null;
async function schema() {
  await ensureSchema();
  ready ||= q(`CREATE TABLE IF NOT EXISTS engine_feedback (id SERIAL PRIMARY KEY, request_id INTEGER, business_type TEXT NOT NULL DEFAULT 'general', category TEXT NOT NULL DEFAULT '',
    structure TEXT NOT NULL DEFAULT '', look TEXT NOT NULL, rating TEXT NOT NULL, reason TEXT NOT NULL DEFAULT '', source TEXT NOT NULL DEFAULT 'staff', by_name TEXT NOT NULL DEFAULT '', at TIMESTAMPTZ NOT NULL DEFAULT now())`, [])
    .then(() => q(`CREATE INDEX IF NOT EXISTS engine_feedback_at ON engine_feedback (at DESC)`, [])).catch((e) => { ready = null; throw e; });
  return ready;
}

/** Your rating of one design. rating: good | poor (poor needs a reason). */
export async function rate({ requestId = null, type = "general", category = "", structure = "", look, rating, reason = "", by = "" }) {
  if (!["good", "poor"].includes(rating)) throw Object.assign(new Error("Rate it Good or Poor."), { status: 400 });
  if (!clip(look, 40)) throw Object.assign(new Error("Which look?"), { status: 400 });
  if (rating === "poor" && !REASONS[reason]) throw Object.assign(new Error("Pick a reason for Poor."), { status: 400 });
  await schema();
  await q(`INSERT INTO engine_feedback (request_id, business_type, category, structure, look, rating, reason, source, by_name) VALUES ($1,$2,$3,$4,$5,$6,$7,'staff',$8)`,
    [requestId, clip(type, 40) || "general", clip(category, 20), clip(structure, 60), clip(look, 40), rating, rating === "poor" ? reason : "", clip(by, 60)]);
  return { ok: true };
}

/** The customer's choices from the approval page: the picked option of each part is "chosen", the rest "passed". */
export async function recordChoices(r, designs, chosen) {
  await schema();
  for (const d of designs) {
    if (!d.part || !d.brand?.look) continue;
    const picked = chosen[d.part] && chosen[d.part].i === d.i;
    await q(`INSERT INTO engine_feedback (request_id, business_type, category, look, rating, source, by_name) VALUES ($1,'general',$2,$3,$4,'customer','Customer')`, [r.id, clip(d.part, 20), clip(d.brand.look, 40), picked ? "chosen" : "passed"]);
  }
}

/** Looks ranked by what happened to them (last `days` days): Good +1, Poor −1, chosen by a customer +2, passed over −0.5. */
export async function lookRanking(days = 90) {
  await schema();
  const rows = await q(`SELECT look, rating, count(*)::int AS n FROM engine_feedback WHERE at > now() - ($1 || ' days')::interval GROUP BY look, rating`, [String(days)]);
  const looks = await getLooks(), names = Object.fromEntries(looks.map((L) => [L.key, L.name]));
  const m = new Map();
  for (const r of rows) { const x = m.get(r.look) || { look: r.look, name: names[r.look] || r.look, good: 0, poor: 0, chosen: 0, passed: 0 }; x[r.rating] = r.n; m.set(r.look, x); }
  return [...m.values()].map((x) => ({ ...x, score: Math.round((x.good - x.poor + 2 * x.chosen - 0.5 * x.passed) * 10) / 10 })).sort((a, b) => b.score - a.score);
}
/** For the ⭐ Recommended score: each look's feedback score, scaled to −1…1. */
export async function lookBoost(days = 90) {
  const rank = await lookRanking(days).catch(() => []);
  const max = Math.max(1, ...rank.map((x) => Math.abs(x.score)));
  return new Map(rank.map((x) => [x.look, x.score / max]));
}

/** 📊 The month's report: designs opened, Good/Poor (and why), customer choices, best and weakest looks, AI checks. */
export async function monthlyReport(month) {
  await schema();
  const m = /^\d{4}-\d{2}$/.test(String(month || "")) ? String(month) : new Date().toISOString().slice(0, 7);
  const [opened] = await q(`SELECT count(*)::int AS n, count(DISTINCT request_id)::int AS orders FROM engine_log WHERE to_char(at, 'YYYY-MM') = $1`, [m]).catch(() => [{ n: 0, orders: 0 }]);
  const fb = await q(`SELECT rating, reason, source, look, category, count(*)::int AS n FROM engine_feedback WHERE to_char(at, 'YYYY-MM') = $1 GROUP BY rating, reason, source, look, category`, [m]);
  const sum = (f) => fb.filter(f).reduce((t, x) => t + x.n, 0);
  const reasons = {}; for (const x of fb.filter((y) => y.rating === "poor")) reasons[REASONS[x.reason] || x.reason] = (reasons[REASONS[x.reason] || x.reason] || 0) + x.n;
  const byLook = new Map(); for (const x of fb) { const y = byLook.get(x.look) || { look: x.look, good: 0, poor: 0, chosen: 0, passed: 0 }; y[x.rating] += x.n; byLook.set(x.look, y); }
  const names = Object.fromEntries((await getLooks()).map((L) => [L.key, L.name]));
  const scored = [...byLook.values()].map((x) => ({ ...x, name: names[x.look] || x.look, score: x.good - x.poor + 2 * x.chosen - 0.5 * x.passed })).sort((a, b) => b.score - a.score);
  const parts = {}; for (const x of fb.filter((y) => y.source === "customer" && y.rating === "chosen")) parts[x.category] = (parts[x.category] || 0) + x.n;
  const { getMeta } = await import("../store.mjs");
  const days = []; const [y, mo] = m.split("-").map(Number); for (let d = 1; d <= new Date(y, mo, 0).getDate(); d++) days.push(`aicheck:${m}-${String(d).padStart(2, "0")}`);
  const meta = await getMeta(days).catch(() => ({}));
  return {
    month: m, opened: opened.n, orders: opened.orders, good: sum((x) => x.rating === "good"), poor: sum((x) => x.rating === "poor"), poorReasons: reasons,
    customerChoices: sum((x) => x.rating === "chosen"), passedOver: sum((x) => x.rating === "passed"), chosenByPart: parts,
    bestLooks: scored.filter((x) => x.score > 0).slice(0, 3), weakLooks: scored.filter((x) => x.score < 0).slice(-3).reverse(),
    aiChecks: Object.values(meta).reduce((t, v) => t + (Number(v) || 0), 0),
  };
}

// 🗄️ Lets a restore create these tables before putting rows back.
export const ensureTables = () => schema();
