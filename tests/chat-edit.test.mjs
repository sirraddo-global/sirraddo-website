// 💬 Change with chat: websites (edits on a preview, Publish puts them live, versions you can go back to) and designs
// (edits to the editor's layout, checked value by value).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startHarness } from "./harness.mjs";
import { permFor } from "../api/_lib/staff.mjs";
import { cleanDesignOp } from "../api/_lib/chat-edit.mjs";

let h;
before(async () => { h = await startHarness(); });
after(async () => { await h.close(); delete globalThis.__AI_CHANGE_REPLY__; delete process.env.CHAT_EDIT_DAILY_LIMIT; });

const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

test("website: chat → preview → Publish → versions, Undo and restore", async () => {
  const brief = { business_name: "Kemi Wears", phone: "08035550000", hours: "9am–5pm" };
  const md = "# Website text\n## Page: Home\n### Hero\n**Headline:** Kemi Wears\n### Visit\n**Text:** Open Monday to Saturday in Bodija.\n\n---\n*Draft written by AI from the project form on 2026-11-01. Check it.*";
  const id = (await h.action({ action: "create", name: "Kemi Ola", contact: "08035550000", interest: "Business website", email: "kemi@gmail.com" })).json.id;
  await h.sql(`UPDATE customer_requests SET brief = $1::jsonb, draft_md = $2 WHERE id = $3`, [JSON.stringify(brief), md, id]);
  const mailsBefore = h.sent.length;

  globalThis.__AI_CHANGE_REPLY__ = JSON.stringify({ understood: "Open on Sundays.", ops: [{ op: "replace_text", page: "Home", find: "Monday to Saturday", replace: "Monday to Sunday" }], not_done: ["New fonts: needs a new design"] });
  const r1 = await h.action({ action: "site_chat", id, message: "We now open on Sundays too, and use a fancier font", files: [{ name: "shot.png", type: "image/png", data: PNG }, { name: "x.html", type: "text/html", data: "PGI+" }] });
  assert.equal(r1.status, 200, r1.text);
  assert.deepEqual(r1.json.plan.lines, ['Home: "Monday to Saturday" → "Monday to Sunday"']);
  assert.ok(r1.json.preview_url.includes("/preview?c="), "a preview link");
  assert.equal(r1.json.files.length, 1, "only pictures are attached");
  assert.equal(r1.json.usage.used, 1);
  assert.match((await h.sql(`SELECT draft_md FROM customer_requests WHERE id = $1`, [id]))[0].draft_md, /Monday to Saturday/, "nothing changes before Publish");
  const pv = await h.call("GET", new URL(r1.json.preview_url).pathname + new URL(r1.json.preview_url).search);
  assert.match(pv.text, /Monday to Sunday/, "the preview shows the change");

  const pub = await h.action({ action: "site_chat_publish", id, change_id: r1.json.change_id });
  assert.equal(pub.status, 200, pub.text);
  assert.equal(pub.json.versions.length, 1);
  assert.match((await h.sql(`SELECT draft_md FROM customer_requests WHERE id = $1`, [id]))[0].draft_md, /Monday to Sunday/);
  assert.equal(h.sent.length, mailsBefore, "the customer is not emailed for your own chat changes");

  // The customer's feedback, pasted in, becomes changes too.
  globalThis.__AI_CHANGE_REPLY__ = JSON.stringify({ understood: "Hours 8am–6pm.", ops: [{ op: "set_info", field: "hours", value: "8am–6pm" }], not_done: [] });
  const r2 = await h.action({ action: "site_chat", id, feedback: true, message: "Hello, thanks! Please our hours are 8am to 6pm now." });
  assert.match(globalThis.__LAST_AI_PROMPT__, /Customer feedback: Hello, thanks!/);
  await h.action({ action: "site_chat_publish", id, change_id: r2.json.change_id });
  let v = (await h.action({ action: "site_versions", id })).json;
  assert.equal(v.versions.length, 2);
  assert.equal((await h.sql(`SELECT brief FROM customer_requests WHERE id = $1`, [id]))[0].brief.hours, "8am–6pm");

  // Discard: nothing changes and it isn't a version.
  const r3 = await h.action({ action: "site_chat", id, message: "Remove the Visit section" });
  assert.equal((await h.action({ action: "site_chat_discard", id, change_id: r3.json.change_id })).status, 200);
  assert.equal((await h.action({ action: "site_versions", id })).json.versions.length, 2);

  // Undo the last change (back to version 1), then back to before any AI change.
  const u = await h.action({ action: "site_restore", id, version: 1 });
  assert.equal(u.status, 200, u.text);
  assert.equal(u.json.versions.length, 1);
  assert.equal((await h.sql(`SELECT brief FROM customer_requests WHERE id = $1`, [id]))[0].brief.hours, "9am–5pm");
  await h.action({ action: "site_restore", id, version: 0 });
  assert.match((await h.sql(`SELECT draft_md FROM customer_requests WHERE id = $1`, [id]))[0].draft_md, /Monday to Saturday/);
  assert.equal((await h.action({ action: "site_restore", id, version: 0 })).status, 400, "already there");

  process.env.CHAT_EDIT_DAILY_LIMIT = "3";
  const lim = await h.action({ action: "site_chat", id, message: "Anything" });
  assert.equal(lim.status, 400); assert.match(lim.json.error, /limit/);
  delete process.env.CHAT_EDIT_DAILY_LIMIT;
  assert.equal((await h.action({ action: "site_chat", id: 99999, message: "x y z" })).status, 404);
});

