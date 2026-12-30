// Phase 9: animation styles (library, your own styles, per-order settings, remembered choice, limits).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startHarness } from "./harness.mjs";

let h, AN;
before(async () => { h = await startHarness(); AN = await import("../api/_lib/animation.mjs"); });
after(async () => { await h.close(); });
const J = { "content-type": "application/json" };

test("animation settings are checked: unknown styles, speeds and lengths fall back to safe values", async () => {
  const s = await AN.cleanSettings({ style: "explode", speed: 9, first: "text", gap: -1, loop: false, format: "cinema", length: 99 });
  assert.deepEqual(s, { style: "slide-bottom", speed: 2, first: "text", gap: 0, loop: false, format: "design", length: 15 });
  const ok = await AN.cleanSettings({ style: "typewriter", speed: 0.75, format: "square", length: 8 });
  assert.equal(ok.style, "typewriter"); assert.equal(ok.format, "square"); assert.equal(ok.length, 8);
  const both = await AN.cleanOrderAnim({ all: { style: "fade" }, per: { 1: { style: "bounce", format: "wide" }, bad: { style: "fade" } } });
  assert.equal(both.all.style, "fade"); assert.equal(both.per["1"].style, "bounce"); assert.equal(both.per["1"].format, "wide"); assert.ok(!("bad" in both.per));
});

test("style library: add your own style without code, switch styles off; public list for the browser", async () => {
  const saved = await h.action({ action: "anim_lib_save", library: { custom: [{ label: "Slide up slowly", direction: "bottom", distance: 0.6, start_size: 70, ease: "back", seconds: 1.4 }], off: { bounce: true, none: true } } });
  assert.equal(saved.status, 200, saved.text);
  const st = saved.json.custom[0];
  assert.equal(st.id, "c-slide-up-slowly"); assert.deepEqual(st.from, { y: 0.6, scale: 0.7, alpha: 0 }); assert.equal(st.ease, "back"); assert.equal(st.dur, 1.4);
  assert.deepEqual(saved.json.off, { bounce: true }, "'none' can't be switched off");
  assert.equal((await h.action({ action: "anim_lib_save", library: { custom: [{ label: "" }] } })).status, 400);
  const pub = (await h.call("GET", "/api/order?anim=1")).json;
  assert.equal(pub.custom[0].label, "Slide up slowly"); assert.equal(pub.off.bounce, true); assert.equal(pub.max_len, 15);
  // A style that's off can't be chosen; your own can.
  assert.equal((await AN.cleanSettings({ style: "bounce" })).style, "slide-bottom");
  assert.equal((await AN.cleanSettings({ style: "c-slide-up-slowly" })).style, "c-slide-up-slowly");
  // Limits: editable, checked.
  assert.equal((await h.action({ action: "anim_limits_save", limits: { max_len: 60 } })).status, 400);
  const lim = (await h.action({ action: "anim_limits_save", limits: { max_len: 20, job_seconds: 120 } })).json.limits;
  assert.equal(lim.max_len, 20); assert.equal(lim.job_seconds, 120);
  assert.equal((await AN.cleanSettings({ length: 25 })).length, 20);
  await h.action({ action: "anim_lib_save", library: { custom: [], off: {} } });
  await h.action({ action: "anim_limits_save", limits: { max_len: 15, job_seconds: 90 } });
});

test("the customer's style is saved with an animated order and remembered for their next one; admin can change it", async () => {
  const o1 = await h.call("POST", "/api/order", { service: "Flyer design", words: "Cakes for every party this weekend", name: "Anim Test", contact: "08000009991", extras: ["animated"],
    anim: { all: { style: "pop-in", speed: 1.5, first: "text", format: "square" }, per: { 0: { style: "wipe" } } } }, { ...J, "x-forwarded-for": "10.30.0.1" });
  assert.equal(o1.status, 200, o1.text);
  const id1 = Number(o1.json.ref.replace(/\D/g, ""));
  const a1 = (await h.row(id1)).desk.anim;
  assert.equal(a1.all.style, "pop-in"); assert.equal(a1.all.first, "text"); assert.equal(a1.all.format, "square"); assert.equal(a1.per["0"].style, "wipe"); assert.equal(a1.by, "customer");
  // Repeat order without choosing: last time's style.
  const o2 = await h.call("POST", "/api/order", { service: "Social media designs", words: "Post 1: New year cakes on sale now", name: "Anim Test", contact: "08000009991", extras: ["animated"] }, { ...J, "x-forwarded-for": "10.30.0.2" });
  const a2 = (await h.row(Number(o2.json.ref.replace(/\D/g, "")))).desk.anim;
  assert.equal(a2.all.style, "pop-in"); assert.equal(a2.by, "last order");
  // No animated extra → nothing saved.
  const o3 = await h.call("POST", "/api/order", { service: "Business card design", words: "Plain card please thanks", name: "Anim Test", contact: "08000009991" }, { ...J, "x-forwarded-for": "10.30.0.3" });
  assert.ok(!(await h.row(Number(o3.json.ref.replace(/\D/g, "")))).desk.anim);
  // Admin changes it.
  const sv = await h.action({ action: "anim_save", id: id1, anim: { all: { style: "typewriter", length: 12 } } });
  assert.equal(sv.status, 200, sv.text); assert.equal(sv.json.anim.all.style, "typewriter"); assert.equal(sv.json.anim.all.length, 12);
  assert.equal((await h.action({ action: "anim_get", id: id1 })).json.anim.all.style, "typewriter");
});

