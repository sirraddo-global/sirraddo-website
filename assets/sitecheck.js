// 🔎 Free website check (/website-check): the server measures the site; we show Passed / Needs work / Could not check,
// the suggested fixes from our price list, and "Continue on WhatsApp". The report HTML is built by the server with
// every value escaped.
(function () {
  'use strict';
  var form = document.getElementById('sc-form'); if (!form) return;
  var $ = function (id) { return document.getElementById(id); };
  var WA = 'https://wa.me/2348167550937';
  var p = new URLSearchParams(location.search).get('site'); if (p) $('sc-site').value = p.slice(0, 300);
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var err = $('sc-err'); err.textContent = '';
    if ($('sc-site').value.trim().length < 4) { err.textContent = 'Please type your website address.'; $('sc-site').focus(); return; }
    if ($('sc-name').value.trim().length < 2) { err.textContent = 'Please enter your name.'; $('sc-name').focus(); return; }
    if ($('sc-wa').value.replace(/\D/g, '').length < 10) { err.textContent = 'Please enter your WhatsApp number.'; $('sc-wa').focus(); return; }
    if ($('sc-ok').checked && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test($('sc-email').value.trim())) { err.textContent = 'Please type your email to get the report by email (or untick the box).'; $('sc-email').focus(); return; }
    var b = $('sc-go'); b.disabled = true; b.textContent = 'Checking… (up to a minute)';
    fetch('/api/lead', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
      action: 'site_check', site: $('sc-site').value, name: $('sc-name').value, contact: $('sc-wa').value,
      email: $('sc-ok').checked ? $('sc-email').value : '', emailOk: $('sc-ok').checked, website: $('sc-hp').value,
      consent: window.SirConsent ? window.SirConsent.value(form) : null, from: window.sirraddoFrom ? window.sirraddoFrom() : '' }) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'Something went wrong'); return j; }); })
      .then(function (j) {
        var box = $('sc-result'); box.innerHTML = '';
        if (!j.report) { box.textContent = 'Thank you! We will message you on WhatsApp.'; box.hidden = false; form.hidden = true; return; }
        var rep = document.createElement('div'); rep.className = 'sc-report'; rep.innerHTML = j.report; box.appendChild(rep);
        var note = document.createElement('p'); note.className = 'sq-note';
        note.textContent = 'Your reference: ' + (j.ref || 'saved') + '.' + (j.emailed ? ' We have emailed you this report.' : '');
        var row = document.createElement('div'); row.className = 'btn-row';
        var wa = document.createElement('a'); wa.className = 'btn btn--gold'; wa.target = '_blank'; wa.rel = 'noopener'; wa.textContent = '💬 Continue on WhatsApp'; wa.href = WA + '?text=' + encodeURIComponent(j.wa);
        var again = document.createElement('button'); again.type = 'button'; again.className = 'btn btn--outline'; again.textContent = 'Check another website';
        again.addEventListener('click', function () { box.hidden = true; form.hidden = false; $('sc-site').value = ''; $('sc-site').focus(); });
        row.appendChild(wa); row.appendChild(again);
        box.appendChild(note); box.appendChild(row);
        form.hidden = true; box.hidden = false; box.scrollIntoView({ block: 'start', behavior: 'smooth' });
      })
      .catch(function (x) { err.textContent = x.message + ' You can also WhatsApp us.'; })
      .then(function () { b.disabled = false; b.textContent = 'Check my website'; });
  });
})();
