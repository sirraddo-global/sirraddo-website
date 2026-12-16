// SIRRADDO Invoices: the page a business's customer opens from the private link (/i/TOKEN): the quote or invoice
// on the business's own letterhead, with Accept / Pay / "I've paid by transfer", and receipts (/i/TOKEN?r=ID).
// Prints cleanly on A4 (Save as PDF from the phone's Share/Print). No SIRRADDO branding except the free plan's
// small "Made with SIRRADDO Invoices" line.
import { naira } from "./invoices.mjs";

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const dmy = (d) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "");
const br = (s) => esc(s).replace(/\n/g, "<br>");
const qty = (n) => (Number.isInteger(n) ? String(n) : String(n));
const STATE = { open: "Open", accepted: "Accepted", expired: "Expired", cancelled: "Cancelled", paid: "Paid", part: "Part paid", unpaid: "Unpaid", overdue: "Overdue" };
const MADE_WITH = `<p class="made">Made with <a href="https://www.sirraddo.com.ng/invoices" target="_blank" rel="noopener">SIRRADDO Invoices</a></p>`;

const CSS = `
*{box-sizing:border-box}body{margin:0;background:#EEF1F7;font-family:Inter,system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;color:#1B2433;-webkit-text-size-adjust:100%}
.sheet{max-width:820px;margin:16px auto;background:#fff;border-radius:16px;box-shadow:0 8px 28px rgba(19,37,79,.10);overflow:hidden}
.head{display:flex;justify-content:space-between;align-items:center;gap:16px;padding:24px 24px 18px;border-bottom:3px solid #13254F}
.head img{max-height:64px;max-width:46%;object-fit:contain}.lines{text-align:right;font-size:13px;color:#475569;line-height:1.45}.lines b{display:block;font-size:17px;color:#13254F}
.band{display:flex;justify-content:space-between;align-items:center;background:#13254F;color:#fff;padding:12px 24px}.band h1{margin:0;font-size:20px;letter-spacing:.06em;color:#D9A21B}
.band .no{font-weight:600}.tag{display:inline-block;padding:3px 10px;border-radius:99px;font-size:12px;font-weight:700;background:#e2e8f0;color:#334155;margin-left:8px}
.tag.paid,.tag.accepted{background:#dcfce7;color:#166534}.tag.overdue,.tag.expired,.tag.cancelled{background:#fee2e2;color:#991b1b}.tag.part{background:#fef3c7;color:#92400e}
.body{padding:20px 24px}.meta{display:flex;justify-content:space-between;gap:16px;flex-wrap:wrap;font-size:14px}.meta small{color:#64748b;display:block}
table{width:100%;border-collapse:collapse;margin:18px 0 8px;font-size:14px}th{background:#F5F7FB;color:#475569;font-weight:600;text-align:left;padding:9px 8px}
td{padding:9px 8px;border-bottom:1px solid #e2e8f0;vertical-align:top}.r{text-align:right;white-space:nowrap}
.tot{margin-left:auto;max-width:320px;font-size:14px}.tot div{display:flex;justify-content:space-between;padding:5px 0}.tot .big{font-size:18px;font-weight:800;border-top:2px solid #13254F;margin-top:4px;padding-top:8px}
.bal{background:#FEF8E7;border-radius:10px;padding:10px 12px;font-weight:700}.bal.ok{background:#ecfdf3}
.box{background:#F5F7FB;border-radius:12px;padding:14px;margin-top:16px;font-size:14px;line-height:1.5}.box b{color:#13254F}
.notes{white-space:pre-wrap;font-size:13px;color:#475569;margin-top:14px}.foot{padding:12px 24px 18px;border-top:1px solid #e2e8f0;text-align:center;font-size:12px;color:#64748b}
.made{font-size:11px;color:#94a3b8;margin:6px 0 0}.made a{color:#94a3b8}
.actions{max-width:820px;margin:0 auto 24px;padding:0 12px;display:grid;gap:10px}
.btn{display:block;width:100%;padding:14px;border-radius:12px;border:0;font:inherit;font-weight:700;font-size:16px;text-align:center;cursor:pointer;text-decoration:none}
.go{background:#13254F;color:#fff}.gold{background:#D9A21B;color:#13254F}.ghost{background:#fff;color:#13254F;border:1.5px solid #13254F}
form.card{background:#fff;border-radius:14px;padding:14px;display:grid;gap:10px}input{font:inherit;padding:12px;border:1px solid #cbd5e1;border-radius:10px;width:100%}
.msg{padding:12px;border-radius:10px;background:#ecfdf3;color:#166534;font-weight:600}.err{background:#fee2e2;color:#991b1b}
.copy{position:fixed;inset:0;display:flex;align-items:center;justify-content:center;pointer-events:none;font-size:150px;font-weight:900;color:rgba(148,163,184,.16);transform:rotate(-24deg)}
@media (max-width:560px){.head{flex-direction:column;align-items:flex-start}.lines{text-align:left}.body,.head,.band{padding-left:16px;padding-right:16px}th:nth-child(2),td:nth-child(2){display:none}}
@media print{body{background:#fff}.sheet{box-shadow:none;margin:0;border-radius:0;max-width:none}.actions,.noprint{display:none!important}@page{size:A4;margin:12mm}}`;

