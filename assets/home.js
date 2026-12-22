// Home page: approved reviews of SIRRADDO (the section stays hidden when there are none) and the seasonal pack card
// (the nearest season from the design samples settings; the Christmas card in the HTML shows if this can't load).
(function () {
  'use strict';
  var box = document.getElementById('home-reviews');
  if (box) fetch('/api/site?reviews=sirraddo').then(function (r) { return r.json(); }).then(function (j) {
    if (!j || !j.count || !(j.list || []).length) return;
    var list = document.getElementById('home-rv-list'), sum = document.getElementById('home-rv-sum');
    sum.textContent = '★ ' + Number(j.average).toFixed(1) + ' out of 5 from ' + j.count + ' review' + (j.count === 1 ? '' : 's');
    j.list.slice(0, 3).forEach(function (x) {
      var f = document.createElement('figure'); f.className = 'card rv-card';
      var st = document.createElement('span'); st.className = 'rv-stars'; st.setAttribute('aria-label', x.stars + ' out of 5 stars'); st.textContent = '★'.repeat(x.stars) + '☆'.repeat(5 - x.stars); f.appendChild(st);
      if (x.text) { var q = document.createElement('blockquote'); q.textContent = x.text; f.appendChild(q); }
      if (x.liked && x.liked.length) { var u = document.createElement('ul'); u.className = 'rv-tags'; u.setAttribute('aria-label', 'What they liked'); x.liked.forEach(function (t) { var li = document.createElement('li'); li.textContent = t; u.appendChild(li); }); f.appendChild(u); }
      var c = document.createElement('figcaption'); var b = document.createElement('b'); b.textContent = x.name; c.appendChild(b);
      if (x.business) c.appendChild(document.createTextNode(' · ' + x.business));
      f.appendChild(c); list.appendChild(f);
    });
    box.hidden = false;
  }).catch(function () {});
  var card = document.getElementById('season-card');
  if (card) fetch('/design-samples?season=1').then(function (r) { return r.json(); }).then(function (j) {
    if (!j || !j.title) return;
    card.href = j.link; document.getElementById('season-title').textContent = j.title;
    if (j.price) document.getElementById('season-price').textContent = '₦' + Number(j.price).toLocaleString('en-NG') + ' →';
    if (j.text) document.getElementById('season-text').textContent = j.text;
  }).catch(function () {});
})();
