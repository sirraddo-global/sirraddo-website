// 🧩 Brand kit workspace (step 1): business cards come with a back; cards and letterheads carry the person, phone,
// email, website and address (handles last).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startHarness } from "./harness.mjs";

let h;
before(async () => { h = await startHarness(); });
after(async () => { await h.close(); });
const words = "Kassy Treat & More\nCakes, small chops and parfaits\nAdeyemo Kaosarat\nCEO\n08000000000\nkassytreats@gmail.com\nkassytreats.com.ng\n12 Agbaakin Layout, Iwo Road, Ibadan\n@kassytreats";
const texts = (d) => d.objects.filter((o) => /text/i.test(o.type)).map((o) => o.text).join("\n");

test("business cards: every option has a front and a back (logo or monogram, name, line) on the opposite colour", async () => {
  const r = await h.action({ action: "engine_pool", category: "card", size: "card", count: 6, brief: { business: "Kassy Treat & More", what: "bakery", words } });
  assert.equal(r.status, 200, r.text);
  assert.ok(r.json.candidates.length >= 4);
  for (const c of r.json.candidates) {
    assert.ok(c.back, c.structure);
    const front = texts(c.data), back = texts(c.back);
    assert.match(front, /08000000000/); assert.match(front, /kassytreats@gmail\.com/); assert.match(front, /Adeyemo Kaosarat/); assert.match(front, /Iwo Road/);
    assert.match(back, /^KT$/m); assert.match(back, /Kassy Treat & More/i); assert.doesNotMatch(back, /08000000000/, "the back stays calm");
    assert.notEqual(c.back.background, c.data.background, "the back is on the opposite colour");
  }
});

test("letterheads: the footer keeps the address before social handles", async () => {
  const r = await h.action({ action: "engine_pool", category: "letterhead", size: "a4", count: 4, brief: { business: "Kassy Treat & More", what: "bakery", words } });
  for (const c of r.json.candidates) { const t = texts(c.data); assert.match(t, /08000000000/); assert.match(t, /kassytreats@gmail\.com/); assert.equal(c.back, undefined); }
  assert.ok(r.json.candidates.some((c) => /Iwo Road/.test(texts(c.data))));
});

test("★ shortlist → one approval page grouped by part; the customer picks one each (not a revision); you see their picks", async () => {
  const { execFileSync } = await import("node:child_process");
  const { mkdtempSync, readFileSync } = await import("node:fs");
  const { join } = await import("node:path"); const { tmpdir } = await import("node:os");
  const ffmpeg = (await import("ffmpeg-static")).default;
  const dir = mkdtempSync(join(tmpdir(), "kit-")), jpg = (src) => { const f = join(dir, src + ".jpg"); execFileSync(ffmpeg, ["-loglevel", "error", "-y", "-f", "lavfi", "-i", `${src}=s=600x400`, "-frames:v", "1", f]); return readFileSync(f).toString("base64"); };
  const id = Number((await h.call("POST", "/api/order", { service: "Brand kit", words: "Kassy Treat & More", name: "Kassy Test", contact: "08000004444" }, { "content-type": "application/json", "x-forwarded-for": "10.42.0.1" })).json.ref.replace(/\D/g, ""));
  for (const [part, src, n] of [["Logo", "testsrc", 1], ["Logo", "testsrc2", 2], ["Business card", "rgbtestsrc", 1]]) {
    const r = await h.action({ action: "desk_file", id, kind: "design", name: `${part}-${n}.jpg`, data: jpg(src), part, option: `Option ${n}`, brand: part === "Logo" ? { look: "luxury", palette: "1", fonts: 1, logo_url: `https://x.example/logo-${n}.png` } : null });
    assert.equal(r.status, 200, r.text); assert.equal(r.json.file.part, part);
  }
  const link = (await h.action({ action: "desk_approval", id })).json.link, t = new URL(link).searchParams.get("t");
  const pageHtml = (await h.call("GET", `/approve?t=${t}`)).text;
  assert.match(pageHtml, /pick your favourites/); assert.match(pageHtml, /1\. Logo/); assert.match(pageHtml, /2\. Business card/);
  const J = { "content-type": "application/json" };
  const row0 = await h.row(id), files = row0.desk.files.design;
  const logo2 = files.findIndex((f) => f.option === "Option 2" && f.part === "Logo"), card1 = files.findIndex((f) => f.part === "Business card");
  assert.equal((await h.call("POST", "/approve", { t, action: "choices", picks: { Logo: logo2 } }, J)).status, 400, "one for every group");
  assert.equal((await h.call("POST", "/approve", { t, action: "choices", picks: { Logo: card1, "Business card": card1 } }, J)).status, 400, "a pick must be in its own group");
  const ok = await h.call("POST", "/approve", { t, action: "choices", picks: { Logo: logo2, "Business card": card1 }, text: "Gold on the card please" }, J);
  assert.equal(ok.status, 200, ok.text);
  const row = await h.row(id);
  assert.equal(row.desk.picks.Logo.name, "Option 2");
  assert.deepEqual(row.desk.picks.Logo.brand, { look: "luxury", palette: "1", fonts: 1, logo_url: "https://x.example/logo-2.png" }, "the chosen logo's brand, for brand lock"); assert.equal(row.desk.picks["Business card"].name, "Option 1");
  assert.equal(row.desk.reply.kind, "chosen"); assert.match(row.desk.reply.text, /Gold on the card/);
  assert.equal(row.desk.revisions || 0, 0, "choosing isn't a revision");
  assert.equal((await h.call("POST", "/approve", { t, action: "choices", picks: { Logo: logo2, "Business card": card1 } }, J)).status, 409);
  assert.match((await h.call("GET", `/approve?t=${t}`)).text, /We have your choices/);
});

test("⭐ recommended: the best few of each set are marked (how many is a setting); 🔒 brand lock carries the chosen logo's look and picture", async () => {
  const r = await h.action({ action: "engine_pool", category: "post", size: "post", count: 8, brief: { business: "Kassy Treat & More", what: "bakery", words: "Christmas cake promo\n20% OFF\nCall 08000000000" } });
  const rec = r.json.candidates.filter((c) => c.recommended);
  assert.equal(rec.length, 3);
  const best = Math.max(...r.json.candidates.map((c) => c.score));
  assert.ok(rec.some((c) => c.score === best));
  await h.action({ action: "engine_settings_save", settings: { recommendCount: 1 } });
  const r1 = await h.action({ action: "engine_pool", category: "post", size: "post", count: 6, brief: { business: "Kassy", words: "Cake sale\nCall 08000000000" } });
  assert.equal(r1.json.candidates.filter((c) => c.recommended).length, 1);
  await h.action({ action: "engine_settings_save", settings: { recommendCount: 3 } });
  // Brand lock: the logo look/palette/fonts and its see-through picture.
  const LOOK = r.json.candidates[0].look;
  const logo = "https://www.sirraddo.com.ng/files/editor/2026-12/logo-option-2.png";
  const L = await h.action({ action: "engine_pool", category: "card", size: "card", count: 4, logo_url: logo, brand: { look: LOOK, palette: 0, fonts: 0 }, brief: { business: "Kassy Treat & More", words: "Kassy Treat & More\n08000000000" } });
  assert.equal(L.status, 200, L.text);
  assert.ok(L.json.candidates.every((c) => c.look === LOOK && c.fonts === 0), "one look and font pair for all");
  assert.ok(L.json.candidates.some((c) => JSON.stringify(c.data).includes("logo-option-2.png")), "their chosen logo is on the designs");
});

