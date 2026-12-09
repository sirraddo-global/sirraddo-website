/* /my-data: a data request (see, correct or delete my data; stop marketing). Answered in admin → Settings → Data protection. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var f = $('dr-form'); if (!f) return;
  f.addEventListener('submit', function (e) {
    e.preventDefault();
    var b = $('dr-go'); b.disabled = true; $('dr-err').textContent = '';
    fetch('/api/policy', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'data_request', kind: $('dr-kind').value, details: $('dr-details').value, name: $('dr-name').value, contact: $('dr-contact').value, email: $('dr-email').value, website: $('dr-hp').value }) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'Something went wrong.'); return j; }); })
      .then(function (j) {
        f.textContent = '';
        var p = document.createElement('p'); p.className = 'lead';
        p.textContent = '\u2705 Received. Your request number is ' + (j.ref || '') + '. We will answer by ' + (j.due ? new Date(j.due + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : 'the due date') + '.';
        f.appendChild(p);
      })
      .catch(function (er) { $('dr-err').textContent = er.message; b.disabled = false; });
  });
})();
