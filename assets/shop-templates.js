/* 🛍 Template shop (/templates): previews (with PREVIEW marks) from /api/order?shop=1, filter by category,
   and "Buy": name, WhatsApp, email → an order paid in full on our /pay page. The clean file is only ever
   released by the private download link after payment (checked on the server). */
(function () {
  'use strict';
  var grid = document.getElementById('tpl-grid'), cats = document.getElementById('tpl-cats'), dlg = document.getElementById('tpl-buy');
  if (!grid) return;
  var all = [], cat = '', chosen = null;
  function naira(n) { return '₦' + Number(n || 0).toLocaleString('en-NG'); }
  function el(tag, attrs, kids) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) { if (k === 'text') e.textContent = attrs[k]; else if (k === 'onclick') e.addEventListener('click', attrs[k]); else e.setAttribute(k, attrs[k]); });
    (kids || []).forEach(function (c) { if (c) e.appendChild(c); });
    return e;
  }
  function drawCats() {
    cats.textContent = '';
    var have = [''].concat(all.map(function (t) { return t.cat; }).filter(function (c, i, a) { return a.indexOf(c) === i; }));
    if (have.length < 3) return;
    have.forEach(function (c) {
      cats.appendChild(el('button', { type: 'button', class: 'tpl-cat', 'aria-pressed': c === cat ? 'true' : 'false', text: c || 'All', onclick: function () { cat = c; drawCats(); draw(); } }));
    });
  }
  function draw() {
    grid.textContent = '';
    var list = all.filter(function (t) { return !cat || t.cat === cat; });
    if (!list.length) { grid.appendChild(el('p', { class: 'lead', text: 'New templates are coming soon. Meanwhile, we can make a design just for your business.' })); grid.appendChild(el('p', null, [el('a', { class: 'btn btn--gold', href: '/design', text: 'Order a custom design' })])); return; }
    list.forEach(function (t) {
      grid.appendChild(el('figure', { class: 'tpl-card' }, [
        el('img', { src: t.preview, alt: t.title + ' (preview)', loading: 'lazy', decoding: 'async' }),
        el('figcaption', null, [
          el('b', { text: t.title }),
          el('span', { class: 'tpl-meta', text: t.cat + (t.editable ? ' · with editable copy' : '') }),
          t.note ? el('span', { class: 'tpl-note', text: t.note }) : null,
          el('div', { class: 'tpl-row' }, [el('span', { class: 'tpl-price', text: naira(t.price) }), el('button', { type: 'button', class: 'btn btn--gold', text: 'Buy', onclick: function () { open(t); } })])
        ])
      ]));
    });
  }
  function open(t) {
    chosen = t;
    document.getElementById('tpl-buy-what').textContent = t.title + ' · ' + naira(t.price);
    document.getElementById('tpl-err').textContent = '';
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
    document.getElementById('tpl-name').focus();
  }
  document.getElementById('tpl-cancel').addEventListener('click', function () { dlg.close ? dlg.close() : dlg.removeAttribute('open'); });
  document.getElementById('tpl-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var b = document.getElementById('tpl-go'), m = document.getElementById('tpl-err');
    b.disabled = true; b.textContent = 'Please wait…'; m.textContent = '';
    fetch('/api/order', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ consent: window.SirConsent ? window.SirConsent.value(dlg) : null, action: 'template_buy', id: chosen.id,
      name: document.getElementById('tpl-name').value, contact: document.getElementById('tpl-wa').value, email: document.getElementById('tpl-email').value, website: document.getElementById('tpl-hp').value }) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'Something went wrong.'); return j; }); })
      .then(function (j) { if (j.pay) location.href = j.pay; else throw new Error('Something went wrong. Please message us on WhatsApp.'); })
      .catch(function (er) { m.textContent = er.message; b.disabled = false; b.textContent = 'Continue to payment'; });
  });
  fetch('/api/order?shop=1').then(function (r) { return r.json(); }).then(function (j) { all = j.templates || []; drawCats(); draw(); })
    .catch(function () { if (grid.querySelector('.tpl-static')) return; grid.textContent = ''; var e = el('p', { class: 'lead', text: 'Could not load. ' }); var a = el('a', { href: 'https://wa.me/2349011653172', text: 'WhatsApp us' }); e.appendChild(a); e.appendChild(document.createTextNode('.')); grid.appendChild(e); });
})();
