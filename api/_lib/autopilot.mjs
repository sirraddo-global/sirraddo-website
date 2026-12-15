// ⏸ Kill switch and daily cap for the automatic follow-up emails and AI drafts (Admin → Settings → Order desk).
// Covers: website-check emails, quote summary/reminder, review request/reminder, and the AI "Draft reply".
// Receipts, invoices and payment emails are not affected (they are what the customer paid for).
import { getMeta, setMeta } from "./store.mjs";

export async function autoOff() { try { return (await getMeta(["auto_off"])).auto_off === "1"; } catch { return false; } }
export async function setAutoOff(on) { await setMeta("auto_off", on ? "1" : "0"); return autoOff(); }
const cap = () => (Number(process.env.AUTO_EMAIL_DAILY_CAP) > 0 ? Number(process.env.AUTO_EMAIL_DAILY_CAP) : 60);
const dayKey = (now = new Date()) => "auto_mail_" + new Date(now.getTime() + 3600000).toISOString().slice(0, 10);
/** True when an automatic follow-up email may go out now (switch on, under today's cap); counts it. */
export async function mayEmail(now = new Date()) {
  if (await autoOff()) return false;
  const k = dayKey(now); const n = Number((await getMeta([k]).catch(() => ({})))[k] || 0);
  if (n >= cap()) return false;
  await setMeta(k, String(n + 1)).catch(() => {});
  return true;
}
export async function status(now = new Date()) { const k = dayKey(now); return { off: await autoOff(), sentToday: Number((await getMeta([k]).catch(() => ({})))[k] || 0), cap: cap() }; }
