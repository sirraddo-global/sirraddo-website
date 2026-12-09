import { stockAlerts, doneStockAlerts, unfinishedCarts, markCartNudged, storeReports, parseOptions } from "./_lib/storeplus.mjs";
import { PLATFORMS, parseSocials, phonesOf } from "./_lib/sitecontact.mjs";
import { googleClientId } from "./_lib/googleid.mjs";
import * as ss from "./_lib/storestaff.mjs";
// /api/mystore — the store owner's own admin (the page is /mystore). They log in with the username and password
// SIRRADDO gave them (temporary at first; they must choose their own). Everything here is limited to their own store.
//   POST { action, ... } with "Authorization: Bearer <ou.… login | o1.… session>"
import { dbConfigured, getRequest, getBriefById, q } from "./_lib/store.mjs";
import { ownerFromCredential, ownerSessionToken, setOwnerPassword, listBuyers, buyerResetCode, setBuyerActive, eraseBuyer } from "./_lib/storeaccounts.mjs";
import { setShopPayments, payMethods, storeOrders, ownerOrderAction, receiptLink, orderLink, METHOD_LABEL, confirmOrder, orderByRef, isSoldOut, stockOf, recordInstalment } from "./_lib/shop.mjs";
import { applyManage, afterManage, manageLink } from "./_lib/manage.mjs";
import { listReviews } from "./_lib/reviews.mjs";

const SESSION_DAYS = 30;
const fails = new Map();
function tooMany(ip) {
  const now = Date.now();
  const list = (fails.get(ip) || []).filter((t) => now - t < 15 * 60 * 1000);
  fails.set(ip, list);
  if (fails.size > 5000) fails.clear();
  return list.length >= 10;
}
function readBody(req) {
  let b = req.body;
  if (typeof b === "string") { try { b = JSON.parse(b); } catch { b = null; } }
  return b && typeof b === "object" ? b : {};
}

