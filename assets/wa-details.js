// The customer's WhatsApp Business details form (/wa-details?t=…): they fill only what we don't know yet
// (hours, prices, payment details, delivery), check the About lines we wrote, and send. ✨ gives ideas.
(function () {
  var t = new URLSearchParams(location.search).get('t') || '';
  var $ = function (id) { return document.getElementById(id); };
  var form = $('wd-form'), lead = $('wd-lead'), msg = $('wd-msg'), items = $('wd-items'), data = {};
  var api = '/api/site?wa_form=' + encodeURIComponent(t);
  function el(tag, attrs, kids) { var e = document.createElement(tag); for (var k in attrs || {}) { if (k === 'text') e.textContent = attrs[k]; else if (k === 'class') e.className = attrs[k]; else e.setAttribute(k, attrs[k]); } (kids || []).forEach(function (c) { if (c) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); }); return e; }
  function fail(text) { lead.textContent = text; lead.className = 'rt-msg'; }
  if (!t) { fail('This link is missing its code. Please use the link we sent you on WhatsApp.'); return; }

  function itemRow(x) {
    var name = el('input', { maxlength: '60', value: x.name || '', 'aria-label': 'Product or service' });
    var price = el('input', { maxlength: '40', value: x.price || '', placeholder: '₦', inputmode: 'text', 'aria-label': 'Price' });
    var desc = el('input', { maxlength: '300', value: x.description || '', placeholder: 'One line: size, what\'s included…', 'aria-label': 'Short description' });
    var rm = el('button', { class: 'rt-btn rt-btn--light', type: 'button', text: 'Remove' });
    var row = el('div', { class: 'wd-item' }, [el('div', { class: 'rt-row' }, [el('label', { class: 'rt-field' }, ['Product or service', name]), el('label', { class: 'rt-field' }, ['Price', price])]), el('label', { class: 'rt-field' }, ['Short description', desc]), rm]);
    rm.addEventListener('click', function () { row.remove(); });
    row.read = function () { return { name: name.value.trim(), price: price.value.trim(), description: desc.value.trim() }; };
    return row;
  }
  $('wd-add').addEventListener('click', function () { var r = itemRow({}); items.appendChild(r); r.querySelector('input').focus(); });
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

  fetch(api).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); }).then(function (x) {
    if (!x.ok) { fail((x.j && x.j.error) || 'This link isn\'t valid.'); return; }
    data = x.j; var f = data.facts || {};
    $('wd-title').textContent = 'Your WhatsApp Business details' + (data.first ? ', ' + data.first : '');
    lead.textContent = 'We\'re setting up WhatsApp Business' + (data.business ? ' for ' + data.business : '') + '. Fill in what you know (about 2 minutes) so your profile, catalogue and replies are ready for customers.' + (data.filled_at ? ' You have sent this before: sending again updates it.' : '');
    ['hours', 'bank', 'account_name', 'account_number', 'delivery', 'area', 'address'].forEach(function (k) { if (f[k]) $('wd-' + k).value = f[k]; });
    $('wd-about').value = data.about || ''; $('wd-description').value = data.description || ''; $('wd-email').value = data.email || ''; $('wd-website').value = data.website || '';
    $('wd-about').up(); $('wd-description').up();
    (data.catalogue && data.catalogue.length ? data.catalogue : [{}]).forEach(function (it) { items.appendChild(itemRow(it)); });
    form.hidden = false;
  }).catch(function () { fail('No connection. Please check your internet and reload.'); });

  form.addEventListener('submit', function (e) {
    e.preventDefault(); msg.textContent = '';
    var acct = $('wd-account_number').value.replace(/\D/g, '');
    if (acct && acct.length !== 10) { msg.textContent = 'An account number has 10 digits.'; $('wd-account_number').focus(); return; }
    var email = $('wd-email').value.trim();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { msg.textContent = 'Please check the email address.'; $('wd-email').focus(); return; }
    var facts = {}; ['hours', 'bank', 'account_name', 'delivery', 'area', 'address'].forEach(function (k) { facts[k] = $('wd-' + k).value.trim(); }); facts.account_number = acct;
    var body = { facts: facts, about: $('wd-about').value, description: $('wd-description').value, email: email, website: $('wd-website').value,
      catalogue: Array.prototype.map.call(items.children, function (r) { return r.read(); }).filter(function (x) { return x.name; }) };
    var btn = form.querySelector('button[type=submit]'); btn.disabled = true; btn.textContent = 'Sending…';
    fetch(api, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (x) {
        if (!x.ok) { msg.textContent = (x.j && x.j.error) || 'That didn\'t send. Please try again.'; return; }
        form.hidden = true; lead.className = 'rt-done';
        lead.textContent = '✅ Thank you! We have your details and will use them to set up your WhatsApp Business. We\'ll message you on WhatsApp for the setup call.';
        window.scrollTo(0, 0);
      }).catch(function () { msg.textContent = 'No connection. Please try again.'; })
      .then(function () { btn.disabled = false; btn.textContent = 'Send my details'; });
  });
})();