test("approval page: moving previews of their own design; the customer's style (all or per design) is saved by the private link", async () => {
  const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
  const o = await h.call("POST", "/api/order", { service: "Social media designs", words: "Post 1: Cakes\nPost 2: Drinks", name: "Approve Anim", contact: "08000009981", extras: ["animated"] }, { ...J, "x-forwarded-for": "10.30.1.1" });
  const id = Number(o.json.ref.replace(/\D/g, ""));
  await h.action({ action: "desk_file", id, kind: "design", name: "post1.png", data: PNG });
  await h.action({ action: "desk_file", id, kind: "design", name: "post2.png", data: PNG });
  const s1 = await h.action({ action: "desk_approval", id });
  const t = new URL(s1.json.link).searchParams.get("t");
  const pg = (await h.call("GET", `/approve?t=${t}`)).text;
  assert.match(pg, /How your video will move/); assert.match(pg, /movement that suits your design/); assert.match(pg, /\/assets\/anim\.js/);
  const r = await h.call("POST", "/approve", { t, action: "anim", anim: { all: { style: "fade", format: "square" }, per: { 1: { style: "zoom-in" } } } }, J);
  assert.equal(r.status, 200, r.text);
  const a = (await h.row(id)).desk.anim;
  assert.equal(a.all.style, "fade"); assert.equal(a.all.format, "square"); assert.equal(a.per["1"].style, "zoom-in"); assert.equal(a.by, "customer");
  assert.equal((await h.call("POST", "/approve", { t: t.slice(0, -2) + "zz", action: "anim", anim: {} }, J)).status, 404);
  // Orders without the animated extra don't show it.
  const o2 = await h.call("POST", "/api/order", { service: "Flyer design", words: "Plain flyer for my shop", name: "Approve Anim", contact: "08000009982" }, { ...J, "x-forwarded-for": "10.30.1.2" });
  const id2 = Number(o2.json.ref.replace(/\D/g, ""));
  await h.action({ action: "desk_file", id: id2, kind: "design", name: "v1.png", data: PNG });
  const t2 = new URL((await h.action({ action: "desk_approval", id: id2 })).json.link).searchParams.get("t");
  assert.doesNotMatch((await h.call("GET", `/approve?t=${t2}`)).text, /How your video will move/);
});

test("the real video moves the way the customer was shown: every picker style maps to the same entrance, within the rules", async () => {
  const M = (await import("../assets/motion.js")).default;
  const els = M.classify([{ type: "Rect", name: "Background", left: 0, top: 0, width: 1080, height: 1350 }, { type: "Textbox", name: "Headline", text: "Weekend offer", left: 100, top: 200, width: 880, height: 120, fontSize: 100 }, { type: "Textbox", name: "Phone", text: "0800 000 0000", left: 100, top: 1200, width: 880, height: 50, fontSize: 40 }], 1080, 1350);
  for (const [pick, want] of Object.entries(M.FROM_PICK)) {
    const plan = M.planFromPick(els, pick, { length: 8 });
    assert.ok(plan, pick); const head = els.find((e) => e.type === "headline");
    assert.equal(plan.parts[head.i].enter, want, pick);
    const bg = els.find((e) => e.type === "background"); assert.equal(plan.parts[bg.i].enter, "none");
  }
  assert.equal(M.planFromPick(els, "none"), null);
});
