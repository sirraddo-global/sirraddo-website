/* 💬 WhatsApp Business setup kit (Admin → a WhatsApp Business setup order → 💬 Setup kit).
   Everything the service includes, step by step as you do it on the call with the customer: profile,
   catalogue, greeting and away messages, quick replies, labels, chat link + QR poster, and the handover
   message. The AI drafts the texts from the order; ✨ gives other ideas for a box; "Facts" are filled once
   and used in every text; the customer can fill the gaps from their own form; 🔍 the professional check
   says what's missing. Every part has a Copy button and a "where in the app" hint. */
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
  function nice(iso) { try { return new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; } }
  function title(s) { return String(s || '').toLowerCase().replace(/(^|[\s'-])([a-z])/g, function (m, a, b) { return a + b.toUpperCase(); }); }
  var LIM = { about: 50, description: 512, greeting: 1000, away: 1000, shortcut: 25, reply: 1000, item_name: 60, item_desc: 300, label: 20 };
  var CATS = ['Web Designer', 'Beauty, cosmetic & personal care', 'Clothing and apparel', 'Education', 'Entertainment', 'Event planning and service', 'Finance and banking', 'Food and grocery', 'Public service', 'Hotel and lodging', 'Medical and health', 'Non-profit', 'Professional services', 'Shopping and retail', 'Travel and transportation', 'Restaurant', 'Other'];
  var FACTS = [['hours', '[opening hours]'], ['bank', '[bank name]'], ['account_name', '[account name]'], ['account_number', '[account number]'], ['delivery', '[delivery fee]'], ['area', '[delivery areas]'], ['address', '[address]']];
  var FACT_EG = { hours: 'e.g. Mon–Sat 8am–6pm', bank: 'e.g. the bank\'s name', account_name: 'as the bank shows it', account_number: '10 digits', delivery: 'e.g. ₦1,500 within the city, or No delivery fee', area: 'e.g. All over Nigeria', address: 'Or leave empty' };
  var FACT_LABEL = { hours: 'Opening hours', bank: 'Bank', account_name: 'Account name', account_number: 'Account number (10 digits)', delivery: 'Delivery fee', area: 'Areas they deliver to', address: 'Address or area' };
  var STEPS = [['facts', 'Facts (fill once, used everywhere)', 'Each fact fills its [gap] in every text below. Not sure? Send the customer the form to fill.'],
    ['profile', '1. Business profile', 'WhatsApp Business → ⋮ → Settings → Business tools → Business profile. Add the logo as the profile photo.'],
    ['catalogue', '2. Catalogue', 'Business tools → Catalogue → Add new item. One photo per item (their photos or our designs).'],
    ['greeting', '3. Greeting message', 'Business tools → Greeting message → turn on → Send to: Everyone.'],
    ['away', '4. Away message', 'Business tools → Away message → turn on → Schedule: Outside of business hours.'],
    ['quick', '5. Quick replies', 'Business tools → Quick replies → + . In a chat they type / to use one.'],
    ['labels', '6. Labels (now called Lists)', 'Newer app: Tools → Lists → New list. Older app: Chats tab → ⋮ → Labels → +. Either way: hold any chat → label icon → New.'],
    ['link', '7. Chat link and QR poster', 'Tools → ⋮ → Short link (older app: Settings → Business tools → Short link): turn on Default message and paste the message. Make the QR poster with the link below.'],
    ['handover', '8. Handover message', 'Send it with the QR poster when everything is done.']];

  // "WhatsApp catalog setup" orders get only the catalogue part: products in collections, pictures, the link.
  var CAT_STEPS = [['catalogue', '1. Products (up to 30)', 'Business tools → Catalogue → Add new item. One clear picture, the price and a short description for each.'],
    ['collections', '2. Collections', 'Catalogue → Collections (or ⋮ → Collections) → New collection: type its name, then tick its items.'],
    ['share', '3. Share the catalogue', 'Catalogue → Share: the link opens their catalogue. Post the status picture so customers know it\'s ready.']];

  function open(o) {
    var r = o.request || {}, kit = null, check = null, phone = o.phone || '', saveT = null, CAT = o.scope === 'catalog';
    var wrap = el('div', { class: 'st-wrap', role: 'dialog', 'aria-label': 'WhatsApp setup kit' });
    var msg = el('p', { class: 'admin-hint', role: 'status' });
    var body = el('div', { class: 'wk-body' }), checkBox = el('div', { class: 'wk-check' }), custBox = el('div', { class: 'wk-cust' });
    function blank() { return { facts: {}, customer: {}, profile: { name: o.business || '', category: '', about: '', description: '', hours: '', address: '', email: r.email || '', website: '' }, catalogue: [], greeting: '', away: '', quick: [], labels: ['New customer', 'Pending payment', 'Paid', 'Delivered'], link_text: 'Hello, I would like to make an order', done: {} }; }
    // Saves by itself a moment after typing stops. The top bar always shows it (Saving… / Saved ✓ / Not saved),
    // and closing the kit or leaving the page saves anything still waiting first.
    var saveDot = el('span', { class: 'wk-saved', role: 'status', 'aria-live': 'polite' }), pending = false, inFlight = null;
    function dot(t, bad) { saveDot.textContent = t; saveDot.className = 'wk-saved' + (bad ? ' is-bad' : ''); }
    function saveNow(redraw) {
      clearTimeout(saveT); pending = false; dot('Saving…');
      inFlight = o.api({ action: 'wa_kit_save', id: r.id, kit: kit }).then(function (j) {
        if (!pending) dot('Saved ✓'); check = j.check; drawCheck();
        if (redraw) { kit = j.kit; draw(); }
      }).catch(function (e) { pending = true; dot('Not saved: ' + (e.message || 'no connection') + ' · tap to try again', true); msg.textContent = e.message || String(e); });
      return inFlight;
    }
    function save(redraw) {
      clearTimeout(saveT); pending = true; dot('Saving…');
      saveT = setTimeout(function () { saveNow(redraw); }, redraw ? 50 : 700);
    }
    saveDot.addEventListener('click', function () { if (pending) saveNow(); });
    function flush() { return pending && kit ? saveNow() : (inFlight || Promise.resolve()); }
    function onHide() { if (document.visibilityState === 'hidden') flush(); }
    function onLeave(e) { if (pending) { flush(); e.preventDefault(); e.returnValue = ''; } }
    document.addEventListener('visibilitychange', onHide); window.addEventListener('beforeunload', onLeave);
    function counter(input, max) { var c = el('small', { class: 'wk-count' }); function up() { var n = input.value.length; c.textContent = n + ' / ' + max; c.className = 'wk-count' + (n > max ? ' is-over' : ''); } input.addEventListener('input', up); up(); return c; }
    function copyBtn(get) { var b = el('button', { class: 'admin-btn wk-copy', type: 'button', text: 'Copy' }); b.addEventListener('click', function () { copy(get(), b); }); return b; }
    // 🖼 Pictures. Any waiting save goes first, then only the picture fields come back into what's on screen
    // (so typing during a slow ✨ AI photo is never lost).
    var P = window.SirWaPics;
    function picCall(payload) {
      return saveNow().then(function () { if (pending) throw new Error('Not saved: check your connection and try again.'); return o.api(Object.assign({ id: r.id }, payload)); }).then(function (j) {
        kit.pictures = j.kit.pictures;
        kit.catalogue.forEach(function (x, i) { var y = j.kit.catalogue[i]; if (y && y.name === x.name) { if (y.photo) { x.photo = y.photo; x.photo_kind = y.photo_kind; if (y.photo_price) x.photo_price = y.photo_price; else delete x.photo_price; } else { delete x.photo; delete x.photo_kind; delete x.photo_price; } } });
        check = j.check; drawCheck(); return j;
      });
    }
    function shown(x) { return kit.pictures && kit.pictures.price_on_cards ? (x.price || '') : ''; }
    function pickFile(then) { var f = el('input', { type: 'file', accept: 'image/*' }); f.addEventListener('change', function () { if (f.files[0]) then(f.files[0]); }); f.click(); }
    function itemPic(x, i) {
      var box = el('div', { class: 'wk-pic' }), note = el('small', { class: 'admin-hint' });
      function busy(t) { note.textContent = t; Array.prototype.forEach.call(box.querySelectorAll('button'), function (b) { b.disabled = Boolean(t && /…$/.test(t)); }); }
      function done() { paint(); }
      function setData(data, kind, why) { busy(why); return picCall({ action: 'wa_pic_set', target: 'item', i: i, data: data, kind: kind, price_shown: kind === 'card' ? shown(x) : '' }).then(function () { busy(''); done(); }).catch(function (e) { busy(e.message || String(e)); }); }
      function paint() {
        box.innerHTML = '';
        var label = !x.photo ? 'No picture yet' : x.photo_kind === 'card' ? '🎨 Designed card' : x.photo_kind === 'ai' ? '✨ Sample AI photo (ask for a real one)' : '📷 Their photo';
        box.appendChild(el('div', { class: 'wk-pic-row' }, [x.photo ? el('img', { src: x.photo, alt: 'Picture for ' + (x.name || 'this item'), width: '88', height: '88', loading: 'lazy' }) : el('span', { class: 'wk-pic-none', text: '🖼' }), el('span', { class: 'admin-hint', text: label })]));
        box.appendChild(el('div', { class: 'admin-actions' }, [
          el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '🎨 Card', onclick: function () { if (!x.name) { busy('Type the item name first.'); return; } busy('Drawing…'); P.card(x, kit).then(function (d) { return setData(d, 'card', 'Saving…'); }); } }),
          el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '✨ AI photo', onclick: function () { if (!x.name) { busy('Type the item name first.'); return; } busy('Making the photo… up to a minute'); picCall({ action: 'wa_pic_ai', i: i }).then(function () { busy(''); done(); }).catch(function (e) { busy(e.message || String(e)); }); } }),
          el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '📷 Upload', onclick: function () { pickFile(function (f) { busy('Uploading…'); P.shrink(f).then(function (d) { return setData(d, 'own', 'Uploading…'); }).catch(function (e) { busy(e.message); }); }); } }),
          x.photo ? el('a', { class: 'admin-btn admin-btn--small', href: x.photo, download: (x.name || 'item').replace(/[^\w]+/g, '-') + '.jpg', target: '_blank', rel: 'noopener', text: '⬇ Save' }) : null,
          x.photo ? el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: 'Remove picture', onclick: function () { setData('', '', 'Removing…'); } }) : null]));
        box.appendChild(note);
      }
      paint();
      return box;
    }
    // ✨ Every item without a picture: services get a 🎨 card, things you can hold an AI photo; then the cover.
    // Pictures that are already there (their own photos above all) are never replaced.
    function makeAll(btn, out) {
      var todo = kit.catalogue.map(function (x, i) { return { x: x, i: i }; }).filter(function (t) { return t.x.name && !t.x.photo; }), n = 0, fell = [];
      btn.disabled = true;
      function next() {
        if (!todo.length) {
          if (CAT || (kit.pictures && kit.pictures.cover)) return finish();
          out.textContent = 'Making the cover photo…';
          return P.cover(kit).then(function (d) { return picCall({ action: 'wa_pic_set', target: 'cover', data: d }); }).then(finish);
        }
        var t = todo.shift(); n++;
        out.textContent = 'Picture ' + n + ': ' + t.x.name + '…';
        function asCard() { return P.card(t.x, kit).then(function (d) { return picCall({ action: 'wa_pic_set', target: 'item', i: t.i, data: d, kind: 'card', price_shown: shown(t.x) }); }); }
        // If the AI photo doesn't work for one item, that item gets a card and the rest carry on.
        var step = P.kind(t.x.name, kit) === 'card' ? asCard() : picCall({ action: 'wa_pic_ai', i: t.i }).catch(function () { fell.push(t.x.name); return asCard(); });
        return step.then(next);
      }
      function finish() { out.textContent = '✅ Pictures made. Check each one; redo or upload their own photo where needed.' + (fell.length ? ' The AI photo didn\'t work for ' + fell.join(', ') + ', so ' + (fell.length > 1 ? 'they got cards' : 'it got a card') + ' instead.' : ''); draw(); }
      next().catch(function (e) { out.textContent = (e.message || String(e)) + ' (the pictures made so far are kept)'; draw(); }).then(function () { btn.disabled = false; });
    }
    function catalogueSection(step) {
      return section(step, (P ? [colourRow(), el('div', { class: 'admin-actions' }, [allBtn]), el('p', { class: 'admin-hint', text: 'Services get a 🎨 designed card; things you can hold get a ✨ sample AI photo (ask for real photos). Their own photos are never replaced.' }), allOut] : []).concat(rows('catalogue', function (x, i, del) {
        return el('div', { class: 'wk-row', 'data-where': 'catalogue.' + i }, [box('Item ' + (i + 1), x, 'name', LIM.item_name), box('Price (e.g. ₦5,000 or From ₦5,000)', x, 'price', 40), box('Description', x, 'description', LIM.item_desc, 2), CAT ? box('Collection (e.g. Cakes, Small chops)', x, 'collection', 30) : null, P ? itemPic(x, i) : null, el('button', { class: 'admin-btn', type: 'button', text: 'Remove item', onclick: del })]);
      }, function () { return { name: '', price: '', description: '' }; }, '+ Add item')));
    }
    // The catalogue-only kit: products, collections (from each item's Collection box), the link and a status picture.
    function drawCatalog() {
      body.appendChild(catalogueSection(CAT_STEPS[0]));
      var groups = {}; kit.catalogue.forEach(function (x) { var c = (x.collection || '').trim(); if (c) (groups[c] = groups[c] || []).push(x.name || '(no name)'); });
      var names = Object.keys(groups);
      body.appendChild(section(CAT_STEPS[1], names.length ? names.map(function (n) { return el('div', { class: 'st-field' }, [el('span', { class: 'wk-lab' }, [n + ' (' + groups[n].length + ')', copyBtn(function () { return n; })]), el('small', { class: 'admin-hint', text: groups[n].join(' · ') })]); })
        : [el('p', { class: 'admin-hint', text: 'Type a Collection for each item above (e.g. Cakes, Drinks). Same name = same group.' })]));
      var ph = el('input', { value: phone, inputmode: 'tel', placeholder: '2348012345678' });
      var out = el('p', { class: 'admin-hint', role: 'status' }), linkTxt = el('code', {});
      function catLink() { return phone ? 'https://wa.me/c/' + phone : ''; }
      function hand() { var n = kit.catalogue.length, c = names.length; return 'Hello ' + (title(String(r.name || '').split(' ')[0]) || 'there') + ', your WhatsApp catalogue is ready: ' + n + ' item' + (n === 1 ? '' : 's') + (c ? ' in ' + c + ' collection' + (c === 1 ? '' : 's') : '') + '.\nShare this link with your customers so they can see your products and prices: ' + (catLink() || '[your catalogue link]') + '\nWe\'ve also sent a status picture: post it on your WhatsApp status to let everyone know.'; }
      var handBox2 = el('textarea', { rows: '6' });
      function refresh() { linkTxt.textContent = catLink() || 'Add their WhatsApp number above'; handBox2.value = hand(); }
      ph.addEventListener('input', function () { var d = ph.value.replace(/\D/g, ''); phone = d.charAt(0) === '0' ? '234' + d.slice(1) : d; refresh(); });
      var st = kit.pictures && kit.pictures.status;
      body.appendChild(section(CAT_STEPS[2], [el('label', { class: 'st-field' }, [el('span', { text: 'Their WhatsApp number' }), ph]),
        el('div', { class: 'st-field' }, [el('span', { class: 'wk-lab' }, ['Catalogue link', copyBtn(function () { return catLink(); })]), linkTxt]),
        el('div', { class: 'wk-pic', 'data-where': 'status' }, [el('b', { text: 'Status picture' }), el('div', { class: 'wk-pic-row' }, [st ? el('img', { src: st, alt: 'Status picture', class: 'wk-pic-tall', loading: 'lazy' }) : el('span', { class: 'wk-pic-none', text: '🖼' }), el('span', { class: 'admin-hint', text: 'A WhatsApp status picture showing a few of their items, telling customers the catalogue is ready.' })]),
          el('div', { class: 'admin-actions' }, [P ? el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: st ? '🎨 Make it again' : '🎨 Make the status picture', onclick: function () { out.textContent = 'Drawing…'; P.status(kit, catLink()).then(function (d) { return picCall({ action: 'wa_pic_set', target: 'status', data: d }); }).then(function () { out.textContent = ''; draw(); }).catch(function (e) { out.textContent = e.message || String(e); }); } }) : null,
            st ? el('a', { class: 'admin-btn admin-btn--small', href: st, download: 'catalogue-status.jpg', target: '_blank', rel: 'noopener', text: '⬇ Save' }) : null]), out]),
        el('label', { class: 'st-field' }, [el('span', { class: 'wk-lab' }, ['Message to the customer', copyBtn(function () { return handBox2.value; })]), handBox2]),
        el('div', { class: 'admin-actions' }, [el('a', { class: 'admin-btn admin-btn--wa', target: '_blank', rel: 'noopener', text: 'Send on WhatsApp', onclick: function (e) {
          if (!phone) { e.preventDefault(); out.textContent = 'Add their WhatsApp number above.'; return; }
          e.currentTarget.href = 'https://wa.me/' + phone + '?text=' + encodeURIComponent(handBox2.value);
        } })])]));
      refresh();
    }
    // 🎨 Redraw every designed card (their own photos and AI photos stay), e.g. after changing colours or prices.
    var redoBtn = el('button', { class: 'admin-btn', type: 'button', text: '🎨 Redo all cards', onclick: function () {
      var todo = kit.catalogue.map(function (x, i) { return { x: x, i: i }; }).filter(function (t) { return t.x.name && t.x.photo_kind === 'card'; }), n = 0;
      if (!todo.length) { allOut.textContent = 'No designed cards yet: tap 🖼 Make all pictures.'; return; }
      redoBtn.disabled = true;
      (function next() {
        if (!todo.length) { allOut.textContent = '✅ ' + n + ' card' + (n === 1 ? '' : 's') + ' redone.'; redoBtn.disabled = false; draw(); return; }
        var t = todo.shift(); n++; allOut.textContent = 'Card ' + n + ': ' + t.x.name + '…';
        P.card(t.x, kit).then(function (d) { return picCall({ action: 'wa_pic_set', target: 'item', i: t.i, data: d, kind: 'card', price_shown: shown(t.x) }); }).then(next)
          .catch(function (e) { allOut.textContent = (e.message || String(e)) + ' (cards done so far are kept)'; redoBtn.disabled = false; draw(); });
      })();
    } });
    // Kept across redraws, so "✅ Pictures made" stays on screen.
    var allOut = el('p', { class: 'admin-hint', role: 'status' }), allBtn = el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: '🖼 Make all pictures', onclick: function () { makeAll(allBtn, allOut); } });
    function colourRow() {
      kit.pictures = kit.pictures || {};
      var c = P.colours(kit), bg = el('input', { type: 'color', value: c.bg, 'aria-label': 'Main colour' }), ac = el('input', { type: 'color', value: (kit.pictures.accent || '#D9A21B'), 'aria-label': 'Second colour' });
      bg.addEventListener('change', function () { kit.pictures.color = bg.value; save(); });
      ac.addEventListener('change', function () { kit.pictures.accent = ac.value; save(); });
      var pc = el('input', { type: 'checkbox' }); pc.checked = Boolean(kit.pictures.price_on_cards);
      pc.addEventListener('change', function () { kit.pictures.price_on_cards = pc.checked; save(); allOut.textContent = 'Tap 🎨 Redo all cards so every card ' + (pc.checked ? 'shows' : 'drops') + ' the price.'; });
      return el('div', {}, [el('div', { class: 'wk-colours' }, [el('label', {}, [bg, ' Main colour']), el('label', {}, [ac, ' Second colour'])]),
        el('label', { class: 'wk-check-row' }, [pc, ' Show the price on 🎨 cards (and the yearly renewal, if any)']),
        el('small', { class: 'admin-hint', text: 'Off by default: a picture can\'t change itself when a price changes. If it\'s on, the check tells you when a card shows an old price.' }),
        el('div', { class: 'admin-actions' }, [redoBtn])]);
    }
    function profilePics() {
      kit.pictures = kit.pictures || {};
      var out = el('small', { class: 'admin-hint' });
      function one(target, title, hint, make) {
        var url = kit.pictures[target];
        return el('div', { class: 'wk-pic', 'data-where': 'profile.' + target }, [el('b', { text: title }), el('div', { class: 'wk-pic-row' }, [url ? el('img', { src: url, alt: title, height: '88', loading: 'lazy', class: target === 'cover' ? 'wk-pic-wide' : null }) : el('span', { class: 'wk-pic-none', text: '🖼' }), el('span', { class: 'admin-hint', text: hint })]),
          el('div', { class: 'admin-actions' }, [make ? el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: url ? '🎨 Make it again' : '🎨 Make the cover photo', onclick: function () { out.textContent = 'Drawing…'; P.cover(kit).then(function (d) { return picCall({ action: 'wa_pic_set', target: 'cover', data: d }); }).then(function () { out.textContent = ''; draw(); }).catch(function (e) { out.textContent = e.message || String(e); }); } }) : null,
            el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '📷 Upload', onclick: function () { pickFile(function (f) { out.textContent = 'Uploading…'; P.shrink(f, target === 'cover' ? 1920 : 1000).then(function (d) { return picCall({ action: 'wa_pic_set', target: target, data: d }); }).then(function () { out.textContent = ''; draw(); }).catch(function (e) { out.textContent = e.message || String(e); }); }); } }),
            url ? el('a', { class: 'admin-btn admin-btn--small', href: url, download: target + '.jpg', target: '_blank', rel: 'noopener', text: '⬇ Save' }) : null,
            url ? el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: 'Remove picture', onclick: function () { picCall({ action: 'wa_pic_set', target: target, data: '' }).then(function () { draw(); }); } }) : null])]);
      }
      return el('div', {}, [one('logo', 'Logo (profile photo)', 'Their logo; it also goes small on the cards and cover.', false),
        one('cover', 'Cover photo', 'Made from the name, About line and website, in their colours. Upload a photo instead if they have one.', true), out]);
    }
    // ✨ Other ideas for one box: tap one to use it.
    function ideas(field, input) {
      var chips = el('div', { class: 'wk-chips' });
      var b = el('button', { class: 'admin-btn wk-copy', type: 'button', text: '✨ Ideas' });
      b.addEventListener('click', function () {
        b.disabled = true; chips.innerHTML = ''; chips.appendChild(el('span', { class: 'admin-hint', text: 'Thinking…' }));
        o.api({ action: 'wa_kit_suggest', id: r.id, field: field, current: input.value }).then(function (j) {
          chips.innerHTML = '';
          (j.options || []).forEach(function (x) { chips.appendChild(el('button', { class: 'wk-chip', type: 'button', text: x.value, onclick: function () { input.value = x.value; input.dispatchEvent(new Event('input')); input.dispatchEvent(new Event('change')); chips.innerHTML = ''; } })); });
        }).catch(function (e) { chips.innerHTML = ''; chips.appendChild(el('span', { class: 'admin-hint', text: e.message || String(e) })); }).then(function () { b.disabled = false; });
      });
      return { button: b, chips: chips };
    }
    // One text box bound to obj[key]: label, ✨ ideas (optional), copy button, counter.
    function box(label, obj, key, max, rows, where, idea) {
      var i = rows ? el('textarea', { rows: String(rows), maxlength: String(max + 200) }) : el('input', { maxlength: String(max + 50) });
      i.value = obj[key] || ''; i.addEventListener('input', function () { obj[key] = i.value; save(); refreshHand(); });
      var id = idea ? ideas(idea, i) : null;
      return el('label', { class: 'st-field', 'data-where': where || null }, [el('span', { class: 'wk-lab' }, [label, el('span', { class: 'wk-btns' }, [id ? id.button : null, copyBtn(function () { return i.value; })])]), i, id ? id.chips : null, max ? counter(i, max) : null]);
    }
    function section(step, kids) {
      var tick = el('input', { type: 'checkbox' }); tick.checked = Boolean(kit.done[step[0]]);
      tick.addEventListener('change', function () { if (tick.checked) kit.done[step[0]] = true; else delete kit.done[step[0]]; sec.classList.toggle('is-done', tick.checked); save(); });
      var sec = el('section', { class: 'wk-sec' + (tick.checked ? ' is-done' : ''), 'data-where': step[0] }, [
        el('div', { class: 'wk-head' }, [el('h3', { text: step[1] }), step[0] === 'facts' ? null : el('label', { class: 'st-check' }, [tick, 'Done'])]),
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
      var p = kit.profile, first = title(String(r.name || '').split(' ')[0]) || 'there', q = kit.quick.filter(function (x) { return x.shortcut; });
      return ['Hello ' + first + ', your WhatsApp Business is set up ✅', '', 'What we set up:',
        '• Business profile' + (p.name ? ': ' + p.name + (p.category ? ' (' + p.category + ')' : '') : ''),
        kit.catalogue.length ? '• Catalogue: ' + kit.catalogue.length + ' item' + (kit.catalogue.length > 1 ? 's' : '') : null,
        kit.greeting ? '• Greeting message for new chats' : null, kit.away ? '• Away message outside your opening hours' : null,
        q.length ? '• Quick replies: in any chat type / then ' + q.slice(0, 4).map(function (x) { return '/' + x.shortcut; }).join(', ') + (q.length > 4 ? ' and more' : '') : null,
        kit.labels.length ? '• Labels to sort your chats: ' + kit.labels.join(', ') : null, '',
        link() ? 'Your chat link (put it on your Instagram, Facebook and website): ' + link() : null,
        preLink() ? 'Link that opens a chat with an order message ready: ' + preLink() : null,
        'Your "Scan to chat" QR poster comes in the next message.', '',
        'Tips: reply within an hour during opening hours, keep catalogue prices up to date, and post on your WhatsApp Status a few times a week.'].filter(function (x) { return x !== null; }).join('\n');
    }
    function refreshHand() { if (!handBox.dataset.edited) handBox.value = handover(); linkOut.textContent = (link() || 'Add their WhatsApp number above') + (preLink() ? '\n' + preLink() : ''); }
    // 🔍 Professional check: score and what to fix, each with "Go there".
    function goTo(where) {
      var w = String(where || ''), t = body.querySelector('[data-where="' + w + '"]') || body.querySelector('[data-where="' + w.split('.')[0] + '"]');
      if (!t) return; t.scrollIntoView({ behavior: 'smooth', block: 'center' });
      var f = t.matches('input,textarea,select') ? t : (/^(quick|catalogue)\./.test(w) && t.querySelector('textarea')) || t.querySelector('input:not([type=checkbox]),textarea,select');
      if (f) setTimeout(function () { f.focus({ preventScroll: true }); }, 350);
    }
    function drawCheck() {
      checkBox.innerHTML = '';
      if (!check) return;
      var ok = !check.findings.length;
      var head = el('div', { class: 'wk-score' }, [el('b', { class: 'wk-pill ' + (check.must ? 'is-bad' : check.score >= 90 ? 'is-good' : 'is-mid'), text: check.score + '/100' }),
        el('span', { text: ok ? '🔍 Professional check: everything is in place.' : '🔍 Professional check: ' + (check.must ? check.must + ' must fix' : 'nearly there') })]);
      checkBox.appendChild(head);
      if (ok) return;
      var det = el('details', { class: 'wk-finds' }, [el('summary', { text: check.findings.length + ' thing' + (check.findings.length > 1 ? 's' : '') + ' to look at' })]);
      // Open, so what to fix is in view (it folds away with a tap).
      det.open = true;
      check.findings.forEach(function (f) {
        det.appendChild(el('div', { class: 'wk-find is-' + f.sev }, [el('b', { text: (f.sev === 'must' ? '🔴 ' : f.sev === 'should' ? '🟡 ' : '💡 ') + f.title }), el('span', { text: f.fix }),
          el('button', { class: 'admin-btn wk-copy', type: 'button', text: 'Go there →', onclick: function () { goTo(f.where); } })]));
      });
      checkBox.appendChild(det);
    }
    // 📨 The customer's own form for the gaps (hours, prices, payment details…).
    function drawCust() {
      custBox.innerHTML = '';
      var c = kit.customer || {};
      var status = c.filled_at ? '✅ The customer filled their details ' + nice(c.filled_at) + '.' : c.sent_at ? '📨 Form sent ' + nice(c.sent_at) + '; waiting for the customer.' : 'Missing hours, prices or payment details? The customer can fill them on their phone.';
      var send = el('button', { class: 'admin-btn', type: 'button', text: c.sent_at ? '📨 Send the form again' : '📨 Ask the customer to fill the gaps', onclick: function () {
        send.disabled = true;
        o.api({ action: 'wa_kit_link', id: r.id }).then(function (j) {
          kit.customer = j.kit.customer; drawCust();
          var text = 'Hello ' + (title(String(r.name || '').split(' ')[0]) || 'there') + (CAT ? ', to set up your WhatsApp catalogue please list your products with prices (and photos if you have them). It takes a few minutes:\n' : ', to set up your WhatsApp Business we need a few details (opening hours, prices, how customers pay you). It takes about 2 minutes:\n') + j.url + '\nAnything you\'re not sure of, leave it and we\'ll go through it on our call.';
          if (phone) window.open('https://wa.me/' + phone + '?text=' + encodeURIComponent(text), '_blank', 'noopener');
          else copy(text, send);
        }).catch(function (e) { msg.textContent = e.message || String(e); }).then(function () { send.disabled = false; });
      } });
      var reload = c.sent_at ? el('button', { class: 'admin-btn', type: 'button', text: '↻ Load what they sent', onclick: function () { load(); } }) : null;
      // 📲 They set it up themselves: every finished text with Copy buttons, and "Stuck?" opens a chat with us.
      var guide = el('button', { class: 'admin-btn', type: 'button', text: c.guide_at ? '📲 Send the do-it-yourself guide again' : '📲 Send the do-it-yourself guide', onclick: function () {
        if (check && check.must) { msg.textContent = '🔴 Fix the ' + check.must + ' must-fix item(s) in the professional check first: the guide only opens for the customer when nothing needs fixing, so they never copy a wrong text.'; return; }
        guide.disabled = true;
        o.api({ action: 'wa_kit_link', id: r.id, guide: true }).then(function (j) {
          kit.customer = j.kit.customer; drawCust();
          var text = 'Hello ' + (title(String(r.name || '').split(' ')[0]) || 'there') + (CAT ? ', your WhatsApp catalogue is ready. Open this on your phone and follow the steps: each item has its picture to save and Copy buttons, and it shows where to add it in WhatsApp Business:\n' : ', everything for your WhatsApp Business is ready. Open this on your phone and follow the steps: each part has a Copy button and shows where to paste it in WhatsApp Business (about 15 minutes):\n') + j.url + '\nStuck on any step? Tap "Stuck on this step?" and we\'ll help you right away.';
          if (phone) window.open('https://wa.me/' + phone + '?text=' + encodeURIComponent(text), '_blank', 'noopener');
          else copy(text, guide);
        }).catch(function (e) { msg.textContent = e.message || String(e); }).then(function () { guide.disabled = false; });
      } });
      var auto = (c.auto || []).length ? ' ✍️ The assistant wrote ' + c.auto.join(', ') + ' from their answers: read it before you set it up.' : '';
      custBox.appendChild(el('p', { class: 'admin-hint', text: status + auto + (c.guide_at ? ' 📲 Guide sent ' + nice(c.guide_at) + '.' : '') }));
      custBox.appendChild(el('div', { class: 'admin-actions' }, [send, reload, guide]));
    }
    function draw() {
      body.innerHTML = ''; handBox.dataset.edited = '';
      kit.facts = kit.facts || {}; kit.customer = kit.customer || {};
      var p = kit.profile, cat = el('input', { list: 'wk-cats', maxlength: '60', placeholder: 'Type to search, e.g. Web Designer', value: p.category || '' }), catList = el('datalist', { id: 'wk-cats' }, CATS.map(function (c) { return el('option', { value: c }); }));
      cat.addEventListener('input', function () { p.category = cat.value.trim(); save(); refreshHand(); });
      var ph = el('input', { value: phone, inputmode: 'tel', placeholder: '2348012345678' }); ph.addEventListener('input', function () { var d = ph.value.replace(/\D/g, ''); phone = d.charAt(0) === '0' ? '234' + d.slice(1) : d; refreshHand(); });
      handBox.addEventListener('input', function () { handBox.dataset.edited = '1'; });
      drawCust(); body.appendChild(custBox);
      if (CAT) { drawCatalog(); return; }
      // Facts: a change is put into every text when you leave the box (the server fills the [gaps]).
      body.appendChild(section(STEPS[0], FACTS.map(function (f) {
        var key = f[0], i = el('input', { value: kit.facts[key] || '', maxlength: key === 'account_number' ? '10' : '200', inputmode: key === 'account_number' ? 'numeric' : null, placeholder: FACT_EG[key] || '' });
        var old = kit.facts[key] || '';
        i.addEventListener('change', function () {
          var v = key === 'account_number' ? i.value.replace(/\D/g, '').slice(0, 10) : i.value.trim();
          // A changed fact replaces its old value too, so texts stay right.
          if (old && v && old !== v) { var esc = old.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), re = new RegExp(esc, 'g'); [[p, 'about'], [p, 'description'], [kit, 'greeting'], [kit, 'away'], [kit, 'link_text']].concat(kit.quick.map(function (q) { return [q, 'message']; })).forEach(function (x) { if (x[0][x[1]]) x[0][x[1]] = x[0][x[1]].replace(re, v); }); if (key === 'hours' && p.hours === old) p.hours = v; }
          kit.facts[key] = v; old = v; save(true);
        });
        var idea = key === 'hours' ? ideas('hours', i) : null;
        return el('label', { class: 'st-field', 'data-where': 'facts.' + key }, [el('span', { class: 'wk-lab' }, [FACT_LABEL[key] + ' (just the fact)', idea ? el('span', { class: 'wk-btns' }, [idea.button]) : null]), i, idea ? idea.chips : null]);
      })));
      body.appendChild(section(STEPS[1], [box('Business name (exactly as on their sign)', p, 'name', 75, 0, 'profile.name'), el('label', { class: 'st-field', 'data-where': 'profile.category' }, [el('span', { text: 'Category (search it in WhatsApp; it can pick up to 3)' }), cat, catList]),
        box('About', p, 'about', LIM.about, 2, 'profile.about', 'wa_about'), box('Description', p, 'description', LIM.description, 5, 'profile.description', 'wa_desc'), box('Business hours', p, 'hours', 160, 0, 'profile.hours'),
        box('Address (or leave empty)', p, 'address', 200, 0, 'profile.address'), box('Email', p, 'email', 120, 0, 'profile.email'), box('Website or Instagram', p, 'website', 160, 0, 'profile.website'), P ? profilePics() : null]));
      body.appendChild(catalogueSection(STEPS[2]));
      body.appendChild(section(STEPS[3], [box('Greeting message', kit, 'greeting', LIM.greeting, 4, 'greeting', 'wa_greeting')]));
      body.appendChild(section(STEPS[4], [box('Away message', kit, 'away', LIM.away, 3, 'away', 'wa_away')]));
      body.appendChild(section(STEPS[5], rows('quick', function (x, i, del) {
        return el('div', { class: 'wk-row', 'data-where': 'quick.' + i }, [box('Shortcut (/' + (x.shortcut || '…') + ')', x, 'shortcut', LIM.shortcut), box('Message', x, 'message', LIM.reply, 3), el('button', { class: 'admin-btn', type: 'button', text: 'Remove', onclick: del })]);
      }, function () { return { shortcut: '', message: '' }; }, '+ Add quick reply')));
      var labs = el('input', { value: kit.labels.join(', ') }); labs.addEventListener('input', function () { kit.labels = labs.value.split(',').map(function (s) { return s.trim().slice(0, LIM.label); }).filter(Boolean).slice(0, 10); save(); refreshHand(); });
      body.appendChild(section(STEPS[6], [el('label', { class: 'st-field' }, [el('span', { text: 'Labels (comma between them)' }), labs])]));
      body.appendChild(section(STEPS[7], [el('label', { class: 'st-field' }, [el('span', { text: 'Their WhatsApp number' }), ph]), box('Message the link starts with', kit, 'link_text', 200, 0, 'link'),
        linkOut, el('div', { class: 'admin-actions' }, [copyBtn(function () { return link(); }), o.qr ? el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: '📱 Make the QR poster', onclick: function () { o.qr({ link: link(), business: kit.profile.name }); } }) : null])]));
      body.appendChild(section(STEPS[8], [el('label', { class: 'st-field' }, [el('span', { class: 'wk-lab' }, ['Message to the customer', copyBtn(function () { return handBox.value; })]), handBox]),
        el('div', { class: 'admin-actions' }, [el('a', { class: 'admin-btn admin-btn--wa', target: '_blank', rel: 'noopener', text: 'Send on WhatsApp', onclick: function (e) {
          if (!phone) { e.preventDefault(); msg.textContent = 'Add their WhatsApp number in step 7.'; return; }
          if (check && check.must && !confirm('The professional check still has ' + check.must + ' must-fix item(s). Send the handover anyway?')) { e.preventDefault(); return; }
          e.currentTarget.href = 'https://wa.me/' + phone + '?text=' + encodeURIComponent(handBox.value);
        } })]),
        el('p', { class: 'admin-hint', text: '📎 A WhatsApp link can only carry text, so send the QR poster yourself right after: tap 📱 Make the QR poster in step 7, save it, then attach it in the same chat.' })]));
      refreshHand();
    }
    // ✨ The AI never replaces what's filled: "Fill the empty parts" writes only the gaps; "Rewrite the wording"
    // rewrites the texts but keeps items, prices, hours, payment and contact details. Either can be undone.
    function hasContent() { return kit && ((kit.catalogue || []).length || kit.profile.about || kit.greeting || (kit.quick || []).length); }
    function draft(mode) {
      aiBtn.disabled = rwBtn.disabled = true; msg.textContent = mode === 'rewrite' ? 'Rewriting the wording (your items, prices and details stay)… up to a minute' : 'Writing the empty parts from the order… up to a minute';
      o.api({ action: 'wa_kit', id: r.id, mode: mode }).then(function (j) {
        kit = j.kit; check = j.check; if (!kit.labels.length) kit.labels = blank().labels; draw(); drawCheck();
        msg.textContent = '✅ Done. Items, prices, hours, payment and contact details were kept. Not what you wanted? Tap ↶ Undo.';
        undoBtn.hidden = false;
      }).catch(function (e) { msg.textContent = e.message || String(e); }).then(function () { aiBtn.disabled = rwBtn.disabled = false; labels(); });
    }
    var aiBtn = el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: '✨ Write it from the order', onclick: function () { draft('fill'); } });
    var rwBtn = el('button', { class: 'admin-btn', type: 'button', text: '✍️ Rewrite the wording', hidden: '', onclick: function () {
      if (!confirm('Rewrite the About, description, messages and item descriptions? Items, prices, hours, payment and contact details stay, and you can undo it.')) return;
      draft('rewrite');
    } });
    function labels() { var c = hasContent(); aiBtn.textContent = c ? '✨ Fill the empty parts from the order' : '✨ Write it from the order'; rwBtn.hidden = !c; }
    function restore(n, why) {
      return o.api({ action: 'wa_kit_restore', id: r.id, n: n }).then(function (j) { kit = j.kit; check = j.check; draw(); drawCheck(); labels(); msg.textContent = '↶ Put back: ' + why + '. (What was there is kept in 🕘 Earlier versions.)'; undoBtn.hidden = true; verBox.innerHTML = ''; })
        .catch(function (e) { msg.textContent = e.message || String(e); });
    }
    var undoBtn = el('button', { class: 'admin-btn', type: 'button', text: '↶ Undo', hidden: '', onclick: function () { restore(0, 'the version from before the AI'); } });
    var verBox = el('div', { class: 'wk-vers' });
    var verBtn = el('button', { class: 'admin-btn', type: 'button', text: '🕘 Earlier versions', onclick: function () {
      if (verBox.firstChild) { verBox.innerHTML = ''; return; }
      verBox.textContent = 'Loading…';
      o.api({ action: 'wa_kit_history', id: r.id }).then(function (j) {
        verBox.innerHTML = '';
        if (!(j.versions || []).length) { verBox.appendChild(el('p', { class: 'admin-hint', text: 'No earlier versions yet. One is kept before every ✨ AI change, every time the customer sends the form, and every 15 minutes of editing.' })); return; }
        j.versions.forEach(function (v) {
          verBox.appendChild(el('div', { class: 'wk-ver' }, [el('span', { text: nice(v.at) + ' · ' + v.why + ' · ' + v.items + ' items (' + v.priced + ' priced) · ' + v.score + '/100' }),
            el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: 'Put this back', onclick: function () { if (confirm('Put back the version from ' + nice(v.at) + '? The current one is kept as a version too.')) restore(v.n, 'the version from ' + nice(v.at)); } })]));
        });
      }).catch(function (e) { verBox.textContent = e.message || String(e); });
    } });
    wrap.appendChild(el('div', { class: 'st-box' }, [
      el('div', { class: 'st-top' }, [el('strong', { text: (CAT ? '🛍 WhatsApp catalogue · ' : '💬 WhatsApp setup · ') + (o.business || r.name || '') }), saveDot, el('button', { class: 'admin-btn', type: 'button', text: '✕ Close', onclick: function (e) {
        var b = e.currentTarget; b.disabled = true;
        flush().then(function () {
          if (pending && !confirm('Your last change didn\'t save (no connection). Close anyway and lose it?')) { b.disabled = false; return; }
          document.removeEventListener('visibilitychange', onHide); window.removeEventListener('beforeunload', onLeave);
          wrap.remove(); document.body.style.overflow = '';
        });
      } })]),
      el('div', { class: 'wk-scroll' }, [el('div', { class: 'admin-actions' }, [aiBtn, rwBtn, undoBtn, verBtn]), verBox, msg, checkBox, body]),
    ]));
    document.body.appendChild(wrap); document.body.style.overflow = 'hidden';
    function load() {
      msg.textContent = 'Loading…';
      return o.api({ action: 'wa_kit_get', id: r.id }).then(function (j) {
        if (j.categories) CATS = j.categories; if (j.limits) LIM = j.limits; if (j.facts) FACTS = j.facts;
        kit = j.kit || blank(); check = j.check; draw(); drawCheck(); labels(); if (!pending) dot(j.kit ? 'Saved ✓' : 'Not started'); msg.textContent = j.kit ? '' : 'Tap ✨ to draft every part from the order, or fill it in on the call.';
      }).catch(function (e) { kit = kit || blank(); draw(); msg.textContent = e.message || String(e); });
    }
    load();
    return { goTo: function (w) { setTimeout(function () { goTo(w); }, 900); } };
  }
  window.SirWaKit = { open: open };
})();
