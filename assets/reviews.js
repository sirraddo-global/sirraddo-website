// Client reviews on the Websites page: shows approved reviews of SIRRADDO and sends new ones (they wait for approval in admin).
(function () {
  var list = document.getElementById('rv-list'), sum = document.getElementById('rv-sum'), form = document.getElementById('rv-form');
  if (!list || !form) return;
  var msg = document.getElementById('rv-msg');
  var tags = window.SirReviewTags ? window.SirReviewTags.mount({ anchor: form.querySelector('.rv-pick'), textarea: document.getElementById('rv-text'),
    getStars: function () { var s = form.querySelector('input[name=stars]:checked'); return s ? +s.value : 0; } }) : null;
  if (tags) form.querySelectorAll('input[name=stars]').forEach(function (r) { r.addEventListener('change', tags.refresh); });
  function liked(x) {
    if (!x.liked || !x.liked.length) return null;
    var u = document.createElement('ul'); u.className = 'rv-tags'; u.setAttribute('aria-label', 'What they liked');
    x.liked.forEach(function (t) { var li = document.createElement('li'); li.textContent = t; u.appendChild(li); });
    return u;
  }
  function stars(n) {
    var s = document.createElement('span'); s.className = 'rv-stars'; s.setAttribute('aria-label', n + ' out of 5 stars');
    s.textContent = '★'.repeat(n); var off = document.createElement('span'); off.className = 'off'; off.textContent = '★'.repeat(5 - n); s.appendChild(off);
    return s;
  }
  fetch('/api/site?reviews=sirraddo').then(function (r) { return r.json(); }).then(function (j) {
    // No approved reviews yet: no heading, just the compact "Rate SIRRADDO" button.
    if (!j || !j.count) return;
    ['rv-eyebrow', 'reviews-title'].forEach(function (id) { var x = document.getElementById(id); if (x) x.hidden = false; });
    sum.hidden = false; sum.textContent = '';
    sum.appendChild(stars(Math.round(j.average)));
    var b = document.createElement('b'); b.textContent = ' ' + j.average.toFixed(1); sum.appendChild(b);
    sum.appendChild(document.createTextNode(' out of 5 from ' + j.count + ' review' + (j.count === 1 ? '' : 's')));
    j.list.slice(0, 9).forEach(function (x) {
      var f = document.createElement('figure'); f.className = 'card rv-card';
      f.appendChild(stars(x.stars));
      if (x.text) { var q = document.createElement('blockquote'); q.textContent = x.text; f.appendChild(q); }
      var lk = liked(x); if (lk) f.appendChild(lk);
      var c = document.createElement('figcaption');
      if (x.photo && /^https?:\/\//.test(x.photo)) { var im = document.createElement('img'); im.src = x.photo; im.alt = ''; im.loading = 'lazy'; im.className = 'rv-photo'; c.appendChild(im); }
      var who = document.createElement('span'); who.className = 'rv-who';
      var nm = document.createElement('b'); nm.textContent = x.name; who.appendChild(nm);
      if (x.business) { var bz = document.createElement('span'); bz.className = 'rv-biz'; bz.textContent = x.business; who.appendChild(bz); }
      if (x.client) { var v = document.createElement('span'); v.className = 'rv-verified'; v.textContent = '✓ Verified client'; who.appendChild(v); }
      c.appendChild(who); f.appendChild(c);
      list.appendChild(f);
    });
  }).catch(function () {});
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var s = form.querySelector('input[name=stars]:checked'), name = document.getElementById('rv-name').value.trim();
    if (!s) { msg.textContent = 'Please tap the stars to give a rating.'; return; }
    if (name.length < 2) { msg.textContent = 'Please write your name.'; return; }
    if (tags && tags.nudge(msg)) return;
    var btn = form.querySelector('button[type=submit]'); btn.disabled = true; msg.textContent = 'Sending…';
    fetch('/api/site?review=1', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ k: 'sirraddo', stars: +s.value, tags: tags ? tags.tags() : [], name: name, text: document.getElementById('rv-text').value, website: document.getElementById('rv-hp').value }) })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (x) {
        if (x.ok) { form.innerHTML = '<p class="rv-msg">Thank you! Your review will appear here once we have checked it.</p>'; }
        else { btn.disabled = false; msg.textContent = (x.j && x.j.error) || 'Sorry, that didn’t send.'; }
      }).catch(function () { btn.disabled = false; msg.textContent = 'No connection. Please try again.'; });
  });
})();
