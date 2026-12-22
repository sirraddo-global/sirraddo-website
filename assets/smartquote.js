// 🧮 Smart quote on /websites#quote: 4 questions → the matching package and price (from our price list), saved for
// our team, with "Continue on WhatsApp". Nothing is sent on WhatsApp until the visitor taps send there.
(function () {
  'use strict';
  var form = document.getElementById('sq-form'); if (!form) return;
  var $ = function (id) { return document.getElementById(id); };
  var WA = 'https://wa.me/2349011653172';
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var err = $('sq-err'); err.textContent = '';
    var need = ['sq-type', 'sq-need', 'sq-budget', 'sq-when'].filter(function (id) { return !$(id).value; });
    if (need.length) { err.textContent = 'Please answer the 4 questions.'; $(need[0]).focus(); return; }
    if ($('sq-name').value.trim().length < 2) { err.textContent = 'Please enter your name.'; $('sq-name').focus(); return; }
    if ($('sq-wa').value.replace(/\D/g, '').length < 10) { err.textContent = 'Please enter your WhatsApp number.'; $('sq-wa').focus(); return; }
    var b = $('sq-go'); b.disabled = true; b.textContent = 'Finding your package…';
    fetch('/api/lead', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
      action: 'smart_quote', type: $('sq-type').value, what: $('sq-what').value, need: $('sq-need').value, budget: $('sq-budget').value, when: $('sq-when').value,
      name: $('sq-name').value, contact: $('sq-wa').value, email: $('sq-email').value, website: $('sq-hp').value,
      consent: window.SirConsent ? window.SirConsent.value(form) : null, from: window.sirraddoFrom ? window.sirraddoFrom() : '' }) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'Something went wrong'); return j; }); })
      .then(function (j) {
        var box = $('sq-result'); box.innerHTML = '';
        if (!j.package) { box.textContent = 'Thank you! We will message you on WhatsApp.'; box.hidden = false; form.hidden = true; return; }
        var h = document.createElement('p'); h.className = 'sq-pick'; h.innerHTML = '';
        var b1 = document.createElement('b'); b1.textContent = j.package; h.appendChild(document.createTextNode('Our suggestion: ')); h.appendChild(b1); h.appendChild(document.createTextNode(' · ' + j.price));
        var why = document.createElement('p'); why.textContent = j.reason;
        var note = document.createElement('p'); note.className = 'sq-note'; note.textContent = 'Your reference: ' + (j.ref || 'saved') + '. The final price is confirmed on your written quote.';
        var row = document.createElement('div'); row.className = 'btn-row';
        var wa = document.createElement('a'); wa.className = 'btn btn--gold'; wa.target = '_blank'; wa.rel = 'noopener'; wa.textContent = '💬 Continue on WhatsApp'; wa.href = WA + '?text=' + encodeURIComponent(j.wa);
        var see = document.createElement('a'); see.className = 'btn btn--outline'; see.href = j.link; see.textContent = 'See what’s included';
        row.appendChild(wa); row.appendChild(see);
        // The price calculator below starts on the suggested package (Starter, Business or Online Store).
        var radio = [].slice.call(document.querySelectorAll('input[name=qc-pkg]')).filter(function (x) { return (x.getAttribute('data-label') || '').indexOf(j.package) === 0; })[0];
        if (radio) {
          radio.checked = true; radio.dispatchEvent(new Event('change', { bubbles: true }));
          var calc = document.createElement('a'); calc.className = 'btn btn--outline'; calc.href = '#qc-start'; calc.textContent = 'Add extras in the calculator ↓';
          calc.addEventListener('click', function (ev) { ev.preventDefault(); var q = document.querySelector('.qc'); if (q) q.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
          row.appendChild(calc);
        }
        [h, why, note, row].forEach(function (x) { box.appendChild(x); });
        form.hidden = true; box.hidden = false; box.scrollIntoView({ block: 'center', behavior: 'smooth' });
      })
      .catch(function (x) { err.textContent = x.message + ' You can also WhatsApp us.'; })
      .then(function () { b.disabled = false; b.textContent = 'Show my best package'; });
  });
})();
