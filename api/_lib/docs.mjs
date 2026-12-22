// Invoices and receipts. One builder for the web page (/doc?t=...), the customer email and printing.
import { SITE_URL } from "../../site.config.mjs";
// Uses inline styles so the same HTML looks right in email apps.
import { esc } from "./store.mjs";
import { emailAllowance } from "./brief-schema.mjs";
import { QUICK_NAMES } from "./graphics.mjs";
const QUICK_NAMES_SET = new Set(QUICK_NAMES);

// Looking after a Google Business Profile: a guide the owner follows themselves (WhatsApp from the checklist,
// and in the handover pack). We guide them; we don't ask to be added as a Manager.
export const GBP_SETUP = [
  "Business info: the name exactly as on the signboard (never add keywords like \"Best … in Ibadan\": Google can suspend it), the most specific main category plus 2–3 extra ones, address or service area, phone, opening hours, and the website address.",
  "Description: the one from the website text (no links or prices).",
  "Photos: logo, cover photo, the outside of the shop (so people recognise it on Maps), inside, products and team. At least 10 real photos, no stock photos.",
  "Products or services: the top 5–10, each with a photo, price and a link to its page on the website.",
  "Attributes: tick what's true (delivery, online payments, wheelchair access, women-owned…).",
  "Review link: Home → \"Ask for reviews\" → copy the link and share it with happy customers on WhatsApp.",
];
export const GBP_MONTHLY = [
  "Reply to every new Google review, good or bad, politely and within a few days.",
  "Add one post a month: a new product, an offer or holiday hours.",
  "Keep opening hours right, especially before public holidays and festive seasons.",
  "Look at Performance: searches, calls, direction requests and website clicks.",
];
export const GBP_NEVER = "Never write reviews yourself or pay for fake ones, and never remove the owner or change the address to one that isn't verified.";

export const COMPANY = {
  name: "SIRRADDO GLOBAL LIMITED",
  rc: "RC 9939920",
  tin: "TIN 2623092457685",
  // CAMA 2020 s.304: business letters show the directors' names (CAC enforcing from 1 Aug 2026).
  directors: "Ridwan ADEYEMO",
  address: "Ibadan, Oyo State, Nigeria",
  phone: "+234 901 165 3172",
  email: "info@sirraddo.com.ng",
  invoiceEmail: "invoices@sirraddo.com.ng", // on invoices and renewal invoices
  receiptEmail: "receipts@sirraddo.com.ng", // on receipts
};