test("🔳 business card backs carry a QR code (WhatsApp chat from their number, else their website) on a white square", async () => {
  const { qrTarget, qrDataUrl } = await import("../api/_lib/engine/qr.mjs");
  assert.deepEqual(qrTarget({ phones: ["08031234567"], business: "Kassy Treat & More" }), { url: "https://wa.me/2348031234567?text=Hello%20Kassy%20Treat%20%26%20More", label: "Scan to chat on WhatsApp" });
  assert.equal(qrTarget({ phones: [], details: ["kassytreats.com.ng"] }).url, "https://kassytreats.com.ng");
  assert.equal(qrTarget({ phones: [] }), null);
  const svg = Buffer.from(qrDataUrl("https://wa.me/2348000000000").split(",")[1], "base64").toString();
  assert.match(svg, /^<svg[^>]+viewBox="0 0 (\d+) \1"/); assert.match(svg, /<path d="M/);
  const r = await h.action({ action: "engine_pool", category: "card", size: "card", count: 4, brief: { business: "Kassy Treat & More", what: "bakery", words } });
  for (const c of r.json.candidates) {
    const q = c.back.objects.find((o) => o.name === "QR code");
    assert.ok(q && /^data:image\/svg\+xml;base64,/.test(q.slot.url), c.structure);
    assert.ok(c.back.objects.some((o) => o.name === "QR panel" && /^#fff(fff)?$/i.test(o.fill)));
    assert.match(texts(c.back), /Scan to chat on\s+WhatsApp/);
    assert.ok(c.checks.passed, "the QR isn't mistaken for a photo by the checks");
  }
});

test("🎬 the choose page shows the moving preview and the movement picker (animated orders)", async () => {
  const { execFileSync } = await import("node:child_process");
  const { mkdtempSync, readFileSync } = await import("node:fs");
  const { join } = await import("node:path"); const { tmpdir } = await import("node:os");
  const ffmpeg = (await import("ffmpeg-static")).default;
  const dir = mkdtempSync(join(tmpdir(), "kitv-"));
  const jpg = join(dir, "a.jpg"), mp4 = join(dir, "p.mp4");
  execFileSync(ffmpeg, ["-loglevel", "error", "-y", "-f", "lavfi", "-i", "testsrc=s=400x400", "-frames:v", "1", jpg]);
  execFileSync(ffmpeg, ["-loglevel", "error", "-y", "-f", "lavfi", "-i", "testsrc=s=320x320:d=1", "-pix_fmt", "yuv420p", mp4]);
  const id = Number((await h.call("POST", "/api/order", { service: "Flyer design", addons: ["animated"], words: "Kassy Treat & More", name: "Kassy Vid", contact: "08000004445" }, { "content-type": "application/json", "x-forwarded-for": "10.42.0.9" })).json.ref.replace(/\D/g, ""));
  const row = await h.row(id);
  if (!(row.desk?.addons || []).includes("animated")) await h.sql(`UPDATE customer_requests SET desk = COALESCE(desk, '{}'::jsonb) || '{"addons":["animated"]}'::jsonb WHERE id = $1`, [id]);
  for (const n of [1, 2]) assert.equal((await h.action({ action: "desk_file", id, kind: "design", name: `Flyer-${n}.jpg`, data: readFileSync(jpg).toString("base64"), part: "Flyer", option: `Option ${n}` })).status, 200);
  const v = await h.action({ action: "desk_file", id, kind: "design", name: "flyer-preview.mp4", data: readFileSync(mp4).toString("base64") });
  assert.equal(v.status, 200, v.text);
  const t = new URL((await h.action({ action: "desk_approval", id })).json.link).searchParams.get("t");
  const html = (await h.call("GET", `/approve?t=${t}`)).text;
  assert.match(html, /pick your favourites/); assert.match(html, /<video class="pic"/); assert.match(html, /The moving version/);
  assert.match(html, /How your video will move/);
});

test("🛡 until paid, approval pictures are watermarked proofs (never the clean file)", async () => {
  const { needsProof } = await import("../api/_lib/desk-links.mjs");
  assert.equal(needsProof({ quote_amount: null }), true, "no price agreed yet → proof");
  assert.equal(needsProof({ quote_amount: 8000, payments: [] }), true, "balance owed → proof");
  const { execFileSync } = await import("node:child_process");
  const { mkdtempSync, readFileSync } = await import("node:fs");
  const { join } = await import("node:path"); const { tmpdir } = await import("node:os");
  const ffmpeg = (await import("ffmpeg-static")).default;
  const f = join(mkdtempSync(join(tmpdir(), "pr-")), "a.jpg");
  execFileSync(ffmpeg, ["-loglevel", "error", "-y", "-f", "lavfi", "-i", "testsrc=s=1600x1200", "-frames:v", "1", f]);
  const orig = readFileSync(f);
  const id = Number((await h.call("POST", "/api/order", { service: "Flyer design", words: "Kassy", name: "Kassy Proof", contact: "08000004447" }, { "content-type": "application/json", "x-forwarded-for": "10.42.0.8" })).json.ref.replace(/\D/g, ""));
  await h.action({ action: "desk_file", id, kind: "design", name: "flyer.jpg", data: orig.toString("base64") });
  const t = new URL((await h.action({ action: "desk_approval", id })).json.link).searchParams.get("t");
  const r = await fetch(`${h.base}/approve?t=${t}&f=0`);
  assert.equal(r.status, 200); assert.equal(r.headers.get("content-type"), "image/jpeg");
  const got = Buffer.from(await r.arrayBuffer());
  assert.notDeepEqual(got, orig, "not the clean file");
  const sof = got.indexOf(Buffer.from([0xff, 0xc0])); assert.equal(got.readUInt16BE(sof + 7), 1000, "1000 px wide");
});

test("🛡 a PDF for approval: its pages show as ONE design (watermarked); the PDF itself is locked until paid", async () => {
  const { execFileSync } = await import("node:child_process");
  const { mkdtempSync, readFileSync } = await import("node:fs");
  const { join } = await import("node:path"); const { tmpdir } = await import("node:os");
  const ffmpeg = (await import("ffmpeg-static")).default;
  const dir = mkdtempSync(join(tmpdir(), "pdfp-")), jpg = join(dir, "p.jpg");
  execFileSync(ffmpeg, ["-loglevel", "error", "-y", "-f", "lavfi", "-i", "testsrc=s=600x800", "-frames:v", "1", jpg]);
  const pic = readFileSync(jpg).toString("base64"), pdf = Buffer.from("%PDF-1.4\n%fake test pdf\n%%EOF").toString("base64");
  const id = Number((await h.call("POST", "/api/order", { service: "Flyer design", words: "Kassy", name: "Kassy Pdf2", contact: "08000004449" }, { "content-type": "application/json", "x-forwarded-for": "10.42.0.5" })).json.ref.replace(/\D/g, ""));
  for (const n of [1, 2]) assert.equal((await h.action({ action: "desk_file", id, kind: "design", name: `menu-page-${n}.jpg`, data: pic, group: "menu.pdf", page: n })).status, 200);
  const up = await h.action({ action: "desk_file", id, kind: "design", name: "menu.pdf", data: pdf });
  assert.equal(up.status, 200, up.text);
  await h.action({ action: "desk_file", id, kind: "design", name: "other.jpg", data: pic });
  const t = new URL((await h.action({ action: "desk_approval", id })).json.link).searchParams.get("t");
  const html = (await h.call("GET", `/approve?t=${t}`)).text;
  assert.equal((html.match(/name="pick"/g) || []).length, 2, "the 2 PDF pages are one design + the other picture = 2 choices");
  assert.match(html, /Page 2 of 2/); assert.match(html, /Comes with your final files after payment/);
  const files = (await h.row(id)).desk.files.design, pdfI = files.findIndex((f) => f.name === "menu.pdf");
  assert.equal((await fetch(`${h.base}/approve?t=${t}&f=${pdfI}`)).status, 403, "the PDF can't be downloaded before payment");
  const ok = await h.call("POST", "/approve", { t, action: "approved", pick: 1 }, { "content-type": "application/json" });
  assert.equal(ok.status, 200, ok.text);
  assert.equal((await h.row(id)).desk.approval.pick.group, "menu.pdf", "the approved design knows its PDF");
});

test("✏️ the customer's changes are made on the design's editable file (no invented facts), to check in the editor", async () => {
  const { execFileSync } = await import("node:child_process");
  const { mkdtempSync, readFileSync } = await import("node:fs");
  const { join } = await import("node:path"); const { tmpdir } = await import("node:os");
  const ffmpeg = (await import("ffmpeg-static")).default;
  const jpg = join(mkdtempSync(join(tmpdir(), "chg-")), "a.jpg");
  execFileSync(ffmpeg, ["-loglevel", "error", "-y", "-f", "lavfi", "-i", "testsrc=s=400x500", "-frames:v", "1", jpg]);
  const src = { version: "6.9.1", background: "#4A2417", objects: [{ type: "Rect", name: "Background", fill: "#4A2417" },
    { type: "Textbox", name: "Headline", text: "Cake sale", fontSize: 80, fontFamily: "Poppins", fill: "#FFFFFF" },
    { type: "Textbox", name: "Phone", text: "Call 0800 000 0000", fontSize: 30, fontFamily: "Poppins", fill: "#D9A85B" }] };
  const id = Number((await h.call("POST", "/api/order", { service: "Flyer design", words: "Kassy", name: "Kassy Chg", contact: "08000004450" }, { "content-type": "application/json", "x-forwarded-for": "10.42.0.4" })).json.ref.replace(/\D/g, ""));
  assert.equal((await h.action({ action: "desk_file", id, kind: "design", name: "flyer.jpg", data: readFileSync(jpg).toString("base64"), src: JSON.stringify(src), size: "post" })).status, 200);
  const t = new URL((await h.action({ action: "desk_approval", id })).json.link).searchParams.get("t");
  assert.equal((await h.call("POST", "/approve", { t, action: "changes", text: "Make the phone number bigger and change the headline to Christmas Cake Sale, use green" }, { "content-type": "application/json" })).status, 200);
  const row = await h.row(id);
  assert.match(row.desk.reply.request, /phone number bigger/);
  assert.ok(row.desk.files.design[0].src, "the editable file is kept (privately)");
  const prev = globalThis.fetch;
  globalThis.fetch = async (u, o) => {
    if (String(u).includes("generativelanguage") && String(o?.body || "").includes("DESIGN CHANGES")) {
      const reply = JSON.stringify({ summary: "Done", edits: [{ n: 1, text: "Christmas Cake Sale", colour: "#2E7D32" }, { n: 2, size: 1.4, text: "Call 0812 345 6789" }, { n: 9, text: "x" }], background: "", cannot: [], reply: "Hello! Your changes are done." });
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: reply }] }, finishReason: "STOP" }] }), { status: 200 });
    }
    return prev(u, o);
  };
  try {
    const r = await h.action({ action: "desk_changes", id, i: 0 });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.data.objects[1].text, "Christmas Cake Sale"); assert.equal(r.json.data.objects[1].fill, "#2E7D32");
    assert.equal(r.json.data.objects[2].fontSize, 42, "phone bigger");
    assert.equal(r.json.data.objects[2].text, "Call 0800 000 0000", "a phone number they never gave isn't used");
    assert.ok(r.json.cannot.some((x) => /0812 345 6789/.test(x)));
    assert.equal(r.json.size, "post"); assert.match(r.json.reply, /changes are done/);
  } finally { globalThis.fetch = prev; }
});

