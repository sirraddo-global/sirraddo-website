/* 💬 WhatsApp Business setup kit (Admin → a WhatsApp Business setup order → 💬 Setup kit).
   Everything the service includes, step by step as you do it on the call with the customer: profile,
   catalogue, greeting and away messages, quick replies, labels, chat link + QR poster, and the handover
   message. The AI drafts the texts from the order; every part has a Copy button and a "where in the app" hint. */
(function () {
  'use strict';
  function el(tag, attrs, kids) {
    var e = document.createElement(tag);
    if (attrs) for (var k in attrs) { if (attrs[k] == null) continue; if (k === 'text') e.textContent = attrs[k]; else if (k === 'class') e.className = attrs[k]; else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), attrs[k]); else e.setAttribute(k, attrs[k]); }
    (kids || []).forEach(function (c) { if (c != null) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return e;
  }
  function copy(text, btn) {
    var done = function () { var t = btn.textContent; btn.textContent = '✓ Copied'; setTimeout(function () { btn.textContent = t; }, 1400); };
    (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(done).catch(function () { window.prompt('Copy this', text); });
  }
  var LIM = { about: 139, description: 512, greeting: 1000, away: 1000, shortcut: 25, reply: 1000, item_name: 60, item_desc: 300, label: 20 };
  var CATS = ['Automotive service', 'Beauty, cosmetic & personal care', 'Clothing and apparel', 'Education', 'Entertainment', 'Event planning and service', 'Finance and banking', 'Food and grocery', 'Public service', 'Hotel and lodging', 'Medical and health', 'Non-profit', 'Professional services', 'Shopping and retail', 'Travel and transportation', 'Restaurant', 'Other'];
  var STEPS = [['profile', '1. Business profile', 'WhatsApp Business → ⋮ → Settings → Business tools → Business profile. Add the logo as the profile photo.'],
    ['catalogue', '2. Catalogue', 'Business tools → Catalogue → Add new item. One photo per item (their photos or our designs).'],
    ['greeting', '3. Greeting message', 'Business tools → Greeting message → turn on → Send to: Everyone.'],
    ['away', '4. Away message', 'Business tools → Away message → turn on → Schedule: Outside of business hours.'],
    ['quick', '5. Quick replies', 'Business tools → Quick replies → + . In a chat they type / to use one.'],
    ['labels', '6. Labels', 'Chats tab → ⋮ → Labels → + New label.'],
    ['link', '7. Chat link and QR poster', 'Business tools → Short link shows WhatsApp\'s own link too. Make the QR poster with the link below.'],
    ['handover', '8. Handover message', 'Send it with the QR poster when everything is done.']];

  function open(o) {
    var r = o.request || {}, kit = null, phone = o.phone || '', saveT = null;
    var wrap = el('div', { class: 'st-wrap', role: 'dialog', 'aria-label': 'WhatsApp setup kit' });
    var msg = el('p', { class: 'admin-hint', role: 'status' });
    var body = el('div', { class: 'wk-body' });
    function blank() { return { profile: { name: o.business || '', category: '', about: '', description: '', hours: '', address: '', email: r.email || '', website: '' }, catalogue: [], greeting: '', away: '', quick: [], labels: ['New customer', 'Pending payment', 'Paid', 'Delivered'], link_text: 'Hello, I would like to make an order', done: {} }; }
    function save() { clearTimeout(saveT); saveT = setTimeout(function () { o.api({ action: 'wa_kit_save', id: r.id, kit: kit }).then(function () { msg.textContent = 'Saved ✓'; }).catch(function (e) { msg.textContent = e.message || String(e); }); }, 700); }
    function counter(input, max) { var c = el('small', { class: 'wk-count' }); function up() { var n = input.value.length; c.textContent = n + ' / ' + max; c.className = 'wk-count' + (n > max ? ' is-over' : ''); } input.addEventListener('input', up); up(); return c; }
    function copyBtn(get) { var b = el('button', { class: 'admin-btn wk-copy', type: 'button', text: 'Copy' }); b.addEventListener('click', function () { copy(get(), b); }); return b; }
    // One text box bound to kit[path]: label, copy button, counter.
    function box(label, obj, key, max, rows) {
      var i = rows ? el('textarea', { rows: String(rows), maxlength: String(max + 200) }) : el('input', { maxlength: String(max + 50) });
      i.value = obj[key] || ''; i.addEventListener('input', function () { obj[key] = i.value; save(); refreshHand(); });
      return el('label', { class: 'st-field' }, [el('span', { class: 'wk-lab' }, [label, copyBtn(function () { return i.value; })]), i, max ? counter(i, max) : null]);
    }
    function section(step, kids) {
      var tick = el('input', { type: 'checkbox' }); tick.checked = Boolean(kit.done[step[0]]);
      tick.addEventListener('change', function () { if (tick.checked) kit.done[step[0]] = true; else delete kit.done[step[0]]; sec.classList.toggle('is-done', tick.checked); save(); });
      var sec = el('section', { class: 'wk-sec' + (tick.checked ? ' is-done' : '') }, [
        el('div', { class: 'wk-head' }, [el('h3', { text: step[1] }), el('label', { class: 'st-check' }, [tick, 'Done'])]),
        el('p', { class: 'admin-hint', text: '📍 ' + step[2] })].concat(kids));
      return sec;
    }
    function rows(listKey, make, add, addText) {
      var holder = el('div', { class: 'wk-rows' });
      function draw() { holder.innerHTML = ''; kit[listKey].forEach(function (x, i) { holder.appendChild(make(x, i, function () { kit[listKey].splice(i, 1); save(); draw(); refreshHand(); })); }); }
      draw();
      return [holder, el('button', { class: 'admin-btn', type: 'button', text: addText, onclick: function () { kit[listKey].push(add()); save(); draw(); } })];
    }
    var handBox = el('textarea', { rows: '12' }), linkOut = el('p', { class: 'wk-link' });
    function link() { return phone ? 'https://wa.me/' + phone : ''; }
    function preLink() { return link() && kit.link_text ? link() + '?text=' + encodeURIComponent(kit.link_text) : ''; }
    function handover() {
      var p = kit.profile, first = String(r.name || '').split(' ')[0] || 'there', q = kit.quick.filter(function (x) { return x.shortcut; });
      return ['Hello ' + first + ', your WhatsApp Business is set up ✅', '', 'What we set up:',
        '• Business profile' + (p.name ? ': ' + p.name + (p.category ? ' (' + p.category + ')' : '') : ''),
        kit.catalogue.length ? '• Catalogue: ' + kit.catalogue.length + ' item' + (kit.catalogue.length > 1 ? 's' : '') : null,
        kit.greeting ? '• Greeting message for new chats' : null, kit.away ? '• Away message outside your opening hours' : null,
        q.length ? '• Quick replies: in any chat type / then ' + q.slice(0, 4).map(function (x) { return '/' + x.shortcut; }).join(', ') + (q.length > 4 ? ' and more' : '') : null,
        kit.labels.length ? '• Labels to sort your chats: ' + kit.labels.join(', ') : null, '',
        link() ? 'Your chat link (put it on your Instagram, Facebook and website): ' + link() : null,
        preLink() ? 'Link that opens a chat with an order message ready: ' + preLink() : null,
        'Your "Scan to chat" QR poster is attached.', '',
        'Tips: reply within an hour during opening hours, keep catalogue prices up to date, and post on your WhatsApp Status a few times a week.'].filter(function (x) { return x !== null; }).join('\n');
    }
    function refreshHand() { if (!handBox.dataset.edited) handBox.value = handover(); linkOut.textContent = (link() || 'Add their WhatsApp number above') + (preLink() ? '\n' + preLink() : ''); warn(); }
    var warnP = el('p', { class: 'admin-hint wk-warn' });
    function warn() { var s = JSON.stringify(kit); var n = (s.match(/\[[^\]"]{2,60}\]/g) || []).length; warnP.textContent = n ? '⚠️ ' + n + ' part' + (n > 1 ? 's' : '') + ' in [square brackets] to fill in with the customer (e.g. account number, delivery fee).' : ''; }
    function draw() {
      body.innerHTML = ''; handBox.dataset.edited = '';
      var p = kit.profile, cat = el('select', null, [el('option', { value: '', text: 'Choose…' })].concat(CATS.map(function (c) { return el('option', { value: c, text: c }); })));
      cat.value = p.category || ''; cat.addEventListener('change', function () { p.category = cat.value; save(); refreshHand(); });
      var ph = el('input', { value: phone, inputmode: 'tel', placeholder: '2348012345678' }); ph.addEventListener('input', function () { var d = ph.value.replace(/\D/g, ''); phone = d.charAt(0) === '0' ? '234' + d.slice(1) : d; refreshHand(); });
      handBox.addEventListener('input', function () { handBox.dataset.edited = '1'; });
      body.appendChild(warnP);
      body.appendChild(section(STEPS[0], [box('Business name (exactly as on their sign)', p, 'name', 75), el('label', { class: 'st-field' }, [el('span', { text: 'Category' }), cat]),
        box('About', p, 'about', LIM.about, 2), box('Description', p, 'description', LIM.description, 5), box('Business hours', p, 'hours', 160), box('Address (or leave empty)', p, 'address', 200),
        box('Email', p, 'email', 120), box('Website or Instagram', p, 'website', 160)]));
      body.appendChild(section(STEPS[1], rows('catalogue', function (x, i, del) {
        return el('div', { class: 'wk-row' }, [box('Item ' + (i + 1), x, 'name', LIM.item_name), box('Price', x, 'price', 40), box('Description', x, 'description', LIM.item_desc, 2), el('button', { class: 'admin-btn', type: 'button', text: 'Remove', onclick: del })]);
      }, function () { return { name: '', price: '', description: '' }; }, '+ Add item')));
      body.appendChild(section(STEPS[2], [box('Greeting message', kit, 'greeting', LIM.greeting, 4)]));
      body.appendChild(section(STEPS[3], [box('Away message', kit, 'away', LIM.away, 3)]));
      body.appendChild(section(STEPS[4], rows('quick', function (x, i, del) {
        return el('div', { class: 'wk-row' }, [box('Shortcut (/' + (x.shortcut || '…') + ')', x, 'shortcut', LIM.shortcut), box('Message', x, 'message', LIM.reply, 3), el('button', { class: 'admin-btn', type: 'button', text: 'Remove', onclick: del })]);
      }, function () { return { shortcut: '', message: '' }; }, '+ Add quick reply')));
      var labs = el('input', { value: kit.labels.join(', ') }); labs.addEventListener('input', function () { kit.labels = labs.value.split(',').map(function (s) { return s.trim().slice(0, LIM.label); }).filter(Boolean).slice(0, 10); save(); refreshHand(); });
      body.appendChild(section(STEPS[5], [el('label', { class: 'st-field' }, [el('span', { text: 'Labels (comma between them)' }), labs])]));
      body.appendChild(section(STEPS[6], [el('label', { class: 'st-field' }, [el('span', { text: 'Their WhatsApp number' }), ph]), box('Message the link starts with', kit, 'link_text', 200),
        linkOut, el('div', { class: 'admin-actions' }, [copyBtn(function () { return link(); }), o.qr ? el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: '📱 Make the QR poster', onclick: function () { o.qr({ link: link(), business: kit.profile.name }); } }) : null])]));
      var num = phone;
      body.appendChild(section(STEPS[7], [el('label', { class: 'st-field' }, [el('span', { class: 'wk-lab' }, ['Message to the customer', copyBtn(function () { return handBox.value; })]), handBox]),
        el('div', { class: 'admin-actions' }, [el('a', { class: 'admin-btn admin-btn--wa', target: '_blank', rel: 'noopener', text: 'Send on WhatsApp', onclick: function (e) { var n = phone || num; if (!n) { e.preventDefault(); msg.textContent = 'Add their WhatsApp number in step 7.'; return; } e.currentTarget.href = 'https://wa.me/' + n + '?text=' + encodeURIComponent(handBox.value); } })])]));
      refreshHand();
    }
    var aiBtn = el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: '✨ Write it all from the order', onclick: function () {
      if (kit && (kit.profile.about || kit.greeting) && !confirm('Write every part again from the order? Your changes will be replaced.')) return;
      aiBtn.disabled = true; msg.textContent = 'Writing the profile, catalogue and messages… up to a minute';
      o.api({ action: 'wa_kit', id: r.id }).then(function (j) { kit = j.kit; if (!kit.labels.length) kit.labels = blank().labels; draw(); msg.textContent = '✅ Drafted. Check every part with the customer on the call; nothing is invented, so fill any empty boxes and [brackets].'; })
        .catch(function (e) { msg.textContent = e.message || String(e); }).then(function () { aiBtn.disabled = false; });
    } });
    wrap.appendChild(el('div', { class: 'st-box' }, [
      el('div', { class: 'st-top' }, [el('strong', { text: '💬 WhatsApp setup · ' + (o.business || r.name || '') }), el('button', { class: 'admin-btn', type: 'button', text: '✕ Close', onclick: function () { wrap.remove(); document.body.style.overflow = ''; } })]),
      el('div', { class: 'wk-scroll' }, [el('div', { class: 'admin-actions' }, [aiBtn]), msg, body]),
    ]));
    document.body.appendChild(wrap); document.body.style.overflow = 'hidden';
    msg.textContent = 'Loading…';
    o.api({ action: 'wa_kit_get', id: r.id }).then(function (j) {
      if (j.categories) CATS = j.categories; if (j.limits) LIM = j.limits;
      kit = j.kit || blank(); draw(); msg.textContent = j.kit ? '' : 'Tap ✨ to draft every part from the order, or fill it in on the call.';
    }).catch(function (e) { kit = blank(); draw(); msg.textContent = e.message || String(e); });
  }
  window.SirWaKit = { open: open };
})();
