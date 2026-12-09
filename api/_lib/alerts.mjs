// Phone alerts for the owner, by EMAIL: it is already set up (Resend), every alert lands in the Gmail app on the
// phone with a notification, and it needs no new account, key or app. (Web push would need the admin installed as an
// app on each phone and breaks when the browser clears it; sending WhatsApp messages by ourselves needs a paid
// WhatsApp Business API account.) Each type can be switched off in Settings → Order desk.
//   new_order · payment · reply (a customer approved or asked for changes) · deadline (due within 24 hours) · failure
// Failures (a payment that didn't go through, an email that couldn't be sent) are also kept, newest first, for the
// Dashboard, so they are seen even when the failure is the email itself.
import { getMeta, setMeta, sendEmail, emailConfigured } from "./store.mjs";

export const ALERT_TYPES = {
  new_order: "New order", payment: "Payment received", reply: "Customer approved or asked for changes", deadline: "Deadline within 24 hours", failure: "Something failed (payment, email)", compliance: "Data protection (requests due, incidents, dates)", uptime: "A website is down or back up", ticket: "New support ticket or reply", product: "New product request from a client (or paid for)",
};
export async function alertSettings() {
  const m = await getMeta(["alerts"]).catch(() => ({}));
  let s = {}; try { s = JSON.parse(m.alerts || "{}") || {}; } catch { s = {}; }
  return Object.fromEntries(Object.keys(ALERT_TYPES).map((k) => [k, s[k] !== false]));
}
export async function saveAlertSettings(input = {}) {
  const cur = await alertSettings();
  for (const k of Object.keys(ALERT_TYPES)) if (k in input) cur[k] = Boolean(input[k]);
  await setMeta("alerts", JSON.stringify(cur));
  return cur;
}
export async function alertOn(type) { return (await alertSettings())[type] !== false; }
// Send one alert if that type is on. Returns true when emailed.
export async function alert(type, subject, html) {
  if (!emailConfigured() || !(await alertOn(type))) return false;
  await sendEmail(`🔔 ${subject}`, `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5">${html}</div>`);
  return true;
}

// ---------- Failures ----------
export async function recordFailure(kind, text) {
  try {
    const m = await getMeta(["failures"]);
    let list = []; try { list = JSON.parse(m.failures || "[]"); } catch { list = []; }
    list.unshift({ at: new Date().toISOString(), kind, text: String(text || "").slice(0, 300) });
    await setMeta("failures", JSON.stringify(list.slice(0, 50)));
  } catch (e) { console.error("failure not recorded", e?.message); }
  if (kind !== "email") await alert("failure", kind === "payment" ? "A payment didn't go through" : "Something failed", `<p>${String(text || "").replace(/</g, "&lt;")}</p><p>Admin → Dashboard shows recent failures.</p>`).catch(() => {});
}
export async function recentFailures(days = 7) {
  const m = await getMeta(["failures", "failures_seen"]).catch(() => ({}));
  let list = []; try { list = JSON.parse(m.failures || "[]"); } catch { list = []; }
  const since = Date.now() - days * 86400000;
  return { list: list.filter((f) => Date.parse(f.at) > since), seen: m.failures_seen || null };
}
export const markFailuresSeen = () => setMeta("failures_seen", new Date().toISOString());
