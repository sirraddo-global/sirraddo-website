// 📦 Bulk packages for schools, churches, events and shops with branches, e.g. "10 flyers + 30 social posts + 1 banner".
// You build them in admin (Packages → Bulk packages) from your quick services (and their add-ons), with a price, deposit,
// validity and on/off. Customers order one on /bulk (paid on /pay) or ask for a quote. Once the deposit is paid, the
// order makes one linked job per line on the board ("Flyer design: 6 of 10 done"); each "+1 done" is counted, and
// what's used and what's left shows on the package. The last piece is delivered only once the package is paid in full.
import { getMeta, setMeta, saveRequest, getRequest, updateRequest, ensureDocToken, reference, q } from "./store.mjs";
import { QUICK_SERVICES } from "./graphics.mjs";
import { getCatalog, priceOf, addonsFor } from "./catalog.mjs";
import { projectPaid, depositOf } from "./docs.mjs";

export const BULK_INTEREST = "Bulk package";
export const BULK_QUOTE = "Bulk package quote";
export const AUDIENCES = ["Schools", "Churches & mosques", "Events", "Shops with branches", "Anyone"];
const clip = (v, n) => String(v ?? "").replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
const svcOf = (key) => QUICK_SERVICES.find((s) => s.key === key);
const N = (n) => Number(n).toLocaleString("en-NG");

export async function getBulk() {
  try { const v = JSON.parse((await getMeta(["bulk_packages"])).bulk_packages || "[]"); return Array.isArray(v) ? v : []; } catch { return []; }
}
/** Saves every package (owner). Each line must be one of your quick services; add-ons must be offered on it. */
export async function saveBulk(list = []) {
  const cat = await getCatalog(), ids = new Set();
  const out = (Array.isArray(list) ? list : []).slice(0, 40).map((p) => {
    const name = clip(p.name, 80); if (name.length < 3) throw bad("Give each package a name (e.g. School term pack).");
    let id = slug(p.id || name) || "package"; while (ids.has(id)) id += "-2"; ids.add(id);
    const items = (Array.isArray(p.items) ? p.items : []).slice(0, 12).map((it) => {
      const svc = svcOf(it.key); if (!svc) throw bad(`${name}: choose a service for each line.`);
      const qty = Math.round(Number(it.qty)); if (!(qty >= 1 && qty <= 1000)) throw bad(`${name}: quantity 1 to 1000.`);
      const offered = addonsFor(svc.key, cat).map((a) => a.id);
      const addons = [...new Set((Array.isArray(it.addons) ? it.addons : []).map(String))].filter((a) => offered.includes(a));
      return { key: svc.key, qty, label: clip(it.label, 40), addons };
    });
    if (!items.length) throw bad(`${name}: add at least one line (e.g. 10 × Flyer design).`);
    const price = Math.round(Number(String(p.price ?? "").replace(/[^\d.]/g, "")));
    if (!(price >= 1000 && price <= 50_000_000)) throw bad(`${name}: price ₦1,000 to ₦50,000,000.`);
    const dep = Math.round(Number(p.deposit_pct ?? 100)); if (!(dep >= 10 && dep <= 100)) throw bad(`${name}: deposit 10% to 100%.`);
    const valid = Math.round(Number(p.valid_days ?? 90)); if (!(valid >= 7 && valid <= 730)) throw bad(`${name}: valid for 7 to 730 days.`);
    return { id, name, audience: AUDIENCES.includes(p.audience) ? p.audience : "Anyone", note: clip(p.note, 300), items, price, deposit_pct: dep, valid_days: valid, on: p.on !== false, show_saving: p.show_saving === true };
  });
  await setMeta("bulk_packages", JSON.stringify(out));
  return out;
}

