// 🖌️ Free design editor: saved designs (linked to orders), picture uploads, and files for the admin assistant.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startHarness } from "./harness.mjs";
import { permFor } from "../api/_lib/staff.mjs";
import { cleanDesignData } from "../api/_lib/editor.mjs";

let h;
before(async () => { h = await startHarness(); });
after(async () => { await h.close(); });

const PNG_B64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const design = (extra = {}) => ({ title: "Cake promo", size: "a4", data: { version: "6.9.1", background: "#FFFFFF", objects: [{ type: "IText", text: "20% OFF", fontFamily: "Poppins" }] }, thumb: "data:image/jpeg;base64,/9j/AAAA", ...extra });

test("save, list, open, update, duplicate and delete designs; linked to an order", async () => {
  const id = (await h.action({ action: "create", name: "Kemi", contact: "08000000000", interest: "Flyer design", details: "ORDER: Flyer design" })).json.id;
  const saved = await h.action({ action: "editor_save", design: design({ request_id: id }) });
  assert.equal(saved.status, 200, saved.text);
  const d = saved.json.design;
  assert.equal(d.width, 2480, "A4 is print size (300 dpi)");
  assert.equal(d.height, 3508);
  assert.equal(d.request_id, id);
  assert.equal(d.data, undefined, "the save answer doesn't send the whole design back");

  const other = await h.action({ action: "editor_save", design: design({ title: "No order", size: "logo" }) });
  assert.equal(other.json.design.width, 1000);

  const forOrder = await h.action({ action: "editor_list", id });
  assert.equal(forOrder.json.designs.length, 1, "an order lists only its own designs");
  assert.ok(forOrder.json.sizes.a5, "sizes come with the list");
  const all = await h.action({ action: "editor_list" });
  assert.equal(all.json.designs.length, 2);

  const got = await h.action({ action: "editor_get", design_id: d.id });
  assert.equal(got.json.design.data.objects[0].text, "20% OFF", "text is kept as real text");

  const upd = await h.action({ action: "editor_save", design: design({ id: d.id, title: "Cake promo v2", request_id: id, thumb: "" }) });
  assert.equal(upd.json.design.title, "Cake promo v2");
  assert.equal(upd.json.design.thumb, "data:image/jpeg;base64,/9j/AAAA", "an empty thumbnail keeps the old one");

  const dup = await h.action({ action: "editor_duplicate", design_id: d.id });
  assert.equal(dup.json.design.title, "Copy of Cake promo v2");
  assert.equal(dup.json.design.request_id, id);
  assert.notEqual(dup.json.design.id, d.id);

  await h.action({ action: "editor_delete", design_id: d.id });
  assert.equal((await h.action({ action: "editor_get", design_id: d.id })).status, 404);
  const gone = await h.action({ action: "editor_save", design: design({ id: d.id }) });
  assert.equal(gone.status, 400, "saving a deleted design asks to save a new one");
});

test("refuses designs with pasted pictures, scripts, no objects or a silly size", async () => {
  const pasted = await h.action({ action: "editor_save", design: design({ data: { objects: [{ type: "Image", src: "data:image/png;base64,AAAA" }] } }) });
  assert.equal(pasted.status, 400);
  assert.match(pasted.json.error, /uploading/);
  assert.equal((await h.action({ action: "editor_save", design: design({ data: { objects: [{ type: "Image", src: "javascript:alert(1)" }] } }) })).status, 400);
  assert.equal((await h.action({ action: "editor_save", design: design({ data: { nope: 1 } }) })).status, 400);
  assert.equal((await h.action({ action: "editor_save", design: design({ size: "custom", width: 20, height: 20 }) })).status, 400);
  const custom = await h.action({ action: "editor_save", design: design({ size: "weird", width: 1200, height: 628 }) });
  assert.equal(custom.json.design.size, "custom");
  assert.throws(() => cleanDesignData({ objects: [{ text: "x".repeat(1_600_000) }] }), /too big/);
  const bigThumb = await h.action({ action: "editor_save", design: design({ thumb: "data:text/html;base64,PHNjcmlwdD4=" }) });
  assert.equal(bigThumb.json.design.thumb, "", "a thumbnail must be a small picture");
});

