// The do-it-yourself WhatsApp Business guide (/wa-guide?t=…): one step per screen, in the order WhatsApp
// Business asks for things, with Previous / Next. Each part sits in its own card in the same order as the
// boxes in the app, with a Copy button. "Stuck on this step?" opens a WhatsApp chat with us naming the step.
// Where they are and their ticks are kept on this phone only.
(function () {
  var t = new URLSearchParams(location.search).get('t') || '';
  var $ = function (id) { return document.getElementById(id); };
  var lead = $('wg-lead'), steps = $('wg-steps'), help = $('wg-help');
  var api = '/api/site?wa_form=' + encodeURIComponent(t) + '&guide=1';
  var waBase = ($('wg-wa').getAttribute('href') || '').split('?')[0];
  var keyOf = 'wg-' + t.split('.')[0];
  function el(tag, attrs, kids) { var e = document.createElement(tag); for (var k in attrs || {}) { if (attrs[k] == null) continue; if (k === 'text') e.textContent = attrs[k]; else if (k === 'class') e.className = attrs[k]; else e.setAttribute(k, attrs[k]); } (kids || []).forEach(function (c) { if (c) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); }); return e; }
  function fail(text) { lead.textContent = text; lead.className = 'rt-msg'; }
  if (!t) { fail('This link is missing its code. Please use the link we sent you on WhatsApp.'); return; }
  var store = { at: 0, done: {} }; try { store = Object.assign(store, JSON.parse(localStorage.getItem(keyOf) || '{}')); } catch (e) { /* optional */ }
  function keep() { try { localStorage.setItem(keyOf, JSON.stringify(store)); } catch (e) { /* ticks are optional */ } }
  function copyBtn(text, what) {
    var b = el('button', { class: 'rt-btn rt-btn--light wg-copy', type: 'button', text: 'Copy', 'aria-label': 'Copy ' + what });
    b.addEventListener('click', function () {
      var ok = function () { b.textContent = '✓ Copied'; b.classList.add('is-done'); setTimeout(function () { b.textContent = 'Copy'; b.classList.remove('is-done'); }, 1500); };
      if (navigator.clipboard) navigator.clipboard.writeText(text).then(ok).catch(function () { window.prompt('Copy this', text); });
      else window.prompt('Copy this', text);
    });
    return b;
  }
  // One box of the app: its name, then the text with Copy beside it.
  function field(label, text, hint, copyText) {
    if (!text) return null;
    return el('div', { class: 'wg-field' }, [el('div', { class: 'wg-flab' }, [el('b', { text: label }), copyBtn(copyText || text, label)]), el('p', { class: 'wg-text', text: text }), hint ? el('small', { class: 'wg-hint', text: hint }) : null]);
  }
  // WhatsApp's price box takes a number: the first amount, digits only ("₦10,000 (then ₦5,000/year)" → 10000).
  function amount(p) { var m = String(p || '').replace(/,/g, '').match(/\d+(\.\d+)?/); return m ? m[0] : String(p || ''); }
  // "₦10,000 (then ₦5,000/year)" → "Then ₦5,000/year."; "from ₦5,000" → "Prices from ₦5,000."
  function priceExtra(p) {
    p = String(p || '').trim(); if (!p) return '';
    var rest = p.replace(/^[^\d]*[\d,.]+/, '').replace(/^[\s(]+|[)\s]+$/g, '');
    if (/^from\b/i.test(p)) return 'Prices from ' + p.replace(/^from\s*/i, '') + '.';
    if (!rest) return '';
    if (rest.charAt(0) === '/') return 'Price is per ' + rest.slice(1).replace(/[.]?$/, '.');
    return rest.charAt(0).toUpperCase() + rest.slice(1).replace(/[.]?$/, '.');
  }
  function note(text) { return el('p', { class: 'wg-note', text: text }); }
  // A numbered card (one catalogue item, one quick reply): clearly apart from the next one.
  // A picture to save on the phone, then pick in WhatsApp.
  function slug(t) { return String(t || 'picture').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'picture'; }
  function picture(url, name, wide) {
    return el('div', { class: 'wg-pic' }, [el('img', { src: url, alt: '', class: wide ? 'is-wide' : null, loading: 'lazy' }),
      el('a', { class: 'wg-save', href: url, download: slug(name) + (/\.png(\?|$)/i.test(url) ? '.png' : '.jpg'), target: '_blank', rel: 'noopener', text: '⬇ Save picture' })]);
  }
  function card(title, kids) { return el('section', { class: 'wg-card' }, [el('h3', { text: title })].concat(kids)); }

  fetch(api).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); }).then(function (x) {
    if (!x.ok) { fail((x.j && x.j.error) || 'This link isn\'t valid.'); return; }
    var g = x.j, p = g.profile || {};
    if (!g.ready) { fail('We\'re finishing a few parts of your setup. We\'ll send you this link again when it\'s ready: it will then show everything to copy.'); return; }
    var CAT = g.scope === 'catalog';
    $('wg-title').textContent = (CAT ? 'Set up your WhatsApp catalogue' : 'Set up your WhatsApp Business') + (g.first ? ', ' + g.first : '');
    lead.textContent = CAT ? 'Every product for ' + (g.business || 'your business') + ' is ready: save each picture, then copy the name, price and description into WhatsApp Business, one item at a time.' : 'Everything for ' + (g.business || 'your business') + ' is written for you. Keep WhatsApp Business open beside this page: one step at a time, tap Copy and paste into the same box in the app. About 15 minutes.';
    help.hidden = false;

    // The steps, in the order WhatsApp Business asks for them.
    function catalogueStep() { return { title: 'Catalogue', where: 'Business tools → Catalogue → Add new item. Do one item at a time, then tap Save before the next.', kids:
      g.catalogue.map(function (it, i) {
        // WhatsApp's price box takes digits only, so it shows just the amount; anything else in the price
        // ("then ₦5,000/year", "from") goes at the end of the description.
        var extra = priceExtra(it.price), desc = [it.description, extra].filter(Boolean).join(' ');
        var pics = it.photo ? [picture(it.photo, it.name), note('Tap ⬇ Save picture, then in WhatsApp tap Add images and choose it.' + (it.photo_kind === 'ai' ? ' This is a sample picture: use a real photo of your item when you can.' : ''))] : [note('Add images: a photo of this item.')];
        return card('Item ' + (i + 1) + ' of ' + g.catalogue.length, pics.concat([field('Item name', it.name),
          field('Price (numbers only)', amount(it.price), 'Paste with the Copy button, or type it. Don\'t select the text by hand: WhatsApp drops the letters and joins the numbers.' + (extra ? ' "' + extra + '" is added to the description below.' : '')),
          field('Description', desc)]));
      }) }; }
    var S = [];
    // The catalogue-only service: products, collections, then sharing the catalogue.
    if (CAT) {
      S.push(catalogueStep());
      var groups = {}, order = []; g.catalogue.forEach(function (it) { var c = (it.collection || '').trim(); if (!c) return; if (!groups[c]) { groups[c] = []; order.push(c); } groups[c].push(it.name); });
      if (order.length) S.push({ title: 'Collections', where: 'Business tools → Catalogue → Collections (or ⋮ → Collections) → New collection. Paste the name, tick its items, then Save. Do the next one the same way.', kids:
        order.map(function (c, i) { return card('Collection ' + (i + 1) + ' of ' + order.length, [field('Collection name', c), note('Tick these items: ' + groups[c].join(' · '))]); }) });
      S.push({ title: 'Share your catalogue', where: 'Business tools → Catalogue → tap the share icon at the top → Copy link. Send the link to customers and put it on your Instagram, Facebook and website.', kids: [
        g.status ? note('Then tell everyone: tap ⬇ Save picture, open the Status tab in WhatsApp, tap the camera and choose it.') : null,
        g.status ? picture(g.status, (g.business || '') + ' catalogue status') : null] });
    } else {
    S.push({ title: 'Business profile', where: 'In WhatsApp Business: ⋮ (top right) → Settings → Business tools → Business profile. Fill the boxes from top to bottom:', kids: [
      g.logo ? note('Profile photo: tap ⬇ Save picture, then tap the photo at the top of your profile and choose it.') : note('Profile photo: tap the photo at the top and choose your logo.'),
      g.logo ? picture(g.logo, (g.business || '') + ' logo') : null,
      g.cover ? note('Cover photo: tap ⬇ Save picture, then tap the camera on the big picture at the top of your profile and choose it.') : null,
      g.cover ? picture(g.cover, (g.business || '') + ' cover', true) : null,
      field('Business name', p.name), field('Category', p.category, 'Tap Category, search for it and choose it from WhatsApp\'s list. If it isn\'t there, pick the closest one (you can choose up to 3).'), field('Description', p.description),
      field('Address', p.address, 'You can also tap the map to put a pin.'), field('Business hours', p.hours, 'Tap Business hours → Open for selected hours, then set the days and times.'),
      field('Email', p.email), field('Website', p.website)] });
    if (p.about) S.push({ title: 'About', where: 'Still in Settings: tap your name at the top → About. Paste the line, set how long it shows to the longest choice (so it doesn\'t disappear), and who sees it to Everyone, then tap ✓.', kids: [field('About', p.about, p.about.length > 50 ? 'WhatsApp allows 50 characters: shorten it if the app shows a minus number.' : 'WhatsApp allows up to 50 characters.')] });
    if ((g.catalogue || []).length) S.push(catalogueStep());
    if (g.greeting) S.push({ title: 'Greeting message', where: 'Business tools → Greeting message → turn on Send greeting message → tap the message → paste → OK. Recipients: Everyone → Save.', kids: [field('Greeting message', g.greeting)] });
    if (g.away) S.push({ title: 'Away message', where: 'Business tools → Away message → turn on Send away message → tap the message → paste → OK. Schedule: Outside of business hours → Save.', kids: [field('Away message', g.away)] });
    if ((g.quick || []).length) S.push({ title: 'Quick replies', where: 'Business tools → Quick replies → + . WhatsApp asks for the message first, then the shortcut. Save, then + for the next. In any chat, type / to use one.', kids:
      g.quick.map(function (q, i) { return card('Reply ' + (i + 1) + ' of ' + g.quick.length + ': /' + q.shortcut, [field('Reply message', q.message), field('Shortcut', q.shortcut, 'Type it without the /.')]); }) });
    if ((g.quick || []).length) S.push({ title: 'Ask for name and email (optional)', where: 'Still in Quick replies: tap Request contact information (near the bottom). Paste the message, tick only Name and Email, then Save. Send it when a customer is ready to order, so you can email their invoice or receipt.', kids: [
      field('Message', 'To send your order details and receipt, please share your name and email.', 'You already have their phone number from the chat, so you don\'t need to ask for it.')] });
    if ((g.labels || []).length) S.push({ title: 'Labels (Lists)', where: 'WhatsApp is renaming Labels to Lists. Newer app: tap Tools (bottom) → Lists → New list. Older app: Chats tab → ⋮ → Labels → +. Can\'t find either? Hold any chat → tap the label icon → New. Make one for each name below.', kids: g.labels.map(function (l, i) { return field('Label ' + (i + 1), l); }) });
    S.push({ title: 'Your chat link', where: 'Newer app: Tools → ⋮ (top right) → Short link. Older app: ⋮ → Settings → Business tools → Short link. Turn on Default message, tap the pencil and paste the message below. Then copy the link it shows and put it on your Instagram, Facebook and website. Your Scan to chat poster comes in our WhatsApp chat.', kids: [g.link_text ? field('Default message', g.link_text, 'Paste it after tapping the pencil next to Default message.') : null] });
    }

    // One screen per step: progress, the step, Previous / Next.
    var n = S.length, top = el('div', { class: 'wg-prog' }), bar = el('div', { class: 'wg-bar' }), body = el('div', { class: 'wg-page' });
    var prev = el('button', { class: 'rt-btn rt-btn--light', type: 'button', text: '← Previous' }), next = el('button', { class: 'rt-btn', type: 'button', text: 'Next →' });
    var dots = el('ol', { class: 'wg-dots', 'aria-label': 'Steps' });
    S.forEach(function (s, i) { var b = el('button', { type: 'button', 'aria-label': 'Step ' + (i + 1) + ': ' + s.title, text: String(i + 1) }); b.addEventListener('click', function () { show(i); }); dots.appendChild(el('li', {}, [b])); });
    steps.appendChild(top); steps.appendChild(dots); steps.appendChild(body); steps.appendChild(el('div', { class: 'wg-nav' }, [prev, next]));
    function show(i) {
      store.at = Math.max(0, Math.min(n, i)); keep(); body.innerHTML = '';
      Array.prototype.forEach.call(dots.querySelectorAll('button'), function (b, k) { b.className = (k === store.at ? 'is-on ' : '') + (store.done[k] ? 'is-done' : ''); if (k === store.at) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); });
      if (store.at === n) {
        top.textContent = 'All done 🎉';
        body.appendChild(el('section', { class: 'wg-step' }, [el('h2', { text: CAT ? 'Your WhatsApp catalogue is ready' : 'Your WhatsApp Business is set up' }), note('Send us a message on WhatsApp and we\'ll check that everything looks right.'),
          el('a', { class: 'rt-btn', target: '_blank', rel: 'noopener', href: waBase + '?text=' + encodeURIComponent('Hello, I\'ve finished setting up my WhatsApp Business. Please check it.'), text: '💬 Ask us to check it' })]));
        prev.hidden = false; next.hidden = true; window.scrollTo(0, steps.offsetTop - 10); return;
      }
      var s = S[store.at];
      top.textContent = 'Step ' + (store.at + 1) + ' of ' + n + ': ' + s.title;
      var tick = el('input', { type: 'checkbox' }); tick.checked = Boolean(store.done[store.at]);
      tick.addEventListener('change', function () { store.done[store.at] = tick.checked; keep(); show(store.at); });
      body.appendChild(el('section', { class: 'wg-step' }, [el('h2', { text: (store.at + 1) + '. ' + s.title }), el('p', { class: 'wg-where', text: '📍 ' + s.where })].concat(s.kids, [
        el('label', { class: 'wg-done' }, [tick, 'I\'ve done this step']),
        el('a', { class: 'wg-stuck', target: '_blank', rel: 'noopener', href: waBase + '?text=' + encodeURIComponent('Hello, I\'m stuck on step ' + (store.at + 1) + ' (' + s.title + ') of my WhatsApp Business setup.'), text: '💬 Stuck on this step?' })])));
      prev.hidden = store.at === 0; next.hidden = false;
      next.textContent = store.at === n - 1 ? 'Finish ✓' : 'Next: ' + S[store.at + 1].title + ' →';
      window.scrollTo(0, steps.offsetTop - 10);
    }
    prev.addEventListener('click', function () { show(store.at - 1); });
    next.addEventListener('click', function () { if (!store.done[store.at]) { store.done[store.at] = true; keep(); } show(store.at + 1); });
    show(Math.min(store.at || 0, n));
  }).catch(function () { fail('No connection. Please check your internet and reload.'); });
})();
