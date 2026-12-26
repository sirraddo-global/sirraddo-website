// "Add a new product" requests. The owner sends a new product (name, price, description, category, up to 4 photos)
// from their Manage link or My Store. It does NOT go on their website by itself: you get it in admin (Dashboard →
// New product requests, plus an email alert), check it, set a fee (or ₦0 = free) and send them a payment link, then
// tap "Add to website" when you're ready (usually after they pay). They see each request's status on their page.
// Photos get the same checks as menu photos (real JPG/PNG/WebP only, resized, no location data, original private).
import { q, ensureSchema, getMeta, setMeta, getRequest, getBriefById, mergeBrief, ensureDocToken, sendCustomerEmail, customerEmailConfigured, customerEmail, reference, esc } from "./store.mjs";
import { saveMenuPhoto } from "./menuphotos.mjs";
import { PRICE_NOTES } from "./sitemenu.mjs";
import { alert } from "./alerts.mjs";

export const MAX_REQUEST_PHOTOS = 4;
export const DAILY_LIMIT = 10;
const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });
const clean = (v, n) => String(v ?? "").replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
const cleanPrice = (v) => clean(v, 40).replace(/[^\d.,₦a-zA-Z /-]/g, "");
const naira = (n) => "₦" + Number(n || 0).toLocaleString("en-NG");
export const STATUS = { new: "Waiting for SIRRADDO", quoted: "Waiting for payment", paid: "Paid — being added", added: "On your website ✓", declined: "Not added" };

let ready = null;
async function schema() {
  await ensureSchema();
  ready ||= q(`CREATE TABLE IF NOT EXISTS product_requests (
    id SERIAL PRIMARY KEY, request_id INTEGER NOT NULL, name TEXT NOT NULL, price TEXT NOT NULL DEFAULT '', price_note TEXT NOT NULL DEFAULT '',
    details TEXT NOT NULL DEFAULT '', category TEXT NOT NULL DEFAULT '', photos JSONB NOT NULL DEFAULT '[]'::jsonb, by_name TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'new', fee INTEGER, extra_id TEXT, note TEXT NOT NULL DEFAULT '', pay_ref TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(), quoted_at TIMESTAMPTZ, paid_at TIMESTAMPTZ, done_at TIMESTAMPTZ)`, [])
    .then(() => q(`CREATE INDEX IF NOT EXISTS product_requests_req ON product_requests (request_id, created_at DESC)`, []))
    .catch((e) => { ready = null; throw e; });
  return ready;
}
const who = (r) => r.brief?.business_name || r.business || r.name;
const isStore = (r) => (r.brief?.products || []).some((p) => p?.name);

