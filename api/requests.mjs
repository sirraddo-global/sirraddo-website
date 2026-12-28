// /api/requests — the admin page's API. Needs header "Authorization: Bearer <ADMIN_PASSWORD>".
//   GET    ?view=all    requests, unanswered questions, settings
//   GET    ?view=chats  recent conversations (kept 90 days)
//   PATCH  { id, ...fields }            update a request
//   DELETE ?id=123                      delete a request
//   POST   { action: "create", ... }    add a request by hand
//   POST   { action: "settings", settings: {...} }
//   POST   { action: "question", id, resolved?: bool, remove?: true }
//   POST   { action: "brief_link", id }  create the project brief link now
//   POST   { action: "preview_link", id }  create the website preview link (stage -> waiting for approval)
//   POST   { action: "send_preview", id }  email the preview link to the customer
//   GET    ?view=export&id=123  the website as a .zip (pages + images) to upload to any host
import { timingSafeEqual, createHash, createHmac } from "node:crypto";
import { clientReviewUrl } from "./_lib/reviews.mjs";
import { setMeta, getMeta, q, cleanFrom,
  dbConfigured, listRequests, createRequest, updateRequest, deleteRequest, listChats, listUnanswered,
  setUnansweredResolved, deleteUnanswered, getSettings, saveSettings, ensureBriefToken, STATUSES, STAGES,
  ensureDocToken, getRequest, customerEmail, customerEmailConfigured, sendCustomerEmail,
  ensurePreviewToken, getPreviewById, markSent, saveDesign, saveHosting, emailUsage, listRefused, resendRefused, removeRefused,
} from "./_lib/store.mjs";
import { buildDoc, DOC_TYPES } from "./_lib/docs.mjs";
import { applyRules, emailBriefLink, SITE, customerHtml } from "./_lib/automation.mjs";
import { buildSiteModel, exportFiles, zip, slugify } from "./_lib/sitegen.mjs";
import { ensureStoreToken, setShopPayments, listOrders, paystackConnectLink } from "./_lib/shop.mjs";
import { ensureStatsKey, siteSummary, reportHtml, dashboardTotals } from "./_lib/stats.mjs";
import { buildBackup } from "./_lib/backup.mjs";
import { FUNCTION_BUDGET_MS } from "./_lib/platform.mjs";
import { addHandoverExtras } from "./_lib/handover.mjs";
import { handoverChecklist } from "./_lib/handover-check.mjs";
import { putFile, deleteFiles } from "./_lib/platform.mjs";
import { setDesignRefs, MAX_DESIGN_REFS } from "./_lib/store.mjs";
import { noticesForAdmin, saveNotice, deleteNotice, NOTICE_KINDS } from "./_lib/notices.mjs";
import { getConfig, saveConfig, occurrences, queueEmails, emailStatus, audience, GREETING_EMAILS_PER_DAY } from "./_lib/greetings.mjs";
import { changeLink, listChanges, markChange, freeUntil, addChange } from "./_lib/changes.mjs";
import { cleanServices, recordServicePayment } from "./_lib/services.mjs";
import { PERMS, permFor, fieldPerms, can, staffFromCredential, staffSessionToken, logStaff } from "./_lib/staff.mjs";
import { paystackConfigured, payButton, depositOf } from "./_lib/paystack.mjs";
import { setupStatus } from "./_lib/setup.mjs";
import { assistantSystem } from "./_lib/assistant.mjs";
import { pickProvider, friendlyAiError, ensureAiBackup } from "./_lib/providers.mjs";
import { generateDesign, changeDesignOptions } from "./_lib/design.mjs";
import { logoIdeas } from "./_lib/logos.mjs";
import { QUICK_SERVICES, EXTRAS, EXTRA_GUIDES, QUALITY_CHECKS, isQuick, INFO_FIELDS, setOrderInfo } from "./_lib/graphics.mjs";
import { JOB_STAGES, STAGE_KEYS } from "./_lib/track.mjs";
import { addDomain, checkHosting, publish, pause, restore, setupEmail, afterProjectPayment, GoLiveError, restorePrevious } from "./_lib/golive.mjs";
import { cloudflareConfigured } from "./_lib/cloudflare.mjs";
import { todayLagos } from "./_lib/automation.mjs";
import { generateDraft } from "./_lib/drafts.mjs";
import { getBriefById } from "./_lib/store.mjs";
import { greetName } from "./_lib/names.mjs";

// The project brief link is created once the deposit is in: 70% of the quote paid
// (or any project payment if no quote was entered).
function depositPaid(row) {
  const paid = (row.payments || []).filter((p) => !p.kind || p.kind === "project").reduce((s, p) => s + Number(p.amount || 0), 0);
  if (!paid) return false;
  return row.quote_amount ? paid >= depositOf(row) : true;
}

const failed = new Map(); // ip -> timestamps of wrong passwords

// "Keep me logged in": a signed token that lasts 30 days instead of the password itself.
// Signed with a key made from ADMIN_PASSWORD, so changing the password logs out every device.
const SESSION_DAYS = 30;
const sessionKey = () => createHash("sha256").update("sirraddo-admin-session:" + (process.env.ADMIN_PASSWORD || "")).digest();
function makeSession() {
  const exp = Date.now() + SESSION_DAYS * 86400000;
  const sig = createHmac("sha256", sessionKey()).update(String(exp)).digest("base64url");
  return `s1.${exp}.${sig}`;
}
function validSession(given) {
  const m = /^s1\.(\d{10,16})\.([\w-]{43})$/.exec(given);
  if (!m || Number(m[1]) < Date.now()) return false;
  const want = createHmac("sha256", sessionKey()).update(m[1]).digest("base64url");
  return timingSafeEqual(Buffer.from(want), Buffer.from(m[2]));
}
function authorised(req) {
  const expected = process.env.ADMIN_PASSWORD || "";
  if (expected.length < 12) return false; // refuse weak or missing passwords
  const given = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (given.startsWith("s1.")) return validSession(given);
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}
// Who is calling: the owner (ADMIN_PASSWORD or its session), a staff member (their password or session), or nobody.
async function whoIs(req) {
  if ((process.env.ADMIN_PASSWORD || "").length < 12) return null;
  const given = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  // Server-side sessions (after login, with two steps when switched on): listed, timed out when idle, can be ended.
  if (given.startsWith("s3.")) {
    if (!dbConfigured()) return null;
    const S = await import("./_lib/security.mjs");
    const s = await S.sessionFrom(given).catch(() => null);
    if (!s) return null;
    if (s.who === "owner") return { role: "owner", name: "Owner", perms: Object.keys(PERMS), sessionId: s.sessionId, viaSession: true };
    const st = await (await import("./_lib/staff.mjs")).staffById(Number(s.who.split(":")[1])).catch(() => null);
    return st ? { ...st, sessionId: s.sessionId, viaSession: true } : null;
  }
  // Older "keep me logged in" tokens stop after "Log out everywhere".
  const oldTok = /^s1\.(\d{10,16})\./.exec(given) || /^s2\.\d{1,9}\.(\d{10,16})\./.exec(given);
  if (oldTok && dbConfigured()) {
    const epoch = Number(await (await import("./_lib/security.mjs")).sessionEpoch().catch(() => "0"));
    if (Number(oldTok[1]) - SESSION_DAYS * 86400000 < epoch) return null;
  }
  if (authorised(req)) return { role: "owner", name: "Owner", perms: Object.keys(PERMS), passwordOnly: true };
  if (!/^(su|s2)\./.test(given) || !dbConfigured()) return null;
  const st = await staffFromCredential(given).catch(() => null);
  return st ? { ...st, passwordOnly: true } : null;
}
const CHANGE_FIRST = "Choose your new password first.";
// Files attached to a question for the admin assistant: pictures and PDFs go to the AI as they are; text files
// (txt, csv, md, json) are added to the question. Each is checked and size-limited.
const ASSIST_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif", "application/pdf"];
function assistantFiles(files) {
  const out = { images: [], text: "" };
  for (const f of (Array.isArray(files) ? files : []).slice(0, 4)) {
    const name = String(f?.name || "file").replace(/[^\w.\- ]+/g, "_").slice(0, 60);
    const mime = String(f?.mime || "");
    const data = String(f?.data || "");
    if (ASSIST_TYPES.includes(mime) && /^[A-Za-z0-9+/=]+$/.test(data) && data.length <= 5_600_000) out.images.push({ mime, data });
    else if (/^text\/|^application\/json$/.test(mime) && typeof f?.text === "string") out.text += `\n\n[Attached file: ${name}]\n${f.text.slice(0, 20000)}`;
  }
  return out;
}
const NOT_ALLOWED = "Your account can't do this. Ask the owner (Ridwan) to do it, or to give your account access.";

class Bad extends Error {}

// The invite email for a new team member: a private link to choose their own password (3 days, works once).
async function sendInvite(staff, token) {
  const link = `${(process.env.SITE_URL || process.env.URL || "https://www.sirraddo.com.ng").replace(/\/$/, "")}/staff?invite=${token}`;
  let emailed = false;
  if (staff.email && customerEmailConfigured()) {
    await sendCustomerEmail(staff.email, "Your SIRRADDO team login", `<p>Hello ${String(staff.name).split(" ")[0].replace(/</g, "&lt;")},</p><p>You've been added to the SIRRADDO GLOBAL LIMITED admin as <b>${String(staff.role || "team member").replace(/</g, "&lt;")}</b>. Your username is <b>${staff.username}</b>.</p><p><a href="${link}" style="display:inline-block;background:#D9A21B;color:#13254F;padding:12px 18px;border-radius:10px;font-weight:800;text-decoration:none">Choose your password</a></p><p>The link works once, for 3 days. If you didn't expect this, ignore it.</p>`, undefined, undefined, { keep: false }).then(() => { emailed = true; }).catch((e) => console.error("invite email failed", e));
  }
  return { link, emailed };
}

// What goes in the activity log for an admin change (nothing personal: no phone numbers, emails or passwords).
function activityFor(method, b, query) {
  const id = Number(b.id ?? query.id) || null;
  if (method === "DELETE") return { kind: "delete", what: `Deleted order ${id ? "SGL-" + String(id).padStart(4, "0") : ""} (money records kept if paid)`, id };
  if (method === "PATCH") {
    if (Array.isArray(b.payments) && b.payments.some((p) => p?.refund || Number(p?.amount) < 0)) return { kind: "refund", what: "Payments changed (includes a refund)", id };
    if ("quote_amount" in b) return { kind: "price", what: `Price set to ₦${Number(b.quote_amount || 0).toLocaleString("en-NG")}`, id };
    if (Array.isArray(b.payments)) return { kind: "order", what: "Payments changed", id };
    return null;
  }
  const a = String(b.action || "");
  const map = {
    catalog_save: ["price", "Changed service prices or add-ons"], print_save: ["price", "Changed the printing price list"], bulk_save: ["price", "Changed bulk packages"], tpl_save: ["price", "Changed a template"],
    mk_code_save: ["price", "Changed a discount code"], mk_code_delete: ["delete", "Deleted a discount code"], acc_tax_save: ["settings", "Changed VAT settings"], acc_fees_save: ["settings", "Changed payment fee settings"], acc_exp_add: ["price", "Added an expense"], acc_exp_delete: ["delete", "Deleted an expense"], acc_costs: ["price", "Changed costs on an order"],
    staff_add: ["permission", "Added a staff account"], staff_update: ["permission", "Changed a staff account or its permissions"], staff_delete: ["delete", "Deleted a staff account"], staff_reset: ["permission", "Reset a staff password"],
    settings: ["settings", "Changed settings"], policy_save: ["settings", "Saved a new version of a policy"], wa_save: ["settings", "Changed WhatsApp cost settings"], dp_save: ["settings", "Changed data protection settings"],
    dp_erase: ["delete", "Erased a person's data (data request)"], dp_retention_approve: ["delete", "Approved deletion of old data (retention)"], tpl_delete: ["delete", "Deleted a template"],
    chat_delete: ["delete", "Deleted a chat"], company_doc_remove: ["delete", "Removed a company document"], vault_save: ["settings", "Changed a key in Keys & connections"], vault_remove: ["delete", "Removed a key in Keys & connections"],
  };
  if (map[a]) return { kind: map[a][0], what: map[a][1] + (a === "tpl_save" && b.template?.price ? ` (₦${Number(String(b.template.price).replace(/\D/g, "")).toLocaleString("en-NG")})` : ""), id: Number.isInteger(id) && !/^(staff_|tpl_|mk_code|dp_)/.test(a) ? id : null };
  return null;
}
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const text = (v, n) => {
  if (v === null || v === undefined) return "";
  if (typeof v !== "string") throw new Bad("Text expected");
  return v.trim().slice(0, n);
};
const date = (v) => {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v !== "string" || !DATE.test(v) || isNaN(Date.parse(v))) throw new Bad("Date must be YYYY-MM-DD");
  return v;
};
const naira = (v) => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0 || n > 1_000_000_000) throw new Bad("Amount must be a whole number of naira");
  return n;
};

