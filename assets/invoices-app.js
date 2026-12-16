/* SIRRADDO Invoices: the business's app (quotes, invoices, payments, customers, settings). Phone first.
   Talks to /api/invoices with the login token kept on this device. Customers' pages are /i/TOKEN. */
(function () {
  'use strict';
  var KEY = 'sgl-inv';
  var token = '';
  try { token = localStorage.getItem(KEY) || ''; } catch (e) {}
  var app = document.getElementById('app');
  var state = { me: null, view: 'home', tab: 'invoice', filter: '', customers: [] };

  // ---------- helpers ----------
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function naira(k) { k = Math.round(Number(k) || 0); var n = Math.abs(k) / 100; return (k < 0 ? '-' : '') + '₦' + n.toLocaleString('en-NG', { minimumFractionDigits: k % 100 ? 2 : 0, maximumFractionDigits: 2 }); }
  function plain(k) { k = Math.round(Number(k) || 0); return (k / 100).toLocaleString('en-NG', { minimumFractionDigits: k % 100 ? 2 : 0, maximumFractionDigits: 2 }); }
  function toKobo(v) { var s = String(v == null ? '' : v).replace(/[₦,\s]/g, ''); if (!s || isNaN(Number(s))) return 0; return Math.round(Number(s) * 100); }
  function dmy(d) { return d ? d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4) : ''; }
  function today() { return new Date(Date.now() + 3600e3).toISOString().slice(0, 10); }
  function addDays(d, n) { return new Date(new Date(d + 'T00:00:00Z').getTime() + n * 864e5).toISOString().slice(0, 10); }
  var STATE = { open: 'Open', accepted: 'Accepted', expired: 'Expired', cancelled: 'Cancelled', paid: 'Paid', part: 'Part paid', unpaid: 'Unpaid', overdue: 'Overdue' };
  function tag(s) { return '<span class="inv-tag ' + esc(s) + '">' + esc(STATE[s] || s) + '</span>'; }
  function wa(phone, text) {
    var d = String(phone || '').replace(/\D/g, '');
    if (d.indexOf('0') === 0) d = '234' + d.slice(1);
    return 'https://wa.me/' + (d.length >= 12 ? d : '') + '?text=' + encodeURIComponent(text);
  }
  function link(t) { return location.origin + '/i/' + t; }
  function api(action, body) {
    return fetch('/api/invoices', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token }, body: JSON.stringify(Object.assign({ action: action }, body || {})) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (r.status === 401 && action !== 'login' && action !== 'signup') { logout(); } if (!r.ok) { var e = new Error(j.error || 'Please try again'); e.status = r.status; throw e; } return j; }); });
  }
  function busy(btn, on) { if (btn) { btn.disabled = on; } }
  function errBox(el, e) { el.textContent = e ? (e.message || String(e)) : ''; }
  function go(view, extra) { state.view = view; Object.assign(state, extra || {}); render(); window.scrollTo(0, 0); }
  function logout() { token = ''; try { localStorage.removeItem(KEY); } catch (e) {} showAuth(); }

  // ---------- sign up / log in ----------
  var mode = 'signup';
  function showAuth() {
    app.hidden = true; document.getElementById('auth').hidden = false; document.getElementById('go-settings').hidden = true;
    document.getElementById('biz-name').textContent = 'SIRRADDO Invoices';
  }
  function setMode(m) {
    mode = m;
    document.getElementById('tab-signup').setAttribute('aria-pressed', String(m === 'signup'));
    document.getElementById('tab-login').setAttribute('aria-pressed', String(m === 'login'));
    Array.prototype.forEach.call(document.querySelectorAll('.for-signup'), function (x) { x.hidden = m !== 'signup'; });
    Array.prototype.forEach.call(document.querySelectorAll('.for-login'), function (x) { x.hidden = m !== 'login'; });
    document.getElementById('a-go').textContent = m === 'signup' ? 'Create my free account' : 'Log in';
    document.getElementById('a-pass').autocomplete = m === 'signup' ? 'new-password' : 'current-password';
  }
  document.getElementById('tab-signup').onclick = function () { setMode('signup'); };
  document.getElementById('tab-login').onclick = function () { setMode('login'); };
  document.getElementById('a-show').onchange = function (e) { document.getElementById('a-pass').type = e.target.checked ? 'text' : 'password'; };
  document.getElementById('auth-form').onsubmit = function (e) {
    e.preventDefault();
    var btn = document.getElementById('a-go'), err = document.getElementById('a-err');
    errBox(err); busy(btn, true);
    var body = { phone: document.getElementById('a-phone').value, password: document.getElementById('a-pass').value };
    if (mode === 'signup') { body.name = document.getElementById('a-name').value; body.came_from = window.sirraddoFrom ? window.sirraddoFrom() : ''; }
    api(mode, body).then(function (j) {
      token = j.token; try { localStorage.setItem(KEY, token); } catch (x) {}
      start(mode === 'signup' ? 'welcome' : 'home');
    }).catch(function (x) { errBox(err, x); }).then(function () { busy(btn, false); });
  };

  // ---------- load ----------
  function load() { return api('me').then(function (j) { state.me = j; document.getElementById('biz-name').textContent = j.business.name; return j; }); }
  function start(view) {
    document.getElementById('auth').hidden = true; app.hidden = false; document.getElementById('go-settings').hidden = false;
    app.innerHTML = '<p class="inv-muted">Loading…</p>';
    var p = new URLSearchParams(location.search), pro = p.get('pro');
    var first = pro ? api('pro_finish', { ref: pro }).then(function () { history.replaceState(null, '', location.pathname); state.flash = 'Thank you! You are now on Pro.'; }).catch(function (e) { state.flash = e.message; }) : Promise.resolve();
    first.then(load).then(function () { go(view || 'home'); }).catch(function (e) { if (e.status !== 401) app.innerHTML = '<p class="admin-error">' + esc(e.message) + '</p>'; });
  }
  document.getElementById('go-settings').onclick = function () { go('settings'); };

  // ---------- views ----------
  function render() {
    var v = state.view;
    if (v === 'home' || v === 'welcome') return home();
    if (v === 'edit') return editDoc();
    if (v === 'doc') return viewDoc();
    if (v === 'customers') return customers();
    if (v === 'settings') return settings();
    if (v === 'pro') return proView();
  }

  function planLine() {
    var p = state.me.plan;
    if (p.pro) return '<div class="inv-plan"><span>⭐ <b>Pro</b> until ' + dmy(p.until) + '</span><button class="inv-link" data-go="pro">Extend</button></div>';
    return '<div class="inv-plan"><span>Free plan: <b>' + p.left + ' of ' + p.limit + '</b> invoices left this month</span><button class="inv-link" data-go="pro">Go Pro</button></div>';
  }

  function home() {
    var s = state.me.summary, b = state.me.business;
    var welcome = state.view === 'welcome' ? '<div class="inv-card"><h2>Welcome, ' + esc(b.name) + ' 👋</h2><p>Two quick things make your invoices look professional:</p><ol class="inv-muted"><li>Add your logo, address and bank details in <button class="inv-link" data-go="settings">Settings</button>.</li><li>Then make your first quote or invoice.</li></ol></div>' : '';
    var flash = state.flash ? '<p class="admin-status">' + esc(state.flash) + '</p>' : ''; state.flash = '';
    var claims = s.claims.map(function (c) {
      return '<div class="inv-claim"><b>' + esc(c.customer || 'A customer') + '</b> says they paid <b>' + naira(c.amount) + '</b> by transfer' + (c.name ? ' (name on transfer: ' + esc(c.name) + ')' : '') + ' on ' + esc(c.number) + '. Check your bank app.<div class="inv-row2" style="margin-top:8px"><button class="btn btn--navy" data-claim-ok="' + c.id + '" data-cdoc="' + c.doc_id + '" data-amt="' + c.amount + '">✓ Received</button><button class="btn btn--outline" data-claim-no="' + c.id + '">Not received</button></div></div>';
    }).join('');
    app.innerHTML = flash + welcome + claims +
      '<div class="inv-tiles">' +
      '<div class="inv-tile ' + (s.owed ? 'warn' : '') + '"><small>Customers owe you</small><strong>' + naira(s.owed) + '</strong></div>' +
      '<div class="inv-tile ' + (s.overdue ? 'bad' : '') + '"><small>Overdue</small><strong>' + naira(s.overdue) + '</strong></div>' +
      '<div class="inv-tile"><small>Received this month</small><strong>' + naira(s.receivedThisMonth) + '</strong></div>' +
      '<div class="inv-tile"><small>Open quotes</small><strong>' + s.openQuotes + '</strong></div></div>' +
      '<div class="inv-actions"><button class="btn btn--navy" data-new="invoice">+ Invoice</button><button class="btn btn--gold" data-new="quote">+ Quote</button></div>' +
      planLine() +
      '<div class="inv-chips" role="tablist"><button data-tab="invoice" aria-pressed="' + (state.tab === 'invoice') + '">Invoices</button><button data-tab="quote" aria-pressed="' + (state.tab === 'quote') + '">Quotes</button><button data-tab="owing" aria-pressed="' + (state.tab === 'owing') + '">Who owes me</button><button data-go="customers">Customers</button></div>' +
      '<input id="search" type="search" placeholder="Search name or number" value="' + esc(state.filter) + '">' +
      '<div class="inv-card"><ul class="inv-list" id="list"><li class="inv-muted">Loading…</li></ul></div>';
    var listEl = document.getElementById('list');
    function fill(items) {
      if (!items.length) { listEl.innerHTML = '<li class="inv-muted" style="padding:10px 0">' + (state.tab === 'owing' ? 'Nobody owes you anything. 🎉' : 'Nothing yet. Tap + ' + (state.tab === 'quote' ? 'Quote' : 'Invoice') + ' to make one.') + '</li>'; return; }
      listEl.innerHTML = items.map(function (d) {
        return '<li><button class="inv-item" data-doc="' + d.id + '"><span><b>' + esc(d.customer) + '</b><small>' + esc(d.number) + ' · ' + dmy(d.issued_on) + (d.due_on ? ' · due ' + dmy(d.due_on) : '') + '</small></span><span class="inv-amt">' + naira(d.kind === 'invoice' && d.balance && d.state !== 'cancelled' ? d.balance : d.total) + '<br>' + tag(d.state) + '</span></button></li>';
      }).join('');
    }
    if (state.tab === 'owing') fill(s.owing.filter(function (d) { return !state.filter || (d.customer + ' ' + d.number).toLowerCase().indexOf(state.filter.toLowerCase()) >= 0; }));
    else api('docs', { kind: state.tab, search: state.filter }).then(function (j) { fill(j.docs); }).catch(function (e) { listEl.innerHTML = '<li class="admin-error">' + esc(e.message) + '</li>'; });
    var t; document.getElementById('search').oninput = function (e) { clearTimeout(t); t = setTimeout(function () { state.filter = e.target.value; home(); document.getElementById('search').focus(); }, 350); };
  }

  // ---------- make / change a quote or invoice ----------
  function editDoc() {
    var d = state.doc || { kind: state.newKind || 'invoice', items: [{ desc: '', qty: 1, price: '' }], discount: 0, vat_pct: state.me.business.vat_pct, issued_on: today(), due_on: addDays(today(), (state.newKind === 'quote' ? 14 : 7)), notes: '' };
    var isQ = d.kind === 'quote';
    api('customers').then(function (j) {
      state.customers = j.customers;
      app.innerHTML = '<button class="inv-link inv-back" data-back>← Back</button><h1 style="font-size:1.3rem;margin:4px 0">' + (d.id ? 'Change ' : 'New ') + (isQ ? 'quote' : 'invoice') + '</h1>' +
        '<form id="docf" class="inv-card">' +
        '<label for="cust">Customer</label><select id="cust"><option value="">+ New customer</option>' + state.customers.map(function (c) { return '<option value="' + c.id + '"' + (d.customer_id === c.id ? ' selected' : '') + '>' + esc(c.name) + '</option>'; }).join('') + '</select>' +
        '<div id="newcust"><label for="c-name">Name</label><input id="c-name" maxlength="80"><div class="inv-row2"><div><label for="c-phone">Phone (for WhatsApp)</label><input id="c-phone" type="tel" inputmode="tel"></div><div><label for="c-email">Email (optional)</label><input id="c-email" type="email"></div></div><label for="c-addr">Address (optional)</label><input id="c-addr" maxlength="200"></div>' +
        '<h3 style="margin-top:16px">Items</h3><div id="lines"></div><button type="button" class="inv-link" id="addline">+ Add a line</button>' +
        '<div class="inv-row2"><div><label for="disc">Discount (₦)</label><input id="disc" inputmode="decimal" value="' + (d.discount ? plain(d.discount) : '') + '"></div><div><label for="vat">VAT %</label><input id="vat" inputmode="decimal" value="' + (d.vat_pct || '') + '" placeholder="0"></div></div>' +
        '<div id="totals"></div>' +
        '<div class="inv-row2"><div><label for="issued">Date</label><input id="issued" type="date" value="' + esc(d.issued_on) + '"></div><div><label for="due">' + (isQ ? 'Valid until' : 'Due date') + '</label><input id="due" type="date" value="' + esc(d.due_on || '') + '"></div></div>' +
        '<label for="notes">Note on the ' + (isQ ? 'quote' : 'invoice') + ' (optional)</label><textarea id="notes" maxlength="1500" placeholder="e.g. 70% before delivery, balance on the day">' + esc(d.notes || '') + '</textarea>' +
        '<p id="derr" class="admin-error" role="alert"></p><button class="btn btn--navy" type="submit" id="dsave" style="width:100%">Save ' + (isQ ? 'quote' : 'invoice') + '</button></form>';
      var lines = (d.items || []).map(function (i) { return { desc: i.desc, qty: i.qty, price: typeof i.price === 'number' ? plain(i.price) : i.price }; });
      function drawLines() {
        document.getElementById('lines').innerHTML = lines.map(function (l, n) {
          return '<div class="inv-line"><div><label>Item</label><input data-l="' + n + '" data-f="desc" value="' + esc(l.desc) + '" placeholder="What is it?" maxlength="200"></div><div><label>Qty</label><input data-l="' + n + '" data-f="qty" inputmode="decimal" value="' + esc(l.qty) + '"></div><div><label>Price (₦)</label><input data-l="' + n + '" data-f="price" inputmode="decimal" value="' + esc(l.price) + '"></div><button type="button" class="x" data-del="' + n + '" aria-label="Remove line">✕</button></div>';
        }).join('');
        sums();
      }
      function sums() {
        var sub = lines.reduce(function (s, l) { return s + Math.round((Number(String(l.qty).replace(/,/g, '')) || 0) * toKobo(l.price)); }, 0);
        var disc = toKobo(document.getElementById('disc').value), vatp = Number(document.getElementById('vat').value) || 0;
        var after = Math.max(0, sub - disc), vat = Math.round(after * vatp / 100);
        document.getElementById('totals').innerHTML = '<div class="inv-sub"><span>Subtotal</span><span>' + naira(sub) + '</span></div>' + (disc ? '<div class="inv-sub"><span>Discount</span><span>-' + naira(disc) + '</span></div>' : '') + (vat ? '<div class="inv-sub"><span>VAT</span><span>' + naira(vat) + '</span></div>' : '') + '<div class="inv-total"><span>Total</span><span>' + naira(after + vat) + '</span></div>';
      }
      drawLines();
      var cust = document.getElementById('cust');
      function custShow() { document.getElementById('newcust').hidden = Boolean(cust.value); }
      cust.onchange = custShow; custShow();
      document.getElementById('lines').oninput = function (e) { var t = e.target; if (t.dataset.l != null) { lines[t.dataset.l][t.dataset.f] = t.value; sums(); } };
      document.getElementById('lines').onclick = function (e) { var n = e.target.dataset.del; if (n != null) { lines.splice(Number(n), 1); if (!lines.length) lines.push({ desc: '', qty: 1, price: '' }); drawLines(); } };
      document.getElementById('addline').onclick = function () { lines.push({ desc: '', qty: 1, price: '' }); drawLines(); var all = document.querySelectorAll('[data-f="desc"]'); all[all.length - 1].focus(); };
      document.getElementById('disc').oninput = sums; document.getElementById('vat').oninput = sums;
      document.getElementById('docf').onsubmit = function (e) {
        e.preventDefault();
        var btn = document.getElementById('dsave'), err = document.getElementById('derr'); errBox(err); busy(btn, true);
        var doc = { id: d.id, kind: d.kind, items: lines, discount: document.getElementById('disc').value, vat_pct: document.getElementById('vat').value || 0, issued_on: document.getElementById('issued').value, due_on: document.getElementById('due').value, notes: document.getElementById('notes').value };
        if (cust.value) doc.customer_id = Number(cust.value);
        else doc.customer = { name: document.getElementById('c-name').value, phone: document.getElementById('c-phone').value, email: document.getElementById('c-email').value, address: document.getElementById('c-addr').value };
        api('doc_save', { doc: doc }).then(function (j) { if (j.plan) state.me.plan = j.plan; go('doc', { docId: j.doc.id, doc: null, justMade: !d.id }); })
          .catch(function (x) { errBox(err, x); if (x.status === 402) err.innerHTML += ' <button type="button" class="inv-link" data-go="pro">Go Pro</button>'; }).then(function () { busy(btn, false); });
      };
    }).catch(function (e) { app.innerHTML = '<p class="admin-error">' + esc(e.message) + '</p>'; });
  }

  // ---------- one quote or invoice ----------
  function viewDoc() {
    app.innerHTML = '<p class="inv-muted">Loading…</p>';
    api('doc', { id: state.docId }).then(function (j) {
      var d = j.doc, b = state.me.business, isQ = d.kind === 'quote', c = d.customer || {};
      var first = (c.name || '').split(' ')[0] || 'there';
      var sendText = 'Hello ' + first + ', here is your ' + (isQ ? 'quote' : 'invoice') + ' ' + d.number + ' from ' + b.name + ' for ' + naira(d.total) + ':\n' + link(d.token) + (isQ ? '\n\nYou can accept it from the link.' : '') + '\n\nThank you.';
      var remindText = 'Hello ' + first + ', a friendly reminder that ' + naira(d.balance) + ' is still due on invoice ' + d.number + ' from ' + b.name + (d.due_on ? ' (due ' + dmy(d.due_on) + ')' : '') + '. You can see it and pay here:\n' + link(d.token) + '\n\nThank you.';
      var pays = d.payments.map(function (p) {
        var rl = link(d.token) + '?r=' + p.id;
        return '<li><div class="inv-item" style="cursor:default"><span><b>' + naira(p.amount) + '</b><small>' + dmy(p.paid_on) + ' · ' + esc(p.method) + (p.reference ? ' · ' + esc(p.reference) : '') + ' · ' + esc(p.receipt) + '</small></span><span class="inv-amt"><a class="inv-link" href="' + esc(rl) + '" target="_blank" rel="noopener">Receipt</a><br><a class="inv-link" href="' + esc(wa(c.phone, 'Hello ' + first + ', thank you for your payment of ' + naira(p.amount) + '. Your receipt:\n' + rl)) + '" target="_blank" rel="noopener">WhatsApp</a>' + (p.online ? '' : '<br><button class="inv-link inv-danger" data-paydel="' + p.id + '">Remove</button>') + '</span></div></li>';
      }).join('');
      var canPay = !isQ && d.state !== 'cancelled' && d.balance > 0;
      app.innerHTML = '<button class="inv-link inv-back" data-back>← Back</button>' +
        (state.justMade ? '<p class="admin-status">Saved. Now send it to ' + esc(c.name) + '.</p>' : '') +
        '<div class="inv-card"><div style="display:flex;justify-content:space-between;gap:10px"><div><small class="inv-muted">' + (isQ ? 'Quote' : 'Invoice') + ' ' + esc(d.number) + '</small><h2>' + esc(c.name) + '</h2></div><div class="inv-amt">' + tag(d.state) + '</div></div>' +
        d.items.map(function (i) { return '<div class="inv-sub"><span>' + esc(i.desc) + (i.qty !== 1 ? ' × ' + i.qty : '') + '</span><span>' + naira(Math.round(i.qty * i.price)) + '</span></div>'; }).join('') +
        (d.discount ? '<div class="inv-sub"><span>Discount</span><span>-' + naira(d.discount) + '</span></div>' : '') + (d.vat ? '<div class="inv-sub"><span>VAT ' + d.vat_pct + '%</span><span>' + naira(d.vat) + '</span></div>' : '') +
        '<div class="inv-total"><span>Total</span><span>' + naira(d.total) + '</span></div>' +
        (!isQ && d.paid ? '<div class="inv-sub"><span>Paid</span><span>' + naira(d.paid) + '</span></div><div class="inv-sub"><b>Balance</b><b>' + naira(d.balance) + '</b></div>' : '') +
        '<p class="inv-muted">' + dmy(d.issued_on) + (d.due_on ? ' · ' + (isQ ? 'valid until ' : 'due ') + dmy(d.due_on) : '') + (d.viewed_at ? ' · seen by customer' : '') + '</p></div>' +
        (d.state !== 'cancelled' ? '<div class="inv-actions"><a class="btn btn--navy" id="send" href="' + esc(wa(c.phone, sendText)) + '" target="_blank" rel="noopener">Send on WhatsApp</a><a class="btn btn--outline" href="' + esc(link(d.token)) + '" target="_blank" rel="noopener">Open / PDF</a></div>' +
          '<div class="inv-actions"><button class="btn btn--outline" id="copy">Copy link</button>' + (d.state === 'overdue' || (canPay && d.paid) ? '<a class="btn btn--gold" href="' + esc(wa(c.phone, remindText)) + '" target="_blank" rel="noopener">Send reminder</a>' : '<span></span>') + '</div>' : '') +
        (isQ && d.state === 'open' ? '<button class="btn btn--gold" id="toinv" style="width:100%">Turn into invoice</button>' : '') +
        (isQ && d.invoice_id ? '<button class="btn btn--navy" data-doc="' + d.invoice_id + '" style="width:100%">Open the invoice</button>' : '') +
        (canPay ? '<form id="payf" class="inv-card"><h3>Record a payment</h3><div class="inv-row2"><div><label for="p-amt">Amount (₦)</label><input id="p-amt" inputmode="decimal" value="' + plain(d.balance) + '"></div><div><label for="p-on">Date</label><input id="p-on" type="date" value="' + today() + '"></div></div><div class="inv-row2"><div><label for="p-m">How</label><select id="p-m"><option value="transfer">Transfer</option><option value="cash">Cash</option><option value="pos">POS</option><option value="other">Other</option></select></div><div><label for="p-ref">Reference (optional)</label><input id="p-ref" maxlength="80"></div></div><p id="perr" class="admin-error"></p><button class="btn btn--navy" type="submit" style="width:100%">Save payment</button></form>' : '') +
        (!isQ ? '<div class="inv-card"><h3>Payments</h3>' + (pays ? '<ul class="inv-list">' + pays + '</ul>' : '<p class="inv-muted">None yet.</p>') + '</div>' : '') +
        (d.state !== 'cancelled' && !(d.paid) && !(isQ && d.accepted_at) ? '<div class="inv-row2"><button class="btn btn--outline" id="edit">Change</button><button class="btn btn--outline inv-danger" id="void">Cancel it</button></div>' : '');
      state.justMade = false;
      var s = document.getElementById('send'); if (s) s.onclick = function () { api('doc_sent', { id: d.id }).catch(function () {}); };
      var cp = document.getElementById('copy'); if (cp) cp.onclick = function () { (navigator.clipboard ? navigator.clipboard.writeText(link(d.token)) : Promise.reject()).then(function () { cp.textContent = 'Copied ✓'; }).catch(function () { prompt('Copy this link', link(d.token)); }); };
      var ti = document.getElementById('toinv'); if (ti) ti.onclick = function () { busy(ti, true); api('to_invoice', { id: d.id }).then(function (j2) { if (j2.plan) state.me.plan = j2.plan; go('doc', { docId: j2.doc.id, justMade: true }); }).catch(function (e) { alert(e.message); busy(ti, false); }); };
      var ed = document.getElementById('edit'); if (ed) ed.onclick = function () { go('edit', { doc: d }); };
      var vo = document.getElementById('void'); if (vo) vo.onclick = function () { if (confirm('Cancel ' + d.number + '? The customer\'s link will show it as cancelled.')) api('doc_void', { id: d.id }).then(function () { viewDoc(); }).catch(function (e) { alert(e.message); }); };
      var pf = document.getElementById('payf'); if (pf) pf.onsubmit = function (e) {
        e.preventDefault(); var err = document.getElementById('perr'); errBox(err);
        api('pay_add', { id: d.id, payment: { amount: document.getElementById('p-amt').value, paid_on: document.getElementById('p-on').value, method: document.getElementById('p-m').value, reference: document.getElementById('p-ref').value } })
          .then(function () { return load(); }).then(viewDoc).catch(function (x) { errBox(err, x); });
      };
    }).catch(function (e) { app.innerHTML = '<p class="admin-error">' + esc(e.message) + '</p>'; });
  }

  // ---------- customers ----------
  function customers() {
    api('customers').then(function (j) {
      app.innerHTML = '<button class="inv-link inv-back" data-back>← Back</button><h1 style="font-size:1.3rem;margin:4px 0">Customers</h1><div class="inv-card"><ul class="inv-list">' +
        (j.customers.length ? j.customers.map(function (c) { return '<li><div class="inv-item" style="cursor:default"><span><b>' + esc(c.name) + '</b><small>' + esc([c.phone, c.email].filter(Boolean).join(' · ')) + ' · ' + c.docs + ' document' + (c.docs === 1 ? '' : 's') + '</small></span><span class="inv-amt">' + (c.phone ? '<a class="inv-link" href="' + esc(wa(c.phone, 'Hello ' + c.name.split(' ')[0] + ', ')) + '" target="_blank" rel="noopener">WhatsApp</a>' : '') + (c.docs ? '' : '<br><button class="inv-link inv-danger" data-cdel="' + c.id + '">Remove</button>') + '</span></div></li>'; }).join('') : '<li class="inv-muted">Customers are added when you make a quote or invoice.</li>') + '</ul></div>';
    }).catch(function (e) { app.innerHTML = '<p class="admin-error">' + esc(e.message) + '</p>'; });
  }

  // ---------- settings ----------
  function settings() {
    var b = state.me.business, k = b.bank || {};
    app.innerHTML = '<button class="inv-link inv-back" data-back>← Back</button><h1 style="font-size:1.3rem;margin:4px 0">Settings</h1>' + planLine() +
      '<form id="prof" class="inv-card"><h3>Your letterhead</h3><p class="inv-muted">This is what your customers see at the top of every quote, invoice and receipt.</p>' +
      '<label>Logo (PNG or JPG)</label>' + (b.logo_url ? '<img class="inv-logo" src="' + esc(b.logo_url) + '" alt="Your logo">' : '') + '<input id="logo" type="file" accept="image/png,image/jpeg,image/webp">' + (b.logo_url ? '<button type="button" class="inv-link inv-danger" id="nologo">Remove logo</button>' : '') +
      '<label for="s-name">Business name</label><input id="s-name" maxlength="80" value="' + esc(b.name) + '">' +
      '<label for="s-lh">Heading lines (name, address, phone, email: up to 5 lines)</label><textarea id="s-lh" rows="4">' + esc(b.letterhead) + '</textarea>' +
      '<label for="s-ft">Bottom line (optional, e.g. RC number)</label><input id="s-ft" maxlength="200" value="' + esc(b.footer) + '">' +
      '<h3 style="margin-top:16px">Where customers pay you</h3><div class="inv-row2"><div><label for="s-bank">Bank</label><input id="s-bank" maxlength="60" value="' + esc(k.bank || '') + '"></div><div><label for="s-acct">Account number</label><input id="s-acct" inputmode="numeric" maxlength="10" value="' + esc(k.number || '') + '"></div></div>' +
      '<label for="s-aname">Account name</label><input id="s-aname" maxlength="80" value="' + esc(k.name || '') + '">' +
      '<div class="inv-row2"><div><label for="s-vat">Default VAT %</label><input id="s-vat" inputmode="decimal" value="' + (b.vat_pct || '') + '" placeholder="0"></div><div><label for="s-email">Your email (optional)</label><input id="s-email" type="email" value="' + esc(b.email) + '"></div></div>' +
      '<label class="inv-check" style="display:flex;gap:8px;align-items:center;margin:6px 0 12px"><input type="checkbox" id="s-weekly"' + (b.weekly_email !== false ? ' checked' : '') + '> Weekly email: money received and who owes me (needs your email)</label>' +
      '<label for="s-terms">Terms on every document (optional)</label><textarea id="s-terms" rows="3" placeholder="e.g. 70% deposit to confirm, balance on delivery">' + esc(b.terms) + '</textarea>' +
      '<p id="serr" class="admin-error"></p><p id="sok" class="admin-status"></p><button class="btn btn--navy" type="submit" style="width:100%">Save</button></form>' +
      '<form id="psf" class="inv-card"><h3>Online payments (optional)</h3><p class="inv-muted">Connect <b>your own</b> Paystack account so customers can pay by card, transfer or USSD from the invoice link. The money goes straight to you. Paste your <b>secret key</b> from Paystack → Settings → API Keys &amp; Webhooks.</p>' +
      (b.paystack.connected ? '<p class="admin-status">Connected (' + esc(b.paystack.mode) + ' key ending ' + esc(b.paystack.end) + ')</p><button type="button" class="inv-link inv-danger" id="psoff">Disconnect</button>' : '<input id="pskey" autocomplete="off" spellcheck="false" placeholder="sk_live_…"><p id="pserr" class="admin-error"></p><button class="btn btn--outline" type="submit" style="width:100%">Connect Paystack</button>') + '</form>' +
      '<form id="pwf" class="inv-card"><h3>Change password</h3><label for="pw1">Current password</label><input id="pw1" type="password" autocomplete="current-password"><label for="pw2">New password</label><input id="pw2" type="password" autocomplete="new-password" minlength="8"><p id="pwerr" class="admin-error"></p><p id="pwok" class="admin-status"></p><button class="btn btn--outline" type="submit" style="width:100%">Change password</button></form>' +
      '<button class="btn btn--outline" id="logout" style="width:100%">Log out</button><p class="inv-muted" style="text-align:center;margin-top:16px">SIRRADDO Invoices by SIRRADDO GLOBAL LIMITED · <a href="/terms">Terms</a> · <a href="/privacy">Privacy</a></p>';
    document.getElementById('prof').onsubmit = function (e) {
      e.preventDefault(); var err = document.getElementById('serr'), ok = document.getElementById('sok'); errBox(err); ok.textContent = '';
      api('profile', { name: v('s-name'), letterhead: v('s-lh'), footer: v('s-ft'), email: v('s-email'), vat_pct: v('s-vat') || 0, weekly_email: document.getElementById('s-weekly').checked, terms: v('s-terms'), bank: { bank: v('s-bank'), number: v('s-acct'), name: v('s-aname') } })
        .then(function (j) { state.me.business = j.business; document.getElementById('biz-name').textContent = j.business.name; ok.textContent = 'Saved ✓'; }).catch(function (x) { errBox(err, x); });
    };
    document.getElementById('logo').onchange = function (e) {
      var f = e.target.files[0]; if (!f) return;
      shrink(f, 600).then(function (data) { return api('logo', { data: data, type: 'image/png' }); }).then(function (j) { state.me.business = j.business; settings(); }).catch(function (x) { alert(x.message); });
    };
    var nl = document.getElementById('nologo'); if (nl) nl.onclick = function () { api('logo', { data: '' }).then(function (j) { state.me.business = j.business; settings(); }); };
    document.getElementById('psf').onsubmit = function (e) {
      e.preventDefault(); var err = document.getElementById('pserr'); errBox(err);
      api('paystack', { key: v('pskey') }).then(function (j) { state.me.business = j.business; settings(); }).catch(function (x) { errBox(err, x); });
    };
    var po = document.getElementById('psoff'); if (po) po.onclick = function () { if (confirm('Disconnect Paystack? Customers will see bank transfer only.')) api('paystack', { key: '' }).then(function (j) { state.me.business = j.business; settings(); }); };
    document.getElementById('pwf').onsubmit = function (e) {
      e.preventDefault(); var err = document.getElementById('pwerr'), ok = document.getElementById('pwok'); errBox(err); ok.textContent = '';
      api('password', { current: v('pw1'), next: v('pw2') }).then(function (j) { token = j.token; try { localStorage.setItem(KEY, token); } catch (x) {} ok.textContent = 'Changed ✓ Other phones are logged out.'; }).catch(function (x) { errBox(err, x); });
    };
    document.getElementById('logout').onclick = logout;
  }
  function v(id) { var el = document.getElementById(id); return el ? el.value : ''; }
  // Logo: make it at most `max` px wide, as PNG (keeps a see-through background).
  function shrink(file, max) {
    return new Promise(function (ok, no) {
      var img = new Image(), url = URL.createObjectURL(file);
      img.onload = function () { var s = Math.min(1, max / img.width), c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); ok(c.toDataURL('image/png')); };
      img.onerror = function () { no(new Error('That picture could not be opened')); };
      img.src = url;
    });
  }

  // ---------- Pro ----------
  function proView() {
    var p = state.me.plan, b = state.me.business;
    app.innerHTML = '<button class="inv-link inv-back" data-back>← Back</button><h1 style="font-size:1.3rem;margin:4px 0">SIRRADDO Invoices Pro</h1>' +
      '<div class="inv-card"><ul><li>Unlimited invoices and quotes</li><li>No “Made with SIRRADDO Invoices” line on your documents</li><li>Everything else stays the same: your letterhead, receipts, online payments to your own account</li></ul>' +
      (p.pro ? '<p class="admin-status">You are on Pro until ' + dmy(p.until) + '. Paying again adds the time on top.</p>' : '') +
      '<label for="pro-email">Your email (for the Paystack receipt)</label><input id="pro-email" type="email" value="' + esc(b.email) + '">' +
      '<div class="inv-actions"><button class="btn btn--navy" data-pro="month">₦2,000 / month</button><button class="btn btn--gold" data-pro="year">₦20,000 / year<br><small>2 months free</small></button></div><p id="proerr" class="admin-error"></p></div>';
  }

  // ---------- one click handler for everything ----------
  app.addEventListener('click', function (e) {
    var t = e.target.closest('button, [data-go]'); if (!t) return;
    if (t.dataset.go) { e.preventDefault(); return go(t.dataset.go); }
    if (t.hasAttribute('data-back')) { state.doc = null; return load().then(function () { go('home'); }).catch(function () { go('home'); }); }
    if (t.dataset.new) return go('edit', { doc: null, newKind: t.dataset.new });
    if (t.dataset.tab) { state.tab = t.dataset.tab; return home(); }
    if (t.dataset.doc) return go('doc', { docId: Number(t.dataset.doc) });
    if (t.dataset.pro) {
      busy(t, true);
      return api('pro_start', { period: t.dataset.pro, email: v('pro-email') }).then(function (j) { location.href = j.url; }).catch(function (x) { errBox(document.getElementById('proerr'), x); busy(t, false); });
    }
    if (t.dataset.claimOk) {
      busy(t, true);
      return api('pay_add', { id: Number(t.dataset.cdoc), payment: { amount: plain(Number(t.dataset.amt)), method: 'transfer', claim_id: Number(t.dataset.claimOk) } }).then(load).then(home).catch(function (x) { alert(x.message); busy(t, false); });
    }
    if (t.dataset.claimNo) return api('claim_dismiss', { id: Number(t.dataset.claimNo) }).then(load).then(home);
    if (t.dataset.paydel) { if (confirm('Remove this payment? Its receipt will no longer open.')) api('pay_delete', { payment_id: Number(t.dataset.paydel) }).then(load).then(viewDoc).catch(function (x) { alert(x.message); }); return; }
    if (t.dataset.cdel) { api('customer_delete', { id: Number(t.dataset.cdel) }).then(customers); return; }
  });
  document.getElementById('auth').addEventListener('click', function (e) { if (e.target.dataset && e.target.dataset.go) { e.preventDefault(); } });

  // ---------- start ----------
  if (token) start('home'); else { setMode(new URLSearchParams(location.search).get('login') ? 'login' : 'signup'); showAuth(); }
})();
