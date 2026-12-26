// 🔐 Admin login security (Phase 8): two-step login (authenticator app or email code) with recovery codes for the
// owner and staff, server-side sessions you can list and end ("log out everywhere"), an idle timeout, and an activity
// log. Passwords, codes and secrets are never logged; codes and recovery codes are stored only as hashes; the
// authenticator secret is encrypted.
import { createHash, createHmac, randomBytes, randomInt, createCipheriv, createDecipheriv, timingSafeEqual } from "node:crypto";
import { q, ensureSchema, getMeta, setMeta } from "./store.mjs";
import { maskContact } from "./policies.mjs";

const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });
const sha = (s) => createHash("sha256").update(String(s)).digest("hex");
const eq = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && timingSafeEqual(x, y); };

let ready = false;
async function schema() {
  if (ready) return;
  await ensureSchema();
  await q(`CREATE TABLE IF NOT EXISTS admin_sessions (id SERIAL PRIMARY KEY, token_hash TEXT NOT NULL, who TEXT NOT NULL, name TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(), last_seen TIMESTAMPTZ NOT NULL DEFAULT now(), expires_at TIMESTAMPTZ NOT NULL, ip TEXT, agent TEXT, method TEXT, revoked_at TIMESTAMPTZ)`);
  await q(`CREATE TABLE IF NOT EXISTS twofa (who TEXT PRIMARY KEY, method TEXT NOT NULL, secret TEXT, email TEXT, recovery JSONB NOT NULL DEFAULT '[]'::jsonb,
    pending_secret TEXT, enabled_at TIMESTAMPTZ)`);
  await q(`CREATE TABLE IF NOT EXISTS login_tickets (id SERIAL PRIMARY KEY, ticket_hash TEXT NOT NULL, who TEXT NOT NULL, code_hash TEXT, expires_at TIMESTAMPTZ NOT NULL,
    tries INTEGER NOT NULL DEFAULT 0, remember BOOLEAN NOT NULL DEFAULT false, used_at TIMESTAMPTZ)`);
  await q(`CREATE TABLE IF NOT EXISTS activity_log (id SERIAL PRIMARY KEY, at TIMESTAMPTZ NOT NULL DEFAULT now(), who TEXT NOT NULL, name TEXT NOT NULL, kind TEXT NOT NULL,
    what TEXT NOT NULL, request_id INTEGER, ip TEXT)`);
  await q(`CREATE INDEX IF NOT EXISTS activity_at ON activity_log (at)`);
  ready = true;
}
export const whoKey = (me) => (me?.role === "staff" ? `staff:${me.id}` : "owner");

// ---------- Settings ----------
export async function secSettings() {
  let s = {};
  try { s = JSON.parse((await getMeta(["security"])).security || "{}") || {}; } catch { s = {}; }
  const n = (v, d, lo, hi) => { const x = Math.round(Number(v)); return Number.isFinite(x) && x >= lo && x <= hi ? x : d; };
  return { idle_minutes: n(s.idle_minutes, 720, 15, 10080), require_2fa_staff: s.require_2fa_staff === true };
}
export async function saveSecSettings(input = {}) {
  const cur = await secSettings();
  const idle = Math.round(Number(input.idle_minutes ?? cur.idle_minutes));
  if (!(idle >= 15 && idle <= 10080)) throw bad("Log out after: 15 minutes to 7 days.");
  const out = { idle_minutes: idle, require_2fa_staff: input.require_2fa_staff === undefined ? cur.require_2fa_staff : input.require_2fa_staff === true };
  await setMeta("security", JSON.stringify(out));
  return out;
}

