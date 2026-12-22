// ⭐ "What stood out?" chips for SIRRADDO's review forms. After the stars: 4–5 → what they liked (shown with the review);
// 1–3 → what could be better (only we see it). Tapped chips add a matching question under the comment box, so people
// write in their own words; we never write review text for them. If the box is empty on Send, one friendly nudge,
// then it sends as it is. Keep the lists in step with api/_lib/review-tags.mjs.
(function () {
  'use strict';
  var LIKES = [['fast', '⚡ Fast delivery', 'How quickly did you get it?'], ['design', '🎨 Beautiful design', 'What did people say when they saw it?'],
    ['exact', '✅ Exactly what I wanted', 'What did you ask us for?'], ['easy', '💬 Easy to work with', 'How was asking for changes?'],
    ['value', '💰 Good value', ''], ['support', '🛠 Helpful support', 'How did we help you?'], ['results', '📈 More customers', 'What changed for your business?']];
  var BETTER = [['slow', 'Took too long'], ['expect', 'Not what I expected'], ['reach', 'Hard to reach'], ['changes', 'Changes were slow'], ['price', 'Price']];
  var CSS = '.rtag{margin:12px 0 4px}.rtag[hidden]{display:none}.rtag-q{font-weight:700;margin:0 0 8px;font-size:15px}.rtag-list{display:flex;flex-wrap:wrap;gap:8px}' +
    '.rtag-chip{font:inherit;font-size:14px;font-weight:600;min-height:40px;padding:8px 14px;border-radius:999px;border:1.5px solid #C8D0DC;background:#fff;color:#13254F;cursor:pointer;touch-action:manipulation}' +
    '.rtag-chip[aria-pressed=true]{background:#13254F;border-color:#13254F;color:#fff}.rtag-note{display:block;color:#5A6478;font-size:13px;margin-top:6px}' +
    '.rtag-hint{color:#5A6478;font-size:13.5px;margin:4px 0 8px}.rtag-hint[hidden]{display:none}' +
    'html.dark .rtag-chip,[data-theme=dark] .rtag-chip{background:transparent;color:#E8ECF4;border-color:#3A4560}html.dark .rtag-chip[aria-pressed=true],[data-theme=dark] .rtag-chip[aria-pressed=true]{background:#D9A21B;border-color:#D9A21B;color:#13254F}' +
    'html.dark .rtag-note,html.dark .rtag-hint,[data-theme=dark] .rtag-note,[data-theme=dark] .rtag-hint{color:#AEB7C8}';
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

  /** o: { anchor (put the chips after it), textarea, getStars(), only (list of like keys), question (default prompt) } */
  function mount(o) {
    if (!document.getElementById('rtag-css')) { var st = el('style'); st.id = 'rtag-css'; st.textContent = CSS; document.head.appendChild(st); }
    var wrap = el('div', 'rtag'), q = el('p', 'rtag-q'), list = el('div', 'rtag-list'), note = el('small', 'rtag-note', 'Only SIRRADDO sees these. Thank you for telling us.');
    wrap.hidden = true; wrap.setAttribute('role', 'group'); q.id = 'rtag-q' + Math.random().toString(36).slice(2, 7); wrap.setAttribute('aria-labelledby', q.id);
    wrap.appendChild(q); wrap.appendChild(list); wrap.appendChild(note);
    o.anchor.parentNode.insertBefore(wrap, o.anchor.nextSibling);
    var hint = el('p', 'rtag-hint'); hint.hidden = true; hint.setAttribute('aria-live', 'polite');
    o.textarea.parentNode.insertBefore(hint, o.textarea.nextSibling);
    var base = o.question || 'What did you order, and how did it help your business?';
    o.textarea.placeholder = base;
    var low = null, picked = [], nudged = false;
    function questions() {
      if (low) return 'What went wrong? We read every word and will put it right.';
      var qs = LIKES.filter(function (x) { return picked.indexOf(x[0]) !== -1 && x[2]; }).map(function (x) { return x[2]; }).slice(0, 2);
      return qs.length ? '💡 You could mention: ' + qs.join(' ') : '';
    }
    function update() { var t = questions(); hint.textContent = t; hint.hidden = !t; o.textarea.placeholder = low ? 'What could we have done better?' : base; }
    function build() {
      list.textContent = ''; picked = [];
      var items = low ? BETTER : LIKES.filter(function (x) { return !o.only || o.only.indexOf(x[0]) !== -1; });
      q.textContent = low ? 'What could we do better?' : 'What stood out? Tap all that apply';
      note.hidden = !low;
      items.forEach(function (x) {
        var b = el('button', 'rtag-chip', x[1]); b.type = 'button'; b.setAttribute('aria-pressed', 'false');
        b.addEventListener('click', function () {
          var i = picked.indexOf(x[0]);
          if (i === -1) { if (picked.length >= 4) return; picked.push(x[0]); } else picked.splice(i, 1);
          b.setAttribute('aria-pressed', String(i === -1)); update();
        });
        list.appendChild(b);
      });
      update();
    }
    function refresh() {
      var n = o.getStars(); if (!n) { wrap.hidden = true; return; }
      wrap.hidden = false; var l = n <= 3; if (l !== low) { low = l; build(); }
    }
    return {
      refresh: refresh,
      tags: function () { return picked.slice(); },
      set: function (keys) { refresh(); Array.prototype.forEach.call(list.children, function (b, i) { var items = low ? BETTER : LIKES.filter(function (x) { return !o.only || o.only.indexOf(x[0]) !== -1; }); var k = items[i][0]; if ((keys || []).indexOf(k) !== -1 && picked.indexOf(k) === -1) { picked.push(k); b.setAttribute('aria-pressed', 'true'); } }); update(); },
      /** True = stop and let them add words (shown once); the next Send goes through. */
      nudge: function (msgEl) {
        if (nudged || o.textarea.value.trim()) return false;
        nudged = true;
        msgEl.textContent = low ? 'Could you tell us in a few words what went wrong? It helps us put it right. Or tap Send again to send it as it is.'
          : 'Thank you! 🙏 One sentence in your own words helps other business owners decide. Add a few words, or tap Send again to send it as it is.';
        o.textarea.focus();
        return true;
      },
    };
  }
  window.SirReviewTags = { mount: mount, LIKES: LIKES, BETTER: BETTER };
})();
