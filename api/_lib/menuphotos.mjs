// Phase 13: a photo for each menu item. The owner uploads it in Manage my website (or we use a photo from their
// project form when they confirm a suggestion). We check it really is a JPG, PNG or WebP picture (by its bytes, not
// its name), refuse anything else or anything huge, then make two WebP copies with no hidden data (no location, no
// camera details): a small one for the menu and a larger one for the tap-to-enlarge view. The original stays private.
import { mkdtemp, writeFile, readFile, rm } from "node:fs/promises";
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { putFile, putPrivateFile, readStoredFile } from "./platform.mjs";
import { imageSize } from "./pictures.mjs";

export const MAX_PHOTO_BYTES = 8 * 1024 * 1024;
export const LAYOUTS = { names: "Names only", list: "List with small photos", cards: "Photo cards" };
export const layoutOf = (v) => (LAYOUTS[v] ? v : "names");
// The layout in use: the owner's choice, else a small-photo list when photos came with the project form, else names only.
export const menuLayoutOf = (b = {}) => layoutOf(b.menu_layout || ((b.services || []).some((s) => typeof s?.photo === "string") ? "list" : ""));

const bad = (msg) => Object.assign(new Error(msg), { status: 400 });
/** "jpeg" | "png" | "webp" from the file's first bytes, or null (SVG, GIF, HTML, PDF, anything else: refused). */
export function sniffImage(buf) {
  if (!buf || buf.length < 16) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpeg";
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") return "webp";
  return null;
}
/** Throws a plain-words error when the upload can't be used. */
export function checkPhoto(buf) {
  if (!buf?.length) throw bad("That file is empty.");
  if (buf.length > MAX_PHOTO_BYTES) throw bad("That photo is too big (max 8 MB).");
  const kind = sniffImage(buf);
  if (!kind) throw bad("Please choose a photo (JPG, PNG or WebP).");
  const size = imageSize(buf);
  if (!size || !size.w || !size.h) throw bad("That photo couldn't be read. Please try another one.");
  if (size.w > 12000 || size.h > 12000 || size.w * size.h > 50e6) throw bad("That photo is too large. Please use a normal phone photo.");
  if (size.w < 120 || size.h < 120) throw bad("That photo is too small. Please use a bigger one.");
  return { kind, ...size };
}

async function ffmpegBin() { try { return (await import("ffmpeg-static")).default; } catch { return null; } }
function run(bin, args, ms = 30000) {
  return new Promise((resolve, reject) => {
    const p = spawn(bin, args, { stdio: ["ignore", "ignore", "pipe"] });
    let err = "";
    const t = setTimeout(() => { p.kill("SIGKILL"); reject(new Error("timed out")); }, ms);
    p.stderr.on("data", (d) => { err = (err + d).slice(-2000); });
    p.on("error", (e) => { clearTimeout(t); reject(e); });
    p.on("close", (c) => { clearTimeout(t); c === 0 ? resolve() : reject(new Error("ffmpeg failed: " + err.slice(-300))); });
  });
}

/** Two clean WebP copies: thumb (up to 480 px wide) and large (up to 1400 px). Metadata dropped. */
export async function makeCopies(buf) {
  const info = checkPhoto(buf);
  const bin = await ffmpegBin();
  if (!bin) throw bad("Photos can't be processed right now. Please try again later.");
  const dir = await mkdtemp(join(tmpdir(), "menu-photo-"));
  try {
    const src = join(dir, "in." + (info.kind === "jpeg" ? "jpg" : info.kind));
    await writeFile(src, buf);
    const out = async (name, w, q) => {
      const f = join(dir, name);
      // -map_metadata -1: no EXIF / GPS / camera data in the copies.
      await run(bin, ["-hide_banner", "-loglevel", "error", "-y", "-i", src, "-map_metadata", "-1", "-frames:v", "1", "-threads", "1",
        "-vf", `scale='min(${w},iw)':-2:flags=lanczos`, "-c:v", "libwebp", "-quality", String(q), "-compression_level", "4", f]);
      const b = await readFile(f);
      return { buf: b, size: imageSize(b) };
    };
    const thumb = await out("t.webp", 480, 74), large = await out("l.webp", 1400, 80);
    return { thumb, large, w: info.w, h: info.h };
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

const slug = (s) => String(s || "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "item";
/** Saves an item photo: returns { thumb, large, w, h, tw, th, original, from?, at } to keep on the menu item. */
export async function saveMenuPhoto(requestId, itemName, buf, { from = "" } = {}) {
  const c = await makeCopies(buf);
  const base = `menu/${requestId}/${slug(itemName)}`;
  const [t, l, original] = await Promise.all([
    putFile(`${base}-thumb.webp`, c.thumb.buf, { contentType: "image/webp" }),
    putFile(`${base}.webp`, c.large.buf, { contentType: "image/webp" }),
    putPrivateFile(`${base}-original`, buf, "application/octet-stream"),
  ]);
  return { thumb: t.url, large: l.url, w: c.large.size?.w || c.w, h: c.large.size?.h || c.h, tw: c.thumb.size?.w || 480, th: c.thumb.size?.h || 360, original, ...(from ? { from } : {}), at: new Date().toISOString() };
}
/** Uses one of the owner's project-form photos for an item (only after they confirm the suggestion). */
export async function photoFromUpload(requestId, itemName, url) {
  const buf = await readStoredFile(url);
  if (!buf) throw bad("That photo couldn't be found.");
  return saveMenuPhoto(requestId, itemName, buf, { from: url });
}

// Suggestions: which of their photos may show which menu item. A file named after the item, or a picture the AI
// labelled (Phase 9) with words of the item's name. Only suggested: the owner confirms each one.
const words = (s) => String(s || "").toLowerCase().replace(/\.[a-z0-9]+$/, "").replace(/-[0-9a-f]{16}$/, "").split(/[^a-z0-9]+/).filter((w) => w.length > 2);
export function suggestPhotos(items, photos, labels = {}) {
  const used = new Set(items.map((s) => s.photo?.from).filter(Boolean));
  const out = {};
  for (const s of items) {
    if (s.photo) continue;
    const name = words(s.name);
    if (!name.length) continue;
    let best = null, bestScore = 0;
    for (const p of photos) {
      if (used.has(p.url)) continue;
      const fileWords = words(p.name || p.url.split("/").pop());
      const lab = labels[p.url];
      const labWords = lab && !["logo", "screenshot", "document"].includes(lab.label) ? words(`${lab.label} ${lab.description || ""}`) : [];
      const score = name.filter((w) => fileWords.includes(w)).length * 2 + name.filter((w) => labWords.includes(w)).length;
      if (score > bestScore) { best = p; bestScore = score; }
    }
    if (best) { out[s.i] = { url: best.url, why: bestScore >= 2 ? "named after it" : "looks like it" }; used.add(best.url); }
  }
  return out;
}