// What each line is and what it would cost separately (from your live prices), so the saving shown is honest.
function describe(p, cat) {
  const lines = p.items.map((it) => {
    const svc = svcOf(it.key); if (!svc) return null;
    const adds = addonsFor(svc.key, cat).filter((a) => it.addons.includes(a.id));
    const each = priceOf(svc, cat) + adds.reduce((s, a) => s + Number(a.price || 0), 0);
    return { key: it.key, qty: it.qty, label: it.label || svc.interest, addons: adds.map((a) => a.label), each, worth: each * it.qty };
  }).filter(Boolean);
  const worth = lines.reduce((s, l) => s + l.worth, 0);
  return { id: p.id, name: p.name, audience: p.audience, note: p.note, price: p.price, deposit_pct: p.deposit_pct, valid_days: p.valid_days, lines, worth, saving: Math.max(0, worth - p.price) };
}
export async function publicBulk() {
  const cat = await getCatalog();
  // The "separately" price assumes each line is one order of that service; you choose whether to show it (some services are sets).
  return { packages: (await getBulk()).filter((p) => p.on).map((p) => { const d = describe(p, cat); if (!p.show_saving) { d.worth = 0; d.saving = 0; } return d; }), audiences: AUDIENCES };
}
export async function adminBulk() {
  const cat = await getCatalog(), list = await getBulk();
  const orders = await q(`SELECT id, quote_amount, payments, desk, status FROM customer_requests WHERE desk ? 'package'`);
  return { packages: list.map((p) => {
    const mine = orders.filter((o) => o.desk.package.id === p.id && o.status !== "lost");
    return { ...p, view: describe(p, cat), orders: mine.length, paid: mine.filter((o) => projectPaid(o) > 0).length, revenue: mine.reduce((s, o) => s + projectPaid(o), 0) };
  }), audiences: AUDIENCES, services: QUICK_SERVICES.map((s) => ({ key: s.key, name: s.interest, addons: addonsFor(s.key, cat).map((a) => ({ id: a.id, label: a.label })) })) };
}

const who = (body) => {
  const name = clip(body.name, 120), contact = clip(body.contact, 30), email = clip(body.email, 200).toLowerCase(), business = clip(body.business, 120);
  if (name.length < 2) throw bad("Please enter your name.");
  if (contact.replace(/\D/g, "").length < 10) throw bad("Please enter your WhatsApp or phone number.");
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw bad("Please check your email.");
  return { name, contact, email, business };
};
/** Order a package: one order at the package price (deposit as you set), paid on /pay. */
export async function orderBulk(body = {}) {
  const p = (await getBulk()).find((x) => x.on && x.id === body.id);
  if (!p) throw bad("This package isn't available any more.", 404);
  const c = who(body), d = describe(p, await getCatalog()), note = clip(body.note, 800);
  const details = [`BULK PACKAGE: ${p.name}`, ...d.lines.map((l) => `• ${l.qty} × ${l.label}${l.addons.length ? ` (with ${l.addons.join(", ")})` : ""}`),
    `Price: ₦${N(p.price)} (deposit ${p.deposit_pct}%) · valid ${p.valid_days} days from payment`, c.business ? `Business: ${c.business}` : "", note ? `Note: ${note}` : ""].filter(Boolean).join("\n");
  const saved = await saveRequest({ sessionId: `bulk-${c.contact.replace(/\D/g, "")}-${Date.now().toString(36)}`, source: "bulk", ...c, interest: BULK_INTEREST, details, page: "/bulk", transcript: [] });
  if (!saved) throw bad("Couldn't save right now. Please message us on WhatsApp.", 503);
  const { setDesk } = await import("./desk.mjs");
  await setDesk(saved.id, { package: { id: p.id, name: p.name, valid_days: p.valid_days, lines: d.lines.map((l) => ({ key: l.key, label: l.label, qty: l.qty, addons: l.addons })) },
    lines: [{ label: `${p.name}: ${d.lines.map((l) => `${l.qty} × ${l.label}`).join(", ")}`, amount: p.price }] });
  await updateRequest(saved.id, { quote_amount: p.price, deposit_pct: p.deposit_pct });
  const row = await ensureDocToken(saved.id);
  return { ref: reference(saved.id), pay: `/pay?t=${row.doc_token}`, id: saved.id };
}
/** Ask for a quote (their own mix): a request for you to price; nothing to pay yet. */
export async function quoteBulk(body = {}) {
  const c = who(body), need = clip(body.need, 1500);
  if (need.length < 10) throw bad("Tell us what you need (e.g. 20 flyers, 50 social posts, 2 banners, for our school's term).");
  const base = (await getBulk()).find((x) => x.id === body.id);
  const details = [`BULK QUOTE REQUEST${base ? ` (based on ${base.name})` : ""}`, `For: ${clip(body.audience, 40) || "—"}`, c.business ? `Business: ${c.business}` : "", "", need].filter((x) => x !== null).join("\n");
  const saved = await saveRequest({ sessionId: `bulkq-${c.contact.replace(/\D/g, "")}-${Date.now().toString(36)}`, source: "bulk", ...c, interest: BULK_QUOTE, details, page: "/bulk", transcript: [] });
  if (!saved) throw bad("Couldn't save right now. Please message us on WhatsApp.", 503);
  return { ref: reference(saved.id) };
}

