// The do-it-yourself WhatsApp Business guide (/wa-guide?t=…): every finished text, step by step, with
// Copy buttons and where each goes in the app. Stuck on a step? One tap opens a WhatsApp chat with us
// that says which step. Ticks are kept on this phone only.
(function () {
  var t = new URLSearchParams(location.search).get('t') || '';
  var $ = function (id) { return document.getElementById(id); };
  var lead = $('wg-lead'), steps = $('wg-steps'), help = $('wg-help');
  var api = '/api/site?wa_form=' + encodeURIComponent(t) + '&guide=1';
  var waBase = ($('wg-wa').getAttribute('href') || '').split('?')[0];
  function el(tag, attrs, kids) { var e = document.createElement(tag); for (var k in attrs || {}) { if (k === 'text') e.textContent = attrs[k]; else if (k === 'class') e.className = attrs[k]; else e.setAttribute(k, attrs[k]); } (kids || []).forEach(function (c) { if (c) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); }); return e; }
  function fail(text) { lead.textContent = text; lead.className = 'rt-msg'; }
  if (!t) { fail('This link is missing its code. Please use the link we sent you on WhatsApp.'); return; }
  var store = {}; try { store = JSON.parse(localStorage.getItem('wg-done-' + t.split('.')[0]) || '{}'); } catch (e) { store = {}; }
  function keep() { try { localStorage.setItem('wg-done-' + t.split('.')[0], JSON.stringify(store)); } catch (e) { /* ticks are optional */ } }
  function copyBtn(text) {
    var b = el('button', { class: 'rt-btn rt-btn--light', type: 'button', text: 'Copy' });
    b.addEventListener('click', function () {
      var ok = function () { b.textContent = '✓ Copied'; setTimeout(function () { b.textContent = 'Copy'; }, 1500); };
      if (navigator.clipboard) navigator.clipboard.writeText(text).then(ok).catch(function () { window.prompt('Copy this', text); });
      else window.prompt('Copy this', text);
    });
    return b;
  }
  function part(label, text) { if (!text) return null; return el('div', { class: 'wg-part' }, [el('b', { text: label }), el('p', { class: 'wg-text', text: text }), el('div', { class: 'wg-row' }, [copyBtn(text)])]); }
  function step(n, title, where, kids) {
    var id = 's' + n, tick = el('input', { type: 'checkbox', 'aria-label': 'Done: ' + title }); tick.checked = Boolean(store[id]);
    tick.addEventListener('change', function () { store[id] = tick.checked; keep(); });
    var stuck = el('a', { class: 'rt-btn rt-btn--light', target: '_blank', rel: 'noopener', href: waBase + '?text=' + encodeURIComponent('Hello, I\'m stuck on step ' + n + ' (' + title + ') of my WhatsApp Business setup.'), text: '💬 Stuck on this step?' });
    return el('section', { class: 'wg-step' }, [el('h2', {}, [n + '. ' + title, el('label', { class: 'wg-done' }, [tick, 'Done'])]), el('p', { class: 'wg-where', text: '📍 ' + where })].concat(kids, [el('div', { class: 'wg-row' }, [stuck])]));
  }
  fetch(api).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); }).then(function (x) {
    if (!x.ok) { fail((x.j && x.j.error) || 'This link isn\'t valid.'); return; }
    var g = x.j, p = g.profile || {};
    if (!g.ready) { fail('Your setup isn\'t ready yet. We\'ll send you this link again when it is.'); return; }
    $('wg-title').textContent = 'Set up your WhatsApp Business' + (g.first ? ', ' + g.first : '');
    lead.textContent = 'Everything for ' + (g.business || 'your business') + ' is written for you. Open WhatsApp Business, follow each step, tap Copy and paste. It takes about 15 minutes.';
    help.hidden = false;
    var n = 0, list = [];
    list.push(step(++n, 'Business profile', 'In WhatsApp Business: ⋮ (top right) → Settings → Business tools → Business profile. Add your logo as the profile photo.', [
      part('Business name', p.name), part('Category (choose it from the list)', p.category), part('About', p.about), part('Description', p.description),
      part('Business hours', p.hours), part('Address', p.address), part('Email', p.email), part('Website', p.website)]));
    if ((g.catalogue || []).length) list.push(step(++n, 'Catalogue', 'Business tools → Catalogue → Add new item. Add a photo for each item, then paste the name, price and description.',
      g.catalogue.map(function (it, i) { return el('div', { class: 'wg-part' }, [el('b', { text: 'Item ' + (i + 1) }), part('Name', it.name), part('Price', it.price), part('Description', it.description)]); })));
    if (g.greeting) list.push(step(++n, 'Greeting message', 'Business tools → Greeting message → turn it on → Recipients: Everyone → paste the message → Save.', [part('Greeting message', g.greeting)]));
    if (g.away) list.push(step(++n, 'Away message', 'Business tools → Away message → turn it on → Schedule: Outside of business hours → paste the message → Save.', [part('Away message', g.away)]));
    if ((g.quick || []).length) list.push(step(++n, 'Quick replies', 'Business tools → Quick replies → + → paste the message, then the shortcut → Save. In any chat, type / to use one.',
      g.quick.map(function (q) { return el('div', { class: 'wg-part' }, [el('b', { text: '/' + q.shortcut }), part('Shortcut', q.shortcut), part('Message', q.message)]); })));
    if ((g.labels || []).length) list.push(step(++n, 'Labels', 'Chats tab → ⋮ → Labels → + New label. Make one for each:', g.labels.map(function (l) { return part('Label', l); })));
    list.push(step(++n, 'Your chat link', 'Business tools → Short link shows your link. Put it on your Instagram, Facebook and website. Your Scan to chat poster is in our WhatsApp chat.', [part('Message your link starts with (Short link → Default message)', g.link_text)]));
    list.forEach(function (s) { steps.appendChild(s); });
    steps.appendChild(el('p', { class: 'wd-hint', text: 'All done? Send us a message on WhatsApp and we\'ll check everything looks right.' }));
  }).catch(function () { fail('No connection. Please check your internet and reload.'); });
})();
