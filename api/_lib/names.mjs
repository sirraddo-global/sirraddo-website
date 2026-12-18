// "ADEYEMO RIDWAN" or "kassy adeyemo" → "Adeyemo" / "Kassy" for greetings; names typed normally stay as typed.
export function greetName(name, fallback = "") {
  const w = String(name || "").trim().split(/\s+/)[0] || "";
  if (!w) return fallback;
  if (w === w.toUpperCase() || w === w.toLowerCase()) return w.toLowerCase().replace(/(^|[-'’])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
  return w;
}