/** The owner sends a new product. Nothing changes on the website. */
export async function createProductRequest(r, input = {}, byName = "") {
  await schema();
  const name = clean(input.name, 80);
  if (name.length < 2) throw bad("Please type the product's name.");
  const price = cleanPrice(input.price), note = PRICE_NOTES[input.price_note] !== undefined ? String(input.price_note || "") : "";
  const details = clean(input.details, 300), category = clean(input.category, 40);
  const n = (await q(`SELECT count(*)::int AS n FROM product_requests WHERE request_id = $1 AND created_at > now() - interval '1 day'`, [r.id]))[0].n;
  if (n >= DAILY_LIMIT) throw bad("You've sent a lot of new products today. Please send the rest tomorrow or message us on WhatsApp.", 429);
  const row = (await q(`INSERT INTO product_requests (request_id, name, price, price_note, details, category, by_name) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
    [r.id, name, price, note, details, category, clean(byName, 60)]))[0];
  await alert("product", `New product request from ${who(r)} (${reference(r.id)})`,
    `<p><b>${esc(who(r))}</b> wants a new ${isStore(r) ? "product" : "item"} on their website:</p><p><b>${esc(name)}</b>${price ? ` · ${esc(price)}` : ""}${details ? `<br>${esc(details)}` : ""}</p>
<p>It is not on their website yet. Open admin → Dashboard → 🆕 New product requests: set the fee and send the payment link, then tap “Add to website”.</p>`).catch(() => {});
  return row;
}

/** A photo for a request the owner just sent (only while it is still waiting). */
export async function addRequestPhoto(r, prId, buf) {
  await schema();
  const pr = (await q(`SELECT * FROM product_requests WHERE id = $1 AND request_id = $2`, [Number(prId), r.id]))[0];
  if (!pr) throw bad("That request wasn't found.", 404);
  if (pr.status !== "new") throw bad("That request has already been looked at. Send a new one to change it.");
  if ((pr.photos || []).length >= MAX_REQUEST_PHOTOS) throw bad(`Up to ${MAX_REQUEST_PHOTOS} photos per product.`);
  const ph = await saveMenuPhoto(r.id, `new-${pr.id}-${pr.name}-${(pr.photos || []).length + 1}`, buf);
  const rows = await q(`UPDATE product_requests SET photos = photos || $2::jsonb WHERE id = $1 RETURNING *`, [pr.id, JSON.stringify([ph])]);
  return rows[0];
}

const view = (x) => ({ id: x.id, name: x.name, price: x.price, price_note: x.price_note, details: x.details, category: x.category, photos: (x.photos || []).map((p) => ({ thumb: p.thumb, large: p.large })),
  status: x.status, statusText: STATUS[x.status] || x.status, fee: x.fee, note: x.note, created_at: x.created_at, by_name: x.by_name });

/** For the owner's page: their recent requests and where each one is. */
export async function ownerRequests(r, limit = 10) {
  await schema();
  const { payLink } = await import("./paystack.mjs");
  return (await q(`SELECT * FROM product_requests WHERE request_id = $1 ORDER BY created_at DESC LIMIT $2`, [r.id, limit]))
    .map((x) => ({ ...view(x), payUrl: x.status === "quoted" && x.extra_id && r.doc_token ? payLink(r, "extra-" + x.extra_id) : "" }));
}

/** Admin list: open ones first (new, waiting for payment, paid), or done/declined. */
export async function adminProductRequests({ status = "open" } = {}) {
  await schema();
  const where = status === "open" ? `p.status IN ('new','quoted','paid')` : status === "done" ? `p.status IN ('added','declined')` : "true";
  const rows = await q(`SELECT p.*, r.name AS client, r.business, r.website_url FROM product_requests p JOIN customer_requests r ON r.id = p.request_id WHERE ${where} ORDER BY (p.status = 'paid') DESC, (p.status = 'new') DESC, p.created_at DESC LIMIT 100`, []);
  const counts = (await q(`SELECT status, count(*)::int AS n FROM product_requests GROUP BY status`, [])).reduce((o, x) => ({ ...o, [x.status]: x.n }), {});
  return { requests: rows.map((x) => ({ ...view(x), request_id: x.request_id, ref: reference(x.request_id), client: x.business || x.client, website: x.website_url || "" })), counts, defaultFee: await defaultFee() };
}
/** Your usual fee for adding one product (fills the fee box; you can still change it each time). "" = none set. */
export async function defaultFee() {
  const v = (await getMeta(["preq_fee"]).catch(() => ({}))).preq_fee;
  return v === undefined || v === null || v === "" ? "" : Number(v);
}
export async function saveDefaultFee(fee) {
  const raw = String(fee ?? "").trim();
  if (raw && !/^\d{1,7}$/.test(raw)) throw bad("Type the fee in naira, e.g. 1000 (or leave it empty).");
  await setMeta("preq_fee", raw);
  return adminProductRequests();
}
async function one(id) {
  await schema();
  const pr = (await q(`SELECT * FROM product_requests WHERE id = $1`, [Number(id)]))[0];
  if (!pr) throw bad("That request wasn't found.", 404);
  return pr;
}
async function tell(r, subject, lines, button) {
  const to = customerEmail(r);
  if (!to || !customerEmailConfigured()) return false;
  const { customerHtml } = await import("./automation.mjs");
  await sendCustomerEmail(to, subject, customerHtml(r, lines, button)).catch((e) => console.error("product request email failed", e));
  return true;
}

/** Set the fee and send the payment link (₦0 = free: it is ready to add). */
export async function quoteProductRequest(id, fee, note = "") {
  const pr = await one(id);
  if (!["new", "quoted"].includes(pr.status)) throw bad("This request is already paid, added or declined.");
  const amount = Math.round(Number(fee));
  if (!Number.isFinite(amount) || amount < 0 || amount > 5_000_000) throw bad("Type the fee in naira, e.g. 1000 (or 0 for free).");
  let r = await getRequest(pr.request_id);
  const label = `Adding “${pr.name}” to your website`;
  // The charge lives with the client (desk.extras) so the normal /pay page and Paystack receipts handle it.
  const extraId = pr.extra_id || ("p" + pr.id + Math.random().toString(36).slice(2, 8));
  const extras = (r.desk?.extras || []).filter((e) => e.id !== extraId);
  if (amount > 0) extras.push({ id: extraId, label, amount, product_request: pr.id, at: new Date().toISOString() });
  await q(`UPDATE customer_requests SET desk = jsonb_set(COALESCE(desk, '{}'::jsonb), '{extras}', $2::jsonb) WHERE id = $1`, [r.id, JSON.stringify(extras)]);
  const status = amount > 0 ? "quoted" : "paid";
  await q(`UPDATE product_requests SET fee = $2, status = $3, extra_id = $4, note = $5, quoted_at = now(), paid_at = CASE WHEN $2 = 0 THEN now() ELSE paid_at END WHERE id = $1`, [pr.id, amount, status, amount > 0 ? extraId : null, clean(note, 300)]);
  r = (await ensureDocToken(r.id)) || r;
  let link = "", emailed = false;
  if (amount > 0) {
    const { payLink } = await import("./paystack.mjs");
    link = payLink(r, "extra-" + extraId);
    emailed = await tell(r, `Your new product: ${naira(amount)} to add it`, [
      `Thanks for sending <b>${esc(pr.name)}</b>. Adding it to your website costs <b>${naira(amount)}</b>.${note ? ` ${esc(note)}` : ""}`,
      "Once you pay, we'll add it and let you know when it's live.",
    ], { url: link, label: `Pay ${naira(amount)}` });
  }
  return { ...(await adminProductRequests()), link, emailed };
}

/** Paystack paid an "extra" charge: mark it and its product request paid. Safe to call twice. */
export async function extraPaid(requestId, extraId, ref) {
  const r = await getRequest(requestId);
  const extras = (r?.desk?.extras || []).map((e) => (e.id === extraId ? { ...e, paid: true, paid_at: new Date().toISOString(), ref } : e));
  await q(`UPDATE customer_requests SET desk = jsonb_set(COALESCE(desk, '{}'::jsonb), '{extras}', $2::jsonb) WHERE id = $1`, [requestId, JSON.stringify(extras)]);
  await schema();
  const pr = (await q(`UPDATE product_requests SET status = 'paid', paid_at = now(), pay_ref = $3 WHERE request_id = $1 AND extra_id = $2 AND status IN ('new','quoted') RETURNING *`, [requestId, extraId, ref]))[0];
  if (pr) await alert("product", `Paid: add “${pr.name}” for ${who(r)}`, `<p>${esc(who(r))} paid ${naira(pr.fee)} to add <b>${esc(pr.name)}</b>. Admin → Dashboard → 🆕 New product requests → Add to website.</p>`).catch(() => {});
  return pr;
}

/** Puts it on their website (you can correct the words first) and republishes. */
export async function addProductToSite(id, edits = {}) {
  const pr = await one(id);
  if (pr.status === "added") throw bad("It's already on their website.");
  if (pr.status === "declined") throw bad("This request was declined.");
  const r = await getRequest(pr.request_id);
  const b = (await getBriefById(pr.request_id))?.brief || {}; // the request row alone doesn't carry the brief
  r.brief = b;
  const name = clean(edits.name ?? pr.name, 80), price = cleanPrice(edits.price ?? pr.price), details = clean(edits.details ?? pr.details, 300), category = clean(edits.category ?? pr.category, 40);
  if (name.length < 2) throw bad("The product needs a name.");
  const ph = (pr.photos || [])[0];
  const patch = {};
  if (isStore(r)) {
    const p = { name, ...(price ? { price } : {}), ...(details ? { details } : {}), ...(category ? { category } : {}),
      ...(ph ? { photo: ph.large, ...(pr.photos.length > 1 ? { photos: pr.photos.slice(1).map((x) => x.large) } : {}) } : {}) };
    patch.products = [...(b.products || []), p];
    // Store photos live in the product photos list (the site picks each product's photo from there).
    if (ph) await q(`UPDATE customer_requests SET brief_files = jsonb_set(COALESCE(brief_files, '{}'::jsonb), '{product_photos}', COALESCE(brief_files->'product_photos', '[]'::jsonb) || $2::jsonb) WHERE id = $1`,
      [r.id, JSON.stringify(pr.photos.map((x, i) => ({ url: x.large, name: `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}${i ? "-" + (i + 1) : ""}.webp`, type: "image/webp" })))]);
  } else {
    const s = { name, ...(price ? { price } : {}), ...(pr.price_note ? { price_note: pr.price_note } : {}), ...(details ? { details } : {}), ...(ph ? { photo: ph } : {}) };
    patch.services = [...(b.services || []), s];
    // A photo on a "names only" menu would never show: switch to small photos the first time one arrives.
    if (ph && !b.menu_layout) patch.menu_layout = "list";
  }
  await mergeBrief(r.id, patch);
  await q(`UPDATE product_requests SET status = 'added', done_at = now(), name = $2, price = $3, details = $4, category = $5 WHERE id = $1`, [pr.id, name, price, details, category]);
  let live = "not published (the website isn't live yet)";
  const row = await getRequest(r.id);
  if (row.hosting?.project && !row.hosting.pausedAt) {
    try { const { publish } = await import("./golive.mjs"); await publish(r.id, { force: true }); live = "updated"; }
    catch (e) { console.error("product add publish failed", r.id, e); live = "NOT updated: " + e.message; }
  }
  const emailed = live === "updated" ? await tell(row, `“${name}” is now on your website`, [`<b>${esc(name)}</b> is now on your website${row.website_url ? ` (<a href="${esc(row.website_url)}">${esc(row.website_url)}</a>)` : ""}.`]) : false;
  return { ...(await adminProductRequests()), live, emailed };
}

export async function declineProductRequest(id, note = "") {
  const pr = await one(id);
  if (pr.status === "added") throw bad("It's already on their website.");
  await q(`UPDATE product_requests SET status = 'declined', note = $2, done_at = now() WHERE id = $1`, [pr.id, clean(note, 300)]);
  if (pr.extra_id) {
    const r = await getRequest(pr.request_id);
    const extras = (r.desk?.extras || []).filter((e) => e.id !== pr.extra_id || e.paid);
    await q(`UPDATE customer_requests SET desk = jsonb_set(COALESCE(desk, '{}'::jsonb), '{extras}', $2::jsonb) WHERE id = $1`, [r.id, JSON.stringify(extras)]);
  }
  const r = await getRequest(pr.request_id);
  const emailed = await tell(r, `About your new product “${pr.name}”`, [`We couldn't add <b>${esc(pr.name)}</b> to your website.${note ? ` ${esc(note)}` : ""}`, "Reply to this email or message us on WhatsApp if you have questions."]);
  return { ...(await adminProductRequests()), emailed };
}

// 🗄️ Lets a restore create this table before putting rows back.
export const ensureTables = () => schema();
