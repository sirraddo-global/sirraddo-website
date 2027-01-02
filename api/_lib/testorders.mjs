// 🧪 Test orders: one tap makes a filled-in order for each kind of design, built exactly like a real order from the
// order form (same details, extras and photos), so the whole process can be tried from start to finish. They are marked
// TEST, have no email (so nothing is ever emailed), cost ₦0 (so nothing waits for payment and money totals don't move),
// and one tap removes them all with every file they made. Real orders are never touched.
import { q, getRequest, createRequest, updateRequest } from "./store.mjs";
import { cleanOrder, QUICK_KEYS } from "./graphics.mjs";

const PHONE = "08000000000"; // the sample number, never a real one
const FOOD = ["cake", "meat-pie", "parfait", "zobo", "snacks", "plantain-chips"];

export const TEST_ORDERS = {
  flyer: { label: "Flyer + animation", service: "Flyer design", business: "Bola's Kitchen", extras: ["animated"], photos: FOOD,
    info: { sell: "Cakes, small chops, parfait and zobo", phone: "0800 000 0000", socials: "@bolaskitchen" },
    words: "Christmas cake sale\nCakes, meat pie, parfait, zobo and small chops\n10% off all cakes till 24 December\nOrder now on WhatsApp\nIbadan · nationwide delivery" },
  social: { label: "5 social posts", service: "Social media designs", business: "Bola's Kitchen", extras: ["animated"], photos: FOOD,
    words: "Post 1: Our new menu is out\nPost 2: Weekend offer: 10% off all cakes\nPost 3: Order on WhatsApp 0800 000 0000\nPost 4: Free delivery in Ibadan this week\nPost 5: Open Monday to Saturday, 8am to 8pm" },
  card: { label: "Business card", service: "Business card design", business: "Bola's Kitchen",
    info: { person: "Bola Adeyemi", title: "Founder", phone: "0800 000 0000", bizmail: "hello@example.com", socials: "@bolaskitchen", sell: "Cakes and small chops" },
    words: "Slogan for the back: Baked with love in Ibadan" },
  logo: { label: "Logo", service: "Logo design", business: "Glam Scents", info: { sell: "Perfumes, oils and body sprays" }, words: "Perfumes, oils and body sprays for men and women" },
  brand: { label: "Brand kit", service: "Brand kit", business: "Glam Scents", info: { sell: "Perfumes, oils and body sprays", person: "Ada Okafor", title: "CEO", phone: "0800 000 0000", bizmail: "hello@example.com", socials: "@glamscents" },
    words: "Luxury perfumes and oils. Slogan: Smell like royalty" },
  invite: { label: "Invitation", service: "Invitation design", business: "Ada & Tunde", extras: ["animated"],
    words: "The wedding of Ada and Tunde\nSaturday 6 March 2027 at 12 noon\nVenue: The Event Hall, Ibadan\nRSVP: 0800 000 0000\nColour of the day: wine and gold" },
  xmas: { label: "Christmas pack", service: "Christmas & New Year pack", business: "Bola's Kitchen", extras: ["animated"], photos: FOOD,
    words: "Christmas sale: 20% off all cakes till 24 Dec. Greetings: from all of us at Bola's Kitchen. New Year: open again from 3 Jan. Phone/WhatsApp 0800 000 0000" },
  launch: { label: "Launch pack", service: "Launch pack", business: "Bola's Kitchen", photos: FOOD, info: { person: "Bola Adeyemi", title: "Founder", phone: "0800 000 0000", sell: "Cakes and small chops" },
    words: "Opening day 10% off everything. Opening hours 8am to 8pm, Monday to Saturday. Ibadan" },
  menu: { label: "Menu", service: "QR menu / price list", business: "Bola's Kitchen", photos: FOOD,
    words: "Jollof rice ₦2,500\nFried rice ₦2,500\nMeat pie ₦800\nParfait ₦2,000\nZobo (50cl) ₦700\nSmall chops (pack) ₦3,000" },
  custom: { label: "Something else", service: "Something else (we quote)", business: "Bola's Kitchen", photos: FOOD.slice(0, 3),
    words: "A 6ft by 2ft shop banner for Bola's Kitchen: cakes, small chops and drinks. Phone 0800 000 0000" },
};

/** Make one test order (kind: a key of TEST_ORDERS). site: the address the sample photos are served from. */
export async function makeTestOrder(kind, site) {
  const t = TEST_ORDERS[kind]; if (!t) throw Object.assign(new Error("Unknown test order."), { status: 400 });
  const files = (t.photos || []).map((p) => ({ name: p + ".webp", url: `${site}/assets/samples-photos/${p}.webp` }));
  // Built by the order form's own rules (every service allowed, switched off or not) without its price list.
  const o = cleanOrder({ service: t.service, business: t.business, info: t.info || {}, words: t.words, extras: t.extras || [], files }, QUICK_KEYS, null);
  const row = await createRequest({ name: `🧪 TEST ${t.label}`, contact: PHONE, email: "", business: t.business, interest: o.service, details: o.details, came_from: "test" });
  const id = row.id;
  const { setDesk } = await import("./desk.mjs");
  await setDesk(id, { test: { at: new Date().toISOString(), kind }, addons: o.extras || [], lines: o.lines || null });
  await updateRequest(id, { quote_amount: 0 }).catch(() => {});
  await q(`UPDATE customer_requests SET follow_up_on = NULL WHERE id = $1`, [id]); // no follow-up reminders for a test
  return getRequest(id);
}

/** Every test order (marked TEST), plus older ones named "TEST …" made by hand. */
export async function listTestOrders() {
  return q(`SELECT id, name, interest, created_at FROM customer_requests WHERE (desk ? 'test') OR name ~* '^(🧪\\s*)?TEST\\b' ORDER BY id`);
}

/** Remove every test order and every file it made (designs, final files, videos, editable files, checks). */
export async function removeTestOrders() {
  const rows = await listTestOrders();
  let files = 0;
  for (const r0 of rows) files += (await removeOrderCompletely(r0.id)) || 0;
  return { removed: rows.length, files, names: rows.map((x) => x.name) };
}

/** Removes one order with everything it made: files, checks, videos, invoice numbers and payments.
 * Only for the owner's own tests (🧪 test orders, or an order the owner confirms was a test): a real paid order
 * keeps its money records instead (Delete request). Returns how many design files went, or null if not found. */
export async function removeOrderCompletely(id) {
  const r = await getRequest(id); if (!r) return null;
  const P = await import("./platform.mjs");
  const all = [...(r.desk?.files?.design || []), ...(r.desk?.files?.final || [])];
  for (const f of all) for (const k of [f.src, f.src_back]) if (k) { try { await P.deletePrivateFile(k); } catch { /* already gone */ } }
  for (const dir of [`orders/${id}/`, `briefs/${id}/`, `design-refs/${id}/`, `changes/${id}/`]) { try { await P.deleteFiles(dir); } catch { /* nothing stored */ } }
  // Its checks (kept as settings "_procheck_<id>…").
  await q(`DELETE FROM settings WHERE key = $1 OR key LIKE $2`, [`_procheck_${id}`, `\\_procheck\\_${id}\\_%`]).catch(() => {});
  for (const t of ["video_jobs", "ai_motion_jobs", "invoice_records", "code_uses", "tickets", "uptime_checks", "uptime_sites"])
    await q(`DELETE FROM ${t} WHERE request_id = $1`, [id]).catch(() => {});
  const { deleteRequest } = await import("./store.mjs");
  await deleteRequest(id);
  return all.length;
}
