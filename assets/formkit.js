/* Order forms (design, services, the website brief): the same two helpers as the WhatsApp details form.
   SirRequired.mount(form, button)  boxes marked * must be filled; Send stays grey until they are, with a list
                                    of what's left (each item jumps to its box). Fields that are hidden don't count.
   SirImprove.mount(opts)           ✨ Check and improve my answers: better wording for what they typed (every fact
                                    kept), "Yours / Suggested" with Use this or Keep mine, plus tips. */
(function () {
  'use strict';
  function el(tag, attrs, kids) {
    var e = document.createElement(tag);
    for (var k in attrs || {}) { if (attrs[k] == null) continue; if (k === 'text') e.textContent = attrs[k]; else if (k === 'class') e.className = attrs[k]; else e.setAttribute(k, attrs[k]); }
    (kids || []).forEach(function (c) { if (c) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return e;
  }
  // A box counts unless it (or a box around it) is hidden for the chosen service.
  function shown(node) { return node && !node.closest('[hidden]') && node.type !== 'hidden'; }
  function labelFor(form, input) {
    var l = input.id ? (form.querySelector('label[for="' + input.id + '"]') || document.querySelector('label[for="' + input.id + '"]')) : null;
    if (l || input.closest('label')) return l || input.closest('label');
    // A box whose label was replaced (e.g. the service picker): the field's own heading.
    var f = input.closest('.field'); return f ? f.querySelector('label, legend, .ds-label, h3') : null;
  }
  function labelText(form, input) {
    var l = labelFor(form, input), t = l ? l.textContent : (input.getAttribute('aria-label') || input.name || input.id || 'This box');
    return t.replace(/\*/g, '').replace(/\(.*?\)/g, '').replace(/\s+/g, ' ').trim();
  }

  // ---------- * required ----------
  function mountRequired(form, button, opts) {
    opts = opts || {};
    if (!form || !button || form.dataset.reqMounted) return null;
    form.dataset.reqMounted = '1';
    var list = el('div', { class: 'fk-left', role: 'status', 'aria-live': 'polite' });
    button.parentNode.insertBefore(list, button);
    if (opts.legend !== false) form.insertBefore(el('p', { class: 'fk-legend' }, ['Boxes marked ', el('abbr', { class: 'fk-req', title: 'required', text: '*' }), ' must be filled before you can send.']), form.firstChild);
    var busy = false;
    function fields() { return Array.prototype.filter.call(form.querySelectorAll('input[required], select[required], textarea[required]'), function (i) { return shown(i) && i.type !== 'hidden'; }); }
    function mark() {
      fields().forEach(function (i) {
        var l = labelFor(form, i); if (!l || l.querySelector('.fk-req')) return;
        l.appendChild(el('abbr', { class: 'fk-req', title: 'required', text: ' *' })); i.setAttribute('aria-required', 'true');
      });
    }
    function empty(i) { return i.type === 'checkbox' ? !i.checked : !String(i.value || '').trim() || (i.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(i.value.trim())); }
    function check() {
      if (busy) return;
      mark();
      var miss = fields().filter(empty);
      if (!button.dataset.sending) button.disabled = miss.length > 0;
      list.innerHTML = '';
      if (!miss.length) { list.className = 'fk-left'; return; }
      list.className = 'fk-left is-todo';
      list.appendChild(el('span', { class: 'fk-must', text: 'To send, fill the boxes marked *:' }));
      var ul = el('ul');
      miss.forEach(function (i) {
        var b = el('button', { type: 'button', class: 'fk-jump', text: labelText(form, i) });
        b.addEventListener('click', function () { i.scrollIntoView({ behavior: 'smooth', block: 'center' }); setTimeout(function () { i.focus({ preventScroll: true }); }, 300); });
        ul.appendChild(el('li', {}, [b]));
      });
      list.appendChild(ul);
    }
    form.addEventListener('input', check); form.addEventListener('change', check);
    // Fields appear and disappear with the chosen service.
    if (window.MutationObserver) new MutationObserver(function () { busy = true; setTimeout(function () { busy = false; check(); }, 0); }).observe(form, { subtree: true, attributes: true, attributeFilter: ['hidden', 'required', 'style', 'class'] });
    check();
    return { check: check };
  }

  // ---------- ✨ Check and improve my answers ----------
  // opts: { anchor: node to put the button before, fields: () => [{key, label, input, max}], context: () => ({service, business}) }
  function mountImprove(opts) {
    if (!opts || !opts.anchor || opts.anchor.dataset.fkImprove) return null;
    opts.anchor.dataset.fkImprove = '1';
    var btn = el('button', { type: 'button', class: 'btn btn--outline fk-improve-btn', text: '✨ Check and improve my answers' });
    var msg = el('p', { class: 'fk-hint', role: 'status' }), box = el('div', { class: 'fk-suggs' });
    var wrap = el('div', { class: 'fk-improve' }, [btn, msg, box]);
    opts.anchor.parentNode.insertBefore(wrap, opts.anchor);
    btn.addEventListener('click', function () {
      var fs = (opts.fields() || []).filter(function (f) { return f.input && (opts.all || shown(f.input)) && String(f.input.value || '').trim().length >= 3; });
      if (!fs.length) { msg.textContent = 'Fill in some answers first, then tap here to check them.'; return; }
      var ctx = opts.context ? opts.context() : {};
      btn.disabled = true; msg.textContent = 'Checking your answers…'; box.innerHTML = '';
      fetch('/api/order', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'improve', service: ctx.service || '', business: ctx.business || '',
        fields: fs.map(function (f) { return { key: f.key, label: f.label, value: f.input.value, max: f.max || Number(f.input.maxLength) || 1500 }; }) }) })
        .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
        .then(function (x) {
          if (!x.ok) { msg.textContent = (x.j && x.j.error) || 'The assistant isn\'t available right now.'; return; }
          var n = 0;
          fs.forEach(function (f) {
            var now = (x.j.suggest || {})[f.key]; if (!now) return; n++;
            var c = el('div', { class: 'fk-sugg' }, [el('b', { text: f.label }), el('p', { class: 'fk-was', text: 'Yours: ' + f.input.value }), el('p', { class: 'fk-new', text: 'Suggested: ' + now })]);
            var use = el('button', { type: 'button', class: 'btn btn--gold', text: 'Use this' }), keep = el('button', { type: 'button', class: 'btn btn--outline', text: 'Keep mine' });
            use.addEventListener('click', function () { f.input.value = now; f.input.dispatchEvent(new Event('input', { bubbles: true })); f.input.dispatchEvent(new Event('change', { bubbles: true })); c.remove(); left(); });
            keep.addEventListener('click', function () { c.remove(); left(); });
            c.appendChild(el('div', { class: 'fk-row' }, [use, keep])); box.appendChild(c);
          });
          var tips = x.j.tips || [];
          if (tips.length) box.appendChild(el('div', { class: 'fk-sugg' }, [el('b', { text: 'Also worth adding' }), el('ul', { class: 'fk-tips' }, tips.map(function (t) { return el('li', { text: t }); }))]));
          function left() { if (!box.querySelector('.fk-row')) msg.textContent = '✅ Done. Your answers are ready to send.'; }
          msg.textContent = n ? n + ' suggestion' + (n > 1 ? 's' : '') + ' to make it stronger. Tap "Use this" or keep yours.' : (tips.length ? 'Your wording is good. A few things you could add:' : '✅ Your answers look good.');
        }).catch(function () { msg.textContent = 'No connection. Please try again.'; })
        .then(function () { btn.disabled = false; });
    });
    return wrap;
  }
  window.SirRequired = { mount: mountRequired };
  window.SirImprove = { mount: mountImprove, labelText: labelText };
})();
