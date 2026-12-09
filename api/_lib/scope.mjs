// 📝 Scope agreement per order: what is included, revisions, delivery, price and deposit, with the Refunds policy.
// The customer accepts it before work starts: on the payment page (a required tick before the first payment) or by
// the private /agree?t=… link (for bank transfers). We save the exact accepted text, the time, the IP and how it was
// accepted on the order, and the first payment records which version it followed. If the order changes (price,
// items, delivery), the scope changes and must be accepted again before the next first payment.
import { createHash } from "node:crypto";
import { q, getRequest, reference } from "./store.mjs";
import { quickByInterest, isDownload } from "./graphics.mjs";
import { depositOf, depositPct } from "./docs.mjs";

const N = (n) => "₦" + Number(n || 0).toLocaleString("en-NG");
const nice = (d) => new Date(String(d).slice(0, 10) + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

/** Does this order need a scope agreement? Anything with a price, except instant downloads. */
export const needsScope = (r) => r && r.quote_amount != null && Number(r.quote_amount) > 0 && !isDownload(r.interest) && !r.desk?.erased;

/** The scope as plain lines (what the customer reads and what we keep). */
export async function buildScope(r) {
  const { deskSettings } = await import("./desk-links.mjs");
  const ds = await deskSettings().catch(() => ({ freeRevisions: 2 }));
  const lines = Array.isArray(r.desk?.lines) && r.desk.lines.length ? r.desk.lines : [{ label: r.interest, amount: r.quote_amount }];
  const svc = quickByInterest(r.interest);
  const P = r.desk?.print, B = r.desk?.package;
  let revisions, delivery;
  if (P) { revisions = "We check your file before printing; changes to the design after you approve it for printing are a new print job."; delivery = `Ready ${P.days} working days after full payment (${P.method === "delivery" ? `delivered to ${P.area_label}` : "for pickup"}).`; }
  else if (B) { revisions = `Each design includes ${ds.freeRevisions + (Number(r.desk?.extra_revisions) || 0)} rounds of changes.`; delivery = `Use the package within ${B.valid_days} days of payment; each design is delivered on its own timeline.`; }
  else if (svc) { revisions = `${ds.freeRevisions + (Number(r.desk?.extra_revisions) || 0)} rounds of changes included. Fixing our own mistakes is always free and doesn't count.`; delivery = r.deliver_by ? `By ${nice(r.deliver_by)}.` : `${svc.days || "As agreed"} after payment${Number.isInteger(r.desk?.rush_days) ? ` (rush: ${r.desk.rush_days === 0 ? "same day if paid by 12 noon" : r.desk.rush_days + " working day(s)"})` : ""}.`; }
  else { revisions = "Changes before you approve the preview are included; after launch, small fixes are free for 30 days."; delivery = r.deliver_by ? `By ${nice(r.deliver_by)}.` : "A preview about 7 working days after we receive your deposit and completed project form."; }
  const total = Number(r.quote_amount), dep = depositOf(r), pct = depositPct(r);
  const items = lines.map((l) => ({ label: String(l.label), amount: Number(l.amount) }));
  const scope = { ref: reference(r.id), customer: r.business ? `${r.name} (${r.business})` : r.name, items, total, deposit: dep, deposit_pct: pct, revisions, delivery };
  const hash = createHash("sha256").update(JSON.stringify({ items, total, dep, revisions, delivery })).digest("hex").slice(0, 20);
  const text = [
    `## Order agreement ${scope.ref}`, `For: ${scope.customer}`, "",
    "## What's included", ...items.map((i) => `- ${i.label}: ${N(i.amount)}`), `- **Total: ${N(total)}**`, "",
    "## Payment", pct >= 100 ? `Paid in full before we start: ${N(total)}.` : `Deposit to start: ${N(dep)} (${pct}%). The rest before we hand over the finished work.`, "",
    "## Changes", revisions, "", "## Delivery", delivery, "",
    "## Cancelling and refunds", "As in our [Refunds and cancellation](/refunds) policy: before work starts you get everything back; after that we refund the work not yet done; if we can't deliver what is agreed here, you get your money back for it.",
  ].join("\n");
  return { ...scope, hash, text };
}

/** Is the current scope accepted? */
export async function scopeStatus(r) {
  if (!needsScope(r)) return { needed: false };
  const s = await buildScope(r);
  const a = r.desk?.scope;
  return { needed: true, hash: s.hash, accepted: Boolean(a && a.hash === s.hash), changed: Boolean(a && a.hash !== s.hash), at: a?.accepted_at || null, via: a?.via || null };
}

/** Records acceptance (the exact text, time, IP and how). Safe to call again: the same scope isn't saved twice. */
export async function acceptScope(id, { ip = "", via = "link", name = "" } = {}) {
  const r = await getRequest(id);
  if (!needsScope(r)) return { ok: true, needed: false };
  const s = await buildScope(r);
  if (r.desk?.scope?.hash === s.hash) return { ok: true, already: true, hash: s.hash };
  const rec = { hash: s.hash, accepted_at: new Date().toISOString(), ip: String(ip).slice(0, 64), via, by: String(name || r.name).slice(0, 80), text: s.text, total: s.total };
  const history = [...(r.desk?.scope_history || []), ...(r.desk?.scope ? [r.desk.scope] : [])].slice(-5);
  await q(`UPDATE customer_requests SET desk = desk || $2::jsonb WHERE id = $1`, [r.id, JSON.stringify({ scope: rec, scope_history: history })]);
  const { addHistory } = await import("./desk.mjs");
  await addHistory(r.id, { what: "note", by: rec.by, text: `Accepted the order agreement (${via === "pay" ? "on the payment page" : "by private link"}, total ${N(s.total)}).` }).catch(() => {});
  return { ok: true, hash: s.hash };
}
