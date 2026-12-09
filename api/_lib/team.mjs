// 👥 Team: assign orders to a designer or assistant, a commission per job, what each completed, and a monthly report.
// Staff with "only their own orders" see and change only orders assigned to them (the server checks every request).
import { q, getRequest, reference } from "./store.mjs";

const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });

/** Assign an order (or unassign with staffId null) and set the commission for the job (₦; default from the person). */
export async function assign(id, staffId, commission, by = "Owner") {
  const r = await getRequest(Number(id));
  if (!r) throw bad("Not found", 404);
  let s = null;
  if (staffId) { [s] = await q(`SELECT id, name, active, commission_default FROM staff WHERE id = $1`, [Number(staffId)]); if (!s || !s.active) throw bad("That staff account isn't active."); }
  const c = commission === undefined || commission === "" || commission === null ? (s ? s.commission_default || 0 : 0) : Math.round(Number(String(commission).replace(/[^\d.]/g, "")));
  if (!(c >= 0 && c <= 10_000_000)) throw bad("Commission: a naira amount.");
  await q(`UPDATE customer_requests SET assigned_to = $2, assigned_at = CASE WHEN $2::int IS NULL THEN NULL ELSE now() END,
    desk = jsonb_set(desk, '{commission}', to_jsonb($3::int)), updated_at = now() WHERE id = $1`, [r.id, s ? s.id : null, s ? c : 0]);
  const { addHistory } = await import("./desk.mjs");
  await addHistory(r.id, { what: "note", by, text: s ? `Assigned to ${s.name}${c ? ` (commission ₦${c.toLocaleString("en-NG")})` : ""}.` : "Unassigned." }).catch(() => {});
  return getRequest(r.id);
}

/** When an order was finished: the latest "Delivered" in its history (or its last update if it is done). */
export function doneAt(r) {
  const h = (r.desk?.history || []).filter((x) => x.what === "delivered" || /→ Delivered/.test(x.text || ""));
  if (h.length) return String(h[h.length - 1].at);
  return r.job_stage === "done" ? new Date(r.updated_at).toISOString() : null;
}

/** The month's report per person: jobs assigned and still open, jobs completed in the month, commission earned. */
export async function teamReport(month, staffId = null) {
  if (!/^\d{4}-\d{2}$/.test(String(month || ""))) month = new Date(Date.now() + 3600e3).toISOString().slice(0, 7);
  const staff = await q(`SELECT id, name, role, active, commission_default FROM staff ${staffId ? "WHERE id = $1" : ""} ORDER BY name`, staffId ? [Number(staffId)] : []);
  const rows = await q(`SELECT id, name, business, interest, job_stage, status, updated_at, desk, assigned_to, assigned_at FROM customer_requests WHERE assigned_to IS NOT NULL ${staffId ? "AND assigned_to = $1" : ""}`, staffId ? [Number(staffId)] : []);
  const out = staff.map((s) => {
    const mine = rows.filter((r) => r.assigned_to === s.id);
    const done = mine.map((r) => ({ r, at: doneAt(r) })).filter((x) => x.at && new Date(new Date(x.at).getTime() + 3600e3).toISOString().slice(0, 7) === month);
    return {
      id: s.id, name: s.name, role: s.role || "", active: s.active,
      open: mine.filter((r) => r.job_stage !== "done" && r.status !== "lost").length,
      completed: done.length, commission: done.reduce((t, x) => t + (Number(x.r.desk?.commission) || 0), 0),
      jobs: done.map((x) => ({ ref: reference(x.r.id), customer: x.r.business || x.r.name, service: x.r.interest, done: String(x.at).slice(0, 10), commission: Number(x.r.desk?.commission) || 0 })),
    };
  });
  return { month, staff: out, total_commission: out.reduce((t, s) => t + s.commission, 0) };
}

/** Can this staff member work on this order? (Only their own when their account is "only assigned orders".) */
export async function allowedOn(me, id) {
  if (!me || me.role !== "staff" || !me.assignedOnly) return true;
  const [r] = await q(`SELECT assigned_to FROM customer_requests WHERE id = $1`, [Number(id)]);
  return Boolean(r && r.assigned_to === me.id);
}