function shell(title, inner) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow">
<title>${esc(title)}</title><style>${CSS}</style></head><body>${inner}</body></html>`;
}

function letterhead(b) {
  const ls = String(b.letterhead || b.name || "").split("\n").filter(Boolean);
  return `<div class="head">${b.logo_url ? `<img src="${esc(b.logo_url)}" alt="${esc(b.name)}">` : `<div></div>`}
  <div class="lines"><b>${esc(ls[0] || b.name)}</b>${ls.slice(1).map(esc).join("<br>")}</div></div>`;
}
const footer = (b, pro) => `<div class="foot">${b.footer ? br(b.footer) : ""}${pro ? "" : MADE_WITH}</div>`;
function bankBox(b) {
  const k = b.bank || {};
  if (!k.number) return "";
  return `<div class="box"><b>Pay by bank transfer</b><br>${esc(k.bank)} · <b>${esc(k.number)}</b><br>${esc(k.name || b.name)}</div>`;
}

export function docPage({ b, v, pro, msg = "", err = "", payOnline = false }) {
  const isQ = v.kind === "quote";
  const title = isQ ? "QUOTATION" : "INVOICE";
  const rows = v.items.map((i) => `<tr><td>${esc(i.desc)}</td><td class="r">${qty(i.qty)}</td><td class="r">${naira(i.price)}</td><td class="r">${naira(Math.round(i.qty * i.price))}</td></tr>`).join("");
  const c = v.customer || {};
  const open = !isQ && v.state !== "cancelled" && v.balance > 0;
  const tot = `<div class="tot">
    <div><span>Subtotal</span><span>${naira(v.subtotal)}</span></div>
    ${v.discount ? `<div><span>Discount</span><span>-${naira(v.discount)}</span></div>` : ""}
    ${v.vat ? `<div><span>VAT (${v.vat_pct}%)</span><span>${naira(v.vat)}</span></div>` : ""}
    <div class="big"><span>Total</span><span>${naira(v.total)}</span></div>
    ${!isQ && v.paid ? `<div><span>Paid</span><span>${naira(v.paid)}</span></div><div class="bal ${v.balance ? "" : "ok"}"><span>${v.balance ? "Balance to pay" : "Fully paid ✓"}</span><span>${v.balance ? naira(v.balance) : ""}</span></div>` : ""}
  </div>`;
  const pays = !isQ && v.payments.length
    ? `<div class="box noprint"><b>Payments received</b><br>${v.payments.map((p) => `${dmy(p.paid_on)} · ${naira(p.amount)} · <a href="?r=${p.id}">Receipt ${esc(p.receipt)}</a>`).join("<br>")}</div>` : "";
  const actions = [];
  if (isQ && v.state === "open") actions.push(`<form class="card" onsubmit="go(this,'accept');return false"><button class="btn go" type="submit">✓ Accept this quote</button><p class="made" style="margin:0">Accepting turns it into an invoice you can pay.</p></form>`);
  if (isQ && v.invoice_token) actions.push(`<a class="btn go" href="/i/${esc(v.invoice_token)}">Open the invoice</a>`);
  if (open && payOnline) actions.push(`<form class="card" onsubmit="go(this,'pay');return false"><b>Pay online (card, transfer, USSD)</b><input name="email" type="email" required placeholder="Your email (for the Paystack receipt)"><input name="amount" inputmode="decimal" placeholder="Amount (₦), leave empty for ${esc(naira(v.balance))}"><button class="btn gold" type="submit">Pay ${esc(naira(v.balance))}</button></form>`);
  if (open && b.bank?.number) actions.push(`<form class="card" onsubmit="go(this,'claim');return false"><b>Paid by bank transfer?</b> Let ${esc(b.name)} know so they can confirm it.<input name="amount" inputmode="decimal" required placeholder="Amount you sent (₦)"><input name="name" placeholder="Name on the transfer"><button class="btn ghost" type="submit">I've paid</button></form>`);
  actions.push(`<button class="btn ghost" onclick="print()">⬇ Save as PDF / Print</button>`);
  const script = `<script>
async function go(f, action){ var b=f.querySelector('button'); b.disabled=true; var d=Object.fromEntries(new FormData(f)); d.action=action; d.t=${JSON.stringify(v.token)};
 try{ var r=await fetch('/api/inv',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(d)}); var j=await r.json();
  if(!r.ok) throw new Error(j.error||'Please try again');
  if(j.url){ location.href=j.url; return false; }
  location.href=location.pathname+'?done='+action; }catch(e){ alert(e.message); b.disabled=false; } return false; }
</script>`;
  return shell(`${title} ${v.number} · ${b.name}`, `
${msg ? `<div class="actions" style="margin-top:12px"><div class="msg">${esc(msg)}</div></div>` : ""}${err ? `<div class="actions" style="margin-top:12px"><div class="msg err">${esc(err)}</div></div>` : ""}
<div class="sheet">${letterhead(b)}
<div class="band"><h1>${title}</h1><span class="no">${esc(v.number)}<span class="tag ${v.state}">${STATE[v.state] || ""}</span></span></div>
<div class="body"><div class="meta"><div><small>${isQ ? "For" : "Bill to"}</small><b>${esc(c.name)}</b>${c.address ? "<br>" + br(c.address) : ""}${c.phone ? "<br>" + esc(c.phone) : ""}</div>
<div style="text-align:right"><small>Date</small>${dmy(v.issued_on)}${v.due_on ? `<small style="margin-top:6px">${isQ ? "Valid until" : "Due"}</small>${dmy(v.due_on)}` : ""}</div></div>
<table><thead><tr><th>Item</th><th class="r">Qty</th><th class="r">Price</th><th class="r">Amount</th></tr></thead><tbody>${rows}</tbody></table>
${tot}${open ? bankBox(b) : ""}${pays}${v.notes ? `<div class="notes">${esc(v.notes)}</div>` : ""}${b.terms ? `<div class="notes">${esc(b.terms)}</div>` : ""}</div>
${footer(b, pro)}</div>
<div class="actions">${actions.join("")}</div>${script}`);
}

