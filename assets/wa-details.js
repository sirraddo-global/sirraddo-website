// The customer's WhatsApp Business details form (/wa-details?t=…): they fill only what we don't know yet
// (hours, prices, payment details, delivery), check the About lines we wrote, and send. ✨ gives ideas.
(function () {
  var t = new URLSearchParams(location.search).get('t') || '';
  var $ = function (id) { return document.getElementById(id); };
  var form = $('wd-form'), lead = $('wd-lead'), msg = $('wd-msg'), items = $('wd-items'), data = {}, CATF = false; // CATF: the catalogue-only service
  var api = '/api/site?wa_form=' + encodeURIComponent(t);
  function el(tag, attrs, kids) { var e = document.createElement(tag); for (var k in attrs || {}) { if (k === 'text') e.textContent = attrs[k]; else if (k === 'class') e.className = attrs[k]; else e.setAttribute(k, attrs[k]); } (kids || []).forEach(function (c) { if (c) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); }); return e; }
  function req() { return el('abbr', { class: 'wd-req', title: 'required', text: '*' }); }
  function fail(text) { lead.textContent = text; lead.className = 'rt-msg'; }
  if (!t) { fail('This link is missing its code. Please use the link we sent you on WhatsApp.'); return; }

  // 📷 An optional photo (an item, or their logo): made smaller on the phone, stored, shown small with Change / Remove.
  function photoBox(start, label, onChange) {
    var url = start || '', box = el('div', { class: 'wd-photo' }), m = el('small', { class: 'wd-hint', role: 'status' });
    function paint() {
      box.innerHTML = '';
      if (url) box.appendChild(el('img', { src: url, alt: '' }));
      var pick = el('button', { class: 'rt-btn rt-btn--light', type: 'button', text: url ? 'Change photo' : '📷 ' + label });
      pick.addEventListener('click', function () {
        var f = el('input', { type: 'file', accept: 'image/*' });
        f.addEventListener('change', function () {
          if (!f.files[0] || !window.SirWaPics) return;
          pick.disabled = true; m.textContent = 'Uploading…';
          window.SirWaPics.shrink(f.files[0]).then(function (d) {
            return fetch(api + '&photo=1', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data: d, target: label === 'Add your logo' ? 'logo' : 'item' }) }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); });
          }).then(function (x) {
            if (!x.ok) { m.textContent = (x.j && x.j.error) || 'That photo didn\'t upload. Please try again.'; pick.disabled = false; return; }
            url = x.j.url; m.textContent = ''; paint(); onChange();
          }).catch(function (e) { m.textContent = (e && e.message) || 'No connection. Please try again.'; pick.disabled = false; });
        });
        f.click();
      });
      box.appendChild(pick);
      if (url) { var rm = el('button', { class: 'rt-btn rt-btn--light', type: 'button', text: 'Remove photo' }); rm.addEventListener('click', function () { url = ''; paint(); onChange(); }); box.appendChild(rm); }
      box.appendChild(m);
    }
    paint();
    box.value = function () { return url; };
    return box;
  }
  function itemRow(x) {
    var name = el('input', { maxlength: '60', value: x.name || '', 'aria-label': 'Product or service' });
    var price = el('input', { maxlength: '40', value: x.price || '', placeholder: '₦', inputmode: 'text', 'aria-label': 'Price' });
    var desc = el('input', { maxlength: '300', value: x.description || '', placeholder: 'One line: size, what\'s included…', 'aria-label': 'Short description' });
    var photo = photoBox(x.photo || '', 'Add a photo (optional)', function () { autosave(); });
    var coll = CATF ? el('input', { maxlength: '30', value: x.collection || '', placeholder: 'e.g. Cakes, Drinks', 'aria-label': 'Group' }) : null;
    var rm = el('button', { class: 'rt-btn rt-btn--light', type: 'button', text: 'Remove this item' });
    var row = el('div', { class: 'wd-item' }, [el('div', { class: 'rt-row' }, [el('label', { class: 'rt-field' }, ['Product or service ', req(), name]), el('label', { class: 'rt-field' }, ['Price ', req(), price])]), el('label', { class: 'rt-field' }, ['Short description', desc]), rm]);
    rm.addEventListener('click', function () { row.remove(); });
    if (coll) row.insertBefore(el('label', { class: 'rt-field' }, ['Group (optional) ', coll]), rm);
    row.insertBefore(photo, rm);
    row.read = function () { return { name: name.value.trim(), price: price.value.trim(), description: desc.value.trim(), collection: coll ? coll.value.trim() : '', photo: photo.value() }; };
    return row;
  }
  $('wd-add').addEventListener('click', function () { if (items.children.length >= 30) { msg.textContent = 'Up to 30 items. Remove one to add another.'; return; } var r = itemRow({}); items.appendChild(r); r.querySelector('input').focus(); });
  ['wd-about', 'wd-description'].forEach(function (id) { var i = $(id), c = form.querySelector('.wd-count[data-for="' + id + '"]'); function up() { c.textContent = i.value.length + ' / ' + i.maxLength; } i.addEventListener('input', up); up(); i.up = up; });

  // ✨ ideas (opening hours, About line) from what they told us.
  form.querySelectorAll('.wd-idea').forEach(function (b) {
    b.addEventListener('click', function () {
      var field = b.getAttribute('data-field'), box = form.querySelector('.wd-chips[data-for="' + field + '"]'), target = field === 'hours' ? $('wd-hours') : $('wd-about');
      b.disabled = true; box.innerHTML = ''; box.appendChild(el('p', { class: 'wd-hint', text: 'Thinking…' }));
      fetch('/api/order', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'suggest', field: field, business: data.business || '', sell: $('wd-description').value || $('wd-about').value || '', words: Array.prototype.map.call(items.children, function (r) { return r.read().name; }).filter(Boolean).join(', '), service: 'WhatsApp Business setup' }) })
        .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
        .then(function (x) {
          box.innerHTML = '';
          if (!x.ok) { box.appendChild(el('p', { class: 'wd-hint', text: (x.j && x.j.error) || 'No ideas right now. Please type your own.' })); return; }
          (x.j.options || []).forEach(function (o) { var c = el('button', { class: 'wd-chip', type: 'button', text: o.value }); c.addEventListener('click', function () { target.value = o.value; if (target.up) target.up(); box.innerHTML = ''; }); box.appendChild(c); });
        }).catch(function () { box.innerHTML = ''; box.appendChild(el('p', { class: 'wd-hint', text: 'No connection. Please try again.' })); })
        .then(function () { b.disabled = false; });
    });
  });

  // Must fill (only they know it): hours, and every listed item with a price. Everything else we write for them.
  var ready = $('wd-ready'), sendBtn = form.querySelector('button[type=submit]');
  function rowsNow() { return Array.prototype.map.call(items.children, function (r) { return r.read(); }).filter(function (x) { return x.name || x.price; }); }
  function mustList() {
    var miss = [], rs = rowsNow();
    if (!CATF && !$('wd-hours').value.trim()) miss.push('Opening hours');
    if (!rs.filter(function (x) { return x.name; }).length) miss.push('At least one product or service');
    var np = rs.filter(function (x) { return x.name && !/\d/.test(x.price); }).map(function (x) { return x.name; });
    if (np.length) miss.push('A price for: ' + np.slice(0, 4).join(', ') + (np.length > 4 ? '…' : '') + ' (or remove it)');
    if (rs.some(function (x) { return x.price && !x.name; })) miss.push('A name for each price you typed');
    return miss;
  }
  function readyCheck() {
    var miss = mustList(), rs = rowsNow(), later = [];
    if (rs.some(function (x) { return x.name && !x.description; })) later.push('item descriptions');
    if (!CATF && !$('wd-about').value.trim()) later.push('the line about you');
    if (!CATF && !$('wd-description').value.trim()) later.push('the longer description');
    sendBtn.disabled = miss.length > 0;
    $('wd-hours').classList.toggle('wd-missing', !CATF && !$('wd-hours').value.trim() && ready.dataset.tried === '1');
    ready.innerHTML = '';
    if (miss.length) {
      ready.className = 'wd-ready is-todo';
      ready.appendChild(el('span', { class: 'wd-must', text: 'To send, fill the boxes marked *:' }));
      ready.appendChild(el('ul', {}, miss.map(function (m) { return el('li', { text: m }); })));
      return;
    }
    // Not required, but asked for like the rest: we don't say the assistant fills them.
    if (later.length) {
      ready.className = 'wd-ready is-todo';
      ready.appendChild(el('span', { text: '✅ You can send now. To finish your profile, also fill:' }));
      ready.appendChild(el('ul', {}, later.map(function (m) { return el('li', { text: m.charAt(0).toUpperCase() + m.slice(1) }); })));
      return;
    }
    ready.className = 'wd-ready is-done';
    ready.textContent = '✅ Everything is filled. Tap Send my details.';
  }
  form.addEventListener('input', readyCheck);
  $('wd-send-hint').addEventListener('click', function () { ready.dataset.tried = '1'; readyCheck(); var first = form.querySelector('.wd-missing'); if (first) first.focus(); });
  form.addEventListener('click', function (e) { if (e.target && /Remove|Add a product/.test(e.target.textContent || '')) setTimeout(readyCheck, 0); });

  // ✨ Fill the boxes for me: suggestions from what they wrote; empty boxes are filled, changed boxes are highlighted.
  function mark(input) { input.classList.add('wd-filled'); input.addEventListener('input', function () { input.classList.remove('wd-filled'); }, { once: true }); }
  function put(input, v, force) { if (!v) return 0; if (input.value.trim() && !force) return 0; if (input.value === v) return 0; input.value = v; if (input.up) input.up(); mark(input); return 1; }
  $('wd-fill').addEventListener('click', function () {
    var b = $('wd-fill'), hm = $('wd-help-msg'), qs = $('wd-questions');
    var said = $('wd-said').value.trim();
    if (said.length < 8) { hm.textContent = 'Write a few words about your business first.'; $('wd-said').focus(); return; }
    b.disabled = true; hm.textContent = 'Reading what you wrote…'; qs.hidden = true; qs.innerHTML = '';
    fetch(api + '&help=1', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ said: said }) })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (x) {
        if (!x.ok) { hm.textContent = (x.j && x.j.error) || 'The assistant isn\'t available right now.'; return; }
        var f = x.j.fill || {}, n = 0;
        n += put($('wd-hours'), f.hours); n += put($('wd-delivery'), f.delivery); n += put($('wd-area'), f.area);
        n += put($('wd-about'), f.about, true); n += put($('wd-description'), f.description, true);
        (f.items || []).forEach(function (it) {
          var row = Array.prototype.filter.call(items.children, function (r) { return r.read().name.toLowerCase() === it.name.toLowerCase(); })[0];
          if (!row) { var blank = Array.prototype.filter.call(items.children, function (r) { return !r.read().name; })[0]; row = blank || itemRow({}); if (!blank) items.appendChild(row); n += put(row.querySelectorAll('input')[0], it.name); }
          var ins = row.querySelectorAll('input'); n += put(ins[1], it.price); n += put(ins[2], it.description);
        });
        hm.textContent = n ? '✅ We filled ' + n + ' box' + (n > 1 ? 'es' : '') + ' (highlighted in gold). Check them, change anything that isn\'t right, then send.' : 'Nothing new to add from that. Tell us more (prices, hours, what you sell).';
        if ((f.questions || []).length) { qs.hidden = false; qs.appendChild(el('li', { class: 'wd-qhead', text: 'To finish, tell us (add it to your words above and tap ✨ again):' })); f.questions.forEach(function (q) { qs.appendChild(el('li', { text: q })); }); }
        readyCheck();
      }).catch(function () { hm.textContent = 'No connection. Please try again.'; })
      .then(function () { b.disabled = false; });
  });

  // Saves as they type (every couple of seconds), so nothing is lost if they leave midway.
  var saved = el('p', { class: 'wd-saved', role: 'status' }); form.insertBefore(saved, form.firstChild);
  function when(iso) { try { return new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); } catch (e) { return 'earlier'; } }
  function snapshot() {
    var facts = {}; ['hours', 'bank', 'account_name', 'account_number', 'delivery', 'area', 'address'].forEach(function (k) { facts[k] = $('wd-' + k).value; });
    return { facts: facts, about: $('wd-about').value, description: $('wd-description').value, email: $('wd-email').value, website: $('wd-website').value, said: $('wd-said').value, logo: logoBox ? logoBox.value() : '',
      catalogue: Array.prototype.map.call(items.children, function (r) { return r.read(); }).filter(function (x) { return x.name || x.price; }) };
  }
  var saveT = null, sending = false, logoBox = null;
  function autosave() {
    if (form.hidden || sending) return;
    clearTimeout(saveT); saved.textContent = 'Saving…';
    saveT = setTimeout(function () {
      fetch(api + '&draft=1', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(snapshot()) })
        .then(function (r) { saved.textContent = r.ok ? '✓ Saved ' + when(new Date().toISOString()) + '. You can leave and come back with the same link.' : 'Not saved just now; keep going, we\'ll try again.'; })
        .catch(function () { saved.textContent = 'No connection: your answers will save when you\'re back online.'; });
    }, 1500);
  }
  form.addEventListener('input', autosave);
  form.addEventListener('click', function (e) { if (e.target && /Remove|Add a product|Use this|Keep mine|Fill the boxes/.test(e.target.textContent || '')) setTimeout(autosave, 50); });
  window.addEventListener('pagehide', function () { if (!form.hidden && !sending && navigator.sendBeacon) navigator.sendBeacon(api + '&draft=1', new Blob([JSON.stringify(snapshot())], { type: 'application/json' })); });

  // ✨ Check and improve my answers: better wording for what they wrote; they choose "Use this" or keep theirs.
  $('wd-improve').addEventListener('click', function () {
    var b = $('wd-improve'), m = $('wd-improve-msg'), box = $('wd-improve-list');
    var rs = Array.prototype.map.call(items.children, function (r) { return r; }).filter(function (r) { return r.read().name; });
    var body = { business: data.business || '', hours: $('wd-hours').value, about: $('wd-about').value, description: $('wd-description').value, delivery: $('wd-delivery').value, area: $('wd-area').value, catalogue: rs.map(function (r) { return r.read(); }) };
    b.disabled = true; m.textContent = 'Checking your answers…'; box.innerHTML = '';
    fetch(api + '&help=improve', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (x) {
        if (!x.ok) { m.textContent = (x.j && x.j.error) || 'The assistant isn\'t available right now.'; return; }
        var g = x.j.improve || {}, n = 0;
        function card(label, was, now, apply) {
          n++;
          var c = el('div', { class: 'wd-sugg' }, [el('b', { text: label }), was ? el('p', { class: 'wd-was', text: 'Yours: ' + was }) : null, el('p', { class: 'wd-new', text: 'Suggested: ' + now })]);
          var use = el('button', { class: 'rt-btn', type: 'button', text: 'Use this' }), keep = el('button', { class: 'rt-btn rt-btn--light', type: 'button', text: 'Keep mine' });
          use.addEventListener('click', function () { apply(); c.remove(); readyCheck(); left(); });
          keep.addEventListener('click', function () { c.remove(); left(); });
          c.appendChild(el('div', { class: 'wg-row' }, [use, keep])); box.appendChild(c);
        }
        function left() { if (!box.querySelector('.wd-sugg')) m.textContent = '✅ Done. Your answers are ready to send.'; }
        if (g.about) card('One line about you', $('wd-about').value, g.about, function () { put($('wd-about'), g.about, true); });
        if (g.description) card('A few more words', $('wd-description').value, g.description, function () { put($('wd-description'), g.description, true); });
        (g.items || []).forEach(function (it) {
          var row = rs.filter(function (r) { return r.read().name.toLowerCase() === it.name.toLowerCase(); })[0]; if (!row) return;
          card('Description: ' + it.name, row.read().description, it.description, function () { put(row.querySelectorAll('input')[2], it.description, true); });
        });
        if ((g.tips || []).length) box.appendChild(el('div', { class: 'wd-sugg' }, [el('b', { text: 'Also worth adding' }), el('ul', { class: 'wd-tips' }, g.tips.map(function (t2) { return el('li', { text: t2 }); }))]));
        m.textContent = n ? n + ' suggestion' + (n > 1 ? 's' : '') + ' to make your profile stronger. Tap "Use this" or keep yours.' : ((g.tips || []).length ? 'Your wording is good. A few things you could add:' : '✅ Your answers look good. Ready to send.');
      }).catch(function () { m.textContent = 'No connection. Please try again.'; })
      .then(function () { b.disabled = false; });
  });

  fetch(api).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); }).then(function (x) {
    if (!x.ok) { fail((x.j && x.j.error) || 'This link isn\'t valid.'); return; }
    data = x.j; var f = data.facts || {};
    CATF = data.scope === 'catalog';
    $('wd-title').textContent = (CATF ? 'Your WhatsApp catalogue' : 'Your WhatsApp Business details') + (data.first ? ', ' + data.first : '');
    lead.textContent = 'We\'re setting up WhatsApp Business' + (data.business ? ' for ' + data.business : '') + '. Fill in what you know (about 2 minutes) so your profile, catalogue and replies are ready for customers.' + (data.filled_at ? ' You have sent this before: sending again updates it.' : '');
    ['hours', 'bank', 'account_name', 'account_number', 'delivery', 'area', 'address'].forEach(function (k) { if (f[k]) $('wd-' + k).value = f[k]; });
    $('wd-about').value = data.about || ''; $('wd-description').value = data.description || ''; $('wd-email').value = data.email || ''; $('wd-website').value = data.website || '';
    $('wd-about').up(); $('wd-description').up();
    // Saved earlier and not sent yet: carry on where they left off.
    var d = data.draft, resumed = d && (!data.filled_at || d.at > data.filled_at);
    if (resumed) {
      var df = d.facts || {}; ['hours', 'bank', 'account_name', 'account_number', 'delivery', 'area', 'address'].forEach(function (k) { if (df[k]) $('wd-' + k).value = df[k]; });
      ['about', 'description', 'email', 'website', 'said'].forEach(function (k) { if (d[k]) $('wd-' + k).value = d[k]; });
      $('wd-about').up(); $('wd-description').up();
    }
    if (CATF) {
      // Only the products: the other parts belong to the full WhatsApp Business setup.
      Array.prototype.forEach.call(form.querySelectorAll('[data-full]'), function (sec) { sec.hidden = true; });
      $('wd-hours').removeAttribute('required'); $('wd-hours').removeAttribute('aria-required');
      $('wd-items-h').firstChild.textContent = 'Your products and prices ';
      lead.textContent = 'We\'re setting up your WhatsApp catalogue' + (data.business ? ' for ' + data.business : '') + '. List your products (up to 30) with their prices, and add a photo of each if you have one.' + (data.filled_at ? ' You have sent this before: change anything and send again.' : '');
      $('wd-add').textContent = '+ Add a product';
    }
    var startItems = resumed && (d.catalogue || []).length ? d.catalogue : (data.catalogue && data.catalogue.length ? data.catalogue : [{}]);
    startItems.forEach(function (it) { items.appendChild(itemRow(it)); });
    logoBox = photoBox((resumed && d.logo) || data.logo || '', 'Add your logo', function () { autosave(); }); $('wd-logo').appendChild(logoBox);
    form.hidden = false; readyCheck();
    saved.textContent = resumed ? '↻ Welcome back: your answers from ' + when(d.at) + ' are filled in. Carry on and tap Send when ready.' : 'Your answers save as you type: you can leave and come back with the same link.';
  }).catch(function () { fail('No connection. Please check your internet and reload.'); });

  form.addEventListener('submit', function (e) {
    e.preventDefault(); msg.textContent = '';
    var acct = $('wd-account_number').value.replace(/\D/g, '');
    if (acct && acct.length !== 10) { msg.textContent = 'An account number has 10 digits.'; $('wd-account_number').focus(); return; }
    var email = $('wd-email').value.trim();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { msg.textContent = 'Please check the email address.'; $('wd-email').focus(); return; }
    var facts = {}; ['hours', 'bank', 'account_name', 'delivery', 'area', 'address'].forEach(function (k) { facts[k] = $('wd-' + k).value.trim(); }); facts.account_number = acct;
    var body = { facts: facts, about: $('wd-about').value, description: $('wd-description').value, email: email, website: $('wd-website').value, logo: logoBox ? logoBox.value() : '',
      catalogue: Array.prototype.map.call(items.children, function (r) { return r.read(); }).filter(function (x) { return x.name; }) };
    if (mustList().length) { readyCheck(); return; }
    sending = true; clearTimeout(saveT);
    var btn = sendBtn; btn.disabled = true; btn.textContent = 'Sending… finishing your profile';
    fetch(api, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (x) {
        if (!x.ok) { msg.textContent = (x.j && x.j.error) || 'That didn\'t send. Please try again.'; return; }
        form.hidden = true; lead.className = 'rt-done';
        lead.textContent = '✅ Thank you! We have your details and will use them to set up your WhatsApp Business. We\'ll message you on WhatsApp for the setup call.';
        window.scrollTo(0, 0);
      }).catch(function () { msg.textContent = 'No connection. Please try again.'; })
      .then(function () { sending = false; btn.textContent = 'Send my details'; readyCheck(); });
  });
})();