function cleanFields(body) {
  const out = {};
  const has = (k) => Object.prototype.hasOwnProperty.call(body, k);
  for (const [k, n] of [["name", 120], ["contact", 120], ["business", 200], ["interest", 60], ["details", 2000], ["notes", 4000]]) {
    if (has(k)) out[k] = text(body[k], n);
  }
  if ((has("name") && !out.name) || (has("contact") && !out.contact)) throw new Bad("Name and contact can't be empty");
  if (has("came_from")) out.came_from = cleanFrom(body.came_from);
  if (has("job_stage")) {
    if (body.job_stage !== null && !STAGE_KEYS.includes(body.job_stage)) throw new Bad("Unknown job stage");
    out.job_stage = body.job_stage;
  }
  if (has("deliver_by")) out.deliver_by = date(body.deliver_by);
  if (has("services")) { try { out.services = cleanServices(body.services); } catch (e) { throw new Bad(e.message); } }
  if (has("deposit_pct")) {
    const v = body.deposit_pct === "" || body.deposit_pct == null ? null : Number(body.deposit_pct);
    if (v !== null && (!Number.isInteger(v) || v < 10 || v > 100)) throw new Bad("Deposit must be between 10% and 100%");
    out.deposit_pct = v === 70 ? null : v;
  }
  if (has("next_payment")) out.next_payment = naira(body.next_payment);
  if (has("wants")) out.wants = ["customer_accounts", "custom_system"].includes(body.wants) ? body.wants : null;
  if (has("email")) {
    out.email = text(body.email, 200).toLowerCase() || null;
    if (out.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(out.email)) throw new Bad("That email address doesn't look right");
  }
  if (has("status")) {
    if (!STATUSES.includes(body.status)) throw new Bad("Unknown status");
    out.status = body.status;
  }
  if (has("project_stage")) {
    if (body.project_stage && !STAGES.includes(body.project_stage)) throw new Bad("Unknown project stage");
    out.project_stage = body.project_stage || null;
  }
  for (const k of ["follow_up_on", "live_on", "renewal_due"]) if (has(k)) out[k] = date(body[k]);
  for (const k of ["quote_amount", "renewal_amount"]) if (has(k)) out[k] = naira(body[k]);
  if (has("website_url")) {
    let u = text(body.website_url, 300);
    if (u && !/^https?:\/\//i.test(u)) u = "https://" + u;
    if (u) { try { u = new URL(u).toString(); } catch { throw new Bad("That website address doesn't look right"); } }
    out.website_url = u || null;
  }
  if (has("draft_md")) {
    if (typeof body.draft_md !== "string" || !body.draft_md.trim()) throw new Bad("The website text can't be empty");
    out.draft_md = body.draft_md.replace(/\r\n/g, "\n").slice(0, 100000);
  }
  if (has("handover")) {
    const h = body.handover && typeof body.handover === "object" ? body.handover : {};
    let webmail = text(h.webmail, 300);
    if (webmail && !/^https?:\/\//i.test(webmail)) webmail = "https://" + webmail;
    out.handover = {
      domain: text(h.domain, 200).toLowerCase(), registrar: text(h.registrar, 120), domain_expires: date(h.domain_expires),
      emails: text(h.emails, 1000), inbox: text(h.inbox, 200), webmail, notes: text(h.notes, 2000), has_logins: h.has_logins === true,
      domain_by: h.domain_by === "customer" ? "customer" : "us",
      gbp_done: h.gbp_done === true, gbp_owner: text(h.gbp_owner, 200).toLowerCase(),
      paystack_email: text(h.paystack_email, 200).toLowerCase(), whatsapp_only: h.whatsapp_only === true,
    };
  }
  if (has("payments")) {
    if (!Array.isArray(body.payments) || body.payments.length > 200) throw new Bad("Payments must be a list");
    out.payments = body.payments.map((p) => {
      // A refund is money paid back: stored as a negative amount so every total goes down by it.
      const refund = p?.refund === true || Number(p?.amount) < 0;
      const amount = refund ? -naira(Math.abs(Number(p?.amount))) : naira(p?.amount);
      if (!amount) throw new Bad("Each payment needs an amount");
      if (refund && !text(p.note, 200)) throw new Bad("Write why the refund was made (e.g. cancelled before work started)");
      return {
        ...(refund ? { refund: true } : {}),
        date: date(p.date) || new Date().toISOString().slice(0, 10),
        amount,
        kind: p.kind === "renewal" ? "renewal" : p.kind === "service" ? "service" : "project",
        ...(p.kind === "service" && /^[a-z0-9]{6,16}$/.test(String(p.service_id || "")) ? { service_id: p.service_id } : {}),
        note: text(p.note, 200),
        ...(typeof p.ref === "string" && /^[\w-]{6,80}$/.test(p.ref) ? { ref: p.ref } : {}), // Paystack reference, kept so it is never counted twice
      };
    });
  }
  return out;
}

function readBody(req) {
  let body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch { body = null; }
  }
  return body && typeof body === "object" ? body : {};
}

const bgQueue = { chain: Promise.resolve(), waiting: 0 };
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex");

  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "unknown";
  const now = Date.now();
  const recent = (failed.get(ip) || []).filter((t) => now - t < 15 * 60 * 1000);
  if (recent.length >= 10) return res.status(429).json({ error: "Too many attempts. Try again in 15 minutes." });

  // An invited team member chooses their password from the email link (no login yet).
  if (req.method === "POST" && readBody(req).action === "staff_invite_accept") {
    if (!dbConfigured()) return res.status(503).json({ error: "DATABASE_URL is not set" });
    const b = readBody(req);
    try {
      const st = await import("./_lib/staff.mjs"), S = await import("./_lib/security.mjs");
      const row = await st.acceptInvite(b.invite, b.password);
      const me1 = await st.staffById(row.id);
      const out = await S.startLogin(me1, { remember: b.remember === true, ip, agent: req.headers["user-agent"] });
      await S.activity(me1, "login", "Accepted the invite and chose a password", { ip });
      return res.status(200).json(out);
    } catch (e) { recent.push(now); failed.set(ip, recent); return res.status(400).json({ error: e.message }); }
  }
  // Second step of a two-step login: the ticket from the first step and a code (no password).
  if (req.method === "POST" && readBody(req).action === "login_2fa") {
    if (!dbConfigured()) return res.status(503).json({ error: "DATABASE_URL is not set" });
    const S = await import("./_lib/security.mjs");
    const b = readBody(req);
    try {
      const out = await S.finishLogin(b.ticket, b.code, { ip, agent: req.headers["user-agent"], staffById: (await import("./_lib/staff.mjs")).staffById });
      await S.activity(out.me, "login", "Logged in (2-step)", { ip });
      return res.status(200).json({ token: out.token });
    } catch (e) {
      recent.push(now); failed.set(ip, recent);
      await S.activity(null, "login_failed", "Wrong 2-step code", { ip });
      return res.status(e.status || 400).json({ error: e.message });
    }
  }
  const me = await whoIs(req);
  if (!me) {
    if (dbConfigured()) await (await import("./_lib/security.mjs")).activity(null, "login_failed", "Wrong password or expired login", { ip }).catch(() => {});
    recent.push(now);
    failed.set(ip, recent);
    const configured = (process.env.ADMIN_PASSWORD || "").length >= 12;
    const given = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
    return res.status(401).json({ error: !configured ? "ADMIN_PASSWORD is not set (min 12 characters)"
      : given.startsWith("su.") ? "Wrong username or password. A temporary password stops working after 3 days: ask the owner for a new one."
      : given.startsWith("s2.") ? "You were logged out. Log in again." : "Wrong password" });
  }
  if (!dbConfigured()) return res.status(503).json({ error: "DATABASE_URL is not set" });

  const query = req.query || Object.fromEntries(new URL(req.url, "http://x").searchParams);
  // 🔐 Login security: password → (second step if on) → a server-side session. With two steps on, the password alone
  // only opens the login; staff can be required to set up two steps before doing anything else.
  {
    const S = await import("./_lib/security.mjs");
    const b0 = req.method === "POST" ? readBody(req) : {};
    const who = S.whoKey(me);
    if (req.method === "POST" && b0.action === "login") {
      if (me.viaSession) return res.status(200).json({ token: String(req.headers.authorization || "").replace(/^Bearer\s+/i, "") });
      const out = await S.startLogin(me, { remember: b0.remember === true, ip, agent: req.headers["user-agent"] });
      if (out.token) await S.activity(me, "login", "Logged in", { ip });
      return res.status(200).json(out);
    }
    const tf = await S.twofaStatus(who).catch(() => ({ on: false }));
    if (me.passwordOnly && tf.on) return res.status(401).json({ error: "Two-step login is on: log in again.", relogin: true });
    const sec = await S.secSettings();
    const mustSetUp = me.role === "staff" && sec.require_2fa_staff && !tf.on;
    me.needs2fa = mustSetUp;
    if (mustSetUp && req.method !== "GET" && !/^(twofa_|sessions_|session_end|logout_all|my_password|session$)/.test(String(b0.action || ""))) return res.status(403).json({ error: "Set up two-step login first (My access → Two-step login).", need_2fa_setup: true });
    if (req.method === "POST" && /^(twofa_|sessions_list|session_end|logout_all|sec_|activity_)/.test(String(b0.action || ""))) {
      const isOwner = me.role === "owner";
      try {
        switch (b0.action) {
          case "twofa_status": return res.status(200).json({ ...tf, required: mustSetUp || (me.role === "staff" && sec.require_2fa_staff) });
          case "twofa_totp_start": return res.status(200).json(await S.startTotp(who, me.role === "owner" ? "owner" : me.username || me.name));
          case "twofa_totp_confirm": { const out = await S.confirmTotp(who, b0.code); await S.activity(me, "security", "Switched on two-step login (authenticator app)", { ip }); return res.status(200).json(out); }
          case "twofa_email_start": return res.status(200).json(await S.startEmail2fa(who, b0.email));
          case "twofa_email_confirm": { const out = await S.confirmEmail2fa(who, b0.code); await S.activity(me, "security", "Switched on two-step login (email codes)", { ip }); return res.status(200).json(out); }
          case "twofa_disable": await S.disable2fa(who, b0.code); await S.activity(me, "security", "Switched off two-step login", { ip }); return res.status(200).json({ ok: true });
          case "twofa_reset_staff": if (!isOwner) return res.status(403).json({ error: NOT_ALLOWED }); await S.resetStaff2fa(b0.staff_id); await S.activity(me, "security", `Reset two-step login for staff #${Number(b0.staff_id)}`, { ip }); return res.status(200).json({ ok: true });
          case "sessions_list": return res.status(200).json({ sessions: await S.listSessions(isOwner && b0.all ? null : who), current: me.sessionId || null });
          case "session_end": await S.endSession(b0.id, isOwner ? null : who); await S.activity(me, "logout", `Ended a session (#${Number(b0.id)})`, { ip }); return res.status(200).json({ ok: true });
          case "logout_all": await S.logoutEverywhere(who, { everyone: isOwner && b0.everyone === true }); await S.activity(me, "logout", isOwner && b0.everyone ? "Logged everyone out everywhere" : "Logged out everywhere", { ip }); return res.status(200).json({ ok: true });
          case "sec_get": if (!isOwner) return res.status(403).json({ error: NOT_ALLOWED }); return res.status(200).json({ settings: sec });
          case "sec_save": if (!isOwner) return res.status(403).json({ error: NOT_ALLOWED }); { const out = await S.saveSecSettings(b0.settings || {}); await S.activity(me, "settings", `Login security: log out after ${out.idle_minutes} min idle; staff must use 2-step: ${out.require_2fa_staff ? "yes" : "no"}`, { ip }); return res.status(200).json({ settings: out }); }
          case "activity_list": if (!isOwner) return res.status(403).json({ error: NOT_ALLOWED }); return res.status(200).json({ rows: await S.activityList(b0), kinds: S.ACTIVITY_KINDS });
          case "activity_csv": {
            if (!isOwner) return res.status(403).json({ error: NOT_ALLOWED });
            const { toCsv } = await import("./_lib/accounts.mjs");
            const rows = (await S.activityList({ ...b0, limit: 5000 })).map((r) => ({ ...r, at: new Date(r.at).toISOString(), order: r.request_id ? "SGL-" + String(r.request_id).padStart(4, "0") : "" }));
            return res.status(200).json({ csv: toCsv(rows, [["at", "Time (UTC)"], ["name", "Who"], ["kind", "Kind"], ["what", "What"], ["order", "Order"], ["ip", "IP (masked)"]]), name: "sirraddo-activity.csv" });
          }
          default: return res.status(400).json({ error: "Unknown action" });
        }
      } catch (e) { return res.status(e.status || 400).json({ error: e.message }); }
    }
    // Staff limited to their own orders: every request that names an order must be one assigned to them.
    if (me.role === "staff" && me.assignedOnly) {
      const ID_ACTIONS = /^(draft_reply|desk_move|design|cv_get|cv_save|cv_draft|wa_kit|wa_kit_get|wa_kit_save|wa_kit_link|wa_kit_suggest|wa_kit_history|wa_kit_restore|wa_pic_ai|wa_pic_set|design_checked_list|design_checked_save|design_checked_remove|sp_list|sp_ai|sp_upload|sp_remove|sp_keep|onepage_brief|review_work|procheck|procheck_get|procheck_dismiss|procheck_fix|brief_link|manage_link|doc_link|send_doc|paystack_link|paystack_sync|host_\w+|site_stats|report_toggle|report_send|change_ai_\w+|changes|assistant|bulk_done|print_sheet|scope_status|dl_resend|fu_remind|editor_get|editor_save|chat_edit\w*)$/;
      const rid = req.method === "PATCH" ? Number(b0.id) : req.method === "GET" ? Number(query.id) : ID_ACTIONS.test(String(b0.action || "")) ? Number(b0.id) : 0;
      if (rid && !(await (await import("./_lib/team.mjs")).allowedOn(me, rid))) return res.status(403).json({ error: "This order isn't assigned to you." });
    }
    if (req.method === "POST" && /^(assign|team_report|my_team_report|staff_invite)$/.test(String(b0.action || ""))) {
      if (me.mustChange) return res.status(403).json({ error: CHANGE_FIRST, must_change: true });
      const T = await import("./_lib/team.mjs");
      try {
        if (b0.action === "assign") {
          if (!(me.role === "owner" || can(me, "money"))) return res.status(403).json({ error: NOT_ALLOWED });
          const row = await T.assign(b0.id, b0.staff_id || null, b0.commission, me.name || "Owner");
          await S.activity(me, "order", `Assigned SGL-${String(row.id).padStart(4, "0")} to ${b0.staff_id ? "staff #" + Number(b0.staff_id) : "nobody"}`, { requestId: row.id, ip });
          return res.status(200).json({ row });
        }
        if (b0.action === "my_team_report") return res.status(200).json(await T.teamReport(b0.month, me.role === "staff" ? me.id : null));
        if (me.role !== "owner") return res.status(403).json({ error: NOT_ALLOWED });
        if (b0.action === "team_report") return res.status(200).json(await T.teamReport(b0.month));
        if (b0.action === "staff_invite") {
          const st = await import("./_lib/staff.mjs");
          const out = await st.newInvite(b0.staff_id);
          const sent = await sendInvite(out.staff, out.invite_token);
          return res.status(200).json({ ...out, invite_token: undefined, link: sent.link, emailed: sent.emailed });
        }
      } catch (e) { return res.status(e.status || 400).json({ error: e.message }); }
    }
    // 🖼 Inspiration library (owner only): private references, style notes, looks made from notes, the rights record.
    if (req.method === "POST" && /^insp_(list|add|update|delete|analyse|make_look|image|settings_save|stale|rights|dupes|dedupe)$/.test(String(b0.action || ""))) {
      if (me.role !== "owner") return res.status(403).json({ error: NOT_ALLOWED });
      if (me.mustChange) return res.status(403).json({ error: CHANGE_FIRST, must_change: true });
      const I = await import("./_lib/engine/inspiration.mjs");
      try {
        const a = b0.action;
        if (a === "insp_image") return res.status(200).json({ image: await I.inspirationImage(b0.id, Boolean(b0.large)) });
        if (a === "insp_rights") return res.status(200).json({ rights: (await import("./_lib/engine/rights.mjs")).rightsRecord() });
        if (a === "insp_stale") return res.status(200).json({ items: await I.staleInbox() });
        let extra = {};
        if (a === "insp_add") extra.item = await I.addInspiration({ ...b0, image: b0.image || null, source: String(b0.source || "upload"), by: me.name || "Owner" });
        if (a === "insp_update") extra.item = await I.updateInspiration(b0.id, b0);
        if (a === "insp_delete") await I.deleteInspiration(b0.id);
        if (a === "insp_dedupe") extra.removed = (await I.removeDuplicates()).removed;
        if (a === "insp_analyse") extra = await I.analyseInspiration(b0.id, FUNCTION_BUDGET_MS() - 3000);
        if (a === "insp_make_look") extra = await I.makeLook(b0.id, { confirmLicence: Boolean(b0.confirm) });
        if (a === "insp_settings_save") await I.saveInspSettings(b0.settings || {});
        if (a !== "insp_list") await (await import("./_lib/security.mjs")).activity(me, "settings", "Inspiration library: " + a.slice(5).replace("_", " "), { ip }).catch(() => {});
        extra.dupes = (await I.findDuplicates().catch(() => ({ extra: [] }))).extra.length;
        return res.status(200).json({ ...extra, items: await I.listInspirations({ status: String(b0.status || "") }), settings: await I.inspSettings(), usage: await I.aiUsage(), categories: I.CATEGORIES, licences: I.LICENCES });
      } catch (e) { return res.status(e.status || 400).json({ error: e.message }); }
    }
    // 🩺 Server health, clean-up (you approve) and the 🧪 30-brief engine test (owner).
    if (req.method === "POST" && /^(server_health|health_settings_save|cleanup_list|cleanup_delete|old_videos|old_videos_delete|engine_test_run|engine_test_list|engine_test_get|r2_start|r2_free)$/.test(String(b0.action || ""))) {
      if (me.role !== "owner") return res.status(403).json({ error: NOT_ALLOWED });
      try {
        const a = b0.action;
        if (a.startsWith("engine_test")) {
          const T = await import("./_lib/engine/testset.mjs");
          if (a === "engine_test_run") return res.status(200).json({ started: await T.startRun(me.name || "Owner"), runs: await T.listRuns() });
          if (a === "engine_test_get") return res.status(200).json({ designs: await T.runDesigns(b0.id) });
          return res.status(200).json({ runs: await T.listRuns(), briefs: T.BRIEFS.length });
        }
        if (a === "r2_start" || a === "r2_free") {
          const M = await import("./_lib/r2move.mjs");
          const sec = await import("./_lib/security.mjs");
          if (a === "r2_start") { const st = await M.startMove(me.name || "Owner"); await sec.activity(me, "settings", "Started moving files to Cloudflare R2", { ip }).catch(() => {}); return res.status(200).json({ r2: st }); }
          const out = await M.freeDisk(); await sec.activity(me, "settings", `Freed the disk after the R2 move (${out.deleted} files)`, { ip }).catch(() => {});
          return res.status(200).json({ freed: out, r2: await M.moveStatus() });
        }
        const HL = await import("./_lib/health.mjs");
        if (a === "health_settings_save") await HL.saveHealthSettings(b0.settings || {});
        if (a === "cleanup_list") return res.status(200).json(await HL.cleanupCandidates());
        if (a === "old_videos") return res.status(200).json(await HL.oldVideos());
        if (a === "old_videos_delete") { const out = await HL.deleteOldVideos(b0.items, me.name || "admin"); return res.status(200).json({ ...out, list: await HL.oldVideos() }); }
        if (a === "cleanup_delete") {
          const out = await HL.cleanupDelete(b0.keys);
          await (await import("./_lib/security.mjs")).activity(me, "settings", `Clean-up: deleted ${out.deleted} old editor picture(s)`, { ip }).catch(() => {});
          return res.status(200).json({ ...out, list: await HL.cleanupCandidates() });
        }
        return res.status(200).json(await HL.serverHealth());
      } catch (e) { return res.status(e.status || 400).json({ error: e.message }); }
    }
    // 🧩 Design engine settings (owner): looks (Draft / Approved / Retired), pool sizes and the variety report.
    if (req.method === "POST" && /^engine_(looks|look_save|look_status|settings_save|report|monthly)$/.test(String(b0.action || ""))) {
      if (me.role !== "owner") return res.status(403).json({ error: NOT_ALLOWED });
      const LK = await import("./_lib/engine/looks.mjs"), EN = await import("./_lib/engine/index.mjs"), { LAYOUT_FONTS } = await import("./_lib/layout-ai.mjs");
      try {
        if (b0.action === "engine_look_save") await LK.saveLook(b0.look || {});
        if (b0.action === "engine_look_status") await LK.setLookStatus(String(b0.key || ""), String(b0.status || ""));
        if (b0.action === "engine_settings_save") await LK.saveEngineSettings(b0.settings || {});
        if (b0.action === "engine_monthly") { const FB = await import("./_lib/engine/feedback.mjs"); return res.status(200).json({ report: await FB.monthlyReport(String(b0.month || "")), ranking: await FB.lookRanking(90), reasons: FB.REASONS }); }
        if (b0.action !== "engine_looks" && b0.action !== "engine_report" && b0.action !== "engine_monthly") await (await import("./_lib/security.mjs")).activity(me, "settings", "Changed the design engine (" + b0.action.slice(7) + ")", { ip }).catch(() => {});
        return res.status(200).json({ looks: await LK.getLooks(), settings: await LK.engineSettings(), report: await EN.varietyReport(), fonts: Object.keys(LAYOUT_FONTS), patterns: LK.PATTERNS, shapes: LK.SHAPES, photoStyles: LK.PHOTO_STYLES });
      } catch (e) { return res.status(e.status || 400).json({ error: e.message }); }
    }
    // 🎨 Design samples page (owner): pack order, hidden packs/sets, season dates, turnaround, photos per set.
    if (req.method === "POST" && /^samples_(get|save|photo|ai|store_photo|store_ai|store_remove)$/.test(String(b0.action || ""))) {
      if (me.role !== "owner") return res.status(403).json({ error: NOT_ALLOWED });
      const SM = await import("./_lib/samples.mjs"), SC = await import("./_lib/samples-config.mjs");
      const DM = await import("./_lib/demos.mjs");
      const view = async () => ({ store: await (async () => { const st = await SM.storePhotos(); return DM.storeProducts().map((x) => ({ ...x, url: st[x.i] || "" })); })(), settings: await SM.samplesSettings(), packs: SC.PACKS, sets: SC.SETS.map(({ id, title, business, photos, prompts }) => ({ id, title, business, builtin: photos || [], prompts: prompts || [] })), windows: SM.windows(await SM.samplesSettings()),
        services: ["flyer", "social", "card", "logo", "invite", "xmas", "ramadan", "sallah", "easter", "independence"].map((k) => { const x = (QUICK_SERVICES || []).find((q) => q.key === k); return x ? { key: k, name: x.interest, days: x.days } : null; }).filter(Boolean) });
      try {
        if (b0.action === "samples_save") await SM.saveSamplesSettings(b0.settings || {});
        // Demo online store: one photo per product (upload, AI, or remove).
        if (/^samples_store_/.test(b0.action)) {
          const prod = DM.storeProducts()[Number(b0.idx)]; if (!prod || !/^\d$/.test(String(b0.idx))) return res.status(400).json({ error: "Unknown product" });
          const store = { ...(await SM.storePhotos()) };
          if (b0.action === "samples_store_remove") delete store[prod.i];
          else if (b0.action === "samples_store_photo") {
            const m = /^data:image\/(webp|jpeg|png);base64,([A-Za-z0-9+/=]+)$/.exec(String(b0.data || ""));
            if (!m) return res.status(400).json({ error: "Send a JPG, PNG or WebP picture." });
            const buf = Buffer.from(m[2], "base64"); if (buf.length > 3 * 1024 * 1024) return res.status(400).json({ error: "3 MB at most (it's made smaller on your phone first)." });
            const { putFile } = await import("./_lib/platform.mjs");
            store[prod.i] = (await putFile(`samples/store/p${prod.i + 1}.${m[1] === "jpeg" ? "jpg" : m[1]}`, buf, { contentType: `image/${m[1]}` })).url;
          } else {
            const IG = await import("./_lib/imagegen.mjs");
            const out = await IG.generatePictures({ description: String(b0.prompt || prod.prompt).slice(0, 600) + ". Only this one product, nothing else for sale. No people, no text, no logos, no brand names.", count: 1, aspect: "1:1", by: me.name || "Owner" });
            if (!out.pictures?.[0]?.url) return res.status(400).json({ error: "The AI didn't make a picture. Please try again." });
            store[prod.i] = out.pictures[0].url;
          }
          await SM.saveSamplesSettings({ store });
        }
        if (b0.action === "samples_photo" || b0.action === "samples_ai") {
          const set = SC.SETS.find((x) => x.id === b0.set); if (!set) return res.status(400).json({ error: "Unknown set" });
          const cur = await SM.samplesSettings(); const list = [...(cur.photos[set.id] || [])];
          if (list.length >= 8) return res.status(400).json({ error: "8 photos per set at most. Remove one first." });
          let urls = [];
          if (b0.action === "samples_photo") {
            const m = /^data:image\/(webp|jpeg|png);base64,([A-Za-z0-9+/=]+)$/.exec(String(b0.data || ""));
            if (!m) return res.status(400).json({ error: "Send a JPG, PNG or WebP picture." });
            const buf = Buffer.from(m[2], "base64"); if (buf.length > 3 * 1024 * 1024) return res.status(400).json({ error: "3 MB at most (it's made smaller on your phone first)." });
            const { putFile } = await import("./_lib/platform.mjs");
            urls = [(await putFile(`samples/${set.id}/photo.${m[1] === "jpeg" ? "jpg" : m[1]}`, buf, { contentType: `image/${m[1]}` })).url];
          } else {
            const IG = await import("./_lib/imagegen.mjs");
            const prompt = String(b0.prompt || set.prompts?.[0] || "").slice(0, 600);
            const out = await IG.generatePictures({ description: prompt + ". A natural photo on its own (it goes behind the words of a design later). Hands free: the person holds nothing unless described above. No text, no logos, no brand names.", count: 1, aspect: "4:5", by: me.name || "Owner" });
            urls = out.pictures.map((x) => x.url);
          }
          await SM.saveSamplesSettings({ photos: { ...cur.photos, [set.id]: [...list, ...urls] } });
        }
        return res.status(200).json(await view());
      } catch (e) { return res.status(e.status || 400).json({ error: e.message }); }
    }
    // 🎬 Animation: an order's settings (build); the style library and export limits (owner).
    if (req.method === "POST" && /^anim_(get|save|lib|lib_save|limits_save|presets_save)$/.test(String(b0.action || ""))) {
      if (me.mustChange) return res.status(403).json({ error: CHANGE_FIRST, must_change: true });
      const AN = await import("./_lib/animation.mjs");
      try {
        if (b0.action === "anim_lib") return res.status(200).json({ ...(await AN.library()), limits: await AN.limits(), presets: await AN.presets() });
        if (b0.action === "anim_presets_save") { if (me.role !== "owner") return res.status(403).json({ error: NOT_ALLOWED }); return res.status(200).json({ presets: await AN.savePresets(b0.presets || []) }); }
        if (b0.action === "anim_lib_save" || b0.action === "anim_limits_save") {
          if (me.role !== "owner") return res.status(403).json({ error: NOT_ALLOWED });
          if (b0.action === "anim_lib_save") await AN.saveLibrary(b0.library || {}); else await AN.saveLimits(b0.limits || {});
          return res.status(200).json({ ...(await AN.library()), limits: await AN.limits() });
        }
        if (!(me.role === "owner" || can(me, "build"))) return res.status(403).json({ error: NOT_ALLOWED });
        if (me.role === "staff" && me.assignedOnly && !(await (await import("./_lib/team.mjs")).allowedOn(me, Number(b0.id)))) return res.status(403).json({ error: "This order isn't assigned to you." });
        if (b0.action === "anim_save") return res.status(200).json({ anim: await AN.saveOrderAnim(b0.id, b0.anim || {}, me.name || "admin") });
        const r1 = await getRequest(Number(b0.id)); if (!r1) return res.status(404).json({ error: "Not found" });
        return res.status(200).json({ anim: r1.desk?.anim || null });
      } catch (e) { return res.status(e.status || 400).json({ error: e.message }); }
    }
    // 🎬 Video export queue: send a recording, see progress, retry, music (build); queue info for everyone with build.
    if (req.method === "POST" && /^video_(job|status|retry|music|sound|queue)$/.test(String(b0.action || ""))) {
      if (me.mustChange) return res.status(403).json({ error: CHANGE_FIRST, must_change: true });
      if (!(me.role === "owner" || can(me, "build"))) return res.status(403).json({ error: NOT_ALLOWED });
      const V = await import("./_lib/videojobs.mjs");
      try {
        if (b0.action === "video_queue") return res.status(200).json(await V.queueInfo());
        if (b0.action === "video_status" && b0.job) { const j = await V.jobView(b0.job); return j ? res.status(200).json({ job: j }) : res.status(404).json({ error: "Not found" }); }
        if (me.role === "staff" && me.assignedOnly && !(await (await import("./_lib/team.mjs")).allowedOn(me, Number(b0.id)))) return res.status(403).json({ error: "This order isn't assigned to you." });
        if (b0.action === "video_job") return res.status(200).json({ job: await V.enqueue(b0.id, { data: b0.data, name: b0.name, anim: b0.anim || {}, gif: b0.gif, still: b0.still, preview: b0.preview === true }, me.name || "admin") });
        if (b0.action === "video_retry") return res.status(200).json({ job: await V.retry(b0.job) });
        if (b0.action === "video_sound") return res.status(200).json({ sound: await V.setSound(b0.id, b0.pack, me.name || "admin", b0.beat) });
        if (b0.action === "video_music") return res.status(200).json({ music: await V.setMusic(b0.id, { name: b0.name, data: b0.data, rights: b0.rights === true }, me.name || "admin") });
        return res.status(200).json({ jobs: await V.jobsFor(b0.id), queue: await V.queueInfo() });
      } catch (e) { return res.status(e.status || 400).json({ error: e.message }); }
    }
    // 🖼 Picture matching on design orders: view, choose, re-label, re-run (build); limits (owner).
    if (req.method === "POST" && /^pic_(view|choose|label|rerun|settings|settings_save)$/.test(String(b0.action || ""))) {
      if (me.mustChange) return res.status(403).json({ error: CHANGE_FIRST, must_change: true });
      const P = await import("./_lib/pictures.mjs");
      try {
        if (b0.action === "pic_settings") return res.status(200).json({ settings: await P.picSettings(), usage: await P.usage() });
        if (b0.action === "pic_settings_save") { if (me.role !== "owner") return res.status(403).json({ error: NOT_ALLOWED }); return res.status(200).json({ settings: await P.savePicSettings(b0.settings || {}), usage: await P.usage() }); }
        if (!(me.role === "owner" || can(me, "build"))) return res.status(403).json({ error: NOT_ALLOWED });
        if (me.role === "staff" && me.assignedOnly && !(await (await import("./_lib/team.mjs")).allowedOn(me, Number(b0.id)))) return res.status(403).json({ error: "This order isn't assigned to you." });
        if (b0.action === "pic_rerun") await P.runMatching(Number(b0.id));
        if (b0.action === "pic_choose") await P.choosePicture(b0.id, b0.i, String(b0.url || ""), { remember: Boolean(b0.remember), by: me.name || "admin" });
        if (b0.action === "pic_label") { const r1 = await getRequest(Number(b0.id)); if (!r1 || !P.orderPictures(r1).some((x) => x.url === b0.url)) return res.status(400).json({ error: "That picture isn't on this order." }); await P.setLabel(b0.url, b0.label, r1.id); await P.runMatching(r1.id, { label: false }); }
        if (b0.action === "pic_view" && !(await getRequest(Number(b0.id)))?.desk?.pictures && P.orderPictures(await getRequest(Number(b0.id))).length) await P.runMatching(Number(b0.id), { label: false });
        return res.status(200).json({ ...(await P.pictureView(b0.id)), labels: P.LABELS });
      } catch (e) { return res.status(e.status || 400).json({ error: e.message }); }
    }
    // 🆕 New product requests from clients (customers permission): set the fee + payment link, add to website, decline.
    if (req.method === "POST" && /^preq_(list|quote|add|decline|fee)$/.test(String(b0.action || ""))) {
      if (me.mustChange) return res.status(403).json({ error: CHANGE_FIRST, must_change: true });
      if (!(me.role === "owner" || (can(me, "customers") && !me.assignedOnly))) return res.status(403).json({ error: NOT_ALLOWED });
      const P = await import("./_lib/productreq.mjs");
      try {
        let out;
        if (b0.action === "preq_quote") out = await P.quoteProductRequest(b0.id, b0.fee, b0.note);
        else if (b0.action === "preq_add") out = await P.addProductToSite(b0.id, b0.edits || {});
        else if (b0.action === "preq_decline") out = await P.declineProductRequest(b0.id, b0.note);
        else if (b0.action === "preq_fee") { if (me.role !== "owner") return res.status(403).json({ error: NOT_ALLOWED }); out = await P.saveDefaultFee(b0.fee); }
        else out = await P.adminProductRequests({ status: b0.status });
        if (b0.action !== "preq_list") await (await import("./_lib/security.mjs")).activity(me, "customers", b0.action === "preq_fee" ? `Standard product fee set to ${b0.fee === "" ? "none" : "₦" + b0.fee}` : `New product request #${Number(b0.id)}: ${b0.action.slice(5)}`, { ip }).catch(() => {});
        if (b0.action !== "preq_list" && b0.status && b0.status !== "open") out = { ...out, ...(await P.adminProductRequests({ status: b0.status })) };
        return res.status(200).json(out);
      } catch (e) { return res.status(e.status || 400).json({ error: e.message }); }
    }
    // 🎫 Support tickets (customers permission) and the FAQ (owner).
    if (req.method === "POST" && /^(tk_(list|reply|status)|faq_(get|save|reset|add))$/.test(String(b0.action || ""))) {
      if (me.mustChange) return res.status(403).json({ error: CHANGE_FIRST, must_change: true });
      const S = await import("./_lib/support.mjs");
      try {
        if (/^faq_/.test(b0.action)) {
          if (b0.action !== "faq_get" && me.role !== "owner") return res.status(403).json({ error: NOT_ALLOWED });
          if (b0.action === "faq_save") { const out = await S.saveFaq(b0.list); await (await import("./_lib/security.mjs")).activity(me, "settings", "Changed the FAQ", { ip }).catch(() => {}); return res.status(200).json(out); }
          if (b0.action === "faq_reset") return res.status(200).json(await S.resetFaq());
          if (b0.action === "faq_add") {
            const out = await S.addFaq(b0);
            if (b0.question_id) await q(`UPDATE unanswered_questions SET resolved = true WHERE id = $1`, [Number(b0.question_id)]).catch(() => {});
            await (await import("./_lib/security.mjs")).activity(me, "settings", "Added a question to the FAQ", { ip }).catch(() => {});
            return res.status(200).json(out);
          }
          return res.status(200).json(await S.getFaq());
        }
        if (!(me.role === "owner" || (can(me, "customers") && !me.assignedOnly))) return res.status(403).json({ error: NOT_ALLOWED });
        if (b0.action === "tk_reply") { const out = await S.staffReply(b0.id, b0.text, me.role === "owner" ? "SIRRADDO" : (me.name || "SIRRADDO"), { close: Boolean(b0.close) }); return res.status(200).json({ ...out, ...(await S.adminTickets({ status: b0.status })) }); }
        if (b0.action === "tk_status") { await S.setTicketStatus(b0.id, b0.to, me.name || "Owner"); return res.status(200).json(await S.adminTickets({ status: b0.status })); }
        return res.status(200).json(await S.adminTickets({ status: b0.status, requestId: b0.request_id }));
      } catch (e) { return res.status(e.status || 400).json({ error: e.message }); }
    }
    // 🟢 Uptime: every live website checked every 5 minutes (view: build permission; pause / check now: owner).
    if (req.method === "POST" && /^uptime_(list|pause|now)$/.test(String(b0.action || ""))) {
      if (!(me.role === "owner" || (can(me, "build") && !me.assignedOnly))) return res.status(403).json({ error: NOT_ALLOWED });
      const U = await import("./_lib/uptime.mjs");
      try {
        if (b0.action !== "uptime_list" && me.role !== "owner") return res.status(403).json({ error: NOT_ALLOWED });
        if (b0.action === "uptime_pause") await U.setPaused(b0.site, b0.paused);
        if (b0.action === "uptime_now") await U.runUptime();
        return res.status(200).json({ sites: await U.overview() });
      } catch (e) { return res.status(e.status || 400).json({ error: e.message }); }
    }
    // Activity log: price changes, refunds, deletions, permission and settings changes (after they succeed).
    const act = activityFor(req.method, b0, query);
    if (act) {
      const send0 = res.json.bind(res);
      res.json = (o) => { if ((res.statusCode || 200) < 400) S.activity(me, act.kind, act.what, { requestId: act.id, ip }).catch(() => {}); return send0(o); };
    }
  }
  // A temporary password must be changed before anything else.
  if (me.role === "staff" && (me.mustChange || req.method === "POST")) {
    const body0 = req.method === "POST" ? readBody(req) : {};
    if (req.method === "POST" && body0.action === "my_password") {
      const st = await import("./_lib/staff.mjs");
      try {
        const row = await st.setOwnPassword(me.id, body0.current, body0.password);
        await logStaff(me, "Changed their password");
        return res.status(200).json({ ok: true, token: st.staffSessionToken(row, body0.remember ? SESSION_DAYS : 1) });
      } catch (e) { return res.status(400).json({ error: e.message }); }
    }
    if (me.mustChange) {
      if (req.method === "GET" && query.view === "all") return res.status(200).json({ me: { role: "staff", name: me.name, username: me.username, perms: me.perms, must_change: true }, requests: [], unanswered: [], settings: {}, setup: [], statuses: [], stages: [] });
      if (!(req.method === "POST" && body0.action === "session")) return res.status(403).json({ error: CHANGE_FIRST, must_change: true });
    }
  }
  // Every customer row sent back carries its handover checklist (what's left before the job is finished).
  const checkSettings = req.method === "GET" ? {} : await getSettings().catch(() => ({}));
  const sendJson = res.json.bind(res);
  const hideMoney = me.role === "staff" && !can(me, "money");
  const strip = (r) => (hideMoney && r && typeof r === "object" && "payments" in r ? { ...r, payments: [], quote_amount: null, renewal_amount: null, services: [] } : r);
  res.json = (o) => {
    if (o && typeof o === "object" && !Array.isArray(o) && o.id && "payments" in o && "hosting" in o) o = { ...o, handover_check: handoverChecklist(o, checkSettings) };
    if (hideMoney && o && typeof o === "object") { o = strip(o); if (o.row) o = { ...o, row: strip(o.row) }; }
    return sendJson(o);
  };
  try {
    if (req.method === "GET") {
      if (query.view === "chats") return res.status(200).json({ chats: me.role === "staff" && me.assignedOnly ? [] : await listChats() }); // own-orders-only staff don't see website chats
      if ((query.view === "backup" && !can(me, "owner")) || ((query.view === "export" || query.view === "draft") && !can(me, "build"))) return res.status(403).json({ error: NOT_ALLOWED });
      if (query.view === "backup") {
        const b = await buildBackup();
        res.setHeader("Content-Type", "application/gzip");
        res.setHeader("Content-Disposition", `attachment; filename="${b.filename}"`);
        return res.status(200).send(b.gz);
      }
      if (query.view === "export") {
        await ensureStoreToken(Number(query.id));
        await ensureStatsKey(Number(query.id));
        const row = await getPreviewById(Number(query.id));
        if (!row) return res.status(404).json({ error: "Not found" });
        if (!row.draft_md) throw new Bad("Write the website text first");
        const site = buildSiteModel(row);
        const { pages, images } = exportFiles(site);
        const files = pages.map((p) => ({ name: p.name, data: p.html }));
        for (const im of images) {
          try {
            const r = await fetch(im.url);
            if (r.ok) files.push({ name: im.path, data: Buffer.from(await r.arrayBuffer()) });
          } catch (e) { console.error("export image failed", im.url, e); }
        }
        files.push({ name: "README.txt", data: `Website for ${site.name}, made by SIRRADDO GLOBAL LIMITED.\nUpload everything in this folder (keep the images folder) to the website host, e.g. Cloudflare Pages > Upload assets.\nindex.html is the home page.\n` });
        res.setHeader("Content-Type", "application/zip");
        res.setHeader("Content-Disposition", `attachment; filename="${slugify(site.name)}-website.zip"`);
        return res.status(200).send(zip(files));
      }
      if (query.view === "draft") {
        const row = await getBriefById(Number(query.id));
        if (!row) return res.status(404).json({ error: "Not found" });
        return res.status(200).json({ draft_md: row.draft_md, draft_at: row.draft_at, draft_error: row.draft_error });
      }
      const [allRequests, unanswered, settings, setup, totals] = await Promise.all([listRequests(), listUnanswered(), getSettings(), setupStatus(), dashboardTotals().catch(() => null)]);
      // Designers and assistants set to "only their own orders" see only the orders assigned to them.
      const requests = me.role === "staff" && me.assignedOnly ? allRequests.filter((r) => r.assigned_to === me.id) : allRequests;
      if (me.role === "staff" && me.assignedOnly) unanswered.length = 0; // nor website questions
      for (const r of requests) r.handover_check = handoverChecklist(r, settings);
      { const C = await import("./_lib/desk-care.mjs");
        for (const r of requests) if (isQuick(r.interest)) {
          if (!r.doc_token) { const t = await ensureDocToken(r.id).catch(() => null); if (t) r.doc_token = t.doc_token; } // every order has its status link (orders added by hand too)
          if (r.job_stage !== "done") r.missing = C.missingItems(r);
        } }
      for (const r of requests) if (r.status === "won") r.review_link = await clientReviewUrl(r.id);
      const email_usage = await emailUsage(14).catch(() => null);
      const meOut = { role: me.role, name: me.name, username: me.username, perms: me.perms, needs2fa: Boolean(me.needs2fa), assigned_only: Boolean(me.assignedOnly), id: me.role === "staff" ? me.id : null };
      // Who orders can be assigned to (owner and Money staff).
      const team = me.role === "owner" || can(me, "money") ? await q(`SELECT id, name, role, commission_default FROM staff WHERE active ORDER BY name`).catch(() => []) : [];
      const QUICK_LIVE = await import("./_lib/catalog.mjs").then(async (C) => { const cat = await C.getCatalog(); return QUICK_SERVICES.map((q0) => ({ ...q0, price: C.priceOf(q0, cat), extras: C.addonsFor(q0.key, cat).map((a) => a.id) })); }).catch(() => QUICK_SERVICES);
      const EXTRAS_LIVE = await import("./_lib/catalog.mjs").then(async (C) => Object.fromEntries((await C.getCatalog()).addons.map((a) => [a.id, { label: a.label, price: a.price, note: a.note }]))).catch(() => EXTRAS);
      if (me.role === "staff") {
        // Staff see customers and jobs, not the money totals, setup details or email usage unless they have Money.
        return res.status(200).json({ me: meOut, team, requests: can(me, "money") ? requests : requests.map((r) => ({ ...r, payments: [], quote_amount: null, renewal_amount: null, services: [] })),
          quick: QUICK_LIVE, quick_extras: EXTRAS_LIVE, extra_guides: EXTRA_GUIDES, quality_checks: QUALITY_CHECKS, job_stages: JOB_STAGES, unanswered, settings: Object.fromEntries(Object.entries(settings).filter(([k]) => !/^(pkg_|custom_|neon_plan|vercel_pro_at)/.test(k) && (can(me, "money") || !/^(bank_name|account_name|account_number)$/.test(k)))), setup: [], totals: can(me, "money") ? totals : null, email_usage: null, statuses: STATUSES, stages: STAGES,
          can_email_customers: customerEmailConfigured(), can_pay_online: paystackConfigured(), can_host: cloudflareConfigured() });
      }
      return res.status(200).json({ me: meOut, team, requests, quick: QUICK_LIVE, quick_extras: EXTRAS_LIVE, extra_guides: EXTRA_GUIDES, quality_checks: QUALITY_CHECKS, job_stages: JOB_STAGES, unanswered, settings, setup, totals, email_usage, statuses: STATUSES, stages: STAGES, can_email_customers: customerEmailConfigured(), can_pay_online: paystackConfigured(), can_host: cloudflareConfigured() });
    }

    if (req.method === "PATCH") {
      const body = readBody(req);
      const id = Number(body.id);
      if (!Number.isInteger(id)) throw new Bad("Missing id");
      const needs = fieldPerms(body);
      if (!needs.every((p) => can(me, p))) return res.status(403).json({ error: NOT_ALLOWED });
      // Refunds are the owner's decision: staff (even with Money) can't add or remove one.
      if (me.role === "staff" && Array.isArray(body.payments)) {
        const cur = await getRequest(id);
        const refunds = (list) => JSON.stringify((list || []).filter((p) => p?.refund || Number(p?.amount) < 0).map((p) => [p.date, Math.abs(Number(p.amount))]));
        if (refunds(body.payments) !== refunds(cur?.payments)) return res.status(403).json({ error: "Refunds are recorded by the owner. Message him." });
      }
      await logStaff(me, "Edited " + Object.keys(body).filter((k) => k !== "id").join(", "), id);
      const changed = cleanFields(body);
      // Print orders: printing, ready and delivered only once fully paid (no override); those stages are for print orders only.
      if (["printing", "ready", "done"].includes(changed.job_stage)) {
        const cur = await getRequest(id), desk = await import("./_lib/desk.mjs");
        if (cur && !desk.isPrint(cur) && changed.job_stage !== "done") return res.status(400).json({ error: "Printing and Ready are for print orders." });
        if (cur && desk.isPrint(cur) && !desk.paidInFull(cur)) return res.status(409).json({ error: "Not paid in full yet: printing needs full payment first.", unpaid: true });
      }
      // Quick orders aren't delivered before they are paid, unless you override on purpose (recorded with the reason).
      if (changed.job_stage === "done") {
        const cur = await getRequest(id);
        if (cur && isQuick(cur.interest) && cur.job_stage !== "done") {
          const desk = await import("./_lib/desk.mjs");
          const err = desk.deliveryCheck(cur, { override: Boolean(body.override_unpaid), reason: body.override_reason });
          if (err) return res.status(err.status).json({ error: err.message, unpaid: true });
          if (desk.unpaid(cur)) await desk.addHistory(id, { what: "override", by: me?.name || "Owner", text: "Delivered before payment: " + String(body.override_reason || "") });
        }
      }
      // Design and other quick-service orders have no website build, renewal or live site: drop those fields.
      { const cur = await getRequest(id); if (cur && isQuick(changed.interest ?? cur.interest)) for (const k of ["project_stage", "renewal_due", "renewal_amount", "live_on", "website_url"]) delete changed[k]; }
      let row = await updateRequest(id, changed);
      if (!row) return res.status(404).json({ error: "Not found" });
      row = await applyRules(row, changed); // automatic status, follow-up and renewal dates
      // Paid by transfer, recorded here: a paid download gets its private link now.
      // A refund gets its own credit note (numbered in sequence).
      if (changed.payments && (row.payments || []).some((p) => Number(p.amount) < 0)) await (await import("./_lib/accounts.mjs")).syncCreditNotes(id).catch((e) => console.error("credit note failed", e));
      if (changed.payments && row.desk?.package) row = (await (await import("./_lib/bulk.mjs")).afterPaid(id).catch((e) => { console.error("package jobs failed", e); return null; })) || row;
      if (changed.payments && row.desk?.print) row = (await (await import("./_lib/printing.mjs")).afterPaid(id).catch((e) => { console.error("print paid failed", e); return null; })) || row;
      if (changed.payments && row.desk?.download) row = (await (await import("./_lib/downloads.mjs")).afterPaid(id).catch((e) => { console.error("download link failed", e); return null; })) || row;
      // Quick services (flyers, cards, CVs…) sent their details with the order: no website project form.
      if (!isQuick(row.interest) && !row.brief_token && depositPaid(row)) {
        row = (await ensureBriefToken(id)) || row;
        await emailBriefLink(row); // emails the project form when customer emailing is set up
      }
      // Renewal marked paid by hand: switch a paused website back on now.
      if (changed.renewal_due && row.hosting?.pausedAt && (row.hosting.pauseReason || "renewal") === "renewal" && changed.renewal_due > todayLagos() && cloudflareConfigured()) {
        row = await restore(id).catch((e) => { console.error("restore failed", e); return row; });
      }
      // Balance marked paid by hand: connect their domain, or bring back a site paused for the balance.
      if ((changed.payments || changed.quote_amount !== undefined) && row.hosting?.project) {
        row = (await afterProjectPayment(id).catch((e) => { console.error("after payment hosting failed", e); return null; })) || row;
      }
      return res.status(200).json(row);
    }

    if (req.method === "DELETE" && me.role !== "owner") return res.status(403).json({ error: NOT_ALLOWED });
    if (req.method === "DELETE") {
      const id = Number(query.id);
      if (!Number.isInteger(id)) throw new Bad("Missing id");
      // Orders with payments keep their money records (tax law): personal details are erased, invoices and receipts stay.
      const had = await getRequest(id);
      if (had && (had.payments || []).length) {
        const D = await import("./_lib/dataprotect.mjs");
        await D.eraseRecords([id], me?.name || "Owner", "deleted in admin");
        await logStaff(me, "Erased personal details (money records kept)", id);
        return res.status(200).json({ ok: true, kept_for_tax: true });
      }
      if (!(await deleteRequest(id))) return res.status(404).json({ error: "Not found" });
      // Their logo, photos and screenshots go too (privacy policy: deleted with the project).
      await Promise.all([deleteFiles(`briefs/${id}/`), deleteFiles(`design-refs/${id}/`), deleteFiles(`changes/${id}/`)]).catch((e) => console.error("file delete failed", id, e));
      return res.status(200).json({ ok: true });
    }

    if (req.method === "POST") {
      const body = readBody(req);
      if (!can(me, permFor(body.action))) return res.status(403).json({ error: NOT_ALLOWED });
      if (me.role === "staff" && !["session", "assistant", "mk_playbook", "mk_qr", "mk_captions", "mk_video_script", "changes", "mk_showcase_list", "mk_showcase", "mk_reviews", "mk_ref", "mk_ref_top", "mk_offer_get", "mk_demand", "mk_spend", "shop_orders", "site_stats"].includes(body.action)) await logStaff(me, String(body.action || "").replace(/_/g, " "), Number(body.id));
      if (body.action === "create") {
        const f = cleanFields({ name: body.name, contact: body.contact, email: body.email || "", business: body.business, interest: body.interest || "Other", details: body.details || "" });
        if (!f.name || !f.contact) throw new Bad("Name and contact are required");
        return res.status(201).json(await createRequest({ ...f, came_from: body.came_from }));
      }
      // Record Paystack payments that were missed (customer closed the page, webhook didn't arrive): last 30 days, or one reference.
      if (body.action === "paystack_sync") {
        const { syncPayments } = await import("./_lib/paystack.mjs");
        try { return res.status(200).json(await syncPayments({ days: 30, ref: body.ref || "" })); } catch (e) { throw new Bad(e.message); }
      }
      if (body.action === "brief_link") {
        const id = Number(body.id);
        if (!Number.isInteger(id)) throw new Bad("Missing id");
        const cur = await getRequest(id);
        if (cur && isQuick(cur.interest)) throw new Bad("Design and other side-service orders don't use a project form: everything came with the order.");
        const row = await ensureBriefToken(id);
        return row ? res.status(200).json(row) : res.status(404).json({ error: "Not found" });
      }
      if (body.action === "preview_link") {
        const id = Number(body.id);
        if (!Number.isInteger(id)) throw new Bad("Missing id");
        const before = await getRequest(id);
        if (!before) return res.status(404).json({ error: "Not found" });
        if (!before.has_draft) throw new Bad("Write the website text first");
        return res.status(200).json(await ensurePreviewToken(id));
      }
      if (body.action === "send_preview") {
        const id = Number(body.id);
        if (!Number.isInteger(id)) throw new Bad("Missing id");
        if (!customerEmailConfigured()) throw new Bad("Emailing customers isn't set up yet (LEAD_EMAIL_FROM). Send it on WhatsApp for now.");
        const before = await getRequest(id);
        if (!before) return res.status(404).json({ error: "Not found" });
        if (!before.has_draft) throw new Bad("Write the website text first");
        const to = customerEmail(before);
        if (!to) throw new Bad("This customer has no email address. Add one under Edit customer details.");
        const row = await ensurePreviewToken(id);
        const again = (row.preview_feedback || []).length > 0;
        await sendCustomerEmail(to, again ? "Your updated website preview is ready" : "Your website preview is ready",
          customerHtml(row, [
            again ? "We've made the changes you asked for. Your updated website preview is ready." : "Good news: the first version of your website is ready for you to see.",
            "Open the preview, look through every page, then tap <b>Approve</b> at the bottom, or tell us what you'd like changed.",
            "It is a private preview. It isn't live on your domain yet.",
          ], { url: `${SITE}/preview?t=${row.preview_token}`, label: "See my website preview" }));
        await markSent(id, again ? "preview_resent" : "preview_sent");
        return res.status(200).json({ ok: true, to, row: await getRequest(id) });
      }
      // 🔍 Delivery check: a professional audit of what we deliver (and the live address), or of any address.
      if (body.action === "procheck" || body.action === "procheck_get" || body.action === "procheck_dismiss") {
        const id = Number(body.id);
        if (!Number.isInteger(id)) throw new Bad("Missing id");
        const { getMeta, setMeta } = await import("./_lib/store.mjs");
        // 🖼 / 🎬 A step's own check (the flyer's pictures, or its videos): saved apart from the full Delivery check.
        const part = body.part === "pictures" || body.part === "videos" ? body.part : "";
        if (part) {
          // which: the order's part (Logo, Business card…); the flyer keeps its first keys (no part name).
          const which = String(body.which || "").slice(0, 40), slug = which && !/^flyer$/i.test(which) ? "_" + which.toLowerCase().replace(/\W+/g, "-") : "";
          const WKp = await import("./_lib/workcheck.mjs"), key = `procheck_${id}${slug}_${part}`;
          const rowp = await getRequest(id); if (!rowp) throw new Bad("Not found");
          const newest = WKp.partFiles(rowp, part, which).reduce((m, f) => (f.at && f.at > m ? f.at : m), "");
          if (body.action === "procheck_get") { let saved = null; try { saved = JSON.parse((await getMeta([key]))[key] || "null"); } catch {} return res.status(200).json({ result: saved, fresh: Boolean(saved && (saved.manual || (newest && saved.files_at >= newest))) }); }
          // ✅ A part done outside the design studio (the launch pack's Google Maps listing): its checklist, ticked by staff.
          if (body.action === "procheck" && Array.isArray(body.items)) {
            const items = body.items.slice(0, 20).map((x) => ({ title: String(x?.title || "").slice(0, 160), done: x?.done === true }));
            const left = items.filter((x) => !x.done);
            const result = { at: new Date().toISOString(), kind: "work", part, which, manual: true, files_at: "", score: Math.round((100 * (items.length - left.length)) / Math.max(1, items.length)), summary: left.length ? `${left.length} still to do` : "Every step done",
              verdict: left.length ? "Not ready: finish the steps first" : "Ready", ready: !left.length, counts: { must: left.length, should: 0, tip: 0, pass: items.length - left.length },
              findings: left.map((x, i) => ({ key: "todo_" + i, area: which, sev: "must", title: x.title, where: [], fix: "Do it, then tick it.", place: "", go: "" })), passes: items.filter((x) => x.done).map((x) => ({ area: which, title: x.title })), items, pages: [], live: "", ai: false };
            await setMeta(key, JSON.stringify(result));
            return res.status(200).json({ result, fresh: true });
          }
          let prev = null; try { prev = JSON.parse((await getMeta([key]))[key] || "null"); } catch {}
          // 👍 Staff say a finding is not a problem: it goes now and stays gone on later checks.
          if (body.action === "procheck_dismiss") {
            if (!prev || !Array.isArray(prev.findings)) throw new Bad("Run the check first.");
            const f = prev.findings.find((x) => x.key === String(body.key || "")); if (!f || !String(f.key).startsWith("ai_")) throw new Bad("That item can't be dismissed.");
            const result = WKp.applyDismissed(prev, [...(prev.dismissed || []), WKp.dismissKey(f)]);
            await setMeta(key, JSON.stringify(result));
            return res.status(200).json({ result, fresh: Boolean(result.manual || (newest && result.files_at >= newest)) });
          }
          if (!body.again && newest && prev && !prev.manual && prev.v === WKp.CHECK_V && prev.files_at === newest) return res.status(200).json({ result: { ...prev, same: true }, fresh: true });
          const result = WKp.applyDismissed(await WKp.workCheck(rowp, { part, which, kind: String(body.kind || "").slice(0, 20), budgetMs: FUNCTION_BUDGET_MS() - 3000, prev }), prev?.dismissed);
          await setMeta(key, JSON.stringify(result));
          return res.status(200).json({ result, fresh: true });
        }
        if (body.action === "procheck_get") { let saved = null; try { saved = JSON.parse((await getMeta(["procheck_" + id]))["procheck_" + id] || "null"); } catch {} return res.status(200).json({ result: saved }); }
        const row = { ...(await getRequest(id)), ...(await getPreviewById(id)) };
        // Designs, CVs, domain + email and setup services have their own check (same report).
        const WK = await import("./_lib/workcheck.mjs");
        const plan = await WK.planFor(row);
        let result;
        if (plan.kind === "work") {
          let prev = null; try { prev = JSON.parse((await getMeta(["procheck_" + id]))["procheck_" + id] || "null"); } catch {}
          const ticks = body.ticks && typeof body.ticks === "object" ? Object.fromEntries(Object.entries(body.ticks).filter(([k, v]) => /^\d{1,2}$/.test(k) && v === true)) : prev?.ticks || {};
          result = await WK.workCheck(row, { ticks, domain: String(body.domain || prev?.domain || "").slice(0, 80), budgetMs: FUNCTION_BUDGET_MS() - 3000 });
          result.domain = String(body.domain || prev?.domain || "").slice(0, 80);
          await setMeta("procheck_" + id, JSON.stringify(result));
          return res.status(200).json({ result });
        }
        if (!row.draft_md) throw new Bad("Write the website text first: the check looks at the finished website.");
        const { checkRequest } = await import("./_lib/procheck.mjs");
        result = await checkRequest(row, { budgetMs: FUNCTION_BUDGET_MS() - 3000 });
        await setMeta("procheck_" + id, JSON.stringify(result));
        return res.status(200).json({ result });
      }
      if (body.action === "procheck_fix") {
        const id = Number(body.id);
        if (!Number.isInteger(id)) throw new Bad("Missing id");
        const { applyFix } = await import("./_lib/procheck.mjs");
        const out = await applyFix(id, body.auto || {}).catch((e) => { throw new Bad(e.message); });
        return res.status(200).json({ ...out, row: await getRequest(id) });
      }
      if (body.action === "procheck_url") {
        // One of our own websites (its live address or free address)? Check it as a job: every fix then works.
        try {
          const host = new URL(/^https?:\/\//i.test(String(body.url || "")) ? String(body.url) : "https://" + String(body.url || "")).hostname.replace(/^www\./, "").toLowerCase();
          const { q } = await import("./_lib/store.mjs");
          const [own] = host ? await q(`SELECT id FROM customer_requests WHERE draft_md IS NOT NULL AND (lower(website_url) LIKE $1 OR lower(website_url) LIKE $2 OR lower(hosting->>'domain') = $3 OR lower(hosting->>'pagesUrl') LIKE $1) ORDER BY id DESC LIMIT 1`, ["https://" + host + "%", "https://www." + host + "%", host]) : [];
          if (own) {
            const row = { ...(await getRequest(own.id)), ...(await getPreviewById(own.id)) };
            const { checkRequest } = await import("./_lib/procheck.mjs");
            const { setMeta } = await import("./_lib/store.mjs");
            const result = await checkRequest(row, { budgetMs: FUNCTION_BUDGET_MS() - 3000 });
            await setMeta("procheck_" + own.id, JSON.stringify(result));
            return res.status(200).json({ result, id: own.id, name: row.name });
          }
        } catch { /* not one of ours: check it as any address */ }
        const { checkUrl } = await import("./_lib/procheck.mjs");
        const result = await checkUrl(String(body.url || "").slice(0, 300), { budgetMs: FUNCTION_BUDGET_MS() - 3000 }).catch((e) => ({ error: e.message || "That address can't be checked." }));
        if (result.error) throw new Bad(result.error);
        return res.status(200).json({ result });
      }
      if (body.action === "write_draft") {
        const id = Number(body.id);
        if (!Number.isInteger(id)) throw new Bad("Missing id");
        const result = await generateDraft(id, FUNCTION_BUDGET_MS() - 2000, { missingOnly: body.missingOnly === true });
        if (!result.ok) throw new Bad(result.error);
        return res.status(200).json(await getRequest(id));
      }
      // Remove a photo's background (Design studio). Runs on the VPS's own background remover (BG_KEY, port 4105).
      if (body.action === "remove_bg") {
        const m = String(body.image || "").match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
        if (!m) throw new Bad("Send a JPG, PNG or WebP photo");
        const bytes = Buffer.from(m[2], "base64");
        if (bytes.length > 10 * 1024 * 1024) throw new Bad("That photo is too big (max 10 MB)");
        if (!process.env.BG_KEY) throw new Bad("The background remover isn't set up yet (it runs on the VPS: bash vps-app.sh bgremover).");
        // One photo at a time (the remover uses a lot of memory): later ones wait their turn; more than 6 waiting = busy.
        if (bgQueue.waiting >= 6) throw new Bad("The background remover is busy with other photos. Try again in a minute.");
        bgQueue.waiting++;
        const turn = bgQueue.chain.then(async () => { const x = await fetch(`http://127.0.0.1:${process.env.BG_PORT || 4105}/remove`, { method: "POST", headers: { "x-bg-key": process.env.BG_KEY, "content-type": "application/octet-stream" }, body: bytes, signal: AbortSignal.timeout(50000) }); return { ok: x.ok, status: x.status, buf: x.ok ? Buffer.from(await x.arrayBuffer()) : null }; });
        bgQueue.chain = turn.catch(() => {});
        const r = await turn.catch(() => { throw new Bad("The background remover isn't answering. On the VPS: pm2 restart bg-remover"); }).finally(() => { bgQueue.waiting--; });
        if (!r.ok) throw new Bad(r.status === 401 ? "Background remover key doesn't match (BG_KEY)." : "Couldn't remove the background from that photo.");
        return res.status(200).json({ image: "data:image/png;base64," + r.buf.toString("base64") });
      }
      // Design studio "Save details to the order": business name, phone, socials, location… so the next open
      // starts with them (one labelled line each in the order, the same lines the order form writes).
      if (body.action === "order_info_set") {
        const r = await getRequest(Number(body.id));
        if (!r) return res.status(404).json({ error: "Not found" });
        const details = setOrderInfo(r.details, body.info || {});
        if (details === (r.details || "")) return res.status(200).json(r);
        await logStaff(me, "Saved design details", r.id);
        const saved = await updateRequest(r.id, { details });
        // Their brand (for repeat orders) keeps these details too.
        try { const C = await import("./_lib/desk-care.mjs"); await C.saveBrand(saved, C.brandFromOrder(saved)); } catch { /* no phone or email */ }
        return res.status(200).json(saved);
      }
      // Design studio "Email to customer": the chosen design(s) as attachments, from our customer email address.
      if (body.action === "design_send_email") {
        const r = await getRequest(Number(body.id));
        if (!r) return res.status(404).json({ error: "Not found" });
        const to = customerEmail(r);
        if (!to) throw new Bad("This customer has no email address. Send it on WhatsApp instead.");
        if (!customerEmailConfigured()) throw new Bad("Customer emails aren't set up (LEAD_EMAIL_FROM).");
        const imgs = (Array.isArray(body.images) ? body.images : []).slice(0, 6).map((x, i) => ({
          filename: String(x?.name || `design-${i + 1}.jpg`).replace(/[^\w.-]+/g, "-").slice(0, 80),
          content: String(x?.data || "").replace(/^data:image\/\w+;base64,/, ""),
        })).filter((x) => /^[A-Za-z0-9+/=]{100,}$/.test(x.content) && x.content.length < 4_000_000);
        if (!imgs.length) throw new Bad("No design to send.");
        const note = String(body.note || "").trim().slice(0, 600);
        const safe = (t) => t.replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));
        await sendCustomerEmail(to, `Your ${String(r.interest || "design").toLowerCase()} from SIRRADDO`, customerHtml(r, [
          note ? safe(note).replace(/\n/g, "<br>") : `Here ${imgs.length > 1 ? `are your design options (${imgs.length})` : "is your design"}, attached to this email.`,
          imgs.length > 1 ? "Reply with the option you like (Option 1, 2, 3…) and any changes. Two rounds of changes are included." : "Reply here or on WhatsApp if you'd like any changes.",
        ]), null, null, { attachments: imgs });
        await logStaff(me, `Emailed ${imgs.length} design${imgs.length > 1 ? "s" : ""}`, r.id);
        return res.status(200).json({ ok: true, to });
      }
      // Photo labels for menu flyers in the Design studio (nothing is saved).
      if (body.action === "photo_labels") {
        const { photoLabels } = await import("./_lib/logos.mjs");
        const result = await photoLabels(body.images, body.items, FUNCTION_BUDGET_MS() - 2000);
        if (!result.ok) throw new Bad(result.error);
        return res.status(200).json(result);
      }
      // Reviews and portfolio (shown on the website)
      if (/^sc_(reviews|review_set|gallery|gallery_add|gallery_remove)$/.test(body.action || "")) {
        const sc = await import("./_lib/showcase.mjs");
        if (body.action === "sc_reviews") return res.status(200).json({ reviews: await sc.listReviews({ all: true }), gallery: await sc.listGallery(), cats: sc.GALLERY_CATS });
        if (body.action === "sc_review_set") return res.status(200).json({ reviews: await sc.setReview(String(body.id), String(body.do)) });
        if (body.action === "sc_gallery") return res.status(200).json({ gallery: await sc.listGallery(), cats: sc.GALLERY_CATS });
        if (body.action === "sc_gallery_add") return res.status(200).json({ gallery: await sc.addGallery(body) });
        if (body.action === "sc_gallery_remove") return res.status(200).json({ gallery: await sc.removeGallery(String(body.id)) });
      }
      if (body.action === "headline_ideas") {
        const { headlineIdeas } = await import("./_lib/logos.mjs");
        const result = await headlineIdeas(body.brief || {}, FUNCTION_BUDGET_MS() - 2000);
        if (!result.ok) throw new Bad(result.error);
        return res.status(200).json(result);
      }
      // 🔍 AI check before sending (CV maker, design studio, QR poster): a list of things to fix, check or improve.
      // 🧑🏾 AI pictures for the design editor (people, scenes, backgrounds): no words in them, blank boards, no lookalikes.
      if (/^picture_(list|generate|edit)$/.test(body.action || "")) {
        const ig = await import("./_lib/imagegen.mjs");
        try {
          if (body.action === "picture_list") return res.status(200).json(await ig.listPictures(30));
          const by = me.role === "staff" ? me.name : "Owner";
          const out = body.action === "picture_generate"
            ? await ig.generatePictures({ description: body.description, picks: body.picks, count: body.count, aspect: String(body.aspect || "1:1"), by }, FUNCTION_BUDGET_MS() - 2000)
            : await ig.editPicture({ id: body.picture_id, change: String(body.change || ""), text: body.text, count: body.count, by }, FUNCTION_BUDGET_MS() - 2000);
          await logStaff(me, body.action === "picture_generate" ? "Made AI pictures" : "Changed an AI picture");
          return res.status(200).json(out);
        } catch (e) { throw new Bad(e.message); }
      }
      // 🧩 Design engine: a pool of new, different, editable designs from the brief (no AI; free and instant).
      // 🖌 Flat picture: the AI suggests which parts to animate (boxes); the admin corrects them with the brush.
      // 🎬 The public "Animate your flyer" page: off by default; price, AI option, delivery words, share button (owner).
      if (body.action === "animate_page_settings") {
        if (me.role !== "owner") return res.status(403).json({ error: NOT_ALLOWED });
        const AP = await import("./_lib/animatepage.mjs");
        try { return res.status(200).json({ settings: body.settings ? await AP.saveSettings(body.settings) : await AP.settings() }); }
        catch (e) { if (e.status) return res.status(e.status).json({ error: e.message }); throw e; }
      }
      // 🤖 AI motion (optional, off by default): permission ticks, daily limit, every result reviewed by the admin.
      if (/^ai_motion_/.test(String(body.action || ""))) {
        const AM = await import("./_lib/aimotion.mjs");
        try {
        if (body.action === "ai_motion_settings") { if (body.settings) { if (me.role !== "owner") return res.status(403).json({ error: NOT_ALLOWED }); await AM.saveSettings(body.settings); } return res.status(200).json({ settings: await AM.settings(), usage: await AM.usage(), waiting: await AM.list({ status: "review" }) }); }
        if (body.action === "ai_motion_start") return res.status(200).json({ job: await AM.start(body.id, { image: body.image, prompt: body.prompt, aspect: body.aspect, consent: body.consent || {} }, me.name || "admin") });
        if (body.action === "ai_motion_view") return res.status(200).json({ job: await AM.view(body.job) });
        if (body.action === "ai_motion_list") return res.status(200).json({ jobs: await AM.list({ requestId: Number(body.id) || null, status: body.status || null }) });
        if (body.action === "ai_motion_video") { const v = await AM.video(body.job); if (!v) return res.status(404).json({ error: "Not found" }); return res.status(200).json({ video: "data:video/mp4;base64," + v.toString("base64") }); }
        if (body.action === "ai_motion_review") return res.status(200).json({ job: await AM.review(body.job, body.decision === "approve" ? "approve" : "reject", me.name || "admin") });
        } catch (e) { if (e.status) return res.status(e.status).json({ error: e.message }); throw e; }
        throw new Bad("Unknown action");
      }
      // 📝 Your own explanations for the website chat (owner edits; staff can read).
      if (/^teach_(list|save|delete|rephrase)$/.test(body.action || "")) {
        const T = await import("./_lib/teach.mjs");
        try {
          if (body.action === "teach_list") return res.status(200).json({ items: await T.listTeach() });
          if (me.role !== "owner") return res.status(403).json({ error: NOT_ALLOWED });
          if (body.action === "teach_save") return res.status(200).json({ items: await T.saveTeach(body.item || {}) });
          if (body.action === "teach_delete") return res.status(200).json({ items: await T.deleteTeach(String(body.tid || "")) });
          const { SYSTEM_PROMPT } = await import("./_lib/knowledge.mjs");
          return res.status(200).json(await T.rephraseTeach(body.item || {}, SYSTEM_PROMPT, FUNCTION_BUDGET_MS() - 3000));
        } catch (e) { return res.status(e.status || 400).json({ error: e.message }); }
      }
      // ✍️ Draft reply for a lead: a draft only, never sent.
      if (body.action === "draft_reply") {
        const r0 = await getRequest(Number(body.id)); if (!r0) return res.status(404).json({ error: "Not found" });
        try { return res.status(200).json(await (await import("./_lib/replydraft.mjs")).draftReply(r0, FUNCTION_BUDGET_MS() - 3000)); }
        catch (e) { return res.status(e.status || 400).json({ error: e.message }); }
      }
      // ✉️ Approve and send a reply draft by email: only when you press it, only to the email on file.
      if (body.action === "draft_send") {
        const r0 = await getRequest(Number(body.id)); if (!r0) return res.status(404).json({ error: "Not found" });
        const { customerEmail, sendCustomerEmail, customerEmailConfigured, esc, reference } = await import("./_lib/store.mjs");
        const to = customerEmail(r0); const text = String(body.text || "").trim().slice(0, 4000);
        if (!to) return res.status(400).json({ error: "No email on file for this customer: copy it or open WhatsApp instead." });
        if (!customerEmailConfigured()) return res.status(400).json({ error: "Customer email isn't set up (Settings → Keys & connections)." });
        if (text.length < 5) return res.status(400).json({ error: "The reply is empty." });
        const A = await import("./_lib/automation.mjs");
        await sendCustomerEmail(to, `Re: your ${r0.interest} enquiry (${reference(r0.id)})`, A.customerHtml(r0, text.split(/\n{2,}/).map((p) => esc(p).replace(/\n/g, "<br>")).filter(Boolean)));
        await (await import("./_lib/desk.mjs")).addHistory(r0.id, { what: "reply-email", by: me?.name || "Owner", text: text.slice(0, 300) }).catch(() => {});
        if (r0.status === "new") await updateRequest(r0.id, { status: "contacted" }).catch(() => {});
        return res.status(200).json({ ok: true, to: to.replace(/^(.).*(@.*)$/, "$1***$2") });
      }
      // 👤 Tell existing live clients about My SIRRADDO (owner presses; one email each).
      if (body.action === "my_intro") {
        if (me.role !== "owner") return res.status(403).json({ error: NOT_ALLOWED });
        const M = await import("./_lib/myintro.mjs");
        if (body.send === true) return res.status(200).json(await M.sendBatch(40));
        const list = await M.dueList();
        return res.status(200).json({ left: list.length, names: list.slice(0, 50).map((r) => r.business || r.name) });
      }
      // 📁 Case studies (owner): real projects for /case-studies.
      if (body.action === "case_studies") {
        if (me.role !== "owner") return res.status(403).json({ error: NOT_ALLOWED });
        const C = await import("./_lib/casestudies.mjs");
        try { return res.status(200).json({ list: Array.isArray(body.list) ? await C.saveStudies(body.list) : await C.getStudies() }); }
        catch (e) { return res.status(e.status || 400).json({ error: e.message }); }
      }
      // ⏸ Kill switch for automatic follow-up emails and AI drafts (owner).
      if (body.action === "autopilot") {
        const P = await import("./_lib/autopilot.mjs");
        if (body.set !== undefined) { if (me.role !== "owner") return res.status(403).json({ error: NOT_ALLOWED }); await P.setAutoOff(body.set === "off"); }
        return res.status(200).json(await P.status());
      }
      // 🗺 Website check solution map (owner edits; staff can read).
      if (body.action === "sitecheck_map") {
        const S = await import("./_lib/sitecheck.mjs");
        if (body.map) { if (me.role !== "owner") return res.status(403).json({ error: NOT_ALLOWED }); await S.saveMap(body.map); }
        return res.status(200).json({ map: await S.getMap(), services: S.SERVICES, prices: await S.servicePrices(), labels: { reachable: "Website opens", https: "Secure address (https)", speed: "First response time", size: "Page size", viewport: "Fits phone screens", title: "Page title", description: "Page description", h1: "Main heading (H1)", alt: "Picture descriptions", contact: "Tap-to-call / WhatsApp link", sitemap: "sitemap.xml", robots: "robots.txt", pagespeed: "Mobile speed score" } });
      }
      // ⭐ Saved messages by trade (from the Assistant's "Ready to send" card).
      if (/^msg_tpl_(list|save|delete)$/.test(body.action || "")) {
        const MT = await import("./_lib/msgtemplates.mjs");
        try {
          if (body.action === "msg_tpl_save") { const list = await MT.saveTemplate(body.template || {}, me.role === "staff" ? me.name : "Owner"); await logStaff(me, "Saved a message"); return res.status(200).json({ templates: list, trades: MT.TRADES }); }
          if (body.action === "msg_tpl_delete") return res.status(200).json({ templates: await MT.deleteTemplate(String(body.tid || ""), me), trades: MT.TRADES });
          return res.status(200).json({ templates: await MT.listTemplates(), trades: MT.TRADES });
        } catch (e) { return res.status(e.status || 400).json({ error: e.message }); }
      }
      // 🔳 A customer's website QR code (PNG) to download or share from admin.
      if (body.action === "site_qr") {
        const SQ = await import("./_lib/siteqr.mjs"), r = await getRequest(Number(body.id));
        const url = r && SQ.siteUrl(r); if (!url) return res.status(400).json({ error: "Add their website address first." });
        let theme = null; try { const { buildSiteModel } = await import("./_lib/sitegen.mjs"); theme = buildSiteModel(r).theme; } catch { /* default colours */ }
        return res.status(200).json({ url, name: r.business || r.name || "", interest: r.interest, primary: theme?.primary || "#13254F", accent: theme?.accent || "#D4AF37", png: "data:image/png;base64," + (await SQ.siteQrPng(url)).toString("base64") });
      }
      if (body.action === "motion_chat") { const MA = await import("./_lib/motionai.mjs"); return res.status(200).json(await MA.animChat({ text: body.text, summary: body.summary })); }
      if (body.action === "motion_check") { const MA = await import("./_lib/motionai.mjs"); return res.status(200).json(await MA.animCheck({ frames: body.frames, summary: body.summary, rules: body.rules, brief: body.brief, look: body.look, facts: body.facts })); }
      if (body.action === "motion_suggest_parts") { const MP = await import("./_lib/motionparts.mjs"); return res.status(200).json(await MP.suggestParts({ image: body.image })); }
      // ✅ The checklist on any design in the editor (parts measured by the editor with the real fonts).
      if (body.action === "editor_check" || body.action === "editor_ai_check") {
        const CK = await import("./_lib/engine/checks.mjs"), { EDITOR_SIZES } = await import("./_lib/editor.mjs"), EN = await import("./_lib/engine/index.mjs"), LK = await import("./_lib/engine/looks.mjs");
        const W = Math.round(Number(body.width)), H = Math.round(Number(body.height));
        if (!(W > 50 && W < 20000 && H > 50 && H < 20000)) throw new Bad("Unknown design size");
        const z = EDITOR_SIZES[String(body.size || "")] || {};
        const b = body.brief && typeof body.brief === "object" ? { words: String(body.brief.words || "").slice(0, 4000), colours: String(body.brief.colours || "").slice(0, 200) } : null;
        const brand = b ? EN.brandPalette(b.colours) : null;
        const out = CK.checkDesign({ parts: CK.cleanParts(body.parts), background: String(body.background || "#FFFFFF").slice(0, 40), W, H, mm: z.w === W && z.h === H ? z.mm : null, size: String(body.size || ""),
          brief: b && b.words ? b : null, category: String(body.category || ""), brandColours: brand ? [brand.dark, brand.accent] : null, maxColours: (await LK.engineSettings()).maxColours });
        // Originality: the design compared with every saved reference (a safety net, not legal protection).
        if (body.thumb) {
          const I = await import("./_lib/engine/inspiration.mjs");
          const sim = (await I.checkSimilar([String(body.thumb)], { requestId: Number(body.request_id) || null })).results[0] || {};
          const item = { key: "original", label: "Original (not too close to a saved reference)", severity: "must", status: sim.tooClose ? "fail" : "pass",
            problems: sim.tooClose ? [{ i: null, name: "", detail: `It looks ${Math.round(sim.score * 100)}% like ${sim.title}.`, fix: "Change the layout so it no longer looks like the reference: move the photo to the other side, change the background colour and use a different headline style. Don't change the words." }] : [] };
          out.items.push(item); if (sim.tooClose) { out.mustFails++; out.passed = false; out.fixAll = [out.fixAll, item.problems[0].fix].filter(Boolean).join(" Then: "); }
        }
        // 🤖 Check with AI: the checklist plus the AI's eyes on a picture of the design, each problem with a chat prompt.
        if (body.action === "editor_ai_check") {
          const AC = await import("./_lib/engine/aicheck.mjs");
          const rq = Number(body.request_id) ? await getRequest(Number(body.request_id)) : null;
          const ai = await AC.aiCheck({ thumb: body.image, rules: out, brief: { words: b?.words || "", business: String(body.business || rq?.business || "").slice(0, 120) }, r: rq }, Math.min(45000, FUNCTION_BUDGET_MS() - 3000));
          return res.status(200).json({ ...ai, rules: { mustFails: out.mustFails, shouldFails: out.shouldFails, passed: out.passed }, premium: AC.PREMIUM_PROMPT });
        }
        return res.status(200).json(out);
      }
      // Similarity check (new designs against the saved references) and the customer's own reference design.
      if (body.action === "engine_similar") {
        const I = await import("./_lib/engine/inspiration.mjs");
        return res.status(200).json(await I.checkSimilar(Array.isArray(body.images) ? body.images : [], { requestId: Number(body.id) || null }));
      }
      if (body.action === "engine_ref_add" || body.action === "engine_ref_save_notes") {
        const I = await import("./_lib/engine/inspiration.mjs");
        const rid = Number(body.id) || null;
        try {
          if (body.action === "engine_ref_save_notes") {
            // Only the style notes go to your library (never the customer's picture).
            const src = (await I.listInspirations({ requestId: rid })).find((x) => x.id === Number(body.ref_id));
            if (!src || !src.notes) throw new Bad("Those notes weren't found.");
            if (me.role !== "owner") throw new Bad("Only the owner adds to the library.");
            const item = await I.addInspiration({ link: "https://www.sirraddo.com.ng/", title: String(body.title || "Notes from a customer's reference").slice(0, 120), category: String(body.category || "Other"), my_notes: "Style notes only (the customer's picture was not saved).", source: "customer-notes", by: me.name || "" });
            await I.updateInspiration(item.id, { notes: src.notes });
            return res.status(200).json({ ok: true });
          }
          if (!rid) throw new Bad("Open this from an order to add the customer's reference.");
          const item = await I.addInspiration({ image: String(body.image || ""), title: "Customer reference", category: "Other", source: "customer", requestId: rid, by: me.name || "" });
          const out = await I.analyseInspiration(item.id, FUNCTION_BUDGET_MS() - 5000).catch((e) => ({ error: e.message }));
          return res.status(200).json({ ref: out.item || item, error: out.error || null, usage: await I.aiUsage() });
        } catch (e) { throw new Bad(e.message); }
      }
      // 🤖 AI comparison: the AI picks the best 3 of a set's top designs (pictures from the editor).
      if (body.action === "engine_ai_compare") {
        const AC = await import("./_lib/engine/aicheck.mjs");
        const b = body.brief && typeof body.brief === "object" ? body.brief : {};
        return res.status(200).json(await AC.aiCompare({ images: body.images, category: String(body.category || ""), brief: { business: String(b.business || ""), what: String(b.what || ""), words: String(b.words || ""), purpose: String(b.purpose || "") } }, Math.min(40000, FUNCTION_BUDGET_MS() - 3000)));
      }
      // 👍 Good / 👎 Poor on a new design (with a reason).
      if (body.action === "engine_rate") {
        const FB = await import("./_lib/engine/feedback.mjs");
        try { return res.status(200).json(await FB.rate({ requestId: Number(body.id) || null, type: String(body.type || "general"), category: String(body.category || ""), structure: String(body.structure || ""), look: String(body.look || ""), rating: String(body.rating || ""), reason: String(body.reason || ""), by: me.name || "" })); }
        catch (e) { return res.status(e.status || 400).json({ error: e.message }); }
      }
      // 🧭 Logo advice before the logos are made: the kind of business and the kinds of logo that suit it (kept on the
      // order, made again only when the name or words change).
      // 📱 The words for each of the 5 posts: from what the customer wrote ("Post 1: … Post 2: …"), the rest suggested
      // by the AI from the order (marked as suggested), so staff can check and change them before the posts are made.
      if (body.action === "posts_words") {
        const rid = Number(body.id) || 0; if (!rid) throw new Bad("Missing order");
        const words = (Array.isArray(body.words) ? body.words : []).slice(0, 5).map((x) => String(x || "").slice(0, 400));
        await (await import("./_lib/desk.mjs")).setDesk(rid, { posts_words: { part: String(body.part || "").slice(0, 40), words, at: new Date().toISOString() } });
        return res.status(200).json({ ok: true });
      }
      if (body.action === "posts_plan") {
        const rid = Number(body.id) || 0, r0 = rid ? await getRequest(rid) : null;
        const text = String(body.words || r0?.details || "").slice(0, 3000), business = String(body.business || r0?.business || "").slice(0, 120);
        // n designs (5 posts, or a seasonal pack's 2–3 named designs: "Christmas sale: … Greetings: … New Year: …").
        const count = Math.max(1, Math.min(5, Number(body.count) || 5)), names = (Array.isArray(body.names) ? body.names : []).map((x) => String(x).slice(0, 40)).slice(0, count);
        let given = text.split(/\n?\s*(?:post|design)\s*(\d)\s*[:.\-–]\s*/i).reduce((acc, x, i, a) => { if (i % 2 === 1) acc[Number(x) - 1] = String(a[i + 1] || "").trim(); return acc; }, []);
        if (names.length && !given.filter(Boolean).length) {
          const keys = names.map((nm) => nm.toLowerCase().split(/\s+/).filter((w) => w.length > 3 && !/happy|season/.test(w))[0] || nm.toLowerCase());
          const low = text.toLowerCase(), at = keys.map((k) => low.indexOf(k));
          // Each design's words start where its label's sentence starts ("… Kitchen. New Year: …" → "New Year: …").
          const startOf = (pos) => (pos < 0 ? -1 : Math.max(low.lastIndexOf(".", pos - 1), low.lastIndexOf(";", pos - 1), low.lastIndexOf("\n", pos - 1)) + 1);
          for (let k = 0; k < at.length; k++) at[k] = startOf(at[k]);
          if (at.filter((x) => x >= 0).length >= 2) given = at.map((pos, i) => { if (pos < 0) return ""; const nxt = at.filter((x) => x > pos).sort((a, b) => a - b)[0]; return text.slice(pos, nxt == null ? undefined : nxt).replace(/^[^:]*:\s*/, "").replace(/[;.\s]+$/, "").trim(); });
          else { const parts0 = text.split(/;|\n/).map((x) => x.trim()).filter(Boolean); if (parts0.length >= count) given = parts0.slice(0, count); }
        }
        let posts = Array.from({ length: count }, (_, i) => ({ words: String(given[i] || "").slice(0, 400), suggested: false, name: names[i] || "" }));
        if (posts.some((p0) => !p0.words)) {
          try {
            const { pickProvider } = await import("./_lib/providers.mjs"), provider = pickProvider();
            if (provider) {
              const out = await provider.call(provider.start([{ role: "user", content: `Business: ${business}\nThe order:\n${text}\n\nThe posts they already gave (keep these exactly): ${JSON.stringify(posts.map((p0) => p0.words))}` }]),
                `You write the words for ${count} designs for a Nigerian small business, from their order${names.length ? ` (in this order: ${names.join(", ")})` : ""}. Answer JSON only: {"posts":[${Array.from({ length: count }, (_, i) => `"words for design ${i + 1}"`).join(",")}]}. Fill only the empty ones; keep the given ones exactly. Each post: a short headline line, then one or two short lines (an offer, a product, opening hours, a call to action like "Order now on WhatsApp"). Use only facts from the order (phone numbers, prices, products); never invent prices or numbers. No hashtags, no emojis, never name other brands.`, [], Math.min(20000, FUNCTION_BUDGET_MS() - 3000), { maxTokens: 900 });
              const t = String(out.text || ""), j = JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1));
              posts = posts.map((p0, i) => (p0.words ? p0 : { ...p0, words: String((j.posts || [])[i] || "").slice(0, 400), suggested: true }));
            }
          } catch { /* staff fill the empty ones */ }
        }
        return res.status(200).json({ posts });
      }
      // 🧪 Test orders (owner only): make one of each kind, list them, or remove them all with their files.
      if (body.action === "test_orders") {
        if (me.role !== "owner") return res.status(403).json({ error: NOT_ALLOWED });
        const T = await import("./_lib/testorders.mjs");
        if (body.make) {
          const site = (process.env.URL || process.env.SITE_URL || `${req.headers["x-forwarded-proto"] || "http"}://${req.headers.host}`).replace(/\/$/, "");
          const row = await T.makeTestOrder(String(body.make), site);
          await logStaff(me, "Made a test order", row.id);
          return res.status(200).json({ row });
        }
        if (body.remove) { const out = await T.removeTestOrders(); await logStaff(me, `Removed ${out.removed} test orders`); return res.status(200).json(out); }
        return res.status(200).json({ kinds: Object.entries(T.TEST_ORDERS).map(([k, v]) => ({ key: k, label: v.label })), orders: await T.listTestOrders() });
      }
      if (body.action === "logo_plan") {
        const LP = await import("./_lib/engine/logoplan.mjs");
        const brief = { business: String(body.business || "").slice(0, 120), what: String(body.what || "").slice(0, 400), words: String(body.words || "").slice(0, 1500) };
        if (!brief.business.trim()) return res.status(400).json({ error: "Type the business name first." });
        const key = createHash("sha1").update(JSON.stringify(brief)).digest("hex").slice(0, 16);
        const rid = Number(body.id) || 0, r0 = rid ? await getRequest(rid) : null;
        if (r0?.desk?.logo_plan?.key === key && !body.again) return res.status(200).json({ plan: r0.desk.logo_plan.plan });
        const plan = await LP.planLogo(brief, Math.min(25000, FUNCTION_BUDGET_MS() - 3000));
        if (r0) await (await import("./_lib/desk.mjs")).setDesk(rid, { logo_plan: { key, plan, at: new Date().toISOString() } });
        return res.status(200).json({ plan });
      }
      if (body.action === "engine_pool" || body.action === "engine_pick" || body.action === "engine_cats") {
        const EN = await import("./_lib/engine/index.mjs");
        if (body.action === "engine_cats") return res.status(200).json({ categories: EN.categoriesFor(String(body.size || "")), purposes: (await import("./_lib/engine/purpose.mjs")).purposeList() });
        const r = body.id ? await getRequest(Number(body.id)) : null;
        if (body.id && !r) return res.status(404).json({ error: "Not found" });
        if (body.action === "engine_pick") {
          await EN.logPick({ requestId: r ? r.id : null, type: String(body.type || "general"), category: String(body.category || ""), structure: String(body.structure || ""), look: String(body.look || ""), palette: String(body.palette ?? ""), by: me.name || "" });
          return res.status(200).json({ ok: true });
        }
        const files = r ? [...String(r.details || "").matchAll(/^• (.+?): (https?:\/\/\S+)$/gm)].map((m) => ({ name: m[1], url: m[2] })).filter((f) => /\.(jpe?g|png|webp)(\?|$)/i.test(f.name) || /\.(jpe?g|png|webp)(\?|$)/i.test(f.url)) : [];
        const logo = files.find((f) => /logo/i.test(f.name));
        const b = body.brief && typeof body.brief === "object" ? body.brief : {};
        const brief = { words: String(b.words || "").slice(0, 4000), business: String(b.business || r?.business || "").slice(0, 120), tagline: String(b.tagline || "").slice(0, 120), what: String(b.what || r?.interest || "").slice(0, 200),
          occasion: String(b.occasion || "").slice(0, 80), colours: String(b.colours || "").slice(0, 200), style: String(b.style || "").slice(0, 200), contact: String(b.contact || "").slice(0, 200), handles: String(b.handles || (r ? ((String(r.details || "").match(/^Social handles:\s*(.+)$/m) || [])[1] || "") : "")).slice(0, 300), purpose: /^[a-z]{3,12}$/.test(String(b.purpose || "")) ? String(b.purpose) : "" };
        // ✨ Fix everything: which way to push the layouts (more photo, fuller, airier) and the layouts to avoid.
        const fx = body.fix && typeof body.fix === "object" ? { photo: body.fix.photo === true, fill: body.fix.fill === true, airy: body.fix.airy === true, decor: body.fix.decor === true, avoid: Array.isArray(body.fix.avoid) ? body.fix.avoid.map(String).slice(0, 40) : [] } : null;
        try {
          let styleNotes = null;
          if (body.ref_id && r) { const I = await import("./_lib/engine/inspiration.mjs"); styleNotes = (await I.listInspirations({ requestId: r.id })).find((x) => x.id === Number(body.ref_id))?.notes || null; }
          if (body.look_test) { const LK = await import("./_lib/engine/looks.mjs"); if (me.role !== "owner") throw new Bad("Only the owner tests looks."); if (!(await LK.getLooks()).some((L) => L.key === body.look_test)) throw new Bad("Unknown look"); }
          const pool = await EN.buildPool(brief, { category: String(body.category || ""), size: String(body.size || ""), count: body.count, exclude: Array.isArray(body.exclude) ? body.exclude.map(String).slice(0, 300) : [], styleNotes, testLook: body.look_test ? String(body.look_test) : null,
            brand: body.brand && typeof body.brand === "object" ? body.brand : null, attempt: Number(body.attempt) || 0, whole: body.whole === true, fix: fx,
            spread: body.spread === true, prefer: Array.isArray(body.prefer) ? body.prefer.map(String).filter((x) => /^(letters|symbol|emblem|word|naija)$/.test(x)).slice(0, 5) : [],
            // 🔒 Brand lock: the logo the customer chose (our own stored see-through picture) goes on every design.
            photos: files.filter((f) => f !== logo).map((f) => f.url), logo: /^https?:\/\/\S{4,490}$/.test(String(body.logo_url || "")) ? String(body.logo_url) : logo ? logo.url : null });
          return res.status(200).json(pool);
        } catch (e) { throw new Bad(e.message); }
      }
      // ✨ AI layout draft for the design editor: editable text, shapes and photo spots (filled with the order's photos).
      if (body.action === "editor_ai") {
        const { aiLayouts } = await import("./_lib/layout-ai.mjs");
        const r = body.id ? await getRequest(Number(body.id)) : null;
        if (body.id && !r) return res.status(404).json({ error: "Not found" });
        const files = r ? [...String(r.details || "").matchAll(/^• (.+?): (https?:\/\/\S+)$/gm)].map((m) => ({ name: m[1], url: m[2] })).filter((f) => /\.(jpe?g|png|webp)(\?|$)/i.test(f.name) || /\.(jpe?g|png|webp)(\?|$)/i.test(f.url)) : [];
        const logo = files.find((f) => /logo/i.test(f.name));
        const result = await aiLayouts({ r, brief: body.brief, size: String(body.size || ""), sample: body.sample, count: body.count,
          photos: files.filter((f) => f !== logo).map((f) => f.url), logo: logo ? logo.url : null }, FUNCTION_BUDGET_MS() - 2000);
        if (!result.ok) throw new Bad(result.error);
        await logStaff(me, "Made an AI design draft", Number(body.id) || null);
        return res.status(200).json(result);
      }
      // 💬 Change with chat: designs in the editor (edits to the layout) and websites (edits shown on a preview; Publish puts them live).
      if (body.action === "design_chat") {
        const ce = await import("./_lib/chat-edit.mjs");
        try {
          const out = await ce.designChat(body, FUNCTION_BUDGET_MS() - 2000);
          const parts = Array.isArray(body.parts) ? body.parts : [];
          for (const o of out.ops) if (o.op === "picture") o.picture_id = await ce.pictureIdFor(parts[o.i]?.src);
          return res.status(200).json(out);
        } catch (e) { throw new Bad(e.message); }
      }
      if (body.action === "form_chat") {
        const ce = await import("./_lib/chat-edit.mjs");
        try { return res.status(200).json(await ce.formChat(body, FUNCTION_BUDGET_MS() - 2000)); } catch (e) { throw new Bad(e.message); }
      }
      if (/^site_(chat|chat_publish|chat_discard|versions|restore)$/.test(body.action || "")) {
        const id = Number(body.id);
        const row = Number.isInteger(id) && id > 0 ? await getRequest(id) : null;
        if (!row) return res.status(404).json({ error: "Not found" });
        const ce = await import("./_lib/chat-edit.mjs");
        const { listVersions, restoreVersion } = await import("./_lib/ai-change.mjs");
        try {
          if (body.action === "site_versions") return res.status(200).json({ versions: await listVersions(id), usage: await ce.chatUsage() });
          if (body.action === "site_chat") {
            const out = await ce.siteChat(row, { message: body.message, feedback: Boolean(body.feedback), files: body.files });
            await logStaff(me, "Change with chat (website)", id);
            return res.status(200).json(out);
          }
          if (body.action === "site_chat_publish") { const out = await ce.sitePublish(id, Number(body.change_id)); await logStaff(me, "Published a chat change", id); return res.status(200).json(out); }
          if (body.action === "site_chat_discard") { await ce.siteDiscard(id, Number(body.change_id)); return res.status(200).json({ ok: true }); }
          const out = await restoreVersion(id, Number(body.version));
          await logStaff(me, "Restored website version " + Number(body.version), id);
          return res.status(200).json(out);
        } catch (e) { if (e.status === 404) return res.status(404).json({ error: "Not found" }); throw new Bad(e.message); }
      }
      // 🖌️ Free design editor: saved designs (optionally linked to an order) and the pictures used in them.
      if (/^editor_(list|get|save|duplicate|delete|upload|tpl_list|tpl_get|tpl_save|tpl_delete|tpl_thumb)$/.test(body.action || "")) {
        const ed = await import("./_lib/editor.mjs");
        try {
          // ⭐ Your templates
          if (body.action === "editor_tpl_list") return res.status(200).json({ templates: await ed.listTemplates(String(body.size || "")) });
          if (body.action === "editor_tpl_get") { const t = await ed.getTemplate(body.template_id); if (!t) return res.status(404).json({ error: "That template no longer exists." }); return res.status(200).json({ template: t }); }
          if (body.action === "editor_tpl_save") { const t = await ed.saveTemplate(body.template || {}, me.name || "Owner"); await logStaff(me, "Saved a design template", null); return res.status(200).json({ template: t }); }
          if (body.action === "editor_tpl_thumb") { await ed.setTemplateThumb(body.template_id, body.thumb); return res.status(200).json({ ok: true }); }
          if (body.action === "editor_tpl_delete") { await ed.deleteTemplate(body.template_id); return res.status(200).json({ ok: true }); }
          if (body.action === "editor_list") return res.status(200).json({ designs: await ed.listDesigns({ requestId: Number(body.id) || null }), sizes: ed.EDITOR_SIZES });
          if (body.action === "editor_get") { const d = await ed.getDesign(body.design_id); if (!d) return res.status(404).json({ error: "That design no longer exists." }); return res.status(200).json({ design: d }); }
          if (body.action === "editor_upload") return res.status(200).json(await ed.uploadEditorFile(body));
          if (body.action === "editor_delete") { await ed.deleteEditorDesign(body.design_id); return res.status(200).json({ ok: true }); }
          if (body.action === "editor_duplicate") return res.status(200).json({ design: await ed.duplicateDesign(body.design_id, me.name || "") });
          const design = await ed.saveEditorDesign(body.design || {}, me.role === "staff" ? me.name : "Owner");
          return res.status(200).json({ design });
        } catch (e) { throw new Bad(e.message); }
      }
      // ✅ Checked designs, kept per order with their scores (to compare, shortlist and send later, on any phone).
      if (body.action === "design_checks_report") return res.status(200).json(await (await import("./_lib/checked.mjs")).checksReport());
      if (/^design_checked_(list|save|remove)$/.test(body.action || "")) {
        const CK = await import("./_lib/checked.mjs");
        const r = await getRequest(Number(body.id)); if (!r) return res.status(404).json({ error: "Not found" });
        try {
          const items = body.action === "design_checked_list" ? await CK.listChecked(r.id) : body.action === "design_checked_save" ? await CK.saveChecked(r.id, body.item) : await CK.removeChecked(r.id, body.key);
          return res.status(200).json({ items });
        } catch (e) { throw new Bad(e.message); }
      }
      if (body.action === "review_work") {
        const { reviewWork } = await import("./_lib/review.mjs");
        const r = body.id ? await getRequest(Number(body.id)) : null;
        if (body.id && !r) return res.status(404).json({ error: "Not found" });
        const result = await reviewWork({ r, kind: String(body.kind || "design"), cv: body.cv, images: body.images, link: body.link, fields: body.fields }, FUNCTION_BUDGET_MS() - 2000);
        if (!result.ok) throw new Bad(result.error);
        return res.status(200).json(result);
      }
      // 🛍 Product photos for an online store: list, ✨ AI studio photo, upload, remove, keep N per category.
      if (/^sp_(list|ai|upload|remove|keep)$/.test(body.action || "")) {
        const SP = await import("./_lib/storephotos.mjs");
        try {
          if (body.action === "sp_list") return res.status(200).json(await SP.listProducts(body.id));
          if (body.action === "sp_remove") return res.status(200).json(await SP.removeProduct(body.id, body.i));
          if (body.action === "sp_keep") { const out = await SP.keepPerCategory(body.id, body.n); await logStaff(me, `Kept ${body.n} products per category (removed ${out.removed})`, Number(body.id)); return res.status(200).json(out); }
          if (body.action === "sp_upload") {
            const m = /^data:image\/(webp|jpeg|png);base64,([A-Za-z0-9+/=]+)$/.exec(String(body.data || ""));
            if (!m) throw new Bad("Send a JPG, PNG or WebP picture.");
            const buf = Buffer.from(m[2], "base64"); if (buf.length > 4 * 1024 * 1024) throw new Bad("4 MB at most (it's made smaller on your phone first).");
            const { putFile } = await import("./_lib/platform.mjs");
            const url = (await putFile(`store-photos/${Number(body.id)}/p${Number(body.i) + 1}.${m[1] === "jpeg" ? "jpg" : m[1]}`, buf, { contentType: `image/${m[1]}` })).url;
            return res.status(200).json(await SP.setPhoto(body.id, body.i, url));
          }
          const out = await SP.aiPhoto(body.id, body.i, { style: String(body.style || "").slice(0, 200), by: me.role === "staff" ? me.name : "Owner" }, FUNCTION_BUDGET_MS() - 2000);
          return res.status(200).json(out);
        } catch (e) { if (e.status) throw new Bad(e.message); throw new Bad(e.message || "That didn't work. Please try again."); }
      }
      // ✨ Proofread the words once before any design is made (no new facts; numbers never change).
      if (body.action === "engine_proof") {
        const { proofWords } = await import("./_lib/review.mjs");
        const r = body.id ? await getRequest(Number(body.id)) : null;
        const result = await proofWords({ r, business: body.business, words: body.words }, 25000);
        if (!result.ok) throw new Bad(result.error);
        return res.status(200).json(result);
      }
      // ✨ Too few words on a design: fuller words from what the customer gave (no new facts).
      if (body.action === "engine_words") {
        const { fullerWords } = await import("./_lib/review.mjs");
        const result = await fullerWords({ business: body.business, what: body.what, words: body.words, purpose: body.purpose }, 20000);
        if (!result.ok) throw new Bad(result.error);
        return res.status(200).json(result);
      }
      // One-page site (Mini website, QR menu): the AI fills the project form from the order.
      if (body.action === "onepage_brief") {
        const { onePageBrief } = await import("./_lib/onepage.mjs");
        const result = await onePageBrief(Number(body.id), FUNCTION_BUDGET_MS() - 2000);
        if (!result.ok) throw new Bad(result.error);
        await logStaff(me, "Filled the one-page site form from the order", Number(body.id));
        return res.status(200).json({ ...result, row: await getRequest(Number(body.id)) });
      }
      // CV maker: the AI drafts a CV (and cover letter) from the order; drafts are kept per order.
      if (/^cv_(get|save|draft)$/.test(body.action || "")) {
        const cvm = await import("./_lib/cv.mjs");
        const r = await getRequest(Number(body.id));
        if (!r) return res.status(404).json({ error: "Not found" });
        const key = `cv:${r.id}`;
        if (body.action === "cv_get") { const m = await getMeta([key]); let cv = null; try { cv = m[key] ? JSON.parse(m[key]) : null; } catch { cv = null; } return res.status(200).json({ cv }); }
        if (body.action === "cv_save") { const cv = cvm.cleanCv(body.cv); await setMeta(key, JSON.stringify(cv)); return res.status(200).json({ ok: true, cv }); }
        const result = await cvm.cvDraft(r, FUNCTION_BUDGET_MS() - 2000);
        if (!result.ok) throw new Bad(result.error);
        await setMeta(key, JSON.stringify(result.cv));
        await logStaff(me, "Drafted a CV with AI", r.id);
        return res.status(200).json(result);
      }
      // 💬 WhatsApp Business setup kit: profile, catalogue, greeting/away, quick replies, labels, link (kept per order).
      if (/^wa_kit(_get|_save|_link|_suggest|_history|_restore)?$|^wa_pic_(ai|set)$/.test(body.action || "")) {
        const wk = await import("./_lib/wakit.mjs");
        const r = await getRequest(Number(body.id));
        if (!r) return res.status(404).json({ error: "Not found" });
        const key = `wakit:${r.id}`;
        // Which service this order is: the whole setup, or the catalogue only ("WhatsApp catalog setup").
        const scope = wk.scopeFor(r);
        const load = async () => { const m = await getMeta([key]); try { return m[key] ? { ...JSON.parse(m[key]), scope } : null; } catch { return null; } };
        if (body.action === "wa_kit_get") { const kit = await load(); return res.status(200).json({ kit, check: kit ? wk.kitCheck(kit) : null, categories: wk.WA_CATEGORIES, limits: wk.WA_LIMITS, facts: wk.FACTS.map(([k, ph]) => [k, ph]) }); }
        // 🖼 Pictures: wa_pic_set stores a picture (a 🎨 card or cover drawn on the phone, or an upload) on an item, the cover
        // or the logo (data empty = remove it); wa_pic_ai makes ✨ an AI photo for item i.
        if (body.action === "wa_pic_set" || body.action === "wa_pic_ai") {
          const prev = await load(); if (!prev) throw new Bad("Write the kit first.");
          const kit = wk.cleanKit(prev), target = String(body.target || "item"), i = Number(body.i);
          if (target === "item" && !kit.catalogue[i]) throw new Bad("That item isn't there any more. Reload the kit.");
          let url = "", usage;
          if (body.action === "wa_pic_ai") {
            let out; try { out = await wk.aiItemPhoto(kit, i, me.role === "staff" ? me.name : "Owner", FUNCTION_BUDGET_MS() - 2000); }
            catch (e) { throw new Bad(e.message || "The AI didn't make a picture. Please try again."); }
            url = out.url; usage = out.usage;
          } else if (body.data) {
            const m = /^data:image\/(webp|jpeg|png);base64,([A-Za-z0-9+/=]+)$/.exec(String(body.data));
            if (!m) throw new Bad("Send a JPG, PNG or WebP picture.");
            const buf = Buffer.from(m[2], "base64"); if (buf.length > 4 * 1024 * 1024) throw new Bad("4 MB at most.");
            const { putFile } = await import("./_lib/platform.mjs");
            url = (await putFile(`wa-pictures/${r.id}/${target}.${m[1] === "jpeg" ? "jpg" : m[1]}`, buf, { contentType: `image/${m[1]}` })).url;
          }
          if (target === "item") { const { photo_price: _old, ...it } = kit.catalogue[i]; kit.catalogue[i] = { ...it, photo: url, photo_kind: body.action === "wa_pic_ai" ? "ai" : body.kind === "card" ? "card" : "own", ...(body.kind === "card" && body.price_shown ? { photo_price: String(body.price_shown).slice(0, 40) } : {}) }; }
          else if (target === "cover" || target === "logo" || target === "status") kit.pictures[target] = url;
          else throw new Bad("Unknown picture.");
          if (!url && target === "item") { delete kit.catalogue[i].photo; delete kit.catalogue[i].photo_kind; }
          const saved = await wk.saveKit(r.id, kit, "edit");
          return res.status(200).json({ ok: true, kit: saved, check: wk.kitCheck(saved), usage });
        }
        if (body.action === "wa_kit_save") { const kit = await wk.saveKit(r.id, wk.applyFacts({ ...(body.kit || {}), scope }), "edit"); return res.status(200).json({ ok: true, kit, check: wk.kitCheck(kit) }); }
        // 🕘 Earlier versions: list, and put one back (the current one is kept as a version too).
        if (body.action === "wa_kit_history") return res.status(200).json({ versions: wk.historyList(await wk.kitHistory(r.id)) });
        if (body.action === "wa_kit_restore") {
          const hist = await wk.kitHistory(r.id), v = hist[Number(body.n)];
          if (!v) throw new Bad("That version isn't there any more.");
          const kit = await wk.saveKit(r.id, wk.applyFacts({ ...v.kit, scope }), "restore");
          await logStaff(me, "Restored an earlier WhatsApp kit version", r.id);
          return res.status(200).json({ ok: true, kit, check: wk.kitCheck(kit), versions: wk.historyList(await wk.kitHistory(r.id)) });
        }
        if (body.action === "wa_kit_link") {
          // The customer's own form for what we don't know (hours, prices, payment details…). Sent by you on WhatsApp.
          // body.guide: the do-it-yourself guide (every finished text with Copy buttons) instead of the details form.
          const kit = wk.cleanKit((await load()) || { scope });
          if (body.guide) kit.customer.guide_at = new Date().toISOString(); else kit.customer.sent_at = new Date().toISOString();
          await setMeta(key, JSON.stringify(kit));
          const { SITE_URL } = await import("../site.config.mjs");
          return res.status(200).json({ url: `${SITE_URL}/${body.guide ? "wa-guide" : "wa-details"}?t=${wk.formToken(r.id)}`, kit: wk.cleanKit(kit) });
        }
        if (body.action === "wa_kit_suggest") {
          const field = ["wa_about", "wa_desc", "wa_greeting", "wa_away", "hours"].includes(body.field) ? body.field : "";
          if (!field) throw new Bad("No suggestions for that box.");
          const kit = wk.cleanKit((await load()) || {});
          const { suggestFor } = await import("./_lib/suggest.mjs");
          const out = await suggestFor(field, { business: kit.profile.name || r.business || (r.chat_ideas || {}).business_name || "", sell: kit.profile.description || kit.profile.about || (r.chat_ideas || {}).what_they_do || "",
            notes: String(r.details || "").slice(0, 600), services: kit.catalogue.map((x) => ({ name: x.name })), for: "WhatsApp Business setup", [field]: String(body.current || "") }, 20000);
          if (!out.ok) throw new Bad(out.error);
          return res.status(200).json({ options: out.options });
        }
        const mode = body.mode === "rewrite" ? "rewrite" : "fill";
        const prevKit = await load();
        const result = await wk.waKitDraft(r, FUNCTION_BUDGET_MS() - 2000, prevKit, mode);
        if (!result.ok) throw new Bad(result.error);
        await wk.saveKit(r.id, result.kit, mode === "rewrite" ? "rewrite" : "ai", prevKit);
        await logStaff(me, scope === "catalog" ? "Drafted a WhatsApp catalogue with AI" : "Drafted a WhatsApp Business setup kit with AI", r.id);
        return res.status(200).json({ ...result, check: wk.kitCheck(result.kit) });
      }
      // Logo ideas for the Design studio: 3 original SVG logos from a short brief (nothing is saved).
      if (body.action === "logo_ideas") {
        const result = await logoIdeas(body.brief || {}, FUNCTION_BUDGET_MS() - 2000);
        if (!result.ok) throw new Bad(result.error);
        return res.status(200).json(result);
      }
      if (body.action === "design") {
        const id = Number(body.id);
        if (!Number.isInteger(id)) throw new Bad("Missing id");
        const result = await generateDesign(id, undefined, body.note);
        if (!result.ok) throw new Bad(result.error);
        return res.status(200).json(await getRequest(id));
      }
      // Screenshots of the look the customer likes (you take them from the sites they named): the AI design reads them.
      if (body.action === "design_ref_add" || body.action === "design_ref_remove") {
        const id = Number(body.id);
        if (!Number.isInteger(id)) throw new Bad("Missing id");
        const row = await getRequest(id);
        if (!row) return res.status(404).json({ error: "Not found" });
        let refs = row.design_refs || [];
        if (body.action === "design_ref_remove") refs = refs.filter((r) => r.url !== body.url);
        else {
          if (refs.length >= MAX_DESIGN_REFS) throw new Bad(`Up to ${MAX_DESIGN_REFS} screenshots. Remove one first.`);
          const type = String(body.type || "");
          if (!["image/jpeg", "image/png", "image/webp"].includes(type)) throw new Bad("Upload a screenshot (JPG, PNG or WebP)");
          const buf = Buffer.from(String(body.data || ""), "base64");
          if (!buf.length || buf.length > 4 * 1024 * 1024) throw new Bad("That picture is too big (max 4 MB)");
          const name = String(body.name || "screenshot").replace(/[^\w.\- ]+/g, "_").slice(0, 60) || "screenshot";
          const { url } = await putFile(`design-refs/${id}/${name}`, buf, { contentType: type });
          refs = [...refs, { url, name }];
        }
        await setDesignRefs(id, refs);
        return res.status(200).json(await getRequest(id));
      }
      if (body.action === "design_clear" || body.action === "design_option") {
        const id = Number(body.id);
        if (!Number.isInteger(id)) throw new Bad("Missing id");
        const result = await changeDesignOptions(id, body.action === "design_clear" ? "clear" : String(body.op || ""), String(body.option || ""));
        if (!result.ok) throw new Bad(result.error);
        return res.status(200).json(await getRequest(id));
      }
      if (body.action === "session") {
        // Only with the real password (not with another session), so a stolen token can't renew itself forever.
        if (/^s[12]\./.test(String(req.headers.authorization || "").replace(/^Bearer\s+/i, ""))) throw new Bad("Log in with your password");
        if (me.role === "staff") return res.status(200).json({ token: staffSessionToken(me.row, SESSION_DAYS), days: SESSION_DAYS });
        return res.status(200).json({ token: makeSession(), days: SESSION_DAYS });
      }
      // Staff accounts (owner only).
      if (String(body.action || "").startsWith("staff_")) {
        if (me.role !== "owner") return res.status(403).json({ error: NOT_ALLOWED });
        const st = await import("./_lib/staff.mjs");
        try {
          if (body.action === "staff_list") return res.status(200).json({ staff: await st.listStaff(), log: await st.staffLog(100), perms: st.PERMS, presets: st.PRESETS });
          if (body.action === "staff_add") {
            const out = await st.addStaff(body.staff || {});
            let inv = null;
            if (out.invite_token) inv = await sendInvite(out.staff, out.invite_token);
            return res.status(200).json({ ...out, invite_token: undefined, invite_link: inv?.link || null, emailed: inv?.emailed || false, staff_list: await st.listStaff() });
          }
          if (body.action === "staff_update") return res.status(200).json({ staff: await st.updateStaff(body.staff_id, body.staff || {}) });
          if (body.action === "staff_reset") { const out = await st.resetStaffPassword(body.staff_id); return res.status(200).json({ ...out, staff_list: await st.listStaff() }); }
          if (body.action === "staff_delete") return res.status(200).json({ staff: await st.deleteStaff(body.staff_id) });
        } catch (e) { throw new Bad(e.message); }
        throw new Bad("Unknown action");
      }
      if (body.action === "assistant") {
        const raw = Array.isArray(body.messages) ? body.messages.slice(-20) : [];
        const msgs = [];
        for (const m of raw) {
          if (!m || (m.role !== "user" && m.role !== "assistant") || typeof m.content !== "string" || !m.content.trim()) continue;
          const content = m.content.trim().slice(0, 4000);
          const att = m.role === "user" ? assistantFiles(m.files) : { images: [], text: "" };
          const full = content + att.text;
          if (msgs.length && msgs[msgs.length - 1].role === m.role) { msgs[msgs.length - 1].content += "\n" + full; msgs[msgs.length - 1].images.push(...att.images); }
          else msgs.push({ role: m.role, content: full, images: att.images });
        }
        // Pictures and PDFs cost the AI the most: keep only the newest 4 across the conversation.
        let keep = 4;
        for (let i = msgs.length - 1; i >= 0; i--) { msgs[i].images = keep > 0 ? msgs[i].images.slice(-keep) : []; keep -= msgs[i].images.length; }
        while (msgs.length && msgs[0].role !== "user") msgs.shift();
        if (!msgs.length || msgs[msgs.length - 1].role !== "user") throw new Bad("Ask a question");
        await ensureAiBackup();
        const provider = pickProvider();
        if (!provider) throw new Bad("No AI key is set in Netlify (GEMINI_API_KEY or ANTHROPIC_API_KEY)");
        const id = Number.isInteger(Number(body.id)) && Number(body.id) > 0 ? Number(body.id) : null;
        try {
          const out = await provider.call(provider.start(msgs), await assistantSystem(id, me), [], FUNCTION_BUDGET_MS() - 3000, { maxTokens: 1500, attemptMs: FUNCTION_BUDGET_MS() - 5000 });
          return res.status(200).json({ reply: (out.text || "").trim() || "Sorry, I couldn't answer that. Try asking another way." });
        } catch (e) {
          console.error("admin assistant failed", e.code, e.message);
          throw new Bad(friendlyAiError(e));
        }
      }
      if (body.action === "notices" || body.action === "notice_save" || body.action === "notice_delete") {
        try {
          if (body.action === "notice_save") await saveNotice(body.notice || {});
          if (body.action === "notice_delete") await deleteNotice(String(body.noticeId || ""));
        } catch (e) { throw new Bad(e.message); }
        return res.status(200).json({ notices: await noticesForAdmin(), kinds: NOTICE_KINDS });
      }
      if (body.action === "email_usage") return res.status(200).json({ usage: await emailUsage(14), refused: await listRefused(50) });
      if (body.action === "email_resend" || body.action === "email_refused_remove") {
        let result = null;
        if (body.action === "email_resend") result = await resendRefused(body.all ? "all" : [Number(body.emailId)]);
        else await removeRefused(body.emailId);
        return res.status(200).json({ result, usage: await emailUsage(14), refused: await listRefused(50) });
      }
      // A customer's website reviews, from admin (same as the owner's Manage link, plus Delete). Republishes a live site.
      if (body.action === "site_reviews" || body.action === "site_review_set") {
        const id = Number(body.id);
        if (!Number.isInteger(id) || id <= 0) throw new Bad("Missing id");
        const { listReviews, setReviewStatuses, deleteReview } = await import("./_lib/reviews.mjs");
        let republished = null;
        if (body.action === "site_review_set") {
          const st = String(body.status || "");
          const changed = st === "delete" ? await deleteReview(id, body.reviewId) : (await setReviewStatuses(id, { [Number(body.reviewId)]: st })).length > 0;
          const h = (await getRequest(id))?.hosting || {};
          if (changed && h.project && !h.pausedAt) {
            const { publish } = await import("./_lib/golive.mjs");
            republished = await publish(id, { force: true }).then(() => true).catch((e) => e.message);
          }
        }
        return res.status(200).json({ reviews: await listReviews(id, 100), republished });
      }
      if (body.action === "reviews" || body.action === "review_set") {
        const { listReviews, setReviewStatuses, OUR_ID } = await import("./_lib/reviews.mjs");
        if (body.action === "review_set") await setReviewStatuses(OUR_ID, { [Number(body.reviewId)]: String(body.status || "") });
        const { tagsLine } = await import("./_lib/review-tags.mjs");
        return res.status(200).json({ reviews: (await listReviews(OUR_ID, 100)).map((r) => ({ ...r, tags_line: tagsLine(r.tags) })) });
      }
      if (body.action === "manage_link") {
        const id = Number(body.id);
        if (!Number.isInteger(id)) throw new Bad("Missing id");
        const { manageLink, revokeManage } = await import("./_lib/manage.mjs");
        if (body.revoke === true) { const row = await revokeManage(id, me?.name || "Owner"); return row ? res.status(200).json({ ok: true, row: await getRequest(id) }) : res.status(404).json({ error: "Not found" }); }
        const link = await manageLink(id, { renew: body.renew === true, by: me?.name || "Owner" });
        return link ? res.status(200).json({ ...link, row: await getRequest(id) }) : res.status(404).json({ error: "Not found" });
      }
      if (body.action === "paystack_link") {
        const id = Number(body.id);
        if (!Number.isInteger(id)) throw new Bad("Missing id");
        const link = await paystackConnectLink(id);
        return link ? res.status(200).json({ ...link, row: await getRequest(id) }) : res.status(404).json({ error: "Not found" });
      }
      if (body.action === "greetings" || body.action === "greetings_save" || body.action === "greetings_email") {
        try {
          if (body.action === "greetings_save") await saveConfig(body.changes);
          if (body.action === "greetings_email") await queueEmails(String(body.key || ""));
        } catch (e) { throw new Bad(e.message); }
        const list = occurrences(await getConfig());
        for (const o of list) o.email = await emailStatus(o.key);
        return res.status(200).json({ festivals: list, audience: (await audience()).length, per_day: GREETING_EMAILS_PER_DAY, can_email: customerEmailConfigured() });
      }
      if (["changes", "change_mark", "change_add", "change_ai_plan", "change_ai_apply", "change_ai_undo", "change_ai_send", "change_ai_sent", "site_stats", "report_send", "report_toggle"].includes(body.action)) {
        const id = Number(body.id);
        if (!Number.isInteger(id) || id <= 0) throw new Bad("Missing id");
        const row = await getRequest(id);
        if (!row) return res.status(404).json({ error: "Not found" });
        if (body.action === "changes") return res.status(200).json({ link: await changeLink(id), free_until: freeUntil(row), changes: await listChanges(id, 20) });
        // A request the customer sent on WhatsApp: type it in here so it's kept with the others (and AI can do it).
        if (body.action === "change_add") {
          try { await addChange(row, body.body, [], { quiet: true }); } catch (e) { throw new Bad(e.message); }
          return res.status(200).json({ link: await changeLink(id), free_until: freeUntil(row), changes: await listChanges(id, 20) });
        }
        // "Do it with AI": plan (nothing changes yet), apply (site updated + customer told), undo.
        if (body.action.startsWith("change_ai_")) {
          const { planChange, applyChange, undoChange, sendChangePreview, markPreviewSent } = await import("./_lib/ai-change.mjs");
          const cid = Number(body.change_id);
          try {
            let out = {};
            if (body.action === "change_ai_plan") out.plan = await planChange(id, cid);
            else if (body.action === "change_ai_apply") out = await applyChange(id, cid, { tell: body.tell !== false });
            else if (body.action === "change_ai_send") out = await sendChangePreview(id, cid);
            else if (body.action === "change_ai_sent") out = { url: await markPreviewSent(id, cid) };
            else out = await undoChange(id, cid);
            return res.status(200).json({ ...out, changes: await listChanges(id, 20) });
          } catch (e) {
            if (e.status === 404) return res.status(404).json({ error: "Not found" });
            throw new Bad(e.message);
          }
        }
        if (body.action === "change_mark") {
          const c = await markChange(id, Number(body.change_id), { done: Boolean(body.done), note: body.note });
          if (!c) return res.status(404).json({ error: "Not found" });
          return res.status(200).json({ change: c, changes: await listChanges(id, 20) });
        }
        if (body.action === "report_toggle") {
          await saveHosting(id, { reportsOff: body.off ? new Date().toISOString() : null });
          return res.status(200).json({ row: await getRequest(id) });
        }
        const to = new Date(Date.now() + 3600 * 1000);
        const from = new Date(to.getTime() - 29 * 86400000);
        const s = await siteSummary(id, from.toISOString().slice(0, 10), to.toISOString().slice(0, 10));
        if (body.action === "site_stats") return res.status(200).json({ stats: s, tracking: Boolean(row.hosting?.statsKey) });
        const email = customerEmail(row);
        if (!email) throw new Bad("This customer has no email address. Add one under Edit customer details.");
        if (!customerEmailConfigured()) throw new Bad("Emailing customers isn't set up yet.");
        await sendCustomerEmail(email, `Your website in the last 30 days: ${s.visitors} visitor${s.visitors === 1 ? "" : "s"}`, reportHtml(row, s, "the last 30 days"));
        return res.status(200).json({ ok: true, to: email });
      }
      if (body.action === "shop_settings" || body.action === "shop_orders") {
        const id = Number(body.id);
        if (!Number.isInteger(id) || id <= 0) throw new Bad("Missing id");
        if (body.action === "shop_orders") return res.status(200).json({ orders: await listOrders(id, 20) });
        try {
          const row = await setShopPayments(id, { secretKey: body.secretKey, deliveryFee: body.deliveryFee, notify: body.notify, remove: Boolean(body.remove),
            paystackOn: body.paystackOn, flwOn: body.flwOn, flwRemove: Boolean(body.flwRemove), transfer: body.transfer, delivery: body.delivery,
            accounts: body.accounts, accountsOn: body.accountsOn, google: body.google, manageOn: body.manageOn });
          return res.status(200).json({ row, orders: await listOrders(id, 20) });
        } catch (e) { throw new Bad(e.message); }
      }
      // The store owner's own login for My store (/mystore): create, reset (temporary password), switch off/on, rename, remove.
      if (body.action === "store_logins_all") {
        const sa = await import("./_lib/storeaccounts.mjs");
        return res.status(200).json({ logins: await sa.allOwnerLogins() });
      }
      // Staff & sales records and the Branches add-on: only you switch them on/off per store (and set the branch limit).
      // Order desk: the order's folder (designs for approval, final files), the approval link and the delivery link.
      if (/^desk_(file|file_remove|approval|deliver|changes|src|corrections|final_from|edit|tidy)$/.test(body.action || "")) {
        const L = await import("./_lib/desk-links.mjs");
        const id = Number(body.id), by = me?.name || "Owner";
        if (body.override_unpaid && me?.role !== "owner") return res.status(403).json({ error: "Only the owner can deliver before payment." });
        try {
          if (body.action === "desk_file") {
            const f = await L.addFile(id, String(body.kind || ""), { name: body.name, data: body.data, part: body.part, option: body.option, brand: body.brand, group: body.group, page: body.page, src: body.src, src_back: body.src_back, size: body.size, for_part: body.for_part, pkg: body.pkg }, by);
            // From the editor: the checklist result goes into the order's history (and what you confirmed anyway).
            if (body.checklist) await (await import("./_lib/desk.mjs")).addHistory(id, { what: "checklist", by, text: `Checklist for ${f.name}: ${String(body.checklist).slice(0, 300)}` });
            return res.status(200).json({ file: f, row: await getRequest(id) });
          }
          // 🧠 The order's remembered corrections: list, add your own, remove one, or apply them all to a design (its file).
          if (body.action === "desk_corrections") {
            const r0 = await getRequest(id); if (!r0) return res.status(404).json({ error: "Not found" });
            let list = Array.isArray(r0.desk?.corrections) ? r0.desk.corrections : [];
            if (body.add) { list = L.remember(r0, String(body.add), by); await (await import("./_lib/desk.mjs")).setDesk(id, { corrections: list }); }
            if (body.remove != null) { list = list.filter((_, k) => k !== Number(body.remove)); await (await import("./_lib/desk.mjs")).setDesk(id, { corrections: list }); }
            if (body.apply && body.data && typeof body.data === "object") {
              if (!list.length) return res.status(409).json({ error: "No corrections remembered for this order yet." });
              const C = await import("./_lib/design-changes.mjs");
              const out = await C.makeChanges({ data: body.data, request: "Apply these corrections the customer already asked for on another design of the same order (only where they fit this design):\n" + list.map((c) => "- " + c.text).join("\n"), order: r0 }, FUNCTION_BUDGET_MS() - 2000);
              await logStaff(me, "Applied the order's remembered corrections to a design", id);
              return res.status(200).json({ ...out, corrections: list });
            }
            return res.status(200).json({ corrections: list });
          }
          // The design by its address first (positions shift when files are removed), else by its number.
          function pickDesign(r0, b) { const list = r0?.desk?.files?.design || []; if (b.final) { const fl = r0?.desk?.files?.final || [], pt = String(b.part || ""); return fl.filter((x) => x.src && (b.url ? x.url === String(b.url) : true) && (!pt || x.part === pt || (!x.part && /^flyer$/i.test(pt)))).pop(); } return (b.url && list.find((x) => x.url === String(b.url))) || list[Number(b.i)]; }
          // ✏️ One more correction, in words, on a design (the changed version): no editor needed. Remembered for the order
          // only when it's the customer's own (from_customer); your own fixes and the check's fixes are not.
          if (body.action === "desk_edit") {
            const r0 = await getRequest(id); if (!r0) return res.status(404).json({ error: "Not found" });
            if (!body.data || typeof body.data !== "object" || !Array.isArray(body.data.objects)) return res.status(400).json({ error: "No design to change." });
            const C = await import("./_lib/design-changes.mjs");
            const out = await C.makeChanges({ data: body.data, request: String(body.text || ""), order: r0 }, FUNCTION_BUDGET_MS() - 2000);
            if (body.remember) await (await import("./_lib/desk.mjs")).setDesk(id, { corrections: L.remember(r0, String(body.text || ""), by) });
            await logStaff(me, "AI corrected a design in words", id);
            return res.status(200).json(out);
          }
          // 📦 Their choice (a design for approval) copied into Final files, at full size, on the server.
          if (body.action === "desk_final_from") {
            const r0 = await getRequest(id), f = pickDesign(r0, body);
            if (!f) return res.status(404).json({ error: "Design not found." });
            const { readStoredFile } = await import("./_lib/platform.mjs"), buf = await readStoredFile(f.url);
            if (!buf) return res.status(404).json({ error: "The design file is missing." });
            const base = String(r0.business || r0.name || "design").replace(/\W+/g, "-").toLowerCase(), ext = (/\.(\w+)$/.exec(f.name) || [0, "jpg"])[1];
            const name = `${base}-${String(f.part || f.for_part || String(body.part || "").slice(0, 40) || "design").toLowerCase().replace(/\W+/g, "-")}-final.${ext}`;
            // Already there from this same design → nothing to do. From an older version → the new one replaces it.
            const had = (r0.desk?.files?.final || []).find((x) => x.name === name);
            if (had && (had.from_url === f.url || (!had.from_url && !body.replace))) return res.status(200).json({ row: r0, already: true });
            await L.addFile(id, "final", { name, data: Buffer.from(buf).toString("base64"), from_url: f.url }, by);
            return res.status(200).json({ row: await getRequest(id) });
          }
          // ⭐ The chosen design's editable file (to finish it, animate it or make their changes): staff only.
          if (body.action === "desk_src") {
            const r0 = await getRequest(id), f = pickDesign(r0, body);
            if (!f) return res.status(404).json({ error: "Design not found." });
            if (!f.src) return res.status(409).json({ error: "This design was sent before its editable file was kept: make it again in the editor." });
            const { getPrivateFile } = await import("./_lib/platform.mjs"), raw = await getPrivateFile(f.src);
            if (!raw) return res.status(404).json({ error: "The design's editable file is missing." });
            let back = null; if (f.src_back) { try { const rb = await getPrivateFile(f.src_back); if (rb) back = JSON.parse(Buffer.from(rb.data || rb).toString("utf8")); } catch { back = null; } }
            return res.status(200).json({ data: JSON.parse(Buffer.from(raw.data || raw).toString("utf8")), back, size: f.src_size || "", name: f.option || f.name, brand: f.brand || null });
          }
          // ✏️ Make the customer's changes on a design that has its editable file (the result opens in the editor to check).
          if (body.action === "desk_changes") {
            const r0 = await getRequest(id), f = pickDesign(r0, body);
            if (!f) return res.status(404).json({ error: "Design not found." });
            if (!f.src) return res.status(409).json({ error: "This design was added before changes could be made automatically: open it in 🎨 design and change it there." });
            const { getPrivateFile } = await import("./_lib/platform.mjs"), raw = await getPrivateFile(f.src);
            if (!raw) return res.status(404).json({ error: "The design's editable file is missing." });
            const data = JSON.parse(Buffer.from(raw.data || raw).toString("utf8"));
            const C = await import("./_lib/design-changes.mjs");
            const out = await C.makeChanges({ data, request: String(body.text || r0.desk?.reply?.request || r0.desk?.reply?.text || ""), order: r0 }, FUNCTION_BUDGET_MS() - 2000);
            if (body.text) await (await import("./_lib/desk.mjs")).setDesk(id, { corrections: L.remember(r0, String(body.text), by) }); // remembered for the order's other designs
            await logStaff(me, "AI made a customer's changes (to check)", id);
            return res.status(200).json({ ...out, size: f.src_size || "", title: `${r0.business || r0.name} · ${f.option || f.name} (changes)` });
          }
          // 🧹 Keep only the files listed (by position); the rest leave the list. Final files or old design options.
          if (body.action === "desk_tidy") {
            const kind = body.kind === "design" ? "design" : "final", keep = new Set((Array.isArray(body.keep) ? body.keep : []).map(Number));
            if (!keep.size) return res.status(400).json({ error: "Choose what to keep first." });
            await L.removeWhere(id, kind, (_, i) => !keep.has(i), by);
            return res.status(200).json({ row: await getRequest(id) });
          }
          if (body.action === "desk_file_remove") { await L.removeFile(id, String(body.kind || ""), body.i, by); return res.status(200).json({ row: await getRequest(id) }); }
          if (body.action === "desk_approval") { const out = await L.sendForApproval(id, by); await logStaff(me, "Sent a design for approval", id); return res.status(200).json(out); }
          const out = await L.sendDelivery(id, by, { override: Boolean(body.override_unpaid), reason: body.override_reason, days: body.days });
          await logStaff(me, "Sent the download link", id);
          return res.status(200).json(out);
        } catch (e) { return res.status(e.status || 400).json({ error: e.message, ...(e.status === 409 && /Not paid/.test(e.message) ? { unpaid: true } : {}) }); }
      }
      // Order desk: quick replies, missing items, saved brand, notes (WhatsApp reminders sent by you).
      if (/^desk_(replies|replies_save|info|have|brand|note|row)$/.test(body.action || "")) {
        const C = await import("./_lib/desk-care.mjs"), D = await import("./_lib/desk.mjs");
        const by = me?.name || "Owner";
        try {
          if (body.action === "desk_replies") return res.status(200).json({ replies: await C.getReplies(), defaults: C.DEFAULT_REPLIES });
          if (body.action === "desk_replies_save") return res.status(200).json({ replies: await C.saveReplies(body.replies) });
          const id = Number(body.id), r = await getRequest(id);
          if (!r) return res.status(404).json({ error: "Not found" });
          // 🔄 The order as it is now (after a video finished on the server, say).
          if (body.action === "desk_row") return res.status(200).json({ row: await getRequest(id) });
          if (body.action === "desk_info") { const brand = await C.getBrand(r); return res.status(200).json({ missing: C.missingItems({ ...r, brand }), brand, key: C.brandKey(r) }); }
          if (body.action === "desk_have") { await C.setHave(id, String(body.key), body.on !== false, by); const fresh = await getRequest(id); return res.status(200).json({ row: fresh, missing: C.missingItems({ ...fresh, brand: await C.getBrand(fresh) }) }); }
          if (body.action === "desk_brand") {
            const input = body.from_order ? { ...C.brandFromOrder(r), ...(body.brand || {}) } : body.brand || {};
            return res.status(200).json({ brand: await C.saveBrand(r, input) });
          }
          // desk_note: something you did by WhatsApp (missing-items reminder, payment reminder, review request), on the history.
          const kind = ["missing", "remind", "review", "reply"].includes(body.kind) ? body.kind : "reply";
          await D.addHistory(id, { what: kind, by, text: String(body.text || "").slice(0, 300) || "WhatsApp message sent" });
          if (kind === "review") await D.setDesk(id, { review_asked: new Date().toISOString() });
          if (kind === "missing") await D.setDesk(id, { waiting: true, waiting_since: new Date().toISOString(), missing_sent: new Date().toISOString() });
          return res.status(200).json({ row: await getRequest(id) });
        } catch (e) { return res.status(e.status || 400).json({ error: e.message }); }
      }
      // Order desk: alerts settings, failures, backups, and the AI helper (it never sends anything to a customer).
      if (/^desk_(alerts|alerts_save|failures|backups|ai)$/.test(body.action || "")) {
        try {
          if (body.action === "desk_ai") {
            const A = await import("./_lib/desk-ai.mjs");
            const order = Number(body.id) ? await getRequest(Number(body.id)) : null;
            if (body.usage) return res.status(200).json({ usage: await A.helperUsage() });
            const out = await A.tidyMessage({ message: body.message, order }, FUNCTION_BUDGET_MS() - 2000);
            await logStaff(me, "AI helper: tidied a customer message", order?.id || null);
            return res.status(200).json(out);
          }
          if (me?.role !== "owner") return res.status(403).json({ error: NOT_ALLOWED });
          const AL = await import("./_lib/alerts.mjs");
          if (body.action === "desk_alerts") return res.status(200).json({ alerts: await AL.alertSettings(), types: AL.ALERT_TYPES });
          if (body.action === "desk_alerts_save") return res.status(200).json({ alerts: await AL.saveAlertSettings(body.alerts || {}) });
          if (body.action === "desk_failures") { if (body.seen) await AL.markFailuresSeen(); return res.status(200).json(await AL.recentFailures(Number(body.days) || 7)); }
          const B = await import("./_lib/backup.mjs");
          if (body.run) return res.status(200).json({ made: await B.dailyLocalBackup(new Date(), Number((await getSettings()).backup_keep_days) || 14), ...(await B.listLocalBackups()) });
          return res.status(200).json(await B.listLocalBackups());
        } catch (e) { return res.status(e.status || 400).json({ error: e.message }); }
      }
      // A store customer's own "Refunds and returns" page (from the template in Policies & notices).
      if (body.action === "store_refund_save") {
        if (me?.role !== "owner") return res.status(403).json({ error: NOT_ALLOWED });
        try { return res.status(200).json(await (await import("./_lib/policies.mjs")).saveStoreRefund(body.id, body)); }
        catch (e) { return res.status(e.status || 400).json({ error: e.message }); }
      }
      // 💬 WhatsApp log (every wa.me message opened in admin) and cost settings (owner).
      if (/^wa_(log|get|save)$/.test(body.action || "")) {
        const W = await import("./_lib/walog.mjs");
        try {
          if (body.action === "wa_log") {
            const cat = String(body.category || "service");
            await W.logWa({ requestId: Number(body.id) || null, to: body.to, category: cat, kind: body.kind, by: me?.name || "Owner" });
            return res.status(200).json({ ok: true, marketing_ok: cat === "marketing" ? await W.marketingAllowed(body.to) : true });
          }
          if (me?.role !== "owner") return res.status(403).json({ error: NOT_ALLOWED });
          if (body.action === "wa_save") await W.saveWaSettings(body.settings || {});
          return res.status(200).json({ settings: await W.waSettings(), usage: await W.monthUsage(), log: await W.recentLog(100), categories: W.CATEGORIES });
        } catch (e) { return res.status(e.status || 400).json({ error: e.message }); }
      }
      // 🧾 Money: transactions by customer and date, monthly summary, yearly CSV / PDF, VAT setting (owner).
      if (/^acc_/.test(body.action || "")) {
        const A = await import("./_lib/accounts.mjs");
        const year = Number(body.year) || Number(new Date(Date.now() + 3600e3).toISOString().slice(0, 4));
        try {
          if (body.action === "acc_get") return res.status(200).json({ tax: await A.taxSettings(), note: A.E_INVOICE_NOTE, numbering_from: String(await A.numberingFrom()).slice(0, 10) });
          if (body.action === "acc_tax_save") { if (me?.role !== "owner") return res.status(403).json({ error: NOT_ALLOWED }); return res.status(200).json({ tax: await A.saveTax(body.tax || {}), note: A.E_INVOICE_NOTE }); }
          if (body.action === "acc_tx") return res.status(200).json({ rows: (await A.transactions(body)).slice(0, 1000) });
          if (body.action === "acc_summary") return res.status(200).json(await A.monthlySummary(year));
          if (body.action === "acc_csv") {
            const rows = await A.transactions(body.from || body.to ? body : { from: `${year}-01-01`, to: `${year}-12-31` });
            const cols = [["date", "Date"], ["type", "Type"], ["number", "Number"], ["ref", "Order"], ["customer", "Customer"], ["service", "Service"], ["amount", "Amount (NGN)"], ["vat", "VAT inside (NGN)"], ["method", "Method"], ["note", "Reference / note"]];
            if (body.kind === "summary") { const s = await A.monthlySummary(year); return res.status(200).json({ csv: A.toCsv(s.months, [["month", "Month"], ["invoiced", "Invoiced"], ["vat", "VAT inside"], ["received", "Received"], ["refunds", "Refunds"], ["net", "Net received"], ["credit_notes", "Credit notes"]]), name: `sirraddo-monthly-summary-${year}.csv` }); }
            return res.status(200).json({ csv: A.toCsv(rows.slice().reverse(), cols), name: body.from ? `sirraddo-transactions-${body.from}-to-${body.to || "now"}.csv` : `sirraddo-records-${year}.csv` });
          }
          if (/^acc_(profit|pl|costs|order_profit|exp_|fees_save)/.test(body.action)) {
            const P = await import("./_lib/profit.mjs");
            if (body.action === "acc_fees_save") { if (me?.role !== "owner") return res.status(403).json({ error: NOT_ALLOWED }); return res.status(200).json({ fees: await P.saveFeeSettings(body.fees || {}) }); }
            if (body.action === "acc_costs") { const row = await P.setCosts(body.id, body.costs); return res.status(200).json({ row, profit: P.orderProfit(row, await P.feeSettings()) }); }
            if (body.action === "acc_order_profit") { const row = await getRequest(Number(body.id)); if (!row) return res.status(404).json({ error: "Not found" }); return res.status(200).json({ profit: P.orderProfit(row, await P.feeSettings()), types: P.COST_TYPES }); }
            if (body.action === "acc_exp_add") { await P.addExpense(body.expense || {}, me?.name || "Owner"); return res.status(200).json({ rows: await P.listExpenses(body) }); }
            if (body.action === "acc_exp_delete") { await P.deleteExpense(body.expense_id); return res.status(200).json({ rows: await P.listExpenses(body) }); }
            if (body.action === "acc_exp_list") {
              const rows = await P.listExpenses(body);
              if (body.csv) return res.status(200).json({ csv: A.toCsv(rows.slice().reverse(), [["day", "Date"], ["category", "Category"], ["amount", "Amount (NGN)"], ["note", "Note"], ["request_id", "Order id"], ["created_by", "Added by"]]), name: `sirraddo-expenses-${year}.csv` });
              return res.status(200).json({ rows, categories: P.EXPENSE_CATS, fees: await P.feeSettings() });
            }
            if (body.action === "acc_profit") {
              const r = await P.profitReport(year);
              if (body.csv) return res.status(200).json({ csv: A.toCsv(r.orders, [["month", "Month"], ["ref", "Order"], ["customer", "Customer"], ["service", "Service"], ["income", "Money in (NGN)"], ["total_costs", "Costs (NGN)"], ["profit", "Profit (NGN)"], ["margin", "Margin %"]]), name: `sirraddo-profit-per-order-${year}.csv` });
              return res.status(200).json(r);
            }
            if (body.action === "acc_pl") {
              const r = await P.profitAndLoss(year);
              if (body.csv) return res.status(200).json({ csv: A.toCsv([...r.months, { month: "Total", ...r.total }], [["month", "Month"], ["income", "Money in (NGN)"], ["order_costs", "Order costs"], ["expenses", "Expenses"], ["ad_spend", "Ad spend"], ["profit", "Profit (NGN)"]]), name: `sirraddo-profit-and-loss-${year}.csv` });
              return res.status(200).json(r);
            }
          }
          if (body.action === "acc_pdf") return res.status(200).json({ pdf: (await A.yearPdf(year)).toString("base64"), name: `sirraddo-records-${year}.pdf` });
          return res.status(400).json({ error: "Unknown action" });
        } catch (e) { return res.status(e.status || 400).json({ error: e.message }); }
      }
      // 📝 Order agreement (scope): status and the private link to accept it (for bank transfers).
      if (body.action === "scope_status") {
        const r = await getRequest(Number(body.id));
        if (!r) return res.status(404).json({ error: "Not found" });
        const S = await import("./_lib/scope.mjs");
        const st = await S.scopeStatus(r);
        const row = st.needed ? await ensureDocToken(r.id) : r;
        return res.status(200).json({ ...st, link: st.needed ? `${(process.env.SITE_URL || process.env.URL || "https://www.sirraddo.com.ng").replace(/\/$/, "")}/agree?t=${row.doc_token}` : null, text: st.needed ? (await S.buildScope(r)).text : "" });
      }
      // 🛡 Data protection (owner): requests, retention, breach log, compliance checklist, AI features, store agreements.
      if (/^dp_/.test(body.action || "")) {
        if (me?.role !== "owner") return res.status(403).json({ error: NOT_ALLOWED });
        const D = await import("./_lib/dataprotect.mjs");
        const by = me?.name || "Owner";
        const all = async () => ({ settings: await D.dpSettings(), requests: await D.listRequests(), breaches: await D.listBreaches(), due: await D.savedDue(),
          kinds: D.KINDS, steps: D.BREACH_STEPS, ai: D.AI_FEATURES, statuses: D.REG_STATUSES });
        try {
          switch (body.action) {
            case "dp_get": return res.status(200).json(await all());
            case "dp_save": await D.saveDp(body.settings || {}); return res.status(200).json(await all());
            case "dp_request_update": await D.updateRequest(body.id, body, by); return res.status(200).json(await all());
            case "dp_find": return res.status(200).json({ records: await D.findRecords(body) });
            case "dp_export": return res.status(200).json(await D.exportRecords((body.ids || []).map(Number)));
            case "dp_erase": { const out = await D.eraseRecords((body.ids || []).map(Number), by, "customer request"); await logStaff(me, `Data request: erased ${out.deleted} deleted, ${out.kept_for_tax} kept for tax`, null); return res.status(200).json(out); }
            case "dp_retention_check": { const due = await D.retentionDue(); await (await import("./_lib/store.mjs")).setMeta("retention_due", JSON.stringify(due)); return res.status(200).json(await all()); }
            case "dp_retention_approve": { const out = await D.approveRetention(String(body.group || ""), by); await logStaff(me, `Retention: approved ${out.group} (${out.done})`, null); return res.status(200).json({ ...(await all()), done: out }); }
            case "dp_breach_save": await D.saveBreach(body.breach || {}); return res.status(200).json(await all());
            case "dp_dpa_link": return res.status(200).json(await D.dpaLink(body.id));
            default: return res.status(400).json({ error: "Unknown action" });
          }
        } catch (e) { return res.status(e.status || 400).json({ error: e.message }); }
      }
      // 📜 Policies & notices (owner): every document, versions, and the consent records.
      if (/^(policy_list|policy_save|consent_set)$/.test(body.action || "")) {
        if (me?.role !== "owner") return res.status(403).json({ error: NOT_ALLOWED });
        const P = await import("./_lib/policies.mjs");
        try {
          if (body.action === "consent_set") { await P.setMarketing(Number(body.id), body.on === true, me?.name || "Owner"); return res.status(200).json({ ok: true }); }
          if (body.action === "policy_save") await P.saveDoc(String(body.doc || ""), body.body, me?.name || "Owner");
          return res.status(200).json({ docs: await P.listDocs(), consents: await P.consentLog({ limit: 100 }) });
        } catch (e) { return res.status(e.status || 400).json({ error: e.message }); }
      }
      // 📦 Bulk packages: build them (owner), and "+1 done" on a package's linked job.
      if (/^(bulk_get|bulk_save|bulk_done|bulk_progress)$/.test(body.action || "")) {
        const B = await import("./_lib/bulk.mjs");
        try {
          if (body.action === "bulk_done") {
            if (body.override_unpaid && me?.role !== "owner") return res.status(403).json({ error: "Only the owner can deliver before payment." });
            const out = await B.markDone(Number(body.id), Number(body.delta) < 0 ? -1 : 1, me?.name || "Owner", { override: Boolean(body.override_unpaid), reason: body.override_reason });
            await logStaff(me, `Package job ${Number(body.delta) < 0 ? "−1" : "+1"} done`, Number(body.id));
            return res.status(200).json(out);
          }
          if (body.action === "bulk_progress") return res.status(200).json({ progress: await B.progress(Number(body.id)) });
          if (me?.role !== "owner") return res.status(403).json({ error: NOT_ALLOWED });
          if (body.action === "bulk_save") await B.saveBulk(body.packages || []);
          return res.status(200).json(await B.adminBulk());
        } catch (e) { return res.status(e.status || 400).json({ error: e.message, ...(e.status === 409 ? { unpaid: true } : {}) }); }
      }
      // 🖨 Printing: the price list (owner) and the printer-ready order sheet for one order.
      if (/^(print_get|print_save|print_sheet)$/.test(body.action || "")) {
        const P = await import("./_lib/printing.mjs");
        try {
          if (body.action === "print_sheet") {
            const r = await getRequest(Number(body.id));
            if (!r?.desk?.print) return res.status(404).json({ error: "Not a print order." });
            const s = await P.getPrint();
            return res.status(200).json({ text: P.orderSheet(r, s), printer_whatsapp: s.printer_whatsapp, printer_email: s.printer_email });
          }
          if (me?.role !== "owner") return res.status(403).json({ error: NOT_ALLOWED });
          if (body.action === "print_save") await P.savePrint(body.print || {});
          return res.status(200).json({ print: await P.getPrint() });
        } catch (e) { return res.status(e.status || 400).json({ error: e.message }); }
      }
      // 🛍 Template shop: templates (owner adds, changes, removes), link settings, and re-sending a buyer's download link.
      if (/^(tpl_list|tpl_save|tpl_delete|dl_settings_save|dl_resend)$/.test(body.action || "")) {
        const D = await import("./_lib/downloads.mjs");
        const all = async () => ({ templates: await D.adminTemplates(), settings: await D.dlSettings(), cats: D.TEMPLATE_CATS });
        try {
          if (body.action === "dl_resend") {
            const out = await D.resendLink(Number(body.id), { by: me?.name || "Owner", email: body.email !== false });
            await logStaff(me, "Sent the download link again", Number(body.id));
            return res.status(200).json(out);
          }
          if (body.action !== "tpl_list" && me?.role !== "owner") return res.status(403).json({ error: NOT_ALLOWED });
          if (body.action === "tpl_save") await D.saveTemplate(body.template || {}, { by: me?.name || "Owner" });
          if (body.action === "tpl_delete") await D.deleteTemplate(Number(body.id));
          if (body.action === "dl_settings_save") await D.saveDlSettings(body.settings || {});
          return res.status(200).json(await all());
        } catch (e) { return res.status(e.status || 400).json({ error: e.message }); }
      }
      // Follow-up on unpaid orders and orders waiting on the customer.
      if (/^fu_(settings|settings_save|list|remind|stop)$/.test(body.action || "")) {
        const F = await import("./_lib/followup.mjs");
        try {
          if (body.action === "fu_settings") return res.status(200).json({ settings: await F.followupSettings() });
          if (body.action === "fu_settings_save") { if (me?.role !== "owner") return res.status(403).json({ error: NOT_ALLOWED }); return res.status(200).json({ settings: await F.saveFollowup(body.settings || {}) }); }
          if (body.action === "fu_list") return res.status(200).json(await F.followupList());
          if (body.action === "fu_stop") { await F.setStopped(Number(body.id), body.on !== false, me?.name || "Owner"); return res.status(200).json(await F.followupList()); }
          const out = await F.remind(Number(body.id), { channel: body.channel === "whatsapp" ? "whatsapp" : "email", by: me?.name || "Owner", force: true });
          return res.status(200).json({ ...out, ...(await F.followupList()) });
        } catch (e) { return res.status(e.status || 400).json({ error: e.message }); }
      }
      // Packages → Prices & add-ons (owner): the price of each quick service and the add-ons at checkout.
      if (body.action === "catalog_get" || body.action === "catalog_save") {
        if (me?.role !== "owner") return res.status(403).json({ error: NOT_ALLOWED });
        const C = await import("./_lib/catalog.mjs");
        try { return res.status(200).json(body.action === "catalog_get" ? await C.getCatalog() : await C.saveCatalog(body.catalog || {})); }
        catch (e) { return res.status(e.status || 400).json({ error: e.message }); }
      }
      // Order desk: one tap on the board moves an order to another column.
      if (body.action === "desk_move") {
        const desk = await import("./_lib/desk.mjs");
        if (body.override_unpaid && me?.role !== "owner") return res.status(403).json({ error: "Only the owner can deliver before payment." });
        try {
          const row = await desk.moveOrder(Number(body.id), String(body.to || ""), me?.name || "Owner", { override: Boolean(body.override_unpaid), reason: body.override_reason, who: body.who });
          await logStaff(me, "Moved order to " + body.to, Number(body.id));
          return res.status(200).json({ row });
        } catch (e) { return res.status(e.status || 400).json({ error: e.message, ...(e.status === 409 ? { unpaid: true } : {}) }); }
      }
      if (body.action === "store_staff_admin") {
        const ss = await import("./_lib/storestaff.mjs");
        try {
          if (body.do === "all") {
            const rows = await q(`SELECT id, name, business, shop FROM customer_requests WHERE interest = 'Online Store' OR shop ? 'staffModule' OR shop ? 'branches' ORDER BY id`);
            const list = [];
            for (const x of rows) if (ss.moduleOn(x.shop) || x.shop?.branches) list.push({ id: x.id, store: x.business || x.name, ...(await ss.moduleStatus(x.id)) });
            return res.status(200).json({ stores: list });
          }
          const id = Number(body.id);
          if (!Number.isInteger(id) || id <= 0) throw new Bad("Missing id");
          if (body.do === "module") return res.status(200).json(await ss.setStaffModule(id, Boolean(body.on), me?.name ? "SIRRADDO (" + me.name + ")" : "SIRRADDO"));
          if (body.do === "branches") return res.status(200).json(await ss.setBranchesFeature(id, { on: body.on === undefined ? undefined : Boolean(body.on), limit: body.limit }, me?.name ? "SIRRADDO (" + me.name + ")" : "SIRRADDO"));
          if (body.do === "log") return res.status(200).json({ log: await ss.auditList(id, { limit: 100, withSwitches: true }) });
          return res.status(200).json(await ss.moduleStatus(id));
        } catch (e) { if (e.status === 404) return res.status(404).json({ error: e.message }); throw new Bad(e.message); }
      }
      if (body.action === "store_login") {
        const id = Number(body.id);
        if (!Number.isInteger(id) || id <= 0) throw new Bad("Missing id");
        const sa = await import("./_lib/storeaccounts.mjs");
        try {
          if (body.do === "get") return res.status(200).json({ login: await sa.ownerLogin(id), suggest: sa.suggestOwnerUsername(await sa.storeRow(id)) });
          if (body.do === "create") return res.status(200).json(await sa.createOwnerLogin(id, { username: body.username }));
          if (body.do === "reset") return res.status(200).json(await sa.resetOwnerLogin(id));
          if (body.do === "set") return res.status(200).json(await sa.adminSetOwnerPassword(id, body.password));
          if (body.do === "active") return res.status(200).json({ login: await sa.updateOwnerLogin(id, { active: Boolean(body.active) }) });
          if (body.do === "username") return res.status(200).json({ login: await sa.updateOwnerLogin(id, { username: body.username }) });
          if (body.do === "delete") { await sa.deleteOwnerLogin(id); return res.status(200).json({ login: null }); }
        } catch (e) { throw new Bad(e.message); }
        throw new Bad("Unknown");
      }
      // ---------- Owner tools the Playbook and staff guides send people to ----------
      // White label: hide "Website by SIRRADDO · Get a website like this" on a client site (then update it live).
      if (body.action === "site_credit") {
        const id = Number(body.id);
        if (!Number.isInteger(id)) throw new Bad("Missing id");
        await saveHosting(id, { noCredit: !body.on });
        const row = await getRequest(id);
        if (row?.hosting?.publishedAt && !row.hosting.pausedAt) await publish(id, { force: true }).catch((e) => console.error("credit republish failed", e));
        return res.status(200).json({ row: await getRequest(id) });
      }
      // Moved away / closed: no more renewal reminders, renewal invoices, auto-pause or service fees.
      if (body.action === "stop_renewals") {
        const id = Number(body.id);
        const row = await getRequest(id);
        if (!row) return res.status(404).json({ error: "Not found" });
        const note = `Renewals and services stopped ${new Date().toISOString().slice(0, 10)}${body.reason ? ": " + text(body.reason, 200) : ""}.`;
        const out = await updateRequest(id, { renewal_due: null, renewal_amount: null, services: (row.services || []).map((x) => ({ ...x, active: false })),
          notes: [row.notes, note].filter(Boolean).join("\n") });
        return res.status(200).json({ row: out });
      }
      // A store payment that didn't finish on the page (e.g. "I paid but got no order"): ask Paystack / Flutterwave again.
      if (body.action === "shop_check") {
        const { confirmOrder, orderByRef } = await import("./_lib/shop.mjs");
        const o = await orderByRef(body.ref);
        if (!o || o.request_id !== Number(body.id)) throw new Bad("Order not found");
        const { order } = await confirmOrder(o.ref);
        return res.status(200).json({ order });
      }
      // A buyer asked the store to delete their data: their account goes, and their details are removed from orders
      // (the amounts stay for the store's accounts).
      if (body.action === "shop_erase") {
        const { eraseBuyer } = await import("./_lib/storeaccounts.mjs");
        try { return res.status(200).json(await eraseBuyer(Number(body.id), { phone: body.phone })); } catch (e) { throw new Bad(e.message); }
      }
      // Delete one website chat (e.g. the person asked us to delete their data). Chats also go by themselves after 90 days.
      if (body.action === "chat_delete") {
        const sid = String(body.session_id || "");
        if (!/^[\w-]{6,80}$/.test(sid)) throw new Bad("Missing chat");
        const rows = await q(`DELETE FROM chat_logs WHERE session_id = $1 RETURNING created_at, updated_at`, [sid]);
        for (const t of rows) for (const d of [t.created_at, t.updated_at]) await deleteFiles(`chats/${new Date(d).toISOString().slice(0, 7)}/${sid}/`).catch(() => {});
        return res.status(200).json({ ok: rows.length > 0 });
      }
      // Company documents (CAC certificate, TIN, SCUML, letter of introduction…) ready to send to companies and tenders.
      if (body.action === "company_docs" || body.action === "company_doc_add" || body.action === "company_doc_remove") {
        let docs = [];
        try { docs = JSON.parse((await getMeta(["company_docs"])).company_docs || "[]"); } catch { docs = []; }
        if (body.action === "company_doc_remove") docs = docs.filter((d) => d.url !== body.url);
        if (body.action === "company_doc_add") {
          if (docs.length >= 12) throw new Bad("Up to 12 documents. Remove one first.");
          const type = String(body.type || "");
          if (!["application/pdf", "image/jpeg", "image/png"].includes(type)) throw new Bad("Upload a PDF or a photo (JPG/PNG)");
          const buf = Buffer.from(String(body.data || ""), "base64");
          if (!buf.length || buf.length > 4 * 1024 * 1024) throw new Bad("That file is too big (max 4 MB). Compress the PDF first.");
          const title = text(body.title, 80) || "Document";
          const ext = type === "application/pdf" ? "pdf" : type === "image/png" ? "png" : "jpg";
          const { url } = await putFile(`company/${title.replace(/[^\w-]+/g, "-").toLowerCase()}.${ext}`, buf, { contentType: type });
          docs.push({ title, url, type, at: new Date().toISOString() });
        }
        if (body.action !== "company_docs") await setMeta("company_docs", JSON.stringify(docs));
        return res.status(200).json({ docs });
      }
      if (String(body.action || "").startsWith("host_")) {
        const id = Number(body.id);
        if (!Number.isInteger(id)) throw new Bad("Missing id");
        try {
          let out = { ok: true };
          if (body.action === "host_domain") out.row = await addDomain(id, body.domain);
          else if (body.action === "host_check") out.row = await checkHosting(id);
          else if (body.action === "host_rollback") out.row = await restorePrevious(id);
          else if (body.action === "host_publish") Object.assign(out, await publish(id, { force: Boolean(body.force) }));
          else if (body.action === "host_pause") out.row = await pause(id, "manual");
          else if (body.action === "host_restore") out.row = await restore(id);
          else if (body.action === "host_email") out.row = await setupEmail(id, body.locals, body.to, body.routes);
          else throw new Bad("Unknown action");
          // It worked: clear an old error so the badge stops saying "Problem".
          if (out.row?.hosting?.lastError || (!out.row && body.action === "host_publish")) {
            await saveHosting(id, { lastError: null }).catch(() => {});
            out.row = await getRequest(id);
          }
          return res.status(200).json(out);
        } catch (e) {
          if (/^Cloudflare:/.test(e.message) || !(e instanceof GoLiveError)) await saveHosting(id, { lastError: String(e.message).slice(0, 300), lastErrorAt: new Date().toISOString() }).catch(() => {});
          if (e instanceof GoLiveError || /^Cloudflare:/.test(e.message)) throw new Bad(e.message);
          throw e;
        }
      }
      if (body.action === "doc_link") {
        const id = Number(body.id);
        if (!Number.isInteger(id)) throw new Bad("Missing id");
        const row = await ensureDocToken(id);
        return row ? res.status(200).json(row) : res.status(404).json({ error: "Not found" });
      }
      if (body.action === "send_doc") {
        const id = Number(body.id);
        if (!Number.isInteger(id) || !DOC_TYPES.includes(body.type)) throw new Bad("Missing id or document type");
        if (!customerEmailConfigured()) throw new Bad("Emailing customers isn't set up yet: verify your domain in Resend and set LEAD_EMAIL_FROM in Netlify. Send it on WhatsApp for now.");
        const row = (await ensureDocToken(id)) || (await getRequest(id));
        if (!row) return res.status(404).json({ error: "Not found" });
        const to = customerEmail(row);
        if (!to) throw new Bad("This customer has no email address. Add one under Edit customer details.");
        if (body.type === "handover") await addHandoverExtras(row);
        const doc = buildDoc(body.type === "invoice" ? await (await import("./_lib/accounts.mjs")).ensureInvoiceNo(row) : row, body.type, { ...(await getSettings()), cn: String(body.n || "") });
        if (doc.error) throw new Bad(doc.error);
        const link = `${SITE}/doc?t=${row.doc_token}&type=${body.type}`;
        const intro = body.type === "receipt" ? "Thank you for your payment. Your receipt is below."
          : body.type === "handover" ? `Your website is live at <a href="${row.website_url}">${row.website_url}</a>. Below is your handover pack with everything you need to know.${row.handover?.has_logins ? " Your passwords will come separately on WhatsApp." : ""}`
          : "Please find your invoice below.";
        await sendCustomerEmail(to, doc.subject, `<p style="font-family:Arial,sans-serif">Hello ${greetName(row.name)},</p>
          <p style="font-family:Arial,sans-serif">${intro}
          You can also <a href="${link}">view, print or save it as a PDF</a>.</p>${body.type === "invoice" ? payButton(row) : body.type === "renewal" ? payButton(row, "renewal") : ""}${doc.html}`);
        if (body.type === "handover") await markSent(id, "handover");
        return res.status(200).json({ ok: true, to, row: body.type === "handover" ? await getRequest(id) : undefined });
      }
      // Admin → Marketing → Invoices app (SIRRADDO Invoices): businesses, free days, pause, password reset, on/off. Owner only.
      if (/^inv_/.test(String(body.action || ""))) {
        if (!can(me, "owner")) return res.status(403).json({ error: NOT_ALLOWED });
        const I = await import("./_lib/invoices.mjs");
        try {
          if (body.action === "inv_reset") return res.status(200).json(await I.adminResetPassword(body.id));
          if (body.action === "inv_switch") await I.setServiceOn(Boolean(body.on));
          if (body.action === "inv_update") { const one = await I.adminUpdate(body.id, body); return res.status(200).json({ business: one }); }
          return res.status(200).json({ ...(await I.adminList()), on: await I.serviceOn() });
        } catch (e) { return res.status(e.status || 500).json({ error: e.message }); }
      }
      // Admin → Marketing → Agents: applications, commission, payouts (list for marketing staff; the rest owner only).
      if (/^agents?_/.test(String(body.action || ""))) {
        const ag = await import("./_lib/agents.mjs");
        if (body.action !== "agents_list" && !can(me, "owner")) return res.status(403).json({ error: NOT_ALLOWED });
        try {
          if (body.action === "agent_update") await ag.adminUpdate(body.id, body);
          if (body.action === "agent_payout") await ag.adminPayout(body.id, body);
          if (body.action === "agent_reset") return res.status(200).json(await ag.adminResetPassword(body.id));
          if (body.action === "agent_bonus") await ag.adminBonus(body.id, body);
          if (body.action === "agent_news") { const r2 = await ag.adminNews(body); const out2 = await ag.adminList(); return res.status(200).json({ ...out2, emailed: r2.emailed }); }
          if (body.action === "agent_news_delete") await ag.adminNewsDelete(body.id);
          if (body.action === "agents_settings") {
            const rate = Number(body.rate), min = Number(body.min);
            if (!(rate > 0 && rate <= 50)) throw new Bad("Commission must be between 1 and 50%.");
            if (!(min >= 1000)) throw new Bad("The smallest payout must be at least ₦1,000.");
            const set = { agent_rate: String(rate), agent_min: String(Math.round(min)) };
            if ("tiers" in body) {
              const t = String(body.tiers || "").trim();
              if (t && !/^off$/i.test(t) && !ag.parseTiers(t).length) throw new Bad('Write levels like "5:12, 15:15" (from the 5th paying client 12%…), or "off".');
              set.agent_tiers = /^off$/i.test(t) ? "off" : ag.parseTiers(t).map((x) => `${x.clients}:${x.rate}`).join(",");
            }
            if ("invite_bonus" in body) {
              const ib = Math.round(Number(body.invite_bonus));
              if (!(ib >= 0 && ib <= 100000)) throw new Bad("The invite bonus must be between ₦0 and ₦100,000.");
              set.agent_invite_bonus = String(ib);
            }
            await saveSettings(set);
          }
          const out = await ag.adminList();
          return res.status(200).json(can(me, "money") ? out : { ...out, agents: out.agents.map((a) => ({ ...a, bank: null, payouts: [], leads: a.leads.map((l) => ({ ...l, paid: null })) })) });
        } catch (e) { if (e instanceof ag.AgentError) throw new Bad(e.message); throw e; }
      }
      // Settings → Keys & connections (owner only): service keys stored encrypted; values are never sent back.
      if (String(body.action || "").startsWith("vault")) {
        if (!can(me, "owner")) return res.status(403).json({ error: NOT_ALLOWED });
        const vt = await import("./_lib/vault.mjs");
        try {
          if (body.action === "vault_save") { const r = await vt.vaultSave(String(body.key || ""), body.value); return res.status(200).json({ ...(await vt.vaultStatus()), test: r.test }); }
          if (body.action === "vault_remove") { await vt.vaultRemove(String(body.key || "")); return res.status(200).json(await vt.vaultStatus()); }
          if (body.action === "vault_import") { const n = await vt.vaultImport(); return res.status(200).json({ ...(await vt.vaultStatus()), copied: n }); }
          if (body.action === "vault_relock") { const n = await vt.vaultRelock(body.old); return res.status(200).json({ ...(await vt.vaultStatus()), relocked: n }); }
          if (body.action === "vault_test") return res.status(200).json({ ...(await vt.vaultStatus()), tests: await vt.vaultTestAll() });
          return res.status(200).json(await vt.vaultStatus());
        } catch (e) { throw new Bad(e.message); }
      }
      // Settings → AI backup (owner only): the key is stored encrypted and never sent back.
      if (String(body.action || "").startsWith("ai_backup")) {
        if (!can(me, "owner")) return res.status(403).json({ error: NOT_ALLOWED });
        const ab = await import("./_lib/aibackup.mjs");
        try {
          if (body.action === "ai_backup_save") return res.status(200).json(await ab.saveAiBackup(body));
          if (body.action === "ai_backup_test") {
            const { ensureAiBackup, chatProviders } = await import("./_lib/providers.mjs");
            const cfg = await ensureAiBackup(true);
            if (!cfg) throw new Bad("Save a key and switch the backup on first.");
            const p = chatProviders().find((x) => x.name === "backup");
            const t0 = Date.now();
            try {
              const out = await p.call(p.start([{ role: "user", content: "Reply with exactly: OK, backup ready." }]), "You are a test. Reply briefly.", [], 20000, { maxTokens: 30, where: "test" });
              return res.status(200).json({ ok: true, ms: Date.now() - t0, reply: String(out.text || "").slice(0, 120), status: await ab.aiBackupStatus() });
            } catch (e) {
              const m = String(e.code || "") + " " + e.message;
              const why = /_401|_403|invalid.*key|unauthor/i.test(m) ? "The key was refused. Copy it again from the service and save."
                : /_402|credit|balance|insufficient/i.test(m) ? "The service says there's no credit on the account. Add a little credit, then test again."
                : /_404|model/i.test(m) ? "The service doesn't know that model name. Check the model on its website."
                : /_429/.test(m) ? "Too many requests right now (or the free limit is used up). Try again later."
                : /timeout/i.test(m) ? "The service took too long. Try again." : "It didn't answer: " + e.message.slice(0, 160);
              return res.status(200).json({ ok: false, error: why, status: await ab.aiBackupStatus() });
            }
          }
          return res.status(200).json(await ab.aiBackupStatus());
        } catch (e) { if (e.status === 400) throw new Bad(e.message); throw e; }
      }
      if (body.action === "csp_reports") {
        const C = await import("./_lib/csp.mjs");
        if (body.clear) await C.clearReports();
        return res.status(200).json({ mode: await C.currentMode(), reports: await C.listReports() });
      }
      if (body.action === "settings") {
        const sv = { ...(body.settings || {}) };
        if (sv.csp_mode != null) { const C = await import("./_lib/csp.mjs"); if (!C.MODES.includes(sv.csp_mode)) throw new Bad("Choose on, report or off."); C.resetCspCache(); }
        if (sv.business_phone != null && String(sv.business_phone).trim()) {
          const B = await import("./_lib/bizphone.mjs");
          const p = B.normPhone(sv.business_phone);
          if (!p) throw new Bad("That phone number doesn't look right. Use a Nigerian mobile number, e.g. 0901 165 3172.");
          sv.business_phone = p; B.resetPhoneCache();
        }
        return res.status(200).json({ settings: await saveSettings(sv) });
      }
      if (body.action === "question") {
        const id = Number(body.id);
        if (!Number.isInteger(id)) throw new Bad("Missing id");
        const ok = body.remove ? await deleteUnanswered(id) : await setUnansweredResolved(id, Boolean(body.resolved));
        return ok ? res.status(200).json({ ok: true }) : res.status(404).json({ error: "Not found" });
      }
      // Admin → Marketing (offers, referrals, ad spend, captions, picture maker data).
      if (String(body.action || "").startsWith("mk_")) {
        const m = await import("./_lib/marketing.mjs");
        const id = Number(body.id);
        try {
          switch (body.action) {
            case "mk_qr": return res.status(200).json(await m.qrSvg(body.tag, body.src || "qr"));
            case "mk_offer_get": return res.status(200).json({ offer: await m.getOffer(), scheduled: await m.getScheduled() });
            case "mk_offers_save": return res.status(200).json({ scheduled: await m.saveScheduled(body.scheduled || []) });
            case "mk_codes": { const C = await import("./_lib/codes.mjs"); return res.status(200).json({ codes: await C.listCodes() }); }
            case "mk_code_save": { const C = await import("./_lib/codes.mjs"); await C.saveCode(body.code || {}, { isNew: Boolean(body.isNew) }); return res.status(200).json({ codes: await C.listCodes() }); }
            case "mk_code_delete": { const C = await import("./_lib/codes.mjs"); await C.deleteCode(body.code); return res.status(200).json({ codes: await C.listCodes() }); }
            case "mk_code_referral": {
              const C = await import("./_lib/codes.mjs");
              let owner;
              if (body.type === "agent") { const [a] = await q(`SELECT id, name FROM agents WHERE id = $1`, [id]); if (!a) throw new Error("Agent not found"); owner = { type: "agent", id: a.id, name: a.name }; }
              else { const r0 = await getRequest(id); if (!r0) throw new Error("Customer not found"); owner = { type: "customer", id: r0.id, name: r0.business || r0.name }; }
              await C.referralCode({ ...owner, value: Number(body.value) || 10, kind: body.kind === "fixed" ? "fixed" : "percent" });
              return res.status(200).json({ codes: await C.listCodes() });
            }
            case "mk_offer_save": return res.status(200).json({ offer: await m.saveOffer(body.offer || {}) });
            case "mk_ref": return res.status(200).json(await m.referralInfo(id));
            case "mk_ref_use": await m.useReward(id, Number(body.n) || 1); return res.status(200).json(await m.referralInfo(id));
            case "mk_ref_top": return res.status(200).json({ top: await m.topReferrers(), reward: await m.rewardText() });
            case "mk_spend": return res.status(200).json({ spend: await m.listSpend(), report: await m.spendReport() });
            case "mk_spend_add": await m.addSpend(body.entry || {}); return res.status(200).json({ spend: await m.listSpend(), report: await m.spendReport() });
            case "mk_spend_del": await m.deleteSpend(body.spend_id); return res.status(200).json({ spend: await m.listSpend(), report: await m.spendReport() });
            case "mk_showcase_list": return res.status(200).json({ sites: await m.showcaseList() });
            case "mk_showcase_ok": return res.status(200).json({ sites: await m.setShowcaseOk(id, body.ok) });
            case "mk_showcase": return res.status(200).json(await m.showcaseData(id));
            case "mk_reviews": return res.status(200).json({ reviews: await m.ourReviews() });
            case "mk_captions": return res.status(200).json({ captions: await m.writeCaptions(body) });
            case "mk_svc_paid": await recordServicePayment(id, String(body.service_id || ""), body.payment || {}); return res.status(200).json(await getRequest(id));
            case "mk_neon": {
              const nu = await import("./_lib/neon-usage.mjs");
              let usage = await nu.savedUsage(), error = null;
              if (body.refresh && nu.neonConfigured()) { try { usage = await nu.fetchUsage(); await setMeta("neon_usage", JSON.stringify(usage)); } catch (e) { error = e.message; } }
              return res.status(200).json({ configured: nu.neonConfigured(), usage, error, free: { cuh: nu.FREE_CUH, gb: nu.FREE_GB } });
            }
            case "mk_demand": return res.status(200).json({ demand: await m.demand() });
            case "mk_playbook": { const pb = await import("./_lib/playbook.mjs"); return res.status(200).json({ playbook: pb.PLAYBOOK, policy: pb.POLICY }); }
            case "mk_video_script": return res.status(200).json({ script: await m.videoScript(body) });
            default: throw new Bad("Unknown action");
          }
        } catch (e) {
          if (e instanceof Bad) throw e;
          if (e.message === "Not found") return res.status(404).json({ error: "Not found" });
          throw new Bad(e.message);
        }
      }
      throw new Bad("Unknown action");
    }

    res.setHeader("Allow", "GET, PATCH, DELETE, POST");
    return res.status(405).json({ error: "Method not allowed" });
  } catch (err) {
    if (err instanceof Bad) return res.status(400).json({ error: err.message });
    console.error("requests failed", err);
    return res.status(500).json({ error: "Database error" });
  }
}
