// /manage?t=TOKEN — "Manage my store" / "Manage my website": the owner changes prices, sold out, slogan, hours, phone/WhatsApp and a short
// notice themselves. Save updates their live site and emails us what changed. Works on phones; no login.
import { dbConfigured, esc } from "./_lib/store.mjs";
import { findManageRequest, applyManage, afterManage, manageTitle, lookStatus, gbpAsk, applyContact, applyMenu, menuSuggestions, setMenuPhoto } from "./_lib/manage.mjs";
import { LAYOUTS, menuLayoutOf, MAX_PHOTO_BYTES } from "./_lib/menuphotos.mjs";
import { createProductRequest, addRequestPhoto, ownerRequests, MAX_REQUEST_PHOTOS } from "./_lib/productreq.mjs";
import { buildSiteModel, manageParts } from "./_lib/sitegen.mjs";
import { PLATFORMS, parseSocials, phonesOf, icon } from "./_lib/sitecontact.mjs";
import { PRICE_NOTES } from "./_lib/sitemenu.mjs";
import { FUEL, FUEL_STATUS, isFuelBusiness, SURFACES, surfaceOf } from "./_lib/sitegen.mjs";
import { listReviews, starsText } from "./_lib/reviews.mjs";
import { COMPANY } from "./_lib/docs.mjs";
import { DARK_PAGE_CSS } from "./_lib/darkcss.mjs";
import { CONTRAST_JS } from "./_lib/sitegen.mjs";

const tries = new Map();
function tooMany(ip) {
  const now = Date.now();
  const list = (tries.get(ip) || []).filter((t) => now - t < 60 * 60 * 1000);
  list.push(now);
  tries.set(ip, list);
  if (tries.size > 5000) tries.clear();
  return list.length > 30;
}

function shell(res, code, title, body) {
  res.statusCode = code;
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.end(`<!doctype html><html lang="en-NG"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow"><title>${esc(title)}</title>
<style>body{margin:0;background:#F5F7FB;font-family:system-ui,Arial,sans-serif;color:#1B2433;line-height:1.5}.w{max-width:720px;margin:0 auto;padding:16px}
.c{background:#fff;border:1px solid #E1E6EF;border-radius:16px;padding:18px;margin-bottom:14px}h1{font-size:1.35rem;margin:0 0 6px;color:#13254F}h2{font-size:1.05rem;margin:0 0 10px;color:#13254F}
label{display:block;font-weight:700;margin:12px 0 4px}input[type=text],input[type=tel],input[type=search],textarea{width:100%;box-sizing:border-box;font:inherit;font-size:16px;padding:12px;border:1px solid #C9D1DE;border-radius:10px;background:#fff;color:#13254F}
.p{display:grid;grid-template-columns:minmax(0,1fr) 120px;gap:6px 10px;align-items:center;padding:10px 0;border-bottom:1px solid #EEF1F5}.p:last-child{border:0}
.p .n{font-weight:600;overflow-wrap:anywhere}.p .cat{font-size:.8rem;color:#64748B}.p input[type=text]{padding:9px}.p .st{grid-column:1/-1;display:flex;gap:8px;align-items:center;font-size:.92rem;font-weight:600;margin:0}.st input{width:120px}.so{grid-column:1/-1;display:flex;gap:8px;align-items:center;font-size:.92rem;font-weight:600;margin:0}.ck{display:flex;gap:10px;align-items:center;font-weight:600;margin:10px 0}.ck input{width:22px;height:22px;flex:none}
.p.is-sold .n{text-decoration:line-through;opacity:.6}input[type=checkbox]{width:22px;height:22px}
a.wa{display:inline-block;background:#1F8A4C;color:#fff;padding:12px 18px;border-radius:10px;font-weight:700;text-decoration:none}
.bar{position:sticky;bottom:0;background:#F5F7FB;padding:10px 0}.bar button{width:100%;background:#13254F;color:#fff;border:0;border-radius:12px;padding:15px;font:inherit;font-weight:800;font-size:16px}
.ok{background:#E8F6EC;border-left:4px solid #1E8E3E;padding:10px 12px;border-radius:8px}.err{background:#FDECEC;border-left:4px solid #C0392B;padding:10px 12px;border-radius:8px}
.m{color:#4A5568;font-size:.9rem}.p[hidden]{display:none}.rv{border-top:1px solid #EEF1F5;padding:12px 0}.rv p{margin:4px 0;overflow-wrap:anywhere}.rs{color:#D9A21B;font-size:1.2rem;letter-spacing:2px}.rv select{font:inherit;font-size:16px;padding:10px;border-radius:10px;border:1px solid #C9D1DE;margin-top:6px}.new{background:#D9A21B;color:#13254F;border-radius:999px;padding:2px 10px;font-size:.8rem}${DARK_PAGE_CSS}
@media (prefers-color-scheme:dark){.p{border-color:#2A3242}}</style><script src="/assets/theme.js"></script></head><body><div class="w">${body}
<p class="m" style="text-align:center">${esc(COMPANY.name)} · WhatsApp ${esc(COMPANY.phone)}</p></div><script>${CONTRAST_JS}</script></body></html>`);
}