test("⭐ the chosen design's editable file can be opened by staff (to finish, animate or change it)", async () => {
  const src = { version: "6.9.1", background: "#fff", objects: [{ type: "Rect", name: "Background", width: 1080, height: 1350, fill: "#fff" }, { type: "Textbox", text: "Hi", fontSize: 40 }] };
  const id = (await h.action({ action: "create", name: "Kassy Src", contact: "08000000000", interest: "Flyer design", details: "ORDER: Flyer design" })).json.id;
  const pic = "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==";
  const up = await h.action({ action: "desk_file", id, kind: "design", name: "flyer.jpg", data: pic, part: "Flyer", option: "Option 1", src: JSON.stringify(src), size: "post" });
  assert.equal(up.status, 200, up.text);
  const r = await h.action({ action: "desk_src", id, i: 0 });
  assert.equal(r.status, 200, r.text); assert.equal(r.json.size, "post"); assert.equal(r.json.data.objects[1].text, "Hi"); assert.equal(r.json.name, "Option 1");
  const t = new URL((await h.action({ action: "desk_approval", id })).json.link).searchParams.get("t");
  assert.ok(!(await h.call("GET", `/approve?t=${t}`)).text.includes('"objects"'), "the editable file never reaches the customer's page");
});

test("🧠 the order's corrections are remembered and applied to its other designs in one tap", async () => {
  const pic = "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==";
  const id = Number((await h.call("POST", "/api/order", { service: "Flyer design", words: "Kassy", name: "Kassy Mem", contact: "08000004451" }, { "content-type": "application/json", "x-forwarded-for": "10.42.0.2" })).json.ref.replace(/\D/g, ""));
  for (const n of [1, 2]) await h.action({ action: "desk_file", id, kind: "design", name: `f${n}.jpg`, data: pic, part: "Flyer", option: `Option ${n}` });
  const t = new URL((await h.action({ action: "desk_approval", id })).json.link).searchParams.get("t");
  const files = (await h.row(id)).desk.files.design;
  await h.call("POST", "/approve", { t, action: "choices", picks: { Flyer: files.findIndex((f) => f.option === "Option 1") }, text: "Use green for the headline" }, { "content-type": "application/json" });
  let c = await h.action({ action: "desk_corrections", id });
  assert.deepEqual(c.json.corrections.map((x) => x.text), ["Use green for the headline"]);
  c = await h.action({ action: "desk_corrections", id, add: "Phone number bigger" });
  assert.equal(c.json.corrections.length, 2);
  assert.equal((await h.action({ action: "desk_corrections", id, add: "Phone number bigger" })).json.corrections.length, 2, "no repeats");
  const prev = globalThis.fetch; let asked = "";
  globalThis.fetch = async (u, o) => {
    if (String(u).includes("generativelanguage") && String(o?.body || "").includes("DESIGN CHANGES")) {
      asked = String(o.body);
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ edits: [{ n: 0, colour: "#2E7D32" }, { n: 1, size: 1.3 }], cannot: [], reply: "" }) }] }, finishReason: "STOP" }] }), { status: 200 });
    }
    return prev(u, o);
  };
  try {
    const data = { version: "6.9.1", objects: [{ type: "Textbox", name: "Headline", text: "Treats", fontSize: 60, fill: "#FFFFFF" }, { type: "Textbox", name: "Phone", text: "0800 000 0000", fontSize: 20, fill: "#FFFFFF" }] };
    const r = await h.action({ action: "desk_corrections", id, apply: true, data });
    assert.equal(r.status, 200, r.text);
    assert.match(asked, /Use green for the headline/); assert.match(asked, /Phone number bigger/);
    assert.equal(r.json.data.objects[0].fill, "#2E7D32"); assert.equal(r.json.data.objects[1].fontSize, 26);
  } finally { globalThis.fetch = prev; }
  c = await h.action({ action: "desk_corrections", id, remove: 0 });
  assert.deepEqual(c.json.corrections.map((x) => x.text), ["Phone number bigger"]);
});

