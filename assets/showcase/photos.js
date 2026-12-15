// 📸 Showcase sites: swap the drawings for the photos made for that sample business (Admin → Design samples),
// when there are some. <body data-set="fashion" data-photo-slots=".look,.piece .art">
(function () {
  var b = document.body, set = b && b.getAttribute('data-set'), sel = b && b.getAttribute('data-photo-slots');
  if (!set || !sel) return;
  fetch('/design-samples?photos=' + encodeURIComponent(set)).then(function (r) { return r.ok ? r.json() : { photos: [] }; }).then(function (j) {
    var list = (j && j.photos) || []; if (!list.length) return;
    function fill() {
      document.querySelectorAll(sel).forEach(function (slot, i) {
        if (slot.getAttribute('data-ph')) return;
        var svg = slot.querySelector('svg'); if (!svg) return;
        var img = document.createElement('img');
        img.src = list[i % list.length]; img.alt = ''; img.loading = i > 1 ? 'lazy' : 'eager';
        img.setAttribute('style', 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:50% 20%');
        if (getComputedStyle(slot).position === 'static') slot.style.position = 'relative';
        svg.replaceWith(img); slot.setAttribute('data-ph', '1');
      });
    }
    fill(); setTimeout(fill, 300); setTimeout(fill, 1200);
  }).catch(function () {});
})();