test("design: edits are checked (fonts, colours, numbers, parts that exist)", () => {
  assert.deepEqual(cleanDesignOp({ op: "set", i: 1, color: "green", size: 99, font: "Comic Sans", x: 5, hack: 1 }, 3, 1080, 1350), { op: "set", i: 1, size: 25, x: 5 });
  assert.equal(cleanDesignOp({ op: "set", i: 1, font: "Playfair Display", weight: 400 }, 3, 1080, 1350).weight, "700", "nearest weight we have");
  assert.equal(cleanDesignOp({ op: "set", i: 7, size: 5 }, 3, 1080, 1350), null, "no such part");
  assert.equal(cleanDesignOp({ op: "remove", i: 2 }, 3).op, "remove");
  const add = cleanDesignOp({ op: "add_text", text: "Call 0800 000 0000", x: 10, y: 90, w: 80, size: 4, color: "#FFFFFF" }, 3, 1080, 1350);
  assert.equal(add.object.type, "Textbox");
  assert.equal(add.object.fill, "#FFFFFF", "added text keeps the colour asked (the page behind it isn't known here)");
  assert.deepEqual(cleanDesignOp({ op: "background", color: "#0b3d2e" }), { op: "background", color: "#0B3D2E" });
});

test("design: chat turns the request into edits; AI pictures can get new versions", async () => {
  const prev = globalThis.fetch; let seen = "";
  globalThis.fetch = async (u, o) => {
    if (String(u).includes("generativelanguage") && String(o?.body || "").includes("You change an existing design")) {
      seen = o.body;
      const reply = JSON.stringify({ understood: "Bigger headline, green, new outfit.", ops: [{ op: "set", i: 0, size: 12, color: "#15803D" }, { op: "picture", i: 1, change: "outfit", text: "blue agbada" }, { op: "picture", i: 0, change: "outfit", text: "x" }, { op: "nope" }], not_done: [] });
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: reply }] }, finishReason: "STOP" }] }), { status: 200 });
    }
    return prev(u, o);
  };
  try {
    const parts = [{ kind: "text", text: "Christmas sale", font: "Poppins", size: 8, color: "#111111", x: 10, y: 10, w: 80, h: 10 }, { kind: "AI picture", x: 0, y: 40, w: 100, h: 60, src: "https://www.sirraddo.com.ng/files/ai-pictures/2026-12/p.png" }];
    const r = await h.action({ action: "design_chat", message: "bigger green headline and put her in agbada", parts, width: 1080, height: 1350, background: "#FFFFFF", selected: 1 });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.ops.length, 2, "picture edits only on AI pictures; unknown edits dropped");
    assert.equal(r.json.ops[1].op, "picture");
    assert.match(seen, /part 1 selected/);
    assert.match(seen, /Christmas sale/);
  } finally { globalThis.fetch = prev; }
  for (const a of ["site_chat", "site_chat_publish", "site_chat_discard", "site_versions", "site_restore"]) assert.equal(permFor(a), "changes");
  assert.equal(permFor("design_chat"), "build");
});