test("📦 their choice goes into Final files on the server (once)", async () => {
  const pic = "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==";
  const id = (await h.action({ action: "create", name: "Kassy Fin", contact: "08000000000", business: "Kassy Treat", interest: "Flyer design", details: "ORDER: Flyer design" })).json.id;
  await h.action({ action: "desk_file", id, kind: "design", name: "flyer-option-1.jpg", data: pic, part: "Menu", option: "Option 1" });
  const a = await h.action({ action: "desk_final_from", id, i: 0 });
  assert.equal(a.status, 200, a.text);
  assert.deepEqual((await h.row(id)).desk.files.final.map((f) => f.name), ["kassy-treat-menu-final.jpg"]);
  assert.equal((await h.action({ action: "desk_final_from", id, i: 0 })).json.already, true);
  assert.equal((await h.row(id)).desk.files.final.length, 1);
  // ✏️ A corrected version sent for approval (tagged with its part) replaces the old final, same name
  await h.action({ action: "desk_approval", id });
  await h.action({ action: "desk_file", id, kind: "design", name: "flyer-changes.jpg", data: pic, for_part: "Menu" });
  const row = await h.row(id), nv = row.desk.files.design[1];
  assert.equal(nv.for_part, "Menu"); assert.equal(nv.part, undefined);
  const b = await h.action({ action: "desk_final_from", id, i: 1, url: nv.url, replace: true });
  assert.equal(b.status, 200, b.text); assert.notEqual(b.json.already, true);
  const fin = (await h.row(id)).desk.files.final;
  assert.deepEqual(fin.map((f) => f.name), ["kassy-treat-menu-final.jpg"]); assert.equal(fin[0].from_url, nv.url);
  assert.equal((await h.action({ action: "desk_final_from", id, i: 1, url: nv.url })).json.already, true);
});

test("🧹 tidy final files: keep only what's listed", async () => {
  const pic = "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==";
  const id = (await h.action({ action: "create", name: "Kassy Tidy", contact: "08000000000", interest: "Flyer design", details: "ORDER: Flyer design" })).json.id;
  for (const n of ["a", "b", "c", "menu-final"]) await h.action({ action: "desk_file", id, kind: "final", name: `${n}.jpg`, data: pic });
  assert.equal((await h.action({ action: "desk_tidy", id, kind: "final", keep: [] })).status, 400);
  const t = await h.action({ action: "desk_tidy", id, kind: "final", keep: [3] });
  assert.equal(t.status, 200, t.text);
  assert.deepEqual((await h.row(id)).desk.files.final.map((f) => f.name), ["menu-final.jpg"]);
});

test("⭐ their choice is found by its address even after other files were removed", async () => {
  const pic = "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==";
  const src = { version: "6.9.1", objects: [{ type: "Textbox", text: "Option 3 words", fontSize: 40 }] };
  const id = (await h.action({ action: "create", name: "Kassy Url", contact: "08000000000", interest: "Flyer design", details: "ORDER: Flyer design" })).json.id;
  for (const n of [1, 2, 3]) await h.action({ action: "desk_file", id, kind: "design", name: `m${n}.jpg`, data: pic, part: "Menu", option: `Option ${n}`, src: n === 3 ? JSON.stringify(src) : undefined, size: "post" });
  const url = (await h.row(id)).desk.files.design[2].url;
  await h.action({ action: "desk_file_remove", id, kind: "design", i: 0 }); // positions shift: option 3 is now at 1
  const r = await h.action({ action: "desk_src", id, i: 2, url });
  assert.equal(r.status, 200, r.text); assert.equal(r.json.data.objects[0].text, "Option 3 words");
  assert.equal((await h.action({ action: "desk_final_from", id, i: 2, url })).status, 200);
});