// ---------- Authenticator app codes (RFC 6238: 6 digits, 30 seconds) ----------
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export function base32(buf) { let bits = "", out = ""; for (const b of buf) bits += b.toString(2).padStart(8, "0"); for (let i = 0; i + 5 <= bits.length; i += 5) out += B32[parseInt(bits.slice(i, i + 5), 2)]; return out; }
function unbase32(s) { let bits = ""; for (const c of String(s).toUpperCase().replace(/[^A-Z2-7]/g, "")) bits += B32.indexOf(c).toString(2).padStart(5, "0"); const out = []; for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2)); return Buffer.from(out); }
export function totp(secret, t = Date.now(), step = 30) {
  const ctr = Buffer.alloc(8); ctr.writeBigUInt64BE(BigInt(Math.floor(t / 1000 / step)));
  const h = createHmac("sha1", unbase32(secret)).update(ctr).digest();
  const o = h[h.length - 1] & 15;
  return String(((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000)).padStart(6, "0");
}
const totpOk = (secret, code, t = Date.now()) => [-1, 0, 1].some((w) => eq(totp(secret, t + w * 30000), String(code).replace(/\D/g, "")));

const encKey = () => createHash("sha256").update("sirraddo-2fa:" + (process.env.CRON_SECRET || process.env.ADMIN_PASSWORD || "")).digest();
function seal(plain) { const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", encKey(), iv); const d = Buffer.concat([c.update(plain, "utf8"), c.final()]); return [iv, c.getAuthTag(), d].map((b) => b.toString("base64url")).join("."); }
function unseal(s) { try { const [iv, tag, d] = String(s).split(".").map((x) => Buffer.from(x, "base64url")); const c = createDecipheriv("aes-256-gcm", encKey(), iv); c.setAuthTag(tag); return Buffer.concat([c.update(d), c.final()]).toString("utf8"); } catch { return null; } }

export async function twofaStatus(who) {
  await schema();
  const [r] = await q(`SELECT method, email, enabled_at, jsonb_array_length(recovery) AS left FROM twofa WHERE who = $1`, [who]);
  return r?.enabled_at ? { on: true, method: r.method, email: r.email ? maskContact(r.email) : null, recovery_left: r.left, since: r.enabled_at } : { on: false };
}
const recoveryCodes = () => Array.from({ length: 10 }, () => `${randomBytes(3).toString("hex")}-${randomBytes(3).toString("hex")}`);
/** Step 1 of setting up the app: a new secret and the link the app reads (shown as a QR code). */
export async function startTotp(who, label) {
  await schema();
  const secret = base32(randomBytes(20));
  await q(`INSERT INTO twofa (who, method, pending_secret) VALUES ($1, 'totp', $2) ON CONFLICT (who) DO UPDATE SET pending_secret = $2`, [who, seal(secret)]);
  const name = encodeURIComponent(`SIRRADDO admin:${label}`);
  return { secret, uri: `otpauth://totp/${name}?secret=${secret}&issuer=SIRRADDO&digits=6&period=30` };
}
/** Step 2: the first code from the app switches it on. Returns the 10 recovery codes (shown once). */
export async function confirmTotp(who, code) {
  await schema();
  const [r] = await q(`SELECT pending_secret FROM twofa WHERE who = $1`, [who]);
  const secret = r?.pending_secret && unseal(r.pending_secret);
  if (!secret) throw bad("Start again: tap Set up authenticator app.");
  if (!totpOk(secret, code)) throw bad("That code didn't match. Check the phone's time is automatic and try the newest code.");
  const codes = recoveryCodes();
  await q(`UPDATE twofa SET method = 'totp', secret = $2, pending_secret = NULL, email = NULL, recovery = $3::jsonb, enabled_at = now() WHERE who = $1`, [who, seal(secret), JSON.stringify(codes.map(sha))]);
  return { recovery: codes };
}
/** Email codes instead of an app (needs a working email). The first code confirms the address. */
export async function startEmail2fa(who, email) {
  await schema();
  email = String(email || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw bad("Type the email the codes should go to.");
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await q(`INSERT INTO twofa (who, method, pending_secret, email) VALUES ($1, 'email-pending', $2, $3) ON CONFLICT (who) DO UPDATE SET pending_secret = $2, email = CASE WHEN twofa.enabled_at IS NULL THEN $3 ELSE twofa.email END`,
    [who, seal(JSON.stringify({ code_hash: sha(code), email, exp: Date.now() + 10 * 60e3 })), email]);
  await sendCode(email, code);
  return { sent_to: maskContact(email) };
}
export async function confirmEmail2fa(who, code) {
  await schema();
  const [r] = await q(`SELECT pending_secret FROM twofa WHERE who = $1`, [who]);
  let p = null; try { p = JSON.parse(unseal(r?.pending_secret) || "null"); } catch { p = null; }
  if (!p?.code_hash || p.exp < Date.now()) throw bad("The code expired. Send a new one.");
  if (!eq(p.code_hash, sha(String(code).replace(/\D/g, "")))) throw bad("That code didn't match.");
  const codes = recoveryCodes();
  await q(`UPDATE twofa SET method = 'email', email = $2, secret = NULL, pending_secret = NULL, recovery = $3::jsonb, enabled_at = now() WHERE who = $1`, [who, p.email, JSON.stringify(codes.map(sha))]);
  return { recovery: codes };
}
export async function disable2fa(who, code) {
  await schema();
  if (!(await checkSecondStep(who, code, { allowRecovery: true }))) throw bad("Type a current code (or a recovery code) to switch it off.");
  await q(`DELETE FROM twofa WHERE who = $1`, [who]);
}
export async function resetStaff2fa(staffId) { await schema(); await q(`DELETE FROM twofa WHERE who = $1`, [`staff:${Number(staffId)}`]); }
async function sendCode(email, code) {
  const { sendCustomerEmail, customerEmailConfigured, sendEmail, emailConfigured } = await import("./store.mjs");
  const html = `<p>Your SIRRADDO admin login code is:</p><p style="font-size:28px;font-weight:800;letter-spacing:4px">${code}</p><p>It works for 10 minutes. If you didn't try to log in, change your password.</p>`;
  if (globalThis.__TEST_CODES__) { globalThis.__TEST_CODES__.push({ email, code }); return; }
  if (customerEmailConfigured()) return sendCustomerEmail(email, `Login code: ${code}`, html, undefined, undefined, { keep: false });
  if (emailConfigured()) return sendEmail(`Login code: ${code}`, html, null, { keep: false });
  throw bad("Email isn't set up, so codes can't be sent. Use the authenticator app.");
}
/** A code from the app, an emailed code (checked against the ticket), or a recovery code (used once). */
async function checkSecondStep(who, code, { ticketCodeHash = null, allowRecovery = true } = {}) {
  const c = String(code || "").trim().toLowerCase();
  const [r] = await q(`SELECT method, secret, recovery FROM twofa WHERE who = $1 AND enabled_at IS NOT NULL`, [who]);
  if (!r) return false;
  if (r.method === "totp" && /^\d{6}$/.test(c.replace(/\s/g, "")) && totpOk(unseal(r.secret) || "", c)) return true;
  if (r.method === "email" && ticketCodeHash && /^\d{6}$/.test(c) && eq(ticketCodeHash, sha(c))) return true;
  if (allowRecovery && /^[0-9a-f]{6}-[0-9a-f]{6}$/.test(c)) {
    const h = sha(c), list = r.recovery || [];
    if (list.includes(h)) { await q(`UPDATE twofa SET recovery = $2::jsonb WHERE who = $1`, [who, JSON.stringify(list.filter((x) => x !== h))]); return true; }
  }
  return false;
}

// ---------- Login with two steps ----------
/** After the password is right: either a session straight away, or a ticket for the second step. */
export async function startLogin(me, { remember = false, ip = "", agent = "" } = {}) {
  await schema();
  const who = whoKey(me);
  const st = await twofaStatus(who);
  if (!st.on) return { token: await createSession(me, { remember, ip, agent, method: "password" }), twofa: false };
  const ticket = randomBytes(24).toString("base64url");
  let codeHash = null, sentTo = null;
  if (st.method === "email") {
    const [r] = await q(`SELECT email FROM twofa WHERE who = $1`, [who]);
    const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
    codeHash = sha(code); sentTo = maskContact(r.email);
    await sendCode(r.email, code);
  }
  await q(`INSERT INTO login_tickets (ticket_hash, who, code_hash, expires_at, remember) VALUES ($1,$2,$3, now() + interval '10 minutes', $4)`, [sha(ticket), who, codeHash, Boolean(remember)]);
  return { need_2fa: true, ticket, method: st.method, sent_to: sentTo };
}
/** The second step: no password needed, only the ticket from step 1 and the code. 5 tries per ticket. */
export async function finishLogin(ticket, code, { ip = "", agent = "", staffById } = {}) {
  await schema();
  const [t] = await q(`SELECT * FROM login_tickets WHERE ticket_hash = $1 AND used_at IS NULL AND expires_at > now()`, [sha(String(ticket || ""))]);
  if (!t) throw bad("This login has expired. Log in again.", 401);
  if (t.tries >= 5) throw bad("Too many wrong codes. Log in again.", 429);
  if (!(await checkSecondStep(t.who, code, { ticketCodeHash: t.code_hash }))) {
    await q(`UPDATE login_tickets SET tries = tries + 1 WHERE id = $1`, [t.id]);
    throw bad("That code didn't match.", 401);
  }
  await q(`UPDATE login_tickets SET used_at = now() WHERE id = $1`, [t.id]);
  const me = t.who === "owner" ? { role: "owner", name: "Owner" } : await staffById(Number(t.who.split(":")[1]));
  if (!me) throw bad("This account is switched off.", 401);
  return { token: await createSession(me, { remember: t.remember, ip, agent, method: "2-step" }), me };
}

// ---------- Sessions ----------
async function createSession(me, { remember, ip, agent, method }) {
  const secret = randomBytes(32).toString("base64url");
  const [row] = await q(`INSERT INTO admin_sessions (token_hash, who, name, expires_at, ip, agent, method) VALUES ($1,$2,$3, now() + ($4 || ' days')::interval, $5, $6, $7) RETURNING id`,
    [sha(secret), whoKey(me), String(me.name || "").slice(0, 60), String(remember ? 30 : 1), maskIp(ip), String(agent || "").slice(0, 120), method]);
  return `s3.${row.id}.${secret}`;
}
const maskIp = (ip) => { const s = String(ip || ""); if (/^\d+\.\d+\.\d+\.\d+$/.test(s)) return s.replace(/\.\d+$/, ".x"); return s.split(":").slice(0, 3).join(":") + (s.includes(":") ? ":…" : ""); };
/** Checks an s3 token: not ended, not expired, used within the idle time. Returns { who, id } or null. */
export async function sessionFrom(token) {
  const m = /^s3\.(\d{1,9})\.([\w-]{43})$/.exec(String(token || ""));
  if (!m) return null;
  await schema();
  const [s] = await q(`SELECT * FROM admin_sessions WHERE id = $1`, [Number(m[1])]);
  if (!s || s.revoked_at || new Date(s.expires_at) < new Date() || !eq(s.token_hash, sha(m[2]))) return null;
  const idle = (await secSettings()).idle_minutes;
  if (Date.now() - new Date(s.last_seen).getTime() > idle * 60e3) { await q(`UPDATE admin_sessions SET revoked_at = now() WHERE id = $1`, [s.id]); return null; }
  if (Date.now() - new Date(s.last_seen).getTime() > 60e3) await q(`UPDATE admin_sessions SET last_seen = now() WHERE id = $1`, [s.id]).catch(() => {});
  return { who: s.who, sessionId: s.id };
}
export async function listSessions(who = null) {
  await schema();
  return q(`SELECT id, who, name, created_at, last_seen, expires_at, ip, agent, method FROM admin_sessions WHERE revoked_at IS NULL AND expires_at > now() ${who ? "AND who = $1" : ""} ORDER BY last_seen DESC LIMIT 200`, who ? [who] : []);
}
export async function endSession(id, who = null) {
  await schema();
  await q(`UPDATE admin_sessions SET revoked_at = now() WHERE id = $1 ${who ? "AND who = $2" : ""}`, who ? [Number(id), who] : [Number(id)]);
}
/** Ends every session of this person (and, for the owner, also older "keep me logged in" tokens). */
export async function logoutEverywhere(who, { everyone = false } = {}) {
  await schema();
  await q(`UPDATE admin_sessions SET revoked_at = now() WHERE revoked_at IS NULL ${everyone ? "" : "AND who = $1"}`, everyone ? [] : [who]);
  if (who === "owner" || everyone) await setMeta("session_epoch", String(Date.now()));
}
export async function sessionEpoch() { return (await getMeta(["session_epoch"]).catch(() => ({}))).session_epoch || "0"; }

// ---------- Activity log (read-only; personal data masked) ----------
const scrub = (s) => String(s || "").replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, (e) => maskContact(e)).replace(/\+?\d[\d\s-]{8,}\d/g, (n) => maskContact(n)).slice(0, 300);
export async function activity(me, kind, what, { requestId = null, ip = "" } = {}) {
  try {
    await schema();
    await q(`INSERT INTO activity_log (who, name, kind, what, request_id, ip) VALUES ($1,$2,$3,$4,$5,$6)`,
      [me ? whoKey(me) : "unknown", String(me?.name || "Someone").slice(0, 60), String(kind).slice(0, 30), scrub(what), Number.isInteger(requestId) ? requestId : null, maskIp(ip)]);
  } catch (e) { console.error("activity log failed", e?.message); }
}
export async function activityList({ who, kind, text, from, to, limit = 500 } = {}) {
  await schema();
  const D = (v, d) => (/^\d{4}-\d{2}-\d{2}$/.test(v || "") ? v : d);
  return q(`SELECT id, at, who, name, kind, what, request_id, ip FROM activity_log WHERE at >= $1::date AND at < ($2::date + 1)
    AND ($3 = '' OR who = $3) AND ($4 = '' OR kind = $4) AND ($5 = '' OR lower(what) LIKE '%' || lower($5) || '%') ORDER BY at DESC LIMIT $6`,
    [D(from, "2000-01-01"), D(to, "2999-12-31"), String(who || ""), String(kind || ""), String(text || "").slice(0, 60), Math.min(5000, Number(limit) || 500)]);
}
export const ACTIVITY_KINDS = ["login", "login_failed", "logout", "security", "price", "refund", "delete", "permission", "settings", "data", "order"];

// 🗄️ Lets a restore create these tables before putting rows back.
export const ensureTables = () => schema();