export function receiptPage({ b, v, p, copy, pro }) {
  const paidSoFar = v.payments.filter((x) => x.paid_on < p.paid_on || (x.paid_on === p.paid_on && x.id <= p.id)).reduce((s, x) => s + x.amount, 0);
  const left = Math.max(0, v.total - paidSoFar);
  const c = v.customer || {};
  return shell(`Receipt ${p.receipt} · ${b.name}`, `${copy ? `<div class="copy">COPY</div>` : ""}
<div class="sheet">${letterhead(b)}
<div class="band"><h1>RECEIPT</h1><span class="no">${esc(p.receipt)}${copy ? " · COPY" : ""}</span></div>
<div class="body"><p style="margin:0;color:#64748b">Amount received</p><p style="font-size:34px;font-weight:800;margin:4px 0 16px">${naira(p.amount)}</p>
<table><tbody>
<tr><td>Date</td><td class="r">${dmy(p.paid_on)}</td></tr>
<tr><td>Received from</td><td class="r"><b>${esc(c.name)}</b></td></tr>
<tr><td>For</td><td class="r">Invoice ${esc(v.number)}</td></tr>
${p.reference ? `<tr><td>Reference</td><td class="r">${esc(p.reference)}</td></tr>` : ""}
<tr><td>Invoice total</td><td class="r">${naira(v.total)}</td></tr>
${paidSoFar !== p.amount ? `<tr><td>Paid so far (with this)</td><td class="r">${naira(paidSoFar)}</td></tr>` : ""}
</tbody></table>
<div class="bal ${left ? "" : "ok"}" style="display:flex;justify-content:space-between"><span>${left ? "Balance to pay" : "Fully paid ✓"}</span><span>${left ? naira(left) : ""}</span></div>
<p style="margin-top:18px;color:#64748b">Thank you.</p></div>
${footer(b, pro)}</div>
<div class="actions"><button class="btn ghost" onclick="print()">⬇ Save as PDF / Print</button><a class="btn ghost" href="?">Back to the invoice</a></div>`);
}

export function notFoundPage() {
  return shell("Not found", `<div class="sheet"><div class="body"><h1 style="color:#13254F">This link is not valid</h1><p>Please ask the business for a new link.</p></div></div>`);
}