test("📦 a final file with the same name replaces the old one; the download page offers only the newest", async () => {
  const { execFileSync } = await import("node:child_process");
  const { mkdtempSync, readFileSync } = await import("node:fs");
  const { join } = await import("node:path"); const { tmpdir } = await import("node:os");
  const ffmpeg = (await import("ffmpeg-static")).default, d = mkdtempSync(join(tmpdir(), "dup-"));
  const a = join(d, "a.jpg"), b = join(d, "b.jpg");
  execFileSync(ffmpeg, ["-loglevel", "error", "-y", "-f", "lavfi", "-i", "color=c=blue:s=64x64", "-frames:v", "1", a]);
  execFileSync(ffmpeg, ["-loglevel", "error", "-y", "-f", "lavfi", "-i", "color=c=brown:s=64x64", "-frames:v", "1", b]);
  const id = (await h.action({ action: "create", name: "Kassy Dup", contact: "08000000000", interest: "Flyer design", details: "ORDER: Flyer design" })).json.id;
  await h.action({ action: "desk_file", id, kind: "final", name: "story.jpg", data: readFileSync(a).toString("base64") });
  await h.action({ action: "desk_file", id, kind: "final", name: "story.jpg", data: readFileSync(b).toString("base64") });
  const fin = (await h.row(id)).desk.files.final;
  assert.equal(fin.length, 1, "replaced, not added"); assert.equal(fin[0].size, readFileSync(b).length);
});

test("desk_row returns the order as it is now", async () => {
  const id = Number((await h.call("POST", "/api/order", { service: "Flyer design", words: "Kassy", name: "Kassy Row", contact: "08000004449" }, { "content-type": "application/json", "x-forwarded-for": "10.42.0.12" })).json.ref.replace(/\D/g, ""));
  const r = await h.action({ action: "desk_row", id });
  assert.equal(r.status, 200, r.text); assert.equal(Number(r.json.row.id), id);
});

test("a fixed flyer kept in Final files keeps its size (else it's drawn zoomed)", async () => {
  const id = Number((await h.call("POST", "/api/order", { service: "Flyer design", words: "Kassy", name: "Kassy Size", contact: "08000004450" }, { "content-type": "application/json", "x-forwarded-for": "10.42.0.13" })).json.ref.replace(/\D/g, ""));
  const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
  const src = JSON.stringify({ objects: [{ type: "rect", width: 1080, height: 1350 }] });
  const f = await h.action({ action: "desk_file", id, kind: "final", name: "kassy-flyer-final.png", data: png, src, size: "flyer" });
  assert.equal(f.status, 200, f.text);
  const j = await h.action({ action: "desk_src", id, final: true });
  assert.equal(j.status, 200, j.text); assert.equal(j.json.size, "flyer");
});

test("flyer steps: the pictures and the videos each have their own check, stale after a change", async () => {
  const id = Number((await h.call("POST", "/api/order", { service: "Flyer design", words: "Kassy", name: "Kassy Steps", contact: "08000004451" }, { "content-type": "application/json", "x-forwarded-for": "10.42.0.14" })).json.ref.replace(/\D/g, ""));
  const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
  await h.action({ action: "desk_file", id, kind: "final", name: "kassy-flyer-final.png", data: png });
  await h.action({ action: "desk_file", id, kind: "final", name: "kassy-status.png", data: png });
  const none = await h.action({ action: "procheck_get", id, part: "pictures" });
  assert.equal(none.json.result, null);
  const pc = await h.action({ action: "procheck", id, part: "pictures" });
  assert.equal(pc.status, 200, pc.text); assert.equal(pc.json.result.part, "pictures"); assert.ok(pc.json.fresh);
  assert.ok(!pc.json.result.findings.some((f) => f.key === "no_flyer"));
  assert.ok((await h.action({ action: "procheck_get", id, part: "pictures" })).json.fresh);
  await new Promise((r) => setTimeout(r, 15));
  await h.action({ action: "desk_file", id, kind: "final", name: "kassy-flyer-final.png", data: png });
  assert.equal((await h.action({ action: "procheck_get", id, part: "pictures" })).json.fresh, false, "a corrected flyer needs checking again");
  const vc = await h.action({ action: "procheck", id, part: "videos" });
  assert.ok(vc.json.result.findings.some((f) => f.key === "no_video" && f.sev === "must"));
  // The full Delivery check is kept apart.
  assert.equal((await h.action({ action: "procheck_get", id })).json.result, null);
});

test("pictures check: a status picture older than the flyer is a must-fix", async () => {
  const id = Number((await h.call("POST", "/api/order", { service: "Flyer design", words: "Kassy", name: "Kassy Old", contact: "08000004452" }, { "content-type": "application/json", "x-forwarded-for": "10.42.0.15" })).json.ref.replace(/\D/g, ""));
  const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
  await h.action({ action: "desk_file", id, kind: "final", name: "kassy-status.png", data: png });
  await new Promise((r) => setTimeout(r, 15));
  await h.action({ action: "desk_file", id, kind: "final", name: "kassy-flyer-final.png", data: png });
  const pc = await h.action({ action: "procheck", id, part: "pictures" });
  assert.ok(pc.json.result.findings.some((f) => f.key === "status_old" && f.sev === "must"), pc.text);
  await new Promise((r) => setTimeout(r, 15));
  await h.action({ action: "desk_file", id, kind: "final", name: "kassy-status.png", data: png });
  const pc2 = await h.action({ action: "procheck", id, part: "pictures" });
  assert.ok(!pc2.json.result.findings.some((f) => f.key === "status_old"));
});

test("a 'difference' between two identical quoted texts is dropped", async () => {
  const { falseMismatch } = await import("../api/_lib/workcheck.mjs");
  assert.ok(falseMismatch({ problem: "The TikTok handle is written as '@kassytreatsmore' but the customer provided '@kassytreatsmore'" }));
  assert.ok(!falseMismatch({ problem: "The name is written as 'KASSYtreats&more' but should be 'Kassy treats & more'" }));
  assert.ok(!falseMismatch({ problem: "The phone number is cut off at the bottom" }));
});

