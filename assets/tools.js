/* Free tools (/tools): the CV maker and the QR poster maker. Everything is drawn here for free with PREVIEW marks.
   "Get the clean file" makes an order at the price set in admin; the clean CV (PDF + Word) is made on the server
   after payment, and the clean poster is kept private on the server until payment. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  if (!$('cv-pv')) return;
  var prices = { cv: 1500, qr: 1000, on: true };
  function naira(n) { return '₦' + Number(n || 0).toLocaleString('en-NG'); }
  function v(id) { return $(id).value.trim(); }
  function debounce(fn, ms) { var t; return function () { clearTimeout(t); t = setTimeout(fn, ms); }; }
  // Diagonal PREVIEW marks across a small copy of the picture (what the customer sees for free).
  function marked(big, width) {
    var c = document.createElement('canvas'); c.width = width; c.height = Math.round(width * big.height / big.width);
    var x = c.getContext('2d'); x.drawImage(big, 0, 0, c.width, c.height);
    x.save(); x.translate(c.width / 2, c.height / 2); x.rotate(-Math.PI / 6);
    var fs = Math.round(width / 8); x.font = '900 ' + fs + 'px Inter, Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    for (var yy = -c.height; yy <= c.height; yy += fs * 2.4) for (var xx = -c.width; xx <= c.width; xx += fs * 6) {
      var off = Math.round(yy / (fs * 2.4)) % 2 ? fs * 3 : 0;
      x.fillStyle = 'rgba(255,255,255,.45)'; x.fillText('PREVIEW', xx + off, yy); x.strokeStyle = 'rgba(19,37,79,.35)'; x.lineWidth = Math.max(1, fs / 30); x.strokeText('PREVIEW', xx + off, yy);
    }
    x.restore();
    return c;
  }
  function choice(box, big, label, chosen, onpick) {
    var f = document.createElement('figure'); f.className = 'tool-card'; f.setAttribute('role', 'button'); f.tabIndex = 0;
    f.setAttribute('aria-pressed', chosen ? 'true' : 'false');
    var c = marked(big, 300); c.setAttribute('aria-hidden', 'true'); f.appendChild(c);
    var cap = document.createElement('figcaption'); cap.textContent = (chosen ? '✓ ' : '') + label; f.appendChild(cap);
    f.addEventListener('click', onpick); f.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onpick(); } });
    // No right-click "save image" of the preview.
    f.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    box.appendChild(f);
  }

  // ---------- CV ----------
  var cvLayout = 'classic';
  function cvData() {
    var jobs = window.SirCV && window.SirCV._textToJobs ? window.SirCV._textToJobs(v('cv-jobs')) : [];
    var edu = v('cv-edu').split('\n').map(function (l) { var p = l.split('|').map(function (x) { return x.trim(); }); return p[0] ? { qualification: p[0], school: p[1] || '', dates: p[2] || '' } : null; }).filter(Boolean);
    return { name: v('cv-name'), headline: v('cv-headline'), contact: { phone: v('cv-phone'), email: v('cv-email'), location: v('cv-location') }, summary: v('cv-summary'),
      experience: jobs.slice(0, 12), education: edu.slice(0, 8), skills: v('cv-skills').split(/,|;/).map(function (x) { return x.trim(); }).filter(Boolean).slice(0, 30), referees: 'Available on request' };
  }
  function cvDraw() {
    var box = $('cv-pv'), d = cvData();
    if (!window.SirCV || !window.SirCV.preview) return;
    if (!d.name && !d.summary && !d.experience.length) { box.innerHTML = '<p class="tool-hint">Your CV appears here as you type.</p>'; $('cv-buy').hidden = true; $('cv-note').textContent = ''; return; }
    var cvs = window.SirCV.preview(Object.assign({}, d, { name: d.name || 'Your Name' }), 600);
    box.textContent = '';
    ['classic', 'modern'].forEach(function (k, i) { choice(box, cvs[i], i ? 'Modern layout' : 'Classic layout', cvLayout === k, function () { cvLayout = k; cvDraw(); }); });
    $('cv-note').textContent = 'Free preview of page 1. Tap the layout you like. The clean file has no PREVIEW marks.';
    $('cv-buy').hidden = !prices.on || d.name.length < 2;
    $('cv-buy').textContent = 'Get the clean PDF + Word file · ' + naira(prices.cv);
  }

  // ---------- QR poster ----------
  var qrPick = 0;
  function qrLink() {
    var raw = v('qr-link');
    if (/^https:\/\/\S+$/i.test(raw)) return raw;
    var n = raw.replace(/\D/g, '');
    if (n.length < 10) return '';
    return 'https://wa.me/' + (n.charAt(0) === '0' ? '234' + n.slice(1) : n);
  }
  function qrData() {
    var link = qrLink(), raw = v('qr-link'), wa = /wa\.me/.test(link);
    return { link: link, business: v('qr-business') || 'Your business', headline: v('qr-headline') || (wa ? 'Scan to chat with us on WhatsApp' : 'Scan me'), sub: v('qr-sub'),
      footer: wa ? 'WhatsApp: ' + (raw.replace(/\D/g, '').charAt(0) === '0' ? raw.replace(/\D/g, '') : '0' + link.split('wa.me/')[1].slice(3)) : link.replace(/^https:\/\//, ''), main: $('qr-main').value, accent: $('qr-accent').value };
  }
  function qrDraw() {
    var box = $('qr-pv'), d = qrData();
    if (!window.SirQR || !window.qrcode) return;
    if (!d.link) { box.innerHTML = '<p class="tool-hint">Type your number to see your poster.</p>'; $('qr-buy').hidden = true; $('qr-note').textContent = ''; return; }
    window.SirQR.fonts().then(function () {
      var cvs = window.SirQR.render(d, $('qr-size').value);
      box.textContent = '';
      cvs.forEach(function (big, i) { choice(box, big, 'Design ' + (i + 1) + ': ' + big.title, qrPick === i, function () { qrPick = i; qrDraw(); }); });
      $('qr-note').textContent = 'Free preview. Tap the design you like. The clean file has no PREVIEW marks, at full print size.';
      $('qr-buy').hidden = !prices.on;
      $('qr-buy').textContent = 'Get the clean picture + print PDF · ' + naira(prices.qr);
    });
  }

  // ---------- Buying ----------
  var dlg = $('tool-buy'), pending = null;
  function openBuy(what, body) {
    pending = body;
    $('tool-buy-what').textContent = what;
    $('tool-err').textContent = '';
    if (!$('tool-name').value) $('tool-name').value = v('cv-name');
    if (!$('tool-email').value) $('tool-email').value = v('cv-email');
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
  }
  $('tool-cancel').addEventListener('click', function () { dlg.close ? dlg.close() : dlg.removeAttribute('open'); });
  $('cv-buy').addEventListener('click', function () { openBuy('Your CV (' + (cvLayout === 'modern' ? 'Modern' : 'Classic') + ' layout): PDF + Word · ' + naira(prices.cv), { tool: 'cv', cv: cvData(), layout: cvLayout }); });
  $('qr-buy').addEventListener('click', function () {
    var d = qrData(), size = $('qr-size').value;
    var big = window.SirQR.render(d, size)[qrPick];
    openBuy('Your QR poster (' + big.title + '): picture + print PDF · ' + naira(prices.qr), { tool: 'qr', poster: { size: size, design: big.title, png: big.toDataURL('image/png'), business: d.business, link: d.link } });
  });
  $('tool-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var b = $('tool-go'), m = $('tool-err');
    b.disabled = true; b.textContent = 'Please wait…'; m.textContent = '';
    fetch('/api/order', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({ consent: window.SirConsent ? window.SirConsent.value(dlg) : null, action: 'tool_buy', name: v('tool-name'), contact: v('tool-wa'), email: v('tool-email') }, pending)) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'Something went wrong.'); return j; }); })
      .then(function (j) { if (j.pay) location.href = j.pay; else throw new Error('Something went wrong. Please message us on WhatsApp.'); })
      .catch(function (er) { m.textContent = er.message; b.disabled = false; b.textContent = 'Continue to payment'; });
  });

  ['cv-name', 'cv-headline', 'cv-phone', 'cv-email', 'cv-location', 'cv-summary', 'cv-jobs', 'cv-edu', 'cv-skills'].forEach(function (id) { $(id).addEventListener('input', debounce(cvDraw, 350)); });
  ['qr-link', 'qr-business', 'qr-headline', 'qr-sub', 'qr-main', 'qr-accent', 'qr-size'].forEach(function (id) { $(id).addEventListener('input', debounce(qrDraw, 350)); $(id).addEventListener('change', qrDraw); });
  fetch('/api/order?tools=1').then(function (r) { return r.json(); }).then(function (j) { prices = j; cvDraw(); qrDraw(); }).catch(function () {});
})();
