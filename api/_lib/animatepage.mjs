// 🎬 Public "Animate your flyer" page (OFF by default; the owner turns it on in Settings → Order desk).
// The customer uploads a flyer, brushes the parts that should move, picks a ready look, and watches a free preview
// with PREVIEW across it (made on their own phone, so it costs us nothing). Ordering records the full video on their
// phone and sends it to us privately; it's finished on our server into the order's final files, and only reaches the
// customer when the admin sends the download link after payment (or by "Auto-deliver" if the owner allows it).
// While off, /animate is "not found" except with the owner's private test link (Settings shows it).
import { randomBytes } from "node:crypto";
import { getMeta, setMeta, createRequest, updateRequest, ensureDocToken, reference, esc } from "./store.mjs";
import { putFile } from "./platform.mjs";

const n = (v, lo, hi, d) => { const x = Math.round(Number(v)); return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d; };
const clip = (v, k) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, k);
const bad = (m, status = 400) => Object.assign(new Error(m), { status });

export async function settings() {
  let s = {}; try { s = JSON.parse((await getMeta(["animate_page"])).animate_page || "{}") || {}; } catch { s = {}; }
  let tryKey = s.try_key;
  if (!/^[a-f0-9]{24}$/.test(tryKey || "")) { tryKey = randomBytes(12).toString("hex"); await setMeta("animate_page", JSON.stringify({ ...s, try_key: tryKey })); }
  return {
    on: s.on === true, price: n(s.price, 0, 1_000_000, 0), ai_on: s.ai_on === true, ai_price: n(s.ai_price, 0, 1_000_000, 0),
    delivery: clip(s.delivery, 160) || "Your video is ready within 24 hours after payment.",
    share_on: s.share_on === true, share_text: clip(s.share_text, 300) || "You're invited! 🎉 Watch our invite and save the date.",
    try_key: tryKey,
  };
}
export async function saveSettings(x = {}) {
  const cur = await settings();
  const next = { ...cur };
  for (const k of ["on", "ai_on", "share_on"]) if (x[k] !== undefined) next[k] = x[k] === true;
  for (const k of ["price", "ai_price"]) if (x[k] !== undefined) next[k] = n(x[k], 0, 1_000_000, 0);
  for (const k of ["delivery", "share_text"]) if (x[k] !== undefined) next[k] = clip(x[k], k === "delivery" ? 160 : 300);
  if (x.new_try_key) next.try_key = randomBytes(12).toString("hex");
  if (next.on && !next.price) throw bad("Set the price before turning the page on.");
  await setMeta("animate_page", JSON.stringify(next));
  return settings();
}
/** Whether this visitor may use the page: on for everyone, or the owner's private test link while off. */
export async function allowed(tryKey) { const s = await settings(); return s.on || (tryKey && tryKey === s.try_key) ? s : null; }

const OCCASIONS = ["Birthday", "Wedding", "Burial / remembrance", "Church / programme", "Christmas / New Year", "Sale / promo", "Food & drinks", "Business", "Other"];
export { OCCASIONS };

