// Staff & sales records for Online Stores (switched on per store by SIRRADDO in admin; shop.staffModule).
//  - The store owner adds staff in My store: name, phone, email (optional), position, branch. The system makes a random
//    temporary password (shown once); the staff member must choose their own before anything else. A temporary password
//    stops working when it is changed, and after 7 days unused. The owner can make a new one at any time.
//  - Positions are the store's own (defaults: Cashier / Sales attendant, Supervisor, Store manager), each a set of
//    permissions. "Owner" is fixed (every permission). Staff can never give anyone more than they have themselves.
//  - Every sale, discount, refund and order edit records the staff member, the branch and the time; important actions
//    go in the audit log.
//  - Branches are built in from day one: every store has a "Main branch" and every staff member, sale and order belongs
//    to a branch. The Branches feature (a paid add-on) is switched on per store only by SIRRADDO, with a limit; while it is
//    off the store behaves as one shop and the owner sees nothing about branches. Turning it off never deletes anything.
// Everything is checked here, on the server; the screens only hide what someone can't use.
import { createHash, createHmac, timingSafeEqual, randomBytes } from "node:crypto";
import { q, ensureSchema, getRequest, updateRequestShop } from "./store.mjs";
import { hashPass, passOk, newPassword, passwordProblem, cleanUsername } from "./staff.mjs";

export const STAFF_TEMP_DAYS = 7;
export const PERMS = {
  sell: "Make sales",
  discount: "Give discounts",
  refund: "Process refunds",
  edit_orders: "Edit or cancel orders",
  prices: "Change prices",
  stock: "Manage stock",
  own_sales: "View own sales",
  all_sales: "View all sales and reports",
  staff: "Manage staff",
};
const KEYS = Object.keys(PERMS);
export const DEFAULT_POSITIONS = [
  { name: "Cashier / Sales attendant", perms: { sell: true, own_sales: true } },
  { name: "Supervisor", perms: { sell: true, discount: true, discount_max: 10, refund: true, edit_orders: true, own_sales: true, all_sales: true } },
  { name: "Store manager", perms: { sell: true, discount: true, discount_max: 30, refund: true, edit_orders: true, prices: true, stock: true, own_sales: true, all_sales: true, staff: true } },
];
export const BRANCH_LIMITS = [2, 3, 5, 10, 20];
const OWNER_PERMS = Object.fromEntries([...KEYS.map((k) => [k, true]), ["discount_max", 100]]);

const clean = (v, max) => String(v ?? "").replace(/[\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });
const secret = () => process.env.ADMIN_PASSWORD || process.env.CRON_SECRET || "";
const sign = (key, text) => createHmac("sha256", key).update(text).digest("base64url");
const same = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

// ---------- Switches (only SIRRADDO changes these, in admin) ----------
export const moduleOn = (shop) => Boolean(shop?.staffModule);
export const branchesOn = (shop) => Boolean(shop?.branches?.on);
export const branchLimit = (shop) => Math.max(1, Number(shop?.branches?.limit) || 1);
async function shopOf(id) { const [r] = await q(`SELECT shop FROM customer_requests WHERE id = $1`, [Number(id)]); return r ? r.shop || {} : null; }

export async function setStaffModule(requestId, on, by = "SIRRADDO") {
  const sh = await shopOf(requestId); if (!sh) throw bad("Store not found", 404);
  await updateRequestShop(requestId, { staffModule: Boolean(on) });
  if (on) await ensureSetup(requestId);
  await audit(requestId, { type: "sirraddo", name: by }, on ? "module_on" : "module_off", {});
  return moduleStatus(requestId);
}
// Branches on/off and the limit. Off keeps every branch and record; on again restores them.
export async function setBranchesFeature(requestId, { on, limit } = {}, by = "SIRRADDO") {
  const sh = await shopOf(requestId); if (!sh) throw bad("Store not found", 404);
  const cur = sh.branches || {};
  const next = { ...cur };
  if (limit !== undefined) {
    const n = Math.round(Number(limit));
    if (!Number.isFinite(n) || n < 1 || n > 100) throw bad("Branch limit: a number from 1 to 100");
    next.limit = n;
  }
  if (on !== undefined) {
    next.on = Boolean(on);
    if (next.on && !cur.on) { next.onAt = new Date().toISOString(); next.limit = next.limit || 3; }
    if (!next.on && cur.on) next.offAt = new Date().toISOString();
  }
  await updateRequestShop(requestId, { branches: next });
  await ensureSetup(requestId);
  if (on !== undefined && Boolean(on) !== Boolean(cur.on)) await audit(requestId, { type: "sirraddo", name: by }, next.on ? "branches_on" : "branches_off", { limit: next.limit || null });
  if (limit !== undefined && next.limit !== cur.limit) await audit(requestId, { type: "sirraddo", name: by }, "branch_limit", { from: cur.limit || null, to: next.limit });
  return moduleStatus(requestId);
}
export async function moduleStatus(requestId) {
  const sh = await shopOf(requestId); if (!sh) throw bad("Store not found", 404);
  await ensureSchema();
  const [c] = await q(`SELECT (SELECT COUNT(*) FROM store_staff WHERE request_id = $1)::int AS staff, (SELECT COUNT(*) FROM store_branches WHERE request_id = $1 AND active)::int AS branches`, [Number(requestId)]);
  const b = sh.branches || {};
  return { module: moduleOn(sh), staff: c.staff, branches: { on: Boolean(b.on), limit: b.limit || null, on_at: b.onAt || null, off_at: b.offAt || null, active: c.branches } };
}

// ---------- Setup: every store has a Main branch and the default positions ----------
export async function ensureSetup(requestId) {
  await ensureSchema();
  const id = Number(requestId);
  const [m] = await q(`SELECT id FROM store_branches WHERE request_id = $1 AND main`, [id]);
  if (!m) await q(`INSERT INTO store_branches (request_id, name, main) VALUES ($1, 'Main branch', true)`, [id]);
  const [p] = await q(`SELECT id FROM store_positions WHERE request_id = $1 LIMIT 1`, [id]);
  if (!p) for (const d of DEFAULT_POSITIONS) await q(`INSERT INTO store_positions (request_id, name, perms) VALUES ($1, $2, $3::jsonb)`, [id, d.name, JSON.stringify(d.perms)]);
}
export async function mainBranchId(requestId) {
  await ensureSetup(requestId);
  const [m] = await q(`SELECT id FROM store_branches WHERE request_id = $1 AND main`, [Number(requestId)]);
  return m.id;
}

