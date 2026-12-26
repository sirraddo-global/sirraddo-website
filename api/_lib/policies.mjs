// 📜 Policies, notices and consent records (Phase 8).
// Every policy and notice is editable in Admin → Settings → Policies & notices, in a simple text format:
//   "## Heading" (optionally "## Heading {#anchor}"), blank line between paragraphs, "- " for list items,
//   **bold** and [link text](https://… or /page).
// Each save makes a new version number; the public pages (/privacy, /terms, /refunds) show the saved text in place of
// the built-in one. All wording is a DRAFT for a lawyer to review; nothing here is legal advice.
// Consent: forms send { consent: { v, marketing } }; we record the notice version shown and the separate marketing
// opt-in (unticked by default) with the time, the form and the order, never the full phone number or IP.
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { q, ensureSchema, getMeta, setMeta } from "./store.mjs";

const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });
export const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// ---------- the simple text format ----------
function inline(t) {
  let s = esc(t);
  s = s.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  s = s.replace(/\[([^\]]+)\]\(((?:https?:\/\/|\/|mailto:|tel:)[^)\s"]*)\)/g, (_, a, u) => `<a href="${u}"${/^https?:/.test(u) ? ' rel="noopener"' : ""}>${a}</a>`);
  return s;
}
export function toHtml(text) {
  const out = [];
  for (const block of String(text || "").replace(/\r/g, "").split(/\n{2,}/)) {
    let para = [], list = [];
    const flushP = () => { if (para.length) out.push(`<p>${inline(para.join(" "))}</p>`); para = []; };
    const flushL = () => { if (list.length) out.push(`<ul>\n${list.map((l) => `  <li>${inline(l)}</li>`).join("\n")}\n</ul>`); list = []; };
    for (const raw of block.split("\n")) {
      const line = raw.trim();
      if (!line) continue;
      const h = line.match(/^##\s+(.+?)(?:\s*\{#([\w-]+)\})?$/);
      if (h) { flushP(); flushL(); out.push(`<h2${h[2] ? ` id="${h[2]}"` : ""}>${inline(h[1])}</h2>`); }
      else if (/^[-•]\s+/.test(line)) { flushP(); list.push(line.replace(/^[-•]\s+/, "")); }
      else { flushL(); para.push(line); }
    }
    flushP(); flushL();
  }
  return out.join("\n");
}
// The built-in pages' HTML → the simple format (the starting text in the editor).
export function fromHtml(html) {
  const unent = (s) => s.replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&rsquo;/g, "’");
  const inl = (s) => unent(s.replace(/<(strong|b)>([\s\S]*?)<\/\1>/g, "**$2**").replace(/<a [^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g, "[$2]($1)").replace(/<br\s*\/?>/g, " ").replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();
  const parts = [];
  const re = /<h2([^>]*)>([\s\S]*?)<\/h2>|<p[^>]*>([\s\S]*?)<\/p>|<ul[^>]*>([\s\S]*?)<\/ul>/g;
  let m;
  while ((m = re.exec(html))) {
    if (m[2] != null) { const id = (m[1].match(/id="([\w-]+)"/) || [])[1]; parts.push(`## ${inl(m[2])}${id ? ` {#${id}}` : ""}`); }
    else if (m[3] != null) parts.push(inl(m[3]));
    else parts.push([...m[4].matchAll(/<li[^>]*>([\s\S]*?)<\/li>/g)].map((x) => `- ${inl(x[1])}`).join("\n"));
  }
  return parts.filter(Boolean).join("\n\n");
}

// ---------- the documents ----------
export const DOCS = {
  privacy: { title: "Privacy Policy", page: "/privacy", file: "privacy.html" },
  terms: { title: "Terms of Use", page: "/terms", file: "terms.html" },
  refunds: { title: "Refunds and cancellation", page: "/refunds", file: "refunds.html" },
  form_notice: { title: "Short notice on forms", short: true },
  marketing_optin: { title: "Marketing opt-in box", short: true },
  store_refund: { title: "Refund and returns policy for store customers (template)" },
  processor: { title: "Data processing agreement for store customers (template)" },
};
export const DEFAULT_SHORT = {
  form_notice: "We use your name, phone and email (and anything you type or upload) only to reply, do this order and send your invoice and receipt. Pictures you upload for a design are checked by our AI provider to match the right picture to each design. Payments go through Paystack. See our [Privacy Policy](/privacy).",
  marketing_optin: "Yes, send me occasional offers and festive greetings by email or WhatsApp. I can stop them at any time.",
};
export const DEFAULT_TEMPLATES = {
  store_refund: `## Refunds and returns at {store_name}

Last updated: {date}

We want you to be happy with what you buy. If something is wrong, please contact us within **{return_days} days** of delivery on WhatsApp {store_phone} or by email {store_email}, with your order number and a photo if the item is damaged.

## When we refund or replace
- **Wrong, damaged or faulty item:** we replace it or refund you in full, including delivery.
- **Item not delivered:** if your order hasn't arrived by the date we gave you, tell us. We find it, send it again, or refund you in full.
- **Changed your mind:** you can return an unused item in its original packing within {return_days} days. We refund the price of the item; the return delivery is paid by you.

## Items we can't take back
- {no_return_items}
- This doesn't affect your rights when an item is faulty or not as described.

## How refunds are paid
We refund to the account or card you paid from within {refund_days} working days after we receive the item back (or after we agree a refund for an item that never arrived).

## Contact
{store_name}, {store_address}. WhatsApp {store_phone}. Email {store_email}.`,
  processor: `## Data processing agreement between {store_name} and SIRRADDO GLOBAL LIMITED

Draft for review. Version {version}, {date}.

**{store_name}** ("the store") owns its online store and decides what customer data it collects and why: it is the **data controller**. **SIRRADDO GLOBAL LIMITED** (RC 9939920) builds and hosts the store and processes that data only for the store: it is the **data processor**.

## What SIRRADDO does with the store's customer data
- Keeps buyers' names, phone numbers, email, delivery addresses, orders and (if the staff module is on) staff and sales records, only to run the store.
- Uses it only on the store's instructions: to show orders, send receipts, run logins and keep backups. Never sells it or uses it for its own marketing.
- Lets only authorised SIRRADDO staff see it, when needed for support.
- Keeps it protected (encrypted connections, password protection, backups) and tells the store without undue delay if there is a security incident affecting its data.
- Uses these service providers, each only for this purpose: hosting and database, email sending, payment processing (the store's own Paystack or Flutterwave account), and AI tools for writing features, which receive only the text needed.
- Helps the store answer buyers who ask to see, correct or delete their data.
- When the service ends, hands the data back or deletes it, except records the law requires to be kept.

## What the store does
- Tells its buyers how their data is used (a privacy notice on the store) and has a lawful reason to collect it.
- Keeps its own logins safe and gives staff only the access they need.
- Answers its buyers' data requests, with SIRRADDO's help.
- Doesn't ask SIRRADDO to process data unlawfully.

## Accepted
Accepted by {accepted_by} for {store_name} on {accepted_at}.`,
};
export const DEFAULT_REFUNDS = `## In short {#short}

We do custom design and website work, made for you. If we don't deliver what we agreed, you don't lose your money. If you change your mind, we refund what we haven't worked on yet. This page explains how.

## Deposits {#deposits}
- Websites start with a deposit (usually 70%, or 50% for projects of ₦150,000 and above). Design orders, printing, templates and downloads are paid in full when ordered.
- The deposit pays for your place in our schedule and the work we do. Your invoice and receipts show every payment.

## Cancelling {#cancelling}
- **Before work starts** (websites: before you send your project form; designs: before we send your first options): we refund everything you paid.
- **After work starts, before you see the first preview or options:** we refund 50% of what you paid, because work has been done.
- **After you have seen the preview or options:** we refund the part of the price for the work not yet done. We tell you the amount before you decide.
- **Printing:** before we send your job to the printer, we refund in full. After printing has started, we can't refund the printing cost, but we refund the delivery fee if it hasn't gone out.
- **Bulk packages:** we refund the unused part (the items not yet delivered) at the package price, minus any discount you received for buying the package.
- **Domains, renewals and third-party fees** we have already paid for you (domain registrar, hosting provider, ad budget paid to an ad platform) can't be refunded by us, because the money has gone to them.

## Changes and revisions {#revisions}
- Each order includes the number of revisions shown on it (usually 2 rounds for designs). Extra revisions can be added when you order or later.
- A change to something we got wrong (a misspelt name, a wrong phone number, a missing item from your order) is always free and doesn't count as a revision.

## If what we deliver is not what you ordered {#not-as-ordered}
- Tell us within 7 days of delivery, with what is wrong. We fix it free and quickly.
- If we can't make it match what was agreed on your order, we refund you in full for that item.

## Downloads and templates {#downloads}
- Because downloads are delivered at once, we refund only if the file doesn't open, is not the one you bought, or doesn't match its preview, and we can't fix it.

## How to ask {#how}
Message us on WhatsApp (+234 901 165 3172) or email info@sirraddo.com.ng with your order number (for example SGL-0001). We reply within 2 working days and pay approved refunds within 7 working days, to the account you paid from. You get a credit note for every refund.

## Your other rights {#rights}
This policy doesn't take away any rights you have under Nigerian consumer protection law.`;

let ready = false;
async function schema() {
  if (ready) return;
  await ensureSchema();
  await q(`CREATE TABLE IF NOT EXISTS policy_versions (id SERIAL PRIMARY KEY, doc TEXT NOT NULL, version INTEGER NOT NULL, body TEXT NOT NULL, saved_by TEXT, saved_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE (doc, version))`);
  await q(`CREATE TABLE IF NOT EXISTS consents (id SERIAL PRIMARY KEY, at TIMESTAMPTZ NOT NULL DEFAULT now(), form TEXT NOT NULL, request_id INTEGER, who TEXT,
    kind TEXT NOT NULL, granted BOOLEAN NOT NULL, doc TEXT NOT NULL, version INTEGER NOT NULL, wording_hash TEXT NOT NULL)`);
  await q(`CREATE INDEX IF NOT EXISTS consents_request ON consents (request_id)`);
  ready = true;
}

const PUBLIC = () => join(process.cwd(), "public");
export const PUBLIC_DIR = PUBLIC;
async function builtIn(doc) {
  if (DEFAULT_SHORT[doc]) return DEFAULT_SHORT[doc];
  if (DEFAULT_TEMPLATES[doc]) return DEFAULT_TEMPLATES[doc];
  if (doc === "refunds") return DEFAULT_REFUNDS;
  const html = await readFile(join(PUBLIC(), DOCS[doc].file), "utf8").catch(() => readFile(join(process.cwd(), DOCS[doc].file), "utf8")).catch(() => "");
  const m = html.match(/<!--policy-->([\s\S]*?)<!--\/policy-->/);
  return m ? fromHtml(m[1]) : "";
}
/** The current text of a document: { doc, title, body, version, saved_at, custom }. Version 1 is the built-in text. */
export async function getDoc(doc) {
  if (!DOCS[doc]) throw bad("Unknown document", 404);
  await schema();
  const [row] = await q(`SELECT version, body, saved_at, saved_by FROM policy_versions WHERE doc = $1 ORDER BY version DESC LIMIT 1`, [doc]);
  if (row) return { doc, ...DOCS[doc], body: row.body, version: row.version, saved_at: row.saved_at, saved_by: row.saved_by, custom: true };
  return { doc, ...DOCS[doc], body: await builtIn(doc), version: 1, saved_at: null, custom: false };
}
export async function listDocs() { return Promise.all(Object.keys(DOCS).map(getDoc)); }
export async function saveDoc(doc, body, by = "Owner") {
  if (!DOCS[doc]) throw bad("Unknown document", 404);
  body = String(body || "").replace(/\r/g, "").trim();
  const max = DOCS[doc].short ? 600 : 40000;
  if (body.length < (DOCS[doc].short ? 20 : 200)) throw bad("That's too short to be the whole document.");
  if (body.length > max) throw bad(`Too long (max ${max.toLocaleString("en-NG")} characters).`);
  if (/<script|javascript:/i.test(body)) throw bad("Plain text only, please.");
  const cur = await getDoc(doc);
  if (cur.body === body) return cur;
  await q(`INSERT INTO policy_versions (doc, version, body, saved_by) VALUES ($1, $2, $3, $4)`, [doc, cur.version + 1, body, String(by).slice(0, 60)]);
  return getDoc(doc);
}
export async function docHistory(doc) {
  await schema();
  return q(`SELECT version, saved_at, saved_by, length(body) AS size FROM policy_versions WHERE doc = $1 ORDER BY version DESC LIMIT 30`, [doc]);
}

/** A policy page: the built page with the saved text in place of the built-in one, and the "Last updated" date. */
// We don't publish a street address: text saved in admin before 15 Dec 2026 may still have it.
export const noStreet = (h) => String(h)
  .replace(/,? of PLT 106\/107 Agbaakin Layout, Iwo Road, Olowotinfiowosanu Area, Ibadan, Oyo State, Nigeria/g, ", based in Ibadan, Oyo State, Nigeria")
  .replace(/PLT 106\/107 Agbaakin Layout, Iwo Road,? (Olowotinfiowosanu Area, )?/g, "")
  .replace(/ or write to us at the address above/g, "").replace(/ or (to )?our Ibadan office/g, "");
export async function policyPage(doc) {
  const file = await readFile(join(PUBLIC(), DOCS[doc].file), "utf8").catch(() => null);
  if (!file) return null;
  const d = await getDoc(doc).catch(() => null);
  if (!d?.custom) return file;
  const date = new Date(d.saved_at).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Lagos" });
  return file.replace(/<!--policy-->[\s\S]*?<!--\/policy-->/, () => `<!--policy-->\n${noStreet(toHtml(d.body))}\n<!--/policy-->`)
    .replace(/(<p>Last updated: )[^<]*(<\/p>)/, `$1${date} (version ${d.version})$2`);
}

/** What forms show: the short notice (as HTML), the opt-in wording and their versions. */
export async function formNotice() {
  const [n, m] = await Promise.all([getDoc("form_notice"), getDoc("marketing_optin")]);
  return { notice: toHtml(n.body).replace(/^<p>|<\/p>$/g, ""), notice_v: n.version, optin: m.body, optin_v: m.version };
}

const hash = (s) => createHash("sha256").update(String(s)).digest("hex").slice(0, 16);
// Masked: enough to find a person's records when they ask, not enough to read their number.
export const maskContact = (c) => { const s = String(c || "").trim(); if (!s) return null; if (s.includes("@")) { const [u, d] = s.split("@"); return `${u.slice(0, 2)}***@${d}`; } const n = s.replace(/\D/g, ""); return n.length >= 7 ? `${n.slice(0, 4)}****${n.slice(-3)}` : "***"; };

/** Records what the person agreed to on a form: the notice they saw (version) and the separate marketing opt-in. */
export async function recordConsent({ form, requestId = null, contact = "", consent = {} } = {}) {
  try {
    await schema();
    const [n, m] = await Promise.all([getDoc("form_notice"), getDoc("marketing_optin")]);
    const marketing = consent?.marketing === true;
    const who = maskContact(contact);
    await q(`INSERT INTO consents (form, request_id, who, kind, granted, doc, version, wording_hash) VALUES ($1,$2,$3,'notice',true,'form_notice',$4,$5), ($1,$2,$3,'marketing',$6,'marketing_optin',$7,$8)`,
      [String(form).slice(0, 40), requestId, who, Number(consent?.v) || n.version, hash(n.body), marketing, Number(consent?.mv) || m.version, hash(m.body)]);
    if (requestId) await q(`UPDATE customer_requests SET desk = desk || $2::jsonb WHERE id = $1`, [requestId, JSON.stringify({ consent: { marketing, at: new Date().toISOString(), form, notice_v: Number(consent?.v) || n.version, optin_v: Number(consent?.mv) || m.version } })]);
    return true;
  } catch (e) { console.error("consent record failed", e); return false; }
}
/** Admin: the consent records for an order, or the latest ones. */
export async function consentLog({ requestId, limit = 200 } = {}) {
  await schema();
  return requestId
    ? q(`SELECT * FROM consents WHERE request_id = $1 ORDER BY at DESC`, [requestId])
    : q(`SELECT * FROM consents ORDER BY at DESC LIMIT $1`, [Math.min(1000, limit)]);
}
/** Turn marketing on/off for one order (e.g. they replied "stop", or asked to join). Recorded too. */
export async function setMarketing(requestId, on, by = "Owner") {
  await recordConsent({ form: `admin (${String(by).slice(0, 30)})`, requestId, consent: { marketing: Boolean(on) } });
}

/** A store customer's own refund and returns page: the template filled with their details and choices. */
export async function saveStoreRefund(id, input = {}) {
  const { getRequest } = await import("./store.mjs");
  const r = await getRequest(Number(id));
  if (!r) throw bad("Not found", 404);
  const n = (v, d, lo, hi, name) => { if (v === undefined || v === "") return d; const x = Math.round(Number(v)); if (!Number.isFinite(x) || x < lo || x > hi) throw bad(`${name}: ${lo} to ${hi}.`); return x; };
  const cur = r.desk?.store_refund || {};
  const opts = { on: input.on === undefined ? Boolean(cur.on) : input.on === true,
    return_days: n(input.return_days ?? cur.return_days, 7, 1, 90, "Days to report a problem / return"),
    refund_days: n(input.refund_days ?? cur.refund_days, 7, 1, 30, "Working days to pay a refund"),
    no_return_items: String(input.no_return_items ?? cur.no_return_items ?? "Food, cosmetics and underwear once opened, for hygiene reasons").replace(/[<>]/g, "").trim().slice(0, 300) || "None" };
  const b = r.brief || {};
  const d = await getDoc("store_refund");
  const fill = { store_name: r.business || b.business_name || r.name, store_phone: b.whatsapp || b.phone || r.contact || "", store_email: b.email || r.email || "",
    store_address: String(b.address || "").split("\n")[0] || "", return_days: opts.return_days, refund_days: opts.refund_days, no_return_items: opts.no_return_items,
    date: new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Lagos" }) };
  const text = d.body.replace(/\{(\w+)\}/g, (m, k) => (k in fill ? String(fill[k]) : m)).replace(/WhatsApp\s+or by email\s*\./, "WhatsApp.");
  const saved = { ...opts, text, version: d.version, saved_at: new Date().toISOString() };
  await q(`UPDATE customer_requests SET desk = desk || $2::jsonb WHERE id = $1`, [r.id, JSON.stringify({ store_refund: saved })]);
  return saved;
}

// 🗄️ Lets a restore create these tables before putting rows back.
export const ensureTables = () => schema();
