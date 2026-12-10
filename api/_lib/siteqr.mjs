// 🔳 A QR code of a customer's website address (their own domain or theirname.sirraddo.com.ng): a sharp PNG in our
// navy, with a white border, for the handover pack, flyers, shop doors, receipts. Made here (qrcode package).
import QRCode from "qrcode";

export function siteUrl(r) {
  const u = String(r?.website_url || "").trim();
  if (!u) return "";
  return /^https?:\/\//i.test(u) ? u : `https://${u}`;
}
export async function siteQrPng(url, width = 800) {
  return QRCode.toBuffer(String(url), { type: "png", errorCorrectionLevel: "M", margin: 3, width, color: { dark: "#13254FFF", light: "#FFFFFFFF" } });
}
