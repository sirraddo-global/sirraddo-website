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
    const r = await h.action({ action: "desk_file", id, kind: "design", name: `${part}-${n}.jpg`, data: jpg(src), part, option: `Option ${n}` });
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
  assert.equal(row.desk.picks.Logo.name, "Option 2"); assert.equal(row.desk.picks["Business card"].name, "Option 1");
  assert.equal(row.desk.reply.kind, "chosen"); assert.match(row.desk.reply.text, /Gold on the card/);
  assert.equal(row.desk.revisions || 0, 0, "choosing isn't a revision");
  assert.equal((await h.call("POST", "/approve", { t, action: "choices", picks: { Logo: logo2, "Business card": card1 } }, J)).status, 409);
  assert.match((await h.call("GET", `/approve?t=${t}`)).text, /We have your choices/);
});