test("website: chat can change the look (fonts, layout): preview first, then live, and versions put it back", async () => {
  const md = "# Website text\n## Page: Home\n### Hero\n**Headline:** Tolu Bakes\n### Visit\n**Text:** Fresh bread daily.\n\n---\n*Draft written by AI from the project form on 2026-11-01. Check it.*";
  const id = (await h.action({ action: "create", name: "Tolu A", contact: "08000000000", interest: "Business website" })).json.id;
  await h.sql(`UPDATE customer_requests SET brief = $1::jsonb, draft_md = $2 WHERE id = $3`, [JSON.stringify({ business_name: "Tolu Bakes" }), md, id]);
  globalThis.__AI_CHANGE_REPLY__ = JSON.stringify({ understood: "Fancier headings and say open daily.", ops: [{ op: "restyle", describe: "elegant serif headings, rounder buttons" }, { op: "replace_text", page: "Home", find: "Fresh bread daily.", replace: "Fresh bread, open daily." }], not_done: [] });
  const r = await h.action({ action: "site_chat", id, message: "Use a fancier heading font and rounder buttons, and say we open daily" });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(r.json.plan.lines, ['Home: "Fresh bread daily." → "Fresh bread, open daily."', "🎨 New look: elegant serif headings, rounder buttons"]);
  assert.equal((await h.sql(`SELECT design_css FROM customer_requests WHERE id = $1`, [id]))[0].design_css, null, "nothing changes before Publish");
  const u = new URL(r.json.preview_url);
  const pv = await h.call("GET", u.pathname + u.search);
  assert.match(pv.text, /Playfair Display/, "the preview shows the new look");
  assert.doesNotMatch(pv.text, /evil\.example/, "the CSS is cleaned");
  const pub = await h.action({ action: "site_chat_publish", id, change_id: r.json.change_id });
  assert.equal(pub.status, 200, pub.text);
  assert.match((await h.sql(`SELECT design_css FROM customer_requests WHERE id = $1`, [id]))[0].design_css, /Playfair Display/);
  // A plain text change after it, then back to before any AI change: the look goes back too.
  globalThis.__AI_CHANGE_REPLY__ = JSON.stringify({ understood: "x", ops: [{ op: "replace_text", page: "Home", find: "open daily", replace: "open every day" }], not_done: [] });
  const r2 = await h.action({ action: "site_chat", id, message: "say open every day" });
  await h.action({ action: "site_chat_publish", id, change_id: r2.json.change_id });
  const back = await h.action({ action: "site_restore", id, version: 0 });
  assert.equal(back.status, 200, back.text);
  const row = (await h.sql(`SELECT design_css, draft_md FROM customer_requests WHERE id = $1`, [id]))[0];
  assert.equal(row.design_css, null); assert.match(row.draft_md, /Fresh bread daily\./);
  delete globalThis.__AI_CHANGE_REPLY__;
});

test("design tools (studio, logos, QR posters, CV maker): chat changes their settings, each value checked", async () => {
  const prev = globalThis.fetch; let seen = "";
  globalThis.fetch = async (u, o) => {
    if (String(u).includes("generativelanguage") && String(o?.body || "").includes("by changing its settings")) {
      seen = o.body;
      const reply = JSON.stringify({ understood: "Green, bigger feel, new headline.", set: { headline: "Christmas sale: 20% off", main: "#0b3d2e", look: "Not a look", mode: "Menu / price list", foil: "true", hack: "x", business: "Tolu Bakes" }, not_done: ["New photo: send one"] });
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: reply }] }, finishReason: "STOP" }] }), { status: 200 });
    }
    return prev(u, o);
  };
  try {
    const fields = [
      { key: "business", label: "Business name", type: "text", value: "Tolu Bakes", max: 60 },
      { key: "headline", label: "Headline", type: "text", value: "Fresh bread", max: 120 },
      { key: "main", label: "Main colour", type: "colour", value: "#13254F" },
      { key: "look", label: "Look", type: "choice", value: "Luxury gold", options: [{ value: "Luxury gold", text: "Luxury gold" }, { value: "Bold street", text: "Bold street" }] },
      { key: "mode", label: "Kind of design", type: "choice", value: "promo", options: [{ value: "promo", text: "Promo / offer" }, { value: "menu", text: "Menu / price list" }] },
      { key: "foil", label: "Gold foil", type: "yesno", value: false },
    ];
    const r = await h.action({ action: "form_chat", tool: "Design studio", message: "green please, and a Christmas sale headline", fields, context: "A flyer" });
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(r.json.set, { headline: "Christmas sale: 20% off", main: "#0B3D2E", mode: "menu", foil: true }, "unknown keys and values that aren't options are dropped; unchanged values left out");
    assert.ok(r.json.not_done.some((x) => /Look/.test(x)), "a bad option is reported");
    assert.match(seen, /Fresh bread/); assert.match(seen, /Luxury gold/);
    assert.equal((await h.action({ action: "form_chat", message: "x y", fields: [] })).status, 400);
  } finally { globalThis.fetch = prev; }
  assert.equal(permFor("form_chat"), "build");
});
