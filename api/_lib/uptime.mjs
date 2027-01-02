// 🟢 Uptime monitoring (Phase 8): every 5 minutes each live customer website (and our own) is opened once.
// Two failed checks in a row → one alert email to you ("down"), then one when it's back ("back up after 25 min").
// History is kept 90 days. On the 1st of each month, customers on a care plan get "Your website was up 99.9% in
// November" by email (once). The daily run still does the slower SSL-certificate check.
import { q, ensureSchema, sendCustomerEmail, customerEmailConfigured, customerEmail, claimMeta, esc, reference } from "./store.mjs";

const DOWN_AFTER = 2; // failed checks in a row before an alert (avoids alerts for a single slow answer)
let ready = false, running = false;
async function schema() {
  if (ready) return;
  await ensureSchema();
  await q(`CREATE TABLE IF NOT EXISTS uptime_checks (id BIGSERIAL PRIMARY KEY, site TEXT NOT NULL, request_id INTEGER, at TIMESTAMPTZ NOT NULL DEFAULT now(), up BOOLEAN NOT NULL, status TEXT NOT NULL, ms INTEGER)`);
  await q(`CREATE INDEX IF NOT EXISTS uptime_checks_site_at ON uptime_checks (site, at)`);
  await q(`CREATE TABLE IF NOT EXISTS uptime_sites (site TEXT PRIMARY KEY, request_id INTEGER, url TEXT NOT NULL, fails INTEGER NOT NULL DEFAULT 0,
    down_since TIMESTAMPTZ, alerted BOOLEAN NOT NULL DEFAULT false, last_status TEXT, last_at TIMESTAMPTZ, paused BOOLEAN NOT NULL DEFAULT false)`);
  ready = true;
}

/** One check: GET with a 10 s limit. If it can't connect, try again after a short wait, because this server's
 * own internet link sometimes drops for a few seconds while the site itself is fine (those caused false alerts). */
export async function quickCheck(url, { retryAfter = 15000 } = {}) {
  const first = await onceCheck(url);
  if (first.up || /^HTTP/.test(first.status) || !retryAfter) return first;
  await new Promise((r) => setTimeout(r, retryAfter));
  return onceCheck(url);
}
async function onceCheck(url) {
  const t0 = Date.now();
  try {
    const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), 10000);
    const res = await fetch(url, { redirect: "follow", signal: ctrl.signal, headers: { "User-Agent": "SIRRADDO uptime check" } });
    clearTimeout(timer);
    return { up: res.status < 400, status: res.status < 400 ? "up" : `HTTP ${res.status}`, ms: Date.now() - t0 };
  } catch (e) {
    return { up: false, status: e.name === "AbortError" ? "no answer in 10 s" : "can't connect", ms: Date.now() - t0 };
  }
}

