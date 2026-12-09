// 🖨 Printing: flyers, business cards, banners, stickers.
// You set everything in admin (Packages → Printing): the items, their sizes and papers, and a price row for each
// size + paper + quantity (your cost and your selling price), the delivery areas with a fee and extra days, pickup,
// and the fewest working days you allow. The customer picks on /print and sees the price; the SERVER works out
// the total and the date. Printing needs full payment first. On the board, print orders go
// New → Printing → Ready for delivery or pickup → Delivered, recording who printed and who delivered.
import { getMeta, setMeta, saveRequest, getRequest, updateRequest, ensureDocToken, reference } from "./store.mjs";
import { addWorkdays } from "./graphics.mjs";
import { projectPaid } from "./docs.mjs";

export const PRINT_INTEREST = "Printing";
const clip = (v, n) => String(v ?? "").replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });
const money = (v) => { const t = String(v ?? "").replace(/[^\d.]/g, ""); if (!t) return 0; const n = Math.round(Number(t)); return Number.isFinite(n) && n >= 0 && n <= 50_000_000 ? n : NaN; };
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30);

// Starting list: switched off, with no prices. Put your cost and selling price on each row you offer, then switch on.
const rows = (sizes, papers, qtys) => sizes.flatMap((size) => papers.flatMap((paper) => qtys.map((qty) => ({ size, paper, qty, cost: 0, price: 0 }))));
export const DEFAULT_PRINT = {
  on: false, min_days: 3, pickup: true, pickup_address: "Agbaakin Layout, Iwo Road, Ibadan",
  printer_whatsapp: "", printer_email: "",
  items: [
    { id: "flyers", label: "Flyers", on: true, days: 0, sizes: ["A6", "A5", "A4"], papers: ["130gsm gloss", "150gsm matt"], rows: rows(["A5", "A4"], ["130gsm gloss"], [50, 100, 250, 500]) },
    { id: "cards", label: "Business cards", on: true, days: 0, sizes: ["Standard (85 × 55 mm)"], papers: ["300gsm matt", "350gsm gloss"], rows: rows(["Standard (85 × 55 mm)"], ["300gsm matt"], [100, 250, 500]) },
    { id: "banners", label: "Banners", on: true, days: 1, sizes: ["2 × 3 ft", "3 × 6 ft", "Roll-up stand (2.8 × 6.5 ft)"], papers: ["Flex banner", "Roll-up banner + stand"], rows: [] },
    { id: "stickers", label: "Stickers", on: true, days: 0, sizes: ["5 cm round", "7 cm round", "A4 sheet"], papers: ["Gloss vinyl", "Paper sticker"], rows: [] },
  ],
  areas: [],
};

export async function getPrint() {
  let s = null;
  try { s = JSON.parse((await getMeta(["print"])).print || "null"); } catch { s = null; }
  return { ...DEFAULT_PRINT, ...(s || {}) };
}
/** Saves the price list (owner). Checks every row and area. */
export async function savePrint(input = {}) {
  const cur = await getPrint();
  const n = (v, lo, hi, name) => { const x = Math.round(Number(v)); if (!Number.isFinite(x) || x < lo || x > hi) throw bad(`${name}: ${lo} to ${hi}.`); return x; };
  const out = {
    on: input.on === undefined ? cur.on : input.on === true,
    min_days: n(input.min_days ?? cur.min_days, 1, 60, "Fewest working days you allow"),
    pickup: input.pickup === undefined ? cur.pickup : input.pickup !== false,
    pickup_address: clip(input.pickup_address ?? cur.pickup_address, 200),
    printer_whatsapp: clip(input.printer_whatsapp ?? cur.printer_whatsapp, 20).replace(/[^\d+]/g, ""),
    printer_email: clip(input.printer_email ?? cur.printer_email, 120),
  };
  if (out.printer_email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(out.printer_email)) throw bad("Printer's email doesn't look right.");
  const items = Array.isArray(input.items) ? input.items : cur.items, ids = new Set();
  out.items = items.slice(0, 20).map((it) => {
    const label = clip(it.label, 40); if (label.length < 2) throw bad("Each item needs a name (e.g. Flyers).");
    let id = slug(it.id || label) || "item"; while (ids.has(id)) id += "-2"; ids.add(id);
    const list = (v) => [...new Set((Array.isArray(v) ? v : String(v || "").split(",")).map((x) => clip(x, 40)).filter(Boolean))].slice(0, 12);
    const sizes = list(it.sizes), papers = list(it.papers);
    const rws = (Array.isArray(it.rows) ? it.rows : []).slice(0, 200).map((r) => {
      const qty = Math.round(Number(r.qty)), cost = money(r.cost), price = money(r.price);
      if (!sizes.includes(clip(r.size, 40)) || !papers.includes(clip(r.paper, 40))) throw bad(`${label}: each price row's size and paper must be in the lists above.`);
      if (!(qty >= 1 && qty <= 1_000_000)) throw bad(`${label}: quantity must be a whole number.`);
      if (Number.isNaN(cost) || Number.isNaN(price)) throw bad(`${label}: cost and price must be naira amounts.`);
      if (price && price < cost) throw bad(`${label} ${r.size} ${r.paper} × ${qty}: your price is below your cost.`);
      return { size: clip(r.size, 40), paper: clip(r.paper, 40), qty, cost, price };
    });
    const seen = new Set();
    for (const r of rws) { const k = `${r.size}|${r.paper}|${r.qty}`; if (seen.has(k)) throw bad(`${label}: ${r.size}, ${r.paper}, ${r.qty} is listed twice.`); seen.add(k); }
    return { id, label, on: it.on !== false, days: n(it.days ?? 0, 0, 30, `${label}: extra days`), sizes, papers, rows: rws };
  });
  const aids = new Set();
  out.areas = (Array.isArray(input.areas) ? input.areas : cur.areas).slice(0, 40).map((a) => {
    const label = clip(a.label, 60); if (label.length < 2) throw bad("Each delivery area needs a name.");
    let id = slug(a.id || label) || "area"; while (aids.has(id)) id += "-2"; aids.add(id);
    const fee = money(a.fee); if (Number.isNaN(fee)) throw bad(`${label}: the fee must be a naira amount.`);
    return { id, label, fee, days: n(a.days ?? 0, 0, 30, `${label}: extra days`), on: a.on !== false };
  });
  await setMeta("print", JSON.stringify(out));
  return out;
}