test("download page: a studio flyer gets only its 4 package files, the newest of each", async () => {
  const { deliveryFiles } = await import("../api/_lib/desk-links.mjs");
  const f = (name, at, extra = {}) => ({ name, at, url: "/files/" + name, ...extra });
  const r = { desk: { files: { final: [
    f("kassy-treat-more-bounce-story.jpg", "2026-12-20T10:00:00Z", { from: "video" }),
    f("kassy-treat-more-bounce-story.mp4", "2026-12-20T10:00:00Z"), f("kassy-treat-more-bounce-story.gif", "2026-12-20T10:00:00Z"),
    f("kassy-treat-more-menu-final.jpg", "2026-12-26T10:00:00Z"), f("kassy-treats-more-flyer-final.jpg", "2026-12-27T09:00:00Z"),
    f("kassy-treat-more-status.jpg", "2026-12-26T10:00:00Z"), f("kassy-treats-more-status.jpg", "2026-12-27T09:01:00Z"),
    f("kassy-treats-more-bounce-design.mp4", "2026-12-27T09:10:00Z"), f("kassy-treats-more-bounce-design.jpg", "2026-12-27T09:10:00Z", { from: "video" }),
    f("kassy-treats-more-bounce-design.gif", "2026-12-27T09:10:00Z"), f("kassy-treats-more-bounce-status.mp4", "2026-12-27T09:11:00Z"),
  ] } } };
  assert.deepEqual(deliveryFiles(r).map((x) => x.name), ["kassy-treats-more-flyer-final.jpg", "kassy-treats-more-status.jpg", "kassy-treats-more-bounce-design.mp4", "kassy-treats-more-bounce-status.mp4"]);
  const other = { desk: { files: { final: [f("logo.png", "1"), f("logo.pdf", "2")] } } };
  assert.equal(deliveryFiles(other).length, 2, "other orders keep every file");
});

test("brand kit parts: each part's package, its own check, card back kept, download shows packages", async () => {
  const id = Number((await h.call("POST", "/api/order", { service: "Brand kit", words: "Glam Scents", name: "Glam Kit", contact: "08000004453" }, { "content-type": "application/json", "x-forwarded-for": "10.42.0.16" })).json.ref.replace(/\D/g, ""));
  const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
  const pdf = Buffer.from("%PDF-1.4 test").toString("base64");
  const front = JSON.stringify({ objects: [{ type: "Rect", name: "Background", width: 1050, height: 600 }] }), back = JSON.stringify({ objects: [{ type: "Rect", name: "Background", width: 1050, height: 600, fill: "#13254F" }] });
  // A card choice keeps its back.
  await h.action({ action: "desk_file", id, kind: "design", name: "card-option-1.png", data: png, part: "Business card", option: "Option 1", src: front, src_back: back, size: "card" });
  const s1 = await h.action({ action: "desk_src", id, i: 0 });
  assert.equal(s1.status, 200, s1.text); assert.equal(s1.json.back.objects[0].fill, "#13254F");
  // Card files (one missing first).
  await h.action({ action: "desk_file", id, kind: "final", name: "glam-business-card-front.png", data: png, part: "Business card", pkg: "front", src: front, src_back: back, size: "card" });
  await h.action({ action: "desk_file", id, kind: "final", name: "glam-business-card-print-pdf.pdf", data: pdf, part: "Business card", pkg: "print-pdf" });
  let c = await h.action({ action: "procheck", id, part: "pictures", which: "Business card", kind: "card" });
  assert.equal(c.status, 200, c.text); assert.equal(c.json.result.which, "Business card");
  assert.ok(c.json.result.findings.some((f) => f.key === "missing_back" && f.sev === "must"));
  await h.action({ action: "desk_file", id, kind: "final", name: "glam-business-card-back.png", data: png, part: "Business card", pkg: "back" });
  assert.equal((await h.action({ action: "procheck_get", id, part: "pictures", which: "Business card" })).json.fresh, false, "a new file needs checking again");
  c = await h.action({ action: "procheck", id, part: "pictures", which: "Business card", kind: "card" });
  assert.ok(!c.json.result.findings.some((f) => /^missing_/.test(f.key)));
  // Each part's check is its own.
  assert.equal((await h.action({ action: "procheck_get", id, part: "pictures", which: "Logo" })).json.result, null);
  assert.equal((await h.action({ action: "procheck_get", id, part: "pictures" })).json.result, null, "the flyer's check is apart");
  // The kept editable card (with back) for the next fix.
  const s2 = await h.action({ action: "desk_src", id, final: true, part: "Business card" });
  assert.equal(s2.status, 200, s2.text); assert.ok(s2.json.back);
  // Logo files + a stray old final: the download page shows the packages only.
  for (const k of ["logo", "logo-white", "logo-black", "profile"]) await h.action({ action: "desk_file", id, kind: "final", name: `glam-logo-${k}.png`, data: png, part: "Logo", pkg: k });
  await h.action({ action: "desk_file", id, kind: "final", name: "old-draft.png", data: png });
  const { deliveryFiles } = await import("../api/_lib/desk-links.mjs");
  const names = deliveryFiles(await h.row(id)).map((f) => f.name);
  assert.ok(!names.includes("old-draft.png")); assert.equal(names.length, 7, names.join(","));
});

test("logo ideas: advice for the business, every kind of logo made, Nigerian style included", async () => {
  const lp = await h.action({ action: "logo_plan", business: "Glam Scents", what: "perfumes and oils", words: "Glam Scents" });
  assert.equal(lp.status, 200, lp.text);
  const kinds = lp.json.plan.recommend.map((x) => x.approach);
  assert.deepEqual([...kinds].sort(), ["emblem", "letters", "naija", "symbol", "word"]); assert.ok(lp.json.plan.recommend.every((x) => x.why));
  const pool = await h.action({ action: "engine_pool", category: "logo", size: "logo", count: 12, spread: true, prefer: kinds, brief: { business: "Glam Scents", words: "Glam Scents", what: "perfumes and oils" } });
  assert.equal(pool.status, 200, pool.text);
  const got = new Set(pool.json.candidates.map((d) => d.approach));
  for (const k of ["letters", "symbol", "emblem", "word", "naija"]) assert.ok(got.has(k), "has " + k + ": " + [...got].join(","));
  assert.ok(pool.json.candidates.some((d) => /^logo-naija-/.test(d.structure)));
});

