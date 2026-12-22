// SIRRADDO GLOBAL LIMITED — small helpers: mobile menu + WhatsApp contact form.
(function () {
  // ----- Mobile menu -----
  var toggle = document.querySelector('.menu-toggle');
  var nav = document.getElementById('site-nav');
  if (toggle && nav) {
    var setOpen = function (open) {
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
      nav.classList.toggle('is-open', open);
    };
    toggle.addEventListener('click', function () {
      setOpen(toggle.getAttribute('aria-expanded') !== 'true');
    });
    nav.addEventListener('click', function (e) {
      if (e.target.closest('a')) setOpen(false);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') {
        setOpen(false);
        toggle.focus();
      }
    });
  }

  // ----- Contact form -> WhatsApp (no server) -----
  var WHATSAPP_NUMBER = '2349011653172'; // international format, no "+" or spaces
  var form = document.getElementById('contact-form');
  if (form) {
    var error = document.getElementById('form-error');
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var fields = ['cf-name', 'cf-reach', 'cf-message'].map(function (id) {
        return document.getElementById(id);
      });
      var firstEmpty = null;
      fields.forEach(function (f) {
        var empty = !f.value.trim();
        f.setAttribute('aria-invalid', empty ? 'true' : 'false');
        if (empty && !firstEmpty) firstEmpty = f;
      });
      if (firstEmpty) {
        error.textContent = 'Please fill in your name, email or phone, and message.';
        firstEmpty.focus();
        return;
      }
      error.textContent = '';
      var text =
        'Hello SIRRADDO GLOBAL LIMITED,\n\n' +
        fields[2].value.trim() +
        '\n\nName: ' + fields[0].value.trim() +
        '\nEmail or phone: ' + fields[1].value.trim();
      // Save the enquiry first (so it appears in the admin page), then open WhatsApp.
      // WhatsApp opens even if saving fails or takes too long.
      var button = form.querySelector('button[type="submit"]');
      button.disabled = true;
      var openWa = function (ref) {
        button.disabled = false;
        var url = 'https://wa.me/' + WHATSAPP_NUMBER + '?text=' + encodeURIComponent(text + (ref ? '\nReference: ' + ref : ''));
        window.location.href = url;
      };
      var timer = new Promise(function (resolve) { setTimeout(function () { resolve(null); }, 8000); });
      Promise.race([
        fetch('/api/lead', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ consent: window.SirConsent ? window.SirConsent.value(form) : null, source: 'contact', name: fields[0].value.trim(), contact: fields[1].value.trim(), details: fields[2].value.trim(), page: location.pathname, from: window.sirraddoFrom ? window.sirraddoFrom() : '' })
        }).then(function (r) { return r.json().catch(function () { return {}; }); }).catch(function () { return null; }),
        timer
      ]).then(function (j) { openWa(j && j.ref); });
    });
  }
  // Links to /services show only when at least one quick service is switched on (Admin → Packages → Side services).
  var svcLinks = document.querySelectorAll('[data-svc-page]');
  if (svcLinks.length) {
    fetch('/api/order').then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      if (!j || !j.pages) return;
      Array.prototype.forEach.call(svcLinks, function (li) { li.hidden = !j.pages[li.getAttribute('data-svc-page')]; });
    }).catch(function () {});
  }

  // Branded dropdown lists (assets/picker.js), loaded only when the page has one (or the order pop-up adds one).
  (function () {
    var loaded = false;
    function load() { if (loaded) return; loaded = true; var sc = document.createElement('script'); sc.src = '/assets/picker.js'; sc.defer = true; document.head.appendChild(sc); }
    if (document.querySelector('select')) return load();
    var mo = new MutationObserver(function () { if (document.querySelector('select')) { mo.disconnect(); load(); } });
    mo.observe(document.body, { childList: true, subtree: true });
  })();
})();