/** The order: their details, their flyer, the full recording made on their phone, and what they chose. */
export async function order(body, tryKey) {
  const s = await allowed(tryKey); if (!s) throw bad("Not found", 404);
  const name = clip(body.name, 80), contact = clip(body.contact, 40).replace(/[^\d+ ]/g, ""), email = clip(body.email, 120);
  if (name.length < 2) throw bad("Please type your name.");
  if (contact.replace(/\D/g, "").length < 10) throw bad("Please type your WhatsApp number.");
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw bad("That email doesn't look right (or leave it empty).");
  const kind = body.kind === "ai" && s.ai_on ? "ai" : "standard";
  const c = body.consent || {};
  if (kind === "ai") {
    if (c.customer !== true) throw bad("Please tick that we may send your flyer to our AI provider to make it move.");
    if (c.people !== true) throw bad("Please tick that everyone in the photo agreed.");
    if (c.child !== true && c.child !== false) throw bad("Please say whether a child (under 18) is in the photo.");
    if (c.child === true && c.guardian !== true) throw bad("A child is in the photo: please tick that a parent or guardian agreed.");
  }
  const fm = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(body.flyer || ""));
  if (!fm) throw bad("Please upload your flyer again.");
  const flyerBuf = Buffer.from(fm[2], "base64"); if (flyerBuf.length > 4 * 1024 * 1024) throw bad("The flyer picture is too big (4 MB at most).");
  const video = String(body.video || "").replace(/^data:[^,]*,/, "");
  if (!/^[A-Za-z0-9+/=]{1000,}$/.test(video)) throw bad("The video didn't come through. Please try again.");
  const vb = Buffer.from(video.slice(0, 64), "base64");
  if (!(vb.readUInt32BE(0) === 0x1a45dfa3 || vb.subarray(4, 8).toString() === "ftyp")) throw bad("The video didn't come through. Please try again.");
  const price = kind === "ai" ? s.ai_price || s.price : s.price;
  const occasion = OCCASIONS.includes(body.occasion) ? body.occasion : "Other";
  const format = ["story", "portrait", "square"].includes(body.format) ? body.format : "story";

  const flyer = await putFile(`animate/${Date.now()}-flyer.${fm[1] === "png" ? "png" : "jpg"}`, flyerBuf, { contentType: `image/${fm[1]}` });
  const details = [
    `Animated flyer (from the Animate your flyer page)`,
    `Type: ${kind === "ai" ? "AI motion (photo comes alive), needs your AI motion run and review" : "Standard animation (made from their choices)"}`,
    `Occasion: ${occasion}`, `Format: ${format === "story" ? "Status / reels 9:16" : format === "portrait" ? "Feed 4:5" : "Square 1:1"}`,
    `Their look: ${clip(body.look, 80) || "their own"}`, body.wish ? `Their wish: ${clip(body.wish, 300)}` : "",
    `Their flyer: ${flyer.url}`,
    kind === "ai" ? `AI permission: customer ✓, everyone in it ✓${c.child ? ", parent/guardian ✓ (child in photo)" : ", no child in photo"}` : "",
    `Plan: ${clip(body.plan, 900)}`,
  ].filter(Boolean).join("\n");
  const row = await createRequest({ name, contact, email: email || null, interest: "Animated flyer", details, came_from: "animate page" });
  await updateRequest(row.id, { quote_amount: price });
  const { setDesk, addHistory } = await import("./desk.mjs");
  // They saw and chose the preview on the page: that's their approval (the full video still waits for payment).
  await setDesk(row.id, { approval: { round: 1, sent_at: new Date().toISOString(), answer: "approved", at: new Date().toISOString(), via: "animate page" }, approved_at: new Date().toISOString() });
  await addHistory(row.id, { what: "approved", by: "Customer", text: `Chose and approved their animation on the Animate your flyer page (${kind === "ai" ? "AI motion" : "standard"}, ₦${price.toLocaleString("en-NG")})` });
  // The full video, made on their phone, finished on our server into the final files (never sent before payment).
  const VJ = await import("./videojobs.mjs");
  await VJ.enqueue(row.id, { data: video, name: `animated-flyer-${reference(row.id).toLowerCase()}`, anim: { style: "custom", format, length: n(body.length, 5, 15, 8) }, gif: false }, "Animate page").catch((e) => console.error("animate page video", e.message));
  const tok = await ensureDocToken(row.id);
  try {
    const { alert } = await import("./alerts.mjs");
    await alert("order", `🎬 New animated flyer order from ${name} (${reference(row.id)})`, `<p><b>${esc(name)}</b> (${esc(contact)}) ordered an animated flyer (${kind === "ai" ? "AI motion" : "standard"}, ₦${price.toLocaleString("en-NG")}) for ${esc(occasion)}. The video is being finished into the order's final files. Check it, then send the download link once they've paid.</p>`);
  } catch { /* alerts are best-effort */ }
  return { id: row.id, ref: reference(row.id), pay: tok?.doc_token ? `/pay?t=${tok.doc_token}` : null, price, delivery: s.delivery };
}