export const naira = (n) => (n == null || n === "" ? "-" : "₦" + Number(n).toLocaleString("en-NG"));
const niceDate = (d) => {
  try {
    return new Date(String(d).slice(0, 10) + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  } catch {
    return String(d);
  }
};
const payments = (r) => (Array.isArray(r.payments) ? r.payments : []);
const paid = (r, kind) => payments(r).filter((p) => !kind || p.kind === kind).reduce((s, p) => s + Number(p.amount || 0), 0);
export const projectPaid = (r) => payments(r).filter((p) => !p.kind || p.kind === "project").reduce((s, p) => s + Number(p.amount || 0), 0);
// The deposit to start: 70% unless you set another share for this job (instalments, e.g. 50%).
export const depositPct = (r) => (Number.isInteger(r?.deposit_pct) && r.deposit_pct >= 10 && r.deposit_pct <= 100 ? r.deposit_pct : 70);
export const depositOf = (r) => (r?.quote_amount ? Math.round(r.quote_amount * depositPct(r) / 100) : 0);
export const balance = (r) => (r.quote_amount == null ? null : Math.max(0, r.quote_amount - projectPaid(r)));

export const DOC_TYPES = ["invoice", "receipt", "renewal", "handover", "service", "credit"];

export const DEFAULT_HANDOVER_TERMS = "Small fixes to text and photos are free for 30 days after your website goes live. After that, tell us what you'd like changed and we'll quote it before we start. Your yearly renewal keeps your domain, hosting, SSL certificate, business email and backups running. Everyday details (prices, opening hours, numbers, a notice, reviews) you change yourself with your Manage link. From time to time we improve your website at no cost and email you what changed.";

// Approved 17 Dec 2026 (legal-drafts.md §17): on a free name.sirraddo.com.ng address there's no domain or business email.
const RENEWAL_SENTENCE = "Your yearly renewal keeps your domain, hosting, SSL certificate, business email and backups running.";
const FREE_RENEWAL_SENTENCE = "Your yearly renewal keeps your free web address, hosting, SSL certificate and backups running.";
export const policyFor = (text, freeAddr) => (freeAddr ? String(text).replace(RENEWAL_SENTENCE, FREE_RENEWAL_SENTENCE) : String(text));

const letterhead = () => `
  <table role="presentation" style="width:100%;border-collapse:collapse;border-bottom:3px solid #D9A21B;">
    <tr>
      <td style="padding:0 0 10px;vertical-align:top;">
        <div style="font-weight:900;font-size:28px;letter-spacing:-1px;line-height:1;"><span style="color:#13254F">SI</span><span style="color:#D9A21B">RR</span><span style="color:#13254F">A</span><span style="color:#D9A21B">DD</span><span style="color:#13254F">O</span></div>
        <div style="font-weight:700;font-size:9px;letter-spacing:5px;color:#13254F;margin-top:4px;">GLOBAL LIMITED</div>
      </td>
      <td style="padding:0 0 10px;text-align:right;font-size:12px;line-height:1.45;vertical-align:top;">
        <b>${COMPANY.name}</b><br>${COMPANY.rc} · ${COMPANY.tin}<br>${esc(COMPANY.address)}<br>${COMPANY.phone} · ${COMPANY.email}
      </td>
    </tr>
  </table>`;
const footNote = `<p style="margin-top:28px;font-size:12px;color:#4A5568;border-top:1px solid #E1E6EF;padding-top:8px;">${COMPANY.name} is a private company limited by shares, registered with the Corporate Affairs Commission of Nigeria (${COMPANY.rc}). Registered office: ${esc(COMPANY.address)}. Director: ${COMPANY.directors}.</p>`;

// Everything the customer needs once their site is live. Passwords are never in here: they go privately on WhatsApp.
// The handover details: what you typed wins; anything left empty is filled from what the admin already knows
// (the Go live domain and email set-up, your usual registrar, go-live date + 1 year). Mirrored in admin.js.
export function handoverAuto(r, settings = {}) {
  const typed = r.handover || {};
  const host = r.hosting || {};
  const mail = host.email || {};
  // A free name.sirraddo.com.ng address: nothing was bought, so no registrar or domain expiry.
  const freeSub = Boolean(host.sub) || /\.sirraddo\.com\.ng$/i.test(host.domain || typed.domain || "");
  const ours = typed.domain_by !== "customer" && !freeSub;
  const auto = {
    domain: host.domain || "",
    registrar: ours ? settings.default_registrar || "" : "",
    domain_expires: ours && r.live_on ? plusYear(r.live_on) : "",
    emails: host.domain && mail.locals?.length ? mail.locals.map((l) => `${l}@${host.domain}`).join("\n") : "",
    inbox: mail.to || "",
    email_routes: host.domain ? Object.entries(mail.routes || {}).filter(([l]) => (mail.locals || []).includes(l)).map(([l, to]) => `${l}@${host.domain} → ${to}`).join("\n") : "",
    gbp_owner: r.brief_wants?.gbp_gmail || "",
  };
  const out = { ...typed };
  for (const [k, v] of Object.entries(auto)) if (!String(out[k] ?? "").trim() && v) out[k] = v;
  // A free address has no mailboxes, so the pack never talks about logins or passwords.
  if (freeSub) out.has_logins = false;
  return out;
}
function plusYear(d) {
  const t = new Date(String(d).slice(0, 10) + "T12:00:00Z");
  t.setUTCFullYear(t.getUTCFullYear() + 1);
  return t.toISOString().slice(0, 10);
}

function handoverDoc(r, settings) {
  const h = handoverAuto(r, settings);
  // Free name.sirraddo.com.ng address: nothing was bought, so no domain to own, transfer or renew.
  const freeAddr = Boolean(r.hosting?.sub) || /\.sirraddo\.com\.ng$/i.test(r.hosting?.domain || h.domain || "");
  const year = new Date().getFullYear();
  const number = `SGL-HND-${year}-${String(r.id).padStart(4, "0")}`;
  const td = "padding:9px 6px;border-bottom:1px solid #E1E6EF;vertical-align:top;";
  const row = (label, value) => (value ? `<tr><th style="${td}text-align:left;width:38%;color:#13254F">${esc(label)}</th><td style="${td}overflow-wrap:anywhere;word-break:break-word">${value}</td></tr>` : "");
  const link = (u) => `<a href="${esc(u)}" style="color:#13254F;font-weight:700">${esc(String(u).replace(/^https?:\/\//, "").replace(/\/$/, ""))}</a>`;
  const emails = String(h.emails || "").split(/[\n,]+/).map((e) => e.trim()).filter(Boolean);
  const section = (title, rows) => (rows.join("") ? `<h2 style="font-size:17px;color:#13254F;margin:22px 0 6px">${title}</h2><table style="width:100%;border-collapse:collapse">${rows.join("")}</table>` : "");
  const html = `
<div style="font-family:Inter,Arial,Helvetica,sans-serif;color:#1B2433;font-size:15px;line-height:1.5;max-width:720px;margin:0 auto;">
  ${letterhead()}
  <h1 style="font-size:26px;color:#13254F;margin:18px 0 4px;letter-spacing:1px;">WEBSITE HANDOVER</h1>
  <p style="margin:0 0 14px;color:#4A5568">${esc(r.name)}${r.business ? " · " + esc(r.business) : ""} · No. ${number} · ${niceDate(new Date().toISOString())}</p>
  <p>Congratulations, your website is live! Keep this page: it has everything you need to know about your website.</p>
  ${section("Your website", [
    row("Website", link(r.website_url)),
    row("Went live", r.live_on ? niceDate(r.live_on) : ""),
    row("Package", esc(r.interest)),
    row("Your pages", (r.page_names || []).map(esc).join(" · ")),
  ])}
  ${section("Domain name", [
    row("Domain", h.domain ? esc(h.domain) : ""),
    row("Registered with", h.registrar ? esc(h.registrar) : ""),
    row("Registered until", h.domain_expires ? niceDate(h.domain_expires) : ""),
  ])}
  ${section("Business email", [
    row(emails.length > 1 ? "Addresses" : "Address", emails.map(esc).join("<br>")),
    row("Emails arrive in", h.inbox && emails.length ? `${esc(h.inbox)}<br><span style="color:#4A5568;font-size:13px">Messages sent to your business address come straight to this inbox, so there's nothing new to log in to.</span>` : ""),
    row("Except", h.email_routes && emails.length ? String(h.email_routes).split("\n").map(esc).join("<br>") : ""),
    row("Read your email at", h.webmail ? link(h.webmail) : ""),
    row("Replying", h.inbox && emails.length && !h.webmail ? `When you reply, the email goes out from ${esc(h.inbox)}.` : ""),
    row("More addresses", emailAllowance(r.interest) > emails.length && emails.length ? `Your package includes ${emailAllowance(r.interest)}. You can have ${emailAllowance(r.interest) - emails.length} more at no extra cost: just tell us the names (for example sales@).` : ""),
  ])}
  ${r.interest === "Online Store" ? section("Your online store", [
    row("Pay online", r.shop?.online ? "ON: customers pay by card, transfer or USSD, straight into your own Paystack account." : r.brief_wants?.paystack === "Please help me set one up" && !h.whatsapp_only ? "Being set up: as soon as Paystack approves your account, we switch on online payment. Until then customers order on WhatsApp." : "Customers order on WhatsApp. We can switch on online payment (into your own Paystack account) any time."),
    row("Test it yourself", r.shop?.online ? "Now and then (and after any change to your Paystack), buy your cheapest item on your own website with a small amount and check it appears in Paystack → Transactions and the order email arrives. You can refund yourself in Paystack." : ""),
    row("Your Paystack account", r.shop?.online ? `It's yours, in your name: log in at ${link("https://dashboard.paystack.com")}${h.paystack_email ? " with " + esc(h.paystack_email) : ""} to see every payment and your payouts to your bank. We never hold your money. Never share your Paystack password or secret key with anyone.` : ""),
    row("Delivery fee", r.shop?.online && r.shop?.deliveryFee ? naira(r.shop.deliveryFee) + " (added at checkout)" : ""),
    row("Order alerts go to", esc(r.shop?.notify || r.brief?.order_alerts || r.email || "")),
  ]) : ""}
  ${r.website_url ? section("Found on Google", [
    row("Google Business Profile", h.gbp_done || h.gbp_owner ? `${h.gbp_done ? "Set up" : "Being set up"}${h.gbp_owner ? `, owned by ${esc(h.gbp_owner)}` : ""}. Manage it at ${link("https://business.google.com")} or in the Google Maps app with that Gmail. Keep it strong:<br><b>Once:</b><ol style="margin:4px 0 6px 18px;padding:0">${GBP_SETUP.map((t) => `<li>${esc(t)}</li>`).join("")}</ol><b>Every month:</b><ul style="margin:4px 0 6px 18px;padding:0">${GBP_MONTHLY.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>${esc(GBP_NEVER)}` : ""),
    row("Google Search", r.hosting?.google?.step === "done" ? `Your website has been submitted to Google (Search Console), so Google can find every page. ${r.hosting?.google?.owners?.some((o) => o === String(h.gbp_owner || r.email || "").toLowerCase()) ? `You can see how people find you at ${link("https://search.google.com/search-console")} with ${esc(h.gbp_owner || r.email)}.` : ""}` : ""),
    row("Your sitemap", link(r.website_url.replace(/\/$/, "") + "/sitemap.xml")),
    row("Next step", h.gbp_done ? "" : "Add your business to Google Business Profile (free) with your website link, so you show up on Google Maps. Ask us if you'd like help."),
  ]) : ""}
  ${(r.checklist || []).length ? section("Handover checklist", r.checklist.map((i) => row(i.done ? "✓ Done" : "⏳ In progress", esc(i.label)))) : ""}
  ${section("What belongs to you", [
    row("Yours to keep", freeAddr
      ? "Your logo, photos and website text belong to you. If you ever move to another provider, we give you a copy of your website files."
      : "Your domain name, logo, photos and website text belong to you. If you ever move to another provider, we give you the domain transfer code and a copy of your website files."),
    row("Your web address", freeAddr ? "Your free address is part of our sirraddo.com.ng domain, so it can't be transferred. You can switch to your own domain (e.g. yourbusiness.com.ng) any time: just ask us." : ""),
    row("Your logo and photos", (r.files || []).map((f) => `<a href="${esc(f.url)}" style="color:#13254F">${esc(f.name)}</a>`).join("<br>")),
  ])}
  ${r.quote_amount != null ? section("Payments", [
    row("Paid", `${naira(projectPaid(r))} for your ${esc(r.interest)}: paid in full. A receipt was emailed for each payment; ask us if you need a copy.`),
  ]) : ""}
  ${h.has_logins ? section("Logins", [row("Passwords", "For your safety, we send passwords privately on WhatsApp, never by email. Please change each password the first time you log in, and don't share it.")]) : section("Changes to your website", [row("How", `There's no website login to remember. Everyday details (${r.interest === "Online Store" ? "prices, stock, sold-out items, " : ""}hours, numbers, a notice, reviews) you change yourself with your private Manage link below. For new products, pages, photos or text, use your Request a change link or WhatsApp us: we send you a preview with the changes, and they go live when you tap "Put these changes live". Your Manage link also has your referral link: for each business you send us that pays for a website, you get ${esc(settings.referral_reward || "₦5,000 off your next renewal")}.`)])}
  ${r.website_url && r.doc_token ? `<h2 style="font-size:17px;color:#13254F;margin:22px 0 6px">Your website's QR code</h2>
  <div style="display:flex;gap:16px;align-items:center;flex-wrap:wrap;margin:0 0 10px"><img src="${SITE_URL}/doc?t=${encodeURIComponent(r.doc_token)}&amp;qr=1" alt="QR code that opens ${esc(r.website_url)}" width="160" height="160" style="border:1px solid #E1E6EF;border-radius:10px">
  <div style="flex:1;min-width:200px"><p style="margin:0 0 8px">Anyone who scans it with their phone camera opens <b>${esc(r.website_url.replace(/^https?:\/\//, "").replace(/\/$/, ""))}</b>. Print it on flyers, receipts, business cards, your shop door or counter, and add it to your WhatsApp status.</p>
  <a href="${SITE_URL}/doc?t=${encodeURIComponent(r.doc_token)}&amp;qr=1&amp;dl=1" style="display:inline-block;background:#13254F;color:#fff;font-weight:700;padding:10px 14px;border-radius:10px;text-decoration:none">Download the QR code</a></div></div>` : ""}
  ${section("Renewal", [
    row("Yearly renewal", r.renewal_amount ? naira(r.renewal_amount) : ""),
    row("Next renewal due", r.renewal_due ? niceDate(r.renewal_due) : ""),
    row("What it covers", freeAddr ? "Your free web address, hosting, SSL certificate (the padlock) and backups. We remind you before it is due." : "Domain, hosting, SSL certificate (the padlock), business email and backups. We remind you before it is due."),
  ])}
  ${r.hosting?.statsKey && !r.hosting?.reportsOff ? section("Your monthly report", [row("Visitors", "On the 1st of every month we email you how many people visited your website, which pages they looked at and how many tapped WhatsApp.")]) : ""}
  ${section("Changes and support", [row("Our policy", esc(policyFor(settings.handover_terms || DEFAULT_HANDOVER_TERMS, freeAddr))), r.manage_link ? row(r.interest === "Online Store" ? "Manage my store" : "Manage my website", `<a href="${esc(r.manage_link)}">Your private link</a>: ${r.interest === "Online Store" ? "change prices, set how many you have in stock (paid online orders take it down; at 0 it shows Sold out), mark items sold out, " : ""}update your hours and numbers, change your slogan, add a short notice, and choose which customer reviews show on your website. Your website updates within a minute. Keep it private.`) : "", row("Improvements", "From time to time we improve all the websites we build (new features, better looks). Your text, photos, prices and colours stay the same, and we email you what changed. Prefer to approve first? Choose Ask me first under Website improvements in your Manage link. Don't like a change? Tell us and we'll adjust it for free."),
    r.change_link ? row("Request a change", `<a href="${esc(r.change_link)}">Your private change request link</a> (keep it; send text and photos any time)`) : "", row("My SIRRADDO", `All your orders, invoices, renewal date and website links in one place: <a href="${SITE_URL}/my">${SITE_URL.replace(/^https?:\/\//, "")}/my</a>. Sign in with this email address: we email you a sign-in link, no password needed.`), row("Contact us", `WhatsApp ${COMPANY.phone} · ${COMPANY.email}`)])}
  <h2 style="font-size:17px;color:#13254F;margin:22px 0 6px">Getting more customers from your website</h2>
  <ul style="margin:0 0 10px;padding-left:20px">
    <li>Put your website link on your WhatsApp profile, status and social media bios.</li>
    <li>Ask happy customers to leave a review on your website and on your Google Business Profile.</li>
    <li>Keep your prices, stock, hours and phone number up to date with your Manage link, so your site stays correct.</li>
  </ul>
  ${h.notes ? `<p style="background:#FFF8E6;border-left:4px solid #D9A21B;padding:10px 12px">${esc(h.notes).replace(/\n/g, "<br>")}</p>` : ""}
  <h2 style="font-size:17px;color:#13254F;margin:22px 0 6px">Need help?</h2>
  <p style="margin:0 0 10px">WhatsApp or call ${esc(COMPANY.phone)} · ${esc(COMPANY.email)}. Please quote No. ${number}.</p>
  ${footNote}