/** What is watched: our own website plus every live customer website. */
export async function watchedSites(ownUrl) {
  const rows = await q(`SELECT id, name, business, website_url FROM customer_requests WHERE status = 'won' AND coalesce(website_url, '') <> '' ORDER BY id`);
  const list = [];
  if (ownUrl) list.push({ site: "own", request_id: null, url: ownUrl, name: "Your own website" });
  for (const r of rows) if (/^https?:\/\//.test(r.website_url)) list.push({ site: `r${r.id}`, request_id: r.id, url: r.website_url, name: r.business || r.name });
  return list;
}

const mins = (a, b) => Math.max(1, Math.round((b - a) / 60000));
/** The 5-minute run. check(url) can be swapped in tests. */
export async function runUptime({ now = new Date(), check = quickCheck, ownUrl } = {}) {
  if (running) return { skipped: "still running" };
  running = true;
  try {
    await schema();
    const { SITE } = await import("./automation.mjs");
    const sites = await watchedSites(ownUrl === undefined ? SITE : ownUrl);
    const state = Object.fromEntries((await q(`SELECT * FROM uptime_sites`)).map((s) => [s.site, s]));
    const out = { checked: 0, down: [], recovered: [] };
    await Promise.all(sites.slice(0, 200).map(async (s) => {
      const st = state[s.site];
      if (st?.paused) return;
      const c = await check(s.url);
      out.checked++;
      await q(`INSERT INTO uptime_checks (site, request_id, at, up, status, ms) VALUES ($1,$2,$3,$4,$5,$6)`, [s.site, s.request_id, now, c.up, c.status, c.ms ?? null]);
      const fails = c.up ? 0 : (st?.fails || 0) + 1;
      let downSince = c.up ? null : st?.down_since || now, alerted = c.up ? false : Boolean(st?.alerted);
      if (!c.up && fails >= DOWN_AFTER && !alerted) {
        alerted = true; out.down.push(s.name);
        await notify("down", s, { status: c.status, since: downSince, now });
      }
      if (c.up && st?.alerted) { out.recovered.push(s.name); await notify("up", s, { since: st.down_since, now }); }
      await q(`INSERT INTO uptime_sites (site, request_id, url, fails, down_since, alerted, last_status, last_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
        ON CONFLICT (site) DO UPDATE SET request_id = $2, url = $3, fails = $4, down_since = $5, alerted = $6, last_status = $7, last_at = $8`,
        [s.site, s.request_id, s.url, fails, downSince, alerted, c.status, now]);
    }));
    // Keep 90 days of history (cleared about once an hour).
    if (now.getUTCMinutes() < 5) await q(`DELETE FROM uptime_checks WHERE at < $1`, [new Date(now.getTime() - 90 * 86400000)]);
    return out;
  } finally { running = false; }
}

async function notify(kind, s, { status, since, now }) {
  const { alert } = await import("./alerts.mjs");
  const ref = s.request_id ? ` (${reference(s.request_id)})` : "";
  if (kind === "down") {
    await alert("uptime", `${s.name} is down`, `<p><b>${esc(s.name)}</b>${ref} is not answering: ${esc(status)}.</p><p><a href="${esc(s.url)}">${esc(s.url)}</a> · down since ${esc(new Date(since).toISOString().slice(11, 16))} UTC.</p><p>We'll email again when it's back. Admin → Dashboard → 🟢 Uptime shows the history.</p>`).catch(() => {});
  } else {
    await alert("uptime", `${s.name} is back up`, `<p><b>${esc(s.name)}</b>${ref} is back up after about ${mins(new Date(since), now)} minutes.</p><p><a href="${esc(s.url)}">${esc(s.url)}</a></p>`).catch(() => {});
  }
}

/** % of checks that were up between two dates (null when there were no checks). */
export async function uptimePct(site, from, to) {
  await schema();
  const [r] = await q(`SELECT count(*)::int AS n, count(*) FILTER (WHERE up)::int AS u FROM uptime_checks WHERE site = $1 AND at >= $2 AND at < $3`, [site, from, to]);
  return r.n ? Math.floor((r.u / r.n) * 10000) / 100 : null;
}
/** Downtime spells (consecutive failed checks) for a site since a date, newest first. */
export async function incidents(site, from) {
  await schema();
  const rows = await q(`SELECT at, up, status FROM uptime_checks WHERE site = $1 AND at >= $2 ORDER BY at`, [site, from]);
  const list = []; let cur = null;
  for (const c of rows) {
    if (!c.up) { if (!cur) cur = { from: c.at, to: c.at, status: c.status, checks: 0 }; cur.to = c.at; cur.checks++; }
    else if (cur) { cur.to = c.at; list.push(cur); cur = null; }
  }
  if (cur) { cur.ongoing = true; list.push(cur); }
  return list.reverse().slice(0, 30).map((x) => ({ ...x, minutes: x.ongoing ? null : mins(new Date(x.from), new Date(x.to)) }));
}

/** Admin overview: every watched site with status, 24 h / 30 day uptime and recent incidents. */
export async function overview(now = new Date()) {
  await schema();
  const sites = await q(`SELECT site, request_id, url, fails, down_since, alerted, last_status, last_at, paused FROM uptime_sites ORDER BY site = 'own' DESC, site`);
  const day = new Date(now.getTime() - 86400000), month = new Date(now.getTime() - 30 * 86400000);
  const names = Object.fromEntries((await q(`SELECT id, coalesce(nullif(business, ''), name) AS n FROM customer_requests WHERE id = ANY($1)`, [sites.map((s) => s.request_id).filter(Boolean)])).map((r) => [r.id, r.n]));
  return Promise.all(sites.map(async (s) => ({ ...s, name: s.site === "own" ? "Your own website" : names[s.request_id] || s.url, ref: s.request_id ? reference(s.request_id) : "",
    up: s.fails === 0, day: await uptimePct(s.site, day, now), month: await uptimePct(s.site, month, now), incidents: (await incidents(s.site, month)).slice(0, 5) })));
}
export async function setPaused(site, paused) { await schema(); await q(`UPDATE uptime_sites SET paused = $2, fails = 0, alerted = false, down_since = NULL WHERE site = $1`, [String(site), Boolean(paused)]); }

// ---------- Monthly "your website was up 99.x%" for care-plan customers ----------
const CARE = /care/i;
const monthName = (ym) => new Date(ym + "-15T00:00:00Z").toLocaleString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
export async function monthlyUptimeReports(now = new Date()) {
  const lagos = new Date(now.getTime() + 3600e3);
  if (lagos.getUTCDate() !== 1) return { skipped: "not the 1st" };
  await schema();
  const to = new Date(Date.UTC(lagos.getUTCFullYear(), lagos.getUTCMonth(), 1) - 3600e3);
  const from = new Date(Date.UTC(lagos.getUTCFullYear(), lagos.getUTCMonth() - 1, 1) - 3600e3);
  const ym = new Date(from.getTime() + 3600e3).toISOString().slice(0, 7);
  const rows = await q(`SELECT id, name, business, email, contact, website_url, services FROM customer_requests WHERE status = 'won' AND coalesce(website_url, '') <> ''`);
  const sent = [];
  const { customerHtml } = await import("./automation.mjs");
  for (const r of rows) {
    if (!(Array.isArray(r.services) && r.services.some((s) => s.active !== false && CARE.test(s.name || "")))) continue;
    const pct = await uptimePct(`r${r.id}`, from, to);
    if (pct == null) continue;
    const to1 = customerEmail(r);
    if (!to1 || !customerEmailConfigured()) continue;
    if (!(await claimMeta(`uptime_report:${ym}:${r.id}`, now.toISOString()))) continue;
    const inc = (await incidents(`r${r.id}`, from)).filter((x) => new Date(x.from) < to);
    const shown = pct >= 99.99 ? "100" : pct.toFixed(pct >= 99 ? 2 : 1);
    await sendCustomerEmail(to1, `Your website was up ${shown}% in ${monthName(ym)}`, customerHtml(r, [
      `Your care plan includes checking your website every 5 minutes. In <b>${esc(monthName(ym))}</b>, <a href="${esc(r.website_url)}">${esc(String(r.website_url).replace(/^https?:\/\//, "").replace(/\/$/, ""))}</a> was up <b>${shown}%</b> of the time.`,
      inc.length ? `It was briefly unreachable ${inc.length === 1 ? "once" : inc.length + " times"}${inc.some((x) => x.minutes) ? ` (about ${inc.reduce((s, x) => s + (x.minutes || 0), 0)} minutes in total)` : ""}. We were alerted each time and checked it.` : "There were no interruptions.",
    ])).then(() => sent.push(r.id)).catch((e) => console.error("uptime report email failed", e?.message));
  }
  return { month: ym, sent: sent.length };
}

// 🗄️ Lets a restore create these tables before putting rows back.
export const ensureTables = () => schema();