/** The page itself (phone first). The work happens in /assets/animate.js with our motion engine. */
export function pageHtml(s, tryKey) {
  const naira = (x) => "₦" + Number(x || 0).toLocaleString("en-NG");
  const cfg = { price: s.price, ai: s.ai_on ? s.ai_price || s.price : 0, delivery: s.delivery, occasions: OCCASIONS, t: tryKey || "" };
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Animate your flyer · SIRRADDO</title><meta name="description" content="Make your flyer move: pick what moves, see a free preview, then get the video to share on WhatsApp.">
${s.on ? "" : '<meta name="robots" content="noindex, nofollow">'}<link rel="icon" href="/favicon.ico"><link rel="stylesheet" href="/assets/styles.css">
<style>
body{background:#0F1B3D;color:#fff;margin:0;font-family:Inter,system-ui,sans-serif}.am{max-width:560px;margin:0 auto;padding:18px 16px 60px}
.am h1{font-size:1.9rem;line-height:1.15;margin:8px 0;color:#fff}.am h1 b{color:#E8B230}.am .lead{color:#C9D2E6;margin:0 0 14px}
.am-step{background:#fff;color:#13254F;border-radius:16px;padding:14px;margin:14px 0;box-shadow:0 8px 24px rgba(0,0,0,.25)}.am-step h2{font-size:1.1rem;margin:0 0 8px}
.am-step[hidden]{display:none}.am .btn{display:inline-flex;align-items:center;justify-content:center;min-height:48px;padding:10px 16px;border-radius:12px;border:0;background:#E8B230;color:#13254F;font-weight:800;font-size:1rem;cursor:pointer;text-decoration:none}
.am .btn2{background:#13254F;color:#fff}.am .btn3{background:#EEF2FA;color:#13254F}.am input,.am select,.am textarea{width:100%;box-sizing:border-box;min-height:46px;border:1px solid #C8D0DC;border-radius:10px;padding:10px;font:inherit;font-size:16px}
.am label{display:block;font-weight:700;margin:10px 0 4px}.am .chk{display:flex;gap:10px;font-weight:600;align-items:flex-start}.am .chk input{width:22px;height:22px;min-height:0;flex:none}
.am .muted{color:#5B6478;font-size:.9rem}.am .chips{display:flex;flex-wrap:wrap;gap:8px}.am .chip{border:2px solid #E1E6EF;border-radius:999px;padding:8px 12px;background:#fff;font-weight:700;min-height:40px;cursor:pointer}
.am .chip.on{border-color:#E8B230;background:#FFF8E6}.am .plans{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}.am .plan{border:2px solid #E1E6EF;border-radius:12px;padding:4px;background:#fff;cursor:pointer;font:inherit}
.am .plan.on{border-color:#E8B230;box-shadow:0 0 0 3px rgba(232,178,48,.3)}.am .plan canvas{width:100%;height:auto;border-radius:8px;display:block}.am .plan b{display:block;font-size:.78rem;margin-top:4px}
.am .stage{position:relative;border-radius:14px;overflow:hidden;background:#EEF2FA}.am .stage canvas{width:100%;height:auto;display:block}
.am .wm{position:absolute;inset:0;pointer-events:none;display:grid;place-items:center;overflow:hidden}.am .wm span{transform:rotate(-28deg);font-weight:900;font-size:2rem;color:rgba(255,255,255,.4);text-shadow:0 0 3px rgba(0,0,0,.5);white-space:nowrap;letter-spacing:.06em}
.am .kinds{display:grid;gap:8px}.am .kind{background:#fff !important;color:#13254F;display:flex;gap:10px;align-items:flex-start;border:2px solid #E1E6EF;border-radius:12px;padding:10px;cursor:pointer}.am .kind:has(input:checked){border-color:#E8B230;background:#FFF8E6 !important}.am .kind input{width:22px;height:22px;min-height:0;flex:none}
.am .msg{min-height:1.2em;font-weight:700;color:#B4231A}.am .ok{color:#1B7F3B}.am .bar{height:8px;background:#EEF2FA;border-radius:8px;overflow:hidden}.am .bar i{display:block;height:100%;width:0;background:#E8B230}
.mf{display:grid;gap:10px}.mf-stage{background:#EEF2FA;border-radius:10px;padding:6px}.mf-canvas{width:100%;height:auto;max-height:62vh;object-fit:contain;display:block;margin:0 auto;touch-action:none}
.mf-list{display:grid;gap:6px}.mf-row{display:grid;grid-template-columns:14px 1fr 1fr auto;gap:6px;align-items:center;padding:4px;border-radius:8px;border:1px solid transparent}.mf-row.is-on{border-color:#E8B230;background:#FFF8E6}
.mf-row select,.mf-row input{min-height:40px;min-width:0}.mf-dot{width:14px;height:14px;border-radius:50%}.admin-actions{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.admin-btn{min-height:44px;padding:8px 12px;border-radius:10px;border:1px solid #C8D0DC;background:#fff;color:#13254F;font-weight:700;font:inherit;cursor:pointer}.admin-btn--primary{background:#E8B230;border-color:#E8B230}.admin-btn--small{min-height:40px}.admin-btn.is-on{border-color:#E8B230;background:#FFF8E6}
.admin-meta{color:#5B6478;font-size:.9rem}.mo-lab{display:flex;gap:6px;align-items:center}
</style></head><body><main class="am">
<a href="/" aria-label="SIRRADDO home" style="text-decoration:none;font-weight:900;font-size:1.5rem;letter-spacing:-.02em;color:#fff">SI<span style="color:#E8B230">RR</span>A<span style="color:#E8B230">DD</span>O</a>
<h1>Make your flyer <b>move</b></h1>
<p class="lead">Upload your flyer, brush what should move, and watch a free preview. Happy with it? Order it and share the video with your guests on WhatsApp. From ${naira(s.price)}.</p>
<section class="am-step" id="s1"><h2>1. Upload your flyer</h2><input type="file" id="file" accept="image/*"><p class="muted">A clear JPG or PNG of the finished flyer.</p></section>
<section class="am-step" id="s2" hidden><h2>2. Brush the parts that should move</h2><p class="muted">Tap “＋ New part”, choose what it is, then brush over it with your finger. Words, phone numbers and prices stay sharp. Only what you brush moves.</p><div id="brush"></div></section>
<section class="am-step" id="s3" hidden><h2>3. Pick a look</h2><label for="occ">What is it for?</label><select id="occ"></select>
<div class="plans" id="plans" style="margin-top:10px"></div>
<div class="stage" style="margin-top:12px"><canvas id="pv" width="360" height="640"></canvas><div class="wm" aria-hidden="true"><span>PREVIEW · SIRRADDO</span></div></div>
<label for="wish">Anything else? (optional)</label><input id="wish" maxlength="300" placeholder="e.g. make the headline come in first">
<div class="admin-actions" style="margin-top:8px"><button class="admin-btn" type="button" id="back2">← Change what moves</button></div></section>
<section class="am-step" id="s4" hidden><h2>4. Your details</h2>
<div class="kinds" id="kinds"></div>
<div id="aiOk" hidden><label class="chk"><input type="checkbox" id="c1"> I agree my flyer is sent to an AI provider to make the photo move.</label><label class="chk"><input type="checkbox" id="c2"> Everyone in the photo agreed.</label>
<label for="child">Is a child (under 18) in the photo?</label><select id="child"><option value="">Choose…</option><option value="no">No</option><option value="yes">Yes</option></select>
<label class="chk" id="gRow" hidden><input type="checkbox" id="c3"> A parent or guardian of the child agreed.</label></div>
<label for="fmt">Where will you post it?</label><select id="fmt"><option value="story">WhatsApp status / reels (tall)</option><option value="portrait">Instagram / Facebook feed</option><option value="square">Square</option></select>
<label for="nm">Your name</label><input id="nm" autocomplete="name" maxlength="80">
<label for="ph">WhatsApp number</label><input id="ph" type="tel" inputmode="tel" autocomplete="tel" maxlength="20" placeholder="e.g. 08000000000">
<label for="em">Email (optional)</label><input id="em" type="email" autocomplete="email" maxlength="120">
<p class="muted">${esc(s.delivery)} Nothing is sent before you pay, and we check every video first.</p>
<button class="btn" type="button" id="go" style="width:100%;margin-top:6px">Order and pay</button><div class="bar" id="bar" hidden style="margin-top:10px"><i></i></div><p class="msg" id="msg" role="status"></p></section>
<p class="muted" style="color:#9FB0D0">SIRRADDO GLOBAL LIMITED · RC 9939920 · <a href="/terms" style="color:#E8B230">Terms</a> · <a href="/privacy" style="color:#E8B230">Privacy</a></p>
</main><script>window.AM=${JSON.stringify(cfg).replace(/</g, "\\u003c")};</script><script src="/assets/motion.js"></script><script src="/assets/animate.js"></script></body></html>`;
}