</div>`;
  return { title: "WEBSITE HANDOVER", number, subject: `Your website is live: handover pack ${number}`, html };
}

// Returns { title, number, subject, html } or { error } if the document can't be made yet.
export function buildDoc(r, type, settings = {}) {
  const docEmail = type === "receipt" ? COMPANY.receiptEmail : type === "invoice" || type === "renewal" ? COMPANY.invoiceEmail : COMPANY.email;
  if (type === "handover") {
    if (r.quote_amount == null || balance(r) > 0) return { error: "The handover pack unlocks once the balance is paid" };
    if (!r.website_url) return { error: "Add their website address first" };
    return handoverDoc(r, settings);
  }
  const year = new Date().getFullYear();
  const num = String(r.id).padStart(4, "0");
  let title, number;
  const rows = [];
  const totals = [];
  if (type === "invoice") {
    if (r.quote_amount == null) return { error: "Add a quote first" };
    title = "INVOICE";
    number = r.desk?.invoice_no || `SGL-INV-${year}-${num}`; // numbered in sequence (accounts.mjs) when first issued
    // Quick orders: the service and each add-on (and any discount) on its own line; websites: the package line.
    const L = Array.isArray(r.desk?.lines) && r.desk.lines.length ? r.desk.lines : null;
    if (L) for (const l of L) rows.push([l.label, l.amount]);
    else rows.push([QUICK_NAMES_SET.has(r.interest) ? r.interest : `${r.interest} — design and setup, first year of domain, hosting, SSL and business email included`, r.quote_amount]);
    // VAT (only when switched on in Money → Invoices & VAT when this invoice was first issued): shown inside the total.
    if (r.desk?.vat?.rate) { const v = Math.round(r.quote_amount * r.desk.vat.rate / (100 + r.desk.vat.rate)); totals.push(["Amount before VAT", r.quote_amount - v], [`VAT ${r.desk.vat.rate}% (included)`, v]); }
    totals.push(["Total", r.quote_amount]);
    const pp = projectPaid(r);
    if (!pp) totals.push([`Deposit to start (${depositPct(r)}%)`, depositOf(r)]);
    else if (r.next_payment > 0 && r.next_payment < balance(r)) totals.push(["Next instalment due", r.next_payment]);
    else totals.push(["Paid so far", pp]);
    totals.push(["Balance due", balance(r)]);
  } else if (type === "renewal") {
    if (!r.renewal_amount) return { error: "Add the renewal amount first" };
    title = "INVOICE";
    number = `SGL-REN-${year}-${num}`;
    rows.push([`Yearly renewal — domain, hosting, SSL, business email and backups${r.renewal_due ? ` (due ${niceDate(r.renewal_due)})` : ""}`, r.renewal_amount]);
    totals.push(["Amount due", r.renewal_amount]);
  } else if (type === "service") {
    // Monthly / yearly service fee (dedicated database, custom system hosting…): settings.sid picks which one.
    const s = (Array.isArray(r.services) ? r.services : []).find((x) => x.id === settings.sid);
    if (!s) return { error: "Not found" };
    title = "INVOICE";
    number = `SGL-SVC-${year}-${num}-${String(s.next_due).replace(/-/g, "")}`;
    rows.push([`${s.name} — ${s.period === "yearly" ? "yearly" : "monthly"} fee (due ${niceDate(s.next_due)})`, s.amount]);
    totals.push(["Amount due", s.amount]);
  } else if (type === "credit") {
    // A credit note for a refund (accounts.mjs makes one per refund); settings.cn picks which one.
    const cn = (Array.isArray(r.desk?.credit_notes) ? r.desk.credit_notes : []).find((x) => x.no === settings.cn) || (r.desk?.credit_notes || [])[0];
    if (!cn) return { error: "Not found" };
    title = "CREDIT NOTE";
    number = cn.no;
    rows.push([`Refund against invoice ${cn.invoice_no}${cn.reason ? `: ${cn.reason}` : ""} (paid back ${niceDate(cn.date)})`, -cn.amount]);
    if (r.desk?.vat?.rate) { const v = Math.round(cn.amount * r.desk.vat.rate / (100 + r.desk.vat.rate)); totals.push([`VAT ${r.desk.vat.rate}% included`, -v]); }
    totals.push(["Total credited", -cn.amount]);
  } else if (type === "receipt") {
    if (!payments(r).length) return { error: "Record a payment first" };
    title = "RECEIPT";
    number = `SGL-RCT-${year}-${num}-${payments(r).length}`;
    for (const p of payments(r)) {
      const svcName = p.kind === "service" ? ((Array.isArray(r.services) ? r.services : []).find((x) => x.id === p.service_id)?.name || "Service") : "";
      rows.push([`${niceDate(p.date)} — ${p.refund ? "Refund paid back to you" : p.kind === "renewal" ? "Renewal payment" : p.kind === "service" ? `${svcName} payment` : `Payment for ${r.interest}${Array.isArray(r.desk?.lines) && r.desk.lines.length > 1 ? ` (${r.desk.lines.map((l) => l.label).join(" + ")})` : ""}`}${p.note ? ` (${p.note})` : ""}`, p.amount]);
    }
    totals.push(["Total received", paid(r)]);
    if (r.quote_amount != null) totals.push(["Project balance", balance(r)]);
  } else return { error: "Unknown document" };

  const td = "padding:9px 6px;border-bottom:1px solid #E1E6EF;vertical-align:top;";
  const right = "text-align:right;white-space:nowrap;";
  const bank = settings.account_number
    ? `<p style="margin:12px 0"><b>Pay to:</b> ${esc(settings.account_name || COMPANY.name)} · ${esc(settings.bank_name || "")} · <b>${esc(settings.account_number)}</b></p>`
    : `<p style="margin:12px 0"><b>Payment:</b> bank transfer to ${COMPANY.name}. Account details are sent on WhatsApp.</p>`;
  const lastTotal = totals.length - 1;
  const html = `