/* Privacy notice + separate marketing opt-in on every form that collects personal data (Phase 8).
   Put <div data-consent></div> in a form; SirConsent.value(form) gives { v, mv, marketing } to send as "consent".
   The wording is edited in Admin → Settings → Policies & notices; the box is never ticked for them. */
(function () {
  var info = null, wait = [];
  function load(cb) {
    if (info) return cb(info);
    wait.push(cb);
    if (wait.length > 1) return;
    fetch('/api/policy').then(function (r) { return r.json(); }).catch(function () { return null; }).then(function (j) {
      info = j && j.notice ? j : { notice: 'We use your details only to reply and do your order. See our <a href="/privacy">Privacy Policy</a>.', notice_v: 1, optin: 'Yes, send me occasional offers. I can stop them at any time.', optin_v: 1 };
      wait.splice(0).forEach(function (f) { f(info); });
    });
  }
  function mount(box) {
    if (!box || box.getAttribute('data-ready')) return;
    box.setAttribute('data-ready', '1');
    box.className = (box.className ? box.className + ' ' : '') + 'consent';
    load(function (j) {
      var p = document.createElement('p'); p.className = 'consent-note'; p.innerHTML = j.notice; // our own saved wording (links only)
      var lab = document.createElement('label'); lab.className = 'consent-opt';
      var cb = document.createElement('input'); cb.type = 'checkbox'; cb.className = 'consent-mk'; cb.checked = false;
      lab.appendChild(cb); lab.appendChild(document.createTextNode(' ' + j.optin));
      box.textContent = ''; box.appendChild(p); box.appendChild(lab);
    });
  }
  function value(scope) {
    var box = scope && scope.querySelector ? (scope.matches && scope.matches('[data-consent]') ? scope : scope.querySelector('[data-consent]')) : null;
    var cb = box && box.querySelector('.consent-mk');
    return { v: info ? info.notice_v : 1, mv: info ? info.optin_v : 1, marketing: Boolean(cb && cb.checked) };
  }
  function scan(root) { Array.prototype.forEach.call((root || document).querySelectorAll('[data-consent]'), mount); }
  window.SirConsent = { mount: mount, value: value, scan: scan };
  // 📑 Long pages of text (privacy, terms, refunds): an "On this page" list of the headings before the first one.
  (function () {
    var art = document.querySelector('article.prose'); if (!art) return;
    var hs = art.querySelectorAll('h2'); if (hs.length < 6) return;
    var used = {};
    var nav = document.createElement('details'); nav.className = 'toc'; nav.open = window.innerWidth >= 720;
    var sum = document.createElement('summary'); sum.textContent = 'On this page (' + hs.length + ' sections)'; nav.appendChild(sum);
    var ol = document.createElement('ol');
    Array.prototype.forEach.call(hs, function (h) {
      if (!h.id) { var base = h.textContent.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'section', id = base, n = 2; while (used[id] || document.getElementById(id)) id = base + '-' + n++; h.id = id; }
      used[h.id] = 1;
      var li = document.createElement('li'), a = document.createElement('a'); a.href = '#' + h.id; a.textContent = h.textContent; li.appendChild(a); ol.appendChild(li);
    });
    nav.appendChild(ol); hs[0].parentNode.insertBefore(nav, hs[0]);
  })();
  // 📦 Package cards on phones: the first 5 features, then "See all N features" (all of them show on wider screens).
  if (window.matchMedia && window.matchMedia('(max-width: 719px)').matches) Array.prototype.forEach.call(document.querySelectorAll('.package ul.ticks'), function (ul) {
    var lis = ul.querySelectorAll(':scope > li'); if (lis.length <= 6) return;
    Array.prototype.forEach.call(lis, function (li, i) { if (i >= 5) li.hidden = true; });
    var b = document.createElement('button'); b.type = 'button'; b.className = 'ticks-more'; b.textContent = 'See all ' + lis.length + ' features';
    b.addEventListener('click', function () { Array.prototype.forEach.call(lis, function (li) { li.hidden = false; }); b.remove(); });
    ul.parentNode.insertBefore(b, ul.nextSibling);
  });
  // ❓ Long FAQ lists show the first 8 questions and a "Show all N questions" button (the rest stay in the page for Google).
  function trimFaq(box) {
    if (box.hasAttribute('data-faq-full')) return; // the Help page lists every answer
    var items = box.querySelectorAll(':scope > details'), old = box.querySelector(':scope > .faq-more');
    if (old) old.remove();
    if (items.length <= 8) return;
    Array.prototype.forEach.call(items, function (d, i) { d.hidden = i >= 8; });
    var b = document.createElement('button'); b.type = 'button'; b.className = 'btn btn--outline faq-more'; b.textContent = 'Show all ' + items.length + ' questions';
    b.addEventListener('click', function () { Array.prototype.forEach.call(items, function (d) { d.hidden = false; }); b.remove(); });
    box.appendChild(b);
  }
  Array.prototype.forEach.call(document.querySelectorAll('.faq'), trimFaq);
  // A question link (#something inside a hidden one) still opens it.
  if (location.hash) { try { var tgt = document.querySelector(location.hash); var dd = tgt && tgt.closest('.faq details'); if (dd && dd.hidden) { dd.closest('.faq').querySelectorAll('details').forEach(function (d) { d.hidden = false; }); var mb = dd.closest('.faq').querySelector('.faq-more'); if (mb) mb.remove(); } } catch (e) { /* ignore */ } }
  // The websites page FAQ shows your edited FAQ (Admin → Settings → FAQ) once you've saved your own list.
  (function () {
    var box = document.querySelector('[data-faq-all]');
    if (!box || !window.fetch) return;
    fetch('/api/policy?faq=all').then(function (r) { return r.json(); }).then(function (j) {
      if (!j || !j.custom || !(j.questions || []).length) return;
      box.textContent = '';
      j.questions.forEach(function (x) {
        var d = document.createElement('details'), s = document.createElement('summary'), p = document.createElement('p');
        s.textContent = x.q; p.textContent = x.a; d.appendChild(s); d.appendChild(p); box.appendChild(d);
      });
      trimFaq(box);
    }).catch(function () {});
  })();
  // ❓ Common questions under the order forms (the ones ticked "Common" in Admin → Settings → FAQ).
  (function () {
    var boxes = document.querySelectorAll('[data-faq-common]');
    if (!boxes.length || !window.fetch) return;
    // A page that already has its own FAQ section doesn't repeat the same questions under the form.
    if (document.querySelector('.faq')) return;
    fetch('/api/policy?faq=1').then(function (r) { return r.json(); }).then(function (j) {
      var qs = (j && j.questions) || [];
      if (!qs.length) return;
      boxes.forEach(function (b) {
        b.textContent = '';
        var h = document.createElement('h3'); h.textContent = 'Common questions'; b.appendChild(h);
        qs.forEach(function (x) {
          var d = document.createElement('details'), s = document.createElement('summary'), p = document.createElement('p');
          s.textContent = x.q; p.textContent = x.a; d.appendChild(s); d.appendChild(p); b.appendChild(d);
        });
        var more = document.createElement('p'); more.innerHTML = '<a href="/help">More answers</a> · Placed an order? Use <em>Need help?</em> on your tracking page.'; b.appendChild(more);
        b.hidden = false;
      });
    }).catch(function () {});
  })();

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { scan(); }); else scan();
})();
// Contact form quick message pills (home page and /contact): fill the message box; the customer can still edit it.
document.querySelectorAll('.cf-pill').forEach(function (b) { b.addEventListener('click', function () { var m = document.getElementById('cf-message'); if (!m) return; m.value = b.getAttribute('data-msg'); m.focus(); m.setSelectionRange(m.value.length, m.value.length); }); });
