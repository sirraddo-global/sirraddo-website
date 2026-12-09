// Phase 13: menu items on client websites (b.services): optional price, short description, price note,
// sold out, "Ask for price", and a site-wide "Show prices on my menu" switch. Prices are never invented:
// an empty price shows nothing (or "Ask for price" when the owner chose that).

export const PRICE_NOTES = { "": "", each: "each", piece: "per piece", tray: "per tray", plate: "per plate", pack: "per pack", from: "from", size: "depends on size" };

const num = (v) => { const s = String(v ?? "").trim().replace(/^(₦|N|NGN)\s*/i, "").replace(/,/g, ""); return /^\d{1,9}(\.\d{1,2})?$/.test(s) && Number(s) > 0 ? Number(s) : null; };
const fmt = (n) => "₦" + Number(n).toLocaleString("en-NG");

// "5000" → ₦5,000 · "from 5000" → from ₦5,000 · "3000-8000" / "₦3,000 – ₦8,000" → ₦3,000 – ₦8,000 · other text stays as written.
export function formatPrice(price, note = "") {
  const raw = String(price ?? "").trim();
  if (!raw) return "";
  let from = note === "from", m, text;
  let s = raw;
  if ((m = s.match(/^from\s+(.+)$/i))) { from = true; s = m[1]; }
  if ((m = s.match(/^(.+?)\s*(?:-|–|—|to)\s*(.+)$/i)) && num(m[1]) && num(m[2])) text = `${fmt(num(m[1]))} – ${fmt(num(m[2]))}`;
  else if (num(s)) text = fmt(num(s));
  else return raw.slice(0, 40); // "Call for price", "5k per plate": the owner's own words
  if (from) text = "from " + text;
  const n = PRICE_NOTES[note];
  if (n && note !== "from") text += note === "size" ? ` (${n})` : ` ${n}`;
  return text;
}

// Adds to each item: priceText (what shows, "" when hidden/empty), amount (a single number for the basket total, or null), soldOut.
export function menuItems(services, showPrices = true) {
  return (services || []).filter((s) => s && String(s.name || "").trim() && !s.hidden).map((s) => {
    const priceText = showPrices ? formatPrice(s.price, s.price_note) : "";
    const single = showPrices && s.price_note !== "from" && s.price_note !== "size" && !/^from\b|–|-|\bto\b/i.test(String(s.price || "").trim()) ? num(s.price) : null;
    return { ...s, name: String(s.name).trim(), priceText, askPrice: !priceText && Boolean(s.ask_price), amount: single, soldOut: Boolean(s.sold_out) };
  });
}

// "Meatpie (₦1,500 each)": the price only when it shows on the website.
export const orderLine = (s) => `${s.name}${s.priceText ? ` (${s.priceText})` : ""}`;

// The basket message: one line per item, then the total of priced items (never guessed for the others).
export function basketMessage(name, lines) {
  const rows = lines.filter((l) => l.q > 0);
  const priced = rows.filter((l) => l.amount);
  const total = priced.reduce((t, l) => t + l.amount * l.q, 0);
  let msg = `Hello ${name}, I'd like to order:\n` + rows.map((l) => `- ${l.q} × ${orderLine(l)}`).join("\n");
  if (total) msg += `\nTotal: ${fmt(total)}${priced.length < rows.length ? " (plus items whose price you will confirm)" : ""}`;
  return msg;
}
