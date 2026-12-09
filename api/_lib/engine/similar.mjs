// Similarity check (Phase 15c): a fingerprint of each picture (difference hash of a 9×8 grey version + a 3×3 colour
// grid). New designs are compared with every saved reference; anything too close is rejected. This is a safety net
// against accidental near-copies, not legal protection: it can't judge ideas, wording or a design that copies only part
// of another one.
import { spawn } from "node:child_process";

async function ffmpegBin() { try { return (await import("ffmpeg-static")).default; } catch { return null; } }
function raw(bin, buf, w, h, fmt) {
  return new Promise((resolve, reject) => {
    const p = spawn(bin, ["-hide_banner", "-loglevel", "error", "-i", "pipe:0", "-frames:v", "1", "-vf", `scale=${w}:${h}:flags=area,format=${fmt}`, "-f", "rawvideo", "pipe:1"], { stdio: ["pipe", "pipe", "pipe"] });
    const out = []; const t = setTimeout(() => { p.kill("SIGKILL"); reject(new Error("timed out")); }, 15000);
    p.stdout.on("data", (d) => out.push(d)); p.on("error", (e) => { clearTimeout(t); reject(e); });
    p.on("close", (c) => { clearTimeout(t); c === 0 ? resolve(Buffer.concat(out)) : reject(new Error("could not read the picture")); });
    p.stdin.on("error", () => {}); p.stdin.end(buf);
  });
}
/** { hash: 16 hex chars, grid: 27 numbers } for a JPG/PNG/WebP picture. */
export async function fingerprint(buf) {
  const bin = await ffmpegBin();
  if (!bin) throw new Error("Pictures can't be compared right now.");
  const g = await raw(bin, buf, 9, 8, "gray");
  let bits = "";
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) bits += g[y * 9 + x] > g[y * 9 + x + 1] ? "1" : "0";
  const hash = BigInt("0b" + bits).toString(16).padStart(16, "0");
  const c = await raw(bin, buf, 3, 3, "rgb24");
  return { hash, grid: [...c] };
}
const hamming = (a, b) => { let x = BigInt("0x" + a) ^ BigInt("0x" + b), n = 0; while (x) { n += Number(x & 1n); x >>= 1n; } return n; };
/** 0 (different) … 1 (the same picture): layout from the grey hash, colours from the grid. */
export function similarity(a, b) {
  if (!a?.hash || !b?.hash) return 0;
  const shape = 1 - hamming(a.hash, b.hash) / 64;
  let col = 1;
  if (a.grid?.length === 27 && b.grid?.length === 27) { let d = 0; for (let i = 0; i < 27; i++) d += Math.abs(a.grid[i] - b.grid[i]); col = 1 - d / (27 * 255); }
  return +(shape * 0.75 + col * 0.25).toFixed(3);
}
