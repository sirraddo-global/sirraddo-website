/* 📦 /bulk: packages set in admin (price, deposit, validity, what's in it, and what it costs separately from live
   prices), "Order this package" → /pay, and "Ask for a quote". Prices are worked out again on the server. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  if (!$('bulk-grid')) return;
  var chosen = null, dlg = $('bulk-buy');
  function naira(n) { return '₦' + Number(n || 0).toLocaleString('en-NG'); }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function post(body) {
    return fetch('/api/order', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'Something went wrong.'); return j; }); });
  }
  function draw(j) {
    var g = $('bulk-grid'); g.textContent = '';
    var aud = $('bq-aud'); aud.textContent = ''; (j.audiences || []).forEach(function (a) { var o = el('option', null, a); o.value = a; aud.appendChild(o); });
    if (!j.packages.length) { g.appendChild(el('p', 'lead', 'Packages are coming soon. Ask for a quote below and we will price your mix.')); return; }
    j.packages.forEach(function (p) {
      var c = el('article', 'tpl-card bulk-card');
      var body = el('div', 'bulk-body');
      body.appendChild(el('span', 'tpl-meta', p.audience));
      body.appendChild(el('h3', null, p.name));
      if (p.note) body.appendChild(el('p', 'tpl-note', p.note));
      var ul = el('ul', 'bulk-lines'); p.lines.forEach(function (l) { ul.appendChild(el('li', null, l.qty + ' × ' + l.label + (l.addons.length ? ' (with ' + l.addons.join(', ') + ')' : ''))); }); body.appendChild(ul);
      body.appendChild(el('p', 'tpl-price', naira(p.price)));
      if (p.saving > 0) body.appendChild(el('p', 'tpl-meta', 'Separately ' + naira(p.worth) + ' · you save ' + naira(p.saving)));
      body.appendChild(el('p', 'tpl-meta', (p.deposit_pct < 100 ? p.deposit_pct + '% to start, the rest before the last design. ' : 'Paid in full to start. ') + 'Use within ' + p.valid_days + ' days.'));
      var row = el('div', 'tpl-buy-row');
      var b = el('button', 'btn btn--gold', 'Order this package'); b.type = 'button'; b.addEventListener('click', function () { open(p); });
      var q = el('a', 'btn btn--outline', 'Change it (quote)'); q.href = '#bulk-quote'; q.addEventListener('click', function () { $('bq-need').value = p.lines.map(function (l) { return l.qty + ' × ' + l.label; }).join(', ') + ', but '; $('bq-aud').value = p.audience; });
      row.appendChild(b); row.appendChild(q); body.appendChild(row);
      c.appendChild(body); g.appendChild(c);
    });
  }
  function open(p) {
    chosen = p; $('bulk-what').textContent = p.name + ' · ' + naira(p.price) + (p.deposit_pct < 100 ? ' (' + naira(Math.round(p.price * p.deposit_pct / 100)) + ' to start)' : '');
    $('bk-err').textContent = '';
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
  }
  $('bk-cancel').addEventListener('click', function () { dlg.close ? dlg.close() : dlg.removeAttribute('open'); });
  $('bulk-form').addEventListener('submit', function (e) {
    e.preventDefault(); var b = $('bk-go'); b.disabled = true; b.textContent = 'Please wait…'; $('bk-err').textContent = '';
    post({ consent: window.SirConsent ? window.SirConsent.value(dlg) : null, action: 'bulk_order', id: chosen.id, name: $('bk-name').value, business: $('bk-biz').value, contact: $('bk-wa').value, email: $('bk-email').value })
      .then(function (j) { location.href = j.pay; })
      .catch(function (er) { $('bk-err').textContent = er.message; b.disabled = false; b.textContent = 'Continue to payment'; });
  });
  $('bq-form').addEventListener('submit', function (e) {
    e.preventDefault(); var b = $('bq-go'); b.disabled = true; $('bq-err').textContent = '';
    post({ consent: window.SirConsent ? window.SirConsent.value($('bq-form')) : null, action: 'bulk_quote', audience: $('bq-aud').value, need: $('bq-need').value, name: $('bq-name').value, business: $('bq-biz').value, contact: $('bq-wa').value, email: $('bq-email').value })
      .then(function (j) { $('bq-form').innerHTML = ''; var p = el('p', 'lead', '✅ Thank you! Your request number is ' + j.ref + '. We will reply on WhatsApp with a price.'); $('bq-form').appendChild(p); })
      .catch(function (er) { $('bq-err').textContent = er.message; b.disabled = false; });
  });
  fetch('/api/order?bulk=1').then(function (r) { return r.json(); }).then(draw).catch(function () { var g = $('bulk-grid'); if (g.querySelector('.tpl-static')) return; g.innerHTML = '<p class="lead">Could not load. <a href="https://wa.me/2348167550937">WhatsApp us</a>.</p>'; });
})();
