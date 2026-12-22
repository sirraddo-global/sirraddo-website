// /track?t=DOC_TOKEN — the customer's order tracker for quick services (flyers, CVs, Maps listing…).
// Shows where the job is, the promised delivery date, the on-time promise and a pay button while unpaid.
import { getByDocToken, esc, reference, getSettings } from "./store.mjs";
import { ON_TIME_PROMISE } from "./graphics.mjs";
import { amountDue, paystackConfigured, payLink } from "./paystack.mjs";
import { naira, COMPANY } from "./docs.mjs";
import { DARK_PAGE_CSS } from "./darkcss.mjs";
import { CONTRAST_JS } from "./sitegen.mjs";

// What the customer sees for each stage (admin sets the stage on the request card).
export const JOB_STAGES = [
  ["received", "Order received", "We have your order and your files."],
  ["paid", "Paid", "Payment received. Your job is in the queue."],
  ["designing", "Working on it", "We're making your options now."],
  ["options", "Options sent", "Check WhatsApp and tell us which one you like."],
  ["changes", "Final touches", "We're making the changes you asked for."],
  ["printing", "Printing", "Your job is being printed."],
  ["ready", "Ready", "Ready for delivery or pickup. We'll call you."],
  ["done", "Delivered", "Your files have been sent. Enjoy!"],
];
export const STAGE_KEYS = JOB_STAGES.map((s) => s[0]);

/** The stage to show: what admin set, or "paid"/"received" from the payments. */
export function stageOf(row) {
  if (row.job_stage && STAGE_KEYS.includes(row.job_stage)) return row.job_stage;
  return (row.payments || []).length ? "paid" : "received";
}

