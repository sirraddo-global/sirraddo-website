/* 🛍 Product photos (Admin → Clients → an online store → 🛍 Product photos).
   Every product with its photo: ✨ AI studio photo (one matching style for the whole shop), 📷 upload, 🗑 remove.
   "Keep N per category" trims a long list. "✨ Make the missing ones" works through products a few at a time.
   Then "Update live site" republishes. Saved into the store's project form, so later publishes keep it. */
(function () {
  'use strict';
  function el(tag, attrs, kids) {
    var e = document.createElement(tag);
    if (attrs) for (var k in attrs) { if (attrs[k] == null) continue; if (k === 'text') e.textContent = attrs[k]; else if (k === 'class') e.className = attrs[k]; else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), attrs[k]); else e.setAttribute(k, attrs[k]); }
    (kids || []).forEach(function (c) { if (c != null) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return e;
  }
  function shrink(file, max) {
    return new Promise(function (ok, bad) {
      var i = new Image(); i.onload = function () {
        var k = Math.min(1, (max || 1400) / Math.max(i.width, i.height)), c = document.createElement('canvas');
        c.width = Math.round(i.width * k); c.height = Math.round(i.height * k); c.getContext('2d').drawImage(i, 0, 0, c.width, c.height);
        ok(c.toDataURL('image/webp', 0.86)); URL.revokeObjectURL(i.src);
      }; i.onerror = bad; i.src = URL.createObjectURL(file);
    });
  }
  var isAi = function (u) { return /\/ai-pictures\//.test(String(u || '')); };

  function open(o) {
    var r = o.request || {}, data = null, stop = false, busy = false;
    var wrap = el('div', { class: 'st-wrap', role: 'dialog', 'aria-label': 'Product photos' });
    var msg = el('p', { class: 'admin-hint', role: 'status' }), head = el('div', { class: 'sp-head' }), grid = el('div', { class: 'sp-grid' });
    var style = el('input', { maxlength: '200', placeholder: 'Optional: style for every photo, e.g. warm wooden table instead of grey' });
    function call(body) { return o.api(Object.assign({ id: r.id }, body)); }
    function load() { msg.textContent = 'Loading…'; return call({ action: 'sp_list' }).then(function (j) { data = j; draw(); msg.textContent = ''; }).catch(function (e) { msg.textContent = e.message || String(e); }); }
    function card(p) {
      var pic = p.photo ? el('img', { src: p.photo, alt: p.name, loading: 'lazy' }) : el('span', { class: 'sp-none', text: 'No photo' });
      var badge = p.photo ? el('small', { class: 'sp-badge' + (isAi(p.photo) ? ' is-ai' : ''), text: isAi(p.photo) ? '✨ AI' : '📷 Photo' }) : null;
      var ai = el('button', { class: 'admin-btn admin-btn--small admin-btn--primary', type: 'button', text: p.photo ? '✨ New AI photo' : '✨ AI photo' });
      var up = el('input', { type: 'file', accept: 'image/*', hidden: '' }), upBtn = el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '📷 Upload', onclick: function () { up.click(); } });
      var rm = el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '🗑', 'aria-label': 'Remove ' + p.name });
      var c = el('div', { class: 'sp-card', 'data-i': String(p.i) }, [el('div', { class: 'sp-pic' }, [pic, badge]), el('b', { text: p.name }), el('small', { class: 'admin-hint', text: [p.category, p.price].filter(Boolean).join(' · ') }), el('div', { class: 'sp-acts' }, [ai, upBtn, rm, up])]);
      ai.addEventListener('click', function () { one(p, c); });
      up.addEventListener('change', function () {
        var f = up.files && up.files[0]; if (!f) return; c.classList.add('is-busy');
        shrink(f, 1400).then(function (d) { return call({ action: 'sp_upload', i: p.i, data: d }); }).then(function (j) { data = j; draw(); msg.textContent = '📷 Photo saved for ' + p.name + '.'; })
          .catch(function (e) { c.classList.remove('is-busy'); msg.textContent = e.message || String(e); });
      });
      rm.addEventListener('click', function () {
        if (!confirm('Remove "' + p.name + '" from the store?')) return;
        call({ action: 'sp_remove', i: p.i }).then(function (j) { data = j; draw(); msg.textContent = 'Removed ' + p.name + '.'; }).catch(function (e) { msg.textContent = e.message || String(e); });
      });
      return c;
    }
    function one(p, c) {
      if (c) c.classList.add('is-busy');
      msg.textContent = '✨ Making a photo of ' + p.name + '… (about 20 seconds)';
      return call({ action: 'sp_ai', i: p.i, style: style.value.trim() }).then(function (j) { data = j; draw(); msg.textContent = '✨ New photo for ' + p.name + '. Not right? Tap ✨ New AI photo again.'; })
        .catch(function (e) { if (c) c.classList.remove('is-busy'); msg.textContent = (e.message || String(e)); throw e; });
    }
    function draw() {
      head.innerHTML = ''; grid.innerHTML = '';
      var ps = data.products || [], cats = data.categories || {};
      head.appendChild(el('p', { class: 'admin-hint', text: ps.length + ' products · ' + Object.keys(cats).map(function (k) { return k + ' ' + cats[k]; }).join(' · ') + ' · ✨ ' + data.ai + ' AI photos · ' + data.none + ' without a photo' }));
      var n = el('input', { type: 'number', min: '1', max: '100', value: '10', 'aria-label': 'Products to keep in each category', class: 'sp-n' });
      head.appendChild(el('div', { class: 'admin-actions sp-row' }, [el('span', { text: 'Keep' }), n, el('span', { text: 'per category' }),
        el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: 'Apply', onclick: function () {
          var k = Number(n.value) || 0; if (k < 1) return;
          if (!confirm('Keep the first ' + k + ' products of each category and remove the rest (with their photos)? This can\'t be undone.')) return;
          call({ action: 'sp_keep', n: k }).then(function (j) { data = j; draw(); msg.textContent = 'Removed ' + j.removed + ' products. ' + j.products.length + ' left.'; }).catch(function (e) { msg.textContent = e.message || String(e); });
        } })]));
      var replace = el('input', { type: 'checkbox' });
      var go = el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: '✨ Make AI photos for the rest', onclick: function () {
        if (busy) { stop = true; go.textContent = 'Stopping after this one…'; return; }
        var todo = (data.products || []).filter(function (p) { return replace.checked ? !isAi(p.photo) : !p.photo; });
        if (!todo.length) { msg.textContent = replace.checked ? 'Every product already has an AI photo.' : 'Every product has a photo. Tick "also replace" to swap drawings or old photos.'; return; }
        if (!confirm('Make ' + todo.length + ' AI photo' + (todo.length > 1 ? 's' : '') + ', one at a time? It uses AI picture credit. You can stop any time.')) return;
        busy = true; stop = false; go.textContent = '⏹ Stop';
        var done = 0;
        (function next(k) {
          if (stop || k >= todo.length) { busy = false; go.textContent = '✨ Make AI photos for the rest'; msg.textContent = '✨ Made ' + done + ' photo' + (done === 1 ? '' : 's') + '. Check them, redo any that look wrong, then tap Update live site.'; return; }
          var cur = (data.products || []).filter(function (p) { return p.name === todo[k].name; })[0] || todo[k];
          msg.textContent = '✨ ' + (k + 1) + ' of ' + todo.length + ': ' + cur.name + '…';
          one(cur, grid.querySelector('[data-i="' + cur.i + '"]')).then(function () { done++; next(k + 1); }).catch(function (e) {
            if (/limit|credit|busy|quota/i.test(e.message || '')) { busy = false; go.textContent = '✨ Make AI photos for the rest'; msg.textContent = 'Stopped: ' + e.message; return; }
            next(k + 1);
          });
        })(0);
      } });
      head.appendChild(el('div', { class: 'admin-actions sp-row' }, [go, el('label', { class: 'st-check' }, [replace, 'also replace drawings and old photos (keeps ✨ AI ones)'])]));
      head.appendChild(el('label', { class: 'st-field' }, [el('span', { text: 'Photo style (optional, the same for every product)' }), style]));
      ps.forEach(function (p) { grid.appendChild(card(p)); });
    }
    var pub = el('button', { class: 'admin-btn', type: 'button', text: '🌐 Update live site', onclick: function () {
      pub.disabled = true; msg.textContent = 'Publishing… (up to a minute)';
      o.api({ action: 'host_publish', id: r.id }).then(function () { msg.textContent = '✅ The live store is updated.'; }).catch(function (e) { msg.textContent = e.message || String(e); }).then(function () { pub.disabled = false; });
    } });
    wrap.appendChild(el('div', { class: 'st-box' }, [
      el('div', { class: 'st-top' }, [el('strong', { text: '🛍 Product photos · ' + (r.business || r.name || '') }), el('button', { class: 'admin-btn', type: 'button', text: '✕ Close', onclick: function () { stop = true; wrap.remove(); document.body.style.overflow = ''; } })]),
      el('div', { class: 'wk-scroll sp-scroll' }, [msg, head, grid, el('div', { class: 'admin-actions' }, [pub])]),
    ]));
    document.body.appendChild(wrap); document.body.style.overflow = 'hidden';
    load();
  }
  window.SirStorePhotos = { open: open };
})();
