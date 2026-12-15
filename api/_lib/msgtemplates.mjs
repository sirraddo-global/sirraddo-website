// ⭐ Saved messages: ready-to-send messages kept by trade (fashion, baker, store…), saved from the Assistant's
// "Ready to send" card. The owner and staff reuse them, and the Assistant copies their style for that trade.
import { getMeta, setMeta } from "./store.mjs";
import { ANGLES } from "./explain.mjs";

export const TRADES = [...ANGLES.map((a) => a.who), "any business"];
const MAX = 200;
const s = (v, n) => String(v ?? "").replace(/\r/g, "").trim().slice(0, n);

export async function listTemplates() {
  try { const v = JSON.parse((await getMeta(["msg_templates"])).msg_templates || "[]"); return Array.isArray(v) ? v : []; } catch { return []; }
}
/** Saves a new message. by = "Owner" or the staff member's name. */
export async function saveTemplate(raw = {}, by = "Owner") {
  const text = s(raw.text, 3000);
  if (text.length < 5) throw Object.assign(new Error("The message is empty."), { status: 400 });
  const trade = TRADES.includes(raw.trade) ? raw.trade : "any business";
  const title = s(raw.title, 80) || text.split("\n")[0].replace(/[*_]/g, "").slice(0, 60);
  const list = await listTemplates();
  if (list.some((t) => t.text === text && t.trade === trade)) return list;
  list.unshift({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), trade, title, text, by: s(by, 60), at: new Date().toISOString() });
  await setMeta("msg_templates", JSON.stringify(list.slice(0, MAX)));
  return list.slice(0, MAX);
}
/** The owner deletes any; staff only their own. */
export async function deleteTemplate(id, me) {
  const list = await listTemplates(), t = list.find((x) => x.id === id);
  if (!t) return list;
  if (me?.role === "staff" && t.by !== me.name) throw Object.assign(new Error("Only Ridwan or the person who saved it can delete it."), { status: 403 });
  const next = list.filter((x) => x.id !== id);
  await setMeta("msg_templates", JSON.stringify(next));
  return next;
}
/** For the Assistant: a few saved messages per trade, to copy the style he likes. */
export async function templatesForAi(limit = 12) {
  const list = (await listTemplates()).slice(0, limit);
  if (!list.length) return "";
  return `\n\nSAVED MESSAGES (ones he liked and saved, by trade; match their style and length when writing a message for that trade, but write it fresh for this customer):\n` +
    list.map((t) => `- [${t.trade}] ${t.title}: ${t.text.replace(/\n+/g, " / ").slice(0, 400)}`).join("\n");
}
