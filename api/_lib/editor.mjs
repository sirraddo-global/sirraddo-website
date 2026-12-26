// 🖌️ Free design editor (admin): designs made by hand on a canvas (Fabric.js in the browser), saved here so they can
// be reopened, duplicated and linked to a customer's order. The design itself is the editor's JSON (text stays real
// text); pictures inside it are our own stored files (/files/…), never pasted data, so a saved design stays small.
import { q, ensureSchema } from "./store.mjs";
import { putFile } from "./platform.mjs";

// The sizes the editor offers (pixels at print quality; social sizes are the platforms' own).
export const EDITOR_SIZES = {
  a4: { w: 2480, h: 3508, label: "A4 flyer (print)", mm: [210, 297] },
  a5: { w: 1748, h: 2480, label: "A5 flyer (print)", mm: [148, 210] },
  post: { w: 1080, h: 1350, label: "Social post (4:5)" },
  square: { w: 1080, h: 1080, label: "Square post" },
  story: { w: 1080, h: 1920, label: "Story / WhatsApp status" },
  card: { w: 1050, h: 600, label: "Business card", mm: [88.9, 50.8] },
  logo: { w: 1000, h: 1000, label: "Logo" },
  banner: { w: 3600, h: 1200, label: "Banner (3:1, e.g. 6 × 2 ft)", mm: [1829, 610] },
  label: { w: 1063, h: 709, label: "Label / sticker (90 × 60 mm)", mm: [90, 60] },
  a4l: { w: 3508, h: 2480, label: "A4 landscape (certificates)", mm: [297, 210] },
};

const MAX_JSON = 1_500_000; // characters of editor JSON (pictures are links, so real designs are far smaller)
const MAX_THUMB = 250_000; // a small JPEG preview (data URL) for the list
export const UPLOAD_TYPES = ["image/jpeg", "image/png", "image/webp", "image/svg+xml"];
export const MAX_UPLOAD = 8 * 1024 * 1024;