/** Deposit paid: make one linked job per line on the board, and start the validity. Safe to call twice. */
export async function afterPaid(id) {
  const r = await getRequest(id);
  const P = r?.desk?.package;
  if (!P || P.jobs || !(projectPaid(r) > 0 && projectPaid(r) >= depositOf(r))) return r;
  const { setDesk, addHistory } = await import("./desk.mjs");
  const today = new Date(Date.now() + 3600 * 1000).toISOString().slice(0, 10);
  const until = new Date(Date.parse(today + "T12:00:00Z") + P.valid_days * 86400000).toISOString().slice(0, 10);
  const jobs = [];
  for (const [i, l] of P.lines.entries()) {
    const svc = svcOf(l.key);
    const saved = await saveRequest({ sessionId: `bulkjob-${r.id}-${i}`, source: "bulk", name: r.name, contact: r.contact, email: r.email, business: r.business,
      interest: svc ? svc.interest : l.label, details: `PART OF ${reference(r.id)} (${P.name}): ${l.qty} × ${l.label}${l.addons?.length ? ` (with ${l.addons.join(", ")})` : ""}.\nPaid through the package. Valid until ${until}.`, page: "/bulk", transcript: [] });
    if (!saved) continue;
    await setDesk(saved.id, { pkg_line: { parent: r.id, name: P.name, label: l.label, qty: l.qty, done: 0, until } });
    await updateRequest(saved.id, { job_stage: "paid" });
    jobs.push(saved.id);
  }
  await setDesk(id, { package: { ...P, jobs, until, started: today } });
  await addHistory(id, { what: "paid", by: "Automatic (paid)", text: `Deposit paid: ${jobs.length} linked jobs made on the board. Valid until ${until}.` });
  return getRequest(id);
}

/** "+1 done" (or −1) on a linked job. The last piece of the whole package needs it paid in full (or your recorded override). */
export async function markDone(childId, delta, by, opts = {}) {
  const c = await getRequest(childId);
  const L = c?.desk?.pkg_line;
  if (!L) throw bad("This isn't part of a package.", 404);
  const parent = await getRequest(L.parent);
  const done = Math.max(0, Math.min(L.qty, (L.done || 0) + (delta < 0 ? -1 : 1)));
  if (done === L.done) return { child: c, parent };
  const { setDesk, addHistory, deliveryCheck, unpaid } = await import("./desk.mjs");
  // Would this finish the whole package? Then the package must be paid in full.
  const others = (parent.desk.package.jobs || []).filter((j) => j !== c.id);
  const otherRows = others.length ? await q(`SELECT desk FROM customer_requests WHERE id = ANY($1::int[])`, [others]) : [];
  const allDone = done === L.qty && otherRows.every((o) => (o.desk?.pkg_line?.done || 0) >= (o.desk?.pkg_line?.qty || 0));
  if (allDone && delta > 0) { const err = deliveryCheck(parent, opts); if (err) throw err; }
  await setDesk(c.id, { pkg_line: { ...L, done } });
  await addHistory(c.id, { what: "stage", by, text: `${delta > 0 ? "+1 done" : "−1 (undo)"}: ${done} of ${L.qty} ${L.label}` });
  await addHistory(parent.id, { what: "stage", by, text: `${L.label}: ${done} of ${L.qty} done` });
  const stage = done >= L.qty ? "done" : done > 0 ? "designing" : "paid";
  if (c.job_stage !== stage) await updateRequest(c.id, { job_stage: stage });
  if (allDone && delta > 0 && parent.job_stage !== "done") {
    if (unpaid(parent)) await addHistory(parent.id, { what: "override", by, text: `Package finished before full payment: ${clip(opts.reason, 300)}` });
    await updateRequest(parent.id, { job_stage: "done" });
  } else if (!allDone && parent.job_stage === "done") await updateRequest(parent.id, { job_stage: "designing" });
  else if (!allDone && parent.job_stage !== "designing" && done > 0) await updateRequest(parent.id, { job_stage: "designing" });
  return { child: await getRequest(c.id), parent: await getRequest(parent.id) };
}

/** Used and left on a package order (for admin and the customer's tracker). */
export async function progress(parentId) {
  const r = await getRequest(parentId);
  const P = r?.desk?.package; if (!P) return null;
  const rows = P.jobs?.length ? await q(`SELECT id, desk FROM customer_requests WHERE id = ANY($1::int[])`, [P.jobs]) : [];
  return { name: P.name, until: P.until || null, lines: P.lines.map((l, i) => {
    const j = rows.find((x) => x.id === (P.jobs || [])[i]);
    const done = j?.desk?.pkg_line?.done || 0;
    return { label: l.label, qty: l.qty, done, left: l.qty - done, job: j?.id || null };
  }) };
}
