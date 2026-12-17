// Free web addresses on our domain (theirname.sirraddo.com.ng) for Mini websites and QR menus.
// One name per business: never one of ours, never one already live, never one another open order has chosen.
import { q, dbConfigured } from "./store.mjs";

export const OWN_DOMAIN = (process.env.OWN_DOMAIN || "sirraddo.com.ng").toLowerCase();
export const RESERVED = new Set(["www", "mail", "email", "api", "admin", "staff", "app", "apps", "pay", "shop", "store", "demo", "files", "cdn", "ftp", "smtp", "imap", "pop",
  "webmail", "cpanel", "ns1", "ns2", "blog", "help", "support", "status", "test", "dev", "staging", "zappi", "zappipay", "taskverse", "sirraddo", "invoices", "receipts", "info", "my"]);

// Why a name can't be used at all (wrong shape or kept for us), or "" when it's fine.
export function freeNameProblem(sub) {
  sub = String(sub || "");
  if (sub.length < 3) return "Please use at least 3 letters or numbers.";
  if (!/^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/.test(sub)) return "Use only letters, numbers and dashes (not at the start or end).";
  if (RESERVED.has(sub)) return "That name is kept for SIRRADDO. Please try another.";
  return "";
}

// Already live for another customer, or chosen on another order that is still open?
export async function freeTaken(sub, exceptId = 0) {
  if (!dbConfigured()) return false;
  const rows = await q(
    `SELECT id FROM customer_requests WHERE id <> $3 AND (
       lower(hosting->>'domain') = $1
       OR (desk->'address'->>'type' = 'free' AND desk->'address'->>'sub' = $2 AND status <> 'lost'))
     LIMIT 1`, [`${sub}.${OWN_DOMAIN}`, sub, Number(exceptId) || 0]).catch(() => []);
  return rows.length > 0;
}

// For the order form: is it free, and if not, a couple of names that are.
export async function checkFreeName(sub) {
  const problem = freeNameProblem(sub);
  if (problem) return { ok: false, sub, error: problem, suggestions: [] };
  if (!(await freeTaken(sub))) return { ok: true, sub };
  const ideas = [`${sub}ng`, `${sub}ibadan`, `my${sub}`, `${sub}online`, `${sub}hq`].filter((x) => x.length <= 40 && !freeNameProblem(x));
  const free = [];
  for (const x of ideas) { if (!(await freeTaken(x))) free.push(x); if (free.length === 2) break; }
  return { ok: false, sub, error: `${sub}.${OWN_DOMAIN} is already taken.`, suggestions: free };
}