test("5 posts and invitations: words per post, their own checks, download labels", async () => {
  const pp = await h.action({ action: "posts_plan", words: "Post 1: New menu\nPost 2: Weekend offer\nPost 3: Order now\nPost 4: Free delivery\nPost 5: Open daily" });
  assert.equal(pp.status, 200, pp.text);
  assert.deepEqual(pp.json.posts.map((p) => p.words), ["New menu", "Weekend offer", "Order now", "Free delivery", "Open daily"]);
  const id = (await h.action({ action: "create", name: "Ada Inv", contact: "08000004454", interest: "Invitation design", details: "ORDER: Invitation design" })).json.id;
  const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
  await h.action({ action: "desk_file", id, kind: "final", name: "ada-invitation-e-invite.png", data: png, part: "Invitation", pkg: "e-invite" });
  const c = await h.action({ action: "procheck", id, part: "pictures", which: "Invitation", kind: "invite" });
  assert.ok(c.json.result.findings.some((f) => f.key === "missing_print-card" && f.sev === "must"), c.text);
  for (let n = 1; n <= 5; n++) await h.action({ action: "desk_file", id, kind: "final", name: `ada-posts-post-${n}.png`, data: png, part: "Posts", pkg: "post-" + n });
  const p = await h.action({ action: "procheck", id, part: "pictures", which: "Posts", kind: "posts" });
  assert.ok(p.json.result.findings.some((f) => f.key === "missing_status-3"));
  assert.ok(!p.json.result.findings.some((f) => f.key === "missing_post-5"));
  // The invitation has one video only: no status video is asked for.
  const v = await h.action({ action: "procheck", id, part: "videos", which: "Invitation" });
  assert.ok(!v.json.result.findings.some((f) => f.key === "no_status_video"));
  const { deliveryFiles, useFor } = await import("../api/_lib/desk-links.mjs");
  const fl = deliveryFiles(await h.row(id));
  assert.equal(useFor(fl.find((f) => f.pkg === "post-2")).title, "Post 2");
  assert.equal(useFor(fl.find((f) => f.pkg === "e-invite")).title, "WhatsApp e-invite");
});

test("seasonal packs, Google Maps checklist and flyer package files", async () => {
  const pp = await h.action({ action: "posts_plan", count: 3, names: ["Christmas sale", "Season’s greetings", "Happy New Year"], words: "Christmas sale: 20% off all cakes till 24 Dec. Greetings: from all of us at Bola's Kitchen. New Year: open again from 3 Jan." });
  assert.deepEqual(pp.json.posts.map((p) => p.words), ["20% off all cakes till 24 Dec", "from all of us at Bola's Kitchen", "open again from 3 Jan"]);
  const id = (await h.action({ action: "create", name: "Bola Launch", contact: "08000004455", interest: "Launch pack", details: "ORDER: Launch pack" })).json.id;
  // The Google Maps checklist: passed only when every step is ticked, and it stays current (no files to go stale).
  const items = (done) => ["Listed", "Verified", "Photos"].map((t, i) => ({ title: t, done: i < done }));
  let m = await h.action({ action: "procheck", id, part: "pictures", which: "Google Maps", items: items(2) });
  assert.equal(m.json.result.counts.must, 1);
  m = await h.action({ action: "procheck", id, part: "pictures", which: "Google Maps", items: items(3) });
  assert.equal(m.json.result.counts.must, 0);
  const g = await h.action({ action: "procheck_get", id, part: "pictures", which: "Google Maps" });
  assert.ok(g.json.fresh); assert.equal(g.json.result.items.length, 3);
  // Seasonal check counts its designs.
  const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
  await h.action({ action: "desk_file", id, kind: "final", name: "bola-designs-design-1.png", data: png, part: "Designs", pkg: "design-1" });
  const sc = await h.action({ action: "procheck", id, part: "pictures", which: "Designs", kind: "season:2" });
  assert.ok(sc.json.result.findings.some((f) => f.key === "missing_design-2")); assert.ok(sc.json.result.findings.some((f) => f.key === "missing_status-2"));
  // The flyer's files carry their package name, so a launch pack's download page includes the flyer.
  await h.action({ action: "desk_file", id, kind: "final", name: "bola-flyer-final.png", data: png, part: "Flyer", pkg: "flyer" });
  const { deliveryFiles } = await import("../api/_lib/desk-links.mjs");
  assert.ok(deliveryFiles(await h.row(id)).some((f) => f.name === "bola-flyer-final.png"));
});

test("set checks: each post read with its own words; the same files give the same result", async () => {
  const id = (await h.action({ action: "create", name: "Set Test", contact: "08000004461", interest: "Social media designs", details: "ORDER: Social media designs" })).json.id;
  const sw = await h.action({ action: "posts_words", id, part: "Posts", words: ["New menu", "Weekend offer", "Order now", "Free delivery", "Open daily"] });
  assert.equal(sw.status, 200, sw.text);
  assert.deepEqual((await h.row(id)).desk.posts_words.words.slice(0, 2), ["New menu", "Weekend offer"]);
  const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
  for (let n = 1; n <= 5; n++) { await h.action({ action: "desk_file", id, kind: "final", name: `s-posts-post-${n}.png`, data: png, part: "Posts", pkg: "post-" + n }); await h.action({ action: "desk_file", id, kind: "final", name: `s-posts-status-${n}.png`, data: png, part: "Posts", pkg: "status-" + n }); }
  const a = await h.action({ action: "procheck", id, part: "pictures", which: "Posts", kind: "posts" });
  assert.equal(a.status, 200, a.text); assert.ok(!a.json.result.same);
  const b = await h.action({ action: "procheck", id, part: "pictures", which: "Posts", kind: "posts" });
  assert.equal(b.json.result.same, true, "unchanged files: the saved result"); assert.equal(b.json.result.score, a.json.result.score);
  const c = await h.action({ action: "procheck", id, part: "pictures", which: "Posts", kind: "posts", again: true });
  assert.ok(!c.json.result.same, "asked again: checked again");
});

test("sets: one post per AI look, unchanged pictures keep their answer, noise dropped, dismiss sticks", async () => {
  const WK = await import("../api/_lib/workcheck.mjs");
  assert.ok(WK.setNoise({ problem: "The work only contains 4 out of the 5 requested posts" }));
  assert.ok(WK.setNoise({ problem: "The grid of food photos is repeated identically across all posts" }));
  assert.ok(WK.setNoise({ problem: "Phone number is formatted as '08000000000' while the order says '0800 000 0000'" }));
  assert.ok(WK.setNoise({ problem: "The handle lacks the platform's icon" }));
  assert.ok(!WK.setNoise({ problem: "A broken box shows instead of the Instagram icon" }));
  assert.ok(!WK.setNoise({ problem: "The text is cut off at the end" }));
  assert.ok(WK.setNoise({ problem: "The order says there should be a comma after Saturday", fix: "Add the comma" }));
  const r0 = { findings: [{ key: "ai_p1_0", sev: "must", title: "Post 1: The text is cut off" }, { key: "missing_post-2", sev: "must", title: "Missing: post 2" }], counts: {} };
  const d = WK.applyDismissed(JSON.parse(JSON.stringify(r0)), [WK.dismissKey(r0.findings[0]), WK.dismissKey(r0.findings[1])]);
  assert.equal(d.findings.length, 1, "only AI findings can be dismissed"); assert.equal(d.counts.must, 1);
});

