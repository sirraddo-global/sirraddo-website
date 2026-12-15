// 🖼 Phase 15c: Inspiration library (private), style notes (never a copy), looks from notes, similarity check,
// customers' references and the rights record.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ffmpeg from "ffmpeg-static";
import { startHarness } from "./harness.mjs";
import { checkSimilar, purgeCustomerRefs, listInspirations, lookFromNotes, cleanNotes } from "../api/_lib/engine/inspiration.mjs";
import { rightsRecord, licensedFonts } from "../api/_lib/engine/rights.mjs";
import { checkDesign } from "../api/_lib/engine/checks.mjs";
import { getLooks } from "../api/_lib/engine/looks.mjs";

let h;
before(async () => { h = await startHarness(); });
after(async () => { await h.close(); });
const dir = mkdtempSync(join(tmpdir(), "insp-"));
const pic = (src, w = 800, hh = 1000, extra = []) => { const f = join(dir, `${src.replace(/\W/g, "")}${w}${extra.join("")}.png`); execFileSync(ffmpeg, ["-loglevel", "error", "-y", "-f", "lavfi", "-i", `${src}=s=${w}x${hh}`, ...extra, "-frames:v", "1", f]); return readFileSync(f); };
const dataUrl = (buf, type = "image/png") => `data:${type};base64,${buf.toString("base64")}`;

