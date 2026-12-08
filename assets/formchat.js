// 💬 Change with chat for the form-driven design tools (Design studio drafts and logos, QR posters, CV maker).
// Say what to change, or paste the customer's message; the AI changes the tool's settings and the tool redraws.
// Every chat change is kept as a version (↶ Undo / Restore). On phones the chat docks at the bottom, with the
// design above it; "▾ Minimise" leaves just the typing box.
(function () {
  function el(tag, attrs, kids) {
    var e = document.createElement(tag);
    if (attrs) for (var k in attrs) { if (attrs[k] == null) continue; if (k === 'text') e.textContent = attrs[k]; else if (k === 'class') e.className = attrs[k]; else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), attrs[k]); else e.setAttribute(k, attrs[k]); }
    (kids || []).forEach(function (c) { if (c != null) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return e;
  }
  // A setting backed by a form control: its type and options come from the control itself.
  function field(key, label, input, extra) {
    var tag = input.tagName, type = tag === 'SELECT' ? 'choice' : input.type === 'color' ? 'colour' : input.type === 'checkbox' ? 'yesno' : 'text';
    return Object.assign({
      key: key, label: label, type: type, max: Number(input.getAttribute('maxlength')) || undefined,
      options: type === 'choice' ? [].map.call(input.options, function (o) { return { value: o.value, text: o.textContent }; }) : undefined,
      get: function () { return type === 'yesno' ? input.checked : input.value; },
      set: function (v) {
        if (type === 'yesno') input.checked = !!v; else input.value = v;
        input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true }));
      }
    }, extra || {});
  }
  function shrink(file, max) {
    return new Promise(function (ok, bad) {
      var img = new Image(); img.onload = function () {
        var k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas');
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(img.src); ok(c.toDataURL('image/jpeg', 0.85));
      }; img.onerror = function () { bad(new Error('That picture could not be opened.')); }; img.src = URL.createObjectURL(file);
    });
  }
  function short(v) { v = typeof v === 'boolean' ? (v ? 'yes' : 'no') : String(v).replace(/\s+/g, ' '); return v.length > 60 ? v.slice(0, 57) + '…' : v; }

  // o: { api(body) → Promise, tool: 'Design studio', host: the tool's overlay, fields() → [field…], context() → text,
  //      after() → redraw, scrollTo: element to show above the chat on phones }. Returns the "💬 Change with chat" button.
  function button(o) {
    var S = { log: [], versions: [], panel: null };
    function snapshot() { var v = {}; o.fields().forEach(function (f) { v[f.key] = f.get(); }); return v; }
    function restore(vals) {
      var fs = o.fields();
      Object.keys(vals).forEach(function (k) { var f = fs.filter(function (x) { return x.key === k; })[0]; if (f && f.get() !== vals[k]) f.set(vals[k]); });
      if (o.after) o.after();
    }
    function open() {
      if (S.panel) { S.panel.querySelector('textarea').focus(); return; }
      var host = o.host || document.body;
      var log = el('div', { class: 'fc-log fc-more' }), vbox = el('div', { class: 'fc-versions fc-more' });
      var input = el('textarea', { rows: '2', maxlength: '3000', placeholder: o.placeholder || 'e.g. make the headline bigger · use green and gold · more modern · change the phone number to 08000000000' });
      var fb = el('input', { type: 'checkbox' }), ref = null, refChip = el('div', { class: 'asst-files' });
      var pick = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', hidden: true, onchange: function () {
        var f = pick.files[0]; pick.value = ''; if (!f) return;
        shrink(f, 1400).then(function (d) { ref = d; refChip.textContent = ''; refChip.appendChild(el('span', { class: 'asst-chip' }, [el('img', { src: d, alt: '' }), f.name, el('button', { type: 'button', text: '✕', 'aria-label': 'Remove picture', onclick: function () { ref = null; refChip.textContent = ''; } })])); })
          .catch(function (e) { refChip.textContent = e.message; });
      } });
      var send = el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: '✨ Change it' });
      var undo = el('button', { class: 'admin-btn', type: 'button', text: '↶ Undo', disabled: '' });
      var usage = el('span', { class: 'admin-meta fc-more' });
      var minBtn = el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '▾ Minimise', onclick: function () { var on = !S.panel.classList.contains('is-min'); S.panel.classList.toggle('is-min', on); minBtn.textContent = on ? '▴ Show chat' : '▾ Minimise'; } });
      var closeBtn = el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '✕', 'aria-label': 'Close chat', onclick: close });
      function drawLog() {
        log.textContent = '';
        S.log.forEach(function (e) {
          var d = el('div', { class: 'site-chat-item' }, [el('p', { class: 'asst-msg asst-msg--user', text: (e.feedback ? '📨 Customer: ' : '') + e.message })]);
          if (e.busy) d.appendChild(el('p', { class: 'admin-hint', text: '✨ Working on it…' }));
          if (e.error) d.appendChild(el('p', { class: 'admin-error', text: e.error }));
          if (e.understood != null) d.appendChild(el('p', { class: 'admin-meta', text: (e.lines.length ? '✓ ' : 'Nothing changed. ') + (e.understood || '') }));
          if (e.lines && e.lines.length) d.appendChild(el('ul', { class: 'admin-ai-list' }, e.lines.map(function (t) { return el('li', { text: t }); })));
          (e.not_done || []).forEach(function (t) { d.appendChild(el('p', { class: 'admin-hint', text: 'Not done: ' + t })); });
          log.appendChild(d);
        });
        log.scrollTop = log.scrollHeight;
      }
      function drawVersions() {
        vbox.textContent = ''; undo.disabled = S.versions.length < 2;
        if (S.versions.length < 2) return;
        vbox.appendChild(el('b', { text: '🕘 Versions' }));
        vbox.appendChild(el('ol', { class: 'site-chat-vlist', start: '0' }, S.versions.map(function (v, i) {
          return el('li', null, [v.label + ' ', i === S.versions.length - 1 ? el('span', { class: 'admin-meta', text: '(now)' }) : el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: 'Restore', onclick: function () {
            restore(v.vals); S.versions.push({ label: 'Back to ' + (i ? 'version ' + i : 'before chat'), vals: v.vals }); drawVersions();
          } })]);
        })));
      }
      undo.onclick = function () { if (S.versions.length < 2) return; S.versions.pop(); restore(S.versions[S.versions.length - 1].vals); drawVersions(); };
      send.onclick = function () {
        var text = input.value.trim(); if (text.length < 2) return;
        var fs = o.fields(), now = snapshot();
        if (!S.versions.length) S.versions.push({ label: 'Before chat changes', vals: now });
        var e = { message: text, feedback: fb.checked, busy: true }; S.log.push(e); input.value = ''; send.disabled = true; drawLog();
        o.api({ action: 'form_chat', tool: o.tool, message: text, feedback: e.feedback, image: ref, context: o.context ? o.context() : '',
          fields: fs.map(function (f) { return { key: f.key, label: f.label, type: f.type, value: f.get(), options: f.options, max: f.max }; }) }).then(function (j) {
          usage.textContent = 'Chat changes today: ' + j.usage.used + ' of ' + j.usage.limit;
          e.busy = false; e.understood = j.understood; e.not_done = j.not_done; e.lines = [];
          Object.keys(j.set || {}).forEach(function (k) {
            var f = fs.filter(function (x) { return x.key === k; })[0]; if (!f) return;
            f.set(j.set[k]);
            var opt = f.options && f.options.filter(function (x) { return String(x.value) === String(j.set[k]); })[0];
            e.lines.push(f.label + ' → ' + short(opt ? opt.text : j.set[k]));
          });
          if (e.lines.length) { if (o.after) o.after(); S.versions.push({ label: text.slice(0, 80), vals: snapshot() }); }
          drawLog(); drawVersions();
        }).catch(function (er) { e.busy = false; e.error = er.message || String(er); drawLog(); }).then(function () { send.disabled = false; });
      };
      input.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) send.click(); });
      S.panel = el('div', { class: 'fc-panel', role: 'dialog', 'aria-label': 'Change with chat' }, [
        el('div', { class: 'fc-top' }, [el('b', { text: '💬 Change with chat' }), minBtn, closeBtn]),
        el('p', { class: 'admin-hint fc-more fc-intro', text: 'Say what to change in plain words, or paste the customer\'s message. The design updates at once; ↶ Undo or restore any version. Nothing is sent to the customer.' }),
        log, input, refChip, pick,
        el('label', { class: 'admin-check fc-more' }, [fb, ' This is the customer\'s message']),
        el('div', { class: 'admin-actions' }, [send, undo, el('button', { class: 'admin-btn fc-more', type: 'button', text: '🖼 Reference', onclick: function () { pick.click(); } }), usage]),
        vbox]);
      host.appendChild(S.panel); host.classList.add('fc-chatting');
      if (o.scrollTo && window.innerWidth < 860) setTimeout(function () { try { o.scrollTo.scrollIntoView({ block: 'start' }); } catch (er) {} }, 50);
      drawLog(); drawVersions(); input.focus({ preventScroll: true });
    }
    function close() {
      if (!S.panel) return;
      var host = S.panel.parentNode; S.panel.remove(); S.panel = null; if (host) host.classList.remove('fc-chatting');
    }
    var b = el('button', { class: 'admin-btn fc-open', type: 'button', title: 'Change with chat', onclick: open }, ['💬 ', el('span', { class: 'fc-long', text: 'Change with chat' }), el('span', { class: 'fc-short', text: 'Chat' })]);
    b.chat = { open: open, close: close, state: S };
    return b;
  }
  window.SirFormChat = { button: button, field: field };
})();