// The store's settings as saved (the usual client row hides whether a payment key is there).
async function rawShop(id) {
  const [row] = await q(`SELECT shop FROM customer_requests WHERE id = $1`, [id]);
  return row?.shop || {};
}
// What the owner sees about their store (never the payment keys themselves).
// Sizes/colours as the owner types them ("Size: 40, 41 | Colour: Black, Brown") and stock per choice ("40 / Black = 3").
const optionsText = (o) => parseOptions(o).map((g) => `${g.name}: ${g.values.join(", ")}`).join(" | ");
const vstockText = (p) => Object.entries(p.vstock && typeof p.vstock === "object" ? p.vstock : {}).map(([k, v]) => `${k} = ${v}`).join("\n");
function storeInfo(r, sh) {
  const m = payMethods(sh);
  return {
    id: r.id, name: r.brief?.business_name || r.business || r.name, website: r.website_url || "", whatsapp: r.brief?.whatsapp || r.brief?.phone || "",
    methods: m, paystack: { connected: Boolean(sh.key), end: sh.keyEnd || "", mode: sh.keyMode || null, on: m.paystack },
    flutterwave: { connected: Boolean(sh.flwKey), end: sh.flwKeyEnd || "", mode: sh.flwMode || null, on: m.flutterwave },
    transfer: sh.transfer || { on: false }, delivery: sh.delivery || { on: false }, deliveryFee: sh.deliveryFee ?? null, notify: sh.notify || "",
    accountsFeature: Boolean(sh.accounts), accountsOn: Boolean(sh.accounts && !sh.accountsOff), manageOn: !sh.manageOff,
    googleFeature: Boolean(sh.accounts && sh.google && googleClientId()), googleOn: !sh.googleOff,
    hideStock: Boolean(sh.hideStock), zones: sh.zones || [], freeOver: sh.freeOver || "", codes: sh.codes || [], instalments: sh.instalments || { on: false, firstPct: 30 },
  };
}
// The owner's money at a glance: paid sales today and this month (Lagos time), orders still to deliver, items running low.
async function salesSummary(id, brief) {
  const [t] = await q(`SELECT
      COALESCE(SUM(total) FILTER (WHERE (paid_at AT TIME ZONE 'Africa/Lagos')::date = (now() AT TIME ZONE 'Africa/Lagos')::date), 0)::bigint AS today,
      COUNT(*) FILTER (WHERE (paid_at AT TIME ZONE 'Africa/Lagos')::date = (now() AT TIME ZONE 'Africa/Lagos')::date)::int AS today_n,
      COALESCE(SUM(total) FILTER (WHERE date_trunc('month', paid_at AT TIME ZONE 'Africa/Lagos') = date_trunc('month', now() AT TIME ZONE 'Africa/Lagos')), 0)::bigint AS month,
      COUNT(*) FILTER (WHERE date_trunc('month', paid_at AT TIME ZONE 'Africa/Lagos') = date_trunc('month', now() AT TIME ZONE 'Africa/Lagos'))::int AS month_n,
      COUNT(*) FILTER (WHERE delivered_at IS NULL AND (status = 'paid' OR status = 'cod'))::int AS to_deliver
    FROM store_orders WHERE request_id = $1 AND status IN ('paid', 'cod')`, [id]).catch(() => [{}]);
  const low = (brief?.products || []).filter((p) => p?.name && !isSoldOut(p) && stockOf(p) !== null && stockOf(p) <= 2).map((p) => ({ name: p.name, stock: stockOf(p) }));
  return { today: Number(t?.today || 0), todayOrders: t?.today_n || 0, month: Number(t?.month || 0), monthOrders: t?.month_n || 0, toDeliver: t?.to_deliver || 0, low };
}
const csv = (rows) => rows.map((r) => r.map((v) => { const t = String(v ?? ""); return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; }).join(",")).join("\n");

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  if (!dbConfigured()) return res.status(503).json({ error: "Not available right now" });
  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "unknown";
  if (tooMany(ip)) return res.status(429).json({ error: "Too many wrong tries. Wait 15 minutes and try again." });
  const given = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  // The store owner, or (Staff & sales records) a staff member: same login page, checked here.
  const owner = given.startsWith("s1.") ? null : await ownerFromCredential(given).catch(() => null);
  const who = owner ? ss.ownerWho(owner) : await ss.staffFromCredential(given).catch(() => null);
  if (!who) {
    if (given) fails.get(ip)?.push(Date.now()) ?? fails.set(ip, [Date.now()]);
    return res.status(401).json({ error: given.startsWith("ou.") ? "Wrong username or password. A temporary password stops working after a few days unused: ask for a new one (staff: ask the store owner)." : "You were logged out. Log in again." });
  }
  const body = readBody(req);
  const action = String(body.action || "");
  const id = who.request_id;
  try {
    // A temporary password must be changed first.
    if (action === "my_password") {
      if (who.kind === "staff") {
        const row = await ss.setStaffPassword(who.user.id, body.current, body.password);
        return res.status(200).json({ ok: true, token: ss.staffSessionToken(row, body.remember ? SESSION_DAYS : 1) });
      }
      const row = await setOwnerPassword(who.user.id, body.current, body.password);
      return res.status(200).json({ ok: true, token: ownerSessionToken(row, body.remember ? SESSION_DAYS : 1) });
    }
    if (action === "session") {
      if (!given.startsWith("ou.")) return res.status(400).json({ error: "Log in with your username and password" });
      return res.status(200).json({ token: who.kind === "staff" ? ss.staffSessionToken(who.user, SESSION_DAYS) : ownerSessionToken(who.user, SESSION_DAYS) });
    }
    const [r, b, sh] = await Promise.all([getRequest(id), getBriefById(id), rawShop(id)]);
    if (!r) return res.status(404).json({ error: "Store not found" });
    r.brief = b?.brief || {};
    r.shop = sh;
    const staffOn = ss.moduleOn(sh), branchOn = ss.branchesOn(sh), isOwner = who.kind === "owner";
    const scope = ss.scopeOf(who, sh);
    const main = staffOn ? await ss.mainBranchId(id) : null;
    const me = { kind: who.kind, name: who.user.name, username: who.user.username, must_change: who.mustChange, position: isOwner ? "Owner" : who.position || "", perms: who.perms };
    if (who.mustChange) {
      if (action === "me") return res.status(200).json({ me, store: { name: isOwner ? me.name : r.brief?.business_name || r.business || r.name } });
      return res.status(403).json({ error: "Choose your new password first.", must_change: true });
    }
    // What a staff member may reach (the owner reaches everything). Checked here; the screens only hide the rest.
    const OWNER_ONLY = new Set(["payments", "customers", "customer_orders", "customer_reset", "customer_active", "customer_delete", "order_erase", "export", "alerts", "alerts_done", "carts", "cart_nudged", "manage_link",
      "positions_save", "positions_delete", "branches", "branch_add", "branch_update", "audit"]);
    if (!isOwner && OWNER_ONLY.has(action)) return res.status(403).json({ error: "Only the store owner can do this." });
    const STAFF_ACTIONS = new Set(["sale", "refund", "sales", "sales_csv", "staff", "staff_add", "staff_update", "staff_reset", "positions", "positions_save", "positions_delete", "branches", "branch_add", "branch_update", "audit", "sale_items"]);
    if (STAFF_ACTIONS.has(action) && !staffOn) return res.status(409).json({ error: "Staff & sales records isn't switched on for this store. Ask SIRRADDO." });
    const view = (o) => ({ ...o, how: o.method === "counter" ? "In the shop · " + (ss.PAY_LABEL[o.pay] || "Cash") : METHOD_LABEL[o.method] || o.method, link: o.status === "paid" ? receiptLink(o, r) : orderLink(o, r) });
    if (action === "me") {
      const out = { me, staffModule: staffOn, branchesOn: branchOn };
      if (staffOn) {
        const bl = (await ss.listBranches(id)).filter((x) => x.active && (!scope || scope.includes(x.id)));
        out.branches = branchOn ? bl.map((x) => ({ id: x.id, name: x.name, main: x.main })) : [];
      }
      if (!isOwner) {
        out.store = { name: r.brief?.business_name || r.business || r.name, accountsFeature: false };
        if (ss.can(who, "edit_orders") || ss.can(who, "all_sales")) { const todo = await storeOrders(id, { status: "todo", limit: 200, branches: scope, mainId: main }); out.todo = todo.length; }
        return res.status(200).json(out);
      }
      const todo = await storeOrders(id, { status: "todo", limit: 200 });
      return res.status(200).json({ ...out, store: storeInfo(r, sh), todo: todo.length, awaiting: todo.filter((o) => o.status === "awaiting").length, summary: await salesSummary(id, r.brief) });
    }
    if (action === "orders") {
      ss.need(who, "edit_orders", "all_sales");
      const list = await storeOrders(id, { status: body.status, search: body.search, limit: 200, branches: scope, mainId: main });
      return res.status(200).json({ orders: list.map(view) });
    }
    if (action === "order") {
      if (staffOn || !isOwner) return res.status(200).json({ order: view(await ss.orderAction(r, who, body.ref, body.do, body.amount)) });
      const row = body.do === "payment" ? await recordInstalment(id, body.ref, body.amount) : await ownerOrderAction(id, body.ref, body.do);
      return res.status(200).json({ order: view(row) });
    }
    // ---------- Staff & sales records ----------
    if (action === "sale") return res.status(200).json({ order: view(await ss.recordSale(r, who, body)) });
    if (action === "refund") return res.status(200).json({ order: view(await ss.refundSale(r, who, body)) });
    if (action === "sales" || action === "sales_csv") {
      ss.need(who, "own_sales", "all_sales");
      const own = !isOwner && !ss.can(who, "all_sales");
      const opts = { period: body.period, from: body.from, to: body.to, staffId: own ? who.user.id : body.staff_id, branchId: branchOn ? body.branch_id : null, branches: scope };
      const rep = await ss.salesReport(id, opts);
      if (action === "sales_csv") return res.status(200).json({ csv: ss.reportCsv(rep, branchOn) });
      const recent = (await storeOrders(id, { status: "paid", limit: 100, branches: scope, mainId: main })).filter((o) => !own || o.staff_id === who.user.id).slice(0, 40).map(view);
      return res.status(200).json({ ...rep, recent, own, staff: isOwner || ss.can(who, "all_sales") ? (await ss.listStaff(id, who)).map((x) => ({ id: x.id, name: x.name })) : [] });
    }
    if (action === "sale_items") {
      ss.need(who, "sell");
      const { shopProducts } = await import("./_lib/shop.mjs");
      return res.status(200).json({ products: shopProducts(r.brief).filter((p) => p.amount).map((p) => ({ i: p.i, name: p.name, price: p.amount, soldout: p.soldout, left: p.stockLeft, options: p.options })) });
    }
    if (action === "staff") {
      if (!isOwner) ss.need(who, "staff");
      return res.status(200).json({ staff: await ss.listStaff(id, who), positions: await ss.listPositions(id), perms: ss.PERMS,
        branches: branchOn ? (await ss.listBranches(id)).map((x) => ({ id: x.id, name: x.name, main: x.main, active: x.active, staff: x.staff })) : [], branchLimit: branchOn ? ss.branchLimit(sh) : null });
    }
    if (action === "staff_add") return res.status(200).json(await ss.createStaff(id, who, body));
    if (action === "staff_update") return res.status(200).json({ staff: await ss.updateStaff(id, who, body.id, body) });
    if (action === "staff_reset") return res.status(200).json(await ss.resetStaffPassword(id, who, body.id));
    if (action === "positions") return res.status(200).json({ positions: await ss.listPositions(id), perms: ss.PERMS });
    if (action === "positions_save") return res.status(200).json({ position: await ss.savePosition(id, ss.actorOf(who), body) });
    if (action === "positions_delete") return res.status(200).json(await ss.deletePosition(id, ss.actorOf(who), body.id));
    if (action === "branch_add") { if (!branchOn) return res.status(403).json({ error: "Not available" }); return res.status(200).json({ branch: await ss.addBranch(id, ss.actorOf(who), body.name) }); }
    if (action === "branch_update") { if (!branchOn) return res.status(403).json({ error: "Not available" }); return res.status(200).json({ branch: await ss.updateBranch(id, ss.actorOf(who), body.id, body) }); }
    if (action === "audit") {
      const rows = await ss.auditList(id, { staffId: body.staff_id, action: body.filter });
      return res.status(200).json({ log: rows.map((a) => ({ at: a.at, who: a.actor_name, kind: a.actor_type, what: ss.AUDIT_LABEL[a.action] || a.action, action: a.action, detail: a.detail, branch: branchOn ? a.branch || "" : "" })) });
    }
    // An online payment that didn't finish on the page ("I paid but got no order"): ask Paystack / Flutterwave again.
    if (action === "check") {
      ss.need(who, "edit_orders");
      const o = await orderByRef(body.ref);
      if (!o || o.request_id !== id) return res.status(404).json({ error: "Order not found" });
      const { order } = await confirmOrder(o.ref);
      return res.status(200).json({ order: { ...order, how: METHOD_LABEL[order.method] || order.method, link: order.status === "paid" ? receiptLink(order, r) : orderLink(order, r) } });
    }
    // A customer asked you to delete their data: their account goes and their details are removed from their orders.
    if (action === "customer_delete") return res.status(200).json(await eraseBuyer(id, { buyerId: body.buyer_id }));
    if (action === "order_erase") {
      const o = await orderByRef(body.ref);
      if (!o || o.request_id !== id) return res.status(404).json({ error: "Order not found" });
      return res.status(200).json(await eraseBuyer(id, { phone: o.buyer?.phone }));
    }
    // ＋ New products: sent to SIRRADDO, who confirms the cost and adds them (never live by itself).
    if (/^preq_(mine|new|photo)$/.test(action)) {
      if (!isOwner) ss.need(who, "prices");
      const P = await import("./_lib/productreq.mjs");
      try {
        if (action === "preq_new") return res.status(200).json({ id: (await P.createProductRequest(r, body, isOwner ? "My Store (owner)" : `My Store (${who.user.name})`)).id });
        if (action === "preq_photo") {
          const data = String(body.data || "").replace(/^data:[^,]*,/, "");
          if (data.length > 12 * 1024 * 1024) return res.status(413).json({ error: "That photo is too big (max 8 MB)." });
          await P.addRequestPhoto(r, body.id, Buffer.from(data, "base64"));
          return res.status(200).json({ ok: true });
        }
        return res.status(200).json({ requests: await P.ownerRequests(r) });
      } catch (e) { if (!e.status) console.error("my store product request failed", id, e); return res.status(e.status || 500).json({ error: e.status ? e.message : "Something went wrong. Please try again." }); }
    }
    if (action === "products") {
      ss.need(who, "sell", "prices", "stock");
      const br = r.brief || {};
      return res.status(200).json({
        products: (br.products || []).map((p, i) => ({ i, name: p.name, category: p.category || "", price: p.price || "", stock: p.stock ?? "", soldout: Boolean(p.soldout), hidden: Boolean(p.hidden), top: Boolean(p.top),
          was: p.was || "", saleEnds: p.saleEnds || "", options: optionsText(p.options), vstock: vstockText(p) })).filter((p) => p.name),
        ...(isOwner ? {} : { staffView: true, canPrices: ss.can(who, "prices"), canStock: ss.can(who, "stock") }),
        alerts: isOwner ? await stockAlerts(id).catch(() => []) : [],
        details: !isOwner ? {} : { tagline: br.tagline || "", hours: br.hours || "", phone: br.phone || "", whatsapp: br.whatsapp || "", site_notice: br.site_notice || "",
          phones: phonesOf(br, r.contact), email: br.email || "", address: br.address || "",
          socials: Object.fromEntries(parseSocials(Array.isArray(br.social_list) && (br.social_list.length || br.social_set) ? br.social_list : String(br.socials || "")).map((x) => [x.k, x.handle])),
          platforms: PLATFORMS.map((p) => ({ k: p.k, name: p.name })) },
        reviews: !isOwner ? [] : (await listReviews(id).catch(() => [])).map((x) => ({ id: x.id, name: x.name, stars: x.stars, body: x.body, status: x.status, created_at: x.created_at, product: x.product || "", verified: Boolean(x.verified) })),
      });
    }
    if (action === "save") {
      if (!isOwner) ss.need(who, "prices", "stock");
      const input = {};
      if (body.products && typeof body.products === "object") {
        // Staff change only what their position allows: prices (and sales) or stock (counts, sold out, sizes).
        const PRICE = ["price", "was", "saleEnds"], STOCK = ["stock", "soldout", "hidden", "vstock", "options"];
        input.products = isOwner ? body.products : Object.fromEntries(Object.entries(body.products).map(([k, v]) => [k, Object.fromEntries(Object.entries(v || {}).filter(([f]) =>
          (PRICE.includes(f) && ss.can(who, "prices")) || (STOCK.includes(f) && ss.can(who, "stock"))))]));
      }
      if (isOwner) {
        for (const k of ["hours", "phone", "whatsapp", "site_notice", "tagline"]) if (body.details && k in body.details) input[k] = body.details[k];
        // Contact details and social media, checked the same way as in the Manage link.
        if (body.details && Array.isArray(body.details.phones)) { input.phones = body.details.phones.map(String); delete input.phone; }
        for (const k of ["email", "address"]) if (body.details && k in body.details) input[k] = body.details[k];
        if (body.details?.socials && typeof body.details.socials === "object") input.socials = body.details.socials;
        if (body.reviews && typeof body.reviews === "object") input.reviews = body.reviews;
      }
      const { changes, row } = await applyManage(r, input);
      if (!changes.length) return res.status(200).json({ changes, live: "nothing changed" });
      // The audit log: price and stock changes, by whom.
      if (staffOn) for (const c of changes) if (/: (price|on sale|sale ended|stock|SOLD OUT|back in stock)/.test(c)) await ss.audit(id, ss.actorOf(who), /: (price|on sale|sale ended)/.test(c) ? "price_change" : "stock_change", { change: c }, scope?.[0] || main);
      const live = await afterManage(row, changes);
      return res.status(200).json({ changes, live });
    }
    if (action === "payments") {
      const p = body.payments || {};
      // The owner can connect their own Paystack / Flutterwave keys here (it's their own account) and switch every option.
      await setShopPayments(id, { secretKey: p.paystackKey, paystackOn: p.paystackOn, flwKey: p.flwKey, flwOn: p.flwOn, flwRemove: p.flwRemove,
        transfer: p.transfer, delivery: p.delivery, deliveryFee: p.deliveryFee, notify: p.notify, zones: p.zones, freeOver: p.freeOver, codes: p.codes, instalments: p.instalments, hideStock: p.hideStock, accountsOn: sh.accounts ? p.accountsOn : undefined, googleOn: sh.accounts && sh.google && typeof p.googleOn === "boolean" ? p.googleOn : undefined });
      const fresh = await getRequest(id);
      fresh.brief = r.brief;
      return res.status(200).json({ store: storeInfo(fresh, await rawShop(id)) });
    }
    if (action === "customers") {
      if (!r.shop?.accounts) return res.status(409).json({ error: "Customer accounts are part of the Standard Store. Ask SIRRADDO to add them." });
      return res.status(200).json({ customers: await listBuyers(id, { search: body.search }) });
    }
    if (action === "customer_orders") {
      const list = await storeOrders(id, { buyerId: Number(body.buyer_id), limit: 100 });
      return res.status(200).json({ orders: list.map((o) => ({ ...o, how: METHOD_LABEL[o.method] || o.method })) });
    }
    if (action === "customer_reset") return res.status(200).json(await buyerResetCode(id, body.buyer_id));
    if (action === "customer_active") return res.status(200).json({ customer: await setBuyerActive(id, body.buyer_id, body.active) });
    if (action === "export") {
      const orders = await storeOrders(id, { limit: 500 });
      const head = ["Order", "Date", "Status", "Paid by", "Customer", "Phone", "Email", "Address", "Items", "Delivery (₦)", "Total (₦)", "Delivered"];
      const out = { orders: csv([head, ...orders.map((o) => [o.ref, new Date(o.created_at).toISOString().slice(0, 10), o.status, METHOD_LABEL[o.method] || o.method, o.buyer?.name, o.buyer?.phone, o.buyer?.email, o.buyer?.address,
        o.items.map((l) => `${l.name} x${l.qty}`).join("; "), o.delivery, o.total, o.delivered_at ? "yes" : ""])]) };
      if (r.shop?.accounts) {
        const cs = await listBuyers(id);
        out.customers = csv([["Name", "Phone", "Email", "Addresses", "Paid orders", "Spent (₦)", "Last order", "Joined"], ...cs.map((c) => [c.name, c.phone, c.email, (c.addresses || []).map((a) => `${a.label}: ${a.text}`).join(" | "),
          c.orders, c.spent, c.last_order ? new Date(c.last_order).toISOString().slice(0, 10) : "", new Date(c.created_at).toISOString().slice(0, 10)])]);
      }
      return res.status(200).json(out);
    }
    // "Tell me when it's back" lists: the owner messages them from their own WhatsApp, then ticks them off.
    if (action === "alerts") return res.status(200).json({ alerts: await stockAlerts(id) });
    if (action === "alerts_done") return res.status(200).json({ done: await doneStockAlerts(id, body.ids) });
    // Signed-in customers who left items in their cart (Standard Store).
    if (action === "carts") {
      if (!r.shop?.accounts) return res.status(409).json({ error: "Unfinished carts come with customer accounts (Standard Store)." });
      return res.status(200).json({ carts: await unfinishedCarts(id) });
    }
    if (action === "cart_nudged") { await markCartNudged(id, body.buyer_id); return res.status(200).json({ ok: true }); }
    if (action === "reports") {
      if (!isOwner && (!ss.can(who, "all_sales") || scope)) return res.status(403).json({ error: "Your position doesn't allow this." });
      return res.status(200).json(await storeReports(id));
    }
    if (action === "manage_link") {
      if (r.shop?.manageOff) return res.status(409).json({ error: "Your Manage link is switched off. Everything is here in My store." });
      return res.status(200).json(await manageLink(id));
    }
    return res.status(400).json({ error: "Unknown action" });
  } catch (e) {
    if (e.status && e.status >= 500) { console.error("mystore error", e); return res.status(500).json({ error: "Something went wrong. Please try again." }); }
    return res.status([403, 404, 409].includes(e.status) ? e.status : 400).json({ error: e.message });
  }
}