test("adding: a picture is stored privately (never a public address); a link is only a note and is never opened", async () => {
  const calls = []; const real = globalThis.fetch;
  globalThis.fetch = (u, o) => { calls.push(String(u)); return real(u, o); };
  try {
    const add = await h.action({ action: "insp_add", image: dataUrl(pic("testsrc")), title: "Gold cake promo", category: "Flyer", tags: "gold, bakery", link: "https://designs.example.com/cake" });
    assert.equal(add.status, 200, add.text);
    const item = add.json.item;
    assert.equal(item.status, "ready"); assert.equal(item.has_image, true);
    assert.ok(!calls.some((u) => u.includes("designs.example.com")), "the link is never fetched (no crawling)");
    const [row] = await h.sql(`SELECT image_key, thumb_key FROM inspirations WHERE id = $1`, [item.id]);
    assert.match(row.image_key, /^private\//); assert.match(row.thumb_key, /^private\//);
    assert.equal((await h.call("GET", "/files/" + row.image_key)).status, 404, "never served at a public address");
    const img = await h.action({ action: "insp_image", id: item.id });
    assert.match(img.json.image, /^data:image\/webp;base64,/);
    const note = await h.action({ action: "insp_add", link: "https://pin.example/abc" });
    assert.equal(note.json.item.status, "inbox"); assert.equal(note.json.item.has_image, false);
    assert.equal((await h.action({ action: "insp_add", image: dataUrl(Buffer.from("<svg onload=alert(1)>")) })).status, 400, "unsafe files are refused");
    assert.equal((await h.action({ action: "insp_add", link: "javascript:alert(1)" })).status, 400);
    assert.ok((await h.action({ action: "insp_list", status: "inbox" })).json.items.some((x) => x.id === note.json.item.id));
  } finally { globalThis.fetch = real; }
});

test("style notes: words and numbers only (quoted text stripped), cached per picture, daily limit; a Draft look from the notes", async () => {
  const id = (await h.action({ action: "insp_add", image: dataUrl(pic("mandelbrot")), title: "Festive green", category: "Flyer" })).json.item.id;
  globalThis.__STYLE_CALLS__ = 0;
  const a = await h.action({ action: "insp_analyse", id });
  assert.equal(a.status, 200, a.text);
  const n = a.json.item.notes;
  assert.deepEqual(n.palette.map((p) => p.hex), ["#0B3D2E", "#F2C14E", "#FFF8E7"]); assert.equal(n.fonts.headline, "Playfair Display");
  assert.doesNotMatch(JSON.stringify(n), /MAMA PUT SPECIAL/, "no text from the picture is kept");
  const again = (await h.action({ action: "insp_add", image: dataUrl(pic("mandelbrot")), title: "Same again", category: "Flyer" })).json.item;
  assert.equal(again.duplicate, true); assert.equal(again.id, id, "the same picture isn't added twice"); assert.equal(globalThis.__STYLE_CALLS__, 1, "the same picture is never analysed twice");
  const look = await h.action({ action: "insp_make_look", id });
  assert.equal(look.status, 200, look.text);
  assert.equal(look.json.look.status, "draft"); assert.equal(look.json.look.from, `inspiration #${id}`);
  assert.equal(look.json.look.palettes[0].dark, "#0B3D2E");
  const bought = (await h.action({ action: "insp_add", image: dataUrl(pic("rgbtestsrc")), title: "Bought template", category: "Flyer", licence: "bought", licence_terms: "Personal use" })).json.item.id;
  await h.action({ action: "insp_analyse", id: bought });
  assert.equal((await h.action({ action: "insp_make_look", id: bought })).status, 409, "a purchased template needs your confirmation (notes only)");
  assert.equal((await h.action({ action: "insp_make_look", id: bought, confirm: true })).status, 200);
  // Test the look on a sample brief (owner only), even while it's a Draft.
  const t = await h.action({ action: "engine_pool", category: "post", size: "post", count: 4, look_test: `insp-${id}`, brief: { business: "Sample Bakery", words: "Christmas Cake Promo\n20% OFF\nCall 0800 000 0000" } });
  assert.equal(t.status, 200, t.text); assert.ok(t.json.candidates.every((c) => c.look === `insp-${id}`));
  await h.action({ action: "insp_settings_save", settings: { aiDaily: 1 } });
  const id3 = (await h.action({ action: "insp_add", image: dataUrl(pic("smptebars")), title: "x", category: "Flyer" })).json.item.id;
  assert.equal((await h.action({ action: "insp_analyse", id: id3 })).status, 429, "the daily limit");
  await h.action({ action: "insp_delete", id: id3 });
  await h.action({ action: "insp_settings_save", settings: { aiDaily: 30 } });
});

test("similarity check: a near copy of a saved reference is caught; a different design is not (a safety net)", async () => {
  const ref = pic("smptebars", 900, 1100);
  await h.action({ action: "insp_add", image: dataUrl(ref), title: "Bars", category: "Flyer" });
  const nearCopy = pic("smptebars", 450, 550, ["-vf", "eq=brightness=0.04"]);
  const different = pic("testsrc2", 450, 550);
  const r = await checkSimilar([nearCopy, different]);
  assert.equal(r.results[0].tooClose, true, JSON.stringify(r.results[0])); assert.equal(r.results[0].title, "Bars");
  assert.equal(r.results[1].tooClose, false, JSON.stringify(r.results[1]));
  const api = await h.action({ action: "engine_similar", images: [dataUrl(nearCopy)] });
  assert.equal(api.json.results[0].tooClose, true);
  // In the editor checklist: an "Original" item that blocks approval without confirmation.
  const ck = await h.action({ action: "editor_check", thumb: dataUrl(nearCopy), parts: [], background: "#FFFFFF", width: 1080, height: 1350, size: "post" });
  const orig = ck.json.items.find((x) => x.key === "original");
  assert.equal(orig.status, "fail"); assert.equal(ck.json.passed, false); assert.match(orig.problems[0].fix, /Don't change the words/);
});

test("a customer's reference: kept with their order only, used as style notes for every option, deleted after the retention period", async () => {
  const id = (await h.action({ action: "create", name: "Ada", contact: "08031112222", interest: "Flyer design", email: "ada@gmail.com" })).json.id;
  const add = await h.action({ action: "engine_ref_add", id, image: dataUrl(pic("rgbtestsrc", 700, 700)) });
  assert.equal(add.status, 200, add.text); assert.ok(add.json.ref.notes);
  assert.ok(!(await listInspirations({ status: "library" })).some((x) => x.id === add.json.ref.id), "never in your library automatically");
  const pool = await h.action({ action: "engine_pool", id, category: "post", size: "post", ref_id: add.json.ref.id, brief: { business: "Ada Cakes", words: "Cake sale\n₦5,000\nCall 0803 111 2222" } });
  assert.equal(pool.status, 200, pool.text);
  assert.ok(pool.json.candidates.length > 0 && pool.json.candidates.every((c) => c.reference && c.look === "their-reference"));
  assert.ok(pool.json.candidates.every((c) => !c.data.objects.some((o) => o.type === "Image" || String(o.slot?.url || "").includes("private"))), "the reference picture is never inside a design");
  // Save only the notes to the library (not the picture).
  const before = (await listInspirations({ status: "library" })).length;
  assert.equal((await h.action({ action: "engine_ref_save_notes", id, ref_id: add.json.ref.id })).status, 200);
  const lib = await listInspirations({ status: "library" });
  assert.equal(lib.length, before + 1); assert.equal(lib[0].has_image, false); assert.ok(lib[0].notes);
  await h.sql(`UPDATE inspirations SET created_at = now() - interval '200 days' WHERE id = $1`, [add.json.ref.id]);
  assert.equal(await purgeCustomerRefs(), 1);
});

test("rights record: every font has a licence on record; a font without one is blocked by the checklist", async () => {
  const rec = rightsRecord();
  assert.ok(rec.filter((x) => x.kind === "Font").every((x) => x.ok && /Open Font License/.test(x.licence)));
  assert.equal(licensedFonts().size, 12);
  const r = checkDesign({ parts: [{ i: 0, type: "text", name: "Headline", text: "Hello", x: 100, y: 100, w: 800, h: 100, size: 80, maxLine: 300, font: "Comic Sans MS", color: "#111111", align: "left" }], background: "#FFFFFF", W: 1080, H: 1350, size: "post" });
  const lim = r.items.find((x) => x.key === "limits");
  assert.equal(lim.status, "fail"); assert.equal(lim.severity, "must"); assert.match(lim.problems[0].detail, /no licence on our record/);
  assert.ok(rec.some((x) => x.kind === "Pattern") && rec.some((x) => x.kind === "Logo mark"));
  assert.equal(cleanNotes({ fonts: { headline: "Comic Sans MS" } }).fonts.headline, "Montserrat", "notes map to our fonts only");
  assert.throws(() => lookFromNotes({ palette: ["#000000"] }, { key: "x", name: "x" }), /2 colours/);
  assert.ok((await getLooks()).length >= 17);
});