// ---------- Audit log ----------
export async function audit(requestId, actor, action, detail = {}, branchId = null) {
  await ensureSchema();
  await q(`INSERT INTO store_audit (request_id, branch_id, actor_type, actor_id, actor_name, action, detail) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
    [Number(requestId), branchId, actor?.type || "owner", actor?.id || null, clean(actor?.name, 80), action, JSON.stringify(detail || {})]);
}
export const AUDIT_LABEL = {
  sale: "Sale", refund: "Refund", order_edit: "Order changed", order_cancel: "Order cancelled", price_change: "Price changed", stock_change: "Stock changed",
  staff_add: "Staff added", staff_edit: "Staff details changed", position_change: "Position changed", staff_disabled: "Staff disabled", staff_enabled: "Staff enabled",
  password_reset: "New temporary password", password_set: "Password chosen", position_add: "Position added", position_edit: "Position changed", position_delete: "Position deleted",
  branch_add: "Branch added", branch_rename: "Branch renamed", branch_disabled: "Branch disabled", branch_enabled: "Branch enabled",
  module_on: "Staff & sales records switched on (SIRRADDO)", module_off: "Staff & sales records switched off (SIRRADDO)",
  branches_on: "Branches switched on (SIRRADDO)", branches_off: "Branches switched off (SIRRADDO)", branch_limit: "Branch limit changed (SIRRADDO)",
};
// The log for the owner. Feature switches (SIRRADDO's billing records) stay out unless asked for.
export async function auditList(requestId, { limit = 200, staffId = null, action = "", withSwitches = false } = {}) {
  await ensureSchema();
  return q(`SELECT a.*, b.name AS branch FROM store_audit a LEFT JOIN store_branches b ON b.id = a.branch_id WHERE a.request_id = $1
    AND ($2::int IS NULL OR (a.actor_type = 'staff' AND a.actor_id = $2)) AND ($3 = '' OR a.action = $3)
    AND ($4 OR a.action NOT IN ('module_on','module_off','branches_on','branches_off','branch_limit'))
    ORDER BY a.at DESC, a.id DESC LIMIT $5`, [Number(requestId), staffId, String(action || ""), Boolean(withSwitches), Math.min(1000, Number(limit) || 200)]);
}

// ---------- Positions ----------
function cleanPerms(input) {
  const p = {};
  const src = input && typeof input === "object" ? input : {};
  const list = Array.isArray(src) ? src : Object.keys(src).filter((k) => src[k] === true || src[k] === "true" || src[k] === 1);
  for (const k of list) if (KEYS.includes(k)) p[k] = true;
  if (p.discount) {
    const m = src.discount_max ?? (Array.isArray(src) ? undefined : src.discount_max);
    if (m !== undefined && m !== null && m !== "") {
      const n = Math.round(Number(m));
      if (!Number.isFinite(n) || n < 1 || n > 100) throw bad("Biggest discount: a percentage from 1 to 100 (or empty for no limit)");
      p.discount_max = n;
    }
  }
  return p;
}
const maxDiscount = (p) => (p.discount ? Number(p.discount_max) || 100 : 0);
// Does a hold everything b has (and no bigger discount)?
function covers(a, b) { return KEYS.every((k) => !b[k] || a[k]) && maxDiscount(b) <= maxDiscount(a); }
export async function listPositions(requestId) {
  await ensureSetup(requestId);
  const rows = await q(`SELECT p.*, (SELECT COUNT(*) FROM store_staff s WHERE s.position_id = p.id)::int AS staff FROM store_positions p WHERE request_id = $1 ORDER BY p.id`, [Number(requestId)]);
  return [{ id: "owner", name: "Owner", fixed: true, perms: OWNER_PERMS, staff: 0 }, ...rows.map((r) => ({ id: r.id, name: r.name, perms: r.perms || {}, staff: r.staff }))];
}
async function positionById(requestId, id) {
  const [p] = await q(`SELECT * FROM store_positions WHERE request_id = $1 AND id = $2`, [Number(requestId), Number(id)]);
  return p || null;
}
async function positionByName(requestId, name) {
  const n = clean(name, 60).toLowerCase(); if (!n) return null;
  const rows = await q(`SELECT * FROM store_positions WHERE request_id = $1`, [Number(requestId)]);
  return rows.find((p) => p.name.toLowerCase() === n) || rows.find((p) => p.name.toLowerCase().includes(n) || n.includes(p.name.toLowerCase().split(" /")[0])) || null;
}
// Only the owner (or SIRRADDO) creates, renames, changes and deletes positions.
export async function savePosition(requestId, actor, { id, name, perms }) {
  if (!["owner", "sirraddo"].includes(actor.type)) throw bad("Only the store owner can change positions", 403);
  await ensureSetup(requestId);
  const n = clean(name, 60);
  if (id === "owner" || /^owner$/i.test(n)) throw bad("Owner is fixed: it always has every permission");
  const rows = await q(`SELECT id, name FROM store_positions WHERE request_id = $1`, [Number(requestId)]);
  if (n && rows.some((r) => r.name.toLowerCase() === n.toLowerCase() && r.id !== Number(id))) throw bad(`There is already a position called "${n}"`);
  if (id) {
    const cur = await positionById(requestId, id); if (!cur) throw bad("Position not found", 404);
    const p = perms !== undefined ? cleanPerms(perms) : cur.perms;
    const [row] = await q(`UPDATE store_positions SET name = $3, perms = $4::jsonb WHERE request_id = $1 AND id = $2 RETURNING *`, [Number(requestId), cur.id, n || cur.name, JSON.stringify(p)]);
    await audit(requestId, actor, "position_edit", { position: row.name, from: { name: cur.name, perms: cur.perms }, to: { name: row.name, perms: row.perms } });
    return row;
  }
  if (!n) throw bad("Write a name for the position");
  if (rows.length >= 30) throw bad("30 positions at most");
  const [row] = await q(`INSERT INTO store_positions (request_id, name, perms) VALUES ($1, $2, $3::jsonb) RETURNING *`, [Number(requestId), n, JSON.stringify(cleanPerms(perms))]);
  await audit(requestId, actor, "position_add", { position: row.name, perms: row.perms });
  return row;
}
export async function deletePosition(requestId, actor, id) {
  if (!["owner", "sirraddo"].includes(actor.type)) throw bad("Only the store owner can change positions", 403);
  const cur = await positionById(requestId, id); if (!cur) throw bad("Position not found", 404);
  const [c] = await q(`SELECT COUNT(*)::int AS n FROM store_staff WHERE position_id = $1`, [cur.id]);
  if (c.n) throw bad(`${c.n} staff member(s) have this position. Give them another position first.`);
  await q(`DELETE FROM store_positions WHERE id = $1`, [cur.id]);
  await audit(requestId, actor, "position_delete", { position: cur.name });
  return { ok: true };
}

// ---------- Branches ----------
export async function listBranches(requestId, { all = true } = {}) {
  await ensureSetup(requestId);
  return q(`SELECT b.*, (SELECT COUNT(*) FROM store_staff s WHERE b.id = ANY(s.branch_ids))::int AS staff FROM store_branches b WHERE request_id = $1 ${all ? "" : "AND active"} ORDER BY main DESC, id`, [Number(requestId)]);
}
async function needBranches(requestId) {
  const sh = await shopOf(requestId);
  if (!branchesOn(sh)) throw bad("Branches are not available for this store", 403);
  return sh;
}
export async function addBranch(requestId, actor, name) {
  if (!["owner", "sirraddo"].includes(actor.type)) throw bad("Only the store owner can add branches", 403);
  const sh = await needBranches(requestId);
  const n = clean(name, 60); if (n.length < 2) throw bad("Write the branch name");
  const list = await listBranches(requestId);
  if (list.some((b) => b.name.toLowerCase() === n.toLowerCase())) throw bad(`There is already a branch called "${n}"`);
  if (list.filter((b) => b.active).length >= branchLimit(sh)) throw bad(`Your plan allows ${branchLimit(sh)} branches. Ask SIRRADDO to add more.`, 403);
  const [row] = await q(`INSERT INTO store_branches (request_id, name) VALUES ($1, $2) RETURNING *`, [Number(requestId), n]);
  await audit(requestId, actor, "branch_add", { branch: n }, row.id);
  return row;
}
export async function updateBranch(requestId, actor, id, { name, active } = {}) {
  if (!["owner", "sirraddo"].includes(actor.type)) throw bad("Only the store owner can change branches", 403);
  const sh = await needBranches(requestId);
  const [b] = await q(`SELECT * FROM store_branches WHERE request_id = $1 AND id = $2`, [Number(requestId), Number(id)]);
  if (!b) throw bad("Branch not found", 404);
  if (name !== undefined) {
    const n = clean(name, 60); if (n.length < 2) throw bad("Write the branch name");
    await q(`UPDATE store_branches SET name = $2 WHERE id = $1`, [b.id, n]);
    await audit(requestId, actor, "branch_rename", { from: b.name, to: n }, b.id);
  }
  if (active !== undefined && Boolean(active) !== b.active) {
    if (b.main && !active) throw bad("The main branch can't be switched off");
    if (active) { const [c] = await q(`SELECT COUNT(*)::int AS n FROM store_branches WHERE request_id = $1 AND active`, [Number(requestId)]); if (c.n >= branchLimit(sh)) throw bad(`Your plan allows ${branchLimit(sh)} branches. Ask SIRRADDO to add more.`, 403); }
    await q(`UPDATE store_branches SET active = $2 WHERE id = $1`, [b.id, Boolean(active)]);
    await audit(requestId, actor, active ? "branch_enabled" : "branch_disabled", { branch: b.name }, b.id);
  }
  const [row] = await q(`SELECT * FROM store_branches WHERE id = $1`, [b.id]);
  return row;
}
async function branchByName(requestId, name) {
  const n = clean(name, 60).toLowerCase(); if (!n) return null;
  const list = await listBranches(requestId);
  return list.find((b) => b.name.toLowerCase() === n) || list.find((b) => b.name.toLowerCase().includes(n)) || null;
}

// ---------- Who is calling, and what they may do ----------
// who: { kind: 'owner' | 'staff', user, request_id, mustChange, perms, staff? }
export function ownerWho(o) { return { kind: "owner", user: o.user, request_id: o.request_id, mustChange: o.mustChange, perms: OWNER_PERMS }; }
export const actorOf = (who) => (who.kind === "owner" ? { type: "owner", id: who.user.id, name: who.user.name || "Owner" } : { type: "staff", id: who.user.id, name: who.user.name });
export const can = (who, perm) => Boolean(who?.perms?.[perm]);
export function need(who, ...perms) { if (!perms.some((p) => can(who, p))) throw bad("Your position doesn't allow this. Ask the store owner.", 403); }
// The branches a caller works in: null = all (the owner, or the store without the Branches feature).
export function scopeOf(who, shop) {
  if (who.kind === "owner" || !branchesOn(shop)) return null;
  return (who.user.branch_ids || []).map(Number);
}
const staffPub = (s, positions = [], branches = []) => s && {
  id: s.id, name: s.name, phone: s.phone, email: s.email, username: s.username, active: s.active, must_change: s.must_change, temp_expires: s.temp_expires,
  position_id: s.position_id, position: positions.find((p) => p.id === s.position_id)?.name || "(no position)", branch_ids: s.branch_ids || [],
  branches: (s.branch_ids || []).map((b) => branches.find((x) => x.id === b)?.name).filter(Boolean), last_seen_at: s.last_seen_at, created_at: s.created_at,
};

// ---------- Staff logins ----------
const staffKey = (u) => createHash("sha256").update("sirraddo-store-staff:" + u.pass_hash + ":" + secret()).digest();
export function staffSessionToken(u, days = 30) {
  const exp = Date.now() + (u.must_change ? 1 : days) * 86400000;
  return `s1.${u.id}.${exp}.${sign(staffKey(u), `${u.id}.${exp}`)}`;
}
// Who is logging in to My store as staff: the username/password form ("ou.…") or a staff session ("s1.…").
export async function staffFromCredential(given) {
  given = String(given || "");
  const m = /^s1\.(\d{1,9})\.(\d{10,16})\.([\w-]{43})$/.exec(given);
  const l = /^ou\.([\w-]{1,100})\.([\w-]{1,120})$/.exec(given);
  if (!m && !l) return null;
  await ensureSchema();
  let u;
  if (m) {
    if (Number(m[2]) < Date.now()) return null;
    [u] = await q(`SELECT * FROM store_staff WHERE id = $1 AND active`, [Number(m[1])]);
    if (!u || !same(sign(staffKey(u), `${m[1]}.${m[2]}`), m[3])) return null;
  } else {
    const name = cleanUsername(Buffer.from(l[1], "base64url").toString());
    [u] = await q(`SELECT * FROM store_staff WHERE username = $1 AND active`, [name]);
    if (!u || !passOk(Buffer.from(l[2], "base64url").toString(), u.pass_hash)) return null;
  }
  if (u.must_change && u.temp_expires && new Date(u.temp_expires) < new Date()) return null;
  const sh = await shopOf(u.request_id);
  if (!moduleOn(sh)) return null; // the module was switched off for this store
  const pos = u.position_id ? await positionById(u.request_id, u.position_id) : null;
  await q(`UPDATE store_staff SET last_seen_at = now() WHERE id = $1 AND (last_seen_at IS NULL OR last_seen_at < now() - interval '5 minutes')`, [u.id]).catch(() => {});
  return { kind: "staff", user: u, request_id: u.request_id, mustChange: Boolean(u.must_change), perms: pos?.perms || {}, position: pos?.name || "" };
}
export async function setStaffPassword(userId, current, next) {
  const [u] = await q(`SELECT * FROM store_staff WHERE id = $1 AND active`, [Number(userId)]);
  if (!u || !passOk(current, u.pass_hash)) throw bad("Your current password is not right");
  const problem = passwordProblem(next);
  if (problem) throw bad(problem);
  if (String(next) === String(current)) throw bad("Choose a different password from the current one");
  const [row] = await q(`UPDATE store_staff SET pass_hash = $1, must_change = false, temp_expires = NULL, password_changed_at = now() WHERE id = $2 RETURNING *`, [hashPass(next), u.id]);
  await audit(u.request_id, { type: "staff", id: u.id, name: u.name }, "password_set", { staff: u.name });
  return row;
}
// Usernames are one list for store owners and staff (they share the My store login page).
async function freeUsername(want, exceptId = 0) {
  let u = cleanUsername(want);
  if (u.length < 3) u = (u + "staff").slice(0, 20);
  for (let n = 0; n < 50; n++) {
    const tryName = n ? `${u}${n + 1}` : u;
    const [a] = await q(`SELECT 1 FROM store_users WHERE username = $1`, [tryName]);
    const [b] = await q(`SELECT 1 FROM store_staff WHERE username = $1 AND id <> $2`, [tryName, Number(exceptId) || 0]);
    if (!a && !b) return tryName;
  }
  return u + randomBytes(2).toString("hex");
}
async function storeSlug(requestId) {
  const r = await getRequest(requestId);
  const [ow] = await q(`SELECT username FROM store_users WHERE request_id = $1 ORDER BY id LIMIT 1`, [Number(requestId)]);
  const base = String(ow?.username || r?.business || r?.name || "store").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 14);
  return base.length >= 3 ? base : "store" + requestId;
}

// ---------- Staff accounts ----------
export async function listStaff(requestId, who) {
  await ensureSetup(requestId);
  const [rows, positions, branches] = await Promise.all([
    q(`SELECT * FROM store_staff WHERE request_id = $1 ORDER BY active DESC, name`, [Number(requestId)]), listPositions(requestId), listBranches(requestId)]);
  const sh = await shopOf(requestId), scope = who ? scopeOf(who, sh) : null;
  return rows.filter((s) => !scope || (s.branch_ids || []).some((b) => scope.includes(b))).map((s) => staffPub(s, positions, branches));
}
async function staffById(requestId, id) {
  const [s] = await q(`SELECT * FROM store_staff WHERE request_id = $1 AND id = $2`, [Number(requestId), Number(id)]);
  return s || null;
}
export async function staffByName(requestId, name) {
  const n = clean(name, 80).toLowerCase(); if (!n) return [];
  const rows = await q(`SELECT * FROM store_staff WHERE request_id = $1`, [Number(requestId)]);
  const exact = rows.filter((s) => s.name.toLowerCase() === n || s.username === n);
  return exact.length ? exact : rows.filter((s) => s.name.toLowerCase().split(" ").includes(n) || s.name.toLowerCase().startsWith(n));
}
// The staff manager's limits: only positions they fully hold, only their own branches, never themselves.
async function checkManager(requestId, who, { positionId, branchIds, target } = {}) {
  if (who.kind !== "staff") return;
  need(who, "staff");
  if (target && target.id === who.user.id) throw bad("You can't change your own account here. Ask the store owner.", 403);
  if (target?.position_id) { const tp = await positionById(requestId, target.position_id); if (tp && !covers(who.perms, tp.perms || {})) throw bad("This person's position has permissions you don't have. Ask the store owner.", 403); }
  if (positionId) { const p = await positionById(requestId, positionId); if (p && !covers(who.perms, p.perms || {})) throw bad("You can't give a position with more permissions than your own.", 403); }
  const sh = await shopOf(requestId), scope = scopeOf(who, sh);
  if (scope && branchIds && branchIds.some((b) => !scope.includes(b))) throw bad("You can only add staff to your own branch.", 403);
  if (scope && target && !(target.branch_ids || []).some((b) => scope.includes(b))) throw bad("That staff member is in another branch.", 403);
}
async function cleanBranches(requestId, ids) {
  const sh = await shopOf(requestId), main = await mainBranchId(requestId);
  if (!branchesOn(sh)) return [main]; // one shop: everyone is in the main branch
  const list = await listBranches(requestId);
  const out = [...new Set((Array.isArray(ids) ? ids : [ids]).map(Number))].filter((b) => list.some((x) => x.id === b && x.active));
  return out.length ? out : [main];
}
export async function createStaff(requestId, who, { name, phone, email, position_id, branch_ids }) {
  const sh = await shopOf(requestId); if (!moduleOn(sh)) throw bad("Staff & sales records isn't switched on for this store. Ask SIRRADDO.", 409);
  if (who.kind === "staff") need(who, "staff");
  const n = clean(name, 80); if (n.length < 2) throw bad("Write the staff member's name");
  const ph = clean(phone, 30).replace(/[^\d+ ]/g, "");
  const em = clean(email, 120).toLowerCase(); if (em && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) throw bad("That email doesn't look right (or leave it empty)");
  const pos = await positionById(requestId, position_id); if (!pos) throw bad("Choose a position");
  const branches = await cleanBranches(requestId, branch_ids);
  await checkManager(requestId, who, { positionId: pos.id, branchIds: branches });
  const [cnt] = await q(`SELECT COUNT(*)::int AS n FROM store_staff WHERE request_id = $1`, [Number(requestId)]);
  if (cnt.n >= 200) throw bad("200 staff accounts at most");
  const username = await freeUsername(`${n.split(" ")[0]}.${await storeSlug(requestId)}`);
  const password = newPassword();
  const [row] = await q(`INSERT INTO store_staff (request_id, name, phone, email, username, pass_hash, must_change, temp_expires, position_id, branch_ids)
    VALUES ($1, $2, $3, $4, $5, $6, true, now() + interval '${STAFF_TEMP_DAYS} days', $7, $8::int[]) RETURNING *`, [Number(requestId), n, ph, em, username, hashPass(password), pos.id, branches]);
  await audit(requestId, actorOf(who), "staff_add", { staff: n, username, position: pos.name }, branches[0]);
  const [positions, bl] = await Promise.all([listPositions(requestId), listBranches(requestId)]);
  return { staff: staffPub(row, positions, bl), username, password, temp_days: STAFF_TEMP_DAYS };
}
export async function updateStaff(requestId, who, id, patch = {}) {
  if (who.kind === "staff") need(who, "staff");
  const s = await staffById(requestId, id); if (!s) throw bad("Staff member not found", 404);
  const posId = patch.position_id !== undefined && Number(patch.position_id) !== s.position_id ? Number(patch.position_id) : null;
  const newBranches = patch.branch_ids !== undefined ? await cleanBranches(requestId, patch.branch_ids) : null;
  await checkManager(requestId, who, { positionId: posId, branchIds: newBranches, target: s });
  const actor = actorOf(who);
  if (patch.name !== undefined || patch.phone !== undefined || patch.email !== undefined) {
    const n = patch.name !== undefined ? clean(patch.name, 80) : s.name; if (n.length < 2) throw bad("Write the staff member's name");
    const ph = patch.phone !== undefined ? clean(patch.phone, 30).replace(/[^\d+ ]/g, "") : s.phone;
    const em = patch.email !== undefined ? clean(patch.email, 120).toLowerCase() : s.email; if (em && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) throw bad("That email doesn't look right (or leave it empty)");
    if (n !== s.name || ph !== s.phone || em !== s.email) {
      await q(`UPDATE store_staff SET name = $2, phone = $3, email = $4 WHERE id = $1`, [s.id, n, ph, em]);
      await audit(requestId, actor, "staff_edit", { staff: n, from: { name: s.name, phone: s.phone, email: s.email }, to: { name: n, phone: ph, email: em } }, s.branch_ids?.[0]);
    }
  }
  if (posId) {
    const [from, to] = await Promise.all([s.position_id ? positionById(requestId, s.position_id) : null, positionById(requestId, posId)]);
    if (!to) throw bad("Position not found", 404);
    await q(`UPDATE store_staff SET position_id = $2 WHERE id = $1`, [s.id, to.id]);
    await audit(requestId, actor, "position_change", { staff: s.name, from: from?.name || "(none)", to: to.name }, s.branch_ids?.[0]);
  }
  if (newBranches && String(newBranches) !== String(s.branch_ids || [])) {
    await q(`UPDATE store_staff SET branch_ids = $2::int[] WHERE id = $1`, [s.id, newBranches]);
    const bl = await listBranches(requestId), nm = (ids) => ids.map((b) => bl.find((x) => x.id === b)?.name).filter(Boolean).join(", ");
    await audit(requestId, actor, "staff_edit", { staff: s.name, branches: { from: nm(s.branch_ids || []), to: nm(newBranches) } }, newBranches[0]);
  }
  if (patch.active !== undefined && Boolean(patch.active) !== s.active) {
    await q(`UPDATE store_staff SET active = $2 WHERE id = $1`, [s.id, Boolean(patch.active)]);
    await audit(requestId, actor, patch.active ? "staff_enabled" : "staff_disabled", { staff: s.name }, s.branch_ids?.[0]);
  }
  const [positions, bl] = await Promise.all([listPositions(requestId), listBranches(requestId)]);
  return staffPub(await staffById(requestId, s.id), positions, bl);
}
// A new temporary password: their old one (and every session) stops working; they must choose a new one.
export async function resetStaffPassword(requestId, who, id) {
  if (who.kind === "staff") need(who, "staff");
  const s = await staffById(requestId, id); if (!s) throw bad("Staff member not found", 404);
  await checkManager(requestId, who, { target: s });
  const password = newPassword();
  await q(`UPDATE store_staff SET pass_hash = $2, must_change = true, temp_expires = now() + interval '${STAFF_TEMP_DAYS} days' WHERE id = $1`, [s.id, hashPass(password)]);
  await audit(requestId, actorOf(who), "password_reset", { staff: s.name }, s.branch_ids?.[0]);
  return { username: s.username, password, temp_days: STAFF_TEMP_DAYS };
}

// ---------- Sales at the counter ----------
const PAY = { cash: "Cash", transfer: "Transfer", pos: "POS / card" };
export const PAY_LABEL = PAY;
async function saleBranch(requestId, who, shop, want) {
  const main = await mainBranchId(requestId);
  if (!branchesOn(shop)) return main;
  const scope = scopeOf(who, shop);
  const list = (await listBranches(requestId)).filter((b) => b.active);
  const ok = list.filter((b) => !scope || scope.includes(b.id));
  if (want && !ok.some((b) => b.id === Number(want))) throw bad("You can't sell for that branch", 403);
  const pick = ok.find((b) => b.id === Number(want)) || (ok.length === 1 ? ok[0] : null) || (!want && ok.find((b) => b.main));
  if (!pick) throw bad(want ? "You can't sell for that branch" : "Choose the branch", want ? 403 : 400);
  return pick.id;
}
// r: the store row (with brief and shop). items: [{ i, q, v }] from the product list (prices are never taken from the browser).
export async function recordSale(r, who, { items, discount_pct, pay, customer, branch_id, note } = {}) {
  need(who, "sell");
  if (!moduleOn(r.shop)) throw bad("Staff & sales records isn't switched on for this store.", 409);
  const { priceOrder } = await import("./shop.mjs");
  const o = priceOrder(r, items, { quote: true });
  if (!o.lines.length) throw bad("Add at least one item with a price");
  const pct = Math.max(0, Math.min(100, Math.round(Number(discount_pct) || 0)));
  if (pct > 0) {
    need(who, "discount");
    if (pct > maxDiscount(who.perms)) throw bad(`Your position allows discounts up to ${maxDiscount(who.perms)}%.`, 403);
  }
  const discount = Math.round(o.subtotal * pct / 100), total = o.subtotal - discount;
  const how = PAY[pay] ? pay : "cash";
  const branch = await saleBranch(r.id, who, r.shop, branch_id);
  const actor = actorOf(who);
  const ref = "S" + Date.now().toString(36).toUpperCase() + randomBytes(2).toString("hex").toUpperCase();
  const buyer = { name: clean(customer?.name, 80) || "Walk-in customer", phone: clean(customer?.phone, 30), note: clean(note, 200) };
  const [row] = await q(`INSERT INTO store_orders (request_id, ref, items, subtotal, delivery, total, buyer, status, method, paid_at, delivered_at, discount, staff_id, staff_name, branch_id, pay)
    VALUES ($1, $2, $3::jsonb, $4, 0, $5, $6::jsonb, 'paid', 'counter', now(), now(), $7, $8, $9, $10, $11) RETURNING *`,
    [r.id, ref, JSON.stringify(o.lines), o.subtotal, total, JSON.stringify(buyer), discount, who.kind === "staff" ? who.user.id : null, actor.name, branch, how]);
  const { takeStock } = await import("./shop.mjs");
  await takeStock(r, row);
  await audit(r.id, actor, "sale", { ref, total, discount, discount_pct: pct, pay: how, items: o.lines.map((l) => `${l.name} x${l.qty}`).join(", ") }, branch);
  return row;
}
async function orderInScope(r, who, ref) {
  const [o] = await q(`SELECT * FROM store_orders WHERE ref = $1 AND request_id = $2`, [String(ref || ""), r.id]);
  if (!o) throw bad("Order not found", 404);
  const scope = scopeOf(who, r.shop);
  if (scope) { const main = await mainBranchId(r.id); if (!scope.includes(o.branch_id || main)) throw bad("That order belongs to another branch.", 403); }
  return o;
}
export async function refundSale(r, who, { ref, amount, reason, restock }) {
  need(who, "refund");
  const o = await orderInScope(r, who, ref);
  if (o.status !== "paid") throw bad("Only paid orders can be refunded");
  const left = o.total - (o.refunded || 0);
  const n = Math.round(Number(String(amount ?? "").replace(/[^\d.]/g, "")));
  if (!n || n < 1) throw bad("Write the amount refunded");
  if (n > left) throw bad(`That's more than what's left to refund (₦${left.toLocaleString("en-NG")}).`);
  const actor = actorOf(who), main = await mainBranchId(r.id);
  const entry = { amount: n, at: new Date().toISOString(), by: actor.name, staff_id: who.kind === "staff" ? who.user.id : null, branch_id: o.branch_id || main, reason: clean(reason, 200) };
  const [row] = await q(`UPDATE store_orders SET refunded = refunded + $2, refunds = refunds || $3::jsonb WHERE id = $1 AND refunded + $2 <= total RETURNING *`, [o.id, n, JSON.stringify([entry])]);
  if (!row) throw bad("This order changed. Refresh and try again.", 409);
  if (restock && row.refunded >= row.total) { const { giveStockBack } = await import("./shop.mjs"); await giveStockBack(r, row); }
  await audit(r.id, actor, "refund", { ref: o.ref, amount: n, refunded: row.refunded, total: row.total, reason: entry.reason }, entry.branch_id);
  return row;
}
// Order changes from My store (confirm paid, packed, delivered, cancel…) by anyone: who, branch and time go on the order.
export async function orderAction(r, who, ref, act, amount) {
  need(who, "edit_orders");
  const o = await orderInScope(r, who, ref);
  const { ownerOrderAction, recordInstalment } = await import("./shop.mjs");
  const row = act === "payment" ? await recordInstalment(r.id, o.ref, amount) : await ownerOrderAction(r.id, o.ref, act);
  if (!moduleOn(r.shop)) return row;
  const actor = actorOf(who), main = await mainBranchId(r.id);
  const entry = { do: act, by: actor.name, staff_id: who.kind === "staff" ? who.user.id : null, branch_id: o.branch_id || main, at: new Date().toISOString(), ...(act === "payment" ? { amount: Number(amount) || 0 } : {}) };
  await q(`UPDATE store_orders SET edits = edits || $2::jsonb, branch_id = COALESCE(branch_id, $3) WHERE id = $1`, [o.id, JSON.stringify([entry]), main]);
  await audit(r.id, actor, act === "cancel" ? "order_cancel" : "order_edit", { ref: o.ref, change: act, ...(act === "payment" ? { amount: entry.amount } : {}) }, entry.branch_id);
  return { ...row, edits: [...(o.edits || []), entry] };
}

// ---------- Sales reports ----------
// period: day | week | month. Groups paid sales (online and counter) by period and staff member, in Lagos time.
// own: only this staff member's sales (View own sales). branches: only these branches (staff in a branch).
export async function salesReport(requestId, { period = "day", from, to, staffId = null, branchId = null, branches = null } = {}) {
  await ensureSchema();
  const p = ["day", "week", "month"].includes(period) ? period : "day";
  const main = await mainBranchId(requestId);
  const today = new Date(Date.now() + 3600000).toISOString().slice(0, 10);
  const f = /^\d{4}-\d{2}-\d{2}$/.test(String(from || "")) ? from : new Date(Date.now() + 3600000 - 30 * 86400000).toISOString().slice(0, 10);
  const t = /^\d{4}-\d{2}-\d{2}$/.test(String(to || "")) ? to : today;
  const rows = await q(`SELECT to_char(date_trunc($2, paid_at AT TIME ZONE 'Africa/Lagos'), 'YYYY-MM-DD') AS period, COALESCE(staff_id, 0) AS staff_id,
      COALESCE(MAX(staff_name), CASE WHEN MAX(method) = 'counter' THEN 'Owner' ELSE 'Online orders' END) AS staff, COALESCE(branch_id, $6) AS branch_id,
      COUNT(*)::int AS sales, COALESCE(SUM(subtotal), 0)::bigint AS gross, COALESCE(SUM(discount), 0)::bigint AS discounts, COALESCE(SUM(refunded), 0)::bigint AS refunds, COALESCE(SUM(total - refunded), 0)::bigint AS net
    FROM store_orders WHERE request_id = $1 AND status = 'paid' AND paid_at IS NOT NULL
      AND (paid_at AT TIME ZONE 'Africa/Lagos')::date BETWEEN $3::date AND $4::date
      AND ($5::int IS NULL OR COALESCE(staff_id, 0) = $5) AND ($7::int IS NULL OR COALESCE(branch_id, $6) = $7) AND ($8::int[] IS NULL OR COALESCE(branch_id, $6) = ANY($8::int[]))
    GROUP BY 1, 2, 4, CASE WHEN staff_id IS NULL THEN method = 'counter' END ORDER BY 1 DESC, net DESC`,
    [Number(requestId), p, f, t, staffId === null || staffId === undefined || staffId === "" ? null : Number(staffId), main, branchId ? Number(branchId) : null, branches]);
  const bl = await listBranches(requestId);
  const out = rows.map((x) => ({ ...x, gross: Number(x.gross), discounts: Number(x.discounts), refunds: Number(x.refunds), net: Number(x.net), branch: bl.find((b) => b.id === x.branch_id)?.name || "" }));
  const totals = out.reduce((a, x) => ({ sales: a.sales + x.sales, gross: a.gross + x.gross, discounts: a.discounts + x.discounts, refunds: a.refunds + x.refunds, net: a.net + x.net }), { sales: 0, gross: 0, discounts: 0, refunds: 0, net: 0 });
  const byStaff = Object.values(out.reduce((a, x) => { const k = x.staff_id + ":" + x.staff; (a[k] = a[k] || { staff_id: x.staff_id, staff: x.staff, sales: 0, net: 0 }); a[k].sales += x.sales; a[k].net += x.net; return a; }, {})).sort((a, b) => b.net - a.net);
  return { period: p, from: f, to: t, rows: out, totals, byStaff };
}
export function reportCsv(rep, withBranch) {
  const head = ["Period", "Staff", ...(withBranch ? ["Branch"] : []), "Sales", "Gross (₦)", "Discounts (₦)", "Refunds (₦)", "Net (₦)"];
  const cell = (v) => { const t = String(v ?? ""); return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
  return [head, ...rep.rows.map((x) => [x.period, x.staff, ...(withBranch ? [x.branch] : []), x.sales, x.gross, x.discounts, x.refunds, x.net])].map((r) => r.map(cell).join(",")).join("\n");
}

// ---------- Chat control (SIRRADDO's "Change with chat" panel on the client card) ----------
// The AI only returns steps; each step runs through the checked functions above (as SIRRADDO, the owner's powers).
// It never sees or edits passwords, logins or payment code: new staff get a random temporary password, shown once.
export const STAFF_CHAT_RE = /\b(staff|cashier|attendant|supervisor|manager|position|positions|permission|branch(es)?|sales? (this|last|today|per|by|report)|each person|who sold|employee|worker|disable|enable|temporary password)\b/i;
const CHAT_RULES = `You set up the "Staff & sales records" of an online store from the owner's request. Reply with ONLY JSON:
{"understood":"one sentence","steps":[...],"not_done":["anything you can't do, in plain words"]}
Steps (use only these; names exactly as in the lists you are given, or the new name asked for):
{"do":"add_staff","name":"Ade","position":"<position name>","phone":"","email":""${""}}   (one step per person; position: the one asked, else the first position)
{"do":"change_position","staff":"<name>","position":"<position name>"}
{"do":"disable_staff","staff":"<name>"}  {"do":"enable_staff","staff":"<name>"}  {"do":"new_password","staff":"<name>"}
{"do":"add_position","name":"<name>","perms":["sell","discount",...],"discount_max":10}
{"do":"edit_position","position":"<name>","name":"<new name, optional>","perms":[...all the permissions it should have...],"discount_max":10}
{"do":"delete_position","position":"<name>"}
{"do":"add_branch","name":"<name>"}  {"do":"rename_branch","branch":"<name>","name":"<new name>"}   (only if branches are on)
{"do":"move_staff","staff":"<name>","branches":["<branch name>"]}   (only if branches are on)
{"do":"report","period":"day|week|month","range":"today|this_week|last_7_days|this_month|last_30_days|last_month","staff":"<name, optional>"}
Permissions: sell, discount (with discount_max %), refund, edit_orders, prices, stock, own_sales, all_sales, staff.
Rules: do exactly what is asked. Never invent phone numbers or emails. Never touch passwords except "new_password" (the system makes a random temporary one).`;
function rangeDates(range) {
  const now = new Date(Date.now() + 3600000), d = (x) => x.toISOString().slice(0, 10), day = 86400000;
  const today = d(now), dow = (now.getUTCDay() + 6) % 7;
  switch (range) {
    case "today": return [today, today];
    case "this_week": return [d(new Date(now - dow * day)), today];
    case "last_7_days": return [d(new Date(now - 6 * day)), today];
    case "last_month": { const a = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)), b = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0)); return [d(a), d(b)]; }
    case "last_30_days": return [d(new Date(now - 29 * day)), today];
    default: return [d(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))), today];
  }
}
export async function staffChat(requestId, message, by = "SIRRADDO (chat)", budgetMs = 40000) {
  const sh = await shopOf(requestId);
  if (!moduleOn(sh)) throw bad("Staff & sales records isn't switched on for this store. Switch it on in the store section first.");
  const [staff, positions, branches] = await Promise.all([listStaff(requestId), listPositions(requestId), listBranches(requestId)]);
  const { pickProvider, friendlyAiError, ensureAiBackup } = await import("./providers.mjs");
  await ensureAiBackup();
  const provider = pickProvider();
  if (!provider) throw bad("No AI is set up yet (Admin → Settings → Keys & connections).");
  const prompt = `POSITIONS: ${positions.filter((p) => !p.fixed).map((p) => `${p.name} [${Object.keys(p.perms).filter((k) => KEYS.includes(k)).join(", ")}${p.perms.discount_max ? `; discounts up to ${p.perms.discount_max}%` : ""}]`).join(" | ")}
STAFF: ${staff.map((x) => `${x.name} (${x.position}${x.active ? "" : ", disabled"})`).join(" | ") || "(none yet)"}
BRANCHES: ${branchesOn(sh) ? `${branches.filter((b) => b.active).map((b) => b.name).join(" | ")} (limit ${branchLimit(sh)})` : "off (the store is one shop: no branch steps)"}

THE REQUEST:
${clean(message, 2000)}`;
  let out;
  try { out = await provider.call(provider.start([{ role: "user", content: prompt }]), CHAT_RULES, [], budgetMs, { maxTokens: 2500, attemptMs: budgetMs - 1500 }); }
  catch (e) { throw bad(friendlyAiError(e)); }
  const t = String(out.text || "");
  let j; try { j = JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)); } catch { throw bad("The AI didn't return usable steps. Please try again or say it another way."); }
  const actor = { type: "sirraddo", name: by };
  const who = { kind: "owner", user: { id: 0, name: by }, perms: OWNER_PERMS };
  const results = [], logins = [], notDone = (Array.isArray(j.not_done) ? j.not_done : []).map((x) => clean(x, 200)).filter(Boolean).slice(0, 8);
  let report = null;
  const one = async (name) => { const m = await staffByName(requestId, name); if (!m.length) throw bad(`no staff member called "${clean(name, 40)}"`); if (m.length > 1) throw bad(`more than one staff member matches "${clean(name, 40)}"`); return m[0]; };
  const pos = async (name) => { const p = await positionByName(requestId, name); if (!p) throw bad(`no position called "${clean(name, 40)}"`); return p; };
  for (const st of (Array.isArray(j.steps) ? j.steps : []).slice(0, 40)) {
    const line = (txt) => results.push({ ok: true, text: txt });
    try {
      if (st.do === "add_staff") {
        const p = st.position ? await pos(st.position) : (await listPositions(requestId)).find((x) => !x.fixed);
        const made = await createStaff(requestId, who, { name: st.name, phone: st.phone, email: st.email, position_id: p.id, branch_ids: [] });
        logins.push({ name: made.staff.name, username: made.username, password: made.password, temp_days: made.temp_days });
        line(`Added ${made.staff.name} as ${p.name} (username ${made.username})`);
      } else if (st.do === "change_position") {
        const s = await one(st.staff), p = await pos(st.position);
        await updateStaff(requestId, who, s.id, { position_id: p.id }); line(`${s.name} is now ${p.name}`);
      } else if (st.do === "disable_staff" || st.do === "enable_staff") {
        const s = await one(st.staff); await updateStaff(requestId, who, s.id, { active: st.do === "enable_staff" }); line(`${s.name} ${st.do === "enable_staff" ? "switched on" : "disabled (their records stay)"}`);
      } else if (st.do === "new_password") {
        const s = await one(st.staff); const k = await resetStaffPassword(requestId, who, s.id); logins.push({ name: s.name, username: k.username, password: k.password, temp_days: k.temp_days }); line(`New temporary password for ${s.name}`);
      } else if (st.do === "add_position") {
        const p = await savePosition(requestId, actor, { name: st.name, perms: { ...Object.fromEntries((st.perms || []).map((k) => [k, true])), discount_max: st.discount_max } });
        line(`Position "${p.name}" added: ${Object.keys(p.perms).filter((k) => KEYS.includes(k)).map((k) => PERMS[k]).join(", ") || "no permissions"}${p.perms.discount_max ? ` (discounts up to ${p.perms.discount_max}%)` : ""}`);
      } else if (st.do === "edit_position") {
        const cur = await pos(st.position);
        const perms = Array.isArray(st.perms) ? { ...Object.fromEntries(st.perms.map((k) => [k, true])), discount_max: st.discount_max ?? cur.perms?.discount_max } : undefined;
        const p = await savePosition(requestId, actor, { id: cur.id, name: st.name || cur.name, perms }); line(`Position "${p.name}" updated`);
      } else if (st.do === "delete_position") {
        const cur = await pos(st.position); await deletePosition(requestId, actor, cur.id); line(`Position "${cur.name}" deleted`);
      } else if (st.do === "add_branch") {
        const b = await addBranch(requestId, actor, st.name); line(`Branch "${b.name}" added`);
      } else if (st.do === "rename_branch") {
        const b = await branchByName(requestId, st.branch); if (!b) throw bad(`no branch called "${clean(st.branch, 40)}"`);
        await updateBranch(requestId, actor, b.id, { name: st.name }); line(`Branch "${b.name}" renamed to "${clean(st.name, 60)}"`);
      } else if (st.do === "move_staff") {
        if (!branchesOn(sh)) throw bad("branches are off for this store");
        const s = await one(st.staff), ids = [];
        for (const n of st.branches || []) { const b = await branchByName(requestId, n); if (!b) throw bad(`no branch called "${clean(n, 40)}"`); ids.push(b.id); }
        await updateStaff(requestId, who, s.id, { branch_ids: ids }); line(`${s.name} now works in ${(st.branches || []).join(", ")}`);
      } else if (st.do === "report") {
        const [from, to] = rangeDates(st.range);
        const sid = st.staff ? (await one(st.staff)).id : null;
        report = await salesReport(requestId, { period: st.period, from, to, staffId: sid });
        line(`Sales ${from} to ${to}${st.staff ? ` for ${clean(st.staff, 40)}` : ""}: ${report.totals.sales} sale(s), ₦${report.totals.net.toLocaleString("en-NG")} net`);
      } else results.push({ ok: false, text: `Skipped an unknown step (${clean(st.do, 30)})` });
    } catch (e) { results.push({ ok: false, text: `${clean(st.do, 30).replace(/_/g, " ")}${st.name || st.staff ? ` (${clean(st.name || st.staff, 40)})` : ""}: not done, ${e.message}` }); }
  }
  return { understood: clean(j.understood, 300), results, logins, report, not_done: notDone };
}