/** What /print shows: only items that are on and have priced rows; never your costs. */
export async function publicPrint() {
  const s = await getPrint();
  const items = s.items.filter((i) => i.on).map((i) => ({ id: i.id, label: i.label, days: i.days,
    rows: i.rows.filter((r) => r.price > 0).map((r) => ({ size: r.size, paper: r.paper, qty: r.qty, price: r.price })) })).filter((i) => i.rows.length);
  return { on: s.on && items.length > 0, min_days: s.min_days, pickup: s.pickup, pickup_address: s.pickup_address, items,
    areas: s.areas.filter((a) => a.on).map((a) => ({ id: a.id, label: a.label, fee: a.fee, days: a.days })) };
}

/** The price and date for a choice, worked out here (the browser's numbers are never used). */
export async function printQuote({ item, size, paper, qty, method, area } = {}, s = null) {
  s = s || (await getPrint());
  if (!s.on) throw bad("Printing orders are paused right now. Please message us on WhatsApp.", 503);
  const it = s.items.find((i) => i.on && i.id === item);
  if (!it) throw bad("Choose what to print.");
  const row = it.rows.find((r) => r.price > 0 && r.size === size && r.paper === paper && r.qty === Math.round(Number(qty)));
  if (!row) throw bad("That size, paper and quantity isn't on our price list. Please choose again.");
  let fee = 0, extra = 0, areaRow = null;
  if (method === "pickup") { if (!s.pickup) throw bad("Pickup isn't available. Choose delivery."); }
  else if (method === "delivery") {
    areaRow = s.areas.find((a) => a.on && a.id === area);
    if (!areaRow) throw bad("Choose your delivery area.");
    fee = areaRow.fee; extra = areaRow.days;
  } else throw bad("Choose pickup or delivery.");
  const printDays = s.min_days + it.days, days = printDays + extra; // never shorter than the fewest days you allow
  const lines = [{ label: `${it.label}: ${row.size}, ${row.paper}, ${row.qty.toLocaleString("en-NG")} pcs`, amount: row.price }];
  if (method === "delivery") lines.push({ label: `Delivery: ${areaRow.label}`, amount: fee });
  return { it, row, area: areaRow, fee, days, printDays, lines, total: row.price + fee };
}

