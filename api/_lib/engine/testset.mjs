// 🧪 The 30-brief test (Phase 15g): the same 30 everyday Nigerian briefs run through the engine, so you can see after
// every change that it still makes good, different designs. Each run keeps its numbers (in the database) and its
// designs (a private, zipped file) for the contact sheet; only the last few runs are kept (Settings → Server health).
// Sample briefs use 08000000000, never a real customer's number.
import { gzipSync, gunzipSync } from "node:zlib";
import { q, ensureSchema, getMeta } from "../store.mjs";
import { putPrivateFile, getPrivateFile, deletePrivateFile } from "../platform.mjs";
import { buildPool } from "./index.mjs";

const P = "08000000000";
export const BRIEFS = [
  { label: "Bakery promo (post)", category: "post", size: "post", business: "Sweet Crumbs Bakery", what: "bakery", words: `Christmas Cake Promo\n20% OFF all cakes\nOrder before 24th December\nCall ${P}` },
  { label: "Small chops price list (A4)", category: "menu", size: "a4", business: "Mama T Small Chops", what: "small chops", words: `Small Chops Menu\nPuff puff (50 pcs) - ₦5,000\nSamosa (50 pcs) - ₦9,000\nSpring rolls (50 pcs) - ₦9,000\nChicken wings - ₦12,000\nCall ${P}` },
  { label: "Church crusade (A4 flyer)", category: "flyer", size: "a4", business: "Grace Assembly Ibadan", what: "church", words: `Power Encounter Crusade\nFriday 12th – Sunday 14th\n6pm daily\nLiberty Stadium Grounds, Ibadan\nCall ${P}` },
  { label: "Salon status", category: "status", size: "story", business: "Glow Hair Studio", what: "hair salon", words: `New braids in stock\nKnotless from ₦15,000\nBook on WhatsApp ${P}` },
  { label: "Phone shop sale (square)", category: "post", size: "square", business: "Bodija Gadgets", what: "phone shop", words: `Black Friday Sale\nUp to 30% OFF phones\nThis weekend only\n${P}` },
  { label: "Restaurant menu (post)", category: "menu", size: "post", business: "Iya Basira Kitchen", what: "restaurant", words: `Today's Menu\nAmala & Ewedu - ₦2,500\nJollof rice & chicken - ₦4,000\nPounded yam & egusi - ₦3,500\nOrder: ${P}` },
  { label: "School admission (A4)", category: "flyer", size: "a4", business: "Bright Future Academy", what: "school", words: `Admission in Progress\nCreche, Nursery and Primary\n2027/2028 session\nVisit us: 12 Ring Road, Ibadan\nCall ${P}` },
  { label: "Clinic open day (post)", category: "post", size: "post", business: "CarePlus Clinic", what: "clinic", words: `Free Health Check\nBlood pressure and sugar test\nSaturday, 9am – 2pm\nCall ${P}` },
  { label: "Real estate (A5)", category: "flyer", size: "a5", business: "Prime Homes", what: "real estate", words: `Land for Sale\nPlots from ₦4.5m\nC of O, dry land\nOluyole Extension\nCall ${P}` },
  { label: "Fashion new arrivals (status)", category: "status", size: "story", business: "Adire by Funmi", what: "fashion", words: `New Arrivals\nAdire two-piece sets\n₦18,000\nDM to order ${P}` },
  { label: "Wedding invitation", category: "invitation", size: "a5", business: "Tolu & Femi", what: "wedding", words: `Tolu & Femi\nrequest the pleasure of your company\nSaturday 20th March\n11am\nTrinity Event Centre, Ibadan\nRSVP ${P}` },
  { label: "Birthday invitation (post)", category: "invitation", size: "post", business: "Ayo at 40", what: "birthday", words: `Ayo is 40!\nJoin us to celebrate\nSaturday 5th June, 4pm\nThe Garden Lounge\nRSVP ${P}` },
  { label: "Sallah greetings (post)", category: "post", size: "post", business: "Al-Barka Stores", what: "store", words: `Eid Mubarak\nFrom all of us at Al-Barka Stores\nCall ${P}` },
  { label: "Supermarket deals (A4)", category: "flyer", size: "a4", business: "ValuMart", what: "supermarket", words: `Weekend Deals\nRice 50kg - ₦68,000\nVegetable oil 5L - ₦12,500\nSpaghetti (carton) - ₦16,000\nCall ${P}` },
  { label: "Car wash (square)", category: "post", size: "square", business: "Sparkle Car Wash", what: "car wash", words: `Full wash + interior\nOnly ₦5,000\nOpen 7 days\n${P}` },
  { label: "Logistics (post)", category: "post", size: "post", business: "Swift Dispatch", what: "logistics", words: `Same-day delivery in Ibadan\nFrom ₦1,500\nBook a rider: ${P}` },
  { label: "Gym promo (status)", category: "status", size: "story", business: "IronHouse Gym", what: "gym", words: `New Year, New You\n3 months for ₦45,000\nCall ${P}` },
  { label: "Perfume shop (post)", category: "post", size: "post", business: "Glameenah Scents", what: "perfume", words: `Oud collection\nLong-lasting oils from ₦8,000\nOrder: ${P}` },
  { label: "Tutor lessons (A5)", category: "flyer", size: "a5", business: "Mr Ade Lessons", what: "tutor", words: `WAEC & JAMB Lessons\nMaths, English, Physics\nWeekdays 4–6pm\nCall ${P}` },
  { label: "Event centre (A4)", category: "flyer", size: "a4", business: "Royal Gardens", what: "event centre", words: `Book your event hall\n500 guests, air-conditioned\nParking for 100 cars\nCall ${P}` },
  { label: "Business card: bakery", category: "card", size: "card", business: "Sweet Crumbs Bakery", what: "bakery", words: `Sweet Crumbs Bakery\nCakes for every party\nAdeola Bello\nCEO\n${P}\nsweetcrumbs@example.com\n12 Ring Road, Ibadan` },
  { label: "Business card: lawyer", category: "card", size: "card", business: "Ojo & Partners", what: "law firm", words: `Ojo & Partners\nBarristers and Solicitors\nBarr. Tunde Ojo\nManaging Partner\n${P}\nojo@example.com` },
  { label: "Logo: bakery", category: "logo", size: "logo", business: "Sweet Crumbs Bakery", what: "bakery", words: "Sweet Crumbs Bakery\nCakes for every party" },
  { label: "Logo: tech", category: "logo", size: "logo", business: "Nexa Tech", what: "tech", words: "Nexa Tech" },
  { label: "Logo: church", category: "logo", size: "logo", business: "Grace Assembly", what: "church", words: "Grace Assembly" },
  { label: "Letterhead: company", category: "letterhead", size: "a4", business: "Sample Global Limited", what: "company", words: `Sample Global Limited\nRC 0000000\n${P}\ninfo@example.com\n12 Ring Road, Ibadan` },
  { label: "Banner: shop", category: "banner", size: "banner", business: "Bodija Gadgets", what: "phone shop", words: `Bodija Gadgets\nPhones, laptops and accessories\n${P}` },
  { label: "Label: juice", category: "label", size: "label", business: "Fresh Squeeze", what: "juice", words: "Fresh Squeeze\nPineapple & Ginger\n500ml" },
  { label: "Certificate", category: "certificate", size: "a4l", business: "Bright Future Academy", what: "school", words: "Certificate of Achievement\nAwarded to Chidinma Okafor\nFor excellence in Mathematics\nJuly 2027" },
  { label: "Easter greetings (status)", category: "status", size: "story", business: "Grace Assembly", what: "church", words: `Happy Easter\nHe is risen!\nJoin us on Sunday, 8am\nCall ${P}` },
];

