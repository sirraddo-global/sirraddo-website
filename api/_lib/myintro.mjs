// 👤 Telling clients who went live BEFORE My SIRRADDO existed: one email each, sent only when you press the button
// (Settings → Handover), at most 40 per press, within the daily automatic-email cap. Clients whose handover pack went
// out after the launch already have the line in their pack, so they're skipped.
import { q, getRequest, customerEmail, customerEmailConfigured } from "./store.mjs";

export const MY_LAUNCH = "2026-12-15";
export async function dueList() {
  const rows = await q(`SELECT id FROM customer_requests WHERE status = 'won' AND project_stage = 'live' AND COALESCE(auto_sent->>'myintro', '') = ''
    AND COALESCE(auto_sent->>'handover', '') < $1 ORDER BY id`, [MY_LAUNCH]);
  return (await Promise.all(rows.map((x) => getRequest(x.id)))).filter((r) => r && customerEmail(r));
}
export async function sendBatch(max = 40) {
  if (!customerEmailConfigured()) return { sent: 0, left: (await dueList()).length, error: "Customer email isn't set up." };
  const A = await import("./automation.mjs"), P = await import("./autopilot.mjs");
  const list = await dueList();
  let sent = 0, capped = false;
  for (const r of list.slice(0, max)) {
    if (!(await P.mayEmail())) { capped = true; break; }
    const ok = await A.sendOnce(r, "myintro", "New: My SIRRADDO, your orders in one place", A.customerHtml(r, [
      `Your ${r.interest === "Online Store" ? "store" : "website"} now comes with <b>My SIRRADDO</b>: one page with your orders, invoices and payments, your renewal date and your website links.`,
      "To sign in, type this email address and we'll email you a sign-in link. No password needed.",
      "From there you can open Manage my website, request a change, or ask for a new Manage link if you've lost yours.",
    ], { url: `${A.SITE}/my`, label: "Open My SIRRADDO" })).catch(() => false);
    if (ok) sent++;
  }
  return { sent, left: (await dueList()).length, capped };
}