<div style="font-family:Inter,Arial,Helvetica,sans-serif;color:#1B2433;font-size:15px;line-height:1.5;max-width:720px;margin:0 auto;">
  <table role="presentation" style="width:100%;border-collapse:collapse;border-bottom:3px solid #D9A21B;">
    <tr>
      <td style="padding:0 0 10px;vertical-align:top;">
        <div style="font-weight:900;font-size:28px;letter-spacing:-1px;line-height:1;"><span style="color:#13254F">SI</span><span style="color:#D9A21B">RR</span><span style="color:#13254F">A</span><span style="color:#D9A21B">DD</span><span style="color:#13254F">O</span></div>
        <div style="font-weight:700;font-size:9px;letter-spacing:5px;color:#13254F;margin-top:4px;">GLOBAL LIMITED</div>
      </td>
      <td style="padding:0 0 10px;text-align:right;font-size:12px;line-height:1.45;vertical-align:top;">
        <b>${COMPANY.name}</b><br>${COMPANY.rc} · ${COMPANY.tin}<br>${esc(COMPANY.address)}<br>${COMPANY.phone} · ${docEmail}
      </td>
    </tr>
  </table>
  <h1 style="font-size:28px;color:#13254F;margin:18px 0 10px;letter-spacing:1px;">${title}</h1>
  <table role="presentation" style="width:100%;border-collapse:collapse;margin-bottom:14px;">
    <tr>
      <td style="vertical-align:top;padding:0;"><b>${type === "receipt" ? "Received from" : type === "credit" ? "Credit to" : "Bill to"}</b><br>${esc(r.name)}${r.business ? `<br>${esc(r.business)}` : ""}<br>${esc(r.contact)}</td>
      <td style="vertical-align:top;padding:0;text-align:right;"><b>No.</b> ${number}<br><b>Date</b> ${niceDate(type === "invoice" && r.desk?.invoice_date ? r.desk.invoice_date : type === "credit" ? ((r.desk?.credit_notes || []).find((x) => x.no === number) || {}).date || new Date().toISOString() : new Date().toISOString())}${type === "invoice" ? `<br><b>Status</b> ${projectPaid(r) >= r.quote_amount ? "Paid in full" : projectPaid(r) > 0 ? `Part paid (${naira(projectPaid(r))})` : "Not paid yet"}` : ""}</td>
    </tr>
  </table>
  <table style="width:100%;border-collapse:collapse;margin:10px 0 16px;">
    <thead><tr><th style="${td}background:#13254F;color:#fff;text-align:left;">Description</th><th style="${td}${right}background:#13254F;color:#fff;">Amount</th></tr></thead>
    <tbody>${rows.map(([d, a]) => `<tr><td style="${td}">${esc(d)}</td><td style="${td}${right}">${naira(a)}</td></tr>`).join("")}</tbody>
    <tfoot>${totals.map(([l, a], i) => {
      const strong = i === lastTotal ? "font-weight:800;color:#13254F;border-bottom:2px solid #13254F;font-size:16px;" : "font-weight:600;";
      return `<tr><th style="${td}text-align:right;${strong}">${esc(l)}</th><td style="${td}${right}${strong}">${naira(a)}</td></tr>`;
    }).join("")}</tfoot>
  </table>
  ${type === "receipt" ? `<p style="margin:12px 0">Thank you for your payment.</p>` : type === "credit" ? `<p style="margin:12px 0">This credit note cancels the amount above from the invoice shown. The money was paid back to you as stated.</p>` : bank + (settings.invoice_note ? `<p style="margin:12px 0">${esc(settings.invoice_note)}</p>` : "")}
  <p style="margin-top:28px;font-size:12px;color:#4A5568;border-top:1px solid #E1E6EF;padding-top:8px;">${COMPANY.name} is a private company limited by shares, registered with the Corporate Affairs Commission of Nigeria (${COMPANY.rc}). Registered office: ${esc(COMPANY.address)}. Director: ${COMPANY.directors}.</p>