test("uploads pictures for the editor: type and contents are checked", async () => {
  const ok = await h.action({ action: "editor_upload", name: "logo.png", type: "image/png", data: PNG_B64 });
  assert.equal(ok.status, 200, ok.text);
  assert.match(ok.json.url, /^http/);
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle r="4"/></svg>').toString("base64");
  assert.equal((await h.action({ action: "editor_upload", name: "mark.svg", type: "image/svg+xml", data: svg })).status, 200);
  const evil = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(1)</script></svg>').toString("base64");
  assert.equal((await h.action({ action: "editor_upload", name: "evil.svg", type: "image/svg+xml", data: evil })).status, 400, "no scripts in SVGs");
  const fake = await h.action({ action: "editor_upload", name: "x.png", type: "image/png", data: Buffer.from("<html>").toString("base64") });
  assert.equal(fake.status, 400, "a file must really be the picture type it claims");
  assert.equal((await h.action({ action: "editor_upload", name: "x.gif", type: "text/html", data: PNG_B64 })).status, 400);
});

test("only staff with the build permission use the editor", () => {
  for (const a of ["editor_list", "editor_get", "editor_save", "editor_duplicate", "editor_delete", "editor_upload"]) assert.equal(permFor(a), "build", a);
});

test("the admin assistant reads attached pictures, PDFs and text files", async () => {
  const prev = globalThis.fetch; let body = null;
  globalThis.fetch = async (u, o) => {
    if (String(u).includes("generativelanguage") && String(o?.body || "").includes("Attached file")) {
      body = JSON.parse(o.body);
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "I can see the flyer." }] }, finishReason: "STOP" }] }), { status: 200 });
    }
    return prev(u, o);
  };
  try {
    const files = [
      { name: "flyer.jpg", mime: "image/jpeg", data: PNG_B64 },
      { name: "brief.pdf", mime: "application/pdf", data: PNG_B64 },
      { name: "notes.txt", mime: "text/plain", text: "Customer wants gold and black" },
      { name: "evil.html", mime: "text/html", data: "PHNjcmlwdD4=" },
      { name: "bad.jpg", mime: "image/jpeg", data: "not base64!!" },
    ];
    const r = await h.action({ action: "assistant", messages: [{ role: "user", content: "What do you think of this?", files }] });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.reply, "I can see the flyer.");
    const user = body.contents.filter((c) => c.role === "user").pop();
    const pics = user.parts.filter((p) => p.inline_data);
    assert.equal(pics.length, 2, "the picture and the PDF go to the AI; bad files are dropped");
    assert.equal(pics[1].inline_data.mime_type, "application/pdf");
    assert.match(user.parts.at(-1).text, /\[Attached file: notes\.txt\][\s\S]*gold and black/);
    assert.doesNotMatch(JSON.stringify(user), /PHNjcmlwdD4=/, "an HTML file is not sent as a file");

    // Only the 4 newest pictures across the conversation go to the AI.
    const many = (n) => Array.from({ length: n }, (_, i) => ({ name: `p${i}.jpg`, mime: "image/jpeg", data: PNG_B64 }));
    await h.action({ action: "assistant", messages: [{ role: "user", content: "One", files: [...many(3), { name: "a.txt", mime: "text/plain", text: "Attached" }] }, { role: "assistant", content: "Ok" }, { role: "user", content: "Two", files: many(3) }] });
    const n = body.contents.reduce((s, c) => s + c.parts.filter((p) => p.inline_data).length, 0);
    assert.equal(n, 4);
  } finally { globalThis.fetch = prev; }
});
