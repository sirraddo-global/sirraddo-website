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
