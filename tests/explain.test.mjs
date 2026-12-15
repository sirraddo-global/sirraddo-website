// 🗣 The AIs explain each service in simple words fitted to the customer's business, and the admin assistant puts
// ready-to-send messages in [SEND] blocks written in WhatsApp's own formatting.
import { test, before, after } from "node:test";
import { startHarness } from "./harness.mjs";
let h;
before(async () => { h = await startHarness(); });
after(async () => { await h?.close(); });
import assert from "node:assert/strict";
import { explainGuide, ANGLES } from "../api/_lib/explain.mjs";
import { SYSTEM_PROMPT } from "../api/_lib/knowledge.mjs";

test("service explanations by business: in the website chat (plain) and the admin assistant (with [SEND] rules)", async () => {
  const plain = explainGuide({ plain: true });
  assert.doesNotMatch(plain, /\*/, "the website chat is plain text only");
  for (const k of ["fashion designer", "baker", "restaurant", "shop / store", "salon", "church", "school", "real estate"]) assert.ok(plain.includes(k), k);
  assert.match(plain, /Never reuse another trade's example/);
  assert.ok(SYSTEM_PROMPT.includes("EXPLAINING OUR SERVICES"));
  const find = (t) => ANGLES.find((a) => a.k.test(t))?.who;
  assert.match(find("I sell cakes and small chops"), /baker/); assert.match(find("Bola Fashion House"), /fashion/); assert.match(find("Grace Supermarket"), /store/);
  {
    const { assistantSystem } = await import("../api/_lib/assistant.mjs");
    const s = await assistantSystem(null, { role: "owner" });
    assert.match(s, /\[SEND\]/); assert.match(s, /single asterisks/); assert.match(s, /EXPLAINING OUR SERVICES/);
  }
});

test("saved messages by trade: owner and staff save, staff delete only their own, Assistant copies the style; daily chat summary", async () => {
  {
    const { loginCredential } = await import("../api/_lib/staff.mjs");
    const s1 = await h.action({ action: "msg_tpl_save", template: { text: "Hello 👋 *Mini website* for your cakes…", trade: "baker / cakes & small chops", title: "Cake intro" } });
    assert.equal(s1.status, 200, s1.text); assert.equal(s1.json.templates[0].by, "Owner"); assert.ok(s1.json.trades.includes("any business"));
    assert.equal((await h.action({ action: "msg_tpl_save", template: { text: "x" } })).status, 400);
    const add = await h.action({ action: "staff_add", staff: { name: "Ada Staff", username: "ada", phone: "08031112299", perms: ["customers"] } });
    const as = (cred) => (body) => h.call("POST", "/api/requests", body, { authorization: "Bearer " + cred });
    const ch = await as(loginCredential("ada", add.json.password))({ action: "my_password", current: add.json.password, password: "Ada2026okay" });
    const staff = as(ch.json.token);
    const s2 = await staff({ action: "msg_tpl_save", template: { text: "Good morning ma, your styles in one link…", trade: "fashion designer / tailor / boutique" } });
    assert.equal(s2.status, 200, s2.text); assert.equal(s2.json.templates[0].by, "Ada Staff");
    const ownerOne = s2.json.templates.find((t) => t.by === "Owner");
    assert.equal((await staff({ action: "msg_tpl_delete", tid: ownerOne.id })).status, 403);
    assert.equal((await staff({ action: "msg_tpl_delete", tid: s2.json.templates[0].id })).json.templates.length, 1);
    const { assistantSystem } = await import("../api/_lib/assistant.mjs");
    assert.match(await assistantSystem(null, { role: "owner" }), /SAVED MESSAGES[\s\S]*Cake intro/);
    const st = await assistantSystem(null, { role: "staff", name: "Ada Staff", perms: ["customers"] });
    assert.match(st, /\[SEND\]/); assert.match(st, /EXPLAINING OUR SERVICES/); assert.match(st, /Cake intro/);
    const { logChat } = await import("../api/_lib/store.mjs");
    await logChat({ sessionId: "sum-1", page: "/", messages: [{ role: "user", content: "I sell cakes and small chops, how much is a mini website?" }, { role: "assistant", content: "…" }], fallback: false, leadSaved: true });
    const { chatSummary } = await import("../api/_lib/automation.mjs");
    const items = (await chatSummary(new Date())).join("");
    assert.match(items, /baker/); assert.match(items, /request saved/); assert.match(items, /#chats/);
  }
});
