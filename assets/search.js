/* 🔍 Site search: the magnifier in the header opens a box that finds our pages and sections as you type
   (works offline, nothing sent anywhere). No match: search the help page, or ask the chat. */
(function () {
  'use strict';
  var P = [
    ['Home', '/', 'start company about sirraddo global limited'],
    ['Contact us', '/#contact', 'phone whatsapp email address office call reach'],
    ['Business websites and prices', '/websites#packages', 'website package price cost starter business online store how much'],
    ['Starter website', '/websites#pkg-starter', 'small website 5 pages cheap'],
    ['Business website', '/websites#pkg-business', 'google maps staff email blog'],
    ['Online store', '/websites#pkg-online-store', 'ecommerce shop sell products cart pay online paystack'],
    ['Work out your project price', '/websites#quote', 'quote calculator estimate cost'],
    ['Sample websites by kind of business', '/websites#showcase', 'examples sample portfolio lookbook'],
    ['Websites we have built', '/websites#work', 'portfolio clients examples'],
    ['Yearly renewal', '/websites#renewal-title', 'renew renewal yearly hosting domain'],
    ['Website questions (FAQ)', '/websites#faq-title', 'faq questions website'],
    ['Live demo websites', '/demo', 'demo try salon restaurant church school hotel clinic filling station store'],
    ['Website templates', '/templates', 'templates designs layouts'],
    ['Mini website', '/services#sv-minisite', 'mini website one page cheap simple link qr code'],
    ['QR menu / price list', '/services#sv-qrmenu', 'qr menu price list restaurant scan'],
    ['Google Maps listing', '/services#sv-maps', 'google maps business profile listed found near me'],
    ['WhatsApp Business setup', '/services#sv-whatsapp', 'whatsapp business catalogue quick replies'],
    ['Domain and business email', '/services#sv-domain', 'domain com.ng email info@'],
    ['CV and cover letter', '/services#sv-cv', 'cv resume cover letter job'],
    ['Monthly social media posts', '/services#sv-posts', 'monthly posts social media instagram facebook'],
    ['Order a service', '/services#order', 'order buy service'],
    ['Free website check', '/website-check', 'check my website test seo speed google audit free report https'],
    ['My SIRRADDO (my orders)', '/my', 'my orders account login sign in client portal invoice renewal manage link lost'],
    ['Invoice and quote maker (SIRRADDO Invoices)', '/invoices', 'invoice quote receipt maker app bill customer owes payment free pro'],
    ['Invoices: pricing (Free and Pro)', '/invoices#inv-price', 'invoice app price free pro 2000 monthly yearly plan'],
    ['Invoices: questions (FAQ)', '/invoices#inv-faq', 'invoice faq questions cancel pro paystack customers money'],
    ['Log in to SIRRADDO Invoices', '/invoices-app?login=1', 'invoice login sign in account'],
    ['Flyers, logos and designs: order', '/design#order', 'design flyer logo business card brand kit order graphics poster'],
    ['Design samples', '/design-samples', 'samples examples designs gallery'],
    ['Sample flyers', '/design-samples/flyers', 'flyer samples'],
    ['Sample menus and price lists', '/design-samples/menus', 'menu price list samples'],
    ['Sample social media posts', '/design-samples/social-media', 'social media posts instagram'],
    ['Sample business cards', '/design-samples/business-cards', 'business card samples'],
    ['Sample logos', '/design-samples/logos', 'logo samples'],
    ['Sample invitations', '/design-samples/invitations', 'invitation wedding birthday programme'],
    ['Animated status videos', '/design-samples/status-videos', 'animated video status tiktok moving'],
    ['Bulk and package orders', '/bulk', 'bulk package many designs church school company'],
    ['Free tools', '/tools', 'tools free qr code generator'],
    ['Become an agent (earn commission)', '/agents', 'agent earn commission refer money'],
    ['Help and common questions', '/help', 'help faq questions support track order'],
    ['Clinic and hospital websites', '/clinic-hospital-websites-nigeria', 'clinic hospital pharmacy health'],
    ['Hotel websites', '/hotel-websites-nigeria', 'hotel shortlet guest house booking'],
    ['School websites', '/school-websites-nigeria', 'school academy admission'],
    ['Real estate websites', '/real-estate-websites-nigeria', 'real estate property land agent'],
    ['Filling station websites', '/filling-station-websites-nigeria', 'filling station fuel gas plant'],
    ['Online store websites', '/ecommerce-online-store-nigeria', 'ecommerce online store shop'],
    ['Store owner login (My store)', '/mystore', 'my store login orders products staff'],
    ['Your data (privacy requests)', '/my-data', 'delete my data privacy request'],
    ['Privacy policy', '/privacy', 'privacy policy data'],
    ['Terms', '/terms', 'terms conditions'],
    ['Refunds', '/refunds', 'refund money back cancel'],
    ['ZAPPI PAY (airtime, data, bills)', 'https://zappipay.com.ng', 'zappi pay airtime data electricity cable bills']
  ];
  var words = function (s) { return String(s).toLowerCase().replace(/[^a-z0-9@ ]+/g, ' ').split(/\s+/).filter(Boolean); };
  function find(q) {
    var ws = words(q); if (!ws.length) return [];
    return P.map(function (p) {
      var title = p[0].toLowerCase(), hay = title + ' ' + p[2], score = 0;
      ws.forEach(function (w) { if (title.indexOf(w) >= 0) score += 3; else if (hay.indexOf(w) >= 0) score += 2; else if (w.length > 3 && hay.indexOf(w.slice(0, 4)) >= 0) score += 1; });
      return { p: p, s: score };
    }).filter(function (x) { return x.s > 0; }).sort(function (a, b) { return b.s - a.s; }).slice(0, 8).map(function (x) { return x.p; });
  }
  var box;
  function open() {
    if (!box) {
      box = document.createElement('div'); box.className = 'ss-wrap'; box.hidden = true;
      box.innerHTML = '<div class="ss-panel" role="dialog" aria-modal="true" aria-label="Search the website"><div class="ss-row"><input type="search" placeholder="Search: website price, flyer, logo, QR menu…" aria-label="Search the website" enterkeyhint="search"><button type="button" class="ss-close" aria-label="Close search">✕</button></div><ul class="ss-list"></ul></div>';
      document.body.appendChild(box);
      var input = box.querySelector('input'), list = box.querySelector('.ss-list');
      var draw = function () {
        var q = input.value.trim(), hits = find(q); list.textContent = '';
        (q ? hits : P.slice(1, 7)).forEach(function (p) { var li = document.createElement('li'), a = document.createElement('a'); a.href = p[1]; a.textContent = p[0]; if (/^https?:/.test(p[1])) { a.target = '_blank'; a.rel = 'noopener'; } a.addEventListener('click', close); li.appendChild(a); list.appendChild(li); });
        if (q) {
          var li = document.createElement('li'); li.className = 'ss-more';
          var h = document.createElement('a'); h.href = '/help?q=' + encodeURIComponent(q); h.textContent = (hits.length ? 'More in Help: ' : 'Nothing found. Search Help for ') + '“' + q + '”'; li.appendChild(h);
          var c = document.createElement('button'); c.type = 'button'; c.textContent = '💬 Ask our chat'; c.addEventListener('click', function () { close(); var b = document.querySelector('.chat-launcher, .chat-toggle, [data-chat-open]'); if (b) b.click(); });
          li.appendChild(c); list.appendChild(li);
        }
      };
      input.addEventListener('input', draw);
      input.addEventListener('keydown', function (e) { if (e.key === 'Enter') { var a = list.querySelector('a'); if (a) a.click(), location.href = a.href; } if (e.key === 'Escape') close(); });
      box.addEventListener('click', function (e) { if (e.target === box) close(); });
      box.querySelector('.ss-close').addEventListener('click', close);
      draw();
    }
    box.hidden = false; document.documentElement.classList.add('ss-open');
    setTimeout(function () { box.querySelector('input').focus(); }, 30);
  }
  function close() { if (box) box.hidden = true; document.documentElement.classList.remove('ss-open'); }
  function mount() {
    var host = document.querySelector('.header-inner'); if (!host || host.querySelector('.search-toggle')) return;
    var b = document.createElement('button'); b.type = 'button'; b.className = 'search-toggle theme-toggle'; b.setAttribute('aria-label', 'Search the website');
    b.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>';
    b.addEventListener('click', open);
    var before = host.querySelector('.theme-toggle') || host.querySelector('.menu-toggle') || host.querySelector('.site-nav');
    if (before) host.insertBefore(b, before); else host.appendChild(b);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();
  // /help?q=…: open the answers that match and go to the first one.
  function helpQuery() {
    var q = new URLSearchParams(location.search).get('q'); if (!q || !/^\/help/.test(location.pathname)) return;
    var ws = words(q).filter(function (w) { return w.length > 2; }); if (!ws.length) return;
    var hits = [].slice.call(document.querySelectorAll('main details')).filter(function (d) { var t = d.textContent.toLowerCase(); return ws.some(function (w) { return t.indexOf(w) >= 0; }); });
    hits.forEach(function (d) { d.open = true; d.classList.add('ss-hit'); });
    if (hits[0]) setTimeout(function () { hits[0].scrollIntoView({ block: 'start', behavior: 'smooth' }); }, 200);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', helpQuery); else setTimeout(helpQuery, 300);
  window.SirSearch = { find: find, open: open };
})();