let ready = null;
async function schema() {
  await ensureSchema();
  ready ||= q(`CREATE TABLE IF NOT EXISTS engine_test_runs (id SERIAL PRIMARY KEY, status TEXT NOT NULL DEFAULT 'running', summary JSONB, file_key TEXT, by_name TEXT NOT NULL DEFAULT '', at TIMESTAMPTZ NOT NULL DEFAULT now(), ms INTEGER)`, []).catch((e) => { ready = null; throw e; });
  return ready;
}
const keepRuns = async () => { const m = await getMeta(["health_settings"]).catch(() => ({})); try { return Math.max(1, Math.min(50, Number(JSON.parse(m.health_settings || "{}").keepTestRuns) || 10)); } catch { return 10; } };

/** Runs the 30 briefs (8 designs each). Returns the run's id at once; the work finishes in the background. */
export async function startRun(by = "", { wait = false } = {}) {
  await schema();
  const [busy] = await q(`SELECT id FROM engine_test_runs WHERE status = 'running' AND at > now() - interval '10 minutes'`);
  if (busy) throw Object.assign(new Error("A test is already running. Give it a minute."), { status: 409 });
  const [row] = await q(`INSERT INTO engine_test_runs (by_name) VALUES ($1) RETURNING id`, [String(by).slice(0, 60)]);
  const job = runInto(row.id).catch(async (e) => { console.error("engine test failed", e); await q(`UPDATE engine_test_runs SET status = 'failed', summary = $2 WHERE id = $1`, [row.id, JSON.stringify({ error: e.message })]); });
  if (wait) await job;
  return { id: row.id };
}
async function runInto(id) {
  const t0 = Date.now(), rows = [], designs = [];
  for (const [n, b] of BRIEFS.entries()) {
    const s = Date.now();
    let pool;
    try { pool = await buildPool({ business: b.business, what: b.what, words: b.words }, { category: b.category, size: b.size, count: 8, attempt: 0 }); }
    catch (e) { rows.push({ n: n + 1, label: b.label, category: b.category, size: b.size, error: e.message.slice(0, 200), built: 0, passed: 0, ms: Date.now() - s }); continue; }
    const c = pool.candidates;
    rows.push({ n: n + 1, label: b.label, category: b.category, size: b.size, built: pool.built, passed: pool.passedCount, short: pool.short, ms: Date.now() - s,
      layouts: new Set(c.map((x) => x.structure)).size, looks: new Set(c.map((x) => x.look)).size, warnings: c.filter((x) => x.checks.shouldFails).length });
    designs.push({ n: n + 1, label: b.label, width: pool.width, height: pool.height, items: c.map((x) => ({ name: x.structureName, look: x.lookName, recommended: !!x.recommended, checks: x.checks, data: x.data, back: x.back || null })) });
  }
  const sum = (k) => rows.reduce((t, r) => t + (r[k] || 0), 0);
  const summary = { briefs: rows.length, designs: sum("passed"), built: sum("built"), short: rows.filter((r) => r.short || r.error).length, errors: rows.filter((r) => r.error).length,
    passRate: sum("built") ? Math.round((sum("passed") / sum("built")) * 100) : 0, avgMs: Math.round(sum("ms") / Math.max(1, rows.length)), rows };
  const fileKey = await putPrivateFile(`engine-tests/run-${id}.json.gz`, gzipSync(Buffer.from(JSON.stringify(designs))), "application/gzip");
  await q(`UPDATE engine_test_runs SET status = 'done', summary = $2, file_key = $3, ms = $4 WHERE id = $1`, [id, JSON.stringify(summary), fileKey, Date.now() - t0]);
  // Keep only the last few runs.
  const keep = await keepRuns();
  for (const old of await q(`SELECT id, file_key FROM engine_test_runs WHERE status <> 'running' ORDER BY id DESC OFFSET $1`, [keep])) {
    if (old.file_key) await deletePrivateFile(old.file_key).catch(() => {});
    await q(`DELETE FROM engine_test_runs WHERE id = $1`, [old.id]);
  }
}
export async function listRuns() { await schema(); return q(`SELECT id, status, summary, by_name, at, ms FROM engine_test_runs ORDER BY id DESC LIMIT 20`); }
/** The designs of one run, for the contact sheet. */
export async function runDesigns(id) {
  await schema();
  const [r] = await q(`SELECT file_key FROM engine_test_runs WHERE id = $1`, [Number(id)]);
  if (!r?.file_key) throw Object.assign(new Error("That run has no designs (still running, failed, or removed)."), { status: 404 });
  const f = await getPrivateFile(r.file_key);
  if (!f) throw Object.assign(new Error("That run's designs are gone."), { status: 404 });
  return JSON.parse(gunzipSync(Buffer.from(f.data)).toString("utf8"));
}

// 🗄️ Lets a restore create these tables before putting rows back.
export const ensureTables = () => schema();