/** A customer orders printing: an order paid in full on /pay before anything is printed. */
export async function printOrder(body = {}) {
  const s = await getPrint();
  const qd = await printQuote(body, s);
  const name = clip(body.name, 120), phone = clip(body.phone, 30), email = clip(body.email, 200).toLowerCase();
  if (name.length < 2) throw bad("Please enter your name.");
  if (phone.replace(/\D/g, "").length < 10) throw bad("Please enter a phone number we can call.");
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw bad("Please check your email.");
  const address = clip(body.address, 300);
  if (body.method === "delivery" && address.length < 8) throw bad("Please enter the full delivery address.");
  const files = (Array.isArray(body.files) ? body.files : []).slice(0, 6).map((f) => ({ url: clip(f?.url, 400), name: clip(f?.name, 60) || "file" }))
    .filter((f) => /^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1)/.test(f.url));
  const designRef = clip(body.design_ref, 40), note = clip(body.note, 600);
  if (!files.length && !designRef) throw bad("Upload your design, or give the order number of the design we made for you.");
  const P = {
    item: qd.it.id, item_label: qd.it.label, size: qd.row.size, paper: qd.row.paper, qty: qd.row.qty, price: qd.row.price, cost: qd.row.cost,
    method: body.method, area: qd.area?.id || "", area_label: qd.area?.label || "", fee: qd.fee, address: body.method === "delivery" ? address : "",
    phone, files, design_ref: designRef, note, days: qd.days, print_days: qd.printDays,
  };
  const details = [
    `PRINT ORDER: ${qd.it.label}`, `Size: ${P.size} · Paper: ${P.paper} · Quantity: ${P.qty.toLocaleString("en-NG")}`,
    `Price: ₦${P.price.toLocaleString("en-NG")}${P.method === "delivery" ? ` + delivery ₦${P.fee.toLocaleString("en-NG")} (${P.area_label})` : " · Pickup"} = ₦${qd.total.toLocaleString("en-NG")}`,
    P.method === "delivery" ? `Deliver to: ${P.address}` : `Pickup at: ${s.pickup_address}`, `Phone: ${phone}`,
    designRef ? `Design: ${designRef}` : "", ...files.map((f) => `• ${f.name}: ${f.url}`), note ? `Note: ${note}` : "",
    `Ready ${P.days} working days after full payment.`,
  ].filter(Boolean).join("\n");
  const saved = await saveRequest({ sessionId: `print-${phone.replace(/\D/g, "")}-${Date.now().toString(36)}`, source: "print", name, contact: phone, email,
    interest: PRINT_INTEREST, details, page: "/print", transcript: [] });
  if (!saved) throw bad("Couldn't save right now. Please message us on WhatsApp.", 503);
  const { setDesk } = await import("./desk.mjs");
  await setDesk(saved.id, { print: P, lines: qd.lines });
  await updateRequest(saved.id, { quote_amount: qd.total, deposit_pct: 100 });
  const row = await ensureDocToken(saved.id);
  return { ref: reference(saved.id), pay: `/pay?t=${row.doc_token}`, id: saved.id, total: qd.total, days: qd.days };
}

const paidInFull = (r) => r.quote_amount != null && Number(r.quote_amount) > 0 && projectPaid(r) >= Number(r.quote_amount);
/** Fully paid: the promised date starts now (never fewer working days than you allow). */
export async function afterPaid(id) {
  const r = await getRequest(id);
  if (!r?.desk?.print || r.deliver_by || !paidInFull(r)) return r;
  const today = new Date(Date.now() + 3600 * 1000).toISOString().slice(0, 10);
  const by = addWorkdays(today, Math.max(1, Number(r.desk.print.days) || 1));
  const row = await updateRequest(id, { deliver_by: by });
  const { addHistory } = await import("./desk.mjs");
  await addHistory(id, { what: "paid", by: "Automatic (paid)", text: `Paid in full: printing can start. Promised by ${by} (${r.desk.print.days} working days).` });
  return row;
}

/** The printer-ready order sheet (text for WhatsApp or email). */
export function orderSheet(r, s) {
  const P = r.desk?.print || {};
  return [
    `PRINT JOB ${reference(r.id)} (SIRRADDO GLOBAL LIMITED)`,
    `Item: ${P.item_label}`, `Size: ${P.size}`, `Paper: ${P.paper}`, `Quantity: ${Number(P.qty || 0).toLocaleString("en-NG")}`,
    `Design file${(P.files || []).length > 1 ? "s" : ""}:`, ...(P.files || []).map((f) => `- ${f.name}: ${f.url}`), P.design_ref ? `- Design: ${P.design_ref} (we will send it)` : "",
    P.method === "delivery" ? `Deliver to: ${r.name}, ${P.address} (${P.area_label})` : `For pickup at: ${s?.pickup_address || "our office"}`,
    `Customer phone: ${P.phone || r.contact}`, P.note ? `Note: ${P.note}` : "",
    r.deliver_by ? `Needed by: ${r.deliver_by}` : "",
  ].filter(Boolean).join("\n");
}
