// Order desk for quick-service orders (flyers, logos, CVs, menus…): the board stages, the history of each order
// (approvals, change requests, reminders, payment overrides…), and the rule that nothing is delivered before it is paid
// unless the owner overrides it on purpose (recorded with the reason).
import { q, ensureSchema, getRequest } from "./store.mjs";
import { balance, projectPaid } from "./docs.mjs";
import { isQuick } from "./graphics.mjs";

const clean = (v, max) => String(v ?? "").replace(/[\u0000-\u0008\u000b-\u001f]/g, " ").trim().slice(0, max);
const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });

// Board columns and the job stage each one sets ("waiting" is a flag: the job stays at its stage).
// Print orders use Printing and Ready for delivery or pickup instead of In progress and For approval.
export const BOARD = [
  ["new", "New"], ["waiting", "Waiting for customer"], ["progress", "In progress"], ["approval", "For approval"],
  ["printing", "Printing"], ["ready", "Ready for delivery or pickup"], ["delivered", "Delivered"],
];
export const isPrint = (r) => Boolean(r?.desk?.print);
const flowOf = (r) => (isPrint(r) ? ["new", "waiting", "printing", "ready", "delivered"] : ["new", "waiting", "progress", "approval", "delivered"]);
export function columnOf(r) {
  const s = r.job_stage || ((r.payments || []).length ? "paid" : "received");
  if (s === "done") return "delivered";
  if (r.desk?.waiting) return "waiting";
  if (s === "printing") return "printing";
  if (s === "ready") return "ready";
  if (s === "options") return "approval";
  if (s === "designing" || s === "changes") return "progress";
  return "new";
}
// Unpaid: a price is set and some of it is still owed.
export const unpaid = (r) => r.quote_amount != null && Number(r.quote_amount) > 0 && (balance(r) || 0) > 0;
export const paidInFull = (r) => !unpaid(r) && (r.quote_amount == null || projectPaid(r) >= Number(r.quote_amount));

// One line on the order's history (newest last; the last 200 are kept).
export async function addHistory(id, entry) {
  await ensureSchema();
  const e = { at: new Date().toISOString(), ...entry, text: clean(entry.text, 600) };
  const [r] = await q(`SELECT desk FROM customer_requests WHERE id = $1`, [Number(id)]);
  if (!r) return e;
  const list = [...((r.desk || {}).history || []), e].slice(-200);
  await q(`UPDATE customer_requests SET desk = jsonb_set(desk, '{history}', $2::jsonb) WHERE id = $1`, [Number(id), JSON.stringify(list)]);
  return e;
}
export async function setDesk(id, patch) {
  await ensureSchema();
  await q(`UPDATE customer_requests SET desk = desk || $2::jsonb, updated_at = now() WHERE id = $1`, [Number(id), JSON.stringify(patch)]);
}

// Delivering (stage "Delivered", sending the download link) needs the order paid. The owner can override on purpose:
// it must be confirmed with a reason, and it is recorded on the order.
export function deliveryCheck(r, { override, reason } = {}) {
  if (!unpaid(r)) return null;
  if (!override) return bad(`Not paid yet: ₦${(balance(r) || 0).toLocaleString("en-NG")} still owed. Confirm the payment first, or override (you must give a reason).`, 409);
  if (clean(reason, 300).length < 3) return bad("Write why you are delivering before payment (it is recorded on the order).");
  return null;
}

// One tap on the board: move the order to a column.
export async function moveOrder(id, to, by, opts = {}) {
  const r = await getRequest(id);
  if (!r) throw bad("Not found", 404);
  if (!isQuick(r.interest)) throw bad("The board is for design and other quick orders.");
  if (!BOARD.some((b) => b[0] === to)) throw bad("Unknown column");
  if (!flowOf(r).includes(to)) throw bad(isPrint(r) ? "Print orders go New → Printing → Ready → Delivered." : "Printing and Ready are for print orders.");
  // Printing starts only when it is fully paid (no override), and we record who printed and who delivered.
  if (isPrint(r) && (to === "printing" || to === "ready" || to === "delivered") && !paidInFull(r))
    throw bad(`Not paid in full yet: ₦${(balance(r) || 0).toLocaleString("en-NG")} still owed. Printing needs full payment first.`, 409);
  if (r.desk?.pkg_line && to === "delivered" && (r.desk.pkg_line.done || 0) < r.desk.pkg_line.qty) throw bad(`Part of a package: tap "+1 done" for each one finished (${r.desk.pkg_line.done || 0} of ${r.desk.pkg_line.qty} so far).`);
  const who = clean(opts.who, 80);
  if (isPrint(r) && to === "printing" && who.length < 2) throw bad("Who is printing it? (name of the printer or staff)");
  if (isPrint(r) && to === "delivered" && who.length < 2) throw bad("Who delivered it, or who picked it up?");
  const from = columnOf(r);
  if (from === to) return r;
  const patch = {}, desk = { waiting: false, reply: null };
  if (to === "waiting") { desk.waiting = true; desk.waiting_since = new Date().toISOString(); }
  else if (to === "new") patch.job_stage = (r.payments || []).length ? "paid" : "received";
  else if (to === "progress") patch.job_stage = r.job_stage === "changes" || r.job_stage === "options" ? "changes" : "designing";
  else if (to === "approval") patch.job_stage = "options";
  else if (to === "printing") { patch.job_stage = "printing"; desk.print = { ...r.desk.print, printed_by: who, printing_at: new Date().toISOString() }; }
  else if (to === "ready") patch.job_stage = "ready";
  else if (to === "delivered") {
    const err = deliveryCheck(r, opts);
    if (err) throw err;
    patch.job_stage = "done";
    if (isPrint(r)) desk.print = { ...r.desk.print, delivered_by: who, delivered_at: new Date().toISOString() };
    if (unpaid(r)) await addHistory(id, { what: "override", by, text: `Delivered before payment (₦${(balance(r) || 0).toLocaleString("en-NG")} owed): ${clean(opts.reason, 300)}` });
  }
  await setDesk(id, desk);
  await addHistory(id, { what: "stage", by, text: `${BOARD.find((b) => b[0] === from)[1]} → ${BOARD.find((b) => b[0] === to)[1]}${who && (to === "printing" || to === "delivered") && isPrint(r) ? (to === "printing" ? ` (printed by ${who})` : ` (by ${who})`) : ""}` });
  if (Object.keys(patch).length) {
    const { updateRequest } = await import("./store.mjs");
    const { applyRules } = await import("./automation.mjs");
    let row = await updateRequest(id, patch);
    row = (await applyRules(row, patch)) || row;
    if (patch.job_stage === "done") { const { afterDelivered } = await import("./desk-links.mjs").catch(() => ({})); if (afterDelivered) await afterDelivered(row).catch((e) => console.error("after delivered failed", e)); }
    return getRequest(id);
  }
  return getRequest(id);
}