function reviewsCard(reviews) {
  if (!reviews?.length) return `<div class="c"><h2>Customer reviews</h2><p class="m">No reviews yet. When a customer leaves one on your website, we email you and it appears here. It only shows on your website after you choose "Show on website".</p></div>`;
  const waiting = reviews.filter((x) => x.status === "pending").length;
  return `<div class="c"><h2>Customer reviews${waiting ? ` <span class="new">${waiting} new</span>` : ""}</h2><p class="m">Choose <b>Show on website</b> for genuine reviews, <b>Hide</b> for fake or rude ones, then tap Save changes.</p>
${reviews.map((x) => `<div class="rv"><div class="rs">${starsText(x.stars)}</div><b>${esc(x.name)}</b> <span class="m">${new Date(x.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Lagos" })}</span>${x.body ? `<p>${esc(x.body)}</p>` : ""}
<select name="rv_${x.id}" aria-label="Review from ${esc(x.name)}">${x.status === "pending" ? `<option value="pending" selected>New: choose</option>` : ""}<option value="shown"${x.status === "shown" ? " selected" : ""}>Show on website</option><option value="hidden"${x.status === "hidden" ? " selected" : ""}>Hide</option></select></div>`).join("")}</div>`;
}

// Website improvements: we improve all our websites from time to time. Automatic (default) or "Ask me first".
function lookCard(r) {
  if (!r.hosting?.publishedAt) return "";
  const L = lookStatus(r);
  return `<div class="c"><h2>Website improvements</h2><p class="m">From time to time we improve all the websites we build (new features, better looks). Your text, photos, prices and colours stay the same, and we email you what changed. Don't like something? Use your "Request a change" link and we'll adjust it for free.</p>
<label class="ck"><input type="radio" name="look_mode" value="auto"${L.mode === "auto" ? " checked" : ""}> Apply improvements automatically (recommended)</label>
<label class="ck"><input type="radio" name="look_mode" value="ask"${L.mode === "ask" ? " checked" : ""}> Ask me first (email me; I'll update it here)</label>
${L.waiting ? `<div class="rv"><b>A new version of your website is ready:</b><ul>${L.notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul><label class="ck"><input type="checkbox" name="update_look" value="1"> Update my website to the new version</label><p class="m">Saving any other change here also updates it to the new version.</p></div>` : ""}</div>`;
}

// Filling stations & gas plants: update today's prices and stock in seconds (shown first on the page).
function fuelCard(r) {
  const b = r.brief || {};
  if (!isFuelBusiness(b)) return "";
  const fp = b.fuel_prices || {};
  const when = fp.updated ? new Date(fp.updated).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Africa/Lagos" }) : "";
  const rows = FUEL.map((f) => {
    const v = fp[f.k] || {}, st = FUEL_STATUS[v.status] ? v.status : "available";
    return `<div class="fu"><label for="fuel_price_${f.k}">${esc(f.label)} <span class="m">₦ per ${f.unit}</span></label>
<div class="fu-in"><span>₦</span><input type="text" inputmode="numeric" pattern="[0-9,]*" id="fuel_price_${f.k}" name="fuel_price_${f.k}" value="${esc(v.price || "")}" placeholder="Not sold"></div>
<div class="fu-st" role="radiogroup" aria-label="${esc(f.label)} stock">${Object.entries(FUEL_STATUS).map(([k, t]) => `<label class="fu-${k}"><input type="radio" name="fuel_status_${f.k}" value="${k}"${st === k ? " checked" : ""}> ${t}</label>`).join("")}</div></div>`;
  }).join("");
  return `<div class="c fuelc"><h2>⛽ Update my pump prices &amp; stock</h2><p class="m">Type today's prices and tap the stock status, then <b>Save changes</b>. Your website's price board updates within a minute${when ? `. Last updated: <b>${esc(when)}</b>` : ""}. Leave a price empty if you don't sell it.</p>${rows}
<style>.fu{padding:12px 0;border-bottom:1px solid #EEF1F5}.fu:last-of-type{border:0}.fu>label{margin:0 0 6px}.fu-in{display:flex;align-items:center;gap:6px}.fu-in span{font-weight:800;font-size:1.2rem}.fu-in input{font-size:1.3rem!important;font-weight:800;max-width:180px}
.fu-st{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-top:8px}.fu-st label{margin:0;display:flex;gap:6px;align-items:center;justify-content:center;text-align:center;border:2px solid #E1E6EF;border-radius:10px;padding:10px 6px;font-size:.85rem;cursor:pointer;min-height:46px}.fu-st input{width:18px;height:18px;flex:none}
.fu-st label:has(input:checked){border-color:#059669;background:#ECFDF5}.fu-st .fu-low:has(input:checked){border-color:#D97706;background:#FFFBEB}.fu-st .fu-out:has(input:checked){border-color:#DC2626;background:#FEF2F2}</style></div>`;
}

function form(r, token, note) {
  const b = r.brief || {};
  const items = (b.products || []).map((p, i) => ({ ...p, i })).filter((p) => p.name);
  const rows = items.map((p) => `<div class="p${p.soldout ? " is-sold" : ""}" data-s="${esc((p.name + " " + (p.category || "")).toLowerCase())}">
<div><div class="n">${esc(p.name)}</div>${p.category ? `<div class="cat">${esc(p.category)}</div>` : ""}</div>
<input type="text" inputmode="decimal" name="price_${p.i}" value="${esc(p.price || "")}" aria-label="Price of ${esc(p.name)}" placeholder="Price">
<label class="st">In stock <input type="text" inputmode="numeric" pattern="[0-9]*" name="stock_${p.i}" value="${esc(String(p.stock ?? ""))}" aria-label="How many ${esc(p.name)} in stock" placeholder="not counted"></label>
<label class="so"><input type="checkbox" name="sold_${p.i}"${p.soldout ? " checked" : ""} onchange="this.closest('.p').classList.toggle('is-sold',this.checked)"> Sold out</label>
<label class="so"><input type="checkbox" name="hide_${p.i}"${p.hidden ? " checked" : ""}> Hide from my website</label></div>`).join("");
  return `<div class="c"><h1>${esc(manageTitle(r))}</h1><p>${esc(b.business_name || r.business || r.name)}${r.website_url ? ` · <a href="${esc(r.website_url)}">${esc(r.website_url.replace(/^https?:\/\//, ""))}</a>` : ""}</p>
<p class="m">${r.interest === "Online Store" ? "Change prices, set how many you have in stock (online orders take it down; at 0 it shows Sold out), mark items sold out, update" : isFuelBusiness(b) ? "Update today's pump prices and stock, and" : "Update"} your hours and numbers, slogan and notice, and choose which customer reviews show. Tap <b>Save changes</b> at the bottom: your website updates within a minute. For new ${r.interest === "Online Store" ? "products, " : ""}photos or text, use your "Request a change" link.</p>${note || ""}</div>
<form method="post" action="/manage?t=${esc(token)}">
${fuelCard(r)}
${items.length ? `<div class="c"><h2>Products (${items.length})</h2><p class="m">Stock: type how many you have, or leave it empty to not count. Paid online orders take it down by themselves. WhatsApp and in-shop sales don't, so adjust the number here. You are responsible for keeping prices and stock right.</p>${items.length > 8 ? `<input type="search" placeholder="Find a product" aria-label="Find a product" oninput="var w=this.value.toLowerCase();document.querySelectorAll('.p').forEach(function(x){x.hidden=w&&x.getAttribute('data-s').indexOf(w)<0})">` : ""}${rows}</div>` : ""}
<div class="c"><h2>Shop details</h2>
<label for="tagline">Slogan (shows at the bottom of every page)</label><input type="text" id="tagline" name="tagline" maxlength="100" value="${esc(b.tagline || "")}" placeholder="e.g. Fresh bread every morning in Ibadan">
<label for="hours">Opening hours</label><input type="text" id="hours" name="hours" maxlength="120" value="${esc(b.hours || "")}" placeholder="e.g. Mon–Sat 8am–6pm">
<label for="site_notice">Notice at the top of your website (optional)</label><textarea id="site_notice" name="site_notice" rows="2" maxlength="200" placeholder="e.g. Closed for Sallah, back on Monday. Leave empty to remove it.">${esc(b.site_notice || "")}</textarea>
<label for="surface">Page background</label><select id="surface" name="surface" style="width:100%;font:inherit;font-size:16px;padding:12px;border:1px solid #C9D1DE;border-radius:10px;background:#fff;color:#13254F">${Object.entries(SURFACES).map(([k, t]) => `<option value="${k}"${surfaceOf(b.surface) === k ? " selected" : ""}>${esc(t)}</option>`).join("")}</select>
<p class="m">Brand tinted: a soft tint of your colours. Midnight dark: dark pages with gold or green touches. Warm cream &amp; gold: ivory and champagne gold. Crisp light: white with bold coloured bands.</p></div>
${menuCard(r)}${newProductCard(r)}${contactCard(r)}${previewCard(token)}
${reviewsCard(r.reviews)}
${lookCard(r)}
${gbpAsk(r) ? gbpCard(r) : ""}
<div class="bar"><button type="submit">Save changes</button></div></form>
${inviteCard(r)}`;
}


// Menu (Phase 13): price, price note, short description, sold out and "Ask for price" for each item, and the site-wide price switch.
function menuCard(r) {
  const b = r.brief || {};
  if ((b.products || []).some((p) => p?.name)) return "";
  const items = (b.services || []).map((s, i) => ({ ...s, i })).filter((s) => String(s.name || "").trim());
  if (!items.length) return "";
  const notes = (v) => Object.entries(PRICE_NOTES).map(([k, t]) => `<option value="${k}"${String(v || "") === k ? " selected" : ""}>${k ? esc(t) : "No note"}</option>`).join("");
  return `<div class="c mn"><h2>My menu (${items.length})</h2><p class="m">Prices are optional. Leave a price empty to show none. Write 5000, “from 5000” or a range like 3000-8000. Your website shows them as ₦5,000, from ₦5,000 or ₦3,000 – ₦8,000.</p>
<label class="ck"><input type="checkbox" name="show_prices" value="1"${b.show_prices !== false ? " checked" : ""}> Show prices on my menu</label>
<p style="font-weight:700;margin:14px 0 4px">How my menu looks</p><div class="lay" role="radiogroup" aria-label="Menu layout">${Object.entries(LAYOUTS).map(([k, t]) => `<label><input type="radio" name="menu_layout" value="${k}"${menuLayoutOf(b) === k ? " checked" : ""}> ${esc(t)}</label>`).join("")}</div>
<p class="m">Photos are optional. Items without a photo show a simple placeholder in your colours (Photo cards show them as a plain list). <b>Only add photos you took or have permission to use, and if people are in a photo, make sure they're happy to be on your website.</b></p>
${items.map((s) => `<div class="mi${s.sold_out ? " is-sold" : ""}${s.hidden ? " is-hidden" : ""}"><div class="n">${esc(s.name)}</div>
<div class="mi-g"><input type="text" name="sv_price_${s.i}" value="${esc(s.price || "")}" placeholder="Price (optional)" aria-label="Price of ${esc(s.name)}"><select name="sv_note_${s.i}" aria-label="Price note for ${esc(s.name)}">${notes(s.price_note)}</select></div>
${photoBox(s, (r.menuSuggest || {})[s.i])}
<input type="text" name="sv_details_${s.i}" maxlength="160" value="${esc(s.details || "")}" placeholder="Short description (optional)" aria-label="Description of ${esc(s.name)}">
<div class="mi-g"><label class="ck"><input type="checkbox" name="sv_sold_${s.i}" value="1"${s.sold_out ? " checked" : ""} onchange="this.closest('.mi').classList.toggle('is-sold',this.checked)"> Sold out</label><label class="ck"><input type="checkbox" name="sv_ask_${s.i}" value="1"${s.ask_price ? " checked" : ""}> “Ask for price” when empty</label></div>
<label class="ck"><input type="checkbox" name="sv_hide_${s.i}" value="1"${s.hidden ? " checked" : ""} onchange="this.closest('.mi').classList.toggle('is-hidden',this.checked)"> Hide from my website (you can show it again any time)</label></div>`).join("")}
<input type="hidden" name="sv_on" value="1">
<script>document.querySelectorAll('.mp input[type=file]').forEach(function(f){f.addEventListener('change',function(){var x=f.files[0],box=f.closest('.mp'),st=box.querySelector('.mp-st');if(!x)return;
if(!/^image\\/(jpeg|png|webp)$/.test(x.type)){st.textContent='Please choose a photo (JPG, PNG or WebP).';f.value='';return}if(x.size>${MAX_PHOTO_BYTES}){st.textContent='That photo is too big (max 8 MB).';f.value='';return}
st.textContent='Uploading\u2026';fetch(location.pathname+location.search+'&photo='+box.getAttribute('data-i'),{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:x}).then(function(r){return r.json()}).then(function(j){if(j.error){st.textContent=j.error;return}
var im=box.querySelector('img');if(!im){im=document.createElement('img');im.alt='';box.insertBefore(im,box.firstChild)}im.src=j.thumb;st.textContent='Photo added \u2713 Tap Save changes to update your website.';var pv=document.querySelector('form');pv&&pv.dispatchEvent(new Event('change'))}).catch(function(){st.textContent='Upload failed. Please try again.'});f.value=''})})</script>
<style>.mi{padding:12px 0;border-bottom:1px solid #EEF1F5}.mi:last-of-type{border:0}.mi .n{font-weight:700;overflow-wrap:anywhere}.mi.is-sold .n{text-decoration:line-through;opacity:.6}.mi.is-hidden{opacity:.55}.mi-g{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:8px;margin:6px 0}.mi select{width:100%;font:inherit;font-size:16px;padding:11px;border:1px solid #C9D1DE;border-radius:10px;background:#fff;color:#13254F;min-width:0}.mi .ck{margin:4px 0;font-size:.92rem}.lay{display:grid;gap:6px}.lay label{display:flex;gap:10px;align-items:center;margin:0;border:2px solid #E1E6EF;border-radius:10px;padding:10px 12px;font-weight:600;min-height:44px}.lay label:has(input:checked){border-color:#13254F;background:#EEF2FA}.lay input{width:20px;height:20px}
.mp{display:grid;grid-template-columns:64px minmax(0,1fr);gap:4px 10px;align-items:center;margin:6px 0}.mp img{width:64px;height:64px;object-fit:cover;border-radius:10px;grid-row:span 3}.mp .up{display:inline-flex;align-items:center;gap:6px;border:1.5px dashed #94A3B8;border-radius:10px;padding:9px 12px;font-weight:700;cursor:pointer;margin:0;min-height:44px;width:max-content}.mp .up input{position:absolute;width:1px;height:1px;opacity:0}.mp-st{font-size:.85rem;color:#4A5568;margin:0}.mp .ck{margin:0}.mp .sg{grid-column:1/-1;display:flex;gap:10px;align-items:center;background:#FFF8E6;border-radius:10px;padding:8px}.mp .sg img{grid-row:auto;width:48px;height:48px}@media(max-width:420px){.mi-g{grid-template-columns:1fr}}</style></div>`;
}
// ＋ Add a new product: sent to SIRRADDO (not live by itself). We confirm the cost, they pay, we add it.
function newProductCard(r) {
  const store = (r.brief?.products || []).some((p) => p?.name);
  const list = r.productReqs || [];
  const notes = Object.entries(PRICE_NOTES).map(([k, t]) => `<option value="${k}">${k ? esc(t) : "No note"}</option>`).join("");
  return `<div class="c np" id="new-product"><h2>＋ Add a new ${store ? "product" : "item"}</h2>
<p class="m">Send us the new ${store ? "product" : "menu item"} with its photos. <b>It goes on your website after we confirm the cost with you</b> (you'll get a payment link), usually within 1 working day.</p>
<label for="np_name">Name</label><input type="text" id="np_name" maxlength="80" placeholder="e.g. Chocolate cake (8 inch)">
<label for="np_price">Price (optional)</label><input type="text" id="np_price" maxlength="40" placeholder="e.g. 15000">
${store ? `<label for="np_cat">Category (optional)</label><input type="text" id="np_cat" maxlength="40" placeholder="e.g. Cakes">` : `<label for="np_note">Price note</label><select id="np_note" style="width:100%;font:inherit;font-size:16px;padding:11px;border:1px solid #C9D1DE;border-radius:10px;background:#fff;color:#13254F">${notes}</select>`}
<label for="np_details">Short description (optional)</label><textarea id="np_details" rows="2" maxlength="300" placeholder="What's in it, sizes, how long it takes"></textarea>
<label for="np_photos">Photos (up to ${MAX_REQUEST_PHOTOS})</label><input type="file" id="np_photos" accept="image/jpeg,image/png,image/webp" multiple>
<p class="m" style="font-size:.85rem">Only send photos you took or have permission to use. If people are in a photo, make sure they're happy to be on your website.</p>
<button type="button" id="np_send" style="margin-top:12px;width:100%;background:#13254F;color:#fff;border:0;border-radius:12px;padding:15px;font:inherit;font-weight:800;font-size:16px;min-height:48px">Send to SIRRADDO</button><p id="np_st" class="m" aria-live="polite"></p>
${list.length ? `<h3 style="margin:16px 0 6px;font-size:1rem">My requests</h3><ul class="npl">${list.map((x) => `<li>${x.photos[0] ? `<img src="${esc(x.photos[0].thumb)}" alt="">` : `<span class="npi" aria-hidden="true">${esc(x.name.charAt(0).toUpperCase())}</span>`}<span><b>${esc(x.name)}</b><br><small>${esc(x.statusText)}${x.status === "quoted" && x.fee ? ` · ₦${Number(x.fee).toLocaleString("en-NG")}` : ""}${x.note && x.status === "declined" ? ` · ${esc(x.note)}` : ""}</small>${x.payUrl ? `<br><a class="npp" href="${esc(x.payUrl)}">Pay ₦${Number(x.fee).toLocaleString("en-NG")}</a>` : ""}</span></li>`).join("")}</ul>` : ""}
<style>.npl{list-style:none;margin:0;padding:0}.npl li{display:grid;grid-template-columns:48px minmax(0,1fr);gap:10px;align-items:center;padding:8px 0;border-bottom:1px solid #EEF1F5}.npl img,.npi{width:48px;height:48px;border-radius:10px;object-fit:cover}.npi{display:flex;align-items:center;justify-content:center;background:#EEF2FA;font-weight:800}.npl b{overflow-wrap:anywhere}.npp{display:inline-block;margin-top:6px;padding:10px 16px;font-size:.95rem;text-decoration:none;background:#D9A21B;color:#13254F;font-weight:800;border-radius:10px;min-height:44px;box-sizing:border-box}</style>
<script>(function(){var b=document.getElementById('np_send'),st=document.getElementById('np_st'),fi=document.getElementById('np_photos');
function v(id){var e=document.getElementById(id);return e?e.value:''}
b.addEventListener('click',function(){var files=[].slice.call(fi.files||[]);if(v('np_name').trim().length<2){st.textContent='Please type the name.';return}
if(files.length>${MAX_REQUEST_PHOTOS}){st.textContent='Up to ${MAX_REQUEST_PHOTOS} photos, please.';return}
for(var i=0;i<files.length;i++){if(!/^image\\/(jpeg|png|webp)$/.test(files[i].type)){st.textContent='Photos must be JPG, PNG or WebP.';return}if(files[i].size>${MAX_PHOTO_BYTES}){st.textContent='One photo is too big (max 8 MB).';return}}
b.disabled=true;st.textContent='Sending\\u2026';var base=location.pathname+location.search;
fetch(base+'&newproduct=1',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({name:v('np_name'),price:v('np_price'),price_note:v('np_note'),category:v('np_cat'),details:v('np_details')}).toString()}).then(function(r){return r.json()}).then(function(j){if(j.error)throw new Error(j.error);
var n=0;function next(){if(n>=files.length){st.textContent='Sent \\u2713 We\\u2019ll confirm the cost with you soon.';setTimeout(function(){location.hash='new-product';location.reload()},1500);return}st.textContent='Uploading photo '+(n+1)+' of '+files.length+'\\u2026';
fetch(base+'&preq='+j.id,{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:files[n]}).then(function(r){return r.json()}).then(function(k){if(k.error)st.textContent=k.error+' (the product was sent; you can send the photo again on WhatsApp)';n++;next()}).catch(function(){n++;next()})}next()})
.catch(function(e){st.textContent=e.message||'Sending failed. Please try again.';b.disabled=false})})})();</script></div>`;
}
// A menu item's photo: current photo, add/change (checked and resized on the server), remove, and a suggested photo to confirm.
function photoBox(s, sug) {
  const ph = typeof s.photo === "string" ? { thumb: s.photo } : s.photo; // a photo from the project form is a plain link
  return `<div class="mp" data-i="${s.i}">${ph?.thumb ? `<img src="${esc(ph.thumb)}" alt="">` : ""}<label class="up">\ud83d\udcf7 ${ph ? "Change photo" : "Add photo (optional)"}<input type="file" accept="image/jpeg,image/png,image/webp" aria-label="Photo for ${esc(s.name)}"></label>
${ph ? `<label class="ck"><input type="checkbox" name="sv_rmph_${s.i}" value="1"> Remove photo</label>` : ""}<p class="mp-st" aria-live="polite"></p>
${!ph && sug ? `<label class="sg"><img src="${esc(sug.url)}" alt=""><span><input type="checkbox" name="sv_use_${s.i}" value="${esc(sug.url)}"> Use this photo from your project form? <span class="m">(${esc(sug.why)})</span></span></label>` : ""}</div>`;
}
// Contact details (Phase 13): up to 3 phones, WhatsApp, email, address; socials as platform + username.
function contactCard(r) {
  const b = r.brief || {};
  const ph = phonesOf(b, r.contact);
  const so = Object.fromEntries(parseSocials(Array.isArray(b.social_list) && (b.social_list.length || b.social_set) ? b.social_list : String(b.socials || "")).map((x) => [x.k, x.handle]));
  return `<div class="c cd"><h2>Contact details</h2><p class="m">Each one shows on its own line in “Get in touch” and at the bottom of every page. Leave a box empty to hide it.</p>
${[0, 1, 2].map((i) => `<label for="phone${i}">${i ? `Phone number ${i + 1} (optional)` : "Phone number"}</label><input type="tel" id="phone${i}" name="phone${i}" maxlength="30" value="${esc(ph[i] || "")}"${i ? "" : " required"} placeholder="e.g. 0803 123 4567">`).join("")}
<label for="whatsapp">WhatsApp number</label><input type="tel" id="whatsapp" name="whatsapp" maxlength="30" value="${esc(b.whatsapp || "")}" placeholder="If different from the first phone number">
<label for="email">Email</label><input type="text" inputmode="email" autocomplete="email" id="email" name="email" maxlength="120" value="${esc(b.email || "")}" placeholder="e.g. hello@yourbusiness.com">
<label for="address">Address</label><textarea id="address" name="address" rows="2" maxlength="200" placeholder="e.g. 12 Ring Road, Ibadan">${esc(b.address || "")}</textarea>
<h2 style="margin-top:16px">Social media</h2><p class="m">Type just your username. We show the logo and @username and link it to your profile.</p>
${PLATFORMS.map((P) => `<label class="so-l" for="so_${P.k}"><span aria-hidden="true">${icon(P.k)}</span>${esc(P.name)}</label><div class="at"><span>@</span><input type="text" id="so_${P.k}" name="so_${P.k}" maxlength="300" autocapitalize="off" autocomplete="off" spellcheck="false" value="${esc(so[P.k] || "")}" placeholder="username"></div>`).join("")}
<input type="hidden" name="cd_on" value="1">
<style>.so-l{display:flex;align-items:center;gap:8px}.so-l svg{width:20px;height:20px;color:#13254F}.at{display:flex;align-items:center;border:1px solid #C9D1DE;border-radius:10px;background:#fff;padding-left:12px}.at span{font-weight:700;opacity:.6}.at input{border:0!important;min-width:0}</style></div>`;
}
// Live preview: the menu and Get in touch exactly as the website shows them, before saving.
function previewCard(token) {
  return `<div class="c"><h2>Preview</h2><p class="m">How your menu and contact details look on your website. It updates as you type; nothing is saved until you tap <b>Save changes</b>.</p>
<iframe id="pv" title="Preview of your website" style="width:100%;height:520px;border:1px solid #E1E6EF;border-radius:12px;background:#fff" sandbox="allow-scripts"></iframe>
<script>(function(){var f=document.querySelector('form'),pv=document.getElementById('pv'),tm;function go(){fetch('/manage?t=${esc(token)}&preview=1',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams(new FormData(f)).toString()}).then(function(r){return r.text()}).then(function(h){pv.srcdoc=h}).catch(function(){})}
f.addEventListener('input',function(){clearTimeout(tm);tm=setTimeout(go,500)});f.addEventListener('change',function(){clearTimeout(tm);tm=setTimeout(go,300)});go()})();</script></div>`;
}

// Getting on Google Maps: their own details ready to copy, step by step. They own the profile themselves.
function gbpCard(r) {
  const b = r.brief || {};
  const copy = (label, value, rows = 0) => value ? `<div class="cp"><span>${esc(label)}</span>${rows ? `<textarea readonly rows="${rows}">${esc(value)}</textarea>` : `<input type="text" readonly value="${esc(value)}">`}<button type="button" onclick="var f=this.previousElementSibling;f.select();try{navigator.clipboard.writeText(f.value)}catch(e){document.execCommand('copy')}this.textContent='Copied \u2713'">Copy</button></div>` : "";
  const visit = /no|deliver|online|come to them/i.test(b.gbp_visit || "") ? "area" : "shop";
  return `<div class="c gbp"><h2>Get found on Google Maps \ud83d\udccd</h2>
<p class="m">When people search for what you sell near them, Google shows your business with your hours, photos, directions and reviews. It's free and takes about 15 minutes. Here's everything you need, ready to copy.</p>
<ol class="gs">
<li><b>Open Google Business Profile</b> and sign in${b.gbp_gmail ? ` with <b>${esc(b.gbp_gmail)}</b>` : " with the Gmail that should own it"}.<br><a class="go" href="https://business.google.com/create" target="_blank" rel="noopener">Open Google Business Profile \u2197</a></li>
<li><b>Business name</b>: exactly as on your signboard.${copy("Name", b.gbp_name || b.business_name || r.business)}</li>
<li><b>Category</b>: type it, then pick the closest one Google suggests.${copy("Category", b.gbp_category)}</li>
<li><b>Location</b>: ${visit === "shop" ? "customers come to you, so add your address and put the pin on your shop." : "you deliver or visit customers, so choose “No” for a shop address and add the areas you serve."}${visit === "shop" ? copy("Address", b.address) : copy("Areas you serve", b.gbp_area)}</li>
<li><b>Contact</b>: your phone number and website.${copy("Phone", b.phone)}${copy("Website", r.website_url)}</li>
<li><b>Verify</b>: Google asks you to prove it's your business: usually a short video (show your signboard, your shop or tools, and you at work), or a phone code. Follow its steps; it can take a few days.</li>
<li><b>Finish your profile</b>: add your opening hours, at least 5 bright photos, and this description.${copy("Hours", b.hours)}${copy("Description", r.gbpText, 5)}</li>
</ol>
<p class="m">Stuck on a step? Send us a screenshot on <a href="https://wa.me/2348167550937" target="_blank" rel="noopener">WhatsApp</a>.</p>
<label class="ck"><input type="checkbox" name="gbp_verified" value="1"> Done! Google says my business is verified</label>
<style>.gbp .gs{padding-left:20px;display:grid;gap:12px;margin:12px 0}.gbp .gs li{line-height:1.45}.gbp .go{display:inline-block;margin-top:6px;background:#13254F;color:#fff;font-weight:700;text-decoration:none;border-radius:10px;padding:9px 14px}
.gbp .cp{display:grid;grid-template-columns:1fr auto;gap:4px 8px;margin-top:6px;align-items:end}.gbp .cp span{grid-column:1/-1;font-size:.78rem;font-weight:700;opacity:.7}.gbp .cp input,.gbp .cp textarea{margin:0}
.gbp .cp button{border:1px solid #13254F;background:#fff;color:#13254F;font:inherit;font-weight:700;border-radius:10px;padding:9px 12px;cursor:pointer}</style></div>`;
}

// Referral: their own link; when a business they send pays for a website, they get the reward.
function inviteCard(r) {
  if (!r.invite) return "";
  const msg = `I got my website from SIRRADDO and it's working well for my business. If you need one, start here: ${r.invite.link}`;
  return `<div class="c"><h2>Invite a business 🎁</h2><p class="m">Know a business that needs a website? Share your link. When they pay for a website, you get <b>${esc(r.invite.reward)}</b> for each one.</p>
<label for="ref">Your link</label><input type="text" id="ref" readonly value="${esc(r.invite.link)}" onclick="this.select()">
<p style="margin-top:12px"><a class="wa" href="https://wa.me/?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener">Share on WhatsApp</a></p>
${r.invite.paid ? `<p class="m">Businesses that paid from your link: <b>${r.invite.paid}</b>${r.invite.left > 0 ? ` · rewards waiting: <b>${r.invite.left}</b>` : ""}</p>` : ""}</div>`;
}

// The new contact and menu boxes (only when the page sent them, so older forms keep working).
function formExtras(body, b) {
  const out = {};
  if (body.cd_on) {
    out.phones = [body.phone0, body.phone1, body.phone2].map((v) => String(v || ""));
    out.email = body.email; out.address = body.address;
    out.socials = Object.fromEntries(PLATFORMS.map((P) => [P.k, body[`so_${P.k}`] || ""]));
  }
  if (body.sv_on) {
    out.showPrices = body.show_prices === "1";
    out.services = {};
    out.layout = body.menu_layout;
    out.usePhotos = {}; out.removePhotos = [];
    (b.services || []).forEach((s, i) => { if (body[`sv_use_${i}`]) out.usePhotos[i] = String(body[`sv_use_${i}`]); if (body[`sv_rmph_${i}`] === "1") out.removePhotos.push(i); });
    (b.services || []).forEach((s, i) => { if (s?.name) out.services[i] = { price: body[`sv_price_${i}`] ?? "", note: body[`sv_note_${i}`] ?? "", details: body[`sv_details_${i}`] ?? "", sold: body[`sv_sold_${i}`] === "1", ask: body[`sv_ask_${i}`] === "1", hide: body[`sv_hide_${i}`] === "1" }; });
  }
  return out;
}
// POST /manage?t=…&photo=<item> with the photo itself: checked by its bytes, resized, saved on the item.
const uploads = new Map();
async function uploadPhoto(req, res, r, i) {
  const send = (code, j) => { res.statusCode = code; res.setHeader("Content-Type", "application/json"); res.setHeader("Cache-Control", "no-store"); res.end(JSON.stringify(j)); };
  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "unknown";
  const now = Date.now(), list = (uploads.get(ip) || []).filter((t) => now - t < 3600e3);
  list.push(now); uploads.set(ip, list); if (uploads.size > 5000) uploads.clear();
  if (list.length > 80) return send(429, { error: "Too many photos in an hour. Please wait a little." });
  if (!/^\d{1,3}$/.test(String(i))) return send(400, { error: "That menu item wasn't found." });
  const chunks = []; let size = 0;
  try { for await (const c of req) { size += c.length; if (size > MAX_PHOTO_BYTES) return send(413, { error: "That photo is too big (max 8 MB)." }); chunks.push(c); } }
  catch { return send(400, { error: "Upload failed. Please try again." }); }
  try {
    const ph = await setMenuPhoto(r, i, Buffer.concat(chunks));
    return send(200, { thumb: ph.thumb });
  } catch (e) {
    if (!e.status) console.error("menu photo failed", r.id, e);
    return send(e.status || 500, { error: e.status ? e.message : "That photo couldn't be processed. Please try another one." });
  }
}
async function readRaw(req) {
  const chunks = []; let size = 0;
  for await (const c of req) { size += c.length; if (size > MAX_PHOTO_BYTES) throw Object.assign(new Error("That photo is too big (max 8 MB)."), { status: 413 }); chunks.push(c); }
  return Buffer.concat(chunks);
}
const sendJson = (res, code, j) => { res.statusCode = code; res.setHeader("Content-Type", "application/json"); res.setHeader("Cache-Control", "no-store"); res.end(JSON.stringify(j)); };
async function newProduct(req, res, r) {
  const body = typeof req.body === "object" && req.body ? req.body : Object.fromEntries(new URLSearchParams(String(req.body || "")));
  try { const pr = await createProductRequest(r, body, "Manage link"); return sendJson(res, 200, { id: pr.id }); }
  catch (e) { return sendJson(res, e.status || 500, { error: e.status ? e.message : "Sending failed. Please try again." }); }
}
async function requestPhoto(req, res, r, id) {
  if (!/^\d{1,9}$/.test(String(id))) return sendJson(res, 400, { error: "That request wasn't found." });
  try { await addRequestPhoto(r, id, await readRaw(req)); return sendJson(res, 200, { ok: true }); }
  catch (e) { if (!e.status) console.error("request photo failed", r.id, e); return sendJson(res, e.status || 500, { error: e.status ? e.message : "That photo couldn't be processed." }); }
}
const previews = new Map();
function previewPage(res, r, extra, ip) {
  const now = Date.now(), list = (previews.get(ip) || []).filter((t) => now - t < 3600e3);
  list.push(now); previews.set(ip, list); if (previews.size > 5000) previews.clear();
  res.setHeader("Content-Type", "text/html; charset=utf-8"); res.setHeader("Cache-Control", "no-store"); res.setHeader("X-Robots-Tag", "noindex");
  if (list.length > 600) { res.statusCode = 429; return res.end("<p>Too many previews. Please wait a little.</p>"); }
  const b = r.brief || {}, patch = {};
  try { applyContact(b, extra, patch, []); applyMenu(b, extra, patch, []); }
  catch (e) { res.statusCode = 200; return res.end(`<!doctype html><meta name="viewport" content="width=device-width"><p style="font:16px system-ui;color:#B91C1C;padding:12px">${esc(e.message)}</p>`); }
  const site = buildSiteModel({ ...r, brief: { ...b, ...patch } });
  res.statusCode = 200;
  res.end(manageParts(site));
}

export default async function handler(req, res) {
  if (!dbConfigured()) return shell(res, 503, "Not available", `<div class="c"><h1>Not available right now</h1><p>Please try again later.</p></div>`);
  const token = new URL(req.url, "http://x").searchParams.get("t") || "";
  const r = await findManageRequest(token).catch(() => null);
  if (r) r.reviews = await listReviews(r.id).catch(() => []);
  if (r) r.menuSuggest = await menuSuggestions(r).catch(() => ({}));
  if (r) r.productReqs = await ownerRequests(r).catch(() => []);
  if (r && r.status === "won") {
    const info = await import("./_lib/marketing.mjs").then((m) => m.referralInfo(r.id)).catch(() => null);
    if (info) r.invite = { link: info.link, reward: info.reward, paid: info.paid, left: info.paid - info.used };
  }
  if (!r) return shell(res, 404, "Link not working", `<div class="c"><h1>This link doesn't work</h1><p>It may have been replaced by a newer one. Message us on WhatsApp for your current link.</p></div>`);
  const sp = new URL(req.url, "http://x").searchParams;
  if (req.method === "POST" && sp.get("newproduct") === "1") return newProduct(req, res, r);
  if (req.method === "POST" && sp.get("preq")) return requestPhoto(req, res, r, sp.get("preq"));
  const photoI = sp.get("photo");
  if (req.method === "POST" && photoI !== null) return uploadPhoto(req, res, r, photoI);
  if (req.method === "POST") {
    const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "unknown";
    const body = typeof req.body === "object" && req.body ? req.body : Object.fromEntries(new URLSearchParams(String(req.body || "")));
    const products = {};
    for (const [k, v] of Object.entries(body)) {
      let m;
      if ((m = k.match(/^price_(\d{1,3})$/))) (products[m[1]] ||= {}).price = v;
      if ((m = k.match(/^stock_(\d{1,3})$/))) (products[m[1]] ||= {}).stock = v;
    }
    for (const p of (r.brief?.products || []).map((p, i) => ({ ...p, i }))) { (products[p.i] ||= {}).soldout = body[`sold_${p.i}`] === "on"; products[p.i].hidden = body[`hide_${p.i}`] === "on"; }
    const fuel = isFuelBusiness(r.brief || {}) ? Object.fromEntries(FUEL.map((f) => [f.k, { price: body[`fuel_price_${f.k}`], status: body[`fuel_status_${f.k}`] }])) : null;
    const extra = formExtras(body, r.brief || {});
    if (new URL(req.url, "http://x").searchParams.get("preview") === "1") return previewPage(res, r, extra, ip);
    if (tooMany(ip)) return shell(res, 429, manageTitle(r), form(r, token, `<p class="err">Too many saves in an hour. Please wait a little.</p>`));
    const reviews = {};
    for (const [k, v] of Object.entries(body)) { const m = k.match(/^rv_(\d{1,9})$/); if (m) reviews[m[1]] = String(v); }
    try {
      const { changes, row } = await applyManage(r, { ...extra, products, hours: body.hours, phone: body.phone, whatsapp: body.whatsapp, site_notice: body.site_notice, tagline: body.tagline, surface: body.surface, fuel, reviews, lookMode: body.look_mode, updateLook: body.update_look === "1", gbpVerified: body.gbp_verified === "1" });
      row.reviews = await listReviews(row.id).catch(() => []);
      row.menuSuggest = await menuSuggestions(row).catch(() => ({}));
      row.productReqs = await ownerRequests(row).catch(() => []);
      if (!changes.length) return shell(res, 200, manageTitle(row), form(row, token, `<p class="ok">Nothing changed.</p>`));
      const live = await afterManage(row, changes);
      const msg = live === "updated" ? `Saved ✓ Your website is updated (refresh it to see). ${changes.length} change${changes.length === 1 ? "" : "s"}.`
        : live === "not published yet" ? `Saved ✓ ${changes.length} change${changes.length === 1 ? "" : "s"}. They'll show when your website goes live.`
        : `Saved ✓ but the website didn't update yet. We've been told and will fix it.`;
      return shell(res, 200, manageTitle(row), form(row, token, `<p class="ok">${esc(msg)}</p>`));
    } catch (e) {
      return shell(res, 400, manageTitle(r), form(r, token, `<p class="err">${esc(e.message)}</p>`));
    }
  }
  if (req.method !== "GET") return shell(res, 405, "Not allowed", "<h1>Not allowed</h1>");
  return shell(res, 200, manageTitle(r), form(r, token));
}
