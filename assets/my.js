// 👤 My SIRRADDO: sign in by email link; then each order with its status, payments, renewal and buttons. Buttons go
// through /my/go (the server checks the session and forwards), so no private link is ever in this page.
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var msg = $('my-msg'), box = $('my-orders');
  var q = new URLSearchParams(location.search);
  var notes = { expired: 'That sign-in link has expired or was already used. Please ask for a new one.', signin: 'Please sign in first.', notfound: 'That isn’t available for this order. WhatsApp us if you need it.' };
  Object.keys(notes).forEach(function (k) { if (q.get(k)) say(notes[k]); });
  if (location.search) history.replaceState(null, '', '/my');
  function say(t) { msg.textContent = t; msg.hidden = !t; }
  function h(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function btn(label, href, cls) { var a = h('a', 'btn ' + (cls || 'btn--outline'), label); a.href = href; if (/^https:/.test(href)) { a.target = '_blank'; a.rel = 'noopener'; } return a; }
  function go(id, to) { return '/my/go?id=' + id + '&to=' + to; }
  function showSignin() { $('my-signin').hidden = false; box.hidden = true; }
  function load() {
    fetch('/api/portal', { credentials: 'same-origin' }).then(function (r) { if (r.status === 401) { showSignin(); return null; } return r.json(); }).then(function (j) {
      if (!j) return;
      box.innerHTML = ''; box.hidden = false; $('my-signin').hidden = true;
      var top = h('div', 'my-top'); top.appendChild(h('p', null, 'Signed in as ' + j.email));
      var out = h('button', 'btn btn--outline', 'Sign out'); out.type = 'button';
      out.addEventListener('click', function () { fetch('/api/portal', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"action":"signout"}' }).then(function () { location.href = '/my'; }); });
      top.appendChild(out); box.appendChild(top);
      if (!j.orders.length) { box.appendChild(h('p', 'lead', 'No orders found for this email yet. If you’ve just ordered, give us a little time, or WhatsApp us.')); return; }
      j.orders.forEach(function (o) {
        var c = h('article', 'my-card');
        c.appendChild(h('h2', null, o.what + (o.business ? ' · ' + o.business : '')));
        c.appendChild(h('p', 'my-ref', 'Order ' + o.ref + ' · ' + o.stage));
        var dl = h('dl');
        function row(k, v) { if (!v) return; var d = h('div'); d.appendChild(h('dt', null, k)); d.appendChild(h('dd', null, v)); dl.appendChild(d); }
        if (o.total) row('Payment', o.paidUp ? 'Paid in full (' + o.total + ')' : 'Paid ' + o.paid + ' of ' + o.total + (o.balance ? ' · balance ' + o.balance : ''));
        if (o.renewal) row('Domain & hosting renewal', new Date(o.renewal + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) + (o.renewalAmount ? ' · ' + o.renewalAmount : ''));
        if (o.website) row('Website', o.website.replace(/^https?:\/\//, '').replace(/\/$/, ''));
        c.appendChild(dl);
        var acts = h('div', 'btn-row');
        if (o.can.manage) acts.appendChild(btn(o.what === 'Online Store' ? 'Manage my store' : 'Manage my website', go(o.id, 'manage'), 'btn--gold'));
        if (o.can.preview) acts.appendChild(btn('See my preview', go(o.id, 'preview')));
        if (o.can.track) acts.appendChild(btn('Track my order', go(o.id, 'track'), 'btn--gold'));
        if (o.can.change) acts.appendChild(btn('Request a change', go(o.id, 'change')));
        if (o.can.invoice) acts.appendChild(btn('Invoice and payments', go(o.id, 'invoice')));
        if (o.website) acts.appendChild(btn('Open my website', o.website));
        if (o.can.review) acts.appendChild(btn('⭐ Leave a review', go(o.id, 'review')));
        acts.appendChild(btn('💬 WhatsApp us', o.wa, 'btn--wa'));
        c.appendChild(acts);
        if (o.revoked) c.appendChild(h('p', 'sq-note', 'Your Manage link is switched off. WhatsApp us for a new one.'));
        if (o.can.newManage) {
          var nm = h('button', 'my-link', 'Lost your Manage link? Email me a new one'); nm.type = 'button';
          var nmOut = h('p', 'sq-note');
          nm.addEventListener('click', function () {
            if (!window.confirm('Email you a new Manage link? Your old link will stop working.')) return;
            nm.disabled = true;
            fetch('/api/portal', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'new_manage', id: o.id }) })
              .then(function (r) { return r.json(); }).then(function (k) { nmOut.textContent = k.note || k.error; }).catch(function () { nmOut.textContent = 'Something went wrong. Please WhatsApp us.'; })
              .then(function () { nm.disabled = false; });
          });
          c.appendChild(nm); c.appendChild(nmOut);
        }
        if (o.changes.length) {
          var d = h('details', 'my-changes'); d.appendChild(h('summary', null, 'Your change requests (' + o.changes.length + ')'));
          var ul = h('ul'); o.changes.forEach(function (x) { ul.appendChild(h('li', null, x.status + ': ' + x.text)); }); d.appendChild(ul); c.appendChild(d);
        }
        box.appendChild(c);
      });
    }).catch(function () { say('We couldn’t load your orders. Please try again.'); });
  }
  $('my-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var err = $('my-err'); err.textContent = '';
    var em = $('my-email').value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) { err.textContent = 'Please type the email on your order.'; $('my-email').focus(); return; }
    var b = $('my-go'); b.disabled = true;
    fetch('/api/portal', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'signin', email: em, website: $('my-hp').value }) })
      .then(function (r) { return r.json(); }).then(function (j) { if (j.error) err.textContent = j.error; else { say(j.note); $('my-form').hidden = true; } })
      .catch(function () { err.textContent = 'Something went wrong. Please try again.'; }).then(function () { b.disabled = false; });
  });
  load();
})();