let ready = null;
async function schema() {
  await ensureSchema();
  if (!ready) ready = (async () => {
    await q(`CREATE TABLE IF NOT EXISTS editor_designs (
      id SERIAL PRIMARY KEY, request_id INTEGER, title TEXT NOT NULL DEFAULT '', size TEXT NOT NULL DEFAULT 'post',
      width INTEGER NOT NULL, height INTEGER NOT NULL, data JSONB NOT NULL, thumb TEXT NOT NULL DEFAULT '',
      source TEXT NOT NULL DEFAULT 'editor', by_name TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
    await q(`CREATE INDEX IF NOT EXISTS editor_designs_req ON editor_designs (request_id, updated_at DESC)`);
    await q(`ALTER TABLE editor_designs ADD COLUMN IF NOT EXISTS versions JSONB NOT NULL DEFAULT '[]'::jsonb`);
    await q(`CREATE TABLE IF NOT EXISTS editor_templates (id SERIAL PRIMARY KEY, title TEXT NOT NULL DEFAULT '', size TEXT NOT NULL DEFAULT 'post', width INTEGER NOT NULL, height INTEGER NOT NULL,
      data JSONB NOT NULL, thumb TEXT NOT NULL DEFAULT '', by_name TEXT NOT NULL DEFAULT '', created_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
  })().catch((e) => { ready = null; throw e; });
  await ready;
}

const clip = (v, n) => String(v ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n);
const row = (r) => r && ({ id: r.id, request_id: r.request_id, title: r.title, size: r.size, width: r.width, height: r.height, thumb: r.thumb, source: r.source, by: r.by_name,
  created_at: r.created_at, updated_at: r.updated_at, ...(r.data !== undefined ? { data: r.data, versions: r.versions || [] } : {}) });

// Checks the editor JSON: an object with a list of objects, no pasted pictures (they must be uploaded first).
export function cleanDesignData(data) {
  if (!data || typeof data !== "object" || Array.isArray(data) || !Array.isArray(data.objects)) throw new Error("That design couldn't be read. Please try again.");
  const text = JSON.stringify(data);
  if (text.length > MAX_JSON) throw new Error("This design is too big to save. Remove some pictures and try again.");
  // Pictures must be uploaded first; the one exception is a QR code (a small SVG the engine makes).
  if (/"src"\s*:\s*"data:(?!image\/svg\+xml;base64,)/.test(text)) throw new Error("A picture in this design hasn't finished uploading. Wait a moment and save again.");
  if (/javascript:/i.test(text)) throw new Error("That design couldn't be read. Please try again.");
  return JSON.parse(text);
}
function cleanThumb(t) {
  t = String(t || "");
  return /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(t) && t.length <= MAX_THUMB ? t : "";
}
function sizeOf(size, w, h) {
  const s = EDITOR_SIZES[size];
  if (s) return { size, w: s.w, h: s.h };
  w = Math.round(Number(w)); h = Math.round(Number(h));
  if (!(w >= 100 && w <= 6000 && h >= 100 && h <= 6000)) throw new Error("Pick a size for the design.");
  return { size: "custom", w, h };
}

export async function listDesigns({ requestId, limit = 60 } = {}) {
  await schema();
  const cols = "id, request_id, title, size, width, height, thumb, source, by_name, created_at, updated_at";
  const rows = requestId
    ? (await q(`SELECT ${cols} FROM editor_designs WHERE request_id = $1 ORDER BY updated_at DESC LIMIT $2`, [requestId, limit]))
    : (await q(`SELECT ${cols} FROM editor_designs ORDER BY updated_at DESC LIMIT $1`, [limit]));
  return rows.map(row);
}
export async function getDesign(id) {
  await schema();
  const rows = await q(`SELECT * FROM editor_designs WHERE id = $1`, [Number(id)]);
  return row(rows[0]) || null;
}
// New design (no id) or an update. Returns the saved design (without its JSON, which the browser already has).
// Versions (Change with chat and restore points): newest kept, at most 15 and about 1.2 MB in all.
export function cleanVersions(list) {
  const out = []; let size = 0;
  for (const v of (Array.isArray(list) ? list : []).slice(-15).reverse()) {
    try {
      const data = cleanDesignData(v?.data); const n = JSON.stringify(data).length;
      if (size + n > 1_200_000) break;
      size += n; out.unshift({ label: clip(v.label, 160) || "Version", at: clip(v.at, 40) || new Date().toISOString(), data });
    } catch { /* a version that can't be read is dropped */ }
  }
  return out;
}
export async function saveEditorDesign(d, by = "") {
  await schema();
  const data = cleanDesignData(d.data);
  const versions = d.versions === undefined ? null : cleanVersions(d.versions);
  const { size, w, h } = sizeOf(d.size, d.width, d.height);
  const title = clip(d.title, 100) || "Untitled design";
  const reqId = Number.isInteger(Number(d.request_id)) && Number(d.request_id) > 0 ? Number(d.request_id) : null;
  const thumb = cleanThumb(d.thumb);
  const source = ["editor", "template", "ai", "engine"].includes(d.source) ? d.source : "editor";
  if (d.id) {
    const rows = await q(`UPDATE editor_designs SET title = $2, size = $3, width = $4, height = $5, data = $6, thumb = CASE WHEN $7 = '' THEN thumb ELSE $7 END,
      request_id = $8, by_name = $9, versions = COALESCE($10::jsonb, versions), updated_at = now() WHERE id = $1 RETURNING *`, [Number(d.id), title, size, w, h, JSON.stringify(data), thumb, reqId, clip(by, 60), versions ? JSON.stringify(versions) : null]);
    if (!rows[0]) throw new Error("That design was deleted. Save it as a new one.");
    return row({ ...rows[0], data: undefined, versions: undefined });
  }
  const rows = await q(`INSERT INTO editor_designs (request_id, title, size, width, height, data, thumb, source, by_name, versions)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb) RETURNING *`, [reqId, title, size, w, h, JSON.stringify(data), thumb, source, clip(by, 60), JSON.stringify(versions || [])]);
  return row({ ...rows[0], data: undefined, versions: undefined });
}
export async function duplicateDesign(id, by = "") {
  await schema();
  const rows = await q(`INSERT INTO editor_designs (request_id, title, size, width, height, data, thumb, source, by_name)
    SELECT request_id, left('Copy of ' || title, 100), size, width, height, data, thumb, source, $2 FROM editor_designs WHERE id = $1 RETURNING *`, [Number(id), clip(by, 60)]);
  if (!rows[0]) throw new Error("That design no longer exists.");
  return row({ ...rows[0], data: undefined, versions: undefined });
}
export async function deleteEditorDesign(id) {
  await schema();
  await q(`DELETE FROM editor_designs WHERE id = $1`, [Number(id)]);
}

// A picture for the editor (photo, logo, reference, a template's background). Returns { url } of our stored file.
export async function uploadEditorFile({ name, type, data }) {
  type = String(type || "");
  if (!UPLOAD_TYPES.includes(type)) throw new Error("Upload a picture (JPG, PNG, WebP or SVG).");
  const buf = Buffer.from(String(data || ""), "base64");
  if (!buf.length) throw new Error("That file is empty.");
  if (buf.length > MAX_UPLOAD) throw new Error("That picture is too big (max 8 MB).");
  if (!looksLike(type, buf)) throw new Error("That file isn't the picture type it says it is.");
  const ext = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/svg+xml": "svg" }[type];
  const base = String(name || "picture").replace(/\.[a-z0-9]+$/i, "").replace(/[^\w\- ]+/g, "_").slice(0, 50) || "picture";
  const { url } = await putFile(`editor/${new Date().toISOString().slice(0, 7)}/${base}.${ext}`, buf, { contentType: type });
  return { url };
}
// The file's first bytes must match its type (so a script can't be uploaded as a "picture").
function looksLike(type, b) {
  if (type === "image/jpeg") return b[0] === 0xff && b[1] === 0xd8;
  if (type === "image/png") return b.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (type === "image/webp") return b.slice(0, 4).toString() === "RIFF" && b.slice(8, 12).toString() === "WEBP";
  if (type === "image/svg+xml") { const t = b.slice(0, 4000).toString("utf8"); return /<svg[\s>]/i.test(t) && !/<script|on\w+\s*=|javascript:/i.test(b.toString("utf8")); }
  return false;
}

// ---------- ⭐ Your templates: a design saved to start new ones from ----------
// The customer's own details never travel into a template: their photos and logo become empty spots, phone numbers
// and emails become samples (08000000000), and a QR code (which holds their number) becomes an empty spot.
const PHONE_RE = /(\+?234|\b0)[789][01]\d[\s-]?\d{3}[\s-]?\d{4}/g, EMAIL_RE = /[\w.+-]+@[\w-]+\.[\w.]+/g;
export function templateData(data) {
  const d = cleanDesignData(data);
  d.objects = d.objects.map((o) => {
    if (o.type === "Textbox" || o.type === "IText" || o.type === "Text") return { ...o, text: String(o.text || "").replace(PHONE_RE, "08000000000").replace(EMAIL_RE, "hello@example.com") };
    const isImg = /image/i.test(String(o.type)), name = String(o.name || "");
    if (isImg || (o.slot && o.slot.url)) {
      const w = (o.width || 0) * Math.abs(o.scaleX || 1), h = (o.height || 0) * Math.abs(o.scaleY || 1);
      const left = o.originX === "center" ? o.left - w / 2 : o.left, top = o.originY === "center" ? o.top - h / 2 : o.top;
      const kind = /^QR/i.test(name) ? "QR code" : /logo/i.test(name) ? "Logo spot" : /background/i.test(name) ? null : "Photo spot";
      if (!kind) return o; // a background picture (our own) stays
      return { type: "Rect", name: kind, left, top, width: w, height: h, angle: o.angle || 0, fill: kind === "Photo spot" ? "#D9DEE7" : "rgba(255,255,255,0.35)", strokeWidth: 0,
        slot: { url: "", shape: kind === "Photo spot" ? (o.slot && o.slot.shape) || "rect" : "contain", ...(kind === "QR code" ? { as: "QR code" } : {}) } };
    }
    return o;
  });
  return d;
}
export async function saveTemplate({ title, size, width, height, data, thumb }, by = "") {
  await schema();
  const z = sizeOf(String(size || ""), Number(width), Number(height));
  const d = templateData(data);
  const [{ n }] = await q(`SELECT count(*)::int AS n FROM editor_templates`);
  if (n >= 300) throw new Error("You have 300 templates: delete some old ones first.");
  // The preview is drawn again from the cleaned design (by the editor, editor_tpl_thumb), so it never shows their details.
  const [r] = await q(`INSERT INTO editor_templates (title, size, width, height, data, thumb, by_name) VALUES ($1,$2,$3,$4,$5,'',$6) RETURNING id, title, size, width, height, created_at`,
    [clip(title, 80) || "Template", z.size, z.w, z.h, JSON.stringify(d), clip(by, 60)]);
  void thumb;
  return { ...r, data: d };
}
export async function setTemplateThumb(id, thumb) { await schema(); await q(`UPDATE editor_templates SET thumb = $2 WHERE id = $1`, [Number(id), cleanThumb(thumb)]); }
export async function listTemplates(size) {
  await schema();
  return size ? q(`SELECT id, title, size, width, height, thumb, created_at FROM editor_templates WHERE size = $1 ORDER BY id DESC LIMIT 100`, [String(size)])
    : q(`SELECT id, title, size, width, height, thumb, created_at FROM editor_templates ORDER BY id DESC LIMIT 200`);
}
export async function getTemplate(id) { await schema(); return (await q(`SELECT * FROM editor_templates WHERE id = $1`, [Number(id)]))[0] || null; }
export async function deleteTemplate(id) { await schema(); await q(`DELETE FROM editor_templates WHERE id = $1`, [Number(id)]); }

// 🗄️ Lets a restore create these tables before putting rows back.
export const ensureTables = () => schema();
