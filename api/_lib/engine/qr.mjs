// 🔳 QR codes for business cards (and other designs): a WhatsApp chat link from their phone number, or their website.
// Made here (the qrcode package from npm) as a small SVG picture: sharp at any print size, nothing fetched.
import QRCode from "qrcode";

/** What the QR opens: WhatsApp for their first phone number, else their website. Returns { url, label } or null. */
export function qrTarget(c = {}) {
  const p = String((c.phones || [])[0] || "").replace(/\D/g, "");
  if (p.length >= 10) {
    const intl = p.startsWith("234") ? p : p.startsWith("0") ? "234" + p.slice(1) : p;
    const biz = String(c.business || "").slice(0, 60);
    return { url: `https://wa.me/${intl}${biz ? `?text=${encodeURIComponent(`Hello ${biz}`)}` : ""}`, label: "Scan to chat on WhatsApp" };
  }
  const web = [...(c.details || []), c.contact || ""].map((d) => String(d).match(/\b((?:https?:\/\/)?(?:www\.)?[a-z0-9-]+\.(?:com\.ng|com|ng|org|net|co|io|africa)\b\S*)/i)).find(Boolean);
  if (web) return { url: /^https?:/i.test(web[1]) ? web[1] : `https://${web[1]}`, label: "Scan to visit our website" };
  return null;
}
/** The QR as a data: URL (SVG): dark squares on a light square with a quiet border. */
export function qrDataUrl(text, dark = "#111111", light = "#FFFFFF") {
  const q = QRCode.create(String(text), { errorCorrectionLevel: "M" }), n = q.modules.size, d = q.modules.data;
  let path = "";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (d[y * n + x]) path += `M${x + 2} ${y + 2}h1v1h-1z`;
  const s = n + 4;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${s} ${s}" width="${s * 8}" height="${s * 8}" shape-rendering="crispEdges"><rect width="${s}" height="${s}" fill="${light}"/><path d="${path}" fill="${dark}"/></svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}
