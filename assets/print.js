/* 🖨 /print: choose item, size, paper and quantity (from the price list set in admin), upload the design, pickup or
   delivery area, then pay in full. Prices and dates shown here are worked out again on the server. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  if (!$('pr-form')) return;
  var P = null, item = null, method = 'pickup', files = [], uploading = 0;
  var session = 'pr' + Math.random().toString(36).slice(2) + Date.now().toString(36);
  function naira(n) { return '₦' + Number(n || 0).toLocaleString('en-NG'); }
  function opt(sel, list, keep) { var cur = keep ? sel.value : ''; sel.textContent = ''; list.forEach(function (x) { var o = document.createElement('option'); o.value = x[0]; o.textContent = x[1]; sel.appendChild(o); }); if (list.some(function (x) { return String(x[0]) === cur; })) sel.value = cur; }
  function chips(box, list, current, pick) {
    box.textContent = '';
    list.forEach(function (x) { var b = document.createElement('button'); b.type = 'button'; b.className = 'tpl-cat'; b.textContent = x[1]; b.setAttribute('aria-pressed', String(x[0] === current)); b.addEventListener('click', function () { pick(x[0]); }); box.appendChild(b); });
  }
  function uniq(a) { return a.filter(function (x, i) { return a.indexOf(x) === i; }); }
  function drawItems() { chips($('pr-items'), P.items.map(function (i) { return [i.id, i.label]; }), item && item.id, function (id) { item = P.items.filter(function (i) { return i.id === id; })[0]; drawItems(); drawSize(); }); }
  function drawSize() {
    opt($('pr-size'), uniq(item.rows.map(function (r) { return r.size; })).map(function (x) { return [x, x]; }), true); drawPaper();
  }
  function drawPaper() {
    opt($('pr-paper'), uniq(item.rows.filter(function (r) { return r.size === $('pr-size').value; }).map(function (r) { return r.paper; })).map(function (x) { return [x, x]; }), true); drawQty();
  }
  function drawQty() {
    opt($('pr-qty'), item.rows.filter(function (r) { return r.size === $('pr-size').value && r.paper === $('pr-paper').value; }).sort(function (a, b) { return a.qty - b.qty; })
      .map(function (r) { return [r.qty, r.qty.toLocaleString('en-NG') + ' pcs · ' + naira(r.price)]; }), true); sum();
  }
  function drawMethod() {
    var list = []; if (P.pickup) list.push(['pickup', 'Pick up (free)']); if (P.areas.length) list.push(['delivery', 'Deliver to me']);
    if (!list.some(function (x) { return x[0] === method; })) method = list[0] ? list[0][0] : '';
    chips($('pr-method'), list, method, function (m) { method = m; drawMethod(); });
    $('pr-deliv').hidden = method !== 'delivery';
    $('pr-pickup').textContent = method === 'pickup' ? 'Pickup at ' + P.pickup_address + '. We call you when it is ready.' : '';
    sum();
  }
  function choice() {
    return { item: item && item.id, size: $('pr-size').value, paper: $('pr-paper').value, qty: Number($('pr-qty').value), method: method, area: $('pr-area').value };
  }
  function sum() {
    if (!item) return;
    var c = choice(), row = item.rows.filter(function (r) { return r.size === c.size && r.paper === c.paper && r.qty === c.qty; })[0];
    if (!row) { $('pr-sum').textContent = ''; return; }
    var area = method === 'delivery' ? P.areas.filter(function (a) { return a.id === c.area; })[0] : null, fee = area ? area.fee : 0;
    var days = P.min_days + (item.days || 0) + (area ? area.days : 0);
    $('pr-sum').innerHTML = '';
    var add = function (a, b, cls) { var p = document.createElement('p'); if (cls) p.className = cls; var s1 = document.createElement('span'); s1.textContent = a; var s2 = document.createElement('b'); s2.textContent = b; p.appendChild(s1); p.appendChild(s2); $('pr-sum').appendChild(p); };
    add(item.label + ', ' + row.size + ', ' + row.paper + ', ' + row.qty.toLocaleString('en-NG') + ' pcs', naira(row.price));
    if (method === 'delivery') add('Delivery' + (area ? ' (' + area.label + ')' : ''), naira(fee));
    add('Total', naira(row.price + fee), 'pr-total');
    add(method === 'delivery' ? 'Delivered within' : 'Ready within', days + ' working days after payment');
  }
  function drawFiles() { $('pr-files-list').textContent = (files.length ? '📎 ' + files.map(function (f) { return f.name; }).join(', ') : '') + (uploading ? (files.length ? ' · ' : '') + 'Uploading…' : ''); }
  $('pr-files').addEventListener('change', function () {
    var picked = Array.prototype.slice.call($('pr-files').files || []); $('pr-files').value = '';
    picked.slice(0, 6 - files.length).forEach(function (f) {
      if (f.size > 4 * 1048576) { $('pr-err').textContent = f.name + ' is too big (max 4 MB). Send big files on WhatsApp after ordering.'; return; }
      uploading++; drawFiles();
      fetch('/api/chat-upload?s=' + session + '&name=' + encodeURIComponent(f.name.slice(0, 60)) + '&type=' + encodeURIComponent(f.type), { method: 'POST', body: f })
        .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'Upload failed'); return j; }); })
        .then(function (j) { files.push({ url: j.url, name: j.name || f.name }); })
        .catch(function (e) { $('pr-err').textContent = e.message; })
        .then(function () { uploading--; drawFiles(); });
    });
  });
  ['pr-size'].forEach(function (id) { $(id).addEventListener('change', drawPaper); });
  $('pr-paper').addEventListener('change', drawQty); $('pr-qty').addEventListener('change', sum); $('pr-area').addEventListener('change', sum);
  $('pr-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var b = $('pr-go'), m = $('pr-err'); m.textContent = '';
    if (uploading) { m.textContent = 'Please wait for the upload to finish.'; return; }
    b.disabled = true; b.textContent = 'Please wait…';
    fetch('/api/order', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({ consent: window.SirConsent ? window.SirConsent.value($('pr-form')) : null, action: 'print_order', files: files, design_ref: $('pr-ref').value, note: $('pr-note').value,
      address: $('pr-address').value, name: $('pr-name').value, phone: $('pr-phone').value, email: $('pr-email').value }, choice())) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'Something went wrong.'); return j; }); })
      .then(function (j) { if (j.pay) location.href = j.pay; else throw new Error('Something went wrong. Please message us on WhatsApp.'); })
      .catch(function (er) { m.textContent = er.message; b.disabled = false; b.textContent = 'Continue to payment'; });
  });
  fetch('/api/order?print=1').then(function (r) { return r.json(); }).then(function (j) {
    P = j;
    if (!P.on) { $('pr-off').hidden = false; return; }
    $('pr-body').hidden = false;
    opt($('pr-area'), P.areas.map(function (a) { return [a.id, a.label + ' · ' + naira(a.fee) + (a.days ? ' · +' + a.days + ' day' + (a.days > 1 ? 's' : '') : '')]; }));
    var want = new URLSearchParams(location.search).get('item');
    item = P.items.filter(function (i) { return i.id === want; })[0] || P.items[0];
    drawItems(); drawSize(); drawMethod();
  }).catch(function () { $('pr-off').hidden = false; });
})();