</div>`;
  const subject = `${title === "RECEIPT" ? "Receipt" : title === "CREDIT NOTE" ? "Credit note" : "Invoice"} ${number} from ${COMPANY.name}`;
  return { title, number, subject, html };
}

// A full web page around the document, with Print / Save as PDF.
export function docPage(doc, r, opts = {}) {
  return `<!doctype html>
<html lang="en-NG"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow"><meta name="referrer" content="no-referrer">
<title>${doc.number} – ${esc(r.name)}</title>
<style>
  body{margin:0;background:#F5F7FB;}
  .wrap{max-width:760px;margin:0 auto;padding:16px;}
  .sheet{background:#fff;border:1px solid #E1E6EF;border-radius:14px;padding:22px;}
  .bar{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px;font-family:Inter,Arial,sans-serif;}
  .bar button,.bar a{font:inherit;font-weight:700;border-radius:10px;padding:10px 16px;border:1px solid #13254F;background:#13254F;color:#fff;text-decoration:none;cursor:pointer;}
  .bar a{background:#fff;color:#13254F;}
  .bar a.pay{background:#D9A21B;border-color:#D9A21B;color:#13254F;}
  .note{font-family:Inter,Arial,sans-serif;font-size:13px;color:#4A5568;margin:10px 0 0;}
  @media print{body{background:#fff}.bar,.note{display:none}.wrap{padding:0}.sheet{border:0;padding:0}@page{margin:14mm}}
</style></head>
<body><div class="wrap">
  <div class="bar">${opts.payUrl ? `<a class="pay" href="${opts.payUrl}">Pay ${opts.payAmount} online</a>` : ""}<button type="button" onclick="window.print()">Print / Save as PDF</button><a href="https://wa.me/2349011653172">WhatsApp us</a></div>
  <div class="sheet">${doc.html}</div>
  ${opts.confirm ? (opts.confirm.at ? `<p class="note">✓ You confirmed you received your handover on ${esc(String(opts.confirm.at).slice(0, 10))}. Thank you!</p>` : `<div class="bar" id="hc" style="margin-top:12px"><button type="button" id="hcb">✓ I've received my handover</button></div>
  <script>document.getElementById('hcb').onclick=function(){var b=this;b.disabled=true;fetch('/doc',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'handover_received',t:${JSON.stringify(String(opts.confirm.t))}})}).then(function(r){return r.json();}).then(function(j){document.getElementById('hc').innerHTML='<p class="note">'+(j.ok?'✓ Thank you! We have noted that you received everything.':'Something went wrong. Please tell us on WhatsApp.')+'</p>';}).catch(function(){b.disabled=false;});};</script>`) : ""}
  <p class="note">To save a copy, tap "Print / Save as PDF" and choose "Save as PDF".</p>
</div></body></html>`;
}