test("sets: each post gets its own AI look with its own words; unchanged posts aren't looked at again", async () => {
  const id = (await h.action({ action: "create", name: "Set Look", contact: "08000004462", interest: "Social media designs", details: "ORDER: Social media designs" })).json.id;
  await h.action({ action: "posts_words", id, part: "Posts", words: ["New menu", "Weekend offer", "Order now", "Free delivery", "Open daily"] });
  const { deflateSync, crc32 } = await import("node:zlib");
  const chunk = (t, d) => { const b = Buffer.alloc(8 + d.length + 4); b.writeUInt32BE(d.length, 0); b.write(t, 4); d.copy(b, 8); b.writeUInt32BE(crc32(Buffer.concat([Buffer.from(t), d])) >>> 0, 8 + d.length); return b; };
  // A real 1×1 PNG with its own colour for each name: each picture is different.
  const png = (n) => { let c = 0; for (const ch of n) c = (c * 31 + ch.charCodeAt(0)) & 0xffffff; const ih = Buffer.alloc(13); ih.writeUInt32BE(1, 0); ih.writeUInt32BE(1, 4); ih[8] = 8; ih[9] = 2;
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ih), chunk("IDAT", deflateSync(Buffer.from([0, c >> 16, (c >> 8) & 255, c & 255]))), chunk("IEND", Buffer.alloc(0))]).toString("base64"); };
  const put = async (n, v = "") => { await h.action({ action: "desk_file", id, kind: "final", name: `s-posts-post-${n}.png`, data: png("p" + n + v), part: "Posts", pkg: "post-" + n }); await h.action({ action: "desk_file", id, kind: "final", name: `s-posts-status-${n}.png`, data: png("s" + n + v), part: "Posts", pkg: "status-" + n }); };
  for (let n = 1; n <= 5; n++) await put(n);
  const seen = [];
  globalThis.__REVIEW_REPLY__ = (p) => { const n = /posts: post (\d), and/.exec(p)?.[1]; seen.push(n); assert.match(p, new RegExp(`own words are: "${["New menu", "Weekend offer", "Order now", "Free delivery", "Open daily"][n - 1]}"`));
    return JSON.stringify({ ok: true, summary: "x", issues: n === "3" ? [{ level: "fix", problem: "The text is cut off at the edge", fix: "Move it in" }, { level: "fix", problem: "Only 4 out of the 5 posts were supplied" }] : [], good: [] }); };
  const a = await h.action({ action: "procheck", id, part: "pictures", which: "Posts", kind: "posts", again: true });
  assert.equal(seen.length, 5, "one look per post"); assert.deepEqual(a.json.result.findings.map((f) => f.title), ["Post 3: The text is cut off at the edge"]);
  seen.length = 0; const b = await h.action({ action: "procheck", id, part: "pictures", which: "Posts", kind: "posts", again: true });
  assert.equal(seen.length, 0, "nothing changed: no new looks"); assert.equal(b.json.result.findings.length, 1);
  await put(3, "-fixed"); globalThis.__REVIEW_REPLY__ = (p) => { seen.push(/posts: post (\d), and/.exec(p)?.[1]); return JSON.stringify({ ok: true, summary: "", issues: [], good: [] }); };
  const c = await h.action({ action: "procheck", id, part: "pictures", which: "Posts", kind: "posts", again: true });
  assert.deepEqual(seen, ["3"], "only the changed post is looked at again"); assert.equal(c.json.result.findings.length, 0); assert.equal(c.json.result.ready, true);
  const k = (await h.action({ action: "procheck", id, part: "pictures", which: "Posts", kind: "posts" })).json.result;
  assert.equal(k.ready, true); delete globalThis.__REVIEW_REPLY__;
});

test("a business card is checked as a card (front and back): never marked down for white space", async () => {
  const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
  let prompt = "";
  globalThis.__REVIEW_REPLY__ = (p) => { prompt = p; return JSON.stringify({ ok: true, summary: "x", score: 80, issues: [{ level: "fix", problem: "Large empty area on the right", action: "fill" }, { level: "fix", problem: "Phone number too small to read", action: "words" }, { level: "fix", problem: "The email address 'hello@example.com' is a placeholder.", fix: "Use the real email", action: "words" }, { level: "check", problem: "The social handle '@bolaskitchen' uses placeholder text from a template.", action: "words" }], good: [] }); };
  const r = await h.action({ action: "review_work", kind: "design", images: ["data:image/png;base64," + png, "data:image/png;base64," + png], fields: { size: "card", business: "Bola's Kitchen", words: "Bola Adeyemi\n0800 000 0000\nhello@example.com\n@bolaskitchen" } });
  delete globalThis.__REVIEW_REPLY__;
  assert.equal(r.status, 200, r.text);
  assert.match(prompt, /THIS IS A BUSINESS CARD/); assert.match(prompt, /never call empty space a problem/);
  assert.equal(r.json.purpose.key, "card");
  assert.deepEqual(r.json.issues.map((x) => x.problem), ["Phone number too small to read"], "fill/photo findings and placeholder alarms about the order's own details are dropped");
  assert.match(prompt, /never call them placeholders/);
});

test("a business card's final files are checked with the card rules", async () => {
  const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
  const id = (await h.action({ action: "create", name: "Card Files", contact: "08000004463", interest: "Business card", details: "ORDER: Business card" })).json.id;
  await h.action({ action: "desk_file", id, kind: "final", name: "c-front.png", data: png, part: "Business card", pkg: "front" });
  await h.action({ action: "desk_file", id, kind: "final", name: "c-back.png", data: png, part: "Business card", pkg: "back" });
  let prompt = ""; globalThis.__REVIEW_REPLY__ = (p) => { prompt = p; return JSON.stringify({ ok: true, summary: "", issues: [], good: [] }); };
  const a = await h.action({ action: "procheck", id, part: "pictures", which: "Business card", kind: "card", again: true });
  delete globalThis.__REVIEW_REPLY__;
  assert.equal(a.status, 200, a.text);
  assert.match(prompt, /THIS IS A BUSINESS CARD/); assert.match(prompt, /Never ask to remove or replace the QR code/);
});

test("an email is never read as a social handle", async () => {
  const C = await import("../api/_lib/engine/content.mjs");
  assert.deepEqual(C.withIcons("hello@example.com IG @bolaskitchen").map((x) => x.replace(/[^@\w.]/g, "")), ["@bolaskitchen"]);
  assert.match(C.iconize("hello@example.com IG @bolaskitchen"), /hello@example\.com/);
  assert.doesNotMatch(C.iconize("Email: hello@example.com"), /[\ue000-\uf8ff]/);
});
