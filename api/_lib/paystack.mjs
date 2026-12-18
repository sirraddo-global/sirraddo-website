// Paystack: online payment of deposits, balances and renewals.
// Needs PAYSTACK_SECRET_KEY in Netlify. Paystack's webhook (/api/paystack-webhook) and the return page (/pay)
// both record the payment; recordPayment() makes sure it is only counted once.
import { isQuick } from "./graphics.mjs";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import {
  getRequest, addPaymentOnce, ensureBriefToken, ensureDocToken, updateRequest, getSettings, customerEmail,
  customerEmailConfigured, sendCustomerEmail, sendEmail, emailConfigured, reference, esc, q,
} from "./store.mjs";
import { applyRules, emailBriefLink, todayLagos, addYear, daysBetween, SITE } from "./automation.mjs";
import { serviceDue, dueServices, findService, advanceService } from "./services.mjs";
import { buildDoc, balance, naira, depositPct, depositOf } from "./docs.mjs";
import { greetName } from "./names.mjs";
export { depositPct, depositOf };

const API = "https://api.paystack.co";
export const paystackConfigured = () => /^sk_(live|test)_/.test(process.env.PAYSTACK_SECRET_KEY || "");

async function call(path, body) {
  const res = await fetch(API + path, {
    method: body ? "POST" : "GET",
    headers: { Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.status === false) throw new Error(j.message || `Paystack ${res.status}`);
  return j.data;
}

const projectPaid = (r) => (r.payments || []).filter((p) => !p.kind || p.kind === "project").reduce((s, p) => s + Number(p.amount || 0), 0);

// What the customer can pay now, worked out on the server (never trusted from the browser).
// for: "deposit" | "balance" | "renewal" | "" (auto)
export function amountDue(r, want = "") {
  const deposit = r.quote_amount && !projectPaid(r) ? depositOf(r) : 0;
  // After the deposit: the next instalment you set (e.g. 30% when they approve the preview), or the whole balance.
  const fullBal = r.quote_amount != null && projectPaid(r) > 0 ? balance(r) : 0;
  const bal = r.next_payment > 0 && r.next_payment < fullBal ? r.next_payment : fullBal;
  // Renewals can be paid from 60 days before the due date (or any time after it).
  const renewalOpen = r.renewal_amount && r.renewal_due && (r.project_stage === "live" || r.live_on) && daysBetween(todayLagos(), r.renewal_due) <= 60;
  const options = {
    deposit: deposit ? { kind: "project", amount: deposit, label: depositPct(r) >= 100 ? `Payment for your ${r.interest}` : `${depositPct(r)}% deposit for your ${r.interest}` } : null,
    balance: bal > 0 ? { kind: "project", amount: bal, label: bal < fullBal ? `Next instalment for your ${r.interest}` : `Balance for your ${r.interest}` } : null,
    renewal: renewalOpen ? { kind: "renewal", amount: r.renewal_amount, label: `Yearly website renewal (due ${r.renewal_due})`, renewal_due: r.renewal_due } : null,
  };
  // Monthly / yearly services: for = "service-<id>".
  if (/^service-[a-z0-9]{6,16}$/.test(want)) { const s = serviceDue(r, want.slice(8)); return s ? { for: want, ...s } : null; }
  // One-off charges you set in admin (e.g. adding a new product): for = "extra-<id>".
  const extra = (id) => { const x = (r.desk?.extras || []).find((e) => e.id === id && !e.paid && e.amount > 0); return x ? { for: "extra-" + x.id, kind: "extra", amount: x.amount, label: x.label, extra_id: x.id } : null; };
  if (/^extra-[a-z0-9]{4,24}$/.test(want)) return extra(want.slice(6));
  if (want) return options[want] ? { for: want, ...options[want] } : null;
  for (const k of ["deposit", "balance", "renewal"]) if (options[k]) return { for: k, ...options[k] };
  const svc = dueServices(r)[0];
  if (svc) return { for: "service-" + svc.id, ...serviceDue(r, svc.id) };
  const x = (r.desk?.extras || []).find((e) => !e.paid && e.amount > 0);
  return x ? extra(x.id) : null;
}

export const payLink = (r, want = "") => (r.doc_token ? `${SITE}/pay?t=${r.doc_token}${want ? "&for=" + want : ""}` : "");

// Start a payment: returns Paystack's checkout URL.
export async function startPayment(r, due, email) {
  const ref = `SGL${r.id}-${due.for.slice(0, 3).toUpperCase()}-${randomBytes(5).toString("hex")}`;
  const data = await call("/transaction/initialize", {
    email,
    amount: due.amount * 100, // kobo
    currency: "NGN",
    reference: ref,
    callback_url: `${SITE}/pay?t=${r.doc_token}`,
    metadata: {
      request_id: r.id, for: due.for, kind: due.kind, renewal_due: due.renewal_due || null, service_id: due.service_id || null, service_due: due.service_due || null, extra_id: due.extra_id || null,
      custom_fields: [
        { display_name: "Reference", variable_name: "sgl_ref", value: reference(r.id) },
        { display_name: "For", variable_name: "for", value: due.label },
      ],
    },
  });
  return data.authorization_url;
}

export async function verifyPayment(ref) {
  return call(`/transaction/verify/${encodeURIComponent(ref)}`);
}

// Find successful Paystack payments for our orders that were never recorded (the customer closed the page and the
// webhook didn't arrive) and record them now. Safe to run any time: a payment already recorded is skipped.
// ref: check just this one Paystack reference.
export async function syncPayments({ days = 7, ref = "" } = {}) {
  if (!paystackConfigured()) throw new Error("Paystack isn't set up yet (Admin → Settings → Keys).");
  const txs = ref ? [await verifyPayment(String(ref).trim())] : (await call(`/transaction?status=success&perPage=100&from=${new Date(Date.now() - days * 86400000).toISOString()}`)) || [];
  const out = { checked: 0, added: [], notOurs: 0 };
  for (const tx of txs) {
    if (!tx || !/^SGL\d+-/.test(tx.reference || "")) { out.notOurs++; continue; }
    out.checked++;
    const r = await recordPayment(tx).catch((e) => { console.error("sync record failed", tx.reference, e); return null; });
    if (r?.added) out.added.push({ id: r.row.id, name: r.row.name, ref: tx.reference, amount: Math.round(Number(tx.amount) / 100) });
  }
  if (ref && !out.checked) throw new Error(txs[0]?.status && txs[0].status !== "success" ? "That payment is not successful on Paystack (" + txs[0].status + ")." : "That reference isn't one of our order payments (ours start with SGL).");
  return out;
}

// Paystack signs each webhook with HMAC-SHA512 of the raw body using your secret key.
export function validSignature(raw, signature) {
  if (!paystackConfigured() || !signature) return false;
  const expected = createHmac("sha512", process.env.PAYSTACK_SECRET_KEY).update(raw).digest("hex");
  const a = Buffer.from(expected), b = Buffer.from(String(signature));
  return a.length === b.length && timingSafeEqual(a, b);
}

// Record a successful Paystack transaction (from the webhook or the return page). Safe to call twice.
// Returns { row, added } or null if the transaction isn't ours or isn't a success.
export async function recordPayment(tx) {
  if (!tx || tx.status !== "success" || tx.currency !== "NGN") return null;
  const meta = typeof tx.metadata === "string" ? (() => { try { return JSON.parse(tx.metadata); } catch { return {}; } })() : tx.metadata || {};
  const id = Number(meta.request_id);
  if (!Number.isInteger(id) || !/^SGL\d+-/.test(tx.reference || "")) return null;
  const amount = Math.round(Number(tx.amount) / 100);
  if (!(amount > 0)) return null;
  const kind = meta.kind === "renewal" ? "renewal" : meta.kind === "service" ? "service" : meta.kind === "extra" ? "extra" : "project";
  const date = String(tx.paid_at || tx.paidAt || "").slice(0, 10) || todayLagos();
  const svc = kind === "service" ? findService(await getRequest(id), meta.service_id) : null;
  if (kind === "service" && !svc) return null;
  const extraRow = kind === "extra" ? (await getRequest(id))?.desk?.extras?.find((e) => e.id === meta.extra_id) : null;
  if (kind === "extra" && !extraRow) return null;
  const note = kind === "extra" ? `Paystack · ${extraRow.label}` : kind === "service" ? `Paystack · ${svc.name} due ${meta.service_due}` : kind === "renewal" ? `Paystack · renewal${meta.renewal_due ? " due " + meta.renewal_due : ""}` : `Paystack · ${meta.for === "deposit" ? "deposit" : "balance"}`;
  let row = await addPaymentOnce(id, { date, amount, kind, note, ref: tx.reference, ...(svc ? { service_id: svc.id } : {}) });
  if (!row) return { row: await getRequest(id), added: false }; // already recorded
  const changed = { payments: row.payments };
  // A renewal paid online moves the next renewal date on a year (only once, for the due date it was paid for).
  if (kind === "renewal" && meta.renewal_due && row.renewal_due === meta.renewal_due) {
    row = (await updateRequest(id, { renewal_due: addYear(meta.renewal_due) })) || row;
  }
  if (kind === "service" && meta.service_due) row = (await advanceService(id, svc.id, meta.service_due)) || row;
  if (kind === "extra") { await (await import("./productreq.mjs")).extraPaid(id, extraRow.id, tx.reference).catch((e) => console.error("extra paid failed", e)); row = (await getRequest(id)) || row; }
  row = await applyRules(row, changed); // deposit -> won, renewal defaults, stage
  if (kind === "renewal" && row.hosting?.pausedAt && (row.hosting.pauseReason || "renewal") === "renewal") {
    // Paid: switch their website (and email forwarding) back on straight away.
    const { restore } = await import("./golive.mjs");
    row = await restore(id).catch((e) => { console.error("restore after renewal failed", e); return row; });
  }
  if (kind === "project" && row.hosting?.project) {
    // Balance paid: connect their domain now, or bring back a site paused for the unpaid balance.
    const { afterProjectPayment } = await import("./golive.mjs");
    row = (await afterProjectPayment(id).catch((e) => { console.error("after payment hosting failed", e); return null; })) || row;
  }
  const paidProject = projectPaid(row);
  // Quick services (flyers, CVs, Maps listing…) sent their details with the order: no website project form.
  if (!isQuick(row.interest) && !row.brief_token && paidProject > 0 && (!row.quote_amount || paidProject >= depositOf(row))) {
    row = (await ensureBriefToken(id)) || row;
    await emailBriefLink(row);
  }
  // The first payment follows the accepted order agreement: note which payment it was.
  if (row.desk?.scope && !row.desk.scope.payment) await q(`UPDATE customer_requests SET desk = jsonb_set(desk, '{scope,payment}', to_jsonb($2::text)) WHERE id = $1`, [id, String(tx.reference)]).catch(() => {});
  if (row.desk?.package) row = (await (await import("./bulk.mjs")).afterPaid(id).catch((e) => { console.error("package jobs failed", e); return null; })) || row;
  if (row.desk?.print) row = (await (await import("./printing.mjs")).afterPaid(id).catch((e) => { console.error("print paid failed", e); return null; })) || row;
  // Template shop / paid downloads: fully paid → the private download link (emailed, and on the thank-you page).
  if (row.desk?.download) row = (await (await import("./downloads.mjs")).afterPaid(id).catch((e) => { console.error("download link failed", e); return null; })) || row;
  await notifyPayment(row, amount, kind, svc ? svc.name : extraRow ? extraRow.label : meta.for, tx.reference).catch((e) => console.error("payment emails failed", e));
  return { row, added: true };
}

async function notifyPayment(row, amount, kind, forWhat, ref) {
  const what = kind === "renewal" ? "renewal" : kind === "service" || kind === "extra" ? forWhat : forWhat === "deposit" ? "deposit" : "balance";
  const { alertOn } = await import("./alerts.mjs");
  if (emailConfigured() && await alertOn("payment")) {
    await sendEmail(`💳 ${naira(amount)} paid online by ${row.name} (${what}, ${reference(row.id)})`,
      `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5"><p><b>${esc(row.name)}</b> paid <b>${naira(amount)}</b> on Paystack for their ${what} (${esc(row.interest)}, ${reference(row.id)}).</p>
      <p>Paystack reference: ${esc(ref)}. It is recorded in admin and their receipt was emailed${customerEmail(row) ? "" : " (no email on file, so send it on WhatsApp)"}.</p>
      ${row.quote_amount != null ? `<p>Project balance now: ${naira(balance(row))}.</p>` : ""}
      ${row.desk?.print ? `<p><b>Print order${projectPaid(row) >= Number(row.quote_amount || 0) ? " paid in full" : " part-paid (printing waits for full payment)"}.</b> On the board, move it to Printing when you send it to the printer (tap 📄 Order sheet).</p>` : row.desk?.download ? "<p><b>Paid download.</b> Their private download link was made and emailed; nothing to do.</p>" : isQuick(row.interest) ? "<p><b>Quick service paid.</b> The order details, their files and the step-by-step guide are on the request in admin. Start it and keep them posted on WhatsApp.</p>" : what === "balance" && balance(row) === 0 ? "<p><b>Fully paid.</b> Put the site live, mark it Live and send the handover pack.</p>" : ""}
      <p><a href="${SITE}/admin">Open admin</a></p></div>`);
  }
  const to = customerEmail(row);
  if (to && customerEmailConfigured()) {
    const withDoc = (await ensureDocToken(row.id)) || row;
    const doc = buildDoc(withDoc, "receipt", await getSettings());
    if (!doc.error) {
      await sendCustomerEmail(to, doc.subject, `<p style="font-family:Arial,sans-serif">Hello ${esc(greetName(row.name))},</p>
        <p style="font-family:Arial,sans-serif">Thank you for your payment of ${naira(amount)}. Your receipt is below. You can also <a href="${SITE}/doc?t=${withDoc.doc_token}&type=receipt">view, print or save it as a PDF</a>.</p>${doc.html}`);
    }
  }
}

// A "Pay online" button for emails (empty when Paystack isn't set up or nothing is due).
export function payButton(r, want = "") {
  if (!paystackConfigured() || !r.doc_token) return "";
  const due = amountDue(r, want);
  if (!due) return "";
  return `<p style="margin:16px 0"><a href="${payLink(r, due.for)}" style="display:inline-block;background:#D9A21B;color:#13254F;font-family:Arial,sans-serif;font-weight:700;text-decoration:none;padding:12px 18px;border-radius:10px">Pay ${naira(due.amount)} online</a></p>`;
}