const nice = (d) => (d ? new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" }) : "");

function page(res, code, body) {
  res.statusCode = code;
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.end(`<!doctype html><html lang="en-NG"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow"><title>Your order · SIRRADDO</title>
<style>body{margin:0;background:#F5F7FB;font-family:Inter,system-ui,Arial,sans-serif;color:#1B2433;line-height:1.5}
.w{max-width:520px;margin:0 auto;padding:20px 16px}.c{background:#fff;border:1px solid #E1E6EF;border-radius:16px;padding:22px}
.logo{font-weight:900;font-size:26px;letter-spacing:-1px}.ln{color:#13254F}.logo b{color:#D9A21B}.sub{font-weight:700;font-size:9px;letter-spacing:5px;color:#13254F;margin:2px 0 18px}
h1{color:#13254F;font-size:1.35rem;margin:0 0 4px}.muted{color:#4A5568;font-size:.92rem}
.due{display:flex;gap:12px;align-items:center;background:#FFF8E6;border:1px solid #F0D58A;border-radius:12px;padding:12px 14px;margin:16px 0}
.due b{color:#13254F}.late{background:#FDECEC;border-color:#F3B4B4}
ol{list-style:none;margin:18px 0 0;padding:0}li{position:relative;padding:0 0 18px 38px}
li:before{content:"";position:absolute;left:11px;top:24px;bottom:0;width:2px;background:#E1E6EF}li:last-child:before{display:none}
li i{position:absolute;left:0;top:0;width:24px;height:24px;border-radius:50%;border:2px solid #C8D0DC;background:#fff;box-sizing:border-box}
li.done i{background:#127A3E;border-color:#127A3E}li.done i:after{content:"✓";color:#fff;font-size:13px;font-style:normal;position:absolute;left:5px;top:1px}
li.now i{background:#D9A21B;border-color:#D9A21B;box-shadow:0 0 0 5px rgba(217,162,27,.2)}li.done:before{background:#127A3E}
li strong{display:block;color:#13254F}li span{font-size:.9rem;color:#4A5568}li.todo strong{color:#8A94A6}
.btn{display:block;text-align:center;margin-top:14px;background:#D9A21B;color:#13254F;font-weight:800;border-radius:12px;padding:14px;text-decoration:none}
.btn2{background:#13254F;color:#fff}.btn3{background:#fff;color:#13254F;border:2px solid #13254F}
.share,.rv{border:1px solid #E1E6EF;border-radius:12px;padding:14px;margin-top:16px}.share input{width:100%;box-sizing:border-box;padding:10px;border:1px solid #C8D0DC;border-radius:8px;font:inherit}
.stars{display:flex;gap:6px;font-size:30px}.stars button{background:none;border:0;cursor:pointer;color:#C8D0DC;font-size:30px;padding:0}.stars button.on{color:#D9A21B}
.rv textarea{width:100%;box-sizing:border-box;min-height:80px;padding:10px;border:1px solid #C8D0DC;border-radius:8px;font:inherit;margin:8px 0}.promise{font-size:.88rem;color:#4A5568;border-top:1px solid #E1E6EF;margin-top:18px;padding-top:12px}
#help textarea{width:100%;box-sizing:border-box;min-height:80px;padding:10px;border:1px solid #C8D0DC;border-radius:8px;font:inherit;font-size:16px;margin:8px 0}#help input{font-size:16px;margin-top:6px}.picg{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:10px 0}.pic{padding:0;border:3px solid transparent;border-radius:10px;overflow:hidden;background:#EEF1F6;aspect-ratio:1;cursor:pointer}.pic.on{border-color:#D9A21B}.pic img{width:100%;height:100%;object-fit:cover;display:block}#pics label{display:flex;gap:8px;align-items:center;margin:4px 0 14px}#pics label input{width:22px;height:22px;flex:none}.tk{border-top:1px solid #E1E6EF;padding:8px 0}.tk summary{cursor:pointer;min-height:36px}.tk .msg{background:#F5F7FB;border-radius:10px;padding:8px 10px;margin:6px 0}.tk .msg.me{background:#FFF8E6}
${DARK_PAGE_CSS}</style><script src="/assets/theme.js"></script></head>
<body><div class="w"><div class="c"><div class="logo"><span class="ln">SI</span><b>RR</b><span class="ln">A</span><b>DD</b><span class="ln">O</span></div><div class="sub">GLOBAL LIMITED</div>
${body}</div><p class="muted" style="text-align:center">${COMPANY.name} · ${COMPANY.rc}</p></div><script>${CONTRAST_JS}</script></body></html>`);
}

// After delivery: stars, a comment and an optional photo of the design in use. Shown on the site once approved.
function reviewBox(t, google) {
  return `<form class="rv" id="rv"><b>⭐ How did we do?</b><p class="muted">Your review helps other small businesses find us.</p>
<div class="stars" role="radiogroup" aria-label="Stars">${[1, 2, 3, 4, 5].map((n) => `<button type="button" data-n="${n}" role="radio" aria-checked="false" aria-label="${n} star${n > 1 ? "s" : ""}">★</button>`).join("")}</div>
<label class="muted" for="rvt" style="display:block;margin-top:6px">In your own words (optional)</label><textarea id="rvt" maxlength="400"></textarea>
<label class="muted">Photo of the design in use (optional) <input type="file" id="rvp" accept="image/jpeg,image/png,image/webp"></label>
<a href="#" class="btn" id="rvs">Send review</a><p class="muted" id="rvm"></p></form>
<script src="/assets/review-tags.js"></script><script>(function(){var n=0,f=document.getElementById('rv'),m=document.getElementById('rvm');
var tg=window.SirReviewTags?SirReviewTags.mount({anchor:f.querySelector('.stars'),textarea:document.getElementById('rvt'),only:['fast','design','exact','easy','value','results'],question:'What did you order, and how did your customers react?',getStars:function(){return n;}}):null;
f.querySelectorAll('.stars button').forEach(function(b){b.onclick=function(){n=+b.dataset.n;f.querySelectorAll('.stars button').forEach(function(x){x.classList.toggle('on',+x.dataset.n<=n);x.setAttribute('aria-checked',String(+x.dataset.n===n));});if(tg)tg.refresh();};});
function shrink(file,cb){if(!file)return cb('');var i=new Image();i.onload=function(){var k=Math.min(1,1400/Math.max(i.width,i.height)),c=document.createElement('canvas');c.width=i.width*k;c.height=i.height*k;c.getContext('2d').drawImage(i,0,0,c.width,c.height);cb(c.toDataURL('image/jpeg',.85));};i.onerror=function(){cb('');};i.src=URL.createObjectURL(file);}
document.getElementById('rvs').onclick=function(e){e.preventDefault();if(!n){m.textContent='Please tap the stars first.';return;}if(tg&&tg.nudge(m))return;m.textContent='Sending…';
shrink(document.getElementById('rvp').files[0],function(photo){fetch('/api/order',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'review',t:${JSON.stringify(t)},stars:n,tags:tg?tg.tags():[],text:document.getElementById('rvt').value,photo:photo})})
.then(function(r){return r.json().then(function(j){if(!r.ok)throw new Error(j.error||'Could not send.');});}).then(function(){f.innerHTML='<b>🙏 Thank you!</b><p class=muted>Your review has been sent.</p>'+${JSON.stringify(google ? `<a class="btn btn2" href="${google}">Also leave it on Google (30 seconds)</a>` : "")};}).catch(function(x){m.textContent=x.message;});});};})();</script>`;
}

// 🎫 "Need help?": open a support ticket or reply, right on the private order page (answers also come by email).
function helpBox(t) {
  return `<div class="share" id="help"><b>🎫 Need help with this order?</b><p class="muted">Send us a message here. We reply on this page and by email if we have yours.</p>
<div id="tk"></div>
<form id="tkf"><input id="tks" maxlength="120" placeholder="Subject (e.g. Change the phone number)" aria-label="Subject"><textarea id="tkt" maxlength="2000" placeholder="How can we help?" aria-label="Your message"></textarea><a href="#" class="btn btn2" id="tkb">Send message</a><p class="muted" id="tkm" role="status"></p></form>
<p class="muted"><a href="/help">Common questions</a></p></div>
<script>(function(){var T=${JSON.stringify(t)},box=document.getElementById('tk'),m=document.getElementById('tkm');
function esc(s){return String(s).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
function call(b){return fetch('/api/order',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(Object.assign({t:T},b))}).then(function(r){return r.json().then(function(j){if(!r.ok)throw new Error(j.error||'Could not send.');return j;});});}
function draw(list){box.innerHTML='';list.forEach(function(k){var d=document.createElement('details');d.className='tk';d.open=k.status==='open';
d.innerHTML='<summary><b>'+esc(k.no)+' · '+esc(k.subject)+'</b> <span class="muted">'+(k.status==='closed'?'Solved':k.waiting_on==='customer'?'We replied':'Waiting for us')+'</span></summary>'+k.messages.map(function(x){return '<p class="msg'+(x.from_customer?' me':'')+'"><span class="muted">'+esc(x.by)+' · '+new Date(x.at).toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})+'</span><br>'+esc(x.text).replace(/\\n/g,'<br>')+'</p>';}).join('')+'<textarea maxlength="2000" placeholder="Reply'+(k.status==='closed'?' (opens it again)':'')+'" aria-label="Reply"></textarea><a href="#" class="btn btn2">Send reply</a>';
d.querySelector('a').onclick=function(e){e.preventDefault();var ta=d.querySelector('textarea');if(!ta.value.trim())return;call({action:'ticket_reply',ticket_id:k.id,text:ta.value}).then(function(j){draw(j.tickets);}).catch(function(er){alert(er.message);});};box.appendChild(d);});}
call({action:'ticket_list'}).then(function(j){draw(j.tickets);}).catch(function(){});
document.getElementById('tkb').onclick=function(e){e.preventDefault();var tx=document.getElementById('tkt');if(!tx.value.trim()){m.textContent='Type your message first.';return;}m.textContent='Sending…';
call({action:'ticket_open',subject:document.getElementById('tks').value,text:tx.value}).then(function(j){tx.value='';document.getElementById('tks').value='';m.textContent='✓ Sent. We usually reply within a working day.';draw(j.tickets);}).catch(function(er){m.textContent=er.message;});};})();</script>`;
}

// 🖼 "Which picture should we use for the cake flyer?" when our matching isn't sure (or two designs share one).
function picBox(t) {
  return `<div class="share" id="pics" hidden></div>
<script>(function(){var T=${JSON.stringify(t)},box=document.getElementById('pics');
function call(b){return fetch('/api/order',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(Object.assign({t:T},b))}).then(function(r){return r.json().then(function(j){if(!r.ok)throw new Error(j.error||'Could not save.');return j;});});}
function draw(j){box.innerHTML='';var ask=j.designs.filter(function(d){return j.ask.indexOf(d.i)>=0;});if(!ask.length||!j.pictures.length){box.hidden=true;return;}box.hidden=false;
ask.forEach(function(d){var h=document.createElement('b');h.textContent='Which picture should we use for '+(d.what||'this design')+'?';box.appendChild(h);
var g=document.createElement('div');g.className='picg';j.pictures.forEach(function(p){var b=document.createElement('button');b.type='button';b.className='pic'+(p.url===d.url?' on':'');b.setAttribute('aria-label','Use this picture'+(p.label?' ('+p.label+')':''));
var im=document.createElement('img');im.src=p.url;im.alt='';im.loading='lazy';b.appendChild(im);b.onclick=function(){b.disabled=true;call({action:'pic_pick',i:d.i,url:p.url,remember:!!(d.topic&&rm.checked)}).then(function(j2){draw(j2);var ok=document.createElement('p');ok.className='muted';ok.textContent='\u2713 Thank you, we will use that picture.';box.hidden=false;box.appendChild(ok);}).catch(function(e){alert(e.message);b.disabled=false;});};g.appendChild(b);});
box.appendChild(g);var rm=document.createElement('input');rm.type='checkbox';var lb=document.createElement('label');lb.className='muted';lb.appendChild(rm);lb.appendChild(document.createTextNode(' Use it for every '+(d.topic||'similar')+' design in this order'));if(d.topic)box.appendChild(lb);});}
call({action:'pic_options'}).then(draw).catch(function(){});})();</script>`;
}

export async function trackPage(req, res) {
  const t = String((req.query || {}).t || "").slice(0, 100);
  const row = t ? await getByDocToken(t).catch(() => null) : null;
  if (!row) return page(res, 404, `<h1>Order not found</h1><p class="muted">Please check the link, or <a href="https://wa.me/2349011653172">message us on WhatsApp</a>.</p>`);
  const google = String((await getSettings().catch(() => ({}))).google_review || "");
  const stage = stageOf(row);
  const PRINT_KEYS = ["received", "paid", "printing", "ready", "done"];
  const stages = JOB_STAGES.filter(([k]) => (row.desk?.print ? PRINT_KEYS.includes(k) : !["printing", "ready"].includes(k)));
  const at = stages.map((x) => x[0]).indexOf(stage);
  const today = new Date(Date.now() + 3600 * 1000).toISOString().slice(0, 10);
  const late = row.deliver_by && stage !== "done" && today > row.deliver_by;
  const steps = stages.map(([k, title, text], i) =>
    `<li class="${i < at || stage === "done" ? "done" : i === at ? "now" : "todo"}"><i></i><strong>${esc(title)}</strong>${i === at ? `<span>${esc(text)}</span>` : ""}</li>`).join("");
  // 📦 A package: what's used and what's left.
  let pkgHtml = "";
  if (row.desk?.package) {
    const pr = await (await import("./bulk.mjs")).progress(row.id).catch(() => null);
    if (pr) pkgHtml = `<div class="share"><b>📦 ${esc(pr.name)}</b>${pr.until ? `<p class="muted">Valid until ${esc(nice(pr.until))}</p>` : `<p class="muted">Starts once the deposit is paid.</p>`}<ul>${pr.lines.map((l) => `<li>${esc(l.label)}: <b>${l.done} of ${l.qty} done</b> (${l.left} left)</li>`).join("")}</ul></div>`;
  }
  const dueObj = !(row.payments || []).length ? amountDue(row, "deposit") : null;
  const due = dueObj?.amount || 0;
  const pay = due > 0 && paystackConfigured() ? payLink(row, "deposit") : "";
  const ref = reference(row.id);
  const wa = `https://wa.me/2349011653172?text=${encodeURIComponent(`Hi, I'm asking about my order ${ref} (${row.interest}).`)}`;
  page(res, 200, `<h1>${esc(row.interest)}</h1><p class="muted">Order ${esc(ref)} · ${esc(row.name)}</p>
${row.deliver_by ? `<div class="due${late ? " late" : ""}"><div>📅</div><div>${stage === "done" ? "Promised by" : late ? "Running late. Promised by" : "Promised by"} <b>${esc(nice(row.deliver_by))}</b></div></div>` : (row.payments || []).length ? "" : `<div class="due"><div>💳</div><div>We start as soon as it's paid${due > 0 ? `: <b>${esc(naira(due))}</b>` : ""}.</div></div>`}
<ol>${steps}</ol>
${pkgHtml}
${pay ? `<a class="btn" href="${esc(pay)}">Pay ${esc(naira(due))} now</a>` : ""}
<a class="btn btn2" href="${esc(wa)}">Message us on WhatsApp</a>
${stage === "done" ? reviewBox(t, /^https:\/\//.test(google) ? esc(google) : "") : ""}
${(row.payments || []).length ? `<div class="share"><b>🎁 Share and save</b><p class="muted">Send this link to a friend: they get ₦1,000 off their first design, and you get ₦1,000 off your next one.</p>
<input readonly value="https://www.sirraddo.com.ng/design?ref=${esc(ref)}" onclick="this.select()">
<a class="btn btn2" href="https://wa.me/?text=${encodeURIComponent(`I get my flyers and designs from SIRRADDO. Use my link for ₦1,000 off your first design: https://www.sirraddo.com.ng/design?ref=${ref}`)}">Share on WhatsApp</a></div>` : ""}
<a class="btn btn3" href="/design?again=${esc(t)}#order-title">🔁 Order again with the same details</a>
${stage !== "done" && /^• .+: https?:/m.test(row.details || "") ? picBox(t) : ""}
${helpBox(t)}
<p class="promise">⏱️ ${esc(ON_TIME_PROMISE)} Bookmark this page to check your order any time.</p>`);
}
