// Order form for quick services (/design and /services): hides services switched off in admin, changes the
// question for the chosen service, uploads files, sends the order to /api/order, then goes to the payment page
// (with an email) or shows the reference and a WhatsApp link.
(function () {
  'use strict';
  var form = document.getElementById('ds-form');
  if (!form) return;
  var $ = function (id) { return document.getElementById(id); };
  var msg = $('ds-msg'), btn = $('ds-submit'), list = $('ds-files-list'), input = $('ds-files');
  var session = 'design-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  var files = []; // [{ url, name }]
  var uploading = 0;
  var MAX = 6; // 20 for a Mini website (set when the service changes; the server checks the same)

  // "Order …" buttons on the price cards pick that design in the form.
  document.querySelectorAll('[data-design]').forEach(function (a) {
    a.addEventListener('click', function () { $('ds-service').value = a.getAttribute('data-design'); });
  });
  try { var sv = JSON.parse(localStorage.getItem('sirraddo-lead') || '{}'); ['name', 'business', 'contact', 'email'].forEach(function (k) { if (sv[k] && !$('ds-' + k).value) $('ds-' + k).value = sv[k]; }); } catch (_) { /* ignore */ }
  // The number of sample designs, as the samples page shows it now (it changes as photos are added).
  if (document.querySelector('.dsx-count')) fetch('/design-samples?count=1').then(function (r) { return r.json(); }).then(function (j) { if (j && j.count) document.querySelectorAll('.dsx-count').forEach(function (x) { x.textContent = j.count; }); }).catch(function () {});
  var sel = $('ds-service');
  var pre = new URLSearchParams(location.search).get('d');
  if (pre) Array.prototype.forEach.call(sel.options, function (o) { if (o.value === pre || o.getAttribute('data-svc') === pre) sel.value = o.value; });
  // "Order this look" from /design-samples: the look, layout, size and animation come already chosen.
  var fromSample = window.SirSamplesLib ? window.SirSamplesLib.parseOrder(location.search) : {};
  if (fromSample.sizeLabel && $('ds-size')) Array.prototype.forEach.call($('ds-size').options, function (o) { if (o.textContent === fromSample.sizeLabel) $('ds-size').value = o.value || o.textContent; });

  // The question and file hint follow the chosen service.
  var wordsLabel = $('ds-words-label'), filesLabel = $('ds-files-label');
  if (filesLabel) filesLabel.setAttribute('data-base', filesLabel.textContent.replace(/,\s*up to \d+(?=\))/, '').replace(/\s*\(up to \d+\)/, '').trim());

  // 🌐 Mini website: "Your web address". Two clear choices; only the boxes for the chosen one show.
  var nf = function (n) { return '₦' + Number(n).toLocaleString('en-NG'); };
  var DOMAIN = { '.com.ng': 15000, '.com': 25000 }; // first year incl. business email; the server checks the same prices
  var addr = (function () {
    var filesField = $('ds-files') && $('ds-files').closest('.field');
    if (!filesField) return null;
    var box = document.createElement('fieldset'); box.className = 'ds-addr'; box.id = 'ds-addr'; box.hidden = true;
    box.innerHTML =
      '<legend>Your web address</legend>' +
      '<p class="ds-addr-help">Where people will find your page. Pick one:</p>' +
      '<div class="ds-addr-choices" role="radiogroup">' +
        '<label class="ds-addr-card"><input type="radio" name="ds-addr-type" value="free"><span class="ds-addr-top"><b>Free SIRRADDO address</b><span class="ds-addr-tag">Included</span></span><span class="ds-addr-eg">yourname<b>.sirraddo.com.ng</b> · ready straight away</span></label>' +
        '<label class="ds-addr-card"><input type="radio" name="ds-addr-type" value="own"><span class="ds-addr-top"><b>My own domain</b><span class="ds-addr-tag ds-addr-tag--paid">from ' + nf(DOMAIN['.com.ng']) + ' a year</span></span><span class="ds-addr-eg">yourbusiness<b>.com.ng</b> or <b>.com</b>, with business email (info@…)</span></label>' +
      '</div>' +
      '<div class="ds-addr-panel" data-for="free" hidden>' +
        '<label for="ds-sub">The name for your address</label>' +
        '<div class="ds-addr-input"><input id="ds-sub" maxlength="40" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="e.g. kassytreats"><span>.sirraddo.com.ng</span></div>' +
        '<p class="ds-addr-small">Letters and numbers only (no spaces). <b>.sirraddo.com.ng</b> stays the same.</p>' +
        '<p class="ds-addr-preview" id="ds-sub-preview"></p>' +
        '<p class="ds-addr-avail" id="ds-sub-avail" aria-live="polite"></p>' +
      '</div>' +
      '<div class="ds-addr-panel" data-for="own" hidden>' +
        '<p class="ds-addr-label">Choose the ending</p>' +
        '<div class="ds-addr-tlds" role="radiogroup">' +
          '<label class="ds-addr-tld"><input type="radio" name="ds-tld" value=".com.ng" checked><b>.com.ng</b><span>' + nf(DOMAIN['.com.ng']) + ' a year</span></label>' +
          '<label class="ds-addr-tld"><input type="radio" name="ds-tld" value=".com"><b>.com</b><span>' + nf(DOMAIN['.com']) + ' a year</span></label>' +
        '</div>' +
        '<label for="ds-dom1">1st choice</label><div class="ds-addr-input"><input id="ds-dom1" maxlength="40" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="e.g. kassytreats"><span class="ds-tld-show">.com.ng</span></div>' +
        '<label for="ds-dom2">2nd choice <small>(in case the 1st is taken)</small></label><div class="ds-addr-input"><input id="ds-dom2" maxlength="40" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="e.g. kassycakes"><span class="ds-tld-show">.com.ng</span></div>' +
        '<label for="ds-mailnames">Business email names <small>(optional)</small></label><input id="ds-mailnames" maxlength="80" placeholder="e.g. info, sales">' +
        '<label for="ds-forward">Send business emails to <small>(your Gmail, optional)</small></label><input id="ds-forward" type="email" maxlength="120" autocomplete="email" placeholder="e.g. yourname@gmail.com">' +
        '<p class="ds-addr-note" id="ds-own-note"></p>' +
      '</div>';
    filesField.parentNode.insertBefore(box, filesField);
    var slug = function (v) { return String(v || '').toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\.sirraddo\.com\.ng$/, '').replace(/(\.com\.ng|\.com|\.ng)$/, '').replace(/[^a-z0-9-]+/g, '').replace(/^-+|-+$/g, '').slice(0, 40); };
    var type = function () { var c = box.querySelector('input[name=ds-addr-type]:checked'); return c ? c.value : ''; };
    var tld = function () { var c = box.querySelector('input[name=ds-tld]:checked'); return c ? c.value : '.com.ng'; };
    function draw() {
      var t = type();
      box.querySelectorAll('.ds-addr-card').forEach(function (c) { c.classList.toggle('is-on', c.querySelector('input').checked); });
      box.querySelectorAll('.ds-addr-tld').forEach(function (c) { c.classList.toggle('is-on', c.querySelector('input').checked); });
      box.querySelectorAll('.ds-addr-panel').forEach(function (p) { p.hidden = p.getAttribute('data-for') !== t; });
      box.querySelectorAll('.ds-tld-show').forEach(function (x) { x.textContent = tld(); });
      var sub = slug($('ds-sub').value);
      $('ds-sub-preview').innerHTML = sub ? '🌐 <span class="ds-addr-mine">' + sub + '</span><span class="ds-addr-fixed">.sirraddo.com.ng</span>' : '<span class="ds-addr-fixed">Type your name above: only that part changes.</span>';
      if (t === 'free') askFree(sub);
      $('ds-own-note').textContent = 'Adds ' + nf(DOMAIN[tld()]) + ' to your total (first year, business email included), then ' + nf(DOMAIN[tld()]) + ' a year. We check your name is free before buying it in your name.';
      drawTotal();
    }
    // Is the free name still free? Checked as they type (after a short pause); taken names offer 2 that are free.
    var avail = {}, timer = null;
    function showAvail(sub) {
      var el = $('ds-sub-avail'), a = avail[sub];
      el.className = 'ds-addr-avail'; el.textContent = '';
      if (!sub) return;
      if (sub.length < 3) { el.classList.add('is-bad'); el.textContent = 'Please use at least 3 letters or numbers.'; return; }
      if (!a) { el.textContent = 'Checking…'; return; }
      if (a.ok) { el.classList.add('is-ok'); el.textContent = '✓ Available'; return; }
      el.classList.add('is-bad'); el.appendChild(document.createTextNode('✗ ' + a.error + ' '));
      if ((a.suggestions || []).length) {
        el.appendChild(document.createTextNode('Try: '));
        a.suggestions.forEach(function (x) {
          var b = document.createElement('button'); b.type = 'button'; b.className = 'ds-addr-try'; b.textContent = x;
          b.addEventListener('click', function () { $('ds-sub').value = x; $('ds-sub').dataset.touched = '1'; draw(); });
          el.appendChild(b);
        });
      }
    }
    function askFree(sub) {
      showAvail(sub);
      if (!sub || sub.length < 3 || avail[sub]) return;
      clearTimeout(timer);
      timer = setTimeout(function () {
        fetch('/api/order', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'address_check', sub: sub }) })
          .then(function (r) { return r.json(); })
          .then(function (j) { if (j && j.sub === sub) { avail[sub] = j; if (slug($('ds-sub').value) === sub) showAvail(sub); } })
          .catch(function () { /* offline: the order itself checks again */ });
      }, 450);
    }
    box.addEventListener('change', draw); box.addEventListener('input', draw);
    // Prefill the free name from the business name they typed.
    var biz = $('ds-business');
    if (biz) biz.addEventListener('input', function () { if (!$('ds-sub').dataset.touched) { $('ds-sub').value = slug(biz.value); draw(); } });
    $('ds-sub').addEventListener('input', function () { $('ds-sub').dataset.touched = '1'; });
    return {
      box: box, draw: draw,
      on: function () { return !box.hidden; },
      price: function () { return !box.hidden && type() === 'own' ? DOMAIN[tld()] : 0; },
      value: function () {
        if (box.hidden) return undefined;
        var t = type();
        if (t === 'free') return { type: 'free', sub: $('ds-sub').value };
        if (t === 'own') return { type: 'own', tld: tld(), names: [$('ds-dom1').value, $('ds-dom2').value], emails: $('ds-mailnames').value, forward: $('ds-forward').value };
        return {};
      },
      check: function () {
        if (box.hidden) return '';
        var t = type();
        if (!t) return 'Please choose your web address: a free SIRRADDO address or your own domain.';
        if (t === 'free') {
          var sub = slug($('ds-sub').value);
          if (!sub) { $('ds-sub').focus(); return 'Please type the name for your free address.'; }
          if (sub.length < 3) { $('ds-sub').focus(); return 'Please use at least 3 letters or numbers for your free address.'; }
          if (avail[sub] && !avail[sub].ok) { $('ds-sub').focus(); return avail[sub].error + ' Please pick another name.'; }
        }
        if (t === 'own' && slug($('ds-dom1').value).length < 2) { $('ds-dom1').focus(); return 'Please type the domain name you want (1st choice).'; }
        return '';
      },
    };
  })();
  var firstAsk = wordsLabel ? wordsLabel.textContent : '', firstPh = $('ds-words').placeholder;
  function fit() {
    var o = sel.options[sel.selectedIndex];
    var ask = o && o.getAttribute('data-ask'), ph = o && o.getAttribute('data-ph'), fl = o && o.getAttribute('data-files');
    if (wordsLabel) wordsLabel.textContent = ask || firstAsk;
    $('ds-words').placeholder = ph || firstPh;
    // Separate boxes for business name, what they sell, phone, address… shown only where that design needs them.
    var key = (o && o.getAttribute('data-svc')) || '';
    document.querySelectorAll('#ds-info [data-for], .ds-slogan-row[data-for], .ds-sugg-btn[data-for]').forEach(function (f) { f.hidden = !!key && f.getAttribute('data-for').split(',').indexOf(key) === -1; });
    // Services form: the ✨ row shows only the ideas that suit the chosen service (none chosen → hidden).
    document.querySelectorAll('.ds-sugg-row').forEach(function (r) { r.hidden = !key || !r.querySelector('.ds-sugg-btn:not([hidden])'); var o = r.nextElementSibling; if (o && r.hidden) o.innerHTML = ''; });
    $('ds-words').required = !(o && o.getAttribute('data-optional'));
    // "Where will you use it?": not asked where the size is fixed; a sensible default and a plain explanation otherwise.
    var sz = $('ds-size'), szField = sz && sz.closest('.field');
    if (sz) {
      var fixed = { card: 'Business card', logo: '', brand: '' };
      if (key in fixed) { szField.hidden = true; if (fixed[key]) sz.value = fixed[key]; }
      else { szField.hidden = false; if (key === 'social' && /Not sure|Business card/.test(sz.value)) sz.value = 'WhatsApp / Instagram post (square)'; if (sz.value === 'Business card') sz.value = 'Not sure: please advise'; }
      sz.dispatchEvent(new Event('change'));
    }
    MAX = key === 'minisite' ? 20 : 6;
    if (addr) { addr.box.hidden = key !== 'minisite'; addr.draw(); }
    if (files.length > MAX) { files = files.slice(0, MAX); showFiles(); }
    if (filesLabel) { var base = (fl || filesLabel.getAttribute('data-base') || filesLabel.textContent).replace(/,\s*up to \d+(?=\))/, '').replace(/\s*\(up to \d+\)/, '').trim(); filesLabel.textContent = /\)$/.test(base) ? base.replace(/\)$/, ', up to ' + MAX + ')') : base + ' (up to ' + MAX + ')'; }
    drawExtras();
  }

  // Paid extras (same-day delivery, animated status) for the chosen service, and the running total.
  // Add-ons at checkout: label, price, note. The live list (and prices) comes from admin below; the server works out the real total.
  var EXTRAS = {
    express: ['Same-day delivery', 2000, 'Order and pay by 12 noon, get your options the same day'],
    animated: ['Animated WhatsApp status version', 3000, 'A 10–15 second moving version for your status'],
  };
  function applyCatalog(c) {
    if (!c || !c.prices) return;
    EXTRAS = {}; (c.addons || []).forEach(function (a) { EXTRAS[a.id] = [a.label, a.price, a.note || '']; });
    Array.prototype.slice.call(sel.options).forEach(function (o) {
      var k = o.getAttribute('data-svc'); if (!k || !(k in c.prices)) return;
      var p = c.prices[k];
      o.setAttribute('data-price', String(p));
      o.setAttribute('data-extras', (c.addons || []).filter(function (a) { return (a.services || []).indexOf(k) !== -1; }).map(function (a) { return a.id; }).join(','));
      if (p) o.textContent = o.textContent.replace(/₦[\d,]+/, naira(p));
    });
    document.querySelectorAll('article[data-svc]').forEach(function (card) {
      var k = card.getAttribute('data-svc'), pe = card.querySelector('.price');
      if (pe && k in c.prices && c.prices[k] && /₦/.test(pe.textContent)) pe.textContent = pe.textContent.replace(/₦[\d,]+/, naira(c.prices[k]));
    });
    drawExtras();
  }
  var naira = function (n) { return '₦' + Number(n).toLocaleString('en-NG'); };
  var extrasBox = $('ds-extras'), totalLine = $('ds-total');
  // Discount code: checked and worked out by the server.
  var codeIn = null, codeMsg = null, codeOk = null;
  if (totalLine) {
    codeIn = document.createElement('input'); codeIn.id = 'ds-code'; codeIn.maxLength = 20; codeIn.placeholder = 'Discount code (optional)'; codeIn.autocapitalize = 'characters'; codeIn.setAttribute('aria-label', 'Discount code');
    var codeBtn = document.createElement('button'); codeBtn.type = 'button'; codeBtn.className = 'btn btn--navy'; codeBtn.textContent = 'Apply';
    codeMsg = document.createElement('small'); codeMsg.className = 'ds-code-msg'; codeMsg.setAttribute('role', 'status');
    var codeRow = document.createElement('div'); codeRow.className = 'ds-code'; codeRow.appendChild(codeIn); codeRow.appendChild(codeBtn);
    totalLine.parentNode.insertBefore(codeRow, totalLine); totalLine.parentNode.insertBefore(codeMsg, totalLine.nextSibling);
    codeIn.addEventListener('input', function () { codeOk = null; codeMsg.textContent = ''; drawTotal(); });
    codeBtn.addEventListener('click', function () {
      var c = codeIn.value.trim(); if (!c) return;
      codeMsg.textContent = 'Checking…';
      fetch('/api/order', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'code_check', code: c, service: sel.value, extras: chosenExtras(), address: addr ? addr.value() : undefined, code: codeIn ? codeIn.value.trim() : '', contact: ($('ds-contact') || {}).value || '' }) })
        .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'That code isn\u2019t valid.'); return j; }); })
        .then(function (j) { codeOk = j; codeMsg.textContent = '✓ ' + j.code + ': ' + j.label + ' (−' + naira(j.discount) + ')'; drawTotal(); })
        .catch(function (e) { codeOk = null; codeMsg.textContent = e.message; drawTotal(); });
    });
  }
  function chosenExtras() {
    return extrasBox ? Array.prototype.map.call(extrasBox.querySelectorAll('input:checked'), function (i) { return i.value; }) : [];
  }
  function drawTotal() {
    var o = sel.options[sel.selectedIndex];
    var price = o ? Number(o.getAttribute('data-price') || 0) : 0;
    if (!totalLine) return;
    if (!price) { totalLine.textContent = ''; return; }
    var total = price + chosenExtras().reduce(function (n, k) { return n + EXTRAS[k][1]; }, 0) + (typeof addr !== 'undefined' && addr ? addr.price() : 0);
    if (codeOk && codeOk.subtotal === total) totalLine.innerHTML = 'Total: <s>' + naira(total) + '</s> <b>' + naira(codeOk.total) + '</b>';
    else { if (codeOk) { codeOk = null; if (codeMsg) codeMsg.textContent = 'Tap Apply again for the new total.'; } totalLine.innerHTML = 'Total: <b>' + naira(total) + '</b>'; }
  }
  function drawExtras() {
    if (!extrasBox) return;
    var o = sel.options[sel.selectedIndex];
    var keep = chosenExtras();
    var list = ((o && o.getAttribute('data-extras')) || '').split(',').filter(function (k) { return EXTRAS[k]; });
    Array.prototype.slice.call(extrasBox.querySelectorAll('label')).forEach(function (l) { l.remove(); });
    list.forEach(function (k) {
      var l = document.createElement('label'); l.className = 'ds-check';
      var i = document.createElement('input'); i.type = 'checkbox'; i.value = k; i.checked = keep.indexOf(k) !== -1 || (k === 'animated' && fromSample.animated && !fromSample._animUsed && (fromSample._animUsed = true));
      i.addEventListener('change', function () { drawTotal(); animPicker(); });
      var t = document.createElement('span');
      t.innerHTML = '<b>' + EXTRAS[k][0] + ' (+' + naira(EXTRAS[k][1]) + ')</b><small>' + EXTRAS[k][2] + '</small>';
      l.appendChild(i); l.appendChild(t); extrasBox.appendChild(l);
    });
    extrasBox.hidden = !list.length;
    drawTotal(); animPicker();
  }

  // "Brand on file": the logo, colours and style from this customer's last order on this phone.
  var brand = null;
  try { brand = JSON.parse(localStorage.getItem('sirraddo-brand') || 'null'); } catch (_) { brand = null; }
  if (brand && $('ds-brand') && ((brand.files || []).length || brand.colours)) {
    $('ds-brand').hidden = false;
    $('ds-use-brand').addEventListener('change', function () {
      var on = this.checked;
      if ($('ds-colours') && on && !$('ds-colours').value) $('ds-colours').value = brand.colours || '';
      if ($('ds-style') && on && !$('ds-style').value) $('ds-style').value = brand.style || '';
      (brand.files || []).forEach(function (f) {
        var has = files.some(function (x) { return x.url === f.url; });
        if (on && !has && files.length < MAX) files.push(f);
        if (!on && has) files = files.filter(function (x) { return x.url !== f.url; });
      });
      showFiles();
    });
  }
  sel.addEventListener('change', fit);
  document.querySelectorAll('[data-design]').forEach(function (a) { a.addEventListener('click', function () { setTimeout(fit, 0); }); });
  fit();

  // Hide services switched off in admin (Packages → Side services).
  fetch('/api/order').then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
    if (!j || !Array.isArray(j.visible)) return;
    showPortfolio(j.gallery || []); showReviews(j.reviews || [], j.google || {});
    applyCatalog(j.catalog);
    var on = {}; j.visible.forEach(function (k) { on[k] = 1; });
    var shown = 0;
    document.querySelectorAll('article[data-svc]').forEach(function (c) { var v = !!on[c.getAttribute('data-svc')]; c.hidden = !v; if (v) shown++; });
    document.querySelectorAll('[data-svc-block]').forEach(function (b) { b.hidden = !on[b.getAttribute('data-svc-block')]; });
    document.querySelectorAll('[data-svc-any]').forEach(function (b) { b.hidden = !b.getAttribute('data-svc-any').split(',').some(function (k) { return on[k]; }); });
    Array.prototype.slice.call(sel.options).forEach(function (o) {
      var k = o.getAttribute('data-svc'); if (!k) return;
      if (!on[k]) { if (sel.value === o.value) sel.value = ''; o.remove(); }
    });
    fit();
    if (!shown) {
      if ($('ds-none')) $('ds-none').hidden = false;
      var order = $('order'); if (order) order.hidden = true;
      document.querySelectorAll('a[href="#order"]').forEach(function (a) { a.hidden = true; });
    }
  }).catch(function () { /* keep everything showing */ });

  function say(text, bad) { msg.textContent = text; msg.style.color = bad ? '#B42318' : ''; }
  function showFiles() {
    list.textContent = files.length ? '📎 ' + files.map(function (f) { return f.name; }).join(', ') + (uploading ? ' · uploading…' : '') : (uploading ? 'Uploading…' : '');
  }

  // Big photos are shrunk before upload (logos in PNG keep their see-through background).
  function shrink(file) {
    return new Promise(function (resolve) {
      if (!/^image\/(jpeg|webp)$/.test(file.type) && !(file.type === 'image/png' && file.size > 3.5e6)) return resolve(file);
      if (file.size < 1.2e6) return resolve(file);
      var img = new Image(), url = URL.createObjectURL(file);
      img.onload = function () {
        var s = Math.min(1, 2400 / Math.max(img.width, img.height)), c = document.createElement('canvas');
        c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        c.toBlob(function (b) { resolve(b || file); }, 'image/jpeg', 0.88);
      };
      img.onerror = function () { URL.revokeObjectURL(url); resolve(file); };
      img.src = url;
    });
  }

  // Uploads picked files into `into` (their own photos, or samples of a design they like).
  function upload(picked, into, max, draw) {
    if (into.length + picked.length > max) { say('You can add up to ' + max + ' here. Send more on WhatsApp after ordering.', true); picked = picked.slice(0, max - into.length); }
    picked.forEach(function (file) {
      uploading++; draw();
      shrink(file).then(function (blob) {
        var type = blob.type || file.type;
        var name = file.name.replace(/[^\w.\- ]+/g, '_').slice(0, 60);
        if (type === 'image/jpeg' && !/\.jpe?g$/i.test(name)) name = name.replace(/\.\w+$/, '') + '.jpg';
        return fetch('/api/chat-upload?s=' + encodeURIComponent(session) + '&name=' + encodeURIComponent(name) + '&type=' + encodeURIComponent(type), { method: 'POST', body: blob })
          .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'Upload failed'); return j; }); });
      }).then(function (j) { into.push({ url: j.url, name: j.name }); say(''); if (window.sirraddoPreview) window.sirraddoPreview(); })
        .catch(function (e) { say(e.message || 'Upload failed. You can send it on WhatsApp instead.', true); })
        .then(function () { uploading--; draw(); });
    });
  }
  input.addEventListener('change', function () {
    var picked = Array.prototype.slice.call(input.files || []); input.value = '';
    upload(picked, files, MAX, showFiles);
  });

  // A design they like (screenshot, photo of a flyer): we copy the look, not the content.
  var samples = [], sInput = $('ds-samples'), sList = $('ds-samples-list');
  function showSamples() {
    if (!sList) return;
    sList.textContent = samples.length ? '🖼️ ' + samples.map(function (f) { return f.name; }).join(', ') + (uploading ? ' · uploading…' : '') : '';
  }
  if (sInput) sInput.addEventListener('change', function () {
    var picked = Array.prototype.slice.call(sInput.files || []); sInput.value = '';
    upload(picked, samples, 2, showSamples);
  });

  // ---------- Portfolio (before → after, by category) and reviews, from admin ----------
  function mk(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function showPortfolio(list) {
    var sec = $('portfolio'), grid = $('pf-grid'), cats = $('pf-cats'); if (!sec || !list.length) return;
    var names = ['All'].concat(list.map(function (g) { return g.cat; }).filter(function (c, i, a) { return a.indexOf(c) === i; }));
    function draw(cat) {
      grid.innerHTML = ''; cats.innerHTML = '';
      names.forEach(function (n) { var b = mk('button', 'pf-cat' + (n === cat ? ' is-on' : ''), n); b.type = 'button'; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', n === cat); b.onclick = function () { draw(n); }; cats.appendChild(b); });
      list.filter(function (g) { return cat === 'All' || g.cat === cat; }).forEach(function (g) {
        var fig = mk('figure', 'pf-item'), box = mk('div', 'pf-ba');
        var after = mk('img'); after.src = g.after; after.alt = (g.title || g.cat) + ': finished design'; after.loading = 'lazy'; box.appendChild(after);
        if (g.before) {
          var before = mk('img', 'pf-before'), line = mk('span', 'pf-line'); before.src = g.before; before.alt = 'Before: the photo the customer sent'; before.loading = 'lazy';
          box.appendChild(before); box.appendChild(line);
          box.appendChild(mk('span', 'pf-tag pf-tag--b', 'Before')); box.appendChild(mk('span', 'pf-tag pf-tag--a', 'After'));
          var r = mk('input', 'pf-range'); r.type = 'range'; r.min = 0; r.max = 100; r.value = 50; r.setAttribute('aria-label', 'Compare before and after');
          var set = function () { before.style.clipPath = 'inset(0 ' + (100 - r.value) + '% 0 0)'; line.style.left = r.value + '%'; }; r.oninput = set; set(); box.appendChild(r);
        }
        // Show each design where it will be used: tall ones on a phone, square/post ones as an Instagram post, A4/print ones as paper.
        after.addEventListener('load', function () {
          var r = after.naturalHeight / after.naturalWidth;
          if (r > 1.6) fig.classList.add('pf-item--phone');
          else if (r >= 1.38 || r < 0.75) fig.classList.add('pf-item--print');
          else if (!g.before) { fig.classList.add('pf-item--ig'); var hd = mk('div', 'pf-ighead'); hd.appendChild(mk('i')); hd.appendChild(mk('b', '', String(g.title || 'yourbusiness').toLowerCase().replace(/[^a-z0-9]+/g, ''))); box.parentNode.insertBefore(hd, box); box.parentNode.insertBefore(mk('div', 'pf-igbar', '\u2661  \uD83D\uDCAC  \u27A4'), box.nextSibling); }
        });
        fig.appendChild(box); fig.appendChild(mk('figcaption', '', (g.title ? g.title + ' · ' : '') + g.cat));
        var ord = mk('a', 'pf-order', 'Order a design like this');
        ord.href = 'https://wa.me/2349011653172?text=' + encodeURIComponent('Hello SIRRADDO, I\'d like a design like "' + (g.title || g.cat) + '" for my business.'); ord.target = '_blank'; ord.rel = 'noopener';
        fig.appendChild(ord); grid.appendChild(fig);
      });
    }
    draw('All'); sec.hidden = false;
  }
  function showReviews(list, google) {
    var sec = $('reviews'), grid = $('rv-grid'); if (!sec || !(list.length || google.review || google.maps)) return;
    var links = mk('p', 'rv-google');
    if (google.review) { var a1 = mk('a', 'btn btn--gold', '⭐ See our Google reviews'); a1.href = google.review; a1.target = '_blank'; a1.rel = 'noopener'; links.appendChild(a1); }
    if (google.maps) { var a2 = mk('a', 'btn btn--navy', '📍 Find us on Google Maps'); a2.href = google.maps; a2.target = '_blank'; a2.rel = 'noopener'; links.appendChild(a2); }
    if (links.children.length) grid.parentNode.appendChild(links);
    list.forEach(function (r) {
      var c = mk('figure', 'rv-card');
      if (r.photo) { var im = mk('img'); im.src = r.photo; im.alt = 'Photo from ' + r.name; im.loading = 'lazy'; c.appendChild(im); }
      c.appendChild(mk('div', 'rv-stars', '★★★★★'.slice(0, r.stars) + '☆☆☆☆☆'.slice(0, 5 - r.stars)));
      if (r.text) c.appendChild(mk('blockquote', '', '“' + r.text + '”'));
      if (r.liked && r.liked.length) { var ul = mk('ul', 'rv-tags', ''); ul.setAttribute('aria-label', 'What they liked'); r.liked.forEach(function (t) { ul.appendChild(mk('li', '', t)); }); c.appendChild(ul); }
      c.appendChild(mk('figcaption', '', r.name + (r.business ? ', ' + r.business : '') + ' · ' + r.service));
      grid.appendChild(c);
    });
    sec.hidden = false;
  }

  // ---------- "Order in 2 minutes" button that follows on phones until the order form is on screen ----------
  (function () {
    var orderSec = $('order'); if (!orderSec || !('IntersectionObserver' in window)) return;
    var b = mk('a', 'ds-sticky', /\/services/.test(location.pathname) ? '🛒 Order now · 2 minutes' : '🎨 Order your design · 2 minutes'); b.href = '#order-title'; document.body.appendChild(b);
    var heroSeen = true, orderSeen = false, footSeen = false;
    var typing = false;
    var upd = function () { b.classList.toggle('is-on', !heroSeen && !orderSeen && !footSeen && !typing); };
    document.addEventListener('focusin', function (e) { typing = !!(e.target.closest && e.target.closest('form')); upd(); });
    document.addEventListener('focusout', function () { typing = false; setTimeout(upd, 50); });
    new IntersectionObserver(function (e) { orderSeen = e[0].isIntersecting; upd(); }).observe(orderSec);
    var foot = document.querySelector('.site-footer'); if (foot) new IntersectionObserver(function (e) { footSeen = e[0].isIntersecting; upd(); }).observe(foot);
    var hero = document.querySelector('.hero'); if (hero) new IntersectionObserver(function (e) { heroSeen = e[0].isIntersecting; upd(); }).observe(hero); else heroSeen = false;
  })();

  // ---------- Referral link (?ref=SGL-0017) and "Order again" (?again=token) ----------
  var qs = new URLSearchParams(location.search), refCode = (qs.get('ref') || '').toUpperCase();
  if (/^SGL-\d{1,7}$/.test(refCode)) {
    try { sessionStorage.setItem('sirraddo-ref', refCode); } catch (e) {}
  } else { try { refCode = sessionStorage.getItem('sirraddo-ref') || ''; } catch (e) { refCode = ''; } }
  if (refCode && totalLine) { var rb = mk('p', 'ds-ref', '🎁 A friend referred you: ₦1,000 off this order (taken off when we confirm).'); totalLine.parentNode.insertBefore(rb, totalLine); }
  if (qs.get('again')) fetch('/api/order?again=' + encodeURIComponent(qs.get('again'))).then(function (r) { return r.json(); }).then(function (j) {
    if (!j || !j.service) return;
    Array.prototype.forEach.call(sel.options, function (o) { if (o.value === j.service) sel.value = j.service; });
    if (j.business) $('ds-business').value = j.business;
    if (j.colours && $('ds-colours')) $('ds-colours').value = j.colours;
    if (j.style && $('ds-style')) $('ds-style').value = j.style;
    Object.keys(j.info || {}).forEach(function (k) { var x = $('ds-' + k); if (x && j.info[k]) x.value = j.info[k]; });
    if (j.info && j.info.socials && window.sirSocialsFill) window.sirSocialsFill(j.info.socials);
    sel.dispatchEvent(new Event('change')); fit(); say('Your details from last time are filled in. Change anything, then add the new words.');
  }).catch(function () {});

  var SIZE_TIPS = {
    'WhatsApp / Instagram post (square)': 'Square, 1080 × 1080: for posts on WhatsApp, Instagram and Facebook.',
    'WhatsApp / Instagram status (tall)': 'Tall, 1080 × 1920: fills the phone screen on WhatsApp status and Instagram stories.',
    'Facebook post': '1200 × 1500: fits Facebook and Instagram feeds without being cut.',
    'A4 print': 'For printing on A4 paper (300 dpi, print-ready PDF any printer can use).',
    'A5 print (handbill)': 'Half of A4: cheaper to print in bulk for sharing by hand.',
    'Banner / roll-up': 'Tell us the size in feet in the words box (e.g. 6ft × 3ft). We send a print-ready file.',
    'Business card': '3.5 × 2 inches, front and back, print-ready.',
    'Not sure: please advise': 'No problem: you get it as a WhatsApp post AND a status, which covers most uses. Need it printed too? Just say so in the words box.',
  };
  if ($('ds-size')) $('ds-size').addEventListener('change', function () { var tip = $('ds-size-tip'); if (tip) tip.textContent = SIZE_TIPS[$('ds-size').value] || ''; });
  if ($('ds-size')) $('ds-size').dispatchEvent(new Event('change'));


  // Social handles: one box per platform, so a handle never ends up under the wrong one. They travel as
  // "IG @a, TikTok @b, FB name, X @c" (the design studio reads the platform from that).
  (function () {
    var hid = $('ds-socials'); if (!hid) return;
    var P = [['ig', 'IG'], ['tt', 'TikTok'], ['fb', 'FB'], ['x', 'X']];
    function join() { hid.value = P.map(function (p) { var v = ($('ds-soc-' + p[0]).value || '').trim(); if (!v) return ''; if (p[0] !== 'fb' && v.charAt(0) !== '@') v = '@' + v.replace(/^https?:\/\/\S*\//, ''); return p[1] + ' ' + v; }).filter(Boolean).join(', '); }
    P.forEach(function (p) { var x = $('ds-soc-' + p[0]); if (x) x.addEventListener('input', join); });
    // "Order again" fills the hidden box: spread it back over the platform boxes.
    window.sirSocialsFill = function (text) {
      String(text || '').split(/\s*[,;\n]\s*/).forEach(function (bit) {
        var m = bit.match(/^(ig|insta(?:gram)?|tiktok|tt|fb|facebook|x|twitter)\s*[:\-]?\s*(.+)$/i), k = 'ig', v = bit;
        if (m) { k = /^t(t|iktok)/i.test(m[1]) ? 'tt' : /^f/i.test(m[1]) ? 'fb' : /^(x|twitter)$/i.test(m[1]) ? 'x' : 'ig'; v = m[2]; }
        var box = $('ds-soc-' + k); if (box && v && !box.value) box.value = v.trim();
      });
      join();
    };
  })();
  // ---------- 🎬 Animated version: moving previews of THEIR design in each style; tap one ----------
  var lastPv = null, animChoice = null, animRun = 0, animStops = [], animLib = null;
  try { animChoice = JSON.parse(localStorage.getItem('sirraddo-anim') || 'null'); } catch (e) { animChoice = null; }
  if (fromSample.anim) animChoice = { all: { style: fromSample.anim, format: 'story' } };
  function animPicker() {
    animStops = animStops || [];
    var want = extrasBox && chosenExtras().indexOf('animated') >= 0 && window.SirAnim && window.SirStudio && lastPv && lastPv.kind !== 'card';
    var box = $('ds-anim');
    if (!want) { if (box) box.hidden = true; animStops.forEach(function (x) { x.stop(); }); animStops = []; return; }
    if (!box) { box = document.createElement('div'); box.id = 'ds-anim'; box.className = 'ds-anim'; extrasBox.parentNode.insertBefore(box, extrasBox.nextSibling); }
    box.hidden = false;
    if (!animLib) { fetch('/api/order?anim=1').then(function (r) { return r.json(); }).then(function (j) { animLib = j; window.SirAnim.setStyles(j.custom, j.off); animPicker(); }).catch(function () { animLib = { custom: [], off: {} }; animPicker(); }); return; }
    var A = window.SirAnim, run = ++animRun, text = [$('ds-business').value, $('ds-words').value, sel.value].join(' ');
    var cur = A.clean(Object.assign({ style: A.suggest(text) }, (animChoice && animChoice.all) || {})), sug = A.suggest(text);
    var pick = /^Look (\d+)/.exec(pickedLook || ''), li = pick ? Number(pick[1]) - 1 : 0;
    window.SirStudio.preview(Object.assign({}, lastPv, { split: true, noMark: true }), 150).then(function (cvs) {
      if (run !== animRun || !cvs || !cvs.length) return;
      var cv = cvs[Math.min(li, cvs.length - 1)], texts = cv.texts || [];
      var layers = texts.some(function (t) { return !t.fill && !t.stroke; }) ? null : { picture: cv, texts: texts, w: cv.width, h: cv.height, bg: '#13254F' };
      if (!layers) return window.SirStudio.preview(Object.assign({}, lastPv, { noMark: true }), 150).then(function (c2) { if (run === animRun) draw({ flat: c2[Math.min(li, c2.length - 1)], bg: '#13254F' }); });
      draw(layers);
    }).catch(function () {});
    function draw(layers) {
      animStops.forEach(function (x) { x.stop(); }); animStops = [];
      box.innerHTML = '';
      var h = document.createElement('b'); h.textContent = '🎬 How should your design move?'; box.appendChild(h);
      var tip = document.createElement('p'); tip.className = 'ds-small'; tip.textContent = 'These are moving previews of your design. Tap the one you like. You can change it later.'; box.appendChild(tip);
      var fmt = document.createElement('select'); fmt.setAttribute('aria-label', 'Video shape');
      Object.keys(A.FORMATS).forEach(function (k) { var o = document.createElement('option'); o.value = k; o.textContent = A.FORMATS[k].label; fmt.appendChild(o); });
      fmt.value = cur.format; fmt.onchange = function () { save({ format: fmt.value }); animPicker(); };
      box.appendChild(fmt);
      var row = document.createElement('div'); row.className = 'ds-anim-row'; box.appendChild(row);
      var F = A.FORMATS[cur.format];
      A.styles().forEach(function (S) {
        if (S.id === 'none') return;
        var b = document.createElement('button'); b.type = 'button'; b.className = 'ds-anim-s' + (S.id === cur.style ? ' is-on' : ''); b.setAttribute('aria-pressed', S.id === cur.style);
        var c = document.createElement('canvas'); c.width = 108; c.height = Math.round(108 * F.h / F.w); b.appendChild(c);
        var l = document.createElement('span'); l.textContent = S.label + (S.id === sug ? ' ⭐' : ''); b.appendChild(l);
        b.onclick = function () { save({ style: S.id }); Array.prototype.forEach.call(row.children, function (x) { x.classList.toggle('is-on', x === b); x.setAttribute('aria-pressed', x === b); }); note.textContent = '✓ ' + S.label + ' chosen.'; };
        row.appendChild(b);
        animStops.push(A.preview(c, layers, Object.assign({}, cur, { style: S.id })));
      });
      var note = document.createElement('p'); note.className = 'ds-small'; note.textContent = animChoice ? '✓ ' + A.byId(cur.style).label + ' chosen.' : '⭐ = suggested for your kind of business.'; box.appendChild(note);
    }
    function save(patch) { cur = A.clean(Object.assign({}, cur, patch)); animChoice = { all: cur }; try { localStorage.setItem('sirraddo-anim', JSON.stringify(animChoice)); } catch (e) { /* private mode */ } }
  }

  // ---------- Live preview: 3 rough drafts that update as they type ----------
  var pvBox = $('ds-preview'), pvRow = $('ds-preview-row'), pvTimer = null, pickedLook = '', pvRun = 0;
  if (fromSample.layout) pickedLook = 'Look 1: ' + fromSample.layout + (fromSample.look ? ' \u00B7 ' + fromSample.look : '');
  function previewNow() {
    var run = ++pvRun; // a slower, older draw must never show after the service changed
    // After the order is sent the form is replaced by the thank-you message: nothing left to preview.
    if (!pvBox || !window.SirStudio || !window.SirStudio.preview || !$('ds-words') || !document.body.contains(sel)) return;
    var o = sel.options[sel.selectedIndex], key = (o && o.getAttribute('data-svc')) || '';
    if (!key || key === 'custom') { pvBox.hidden = true; pickedLook = ''; return; }
    // /services: a live preview for the side services that make something to look at.
    if (key === 'maps' || key === 'domain') { pvBox.hidden = true; pickedLook = ''; return; }
    if (key === 'cv' || key === 'cvcover') return cvPreview(run);
    if (key === 'whatsapp') return qrPreview(run);
    if (key === 'minisite' || key === 'qrmenu') return sitePreview(run, key);
    if (key === 'logo' || key === 'brand') return logoPreview(run);
    pvText(false);
    if (key === 'posts') setPv('📅 Your month of posts', 'A rough first draft: each line you typed becomes its own post, in one style for the month. Tap the look you like (optional): we start from it and polish it with your photos.');
    var info = {}; ['sell', 'person', 'title', 'phone', 'bizmail', 'web', 'address', 'socials'].forEach(function (k) { var x = $('ds-' + k); if (x && !x.closest('[hidden]') && x.value.trim()) info[k] = x.value.trim(); });
    info.email = info.bizmail;
    var words = $('ds-words').value.trim();
    if (!words && !$('ds-business').value.trim() && !info.person) { pvBox.hidden = true; return; }
    var szv = $('ds-size') ? $('ds-size').value : '';
    lastPv = { size: /status/.test(szv) ? 'status' : /square/.test(szv) ? 'square' : 'post', kind: key === 'card' ? 'card' : '', service: sel.value, words: words, business: $('ds-business').value.trim(), contact: info.phone || $('ds-contact').value,
      colours: v('ds-colours'), info: info, photos: files };
    // 🎨 Our design engine's drafts first (the same new designs we make in the studio); the older quick drafts only if
    // it can't (no connection, or a sample look was picked on the samples page).
    if (ENGINE_KEYS.indexOf(key) >= 0 && !fromSample.layout) return enginePreview(run, key, words, info, szv, function () { oldPreview(run, key); });
    return oldPreview(run, key);
  }
  var ENGINE_KEYS = ['flyer', 'social', 'invite', 'launch', 'xmas', 'easter', 'independence', 'ramadan', 'sallah', 'card'], editorP = null;
  function loadEditor() {
    if (window.SirEditor) return Promise.resolve(window.SirEditor);
    if (!editorP) editorP = new Promise(function (ok, no) { var s0 = document.createElement('script'); s0.src = '/assets/editor.js'; s0.onload = function () { ok(window.SirEditor); }; s0.onerror = no; document.head.appendChild(s0); });
    return editorP;
  }
  function enginePreview(run, key, words, info, szv, fallback) {
    var size = key === 'card' ? 'card' : /status/.test(szv) ? 'story' : /square/.test(szv) ? 'square' : 'post';
    var pics = files.filter(function (f) { return !/logo/i.test(f.name) && /\.(jpe?g|png|webp)(\?|$)/i.test(f.url || f.name); }).slice(0, 6);
    var ph = info.phone || ($('ds-contact') && $('ds-contact').value) || '', digits = function (x) { return String(x).replace(/\D/g, ''); };
    if (ph && digits(words).indexOf(digits(ph).slice(-10)) >= 0) ph = ''; // already in their words
    var lines = [words, info.person, info.title, ph, info.bizmail, info.web, info.address, info.socials].filter(Boolean).join('\n');
    var body = { action: 'engine_preview', size: size, words: lines, business: $('ds-business').value.trim(), colours: v('ds-colours'), what: info.sell || '', photos: pics.length };
    var ed = null;
    Promise.all([fetch('/api/order', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(function (r) { return r.json(); }), loadEditor()]).then(function (r) {
      var j = r[0]; ed = r[1] && r[1].open({ headless: true });
      if (run !== pvRun) return;
      if (!ed || !j.candidates || !j.candidates.length) return fallback();
      var fill = function (d) { d = JSON.parse(JSON.stringify(d)); (d.objects || []).forEach(function (x) { var m = x.slot && /photo\.local\/(\d+)\.jpg$/.exec(x.slot.url || ''); if (m) x.slot.url = pics[Number(m[1])] ? pics[Number(m[1])].url : ''; }); return d; };
      return Promise.all(j.candidates.map(function (c) {
        return Promise.all([ed.prepare(fill(c.data), j.width, j.height), c.back ? ed.prepare(fill(c.back), j.width, j.height) : null]).then(function (x) { return { c: c, front: x[0].thumb, back: x[1] && x[1].thumb }; });
      })).then(function (outs) {
        if (run !== pvRun) return;
        pvRow.innerHTML = '';
        outs.forEach(function (o2, i) {
          var label = 'Look ' + (i + 1) + ': ' + o2.c.name + ' · ' + o2.c.look;
          var f = document.createElement('button'); f.type = 'button'; f.className = 'ds-pv ds-pv--eng' + (pickedLook === label ? ' is-on' : ''); f.setAttribute('aria-pressed', pickedLook === label);
          [o2.front, o2.back].forEach(function (src) { if (!src) return; var im = document.createElement('img'); im.src = src; im.alt = 'Draft ' + (i + 1); im.className = 'ds-pv-img'; f.appendChild(im); });
          var cap = document.createElement('span'); cap.className = 'ds-pv-cap'; cap.textContent = 'Look ' + (i + 1) + ': ' + o2.c.look; f.appendChild(cap);
          var pick = document.createElement('span'); pick.className = 'ds-pv-pick'; pick.textContent = pickedLook === label ? '✓ Your choice' : 'Choose this look'; f.appendChild(pick);
          f.addEventListener('click', function () { pickedLook = pickedLook === label ? '' : label; Array.prototype.forEach.call(pvRow.children, function (x) { var on = x === f && pickedLook; x.classList.toggle('is-on', !!on); x.setAttribute('aria-pressed', !!on); x.querySelector('.ds-pv-pick').textContent = on ? '✓ Your choice' : 'Choose this look'; }); pvNote(); });
          pvRow.appendChild(f);
        });
        pvNote(); pvBox.hidden = false; animPicker();
      });
    }).catch(function () { if (run === pvRun) fallback(); });
  }
  function pvNote() { var note = $('ds-pv-note'); if (note) note.textContent = pickedLook ? '👍 Got it: we\'ll start from ' + pickedLook.replace(/^Look \d+: /, '') + ' and polish it with your photos.' : 'Rough drafts from your words: tap the look you like best (optional). Your designer polishes it with your photos.'; }
  function oldPreview(run, key) {
    if (fromSample.layout && key !== 'card' && key !== 'logo') { lastPv.layout = fromSample.layout; if (fromSample.look) lastPv.looks = [fromSample.look]; }
    if (fromSample.layout && key === 'card') lastPv.layout = fromSample.layout;
    window.SirStudio.preview(lastPv, 260).then(function (cvs) {
      if (run !== pvRun) return;
      if (!cvs || !cvs.length) { pvBox.hidden = true; return; }
      pvRow.innerHTML = '';
      cvs.forEach(function (cv, i) {
        var label = 'Look ' + (i + 1) + ': ' + cv.title;
        var f = document.createElement('button'); f.type = 'button'; f.className = 'ds-pv' + (pickedLook === label ? ' is-on' : ''); f.setAttribute('aria-pressed', pickedLook === label);
        f.appendChild(cv);
        var cap = document.createElement('span'); cap.className = 'ds-pv-cap'; cap.textContent = label; f.appendChild(cap);
        var pick = document.createElement('span'); pick.className = 'ds-pv-pick'; pick.textContent = pickedLook === label ? '✓ Your choice' : 'Choose this look'; f.appendChild(pick);
        f.addEventListener('click', function () { pickedLook = pickedLook === label ? '' : label; previewNow(); });
        pvRow.appendChild(f);
      });
      var note = $('ds-pv-note'); if (note) note.textContent = pickedLook ? '👍 Got it: we\'ll start from ' + pickedLook.replace(/^Look \d+: /, '') + ' and polish it with your photos.' : 'Tap the look you like best (optional).';
      pvBox.hidden = false; animPicker();
    }).catch(function () { if (run === pvRun) pvBox.hidden = true; });
  }
  var PV_TEXT = [$('ds-pv-title') && $('ds-pv-title').textContent, $('ds-pv-tip') && $('ds-pv-tip').textContent];
  function pvText(logo) {
    if ($('ds-pv-title')) $('ds-pv-title').textContent = logo ? '🔤 Logo starting ideas from your business name' : PV_TEXT[0];
    if ($('ds-pv-tip')) $('ds-pv-tip').textContent = logo ? 'Quick ideas made from your business name. Tap any you like (optional): your designer uses them as a starting point and designs your logo properly, with your colours and an icon that suits your business.' : PV_TEXT[1];
  }
  function setPv(title, tip) { if ($('ds-pv-title')) $('ds-pv-title').textContent = title; if ($('ds-pv-tip')) $('ds-pv-tip').textContent = tip; }
  function pvCard(node, label, choose) {
    var f = document.createElement(choose ? 'button' : 'div'); if (choose) f.type = 'button'; f.className = 'ds-pv' + (pickedLook === label ? ' is-on' : '');
    f.appendChild(node);
    var cap = document.createElement('span'); cap.className = 'ds-pv-cap'; cap.textContent = label; f.appendChild(cap);
    if (choose) {
      f.setAttribute('aria-pressed', pickedLook === label);
      var pick = document.createElement('span'); pick.className = 'ds-pv-pick'; pick.textContent = pickedLook === label ? '✓ Your choice' : choose; f.appendChild(pick);
      f.addEventListener('click', function () { pickedLook = pickedLook === label ? '' : label; previewNow(); });
    }
    return f;
  }
  function v(id) { var x = $(id); return x ? x.value.trim() : ''; }
  // CV and CV + cover letter: page 1 of their CV in our 2 layouts, from what they typed (we write it properly).
  function cvPreview(run) {
    if (!window.SirCV || !window.SirCV.preview) return;
    var text = v('ds-words'), name = v('ds-name');
    if (!text && !name) { pvBox.hidden = true; return; }
    var lines = text.split(/\n+/).map(function (l) { return l.replace(/^[-•*]\s*/, '').trim(); }).filter(Boolean);
    var first = (lines[0] || '').replace(/^(job( i want)?|position|role|target)\s*[:\-]\s*/i, '');
    var headline = first && first.length <= 60 && !/\b(19|20)\d\d\b/.test(first) ? first : '';
    var rest = headline ? lines.slice(1) : lines, jobs = [], edu = [], skills = [], about = [];
    rest.forEach(function (l) {
      var sk = /^skills?\s*[:\-]\s*(.+)$/i.exec(l);
      if (sk) { skills = skills.concat(sk[1].split(/,|;/).map(function (x) { return x.trim(); }).filter(Boolean)); return; }
      var yr = l.match(/\b(19|20)\d\d\b(\s*[-–to]+\s*(\b(19|20)\d\d\b|present|now|date))?/i);
      if (/\b(b\.?\s?sc|b\.?\s?a\b|hnd|ond|nce|waec|neco|ssce|degree|university|polytechnic|college of|m\.?\s?sc|mba)\b/i.test(l)) { edu.push({ qualification: l.replace(yr ? yr[0] : '', '').replace(/[,(\s]+$/, '').trim(), school: '', dates: yr ? yr[0] : '' }); return; }
      if (yr) { jobs.push({ role: l.replace(yr[0], '').replace(/[,(\s\-–]+$/, '').replace(/\(\s*\)/, '').trim(), company: '', place: '', dates: yr[0], bullets: [] }); return; }
      about.push(l);
    });
    var cv = { name: name || 'Your Name', headline: headline, contact: { phone: v('ds-contact'), email: v('ds-email') },
      summary: about.join(' ').slice(0, 420) || 'A short, strong profile written from your details.', experience: jobs.slice(0, 5), education: edu.slice(0, 4),
      skills: skills.slice(0, 12), referees: 'Available on request' };
    setPv('📄 Your CV, in our 2 layouts', 'A rough preview from what you typed. We write it properly: strong bullet points, clean dates, nothing you didn\'t give us. Tap the layout you like (optional).');
    var cvs = window.SirCV.preview(cv, 360);
    if (run !== pvRun) return;
    pvRow.innerHTML = ''; cvs.forEach(function (c, i) { pvRow.appendChild(pvCard(c, 'Layout ' + (i + 1) + ': ' + c.title.replace(/^Option \d · /, ''), 'Choose this layout')); });
    var note = $('ds-pv-note'); if (note) note.textContent = pickedLook ? '👍 Got it: we\'ll use ' + pickedLook.replace(/^Layout \d+: /, '') + ' for your CV.' : 'Tap the layout you like (optional).';
    var note = $('ds-pv-note'); if (note) note.textContent = pickedLook ? '👍 Got it: we\'ll use ' + pickedLook.replace(/^Layout \d+: /, '') + ' for your CV.' : 'Tap the layout you like (optional).';
    pvBox.hidden = false;
  }
  // WhatsApp Business setup: the "Scan to chat" poster that comes with it, with their number in the code.
  function qrPreview(run) {
    if (!window.SirQR || !window.qrcode) return;
    var num = v('ds-contact').replace(/\D/g, ''), biz = v('ds-business') || v('ds-name');
    if (num.length < 10) { pvBox.hidden = true; return; }
    var intl = num.charAt(0) === '0' ? '234' + num.slice(1) : num;
    setPv('📱 Your "Scan to chat" poster', 'Comes with your WhatsApp Business setup: customers scan it to chat with you. 2 designs in your colours, to print or post. Tap the one you like (optional).');
    window.SirQR.fonts().then(function () {
      if (run !== pvRun) return;
      var cvs = window.SirQR.render({ link: 'https://wa.me/' + intl, business: biz || 'Your business', headline: 'Scan to chat with us on WhatsApp', sub: 'Ask questions, order and get updates', footer: 'WhatsApp: 0' + intl.slice(3), main: '#13254F', accent: '#E8B230' }, 'a5');
      pvRow.innerHTML = '';
      cvs.forEach(function (big, i) {
        var c = document.createElement('canvas'); c.width = 420; c.height = Math.round(420 * big.height / big.width); var x = c.getContext('2d'); x.drawImage(big, 0, 0, c.width, c.height);
        x.save(); x.translate(c.width - 40, 40); x.rotate(Math.PI / 4); x.fillStyle = 'rgba(17,24,39,.78)'; x.fillRect(-90, -13, 180, 26); x.fillStyle = '#fff'; x.font = '800 14px Inter, Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('PREVIEW', 0, 0); x.restore();
        pvRow.appendChild(pvCard(c, 'Poster ' + (i + 1) + ': ' + big.title, 'Choose this one'));
      });
      var note = $('ds-pv-note'); if (note) note.textContent = pickedLook ? '👍 Got it: we\'ll make your poster like ' + pickedLook.replace(/^Poster \d+: /, '') + '.' : 'Tap the one you like (optional).';
      pvBox.hidden = false;
    });
  }
  // Mini website and QR menu: their one page on a phone, built by our website builder from what they typed.
  var siteKey = '';
  function sitePreview(run, key) {
    var words = v('ds-words'), biz = v('ds-business');
    if (!words && !biz) { pvBox.hidden = true; return; }
    var k = [key, words, biz, v('ds-contact')].join('|'); if (k === siteKey && !pvBox.hidden) return; siteKey = k;
    setPv(key === 'qrmenu' ? '📱 Your menu page on a phone' : '📱 Your page on a phone', key === 'qrmenu' ? 'A rough preview from what you typed: every line with a price becomes a menu item with an Order button. Your finished page uses your photos and a QR poster comes with it.' : 'A rough preview from what you typed (lines with a price become your price list). Your finished page uses your own photos and wording, at yourname.sirraddo.com.ng.');
    fetch('/api/order', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'site_preview', kind: key, words: words, business: biz, contact: v('ds-contact') }) })
      .then(function (r) { return r.json(); }).then(function (j) {
        if (run !== pvRun || !j.html) return;
        var wrap = document.createElement('div'); wrap.className = 'ds-phone';
        var fr = document.createElement('iframe'); fr.title = 'Preview of your page'; fr.setAttribute('sandbox', 'allow-scripts'); fr.setAttribute('loading', 'lazy'); if (j.url) fr.src = j.url; else fr.srcdoc = j.html; wrap.appendChild(fr);
        pvRow.innerHTML = ''; pvRow.appendChild(pvCard(wrap, 'Scroll inside the phone to see the whole page', ''));
        var note = $('ds-pv-note'); if (note) note.textContent = '';
        pvBox.hidden = false;
      }).catch(function () {});
  }
  // Logo and brand kit orders: 18 logo ideas from the business name and colours.
  function logoPreview(run) {
    var name = $('ds-business').value.trim();
    if (name.length < 2 || !window.SirStudio.monograms) { pvBox.hidden = true; return; }
    pvText(true);
    var what = [$('ds-words').value, $('ds-sell') ? $('ds-sell').value : ''].join(' ');
    window.SirStudio.monograms(name, what, v('ds-colours')).then(function (list) {
      if (run !== pvRun) return;
      // Icon logos (a cake, scissors, a house… that suits them) first: they look most like a finished logo. Then the best monograms; 9 in all.
      var icon = list.filter(function (l) { return /icon/i.test(l.name); }), mono = list.filter(function (l) { return !/icon/i.test(l.name); });
      list = icon.slice(0, 3).concat(mono.slice(0, 4), icon.slice(3), mono.slice(4)).slice(0, 9);
      pvRow.innerHTML = '';
      list.forEach(function (l, i) {
        var label = 'Logo idea ' + (i + 1) + ': ' + l.name;
        var f = document.createElement('button'); f.type = 'button'; f.className = 'ds-pv ds-pv--logo' + (pickedLook === label ? ' is-on' : ''); f.setAttribute('aria-pressed', pickedLook === label);
        var img = document.createElement('img'); img.alt = label; img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(l.svg.split(l.paper).join('#ffffff')); f.appendChild(img);
        var cap = document.createElement('span'); cap.className = 'ds-pv-cap'; cap.textContent = label; f.appendChild(cap);
        var pick = document.createElement('span'); pick.className = 'ds-pv-pick'; pick.textContent = pickedLook === label ? '✓ Your choice' : 'I like this one'; f.appendChild(pick);
        f.addEventListener('click', function () { pickedLook = pickedLook === label ? '' : label; previewNow(); });
        pvRow.appendChild(f);
      });
      var note = $('ds-pv-note'); if (note) note.textContent = pickedLook ? '👍 Got it: your designer will start from ' + pickedLook.replace(/^Logo idea \d+: /, '') + '.' : 'Tap the one you like best (optional).';
      pvBox.hidden = false;
    }).catch(function () { if (run === pvRun) pvBox.hidden = true; });
  }
  function previewSoon() { clearTimeout(pvTimer); pvTimer = setTimeout(previewNow, 700); }
  form.addEventListener('input', previewSoon); form.addEventListener('change', previewSoon);
  window.addEventListener('load', previewSoon);
  window.sirraddoPreview = previewSoon;

  // ---------- "Help me write it": 3 catchy headline ideas from the AI ----------
  var ideasBtn = $('ds-ideas'), ideasList = $('ds-ideas-list');
  if (ideasBtn) ideasBtn.addEventListener('click', function () {
    var words = $('ds-words').value.trim(), what = $('ds-sell') ? $('ds-sell').value.trim() : '';
    if (words.length < 4 && !what) { ideasList.textContent = 'Write a few words first (your offer, or what you sell), then tap again.'; return; }
    ideasBtn.disabled = true; ideasList.textContent = 'Writing 3 ideas…';
    fetch('/api/order', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'ideas', business: $('ds-business').value, what: what, words: words }) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'Could not get ideas.'); return j; }); })
      .then(function (j) {
        ideasList.innerHTML = '<p class="ds-tip">Tap one to use it. You can still change the words.</p>';
        (j.ideas || []).forEach(function (x) {
          var b = document.createElement('button'); b.type = 'button'; b.className = 'ds-idea';
          b.innerHTML = '<b></b><span></span>'; b.firstChild.textContent = x.headline; b.lastChild.textContent = x.line;
          b.addEventListener('click', function () {
            var cur = $('ds-words').value.trim(), lines = cur.split('\n');
            $('ds-words').value = x.headline + '\n' + x.line + (lines.length > 2 ? '\n\n' + cur : '');
            ideasList.innerHTML = ''; previewSoon();
          });
          ideasList.appendChild(b);
        });
      }).catch(function (e) { ideasList.textContent = e.message; }).then(function () { ideasBtn.disabled = false; });
  });

  // ---------- ✨ Suggest colours / a slogan that fit THIS business (from its name and what it sells) ----------
  Array.prototype.forEach.call(document.querySelectorAll('[data-suggest]'), function (b) {
    var field = b.getAttribute('data-suggest'), target = $(b.getAttribute('data-target')), label = b.getAttribute('data-label');
    var out = b.getAttribute('data-out') ? $(b.getAttribute('data-out')) : document.querySelector('[data-suggest-out="' + field + '"]');
    b.addEventListener('click', function () {
      var biz = $('ds-business').value.trim(), sell = $('ds-sell') ? $('ds-sell').value.trim() : '';
      if (!biz) { out.textContent = $('ds-sell') ? 'Type your business name first (and what you sell), then tap again.' : 'Type your business name first (in "Business name" below), then tap again.'; $('ds-business').focus(); return; }
      b.disabled = true; out.textContent = 'Thinking of ideas for ' + biz + '…';
      fetch('/api/order', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'suggest', field: field, business: biz, sell: sell, words: $('ds-words').value, service: sel.value, colours: $('ds-colours') ? $('ds-colours').value : '' }) })
        .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'Could not get ideas.'); return j; }); })
        .then(function (j) {
          out.innerHTML = '<p class="ds-tip">Tap one to use it. You can still change it.</p>';
          (j.options || []).forEach(function (o) {
            var x = document.createElement('button'); x.type = 'button'; x.className = 'ds-idea ds-idea--chip';
            (o.hex || []).forEach(function (hx) { var sw = document.createElement('span'); sw.className = 'ds-swatch'; sw.style.background = hx; x.appendChild(sw); });
            x.appendChild(document.createTextNode(o.value));
            x.addEventListener('click', function () {
              // Services form: added to "Tell us what you need" as a labelled line ("Slogan: …").
              if (label) { var c0 = target.value.replace(/\s+$/, ''), line = label + ': ' + o.value; if (c0.indexOf(line) === -1) target.value = c0 ? c0 + '\n' + line : line; }
              else if (field === 'tagline') { var cur = target.value.replace(/\s+$/, ''); target.value = cur ? cur + '\n' + o.value : o.value; }
              else target.value = o.value;
              out.innerHTML = ''; target.dispatchEvent(new Event('input', { bubbles: true })); previewSoon();
            });
            out.appendChild(x);
          });
        }).catch(function (e) { out.textContent = e.message; }).then(function () { b.disabled = false; });
    });
  });

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (uploading) return say('Please wait: your files are still uploading.', true);
    var body = {
      service: sel.value, words: $('ds-words').value, size: $('ds-size') ? $('ds-size').value : '',
      colours: $('ds-colours') ? $('ds-colours').value : '', style: $('ds-style') ? $('ds-style').value : '', deadline: $('ds-deadline').value,
      name: $('ds-name').value, business: $('ds-business').value, contact: $('ds-contact').value,
      email: $('ds-email').value, files: files, samples: samples, website: $('ds-hp').value, extras: chosenExtras(),
      info: (function () { var i = {}; ['sell', 'person', 'title', 'phone', 'bizmail', 'web', 'address', 'socials'].forEach(function (k) { var x = $('ds-' + k); if (x && !x.closest('[hidden]') && x.value.trim()) i[k] = x.value.trim(); }); return i; })(),
      from: window.sirraddoFrom ? window.sirraddoFrom() : '', ref: refCode, look: pvBox && !pvBox.hidden ? pickedLook : '',
      consent: window.SirConsent ? window.SirConsent.value(form) : null,
      keep_files: Boolean($('ds-keep') && $('ds-keep').checked),
      anim: chosenExtras().indexOf('animated') >= 0 && animChoice ? animChoice : undefined,
      sample: fromSample.sample || undefined,
      address: addr ? addr.value() : undefined,
    };
    if (!body.service) { $('ds-service').focus(); return say('Please choose a service.', true); }
    var addrErr = addr ? addr.check() : ''; if (addrErr) { addr.box.scrollIntoView({ block: 'center' }); return say(addrErr, true); }
    btn.disabled = true; btn.dataset.sending = '1'; say('Sending your order…');
    fetch('/api/order', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'Something went wrong'); return j; }); })
      .then(function (j) {
        // Remember the brand for next time, and this order for the tracker.
        try {
          if (files.length || body.colours) localStorage.setItem('sirraddo-brand', JSON.stringify({ colours: body.colours, style: body.style, files: files.slice(0, 6), at: Date.now() }));
          if (j.track) { var past = JSON.parse(localStorage.getItem('sirraddo-orders') || '[]'); past.unshift({ ref: j.ref, service: body.service, track: j.track }); localStorage.setItem('sirraddo-orders', JSON.stringify(past.slice(0, 10))); }
        } catch (_) { /* ignore */ }
        if (j.pay) { say('Order saved (' + (j.ref || '') + '). Taking you to payment…'); location.href = j.pay; return; }
        if (j.quote) { form.innerHTML = '<div class="ds-done"><h3>Request received 🎉</h3><p>' + (j.ref ? 'Your reference is <b>' + j.ref + '</b>. ' : '') + 'We\'ll send your price on WhatsApp within a few hours, before you pay anything.</p>' + (j.track ? '<p><a href="' + j.track + '">Track your request</a> (bookmark it)</p>' : '') + '</div>'; return; }
        var wa = 'https://wa.me/2349011653172?text=' + encodeURIComponent('Hi, I just ordered: ' + body.service + (j.ref ? ' (ref ' + j.ref + ')' : '') + ' on your website.');
        form.innerHTML = '<div class="ds-done"><h3>Order received 🎉</h3><p>' + (j.ref ? 'Your reference is <b>' + j.ref + '</b>. ' : '') +
          'We will message you on WhatsApp to confirm and send your payment link.</p><a class="btn btn--gold" target="_blank" rel="noopener" href="' + wa + '">Message us on WhatsApp now</a>' +
          (j.track ? '<p><a href="' + j.track + '">Track your order</a> (bookmark it)</p>' : '') + '</div>';
      })
      .catch(function (err) { delete btn.dataset.sending; btn.disabled = false; say(err.message, true); if (req) req.check(); });
  });

  // * boxes must be filled (Send stays grey until they are), and ✨ Check and improve my answers.
  var req = window.SirRequired ? window.SirRequired.mount(form, btn) : null;
  if (window.SirImprove) window.SirImprove.mount({ anchor: msg.previousElementSibling === btn ? btn : btn,
    fields: function () { return Array.prototype.slice.call(form.querySelectorAll('textarea, #ds-sell, #ds-style')).map(function (i) { return { key: i.id || i.name, label: window.SirImprove.labelText(form, i), input: i }; }); },
    context: function () { return { service: sel.value, business: $('ds-business') ? $('ds-business').value : '' }; } });
})();
