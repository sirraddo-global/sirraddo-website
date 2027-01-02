// SIRRADDO admin page: customer requests, clients and renewals, assistant questions and chats,
// invoices and receipts, settings. Talks to /api/requests (password in the Authorization header).
(function () {
  'use strict';
  // Two doors to the same app: /admin for the owner (password only), /staff for staff (username + password).
  var STAFF_PAGE = document.body.getAttribute('data-mode') === 'staff';
  var KEY = STAFF_PAGE ? 'sirraddo-staff' : 'sirraddo-admin';
  var $ = function (id) { return document.getElementById(id); };
  // 🔄 A new version on the server: an Admin page left open keeps running the old code (so "Make the files again" made
  // the old layout). It checks for a newer build when you come back to it and every few minutes, and offers a reload.
  (function () {
    var me = document.querySelector('script[src*="admin.js?v="]'), mine = me ? (/[?&]v=([\w-]+)/.exec(me.src) || [])[1] : '';
    if (!mine) return; var shown = false, last = 0;
    function check() {
      if (shown || Date.now() - last < 60000) return; last = Date.now();
      fetch(location.pathname, { cache: 'no-store', credentials: 'same-origin' }).then(function (r) { return r.ok ? r.text() : ''; }).then(function (html) {
        var now = (/admin\.js\?v=([\w-]+)/.exec(html) || [])[1]; if (!now || now === mine || shown) return; shown = true;
        var bar = document.createElement('div'); bar.className = 'admin-update'; bar.setAttribute('role', 'status');
        bar.innerHTML = '<span>🔄 A new version of Admin is ready.</span>';
        var b = document.createElement('button'); b.type = 'button'; b.textContent = 'Reload now'; b.onclick = function () { location.reload(); };
        bar.appendChild(b); document.body.appendChild(bar);
      }).catch(function () {});
    }
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') check(); });
    setInterval(check, 180000); setTimeout(check, 5000);
  })();

  var COMPANY = {
    name: 'SIRRADDO GLOBAL LIMITED',
    rc: 'RC 9939920', tin: 'TIN 2623092457685',
    address: 'Ibadan, Oyo State, Nigeria',
    phone: '+234 901 165 3172', email: 'info@sirraddo.com.ng'
  };
  var PACKAGES = ['Starter website', 'Business website', 'Online Store', 'Custom app', 'Business software', 'ZAPPI PAY', 'Flyer design', 'Social media designs', 'Business card design', 'Logo design', 'Brand kit', 'Invitation design', 'Google Maps listing', 'WhatsApp Business setup', 'CV design', 'CV + cover letter', 'Mini website', 'Domain + business email', 'QR menu / price list', 'Monthly social media posts', 'Other'];
  var DEFAULT_QUOTE = { 'Starter website': 50000, 'Business website': 100000, 'Online Store': 150000, 'Flyer design': 5000, 'Social media designs': 15000, 'Business card design': 5000, 'Logo design': 20000, 'Brand kit': 45000, 'Invitation design': 5000, 'Google Maps listing': 7000, 'WhatsApp Business setup': 5000, 'CV design': 3000, 'CV + cover letter': 5000, 'Mini website': 10000, 'Domain + business email': 15000, 'QR menu / price list': 10000, 'Monthly social media posts': 20000 };
  // "Business: wants Google Maps…" (from the chat assistant) -> 'Business website'
  // What the assistant suggested ("WhatsApp Business setup (₦10,000) for…", "Business: wants Google Maps…"):
  // a quick service by its exact name first (so "WhatsApp Business setup" is never read as a Business website).
  function recommendedPackage(text) {
    var full = String(text || '').toLowerCase(), t = full.split(/[:(]/)[0].trim();
    var names = (state.quick || []).map(function (q) { return q.interest; }).concat(Object.keys(DEFAULT_QUOTE)).filter(Boolean)
      .sort(function (a, b) { return b.length - a.length; });
    for (var i = 0; i < names.length; i++) if (t.indexOf(names[i].toLowerCase()) === 0 || t === names[i].toLowerCase()) return names[i];
    for (var j = 0; j < names.length; j++) if (t.indexOf(names[j].toLowerCase()) >= 0) return names[j];
    return /^(online )?store\b|^shop\b/.test(t) ? 'Online Store' : /^business( website)?$/.test(t) ? 'Business website' : /^starter( website)?$/.test(t) ? 'Starter website' : null;
  }
  // Today's price: a quick service's price from Settings, else the package price.
  function priceFor(interest) { var q = (state.quick || []).filter(function (x) { return x.interest === interest; })[0]; return q && q.price ? q.price : DEFAULT_QUOTE[interest]; }
  var DEFAULT_RENEWAL = { 'Starter website': 25000, 'Business website': 40000 };
  var IDEA_LABELS = { recommended: 'Package suggested', business_name: 'Business name', what_they_do: 'What they do', location: 'Location', customers: 'Customers',
    goals: 'Goals', pages: 'Pages wanted', products_services: 'Products / services', style: 'Colours and style', examples: 'Websites they like',
    slogan: 'Slogan', hours: 'Opening hours', domain: 'Domain', has_logo: 'Logo', special: 'Other wishes' };
  var STAGE_LABEL = { '': 'Not started', content: 'Waiting for content', building: 'Building', review: 'Preview sent', live: 'Live' };
  var PREVIEW_LABEL = { sent: ['Waiting for customer', 'is-new'], changes: ['Changes asked', 'is-due'], approved: ['Approved', 'is-won'] };
  var DEFAULT_HANDOVER_TERMS = "Small fixes to text and photos are free for 30 days after your website goes live. After that, tell us what you'd like changed and we'll quote it before we start. Your yearly renewal keeps your domain, hosting, SSL certificate, business email and backups running.";
  var TEMPLATES = {
    tpl_new: { label: 'First contact', text: 'Hello {name}, this is SIRRADDO GLOBAL LIMITED. Thank you for your interest in our {package} package. Could you tell us a bit more about your business so we can get started?' },
    tpl_quoted: { label: 'Quote follow-up', text: 'Hello {name}, following up on your {package} quote of {amount}. To start, we need a {deposit_pct} deposit of {deposit}, and the balance when your site is ready. Any questions, just ask.' },
    tpl_won: { label: 'Send your content', text: 'Hello {name}, thank you for choosing SIRRADDO! To begin, please send your logo, photos, a short business description and your contact details. Your website will be live within 7 working days after we receive them.' },
    tpl_payment: { label: 'Payment received', text: 'Hello {name}, we have received your payment, thank you. Total paid: {paid}. Balance: {balance}.' },
    tpl_brief: { label: 'Send project form', text: 'Hello {name}, thank you for your deposit! Please fill in your project details here: {brief_link}\nIt takes about 10-15 minutes, and you can save and finish later with the same link.' },
    tpl_invoice: { label: 'Send invoice', text: 'Hello {name}, here is your invoice for the {package} package. Total: {amount}. Paid: {paid}. Balance: {balance}. View or save it here: {doc_link}\nPay online: {pay_link}' },
    tpl_receipt: { label: 'Send receipt', text: 'Hello {name}, thank you for your payment of {last_payment}. Your receipt: {doc_link}' },
    tpl_preview: { label: 'Send website preview', text: 'Hello {name}, your website preview is ready! Please look through every page here: {preview_link}\nAt the bottom you can approve it or tell us what to change.' },
    tpl_handover: { label: 'Website is live (handover)', text: 'Hello {name}, your website is now live at {website}! Here is your handover pack: your domain, email and renewal details, your private Manage link (change prices, opening hours, numbers and more yourself, and approve customer reviews) and how to get on Google Maps: {doc_link}' },
    tpl_renewal: { label: 'Renewal reminder', text: 'Hello {name}, your website renewal of {renewal_amount} is due on {renewal_due}. It covers your domain, hosting, SSL, business email and backups. Please let us know once you have paid so everything keeps running.\nPay online: {pay_link}' },
    tpl_review: { label: 'Ask for a review', text: 'Hello {name}, thank you for choosing SIRRADDO! If you are happy with your website, would you rate us? It takes a minute, and you can add your photo or logo: {review_link}' }
  };

  var password = null;
  var typedPw = null; // a staff member's password, kept in memory only for the "choose your new password" screen
  function b64url(t) { return btoa(unescape(encodeURIComponent(t))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  var LONG = STAFF_PAGE ? 'sirraddo-staff-session' : 'sirraddo-admin-session'; // "keep me logged in": a 30-day token (never the password) in this device's storage
  try { password = localStorage.getItem(LONG) || sessionStorage.getItem(KEY); } catch (e) { /* storage blocked */ }
  // The installable Admin app (Add to Home screen / Install app).
  if ('serviceWorker' in navigator && !STAFF_PAGE) {
    window.addEventListener('load', function () { navigator.serviceWorker.register('/admin-sw.js', { scope: '/admin' }).catch(function () {}); });
  }
  var state = {
    tab: (/^#(questions|chats|assistant)$/.test(location.hash) ? location.hash.slice(1) : /^#req=SGL-\d+$/i.test(location.hash) ? 'requests' : 'dashboard'), requests: [], unanswered: [], settings: {}, statuses: [], stages: [], chats: null,
    open: {}, filters: { q: (location.hash.match(/^#req=(SGL-\d+)$/i) || [])[1] || '', status: '', interest: '', due: false }, chatQuery: '', canEmail: false, canPay: false, justPaid: {}
  };

  // ---------- Small helpers ----------
  function el(tag, attrs, children) {
    var n = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === 'text') n.textContent = v;
      else if (k === 'class') n.className = v;
      else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), v);
      else if (k === 'value') n.value = v;
      else n.setAttribute(k, v === true ? '' : v);
    });
    (children || []).forEach(function (c) {
      if (c == null || c === false) return;
      n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return n;
  }
  function naira(n) { return n == null || n === '' ? '-' : '₦' + Number(n).toLocaleString('en-NG'); }
  function today() {
    var d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 10);
  }
  function addYears(dateStr, n) {
    var d = new Date(dateStr + 'T12:00:00'); d.setFullYear(d.getFullYear() + n);
    return d.toISOString().slice(0, 10);
  }
  function daysUntil(dateStr) {
    if (!dateStr) return null;
    return Math.round((new Date(dateStr + 'T00:00:00') - new Date(today() + 'T00:00:00')) / 86400000);
  }
  function when(s) {
    try { return new Date(s).toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' }); } catch (e) { return s; }
  }
  function niceDate(s) {
    try { return new Date(s + 'T12:00:00').toLocaleDateString('en-NG', { dateStyle: 'medium' }); } catch (e) { return s; }
  }
  function waNumber(contact) {
    var d = String(contact || '').replace(/\D/g, '');
    if (d.length < 10) return null;
    return d.charAt(0) === '0' ? '234' + d.slice(1) : d;
  }
  function payments(r) { return Array.isArray(r.payments) ? r.payments : []; }
  function emailOf(r) { return r.email || (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.contact || '') ? r.contact : null); }
  function docUrl(r, type) { return location.origin + '/doc?t=' + r.doc_token + '&type=' + type; }
  function paid(r, kind) {
    return payments(r).filter(function (p) { return !kind || p.kind === kind; })
      .reduce(function (s, p) { return s + Number(p.amount || 0); }, 0);
  }
  function balance(r) { return r.quote_amount == null ? null : Math.max(0, r.quote_amount - paid(r, 'project')); }
  function isOpen(r) { return r.status !== 'won' && r.status !== 'lost'; }
  function followUpDue(r) { var d = daysUntil(r.follow_up_on); return isOpen(r) && d !== null && d <= 0; }
  function setError(msg) { $('app-error').textContent = msg || ''; }
  var statusTimer;
  function flash(msg) {
    setError(''); // a success clears any old error message
    $('app-status').textContent = msg;
    clearTimeout(statusTimer);
    statusTimer = setTimeout(function () { $('app-status').textContent = ''; }, 2500);
  }

  function api(method, body, query) {
    return fetch('/api/requests' + (query || ''), {
      method: method,
      headers: { 'Authorization': 'Bearer ' + password, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) throw Object.assign(new Error(j.error || 'Request failed'), { status: r.status });
        return j;
      });
    });
  }
  // 💬 Every WhatsApp message opened from admin (wa.me links are free) is logged with a category, for the cost
  // estimate in Settings → WhatsApp costs. A marketing message to someone who said no asks first.
  function waCategory(text) {
    if (state.tab === 'marketing' || /\b(offer|discount|% off|greeting|merry|happy (new year|eid|easter|sallah|independence)|promo|referral code|sale)\b/i.test(text)) return 'marketing';
    if (/remind|pay|invoice|balance|receipt|ready|deliver|track|download|agreement|order|link/i.test(text)) return 'utility';
    return 'service';
  }
  function waDigits(url) { var m = String(url).match(/wa\.me\/(\d{6,15})/); return m ? m[1] : ''; }
  function waRequest(digits, text) {
    var ref = String(text).match(/SGL-(\d{4,})/);
    if (ref) return Number(ref[1]);
    var d = String(digits).slice(-10), hit = (state.requests || []).filter(function (r) { return String(r.contact || '').replace(/\D/g, '').slice(-10) === d; })[0];
    return hit ? hit.id : null;
  }
  function saidNoToMarketing(digits) {
    var d = String(digits).slice(-10), rows = (state.requests || []).filter(function (r) { return d.length === 10 && String(r.contact || '').replace(/\D/g, '').slice(-10) === d; });
    return rows.some(function (r) { return r.desk && r.desk.consent && r.desk.consent.marketing !== true; }) && !rows.some(function (r) { return r.desk && r.desk.consent && r.desk.consent.marketing === true; });
  }
  function waCheck(url) {
    var text = ''; try { text = decodeURIComponent((String(url).split('text=')[1] || '').replace(/\+/g, ' ')); } catch (e) { text = ''; }
    var to = waDigits(url), cat = waCategory(text);
    if (cat === 'marketing' && to && saidNoToMarketing(to) && !window.confirm('This customer did not agree to marketing messages. Send anyway? (Only if it is not marketing.)')) return false;
    if (password) api('POST', { action: 'wa_log', to: to, category: cat, kind: state.tab || '', id: waRequest(to, text) }).catch(function () {});
    return true;
  }
  (function () {
    var open0 = window.open;
    window.open = function (url) { if (/^https:\/\/(wa\.me|api\.whatsapp\.com)\//.test(String(url || '')) && !waCheck(url)) return null; return open0.apply(window, arguments); };
    document.addEventListener('click', function (e) {
      var a = e.target && e.target.closest ? e.target.closest('a[href^="https://wa.me/"]') : null;
      if (a && !waCheck(a.href)) e.preventDefault();
    }, true);
  })();
  function fail(err) {
    if (err.status === 401 || err.status === 429) { logout(); $('login-error').textContent = err.message; return; }
    setError(err.message);
  }
  function replaceRequest(row) {
    state.requests = state.requests.map(function (r) { if (r.id === row.id && r.review_link && !row.review_link) row.review_link = r.review_link; return r.id === row.id ? row : r; });
  }
  function update(r, fields, msg) {
    fields.id = r.id;
    return api('PATCH', fields).then(function (row) {
      replaceRequest(row); setError(''); flash(msg || 'Saved'); render();
    }).catch(fail);
  }

  // ---------- Loading, login, tabs ----------
  function load() {
    setError('');
    return api('GET', null, '?view=all').then(function (j) {
      state.requests = j.requests || [];
      state.unanswered = j.unanswered || [];
      state.settings = j.settings || {};
      state.quick = j.quick || [];
      state.quickExtras = j.quick_extras || {}; state.extraGuides = j.extra_guides || {}; state.qc = j.quality_checks || []; state.jobStages = j.job_stages || [];
      state.me = j.me || { role: 'owner', perms: [] };
      state.team = j.team || [];
      if (state.me.needs2fa) state.tab = 'access';
      // ✅ "Mark delivered" link from the morning email (#deliver=SGL-0026): find the job and confirm.
      var dm = location.hash.match(/^#deliver=SGL-0*(\d+)$/i);
      if (dm && !state.me.needs2fa) {
        history.replaceState(null, '', location.pathname);
        setTimeout(function () {
          var r = state.requests.filter(function (x) { return x.id === Number(dm[1]); })[0];
          if (!r) { flash('That job wasn\'t found.'); return; }
          if (boardCol(r) === 'delivered') { flash(r.name + '’s job is already marked delivered ✓'); return; }
          state.tab = 'board'; render();
          if (window.confirm('Mark ' + r.name + '’s ' + r.interest + ' as delivered?')) moveOrder(r, 'delivered');
        }, 300);
      }
      if (STAFF_PAGE !== (state.me.role === 'staff')) {
        logout();
        $('login-error').textContent = STAFF_PAGE ? 'This is the staff login. Owner: log in at sirraddo.com.ng/admin.' : 'This is the owner login. Staff: log in at sirraddo.com.ng/staff.';
        return;
      }
      applyRole();
      var tabsBar = document.querySelector('.admin-tabs:not(.admin-subtabs)');
      if (tabsBar) tabsBar.style.display = state.me.must_change ? 'none' : '';
      state.totals = j.totals || null;
      state.statuses = j.statuses || [];
      state.stages = j.stages || [];
      state.canEmail = Boolean(j.can_email_customers);
      state.canPay = Boolean(j.can_pay_online);
      state.canHost = Boolean(j.can_host);
      state.setup = j.setup || [];
      state.emailUsage = j.email_usage || null;
      showApp(true);
      render();
      checkShares();
    }).catch(function (err) {
      if (err.status === 401 || err.status === 429) { logout(); $('login-error').textContent = err.message; }
      else { showApp(true); setError(err.message); }
    });
  }
  // ---------- 📤 Share to library: pictures shared to the installed Admin app (phone gallery, WhatsApp, browser) ----------
  // The app's helper (admin-sw.js) keeps them on this phone until you're logged in as the owner, then they're added to
  // the Inspiration Inbox (Designs tab) and removed from the phone's cache.
  var SHARE_ID = (location.search.match(/[?&]share=([\w-]+)/) || [])[1] || '', shareBusy = false;
  function shareNote(msg, ok) {
    var n = document.getElementById('share-note');
    if (!n) { n = el('div', { id: 'share-note', class: 'admin-share-note', role: 'status' }); $('app').insertBefore(n, $('app').firstChild); }
    n.textContent = ''; n.className = 'admin-share-note' + (ok ? ' is-ok' : '');
    n.appendChild(el('span', { text: msg })); n.appendChild(el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: 'OK', onclick: function () { n.remove(); } }));
  }
  function linkIn(t) { var m = String(t || '').match(/https?:\/\/[^\s<>"]+/); return m ? m[0] : ''; }
  function checkShares() {
    if (SHARE_ID) { try { history.replaceState(null, '', location.pathname); } catch (e) {} }
    var asked = SHARE_ID; SHARE_ID = '';
    if (asked === 'nosw' || asked === 'failed') { shareNote(asked === 'nosw' ? '📤 Sharing works from the installed Admin app. Open Admin from your home screen once, then share the picture again. (Or save it and use "Add from photos" in Designs → Inspiration library.)' : '📤 That share couldn’t be read. Save the picture and use "Add from photos" instead.'); return; }
    if (!window.caches || shareBusy) return;
    caches.open('sirraddo-share').then(function (cache) { return cache.keys().then(function (keys) {
      var ids = []; keys.forEach(function (k) { var m = new URL(k.url).pathname.match(/^\/share-inbox\/([\w-]+)\//); if (m && ids.indexOf(m[1]) < 0) ids.push(m[1]); });
      if (!ids.length) { if (asked) shareNote('📤 Nothing waiting to add (it may already be in the Inbox).'); return; }
      if (!isOwner()) { shareNote('📤 ' + ids.length + ' shared item(s) are waiting on this phone. Only the owner can add to the Inspiration library: log in as the owner to add them.'); return; }
      shareBusy = true; var added = 0, errs = [];
      shareNote('📤 Adding what you shared to the Inspiration Inbox…');
      function one(id) {
        var gone = function () { return Promise.all(keys.filter(function (k) { return new URL(k.url).pathname.indexOf('/share-inbox/' + id + '/') === 0; }).map(function (k) { return cache.delete(k); })); };
        return cache.match('/share-inbox/' + id + '/meta').then(function (r) { return r ? r.json() : { files: 0 }; }).then(function (meta) {
          var link = linkIn(meta.url) || linkIn(meta.text), note = String(meta.text || '').replace(link, '').trim();
          var base = { action: 'insp_add', title: meta.title || '', link: link, my_notes: note, source: 'share' };
          var jobs = [];
          for (var i = 0; i < (meta.files || 0); i++) jobs.push(i);
          if (!jobs.length) return link ? api('POST', base).then(function () { added++; }) : Promise.resolve(errs.push('Shared text without a picture or link was skipped.'));
          return jobs.reduce(function (p, i) { return p.then(function () {
            return cache.match('/share-inbox/' + id + '/' + i).then(function (r) { return r ? r.blob() : null; }).then(function (b) {
              if (!b) return;
              var f = new File([b], 'shared-' + (i + 1) + '.' + ((b.type.split('/')[1]) || 'jpg'), { type: b.type });
              return shrinkForUpload(f, 2000).then(function (data) { return api('POST', Object.assign({}, base, { image: data })); }).then(function () { added++; }).catch(function (e) { errs.push(e.message); });
            });
          }); }, Promise.resolve());
        }).then(gone, function (e) { errs.push(e.message); return gone(); });
      }
      return ids.reduce(function (p, id) { return p.then(function () { return one(id); }); }, Promise.resolve()).then(function () {
        shareBusy = false;
        shareNote('📤 ' + added + ' added to the Inspiration Inbox (Designs tab): add a title and category there.' + (errs.length ? ' ⚠ ' + errs.slice(0, 2).join(' ') : ''), added > 0);
        if (added) { state.inspTab = 'inbox'; setTab('designs'); }
      });
    }); }).catch(function () { shareBusy = false; });
  }
  function showApp(on) {
    $('login').hidden = on; $('app').hidden = !on; $('logout').hidden = !on;
  }
  function logout() {
    password = null; typedPw = null;
    try { sessionStorage.removeItem(KEY); localStorage.removeItem(LONG); } catch (e) { /* ignore */ }
    showApp(false);
  }
  // Staff accounts see only the tabs and parts their permissions allow (the server checks everything too).
  function canDo(perm) { var m = state.me || { role: 'owner' }; return m.role === 'owner' || (perm === 'view') || ((m.perms || []).indexOf(perm) !== -1); }
  function isOwner() { return !state.me || state.me.role === 'owner'; }
  var TAB_PERM = { money: 'money', board: 'build', settings: 'owner', packages: 'owner', marketing: 'marketing', access: 'staff', designs: 'build' };
  function tabAllowed(t) {
    if (state.me && state.me.assigned_only && (t === 'chats' || t === 'questions')) return false; // own-orders-only staff
    var need = TAB_PERM[t];
    if (!need) return true;
    if (need === 'staff') return !isOwner();
    if (need === 'owner') return isOwner();
    return canDo(need);
  }
  function applyRole() {
    Array.prototype.forEach.call(document.querySelectorAll('.admin-tabs button[data-tab]'), function (b) { b.hidden = !tabAllowed(b.getAttribute('data-tab')); });
    if (!tabAllowed(state.tab)) state.tab = 'dashboard';
    var who = $('who');
    if (who) { who.hidden = isOwner(); who.textContent = isOwner() ? '' : 'Signed in as ' + state.me.name; }
  }
  function setTab(tab) {
    if (!tabAllowed(tab)) tab = 'dashboard';
    state.tab = tab;
    Array.prototype.forEach.call(document.querySelectorAll('.admin-tabs button'), function (b) {
      b.setAttribute('aria-pressed', b.getAttribute('data-tab') === tab ? 'true' : 'false');
      if (b.getAttribute('data-tab') === tab && b.scrollIntoView) { try { b.scrollIntoView({ block: 'nearest', inline: 'center' }); } catch (e) { /* old browsers */ } }
    });
    setError('');
    if (tab === 'chats' && state.chats === null) {
      $('view').textContent = 'Loading conversations…';
      api('GET', null, '?view=chats').then(function (j) { state.chats = j.chats || []; render(); }).catch(fail);
      return;
    }
    render();
    window.scrollTo(0, 0);
  }
  function render() {
    var view = $('view');
    view.textContent = '';
    if (state.me && state.me.must_change) { renderMustChange(view); return; }
    var fn = { dashboard: renderDashboard, board: renderBoard, requests: renderRequests, clients: renderClients,
      questions: renderQuestions, chats: renderChats, settings: renderSettings, assistant: renderAssistant, designs: renderDesigns, marketing: renderMarketing, packages: renderPackages, money: renderMoney, playbook: renderPlaybook, access: renderAccess }[state.tab];
    fn(view);
  }

  // ---------- Assistant (advice from lead to handover; it sees the chosen job, never keys) ----------
  var asst = { id: null, msgs: [], busy: false };
  function askAbout(r, question) {
    if (asst.id !== r.id) asst = { id: r.id, msgs: [], busy: false };
    setTab('assistant');
    if (question) sendAssistant(question);
  }
  function sendAssistant(text, files) {
    text = String(text || '').trim();
    files = files || [];
    if ((!text && !files.length) || asst.busy) return;
    asst.msgs.push({ role: 'user', content: text || 'Please look at the attached file' + (files.length > 1 ? 's' : '') + '.', files: files });
    asst.busy = true; render();
    // Files go with the question; only the 2 newest questions with files send theirs again (the AI keeps 4 at most).
    var withFiles = 0, out = asst.msgs.slice().reverse().map(function (m) {
      var f = (m.files || []).length && withFiles < 2 ? m.files : [];
      if (f.length) withFiles++;
      return { role: m.role, content: m.content, files: f.map(function (x) { return { name: x.name, mime: x.mime, data: x.data, text: x.text }; }) };
    }).reverse();
    api('POST', { action: 'assistant', id: asst.id, messages: out }).then(function (j) {
      asst.msgs.push({ role: 'assistant', content: j.reply });
    }).catch(function (e) {
      asst.msgs.push({ role: 'assistant', content: '⚠ ' + (e.message || 'Something went wrong') });
    }).then(function () { asst.busy = false; if (state.tab === 'assistant') { render(); var l = document.querySelector('.asst-log'); if (l) l.scrollTop = l.scrollHeight; } });
  }
  // Service notices: a banner on your website (and the project form, pay and change pages) for planned upgrades,
  // service problems, holiday breaks or any news. It shows from a chosen day and hides itself when it ends.
  function noticesCard() {
    var card = el('div', { class: 'admin-card admin-settings' }, [
      el('h2', { text: 'Service notices' }),
      el('p', { class: 'admin-intro', text: 'Tell customers about a planned upgrade, a problem, a holiday break or any news. It shows as a banner at the top of your website, project form, pay and change pages, and the website chat knows about it. It appears from the day you choose (3 days before by default) and disappears by itself when it ends.' })
    ]);
    var box = el('div', null, [el('p', { class: 'admin-hint', text: 'Loading…' })]);
    card.appendChild(box);
    var kinds = {};
    function form(n, into) {
      n = n || {};
      var kind = el('select', null, Object.keys(kinds).map(function (k) { return el('option', { value: k, text: kinds[k].emoji + ' ' + kinds[k].title }); }));
      kind.value = n.kind || 'upgrade';
      var title = el('input', { value: n.title || kinds[kind.value].title, maxlength: '80' });
      var msg = el('textarea', { rows: '4', maxlength: '600' }); msg.value = n.message || kinds[kind.value].message;
      var date = el('input', { type: 'date', value: n.date || '' });
      var from = el('input', { type: 'time', value: n.from || '' });
      var to = el('input', { type: 'time', value: n.to || '' });
      var showFrom = el('input', { type: 'date', value: n.show_from || '' });
      var on = el('input', { type: 'checkbox' }); on.checked = n.on !== false;
      kind.addEventListener('change', function () {
        var k = kinds[kind.value];
        if (!n.id) { title.value = k.title; msg.value = k.message; }
      });
      into.appendChild(el('div', { class: 'admin-golive' }, [
        el('div', { class: 'admin-grid' }, [field('Type', kind), field('Title', title, 'Shown in bold before the message')]),
        field('Message', msg, 'You can write {date}, {from} and {to}: they become e.g. "Saturday 22 November", "10pm" and "2am".'),
        el('div', { class: 'admin-grid' }, [field('Date', date, 'For upgrades and holidays'), field('From (Lagos time)', from), field('Until', to, 'Earlier than From = the next morning')]),
        el('div', { class: 'admin-grid' }, [field('Show the banner from', showFrom, 'Empty = 3 days before the date (or now if no date)'), el('label', { class: 'admin-check' }, [on, ' Showing (untick to hide it)'])]),
        el('div', { class: 'admin-actions' }, [
          el('button', { class: 'admin-btn', type: 'button', text: n.id ? 'Save notice' : 'Add notice', onclick: function (e) {
            act({ action: 'notice_save', notice: { id: n.id, kind: kind.value, title: title.value, message: msg.value, date: date.value, from: from.value, to: to.value, show_from: showFrom.value, on: on.checked } }, n.id ? 'Notice saved' : 'Notice added', e.currentTarget);
          } }),
          n.id ? el('button', { class: 'admin-btn', type: 'button', text: 'Delete', onclick: function (e) {
            if (window.confirm('Delete this notice?')) act({ action: 'notice_delete', noticeId: n.id }, 'Notice deleted', e.currentTarget);
          } }) : null
        ])
      ]));
    }
    function draw(j) {
      kinds = j.kinds; box.innerHTML = '';
      j.notices.forEach(function (n) {
        var st = { showing: ['Showing now', 'is-won'], scheduled: ['Scheduled', 'is-new'], ended: ['Ended', ''], off: ['Hidden', ''] }[n.status] || ['', ''];
        var d = el('details', { class: 'admin-fold' }, [el('summary', null, [el('span', { class: 'admin-fold-title', text: (kinds[n.kind] || {}).emoji + ' ' + n.title }), badge(st[0], st[1])])]);
        d.appendChild(el('p', { class: 'admin-hint', text: 'Customers see: ' + n.preview }));
        form(n, d);
        box.appendChild(d);
      });
      var add = el('details', { class: 'admin-fold', open: !j.notices.length }, [el('summary', null, [el('span', { class: 'admin-fold-title', text: '+ New notice' })])]);
      form(null, add);
      box.appendChild(add);
    }
    function act(body, okMsg, btn) {
      if (btn) btn.disabled = true;
      api('POST', body).then(function (j) { flash(okMsg); draw(j); }).catch(function (e) { if (btn) btn.disabled = false; fail(e); });
    }
    api('POST', { action: 'notices' }).then(draw).catch(function (e) { box.innerHTML = ''; box.appendChild(el('p', { class: 'admin-error', text: e.message })); });
    return card;
  }
  // ---------- Email usage (Resend free plan: 100 a day, 3,000 a month, shared by every email we send) ----------
  function usageLevel(used, limit) { var p = limit ? used / limit : 0; return p >= 0.9 ? 'danger' : p >= 0.7 ? 'warn' : 'ok'; }
  function usageBar(label, used, limit) {
    var pct = Math.min(100, Math.round(100 * used / (limit || 1))), lvl = usageLevel(used, limit);
    return el('div', { class: 'admin-usage admin-usage--' + lvl }, [
      el('div', { class: 'admin-usage-top' }, [el('b', { text: label }), el('span', { text: used + ' of ' + limit + ' (' + pct + '%)' })]),
      el('div', { class: 'admin-usage-track', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(limit), 'aria-valuenow': String(used), 'aria-label': label }, [el('div', { class: 'admin-usage-fill', style: 'width:' + pct + '%' })])
    ]);
  }
  function todayUsed(u) { return Math.max(u.today.sent, u.today.resend || 0); }
  function monthUsed(u) { return Math.max(u.month.sent, u.month.resend || 0); }
  // Small strip on the dashboard; only stands out when getting close or when Resend refused emails today.
  function emailUsageStrip() {
    var u = state.emailUsage; if (!u) return null;
    var t = todayUsed(u), m = monthUsed(u), lvl = usageLevel(Math.max(t / u.limits.day, m / u.limits.month), 1);
    var blockedToday = u.blocked && String(u.blocked.at).slice(0, 10) === u.today.day;
    var waiting = u.refusedWaiting || 0;
    var box = el('div', { class: 'admin-card admin-usage-strip admin-usage--' + (blockedToday ? 'danger' : waiting ? 'warn' : lvl) }, [
      el('p', null, [el('b', { text: 'Emails today: ' + t + ' of ' + u.limits.day }), ' · this month ' + m + ' of ' + u.limits.month + (blockedToday ? ' · Resend refused emails today (limit reached)' : lvl === 'danger' ? ' · nearly at the limit' : lvl === 'warn' ? ' · getting close' : '') + (waiting ? ' · ' + waiting + ' refused email' + (waiting === 1 ? '' : 's') + ' to send again' : '') + ' ',
        el('button', { class: 'admin-btn', type: 'button', text: 'Details', onclick: function () { state.settingsTab = 'email'; setTab('settings'); } })])
    ]);
    return box;
  }
  function emailUsageCard() {
    var card = el('div', { class: 'admin-card admin-settings' }, [
      el('h2', { text: 'Email usage' }),
      el('p', { class: 'admin-intro', text: 'Every email the system sends (to you and to your customers) counts toward Resend\'s free plan: ' + (state.emailUsage ? state.emailUsage.limits.day : 100) + ' a day (resets at 1am Lagos time) and ' + (state.emailUsage ? state.emailUsage.limits.month : 3000) + ' a month. Past the limit, Resend refuses emails until it resets. Upgrading Resend to Pro removes the daily limit. Our email is only used for our own customers, never for their buyers or visitors.' })
    ]);
    var box = el('div', null, [el('p', { class: 'admin-hint', text: 'Loading…' })]);
    card.appendChild(box);
    // Emails Resend refused (usually the daily limit): kept 30 days to send again once the limit resets.
    var refBox = el('div');
    card.appendChild(refBox);
    function refusedAct(body, okMsg, btn) {
      btn.disabled = true;
      api('POST', body).then(function (j) {
        if (j.result) flash(j.result.sent + ' sent' + (j.result.failed ? ', ' + j.result.failed + ' still refused (' + j.result.error + ')' : ''));
        else flash(okMsg);
        state.emailUsage = j.usage; drawRefused(j.refused || []);
      }).catch(function (e) { btn.disabled = false; fail(e); });
    }
    function drawRefused(list) {
      refBox.innerHTML = '';
      refBox.appendChild(el('h3', { text: 'Refused emails' + (list.length ? ' (' + list.length + ')' : '') }));
      if (!list.length) { refBox.appendChild(el('p', { class: 'admin-hint', text: 'None. If Resend refuses an email (e.g. the daily limit), it waits here so you can send it again.' })); return; }
      refBox.appendChild(el('p', { class: 'admin-hint', text: 'Send them again once the limit has reset (1am Lagos time). Kept for 30 days.' }));
      refBox.appendChild(el('div', { class: 'admin-actions' }, [el('button', { class: 'btn btn--navy', type: 'button', text: 'Send all again', onclick: function (e) { refusedAct({ action: 'email_resend', all: true }, 'Sent', e.currentTarget); } })]));
      list.forEach(function (m) {
        refBox.appendChild(el('div', { class: 'admin-golive' }, [
          el('p', null, [el('b', { text: m.subject }), ' ', badge(m.kind, '')]),
          el('p', { class: 'admin-hint', text: (m.to_us ? 'To you' : 'To ' + m.recipient) + ' · ' + new Date(m.created_at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) + ' · ' + m.error }),
          el('div', { class: 'admin-actions' }, [
            el('button', { class: 'admin-btn', type: 'button', text: 'Send again', onclick: function (e) { refusedAct({ action: 'email_resend', emailId: m.id }, 'Sent', e.currentTarget); } }),
            el('button', { class: 'admin-btn', type: 'button', text: 'Remove', onclick: function (e) { refusedAct({ action: 'email_refused_remove', emailId: m.id }, 'Removed', e.currentTarget); } })
          ])
        ]));
      });
    }
    api('POST', { action: 'email_usage' }).then(function (j) {
      var u = j.usage; state.emailUsage = u; box.innerHTML = '';
      if (!u) { box.appendChild(el('p', { class: 'admin-hint', text: 'No database: usage can\'t be counted.' })); return; }
      if (u.blocked) box.appendChild(el('p', { class: 'admin-error', text: 'Resend last refused an email on ' + new Date(u.blocked.at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) + (u.blocked.why ? ' (' + u.blocked.why.replace(/_/g, ' ') + ')' : '') + '.' }));
      box.appendChild(usageBar('Today', todayUsed(u), u.limits.day));
      box.appendChild(usageBar('This month', monthUsed(u), u.limits.month));
      if (u.today.resend != null) box.appendChild(el('p', { class: 'admin-hint', text: 'Resend\'s own count today: ' + u.today.resend + (u.month.resend != null ? ' · this month: ' + u.month.resend : '') + '.' }));
      if (u.today.byKind.length) {
        box.appendChild(el('h3', { text: 'Today by type' }));
        box.appendChild(el('ul', { class: 'admin-usage-kinds' }, u.today.byKind.map(function (k) { return el('li', { text: k.kind + ': ' + k.sent + (k.failed ? ' (' + k.failed + ' refused)' : '') }); })));
      }
      box.appendChild(el('h3', { text: 'Last 14 days' }));
      var max = Math.max.apply(null, u.days.map(function (d) { return d.sent; }).concat([u.limits.day]));
      box.appendChild(el('div', { class: 'admin-usage-days' }, u.days.slice().reverse().map(function (d) {
        var h = Math.round(100 * d.sent / max), lvl = usageLevel(d.sent, u.limits.day);
        return el('div', { class: 'admin-usage-day', title: d.day + ': ' + d.sent + ' sent' + (d.failed ? ', ' + d.failed + ' refused' : '') }, [
          el('span', { class: 'admin-usage-n', text: String(d.sent) }),
          el('div', { class: 'admin-usage-col admin-usage--' + lvl, style: 'height:' + Math.max(2, h) + '%' }),
          el('span', { class: 'admin-usage-d', text: d.day.slice(8) })
        ]);
      })));
      box.appendChild(el('p', { class: 'admin-hint', text: 'Bars are days in UTC (Resend\'s day). The line at the top of the chart is the daily limit.' }));
      drawRefused(j.refused || []);
    }).catch(function (e) { box.innerHTML = ''; box.appendChild(el('p', { class: 'admin-error', text: e.message })); });
    return card;
  }

  // Reviews of SIRRADDO left on www.sirraddo.com.ng (Websites page). Nothing shows until you choose Show on website.
  function reviewsCard() {
    var card = el('div', { class: 'admin-card admin-settings' }, [
      el('h2', { text: 'Reviews of SIRRADDO' }),
      el('p', { class: 'admin-intro', text: 'Clients rate you on the Websites page of your website, or from their own review link (emailed 7 days after their site goes live; also under their client card → WhatsApp → Ask for a review). Those show as Verified client, with their business and photo. New ones wait here (and you get an email). Choose Show on website for genuine reviews, Hide for fake or rude ones. Shown reviews appear on your website within about 5 minutes.' })
    ]);
    var box = el('div', null, [el('p', { class: 'admin-hint', text: 'Loading…' })]);
    card.appendChild(box);
    function draw(j) {
      box.innerHTML = '';
      if (!j.reviews.length) { box.appendChild(el('p', { class: 'admin-hint', text: 'No reviews yet. Ask happy clients to leave one at sirraddo.com.ng/websites#reviews.' })); return; }
      j.reviews.forEach(function (r) {
        var st = { pending: ['New', 'is-new'], shown: ['On website', 'is-won'], hidden: ['Hidden', ''] }[r.status] || ['', ''];
        var stars = new Array(r.stars + 1).join('\u2605') + new Array(6 - r.stars).join('\u2606');
        box.appendChild(el('div', { class: 'admin-golive' }, [
          r.photo ? el('img', { src: r.photo, alt: '', class: 'admin-rv-photo' }) : null,
          el('p', null, [el('b', { text: stars + '  ' + r.name }), r.business ? ' · ' + r.business : '', ' ', badge(st[0], st[1]), r.client_id ? badge('Verified client', 'is-won') : null]),
          r.body ? el('p', { text: r.body }) : null,
          r.tags_line ? el('p', { class: 'admin-meta', text: r.tags_line }) : null,
          el('p', { class: 'admin-hint', text: new Date(r.created_at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) }),
          el('div', { class: 'admin-actions' }, [
            r.status !== 'shown' ? el('button', { class: 'admin-btn', type: 'button', text: 'Show on website', onclick: function (e) { set(r.id, 'shown', e.currentTarget); } }) : null,
            r.status !== 'hidden' ? el('button', { class: 'admin-btn', type: 'button', text: 'Hide', onclick: function (e) { set(r.id, 'hidden', e.currentTarget); } }) : null
          ])
        ]));
      });
    }
    function set(id, status, btn) {
      btn.disabled = true;
      api('POST', { action: 'review_set', reviewId: id, status: status }).then(function (j) { flash(status === 'shown' ? 'Shown on your website' : 'Hidden'); draw(j); }).catch(function (e) { btn.disabled = false; fail(e); });
    }
    api('POST', { action: 'reviews' }).then(draw).catch(function (e) { box.innerHTML = ''; box.appendChild(el('p', { class: 'admin-error', text: e.message })); });
    return card;
  }
  // Festive greetings: a banner on the website during each festival (automatic) + optional emails you send.
  function greetingsCard() {
    var card = el('div', { class: 'admin-card admin-settings' }, [
      el('h2', { text: 'Festive greetings' }),
      el('p', { class: 'admin-intro', text: 'During each festival a greeting banner shows on your website by itself. Emailing it is optional: tap Email everyone any time before, and it goes to your clients and recent contacts from the festival day, a batch a day, so your daily email limit is never used up.' })
    ]);
    var box = el('div', null, [el('p', { class: 'admin-hint', text: 'Loading…' })]);
    card.appendChild(box);
    function draw(j) {
      box.innerHTML = '';
      j.festivals.forEach(function (f) {
        var d = el('details', { class: 'admin-fold' });
        var status = !f.on ? ['Off', ''] : f.showing ? ['Showing now', 'is-won'] : ['From ' + niceDay(f.from), ''];
        d.appendChild(el('summary', null, [el('span', { class: 'admin-fold-title', text: f.emoji + ' ' + f.name + ' · ' + niceDay(f.date) }), badge(status[0], status[1])]));
        var on = el('input', { type: 'checkbox' }); on.checked = f.on;
        var date = el('input', { type: 'date', value: f.date });
        var msg = el('textarea', { rows: '3', maxlength: '400' }); msg.value = f.message;
        var inner = el('div', { class: 'admin-golive' }, [
          el('label', { class: 'admin-check' }, [on, ' Show the banner on my website']),
          field('Date' + (f.moon ? ' (moon sighting: change it when the Sultan announces)' : ''), date, 'Banner shows ' + niceDay(f.from) + ' to ' + niceDay(f.to) + '.'),
          field('Message', msg, 'Shown after "' + f.emoji + ' ' + f.title + ' from SIRRADDO!"'),
        ]);
        var acts = el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn', type: 'button', text: 'Save', onclick: function (e) {
          var ch = {}; ch[f.id] = { on: on.checked, message: msg.value, year: f.year, date: date.value === f.date ? undefined : date.value };
          if (ch[f.id].date === undefined) delete ch[f.id].year;
          act({ action: 'greetings_save', changes: ch }, 'Saved', e.currentTarget);
        } })]);
        var em = f.email || {};
        if (em.queued) acts.appendChild(el('span', { class: 'admin-meta', text: 'Emails: ' + em.sent + ' sent' + (em.pending ? ', ' + em.pending + ' waiting (from ' + niceDay(f.sendFrom) + ', ' + j.per_day + ' a day)' : '') + (em.failed ? ', ' + em.failed + ' failed' : '') }));
        else acts.appendChild(el('button', { class: 'admin-btn', type: 'button', text: 'Email everyone (' + j.audience + ')', disabled: !j.can_email || !j.audience, onclick: function (e) {
          if (!window.confirm('Email the ' + f.title + ' greeting to ' + j.audience + ' customers? They go out from ' + niceDay(f.sendFrom) + ', up to ' + j.per_day + ' a day.')) return;
          act({ action: 'greetings_email', key: f.key }, 'Greeting emails scheduled', e.currentTarget);
        } }));
        inner.appendChild(acts);
        d.appendChild(inner);
        box.appendChild(d);
      });
      box.appendChild(el('p', { class: 'admin-hint', text: 'Emails go to clients and anyone who contacted you in the last year (not marked lost). Each email has a "stop festive greetings" link.' }));
    }
    function act(body, okMsg, btn) {
      if (btn) btn.disabled = true;
      api('POST', body).then(function (j) { flash(okMsg); draw(j); }).catch(function (e) { if (btn) btn.disabled = false; fail(e); });
    }
    api('POST', { action: 'greetings' }).then(draw).catch(function (e) { box.innerHTML = ''; box.appendChild(el('p', { class: 'admin-error', text: e.message })); });
    return card;
  }
  function niceDay(d) { return new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); }

  // Ready-made ads that lead to sirraddo.com.ng: share straight to WhatsApp Status / Instagram from a phone,
  // or download. Images live in /assets/marketing (made from the "SIRRADDO website ads" design canvas).
  // Each picture has its own QR code (tagged, so Dashboard → "Where customers come from" shows "qr / <piece>"),
  // and each caption link is tagged too. Made by scripts/make-marketing.mjs (change the wording there).
  var MK_V = '4';
  var L = function (src, camp) { return 'https://www.sirraddo.com.ng/websites?utm_source=' + src + '&utm_campaign=' + camp; };
  var ADS = [
    { file: 'story-websites.jpg', title: 'Status / Story: Websites', size: '1080 × 1920', group: 'story',
      caption: 'Is your business on Google yet? Get a professional website from ₦50,000, live in 7 working days 👉 ' + L('status', 'websites') },
    { file: 'story-online-store.jpg', title: 'Status / Story: Online Store', size: '1080 × 1920', group: 'story',
      caption: 'Let customers order and pay you online, any time 🛒 Online Store websites from ₦150,000. Try our demo store 👉 ' + L('status', 'store') },
    { file: 'post-starter.jpg', title: 'Post: Starter ₦50,000', size: '1080 × 1080', group: 'square',
      caption: 'A professional website for your business: ₦50,000 with a free .com.ng domain, hosting, SSL and business email. Live in 7 working days 👉 ' + L('post', 'starter') },
    { file: 'post-how-it-works.jpg', title: 'Post: How it works', size: '1080 × 1080', group: 'square',
      caption: 'Your website in 4 easy steps: chat with us, pay 70% to start, approve your preview, then go live 👉 ' + L('post', 'steps') },
    { file: 'post-see-it-first.jpg', title: 'Post: See it first', size: '1080 × 1080', group: 'square',
      caption: 'No surprises: see your website and pick your favourite design before paying the balance 👉 ' + L('post', 'see-first') },
    { file: 'banner.jpg', title: 'Banner (Facebook, groups)', size: '1200 × 630', group: 'banner',
      caption: 'Websites for your business from ₦50,000. Domain, hosting and business email included 👉 ' + L('facebook', 'banner') },
    { file: 'video-websites.mp4', poster: 'video-websites.jpg', title: 'Video: Websites (21 s)', size: '1080 × 1920 · MP4', group: 'video',
      caption: 'Is your business on Google yet? 📍 Get a professional website from ₦50,000, live in 7 working days 👉 ' + L('video', 'websites') },
    { file: 'video-store.mp4', poster: 'video-store.jpg', title: 'Video: Online Store (22 s)', size: '1080 × 1920 · MP4', group: 'video',
      caption: 'Sell online and get paid straight to your account 🛒 Your own online store from ₦150,000 👉 ' + L('video', 'store') },
    { file: 'video-see-first.mp4', poster: 'video-see-first.jpg', title: 'Video: See it first (20 s)', size: '1080 × 1920 · MP4', group: 'video',
      caption: 'See your website before you pay the balance. Pick your favourite of up to 3 designs 👉 ' + L('video', 'see-first') },
    { file: 'video-why.mp4', poster: 'video-why.jpg', title: 'Video: Tired of "How much?" (21 s)', size: '1080 × 1920 · MP4', group: 'video',
      caption: 'Tired of answering the same questions on WhatsApp all day? 😅 Your own website shows your prices, photos, delivery areas and location 24/7. From ₦50,000 👉 ' + L('video', 'why') },
    { file: 'video-maps.mp4', poster: 'video-maps.jpg', title: 'Video: Google Maps (21 s)', size: '1080 × 1920 · MP4', group: 'video',
      caption: 'When people search "near me", can they find your business? 📍 Business website with Google Maps setup help: ₦100,000 👉 ' + L('video', 'maps') },
    { file: 'video-manage.mp4', poster: 'video-manage.jpg', title: 'Video: Update from your phone (21 s)', size: '1080 × 1920 · MP4', group: 'video',
      caption: 'Your website, your control 📱 Change prices, stock and opening hours from your phone in seconds. Bigger changes are free for your first month 👉 ' + L('video', 'manage') },
    { file: 'video-pidgin.mp4', poster: 'video-pidgin.jpg', title: 'Video: Pidgin (20 s)', size: '1080 × 1920 · MP4', group: 'video',
      caption: 'Your business dey Google? 👀 Customers dey search before dem buy. Make we build your website from ₦50,000, e go ready inside 7 working days 👉 ' + L('video', 'pidgin') },
    { file: 'flyer-a5.jpg', pdf: 'flyer-a5.pdf', title: 'Flyer (A5, print)', size: 'A5 · 148 × 210 mm', group: 'print',
      caption: 'Print the PDF at any business centre (A5, or 2 on one A4 sheet). Hand out at markets, shops and association meetings.' },
    { file: 'qr-card.jpg', pdf: 'qr-card.pdf', title: 'QR counter card (A6, print)', size: 'A6 · 105 × 148 mm', group: 'print',
      caption: 'Print, laminate and stand it on the counter of every customer whose website you built (with their permission).' }
  ];
  // ===================== Packages: Standard Store guide (built; switch it on per store) =====================
  // A planning page: what the Standard Store (Online Store + customer accounts) includes, every subscription it
  // needs and what each costs, a cost calculator, and the full process from first chat to handover.
  // Prices checked 19 Nov 2026 (Netlify, Neon, Render, Whogohost); change PKG below if they move.
  var PKG_DEFAULTS = { pkg_build: 200000, pkg_addon: 50000, pkg_renewal_addon: 25000, pkg_rate: 1400, custom_build_from: 300000, custom_monthly: 30000, neon_plan: 'free' };
  var PKG = {
    rate: 1400, // ₦ per $1 (official ~₦1,330–1,380 + card charges); from Settings (Packages → Prices)
    netlify: { freeCredits: 300, personal: { usd: 9, credits: 1000 }, pro: { usd: 20, credits: 5000 }, deploy: 15, perCall: 0.0012 },
    neon: { freeCuH: 100, cuh: 0.106, gbMonth: 0.35, size: 0.25 },
    domainYear: 7200, // .com.ng renewal at Whogohost (the cheap first-year prices online are promos)
    price: { build: 200000, addon: 50000, renewalAddon: 25000 },
    custom: { build: 300000, monthly: 30000 }
  };
  function pkgSetting(k) { var v = state.settings && state.settings[k]; return v != null && v !== '' ? v : PKG_DEFAULTS[k]; }
  function loadPkg() {
    PKG.rate = Number(pkgSetting('pkg_rate')) || 1400;
    PKG.price = { build: Number(pkgSetting('pkg_build')), addon: Number(pkgSetting('pkg_addon')), renewalAddon: Number(pkgSetting('pkg_renewal_addon')) };
    PKG.custom = { build: Number(pkgSetting('custom_build_from')), monthly: Number(pkgSetting('custom_monthly')) };
  }
  function nN(n) { return '₦' + Math.round(n).toLocaleString('en-NG'); }
  var PKG_TABS = [['quick', 'Side services'], ['standard', 'Standard Store'], ['custom', 'Custom system'], ['database', 'Database'], ['demand', 'Who\u2019s asking'], ['prices', 'Prices']];
  function renderPackages(view) {
    loadPkg();
    var tab = state.pkgTab || 'quick';
    view.appendChild(el('div', { class: 'admin-tabs admin-subtabs', role: 'group', 'aria-label': 'Packages' }, PKG_TABS.map(function (t) {
      return el('button', { type: 'button', 'aria-pressed': t[0] === tab ? 'true' : 'false', text: t[1], onclick: function () { state.pkgTab = t[0]; render(); } });
    })));
    ({ quick: pkgQuick, standard: pkgStandard, custom: pkgCustom, database: pkgDatabase, demand: pkgDemand, prices: pkgPrices })[tab](view);
  }

  // ---------- Packages → Side services: on/off switch + step-by-step guide for each quick service ----------
  function quickVisible() {
    var raw = (state.settings || {}).svc_visible;
    if (raw == null || raw === '') return (state.quick || []).filter(function (q) { return q.on; }).map(function (q) { return q.key; });
    if (raw === 'none') return [];
    return raw.split(',');
  }
  function quickPeriod(q) { return q.recurring ? ', then ' + nN(q.recurring.amount) + (q.recurring.period === 'monthly' ? ' a month' : ' a year') : ''; }
  function quickGuide(q, extras) {
    var kids = [el('summary', null, [el('span', { class: 'admin-fold-title', text: '📋 How to do it, step by step' })]),
      el('ol', { class: 'admin-mini' }, q.guide.map(function (t) { return el('li', { text: t }); }))];
    if (q.design || q.key === 'qrmenu') kids.splice(1, 0, el('p', { class: 'admin-hint', text: '⚡ Fast way (no Canva needed): tap “Instant draft” on the request. It makes ready designs from their photos, words and colours (3 for flyers, 4 for menus and price lists); change the words or colours if needed, download, put the best ones through the Mockup maker and send as Option 1, 2, 3. For logos and brand kits, the same button opens ✨ Logo ideas: 3 original logos from their brief to pick from and adjust.' }));
    (extras || q.extras || []).forEach(function (x) {
      if (state.extraGuides[x]) kids.push(el('p', { class: 'admin-hint', text: '➕ ' + state.extraGuides[x] }));
    });
    if (q.design || /CV/.test(q.interest) || q.key === 'qrmenu') {
      kids.push(el('p', { class: 'admin-h2', text: '✅ Before you send anything' }));
      kids.push(el('ul', { class: 'admin-mini' }, state.qc.map(function (t) { return el('li', { text: t }); })));
    }
    return el('details', { class: 'admin-fold' }, kids);
  }
  function todayNg() { return new Date(Date.now() + 3600000).toISOString().slice(0, 10); }
  // On a quick-service request: where the job is, the promised date, the tracking link, previous orders, the guide.
  // 🛠 The tools that make a side-service job: CV maker, QR poster, design studio + editor, one-page website builder.
  // The business name: from the order form, the request, or what they told the assistant; never the person's name.
  function bizName(r) { return orderField(String(r.details || ''), 'Business name') || r.business || (r.chat_ideas || {}).business_name || ''; }
  function openQr(r, over) {
    var det = String(r.details || ''), files = []; det.replace(/^• (.+?): (https?:\/\/\S+)$/gm, function (_, name, url) { files.push({ name: name, url: url }); return _; });
    var hex = (orderField(det, 'Colours').match(/#[0-9a-f]{6}/gi) || []);
    var phone = (over && over.link && (over.link.match(/wa\.me\/(\d{10,15})/) || [])[1]) || waNumber(orderField(det, 'Phone on design') || r.contact) || '';
    window.SirQR.open({ api: function (body) { return api('POST', body); }, editApi: canDo('build') ? function (x) { openEditor(r, x); } : null, request: r, phone: phone, business: (over && over.business) || bizName(r), files: files, main: hex[0], accent: hex[1] });
  }
  // 💬 WhatsApp Business setup kit (spot: a box to jump to, from the Delivery check).
  function openWaKit(r, spot) {
    if (!window.SirWaKit) return;
    var k = window.SirWaKit.open({ api: function (body) { return api('POST', body); }, request: r, scope: /catalog/i.test(String(r.interest || '')) ? 'catalog' : 'full', business: bizName(r), phone: waNumber(orderField(String(r.details || ''), 'Phone on design') || r.contact) || '', qr: window.SirQR ? function (over) { openQr(r, over); } : null });
    if (spot && k) k.goTo(spot);
  }
  function hasJobTools(q) { return Boolean(q && (q.key === 'cv' || q.key === 'cvcover' || q.key === 'minisite' || q.key === 'qrmenu' || q.key === 'whatsapp' || q.key === 'catalog' || q.key === 'posts' || q.design)); }
  function jobTools(r, q, box) {
      if (q.key === 'minisite' || q.key === 'qrmenu') {
      var opMsg = el('p', { class: 'admin-hint', text: r.has_draft ? 'The page is written. Open it in Clients to preview, add its address and go live.' : 'Builds the one-page website from what they wrote on the order: the AI fills the project form (their logo and photos too), then writes the page.' });
      var opBtn = el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: r.has_draft ? '🌐 Rebuild the page from this order' : '🌐 Build the page from this order', onclick: function () {
        if (r.has_draft && !confirm('Write the page again from the order? Changes made to the text since will be replaced.')) return;
        opBtn.disabled = true; opMsg.textContent = '1/2 Reading the order…';
        api('POST', { action: 'onepage_brief', id: r.id }).then(function (j) {
          opMsg.textContent = '2/2 Writing the page (' + j.brief.services.length + ' items, ' + j.files.photos + ' photos' + (j.files.logo ? ', logo' : '') + ')… up to a minute';
          return api('POST', { action: 'write_draft', id: r.id });
        }).then(function (row) {
          replaceRequest(row); opMsg.textContent = '✅ Page written. Next: Clients → this customer → Preview, then Go live with a free address (name.sirraddo.com.ng).';
          opBtn.disabled = false;
        }).catch(function (e) { opBtn.disabled = false; opMsg.textContent = e.message || String(e); });
      } });
      box.appendChild(el('div', { class: 'admin-actions' }, [opBtn, el('button', { class: 'admin-btn', type: 'button', text: 'Open in Clients', onclick: function () { state.open[r.id] = true; setTab('clients'); } })]));
      box.appendChild(opMsg);
    }
    if ((q.key === 'whatsapp' || q.key === 'catalog') && window.SirWaKit) {
      box.appendChild(el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: q.key === 'catalog' ? '🛍 WhatsApp catalogue kit (products, pictures, link)' : '💬 WhatsApp setup kit (profile, catalogue, messages)', onclick: function () { openWaKit(r); } })]));
    }
    if ((q.key === 'whatsapp' || q.key === 'qrmenu' || q.key === 'minisite') && window.SirQR) {
      box.appendChild(el('div', { class: 'admin-actions' }, [el('button', { class: q.key === 'whatsapp' ? 'admin-btn' : 'admin-btn admin-btn--primary', type: 'button', text: '📱 QR poster (2 designs, print PDF)', onclick: function () { openQr(r); } })]));
    }
    if ((q.key === 'cv' || q.key === 'cvcover') && window.SirCV) {
      box.appendChild(el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: '📄 CV maker: AI draft, 2 layouts, PDF + Word', onclick: function () {
        window.SirCV.open({ request: r, phone: waNumber(r.contact) || '', api: function (body) { return api('POST', body); } });
      } })]));
    }
    if ((q.design || q.key === 'qrmenu' || q.key === 'posts') && window.SirStudio) {
      box.appendChild(el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: /Logo|Brand kit|Launch pack/.test(q.interest) ? '✨ Logo ideas + designs' : '🎨 Instant draft: designs from their photos', onclick: function () { openStudio(r); } }),
        canDo('build') ? el('button', { class: 'admin-btn', type: 'button', text: '🖌️ Design editor (build it your way)', onclick: function () { openEditor(r); } }) : null]));
    }
  }
  function quickPanel(r, q) {
    var box = el('div', { class: 'admin-hint qs-panel' });
    function draw() {
      box.innerHTML = '';
      var extras = Object.keys(state.quickExtras).filter(function (k) { return new RegExp('^Extras:.*' + state.quickExtras[k].label, 'm').test(r.details || ''); });
      var stage = r.job_stage || ((r.payments || []).length ? 'paid' : 'received');
      var late = r.deliver_by && stage !== 'done' && todayNg() > r.deliver_by;
      box.appendChild(el('b', { text: 'Side service: ' + nN(q.price) + quickPeriod(q) + ' · ' + q.days }));
      // 🛠 The tools to make this job, at the top so they're easy to find on a phone (also on the Orders board card).
      if (canDo('build') && hasJobTools(q)) { var top = el('div', { class: 'job-tools' }, [el('p', { class: 'job-tools-title', text: '🛠 Make it' })]); jobTools(r, q, top); box.appendChild(top); }
      if (extras.length) box.appendChild(el('p', { class: 'admin-meta', text: '➕ Extras: ' + extras.map(function (k) { return state.quickExtras[k].label; }).join(', ') }));
      if (r.deliver_by) box.appendChild(el('p', { class: 'admin-meta' }, [badge(late ? 'LATE: promised ' + niceDay(r.deliver_by) : 'Deliver by ' + niceDay(r.deliver_by), late ? 'is-due' : 'is-won')]));
      if (late) box.appendChild(el('p', { class: 'admin-meta', text: 'On-time promise: when you mark it Delivered, a note is added that they get 20% off their next order.' }));
      // Stage buttons
      var row = el('div', { class: 'admin-actions qs-stages' });
      state.jobStages.forEach(function (st) {
        if (st[0] === 'received' || st[0] === 'paid' || st[0] === 'printing' || st[0] === 'ready') return;
        row.appendChild(el('button', { class: 'admin-btn' + (stage === st[0] ? ' admin-btn--primary' : ''), type: 'button', text: st[1], onclick: function () {
          if (st[0] === 'done' && stage !== 'done') { moveOrder(r, 'delivered', null); return; } // payment check (and override) as on the board
          api('PATCH', { id: r.id, job_stage: st[0] }).then(function (nr) { Object.assign(r, nr); flash('Stage: ' + st[1]); draw(); }).catch(fail);
        } }));
      });
      box.appendChild(el('p', { class: 'admin-meta qs-stage-title', text: 'Stage (shown on their tracking page):' }));
      box.appendChild(row);
      // Tracking link + WhatsApp update
      if (r.doc_token) {
        var link = location.origin + '/track?t=' + r.doc_token;
        var num = waNumber(r.contact);
        var st = (state.jobStages.filter(function (x) { return x[0] === stage; })[0] || [0, '', ''])[2];
        var first = String(r.name).split(' ')[0];
        var STAGE_MSG = {
          received: 'Hello ' + first + ', thank you for your order (' + r.interest + ')! 🙏 We\'ve received your details and files.',
          paid: 'Hello ' + first + ', payment received, thank you! ✅ Your ' + r.interest + ' is in the queue and we\'re starting now.',
          designing: 'Hello ' + first + ', quick update: we\'re working on your ' + r.interest + ' right now 🎨',
          options: 'Hello ' + first + ', your design options are ready! 🎉 Have a look and reply with the number you like best (1, 2 or 3), plus any changes.',
          changes: 'Hello ' + first + ', we\'re making the changes you asked for. Your final files are coming soon ✍️',
          done: 'Hello ' + first + ', your final files are ready and sent! 🎉 Thank you for choosing SIRRADDO. If you\'re happy, please leave a quick review here (it really helps us):',
        };
        var msg = (STAGE_MSG[stage] || ('Hello ' + first + ', update on your ' + r.interest + ': ' + st)) + '\n' + (stage === 'done' ? '' : 'Track it any time: ') + link;
        box.appendChild(el('div', { class: 'admin-actions' }, [
          el('button', { class: 'admin-btn', type: 'button', text: 'Copy tracking link', onclick: function () {
            (navigator.clipboard ? navigator.clipboard.writeText(link) : Promise.reject()).then(function () { flash('Link copied'); }).catch(function () { prompt('Tracking link', link); });
          } }),
          num ? el('a', { class: 'admin-btn admin-btn--wa', href: 'https://wa.me/' + num + '?text=' + encodeURIComponent(msg), target: '_blank', rel: 'noopener', text: 'Send update on WhatsApp' }) : null
        ]));
      }
      var ab = assignBox(r); if (ab) box.appendChild(ab);
      var pb = profitBox(r); if (pb) box.appendChild(pb);
      var pk = picturesBox(r); if (pk) box.appendChild(pk);
      // 🧾 Invoice number and credit notes (refunds).
      if (canDo('money') && r.desk && (r.desk.invoice_no || (r.desk.credit_notes || []).length)) {
        box.appendChild(el('p', { class: 'admin-meta' }, ['🧾 ' + (r.desk.invoice_no ? 'Invoice ' + r.desk.invoice_no + (r.desk.vat ? ' (VAT ' + r.desk.vat.rate + '%)' : '') : '')].concat((r.desk.credit_notes || []).map(function (c) {
          return el('span', null, [' · Credit note ', el('a', { href: '/doc?t=' + encodeURIComponent(r.doc_token || '') + '&type=credit&n=' + encodeURIComponent(c.no), target: '_blank', rel: 'noopener', text: c.no }), ' (' + naira(c.amount) + ') ',
            el('a', { href: 'https://wa.me/' + (waNumber(r.contact) || '') + '?text=' + encodeURIComponent('Hello ' + String(r.name).split(' ')[0] + ', here is your credit note ' + c.no + ' for the refund of ' + naira(c.amount) + ':\n' + location.origin + '/doc?t=' + (r.doc_token || '') + '&type=credit&n=' + c.no), target: '_blank', rel: 'noopener', text: 'WhatsApp' })]);
        }))));
      }
      // 📝 Order agreement (scope): accepted before the first payment (pay page) or by link (bank transfer).
      if (r.quote_amount && ['Design template', 'CV download', 'QR poster download'].indexOf(r.interest) < 0) {
        var sc = (r.desk || {}).scope;
        var scBox = el('p', { class: 'admin-meta' }, ['📝 ' + (sc ? 'Agreement accepted ' + when(sc.accepted_at) + (sc.via === 'pay' ? ' on the payment page' : ' by link') + ' (₦' + Number(sc.total || 0).toLocaleString('en-NG') + ')' + (sc.payment ? ' · first payment ' + sc.payment : '') : 'Order agreement not accepted yet') + ' ',
          el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: sc ? 'Check / resend' : 'Send agreement (WhatsApp)', onclick: function (e) {
            var b = e.currentTarget; b.disabled = true;
            api('POST', { action: 'scope_status', id: r.id }).then(function (j) {
              b.disabled = false;
              if (j.accepted) { flash('Accepted and up to date'); window.open(j.link, '_blank', 'noopener'); return; }
              var n = waNumber(r.contact);
              window.open('https://wa.me/' + (n || '') + '?text=' + encodeURIComponent('Hello ' + String(r.name).split(' ')[0] + ', here is your order agreement (what is included, changes, delivery and price). Please read it and tap Accept before we start' + (j.changed ? ' (it was updated)' : '') + ':\n' + j.link), '_blank', 'noopener');
            }).catch(function (er) { b.disabled = false; fail(er); });
          } })]);
        box.appendChild(scBox);
      }
      // 🔏 What they agreed to on the form: the privacy notice version and the separate marketing opt-in.
      var cs = r.desk && r.desk.consent;
      // Folded: you rarely need it, so it doesn't make every card longer.
      box.appendChild(el('details', { class: 'admin-more qs-privacy' }, [el('summary', { text: '🔏 Privacy record' + (cs && cs.marketing ? ' · marketing ✅' : '') }), el('p', { class: 'admin-meta' }, [(cs ? 'Saw privacy notice v' + cs.notice_v + ' (' + cs.form + ', ' + when(cs.at) + ') · marketing: ' + (cs.marketing ? '✅ yes' : 'no') : 'No consent record (order from before 9 Dec 2026, or added by hand)') + ' ',
        isOwner() ? el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: cs && cs.marketing ? 'Stop marketing' : 'They agreed to marketing', onclick: function (e) {
          var on = !(cs && cs.marketing);
          if (on && !window.confirm('Only do this if they agreed (e.g. they asked on WhatsApp to get offers). It is recorded.')) return;
          e.currentTarget.disabled = true;
          api('POST', { action: 'consent_set', id: r.id, on: on }).then(function () { flash('Recorded'); return load(); }).catch(fail);
        } }) : null])]));
      // 🖨 Print order: what to print, delivery, who printed/delivered, and the printer-ready order sheet.
      var pr = r.desk && r.desk.print;
      if (pr) box.appendChild(printBox(r));
      // 🛍 Paid download (template shop / free tools): the private link, sent automatically once paid.
      var dl = r.desk && r.desk.download;
      if (dl) {
        var dlBox = el('div', { class: 'admin-card' }, [el('b', { text: '🛍 Download: ' + (dl.title || r.interest) }),
          el('p', { class: 'admin-meta', text: dl.token ? 'Link sent ' + (dl.sent || []).length + '×, works until ' + String(dl.expires || '').slice(0, 10) + ' · downloaded ' + (dl.count || 0) + '×' : 'Locked until it is paid in full: the link goes out by itself once it is.' })]);
        if (dl.token) dlBox.appendChild(el('div', { class: 'admin-actions' }, [
          el('button', { class: 'admin-btn', type: 'button', text: 'Send link again (new expiry)', onclick: function (e) {
            var b = e.currentTarget; b.disabled = true;
            api('POST', { action: 'dl_resend', id: r.id }).then(function (j) {
              flash(j.emailed ? 'New link emailed' : 'New link ready');
              var n = waNumber(r.contact);
              if (n) window.open('https://wa.me/' + n + '?text=' + encodeURIComponent('Hello ' + String(r.name).split(' ')[0] + ', here is your download link again (' + (dl.title || r.interest) + '). It works until ' + String(j.expires).slice(0, 10) + ':\n' + j.link), '_blank', 'noopener');
              return load();
            }).catch(fail).then(function () { b.disabled = false; });
          } })]));
        box.appendChild(dlBox);
      }
      // Previous orders from the same customer (brand on file, 20% owed)
      var digits = String(r.contact || '').replace(/\D/g, '').slice(-10);
      var past = digits.length >= 10 ? (state.requests || []).filter(function (x) { return x.id !== r.id && String(x.contact || '').replace(/\D/g, '').slice(-10) === digits; }) : [];
      if (past.length) {
        var owed = past.some(function (x) { return /owes 20% off their next order/.test(x.notes || ''); });
        box.appendChild(el('p', { class: 'admin-meta', text: '🗂️ Returning customer: ' + past.length + ' earlier request(s): ' + past.slice(0, 4).map(function (x) { return 'SGL-' + String(x.id).padStart(4, '0') + ' ' + x.interest; }).join(', ') + '. Reuse their logo and colours from those orders.' }));
        if (owed) box.appendChild(el('p', { class: 'admin-meta' }, [badge('Owed 20% off this order (we were late last time)', 'is-due')]));
      }
      if (canDo('build')) box.appendChild(deskBlock(r));
      box.appendChild(quickGuide(q, extras.length ? extras : []));
    }
    draw();
    return box;
  }

  // 🔔 Phone alerts (by email: it lands in the Gmail app on your phone with a notification). Each type can be switched off.
  function alertsCard() {
    var card = el('div', { class: 'admin-card admin-settings' }, [el('h2', { text: '🔔 Phone alerts' }),
      el('p', { class: 'admin-intro', text: 'Alerts come by email to your address, so the Gmail app on your phone notifies you straight away. Email is already set up here and needs no new app or account (phone push notifications would need the admin installed as an app on each phone; WhatsApp messages from the system need a paid WhatsApp Business API account). Tip: in Gmail, make a filter for emails with "🔔" in the subject and mark them Important so they always ring.' })]);
    var out = el('div', { class: 'alert-ticks' }); card.appendChild(out);
    api('POST', { action: 'desk_alerts' }).then(function (j) {
      var ticks = {};
      Object.keys(j.types).forEach(function (k) { ticks[k] = el('input', { type: 'checkbox' }); ticks[k].checked = j.alerts[k] !== false; out.appendChild(el('label', { class: 'admin-check' }, [ticks[k], ' ' + j.types[k]])); });
      out.appendChild(el('button', { class: 'btn btn--navy', type: 'button', text: 'Save alerts', onclick: function () {
        var a = {}; Object.keys(ticks).forEach(function (k) { a[k] = ticks[k].checked; });
        api('POST', { action: 'desk_alerts_save', alerts: a }).then(function () { flash('Alerts saved'); }).catch(fail);
      } }));
    }).catch(fail);
    return card;
  }
  // 🗄 Backups: daily on the server (database + uploaded files) and weekly by email, with plain restore steps.
  function backupsCard() {
    var card = el('div', { class: 'admin-card admin-settings' }, [el('h2', { text: '🗄 Backups' })]), out = el('div');
    card.appendChild(el('p', { class: 'admin-intro', text: 'Every morning the server saves a copy of the database and of all uploaded files, kept for the number of days set above. Every Monday a copy of the database is also emailed to you (that one is kept away from the server, in case the server is lost).' }));
    card.appendChild(out);
    function draw(j) {
      out.textContent = '';
      if (!j.dir) { out.appendChild(el('p', { class: 'admin-meta', text: 'Daily server backups run on the VPS only. The weekly email backup still runs.' })); return; }
      var kb = function (n) { return n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.round(n / 1024) + ' KB'; };
      out.appendChild(el('p', { class: 'admin-meta', text: 'Folder on the server: ' + j.dir }));
      out.appendChild(el('ul', { class: 'admin-mini' }, j.list.length ? j.list.slice(0, 10).map(function (b) { return el('li', { text: b.name + ' · ' + kb(b.size) }); }) : [el('li', { text: 'None yet: the first one is made tomorrow morning (or tap below).' })]));
      out.appendChild(el('button', { class: 'admin-btn', type: 'button', text: 'Make a backup now', onclick: function (e) { var b = e.currentTarget; b.disabled = true; b.textContent = 'Working… (up to a few minutes)';
        api('POST', { action: 'desk_backups', run: true }).then(function (k) { flash('Backup made'); draw(k); }).catch(function (er) { b.disabled = false; b.textContent = 'Make a backup now'; fail(er); }); } }));
    }
    api('POST', { action: 'desk_backups' }).then(draw).catch(fail);
    card.appendChild(el('details', { class: 'admin-more' }, [el('summary', { text: 'How to restore (plain steps)' }), el('ol', { class: 'admin-mini' }, [
      'Open Termius and connect to the VPS as root.',
      'See the backups: ls ~/backups (or the folder shown above).',
      'Put back missing database records from a day: cd ~/sirraddo-website && node --env-file=.env scripts/restore-backup.mjs ~/backups/db-YYYY-MM-DD.json.gz',
      'It only adds back what is missing (nothing existing is changed or deleted) and prints how many rows came back per table. To restore only some tables add: --tables=customer_requests,settings',
      'Lost uploaded files (photos, logos): cd <the files folder> && tar -xzf ~/backups/files-YYYY-MM-DD.tar.gz (files already there are kept).',
      'From the weekly email instead: download the attachment to the VPS (or send it to Claude) and run the same restore command on it.',
      'Logins come back needing a new password: give staff and store owners a new temporary password (Settings → Staff / Store logins).',
      'Then: cd ~ && bash vps-app.sh update sirraddo-website; cd ~'].map(function (t) { return el('li', { text: t }); })),
      el('p', { class: 'admin-hint', text: 'Site-down alert: the site can’t warn you when the whole server is off. Set up a free monitor once: create an account on UptimeRobot (uptimerobot.com), add a monitor for https://www.sirraddo.com.ng/health every 5 minutes with your email, and install their app for phone alerts.' })]));
    return card;
  }
  // ⚠ Failures (payments that didn't go through, emails that couldn't be sent, backups), on the Dashboard until seen.
  function failuresCard() {
    var box = el('div');
    if (!isOwner()) return box;
    api('POST', { action: 'desk_failures' }).then(function (j) {
      var fresh = j.list.filter(function (f) { return !j.seen || Date.parse(f.at) > Date.parse(j.seen); });
      if (!fresh.length) return;
      box.appendChild(el('div', { class: 'admin-card admin-callout failures' }, [el('h2', { text: '⚠ ' + fresh.length + ' thing' + (fresh.length > 1 ? 's' : '') + ' failed' }),
        el('ul', { class: 'admin-mini' }, fresh.slice(0, 8).map(function (f) { return el('li', { text: when(f.at) + ' · ' + f.text }); })),
        el('button', { class: 'admin-btn', type: 'button', text: 'Seen', onclick: function () { api('POST', { action: 'desk_failures', seen: true }).then(function () { box.textContent = ''; }).catch(fail); } })]));
    }).catch(function () {});
    return box;
  }
  // 🤖 Tidy a long customer message into a brief and a reply draft (you check and send it yourself).
  function aiHelper(r) {
    var box = el('details', { class: 'admin-more desk-ai' }, [el('summary', { text: '🤖 Tidy a customer message (brief + reply draft)' })]);
    var ta = el('textarea', { rows: '4', maxlength: '6000', placeholder: 'Paste their WhatsApp message(s) here' }), out = el('div'), usage = el('span', { class: 'admin-meta' });
    var go = el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: '✨ Make the brief', onclick: function () {
      if (ta.value.trim().length < 5) { ta.focus(); return; }
      go.disabled = true; out.textContent = 'Reading the message…';
      api('POST', { action: 'desk_ai', id: r ? r.id : null, message: ta.value }).then(function (j) {
        go.disabled = false; usage.textContent = 'AI helper today: ' + j.usage.used + ' of ' + j.usage.limit; out.textContent = '';
        var b = j.brief, rows = [['What they want', b.summary], ['Service', b.service], ['Business', b.business], ['Words', b.words], ['Colours', b.colours], ['Size', b.size], ['Deadline', b.deadline]].filter(function (x) { return x[1]; });
        var briefText = rows.map(function (x) { return x[0] + ': ' + x[1]; }).concat((b.other || []).map(function (x) { return '• ' + x; })).join('\n');
        out.appendChild(el('div', { class: 'admin-callout' }, [el('b', { text: '📋 Brief' }), el('pre', { class: 'desk-brief', text: briefText })].concat(
          j.missing.length ? [el('p', { class: 'admin-meta', text: '🧩 Still needed: ' + j.missing.join(', ') })] : [], j.questions.length ? [el('p', { class: 'admin-meta', text: '❓ Ask: ' + j.questions.join(' · ') })] : [])));
        var draft = el('textarea', { rows: '5' }); draft.value = j.reply;
        var num = r ? waNumber(r.contact) : '';
        var wa = num ? el('a', { class: 'admin-btn admin-btn--wa', target: '_blank', rel: 'noopener', text: 'Open in WhatsApp' }) : null;
        function upd() { if (wa) wa.href = 'https://wa.me/' + num + '?text=' + encodeURIComponent(draft.value); }
        draft.addEventListener('input', upd); upd();
        out.appendChild(el('p', { class: 'admin-label', text: '✍️ Reply draft (check it; nothing is sent until you send it)' }));
        out.appendChild(draft);
        out.appendChild(el('div', { class: 'admin-actions' }, [wa, el('button', { class: 'admin-btn', type: 'button', text: 'Copy reply', onclick: function (e) { copyText(draft.value, 'Reply', e.currentTarget); } }),
          r && canDo('customers') ? el('button', { class: 'admin-btn', type: 'button', text: 'Add brief to notes', onclick: function () { update(r, { notes: (r.notes ? r.notes + '\n\n' : '') + 'Brief (' + todayNg() + '):\n' + briefText }, 'Brief added to the notes'); } }) : null]));
      }).catch(function (e) { go.disabled = false; out.textContent = ''; fail(e); });
    } });
    box.appendChild(ta); box.appendChild(el('div', { class: 'admin-actions' }, [go, usage])); box.appendChild(out);
    return box;
  }

  // 💬 Quick replies: your own templates, filled in with the order's details; one tap opens WhatsApp.
  function loadReplies() {
    if (state.replies) return Promise.resolve(state.replies);
    return api('POST', { action: 'desk_replies' }).then(function (j) { state.replies = j.replies; state.repliesDefault = j.defaults; return j.replies; });
  }
  function fillReply(text, r) {
    var D = r.desk || {}, origin = location.origin;
    var vals = { name: String(r.name || '').split(' ')[0], full_name: r.name || '', service: r.interest || '', business: r.business || '', ref: 'SGL-' + String(r.id).padStart(4, '0'),
      track_link: r.doc_token ? origin + '/track?t=' + r.doc_token : '', approve_link: r.approve_token ? origin + '/approve?t=' + r.approve_token : '', download_link: r.deliver_token ? origin + '/get?t=' + r.deliver_token : '',
      balance: naira(balance(r) || 0), missing: (r.missing || []).map(function (x) { return '• ' + x.label; }).join('\n'), deadline: r.deliver_by ? niceDay(r.deliver_by) : '' };
    return String(text).replace(/\{(\w+)\}/g, function (m, k) { return k in vals ? vals[k] : m; });
  }
  function quickReplyRow(r, prefer) {
    var num = waNumber(r.contact), row = el('div', { class: 'admin-actions quick-reply' }, [el('span', { class: 'admin-meta', text: 'Loading replies…' })]);
    if (!num) { row.textContent = ''; return row; }
    loadReplies().then(function (list) {
      row.textContent = '';
      var sel = el('select', { 'aria-label': 'Quick reply for ' + r.name }, list.map(function (x) { var o = el('option', { value: x.id, text: x.label }); if (x.id === prefer) o.selected = true; return o; }));
      var a = el('a', { class: 'admin-btn admin-btn--wa', target: '_blank', rel: 'noopener', text: 'Send' });
      function upd() { var t = list.filter(function (x) { return x.id === sel.value; })[0]; a.href = 'https://wa.me/' + num + '?text=' + encodeURIComponent(fillReply(t ? t.text : '', r)); }
      sel.addEventListener('change', upd); upd();
      a.addEventListener('click', function () { var t = list.filter(function (x) { return x.id === sel.value; })[0]; var kind = sel.value === 'remind' ? 'remind' : sel.value === 'review' ? 'review' : sel.value === 'missing' ? 'missing' : 'reply';
        api('POST', { action: 'desk_note', id: r.id, kind: kind, text: 'WhatsApp: ' + (t ? t.label : '') }).then(function (j) { if (j.row) replaceRequest(j.row); }).catch(function () {}); });
      row.appendChild(el('span', { class: 'admin-meta', text: '💬' })); row.appendChild(sel); row.appendChild(a);
    }).catch(function () { row.textContent = ''; });
    return row;
  }
  function quickRepliesCard() {
    var card = el('div', { class: 'admin-card admin-settings' }, [el('h2', { text: 'Quick replies' }), el('p', { class: 'admin-intro', text: 'Your WhatsApp templates for orders (on the Orders board and each order). You can use {name}, {full_name}, {service}, {business}, {ref}, {track_link}, {approve_link}, {download_link}, {balance}, {missing} and {deadline}.' })]);
    var list = el('div'); card.appendChild(list);
    function draw(items) {
      list.textContent = '';
      var rows = items.map(function (x) { return { id: x.id, label: el('input', { value: x.label, maxlength: '50', 'aria-label': 'Name' }), text: el('textarea', { rows: '3', maxlength: '1200', 'aria-label': 'Message' }, []) , v: x.text }; });
      rows.forEach(function (R, i) { R.text.value = R.v;
        list.appendChild(el('details', { class: 'admin-fold' }, [el('summary', null, [el('span', { class: 'admin-fold-title', text: R.label.value || 'New reply' })]), field('Name', R.label), field('Message', R.text),
          el('button', { class: 'admin-btn admin-btn--danger', type: 'button', text: 'Delete', onclick: function () { if (!window.confirm('Delete this quick reply?')) return; items.splice(i, 1); save(items); } })])); });
      list.appendChild(el('div', { class: 'admin-actions' }, [
        el('button', { class: 'admin-btn', type: 'button', text: '＋ Add a reply', onclick: function () { items.push({ id: '', label: 'New reply', text: 'Hello {name}, ' }); draw(items); list.lastChild.previousSibling.open = true; } }),
        el('button', { class: 'btn btn--navy', type: 'button', text: 'Save replies', onclick: function () { save(rows.map(function (R) { return { id: R.id, label: R.label.value, text: R.text.value }; }).concat(items.slice(rows.length))); } }),
        el('button', { class: 'admin-btn', type: 'button', text: 'Put back the standard ones', onclick: function () { if (window.confirm('Replace your quick replies with the standard set?')) save(state.repliesDefault || []); } })]));
    }
    function save(items) { api('POST', { action: 'desk_replies_save', replies: items }).then(function (j) { state.replies = j.replies; flash('Quick replies saved'); draw(j.replies.slice()); }).catch(fail); }
    state.replies = null; loadReplies().then(function (l) { draw(l.slice()); }).catch(fail);
    return card;
  }
  // Missing items and the saved brand, inside the order folder.
  function missingBlock(r) {
    var box = el('div', { class: 'desk-files' }), miss = r.missing || [], num = waNumber(r.contact);
    box.appendChild(el('b', { text: miss.length ? '🧩 Still missing (' + miss.length + ')' : '🧩 Nothing missing ✓' }));
    if (!miss.length) return box;
    box.appendChild(el('div', { class: 'admin-actions' }, miss.map(function (m) {
      return el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '✓ ' + m.label, title: 'Tap when they have sent it', onclick: function (e) {
        e.currentTarget.disabled = true; api('POST', { action: 'desk_have', id: r.id, key: m.key }).then(function (j) { j.row.missing = j.missing; replaceRequest(j.row); state.deskOpen = r.id; render(); }).catch(fail);
      } });
    })));
    var text = 'Hello ' + String(r.name).split(' ')[0] + ', thank you for your ' + r.interest + ' order! To finish it, we still need:\n' + miss.map(function (m) { return '• ' + m.label; }).join('\n') + '\nPlease send them here on WhatsApp. Thank you!';
    if (num) box.appendChild(el('a', { class: 'admin-btn admin-btn--wa', href: 'https://wa.me/' + num + '?text=' + encodeURIComponent(text), target: '_blank', rel: 'noopener', text: '📨 Send one reminder listing these', onclick: function () {
      api('POST', { action: 'desk_note', id: r.id, kind: 'missing', text: 'Missing-items reminder sent: ' + miss.map(function (m) { return m.label; }).join(', ') }).then(function (j) { replaceRequest(j.row); }).catch(function () {});
    } }));
    if ((r.desk || {}).missing_sent) box.appendChild(el('p', { class: 'admin-meta', text: 'Last reminder: ' + when(r.desk.missing_sent) }));
    return box;
  }
  function brandBlock(r) {
    var box = el('div', { class: 'desk-files' }, [el('b', { text: '🎨 Saved brand' })]), out = el('div'); box.appendChild(out);
    state.brands = state.brands || {};
    function draw(b) {
      out.textContent = ''; state.brands[r.id] = b || null;
      if (!b) out.appendChild(el('p', { class: 'admin-meta', text: 'Nothing saved for this customer yet.' }));
      else out.appendChild(el('div', { class: 'desk-file' }, [b.logo ? el('img', { src: b.logo, alt: 'Logo' }) : el('span', { class: 'desk-ico', text: '🏷' }),
        el('span', { class: 'desk-name', text: [b.business, b.colours, b.fonts, b.phone].filter(Boolean).join(' · ') || '(no details)' })]));
      var fonts = el('input', { value: (b && b.fonts) || '', placeholder: 'Fonts, e.g. Playfair Display, Poppins', maxlength: '120' });
      out.appendChild(el('div', { class: 'admin-actions' }, [fonts,
        el('button', { class: 'admin-btn', type: 'button', text: 'Save from this order', onclick: function () { api('POST', { action: 'desk_brand', id: r.id, from_order: true, brand: { fonts: fonts.value } }).then(function (j) { flash('Brand saved: their next orders start with it'); draw(j.brand); }).catch(fail); } })]));
    }
    api('POST', { action: 'desk_info', id: r.id }).then(function (j) { draw(j.brand); }).catch(function () { out.textContent = ''; });
    return box;
  }

  // 📄 → 🖼 Each page of a PDF as a JPEG (1600 px on the long side, up to 12 pages), made on this phone with pdf.js.
  function pdfPages(file, onPage) {
    return import('/assets/vendor/pdfjs/pdf.min.mjs').then(function (pdfjs) {
      pdfjs.GlobalWorkerOptions.workerSrc = '/assets/vendor/pdfjs/pdf.worker.min.mjs';
      return file.arrayBuffer().then(function (buf) { return pdfjs.getDocument({ data: buf }).promise; });
    }).then(function (doc) {
      var n = Math.min(doc.numPages, 12), out = [];
      return Array.apply(null, Array(n)).reduce(function (p, _, k) { return p.then(function () {
        if (onPage) onPage(k + 1, n);
        return doc.getPage(k + 1).then(function (pg) {
          var v = pg.getViewport({ scale: 1 }), sc = 1600 / Math.max(v.width, v.height), vp = pg.getViewport({ scale: sc }), c = document.createElement('canvas');
          c.width = Math.round(vp.width); c.height = Math.round(vp.height);
          var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
          return pg.render({ canvasContext: x, viewport: vp }).promise.then(function () { out.push(c.toDataURL('image/jpeg', 0.9).split(',')[1]); });
        });
      }); }, Promise.resolve()).then(function () { return out; });
    }).catch(function (e) { throw new Error('Couldn’t read the PDF (' + (e.message || e) + '). Export the design as a picture and add that instead.'); });
  }
  // 📦✏️ Finishing helpers for one order (used by the studio and the order card): Final files, payment, the download
  // link, and the changed design corrected in words, checked, and sent for approval without the editor.
  // 📱 Their exact design on the tall 9:16 screen: centred over a soft blurred copy of itself (how professional
  // status/story versions are made). Resolves with JPEG base64.
  function statusPicture(url) {
    return new Promise(function (ok, bad) {
      var im = new Image(); im.crossOrigin = 'anonymous';
      im.onload = function () {
        if (im.height / im.width > 1.7) return ok(null); // already tall: it is the status version
        var W = 1080, H = 1920, c = document.createElement('canvas'); c.width = W; c.height = H; var x = c.getContext('2d');
        var cover = Math.max(W / im.width, H / im.height), cw = im.width * cover, chh = im.height * cover;
        x.filter = 'blur(42px) brightness(0.72)'; x.drawImage(im, (W - cw) / 2 - 40, (H - chh) / 2 - 40, cw + 80, chh + 80); x.filter = 'none';
        var fit = Math.min((W - 64) / im.width, (H - 64) / im.height), fw = im.width * fit, fh = im.height * fit;
        x.shadowColor = 'rgba(0,0,0,.35)'; x.shadowBlur = 36; x.shadowOffsetY = 10; x.drawImage(im, (W - fw) / 2, (H - fh) / 2, fw, fh);
        try { ok(c.toDataURL('image/jpeg', 0.92).split(',')[1]); } catch (e) { bad(e); }
      };
      im.onerror = function () { bad(new Error('Couldn\u2019t open the design')); }; im.src = url;
    });
  }
  function finishApi(r) {
    return {
        finals: function () { var cur = state.requests.filter(function (x) { return x.id === r.id; })[0] || r; return ((cur.desk && cur.desk.files && cur.desk.files.final) || []).map(function (f) { return f.name; }); },
        video: function () { var cur = state.requests.filter(function (x) { return x.id === r.id; })[0] || r; var v = ((cur.desk && cur.desk.files && cur.desk.files.final) || []).filter(function (f) { return /\.mp4$/i.test(f.name); }); return v[v.length - 1] || null; },
        unpaid: function () { var cur = state.requests.filter(function (x) { return x.id === r.id; })[0] || r; return isUnpaid(cur) ? balance(cur) : 0; },
        payLink: r.doc_token ? location.origin + '/pay?t=' + r.doc_token : '', wa: waNumber(r.contact), first: String(r.name || '').split(' ')[0],
        // Is this design (their current choice) already in Final files?
        hasFinalFrom: function (url, newer) { var cur = state.requests.filter(function (x) { return x.id === r.id; })[0] || r; return ((cur.desk && cur.desk.files && cur.desk.files.final) || []).some(function (f) { return /\.(jpe?g|png|webp|pdf)$/i.test(f.name) && (f.from_url ? f.from_url === url : !newer); }); },
        fromChoice: function (i, url, replace, part) { return api('POST', { action: 'desk_final_from', id: r.id, i: i, url: url || '', replace: !!replace, part: part || '' }).then(function (j) { if (j.row) replaceRequest(j.row); return j; }); },
        // 📱 The status picture of their choice, made and put in Final files automatically (replaces an older one).
        // Their design re-laid out for the tall screen from its editable file (no empty bands); a design without one
        // falls back to the picture centred over a soft blurred copy of itself.
        // The editable file of the latest fixed flyer in Final files (every new fix starts from it), or null.
        // The order fresh from the server (a video made on the server shows up), then onDone.
        refresh: function () { return api('POST', { action: 'desk_row', id: r.id }).then(function (j) { if (j.row) replaceRequest(j.row); return j.row; }); },
        latestSrc: function (part) { return api('POST', { action: 'desk_src', id: r.id, final: true, part: part || '' }).then(function (j) { return j && j.data ? j : null; }).catch(function () { return null; }); },
        // 🧩 One file of a part's package (Logo, Business card…), replacing the one before. The first file keeps the
        // editable design (and a card's back) so every fix builds on the last one.
        addPkg: function (part, pkg, b64, ext, src, size, back) {
          var base = (r.business || r.name || 'design').replace(/\W+/g, '-').toLowerCase(), slug = String(part || 'design').toLowerCase().replace(/\W+/g, '-');
          return api('POST', { action: 'desk_file', id: r.id, kind: 'final', name: base + '-' + slug + '-' + pkg + '.' + (ext || 'jpg'), data: b64, part: part, pkg: pkg,
            src: src ? JSON.stringify(src) : undefined, src_back: src && back ? JSON.stringify(back) : undefined, size: src ? (size || '') : undefined }).then(function (j) { if (j && j.row) replaceRequest(j.row); return j; });
        },
        biz: r.business || r.name || '',
        postsWords: function (part, words) { return api('POST', { action: 'posts_words', id: r.id, part: part, words: words }).catch(function () {}); },
        postsPlan: function (b) { return api('POST', Object.assign({ action: 'posts_plan', id: r.id }, b || {})); },
        layPost: function (data, size, list, i) { return layPost(data, size, list, i || 0); },
        makePackage: function (kind, part, d, onStep) { return makePackage(this, kind, part, d, onStep || function () {}); },
        statusData: function (i, url) {
          if (!window.SirEditor || !window.SirEditor.statusDesign) return Promise.resolve(null);
          return api('POST', { action: 'desk_src', id: r.id, i: i, url: url || '' }).then(function (j) { return j && j.data ? window.SirEditor.statusDesign(j.data) : null; }).catch(function () { return null; });
        },
        // 📱 The status picture made again from this exact flyer (its editable design; else the flyer picture on a blurred
        // tall background), replacing the old one. Never skipped quietly: a failure is reported.
        statusFrom: function (data, flyer64) {
          var self = this;
          var fromDesign = data && window.SirEditor && window.SirEditor.statusDesign ? window.SirEditor.statusDesign(data).then(function (st) {
            return st && st.height / st.width > 1.7 ? window.SirEditor.renderImage(st.data, st.width, st.height, 1920) : null;
          }).catch(function () { return null; }) : Promise.resolve(null);
          return fromDesign.then(function (b64) { return b64 || (flyer64 ? statusPicture('data:image/jpeg;base64,' + flyer64) : null); }).then(function (b64) {
            if (!b64) throw new Error('The status picture couldn’t be made from this flyer. Try again.');
            return self.addFinal(b64, 'status');
          });
        },
        makeStatus: function (url, i) {
          var self = this;
          return self.statusData(i, url).then(function (st) {
            if (st && st.height / st.width > 1.7) return window.SirEditor.renderImage(st.data, st.width, st.height, 1920);
            return statusPicture(url);
          }).then(function (b64) { return b64 ? self.addFinal(b64, 'status') : null; });
        },
        // Final files with their links, the newest of each name (what the download page gives them).
        finalFiles: function () { var cur = state.requests.filter(function (x) { return x.id === r.id; })[0] || r, all = ((cur.desk && cur.desk.files && cur.desk.files.final) || []); return all.filter(function (f, i) { return !all.some(function (g, k) { return k > i && g.name === f.name; }); }); },
        addFinal: function (b64, label, src, size) { var name = (r.business || r.name || 'design').replace(/\W+/g, '-').toLowerCase() + '-' + String(label || 'status').toLowerCase().replace(/\W+/g, '-') + '.jpg'; return api('POST', { action: 'desk_file', id: r.id, kind: 'final', part: /-final$|^status$/i.test(String(label || 'status')) ? 'Flyer' : undefined, pkg: /-final$/i.test(String(label || '')) ? 'flyer' : /^status$/i.test(String(label || 'status')) ? 'status' : undefined, name: name, data: b64, src: src ? JSON.stringify(src) : undefined, size: src ? (size || '') : undefined }).then(function (j) { if (j.row) replaceRequest(j.row); return j; }); },
        // ✏️ The changed design, without the editor: correct it in words, check it, add it for approval and send the link.
        edit: function (data, text, remember) { return api('POST', { action: 'desk_edit', id: r.id, data: data, text: text, remember: !!remember }); },
        render: function (data, size, maxSide) {
          var z = window.SirEditor.SIZES[size] || {}, bg = (data.objects || [])[0] || {}, W = z.w || Math.round(bg.width || 1080), H = z.h || Math.round(bg.height || 1350);
          // Empty photo spots are filled with their photos first (a design saved before its photos were placed).
          var hasSlots = (data.objects || []).some(function (x) { return x.slot && x.slot.url; });
          return (hasSlots && window.SirEditor.filledDesign ? window.SirEditor.filledDesign({ data: data, width: W, height: H }).then(function (f) { return f ? f.data : data; }) : Promise.resolve(data))
            .then(function (d) { return window.SirEditor.renderImage(d, W, H, maxSide || 1600); });
        },
        check: function (b64) { return api('POST', { action: 'review_work', id: r.id, kind: 'design', images: ['data:image/jpeg;base64,' + b64], fields: { business: r.business || '', words: '', what: r.interest || '' } }); },
        forApproval: function (data, size, b64, label, part) {
          var name = (r.business || r.name || 'design').replace(/\W+/g, '-').toLowerCase() + '-' + String(label || 'changes').toLowerCase().replace(/\W+/g, '-') + '-' + Date.now().toString(36) + '.jpg';
          return api('POST', { action: 'desk_file', id: r.id, kind: 'design', name: name, data: b64, src: JSON.stringify(data), size: size || '', for_part: part || '' })
            .then(function () { return api('POST', { action: 'desk_approval', id: r.id }); })
            .then(function (j) { if (j.row) replaceRequest(j.row); return { link: j.link, text: 'Hello ' + String(r.name || '').split(' ')[0] + ', we\'ve made your changes 🎨\nPlease check the new version here and tap Approve (or tell us what to change): ' + j.link }; });
        },
        // 🖼 / 🎬 A step's own check (the pictures, or the videos) and whether it still matches the files.
        partGet: function (part, which) { return api('POST', { action: 'procheck_get', id: r.id, part: part, which: which || '' }).then(function (j) { return j.result ? j : null; }).catch(function () { return null; }); },
        partDismiss: function (part, which, key) { return api('POST', { action: 'procheck_dismiss', id: r.id, part: part, which: which || '', key: key }); },
        partCheck: function (part, which, kind, again) { return api('POST', { action: 'procheck', id: r.id, part: part, which: which || '', kind: kind || '', again: !!again }); },
        stepsOk: function () { return stepsPassed(this); },
        stepsReport: function () { return stepsReport(this); },
        pkgSpec: function (kind, kit, names) {
          // A seasonal pack: one design and one status version for each of its designs (e.g. sale, greetings, New Year).
          if (kind === 'season') { var nm = names || []; return nm.map(function (x, i) { return ['design-' + (i + 1), x]; }).concat(nm.map(function (x, i) { return ['status-' + (i + 1), x + ': status']; })); }
          return (PKG[kind] || []).concat(kind === 'logo' && kit ? [['brand-sheet', 'Brand sheet (colours, fonts, logo rules)']] : []);
        },
        partManual: function (part, which, items) { return api('POST', { action: 'procheck', id: r.id, part: part, which: which || '', items: items }); },
        deliver: function () { var self = this; return stepsPassed(self).then(function (ok) { return ok ? true : deliveryGate(r, 'Send the download link'); }).then(function (go) { if (!go) return null; return api('POST', { action: 'desk_deliver', id: r.id, days: state.settings.delivery_days || 7 }).then(function (j) { if (j.row) replaceRequest(j.row); return j; }); }); }
      };
  }
  // ✏️ They asked for changes (or chose with a note): one tap makes them on the design's editable file, then it opens
  // in the editor for you to check → ➕ Add to the order for approval → 👀 Send for approval (a new version to check).
  function changesBox(r, D) {
    var designs = (D.files && D.files.design) || [], ap = D.approval || {}, isNote = D.reply.kind === 'chosen';
    var ask = isNote ? String(D.reply.text || '').replace(/^.*?note:\s*/, '') : (D.reply.request || String(D.reply.text || '').replace(/^Revision[^:]*:\s*/, ''));
    var targets = isNote ? Object.keys(D.picks || {}).map(function (p) { var fi = designs.findIndex(function (d) { return d.url === D.picks[p].url; }); return { i: fi >= 0 ? fi : D.picks[p].i, label: p + ' · ' + D.picks[p].name }; })
      : designs.map(function (d, i) { return { i: i, d: d }; }).filter(function (x) { return (x.d.version || 1) === ap.round && (x.d.image || x.d.src) && !x.d.group; }).map(function (x) { return { i: x.i, label: x.d.option ? (x.d.part ? x.d.part + ' · ' : '') + x.d.option : x.d.name }; });
    var out = el('div'), box = el('div', { class: 'admin-callout next-box' }, [el('b', { text: isNote ? '✏️ Their note on the choice' : '✏️ The changes they asked for' }), el('p', { class: 'admin-meta', text: '“' + ask + '”' })]);
    targets.forEach(function (tg) {
      var d = designs[tg.i] || {};
      if (!d.src) { box.appendChild(el('p', { class: 'admin-hint', text: tg.label + ': added before changes could be made automatically. Open it in 🎨 design and change it there.' })); return; }
      box.appendChild(el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: '✨ Make the changes on ' + tg.label, onclick: function (e) {
        var b = e.currentTarget; b.disabled = true; out.textContent = '✨ Making the changes…';
        api('POST', { action: 'desk_changes', id: r.id, i: tg.i, text: ask }).then(function (j) {
          b.disabled = false; out.textContent = '';
          out.appendChild(el('p', { text: (j.done.length ? '✅ Done: ' : '⚠️ Nothing could be changed automatically. ') + j.done.join(' · ') }));
          if (j.cannot.length) out.appendChild(el('p', { class: 'admin-hint', text: '🙋 Needs you: ' + j.cannot.join(' · ') }));
          var draft = el('textarea', { rows: '3' }); draft.value = j.reply || '';
          var num = waNumber(r.contact);
          var F = finishApi(r), pic = el('img', { class: 'st-changed-pic', alt: 'The changed design' }), b64 = null, sent = el('div');
          out.appendChild(pic);
          F.render(j.data, j.size || 'post', 1600).then(function (x) { b64 = x; pic.src = 'data:image/jpeg;base64,' + x; }).catch(function () {});
          out.appendChild(el('div', { class: 'admin-actions' }, [
            el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: '✅ Looks right: send it for approval', onclick: function (ev) {
              var bb = ev.currentTarget; if (!b64) return; bb.disabled = true;
              F.forApproval(j.data, j.size, b64, 'changes').then(function (a) { sent.textContent = ''; sent.appendChild(el('p', { class: 'admin-hint', text: '✅ The new version is on their approval link. Open it first, then send it.' })); sent.appendChild(el('a', { class: 'admin-btn', target: '_blank', rel: 'noopener', href: a.link, text: '👀 See what they’ll see' })); if (num) sent.appendChild(el('a', { class: 'admin-btn admin-btn--wa', target: '_blank', rel: 'noopener', href: 'https://wa.me/' + num + '?text=' + encodeURIComponent(a.text), text: 'Send it on WhatsApp' })); }).catch(function (er) { bb.disabled = false; sent.textContent = '⚠ ' + (er.message || er); });
            } }),
            el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '🖌 Edit by hand (optional)', onclick: function () { openEditor(r, { draft: { size: j.size || 'post', title: j.title, data: j.data, source: 'changes' } }); } })]));
          out.appendChild(sent);
          out.appendChild(el('p', { class: 'admin-meta', text: 'More corrections or the automatic check: open 🎨 design (their choice). Message for them (optional):' }));
          out.appendChild(draft);
          if (num) out.appendChild(el('a', { class: 'admin-btn admin-btn--wa', target: '_blank', rel: 'noopener', text: 'Send on WhatsApp', href: '#', onclick: function (ev) { ev.currentTarget.href = 'https://wa.me/' + num + '?text=' + encodeURIComponent(draft.value); } }));
        }).catch(function (er) { b.disabled = false; out.textContent = '⚠ ' + (er.message || er); });
      } }));
    });
    if (!targets.length) box.appendChild(el('p', { class: 'admin-hint', text: 'No design in this round to change.' }));
    box.appendChild(out);
    return box;
  }
  // ⭐ Their choice NOW: what they picked, or the newest corrected version of it sent for approval since (tagged with
  // its part; older corrected versions with no tag count when only one part was picked). Approved pick wins.
  function currentPicks(D) {
    var picks = D.picks || {}, parts = Object.keys(picks), designs = (D.files && D.files.design) || [], ap = D.approval || {}, out = {};
    parts.forEach(function (p) {
      var pk = picks[p], base = designs.filter(function (d) { return d.url === pk.url; })[0], bv = base ? (base.version || 1) : 0;
      var newer = designs.map(function (d, i) { return { d: d, i: i }; }).filter(function (x) { return x.d.image && !x.d.group && (x.d.version || 1) > bv && (x.d.for_part === p || (parts.length === 1 && !x.d.part && !x.d.for_part)); });
      if (ap.pick && ap.pick.url) { var ok = newer.filter(function (x) { return x.d.url === ap.pick.url; }); if (ok.length) newer = ok; }
      var n = newer[newer.length - 1];
      out[p] = n ? { i: n.i, url: n.d.url, name: pk.name + ' (corrected · version ' + (n.d.version || 1) + ')', brand: pk.brand, newer: true } : pk;
    });
    return out;
  }
  // ➡️ After the customer chooses or approves: what's left, in order, with a tick for what's done.
  // 1 their choice → 2 the final design files (one tap copies their choice in) → 3 the video (animated orders) →
  // 4 payment → 5 the download link. Nothing goes to the customer until you send the link.
  function nextSteps(r, D, after, msg) {
    var finals = (D.files && D.files.final) || [], picks = currentPicks(D), parts = Object.keys(picks), anyNewer = parts.some(function (p) { return picks[p].newer; });
    // A final copied from an older version of their choice doesn't count: the corrected one replaces it.
    var hasImg = finals.some(function (f) { return (f.image || /\.(png|jpe?g|webp|pdf)$/i.test(f.name || '')) && (f.from_url ? parts.some(function (p) { return picks[p].url === f.from_url; }) || !parts.length : !anyNewer); }), hasVid = finals.some(function (f) { return /\.mp4$/i.test(f.name || '') || /^video\//.test(f.type || ''); });
    var animated = (D.addons || []).indexOf('animated') >= 0, unpaid = isUnpaid(r);
    var ol = el('ol', { class: 'next-steps' });
    function step(done, text, extra) { ol.appendChild(el('li', { class: done ? 'is-done' : '' }, [el('span', { text: (done ? '✅ ' : '⬜ ') + text })].concat(extra || []))); }
    step(true, D.reply.kind === 'chosen' ? 'They chose: ' + parts.map(function (p) { return p + ' · ' + picks[p].name; }).join(', ') : 'They approved the design');
    // What goes into Final files: their choice per part, or the approved design (its PDF if it came as one).
    var src = parts.map(function (p) { return { url: picks[p].url, name: (r.business || r.name || 'design').replace(/\W+/g, '-').toLowerCase() + '-' + p.toLowerCase().replace(/\W+/g, '-') + '-final' }; });
    if (!src.length && D.reply.kind === 'approved') {
      var ap = D.approval || {}, round = ((D.files && D.files.design) || []).filter(function (d) { return (d.version || 1) === ap.round; }), pk = ap.pick;
      var pdfs = round.filter(function (d) { return !d.image && !/^video\//.test(d.type || ''); });
      var chosen = pk ? (pk.group ? pdfs.filter(function (d) { return d.name === pk.group; }) : round.filter(function (d) { return d.url === pk.url; })) : (pdfs.length ? pdfs : round.filter(function (d) { return d.image; }));
      src = chosen.map(function (d) { return { url: d.url, name: d.name.replace(/\.\w+$/, '') + '-final' }; });
    }
    if (parts.length) src = parts.map(function (p) { return { url: picks[p].url, i: picks[p].i, server: true, replace: !!picks[p].newer, name: p }; });
    var copy = src.length && !hasImg ? el('button', { class: 'admin-btn admin-btn--small admin-btn--primary', type: 'button', text: D.reply.kind === 'chosen' ? '📦 Put their choice in Final files' : '📦 Put the approved design in Final files', onclick: function (e) {
      var b = e.currentTarget; b.disabled = true; msg.textContent = 'Copying…';
      src.reduce(function (pr, x) { return pr.then(function () {
        if (x.server) return api('POST', { action: 'desk_final_from', id: r.id, i: x.i, url: x.url, replace: x.replace, part: x.name }).then(function (j) { if (j.row) replaceRequest(j.row); return finishApi(r).makeStatus(x.url, x.i).catch(function () {}); });
        return fetch(x.url, { credentials: 'same-origin' }).then(function (res) { if (!res.ok) throw new Error('Couldn’t open ' + x.name); return res.blob(); })
          .then(function (bl) { return new Promise(function (ok, bad) { var rd = new FileReader(); rd.onload = function () { ok(String(rd.result).split(',')[1]); }; rd.onerror = bad; rd.readAsDataURL(bl); }); })
          .then(function (data) { var ext = (/\.(\w+)(?:\?|$)/.exec(x.url) || [0, 'jpg'])[1]; return api('POST', { action: 'desk_file', id: r.id, kind: 'final', name: x.name + '.' + ext, data: data }); })
          .then(function (j) { replaceRequest(j.row); });
      }); }, Promise.resolve()).then(function () { msg.textContent = ''; after(null, 'In Final files'); }).catch(function (er) { b.disabled = false; msg.textContent = '⚠ ' + (er.message || er); });
    } }) : null;
    step(hasImg, hasImg ? 'Final design files are in (check them full size)' : 'Final design files: ' + (D.reply.kind === 'chosen' ? 'their choice' : 'the approved design') + ' at full size' + (D.reply.text && /note:/.test(D.reply.text) ? ' (make the small change in their note first: open it in 🎨 design)' : ''), copy ? [copy] : []);
    if (animated) step(hasVid, hasVid ? 'The video is in Final files' : 'The video: in 🎨 design, 🎬 Animate this on their choice, then 🎬 Make the video (it lands in Final files by itself)');
    step(!unpaid, unpaid ? 'Payment: not paid yet (the download link asks them to pay first)' : 'Paid');
    step(false, 'Send the download link below (📦 Send download link), then mark it Delivered');
    return el('div', { class: 'admin-callout next-box' }, [el('b', { text: '➡️ What’s next' }), ol]);
  }
  // What stays when final files are tidied: their choice copied in (newest of each), plus the newest video and its still.
  function tidyKeep(list) {
    var keep = [], seen = {};
    list.map(function (f, i) { return { f: f, i: i }; }).reverse().forEach(function (x) {
      if (/-final\.\w+$/.test(x.f.name) && !seen[x.f.name]) { seen[x.f.name] = 1; keep.push(x.i); }
    });
    var vids = list.map(function (f, i) { return { f: f, i: i }; }).filter(function (x) { return /\.mp4$/i.test(x.f.name); });
    // The newest video, plus the newest still and GIF made with it (never older copies with the same name).
    if (vids.length) { var v = vids[vids.length - 1]; keep.push(v.i); var base = v.f.name.replace(/\.mp4$/i, ''), got = {}; for (var k = list.length - 1; k >= 0; k--) { var nm = list[k].name, ext = (/\.(\w+)$/.exec(nm) || [0, ''])[1].toLowerCase(); if (k !== v.i && nm.replace(/\.\w+$/, '') === base && ext !== 'mp4' && !got[ext] && keep.indexOf(k) < 0) { got[ext] = 1; keep.push(k); } } }
    if (!keep.length) keep = [list.length - 1];
    return keep.sort(function (a, b) { return a - b; });
  }
  // ⭐ Their choice, big, at the top of the order's folder (and the newest video once it's made).
  function choiceCard(r, D) {
    var picks = currentPicks(D), parts = Object.keys(picks), ap = D.approval || {};
    var items = parts.map(function (p) { return { label: p + ' · ' + picks[p].name, url: picks[p].url }; });
    if (!items.length && D.reply.kind === 'approved') { var round = ((D.files && D.files.design) || []).filter(function (d) { return (d.version || 1) === ap.round && d.image; }); var pk = ap.pick; var one = pk ? round.filter(function (d) { return d.url === pk.url || d.group === pk.group; })[0] : round[0]; if (one) items.push({ label: 'Approved: ' + (pk ? pk.name : one.name), url: one.url }); }
    var vids = ((D.files && D.files.final) || []).filter(function (f) { return /\.mp4$/i.test(f.name); }), vid = vids[vids.length - 1];
    if (!items.length && !vid) return null;
    return el('div', { class: 'choice-card' }, [el('b', { text: '⭐ Their choice' })].concat(items.map(function (x) {
      return el('figure', null, [el('a', { href: x.url, target: '_blank', rel: 'noopener' }, [el('img', { src: x.url, alt: x.label, loading: 'lazy' })]), el('figcaption', { text: x.label })]);
    })).concat(vid ? [el('figure', null, [el('video', { src: vid.url, controls: '', playsinline: '', muted: '', preload: 'metadata' }), el('figcaption', { text: '🎬 Their video: ' + vid.name })])] : []));
  }
  // 📁 The order's folder (what they sent, designs for approval, final files), the approval link and the download link.
  function deskBlock(r) {
    var box = el('details', { class: 'admin-fold desk-block' });
    var D = r.desk || {}, files = D.files || {}, msg = el('p', { class: 'admin-hint', role: 'status' });
    var revs = D.revisions || 0, free = Number(state.settings.free_revisions || 2);
    box.appendChild(el('summary', null, [el('span', { class: 'admin-fold-title', text: '📁 Files, approval & delivery' }),
      D.reply ? badge(D.reply.kind === 'approved' ? 'Approved' : D.reply.kind === 'chosen' ? '⭐ Chose' : 'Changes asked', D.reply.kind === 'approved' || D.reply.kind === 'chosen' ? 'is-won' : 'is-new') : null,
      revs ? badge('Revisions ' + revs + ' / ' + free + ' free' + (revs > free ? ' · ' + (revs - free) + ' paid' : ''), revs > free ? 'is-due' : '') : null]));
    box.open = Boolean(D.reply) || state.deskOpen === r.id;
    if (D.reply && (D.reply.kind === 'chosen' || D.reply.kind === 'approved')) { var cc = choiceCard(r, D); if (cc) box.appendChild(cc); }
    function after(j, text) { if (j && j.row) replaceRequest(j.row); state.deskOpen = r.id; if (text) flash(text); render(); }
    var decided = D.reply && (D.reply.kind === 'chosen' || D.reply.kind === 'approved');
    function fileList(kind, title) {
      var list = files[kind] || [];
      var wrap = el('div', { class: 'desk-files' }, [el('b', { text: title + ' (' + list.length + ')' })]);
      // Once they've chosen, the options sent are folded away (their choice is shown at the top), and a long list of
      // final files can be tidied down to what will be sent.
      var holder = wrap;
      if (kind === 'design' && decided && list.length) { holder = el('details', { class: 'admin-more' }, [el('summary', { text: '📎 All the options sent (' + list.length + ')' })]); wrap.appendChild(holder); }
      if (kind === 'final' && (list.length > 3 || list.some(function (f, i) { return list.some(function (g, j) { return j > i && g.name === f.name; }); }))) {
        var keep = tidyKeep(list);
        if (keep.length < list.length) wrap.appendChild(el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '🧹 Keep only what will be sent (' + keep.length + ' of ' + list.length + ')', onclick: function () {
          if (!window.confirm('Keep these ' + keep.length + ':\n' + keep.map(function (i) { return '• ' + list[i].name; }).join('\n') + '\n\nand remove the other ' + (list.length - keep.length) + ' from Final files?')) return;
          api('POST', { action: 'desk_tidy', id: r.id, kind: 'final', keep: keep }).then(function (j) { after(j, 'Tidied'); }).catch(fail);
        } }));
      }
      list.forEach(function (f, i) {
        holder.appendChild(el('div', { class: 'desk-file' }, [f.image ? el('img', { src: f.url, alt: '', loading: 'lazy' }) : el('span', { class: 'desk-ico', text: '📄' }),
          el('span', { class: 'desk-name', text: f.name + (f.version ? ' · round ' + f.version : '') }),
          el('a', { class: 'admin-btn admin-btn--small', href: f.url, target: '_blank', rel: 'noopener', text: 'Open' }),
          el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '✕', 'aria-label': 'Remove ' + f.name, onclick: function () {
            if (!window.confirm('Remove ' + f.name + '?')) return;
            api('POST', { action: 'desk_file_remove', id: r.id, kind: kind, i: i }).then(function (j) { after(j, 'Removed'); }).catch(fail);
          } })]));
      });
      var pick = el('input', { type: 'file', multiple: true, hidden: true, accept: kind === 'design' ? 'image/png,image/jpeg,image/webp,application/pdf' : '.png,.jpg,.jpeg,.webp,.pdf,.svg,.zip,.psd,.ai,.eps,.cdr,.docx,.mp4', onchange: function () {
        var fl = Array.prototype.slice.call(pick.files || []); pick.value = ''; if (!fl.length) return;
        msg.textContent = 'Uploading ' + fl.length + ' file(s)…';
        fl.reduce(function (p, f) {
          return p.then(function () {
            if (f.size > 10 * 1024 * 1024) throw new Error(f.name + ' is too big (10 MB each at most).');
            // 🛡 A PDF for approval: its pages become pictures first (the customer sees watermarked pictures; the PDF
            // itself is locked until they pay).
            var pages = kind === 'design' && /\.pdf$/i.test(f.name) ? pdfPages(f, function (k, n) { msg.textContent = 'Turning ' + f.name + ' into pictures: page ' + k + ' of ' + n + '…'; }).then(function (list) {
              return list.reduce(function (q, pg, k) { return q.then(function () { return api('POST', { action: 'desk_file', id: r.id, kind: 'design', name: f.name.replace(/\.pdf$/i, '') + '-page-' + (k + 1) + '.jpg', data: pg, group: f.name, page: k + 1 }).then(function (j) { replaceRequest(j.row); }); }); }, Promise.resolve());
            }) : Promise.resolve();
            return pages.then(function () { return new Promise(function (ok, bad) { var rd = new FileReader(); rd.onload = function () { ok(String(rd.result).split(',')[1]); }; rd.onerror = bad; rd.readAsDataURL(f); }); })
              .then(function (data) { msg.textContent = 'Uploading ' + f.name + '…'; return api('POST', { action: 'desk_file', id: r.id, kind: kind, name: f.name, data: data }); }).then(function (j) { replaceRequest(j.row); });
          });
        }, Promise.resolve()).then(function () { msg.textContent = ''; after(null, 'Uploaded'); }).catch(function (e) { msg.textContent = '⚠ ' + e.message; });
      } });
      wrap.appendChild(pick);
      wrap.appendChild(el('button', { class: 'admin-btn', type: 'button', text: kind === 'design' ? '＋ Add design for approval' : '＋ Add final files', onclick: function () { pick.click(); } }));
      return wrap;
    }
    var mine = customerFiles(r);
    // Once they've chosen, the making tools fold away so the folder shows only what's left to do.
    var tools = decided ? el('details', { class: 'admin-more' }, [el('summary', { text: '🧰 Making tools (what they sent, AI helper, brand)' })]) : box;
    if (decided) box.appendChild(tools);
    tools.appendChild(el('div', { class: 'desk-files' }, [el('b', { text: 'What the customer sent (' + mine.length + ')' })].concat(mine.length ? mine.map(function (f) {
      return el('div', { class: 'desk-file' }, [el('span', { class: 'desk-ico', text: '📎' }), el('span', { class: 'desk-name', text: f.name }), el('a', { class: 'admin-btn admin-btn--small', href: f.url, target: '_blank', rel: 'noopener', text: 'Open' })]);
    }) : [el('p', { class: 'admin-meta', text: 'Nothing uploaded with the order.' })])));
    tools.appendChild(missingBlock(r));
    tools.appendChild(aiHelper(r));
    tools.appendChild(brandBlock(r));
    box.appendChild(quickReplyRow(r, isUnpaid(r) ? 'remind' : !decided && (r.missing || []).length ? 'missing' : 'ready'));
    box.appendChild(fileList('design', 'Designs for approval'));
    var num = waNumber(r.contact), first = String(r.name).split(' ')[0];
    box.appendChild(el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: '👀 Send for approval', onclick: function (e) {
      var b = e.currentTarget; b.disabled = true;
      api('POST', { action: 'desk_approval', id: r.id }).then(function (j) {
        state.deskLink = { id: r.id, link: j.link, text: 'Hello ' + first + ', your ' + r.interest + ' is ready to check 🎨\nOpen it here, then tap Approve or tell us what to change: ' + j.link };
        after(j, 'Approval link ready');
      }).catch(function (er) { b.disabled = false; fail(er); });
    } }), r.approve_token ? el('button', { class: 'admin-btn', type: 'button', text: 'Copy approval link', onclick: function (e) { copyText(location.origin + '/approve?t=' + r.approve_token, 'Approval link', e.currentTarget); } }) : null]));
    var L = state.deskLink && state.deskLink.id === r.id ? state.deskLink : null;
    if (L) box.appendChild(el('div', { class: 'admin-callout' }, [el('p', { class: 'admin-meta', text: L.link }), el('div', { class: 'admin-actions' }, [
      el('a', { class: 'admin-btn', target: '_blank', rel: 'noopener', href: L.link, text: '👀 See what they’ll see' }),
      num ? el('a', { class: 'admin-btn admin-btn--wa', href: 'https://wa.me/' + num + '?text=' + encodeURIComponent(L.text), target: '_blank', rel: 'noopener', text: 'Send on WhatsApp' }) : null,
      el('button', { class: 'admin-btn', type: 'button', text: 'Copy message', onclick: function (e) { copyText(L.text, 'Message', e.currentTarget); } })])]));
    if (D.reply) box.appendChild(el('p', { class: 'admin-callout', text: (D.reply.kind === 'approved' ? '✅ ' : D.reply.kind === 'chosen' ? '⭐ ' : '✏️ ') + D.reply.text + ' · ' + when(D.reply.at) }));
    if (D.reply && (D.reply.kind === 'chosen' || D.reply.kind === 'approved')) box.appendChild(nextSteps(r, D, after, msg));
    if (D.reply && (D.reply.kind === 'changes' || D.reply.kind === 'chosen' && /note:/.test(D.reply.text || ''))) box.appendChild(changesBox(r, D));
    box.appendChild(fileList('final', 'Final files to deliver'));
    box.appendChild(el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn', type: 'button', text: '🔍 Delivery check', onclick: function () { proCheckView({ id: r.id, name: r.name }); } })]));
    var days = el('input', { type: 'number', min: '1', max: '365', value: String(state.settings.delivery_days || 7), 'aria-label': 'Link works for (days)', style: 'max-width:80px' });
    var dl = D.delivery || {};
    function deliver(b, extra) {
      // Delivery check first (once per send): unchecked or must-fix work offers the check before anything goes out.
      if (!(extra && extra.checked)) { deliveryGate(r, 'Send the download link').then(function (go) { if (go) deliver(b, Object.assign({}, extra || {}, { checked: true })); }); return; }
      extra = Object.assign({}, extra); delete extra.checked;
      b.disabled = true;
      api('POST', Object.assign({ action: 'desk_deliver', id: r.id, days: days.value }, extra || {})).then(function (j) {
        state.deskLink = { id: r.id, link: j.link, text: 'Hello ' + first + ', your final files are ready 🎉\nDownload them here (the link works for ' + j.days + ' day' + (j.days > 1 ? 's' : '') + '): ' + j.link + '\nThank you for choosing SIRRADDO!' };
        after(j, 'Download link ready');
      }).catch(function (er) {
        b.disabled = false;
        if (er.message && /Not paid yet/.test(er.message) && isOwner() && !(extra && extra.override_unpaid)) {
          var why = window.prompt(er.message + '\n\nTo send it anyway, write the reason (it is recorded on the order):');
          if (why && window.confirm('Send the files before payment? This is recorded.')) return deliver(b, { override_unpaid: true, override_reason: why });
          return;
        }
        fail(er);
      });
    }
    box.appendChild(el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: dl.sent_at ? '📦 Send download link again' : '📦 Send download link', onclick: function (e) { deliver(e.currentTarget); } }),
      el('label', { class: 'admin-meta' }, ['works for ', days, ' days']), isUnpaid(r) ? badge('Unpaid: blocked', 'is-due') : null]));
    if (dl.sent_at) box.appendChild(el('p', { class: 'admin-meta', text: 'Sent ' + when(dl.sent_at) + ' · ' + (Date.parse(dl.expires) < Date.now() ? 'expired ' : 'works until ') + when(dl.expires) + (dl.times > 1 ? ' · sent ' + dl.times + ' times' : '') }));
    box.appendChild(msg);
    var hist = (D.history || []).slice(-12).reverse();
    if (hist.length) box.appendChild(el('details', { class: 'admin-more' }, [el('summary', { text: '🕘 Order history (' + (D.history || []).length + ')' }),
      el('ul', { class: 'admin-mini' }, hist.map(function (x) { return el('li', { text: when(x.at) + ' · ' + (x.by ? x.by + ': ' : '') + x.text }); }))]));
    return box;
  }
  function customerFiles(r) { var out = []; String(r.details || '').replace(/^[•◦] (.+?): (https?:\/\/\S+)$/gm, function (_, name, url) { out.push({ name: name, url: url }); return _; }); return out; }
  // Design studio from an order: their uploaded files, words, colours and contacts.
  function orderField(details, label) {
    var m = String(details || '').match(new RegExp('^' + label + ':\\s*(.+)$', 'm')); return m ? m[1].trim() : '';
  }
  function openStudio(r) {
    // Picture matching first (labels and the picture chosen for each design), so the studio starts with the right one.
    if (!r._picv && canDo('build') && /^• .+: https?:/m.test(String(r.details || ''))) {
      api('POST', { action: 'pic_view', id: r.id }).then(function (v) { r._picv = v; openStudio(r); }).catch(function () { r._picv = {}; openStudio(r); });
      return;
    }
    var PV = r._picv || {}; r._picv = null;
    var details = String(r.details || '');
    var files = []; details.replace(/^• (.+?): (https?:\/\/\S+)$/gm, function (_, name, url) { files.push({ name: name, url: url }); return _; });
    var samples = []; details.replace(/^◦ (.+?): (https?:\/\/\S+)$/gm, function (_, name, url) { samples.push({ name: name, url: url }); return _; });
    // The customer's words: everything after the question line ("Words to put on it:") up to the files list,
    // blank lines included (a menu often has them).
    var L = details.split('\n'), start = -1, end = L.length;
    for (var i = 0; i < L.length; i++) if (/:\s*$/.test(L[i]) && (i === 0 || L[i - 1] === '') && !/^(ORDER|Extras|Size|Needed by|Colours|Style)/.test(L[i])) { start = i + 1; break; }
    if (start >= 0) for (var j = start; j < L.length; j++) if (/^(Files \(\d|Style samples they like)/.test(L[j])) { end = j; break; }
    var words = start >= 0 ? L.slice(start, end).join('\n').trim() : '';
    var B = (state.brands || {})[r.id];
    if (B) { // their saved brand fills what this order doesn't say
      if (B.logo && !files.some(function (f) { return /logo/i.test(f.name); })) files.unshift({ name: 'Logo (saved brand)', url: B.logo });
      if (!orderField(details, 'Colours') && B.colours) details += '\nColours: ' + B.colours;
      if (!orderField(details, 'Phone on design') && B.phone) details += '\nPhone on design: ' + B.phone;
      if (!orderField(details, 'Business name') && B.business) details += '\nBusiness name: ' + B.business;
      if (!orderField(details, 'Social handles') && B.socials) details += '\nSocial handles: ' + B.socials;
      if (!orderField(details, 'Address / area') && B.address) details += '\nAddress / area: ' + B.address;
      if (B.fonts && !/Fonts:/.test(details)) details += '\nFonts: ' + B.fonts;
    }
    window.SirStudio.open({ chatApi: canDo('build') ? function (body) { return api('POST', body); } : null, editApi: canDo('build') ? function (x) { openEditor(r, x); } : null, title: r.interest + ' for ' + r.name, photos: files, samples: samples, picks: PV.designs || [], anim: (r.desk && r.desk.anim) || null, music: (r.desk && r.desk.music) || null, videoApi: canDo('build') ? function (blob, meta, msg, out) { videoExport(r, blob, meta, msg, out); } : null, musicApi: canDo('build') ? function (m) { return api('POST', Object.assign({ action: 'video_music', id: r.id }, m)); } : null, sound: (r.desk && r.desk.sound && r.desk.sound.pack) || '', beat: (r.desk && r.desk.sound && r.desk.sound.beat) || '', soundApi: canDo('build') ? function (pk, bt) { return api('POST', { action: 'video_sound', id: r.id, pack: pk, beat: bt || '' }).then(function (j) { r.desk = r.desk || {}; if (j.sound) r.desk.sound = j.sound; else delete r.desk.sound; return j; }); } : null, animated: ((r.desk && r.desk.addons) || []).indexOf('animated') >= 0, animApi: canDo('build') ? function (a) { return api('POST', { action: 'anim_save', id: r.id, anim: a }).then(function (j) { r.desk = r.desk || {}; r.desk.anim = j.anim; return j; }); } : null, labels: (PV.pictures || []).reduce(function (m, p) { if (p.label) m[p.url] = p.label; return m; }, {}), words: words, business: orderField(details, 'Business name') || r.business || '', contact: r.contact || '',
      colours: orderField(details, 'Colours'), fonts: (B && B.fonts) || '', style: orderField(details, 'Style / ideas'), logoApi: logoApi, captionApi: captionApi, ideasApi: ideasApi, mockupApi: mockupApi, galleryApi: galleryApi, openLogos: /Logo|Brand kit|Launch pack/.test(r.interest), logoOnly: /^Logo design/i.test(r.interest || ''),
      prefer: orderField(details, 'Look they picked in the preview'),
      orderId: r.id, chose: r.desk && r.desk.picks ? currentPicks(r.desk) : null, reply: (r.desk && r.desk.reply) || null,
      logoPlanApi: canDo('build') ? function (b) { return api('POST', Object.assign({ action: 'logo_plan', id: r.id }, b)); } : null,
      srcApi: canDo('build') ? function (i, url) { return api('POST', { action: 'desk_src', id: r.id, i: i, url: url || '' }); } : null,
      // 📦 Finishing from the studio: their choice into Final files, payment, and the download link (after the delivery check).
      finish: canDo('build') ? finishApi(r) : null,
      // ✨ A fix asked for from the delivery check: the studio makes it on their choice straight away.
      prefillFix: state.fixPrefill && state.fixPrefill.id === r.id ? (function () { var t = state.fixPrefill.text; state.fixPrefill = null; return t; })() : '',
      changesApi: canDo('build') ? function (i, text, url) { return api('POST', { action: 'desk_changes', id: r.id, i: i, text: text, url: url || '' }); } : null,
      uploadApi: canDo('build') ? function (b) { return api('POST', Object.assign({ action: 'editor_upload' }, b)); } : null,
      // ★ The shortlist: each option uploaded as a design to choose from (grouped by part), then the approval link.
      // After sending the finished design on WhatsApp from the studio: one tap marks the job delivered.
      markDelivered: canDo('customers') && isQuickRow(r) && boardCol(r) !== 'delivered' ? function () {
        var cur = state.requests.filter(function (x) { return x.id === r.id; })[0] || r;
        return boardCol(cur) === 'delivered' ? Promise.resolve() : moveOrder(cur, 'delivered');
      } : null,
      shortlistApi: canDo('build') ? function (files, onStep) {
        return files.reduce(function (p, f, n) { return p.then(function () { if (onStep) onStep(n + 1, files.length); return api('POST', { action: 'desk_file', id: r.id, kind: 'design', name: f.name, data: f.data, part: f.part, option: f.option, brand: f.brand, src: f.src || null, src_back: f.src_back || null, size: f.size || '' }); }); }, Promise.resolve())
          .then(function () { return api('POST', { action: 'desk_approval', id: r.id }); });
      } : null,
      email: /@/.test(r.email || '') ? r.email : /@/.test(r.contact || '') ? r.contact : '', phone: waNumber(r.contact) || '', customer: String(r.name || '').split(' ')[0],
      emailApi: function (images, note) { return api('POST', { action: 'design_send_email', id: r.id, images: images, note: note }); },
      reviewApi: function (images) { return api('POST', { action: 'review_work', id: r.id, kind: 'design', images: images }); },
      saveApi: function (info) { return api('POST', { action: 'order_info_set', id: r.id, info: info }).then(function (row) { replaceRequest(row); return row; }); },
      set: /Social media designs/.test(r.interest) ? 5 : /Monthly social media posts/.test(r.interest) ? 8 : 0, kind: /Business card/i.test(r.interest) ? 'card' : '',
      info: { sell: orderField(details, 'What they sell'), person: orderField(details, 'Name on card'), title: orderField(details, 'Job title'),
        phone: orderField(details, 'Phone on design'), email: orderField(details, 'Email on design'), web: orderField(details, 'Website'),
        address: orderField(details, 'Address / area'), socials: orderField(details, 'Social handles'), business: orderField(details, 'Business name'),
        headline: orderField(details, 'Headline on design'), lines: orderField(details, 'Smaller text on design'), badge: orderField(details, 'Badge on design') }, animated: /Animated WhatsApp status/i.test(details) });
  }
  // 🖌️ Free design editor: from an order (its photos and words come along), or from the Designs tab.
  function orderFiles(r) {
    var files = []; String(r.details || '').replace(/^[•◦] (.+?): (https?:\/\/\S+)$/gm, function (_, name, url) { files.push({ name: name, url: url }); return _; });
    // Picture matching: the pictures chosen for the designs come first (photo spot 1, 2…), in design order.
    var picks = ((r.desk && r.desk.pictures && r.desk.pictures.designs) || []).map(function (d) { return d.url; }).filter(Boolean), seen = {};
    var first = []; picks.forEach(function (u) { if (seen[u]) return; seen[u] = 1; var f = files.filter(function (x) { return x.url === u; })[0]; if (f) first.push(f); });
    return first.concat(files.filter(function (x) { return !seen[x.url]; }));
  }
  function editorOrders() { return (state.requests || []).slice(0, 300).map(function (r) { return { id: r.id, label: r.name + ' · ' + r.interest }; }); }
  function openEditor(r, extra) {
    if (!window.SirEditor) { setError('The design editor is still loading. Try again in a moment.'); return; }
    var order = null;
    if (r) {
      var details = String(r.details || ''), L = details.split('\n'), start = -1, end = L.length;
      for (var i = 0; i < L.length; i++) if (/:\s*$/.test(L[i]) && (i === 0 || L[i - 1] === '') && !/^(ORDER|Extras|Size|Needed by|Colours|Style)/.test(L[i])) { start = i + 1; break; }
      if (start >= 0) for (var j = start; j < L.length; j++) if (/^(Files \(\d|Style samples they like)/.test(L[j])) { end = j; break; }
      order = { id: r.id, name: r.name, interest: r.interest, business: orderField(details, 'Business name') || r.business || '', contact: r.contact || '',
        words: start >= 0 ? L.slice(start, end).join('\n').trim() : '', colours: orderField(details, 'Colours'), photos: orderFiles(r) };
    }
    window.SirEditor.open(Object.assign({ api: function (body) { return api('POST', body); }, order: order, orders: editorOrders(),
      onClose: function () { if (state.tab === 'designs') render(); } }, extra || {}));
  }
  // ---------- 🖼 Inspiration library (owner only, private) ----------
  // Designs you admire, kept privately as references. The AI writes style notes (never a copy); a Look is made from the
  // notes, tested on a sample brief and approved by you. Pictures never reach customers, designs or exports.
  function shrinkForUpload(file, max) {
    return new Promise(function (ok, no) {
      if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return no(new Error(file.name + ': only JPG, PNG or WebP pictures'));
      if (file.size > 20 * 1024 * 1024) return no(new Error(file.name + ' is too big'));
      var url = URL.createObjectURL(file), im = new Image();
      im.onload = function () { var k = Math.min(1, (max || 2000) / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(url); ok(c.toDataURL('image/jpeg', 0.9)); };
      im.onerror = function () { URL.revokeObjectURL(url); no(new Error(file.name + ' couldn’t be read')); };
      im.src = url;
    });
  }
  function inspirationCard() {
    var card = el('div', { class: 'admin-card admin-settings insp' }, [el('h2', { text: '🖼 Inspiration library (private)' }),
      el('p', { class: 'admin-hint', text: 'Designs you admire, for your own reference only. Pictures are stored privately: never shown to customers, never used inside a design or an export. Nothing is fetched from the internet: a link is kept only as your note. The AI writes style notes (layout, colours, fonts, mood); a new look is made from those notes, never from the picture.' })]);
    var st = { tab: state.inspTab || 'library', data: null, open: null };
    var status = el('p', { class: 'admin-meta', role: 'status', 'aria-live': 'polite' });
    var out = el('div');
    function call(body) { return api('POST', Object.assign({ status: st.tab }, body)).then(function (j) { st.data = j; draw(); return j; }); }
    // Add
    var files = el('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', multiple: true, hidden: true });
    var link = el('input', { type: 'url', placeholder: 'https://… (kept only as your note; never opened by us)', 'aria-label': 'Link' });
    var title = el('input', { maxlength: '120', placeholder: 'Title, e.g. Gold Christmas cake promo' }), cat = el('select', { 'aria-label': 'Category' }), tags = el('input', { maxlength: '200', placeholder: 'Tags, e.g. luxury, bakery, gold' });
    var notes = el('textarea', { rows: 2, maxlength: '2000', placeholder: 'Your notes: what you like about it' });
    var lic = el('select', { 'aria-label': 'Licence' }), terms = el('textarea', { rows: 2, maxlength: '1000', placeholder: 'Licence terms (for purchased or free templates)' });
    // Uploads one by one with a clear count, then shows where they went (Inbox when there's no title/category yet).
    var uploading = false;
    function addMany(dataUrls) {
      var n = 0, dup = 0, bad = []; uploading = true; card.classList.add('insp-busy');
      (function next(i) {
        if (i >= dataUrls.length) {
          uploading = false; card.classList.remove('insp-busy');
          var toInbox = !(title.value && cat.value);
          var msg = (n ? '✅ ' + n + ' picture' + (n > 1 ? 's' : '') + ' added' + (toInbox ? ' to the Inbox' : ' to the Library') : 'Nothing new added') + (dup ? ' · ' + dup + ' already there (not added again)' : '') + (bad.length ? ' · ' + bad.length + ' failed: ' + bad[0] : '') + '.';
          title.value = ''; tags.value = ''; notes.value = ''; link.value = '';
          if (n) { st.tab = toInbox ? 'inbox' : 'library'; state.inspTab = st.tab; }
          return call({ action: 'insp_list' }).then(function () { status.textContent = msg; flash(msg); status.scrollIntoView({ block: 'center', behavior: 'smooth' }); });
        }
        status.textContent = '⏳ Uploading ' + (i + 1) + ' of ' + dataUrls.length + '… please wait';
        api('POST', { action: 'insp_add', image: dataUrls[i], link: link.value, title: title.value, category: cat.value, tags: tags.value, my_notes: notes.value, licence: lic.value, licence_terms: terms.value, source: 'upload' })
          .then(function (j) { if (j.item && j.item.duplicate) dup++; else n++; }).catch(function (e) { bad.push(e.message); }).then(function () { next(i + 1); });
      })(0);
    }
    function fromFiles(list) { if (uploading) { flash('Still uploading the last pictures, please wait'); return; } if (list && list.length) status.textContent = '⏳ Getting ' + list.length + ' picture' + (list.length > 1 ? 's' : '') + ' ready…'; Promise.all([].slice.call(list).slice(0, 20).map(function (f) { return shrinkForUpload(f, 2000).catch(function (e) { status.textContent = e.message; return null; }); })).then(function (urls) { urls = urls.filter(Boolean); if (urls.length) addMany(urls); }); }
    files.onchange = function () { fromFiles(files.files); files.value = ''; };
    var drop = el('div', { class: 'insp-drop', text: 'Drop pictures here (computer)' });
    drop.addEventListener('dragover', function (e) { e.preventDefault(); drop.classList.add('is-over'); });
    drop.addEventListener('dragleave', function () { drop.classList.remove('is-over'); });
    drop.addEventListener('drop', function (e) { e.preventDefault(); drop.classList.remove('is-over'); fromFiles(e.dataTransfer.files); });
    var paste = function () {
      if (!navigator.clipboard || !navigator.clipboard.read) { status.textContent = 'Your browser can’t paste pictures here: use "Add from photos".'; return; }
      navigator.clipboard.read().then(function (items) {
        var blobs = []; return Promise.all(items.map(function (it) { var t = it.types.filter(function (x) { return /^image\//.test(x); })[0]; return t ? it.getType(t).then(function (b) { blobs.push(new File([b], 'pasted.' + t.split('/')[1], { type: t })); }) : null; })).then(function () { if (blobs.length) fromFiles(blobs); else status.textContent = 'No picture on the clipboard.'; });
      }).catch(function () { status.textContent = 'Paste was blocked: allow clipboard access, or use "Add from photos".'; });
    };
    card.appendChild(el('p', { class: 'admin-hint insp-share', text: '📤 From your phone: install Admin (browser menu → Add to Home screen / Install app), then in your gallery, WhatsApp or browser tap Share → SIRRADDO. It lands in the Inbox (log in first if asked). iPhone: save the picture, then use "Add from photos" or "Paste image".' }));
    card.appendChild(el('details', { class: 'insp-add' }, [el('summary', { text: '＋ Add a reference' }),
      el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: '📷 Add from photos', onclick: function () { files.click(); } }), el('button', { class: 'admin-btn', type: 'button', text: '📋 Paste image', onclick: paste }), files]),
      drop, field('Title', title), field('Category', cat), field('Tags', tags), field('Your notes', notes), field('Link (optional)', link), field('Licence', lic, 'Default: style reference only. Purchased or downloaded templates are never imported or shared: only style notes.'), field('Licence terms', terms),
      el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn', type: 'button', text: 'Save the link only', onclick: function () { if (!link.value) { status.textContent = 'Type a link first.'; return; } api('POST', { action: 'insp_add', link: link.value, title: title.value, category: cat.value, tags: tags.value, my_notes: notes.value, licence: lic.value, licence_terms: terms.value }).then(function () { status.textContent = 'Saved as a note. Upload a screenshot so the AI can study it.'; link.value = ''; call({ action: 'insp_list' }); }).catch(fail); } })])]));
    card.appendChild(status);
    card.appendChild(el('div', { class: 'admin-tabs admin-subtabs' }, [['library', 'Library'], ['inbox', 'Inbox']].map(function (t) { return el('button', { type: 'button', 'aria-pressed': String(st.tab === t[0]), text: t[1], onclick: function () { state.inspTab = t[0]; st.tab = t[0]; render(); } }); })));
    card.appendChild(out);
    var thumbs = {};
    function thumb(id, img) { if (thumbs[id]) { img.src = thumbs[id]; return; } api('POST', { action: 'insp_image', id: id }).then(function (j) { if (j.image) { thumbs[id] = j.image; img.src = j.image; } }).catch(function () {}); }
    function draw() {
      var j = st.data; out.textContent = '';
      if (!cat.options.length) { cat.appendChild(el('option', { value: '', text: 'Category…' })); j.categories.forEach(function (c) { cat.appendChild(el('option', { value: c, text: c })); }); Object.keys(j.licences).forEach(function (k) { lic.appendChild(el('option', { value: k, text: j.licences[k] })); }); }
      if (j.dupes) out.appendChild(el('div', { class: 'insp-dupes' }, [el('p', { class: 'admin-hint', text: '🧹 ' + j.dupes + ' duplicate picture' + (j.dupes > 1 ? 's' : '') + ' (the same picture added more than once). The first one of each is kept with its notes.' }),
        el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: '🧹 Remove ' + j.dupes + ' duplicate' + (j.dupes > 1 ? 's' : ''), onclick: function (e) {
          if (!window.confirm('Remove ' + j.dupes + ' duplicate picture(s)? The first of each stays.')) return;
          e.currentTarget.disabled = true; call({ action: 'insp_dedupe' }).then(function (r) { flash('🧹 Removed ' + (r.removed || 0) + ' duplicate(s)'); }).catch(function (er) { setError(er.message); });
        } })]));
      out.appendChild(el('p', { class: 'admin-meta', text: 'Style analysis today: ' + j.usage.used + ' of ' + j.usage.limit + ' · similarity threshold ' + Math.round(j.settings.threshold * 100) + '%' }));
      // Inbox clean-up: items waiting longer than the setting are listed here; you approve the delete.
      var oldOnes = st.tab === 'inbox' ? j.items.filter(function (x) { return x.created_at && (Date.now() - new Date(x.created_at).getTime()) > (j.settings.inboxDays || 30) * 86400000; }) : [];
      if (oldOnes.length) out.appendChild(el('div', { class: 'insp-stale' }, [el('span', { text: '🧹 ' + oldOnes.length + ' item(s) have waited in the Inbox over ' + (j.settings.inboxDays || 30) + ' days: ' + oldOnes.map(function (x) { return x.title || ('#' + x.id); }).slice(0, 5).join(', ') + (oldOnes.length > 5 ? '…' : '') + '. Add details to keep them, or delete them.' }),
        el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: 'Delete these ' + oldOnes.length, onclick: function () {
          if (!confirm('Delete ' + oldOnes.length + ' old Inbox item(s) and their pictures? This can’t be undone.')) return;
          oldOnes.reduce(function (p, x) { return p.then(function () { return api('POST', { action: 'insp_delete', id: x.id }); }); }, Promise.resolve()).then(function () { status.textContent = 'Deleted.'; return call({ action: 'insp_list' }); }).catch(fail);
        } })]));
      if (!j.items.length) { out.appendChild(el('p', { class: 'admin-empty', text: st.tab === 'inbox' ? 'Nothing waiting. Items added without a title and category land here.' : 'No references yet. Add a screenshot of a design you like.' })); return; }
      var grid = el('div', { class: 'insp-grid' }); out.appendChild(grid);
      j.items.forEach(function (x) {
        var img = el('img', { alt: '', loading: 'lazy' });
        if (x.has_image) thumb(x.id, img);
        var chip = x.status === 'inbox' ? 'Needs details' : x.look_key ? 'Look made' : x.notes ? 'Notes ready' : x.has_image ? 'Not analysed' : 'Link only';
        grid.appendChild(el('button', { class: 'insp-tile' + (st.open === x.id ? ' is-open' : ''), type: 'button', onclick: function () { st.open = st.open === x.id ? null : x.id; draw(); } }, [x.has_image ? img : el('span', { class: 'insp-noimg', text: '🔗' }), el('b', { text: x.title || 'Untitled' }), el('small', { text: chip })]));
        if (st.open === x.id) grid.appendChild(detail(x, j));
      });
    }
    function detail(x, j) {
      var box = el('div', { class: 'insp-detail' });
      var t = el('input', { value: x.title, maxlength: '120' }), c = el('select', null, [el('option', { value: '', text: 'Category…' })].concat(j.categories.map(function (k) { return el('option', { value: k, text: k, selected: x.category === k }); })));
      var tg = el('input', { value: x.tags, maxlength: '200' }), mn = el('textarea', { rows: 2 }); mn.value = x.my_notes || '';
      var li = el('select', null, Object.keys(j.licences).map(function (k) { return el('option', { value: k, text: j.licences[k], selected: x.licence === k }); })), lt = el('textarea', { rows: 2 }); lt.value = x.licence_terms || '';
      box.appendChild(el('div', { class: 'admin-grid' }, [field('Title', t), field('Category', c)])); box.appendChild(field('Tags', tg)); box.appendChild(field('Your notes', mn));
      box.appendChild(el('div', { class: 'admin-grid' }, [field('Licence', li), field('Licence terms', lt)]));
      if (x.link) box.appendChild(el('p', { class: 'admin-meta', text: 'Link (your note, never opened by us): ' + x.link }));
      if (!x.has_image) box.appendChild(el('p', { class: 'admin-hint', text: '📷 Upload a screenshot so the AI can study it (links are never fetched).' }));
      var nb = notesEditor(x.notes || null, j);
      var acts = el('div', { class: 'admin-actions' }, [
        el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'Save', onclick: function () { call({ action: 'insp_update', id: x.id, title: t.value, category: c.value, tags: tg.value, my_notes: mn.value, licence: li.value, licence_terms: lt.value, notes: nb.get() }).then(function () { flash('Saved'); }).catch(fail); } }),
        x.has_image ? el('button', { class: 'admin-btn', type: 'button', text: x.notes ? '✨ Analyse again' : '✨ Analyse', onclick: function (e) { var b = e.currentTarget; b.disabled = true; status.textContent = '✨ Studying the style…'; call({ action: 'insp_analyse', id: x.id }).then(function (r) { status.textContent = r.cached ? 'Notes copied from the same picture (no AI used).' : 'Style notes written. Check and edit them.'; }).catch(function (er) { status.textContent = er.message; b.disabled = false; }); } }) : null,
        x.notes ? el('button', { class: 'admin-btn', type: 'button', text: x.look_key ? '🎨 Update the look' : '🎨 Make a look (Draft)', onclick: function () {
          var go = function (confirm) { return call({ action: 'insp_make_look', id: x.id, confirm: confirm }).then(function () { flash('Look saved as Draft: test it below, then approve it in Settings → Design engine'); }); };
          go(false).catch(function (er) { if (/purchased template/i.test(er.message) && window.confirm(er.message)) go(true).catch(fail); else fail(er); });
        } }) : null,
        el('button', { class: 'admin-btn admin-btn--danger', type: 'button', text: 'Delete', onclick: function () { if (window.confirm('Delete this reference and its picture?')) call({ action: 'insp_delete', id: x.id }).then(function () { st.open = null; flash('Deleted'); }).catch(fail); } })
      ]);
      box.appendChild(el('h4', { text: 'Style notes (words and numbers, never a copy)' })); box.appendChild(nb.el); box.appendChild(acts);
      if (x.look_key) box.appendChild(lookTester(x.look_key));
      return box;
    }
    function notesEditor(n, j) {
      n = n || { layout: '', hierarchy: '', palette: [], mood: [], fonts: { headline: 'Montserrat', body: 'Inter', style: '', upper: false }, spacing: 'balanced', margin: 7, headline: 1, price: 1, dark: 0.5, shapes: [], pattern: 'none', photo: [], text_amount: 'medium', works: '' };
      var w = el('div', { class: 'insp-notes' });
      var f = {}, T = function (k, label, rows) { f[k] = el(rows ? 'textarea' : 'input', { rows: rows || null }); f[k].value = n[k] || ''; w.appendChild(field(label, f[k])); };
      T('layout', 'Layout', 2); T('hierarchy', 'Hierarchy'); T('works', 'What makes it work', 2);
      var pal = (n.palette || []).slice(); while (pal.length < 4) pal.push({ hex: '', role: '' });
      var pals = pal.map(function (p) { return el('input', { type: 'color', value: /^#[0-9A-F]{6}$/i.test(p.hex) ? p.hex : '#FFFFFF', 'data-set': p.hex ? '1' : '' }); });
      pals.forEach(function (x) { x.oninput = function () { x.setAttribute('data-set', '1'); }; });
      w.appendChild(field('Palette (approximate colours)', el('div', { class: 'eng-palrow' }, pals)));
      var mood = el('input', { value: (n.mood || []).join(', ') }); w.appendChild(field('Mood words', mood));
      var FONTS = (window.SirStudio && window.SirStudio.FONTS) || ['Inter', 'Poppins', 'Montserrat', 'Playfair Display', 'DM Serif Display', 'Bebas Neue', 'Oswald', 'Lora', 'Great Vibes', 'Fredoka', 'Cinzel', 'Cormorant Garamond'];
      var fs = function (v) { return el('select', null, FONTS.map(function (x) { return el('option', { value: x, text: x, selected: x === v }); })); };
      var fh = fs(n.fonts && n.fonts.headline), fb = fs(n.fonts && n.fonts.body), up = el('input', { type: 'checkbox', checked: !!(n.fonts && n.fonts.upper) });
      w.appendChild(el('div', { class: 'admin-grid' }, [field('Headline font (ours)', fh), field('Text font (ours)', fb)])); w.appendChild(el('label', { class: 'admin-check' }, [up, ' Headline in capitals']));
      var sp = el('select', null, ['generous', 'balanced', 'tight'].map(function (x) { return el('option', { value: x, text: x, selected: n.spacing === x }); }));
      var mg = el('input', { type: 'number', step: '0.5', value: String(n.margin) }), hs = el('input', { type: 'number', step: '0.05', value: String(n.headline) }), ps = el('input', { type: 'number', step: '0.05', value: String(n.price) }), dk = el('input', { type: 'number', step: '0.05', value: String(n.dark) });
      var pt = el('select', null, ['none', 'dots', 'stripes', 'confetti', 'sparkle', 'ankara', 'leaves', 'rays'].map(function (x) { return el('option', { value: x, text: x, selected: n.pattern === x }); }));
      w.appendChild(el('div', { class: 'admin-grid' }, [field('Spacing', sp), field('Margin %', mg), field('Headline ×', hs), field('Price ×', ps), field('Dark (0–1)', dk), field('Pattern', pt)]));
      return { el: w, get: function () {
        return { layout: f.layout.value, hierarchy: f.hierarchy.value, works: f.works.value, palette: pals.filter(function (x) { return x.getAttribute('data-set'); }).map(function (x) { return { hex: x.value, role: '' }; }), mood: mood.value.split(','),
          fonts: { headline: fh.value, body: fb.value, upper: up.checked, style: (n.fonts && n.fonts.style) || '' }, spacing: sp.value, margin: Number(mg.value), headline: Number(hs.value), price: Number(ps.value), dark: Number(dk.value),
          shapes: n.shapes || [], pattern: pt.value, photo: n.photo || [], text_amount: n.text_amount || 'medium' };
      } };
    }
    // Test a look on a sample brief: designs made with only this look, checked for similarity with your references.
    function lookTester(key) {
      var box = el('div', { class: 'insp-test' }, [el('h4', { text: '🧪 Test the look on a sample brief' })]);
      var words = el('textarea', { rows: 4 }); words.value = 'Christmas Cake Promo\nFresh cakes and small chops\n20% OFF all cakes\nCall 0800 000 0000';
      var biz = el('input', { value: 'Sample Bakery' }), size = el('select', null, [['post', 'Social post'], ['story', 'WhatsApp status'], ['a4', 'A4 flyer'], ['square', 'Square post']].map(function (x) { return el('option', { value: x[0], text: x[1] }); }));
      var res = el('div', { class: 'ed-tpls' }), note = el('p', { class: 'admin-meta' });
      box.appendChild(field('Business', biz)); box.appendChild(field('Words', words)); box.appendChild(field('Size', size));
      box.appendChild(el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn', type: 'button', text: 'Make 4 test designs', onclick: function (e) {
        var b = e.currentTarget; b.disabled = true; res.textContent = ''; note.textContent = 'Making…';
        api('POST', { action: 'engine_pool', category: size.value === 'story' ? 'status' : size.value === 'a4' ? 'flyer' : 'post', size: size.value, count: 4, look_test: key, brief: { business: biz.value, words: words.value } }).then(function (j) {
          note.textContent = 'Built ' + j.built + ', passed ' + j.passedCount + '. Open the editor to see them full size. Approve the look in Settings → Design engine when you\'re happy.';
          j.candidates.forEach(function (d) { res.appendChild(el('div', { class: 'ed-tpl' }, [el('b', { text: d.structureName }), el('small', { text: (d.checks.passed ? '✅ checks passed' : '❌') })])); });
        }).catch(function (er) { note.textContent = er.message; }).then(function () { b.disabled = false; });
      } })]));
      box.appendChild(note); box.appendChild(res);
      return box;
    }
    call({ action: 'insp_list' }).catch(function (e) { out.textContent = e.message; });
    return card;
  }
  function renderDesigns(view) {
    if (isOwner()) view.appendChild(inspirationCard());
    view.appendChild(el('div', { class: 'admin-card' }, [
      el('h2', { text: '🖌️ Design editor' }),
      el('p', { class: 'admin-hint', text: 'Build any design by hand: flyers (A4, A5), social posts, stories and WhatsApp status, business cards and logos. Start blank or from one of our ready-made designs, add the customer\'s photos and logo, change every word, colour and font, then download a print-quality PNG or PDF. To use an order\'s photos and words, open the editor from the order (🖌️ Design editor on its card).' }),
      el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: '＋ New design', onclick: function () { openEditor(null); } })])
    ]));
    var list = el('div', { class: 'ed-saved' }, [el('p', { class: 'admin-hint', text: 'Loading saved designs…' })]);
    view.appendChild(el('div', { class: 'admin-card' }, [el('h2', { text: 'Saved designs' }), list]));
    api('POST', { action: 'editor_list' }).then(function (j) {
      list.textContent = '';
      var ds = j.designs || [];
      if (!ds.length) { list.appendChild(el('p', { class: 'admin-hint', text: 'No saved designs yet.' })); return; }
      ds.forEach(function (d) {
        var r = d.request_id ? state.requests.filter(function (x) { return x.id === d.request_id; })[0] : null;
        list.appendChild(el('div', { class: 'ed-card' }, [
          el('button', { class: 'ed-card-pic', type: 'button', 'aria-label': 'Open ' + d.title, onclick: function () { openEditor(r, { designId: d.id }); } }, [d.thumb ? el('img', { src: d.thumb, alt: '' }) : el('span', { text: '🖌️' })]),
          el('b', { text: d.title }), el('small', { text: (r ? r.name + ' · ' : '') + when(d.updated_at) + (d.source === 'ai' ? ' · AI draft' : '') + (d.by ? ' · ' + d.by : '') }),
          el('div', { class: 'admin-actions' }, [
            el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: 'Open', onclick: function () { openEditor(r, { designId: d.id }); } }),
            el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: 'Duplicate', onclick: function () { api('POST', { action: 'editor_duplicate', design_id: d.id }).then(function () { flash('Copied'); render(); }).catch(fail); } }),
            el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: 'Delete', onclick: function () { if (confirm('Delete "' + d.title + '"?')) api('POST', { action: 'editor_delete', design_id: d.id }).then(function () { flash('Deleted'); render(); }).catch(fail); } })
          ])
        ]));
      });
    }).catch(function (e) { list.textContent = e.message; });
  }
  function ideasApi(brief) { return api('POST', { action: 'headline_ideas', brief: brief }); }
  function logoApi(brief) { return api('POST', { action: 'logo_ideas', brief: brief }); }
  function captionApi(images, items) { return api('POST', { action: 'photo_labels', images: images, items: items }); }

  // Mockup maker: drop a design in, get it on a phone, a wall poster and a printed card, ready to send as options.
  function mockupMaker() {
    var card = el('div', { class: 'admin-card' }, [
      el('h2', { text: '🖼️ Mockup maker' }),
      el('p', { class: 'admin-hint', text: 'Pick a finished design (PNG or JPG). You get it shown on a phone, as a poster on a wall and as a printed card. Download them and send with each option: designs look far more professional this way.' })
    ]);
    var input = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp' });
    var label = el('input', { type: 'text', placeholder: 'Label, e.g. Option 1', maxlength: '30' });
    var out = el('div', { class: 'mk-out' });
    card.appendChild(el('div', { class: 'admin-golive' }, [field('Design', input), field('Label (optional)', label)]));
    card.appendChild(out);
    function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
    function fit(img, w, h) { var s = Math.max(w / img.width, h / img.height); return { w: img.width * s, h: img.height * s }; }
    function contain(img, w, h) { var s = Math.min(w / img.width, h / img.height); return { w: img.width * s, h: img.height * s }; }
    function tag(c, W, H) {
      if (label.value.trim()) {
        c.font = '700 44px Inter, Arial, sans-serif'; var tw = c.measureText(label.value.trim()).width;
        c.fillStyle = '#13254F'; rr(c, 40, 40, tw + 60, 76, 38); c.fill();
        c.fillStyle = '#FFFFFF'; c.fillText(label.value.trim(), 70, 92);
      }
      c.font = '600 22px Inter, Arial, sans-serif'; c.fillStyle = 'rgba(0,0,0,.35)'; c.textAlign = 'right'; c.fillText('Preview · SIRRADDO', W - 36, H - 30); c.textAlign = 'left';
    }
    function phone(img) {
      var W = 1080, H = 1350, cv = document.createElement('canvas'); cv.width = W; cv.height = H; var c = cv.getContext('2d');
      var g = c.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#E9EEF7'); g.addColorStop(1, '#C9D4E8'); c.fillStyle = g; c.fillRect(0, 0, W, H);
      var pw = 560, ph = 1140, px = (W - pw) / 2, py = 110;
      c.save(); c.shadowColor = 'rgba(19,37,79,.35)'; c.shadowBlur = 60; c.shadowOffsetY = 30; c.fillStyle = '#111827'; rr(c, px, py, pw, ph, 78); c.fill(); c.restore();
      var sx = px + 22, sy = py + 22, sw = pw - 44, sh = ph - 44;
      c.save(); rr(c, sx, sy, sw, sh, 58); c.clip(); c.fillStyle = '#000'; c.fillRect(sx, sy, sw, sh);
      var d = contain(img, sw, sh - 120); c.drawImage(img, sx + (sw - d.w) / 2, sy + 70 + (sh - 120 - d.h) / 2, d.w, d.h);
      c.fillStyle = 'rgba(255,255,255,.9)'; c.font = '600 22px Inter, Arial, sans-serif'; c.fillText('12:21', sx + 40, sy + 44);
      c.restore();
      c.fillStyle = '#111827'; rr(c, px + pw / 2 - 70, py + 34, 140, 34, 17); c.fill();
      tag(c, W, H); return cv;
    }
    function wall(img) {
      var W = 1080, H = 1350, cv = document.createElement('canvas'); cv.width = W; cv.height = H; var c = cv.getContext('2d');
      var g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#F3EEE6'); g.addColorStop(1, '#E4DCCF'); c.fillStyle = g; c.fillRect(0, 0, W, H);
      c.fillStyle = '#B98F64'; c.fillRect(0, 1140, W, 210); c.fillStyle = 'rgba(0,0,0,.08)'; c.fillRect(0, 1140, W, 14);
      var d = contain(img, 700, 900), fx = (W - d.w) / 2, fy = 130;
      c.save(); c.shadowColor = 'rgba(0,0,0,.35)'; c.shadowBlur = 40; c.shadowOffsetY = 24; c.fillStyle = '#1F2937'; c.fillRect(fx - 26, fy - 26, d.w + 52, d.h + 52); c.restore();
      c.fillStyle = '#FFFFFF'; c.fillRect(fx - 12, fy - 12, d.w + 24, d.h + 24);
      c.drawImage(img, fx, fy, d.w, d.h);
      // plant
      c.fillStyle = '#8B5E3C'; rr(c, 860, 1010, 120, 140, 14); c.fill();
      c.fillStyle = '#4D7C4A'; [[920, 930, 70], [870, 960, 55], [970, 965, 55], [920, 870, 50]].forEach(function (p) { c.beginPath(); c.ellipse(p[0], p[1], p[2] * .55, p[2], 0, 0, Math.PI * 2); c.fill(); });
      tag(c, W, H); return cv;
    }
    function held(img) {
      var W = 1080, H = 1350, cv = document.createElement('canvas'); cv.width = W; cv.height = H; var c = cv.getContext('2d');
      c.fillStyle = '#2B2F36'; c.fillRect(0, 0, W, H);
      var g = c.createRadialGradient(W / 2, H / 2, 100, W / 2, H / 2, 800); g.addColorStop(0, 'rgba(255,255,255,.12)'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(0, 0, W, H);
      var d = contain(img, 760, 1000);
      [[-7, -40, 30], [5, 30, -10]].forEach(function (t, i) {
        c.save(); c.translate(W / 2 + t[1], H / 2 + t[2]); c.rotate(t[0] * Math.PI / 180);
        c.shadowColor = 'rgba(0,0,0,.5)'; c.shadowBlur = 50; c.shadowOffsetY = 26; c.fillStyle = '#fff'; c.fillRect(-d.w / 2, -d.h / 2, d.w, d.h); c.shadowColor = 'transparent';
        if (i === 1) c.drawImage(img, -d.w / 2, -d.h / 2, d.w, d.h); else { c.globalAlpha = .9; c.drawImage(img, -d.w / 2, -d.h / 2, d.w, d.h); c.globalAlpha = 1; c.fillStyle = 'rgba(0,0,0,.25)'; c.fillRect(-d.w / 2, -d.h / 2, d.w, d.h); }
        c.restore();
      });
      tag(c, W, H); return cv;
    }
    function make() {
      var f = input.files && input.files[0]; if (!f) return;
      var url = URL.createObjectURL(f), img = new Image();
      img.onload = function () {
        out.innerHTML = '';
        [['Phone', phone], ['Wall poster', wall], ['Printed', held]].forEach(function (m) {
          var cv = m[1](img); var data = cv.toDataURL('image/jpeg', .9);
          var name = (label.value.trim() || 'design').replace(/\W+/g, '-').toLowerCase() + '-' + m[0].toLowerCase().replace(/\W+/g, '-') + '.jpg';
          out.appendChild(el('figure', { class: 'mk-fig' }, [el('img', { src: data, alt: m[0] + ' mockup' }), el('a', { class: 'admin-btn', href: data, download: name, text: 'Download ' + m[0].toLowerCase() })]));
        });
        URL.revokeObjectURL(url);
      };
      img.src = url;
    }
    input.addEventListener('change', make); label.addEventListener('change', make);
    MK = { phone: phone, wall: wall, held: held, label: label };
    return card;
  }
  var MK = null;
  // Studio → mockups of the chosen option (phone, wall poster, printed), labelled.
  function mockupApi(cv, text) { if (!MK) mockupMaker(); MK.label.value = text || ''; return [['Phone', MK.phone(cv)], ['Wall poster', MK.wall(cv)], ['Printed', MK.held(cv)]]; }
  function galleryApi(item) { return api('POST', Object.assign({ action: 'sc_gallery_add' }, item)); }
  // Reviews customers sent from their tracking page (approve to show on the website) and the before → after portfolio.
  function showcaseCard() {
    var card = el('div', { class: 'admin-card' }, [el('h2', { text: '⭐ Reviews & portfolio' }),
      el('p', { class: 'admin-hint', text: 'Customers can rate a delivered order on their tracking page. Approve the good ones to show them on sirraddo.com.ng/design. The portfolio shows the photo the customer sent next to the finished design: only add work the customer is happy for you to show.' })]);
    var box = el('div'); card.appendChild(box);
    function load() {
      api('POST', { action: 'sc_reviews' }).then(function (j) {
        box.innerHTML = '';
        box.appendChild(el('h3', { text: 'Reviews (' + j.reviews.length + ')' }));
        if (!j.reviews.length) box.appendChild(el('p', { class: 'admin-meta', text: 'No reviews yet. They arrive when an order is marked Delivered and the customer rates it.' }));
        j.reviews.forEach(function (r) {
          box.appendChild(el('div', { class: 'admin-golive' }, [
            r.photo ? el('img', { src: r.photo, alt: '', style: 'width:64px;height:64px;object-fit:cover;border-radius:8px' }) : null,
            el('div', null, [el('b', { text: '★★★★★'.slice(0, r.stars) + ' ' + r.name + (r.business ? ', ' + r.business : '') }), el('p', { class: 'admin-meta', text: r.service + ' · ' + r.ref + ' · ' + (r.ok ? 'showing on the website' : 'waiting for approval') }), r.text ? el('p', { text: r.text }) : null, r.tags_line ? el('p', { class: 'admin-meta', text: r.tags_line }) : null]),
            el('div', { class: 'admin-actions' }, [
              el('button', { class: 'admin-btn' + (r.ok ? '' : ' admin-btn--primary'), type: 'button', text: r.ok ? 'Hide' : 'Approve', onclick: function () { api('POST', { action: 'sc_review_set', id: r.id, do: r.ok ? 'hide' : 'approve' }).then(load).catch(fail); } }),
              el('button', { class: 'admin-btn', type: 'button', text: 'Remove', onclick: function () { if (confirm('Remove this review?')) api('POST', { action: 'sc_review_set', id: r.id, do: 'remove' }).then(load).catch(fail); } }),
            ]),
          ]));
        });
        var gr = el('input', { type: 'url', placeholder: 'https://g.page/r/…/review', value: (state.settings && state.settings.google_review) || '' });
        var gm = el('input', { type: 'url', placeholder: 'https://maps.app.goo.gl/…', value: (state.settings && state.settings.google_maps) || '' });
        box.appendChild(el('div', { class: 'admin-golive' }, [field('Google review link', gr, 'Google Business Profile → “Ask for reviews” → copy link. Shown after customers rate you, and on the design page.'), field('Google Maps link', gm),
          el('button', { class: 'admin-btn', type: 'button', text: 'Save Google links', onclick: function () { api('POST', { action: 'settings', settings: { google_review: gr.value.trim(), google_maps: gm.value.trim() } }).then(function (k) { state.settings = k.settings; flash('Saved'); }).catch(fail); } })]));
        box.appendChild(el('h3', { text: 'Portfolio (' + j.gallery.length + ')' }));
        box.appendChild(el('p', { class: 'admin-meta', text: 'Tip: in the design studio, “Add to portfolio” saves the chosen option with the customer’s photo in one tap.' }));
        var grid = el('div', { class: 'mk-out' });
        j.gallery.forEach(function (g) {
          grid.appendChild(el('figure', { class: 'mk-fig' }, [el('img', { src: g.after, alt: '' }), el('figcaption', { text: (g.title || '') + ' · ' + g.cat + (g.before ? ' · with before photo' : '') }),
            el('button', { class: 'admin-btn', type: 'button', text: 'Remove', onclick: function () { if (confirm('Remove from the portfolio?')) api('POST', { action: 'sc_gallery_remove', id: g.id }).then(load).catch(fail); } })]));
        });
        box.appendChild(grid);
        var cat = el('select', null, j.cats.map(function (c) { return el('option', { value: c, text: c }); }));
        var title = el('input', { maxlength: '60', placeholder: 'e.g. Kassy Treats menu' });
        var before = el('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp' }), after = el('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp' });
        var msg = el('p', { class: 'admin-meta' });
        function read(input) { return new Promise(function (ok) { var f = input.files && input.files[0]; if (!f) return ok(''); var im = new Image(); im.onload = function () { var k = Math.min(1, 1400 / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = im.width * k; c.height = im.height * k; c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); ok(c.toDataURL('image/jpeg', .88)); }; im.src = URL.createObjectURL(f); }); }
        box.appendChild(el('div', { class: 'admin-golive' }, [field('Category', cat), field('Title', title), field('Before (their photo, optional)', before), field('After (finished design)', after),
          el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'Add to portfolio', onclick: function () {
            msg.textContent = 'Saving…';
            Promise.all([read(before), read(after)]).then(function (x) { if (!x[1]) throw new Error('Choose the finished design.'); return galleryApi({ cat: cat.value, title: title.value, before: x[0], after: x[1] }); }).then(load).catch(function (e) { msg.textContent = e.message; });
          } }), msg]));
      }).catch(function (e) { box.textContent = e.message; });
    }
    load();
    return card;
  }
  // Festive reminders: one tap per past customer opens WhatsApp with a ready message (you send it yourself).
  function festiveCard() {
    var OCC = [['Christmas & New Year', 'Christmas and New Year'], ['Ramadan', 'Ramadan (Ramadan Kareem, iftar)'], ['Sallah', 'Sallah (Eid Mubarak)'], ['Easter', 'Easter'], ['Independence Day', 'Independence Day (1st October)'], ["Valentine's Day", "Valentine's Day"], ['Black Friday', 'Black Friday sales'], ['Back to school', 'back-to-school season']];
    var m = new Date().getMonth(), pick = m >= 9 ? 0 : m <= 1 ? 4 : m <= 3 ? 2 : m === 8 ? 3 : 1;
    var sel = el('select', null, OCC.map(function (o, i) { return el('option', { value: String(i), text: o[0] }); })); sel.value = String(pick);
    var list = el('div');
    var card = el('div', { class: 'admin-card' }, [el('h2', { text: '🎉 Festive reminders' }),
      el('p', { class: 'admin-hint', text: 'Past paying customers, one per number. Tap “Remind” to open WhatsApp with a ready message, then press send. Ticked ones are remembered on this phone so nobody gets it twice.' }),
      field('Occasion', sel), list]);
    function draw() {
      list.innerHTML = '';
      var occ = OCC[Number(sel.value)], key = 'sir-festive-' + occ[0] + '-' + new Date().getFullYear(), sent = {};
      try { sent = JSON.parse(localStorage.getItem(key) || '{}'); } catch (e) {}
      var seen = {}, people = (state.requests || []).filter(function (r) {
        var d = String(r.contact || '').replace(/\D/g, '').slice(-10);
        if (d.length < 10 || seen[d] || !(r.payments || []).length || !/^(design|service)$/.test(r.source || '')) return false;
        seen[d] = 1; return true;
      });
      if (!people.length) list.appendChild(el('p', { class: 'admin-meta', text: 'No paying design customers yet.' }));
      people.forEach(function (r) {
        var d = String(r.contact).replace(/\D/g, '').slice(-10), num = waNumber(r.contact);
        var text = 'Hello ' + String(r.name || '').split(' ')[0] + '! ' + occ[1] + ' is coming 🎉 Want your ' + occ[0] + ' flyer or posts ready early, in your brand colours? Order here: https://www.sirraddo.com.ng/design or just reply to this message. (Reply STOP if you don\'t want these reminders.)';
        list.appendChild(el('div', { class: 'admin-golive' }, [el('div', null, [el('b', { text: r.name + (r.business ? ' · ' + r.business : '') }), el('p', { class: 'admin-meta', text: r.interest + (sent[d] ? ' · reminded ✓' : '') })]),
          num ? el('a', { class: 'admin-btn' + (sent[d] ? '' : ' admin-btn--wa'), href: 'https://wa.me/' + num + '?text=' + encodeURIComponent(text), target: '_blank', rel: 'noopener', text: sent[d] ? 'Remind again' : 'Remind', onclick: function () { sent[d] = 1; try { localStorage.setItem(key, JSON.stringify(sent)); } catch (e) {} setTimeout(draw, 300); } }) : null]));
      });
    }
    sel.addEventListener('change', draw); draw();
    return card;
  }
  // A design/side-service order laid out like a work ticket: what they ordered, their details, their words
  // (line breaks kept, copy button), photos as thumbnails. "Show as text" keeps the original.
  function orderView(details) {
    var lines = String(details).split('\n'), i = 0, head = {}, info = [], words = [], wordsLabel = '', files = [], samples = [], sec = '';
    var HEAD = /^(ORDER|Extras|Size \/ where it's used|Needed by|Colours|Style \/ ideas|Look they picked in the preview|Referred by)$/;
    for (; i < lines.length; i++) {
      var L = lines[i], m = L.match(/^([^:•◦]{2,60}?):\s*(.*)$/);
      if (/^Files \(\d+\):/.test(L)) { sec = 'files'; continue; }
      if (/^Style samples/.test(L)) { sec = 'samples'; continue; }
      var f = L.match(/^[•◦]\s*(.+?):\s*(https?:\/\/\S+)\s*$/);
      if (f && (sec === 'files' || sec === 'samples')) { (sec === 'files' ? files : samples).push({ name: f[1], url: f[2] }); continue; }
      if (sec === 'words') { words.push(L); continue; }
      if (m && !m[2] && i > 0 && lines[i - 1] === '') { sec = 'words'; wordsLabel = m[1]; continue; }
      if (m && HEAD.test(m[1])) { head[m[1]] = m[2]; continue; }
      if (m && m[2]) { info.push([m[1], m[2]]); continue; }
    }
    while (words.length && !words[words.length - 1].trim()) words.pop();
    var ext = head.Extras || '', total = (ext.match(/Total (₦[\d,]+)/) || [])[1], order = head.ORDER || '';
    var box = el('div', { class: 'ov' });
    box.appendChild(el('div', { class: 'ov-top' }, [
      el('div', null, [el('span', { class: 'ov-k', text: 'Order' }), el('b', { class: 'ov-svc', text: order.replace(/\s*\(₦[\d,]+\)$/, '') })]),
      el('div', { class: 'ov-price' }, [el('span', { class: 'ov-k', text: 'Total' }), el('b', { text: total || (order.match(/₦[\d,]+/) || ['Quote'])[0] })]),
    ]));
    var chips = el('div', { class: 'ov-chips' });
    ext.replace(/\s*·\s*Total.*$/, '').split(/\s*·\s*|,\s*(?=[A-Z])/).forEach(function (x) { if (x.trim()) chips.appendChild(el('span', { class: 'ov-chip ov-chip--gold', text: '➕ ' + x.trim() })); });
    if (head['Size / where it\'s used']) chips.appendChild(el('span', { class: 'ov-chip', text: '📐 ' + head['Size / where it\'s used'].replace('Not sure: please advise', 'Not sure → post + status') }));
    if (head['Needed by']) chips.appendChild(el('span', { class: 'ov-chip', text: '📅 Needed by ' + head['Needed by'] }));
    if (head['Look they picked in the preview']) chips.appendChild(el('span', { class: 'ov-chip ov-chip--gold', text: '👍 Picked: ' + head['Look they picked in the preview'] }));
    if (head['Referred by']) chips.appendChild(el('span', { class: 'ov-chip', text: '🎁 Referred by ' + head['Referred by'] }));
    if (chips.children.length) box.appendChild(chips);
    var rows = info.slice();
    if (head.Colours) rows.push(['Colours', head.Colours]);
    if (head['Style / ideas']) rows.push(['Style / ideas', head['Style / ideas']]);
    if (rows.length) {
      box.appendChild(el('h5', { class: 'ov-h', text: 'Details for the design' }));
      box.appendChild(el('dl', { class: 'ov-dl' }, rows.reduce(function (a, r) { a.push(el('dt', { text: r[0] })); a.push(el('dd', { text: r[1] })); return a; }, [])));
    }
    if (words.length) {
      var txt = words.join('\n').trim();
      box.appendChild(el('div', { class: 'ov-hrow' }, [el('h5', { class: 'ov-h', text: wordsLabel || 'Their words' }),
        el('button', { class: 'admin-btn ov-copy', type: 'button', text: 'Copy', onclick: function (e) { var b = e.currentTarget; (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(function () { b.textContent = 'Copied ✓'; setTimeout(function () { b.textContent = 'Copy'; }, 1500); }).catch(function () {}); } })]));
      box.appendChild(el('div', { class: 'ov-words', text: txt }));
    }
    function gallery(list, title) {
      if (!list.length) return;
      box.appendChild(el('h5', { class: 'ov-h', text: title + ' (' + list.length + ')' }));
      box.appendChild(el('div', { class: 'ov-files' }, list.map(function (x) {
        var img = /\.(jpe?g|png|webp|gif)$/i.test(x.url);
        return el('a', { class: 'ov-file', href: x.url, target: '_blank', rel: 'noopener', title: x.name }, [img ? el('img', { src: x.url, alt: x.name, loading: 'lazy' }) : el('span', { class: 'ov-doc', text: (x.name.split('.').pop() || 'file').toUpperCase() }), el('small', { text: x.name })]);
      })));
    }
    gallery(files, 'Their photos & files');
    gallery(samples, 'Style samples they like (match the look, never copy)');
    var raw = el('details', { class: 'ov-raw' }, [el('summary', { text: 'Show as text' }), el('pre', { text: details })]);
    box.appendChild(raw);
    return box;
  }
  // Packages → Prices & add-ons: every quick-service price and the add-ons offered at checkout (all editable here).
  function catalogCard() {
    var card = el('div', { class: 'admin-card admin-settings' }, [el('h2', { text: '💰 Prices & add-ons' }),
      el('p', { class: 'admin-hint', text: 'The website, the order form, the chat and invoices use these. The server works out every total from this list (never from the browser). Add-ons show on the services you tick; a rush add-on changes the promised date (0 = same day if paid by 12 noon, 1 = next working day).' })]);
    var out = el('div'); card.appendChild(out);
    api('POST', { action: 'catalog_get' }).then(function (cat) { draw(cat); }).catch(fail);
    function draw(cat) {
      out.textContent = '';
      var quick = state.quick || [], prices = {};
      var pBox = el('details', { class: 'admin-fold' }, [el('summary', null, [el('span', { class: 'admin-fold-title', text: 'Service prices (' + quick.length + ')' })])]);
      quick.forEach(function (q) { prices[q.key] = el('input', { value: String(cat.prices[q.key] != null ? cat.prices[q.key] : q.price), inputmode: 'numeric', 'aria-label': 'Price of ' + q.interest, style: 'max-width:120px' });
        pBox.appendChild(el('label', { class: 'catalog-row' }, [el('span', { text: q.interest + (q.recurring ? ' (then ' + naira(q.recurring.amount) + ' ' + q.recurring.period + ')' : '') }), prices[q.key]])); });
      out.appendChild(pBox);
      var rows = cat.addons.map(function (a) { return Object.assign({}, a); });
      var aBox = el('div');
      function drawAddons() {
        aBox.textContent = '';
        rows.forEach(function (a, i) {
          var on = el('input', { type: 'checkbox' }); on.checked = a.on !== false; on.addEventListener('change', function () { a.on = on.checked; });
          var lab = el('input', { value: a.label, maxlength: '80' }); lab.addEventListener('input', function () { a.label = lab.value; });
          var note = el('input', { value: a.note || '', maxlength: '160', placeholder: 'Short note for customers' }); note.addEventListener('input', function () { a.note = note.value; });
          var price = el('input', { value: String(a.price), inputmode: 'numeric', style: 'max-width:110px' }); price.addEventListener('input', function () { a.price = price.value; });
          var rush = el('input', { value: a.rush_days == null ? '' : String(a.rush_days), inputmode: 'numeric', placeholder: 'not rush', style: 'max-width:90px' }); rush.addEventListener('input', function () { a.rush_days = rush.value; });
          var rev = el('input', { value: a.extra_revisions ? String(a.extra_revisions) : '', inputmode: 'numeric', placeholder: '0', style: 'max-width:70px' }); rev.addEventListener('input', function () { a.extra_revisions = rev.value; });
          var svcs = el('div', { class: 'catalog-svcs' }, quick.map(function (q) { var c = el('input', { type: 'checkbox' }); c.checked = (a.services || []).indexOf(q.key) !== -1;
            c.addEventListener('change', function () { a.services = (a.services || []).filter(function (k) { return k !== q.key; }); if (c.checked) a.services.push(q.key); }); return el('label', { class: 'admin-check' }, [c, ' ' + q.interest]); }));
          aBox.appendChild(el('details', { class: 'admin-fold' }, [el('summary', null, [el('span', { class: 'admin-fold-title', text: a.label + ' · ' + naira(a.price) }), badge(a.on !== false ? 'On' : 'Off', a.on !== false ? 'is-won' : '')]),
            el('label', { class: 'admin-check' }, [on, ' Offered at checkout']), field('Name', lab), field('Note', note), el('div', { class: 'admin-grid' }, [field('Price (₦)', price), field('Rush: deadline in working days', rush), field('Extra revisions', rev)]),
            el('details', { class: 'admin-more' }, [el('summary', { text: 'Shows on (' + (a.services || []).length + ' services)' }), svcs]),
            el('button', { class: 'admin-btn admin-btn--danger', type: 'button', text: 'Delete add-on', onclick: function () { if (window.confirm('Delete ' + a.label + '? Orders already made keep it.')) { rows.splice(i, 1); drawAddons(); } } })]));
        });
      }
      drawAddons();
      out.appendChild(el('h3', { text: 'Add-ons at checkout' })); out.appendChild(aBox);
      out.appendChild(el('div', { class: 'admin-actions' }, [
        el('button', { class: 'admin-btn', type: 'button', text: '＋ New add-on', onclick: function () { rows.push({ label: 'New add-on', price: 1000, on: false, services: [] }); drawAddons(); aBox.lastChild.open = true; } }),
        el('button', { class: 'btn btn--navy', type: 'button', text: 'Save prices & add-ons', onclick: function () {
          var p = {}; Object.keys(prices).forEach(function (k) { p[k] = prices[k].value; });
          api('POST', { action: 'catalog_save', catalog: { prices: p, addons: rows } }).then(function (c) { flash('Saved: the website uses the new prices now'); draw(c); return load(); }).catch(fail);
        } })]));
    }
    return card;
  }
  // Packages → 🖨 Printing: items, sizes, papers, a price row per size + paper + quantity (your cost and price),
  // delivery areas (fee and extra days), pickup, the fewest working days you allow, and your printer's contacts.
  function printCard() {
    // Printing is switched off, so its settings stay folded away until it comes back.
    var card = el('details', { class: 'admin-card admin-settings admin-fold' }, [el('summary', null, [el('strong', { text: '🖨 Printing · switched off (kept for later)' })]),
      el('p', { class: 'admin-callout', text: '⛔ Printing is switched off for customers: /print goes to /design and print orders are refused (PRINT_SERVICE in the server settings). Kept here for later.' }), el('p', { class: 'admin-hint', text: 'Customers order on sirraddo.com.ng/print and see the price from this list (never your cost). Only rows with a selling price show. Full payment is needed before printing; the promised date is never fewer working days than you allow.' })]);
    // Existing print orders (read only): nothing is deleted, refunded or sent from here.
    var prints = (state.requests || []).filter(function (r) { return r.desk && r.desk.print; });
    card.appendChild(el('details', { class: 'admin-more', open: prints.length ? true : null }, [el('summary', { text: '🧾 Existing print orders: ' + prints.length }),
      prints.length ? el('ul', { class: 'admin-mini' }, prints.map(function (r) { var pd = paid(r); return el('li', { text: 'SGL-' + String(r.id).padStart(4, '0') + ' · ' + r.name + ' · ' + String(r.created_at).slice(0, 10) + ' · ' + (r.desk.print.item_label || 'Print') + ' × ' + (r.desk.print.qty || '?') + ' · ' + (pd ? 'paid ' + naira(pd) : 'not paid') + ' · ' + (r.job_stage || r.status) }); }))
        : el('p', { class: 'admin-meta', text: 'None. No print order or payment has come in.' })]));
    var out = el('div'); card.appendChild(out);
    function draw(P) {
      out.textContent = '';
      var on = el('input', { type: 'checkbox' }); on.checked = P.on;
      var minD = el('input', { value: P.min_days, inputmode: 'numeric' }), pick = el('input', { type: 'checkbox' }); pick.checked = P.pickup;
      var pAddr = el('input', { value: P.pickup_address || '' }), pWa = el('input', { value: P.printer_whatsapp || '', inputmode: 'tel' }), pEm = el('input', { value: P.printer_email || '', type: 'email' });
      out.appendChild(el('label', { class: 'admin-check' }, [on, ' Take print orders on the website']));
      out.appendChild(el('div', { class: 'admin-grid' }, [field('Fewest working days you allow', minD, 'From full payment to ready. Items and areas can add days.'), field('Pickup address', pAddr), field('Your printer’s WhatsApp', pWa), field('Your printer’s email', pEm)]));
      out.appendChild(el('label', { class: 'admin-check' }, [pick, ' Customers can pick up (free)']));
      var items = P.items.map(function (it) { return JSON.parse(JSON.stringify(it)); }), areas = P.areas.map(function (a) { return Object.assign({}, a); });
      var itemsBox = el('div'); out.appendChild(el('h3', { text: 'What you print' })); out.appendChild(itemsBox);
      function drawItems() {
        itemsBox.textContent = '';
        items.forEach(function (it, ix) {
          var lab = el('input', { value: it.label }), dd = el('input', { value: it.days, inputmode: 'numeric' }), sz = el('input', { value: it.sizes.join(', ') }), pp = el('input', { value: it.papers.join(', ') }), ion = el('input', { type: 'checkbox' }); ion.checked = it.on;
          lab.oninput = function () { it.label = lab.value; }; dd.oninput = function () { it.days = dd.value; }; ion.onchange = function () { it.on = ion.checked; };
          sz.onchange = function () { it.sizes = sz.value.split(',').map(function (x) { return x.trim(); }).filter(Boolean); drawItems(); };
          pp.onchange = function () { it.papers = pp.value.split(',').map(function (x) { return x.trim(); }).filter(Boolean); drawItems(); };
          var priced = it.rows.filter(function (r) { return Number(r.price) > 0; }).length;
          var rowsBox = el('div', { class: 'print-rows' });
          it.rows.forEach(function (r, ri) {
            var s1 = select(it.sizes.map(function (x) { return [x, x]; }), r.size), s2 = select(it.papers.map(function (x) { return [x, x]; }), r.paper);
            var q = el('input', { value: r.qty, inputmode: 'numeric', 'aria-label': 'Quantity' }), c = el('input', { value: r.cost || '', inputmode: 'numeric', placeholder: 'Cost', 'aria-label': 'Your cost' }), p = el('input', { value: r.price || '', inputmode: 'numeric', placeholder: 'Price', 'aria-label': 'Selling price' });
            s1.onchange = function () { r.size = s1.value; }; s2.onchange = function () { r.paper = s2.value; }; q.oninput = function () { r.qty = q.value; }; c.oninput = function () { r.cost = c.value; }; p.oninput = function () { r.price = p.value; };
            rowsBox.appendChild(el('div', { class: 'print-row' }, [s1, s2, el('label', null, ['Qty', q]), el('label', null, ['Cost ₦', c]), el('label', null, ['Price ₦', p]),
              el('button', { class: 'admin-btn', type: 'button', text: '✕', 'aria-label': 'Remove this row', onclick: function () { it.rows.splice(ri, 1); drawItems(); } })]));
          });
          itemsBox.appendChild(el('details', { class: 'admin-fold' }, [el('summary', { text: it.label + ' · ' + priced + ' priced row' + (priced === 1 ? '' : 's') + (it.on ? '' : ' · off') }),
            el('div', { class: 'admin-grid' }, [field('Name', lab), field('Extra working days', dd), field('Sizes (commas)', sz), field('Papers (commas)', pp)]),
            el('label', { class: 'admin-check' }, [ion, ' Offer this item']), rowsBox,
            el('div', { class: 'admin-actions' }, [
              el('button', { class: 'admin-btn', type: 'button', text: '＋ Price row', onclick: function () { var last = it.rows[it.rows.length - 1]; it.rows.push({ size: last ? last.size : it.sizes[0], paper: last ? last.paper : it.papers[0], qty: last ? last.qty * 2 : 100, cost: '', price: '' }); drawItems(); } }),
              el('button', { class: 'admin-btn', type: 'button', text: 'Remove item', onclick: function () { if (window.confirm('Remove ' + it.label + '?')) { items.splice(ix, 1); drawItems(); } } })])]));
        });
        itemsBox.appendChild(el('button', { class: 'admin-btn', type: 'button', text: '＋ New item', onclick: function () { items.push({ label: 'New item', on: true, days: 0, sizes: ['A5'], papers: ['Standard'], rows: [] }); drawItems(); } }));
      }
      drawItems();
      var areasBox = el('div'); out.appendChild(el('h3', { text: 'Delivery areas' })); out.appendChild(areasBox);
      function drawAreas() {
        areasBox.textContent = '';
        areas.forEach(function (a, ai) {
          var l = el('input', { value: a.label, 'aria-label': 'Area' }), f = el('input', { value: a.fee, inputmode: 'numeric', 'aria-label': 'Fee' }), d = el('input', { value: a.days, inputmode: 'numeric', 'aria-label': 'Extra days' });
          l.oninput = function () { a.label = l.value; }; f.oninput = function () { a.fee = f.value; }; d.oninput = function () { a.days = d.value; };
          areasBox.appendChild(el('div', { class: 'print-row' }, [el('label', null, ['Area', l]), el('label', null, ['Fee ₦', f]), el('label', null, ['+ days', d]), el('button', { class: 'admin-btn', type: 'button', text: '✕', 'aria-label': 'Remove area', onclick: function () { areas.splice(ai, 1); drawAreas(); } })]));
        });
        areasBox.appendChild(el('button', { class: 'admin-btn', type: 'button', text: '＋ Delivery area', onclick: function () { areas.push({ label: '', fee: '', days: 1 }); drawAreas(); } }));
      }
      drawAreas();
      out.appendChild(el('button', { class: 'btn btn--navy', type: 'button', text: 'Save printing', onclick: function (e) {
        var b = e.currentTarget; b.disabled = true;
        api('POST', { action: 'print_save', print: { on: on.checked, min_days: minD.value, pickup: pick.checked, pickup_address: pAddr.value, printer_whatsapp: pWa.value, printer_email: pEm.value, items: items, areas: areas } })
          .then(function (j) { flash('Printing saved'); draw(j.print); }).catch(fail).then(function () { b.disabled = false; });
      } }));
    }
    api('POST', { action: 'print_get' }).then(function (j) { draw(j.print); }).catch(fail);
    return card;
  }
  // Packages → 📦 Bulk packages: lines from your quick services (with add-ons), price, deposit, validity, on/off.
  function bulkCard() {
    var card = el('div', { class: 'admin-card admin-settings' }, [el('h2', { text: '📦 Bulk packages' }),
      el('p', { class: 'admin-hint', text: 'For schools, churches, events and shops with branches. Customers order on sirraddo.com.ng/bulk or ask for a quote. The page shows what the lines cost separately (from your live prices), so the saving is real. When the deposit is paid, each line becomes a linked job on the Orders board with "+1 done".' })]);
    var out = el('div'); card.appendChild(out);
    function draw(d) {
      out.textContent = '';
      var list = d.packages.map(function (p) { return { id: p.id, name: p.name, audience: p.audience, note: p.note, price: p.price, deposit_pct: p.deposit_pct, valid_days: p.valid_days, on: p.on, show_saving: p.show_saving, items: p.items.map(function (i) { return { key: i.key, qty: i.qty, label: i.label, addons: (i.addons || []).slice() }; }), _v: p.view, _o: p.orders, _r: p.revenue }; });
      var box = el('div'); out.appendChild(box);
      function svcSel(v) { return select(d.services.map(function (x) { return [x.key, x.name]; }), v); }
      function drawList() {
        box.textContent = '';
        list.forEach(function (p, pi) {
          var nm = el('input', { value: p.name, maxlength: '80' }), pr = el('input', { value: p.price || '', inputmode: 'numeric' }), dep = el('input', { value: p.deposit_pct || 100, inputmode: 'numeric' }), val = el('input', { value: p.valid_days || 90, inputmode: 'numeric' });
          var au = select(d.audiences.map(function (a) { return [a, a]; }), p.audience || 'Anyone'), nt = el('input', { value: p.note || '', maxlength: '300', placeholder: 'Optional: who it suits, what is included' }), on = el('input', { type: 'checkbox' }); on.checked = p.on !== false;
          nm.oninput = function () { p.name = nm.value; }; pr.oninput = function () { p.price = pr.value; }; dep.oninput = function () { p.deposit_pct = dep.value; }; val.oninput = function () { p.valid_days = val.value; }; au.onchange = function () { p.audience = au.value; }; nt.oninput = function () { p.note = nt.value; }; on.onchange = function () { p.on = on.checked; };
          var lines = el('div', { class: 'print-rows' });
          p.items.forEach(function (it, ii) {
            var sv = svcSel(it.key), qn = el('input', { value: it.qty, inputmode: 'numeric', 'aria-label': 'How many' }), lb = el('input', { value: it.label || '', placeholder: 'e.g. flyers', 'aria-label': 'Short name' });
            sv.onchange = function () { it.key = sv.value; it.addons = []; drawList(); }; qn.oninput = function () { it.qty = qn.value; }; lb.oninput = function () { it.label = lb.value; };
            var svc = d.services.filter(function (x) { return x.key === it.key; })[0] || { addons: [] };
            var adds = el('div', { class: 'admin-actions' }, svc.addons.map(function (a) { var c = el('input', { type: 'checkbox' }); c.checked = it.addons.indexOf(a.id) >= 0; c.onchange = function () { it.addons = c.checked ? it.addons.concat([a.id]) : it.addons.filter(function (x) { return x !== a.id; }); }; return el('label', { class: 'admin-check' }, [c, ' ' + a.label]); }));
            lines.appendChild(el('div', { class: 'print-row' }, [el('label', null, ['Service', sv]), el('label', null, ['How many', qn]), el('label', null, ['Short name', lb]),
              el('button', { class: 'admin-btn', type: 'button', text: '✕', 'aria-label': 'Remove line', onclick: function () { p.items.splice(ii, 1); drawList(); } }), svc.addons.length ? adds : null]));
          });
          box.appendChild(el('details', { class: 'admin-fold' }, [el('summary', { text: (p.name || 'New package') + (p.price ? ' · ' + naira(p.price) : '') + (p._o ? ' · ' + p._o + ' ordered (' + naira(p._r) + ' taken)' : '') + (p.on === false ? ' · off' : '') }),
            el('div', { class: 'admin-grid' }, [field('Name', nm), field('For', au), field('Package price (₦)', pr), field('Deposit to start (%)', dep), field('Valid for (days after payment)', val), field('Note', nt)]),
            p._v ? el('p', { class: 'admin-meta', text: 'Separately (each line counted as that many orders of the service, at today’s prices): ' + naira(p._v.worth) + ' · saving ' + naira(p._v.saving) }) : null,
            (function () { var c = el('input', { type: 'checkbox' }); c.checked = p.show_saving === true; c.onchange = function () { p.show_saving = c.checked; }; return el('label', { class: 'admin-check' }, [c, ' Show "separately ₦… · you save ₦…" on the website (only if it is a fair comparison: some services, like social media designs, are sets)']); })(),
            el('b', { text: 'What’s in it' }), lines,
            el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn', type: 'button', text: '＋ Line', onclick: function () { p.items.push({ key: d.services[0].key, qty: 10, label: '', addons: [] }); drawList(); } }),
              el('label', { class: 'admin-check' }, [on, ' On the website']),
              el('button', { class: 'admin-btn', type: 'button', text: 'Remove package', onclick: function () { if (window.confirm('Remove ' + p.name + '? Orders already made keep working.')) { list.splice(pi, 1); drawList(); } } })])]));
        });
        box.appendChild(el('button', { class: 'admin-btn', type: 'button', text: '＋ New package', onclick: function () { list.push({ name: '', audience: 'Schools', price: '', deposit_pct: 50, valid_days: 90, on: true, items: [{ key: d.services[0].key, qty: 10, label: '', addons: [] }] }); drawList(); } }));
      }
      drawList();
      out.appendChild(el('button', { class: 'btn btn--navy', type: 'button', text: 'Save packages', onclick: function (e) {
        var b = e.currentTarget; b.disabled = true;
        api('POST', { action: 'bulk_save', packages: list.map(function (p) { return { id: p.id, name: p.name, audience: p.audience, note: p.note, price: p.price, deposit_pct: p.deposit_pct, valid_days: p.valid_days, on: p.on, show_saving: p.show_saving, items: p.items }; }) })
          .then(function (j) { flash('Packages saved'); draw(j); }).catch(fail).then(function () { b.disabled = false; });
      } }));
    }
    api('POST', { action: 'bulk_get' }).then(draw).catch(fail);
    return card;
  }
  function pkgQuick(view) {
    if (isOwner()) view.appendChild(catalogCard());
    if (isOwner()) view.appendChild(printCard());
    if (isOwner()) view.appendChild(bulkCard());
    var list = state.quick || [];
    var vis = quickVisible();
    view.appendChild(el('div', { class: 'admin-card' }, [
      el('h2', { text: 'Side services' }),
      el('p', { class: 'admin-hint', text: 'Small fixed-price jobs people order and pay for online: flyers and designs on sirraddo.com.ng/design, the rest on sirraddo.com.ng/services. Switch each one on when you are ready to do it; switched-off ones disappear from the website, the order form and the chat. Each order arrives in Requests with the customer’s details and files, and this guide shows on its card. Yearly and monthly ones add their renewal by themselves once paid.' }),
      el('p', { class: 'admin-meta', text: vis.length + ' of ' + list.length + ' switched on' })
    ]));
    if (window.SirStudio) view.appendChild(el('div', { class: 'admin-card' }, [
      el('h2', { text: '🎨 Design studio' }),
      el('p', { class: 'admin-hint', text: 'Make a flyer from scratch: add photos from your phone, type the words, pick colours, download. For an order, use “Instant draft” on the request instead: it fills everything in from what the customer sent.' }),
      el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'Open design studio', onclick: function () { window.SirStudio.open({ title: 'New design', sellApi: isOwner() ? function (x) { state.tplDraft = x; state.mkTab = 'templates'; setTab('marketing'); } : null, chatApi: canDo('build') ? function (body) { return api('POST', body); } : null, editApi: canDo('build') ? function (x) { openEditor(null, x); } : null, logoApi: logoApi, captionApi: captionApi, ideasApi: ideasApi, mockupApi: mockupApi, galleryApi: galleryApi }); } }),
        el('button', { class: 'admin-btn', type: 'button', text: '🖌️ Design editor (any design, by hand)', onclick: function () { openEditor(null); } })])
    ]));
    view.appendChild(mockupMaker());
    view.appendChild(showcaseCard());
    view.appendChild(festiveCard());
    var boxes = {};
    [['design', 'Flyers & graphics (/design)', function (q) { return q.page === 'design' && !q.worth; }], ['packs', 'Packs: bundles and seasonal (/design)', function (q) { return !!q.worth; }], ['services', 'Quick services (/services)', function (q) { return q.page === 'services'; }]].forEach(function (g) {
      // One compact row per service: switch · name · price · status; the details and the how-to guide fold out.
      var grp = list.filter(g[2]); if (!grp.length) return;
      var card = el('div', { class: 'admin-card svc-list' }, [el('h2', { text: g[1] })]);
      grp.forEach(function (q) {
        var on = el('input', { type: 'checkbox', 'aria-label': 'Show ' + q.interest + ' on my website' }); on.checked = vis.indexOf(q.key) !== -1; boxes[q.key] = on;
        var orders = (state.requests || []).filter(function (r) { return r.interest === q.interest; });
        var paid = orders.filter(function (r) { return r.status === 'won'; }).length;
        var st = badge(on.checked ? 'Showing' : 'Hidden', on.checked ? 'is-won' : '');
        on.addEventListener('change', function () { st.textContent = on.checked ? 'Showing (save below)' : 'Hidden (save below)'; st.className = 'admin-badge' + (on.checked ? ' is-won' : ''); });
        card.appendChild(el('div', { class: 'svc-row' }, [
          el('label', { class: 'svc-switch' }, [on, el('span', { class: 'svc-name', text: q.interest }), el('span', { class: 'svc-price', text: q.price ? nN(q.price) + quickPeriod(q) : 'We quote' }), q.season ? el('span', { class: 'svc-price', text: '📅 ' + q.season.label }) : null]), st,
          el('details', { class: 'svc-more' }, [el('summary', { text: 'Details' }),
            el('p', { class: 'admin-meta', text: (q.worth ? 'Worth ' + nN(q.worth) + ' · ' : '') + q.days + ' · ' + q.what }),
            (q.extras || []).length ? el('p', { class: 'admin-meta', text: 'Extras customers can add: ' + q.extras.map(function (x) { return (state.quickExtras[x] || {}).label + ' +' + nN((state.quickExtras[x] || {}).price || 0); }).join(', ') }) : null,
            el('p', { class: 'admin-meta', text: orders.length ? orders.length + ' order(s), ' + paid + ' paid' : 'No orders yet' }),
            quickGuide(q)])
        ]));
      });
      view.appendChild(card);
    });
    view.appendChild(el('div', { class: 'admin-actions' }, [
      el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'Save switches', onclick: function () {
        var keys = list.filter(function (q) { return boxes[q.key].checked; }).map(function (q) { return q.key; });
        api('POST', { action: 'settings', settings: { svc_visible: keys.length ? keys.join(',') : 'none' } })
          .then(function (j) { state.settings = j.settings; flash('Saved: ' + keys.length + ' showing on the website (it updates within a minute)'); render(); }).catch(fail);
      } })
    ]));
  }
  function pkgStandard(view) {
    view.appendChild(el('div', { class: 'admin-card' }, [
      el('span', { class: 'admin-badge is-won', text: 'Available now' }),
      el('h2', { text: 'Standard Store (Online Store + customer accounts)' }),
      el('p', { class: 'admin-hint', text: 'Built and ready: switch it on for a store on its client card → Online store payments → Ways to pay and Standard Store features → Customer accounts. On the website and in the chat it says "Price on request"; the prices below are only for you (and staff with Money).' }),
      el('p', { class: 'admin-hint', text: 'A full shopping experience like the big online marketplaces: buyers create an account, sign in, keep their order records and save delivery addresses. Use this page to quote it, see what it costs you to run, and follow the steps when you are ready to build it with Claude. (In ads and on the website, never name other companies.)' })
    ]));

    // 1. What the buyer and the store owner get
    view.appendChild(el('h2', { class: 'admin-h2', text: '1. What it includes' }));
    view.appendChild(el('div', { class: 'admin-card' }, [
      el('h3', { text: 'For buyers (the store’s customers)' }),
      el('ul', { class: 'admin-mini' }, [
        'Create an account and sign in: "Sign in with Google" (one tap) or phone number + password',
        'My orders: every order with status, items, amounts and the receipt (save as picture/PDF, share)',
        'Saved delivery addresses: up to 5 (home, office…), offered at checkout; a new address is saved by itself',
        'Order again in one tap, edit name and email, change password',
        'Checkout faster: name, phone and address already filled in',
        'No emails to buyers (our rule): Google sign-in needs none; a forgotten password is reset by the store owner'
      ].map(function (t) { return el('li', { text: t }); })),
      el('h3', { text: 'For the store owner (My store → Customers)' }),
      el('ul', { class: 'admin-mini' }, [
        'Customers list: name, phone, number of orders, total spent, last order',
        'Each customer’s orders and saved addresses (for delivery)',
        'Reset a buyer’s password (gives a one-time code to send on WhatsApp)',
        'Block or unblock an account',
        'Download customers and orders as a spreadsheet (CSV)',
        'Turn accounts off/on (My store → Payments); buyers can still check out as guests'
      ].map(function (t) { return el('li', { text: t }); }))
    ]));

    // 2. Price to the customer
    view.appendChild(el('h2', { class: 'admin-h2', text: '2. Your price (only you see this)' }));
    view.appendChild(el('div', { class: 'admin-card' }, [
      el('p', { class: 'admin-hint', text: 'Customers see "Price on request". Quote these (change them in Prices). The AI can suggest a price for an unusual job, but your saved price always comes first.' }),
      el('ul', { class: 'admin-mini' }, [
        el('li', null, [el('b', { text: 'Build: ' + nN(PKG.price.build) }), ' (Online Store ₦150,000 + customer accounts ' + nN(PKG.price.addon) + ')']),
        el('li', null, [el('b', { text: 'Yearly: their normal renewal + ' + nN(PKG.price.renewalAddon) }), ' (covers your share of the database and hosting upgrades below)']),
        el('li', null, [el('b', { text: 'Existing Online Store customers: ' + nN(PKG.price.addon) }), ' to add accounts to their store'])
      ]),
      el('div', { class: 'admin-actions' }, [
        el('button', { class: 'admin-btn', type: 'button', text: 'Change my prices', onclick: function () { state.pkgTab = 'prices'; render(); } }),
        el('button', { class: 'admin-btn', type: 'button', text: 'Ask the AI for a price suggestion', onclick: function () {
          asst = { id: null, msgs: [], busy: false }; setTab('assistant');
          sendAssistant('A customer wants a Standard Store. Show my saved prices first, then suggest a price for a bigger job (e.g. 300+ products, delivery zones, extra pages) and say why. Label yours as a suggestion.');
        } })])
    ]));
    // Ways to pay (every Online Store; each one a switch)
    view.appendChild(el('h2', { class: 'admin-h2', text: 'Ways to pay (every Online Store)' }));
    view.appendChild(el('div', { class: 'pkg-costs' }, [
      ['Online payment: Paystack', 'Card, bank transfer, USSD into the store’s own account', ['1.5% + ₦100 per payment (₦100 waived under ₦2,500), capped at ₦2,000: paid by the store', '₦0 to you']],
      ['Online payment: Flutterwave (optional second option)', 'The owner adds their own key in My store → Payments', ['About 2% per payment (1.4% + 0.6%): paid by the store', 'Suggested add-on: ₦20,000–₦30,000 one-off (you decide)']],
      ['Bank transfer to the store’s account', 'The buyer pays and taps "I’ve paid"; the owner confirms in My store after checking their bank app', ['No fees', '₦0 to run']],
      ['Pay on delivery', 'The owner calls the buyer, delivers, then taps Paid & delivered', ['No fees; risk: buyers who don’t pay or pick up', '₦0 to run']],
      ['Store owner admin (My store)', 'Login + password for orders, stock, prices, payments, customers', ['₦0 to run (same website and database)', 'Included in the Standard Store; for normal Online Stores your call (suggested ₦30,000–₦40,000 or free)']]
    ].map(function (c) {
      return el('div', { class: 'admin-card pkg-cost' }, [el('h3', { text: c[0] }), el('p', { class: 'admin-meta', text: c[1] }), el('ul', { class: 'admin-mini' }, c[2].map(function (t) { return el('li', { text: t }); }))]);
    })));

    // 3. Subscriptions and costs
    view.appendChild(el('h2', { class: 'admin-h2', text: '3. What it costs you to run' }));
    view.appendChild(el('p', { class: 'admin-hint', text: 'All Standard Stores share the same hosting and database, so these are not per store: you pay only when total use outgrows the free plans. ₦ at ' + nN(PKG.rate) + ' per $1.' }));
    var costs = [
      ['Netlify', 'Your site and the store logins, orders and addresses', 'Free: 300 credits a month (sites pause if you pass it)',
        ['Personal: $9/month (1,000 credits) = ' + nN(9 * PKG.rate) + '/month · ' + nN(9 * PKG.rate * 12) + '/year', 'Pro: from $20/month = ' + nN(20 * PKG.rate) + '/month · ' + nN(20 * PKG.rate * 12) + '/year (only if you pass 1,000 credits)']],
      ['Neon', 'The database: accounts, orders, saved addresses', 'Free: 100 CU-hours and 1 GB a month (pauses at the limit)',
        ['Launch, pay as you go: $0.106 per CU-hour + $0.35 per GB-month, no minimum', 'Light use: ~' + nN(5.65 * PKG.rate) + '/month · ~' + nN(5.65 * PKG.rate * 12) + '/year', 'Busy all day: ~' + nN(19.7 * PKG.rate) + '/month · ~' + nN(19.7 * PKG.rate * 12) + '/year']],
      ['Cloudflare', 'Store websites, DNS, email forwarding', 'Free', ['Not needed: ₦0']],
      ['Google sign-in', 'Google Cloud (project sirraddo-websites)', 'Free', ['Not needed: ₦0']],
      ['Phone + password login', 'No SMS', 'Free', ['Not needed: ₦0']],
      ['.com.ng domain', 'Per store; the customer pays it in their renewal', '', [nN(PKG.domainYear) + '/year renewal at Whogohost (first-year promos are cheaper)']],
      ['Paystack', 'The store pays Paystack\u2019s fee on each sale, not you', '', ['₦0 to you']]
    ];
    view.appendChild(el('div', { class: 'pkg-costs' }, costs.map(function (c) {
      return el('div', { class: 'admin-card pkg-cost' }, [
        el('h3', { text: c[0] }), el('p', { class: 'admin-meta', text: c[1] }),
        c[2] ? el('p', null, [el('b', { text: 'Now: ' }), c[2]]) : null,
        el('ul', { class: 'admin-mini' }, c[3].map(function (t) { return el('li', { text: t }); }))
      ]);
    })));
    view.appendChild(el('p', { class: 'admin-hint', text: 'Worst case with everything upgraded: about ' + nN((9 + 19.7) * PKG.rate) + ' a month (' + nN((9 + 19.7) * PKG.rate * 12) + ' a year), shared by all your stores. Likely ₦0 for a good while. Note: the database cost is mostly fixed (about ' + nN(19.7 * PKG.rate) + ' a month once it is busy all day), so the more Standard Stores you have, the cheaper each one is. Your normal Online Stores may push the database onto the paid plan too as they grow.' }));

    // 4. Calculator
    view.appendChild(el('h2', { class: 'admin-h2', text: '4. Cost calculator' }));
    var calc = el('div', { class: 'admin-card' });
    var stores = el('input', { type: 'number', min: 0, value: 5, inputmode: 'numeric' });
    var buyers = el('input', { type: 'number', min: 0, value: 200, inputmode: 'numeric' });
    var deploys = el('input', { type: 'number', min: 0, value: 8, inputmode: 'numeric' });
    var rate = el('input', { type: 'number', min: 1, value: PKG.rate, inputmode: 'numeric' });
    var out = el('div');
    function calcNow() {
      var s = Math.max(0, +stores.value || 0), b = Math.max(0, +buyers.value || 0), d = Math.max(0, +deploys.value || 0), fx = Math.max(1, +rate.value || PKG.rate);
      // Each active buyer ≈ 20 account calls a month (sign-in, orders, addresses, checkout); your own site and admin ≈ 60 credits.
      var calls = s * b * 20;
      var credits = Math.round(d * PKG.netlify.deploy + calls * PKG.netlify.perCall + 60);
      var plan = credits <= PKG.netlify.freeCredits * 0.85 ? ['Free', 0] : credits <= PKG.netlify.personal.credits * 0.9 ? ['Personal', 9] : ['Pro', 20];
      // Database: awake ~5 minutes after each use. 80% of use in 16 daytime hours, 20% at night.
      var dayRate = calls * 0.8 / 30 / 16, nightRate = calls * 0.2 / 30 / 8;
      var awake = 16 * (1 - Math.exp(-dayRate * 5 / 60)) + 8 * (1 - Math.exp(-nightRate * 5 / 60)) + 1;
      var cuh = Math.round(awake * 30 * PKG.neon.size + 15); // + your own admin, site and chat
      var neonUsd = cuh <= PKG.neon.freeCuH ? 0 : cuh * PKG.neon.cuh + 0.35;
      var month = (plan[1] + neonUsd) * fx;
      var revenue = s * PKG.price.renewalAddon;
      out.innerHTML = '';
      out.appendChild(el('ul', { class: 'admin-mini' }, [
        el('li', null, ['Account calls: ', el('b', { text: calls.toLocaleString('en-NG') + ' a month' })]),
        el('li', null, ['Netlify: ', el('b', { text: '~' + credits + ' credits a month → ' + plan[0] + (plan[1] ? ' ($' + plan[1] + ' = ' + nN(plan[1] * fx) + '/month)' : ' (₦0)') })]),
        el('li', null, ['Neon: ', el('b', { text: '~' + cuh + ' CU-hours a month → ' + (neonUsd ? 'Launch (~$' + neonUsd.toFixed(2) + ' = ' + nN(neonUsd * fx) + '/month)' : 'Free (₦0)') })]),
        el('li', null, ['Total running cost: ', el('b', { text: nN(month) + ' a month · ' + nN(month * 12) + ' a year' })]),
        el('li', null, ['Your yearly add-on income from ' + s + ' store' + (s === 1 ? '' : 's') + ': ', el('b', { text: nN(revenue) + (revenue >= month * 12 ? ' ✓ covers it' : ' ✗ not enough yet') })]),
        month > 0 ? el('li', null, ['Break-even: ', el('b', { text: Math.ceil(month * 12 / PKG.price.renewalAddon) + ' Standard Stores at ' + nN(PKG.price.renewalAddon) + ' a year' }), ' (or charge more per store)']) : null
      ]));
      out.appendChild(el('p', { class: 'admin-hint', text: 'An estimate: real use shows in Netlify → Usage and Neon → Billing. Check monthly.' }));
    }
    [stores, buyers, deploys, rate].forEach(function (x) { x.addEventListener('input', calcNow); });
    [field('Standard Stores', stores), field('Active buyers per store per month', buyers), field('Website updates (deploys) per month', deploys), field('₦ per $1', rate)].forEach(function (x) { calc.appendChild(x); });
    calc.appendChild(out);
    view.appendChild(calc);
    calcNow();

    // 5. Process
    view.appendChild(el('h2', { class: 'admin-h2', text: '5. From first chat to handover' }));
    var steps = [
      ['A customer asks', 'From the website chat, WhatsApp or an ad. The chat says "Price on request" (never a number) and tags them "Wants customer accounts" (Packages → Who\u2019s asking). Reply with your price from section 2.'],
      ['Quote and invoice', 'Requests → their request → Package "Online Store", Quote ' + nN(PKG.price.build) + ', and write "Standard Store (customer accounts)" in the summary. Send the invoice.'],
      ['70% deposit', 'They pay online (Paystack link on the invoice) or by transfer; it is recorded and the receipt goes out by itself.'],
      ['Project form', 'They fill the Online Store form: products, photos, delivery areas, and connect their own Paystack (Connect link).'],
      ['Switch it on', 'Client card → Online store payments → Ways to pay and Standard Store features: tick Customer accounts (and the ways to pay they want), Save switches. Then Store owner login → Create their login → Send login on WhatsApp.'],
      ['Google sign-in (one time only)', 'One time: Google Cloud → APIs & Services → OAuth consent screen (External, app name SIRRADDO) → Credentials → Create OAuth client ID (Web). Add https://www.sirraddo.com.ng and https://sirraddo.com.ng to "Authorised JavaScript origins". Put the client ID in Netlify as GOOGLE_SIGNIN_CLIENT_ID. Every store then signs buyers in through sirraddo.com.ng/signin: nothing to add per store. Free.'],
      ['Preview and approval', 'They choose a design and test: sign up, add an address, place a test order, see it under My orders.'],
      ['Balance and go live', 'They pay the 30% balance; Go live puts the store on their domain. Test once more on the real domain.'],
      ['Handover', 'The handover pack, plus their My store login (sirraddo.com.ng/mystore): orders (confirm transfers, mark delivered), customers list, resetting a buyer’s password, downloading customers and orders. The Manage link stays as a backup.'],
      ['Every month', 'Packages → Database shows the database use (and emails you at 70% and 90%). Check Netlify → Usage too. Upgrade only when the free limits are close.'],
      ['Their yearly add-on', 'Client card → Monthly / yearly services → "Customer accounts (Standard Store)" (yearly). Invoices, reminders and receipts then run by themselves.']
    ];
    view.appendChild(el('ol', { class: 'admin-steps' }, steps.map(function (s) { return el('li', null, [el('b', { text: s[0] }), el('p', { class: 'admin-hint', text: s[1] })]); })));

    // 6. Upgrades
    view.appendChild(el('h2', { class: 'admin-h2', text: '6. How to upgrade (only when needed)' }));
    view.appendChild(el('div', { class: 'admin-card' }, [
      el('h3', { text: 'Neon (database) → Launch' }),
      el('ol', { class: 'admin-mini' }, [
        'When: Neon → Billing shows close to 100 CU-hours or 1 GB in a month (the database pauses at the limit until next month).',
        'console.neon.tech → your organisation → Billing → Upgrade → Launch. Add a dollar card.',
        'Nothing to move: the same database and connection string keep working (no change in Netlify).',
        'Keep "scale to zero" on, and set a spending limit (e.g. $25/month) so a busy month can’t surprise you.',
        'Cost: pay only for use, $0.106 per CU-hour and $0.35 per GB-month, no monthly minimum (about ' + nN(5.65 * PKG.rate) + '–' + nN(19.7 * PKG.rate) + ' a month).'
      ].map(function (t) { return el('li', { text: t }); })),
      el('h3', { text: 'Netlify (hosting) → Personal' }),
      el('ol', { class: 'admin-mini' }, [
        'When: Netlify → Usage shows over ~250 of 300 credits in a month (on Free, sites pause at 300).',
        'app.netlify.com → team SIRRADDO GLOBAL LIMITED → Team settings → Billing → Change plan → Personal ($9/month, 1,000 credits). Add a dollar card.',
        'Leave "auto recharge" off unless you want it to buy extra credits by itself.',
        'Cost: ' + nN(9 * PKG.rate) + ' a month (' + nN(9 * PKG.rate * 12) + ' a year). Pro (from $20/month) only if you outgrow 1,000 credits.'
      ].map(function (t) { return el('li', { text: t }); })),
      el('h3', { text: 'Paying in dollars' }),
      el('p', { class: 'admin-hint', text: 'Both bill in US dollars. Use a dollar (domiciliary) card or a virtual dollar card, and keep a little extra for exchange-rate changes.' })
    ]));

    // 7. Before launch
    view.appendChild(el('h2', { class: 'admin-h2', text: '7. Before you sell it' }));
    view.appendChild(el('ul', { class: 'admin-mini' }, [
      'Privacy page: add buyer accounts (what is stored, that it belongs to the store owner, how to delete an account).',
      'Terms: the store owner is responsible for their customers’ data on their store.',
      'Website and chat: add the package and price (Claude can do this when building it).',
      'Never email buyers from SIRRADDO’s email (our rule): Google sign-in or owner password resets only.'
    ].map(function (t) { return el('li', { text: t }); })));

  }

  // ---------- Packages → Database: live usage + how to run it ----------
  function neonCard() {
    var card = el('div', { class: 'admin-card' }, [el('h2', { text: 'Database usage this month (Neon)' }), el('p', { class: 'admin-hint', text: 'Loading…' })]);
    function draw(j) {
      while (card.children.length > 1) card.lastChild.remove();
      if (!j.configured) {
        card.appendChild(el('p', { class: 'admin-hint', text: 'Not connected yet. To see usage here and get an email at 70% and 90% of the free plan:' }));
        card.appendChild(el('ol', { class: 'admin-mini' }, [
          'Neon → your account (top right) → Account settings → API keys → Create new API key (name it "sirraddo-usage"). Copy it.',
          'Netlify → project sirraddo → Site configuration → Environment variables → Add: NEON_API_KEY = the key. Never paste it in a chat or email.',
          'If you have more than one Neon project, also add NEON_PROJECT_ID (Neon → your project → Settings → Project ID).',
          'It starts working after the next deploy. Reading usage never wakes the database.'
        ].map(function (t) { return el('li', { text: t }); })));
        return;
      }
      var u = j.usage, free = (pkgSetting('neon_plan') || 'free') === 'free';
      if (!u) { card.appendChild(el('p', { class: 'admin-hint', text: j.error || 'No reading yet. Tap Check now.' })); }
      else {
        var pctH = Math.min(100, Math.round(100 * u.cuh / j.free.cuh)), pctS = Math.min(100, Math.round(100 * u.storageGB / j.free.gb));
        var bar = function (label, pct, text) {
          return el('div', { class: 'usage-row' }, [el('div', { class: 'usage-top' }, [el('span', { text: label }), el('b', { text: text })]),
            el('div', { class: 'usage-bar' + (pct >= 90 ? ' is-bad' : pct >= 70 ? ' is-warn' : '') }, [el('span', { style: 'width:' + pct + '%' })])]);
        };
        card.appendChild(bar('Compute hours', free ? pctH : 0, u.cuh + (free ? ' of ' + j.free.cuh + ' (' + pctH + '%)' : ' hours · about $' + (u.cuh * PKG.neon.cuh).toFixed(2) + ' = ' + nN(u.cuh * PKG.neon.cuh * PKG.rate))));
        card.appendChild(bar('Storage', free ? pctS : 0, u.storageGB + ' GB' + (free ? ' of ' + j.free.gb + ' GB (' + pctS + '%)' : '')));
        card.appendChild(el('p', { class: 'admin-hint', text: (free ? (pctH >= 90 ? 'Upgrade to Launch today (steps below).' : pctH >= 70 ? 'Plan to upgrade this week (steps below).' : 'Fine for now.') : 'On Launch: you pay for the hours used.') + ' Checked ' + when(u.at) + (u.periodStart ? ' · month started ' + niceDay(u.periodStart.slice(0, 10)) : '') + '.' }));
        if (j.error) card.appendChild(el('p', { class: 'admin-error', text: j.error }));
      }
      card.appendChild(el('button', { class: 'admin-btn', type: 'button', text: 'Check now', onclick: function (e) {
        var b = e.currentTarget; b.disabled = true; b.textContent = 'Checking…';
        api('POST', { action: 'mk_neon', refresh: true }).then(draw).catch(fail);
      } }));
    }
    api('POST', { action: 'mk_neon' }).then(draw).catch(fail);
    return card;
  }
  function pkgDatabase(view) {
    view.appendChild(neonCard());

    // 8. Running the database: checks, upgrades, moving one store
    view.appendChild(el('h2', { class: 'admin-h2', text: 'Running the database (all stores share one)' }));
    view.appendChild(el('p', { class: 'admin-hint', text: 'Every store uses the one Neon database behind this website (each record is labelled with its store). The store pages live on Cloudflare and keep showing even if the database pauses; only checkout, sign-in, reviews, admin and Manage need it. On Free it can be awake 100 hours a month; past that it pauses for every store until next month.' }));
    function stepCard(title, intro, list, foot) {
      return el('div', { class: 'admin-card' }, [el('h3', { text: title }), intro ? el('p', { class: 'admin-hint', text: intro }) : null,
        el('ol', { class: 'admin-mini' }, list.map(function (t) { return el('li', { text: t }); })), foot ? el('p', { class: 'admin-hint', text: foot }) : null]);
    }
    view.appendChild(stepCard('A. Monthly check (5 minutes, first week of the month)', null, [
      'Neon: console.neon.tech → your project → Billing / Usage. Under 70 compute hours and 0.7 GB: nothing to do. 70–100 hours: upgrade this month (B).',
      'Netlify: app.netlify.com → team → Usage. Under ~250 credits is fine; above, see C.',
      'Neon → Monitoring: if one store causes most of the activity, read D.'
    ]));
    view.appendChild(stepCard('B. Upgrade Neon to Launch (10 minutes, no downtime)', null, [
      'console.neon.tech → your organisation → Billing → Upgrade → Launch.',
      'Add a dollar card (domiciliary or virtual).',
      'Set a spending limit (e.g. $25 a month) so a surprise month can’t run up a big bill.',
      'Leave "scale to zero" on: quiet hours cost nothing.',
      'Nothing else changes: same database and connection string, no Netlify change, no deploy.'
    ], 'Cost: about ' + nN(5.65 * PKG.rate) + ' a month light, up to about ' + nN(19.7 * PKG.rate) + ' busy.'));
    view.appendChild(stepCard('C. Upgrade Netlify to Personal (5 minutes)', null, [
      'app.netlify.com → team SIRRADDO GLOBAL LIMITED → Team settings → Billing → Change plan → Personal ($9/month, 1,000 credits).',
      'Add the dollar card. Leave "auto recharge" off.'
    ], 'Cost: ' + nN(9 * PKG.rate) + ' a month.'));
    view.appendChild(stepCard('D. When a store needs its own database', 'Move a store only if one of these is true:', [
      'That one store keeps the database awake almost all day, or uses most of the storage.',
      'It gets thousands of orders or sign-ins a day and other stores feel slower.',
      'The customer asks for their data to be kept separate (and pays for it).'
    ]));
    view.appendChild(stepCard('E. Move one store to its own database', 'Not built yet. The first time, ask Claude: "Build per-store database moving". It adds the switch plus "Pause checkout", "Move to own database", "Move back" and "Remove old copy" buttons to the client card (one deploy, 15 credits). Then each move takes about 30 minutes, best at night:', [
      'Agree the price: their database costs ' + nN(5.65 * PKG.rate) + '–' + nN(19.7 * PKG.rate) + ' a month; charge e.g. ₦15,000–₦35,000 a month (or yearly).',
      'Create their database: console.neon.tech → New project → "store-theirname", same region and Postgres version as your main project → copy the pooled connection string.',
      'Save it as a secret: Netlify → project sirraddo → Environment variables → add STORE_DB_<client ID> = the connection string. Never paste it in a chat or email. Saving it needs one redeploy (15 credits).',
      'Client card → Pause checkout (buyers see "Back in a few minutes"; pages stay up).',
      'Client card → Move to own database: it copies their products, orders, buyers, addresses and reviews and shows the counts (e.g. Orders 1,240 = 1,240 ✓).',
      'Test on their live site: a test order, sign in, save an address, a review, their Manage page.',
      'Client card → Resume checkout.',
      'Keep the old copy 7 days as a backup, then Remove old copy.',
      'Bill their database monthly or yearly with their normal invoices.'
    ], 'Undo within 7 days: Move back (orders made since the move are copied back, and checkout uses the main database again).'));
    view.appendChild(stepCard('F. Backups', null, [
      'Before any upgrade or move: Settings → Backup → download a backup and keep it safe (never forward it).',
      'Neon can restore the database to an earlier time: Neon → your project → Restore. Paid plans keep a longer history, one more reason to upgrade once real stores depend on it.'
    ]));

  }

  // ---------- Packages → Custom system ----------
  function pkgCustom(view) {
    var c = PKG.custom;
    view.appendChild(el('div', { class: 'admin-card' }, [
      el('h2', { text: 'Custom systems (built as separate projects)' }),
      el('p', { class: 'admin-hint', text: 'For anything bigger than a website with a store: school portals and result checkers, clinic or hospital records, booking systems with staff, property sites where agents log in, marketplaces with many sellers, savings/ajo apps, internal dashboards. Each one gets its own server and database; their website links to it (e.g. portal.theirbusiness.com.ng).' })
    ]));
    view.appendChild(el('h2', { class: 'admin-h2', text: '1. Price (you decide)' }));
    view.appendChild(el('div', { class: 'admin-card' }, [el('ul', { class: 'admin-mini' }, [
      el('li', null, [el('b', { text: 'Build: from ' + nN(c.build) }), ', depending on size (screens, user types, payments, reports).']),
      el('li', null, [el('b', { text: 'Hosting and care: ' + nN(c.monthly) + ' a month' }), ' (or ' + nN(c.monthly * 10) + ' a year, 2 months free), added as a monthly/yearly service on their client card so invoices and reminders go out by themselves.']),
      el('li', { text: 'Changes after launch: quoted each time (or a care plan with a few hours a month).' })
    ])]));
    view.appendChild(el('h2', { class: 'admin-h2', text: '2. What each one costs you to run (per project)' }));
    view.appendChild(el('div', { class: 'pkg-costs' }, [
      ['Server (Render)', 'Starter web service, always on', ['$7/month = ' + nN(7 * PKG.rate) + '/month · ' + nN(7 * PKG.rate * 12) + '/year']],
      ['Database', 'A new Neon project (free plan: 100 hours, 1 GB) or Render Postgres', ['Neon Free: ₦0 to start', 'Neon Launch when busy: ~' + nN(5.65 * PKG.rate) + '–' + nN(19.7 * PKG.rate) + '/month', 'Render Postgres Basic: $6/month = ' + nN(6 * PKG.rate) + '/month']],
      ['Address', 'portal.theirdomain.com.ng on their existing domain (Cloudflare)', ['₦0']],
      ['Emails to their users', 'Password resets, notices: from THEIR own email account on their domain (never SIRRADDO’s)', ['They pay their email provider (many have a free plan)']],
      ['Code', 'A private repo under the sirraddo-global GitHub organisation', ['₦0']]
    ].map(function (x) {
      return el('div', { class: 'admin-card pkg-cost' }, [el('h3', { text: x[0] }), el('p', { class: 'admin-meta', text: x[1] }), el('ul', { class: 'admin-mini' }, x[2].map(function (t) { return el('li', { text: t }); }))]);
    })));
    view.appendChild(el('p', { class: 'admin-hint', text: 'Typical running cost: ' + nN(7 * PKG.rate) + '–' + nN(13 * PKG.rate) + ' a month per project. At ' + nN(c.monthly) + ' a month you keep ' + nN(c.monthly - 13 * PKG.rate) + ' or more for care and exchange-rate changes.' }));
    view.appendChild(el('h2', { class: 'admin-h2', text: '3. From first chat to handover' }));
    var steps = [
      ['A customer asks', 'The chat saves it as "Custom app" and tags it "custom system" (see Who’s asking). Call or WhatsApp them the same day.'],
      ['Understand the job (30 minutes)', 'Who logs in (types of users), what each can do, payments, reports, how many users, deadlines. Write it down as a one-page scope.'],
      ['Quote', 'Requests → their request → Package "Custom app", Quote (build price), summary = the scope. Send the invoice; say the monthly hosting and care fee too.'],
      ['70% deposit', 'Paid online or by transfer; recorded with a receipt.'],
      ['Build with Claude', 'New private repo under sirraddo-global. Ask Claude to build it from the scope, with tests. Weekly progress on WhatsApp.'],
      ['Server and database', 'Render: new Web Service from the repo (Starter). Neon: new project for this client (or Render Postgres). Their secrets only in Render’s environment settings.'],
      ['Test link', 'They try it on the Render address with test accounts and say what to change.'],
      ['Balance and go live', 'They pay the 30% balance. Cloudflare: add portal.theirdomain (CNAME to the Render address), and add the custom domain in Render. Add a "Login" button on their website.'],
      ['Handover', 'Admin logins privately on WhatsApp, a short how-to, and who to call. On their client card → Monthly / yearly services → add "Custom system hosting and care" so the monthly invoices and reminders run by themselves.'],
      ['Every month', 'Render and Neon usage for that project; the service fee comes in; backups.']
    ];
    view.appendChild(el('ol', { class: 'admin-steps' }, steps.map(function (x) { return el('li', null, [el('b', { text: x[0] }), el('p', { class: 'admin-hint', text: x[1] })]); })));
  }

  // ---------- Packages → Who's asking ----------
  function pkgDemand(view) {
    var box = el('div');
    view.appendChild(el('p', { class: 'admin-intro', text: 'People who asked for things you don’t sell yet (last 90 days): the chat tags them, and website forms are tagged from what they wrote. When enough ask, build it.' }));
    view.appendChild(box);
    api('POST', { action: 'mk_demand' }).then(function (j) {
      var acc = j.demand.filter(function (d) { return d.wants === 'customer_accounts'; }), cus = j.demand.filter(function (d) { return d.wants === 'custom_system'; });
      box.appendChild(el('div', { class: 'admin-tiles' }, [tile('Customer accounts', acc.length, 'Standard Store'), tile('Custom systems', cus.length, 'portals, bookings…')]));
      [['Standard Store (customer accounts)', acc], ['Custom systems', cus]].forEach(function (g) {
        box.appendChild(el('h2', { class: 'admin-h2', text: g[0] }));
        box.appendChild(g[1].length ? el('ul', { class: 'admin-mini' }, g[1].map(function (d) {
          return el('li', null, [el('b', { text: d.business || d.name }), ' · ' + d.contact + ' · ' + d.interest + ' · ' + d.status + ' · ' + niceDay(String(d.created_at).slice(0, 10))]);
        })) : el('p', { class: 'admin-empty', text: 'Nobody yet.' }));
      });
    }).catch(fail);
  }

  // ---------- Packages → Prices ----------
  function pkgPrices(view) {
    var card = el('div', { class: 'admin-card' }, [el('h2', { text: 'Prices used on these pages' }), el('p', { class: 'admin-hint', text: 'Change them here; the guides and calculator update. (The public website doesn’t show these packages yet.)' })]);
    var inputs = {};
    [['pkg_build', 'Standard Store: build (₦)'], ['pkg_addon', 'Add accounts to an existing store (₦)'], ['pkg_renewal_addon', 'Standard Store: extra per year (₦)'],
      ['custom_build_from', 'Custom system: build from (₦)'], ['custom_monthly', 'Custom system: hosting and care per month (₦)'], ['pkg_rate', '₦ per $1 (for costs)']].forEach(function (f) {
      inputs[f[0]] = el('input', { type: 'number', min: 0, inputmode: 'numeric', value: pkgSetting(f[0]) });
      card.appendChild(field(f[1], inputs[f[0]]));
    });
    var plan = select([['free', 'Free (warn me at 70% and 90%)'], ['launch', 'Launch (paid, no warnings)']], pkgSetting('neon_plan') || 'free', { 'aria-label': 'Neon plan' });
    card.appendChild(field('Neon plan', plan, 'Set to Launch after you upgrade.'));
    card.appendChild(el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'Save prices', onclick: function () {
      var out = { neon_plan: plan.value };
      Object.keys(inputs).forEach(function (k) { out[k] = String(Math.max(0, Math.round(Number(inputs[k].value) || 0)) || ''); });
      api('POST', { action: 'settings', settings: out }).then(function (j) { state.settings = j.settings; flash('Saved'); render(); }).catch(fail);
    } }));
    view.appendChild(card);
  }

  // ---------- Client card → Monthly / yearly services ----------
  function servicesBlock(r) {
    var box = el('div', { class: 'admin-golive' });
    var list = el('div');
    function save(services, msg) {
      return api('PATCH', { id: r.id, services: services }).then(function (row) { Object.assign(r, row); flash(msg || 'Saved'); draw(); }).catch(fail);
    }
    function draw() {
      list.innerHTML = '';
      var svcs = r.services || [];
      if (!svcs.length) list.appendChild(el('p', { class: 'admin-hint', text: 'None. Add a monthly or yearly fee (dedicated database, custom system hosting and care, customer accounts…). Invoices, reminders, online payment and receipts then run by themselves.' }));
      svcs.forEach(function (s, i) {
        var d = Math.round((new Date(s.next_due + 'T00:00:00Z') - new Date(new Date(Date.now() + 3600000).toISOString().slice(0, 10) + 'T00:00:00Z')) / 86400000);
        var status = !s.active ? 'Stopped' : d < 0 ? (-d) + ' day(s) overdue' : d === 0 ? 'Due today' : 'Next due ' + niceDay(s.next_due) + (d <= 14 ? ' (in ' + d + ' days)' : '');
        var link = r.doc_token ? location.origin + '/doc?t=' + r.doc_token + '&type=service&s=' + s.id : '';
        var num = waNumber(r.contact);
        list.appendChild(el('div', { class: 'admin-card mk-row' }, [
          el('div', null, [el('b', { text: s.name }), el('div', { class: 'admin-meta', text: naira(s.amount) + ' ' + s.period + ' · ' + status })]),
          el('div', { class: 'admin-actions' }, [
            link ? el('a', { class: 'admin-btn', href: link, target: '_blank', rel: 'noopener', text: 'Invoice' }) : null,
            link && num ? el('a', { class: 'admin-btn admin-btn--wa', target: '_blank', rel: 'noopener', text: 'Send on WhatsApp',
              href: 'https://wa.me/' + num + '?text=' + encodeURIComponent('Hello ' + String(r.name).split(' ')[0] + ', your ' + s.period + ' ' + s.name + ' fee of ' + naira(s.amount) + ' is due ' + niceDay(s.next_due) + '. Invoice and online payment: ' + link) }) : null,
            el('button', { class: 'admin-btn', type: 'button', text: 'Record payment', onclick: function () {
              var amt = window.prompt('Amount received (₦) for ' + s.name + ' due ' + niceDay(s.next_due) + ':', String(s.amount));
              if (!amt) return;
              api('POST', { action: 'mk_svc_paid', id: r.id, service_id: s.id, payment: { amount: amt } }).then(function (row) { Object.assign(r, row); flash('Payment recorded; next due date moved on'); draw(); }).catch(fail);
            } }),
            el('button', { class: 'admin-btn', type: 'button', text: s.active ? 'Stop' : 'Start again', onclick: function () {
              var copy = svcs.map(function (x) { return Object.assign({}, x); }); copy[i].active = !s.active; save(copy, s.active ? 'Stopped (no more reminders)' : 'Started again');
            } })
          ])
        ]));
      });
    }
    var name = select(SERVICE_PRESETS.map(function (p) { return p[0]; }).concat(['Other']), SERVICE_PRESETS[0][0], { 'aria-label': 'Service' });
    var other = el('input', { placeholder: 'Name of the service', hidden: true, maxlength: 80 });
    var amount = el('input', { type: 'number', min: 1, inputmode: 'numeric', placeholder: 'Amount ₦', value: '' });
    var period = select([['monthly', 'Monthly'], ['yearly', 'Yearly']], 'monthly', { 'aria-label': 'How often' });
    var due = el('input', { type: 'date', value: new Date(Date.now() + 3600000).toISOString().slice(0, 10) });
    name.addEventListener('change', function () {
      other.hidden = name.value !== 'Other';
      var p = SERVICE_PRESETS.filter(function (x) { return x[0] === name.value; })[0];
      if (p) period.value = p[1];
      if (name.value === 'Custom system hosting and care' && !amount.value) amount.value = PKG.custom.monthly;
      if (name.value === 'Customer accounts (Standard Store)' && !amount.value) amount.value = PKG.price.renewalAddon;
    });
    var add = el('details', { class: 'admin-ai-own' }, [el('summary', { text: '+ Add a monthly or yearly fee' }),
      field('Service', name), other, field('Amount (₦)', amount), field('How often', period), field('First due date', due, 'The first invoice and reminders go out from 7 days before.'),
      el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'Add', onclick: function () {
        var n = name.value === 'Other' ? other.value.trim() : name.value;
        if (!n || !(Number(amount.value) > 0)) return fail(new Error('Choose the service and the amount'));
        save((r.services || []).concat([{ name: n, amount: Number(amount.value), period: period.value, next_due: due.value, active: true }]), 'Added. Reminders and invoices are automatic.').then(function () { amount.value = ''; add.open = false; });
      } })]);
    box.appendChild(list); box.appendChild(add);
    draw();
    return box;
  }
  var SERVICE_PRESETS = [['Dedicated database', 'monthly'], ['Custom system hosting and care', 'monthly'], ['Customer accounts (Standard Store)', 'yearly'], ['Website care plan', 'monthly']];

  // ===================== Playbook: what to do when the unexpected happens =====================
  function renderPlaybook(view) {
    view.appendChild(el('p', { class: 'admin-intro', text: 'What to do when something unexpected comes up: what to check, the steps, and a ready WhatsApp reply. The admin assistant knows all of these too (ask it, e.g. "a customer says their site is down").' }));
    var search = el('input', { type: 'search', placeholder: 'Search: refund, domain, down, discount, app…', 'aria-label': 'Search the playbook', value: state.pbQuery || '' });
    var who = el('input', { placeholder: 'Customer’s first name (for the replies)', 'aria-label': 'Customer first name', value: state.pbName || '' });
    var list = el('div'), policyBox = el('div');
    view.appendChild(el('div', { class: 'admin-card' }, [search, who]));
    if (!isOwner()) view.appendChild(el('p', { class: 'admin-hint admin-callout', text: 'Some steps need the owner (refunds, discounts, prices, invoices, going live, settings, anything about passwords or keys). Do what your account allows, tell the customer the team will get back to them, then tap "Message the owner" in My access.' }));
    view.appendChild(policyBox);
    view.appendChild(list);
    var data = null;
    function fillReply(t) { return String(t || '').replace(/\{name\}/g, (who.value.trim() || 'there')); }
    function draw() {
      if (!data) return;
      var qv = search.value.trim().toLowerCase();
      // Match by words (any word of 3+ letters, ignoring small words), best matches first.
      var STOP = ['the', 'and', 'for', 'not', 'isn', 'can', 'you', 'our', 'my', 'is', 'a', 'to', 'of', 'what', 'how', 'customer', 'customers', 'wants', 'want'];
      var words = qv.split(/[^a-z0-9₦]+/).filter(function (w) { return w.length >= 3 && STOP.indexOf(w) === -1; });
      var score = function (p) {
        if (!qv) return 1;
        var title = p.title.toLowerCase(), hay = (p.title + ' ' + p.group + ' ' + p.check.join(' ') + ' ' + p.steps.join(' ') + ' ' + p.reply).toLowerCase();
        if (hay.indexOf(qv) !== -1) return 100;
        return words.reduce(function (n, w) { var stem = w.replace(/(ing|ed|es|s)$/, ''); return n + (title.indexOf(stem) !== -1 ? 3 : hay.indexOf(stem) !== -1 ? 1 : 0); }, 0);
      };
      list.innerHTML = '';
      var groups = [];
      var shown = data.playbook.map(function (p) { return { p: p, sc: score(p) }; }).filter(function (x) { return x.sc > 0; });
      shown.sort(function (a, b) { return b.sc - a.sc; });
      shown.forEach(function (x) { if (groups.indexOf(x.p.group) === -1) groups.push(x.p.group); });
      if (!groups.length) { list.appendChild(el('p', { class: 'admin-empty', text: 'Nothing found. Ask the admin assistant instead.' })); return; }
      groups.forEach(function (g) {
        list.appendChild(el('h2', { class: 'admin-h2', text: g }));
        shown.filter(function (x) { return x.p.group === g; }).map(function (x) { return x.p; }).forEach(function (p) {
          var d = el('details', { class: 'admin-card pb-item', open: Boolean(qv) }, [el('summary', { text: p.title })]);
          if (p.check.length) { d.appendChild(el('h3', { text: 'Check first' })); d.appendChild(el('ul', { class: 'admin-mini' }, p.check.map(function (t) { return el('li', { text: t }); }))); }
          d.appendChild(el('h3', { text: 'What to do' }));
          d.appendChild(el('ol', { class: 'admin-mini' }, p.steps.map(function (t) { return el('li', { text: t }); })));
          if (p.reply) {
            var rep = el('p', { class: 'mk-caption', text: fillReply(p.reply) });
            d.appendChild(el('h3', { text: 'Ready reply' }));
            d.appendChild(rep);
            d.appendChild(el('div', { class: 'admin-actions' }, [
              el('button', { class: 'admin-btn', type: 'button', text: 'Copy reply', onclick: function (e) { copyText(fillReply(p.reply), 'Reply', e.currentTarget); } }),
              el('a', { class: 'admin-btn admin-btn--wa', target: '_blank', rel: 'noopener', text: 'Open in WhatsApp', href: 'https://wa.me/?text=' + encodeURIComponent(fillReply(p.reply)) })
            ]));
            if (/\{[a-z_]+\}/.test(fillReply(p.reply))) d.appendChild(el('p', { class: 'admin-hint', text: 'Replace the {…} part before sending (e.g. the link from their client card).' }));
          }
          list.appendChild(d);
        });
      });
    }
    search.addEventListener('input', function () { state.pbQuery = search.value; draw(); });
    who.addEventListener('input', function () { state.pbName = who.value; draw(); });
    api('POST', { action: 'mk_playbook' }).then(function (j) {
      data = j;
      policyBox.appendChild(el('details', { class: 'admin-card' }, [el('summary', { text: 'Your policies (also on the Terms page and known by both assistants)' }),
        el('ul', { class: 'admin-mini' }, [['Instalments', j.policy.instalments], ['Discounts', j.policy.discounts], ['Quiet customers', j.policy.quiet], ['What we don’t build', j.policy.wontBuild]].map(function (x) {
          return el('li', null, [el('b', { text: x[0] + ': ' }), x[1]]);
        }))]));
      draw();
    }).catch(fail);
  }

  // ===================== Staff: Settings → Staff (owner) and My access (staff) =====================
  var PERM_INFO = {
    customers: ['Customers', 'Add customers, update details, status (not Won), follow-up dates and notes; answer website questions; reviews'],
    changes: ['Change requests', 'Change requests (incl. Do it with AI and previews), send customers their Manage link, visitor reports'],
    marketing: ['Marketing', 'Ready ads, picture and video maker, AI captions, showcase, referrals'],
    money: ['Money', 'Quotes, invoices, receipts, payments, Won status, renewals, monthly/yearly services, ad spend'],
    build: ['Build and publish', 'Website text, AI design, previews, project stage, go live, publish, pause, restore']
  };
  var PERM_PRESETS = [['designer', 'Designer (only their own orders)', ['build'], true], ['support', 'Customer support', ['customers', 'changes', 'marketing'], true], ['manager', 'Manager (everything except settings)', ['customers', 'changes', 'marketing', 'money', 'build']], ['marketing', 'Marketing only', ['marketing']]];
  function ownerWa() { return String((state.settings && state.settings.owner_whatsapp) || '2348112999073').replace(/\D/g, ''); }
  function staffSettings(view) {
    var card = el('div', { class: 'admin-card admin-settings' }, [el('h2', { text: 'Staff accounts' }),
      el('p', { class: 'admin-hint', text: 'Give someone their own login with limited access (for example while you’re away). They log in at sirraddo.com.ng/staff (their own login page, not yours) with their username and a temporary password, then choose their own. Settings, offers, emails, backups, staff and deleting stay yours only. Everything they change is listed below.' })]);
    var name = el('input', { placeholder: 'Their name', maxlength: 80 });
    var uname = el('input', { placeholder: 'e.g. tunde', autocapitalize: 'none', spellcheck: 'false', maxlength: 60 });
    var unameTouched = false;
    uname.addEventListener('input', function () { unameTouched = true; });
    name.addEventListener('input', function () { if (!unameTouched) uname.value = String(name.value.trim().split(/\s+/)[0] || '').toLowerCase().replace(/[^a-z0-9._-]/g, ''); });
    var phone = el('input', { placeholder: 'Their WhatsApp number', inputmode: 'tel' });
    var preset = select(PERM_PRESETS.map(function (p) { return [p[0], p[1]]; }), 'support', { 'aria-label': 'Role' });
    var boxes = {};
    var perms = el('div', { class: 'perm-list' }, Object.keys(PERM_INFO).map(function (k) {
      boxes[k] = el('input', { type: 'checkbox' });
      return el('label', null, [boxes[k], el('span', null, [el('b', { text: PERM_INFO[k][0] }), ' · ' + PERM_INFO[k][1]])]);
    }));
    var email = el('input', { type: 'email', placeholder: 'For the invite (optional)' }), own = el('input', { type: 'checkbox' }), comm = el('input', { inputmode: 'numeric', placeholder: 'e.g. 1500' });
    function setPreset() { var p = PERM_PRESETS.filter(function (x) { return x[0] === preset.value; })[0]; Object.keys(boxes).forEach(function (k) { boxes[k].checked = p[2].indexOf(k) !== -1; }); own.checked = Boolean(p[3]); }
    preset.addEventListener('change', setPreset); setPreset();
    var shown = el('div');
    var owa = el('input', { value: (state.settings && state.settings.owner_whatsapp) || '2348112999073', inputmode: 'tel' });
    [field('Name', name), field('Username', uname, 'What they type to log in (letters and numbers; an email address works too). Must be different for each person.'), field('WhatsApp', phone), field('Role', preset, 'Start from a role, then tick or untick'), perms].forEach(function (x) { card.appendChild(x); });
    function showPassword(st, password, days) {
      shown.innerHTML = '';
      var url = location.origin + '/staff';
      var msg = 'Hello ' + st.name.split(' ')[0] + ', here is your SIRRADDO admin login.\nPage: ' + url + '\nUsername: ' + st.username + '\nTemporary password: ' + password + '\nIt works for ' + (days || 3) + ' days. When you log in, you\u2019ll choose your own password. Keep it private. Then open "My access" to see what you can do.';
      var num = String(st.phone || '').replace(/\D/g, '').replace(/^0/, '234');
      shown.appendChild(el('div', { class: 'admin-card' }, [el('h3', { text: 'Login for ' + st.name }), el('p', { class: 'admin-meta', text: 'Username: ' + st.username }),
        el('p', { class: 'admin-label', text: 'Temporary password (shown once)' }), el('p', { class: 'staff-pass', text: password }),
        el('p', { class: 'admin-hint', text: 'Send it privately on WhatsApp. It works for ' + (days || 3) + ' days; they must choose their own password when they first log in. You can\u2019t see it again: use "Reset password" if it\u2019s lost.' }),
        el('div', { class: 'admin-actions' }, [
          el('button', { class: 'admin-btn', type: 'button', text: 'Copy password', onclick: function (e) { copyText(password, 'Password', e.currentTarget); } }),
          num ? el('a', { class: 'admin-btn admin-btn--wa', href: 'https://wa.me/' + num + '?text=' + encodeURIComponent(msg), target: '_blank', rel: 'noopener', text: 'Send login on WhatsApp' }) : null])]));
      shown.scrollIntoView({ behavior: 'smooth' });
    }
    card.appendChild(field('Email', email, 'For "Invite by email": they get a private link to choose their own password.'));
    card.appendChild(el('label', { class: 'admin-check' }, [own, ' Only sees orders assigned to them (and never payments, other staff or settings unless ticked above)']));
    card.appendChild(field('Commission per job (₦, optional)', comm, 'Filled in when you assign them an order; you can change it per order. Shown in the team report.'));
    function staffBody(invite) { return { name: name.value, username: uname.value, phone: phone.value, email: email.value, role: (PERM_PRESETS.filter(function (x) { return x[0] === preset.value; })[0] || [])[1] || '', assigned_only: own.checked, commission_default: comm.value, invite: invite, perms: Object.keys(boxes).filter(function (k) { return boxes[k].checked; }) }; }
    card.appendChild(el('div', { class: 'admin-actions' }, [
      el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: '✉️ Invite by email', onclick: function () {
        api('POST', { action: 'staff_add', staff: staffBody(true) }).then(function (j) {
          name.value = phone.value = uname.value = email.value = comm.value = ''; unameTouched = false;
          flash(j.emailed ? 'Invite emailed' : 'Added: copy the invite link');
          shown.innerHTML = ''; shown.appendChild(el('div', { class: 'admin-card' }, [el('h3', { text: 'Invite for ' + j.staff.name }), el('p', { class: 'admin-meta', text: (j.emailed ? 'Emailed to ' + j.staff.email + '. ' : '') + 'Private link (works once, 3 days):' }), el('p', { class: 'staff-pass', text: j.invite_link }),
            el('button', { class: 'admin-btn', type: 'button', text: 'Copy link', onclick: function (e) { copyText(j.invite_link, 'Invite link', e.currentTarget); } })]));
          drawList(j.staff_list);
        }).catch(fail);
      } }),
      el('button', { class: 'admin-btn', type: 'button', text: 'Add with a temporary password (WhatsApp)', onclick: function () {
        api('POST', { action: 'staff_add', staff: staffBody(false) })
          .then(function (j) { name.value = phone.value = uname.value = email.value = comm.value = ''; unameTouched = false; flash('Staff added'); showPassword(j.staff, j.password, j.temp_days); drawList(j.staff_list); }).catch(fail);
      } })]));
    card.appendChild(shown);
    card.appendChild(field('Your WhatsApp (staff tap "Message the owner")', owa));
    card.appendChild(el('button', { class: 'admin-btn', type: 'button', text: 'Save number', onclick: function () {
      api('POST', { action: 'settings', settings: { owner_whatsapp: owa.value.replace(/\D/g, '').replace(/^0/, '234') } }).then(function (j) { state.settings = j.settings; flash('Saved'); }).catch(fail);
    } }));
    view.appendChild(card);
    view.appendChild(awayCard());
    var listBox = el('div'), logBox = el('div');
    view.appendChild(el('h2', { class: 'admin-h2', text: 'Staff' })); view.appendChild(listBox);
    view.appendChild(teamReportCard(false));
    view.appendChild(el('h2', { class: 'admin-h2', text: 'What staff did (latest first)' })); view.appendChild(logBox);
    function drawList(list) {
      listBox.innerHTML = '';
      if (!list.length) { listBox.appendChild(el('p', { class: 'admin-empty', text: 'No staff yet.' })); return; }
      list.forEach(function (st) {
        var cb = {};
        var c = el('div', { class: 'admin-card' }, [el('h3', { text: st.name + (st.active ? '' : ' (switched off)') }),
          el('p', { class: 'admin-meta', text: (st.role ? st.role + ' · ' : '') + 'Username: ' + st.username + ' · #' + st.id + ' · ' + (st.phone || 'no number') + (st.email ? ' · ' + st.email : '') + ' · last seen ' + (st.last_seen_at ? when(st.last_seen_at) : 'never') + (st.invited ? ' · invite not used yet' : '') }),
          st.must_change ? el('p', { class: 'admin-meta' }, [badge(st.temp_expires && Date.parse(st.temp_expires) < Date.now() ? 'Temporary password expired' : 'Waiting to choose their password', st.temp_expires && Date.parse(st.temp_expires) < Date.now() ? 'is-due' : 'is-new'),
            st.temp_expires && Date.parse(st.temp_expires) >= Date.now() ? ' Temporary password works until ' + when(st.temp_expires) : ' Tap "Reset password" to send a new one.']) : null]);
        c.appendChild(el('div', { class: 'perm-list' }, Object.keys(PERM_INFO).map(function (k) {
          cb[k] = el('input', { type: 'checkbox' }); cb[k].checked = st.perms.indexOf(k) !== -1;
          cb[k].addEventListener('change', function () {
            api('POST', { action: 'staff_update', staff_id: st.id, staff: { perms: Object.keys(cb).filter(function (x) { return cb[x].checked; }) } }).then(function (j) { flash('Access updated'); drawList(j.staff); }).catch(fail);
          });
          return el('label', null, [cb[k], el('span', { text: PERM_INFO[k][0] })]);
        })));
        var ownBox = el('input', { type: 'checkbox' }); ownBox.checked = st.assigned_only;
        ownBox.addEventListener('change', function () { api('POST', { action: 'staff_update', staff_id: st.id, staff: { assigned_only: ownBox.checked } }).then(function (j) { flash(ownBox.checked ? 'Now sees only their own orders' : 'Now sees all orders their access allows'); drawList(j.staff); }).catch(fail); });
        var cIn = el('input', { value: st.commission_default || '', inputmode: 'numeric', placeholder: '₦ per job', 'aria-label': 'Commission per job' });
        c.appendChild(el('label', { class: 'admin-check' }, [ownBox, ' Only sees orders assigned to them']));
        c.appendChild(el('div', { class: 'admin-actions' }, [cIn, el('button', { class: 'admin-btn', type: 'button', text: 'Save commission', onclick: function () { api('POST', { action: 'staff_update', staff_id: st.id, staff: { commission_default: cIn.value } }).then(function (j) { flash('Saved'); drawList(j.staff); }).catch(fail); } }),
          st.email ? el('button', { class: 'admin-btn', type: 'button', text: 'Send invite again', onclick: function () { api('POST', { action: 'staff_invite', staff_id: st.id }).then(function (j) { flash(j.emailed ? 'Invite emailed' : 'Invite link copied'); copyText(j.link, 'Invite link'); }).catch(fail); } }) : null]));
        c.appendChild(el('div', { class: 'admin-actions' }, [
          el('button', { class: 'admin-btn', type: 'button', text: st.active ? 'Switch off' : 'Switch on', onclick: function () {
            api('POST', { action: 'staff_update', staff_id: st.id, staff: { active: !st.active } }).then(function (j) { flash(st.active ? 'Switched off: they are logged out' : 'Switched on'); drawList(j.staff); }).catch(fail);
          } }),
          el('button', { class: 'admin-btn', type: 'button', text: 'Change username', onclick: function () {
            var u = window.prompt('New username for ' + st.name + ' (they log in with it at /staff):', st.username);
            if (!u || u === st.username) return;
            api('POST', { action: 'staff_update', staff_id: st.id, staff: { username: u } }).then(function (j) { flash('Username changed. Tell them on WhatsApp.'); drawList(j.staff); }).catch(fail);
          } }),
          el('button', { class: 'admin-btn', type: 'button', text: 'Reset password', onclick: function () {
            if (!window.confirm('Reset ' + st.name + '\u2019s password? They get a temporary one (send it on WhatsApp), are logged out everywhere, and must choose a new password when they log in.')) return;
            api('POST', { action: 'staff_reset', staff_id: st.id }).then(function (j) { showPassword(j.staff, j.password, j.temp_days); drawList(j.staff_list); }).catch(fail);
          } }),
          el('button', { class: 'admin-btn admin-btn--danger', type: 'button', text: 'Remove', onclick: function () {
            if (!window.confirm('Remove ' + st.name + '? Their login stops working. (What they did stays in the list below.)')) return;
            api('POST', { action: 'staff_delete', staff_id: st.id }).then(function (j) { flash('Removed'); drawList(j.staff); }).catch(fail);
          } })
        ]));
        listBox.appendChild(c);
      });
    }
    api('POST', { action: 'staff_list' }).then(function (j) {
      drawList(j.staff);
      logBox.appendChild(j.log.length ? el('ul', { class: 'admin-mini' }, j.log.map(function (l) {
        return el('li', null, [el('b', { text: l.staff_name }), ' · ' + l.what + (l.customer ? ' · ' + l.customer : '') + ' · ' + when(l.at)]);
      })) : el('p', { class: 'admin-empty', text: 'Nothing yet.' }));
    }).catch(fail);
  }

  // 👥 Team report: per person, jobs completed in the month and commission (staff see their own).
  function teamReportCard(mine) {
    var card = el('div', { class: 'admin-card admin-settings' }, [el('h2', { text: mine ? '🧾 My jobs' : '👥 Team report' })]);
    var month = el('input', { type: 'month', value: todayNg().slice(0, 7) }), out = el('div');
    card.appendChild(field('Month', month)); card.appendChild(out);
    function draw() {
      api('POST', { action: mine ? 'my_team_report' : 'team_report', month: month.value }).then(function (j) {
        out.textContent = '';
        if (!j.staff.length) { out.appendChild(el('p', { class: 'admin-empty', text: 'No team yet.' })); return; }
        j.staff.forEach(function (st) {
          out.appendChild(el('details', { class: 'admin-fold' }, [el('summary', { text: st.name + ' · ' + st.completed + ' done · ' + st.open + ' open · commission ' + naira(st.commission) }),
            el('div', null, st.jobs.map(function (x) { return el('p', { class: 'admin-meta', text: x.done + ' · ' + x.ref + ' · ' + x.service + ' · ' + x.customer + ' · ' + naira(x.commission) }); }))]));
        });
        if (!mine) {
          out.appendChild(el('p', { class: 'admin-meta', text: 'Total commission for ' + j.month + ': ' + naira(j.total_commission) }));
          out.appendChild(el('button', { class: 'admin-btn', type: 'button', text: '⬇ CSV', onclick: function () {
            var rows = [['Person', 'Order', 'Service', 'Customer', 'Done', 'Commission']];
            j.staff.forEach(function (st) { st.jobs.forEach(function (x) { rows.push([st.name, x.ref, x.service, x.customer, x.done, x.commission]); }); });
            saveText('sirraddo-team-' + j.month + '.csv', rows.map(function (r) { return r.map(function (v) { v = String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(','); }).join('\n') + '\n');
          } }));
        }
      }).catch(fail);
    }
    month.addEventListener('change', draw); draw();
    return card;
  }
  // 👤 Assign an order to a team member, with the commission for this job.
  function assignBox(r) {
    if (!(isOwner() || canDo('money')) || !(state.team || []).length) return null;
    var sel = select([['', '— nobody —']].concat(state.team.map(function (t) { return [String(t.id), t.name + (t.role ? ' (' + t.role.split(' (')[0] + ')' : '')]; })), r.assigned_to ? String(r.assigned_to) : '');
    var com = el('input', { value: r.desk && r.desk.commission ? r.desk.commission : '', inputmode: 'numeric', placeholder: 'Commission ₦', 'aria-label': 'Commission for this job' });
    sel.addEventListener('change', function () { var t = state.team.filter(function (x) { return String(x.id) === sel.value; })[0]; if (t && !com.value) com.value = t.commission_default || ''; });
    return el('div', { class: 'admin-actions assign-row' }, [el('span', { text: '👤' }), sel, com, el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: 'Assign', onclick: function () {
      api('POST', { action: 'assign', id: r.id, staff_id: sel.value ? Number(sel.value) : null, commission: com.value }).then(function (j) { replaceRequest(j.row); flash(sel.value ? 'Assigned' : 'Unassigned'); render(); }).catch(fail);
    } })]);
  }

  // 💹 Costs and profit on one order (money received minus costs). Typed costs + worked-out commission, printing, Paystack fees.
  var COST_LABELS = { printing: 'Printing', ad_spend: 'Ad spend for this order', freelancer: 'Freelancer', commission: 'Commission', payment_fee: 'Payment fees', materials: 'Materials', other: 'Other' };
  function profitBox(r) {
    if (!canDo('money') || !(r.payments || []).length && !(r.desk && (r.desk.costs || []).length)) return null;
    var wrap = el('details', { class: 'profit-box' }, [el('summary', { text: '💹 Costs & profit' })]);
    var out = el('div'); wrap.appendChild(out);
    var loaded = false;
    wrap.addEventListener('toggle', function () { if (wrap.open && !loaded) { loaded = true; load(); } });
    function draw(p) {
      out.textContent = '';
      out.appendChild(el('p', { class: 'admin-meta', text: 'Money in ' + naira(p.income) + (p.refunded ? ' (after ' + naira(p.refunded) + ' refunded)' : '') + ' − costs ' + naira(p.total_costs) + ' = ' }, []));
      out.appendChild(el('p', { class: 'profit-line ' + (p.profit < 0 ? 'acc-neg' : ''), text: (p.profit < 0 ? 'Loss ' : 'Profit ') + naira(p.profit) + (p.margin != null ? ' (' + p.margin + '%)' : '') }));
      p.costs.filter(function (c) { return c.auto; }).forEach(function (c) { out.appendChild(el('p', { class: 'admin-meta', text: '• ' + c.label + ' ' + naira(c.amount) + ' — ' + c.note + ' (type your own below to replace it)' })); });
      var rows = el('div');
      function addRow(c) {
        var t = select(Object.keys(COST_LABELS).map(function (k) { return [k, COST_LABELS[k]]; }), c.type || 'printing');
        var a = el('input', { value: c.amount || '', inputmode: 'numeric', placeholder: '₦', 'aria-label': 'Amount' });
        var n = el('input', { value: c.note || '', placeholder: 'Note (optional)', 'aria-label': 'Note' });
        var row = el('div', { class: 'cost-row' }, [t, a, n, el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '✕', 'aria-label': 'Remove', onclick: function () { row.remove(); } })]);
        row._get = function () { return { type: t.value, amount: a.value, note: n.value }; };
        rows.appendChild(row);
      }
      ((r.desk && r.desk.costs) || []).forEach(addRow);
      out.appendChild(el('p', { class: 'admin-hint', text: 'Your costs on this order (what you paid out for it):' }));
      out.appendChild(rows);
      out.appendChild(el('div', { class: 'admin-actions' }, [
        el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '+ Add a cost', onclick: function () { addRow({}); } }),
        el('button', { class: 'admin-btn admin-btn--small admin-btn--primary', type: 'button', text: 'Save costs', onclick: function () {
          var costs = Array.prototype.map.call(rows.children, function (x) { return x._get(); }).filter(function (c) { return String(c.amount).trim(); });
          api('POST', { action: 'acc_costs', id: r.id, costs: costs }).then(function (j) { replaceRequest(j.row); r = j.row; flash('Costs saved'); draw(j.profit); }).catch(fail);
        } })]));
    }
    function load() { api('POST', { action: 'acc_order_profit', id: r.id }).then(function (j) { draw(j.profit); }).catch(fail); }
    return wrap;
  }

  // 🟢 Uptime: every live website (and ours) checked every 5 minutes; email alert when down and when back.
  function uptimeCard() {
    var card = el('details', { class: 'admin-card uptime-card' }, [el('summary', null, [el('b', { text: '🟢 Uptime' }), el('span', { class: 'admin-meta', text: ' checking…' })])]);
    var body = el('div'); card.appendChild(body);
    var pct = function (v) { return v == null ? '—' : (v >= 99.99 ? '100' : v.toFixed(v >= 99 ? 2 : 1)) + '%'; };
    function draw(sites) {
      body.textContent = '';
      var down = sites.filter(function (s) { return !s.up && !s.paused; });
      card.querySelector('summary .admin-meta').textContent = !sites.length ? ' starts within 5 minutes' : down.length ? ' ' + down.length + ' down now' : ' all ' + sites.length + ' up';
      if (down.length) card.open = true;
      body.appendChild(el('p', { class: 'admin-hint', text: 'Each live website is opened every 5 minutes. After 2 failed checks in a row you get an email, and another when it is back. Care-plan customers get their monthly uptime by email on the 1st.' }));
      sites.forEach(function (s) {
        var row = el('div', { class: 'uptime-row' + (s.paused ? ' is-paused' : !s.up ? ' is-down' : '') }, [
          el('span', { class: 'uptime-dot', text: s.paused ? '⏸' : s.up ? '🟢' : '🔴' }),
          el('div', null, [el('b', { text: s.name + (s.ref ? ' · ' + s.ref : '') }), el('div', { class: 'admin-meta', text: (s.up ? 'Up' : 'Down: ' + (s.last_status || '')) + ' · 24 h ' + pct(s.day) + ' · 30 days ' + pct(s.month) }),
            s.incidents.length ? el('div', { class: 'admin-meta', text: 'Recent: ' + s.incidents.map(function (x) { return niceDay(String(x.from).slice(0, 10)) + ' ' + (x.ongoing ? '(now)' : x.minutes + ' min'); }).join(' · ') }) : null]),
          isOwner() ? el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: s.paused ? 'Resume' : 'Pause', onclick: function () { api('POST', { action: 'uptime_pause', site: s.site, paused: !s.paused }).then(function (j) { draw(j.sites); }).catch(fail); } }) : null]);
        body.appendChild(row);
      });
      if (isOwner()) body.appendChild(el('button', { class: 'admin-btn', type: 'button', text: 'Check all now', onclick: function (e) { var b = e.currentTarget; b.disabled = true; api('POST', { action: 'uptime_now' }).then(function (j) { draw(j.sites); flash('Checked'); }).catch(fail).then(function () { b.disabled = false; }); } }));
    }
    api('POST', { action: 'uptime_list' }).then(function (j) { draw(j.sites); }).catch(function () { card.querySelector('summary .admin-meta').textContent = ''; });
    return card;
  }

  // 🆕 New product requests: clients send them from their Manage link / My Store. Nothing goes live by itself:
  // set the fee (₦0 = free) → they get a payment link → Add to website (you can correct the words first).
  function productRequestsCard() {
    var card = el('details', { class: 'admin-card admin-settings preq-card' }, [el('summary', null, [el('b', { text: '🆕 New product requests' }), el('span', { class: 'admin-meta', text: ' loading…' })])]);
    var st = state.preqStatus || 'open';
    var out = el('div');
    card.appendChild(el('div', { class: 'admin-tabs admin-subtabs' }, [['open', 'Open'], ['done', 'Done'], ['all', 'All']].map(function (t) { return el('button', { type: 'button', 'aria-pressed': String(t[0] === st), text: t[1], onclick: function () { state.preqStatus = t[0]; st = t[0]; load(); } }); })));
    card.appendChild(out);
    var naira = function (n) { return '₦' + Number(n || 0).toLocaleString('en-NG'); };
    var feeBox = el('div');
    card.appendChild(feeBox);
    function drawFee(j) {
      feeBox.textContent = '';
      if (!isOwner()) return;
      var f = el('input', { type: 'number', min: '0', step: '100', inputmode: 'numeric', value: j.defaultFee === '' ? '' : String(j.defaultFee), placeholder: 'e.g. 1000', 'aria-label': 'Standard fee per product' });
      feeBox.appendChild(el('div', { class: 'admin-grid preq-fee' }, [field('Your standard fee per product (₦)', f, 'Fills the fee box on each request; you can still change it. Empty = type it each time.'),
        el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn', type: 'button', text: 'Save fee', onclick: function () { api('POST', { action: 'preq_fee', fee: f.value, status: st }).then(function (j2) { flash('Standard fee saved'); draw(j2); }).catch(fail); } })])]));
    }
    function draw(j) {
      out.textContent = '';
      drawFee(j);
      var c = j.counts || {}, waiting = (c['new'] || 0) + (c.paid || 0);
      card.querySelector('summary .admin-meta').textContent = waiting ? ' ' + (c['new'] || 0) + ' new · ' + (c.paid || 0) + ' paid, ready to add · ' + (c.quoted || 0) + ' waiting for payment' : (c.quoted ? ' ' + c.quoted + ' waiting for payment' : ' none waiting');
      if (waiting) card.open = true;
      if (!j.requests.length) { out.appendChild(el('p', { class: 'admin-empty', text: 'Nothing here. Clients send new products from their Manage link or My Store; you set the fee and add them.' })); return; }
      j.requests.forEach(function (x) {
        var box = el('div', { class: 'preq is-' + x.status });
        box.appendChild(el('div', { class: 'admin-meta', text: x.client + ' · ' + x.ref + ' · ' + new Date(x.created_at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) + (x.by_name ? ' · from ' + x.by_name : '') }));
        box.appendChild(el('b', { text: x.statusText + (x.fee != null && x.status !== 'new' ? ' · ' + (x.fee ? naira(x.fee) : 'free') : '') }));
        if (x.photos.length) box.appendChild(el('div', { class: 'preq-ph' }, x.photos.map(function (p) { return el('a', { href: p.large, target: '_blank', rel: 'noopener' }, [el('img', { src: p.thumb, alt: x.name, loading: 'lazy' })]); })));
        var nm = el('input', { value: x.name, 'aria-label': 'Name' }), pr = el('input', { value: x.price, 'aria-label': 'Price', placeholder: 'Price (optional)' }), de = el('textarea', { rows: 2, 'aria-label': 'Description', placeholder: 'Description' }), ca = el('input', { value: x.category, 'aria-label': 'Category', placeholder: 'Category (stores)' });
        de.value = x.details || '';
        var editable = x.status !== 'added' && x.status !== 'declined';
        [nm, pr, de, ca].forEach(function (f) { f.disabled = !editable; });
        box.appendChild(field('Name', nm)); box.appendChild(field('Price' + (x.price_note ? ' (' + x.price_note + ')' : ''), pr)); box.appendChild(field('Description', de)); box.appendChild(field('Category', ca));
        if (x.note) box.appendChild(el('p', { class: 'admin-meta', text: 'Note: ' + x.note }));
        if (editable) {
          var fee = el('input', { type: 'number', min: '0', step: '100', inputmode: 'numeric', value: x.fee != null ? String(x.fee) : j.defaultFee !== '' && j.defaultFee != null ? String(j.defaultFee) : '', placeholder: 'e.g. 1000 (0 = free)', 'aria-label': 'Fee in naira' });
          var note = el('input', { placeholder: 'Note for the client (optional)', 'aria-label': 'Note' });
          var acts = el('div', { class: 'admin-actions' });
          if (x.status === 'new' || x.status === 'quoted') {
            box.appendChild(field('Your fee (₦)', fee)); box.appendChild(field('Note', note));
            acts.appendChild(el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: x.status === 'quoted' ? 'Update fee & resend link' : 'Send fee & payment link', onclick: function () {
              if (fee.value === '') { flash('Type the fee first (0 = free)'); return; }
              api('POST', { action: 'preq_quote', id: x.id, fee: Number(fee.value), note: note.value, status: st }).then(function (j2) { flash(Number(fee.value) ? (j2.emailed ? 'Payment link emailed' : 'Fee set. No email on file: send the link on WhatsApp') : 'Marked free: ready to add'); if (j2.link && !j2.emailed) { try { navigator.clipboard.writeText(j2.link); flash('Payment link copied: paste it on WhatsApp'); } catch (e) {} } draw(j2); }).catch(fail);
            } }));
          }
          acts.appendChild(el('button', { class: 'admin-btn' + (x.status === 'paid' ? ' admin-btn--primary' : ''), type: 'button', text: '＋ Add to website' + (x.status === 'paid' ? '' : ' (not paid yet)'), onclick: function () {
            if (x.status !== 'paid' && !confirm('This one is not paid yet. Add it to their website anyway?')) return;
            api('POST', { action: 'preq_add', id: x.id, edits: { name: nm.value, price: pr.value, details: de.value, category: ca.value }, status: st }).then(function (j2) { flash('Added · website ' + j2.live + (j2.emailed ? ' · client emailed' : '')); draw(j2); }).catch(fail);
          } }));
          acts.appendChild(el('button', { class: 'admin-btn', type: 'button', text: 'Decline', onclick: function () {
            var why = prompt('Why? (sent to the client; leave empty for no reason)', ''); if (why === null) return;
            api('POST', { action: 'preq_decline', id: x.id, note: why, status: st }).then(function (j2) { flash('Declined' + (j2.emailed ? ' · client emailed' : '')); draw(j2); }).catch(fail);
          } }));
          box.appendChild(acts);
        }
        out.appendChild(box);
      });
    }
    function load() { api('POST', { action: 'preq_list', status: st }).then(draw).catch(fail); }
    load();
    return card;
  }

  // 🎫 Support tickets from customers' order pages: reply (they get an email), mark solved, reopen.
  function ticketsCard() {
    var card = el('div', { class: 'admin-card admin-settings' }, [el('h2', { text: '🎫 Support tickets' })]);
    var st = state.tkStatus || 'open';
    var bar = el('div', { class: 'admin-tabs admin-subtabs' }, [['open', 'Open'], ['closed', 'Solved'], ['all', 'All']].map(function (t) { return el('button', { type: 'button', 'aria-pressed': String(t[0] === st), text: t[1], onclick: function () { state.tkStatus = t[0]; render(); } }); }));
    card.appendChild(bar);
    var out = el('div'); card.appendChild(out);
    function draw(j) {
      out.textContent = '';
      card.querySelector('h2').textContent = '🎫 Support tickets' + (j.counts.waiting ? ' (' + j.counts.waiting + ' waiting for you)' : '');
      if (!j.tickets.length) { out.appendChild(el('p', { class: 'admin-empty', text: st === 'open' ? 'No open tickets. Customers open one from "Need help?" on their order tracking page.' : 'Nothing here.' })); return; }
      j.tickets.forEach(function (t) {
        var d = el('details', { class: 'tk-item' + (t.status === 'open' && t.waiting_on === 'us' ? ' is-waiting' : '') }, [el('summary', null, [el('b', { text: t.no + ' · ' + t.subject }), el('div', { class: 'admin-meta', text: (t.business || t.name) + ' · ' + t.ref + ' · ' + (t.status === 'closed' ? 'Solved' : t.waiting_on === 'us' ? '⏳ Waiting for you' : 'Waiting for customer') + ' · ' + new Date(t.updated_at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) })])]);
        d.open = t.status === 'open' && t.waiting_on === 'us';
        t.messages.forEach(function (m) { d.appendChild(el('p', { class: 'tk-msg' + (m.from_customer ? '' : ' is-us') }, [el('span', { class: 'admin-meta', text: (m.from_customer ? (m.by_name || 'Customer') : (m.by_name || 'SIRRADDO')) + ' · ' + new Date(m.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) }), el('br'), m.text])); });
        var ta = el('textarea', { rows: 3, placeholder: 'Your reply (the customer gets it by email and on their order page)', 'aria-label': 'Reply' });
        d.appendChild(ta);
        function send(close) { if (!ta.value.trim() && !close) return; api('POST', { action: 'tk_reply', id: t.id, text: ta.value, close: close, status: st }).then(function (j2) { flash(close ? 'Sent and marked solved' : 'Reply sent' + (j2.emailed ? ' (emailed)' : '')); draw(j2); }).catch(fail); }
        d.appendChild(el('div', { class: 'admin-actions' }, [
          el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'Send reply', onclick: function () { send(false); } }),
          t.status === 'open' ? el('button', { class: 'admin-btn', type: 'button', text: ta.value ? 'Send & mark solved' : '✓ Mark solved', onclick: function () { if (ta.value.trim()) send(true); else api('POST', { action: 'tk_status', id: t.id, to: 'closed', status: st }).then(draw).catch(fail); } })
            : el('button', { class: 'admin-btn', type: 'button', text: 'Reopen', onclick: function () { api('POST', { action: 'tk_status', id: t.id, to: 'open', status: st }).then(draw).catch(fail); } })]));
        out.appendChild(d);
      });
    }
    api('POST', { action: 'tk_list', status: st }).then(draw).catch(fail);
    return card;
  }

  // ➕ Add a question to the FAQ (from Questions), or ✨ let the Assistant write the entry first.
  function askAssistantFaq(text) {
    state.asstPrefill = 'Customers keep asking: "' + text + '". Write the FAQ entry for me (Question, Answer, Common).';
    setTab('assistant');
  }
  function faqAddBox(qq) {
    var wrap = el('div', { class: 'admin-actions' });
    var open = el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '➕ Add to FAQ', onclick: function () {
      wrap.textContent = '';
      var qi = el('input', { value: qq.question, 'aria-label': 'Question' }), a = el('textarea', { rows: 3, placeholder: 'Answer (short and plain)', 'aria-label': 'Answer' });
      var common = el('input', { type: 'checkbox' });
      var box = el('div', { class: 'faq-edit' }, [field('Question', qi), field('Answer', a), el('label', { class: 'admin-check' }, [common, ' Common (show under the order forms)']),
        el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'Save to FAQ', onclick: function () {
          api('POST', { action: 'faq_add', q: qi.value, a: a.value, common: common.checked, question_id: qq.id }).then(function () { qq.resolved = true; flash('Added to the FAQ'); render(); }).catch(fail);
        } }), el('button', { class: 'admin-btn', type: 'button', text: '✨ Ask the Assistant', onclick: function () { askAssistantFaq(qi.value); } })])]);
      wrap.appendChild(box); a.focus();
    } });
    wrap.appendChild(open);
    wrap.appendChild(el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '✨ Ask the Assistant', onclick: function () { askAssistantFaq(qq.question); } }));
    return wrap;
  }

  // ❓ FAQ: shown at /help; ticked "Common" ones also appear on the order forms.
  function faqCard() {
    var card = el('div', { class: 'admin-card admin-settings' }, [el('h2', { text: '❓ FAQ' }),
      el('p', { class: 'admin-hint' }, ['Shown on ', el('a', { href: '/help', target: '_blank', rel: 'noopener', text: '/help' }), '. The website chat answers from this list too. Tick "Common" for up to 5 that show under the order forms. Plain text; links starting with https:// become clickable. Not sure how to word one? ✨ Ask the Assistant.'])]);
    var rows = el('div'); card.appendChild(rows);
    var info = el('p', { class: 'admin-meta' }); card.appendChild(info);
    function addRow(x) {
      var qq = el('input', { value: x.q || '', placeholder: 'Question', 'aria-label': 'Question' }), a = el('textarea', { rows: 3, placeholder: 'Answer', 'aria-label': 'Answer' }); a.value = x.a || '';
      var on = el('input', { type: 'checkbox' }); on.checked = x.on !== false;
      var common = el('input', { type: 'checkbox' }); common.checked = Boolean(x.common);
      var row = el('div', { class: 'faq-edit' }, [qq, a, el('div', { class: 'admin-actions' }, [el('label', { class: 'admin-check' }, [on, ' Show']), el('label', { class: 'admin-check' }, [common, ' Common']),
        el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '↑', 'aria-label': 'Move up', onclick: function () { if (row.previousSibling) rows.insertBefore(row, row.previousSibling); } }),
        el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '✕', 'aria-label': 'Delete', onclick: function () { if (confirm('Delete this question?')) row.remove(); } })])]);
      row._get = function () { return { q: qq.value, a: a.value, on: on.checked, common: common.checked }; };
      rows.appendChild(row);
    }
    function load(j) { rows.textContent = ''; j.list.forEach(addRow); info.textContent = j.custom ? j.list.length + ' questions (your own list).' : j.list.length + ' questions, taken from the FAQ on the websites page. Save to make the list your own.'; }
    card.appendChild(el('div', { class: 'admin-actions' }, [
      el('button', { class: 'admin-btn', type: 'button', text: '+ Add a question', onclick: function () { addRow({ on: true }); rows.lastChild.querySelector('input').focus(); } }),
      el('button', { class: 'admin-btn', type: 'button', text: '✨ Ask the Assistant to write one', onclick: function () { state.asstPrefill = 'Customers keep asking: "…". Write the FAQ entry for me (Question, Answer, Common).'; setTab('assistant'); } }),
      el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'Save FAQ', onclick: function () { api('POST', { action: 'faq_save', list: Array.prototype.map.call(rows.children, function (r) { return r._get(); }) }).then(function (j) { load(j); flash('FAQ saved'); }).catch(fail); } }),
      el('button', { class: 'admin-btn', type: 'button', text: 'Back to the built-in list', onclick: function () { if (confirm('Replace your FAQ with the built-in one?')) api('POST', { action: 'faq_reset' }).then(load).catch(fail); } })]));
    api('POST', { action: 'faq_get' }).then(load).catch(fail);
    return card;
  }

  // 🖼 Pictures: which picture each design uses and why; change it, re-label a picture, re-run matching.
  var CONF = { high: ['Sure', 'is-won'], medium: ['Fairly sure', ''], low: ['Low confidence', 'is-due'], ask: ['Needs a choice', 'is-due'] };
  function picturesBox(r) {
    if (!canDo('build') || !/^• .+: https?:/m.test(String(r.details || ''))) return null;
    var asks = ((r.desk && r.desk.pictures && r.desk.pictures.designs) || []).filter(function (d) { return !d.manual && (d.confidence === 'low' || d.confidence === 'ask'); }).length;
    var wrap = el('details', { class: 'profit-box pic-box' }, [el('summary', { text: '🖼 Pictures' + (asks ? ' · ' + asks + ' to check' : '') })]);
    var out = el('div'); wrap.appendChild(out);
    var loaded = false;
    wrap.addEventListener('toggle', function () { if (wrap.open && !loaded) { loaded = true; api('POST', { action: 'pic_view', id: r.id }).then(draw).catch(fail); } });
    function keep(j) { r.desk = r.desk || {}; r.desk.pictures = { designs: j.designs, rules: j.rules }; }
    function thumb(url, cls) { return el('img', { class: 'pic-th' + (cls ? ' ' + cls : ''), src: url, alt: '', loading: 'lazy' }); }
    function draw(v) {
      out.textContent = '';
      if (v.note) out.appendChild(el('p', { class: 'admin-warn', text: v.note }));
      out.appendChild(el('p', { class: 'admin-meta', text: 'AI picture labels today: ' + v.usage.used + ' of ' + v.usage.limit + (v.usage.on ? '' : ' (switched off)') }));
      v.designs.forEach(function (d) {
        var c = d.manual ? ['Chosen by hand', 'is-won'] : CONF[d.confidence] || CONF.medium;
        var row = el('div', { class: 'pic-row' }, [d.url ? thumb(d.url) : el('div', { class: 'pic-th pic-none', text: '?' }), el('div', null, [
          el('b', { text: d.title + (d.topic ? ' · ' + d.topic : '') }), el('span', { class: 'admin-badge ' + c[1], text: c[0] }),
          el('div', { class: 'admin-meta', text: (d.label ? 'Picture: ' + d.label + '. ' : '') + (d.why || '') }),
          el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: 'Change picture', onclick: function () { chooser(d, row); } })])]);
        out.appendChild(row);
      });
      out.appendChild(el('h4', { text: 'Labels (tap to correct)' }));
      var grid = el('div', { class: 'pic-grid' });
      v.pictures.forEach(function (p) {
        var sel = select([['', '— not labelled —']].concat(v.labels.map(function (l) { return [l, l]; })), p.label || '');
        sel.addEventListener('change', function () { if (!sel.value) return; api('POST', { action: 'pic_label', id: r.id, url: p.url, label: sel.value }).then(function (j) { flash('Label saved'); draw(j); keep(j); }).catch(fail); });
        grid.appendChild(el('div', { class: 'pic-cell' }, [thumb(p.url), sel, el('small', { class: 'admin-meta', text: (p.description || p.name || '') + (p.score != null ? ' · quality ' + Math.round(p.score * 100) + '%' : '') + (p.manual ? ' · by hand' : '') })]));
      });
      out.appendChild(grid);
      out.appendChild(el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn', type: 'button', text: '↻ Re-run matching', onclick: function (e) { var b = e.currentTarget; b.disabled = true; api('POST', { action: 'pic_rerun', id: r.id }).then(function (j) { flash('Matched again'); draw(j); keep(j); }).catch(fail).then(function () { b.disabled = false; }); } })]));
      function chooser(d, row) {
        var box = el('div', { class: 'pic-choose' }, [el('b', { text: 'Which picture for ' + (d.what || d.title) + '?' })]);
        var g = el('div', { class: 'pic-grid' }), rem = el('input', { type: 'checkbox' });
        v.pictures.filter(function (p) { return ['logo', 'screenshot', 'document'].indexOf(p.label) < 0; }).forEach(function (p) {
          g.appendChild(el('button', { type: 'button', class: 'pic-pick' + (p.url === d.url ? ' on' : ''), 'aria-label': 'Use this picture', onclick: function () {
            api('POST', { action: 'pic_choose', id: r.id, i: d.i, url: p.url, remember: rem.checked }).then(function (j) { flash('Picture chosen'); draw(j); keep(j); }).catch(fail);
          } }, [thumb(p.url)]));
        });
        box.appendChild(g);
        if (d.topic) box.appendChild(el('label', { class: 'admin-check' }, [rem, ' Always use this for ' + d.topic + ' in this order']));
        row.parentNode.insertBefore(box, row.nextSibling);
      }
    }
    return wrap;
  }

  // 🖼 Picture matching limits (AI labels each uploaded picture once).
  function picSettingsCard() {
    var card = el('div', { class: 'admin-card admin-settings' }, [el('h2', { text: '🖼 Picture matching' }),
      el('p', { class: 'admin-hint', text: 'The AI looks at each picture a customer uploads once (all of an order’s pictures in one go) and labels it (cake, drink, logo…), so each design gets the right picture. When it’s off, over the limit or unsure, we ask you or the customer to pick.' })]);
    api('POST', { action: 'pic_settings' }).then(function (j) {
      var on = el('input', { type: 'checkbox' }); on.checked = j.settings.on;
      var daily = el('input', { value: j.settings.daily, inputmode: 'numeric' }), per = el('input', { value: j.settings.per_order, inputmode: 'numeric' });
      card.appendChild(el('label', { class: 'admin-check' }, [on, ' Label pictures with AI']));
      card.appendChild(el('div', { class: 'admin-grid' }, [field('Pictures per day (limit)', daily), field('Pictures per order (most)', per)]));
      card.appendChild(el('p', { class: 'admin-meta', text: 'Used today: ' + j.usage.used + ' of ' + j.usage.limit + '. About ₦1–3 a picture on a paid AI key.' }));
      card.appendChild(el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'Save', onclick: function () { api('POST', { action: 'pic_settings_save', settings: { on: on.checked, daily: daily.value, per_order: per.value } }).then(function () { flash('Saved'); }).catch(fail); } }));
    }).catch(fail);
    return card;
  }

  // 🎞 Presets by occasion and business: what "Animate for me" uses. Each says which words in a brief it suits, the
  // whole-design effect, how lively, how long, and how each kind of part comes in and moves.
  function presetsBox(list) {
    var M = window.SirMotion, box = el('div', { class: 'mo-presets' }), items = list.map(function (p) { return JSON.parse(JSON.stringify(p)); });
    var KIND = { person: '🧑 People photos', food: '🍲 Food photos', product: '🛍 Product photos', place: '🏠 Place photos', photo: '🖼 Other photos', logo: '🔤 Logo', badge: '🏷 Badges', headline: '🅰 Headline', text: '📝 Other words', shape: '◼ Decorations' };
    function opts(obj, cur, none) { var x = el('select', null, [el('option', { value: '', text: none })].concat(Object.keys(obj).map(function (k) { return el('option', { value: k, text: obj[k].label || obj[k] }); }))); x.value = cur || ''; return x; }
    function row(p) {
      var on = el('input', { type: 'checkbox' }); on.checked = !p.off; on.onchange = function () { if (on.checked) delete p.off; else p.off = true; };
      var nm = el('input', { value: p.label }), wd = el('textarea', { rows: '2', text: p.words }), ov = opts(M.OVERLAY, p.overlay, 'None');
      var mv = el('select', null, [['0.6', 'Less movement'], ['1', 'Normal'], ['1.4', 'More movement']].map(function (x) { return el('option', { value: x[0], text: x[1] }); })); mv.value = p.movement <= 0.75 ? '0.6' : p.movement >= 1.25 ? '1.4' : '1';
      var ln = el('input', { value: p.length, inputmode: 'numeric' });
      nm.oninput = function () { p.label = nm.value; }; wd.oninput = function () { p.words = wd.value; }; ov.onchange = function () { p.overlay = ov.value || 'none'; };
      mv.onchange = function () { p.movement = Number(mv.value); }; ln.oninput = function () { p.length = Number(ln.value) || 8; };
      var kinds = el('div', { class: 'admin-grid' }, Object.keys(KIND).map(function (k) {
        var cur = (p.pick || {})[k] || {}, en = opts(M.ENTER, cur.enter, 'Comes in: suggested'), lp = opts(M.LOOP, cur.loop, 'Then: suggested');
        function set() { p.pick = p.pick || {}; var y = {}; if (en.value) y.enter = en.value; if (lp.value) y.loop = lp.value; if (y.enter || y.loop) p.pick[k] = y; else delete p.pick[k]; }
        en.onchange = set; lp.onchange = set;
        return field(KIND[k], el('div', { class: 'mo-pair' }, [en, lp]));
      }));
      var tools = [];
      if (p.builtIn && p.changed) tools.push(el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '↺ Back to the default', onclick: function () { p.reset = true; save(); } }));
      if (!p.builtIn) tools.push(el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '✕ Delete', onclick: function () { if (!confirm('Delete the preset "' + p.label + '"?')) return; items.splice(items.indexOf(p), 1); save(); } }));
      return el('details', { class: 'profit-box' }, [el('summary', { text: p.label + (p.off ? ' (off)' : '') + (p.builtIn ? '' : ' (yours)') }),
        el('label', { class: 'admin-check' }, [on, ' Offered in “Animate for me”']),
        el('div', { class: 'admin-grid' }, [field('Name', nm), field('Whole-design effect', ov), field('Movement', mv), field('Seconds (5–30)', ln)]),
        field('Words in a brief that suit it (comma-separated)', wd),
        el('p', { class: 'admin-hint', text: '🔒 Phone numbers, prices, dates and addresses only ever fade or slide in, whatever is set here.' }), kinds,
        el('div', { class: 'admin-actions' }, tools)]);
    }
    function save() { api('POST', { action: 'anim_presets_save', presets: items }).then(function (j2) { flash('Presets saved'); box.replaceWith(presetsBox(j2.presets)); }).catch(fail); }
    box.appendChild(el('h3', { text: '🎞 Presets by occasion and business' }));
    box.appendChild(el('p', { class: 'admin-hint', text: '“Animate for me” offers the 2–3 presets that best suit the words in the brief, plus a lively, classic or calm look so there are always choices.' }));
    items.forEach(function (p) { box.appendChild(row(p)); });
    box.appendChild(el('div', { class: 'admin-actions' }, [
      el('button', { class: 'admin-btn', type: 'button', text: '＋ New preset', onclick: function () { var p = { key: 'mine-' + Date.now().toString(36), label: 'My preset', words: '', overlay: 'none', movement: 1, length: 8, pick: {}, builtIn: false }; items.push(p); box.insertBefore(row(p), box.lastChild); } }),
      el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'Save presets', onclick: save })]));
    return box;
  }

  // 🎬 The public "Animate your flyer" page: OFF until you turn it on. While off, only your private test link opens it.
  function animatePageCard() {
    var card = el('div', { class: 'admin-card admin-settings' }, [el('h2', { text: '🎬 “Animate your flyer” page (public, optional)' }),
      el('p', { class: 'admin-hint', text: 'Customers upload a flyer, brush what should move, pick a look and see a free preview with PREVIEW across it (made on their phone, no cost to you). Ordering sends you the full video privately and takes them to payment; you check it and send the download link. It stays hidden (page not found, not linked anywhere) until you turn it on.' })]);
    function draw(S) {
      Array.prototype.slice.call(card.querySelectorAll('.ap-body')).forEach(function (x) { x.remove(); });
      var box = el('div', { class: 'ap-body' });
      var on = el('input', { type: 'checkbox' }); on.checked = S.on;
      var price = el('input', { value: S.price || '', inputmode: 'numeric', placeholder: 'e.g. 3000' }), ai = el('input', { type: 'checkbox' }); ai.checked = S.ai_on;
      var aiPrice = el('input', { value: S.ai_price || '', inputmode: 'numeric', placeholder: 'e.g. 6000' }), del = el('input', { value: S.delivery, maxlength: '160' });
      var sh = el('input', { type: 'checkbox' }); sh.checked = S.share_on; var shText = el('textarea', { rows: '2', maxlength: '300', text: S.share_text });
      var tryUrl = location.origin + '/animate?try=' + S.try_key;
      box.appendChild(el('label', { class: 'admin-check' }, [on, ' Show the page to everyone (www.sirraddo.com.ng/animate)']));
      box.appendChild(el('div', { class: 'admin-grid' }, [field('Price, standard (₦)', price), field('Price, AI motion (₦)', aiPrice)]));
      box.appendChild(el('label', { class: 'admin-check' }, [ai, ' Offer AI motion on the page (needs AI motion turned on above; you still run and check each one)']));
      box.appendChild(field('Delivery promise shown to customers', del));
      box.appendChild(el('label', { class: 'admin-check' }, [sh, ' “📲 Share the video on WhatsApp” button on the download page']));
      box.appendChild(field('Message that goes with the shared video', shText));
      box.appendChild(el('p', { class: 'admin-meta', text: (S.on ? '🟢 The page is ON.' : '⚪ The page is OFF (customers see “page not found”).') + ' Your private test link works either way:' }));
      box.appendChild(el('div', { class: 'admin-actions' }, [el('a', { class: 'admin-btn admin-btn--small', href: tryUrl, target: '_blank', rel: 'noopener', text: '🔗 Open my test link' }),
        el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '↻ New test link', onclick: function () { api('POST', { action: 'animate_page_settings', settings: { new_try_key: true } }).then(function (j) { flash('New test link made'); draw(j.settings); }).catch(fail); } })]));
      box.appendChild(el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'Save', onclick: function () {
        api('POST', { action: 'animate_page_settings', settings: { on: on.checked, price: price.value, ai_on: ai.checked, ai_price: aiPrice.value, delivery: del.value, share_on: sh.checked, share_text: shText.value } }).then(function (j) { flash('Saved'); draw(j.settings); }).catch(fail);
      } }));
      card.appendChild(box);
    }
    api('POST', { action: 'animate_page_settings' }).then(function (j) { draw(j.settings); }).catch(fail);
    return card;
  }

  // 🤖 AI motion (optional, OFF by default): settings, today's use and cost, and every result waiting for review.
  function aiMotionCard() {
    var card = el('div', { class: 'admin-card admin-settings' }, [el('h2', { text: '🤖 AI motion (optional)' }),
      el('p', { class: 'admin-hint', text: 'An AI video model makes a photo move (a smile, a blink, steam, a breeze). It is off by default. Each clip costs money on your Gemini key, needs the customer’s permission (and a parent or guardian’s for a child), and waits here for you to check it before it can be used. Everything else stays our own free animation.' })]);
    function draw(j) {
      Array.prototype.slice.call(card.querySelectorAll('.aim-body')).forEach(function (x) { x.remove(); });
      var S = j.settings, U = j.usage, box = el('div', { class: 'aim-body' });
      var on = el('input', { type: 'checkbox' }); on.checked = S.on;
      var daily = el('input', { value: S.daily, inputmode: 'numeric' }), secs = el('input', { value: S.seconds, inputmode: 'numeric' }), price = el('input', { value: S.usd_per_sec, inputmode: 'decimal' }), model = el('input', { value: S.model });
      var res = el('select', null, ['360p', '720p', '1080p'].map(function (x) { return el('option', { value: x, text: x }); })); res.value = S.resolution;
      box.appendChild(el('label', { class: 'admin-check' }, [on, ' Turn AI motion on']));
      box.appendChild(el('p', { class: 'admin-hint', text: '⚠️ Costs about $' + U.estimate_usd + ' a clip (' + S.seconds + ' s × $' + S.usd_per_sec + '/s at ' + S.resolution + '). Today: ' + U.used + ' of ' + U.limit + '. Check Google’s current price and change “$ per second” if it differs.' }));
      box.appendChild(el('div', { class: 'admin-grid' }, [field('Clips per day (most)', daily), field('Seconds per clip (3–10)', secs), field('$ per second', price), field('Quality', res), field('AI model', model)]));
      box.appendChild(el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'Save', onclick: function () { api('POST', { action: 'ai_motion_settings', settings: { on: on.checked, daily: daily.value, seconds: secs.value, usd_per_sec: price.value, resolution: res.value, model: model.value } }).then(function (j2) { flash('Saved'); draw(j2); }).catch(fail); } }));
      box.appendChild(el('h3', { text: '👀 Waiting for your review (' + j.waiting.length + ')' }));
      if (!j.waiting.length) box.appendChild(el('p', { class: 'admin-empty', text: 'Nothing waiting.' }));
      j.waiting.forEach(function (w) {
        var slot = el('div'), row = el('div', { class: 'profit-box' }, [el('b', { text: 'Order ' + w.request_id + ' · clip ' + w.id }), el('p', { class: 'admin-meta', text: '“' + (w.prompt || '') + '” · permission: customer ✓, people ✓' + (w.consent && w.consent.child ? ', parent/guardian ✓' : '') }), slot]);
        var show = el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '▶ Watch', onclick: function () { show.disabled = true; api('POST', { action: 'ai_motion_video', job: w.id }).then(function (v) { slot.textContent = ''; slot.appendChild(el('video', { src: v.video, controls: '', playsinline: '', loop: '', muted: '', autoplay: '', class: 'mo-aivid' })); }).catch(fail); } });
        function decide(d) { api('POST', { action: 'ai_motion_review', job: w.id, decision: d }).then(function () { flash(d === 'approve' ? 'Added to the order’s designs' : 'Rejected and deleted'); api('POST', { action: 'ai_motion_settings' }).then(draw); }).catch(fail); }
        row.appendChild(el('div', { class: 'admin-actions' }, [show, el('button', { class: 'admin-btn admin-btn--small admin-btn--primary', type: 'button', text: '✓ Approve', onclick: function () { decide('approve'); } }), el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '✕ Reject', onclick: function () { decide('reject'); } })]));
        box.appendChild(row);
      });
      card.appendChild(box);
    }
    api('POST', { action: 'ai_motion_settings' }).then(draw).catch(fail);
    return card;
  }

  // 🎬 Animation styles: switch built-ins on/off, add your own (no code), and the video export limits.
  function animLibCard() {
    var card = el('div', { class: 'admin-card admin-settings' }, [el('h2', { text: '🎬 Animation styles' }),
      el('p', { class: 'admin-hint', text: 'Customers pick one of these for the animated video, with live previews of their own design. Any style works on any design. Add your own below: no code needed.' })]);
    var out = el('div'); card.appendChild(out);
    function draw(j) {
      out.textContent = '';
      if (window.SirAnim) window.SirAnim.setStyles(j.custom, j.off);
      var off = Object.assign({}, j.off), custom = j.custom.slice();
      var list = el('div', { class: 'an-lib' });
      (window.SirAnim ? window.SirAnim.BUILT_IN : []).concat(custom).forEach(function (S) {
        var cb = el('input', { type: 'checkbox' }); cb.checked = !off[S.id]; cb.disabled = S.id === 'none';
        cb.addEventListener('change', function () { if (cb.checked) delete off[S.id]; else off[S.id] = true; });
        var isMine = S.id.indexOf('c-') === 0;
        list.appendChild(el('div', { class: 'an-lib-row' }, [el('label', { class: 'admin-check' }, [cb, ' ' + S.label + (isMine ? ' (yours)' : '')]),
          isMine ? el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '✕', 'aria-label': 'Delete style', onclick: function () { if (!confirm('Delete the style "' + S.label + '"?')) return; custom = custom.filter(function (x) { return x.id !== S.id; }); save(); } }) : null]));
      });
      out.appendChild(list);
      // Add your own style.
      var nm = el('input', { placeholder: 'e.g. Slide up slowly' }), dir = select([['', 'Stays in place'], ['left', 'Comes from the left'], ['right', 'Comes from the right'], ['top', 'Comes from the top'], ['bottom', 'Comes from the bottom']], 'bottom');
      var dist = select([['0.3', 'A little way'], ['0.6', 'Half way'], ['1', 'From off the screen']], '1'), size = select([['100', 'Normal size'], ['40', 'Grows from small'], ['70', 'Grows a little'], ['130', 'Shrinks from big']], '100');
      var ease = select([['out', 'Smooth stop'], ['smooth', 'Gentle'], ['back', 'Overshoots a little'], ['bounce', 'Bounces'], ['linear', 'Steady']], 'out'), wipe = select([['', 'No wipe'], ['left', 'Wipe from left'], ['right', 'Wipe from right'], ['down', 'Wipe downwards']], '');
      var fade = el('input', { type: 'checkbox' }); fade.checked = true; var secs = el('input', { value: '0.8', inputmode: 'decimal' });
      out.appendChild(el('details', { class: 'profit-box' }, [el('summary', { text: '＋ Add your own style' }),
        el('div', { class: 'admin-grid' }, [field('Name', nm), field('Movement', dir), field('How far', dist), field('Size', size), field('Easing', ease), field('Wipe', wipe), field('Seconds', secs)]),
        el('label', { class: 'admin-check' }, [fade, ' Fades in']),
        el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'Add style', onclick: function () { if (!nm.value.trim()) { flash('Give it a name'); return; } custom.push({ label: nm.value, direction: dir.value, distance: dist.value, start_size: size.value, ease: ease.value, wipe: wipe.value, fade: fade.checked, seconds: secs.value }); save(); } })]));
      out.appendChild(el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'Save styles', onclick: save }));
      if (j.presets && window.SirMotion) out.appendChild(presetsBox(j.presets));
      // Export limits.
      var L = j.limits, ml = el('input', { value: L.max_len, inputmode: 'numeric' }), js = el('input', { value: L.job_seconds, inputmode: 'numeric' }), rt = el('input', { value: L.retries, inputmode: 'numeric' }), qm = el('input', { value: L.queue_max, inputmode: 'numeric' }), gw = el('input', { value: L.gif_width, inputmode: 'numeric' }), mb = el('input', { value: L.max_mb || 10, inputmode: 'numeric' }), ad = el('input', { type: 'checkbox' }), gif = el('input', { type: 'checkbox' }); gif.checked = L.gif;
      out.appendChild(el('h3', { text: 'Video export limits' }));
      out.appendChild(el('div', { class: 'admin-grid' }, [field('Longest video (seconds, 5–30)', ml), field('Time limit per job (s)', js), field('Retries', rt), field('Most jobs waiting', qm), field('GIF width (px)', gw), field('Largest video (MB)', mb)]));
      out.appendChild(el('label', { class: 'admin-check' }, [gif, ' Also make a GIF']));
      ad.checked = !!L.auto_deliver;
      out.appendChild(el('label', { class: 'admin-check' }, [ad, ' Auto-deliver rule-based animations']));
      out.appendChild(el('p', { class: 'admin-hint', text: '⚠️ Off is safer. When on, a finished full video is sent to the customer straight away, without you checking it first, but only if they approved the preview and the order is paid. Never for AI motion.' }));
      var qi = el('p', { class: 'admin-meta', text: 'Video queue: checking…' }); out.appendChild(qi);
      api('POST', { action: 'video_queue' }).then(function (q) { qi.textContent = 'Video queue: ' + q.running + ' making now, ' + q.queued + ' waiting' + (q.failed_today ? ', ' + q.failed_today + ' failed today' : '') + '. One at a time, lowest priority, so payments and other apps aren\u2019t slowed down.'; }).catch(function () { qi.textContent = ''; });
      out.appendChild(el('button', { class: 'admin-btn', type: 'button', text: 'Save limits', onclick: function () { api('POST', { action: 'anim_limits_save', limits: { max_len: ml.value, job_seconds: js.value, retries: rt.value, queue_max: qm.value, gif_width: gw.value, max_mb: mb.value, gif: gif.checked, auto_deliver: ad.checked } }).then(function (j2) { flash('Saved'); draw(j2); }).catch(fail); } }));
      function save() { api('POST', { action: 'anim_lib_save', library: { custom: custom, off: off } }).then(function (j2) { flash('Styles saved'); draw(j2); }).catch(fail); }
    }
    api('POST', { action: 'anim_lib' }).then(draw).catch(fail);
    return card;
  }

  // 🎬 Send a recording to the server's video queue (MP4 for WhatsApp, GIF, music); shows progress until it's done.
  function videoExport(r, blob, meta, msg, out) {
    msg.textContent = 'Sending the recording to the server…';
    var rd = new FileReader();
    rd.onload = function () {
      api('POST', { action: 'video_job', id: r.id, data: String(rd.result).split(',')[1], name: meta.name, anim: meta.anim, still: meta.still || null, preview: meta.preview === true }).then(function (j) { watch(j.job); }).catch(function (e) { msg.textContent = (e && e.message) || 'Could not send it.'; });
    };
    rd.readAsDataURL(blob);
    function watch(job) {
      if (job.status === 'done') {
        if (meta.onDone) { try { meta.onDone(job); } catch (e) {} }
        msg.textContent = job.settings && job.settings.preview ? '✅ Preview ready. It’s in this order’s designs for approval: tap “Send for approval” so the customer can watch it, approve and pay.'
          : '✅ Video ready (' + Math.round((job.ms || 0) / 1000) + ' s on the server). It’s in this order’s final files. It goes to the customer only when you send the download link (paid orders).' + (job.settings && job.settings.delivered ? ' Auto-delivered: they approved and paid.' : '');
        (job.outputs || []).forEach(function (f) { out.appendChild(f.url ? el('a', { class: 'admin-btn', href: f.url, target: '_blank', rel: 'noopener', text: '⬇ ' + f.name + ' (' + Math.max(1, Math.round(f.size / 1024)) + ' KB)' }) : el('small', { class: 'admin-hint', text: f.name + ': ' + f.skipped })); });
        return;
      }
      if (job.status === 'failed') {
        msg.textContent = '❌ The server couldn’t finish it: ' + (job.error || 'unknown error') + '. ';
        msg.appendChild(el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: 'Try again', onclick: function () { api('POST', { action: 'video_retry', id: r.id, job: job.id }).then(function (j) { watch(j.job); }).catch(fail); } }));
        return;
      }
      msg.textContent = job.status === 'queued' ? '⏳ In the queue' + (job.ahead ? ' (' + job.ahead + ' ahead)' : '') + '…' : '⚙️ Making the MP4' + (job.attempts > 1 ? ' (try ' + job.attempts + ')' : '') + '… ' + job.progress + '%';
      setTimeout(function () { api('POST', { action: 'video_status', job: job.id }).then(function (j) { watch(j.job); }).catch(function () { setTimeout(function () { watch(job); }, 4000); }); }, 2000);
    }
  }

  // 🧩 Design engine: the style library (looks: Draft / Approved / Retired, palettes, fonts, margins, patterns),
  // pool sizes and the variety report. Only Approved looks are used for customers once 3 or more are approved.
  function sizeText(n) { if (n == null) return '—'; return n > 1073741824 ? (n / 1073741824).toFixed(1) + ' GB' : n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }
  // 🧪 The 30-brief test: run it after any change to the engine; each run keeps its numbers and a contact sheet.
  function testBox() {
    var box = el('div', { class: 'eng-test' }), res = el('div'), sheetBox = el('div', { class: 'eng-sheet' }), timer = null;
    var runBtn = el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: '🧪 Run the 30-brief test', onclick: function () {
      runBtn.disabled = true; api('POST', { action: 'engine_test_run' }).then(draw).catch(function (e) { res.textContent = e.message; runBtn.disabled = false; });
    } });
    function draw(j) {
      res.textContent = ''; clearTimeout(timer);
      var running = j.runs.some(function (r) { return r.status === 'running'; });
      runBtn.disabled = running;
      if (running) { res.appendChild(el('p', { class: 'admin-hint', text: '⏳ Running the 30 briefs (about a minute)…' })); timer = setTimeout(function () { api('POST', { action: 'engine_test_list' }).then(draw).catch(function () {}); }, 4000); }
      if (!j.runs.length) { res.appendChild(el('p', { class: 'admin-hint', text: 'No runs yet.' })); return; }
      var t = el('table', { class: 'acc-table' }, [el('tr', null, ['Run', 'Designs passed', 'Short', 'Speed', ''].map(function (h) { return el('th', { text: h }); }))]);
      j.runs.forEach(function (r) {
        var s = r.summary || {};
        t.appendChild(el('tr', { class: r.status === 'failed' || s.errors ? 'is-warn' : '' }, [el('td', { text: '#' + r.id + ' · ' + new Date(r.at).toLocaleDateString('en-NG', { day: 'numeric', month: 'short' }) }),
          el('td', { text: r.status === 'done' ? s.designs + ' of ' + s.built + ' (' + s.passRate + '%)' : r.status === 'running' ? 'running…' : '⚠ ' + (s.error || r.status) }),
          el('td', { text: r.status === 'done' ? String(s.short) : '' }), el('td', { text: r.status === 'done' ? s.avgMs + ' ms/brief' : '' }),
          el('td', null, [r.status === 'done' ? el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: 'Contact sheet', onclick: function () { contactSheet(r); } }) : null])]));
      });
      res.appendChild(el('div', { class: 'acc-scroll' }, [t]));
    }
    function contactSheet(r) {
      sheetBox.textContent = ''; var s = r.summary;
      sheetBox.appendChild(el('h4', { text: 'Run #' + r.id + ': ' + s.designs + ' designs · ' + s.passRate + '% passed the checks' }));
      sheetBox.appendChild(el('p', { class: 'admin-hint', text: 'Loading the designs…' }));
      api('POST', { action: 'engine_test_get', id: r.id }).then(function (j) {
        sheetBox.lastChild.remove();
        var queue = [];
        j.designs.forEach(function (b) {
          var row = s.rows.find(function (x) { return x.n === b.n; }) || {};
          var grid = el('div', { class: 'eng-sheetgrid' });
          sheetBox.appendChild(el('div', { class: 'eng-brief' }, [el('b', { text: b.n + '. ' + b.label }), el('small', { class: 'admin-meta', text: ' ' + (row.passed || 0) + '/' + (row.built || 0) + ' passed · ' + (row.layouts || 0) + ' layouts · ' + (row.looks || 0) + ' looks' + (row.short ? ' · ⚠ short' : '') }), grid]));
          b.items.forEach(function (it) {
            var fig = el('figure', { class: it.recommended ? 'is-rec' : '' }, [el('span', { class: 'eng-ph', text: '…' }), el('figcaption', { text: (it.recommended ? '⭐ ' : '') + it.name + ' · ' + it.look + (it.checks && it.checks.shouldFails ? ' · ⚠' + it.checks.shouldFails : '') })]);
            grid.appendChild(fig); queue.push({ fig: fig, it: it, b: b });
          });
        });
        // Drawn a few at a time so the phone stays smooth.
        (function next() {
          var x = queue.shift(); if (!x) return;
          window.SirEditor.renderImage(x.it.data, x.b.width, x.b.height, 260, x.it.back).then(function (b64) { x.fig.replaceChild(el('img', { src: 'data:image/jpeg;base64,' + b64, alt: x.it.name, loading: 'lazy' }), x.fig.firstChild); })
            .catch(function () { x.fig.firstChild.textContent = '⚠'; }).then(function () { setTimeout(next, 30); });
        })();
      }).catch(function (e) { sheetBox.textContent = e.message; });
    }
    box.appendChild(el('h3', { text: '🧪 30-brief test' }));
    box.appendChild(el('p', { class: 'admin-hint', text: 'The same 30 everyday briefs (posts, flyers, menus, status, cards, logos, letterheads, banner, label, certificate) through the engine, 8 designs each. Run it after you change looks or settings; compare runs, and open a run\'s contact sheet to see every design. Command line: node scripts/engine-test.mjs' }));
    box.appendChild(el('div', { class: 'admin-actions' }, [runBtn])); box.appendChild(res); box.appendChild(sheetBox);
    api('POST', { action: 'engine_test_list' }).then(draw).catch(function (e) { res.textContent = e.message; });
    return box;
  }
  // 🩺 Server health: disk, memory, the biggest folders, the database and the queues; clean-up you approve.
  function healthCard() {
    var card = el('div', { class: 'admin-card admin-settings health' }, [el('h2', { text: '🩺 Server health' })]), out = el('div', null, [el('p', { class: 'admin-hint', text: 'Checking…' })]), clean = el('div');
    card.appendChild(out); card.appendChild(clean);
    function bar(label, p, warn, extra) { return el('div', { class: 'hl-row' + (p > warn ? ' is-warn' : '') }, [el('div', { class: 'hl-top' }, [el('b', { text: label }), el('span', { text: p + '%' + (extra ? ' · ' + extra : '') })]), el('div', { class: 'hl-bar' }, [el('span', { style: 'width:' + Math.min(100, p) + '%' })])]); }
    function load() {
      api('POST', { action: 'server_health' }).then(function (j) {
        out.textContent = '';
        j.warnings.forEach(function (w) { out.appendChild(el('p', { class: 'admin-error', text: '⚠ ' + w })); });
        if (!j.warnings.length) out.appendChild(el('p', { class: 'admin-meta', text: '✅ All within limits (disk warning above ' + j.settings.warnPct + '%, memory above ' + (j.settings.memWarnPct || 85) + '%). Checked ' + new Date(j.at).toLocaleTimeString('en-NG', { hour: '2-digit', minute: '2-digit' }) + '.' }));
        if (j.disk) out.appendChild(bar('💽 Disk', j.disk.pct, j.settings.warnPct, sizeText(j.disk.used) + ' of ' + sizeText(j.disk.total) + ' used'));
        out.appendChild(bar('🧠 Memory', j.memory.pct, j.settings.memWarnPct || 85, sizeText(j.memory.used) + ' of ' + sizeText(j.memory.total) + ' · this app ' + sizeText(j.memory.app)));
        out.appendChild(el('p', { class: 'admin-meta', text: 'Load ' + j.memory.load.join(' / ') + ' (' + j.memory.cpus + ' CPU) · up ' + j.memory.uptimeHours + ' h · database ' + sizeText(j.database) + ' · videos queued ' + j.queues.videoQueued + ', making ' + j.queues.videoRunning + (j.queues.testsRunning ? ' · engine test running' : '') }));
        // 🗄️ Where the database is, and the daily copy kept at Neon.
        if (j.db) { var mi = j.db.mirror; out.appendChild(el('p', { class: 'admin-meta', text: '🗄️ Database: ' + (j.db.where === 'This server' ? 'on this server' : j.db.where) + (j.db.where === 'This server' ? (j.db.backupSet ? (j.db.scheduled ? ' · ✅ hourly copies here + copy to Neon twice a day' : mi ? (mi.ok ? ' · ✅ daily copy at Neon: ' + new Date(mi.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : mi.paused ? ' · ⏸ copy to Neon paused: ' + mi.error : ' · ⚠ last copy to Neon failed: ' + mi.error) : ' · copy to Neon: after the first daily run') : ' · ⚠ no copy at Neon (BACKUP_DATABASE_URL not set)') : '') })); }
        out.appendChild(el('h3', { text: '📁 Stored files: ' + j.files.where + (j.files.total != null ? ' · ' + sizeText(j.files.total) : '') }));
        if (j.files.folders && j.files.folders.length) { var t = el('table', { class: 'acc-table' }, [el('tr', null, ['Biggest folders', 'Size', 'Files'].map(function (h) { return el('th', { text: h }); }))]); j.files.folders.forEach(function (f) { t.appendChild(el('tr', null, [el('td', { text: f.folder }), el('td', { text: sizeText(f.size) }), el('td', { text: String(f.files) })])); }); out.appendChild(el('div', { class: 'acc-scroll' }, [t])); }
        if (j.animation) out.appendChild(animBox(j.animation, j.settings));
        if (j.r2) out.appendChild(r2Box(j.r2));
        // Settings
        var w = el('input', { type: 'number', min: '30', max: '95', value: String(j.settings.warnPct) }), mw = el('input', { type: 'number', min: '50', max: '98', value: String(j.settings.memWarnPct || 85) }), d = el('input', { type: 'number', min: '1', max: '365', value: String(j.settings.tempDays) }), k = el('input', { type: 'number', min: '1', max: '50', value: String(j.settings.keepTestRuns) });
        var pd = el('input', { type: 'number', min: '1', max: '60', value: String(j.settings.previewDays) }), vd = el('input', { type: 'number', min: '14', max: '730', value: String(j.settings.videoDays) });
        out.appendChild(el('div', { class: 'eng-grid' }, [field('Disk: warn above (%)', w), field('Memory: warn above (%)', mw), field('Old editor pictures after (days)', d), field('Keep engine test runs', k), field('Delete watermarked previews after (days)', pd), field('List customer videos for clean-up after (days)', vd)]));
        out.appendChild(el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn', type: 'button', text: 'Save', onclick: function () { api('POST', { action: 'health_settings_save', settings: { warnPct: +w.value, memWarnPct: +mw.value, tempDays: +d.value, keepTestRuns: +k.value, previewDays: +pd.value, videoDays: +vd.value } }).then(function () { flash('Saved'); load(); }).catch(fail); } }),
          el('button', { class: 'admin-btn', type: 'button', text: '↻ Check again', onclick: load })]));
      }).catch(function (e) { out.textContent = e.message; });
      cleanList();
    }
    // 🎬 Animation: the video queue, how long renders take, AI motion, and what videos are stored.
    function animBox(a, set) {
      var secs = function (ms) { return ms == null ? '–' : (ms / 1000).toFixed(1) + ' s'; };
      return el('div', { class: 'hl-r2' }, [el('h3', { text: '🎬 Animation' }),
        el('p', { class: 'admin-meta', text: 'Video queue: ' + a.videoRunning + ' making, ' + a.videoQueued + ' waiting' + (a.videoFailedDay ? ', ' + a.videoFailedDay + ' failed today' : '') + ' · render time ' + secs(a.renderAvgMs) + ' on average (' + secs(a.renderMsPerSecond) + ' per second of video, last ' + a.renders + ')' }),
        el('p', { class: 'admin-meta', text: '🤖 AI motion: ' + a.aiMotionBusy + ' making, ' + a.aiMotionReview + ' waiting for your review, ' + a.aiMotionToday + ' today' }),
        el('p', { class: 'admin-meta', text: '👀 Watermarked previews: ' + a.previews + ' (' + (a.previewBytes ? sizeText(a.previewBytes) : '0 MB') + '), deleted automatically after ' + set.previewDays + ' days · 🎬 customer videos: ' + a.videos + ' (' + (a.videoBytes ? sizeText(a.videoBytes) : '0 MB') + ')' }),
        el('p', { class: 'admin-hint', text: 'Temporary files of each video are deleted as soon as it’s made. Customer videos are never deleted on their own: old ones are listed below for you to approve.' })]);
    }
    // ☁️ Cloudflare R2: start using it (new files there, old ones copied in the background), then free the disk.
    function r2Box(r) {
      var b = el('div', { class: 'hl-r2' }, [el('h3', { text: '☁️ Cloudflare R2' })]), msg = el('p', { class: 'admin-meta', role: 'status' });
      if (!r.configured) { b.appendChild(el('p', { class: 'admin-hint', text: 'Not set up. Create the bucket and token in Cloudflare (R2 object storage), then add the four R2 keys in Settings → Keys & connections and tap Test. Then come back here and tap "Start using R2".' })); return b; }
      if (!r.on) {
        b.appendChild(el('p', { class: 'admin-hint', text: 'The R2 keys are in. "Start using R2" sends new files to R2 straight away and copies the ones on this server to R2 in the background (each copy is checked). Links don\'t change. Nothing is deleted from this server until you tap "Free the disk" afterwards.' }));
        b.appendChild(el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: '☁️ Start using R2', onclick: function (e) {
          if (!confirm('Start using Cloudflare R2? New files go there from now on, and existing files are copied there in the background.')) return;
          e.currentTarget.disabled = true; api('POST', { action: 'r2_start' }).then(function () { flash('Started: copying to R2'); load(); }).catch(function (er) { msg.textContent = '⚠ ' + er.message; e.target.disabled = false; });
        } }));
        b.appendChild(msg); return b;
      }
      var line = r.status === 'copying' || r.running ? '⏳ Copying to R2: ' + (r.done || 0) + ' of ' + (r.total || 0) + ' files (' + (r.copied || 0) + ' copied, ' + (r.skipped || 0) + ' already there, ' + (r.failed || 0) + ' failed)…'
        : r.status === 'done' ? '✅ Every file is in R2 (' + r.total + ' files' + (r.bytes ? ', ' + sizeText(r.bytes) + ' copied' : '') + ').' + (r.freed ? ' Disk freed: ' + (r.freedFiles || 0) + ' files, ' + sizeText(r.freedBytes || 0) + '.' : '')
        : r.status === 'done-with-failures' ? '⚠ Copied with ' + r.failed + ' failure(s): run it again (it skips what\'s already there).' : 'R2 is on.';
      b.appendChild(el('p', { class: 'admin-meta', text: '☁️ R2 is on: new files go there. ' + line }));
      if (r.usage && !r.usage.error) b.appendChild(el('p', { class: 'admin-meta', text: 'R2 holds ' + r.usage.files + ' files · ' + sizeText(r.usage.bytes) + ' (free up to 10 GB a month).' }));
      b.appendChild(el('p', { class: 'admin-hint', text: 'The daily backup still saves the database and the files left on this server; files in R2 are kept safe by Cloudflare (stored several times over).' }));
      (r.errors || []).slice(0, 3).forEach(function (x) { b.appendChild(el('p', { class: 'admin-error', text: x })); });
      if (r.status === 'copying' || r.running) setTimeout(load, 5000);
      var acts = el('div', { class: 'admin-actions' });
      if (r.status === 'done-with-failures') acts.appendChild(el('button', { class: 'admin-btn', type: 'button', text: '↻ Copy again', onclick: function () { api('POST', { action: 'r2_start' }).then(load).catch(function (er) { msg.textContent = '⚠ ' + er.message; }); } }));
      if (r.status === 'done' && !r.freed) acts.appendChild(el('button', { class: 'admin-btn admin-btn--danger', type: 'button', text: '🧹 Free the disk', onclick: function () {
        if (!confirm('Delete the copies on this server of every file that R2 has (same size)? The files stay in R2 and every link keeps working. This can\'t be undone.')) return;
        api('POST', { action: 'r2_free' }).then(function (x) { flash('Freed ' + sizeText(x.freed.bytes) + ' (' + x.freed.deleted + ' files)'); load(); }).catch(function (er) { msg.textContent = '⚠ ' + er.message; });
      } }));
      b.appendChild(acts); b.appendChild(msg);
      return b;
    }
    var cleanRun = 0, vidsBox = el('div'); card.appendChild(vidsBox);
    function vidList() {
      vidsBox.textContent = '';
      api('POST', { action: 'old_videos' }).then(function (c) {
        vidsBox.appendChild(el('h3', { text: '🎬 Old customer videos (you approve)' }));
        if (!c.items.length) { vidsBox.appendChild(el('p', { class: 'admin-hint', text: 'No customer videos older than ' + c.days + ' days.' })); return; }
        vidsBox.appendChild(el('p', { class: 'admin-hint', text: c.count + ' video(s) older than ' + c.days + ' days (' + sizeText(c.total) + '). Tick the ones to delete: the order keeps its history; their download links stop working.' }));
        var boxes = c.items.map(function (f) { var cb = el('input', { type: 'checkbox' }); cb.checked = true; vidsBox.appendChild(el('label', { class: 'admin-check' }, [cb, ' Order ' + f.id + ' · ' + f.customer + ' · ' + f.name + ' · ' + sizeText(f.size) + ' · ' + f.days + ' days'])); return { cb: cb, f: f }; });
        vidsBox.appendChild(el('button', { class: 'admin-btn admin-btn--danger', type: 'button', text: '🧹 Delete the ticked videos', onclick: function () {
          var pick = boxes.filter(function (x) { return x.cb.checked; }).map(function (x) { return { id: x.f.id, kind: x.f.kind, name: x.f.name }; });
          if (!pick.length || !confirm('Delete ' + pick.length + ' old video(s)? This can’t be undone.')) return;
          api('POST', { action: 'old_videos_delete', items: pick }).then(function (x) { flash('Deleted ' + x.deleted + ' (' + sizeText(x.bytes) + ')'); vidList(); }).catch(fail);
        } }));
      }).catch(function () {});
    }
    function cleanList() {
      vidList();
      var mine = ++cleanRun; // only the latest check draws (two quick checks used to show the message twice)
      clean.textContent = '';
      clean.appendChild(el('h3', { text: '🧹 Clean-up (you approve)' }));
      api('POST', { action: 'cleanup_list' }).then(function (c) {
        if (mine !== cleanRun) return;
        if (!c.supported) { clean.appendChild(el('p', { class: 'admin-hint', text: 'Clean-up works when files are on this server\'s disk (the VPS).' })); return; }
        if (!c.items.length) { clean.appendChild(el('p', { class: 'admin-hint', text: 'Nothing to clean: no editor pictures older than ' + c.days + ' days that nothing uses.' })); return; }
        clean.appendChild(el('p', { class: 'admin-hint', text: c.count + ' editor picture(s) older than ' + c.days + ' days that no design, order, website or setting uses (' + sizeText(c.total) + '). Drafts and test backgrounds mostly. Untick any you want to keep.' }));
        var boxes = [];
        var list = el('div', { class: 'hl-clean' }, c.items.slice(0, 200).map(function (x) { var cb = el('input', { type: 'checkbox', checked: '' }); cb.dataset.key = x.key; boxes.push(cb); return el('label', { class: 'st-check' }, [cb, ' ' + x.key.split('/').pop() + ' · ' + sizeText(x.size) + ' · ' + x.days + ' days']); }));
        clean.appendChild(list);
        clean.appendChild(el('button', { class: 'admin-btn admin-btn--danger', type: 'button', text: 'Delete the ticked ones', onclick: function () {
          var keys = boxes.filter(function (b) { return b.checked; }).map(function (b) { return b.dataset.key; });
          if (!keys.length || !confirm('Delete ' + keys.length + ' old editor picture(s)? This can\'t be undone.')) return;
          api('POST', { action: 'cleanup_delete', keys: keys }).then(function (r) { flash('Deleted ' + r.deleted + ' (' + sizeText(r.bytes) + ' freed)'); cleanList(); }).catch(fail);
        } }));
      }).catch(function (e) { clean.appendChild(el('p', { class: 'admin-error', text: e.message })); });
    }
    load();
    return card;
  }
  // 📊 The month's design report and the look ranking (your Good / Poor and the customers' choices).
  function monthlyBox() {
    var box = el('div', { class: 'eng-monthly' }), monthSel = el('select', { 'aria-label': 'Month' }), res = el('div');
    for (var k = 0; k < 6; k++) { var d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - k); var v = d.toISOString().slice(0, 7); monthSel.appendChild(el('option', { value: v, text: d.toLocaleDateString('en-NG', { month: 'long', year: 'numeric' }) })); }
    function load() {
      res.textContent = 'Loading…';
      api('POST', { action: 'engine_monthly', month: monthSel.value }).then(function (j) {
        var r = j.report; res.textContent = '';
        res.appendChild(el('ul', { class: 'eng-stats' }, [
          el('li', { text: r.opened + ' new designs opened (' + r.orders + ' order' + (r.orders === 1 ? '' : 's') + ')' }),
          el('li', { text: '👍 ' + r.good + ' Good · 👎 ' + r.poor + ' Poor' + (Object.keys(r.poorReasons).length ? ' (' + Object.keys(r.poorReasons).map(function (k) { return k + ': ' + r.poorReasons[k]; }).join(', ') + ')' : '') }),
          el('li', { text: '⭐ Customers chose ' + r.customerChoices + ' option(s), passed over ' + r.passedOver + (Object.keys(r.chosenByPart).length ? ' (' + Object.keys(r.chosenByPart).map(function (k) { return k + ': ' + r.chosenByPart[k]; }).join(', ') + ')' : '') }),
          el('li', { text: '🤖 AI checks used: ' + r.aiChecks }),
          el('li', { text: '🏆 Best looks: ' + (r.bestLooks.map(function (x) { return x.name; }).join(', ') || 'not enough feedback yet') }),
          el('li', { text: '📉 Weakest looks: ' + (r.weakLooks.map(function (x) { return x.name; }).join(', ') || 'none') })]));
        if (j.ranking.length) {
          var t = el('table', { class: 'acc-table' }, [el('tr', null, ['Look (last 90 days)', '👍', '👎', '⭐ chosen', 'passed', 'Score'].map(function (h) { return el('th', { text: h }); }))]);
          j.ranking.forEach(function (x) { t.appendChild(el('tr', { class: x.score < 0 ? 'is-warn' : '' }, [el('td', { text: x.name }), el('td', { text: String(x.good) }), el('td', { text: String(x.poor) }), el('td', { text: String(x.chosen) }), el('td', { text: String(x.passed) }), el('td', { text: String(x.score) })])); });
          res.appendChild(el('h4', { text: '🏆 Look ranking' })); res.appendChild(el('div', { class: 'acc-scroll' }, [t]));
          res.appendChild(el('p', { class: 'admin-hint', text: 'Score: Good +1, Poor −1, chosen by a customer +2, passed over −0.5. Looks that score well are recommended more often; think about retiring looks that keep scoring below zero.' }));
        } else res.appendChild(el('p', { class: 'admin-hint', text: 'No feedback yet: tap 👍 Good or 👎 Poor on new designs, and send options for customers to choose.' }));
      }).catch(function (e) { res.textContent = e.message; });
    }
    monthSel.onchange = load;
    box.appendChild(el('h3', { text: '📊 Monthly design report' })); box.appendChild(monthSel); box.appendChild(res);
    load();
    return box;
  }
  function engineCard() {
    var card = el('div', { class: 'admin-card admin-settings eng' }, [el('h2', { text: '🧩 Design engine' }),
      el('p', { class: 'admin-intro', text: 'New designs are built from these parts: layouts × looks × colours × fonts. Approve the looks you want customers to get (at least 3); until then Draft looks are used and marked. Retire a look to hide it without deleting it.' })]);
    var out = el('div', null, [el('p', { class: 'admin-hint', text: 'Loading…' })]); card.appendChild(out);
    function call(body) { return api('POST', body).then(draw).catch(fail); }
    function draw(j) {
      out.textContent = '';
      // Variety report
      var rep = el('table', { class: 'eng-rep' }, [el('tr', null, ['What', 'Layouts', 'Looks', 'Combinations', 'Given (30 days)'].map(function (h) { return el('th', { text: h }); }))]);
      j.report.forEach(function (r) { rep.appendChild(el('tr', { class: r.warn ? 'is-warn' : '' }, [el('td', { text: r.label + (r.warn ? ' ⚠' : '') }), el('td', { text: String(r.layouts) }), el('td', { text: String(r.looks) }), el('td', { text: Number(r.combinations).toLocaleString('en-NG') }), el('td', { text: r.received30 + ' different (' + r.picked30 + ' opened)' })])); });
      out.appendChild(el('h3', { text: 'Variety report' }));
      out.appendChild(el('div', { class: 'acc-scroll' }, [rep]));
      if (j.report.some(function (r) { return r.warn; })) out.appendChild(el('p', { class: 'admin-hint', text: '⚠ A category with fewer than ' + j.settings.minLayoutsWarn + ' layouts for one of its sizes.' }));
      out.appendChild(monthlyBox());
      out.appendChild(testBox());
      // Pool settings
      var st = j.settings, inputs = {};
      var grid = el('div', { class: 'admin-grid' });
      [['poolDefault', 'Designs per brief'], ['poolMin', 'Fewest'], ['poolMax', 'Most'], ['moreCount', '"Generate more" adds'], ['sameBrandCount', '"More in this style" adds'], ['recentOrders', 'Variety guard: last N picks'], ['minLayoutsWarn', 'Warn below N layouts'], ['recommendCount', '⭐ Recommended per set'], ['aiCheckDaily', '🤖 AI checks per day'], ['aiCompareDaily', '🤖 AI comparisons per day']].forEach(function (f) {
        inputs[f[0]] = el('input', { type: 'number', inputmode: 'numeric', value: String(st[f[0]]) }); grid.appendChild(field(f[1], inputs[f[0]]));
      });
      // On / off switches: the AI comparison for ⭐ Recommended, and auto-send of options to choose from.
      [['aiCompare', '🤖 AI picks the ⭐ Recommended (compares the top 10 of each set: 1 AI call)'], ['autoSend', '📤 Auto-send: email the "pick your favourites" link to the customer as soon as you send options (if they have an email)']].forEach(function (f) {
        inputs[f[0]] = el('input', { type: 'checkbox', checked: st[f[0]] ? '' : null }); inputs[f[0]].isSwitch = true;
        grid.appendChild(el('label', { class: 'st-check' }, [inputs[f[0]], ' ' + f[1]]));
      });
      out.appendChild(el('h3', { text: 'Pool' })); out.appendChild(grid);
      out.appendChild(el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn', type: 'button', text: 'Save pool settings', onclick: function () { var v = {}; Object.keys(inputs).forEach(function (k) { v[k] = inputs[k].isSwitch ? (inputs[k].checked ? 1 : 0) : Number(inputs[k].value); }); call({ action: 'engine_settings_save', settings: v }).then(function () { flash('Saved'); }); } })]));
      // Looks
      var approved = j.looks.filter(function (L) { return L.status === 'approved'; }).length;
      out.appendChild(el('h3', { text: 'Looks (' + approved + ' approved of ' + j.looks.length + ')' }));
      j.looks.forEach(function (L) {
        var sel = el('select', { 'aria-label': 'Status of ' + L.name }, [['draft', 'Draft'], ['approved', 'Approved'], ['retired', 'Retired']].map(function (x) { return el('option', { value: x[0], text: x[1], selected: L.status === x[0] }); }));
        sel.onchange = function () { call({ action: 'engine_look_status', key: L.key, status: sel.value }).then(function () { flash(L.name + ': ' + sel.value); }); };
        var sw = el('span', { class: 'eng-sw' }, L.palettes.map(function (p) { return el('span', { class: 'eng-pal' }, [p.dark, p.accent, p.light].map(function (c) { return el('i', { style: 'background:' + c }); })); }));
        var d = el('details', { class: 'eng-look is-' + L.status }, [el('summary', null, [el('b', { text: L.name }), sw, el('small', { class: 'admin-meta', text: ' ' + L.fonts.map(function (f) { return f.head + ' + ' + f.body; }).join(' · ') })])]);
        d.appendChild(el('div', { class: 'admin-actions' }, [field('Status', sel)]));
        d.addEventListener('toggle', function () { if (d.open && !d.querySelector('.eng-edit')) d.appendChild(lookEditor(L, j)); });
        out.appendChild(d);
      });
      // Inspiration library settings and the rights record.
      var ins = el('div'); out.appendChild(ins);
      api('POST', { action: 'insp_list' }).then(function (k) {
        var si = {}, g2 = el('div', { class: 'admin-grid' });
        [['threshold', 'Similarity: too close at (0.6–0.99)'], ['aiDaily', 'Style analyses per day'], ['customerRefDays', 'Delete customers\' references after (days)'], ['inboxDays', 'List inbox items for deleting after (days)']].forEach(function (f) { si[f[0]] = el('input', { type: 'number', step: f[0] === 'threshold' ? '0.01' : '1', value: String(k.settings[f[0]]) }); g2.appendChild(field(f[1], si[f[0]])); });
        ins.appendChild(el('h3', { text: 'Inspiration library and similarity check' }));
        ins.appendChild(el('p', { class: 'admin-hint', text: 'The similarity check compares each new design with your saved references and rejects near-copies. It is a safety net, not legal protection: it can\'t judge ideas, wording, or a design that copies only part of another.' }));
        ins.appendChild(g2);
        ins.appendChild(el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn', type: 'button', text: 'Save', onclick: function () { var v = {}; Object.keys(si).forEach(function (x) { v[x] = Number(si[x].value); }); api('POST', { action: 'insp_settings_save', settings: v }).then(function () { flash('Saved'); }).catch(fail); } })]));
        return api('POST', { action: 'insp_rights' });
      }).then(function (r) {
        if (!r) return;
        var t = el('table', { class: 'eng-rep' }, [el('tr', null, ['What', 'Name', 'Source', 'Licence', ''].map(function (h) { return el('th', { text: h }); }))]);
        r.rights.forEach(function (x) { t.appendChild(el('tr', { class: x.ok ? '' : 'is-warn' }, [el('td', { text: x.kind }), el('td', { text: x.name }), el('td', { text: x.source }), el('td', { text: x.licence }), el('td', { text: x.ok ? '✓' : '⚠ blocked (no licence on record)' })])); });
        ins.appendChild(el('h3', { text: 'Rights record' })); ins.appendChild(el('div', { class: 'acc-scroll' }, [t]));
      }).catch(function () {});
      out.appendChild(el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn', type: 'button', text: '＋ New look (copy of the first)', onclick: function () {
        var base = JSON.parse(JSON.stringify(j.looks[0])); base.key = 'my-look-' + Date.now().toString(36); base.name = 'My new look'; base.status = 'draft'; delete base.builtin;
        call({ action: 'engine_look_save', look: base }).then(function () { flash('Added: open "My new look" to edit it'); });
      } })]));
    }
    function lookEditor(L, j) {
      var box = el('div', { class: 'eng-edit' });
      var name = el('input', { value: L.name, maxlength: '60' }), tags = el('input', { value: L.tags.join(', ') });
      var margin = el('input', { type: 'number', step: '0.5', value: String(L.margin) }), hs = el('input', { type: 'number', step: '0.05', value: String(L.headline) }), prs = el('input', { type: 'number', step: '0.05', value: String(L.price) }), dk = el('input', { type: 'number', step: '0.05', min: '0', max: '1', value: String(L.dark) });
      var pat = el('select', null, j.patterns.map(function (p) { return el('option', { value: p, text: p, selected: L.pattern === p }); }));
      box.appendChild(field('Name', name)); box.appendChild(field('Business types and words it suits (commas)', tags));
      box.appendChild(el('div', { class: 'admin-grid' }, [field('Margin (% of page)', margin), field('Headline size ×', hs), field('Price size ×', prs), field('Dark background chance (0–1)', dk), field('Pattern', pat)]));
      var pals = L.palettes.map(function (p) { return { dark: el('input', { type: 'color', value: p.dark }), accent: el('input', { type: 'color', value: p.accent }), light: el('input', { type: 'color', value: p.light }), ink: el('input', { type: 'color', value: p.ink }) }; });
      var palBox = el('div'); box.appendChild(el('p', { class: 'admin-label', text: 'Palettes: main, accent, paper, text' })); box.appendChild(palBox);
      function drawPals() { palBox.textContent = ''; pals.forEach(function (p, i) { palBox.appendChild(el('div', { class: 'eng-palrow' }, [p.dark, p.accent, p.light, p.ink, pals.length > 1 ? el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: 'Remove', onclick: function () { pals.splice(i, 1); drawPals(); } }) : null])); }); }
      drawPals();
      box.appendChild(el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '＋ Palette', onclick: function () { if (pals.length < 4) { pals.push({ dark: el('input', { type: 'color', value: '#13254F' }), accent: el('input', { type: 'color', value: '#E8B230' }), light: el('input', { type: 'color', value: '#F7F5EE' }), ink: el('input', { type: 'color', value: '#1F2937' }) }); drawPals(); } } }));
      var fonts = L.fonts.map(function (f) { var mk = function (v) { return el('select', null, j.fonts.map(function (n) { return el('option', { value: n, text: n, selected: n === v }); })); }; return { head: mk(f.head), body: mk(f.body), hw: f.hw, bw: f.bw, upper: el('input', { type: 'checkbox', checked: f.upper }) }; });
      var fBox = el('div'); box.appendChild(el('p', { class: 'admin-label', text: 'Font pairings (headline + text), 1 to 3. Only our commercial-safe fonts.' })); box.appendChild(fBox);
      function drawFonts() { fBox.textContent = ''; fonts.forEach(function (f, i) { fBox.appendChild(el('div', { class: 'eng-palrow' }, [f.head, f.body, el('label', { class: 'admin-check' }, [f.upper, ' capitals']), fonts.length > 1 ? el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: 'Remove', onclick: function () { fonts.splice(i, 1); drawFonts(); } }) : null])); }); }
      drawFonts();
      box.appendChild(el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '＋ Font pairing', onclick: function () { if (fonts.length < 3) { var a = fonts[0]; fonts.push({ head: a.head.cloneNode(true), body: a.body.cloneNode(true), hw: a.hw, bw: a.bw, upper: el('input', { type: 'checkbox' }) }); drawFonts(); } } }));
      var chk = function (list, have) { var m = {}; return { box: el('div', { class: 'eng-chk' }, list.map(function (x) { m[x] = el('input', { type: 'checkbox', checked: have.indexOf(x) >= 0 }); return el('label', { class: 'admin-check' }, [m[x], ' ' + x]); })), get: function () { return list.filter(function (x) { return m[x].checked; }); } }; };
      var shapes = chk(j.shapes, L.shapes), photo = chk(j.photoStyles, L.photo);
      box.appendChild(field('Shapes it uses', shapes.box)); box.appendChild(field('Photo styles', photo.box));
      box.appendChild(el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'Save look', onclick: function () {
        var look = { key: L.key, name: name.value, tags: tags.value.split(','), margin: Number(margin.value), headline: Number(hs.value), price: Number(prs.value), dark: Number(dk.value), pattern: pat.value, status: L.status, occasion: L.occasion,
          palettes: pals.map(function (p) { return { dark: p.dark.value, accent: p.accent.value, light: p.light.value, ink: p.ink.value }; }),
          fonts: fonts.map(function (f) { return { head: f.head.value, body: f.body.value, hw: f.hw, bw: f.bw, upper: f.upper.checked }; }), shapes: shapes.get(), photo: photo.get() };
        call({ action: 'engine_look_save', look: look }).then(function () { flash('Look saved'); });
      } })]));
      return box;
    }
    call({ action: 'engine_looks' });
    return card;
  }

  // 🎨 Design samples page: seasonal pack order and dates, hide packs or sets, turnaround, photos per set.
  function samplesCard() {
    var card = el('div', { class: 'admin-card admin-settings' }, [el('h2', { text: '🎨 Design samples page' }),
      el('p', { class: 'admin-hint' }, ['The page at ', el('a', { href: '/design-samples', target: '_blank', rel: 'noopener', text: '/design-samples' }), ' draws every sample live, so dates are always in the future. Wording lives in api/_lib/samples-config.mjs (ask Claude to change it). Here: the seasonal packs, delivery times and photos.'])]);
    var out = el('div'); card.appendChild(out);
    function draw(j) {
      out.textContent = '';
      var S = j.settings, order = S.order.length ? S.order.slice() : [], hidden = Object.assign({}, S.hidden), seasons = JSON.parse(JSON.stringify(S.seasons || {})), days = Object.assign({}, S.days || {});
      // Seasonal packs
      out.appendChild(el('h3', { text: 'Seasonal packs' }));
      var auto = el('input', { type: 'checkbox' }); auto.checked = !order.length;
      out.appendChild(el('label', { class: 'admin-check' }, [auto, ' Nearest season first (automatic)']));
      var list = el('div', { class: 'smp-packs' }); out.appendChild(list);
      var packs = (order.length ? order.map(function (id) { return j.packs.filter(function (p) { return p.id === id; })[0]; }).filter(Boolean) : []).concat(j.packs.filter(function (p) { return order.indexOf(p.id) < 0; }));
      function drawPacks() {
        list.textContent = '';
        packs.forEach(function (p, i) {
          var w = seasons[p.id] || j.windows[p.id] || {}, from = el('input', { value: w.from || '', placeholder: 'YYYY-MM-DD or MM-DD', 'aria-label': 'From' }), to = el('input', { value: w.to || '', placeholder: 'YYYY-MM-DD or MM-DD', 'aria-label': 'To' }), lab = el('input', { value: w.label || '', placeholder: 'e.g. 1 Feb – 8 Mar 2027', 'aria-label': 'Label' });
          [from, to, lab].forEach(function (x) { x.addEventListener('change', function () { seasons[p.id] = { from: from.value.trim(), to: to.value.trim(), label: lab.value.trim(), also: (w.also || []) }; }); });
          var hide = el('input', { type: 'checkbox' }); hide.checked = !!hidden[p.id]; hide.addEventListener('change', function () { if (hide.checked) hidden[p.id] = true; else delete hidden[p.id]; });
          list.appendChild(el('div', { class: 'smp-pack' }, [el('div', { class: 'admin-actions' }, [el('b', { text: (i + 1) + '. ' + p.title }),
            el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '↑', 'aria-label': 'Move up', onclick: function () { if (!i) return; packs.splice(i - 1, 0, packs.splice(i, 1)[0]); auto.checked = false; drawPacks(); } }),
            el('label', { class: 'admin-check' }, [hide, ' Hide'])]),
            el('div', { class: 'admin-grid' }, [field('On sale from', from), field('Until', to)]), field('Dates shown to customers', lab)]));
        });
      }
      drawPacks();
      // Delivery times
      out.appendChild(el('h3', { text: 'Delivery times shown' }));
      var dg = el('div', { class: 'admin-grid' }); j.services.forEach(function (x) { var inp = el('input', { value: days[x.key] || '', placeholder: x.days }); inp.addEventListener('change', function () { days[x.key] = inp.value.trim(); }); dg.appendChild(field(x.name, inp)); }); out.appendChild(dg);
      out.appendChild(el('p', { class: 'admin-meta', text: 'Prices come from Packages → Side services.' }));
      out.appendChild(el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'Save packs and times', onclick: function () {
        api('POST', { action: 'samples_save', settings: { order: auto.checked ? [] : packs.map(function (p) { return p.id; }), hidden: hidden, seasons: seasons, days: days } }).then(function (j2) { flash('Saved'); draw(j2); }).catch(fail);
      } }));
      // Photos per set
      out.appendChild(el('h3', { text: 'Sample businesses and their photos' }));
      out.appendChild(el('p', { class: 'admin-hint', text: 'Flyers, posts and status videos for a business only show once it has photos (no empty photo boxes). Add your own photos, or make them with the AI picture tool. Use only photos you have the right to use.' }));
      j.sets.forEach(function (x) {
        var mine = (S.photos[x.id] || []), all = mine.concat(x.builtin), hide = el('input', { type: 'checkbox' }); hide.checked = !!hidden[x.id];
        hide.addEventListener('change', function () { if (hide.checked) hidden[x.id] = true; else delete hidden[x.id]; api('POST', { action: 'samples_save', settings: { hidden: hidden } }).then(draw).catch(fail); });
        var g = el('div', { class: 'pic-grid' });
        all.forEach(function (u) { var isMine = mine.indexOf(u) >= 0; g.appendChild(el('div', { class: 'pic-cell' }, [el('img', { class: 'pic-th', src: u, alt: '', loading: 'lazy' }), isMine ? el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '✕ Remove', onclick: function () {
          var ph = Object.assign({}, S.photos); ph[x.id] = mine.filter(function (v) { return v !== u; }); api('POST', { action: 'samples_save', settings: { photos: ph } }).then(draw).catch(fail); } }) : el('small', { class: 'admin-meta', text: 'Built in' })])); });
        var file = el('input', { type: 'file', accept: 'image/*' }), msg = el('small', { class: 'admin-meta' });
        file.addEventListener('change', function () {
          var f = file.files && file.files[0]; if (!f) return; msg.textContent = 'Making it smaller…';
          var im = new Image(); im.onload = function () { var k = Math.min(1, 1200 / Math.max(im.width, im.height)), cv = document.createElement('canvas'); cv.width = Math.round(im.width * k); cv.height = Math.round(im.height * k); cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
            var data = cv.toDataURL('image/webp', 0.82); if (!/^data:image\/webp/.test(data)) data = cv.toDataURL('image/jpeg', 0.85);
            msg.textContent = 'Uploading…'; api('POST', { action: 'samples_photo', set: x.id, data: data }).then(function (j2) { flash('Photo added'); draw(j2); }).catch(function (e) { msg.textContent = e.message; }); };
          im.src = URL.createObjectURL(f);
        });
        var prompt = el('select', null, (x.prompts || []).map(function (pr) { return el('option', { value: pr, text: pr }); }));
        out.appendChild(el('details', { class: 'profit-box' }, [el('summary', { text: x.title + ' · ' + x.business + ' (' + all.length + ' photo' + (all.length === 1 ? '' : 's') + ')' + (hidden[x.id] ? ' · hidden' : '') }),
          el('label', { class: 'admin-check' }, [hide, ' Hide this business on the samples page']), g,
          field('Add a photo', file),
          x.prompts && x.prompts.length ? el('div', null, [field('Or make one with AI', prompt), el('button', { class: 'admin-btn', type: 'button', text: '✨ Make a photo', onclick: function (e) { var b = e.currentTarget; b.disabled = true; msg.textContent = 'Making the photo (about 20 seconds)…';
            api('POST', { action: 'samples_ai', set: x.id, prompt: prompt.value }).then(function (j2) { flash('AI photo added: check it looks right'); draw(j2); }).catch(function (er) { msg.textContent = er.message; b.disabled = false; }); } })]) : null, msg]));
      });
      // 🛍️ Demo online store (Adire Lane): one photo per product, so no product shows another product's picture.
      if (j.store && j.store.length) {
        var smsg = el('small', { class: 'admin-meta' }), sg = el('div', { class: 'store-pics' });
        var have = j.store.filter(function (p) { return p.url; }).length;
        j.store.forEach(function (p) {
          var up = el('input', { type: 'file', accept: 'image/*', hidden: true });
          up.addEventListener('change', function () {
            var f = up.files && up.files[0]; if (!f) return; smsg.textContent = 'Making it smaller…';
            var im = new Image(); im.onload = function () { var k = Math.min(1, 1200 / Math.max(im.width, im.height)), cv = document.createElement('canvas'); cv.width = Math.round(im.width * k); cv.height = Math.round(im.height * k); cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
              var data = cv.toDataURL('image/webp', 0.82); if (!/^data:image\/webp/.test(data)) data = cv.toDataURL('image/jpeg', 0.85);
              smsg.textContent = 'Uploading…'; api('POST', { action: 'samples_store_photo', idx: p.i, data: data }).then(function (j2) { flash('Photo added for ' + p.name); draw(j2); }).catch(function (e) { smsg.textContent = e.message; }); };
            im.src = URL.createObjectURL(f);
          });
          var pic = p.url ? el('img', { class: 'store-pic-img', src: p.url, alt: p.name, loading: 'lazy' }) : el('div', { class: 'store-pic-none', text: 'Drawing for now' });
          var acts = el('div', { class: 'store-pic-acts' }, [
            el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: p.url ? 'Change photo' : 'Add photo', onclick: function () { up.click(); } }),
            el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '✨ Make with AI', onclick: function (e) { var b = e.currentTarget; b.disabled = true; smsg.textContent = 'Making a photo of ' + p.name + '… (up to a minute)';
              api('POST', { action: 'samples_store_ai', idx: p.i, prompt: p.prompt }).then(function (j2) { flash('AI photo added: check it looks like ' + p.name); draw(j2); }).catch(function (er) { smsg.textContent = er.message; b.disabled = false; }); } }),
            p.url ? el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: 'Remove', onclick: function () { api('POST', { action: 'samples_store_remove', idx: p.i }).then(draw).catch(fail); } }) : null, up]);
          sg.appendChild(el('div', { class: 'store-pic' }, [pic, el('b', { text: (p.i + 1) + '. ' + p.name }), acts]));
        });
        out.appendChild(el('details', { class: 'profit-box', open: have < j.store.length }, [el('summary', { text: '🛍️ Demo store photos · Adire Lane (' + have + ' of ' + j.store.length + ')' }),
          el('p', { class: 'admin-hint', text: 'One photo for each product on the demo online store (/demo/shop). A product without a photo keeps its drawing. The first photo you add is also the big photo at the top. Use only photos you have the right to use; check AI photos look like the product.' }),
          sg, smsg, el('p', { class: 'admin-meta' }, [el('a', { href: '/demo/shop', target: '_blank', rel: 'noopener', text: 'Open the demo store →' })])]));
      }
    }
    api('POST', { action: 'samples_get' }).then(draw).catch(fail);
    return card;
  }

  // Staff: choose a new password (compulsory after a temporary one; also from My access at any time).
  function passwordForm(forced, done) {
    var cur = el('input', { type: 'password', autocomplete: 'current-password' });
    var p1 = el('input', { type: 'password', autocomplete: 'new-password' });
    var p2 = el('input', { type: 'password', autocomplete: 'new-password' });
    var err = el('p', { class: 'admin-error', role: 'alert' });
    if (forced && typedPw) cur.value = typedPw;
    var show = el('input', { type: 'checkbox' });
    show.addEventListener('change', function () { [cur, p1, p2].forEach(function (x) { x.type = show.checked ? 'text' : 'password'; }); });
    var btn = el('button', { class: 'btn btn--navy', type: 'submit', text: 'Save my new password' });
    var form = el('form', { class: 'admin-card admin-settings' }, [
      (forced && typedPw) ? null : field(forced ? 'Temporary password (from the owner)' : 'Current password', cur),
      field('New password', p1, 'At least 8 characters, with letters and a number. Don’t reuse a password from another site.'),
      field('Type it again', p2),
      el('label', { class: 'admin-check' }, [show, ' Show passwords']),
      btn, err]);
    form.addEventListener('submit', function (e) {
      e.preventDefault(); err.textContent = '';
      if (p1.value !== p2.value) { err.textContent = 'The two new passwords are not the same.'; return; }
      btn.disabled = true;
      api('POST', { action: 'my_password', current: cur.value, password: p1.value, remember: Boolean(state.remember || (function () { try { return localStorage.getItem(LONG); } catch (x) { return null; } })()) }).then(function (j) {
        password = j.token; typedPw = null;
        try { if (localStorage.getItem(LONG)) localStorage.setItem(LONG, j.token); else sessionStorage.setItem(KEY, j.token); } catch (x) { /* ignore */ }
        flash('Password changed'); done();
      }).catch(function (e2) { btn.disabled = false; err.textContent = e2.message; });
    });
    return form;
  }
  function renderMustChange(view) {
    var me = state.me || {};
    view.appendChild(el('div', { class: 'admin-card' }, [el('h2', { text: 'Welcome, ' + String(me.name || '').split(' ')[0] + '. Choose your own password' }),
      el('p', { class: 'admin-hint', text: 'You logged in with a temporary password from the owner. Before you start, choose a password only you know. Your username stays: ' + (me.username || '') + '.' })]));
    view.appendChild(passwordForm(true, function () { load().then(function () { setTab('access'); }); }));
  }

  // Company documents (Playbook → formal quote / tender): CAC certificate, TIN, SCUML, letter of introduction… kept
  // here so they can be sent on WhatsApp or by email in one tap. Anyone with a document's link can open it.
  function companyDocs(view) {
    var card = el('div', { class: 'admin-card admin-settings' }, [el('h2', { text: 'Company documents' }),
      el('p', { class: 'admin-hint', text: 'For companies, banks and tenders: upload PDFs (or photos) of your CAC certificate, TIN / tax clearance, SCUML certificate, letter of introduction, etc. Each gets a private link to send. Anyone with the link can open it, so send it only to the company asking. Max 4 MB each.' })]);
    var title = el('input', { placeholder: 'Name, e.g. CAC certificate', maxlength: 80 });
    var file = el('input', { type: 'file', accept: 'application/pdf,image/jpeg,image/png' });
    var list = el('div');
    function draw(docs) {
      list.textContent = '';
      if (!docs.length) { list.appendChild(el('p', { class: 'admin-empty', text: 'No documents yet.' })); return; }
      docs.forEach(function (d) {
        var msg = 'Hello, please find our ' + d.title + ' here: ' + d.url + '\nSIRRADDO GLOBAL LIMITED (RC 9939920)';
        list.appendChild(el('div', { class: 'admin-card' }, [el('h3', { text: d.title }), el('p', { class: 'admin-meta', text: 'Added ' + when(d.at) }),
          el('div', { class: 'admin-actions' }, [
            el('a', { class: 'admin-btn', href: d.url, target: '_blank', rel: 'noopener', text: 'Open' }),
            el('button', { class: 'admin-btn', type: 'button', text: 'Copy link', onclick: function (e) { copyText(d.url, 'Link', e.currentTarget); } }),
            el('a', { class: 'admin-btn admin-btn--wa', href: 'https://wa.me/?text=' + encodeURIComponent(msg), target: '_blank', rel: 'noopener', text: 'Send on WhatsApp' }),
            el('button', { class: 'admin-btn admin-btn--danger', type: 'button', text: 'Remove', onclick: function () {
              if (!window.confirm('Remove ' + d.title + '?')) return;
              api('POST', { action: 'company_doc_remove', url: d.url }).then(function (j) { draw(j.docs); flash('Removed'); }).catch(fail);
            } })])]));
      });
    }
    card.appendChild(field('Document name', title));
    card.appendChild(field('File (PDF, JPG or PNG)', file));
    card.appendChild(el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'Upload', onclick: function (e) {
      var f = file.files && file.files[0], b = e.currentTarget;
      if (!f) { fail(new Error('Choose a file')); return; }
      if (f.size > 4 * 1024 * 1024) { fail(new Error('That file is too big (max 4 MB). Compress the PDF first.')); return; }
      b.disabled = true;
      var rd = new FileReader();
      rd.onload = function () {
        api('POST', { action: 'company_doc_add', title: title.value || f.name.replace(/\.[^.]+$/, ''), type: f.type, data: String(rd.result).split(',')[1] })
          .then(function (j) { b.disabled = false; title.value = ''; file.value = ''; draw(j.docs); flash('Uploaded'); }).catch(function (er) { b.disabled = false; fail(er); });
      };
      rd.readAsDataURL(f);
    } }));
    view.appendChild(card);
    view.appendChild(list);
    api('POST', { action: 'company_docs' }).then(function (j) { draw(j.docs); }).catch(fail);
  }

  // Away mode: staff become the first contact; the website says replies may be slower (never that you're away).
  function awayInfo() {
    var u = state.settings && state.settings.away_until;
    return u && u >= today() ? { until: u, web: state.settings.away_web !== '0' } : null;
  }
  function awayCard() {
    var a = awayInfo();
    var until = el('input', { type: 'date', min: today(), value: a ? a.until : '' });
    var web = el('input', { type: 'checkbox' }); web.checked = !a || a.web;
    function save(v) {
      api('POST', { action: 'settings', settings: { away_until: v, away_web: web.checked ? '1' : '0' } }).then(function (j) { state.settings = j.settings; flash(v ? 'Away mode on until ' + niceDay(v) : 'Away mode off'); render(); }).catch(fail);
    }
    return el('div', { class: 'admin-card admin-settings' + (a ? ' admin-callout' : '') }, [el('h2', { text: a ? 'Away mode is ON until ' + niceDay(a.until) : 'Away mode' }),
      el('p', { class: 'admin-hint', text: 'Going away? Staff see a banner saying they are the first contact, and their assistant tells them what to handle and what to send you. The website chat says the team is answering and replies may take a little longer (it never says you are away). It switches off by itself after the last day.' }),
      field('Away until (last day)', until),
      el('label', { class: 'admin-check' }, [web, ' Also show "Replies may take a little longer" on the website']),
      el('div', { class: 'admin-actions' }, [
        el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: a ? 'Save' : 'Turn on away mode', onclick: function () { if (!until.value) { fail(new Error('Choose your last day away')); return; } save(until.value); } }),
        a ? el('button', { class: 'admin-btn', type: 'button', text: 'I\u2019m back: turn off', onclick: function () { save(''); } }) : null])]);
  }

  // Staff → My access: what this account can do, step-by-step guides, and when to hand over to the owner.
  var ACCESS_GUIDES = {
    view: [['See today’s work', ['Dashboard shows follow-ups due, new requests and website questions.', 'Tap a name to open the customer.']],
      ['Find the right reply for a situation', ['Open Playbook and search (e.g. "refund", "not opening", "domain").', 'Type the customer’s first name, tap Copy reply or Open in WhatsApp.', 'If the steps need something your account can’t do, message the owner (button below).']],
      ['Ask for help', ['Open Assistant and describe the situation in your own words, e.g. "a customer says their website isn’t opening".', 'Pick the customer in the About box for advice about that job.']]],
    customers: [['Reply to a new request', ['Requests → open the newest one and read what they need.', 'Tap the WhatsApp message buttons (ready messages) and send.', 'Set Status to Contacted and a Follow up on date (Tomorrow / In 3 days).']],
      ['Follow up', ['Dashboard → Follow up today → open each one.', 'Send the follow-up message, then move the follow-up date on, or set Lost with a note if they said no.']],
      ['Add a customer who messaged on WhatsApp', ['Requests → Add a customer: name, phone, package, How did they find us?, what they need.', 'Then reply and set a follow-up date.']],
      ['Answer a website question', ['Questions → read the question → type the answer (the chat learns it).']]],
    changes: [['Handle a change request', ['Clients → the customer → After launch → Show change requests.', 'Tap Do it with AI (or wait: it is often ready already). Check the list of edits.', 'Open preview to check, then Send preview on WhatsApp. The customer taps "Put these changes live".', 'If the AI couldn\u2019t do something (e.g. a new design, fonts or layout), message the owner. New colours the AI can do.']],
      ['A request that came on WhatsApp', ['Show change requests → Add a request from WhatsApp → paste what they asked → Do it with AI.']],
      ['Customer lost their Manage link', ['Client → Manage my website → copy their link and send it privately on WhatsApp.', 'If it may have leaked, ask the owner to make a new one.']]],
    marketing: [['Post today’s ad', ['Marketing → Today → Share (phone) or Download, then paste the caption.', 'Tick "I posted today".']],
      ['Captions in Pidgin or Yoruba', ['Any ad → Write captions with AI → choose the language → Copy.']],
      ['Make a video', ['Marketing → Video maker → type the idea → Write the video → check the lines → Make the video (keep the screen on) → Share.']]],
    money: [['Send an invoice', ['Client card → Documents → Invoice → send on WhatsApp.']], ['Record a transfer', ['Client card → Payments → add the amount and date.']]],
    build: [['Update a live website', ['Client → Go live → Update live site after a change.', 'Something broke? Restore previous version.']]]
  };
  function renderAccess(view) {
    var me = state.me || {};
    if (me.needs2fa) view.appendChild(el('div', { class: 'admin-card admin-callout' }, [el('strong', { text: '🔐 Set up two-step login first: the owner requires it. Scroll down to "Two-step login".' })]));
    var aw = awayInfo();
    if (aw) view.appendChild(el('div', { class: 'admin-card admin-callout' }, [el('strong', { text: 'The owner is away until ' + niceDay(aw.until) + '. You are the first contact for customers.' }),
      el('p', { class: 'admin-hint', text: 'Reply quickly and kindly. Do what your account allows; for everything else tell the customer the team will get back to them. Message the owner only for urgent things: money, an angry customer, or a website that is down. Never tell customers the owner is away.' })]));
    view.appendChild(el('div', { class: 'admin-card' }, [el('h2', { text: 'Welcome, ' + String(me.name || '').split(' ')[0] }),
      el('p', { class: 'admin-hint', text: 'This is what your account can do, with step-by-step guides. If something isn’t here, your account can’t do it: message the owner.' }),
      el('div', { class: 'admin-actions' }, [
        el('a', { class: 'admin-btn admin-btn--wa', href: 'https://wa.me/' + ownerWa() + '?text=' + encodeURIComponent('Hello Ridwan, it’s ' + me.name + ' from admin. I need your help with: '), target: '_blank', rel: 'noopener', text: 'Message the owner' }),
        el('button', { class: 'admin-btn', type: 'button', text: 'Ask the assistant', onclick: function () { setTab('assistant'); } }),
        el('button', { class: 'admin-btn', type: 'button', text: 'Open the Playbook', onclick: function () { setTab('playbook'); } })])]));
    view.appendChild(el('h2', { class: 'admin-h2', text: 'Your account can' }));
    view.appendChild(el('ul', { class: 'admin-mini' }, [el('li', { text: 'See requests, clients, website questions, chats, the Playbook and the assistant' })].concat(Object.keys(PERM_INFO).filter(function (k) { return canDo(k); }).map(function (k) {
      return el('li', null, [el('b', { text: PERM_INFO[k][0] + ': ' }), PERM_INFO[k][1]]);
    }))));
    var not = Object.keys(PERM_INFO).filter(function (k) { return !canDo(k); });
    view.appendChild(el('h2', { class: 'admin-h2', text: 'Ask the owner for' }));
    view.appendChild(el('ul', { class: 'admin-mini' }, not.map(function (k) { return el('li', null, [el('b', { text: PERM_INFO[k][0] + ': ' }), PERM_INFO[k][1]]); }).concat([
      el('li', { text: 'Refunds, discounts or price changes; angry or legal complaints; copyright or data-deletion requests; a new design, fonts or layout; company documents for tenders; anything about passwords or keys; settings, offers, emails and backups; deleting anything. The Playbook has a page for each.' })])));
    view.appendChild(el('h2', { class: 'admin-h2', text: 'Step by step' }));
    ['view'].concat(Object.keys(PERM_INFO).filter(function (k) { return canDo(k); })).forEach(function (k) {
      (ACCESS_GUIDES[k] || []).forEach(function (g) {
        view.appendChild(el('details', { class: 'admin-card pb-item' }, [el('summary', { text: g[0] }), el('ol', { class: 'admin-mini' }, g[1].map(function (t) { return el('li', { text: t }); }))]));
      });
    });
    view.appendChild(el('h2', { class: 'admin-h2', text: 'Your login' }));
    view.appendChild(el('p', { class: 'admin-hint', text: 'Username: ' + (me.username || '') + '. Forgot your password? Ask the owner to reset it: you get a temporary one and choose a new one when you log in.' }));
    view.appendChild(el('details', { class: 'admin-card pb-item' }, [el('summary', { text: 'Change my password' }), passwordForm(false, function () { render(); })]));
    view.appendChild(teamReportCard(true));
    view.appendChild(twofaCard());
    view.appendChild(sessionsCard(false));
    view.appendChild(el('h2', { class: 'admin-h2', text: 'Golden rules' }));
    view.appendChild(el('ul', { class: 'admin-mini' }, ['Reply to customers within an hour during the day, politely, in their language.', 'Never ask customers for passwords, card numbers or Paystack keys.', 'Never share one customer’s details with another.', 'Never promise prices, discounts or dates that aren’t in the Playbook policies.', 'Not sure? Ask the assistant, then the owner.'].map(function (t) { return el('li', { text: t }); })));
  }

  // ===================== Marketing =====================
  // Tabs: Today (what to post), Ready ads, Showcase, Review cards, Festive, Offer, Referrals, Ad spend.
  // Pictures for Showcase / Review cards / Festive / Offer are drawn here in the browser (canvas), with a tagged QR.
  var MKC = { navy: '#13244F', deep: '#0C1733', gold: '#D9A21B', soft: '#C9D1E6', dim: '#AEB8D3' };
  var MK_TABS = [['today', 'Today'], ['ads', 'Ready ads'], ['video', 'Video maker'], ['showcase', 'Showcase'], ['reviews', 'Review cards'], ['festive', 'Festive'], ['offer', 'Offer'], ['codes', 'Codes'], ['templates', 'Templates'], ['referrals', 'Referrals'], ['agents', 'Agents'], ['invoices', 'Invoices app'], ['cases', 'Case studies'], ['spend', 'Ad spend']];
  var LINKS_URL = 'https://www.sirraddo.com.ng/links';
  var MK_PERM = { festive: 'owner', offer: 'owner', codes: 'owner', templates: 'owner', cases: 'owner', spend: 'money' };
  function renderMarketing(view) {
    var tabs = MK_TABS.filter(function (t) { return !MK_PERM[t[0]] || (MK_PERM[t[0]] === 'owner' ? isOwner() : canDo(MK_PERM[t[0]])); });
    var tab = state.mkTab || 'today';
    if (!tabs.some(function (t) { return t[0] === tab; })) tab = 'today';
    view.appendChild(el('div', { class: 'admin-tabs admin-subtabs', role: 'group', 'aria-label': 'Marketing' }, tabs.map(function (t) {
      return el('button', { type: 'button', 'aria-pressed': t[0] === tab ? 'true' : 'false', text: t[1], onclick: function () { state.mkTab = t[0]; render(); } });
    })));
    ({ today: mkToday, cases: mkCases, ads: mkReadyAds, video: mkVideoMaker, showcase: mkShowcase, reviews: mkReviewCards, festive: mkFestive, offer: mkOffer, codes: mkCodes, templates: mkTemplates, referrals: mkReferrals, agents: mkAgents, invoices: mkInvoices, spend: mkSpend })[tab](view);
  }

  // ---------- 📁 Case studies: real projects only (no results lines, no numbers). Shown on /case-studies once 2+ are on. ----------
  function mkCases(view) {
    var card = el('section', { class: 'admin-card' }, [el('h3', { text: '📁 Case studies' }),
      el('p', { class: 'admin-hint', text: 'Real projects only. Each card shows: project name, client type, services, the problem, what we built, and a link or screenshot. With fewer than 2 switched on, /case-studies stays hidden from Google, the menu and the sitemap.' })]);
    var body = el('div'); card.appendChild(body); view.appendChild(card);
    var list = [];
    function fieldsFor(c) {
      var f = {};
      [['name', 'Project name', 80], ['client', 'Client type (e.g. school, restaurant)', 80], ['services', 'Services used', 160], ['problem', 'The problem (short)', 240], ['built', 'What we built', 300], ['link', 'Link (https://…)', 300], ['shot', 'Screenshot (/assets/work/… or https://….jpg)', 300]].forEach(function (d) {
        var inp = el(d[2] > 160 && d[0] !== 'link' && d[0] !== 'shot' ? 'textarea' : 'input', { maxlength: d[2], 'aria-label': d[1], rows: 2 }); inp.value = c[d[0]] || ''; f[d[0]] = [d[1], inp];
      });
      var on = el('input', { type: 'checkbox' }); on.checked = c.on !== false; f.on = ['Show on the website', on];
      return f;
    }
    function draw() {
      body.textContent = '';
      body.appendChild(el('p', { class: 'admin-meta', text: list.filter(function (c) { return c.on !== false; }).length + ' switched on · page ' + (list.filter(function (c) { return c.on !== false; }).length >= 2 ? 'LIVE at /case-studies' : 'hidden (needs 2)') }));
      var forms = list.map(function (c, i) {
        var f = fieldsFor(c);
        var box = el('details', { class: 'admin-more', open: !c.name ? true : null }, [el('summary', { text: (c.name || 'New case study') + (c.on === false ? ' (off)' : '') })]);
        Object.keys(f).forEach(function (k) { box.appendChild(k === 'on' ? el('label', { class: 'admin-check' }, [f.on[1], ' ' + f.on[0]]) : field(f[k][0], f[k][1])); });
        box.appendChild(el('button', { class: 'admin-btn', type: 'button', text: 'Delete', onclick: function () { if (window.confirm('Delete ' + (c.name || 'this case study') + '?')) { list.splice(i, 1); save(); } } }));
        return { c: c, f: f, box: box };
      });
      forms.forEach(function (x) { body.appendChild(x.box); });
      body.appendChild(el('div', { class: 'admin-actions' }, [
        el('button', { class: 'admin-btn', type: 'button', text: '+ Add a case study', onclick: function () { collect(); list.push({ on: true }); draw(); } }),
        el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'Save', onclick: function () { collect(); save(); } })]));
      function collect() { forms.forEach(function (x) { Object.keys(x.f).forEach(function (k) { x.c[k] = k === 'on' ? x.f.on[1].checked : x.f[k][1].value; }); }); }
    }
    function save() { api('POST', { action: 'case_studies', list: list }).then(function (j) { list = j.list; flash('Saved'); draw(); }).catch(fail); }
    api('POST', { action: 'case_studies' }).then(function (j) { list = j.list; draw(); }).catch(function (e) { body.textContent = e.message; });
  }

  // ---------- Ready ads (pictures, videos, flyers) ----------
  function adCard(ad) {
    var url = '/assets/marketing/' + ad.file + '?v=' + MK_V;
    var actions = el('div', { class: 'admin-actions' });
    if (navigator.canShare && window.File && !ad.pdf) actions.appendChild(el('button', { class: 'admin-btn admin-btn--wa', type: 'button', text: 'Share', onclick: function (e) {
      var b = e.currentTarget; b.disabled = true;
      if (navigator.clipboard) navigator.clipboard.writeText(ad.caption).catch(function () {});
      fetch(url).then(function (r) { return r.blob(); }).then(function (blob) {
        return shareFile(new File([blob], 'sirraddo-' + ad.file, { type: /\.mp4$/.test(ad.file) ? 'video/mp4' : 'image/jpeg' }), ad.caption);
      }).catch(function (err) { if (err && err.name !== 'AbortError') fail(err); }).then(function () { b.disabled = false; });
    } }));
    if (ad.pdf) actions.appendChild(el('a', { class: 'admin-btn admin-btn--primary', href: '/assets/marketing/' + ad.pdf + '?v=' + MK_V, download: 'sirraddo-' + ad.pdf, text: 'Download PDF for printing' }));
    actions.appendChild(el('a', { class: 'admin-btn', href: url, download: 'sirraddo-' + ad.file, text: ad.pdf ? 'Download picture' : 'Download' }));
    if (!ad.pdf) actions.appendChild(el('button', { class: 'admin-btn', type: 'button', text: 'Copy caption', onclick: function (e) { copyText(ad.caption, 'Caption', e.currentTarget); } }));
    var card = el('article', { class: 'admin-card mk-card' }, [
      ad.poster ? el('video', { src: url, poster: '/assets/marketing/' + ad.poster + '?v=' + MK_V, controls: true, playsinline: true, muted: true, preload: 'none', class: 'mk-img' })
        : el('img', { src: url, alt: ad.title, loading: 'lazy', class: 'mk-img' }),
      el('h3', { text: ad.title }),
      el('p', { class: 'admin-meta', text: ad.size }),
      el('p', { class: 'mk-caption', text: ad.caption }),
      actions
    ]);
    if (!ad.pdf) card.appendChild(captionBox(ad.title + ': ' + ad.caption.replace(/👉.*$/, ''), (ad.caption.match(/https:\/\/\S+/) || [LINKS_URL])[0]));
    return card;
  }
  function shareFile(file, caption) {
    var data = { files: [file], text: caption };
    if (!navigator.canShare(data)) data = { files: [file] };
    if (!navigator.canShare(data)) return Promise.reject(new Error('This device can’t share this file. Use Download instead.'));
    return navigator.share(data).then(function () { flash('Shared. The caption is copied: paste it in.'); });
  }
  function mkReadyAds(view) {
    view.appendChild(el('p', { class: 'admin-intro', text: 'Ready-made ads. On your phone, Share opens WhatsApp, Instagram, TikTok or Facebook with the file ready (the caption is copied: paste it in). Videos have no music: add a sound from the app’s own library when you post (it’s licensed there).' }));
    var groups = [['story', 'Status & Story'], ['video', 'Videos'], ['square', 'Square posts'], ['banner', 'Banner'], ['print', 'Flyers (print)']];
    var pickAd = state.adsTab || 'story';
    view.appendChild(el('div', { class: 'admin-tabs admin-subtabs', role: 'group', 'aria-label': 'Ad types' }, groups.map(function (g) {
      var n = ADS.filter(function (a) { return a.group === g[0]; }).length;
      return el('button', { type: 'button', 'aria-pressed': g[0] === pickAd ? 'true' : 'false', text: g[1] + ' (' + n + ')', onclick: function () { state.adsTab = g[0]; render(); } });
    })));
    view.appendChild(el('div', { class: 'mk-grid' }, ADS.filter(function (a) { return a.group === pickAd; }).map(adCard)));
    view.appendChild(el('p', { class: 'admin-hint', text: 'Every QR code and caption link is tagged, so Dashboard → "Where customers come from" shows which ad brought each customer. To change wording or prices, ask Claude to update scripts/make-marketing.mjs and scripts/make-videos.mjs.' }));
  }

  // ---------- AI captions (English, Pidgin, Yoruba, Hausa, Igbo) ----------
  function captionBox(topic, link) {
    var box = el('details', { class: 'mk-cap' }, [el('summary', { text: '✨ Write captions with AI' })]);
    var lang = select(['English', 'Nigerian Pidgin', 'Yoruba', 'Hausa', 'Igbo'], state.mkLang || 'English', { 'aria-label': 'Language' });
    lang.addEventListener('change', function () { state.mkLang = lang.value; });
    var out = el('div');
    var go = el('button', { class: 'admin-btn', type: 'button', text: 'Write 3 captions', onclick: function () {
      go.disabled = true; go.textContent = 'Writing…'; out.innerHTML = '';
      api('POST', { action: 'mk_captions', topic: topic, lang: lang.value, link: link }).then(function (j) {
        j.captions.forEach(function (c) {
          out.appendChild(el('div', { class: 'mk-capt' }, [el('p', { text: c }), el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: 'Copy', onclick: function (e) { copyText(c, 'Caption', e.currentTarget); } })]));
        });
      }).catch(fail).then(function () { go.disabled = false; go.textContent = 'Write 3 more'; });
    } });
    box.appendChild(el('div', { class: 'admin-actions' }, [lang, go]));
    box.appendChild(out);
    return box;
  }

  // ---------- Picture maker (canvas) ----------
  function mkFonts() {
    if (!document.fonts || !document.fonts.load) return Promise.resolve();
    return Promise.all(['800 60px Inter', '700 60px Inter', '500 60px Inter'].map(function (f) { return document.fonts.load(f).catch(function () {}); }));
  }
  function mkImg(src) {
    return new Promise(function (res) { if (!src) return res(null); var i = new Image(); i.onload = function () { res(i); }; i.onerror = function () { res(null); }; i.src = src; });
  }
  var qrCache = {};
  function mkQr(tag) {
    if (qrCache[tag]) return Promise.resolve(qrCache[tag]);
    return api('POST', { action: 'mk_qr', tag: tag }).then(function (j) {
      return mkImg('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(j.svg.replace('<svg ', '<svg width="600" height="600" '))).then(function (im) { qrCache[tag] = { img: im, url: j.url }; return qrCache[tag]; });
    });
  }
  function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
  function font(c, weight, size) { c.font = weight + ' ' + size + 'px Inter, Arial, sans-serif'; }
  function bgFill(c, w, h, a, b, d) {
    var g = c.createRadialGradient(w, 0, 0, w, 0, Math.max(w, h) * 1.1);
    g.addColorStop(0, a || '#1B3170'); g.addColorStop(0.45, b || MKC.navy); g.addColorStop(1, d || MKC.deep);
    c.fillStyle = g; c.fillRect(0, 0, w, h);
  }
  function mkLogo(c, x, y, s, align) {
    var parts = [['SI', '#fff'], ['RR', MKC.gold], ['A', '#fff'], ['DD', MKC.gold], ['O', '#fff']];
    font(c, 800, 46 * s);
    var total = parts.reduce(function (a, p) { return a + c.measureText(p[0]).width; }, 0);
    var sx = align === 'center' ? x - total / 2 : x;
    c.textBaseline = 'alphabetic'; c.textAlign = 'left';
    parts.forEach(function (p) { c.fillStyle = p[1]; c.fillText(p[0], sx, y); sx += c.measureText(p[0]).width; });
    font(c, 700, 12.5 * s); c.fillStyle = 'rgba(255,255,255,.85)';
    var gl = 'G L O B A L   L I M I T E D';
    c.fillText(gl, align === 'center' ? x - c.measureText(gl).width / 2 : x, y + 22 * s);
  }
  function wrapText(c, text, x, y, maxW, lh, maxLines, align) {
    var words = String(text || '').split(/\s+/), lines = [], line = '';
    words.forEach(function (w) { var t = line ? line + ' ' + w : w; if (c.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t; });
    if (line) lines.push(line);
    if (maxLines && lines.length > maxLines) { lines = lines.slice(0, maxLines); lines[maxLines - 1] = lines[maxLines - 1].replace(/\s*\S*$/, '') + '…'; }
    c.textAlign = align || 'left';
    lines.forEach(function (l, i) { c.fillText(l, x, y + i * lh); });
    c.textAlign = 'left';
    return y + lines.length * lh;
  }
  // Largest font size (from max down to min) at which the text fits in maxLines lines.
  function fitSize(c, text, weight, max, min, maxW, maxLines) {
    for (var s = max; s > min; s -= 2) {
      font(c, weight, s);
      var words = String(text || '').split(/\s+/), n = 1, line = '';
      for (var i = 0; i < words.length; i++) { var t = line ? line + ' ' + words[i] : words[i]; if (c.measureText(t).width > maxW && line) { n++; line = words[i]; } else line = t; }
      if (n <= maxLines) return s;
    }
    return min;
  }
  // Largest size whose wrapped text fits in maxW wide and maxH tall (line height = size × lh).
  function fitBox(c, text, weight, max, min, maxW, maxH, lh) {
    for (var s = max; s > min; s -= 2) {
      font(c, weight, s);
      var words = String(text || '').split(/\s+/), n = 1, line = '';
      for (var i = 0; i < words.length; i++) { var t = line ? line + ' ' + words[i] : words[i]; if (c.measureText(t).width > maxW && line) { n++; line = words[i]; } else line = t; }
      if (n * s * lh <= maxH) return { size: s, lines: n };
    }
    return { size: min, lines: Math.max(1, Math.floor(maxH / (min * lh))) };
  }
  function footerTop(h, fmt) { return h - (fmt === 'story' ? 260 + 110 : 190 + 70); }
  function cover(c, img, x, y, w, h) {
    if (!img) return;
    var r = Math.max(w / img.width, h / img.height), iw = img.width * r, ih = img.height * r;
    c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); c.drawImage(img, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih); c.restore();
  }
  function qrTile(c, q, x, y, size) {
    c.save(); c.shadowColor = 'rgba(0,0,0,.35)'; c.shadowBlur = 24; c.shadowOffsetY = 8;
    c.fillStyle = '#fff'; rr(c, x, y, size, size, size * 0.09); c.fill(); c.restore();
    if (q && q.img) c.drawImage(q.img, x + size * 0.07, y + size * 0.07, size * 0.86, size * 0.86);
  }
  function pill(c, text, cx, y, size, fill, color) {
    font(c, 800, size); var w = c.measureText(text).width + size * 1.4, h = size * 1.7;
    c.fillStyle = fill || MKC.gold; rr(c, cx - w / 2, y, w, h, h / 2); c.fill();
    c.fillStyle = color || MKC.deep; c.textAlign = 'center'; c.fillText(text, cx, y + h * 0.66); c.textAlign = 'left';
    return y + h;
  }
  function stars(c, n, x, y, size, align) {
    font(c, 800, size); var s = '★★★★★'.slice(0, Math.round(n)) + '☆☆☆☆☆'.slice(0, 5 - Math.round(n));
    c.fillStyle = MKC.gold; c.textAlign = align || 'left'; c.fillText(s, x, y); c.textAlign = 'left';
  }
  // A picture with Story / Square switch, Share, Download and AI captions.
  function mkOutput(title, draw, tag, topic) {
    var fmt = state.mkFmt || 'story';
    var canvas = el('canvas', { class: 'mk-canvas' });
    var box = el('article', { class: 'admin-card mk-card' });
    var sw = el('div', { class: 'admin-tabs admin-subtabs', role: 'group', 'aria-label': 'Size' });
    var status = el('p', { class: 'admin-hint', text: 'Drawing…' });
    function paint() {
      var w = 1080, h = fmt === 'story' ? 1920 : 1080;
      canvas.width = w; canvas.height = h;
      status.textContent = 'Drawing…';
      return mkFonts().then(function () { return mkQr(tag); }).then(function (q) { return draw(canvas.getContext('2d'), w, h, q, fmt); })
        .then(function () { status.textContent = (fmt === 'story' ? 'Status / Story / Reels (1080 × 1920)' : 'Post (1080 × 1080)') + ' · QR tagged "' + tag + '"'; })
        .catch(function (e) { status.textContent = 'Could not draw: ' + e.message; });
    }
    [['story', 'Status / Story'], ['square', 'Square post']].forEach(function (f) {
      sw.appendChild(el('button', { type: 'button', 'aria-pressed': f[0] === fmt ? 'true' : 'false', text: f[1], onclick: function (e) {
        fmt = state.mkFmt = f[0]; Array.prototype.forEach.call(sw.children, function (b) { b.setAttribute('aria-pressed', b === e.currentTarget ? 'true' : 'false'); }); paint();
      } }));
    });
    var name = 'sirraddo-' + tag + '.jpg';
    function blob() { return new Promise(function (res) { canvas.toBlob(res, 'image/jpeg', 0.92); }); }
    var acts = el('div', { class: 'admin-actions' });
    if (navigator.canShare && window.File) acts.appendChild(el('button', { class: 'admin-btn admin-btn--wa', type: 'button', text: 'Share', onclick: function (e) {
      var b = e.currentTarget; b.disabled = true;
      blob().then(function (bl) { return shareFile(new File([bl], name, { type: 'image/jpeg' }), ''); }).catch(function (err) { if (err && err.name !== 'AbortError') fail(err); }).then(function () { b.disabled = false; });
    } }));
    acts.appendChild(el('button', { class: 'admin-btn', type: 'button', text: 'Download', onclick: function () {
      blob().then(function (bl) { var a = el('a', { href: URL.createObjectURL(bl), download: name }); document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 2000); });
    } }));
    [el('h3', { text: title }), sw, canvas, status, acts, captionBox(topic, 'https://www.sirraddo.com.ng/websites?utm_source=post&utm_campaign=' + tag)].forEach(function (x) { box.appendChild(x); });
    paint();
    return box;
  }
  function footerQr(c, w, h, q, fmt, line) {
    var size = fmt === 'story' ? 260 : 190, y = h - size - (fmt === 'story' ? 110 : 70);
    qrTile(c, q, 84, y, size);
    font(c, 800, fmt === 'story' ? 52 : 40); c.fillStyle = '#fff';
    c.fillText(line || 'Want a website?', 84 + size + 40, y + size * 0.36);
    font(c, 800, fmt === 'story' ? 50 : 40); c.fillStyle = MKC.gold;
    c.fillText('sirraddo.com.ng', 84 + size + 40, y + size * 0.36 + (fmt === 'story' ? 70 : 54));
    font(c, 600, fmt === 'story' ? 32 : 26); c.fillStyle = MKC.soft;
    c.fillText('WhatsApp 0901 165 3172', 84 + size + 40, y + size * 0.36 + (fmt === 'story' ? 124 : 96));
  }

  // ---------- Showcase: "We built this" ----------
  function drawPhone(c, d, imgs, x, y, pw, ph) {
    c.save(); c.shadowColor = 'rgba(0,0,0,.5)'; c.shadowBlur = 50; c.shadowOffsetY = 20;
    c.fillStyle = '#1E2A4A'; rr(c, x, y, pw, ph, pw * 0.11); c.fill(); c.restore();
    var b = pw * 0.025, sx = x + b, sy = y + b, sw = pw - 2 * b, sh = ph - 2 * b;
    c.save(); rr(c, sx, sy, sw, sh, pw * 0.095); c.clip();
    c.fillStyle = '#F5F6FA'; c.fillRect(sx, sy, sw, sh);
    var hh = sh * 0.085; c.fillStyle = d.primary; c.fillRect(sx, sy, sw, hh);
    var u = sw / 100;
    if (imgs.logo) { var lh = hh * 0.6, lw = Math.min(sw * 0.35, imgs.logo.width * lh / imgs.logo.height); c.drawImage(imgs.logo, sx + 6 * u, sy + (hh - lh) / 2, lw, lh); }
    else { font(c, 800, 5 * u); c.fillStyle = '#fff'; wrapText(c, d.name, sx + 6 * u, sy + hh * 0.62, sw * 0.8, 6 * u, 1); }
    var heroH = sh * 0.36, hy = sy + hh;
    if (imgs.hero) { cover(c, imgs.hero, sx, hy, sw, heroH); c.fillStyle = 'rgba(0,0,0,.45)'; c.fillRect(sx, hy, sw, heroH); }
    else { c.fillStyle = d.primary; c.fillRect(sx, hy, sw, heroH); }
    font(c, 800, 7.2 * u); c.fillStyle = '#fff';
    var ty = wrapText(c, d.headline || d.name, sx + 6 * u, hy + heroH * 0.34, sw * 0.86, 8.4 * u, 2);
    font(c, 500, 4 * u); c.fillStyle = 'rgba(255,255,255,.9)';
    ty = wrapText(c, d.tagline, sx + 6 * u, ty + 2 * u, sw * 0.86, 5.2 * u, 2);
    font(c, 800, 4 * u); var bt = d.kind === 'store' ? 'Shop now' : 'Contact us', bw = c.measureText(bt).width + 8 * u;
    c.fillStyle = d.accent; rr(c, sx + 6 * u, ty + 2 * u, bw, 10 * u, 5 * u); c.fill();
    c.fillStyle = d.accentText || '#111'; c.fillText(bt, sx + 10 * u, ty + 8.6 * u);
    var py = hy + heroH + 5 * u;
    if (d.products && d.products.length) {
      var gw = (sw - 15 * u) / 2, gh = gw * 1.25;
      d.products.slice(0, 4).forEach(function (p, i) {
        var gx = sx + 5 * u + (i % 2) * (gw + 5 * u), gy = py + Math.floor(i / 2) * (gh + 4 * u);
        c.fillStyle = '#fff'; rr(c, gx, gy, gw, gh, 3 * u); c.fill();
        c.save(); rr(c, gx, gy, gw, gh * 0.62, 3 * u); c.clip();
        if (imgs.products[i]) cover(c, imgs.products[i], gx, gy, gw, gh * 0.62); else { c.fillStyle = '#E3E7F0'; c.fillRect(gx, gy, gw, gh * 0.62); }
        c.restore();
        font(c, 700, 3.6 * u); c.fillStyle = '#13244F'; wrapText(c, p.name, gx + 3 * u, gy + gh * 0.62 + 6 * u, gw - 6 * u, 4.4 * u, 1);
        font(c, 800, 3.6 * u); c.fillStyle = '#0E7C3A'; c.fillText(p.price ? (/^[\d,.]+$/.test(p.price) ? '₦' + Number(String(p.price).replace(/,/g, '')).toLocaleString('en-NG') : p.price) : '', gx + 3 * u, gy + gh * 0.62 + 12 * u);
      });
    } else {
      font(c, 800, 5 * u); c.fillStyle = '#13244F'; c.fillText('Welcome', sx + 6 * u, py + 6 * u);
      c.fillStyle = '#D5DAE6'; [0.86, 0.72, 0.8, 0.5].forEach(function (f, i) { rr(c, sx + 6 * u, py + 12 * u + i * 6 * u, sw * f - 12 * u, 3 * u, 1.5 * u); c.fill(); });
      c.fillStyle = d.accent; rr(c, sx + 6 * u, py + 40 * u, sw - 12 * u, 22 * u, 3 * u); c.globalAlpha = 0.25; c.fill(); c.globalAlpha = 1;
    }
    c.restore();
  }
  function drawShowcase(d) {
    return function (c, w, h, q, fmt) {
      return Promise.all([mkImg(d.logo), mkImg(d.hero)].concat((d.products || []).map(function (p) { return mkImg(p.photo); }))).then(function (im) {
        var imgs = { logo: im[0], hero: im[1], products: im.slice(2) };
        bgFill(c, w, h);
        var story = fmt === 'story';
        mkLogo(c, 84, story ? 150 : 110, story ? 1.3 : 1.05);
        font(c, 700, story ? 34 : 28); c.fillStyle = MKC.gold; c.fillText('W E   B U I L T   T H I S   F O R', 84, story ? 260 : 200);
        var ns = fitSize(c, d.name, 800, story ? 110 : 84, 50, w - 168, 2); font(c, 800, ns); c.fillStyle = '#fff';
        var y = wrapText(c, d.name, 84, (story ? 260 : 200) + ns * 1.05, w - 168, ns * 1.02, 2);
        if (story) {
          var ph = Math.min(1010, footerTop(h, fmt) - (y + 30) - 170), pw = Math.round(ph * 0.555);
          drawPhone(c, d, imgs, (w - pw) / 2, y + 30, pw, ph);
          var by = y + 30 + ph + 30;
          if (d.rating) { stars(c, d.rating.average, w / 2, by + 44, 46, 'center'); font(c, 600, 30); c.fillStyle = MKC.soft; c.textAlign = 'center'; c.fillText(d.rating.average + ' from ' + d.rating.count + ' review' + (d.rating.count === 1 ? '' : 's') + ' · ' + d.interest, w / 2, by + 92); c.textAlign = 'left'; }
          else { font(c, 600, 34); c.fillStyle = MKC.soft; c.textAlign = 'center'; c.fillText(d.interest + (d.url ? ' · ' + d.url : ''), w / 2, by + 50); c.textAlign = 'left'; }
          footerQr(c, w, h, q, fmt, 'Want yours?');
        } else {
          drawPhone(c, d, imgs, w - 84 - 400, y + 20, 400, 730);
          var ly = y + 70;
          font(c, 600, 30); c.fillStyle = MKC.soft; wrapText(c, d.interest, 84, ly, 460, 38, 2);
          if (d.rating) { stars(c, d.rating.average, 84, ly + 80, 38); font(c, 600, 26); c.fillStyle = MKC.soft; c.fillText(d.rating.average + ' from ' + d.rating.count + ' review' + (d.rating.count === 1 ? '' : 's'), 84, ly + 120); }
          if (d.url) { font(c, 700, 28); c.fillStyle = '#fff'; wrapText(c, d.url, 84, ly + 180, 460, 34, 2); }
          var size = 170, qy = h - size - 70; qrTile(c, q, 84, qy, size);
          font(c, 800, 32); c.fillStyle = '#fff'; c.fillText('Want yours?', 84 + size + 28, qy + 70);
          font(c, 800, 32); c.fillStyle = MKC.gold; c.fillText('sirraddo.com.ng', 84 + size + 28, qy + 116);
        }
      });
    };
  }
  function mkShowcase(view) {
    view.appendChild(el('p', { class: 'admin-intro', text: 'Show off websites you built. Only after the customer says yes, tick "Customer agreed": their website then also appears under "Websites we have built" on sirraddo.com.ng/websites (untick to remove it). Their photos, colours, products and star rating are used.' }));
    var list = el('div'), out = el('div', { class: 'mk-grid' });
    view.appendChild(list); view.appendChild(out);
    function draw(sites) {
      list.innerHTML = '';
      if (!sites.length) { list.appendChild(el('p', { class: 'admin-empty', text: 'No live client websites yet.' })); return; }
      sites.forEach(function (s) {
        var cb = el('input', { type: 'checkbox' }); cb.checked = Boolean(s.ok);
        cb.addEventListener('change', function () { api('POST', { action: 'mk_showcase_ok', id: s.id, ok: cb.checked }).then(function (j) { flash(cb.checked ? 'Marked: customer agreed' : 'Unmarked'); draw(j.sites); }).catch(fail); });
        list.appendChild(el('div', { class: 'admin-card mk-row' }, [
          el('div', null, [el('b', { text: s.business || s.name }), el('div', { class: 'admin-meta', text: s.interest + ' · ' + String(s.website_url || '').replace(/^https?:\/\//, '') })]),
          el('label', { class: 'admin-hint' }, [cb, ' Customer agreed']),
          el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'Make post', disabled: !s.ok, onclick: function (e) {
            var b = e.currentTarget; b.disabled = true;
            api('POST', { action: 'mk_showcase', id: s.id }).then(function (d) {
              out.innerHTML = '';
              out.appendChild(mkOutput('We built this: ' + d.name, drawShowcase(d), 'showcase-' + s.id, 'A website we built for ' + d.name + ' (' + d.interest + ')' + (d.url ? ' at ' + d.url : '')));
              out.scrollIntoView({ behavior: 'smooth' });
            }).catch(fail).then(function () { b.disabled = false; });
          } })
        ]));
      });
    }
    api('POST', { action: 'mk_showcase_list' }).then(function (j) { draw(j.sites); }).catch(fail);
  }

  // ---------- Review cards ----------
  function drawReview(rv) {
    return function (c, w, h, q, fmt) {
      bgFill(c, w, h);
      var story = fmt === 'story';
      mkLogo(c, 84, story ? 150 : 110, story ? 1.3 : 1.05);
      font(c, 800, story ? 300 : 170); c.fillStyle = MKC.gold; c.globalAlpha = 0.9; c.fillText('“', 64, story ? 520 : 290); c.globalAlpha = 1;
      stars(c, rv.stars, 84, story ? 560 : 300, story ? 70 : 48);
      var text = rv.body || '', maxW = w - 168, top = story ? 660 : 360;
      var room = footerTop(h, fmt) - 50 - (story ? 110 : 90) - top; // leave space for the name lines
      var f = fitBox(c, text, 700, story ? 76 : 56, story ? 36 : 26, maxW, room, 1.25); font(c, 700, f.size); c.fillStyle = '#fff';
      var s = f.size;
      var y = wrapText(c, text, 84, top + s * 0.9, maxW, s * 1.25, f.lines) - s * 0.5;
      font(c, 800, story ? 44 : 34); c.fillStyle = MKC.gold; c.fillText('— ' + (rv.name || 'A customer'), 84, y + (story ? 50 : 30));
      font(c, 500, story ? 30 : 24); c.fillStyle = MKC.dim; c.fillText('Review on sirraddo.com.ng', 84, y + (story ? 100 : 70));
      footerQr(c, w, h, q, fmt, 'Get your website');
    };
  }
  function mkReviewCards(view) {
    view.appendChild(el('p', { class: 'admin-intro', text: 'Your 4 and 5-star reviews (shown on your website) as branded pictures. Short reviews look best.' }));
    var list = el('div'), out = el('div', { class: 'mk-grid' });
    view.appendChild(list); view.appendChild(out);
    api('POST', { action: 'mk_reviews' }).then(function (j) {
      if (!j.reviews.length) { list.appendChild(el('p', { class: 'admin-empty', text: 'No 4 or 5-star reviews shown on your website yet. Ask happy customers to leave one at sirraddo.com.ng/websites#reviews.' })); return; }
      j.reviews.forEach(function (rv) {
        list.appendChild(el('div', { class: 'admin-card mk-row' }, [
          el('div', null, [el('b', { text: '★'.repeat(rv.stars) + ' ' + rv.name }), el('div', { class: 'admin-meta', text: rv.body.length > 140 ? rv.body.slice(0, 140) + '…' : rv.body })]),
          el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'Make picture', onclick: function () {
            out.innerHTML = '';
            out.appendChild(mkOutput('Review from ' + rv.name, drawReview(rv), 'review-' + rv.id, 'A ' + rv.stars + '-star customer review: "' + rv.body + '" by ' + rv.name));
            out.scrollIntoView({ behavior: 'smooth' });
          } })
        ]));
      });
    }).catch(fail);
  }

  // ---------- Festive pictures ----------
  var FEST_COLORS = { christmas: ['#1C6B47', '#0F5132', '#062A1A'], new_year: ['#1B3170', MKC.navy, MKC.deep], independence: ['#0E8A4F', '#006B3C', '#003D22'], eid_fitr: ['#14706B', '#0B4F4A', '#05302D'], eid_adha: ['#14706B', '#0B4F4A', '#05302D'], easter: ['#5B3E96', '#3F2A6B', '#22173B'] };
  function drawFestive(f) {
    return function (c, w, h, q, fmt) {
      var col = FEST_COLORS[f.id] || [];
      bgFill(c, w, h, col[0], col[1], col[2]);
      var story = fmt === 'story';
      mkLogo(c, w / 2, story ? 170 : 110, story ? 1.3 : 1.05, 'center');
      font(c, 400, story ? 240 : 150); c.textAlign = 'center'; c.fillStyle = '#fff'; c.fillText(f.emoji, w / 2, story ? 560 : 330); c.textAlign = 'left';
      var ts = fitSize(c, f.title, 800, story ? 130 : 96, 60, w - 168, 2); font(c, 800, ts); c.fillStyle = MKC.gold;
      var y = wrapText(c, f.title, w / 2, (story ? 640 : 400) + ts * 0.8, w - 168, ts * 1.05, 2, 'center');
      font(c, 600, story ? 46 : 34); c.fillStyle = '#fff';
      y = wrapText(c, f.message, w / 2, y + (story ? 40 : 24), w - 200, story ? 62 : 46, story ? 6 : 3, 'center');
      font(c, 600, story ? 34 : 26); c.fillStyle = MKC.soft; c.textAlign = 'center';
      c.fillText('From all of us at SIRRADDO GLOBAL LIMITED', w / 2, y + (story ? 50 : 34)); c.textAlign = 'left';
      footerQr(c, w, h, q, fmt, 'Websites from ₦50,000');
    };
  }
  function mkFestive(view) {
    view.appendChild(el('p', { class: 'admin-intro', text: 'Greeting pictures for the next festivals (the same ones as Settings → Festive greetings). Post on the day.' }));
    var out = el('div', { class: 'mk-grid' });
    api('POST', { action: 'greetings' }).then(function (j) {
      var list = el('div');
      j.festivals.slice(0, 6).forEach(function (f) {
        list.appendChild(el('div', { class: 'admin-card mk-row' }, [
          el('div', null, [el('b', { text: f.emoji + ' ' + f.name }), el('div', { class: 'admin-meta', text: niceDay(f.date) + (f.moon ? ' (moon sighting may move it)' : '') })]),
          el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'Make picture', onclick: function () {
            out.innerHTML = '';
            out.appendChild(mkOutput(f.title, drawFestive(f), 'festive-' + f.id, f.title + ' greeting from SIRRADDO GLOBAL LIMITED: ' + f.message));
            out.scrollIntoView({ behavior: 'smooth' });
          } })
        ]));
      });
      view.insertBefore(list, out);
    }).catch(fail);
    view.appendChild(out);
  }

  // ---------- Offer ----------
  function drawOffer(o) {
    return function (c, w, h, q, fmt) {
      bgFill(c, w, h);
      var story = fmt === 'story';
      var bd = story ? 170 : 130, bh = story ? 84 : 64;
      c.save(); c.translate(w, 0); c.rotate(Math.PI / 4); c.fillStyle = MKC.gold; c.fillRect(-500, bd, 1000, bh);
      font(c, 800, story ? 36 : 28); c.fillStyle = MKC.deep; c.textAlign = 'center'; c.fillText('LIMITED OFFER', 0, bd + bh * 0.66); c.restore(); c.textAlign = 'left';
      mkLogo(c, 84, story ? 150 : 110, story ? 1.3 : 1.05);
      font(c, 700, story ? 34 : 28); c.fillStyle = MKC.gold; c.fillText('S P E C I A L   O F F E R', 84, story ? 330 : 210);
      var ts = fitSize(c, o.title, 800, story ? 140 : 84, 50, w - 168, story ? 4 : 2); font(c, 800, ts); c.fillStyle = '#fff';
      var y = wrapText(c, o.title, 84, (story ? 330 : 210) + ts * 1.1, w - 168, ts * 1.02, story ? 4 : 2);
      if (o.text) { font(c, 600, story ? 46 : 30); c.fillStyle = MKC.soft; y = wrapText(c, o.text, 84, y + (story ? 50 : 16), w - 168, story ? 60 : 40, story ? 3 : 2); }
      var d = new Date(o.until + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
      var ps = story ? 48 : 30; font(c, 800, ps); var pw2 = c.measureText('Ends ' + d).width + ps * 1.4;
      pill(c, 'Ends ' + d, story ? w / 2 : 84 + pw2 / 2, Math.min(y + (story ? 70 : 24), footerTop(h, fmt) - ps * 1.7 - 30), ps);
      footerQr(c, w, h, q, fmt, 'Claim it now');
    };
  }
  function mkOffer(view) {
    var card = el('div', { class: 'admin-card' }, [el('h2', { text: 'Special offer' }), el('p', { class: 'admin-hint', text: 'While it runs, every page of your website shows a gold bar with a live countdown, the chat mentions it, and you can make ad pictures for it. The offer is applied by you on the quote.' })]);
    var title = el('input', { placeholder: 'e.g. ₦10,000 off Business websites', maxlength: 80 });
    var text = el('input', { placeholder: 'Short detail (optional), e.g. For new customers who start this month', maxlength: 200 });
    var until = el('input', { type: 'date' });
    var status = el('p', { class: 'admin-hint' });
    var out = el('div', { class: 'mk-grid' });
    function show(o) {
      out.innerHTML = '';
      if (o) { title.value = o.title || ''; text.value = o.text || ''; until.value = o.until || ''; }
      var live = o && o.on && o.until && o.until >= new Date(Date.now() + 3600000).toISOString().slice(0, 10);
      status.textContent = live ? '🔥 Showing on your website now, until the end of ' + niceDay(o.until) + '.' : o ? 'Not showing (ended or switched off).' : 'No offer set.';
      if (live) out.appendChild(mkOutput('Offer: ' + o.title, drawOffer(o), 'offer-' + o.tag, 'Limited offer: ' + o.title + (o.text ? ' (' + o.text + ')' : '') + ', ends ' + o.until));
    }
    card.appendChild(field('Offer', title)); card.appendChild(field('Detail', text)); card.appendChild(field('Last day', until));
    card.appendChild(el('div', { class: 'admin-actions' }, [
      el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'Save & show on website', onclick: function () {
        api('POST', { action: 'mk_offer_save', offer: { title: title.value, text: text.value, until: until.value, on: true } }).then(function (j) { flash('Offer is live'); show(j.offer); }).catch(fail);
      } }),
      el('button', { class: 'admin-btn', type: 'button', text: 'End offer now', onclick: function () {
        if (!window.confirm('Stop the offer now? The bar disappears from your website.')) return;
        api('POST', { action: 'mk_offer_save', offer: { remove: true } }).then(function () { flash('Offer ended'); title.value = text.value = until.value = ''; show(null); }).catch(fail);
      } })
    ]));
    card.appendChild(status);
    view.appendChild(card); view.appendChild(out);
    // Seasonal offers scheduled ahead: each shows from its first day to its last, then disappears by itself.
    var sch = el('div', { class: 'admin-card' }, [el('h2', { text: '📅 Scheduled offers' }), el('p', { class: 'admin-hint', text: 'Set them up ahead (Christmas, Ramadan, back to school, Independence Day…). Each shows the gold bar with a countdown from its first day to the end of its last day, then goes away by itself. An offer set by hand above wins while it runs. Keep it honest: real offers and real dates only.' })]);
    var schList = el('div'); sch.appendChild(schList); view.appendChild(sch);
    function drawSch(list) {
      schList.textContent = '';
      var rows = list.map(function (o) { return Object.assign({}, o); });
      rows.forEach(function (o, i) {
        var t = el('input', { value: o.title || '', maxlength: '80', placeholder: 'e.g. Christmas: 15% off all flyers (code XMAS15)' }), d = el('input', { value: o.text || '', maxlength: '200', placeholder: 'Detail (optional)' });
        var a = el('input', { type: 'date', value: o.starts || '' }), b = el('input', { type: 'date', value: o.until || '' }), on = el('input', { type: 'checkbox' }); on.checked = o.on !== false;
        [t, d, a, b].forEach(function (x) { x.addEventListener('input', function () { o.title = t.value; o.text = d.value; o.starts = a.value; o.until = b.value; }); });
        on.addEventListener('change', function () { o.on = on.checked; });
        var today = new Date(Date.now() + 3600000).toISOString().slice(0, 10), live = o.on !== false && o.starts <= today && o.until >= today;
        schList.appendChild(el('details', { class: 'admin-fold' }, [el('summary', null, [el('span', { class: 'admin-fold-title', text: (o.title || 'New offer') + (o.starts ? ' · ' + niceDay(o.starts) + ' – ' + niceDay(o.until) : '') }), live ? badge('Showing now', 'is-won') : o.until && o.until < today ? badge('Ended') : null]),
          field('Title', t), field('Detail', d), el('div', { class: 'admin-grid' }, [field('First day', a), field('Last day', b)]), el('label', { class: 'admin-check' }, [on, ' On']),
          el('button', { class: 'admin-btn admin-btn--danger', type: 'button', text: 'Delete', onclick: function () { rows.splice(i, 1); save(rows); } })]));
      });
      schList.appendChild(el('div', { class: 'admin-actions' }, [
        el('button', { class: 'admin-btn', type: 'button', text: '＋ Schedule an offer', onclick: function () { rows.push({ title: '', on: true }); drawSch(rows); schList.querySelectorAll('details')[rows.length - 1].open = true; } }),
        el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'Save scheduled offers', onclick: function () { save(rows); } })]));
      function save(l) { api('POST', { action: 'mk_offers_save', scheduled: l }).then(function (j) { flash('Saved'); drawSch(j.scheduled); }).catch(fail); }
    }
    api('POST', { action: 'mk_offer_get' }).then(function (j) { show(j.offer); drawSch(j.scheduled || []); }).catch(fail);
  }
  // 🏷 Discount and referral codes: checked and worked out on the server; tries are rate-limited.
  function mkCodes(view) {
    var card = el('div', { class: 'admin-card' }, [el('h2', { text: '🏷 Discount & referral codes' }), el('p', { class: 'admin-hint', text: 'Customers type the code on the order form. The discount shows on their order, invoice and receipt. A referral code belongs to a customer or an agent: the table shows how many orders came from it. Switch a used code off instead of deleting it, so its report stays.' })]);
    var out = el('div'); card.appendChild(out); view.appendChild(card);
    var quick = state.quick || [];
    function form(c, isNew) {
      c = c || { kind: 'percent', on: true, services: [] };
      var code = el('input', { value: c.code || '', maxlength: '20', placeholder: 'e.g. XMAS15', autocapitalize: 'characters' }); if (!isNew) code.disabled = true;
      var kind = select([['percent', '% off'], ['fixed', '₦ off']], c.kind), value = el('input', { value: c.value || '', inputmode: 'numeric', placeholder: 'e.g. 15' });
      var starts = el('input', { type: 'date', value: c.starts || '' }), ends = el('input', { type: 'date', value: c.ends || '' }), min = el('input', { value: c.min_order || '', inputmode: 'numeric', placeholder: '0' });
      var maxU = el('input', { value: c.max_uses || '', inputmode: 'numeric', placeholder: 'no limit' }), perC = el('input', { value: c.per_customer || '', inputmode: 'numeric', placeholder: 'no limit' }), on = el('input', { type: 'checkbox' }); on.checked = c.on !== false;
      var ticks = {}, svc = el('div', { class: 'catalog-svcs' }, quick.map(function (q) { ticks[q.key] = el('input', { type: 'checkbox' }); ticks[q.key].checked = (c.services || []).indexOf(q.key) !== -1; return el('label', { class: 'admin-check' }, [ticks[q.key], ' ' + q.interest]); }));
      return el('div', null, [el('div', { class: 'admin-grid' }, [field('Code', code), field('Type', kind), field('Amount', value), field('Starts', starts), field('Ends', ends), field('Minimum order (₦)', min), field('Total uses', maxU), field('Uses per customer', perC)]),
        el('details', { class: 'admin-more' }, [el('summary', { text: 'Services (none ticked = all)' }), svc]), el('label', { class: 'admin-check' }, [on, ' On']),
        el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: isNew ? 'Add code' : 'Save', onclick: function () {
          var sv = Object.keys(ticks).filter(function (k) { return ticks[k].checked; });
          api('POST', { action: 'mk_code_save', isNew: isNew, code: Object.assign({}, c, { code: code.value, kind: kind.value, value: value.value, starts: starts.value, ends: ends.value, min_order: min.value, max_uses: maxU.value, per_customer: perC.value, services: sv, on: on.checked }) })
            .then(function (j) { flash('Saved'); draw(j.codes); }).catch(fail);
        } })]);
    }
    function draw(codes) {
      out.textContent = '';
      out.appendChild(el('details', { class: 'admin-fold' }, [el('summary', { text: '＋ New code' }), form(null, true)]));
      var refName = el('input', { placeholder: 'Customer reference, e.g. SGL-0042', maxlength: '12' });
      out.appendChild(el('div', { class: 'admin-actions' }, [refName, el('button', { class: 'admin-btn', type: 'button', text: 'Make their referral code (10% off)', onclick: function () {
        var id = Number(String(refName.value).replace(/\D/g, '')); if (!id) { refName.focus(); return; }
        api('POST', { action: 'mk_code_referral', type: 'customer', id: id }).then(function (j) { flash('Referral code ready'); draw(j.codes); }).catch(fail);
      } })]));
      if (!codes.length) { out.appendChild(el('p', { class: 'admin-meta', text: 'No codes yet.' })); return; }
      out.appendChild(el('div', { class: 'ms-scroll' }, [el('table', { class: 'admin-table' }, [el('tr', null, ['Code', 'Off', 'Dates', 'Orders', 'Paid', 'Given', ''].map(function (t) { return el('th', { text: t }); }))].concat(codes.map(function (c) {
        return el('tr', null, [el('td', null, [el('b', { text: c.code }), c.owner_name ? el('br') : null, c.owner_name ? el('small', { text: (c.owner_type === 'agent' ? 'Agent: ' : 'Referral: ') + c.owner_name }) : null, c.on ? null : el('small', { text: ' (off)' })]),
          el('td', { text: c.kind === 'percent' ? c.value + '%' : naira(c.value) }), el('td', { text: (c.starts || '…') + ' → ' + (c.ends || '…') }), el('td', { text: c.uses + (c.max_uses ? '/' + c.max_uses : '') }), el('td', { text: String(c.paid_orders) }), el('td', { text: naira(c.discount_given) }),
          el('td', null, [el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: 'Edit', onclick: function (e) { var tr = e.currentTarget.closest('tr'); var f = el('tr', null, [el('td', { colspan: '7' }, [form(c, false)])]); tr.after(f); e.currentTarget.disabled = true; } }),
            c.uses ? null : el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '✕', onclick: function () { if (window.confirm('Delete ' + c.code + '?')) api('POST', { action: 'mk_code_delete', code: c.code }).then(function (j) { draw(j.codes); }).catch(fail); } })])]);
      })))]));
    }
    api('POST', { action: 'mk_codes' }).then(function (j) { draw(j.codes); }).catch(fail);
  }

  // ---------- 🛍 Template shop ----------
  // The PREVIEW-marked picture for the shop (made here; the clean file is stored privately on the server).
  function previewMark(img) {
    var w = Math.min(900, img.naturalWidth || img.width), h = Math.round(w * (img.naturalHeight || img.height) / (img.naturalWidth || img.width));
    var c = document.createElement('canvas'); c.width = w; c.height = h; var x = c.getContext('2d');
    x.drawImage(img, 0, 0, w, h);
    x.save(); x.translate(w / 2, h / 2); x.rotate(-Math.PI / 6);
    var fs = Math.round(w / 9); x.font = '900 ' + fs + 'px Inter, Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    for (var yy = -h; yy <= h; yy += fs * 2.2) for (var xx = -w; xx <= w; xx += fs * 6) {
      x.fillStyle = 'rgba(255,255,255,0.42)'; x.fillText('PREVIEW', xx + (Math.round(yy / (fs * 2.2)) % 2 ? fs * 3 : 0), yy);
      x.strokeStyle = 'rgba(19,37,79,0.35)'; x.lineWidth = Math.max(1, fs / 30); x.strokeText('PREVIEW', xx + (Math.round(yy / (fs * 2.2)) % 2 ? fs * 3 : 0), yy);
    }
    x.restore();
    x.fillStyle = 'rgba(19,37,79,0.8)'; x.fillRect(0, h - Math.round(w / 16), w, Math.round(w / 16));
    x.fillStyle = '#fff'; x.font = '700 ' + Math.round(w / 32) + 'px Inter, Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText('PREVIEW · sirraddo.com.ng/templates', w / 2, h - Math.round(w / 32));
    return c.toDataURL('image/jpeg', 0.8);
  }
  function fileData(f) { return new Promise(function (ok, bad) { var rd = new FileReader(); rd.onload = function () { ok(String(rd.result)); }; rd.onerror = bad; rd.readAsDataURL(f); }); }
  function mkTemplates(view) {
    view.appendChild(el('p', { class: 'admin-intro', text: 'Sell ready-made designs on sirraddo.com.ng/templates. Make one in the design studio (Packages → Side services → Open design studio → 🛍 Sell as template), or upload a picture here. Buyers only see a small preview with PREVIEW marks; they pay online and get a private download link that runs out after the days you set (you can send it again from the order).' }));
    var out = el('div'); view.appendChild(out);
    function draw(d) {
      out.textContent = '';
      var days = el('input', { value: d.settings.days, inputmode: 'numeric' }), maxD = el('input', { value: d.settings.max_downloads, inputmode: 'numeric' });
      var cvP = el('input', { value: d.settings.cv_price, inputmode: 'numeric' }), qrP = el('input', { value: d.settings.qr_price, inputmode: 'numeric' }), toolsOn = el('input', { type: 'checkbox' }); toolsOn.checked = d.settings.tools_on;
      out.appendChild(el('details', { class: 'admin-fold' }, [el('summary', { text: '⚙️ Download links and free tools' }),
        el('div', { class: 'admin-grid' }, [field('Link lasts (days)', days), field('Downloads per link', maxD), field('Free CV maker: clean PDF + Word (₦)', cvP), field('Free QR poster maker: clean picture + PDF (₦)', qrP)]),
        el('label', { class: 'admin-check' }, [toolsOn, ' Sell clean downloads on sirraddo.com.ng/tools (the free previews stay on either way)']),
        el('button', { class: 'admin-btn', type: 'button', text: 'Save', onclick: function () { api('POST', { action: 'dl_settings_save', settings: { days: days.value, max_downloads: maxD.value, cv_price: cvP.value, qr_price: qrP.value, tools_on: toolsOn.checked } }).then(function (j) { flash('Saved'); draw(j); }).catch(fail); } })]));
      // New template
      var draft = state.tplDraft; state.tplDraft = null;
      var title = el('input', { maxlength: '80', placeholder: 'e.g. Birthday flyer, gold', value: draft ? draft.title || '' : '' }), price = el('input', { inputmode: 'numeric', placeholder: 'e.g. 2500' });
      var cat = select(d.cats.map(function (c) { return [c, c]; }), draft && draft.cat || 'Flyers'), note = el('input', { maxlength: '300', placeholder: 'Optional: size, what to change…' });
      var pic = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp' }), edit = el('input', { type: 'file', accept: '.pdf,.svg,.zip,.png,.jpg' }), editLink = el('input', { placeholder: 'Optional: https:// link to an editable copy' });
      var lic = el('input', { type: 'checkbox' }), shown = el('img', { class: 'tpl-adm-prev', alt: '' }), msg = el('p', { class: 'admin-meta' });
      var image = draft ? draft.image : '', preview = '';
      function makePreview(src) { var im = new Image(); im.onload = function () { preview = previewMark(im); shown.src = preview; }; im.src = src; }
      if (image) makePreview(image);
      pic.addEventListener('change', function () { var f = pic.files[0]; if (!f) return; if (f.size > 12 * 1048576) { msg.textContent = 'Too big (max 12 MB).'; return; } fileData(f).then(function (u) { image = u; makePreview(u); }); });
      out.appendChild(el('details', { class: 'admin-fold', open: draft ? 'open' : null }, [el('summary', { text: '＋ New template' }),
        el('div', { class: 'admin-grid' }, [field('Title', title), field('Price (₦)', price), field('Category', cat), field('Note for buyers', note), field('Design picture (clean, full size)', pic), field('Editable copy file (optional)', edit), field('Editable copy link (optional)', editLink)]),
        shown, el('label', { class: 'admin-check' }, [lic, ' I made this, and every font, photo and icon in it is safe to sell (commercial use).']), msg,
        el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'Publish to the shop', onclick: function (e) {
          var b = e.currentTarget; msg.textContent = '';
          if (!image || !preview) { msg.textContent = 'Choose the design picture first.'; return; }
          b.disabled = true; b.textContent = 'Uploading…';
          var ef = edit.files[0];
          (ef ? (ef.size > 10 * 1048576 ? Promise.reject(new Error('Editable copy too big (max 10 MB).')) : fileData(ef).then(function (u) { return { name: ef.name, data: u.replace(/^data:[^;]*;/, 'data:' + (ef.type || 'application/octet-stream') + ';') }; })) : Promise.resolve(null))
            .then(function (ed) { return api('POST', { action: 'tpl_save', template: { title: title.value, price: price.value, cat: cat.value, note: note.value, image: image, preview: preview, edit: ed, edit_link: editLink.value, licence: lic.checked } }); })
            .then(function (j) { flash('Published'); draw(j); }).catch(function (er) { msg.textContent = er.message; }).then(function () { b.disabled = false; b.textContent = 'Publish to the shop'; });
        } })]));
      if (!d.templates.length) { out.appendChild(el('p', { class: 'admin-empty', text: 'No templates yet.' })); return; }
      out.appendChild(el('p', { class: 'admin-meta', text: d.templates.length + ' templates · ' + d.templates.reduce(function (n, t) { return n + t.sales; }, 0) + ' sold · ' + naira(d.templates.reduce(function (n, t) { return n + t.revenue; }, 0)) }));
      d.templates.forEach(function (t) {
        var on = el('input', { type: 'checkbox' }); on.checked = t.on;
        var tt = el('input', { value: t.title, maxlength: '80' }), pp = el('input', { value: t.price, inputmode: 'numeric' }), cc = select(d.cats.map(function (c) { return [c, c]; }), t.cat);
        out.appendChild(el('div', { class: 'admin-card tpl-adm' }, [el('img', { src: t.preview, alt: '', class: 'tpl-adm-thumb', loading: 'lazy' }),
          el('div', null, [el('b', { text: t.title }), el('div', { class: 'admin-meta', text: naira(t.price) + ' · ' + t.cat + ' · ' + t.sales + ' sold (' + naira(t.revenue) + ')' + (t.orders > t.sales ? ' · ' + (t.orders - t.sales) + ' unpaid' : '') + (t.on ? '' : ' · off') }),
            el('details', { class: 'admin-more' }, [el('summary', { text: 'Edit' }), el('div', { class: 'admin-grid' }, [field('Title', tt), field('Price (₦)', pp), field('Category', cc)]), el('label', { class: 'admin-check' }, [on, ' On sale']),
              el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'Save', onclick: function () { api('POST', { action: 'tpl_save', template: { id: t.id, title: tt.value, price: pp.value, cat: cc.value, note: t.note, edit_link: t.edit_link, on: on.checked } }).then(function (j) { flash('Saved'); draw(j); }).catch(fail); } }),
                t.orders ? null : el('button', { class: 'admin-btn', type: 'button', text: 'Delete', onclick: function () { if (window.confirm('Delete ' + t.title + '?')) api('POST', { action: 'tpl_delete', id: t.id }).then(function (j) { draw(j); }).catch(fail); } })])]),
            el('small', { class: 'admin-hint', text: t.licence })])]));
      });
    }
    api('POST', { action: 'tpl_list' }).then(draw).catch(fail);
  }

  // ---------- Referrals ----------
  function mkReferrals(view) {
    var card = el('div', { class: 'admin-card' }, [el('h2', { text: 'Referral programme' }),
      el('p', { class: 'admin-hint', text: 'Every live customer gets their own link (in their Manage page, and under their client card → Referrals). When a business comes from it and pays, the customer earns the reward below. You give it on their next renewal and tap "Reward given".' })]);
    var reward = el('input', { value: (state.settings && state.settings.referral_reward) || '₦5,000 off your next renewal', maxlength: 120 });
    card.appendChild(field('Reward for each business that pays', reward));
    if (!isOwner()) reward.disabled = true;
    if (isOwner()) card.appendChild(el('button', { class: 'admin-btn', type: 'button', text: 'Save reward', onclick: function () {
      api('POST', { action: 'settings', settings: { referral_reward: reward.value } }).then(function (j) { state.settings = j.settings; flash('Saved'); }).catch(fail);
    } }));
    view.appendChild(card);
    var top = el('div', { class: 'admin-card' }, [el('h2', { text: 'Top referrers' }), el('p', { class: 'admin-hint', text: 'Loading…' })]);
    view.appendChild(top);
    api('POST', { action: 'mk_ref_top' }).then(function (j) {
      top.lastChild.remove();
      top.appendChild(j.top.length ? el('ul', { class: 'admin-mini' }, j.top.map(function (t) {
        return el('li', null, [el('b', { text: t.business || t.name }), ' · code ' + t.ref_code + ' · ' + t.sent + ' sent · ' + t.paid + ' paid']);
      })) : el('p', { class: 'admin-empty', text: 'No referrals yet. Remind happy customers about their link (it’s on their Manage page).' }));
    }).catch(fail);
  }

  // ---------- Marketing → Invoices app: businesses using SIRRADDO Invoices (sirraddo.com.ng/invoices) ----------
  function mkInvoices(view) {
    var box = el('div'); view.appendChild(box);
    box.appendChild(el('p', { class: 'admin-hint', text: 'Loading…' }));
    function naira(n) { return '₦' + Math.round(Number(n || 0) / 100).toLocaleString('en-NG'); }
    function draw(j) {
      box.textContent = '';
      var sw = el('input', { type: 'checkbox' }); sw.checked = j.on;
      sw.onchange = function () { api('POST', { action: 'inv_switch', on: sw.checked }).then(function (x) { flash(x.on ? 'Sign-ups are open' : 'Sign-ups are closed'); draw(x); }).catch(fail); };
      box.appendChild(el('div', { class: 'admin-card' }, [el('h2', { text: 'SIRRADDO Invoices' }),
        el('p', { class: 'admin-hint' }, ['Businesses make quotes, invoices and receipts at ', el('a', { href: '/invoices', target: '_blank', rel: 'noopener', text: 'sirraddo.com.ng/invoices' }),
          '. Their customers pay them directly (bank transfer or their own Paystack); only Pro fees (₦2,000 a month / ₦20,000 a year) come to SIRRADDO. Agents get 10% of a business\'s first Pro payment.']),
        el('label', { class: 'admin-check' }, [sw, ' Open for new sign-ups (off: the page says it isn\'t open; existing businesses keep working)']),
        el('div', { class: 'admin-tiles' }, [
          el('div', { class: 'admin-tile' }, [el('span', { class: 'admin-tile-label', text: 'Businesses' }), el('strong', { text: String(j.totals.businesses) })]),
          el('div', { class: 'admin-tile' }, [el('span', { class: 'admin-tile-label', text: 'On Pro now' }), el('strong', { text: String(j.totals.pro) })]),
          el('div', { class: 'admin-tile' }, [el('span', { class: 'admin-tile-label', text: 'Pro income (all time)' }), el('strong', { text: naira(j.totals.income) })])])]));
      var list = el('div', { class: 'admin-card' }, [el('h2', { text: 'Businesses' })]);
      if (!j.businesses.length) list.appendChild(el('p', { class: 'admin-empty', text: 'No businesses yet. Share sirraddo.com.ng/invoices.' }));
      j.businesses.forEach(function (b) {
        var line = b.phone + ' · ' + b.invoices + ' invoices, ' + b.quotes + ' quotes · ' + (b.pro ? 'Pro until ' + b.pro_until : 'Free') + (b.paid_us ? ' · paid us ' + naira(b.paid_us) : '') + (b.paystack ? ' · Paystack on' : '') + (b.came_from ? ' · from ' + b.came_from : '') + (b.active ? '' : ' · PAUSED');
        list.appendChild(el('div', { class: 'admin-more' }, [el('b', { text: b.name }), el('p', { class: 'admin-hint', text: line }),
          el('div', { class: 'admin-row' }, [
            el('button', { class: 'admin-btn', type: 'button', text: '+30 days Pro', onclick: function () { api('POST', { action: 'inv_update', id: b.id, give_days: 30 }).then(function () { flash('Added 30 days'); load(); }).catch(fail); } }),
            el('button', { class: 'admin-btn', type: 'button', text: 'New password', onclick: function () {
              if (!window.confirm('Give ' + b.name + ' a new temporary password? Their old one stops working.')) return;
              api('POST', { action: 'inv_reset', id: b.id }).then(function (x) {
                var msg = 'Hello, your new SIRRADDO Invoices password is ' + x.password + '\nLog in at https://www.sirraddo.com.ng/invoices-app?login=1 with your phone number, then change it in Settings.';
                window.open('https://wa.me/234' + String(x.phone).replace(/^0/, '') + '?text=' + encodeURIComponent(msg), '_blank', 'noopener');
                flash('New password: ' + x.password);
              }).catch(fail);
            } }),
            el('button', { class: 'admin-btn', type: 'button', text: b.active ? 'Pause' : 'Unpause', onclick: function () { api('POST', { action: 'inv_update', id: b.id, active: !b.active }).then(load).catch(fail); } })])]));
      });
      box.appendChild(list);
    }
    function load() { api('POST', { action: 'inv_list' }).then(draw).catch(fail); }
    load();
  }

  // ---------- Marketing → Agents: people who bring clients for a commission ----------
  function mkAgents(view) {
    var head = el('div', { class: 'admin-card' }, [el('h2', { text: 'Agents' }),
      el('p', { class: 'admin-hint' }, ['People apply on ', el('a', { href: '/agents', target: '_blank', rel: 'noopener', text: 'sirraddo.com.ng/agents' }),
        '. Approve them here and they get their own link. Requests that come through it are theirs (the request shows “agent:CODE” as where it came from; you can also set that by hand if a client mentions an agent code). They earn the commission on what that client pays for the build in the first 12 months, and see it all on their dashboard.'])]);
    view.appendChild(head);
    var box = el('div'); view.appendChild(box);
    box.appendChild(el('p', { class: 'admin-hint', text: 'Loading…' }));
    var openId = null;
    function draw(j) {
      box.textContent = '';
      if (isOwner()) {
        var rate = el('input', { type: 'number', min: 1, max: 50, value: j.rate, inputmode: 'decimal' });
        var min = el('input', { type: 'number', min: 1000, step: 500, value: j.min, inputmode: 'numeric' });
        var tiers = el('input', { value: j.tiers.length ? j.tiers.map(function (t) { return t.clients + ':' + t.rate; }).join(', ') : 'off', placeholder: '5:12, 15:15' });
        var inv = el('input', { type: 'number', min: 0, step: 500, value: j.inviteBonus, inputmode: 'numeric' });
        box.appendChild(el('div', { class: 'admin-card' }, [el('h2', { text: 'Commission' }),
          el('div', { class: 'admin-grid2' }, [field('Commission (% of what the client pays for the build)', rate), field('Smallest payout (₦)', min),
            field('Levels (from the Nth paying client, this %)', tiers, '"5:12, 15:15" = from the 5th paying client 12% (Silver), from the 15th 15% (Gold). "off" = everyone at the base %.'),
            field('Invite bonus (₦)', inv, 'Paid to an agent when someone they invited earns their first commission. 0 = none.')]),
          el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'Save', onclick: function () { api('POST', { action: 'agents_settings', rate: rate.value, min: min.value, tiers: tiers.value, invite_bonus: inv.value }).then(function (x) { flash('Saved'); draw(x); }).catch(fail); } })]));
        // Announcements
        var nt = el('input', { placeholder: 'Title, e.g. December promo', maxlength: 120 }), nbody = el('textarea', { rows: 3, maxlength: 1500, placeholder: 'What agents should know' }), nlink = el('input', { placeholder: 'Link (optional), https://…' });
        var nmail = el('input', { type: 'checkbox' });
        var news = el('div', { class: 'admin-card' }, [el('h2', { text: 'Announcements to agents' }), el('p', { class: 'admin-hint', text: 'Shows at the top of every agent\'s dashboard. Tick email to also send it (up to 60 agents, from today\'s email allowance).' }),
          nt, nbody, nlink, el('label', { class: 'admin-check' }, [nmail, ' Also email it to agents']),
          el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'Post announcement', onclick: function () {
            api('POST', { action: 'agent_news', title: nt.value, body: nbody.value, link: nlink.value, email: nmail.checked }).then(function (x) { flash(x.emailed ? 'Posted and emailed to ' + x.emailed : 'Posted'); draw(x); }).catch(fail);
          } })]);
        if (j.news.length) news.appendChild(el('ul', { class: 'admin-mini' }, j.news.map(function (n) {
          return el('li', null, [el('b', { text: n.title }), ' · ' + new Date(n.created_at).toLocaleDateString('en-GB') + (n.emailed ? ' · emailed ' + n.emailed : '') + ' ',
            el('button', { class: 'admin-btn', type: 'button', text: 'Delete', onclick: function () { if (window.confirm('Delete this announcement?')) api('POST', { action: 'agent_news_delete', id: n.id }).then(draw).catch(fail); } })]);
        })));
        box.appendChild(news);
      }
      if (j.top && j.top.length) box.appendChild(el('div', { class: 'admin-card' }, [el('h2', { text: '🏆 Top agents this month' }), el('ol', { class: 'admin-mini' }, j.top.map(function (t) { return el('li', { text: t.name + (t.city ? ' (' + t.city + ')' : '') + ' · ' + t.clients + ' paying' }); })),
        el('p', { class: 'admin-hint', text: 'Reward the top agent with "Add bonus" on their card below.' })]));
      var pending = j.agents.filter(function (a) { return a.status === 'pending'; });
      var owed = j.agents.filter(function (a) { return a.payout_requested_at; });
      var list = el('div', { class: 'admin-card' }, [el('h2', { text: 'Your agents (' + j.agents.filter(function (a) { return a.status === 'active'; }).length + ' active)' })]);
      if (pending.length || owed.length) list.appendChild(el('p', { class: 'admin-flag', text: [pending.length ? pending.length + ' waiting for approval' : '', owed.length ? owed.length + ' asked for a payout' : ''].filter(Boolean).join(' · ') }));
      if (!j.agents.length) list.appendChild(el('p', { class: 'admin-empty', text: 'No agents yet. Share sirraddo.com.ng/agents on your status and pages to find some.' }));
      j.agents.forEach(function (a) { list.appendChild(agentRow(a, j)); });
      box.appendChild(list);
    }
    function agentRow(a, j) {
      var badge = { pending: 'Waiting for approval', active: 'Active', paused: 'Paused', declined: 'Declined' }[a.status] || a.status;
      var d = el('details', { class: 'admin-agent', open: a.id === openId || a.status === 'pending' || a.payout_requested_at ? true : null });
      d.addEventListener('toggle', function () { if (d.open) openId = a.id; });
      d.appendChild(el('summary', null, [el('b', { text: a.name }), ' · ' + (a.code || 'no code yet') + ' · ' + badge + (a.status === 'active' ? ' · ' + a.count + ' sent · ' + a.clients + ' paying · balance ' + naira(a.balance) : '') + (a.payout_requested_at ? ' · 💰 payout requested' : '')]));
      var num = waNumber(a.phone);
      d.appendChild(el('p', { class: 'admin-meta', text: [a.phone, a.email, a.city, 'applied ' + new Date(a.created_at).toLocaleDateString('en-GB'), a.last_login_at ? 'last log in ' + new Date(a.last_login_at).toLocaleDateString('en-GB') : 'never logged in', a.status === 'active' ? (a.trained_at ? '🎓 trained' : 'not trained yet') : null].filter(Boolean).join(' · ') }));
      if (a.pitch) d.appendChild(el('p', { class: 'admin-meta', text: 'How they’ll find clients: ' + a.pitch }));
      if (a.link) d.appendChild(el('p', { class: 'admin-meta', text: 'Link: ' + a.link + ' · commission ' + a.rate + '%' + (a.own_rate != null ? ' (their own rate)' : '') }));
      if (a.status === 'active') d.appendChild(el('p', { class: 'admin-meta', text: a.level + ' · commission ' + naira(a.earned) + (a.bonusTotal ? ' · bonuses ' + naira(a.bonusTotal) : '') + (a.inviteTotal ? ' · invite bonuses ' + naira(a.inviteTotal) : '') + ' · paid ' + naira(a.paidOut) + ' · balance ' + naira(a.balance) + (a.prospects ? ' · ' + a.prospects + ' registered prospect' + (a.prospects === 1 ? '' : 's') : '') + (a.invites ? ' · invited ' + a.invites + ' agent' + (a.invites === 1 ? '' : 's') : '') }));
      if (a.invited_by) d.appendChild(el('p', { class: 'admin-meta', text: 'Invited by ' + a.invited_by }));
      var acts = el('div', { class: 'admin-actions' });
      if (isOwner()) {
        var set = function (status, ok) { return function () { api('POST', { action: 'agent_update', id: a.id, status: status }).then(function (x) { flash(ok); openId = a.id; draw(x); }).catch(fail); }; };
        if (a.status !== 'active') acts.appendChild(el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: a.status === 'pending' ? 'Approve' : 'Make active', onclick: set('active', 'Approved') }));
        if (a.status === 'pending') acts.appendChild(el('button', { class: 'admin-btn', type: 'button', text: 'Decline', onclick: function () { if (window.confirm('Decline ' + a.name + '?')) set('declined', 'Declined')(); } }));
        if (a.status === 'active') acts.appendChild(el('button', { class: 'admin-btn', type: 'button', text: 'Pause', onclick: function () { if (window.confirm('Pause ' + a.name + '? They can’t log in while paused; their clients still count.')) set('paused', 'Paused')(); } }));
        if (num && a.status === 'active') acts.appendChild(el('a', { class: 'admin-btn admin-btn--wa', target: '_blank', rel: 'noopener', text: 'Welcome on WhatsApp',
          href: 'https://wa.me/' + num + '?text=' + encodeURIComponent('Hello ' + a.name.split(' ')[0] + ', welcome to SIRRADDO agents! 🎉 You’re approved. Your link: ' + a.link + '\nYou earn ' + a.rate + '% when a business you bring pays for their website. Log in to your dashboard at https://www.sirraddo.com.ng/agents#login with your WhatsApp number and password: it has ready messages to share.') }));
        acts.appendChild(el('button', { class: 'admin-btn', type: 'button', text: 'Reset password', onclick: function () {
          if (!window.confirm('Give ' + a.name + ' a new temporary password?')) return;
          api('POST', { action: 'agent_reset', id: a.id }).then(function (x) {
            var msg = 'Hello ' + a.name.split(' ')[0] + ', your temporary SIRRADDO agent password is ' + x.password + ' . Log in at https://www.sirraddo.com.ng/agents#login and choose your own.';
            window.prompt('Send this to them on WhatsApp (it’s shown once):', msg);
            if (num) window.open('https://wa.me/' + num + '?text=' + encodeURIComponent(msg), '_blank', 'noopener');
          }).catch(fail);
        } }));
        var own = el('input', { type: 'number', min: 1, max: 50, placeholder: String(j.rate), value: a.own_rate != null ? a.own_rate : '', style: 'max-width:90px' });
        acts.appendChild(el('span', { class: 'admin-inline' }, ['Own %', own, el('button', { class: 'admin-btn', type: 'button', text: 'Set', onclick: function () { api('POST', { action: 'agent_update', id: a.id, rate: own.value }).then(function (x) { flash('Saved'); openId = a.id; draw(x); }).catch(fail); } })]));
      }
      if (isOwner() && a.status === 'active') {
        acts.appendChild(el('button', { class: 'admin-btn', type: 'button', text: 'Add bonus', onclick: function () {
          var amt = window.prompt('Bonus for ' + a.name + ' (₦):', '5000'); if (!amt) return;
          var why = window.prompt('What is it for? (they see this)', 'Top agent of the month'); if (why == null) return;
          api('POST', { action: 'agent_bonus', id: a.id, amount: amt, note: why }).then(function (x) { flash('Bonus added'); openId = a.id; draw(x); }).catch(fail);
        } }));
      }
      d.appendChild(acts);
      // Pay
      if (isOwner() && a.status !== 'pending') {
        var bank = a.bank ? a.bank.bank + ' · ' + a.bank.account_no + ' · ' + a.bank.account_name : 'No bank details yet';
        var amt = el('input', { inputmode: 'numeric', value: a.balance > 0 ? a.balance : '', placeholder: 'Amount' });
        var ref = el('input', { placeholder: 'Transfer reference (optional)', maxlength: 80 });
        d.appendChild(el('div', { class: 'admin-golive' }, [el('span', { class: 'admin-label', text: 'Record a payout' }), el('p', { class: 'admin-meta', text: bank }),
          el('div', { class: 'admin-grid2' }, [amt, ref]),
          el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'I’ve paid them', disabled: !a.bank, onclick: function () {
            if (!window.confirm('Record ' + naira(amt.value) + ' paid to ' + a.name + '? They’ll get an email.')) return;
            api('POST', { action: 'agent_payout', id: a.id, amount: amt.value, ref: ref.value }).then(function (x) { flash('Payout recorded'); openId = a.id; draw(x); }).catch(fail);
          } })]));
      }
      if (a.leads.length) d.appendChild(el('ul', { class: 'admin-mini' }, a.leads.map(function (l) {
        return el('li', null, [el('b', { text: l.business || l.name }), ' · ' + l.interest + ' · ' + l.status + (l.self ? ' · their own business (not counted)' : '') + (l.paid != null ? ' · paid ' + naira(l.paid) : '') + ' · earns ' + naira(l.earned) + (l.rate ? ' (' + l.rate + '%)' : '')]);
      })));
      if (a.payouts.length) d.appendChild(el('p', { class: 'admin-meta', text: 'Payouts: ' + a.payouts.map(function (p) { return naira(p.amount) + ' on ' + new Date(p.created_at).toLocaleDateString('en-GB') + (p.ref ? ' (' + p.ref + ')' : ''); }).join(', ') }));
      return d;
    }
    api('POST', { action: 'agents_list' }).then(draw).catch(function (e) { box.textContent = ''; box.appendChild(el('p', { class: 'admin-error', text: e.message })); });
  }

  // Client card → Referrals
  function referralBlock(r) {
    var box = el('div', { class: 'admin-golive' }, [el('span', { class: 'admin-label', text: 'Referrals' })]);
    var body = el('div');
    function draw(j) {
      body.innerHTML = '';
      var msg = 'Hello ' + String(r.name).split(' ')[0] + ', thank you for working with us! 🎁 Know a business that needs a website? Share your link: ' + j.link + '\nFor each business that pays for a website, you get ' + j.reward + '.';
      body.appendChild(el('p', { class: 'admin-meta', text: 'Code ' + j.code + ' · ' + j.list.length + ' came · ' + j.paid + ' paid · rewards given ' + j.used + ' of ' + j.paid }));
      var num = waNumber(r.contact);
      body.appendChild(el('div', { class: 'admin-actions' }, [
        el('button', { class: 'admin-btn', type: 'button', text: 'Copy link', onclick: function (e) { copyText(j.link, 'Link', e.currentTarget); } }),
        num ? el('a', { class: 'admin-btn admin-btn--wa', href: 'https://wa.me/' + num + '?text=' + encodeURIComponent(msg), target: '_blank', rel: 'noopener', text: 'Send their link on WhatsApp' }) : null,
        j.paid > j.used ? el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'Reward given (1)', onclick: function () { api('POST', { action: 'mk_ref_use', id: r.id, n: 1 }).then(draw).catch(fail); } }) : null
      ]));
      if (j.list.length) body.appendChild(el('ul', { class: 'admin-mini' }, j.list.map(function (x) { return el('li', null, [el('b', { text: x.business || x.name }), ' · ' + x.interest + ' · ' + x.status]); })));
    }
    box.appendChild(el('button', { class: 'admin-btn', type: 'button', text: 'Show referrals', onclick: function (e) { e.currentTarget.remove(); api('POST', { action: 'mk_ref', id: r.id }).then(draw).catch(fail); } }));
    box.appendChild(body);
    return box;
  }

  // ---------- Ad spend ----------
  function mkSpend(view) {
    var card = el('div', { class: 'admin-card' }, [el('h2', { text: 'What you spent on ads' }),
      el('p', { class: 'admin-hint', text: 'Type each top-up or boost. Use the same campaign name as in your ad link (…?utm_source=facebook&utm_campaign=ibadan-test → "ibadan-test"; for QR flyers use e.g. "flyer-a5"). The table shows what each campaign cost per enquiry and per paying customer.' })]);
    var day = el('input', { type: 'date', value: new Date(Date.now() + 3600000).toISOString().slice(0, 10) });
    var plat = select(['Facebook / Instagram', 'Google', 'TikTok', 'WhatsApp', 'Flyers / print', 'Other'], 'Facebook / Instagram', { 'aria-label': 'Where' });
    var tags = {};
    state.requests.forEach(function (r) { if (r.came_from && / \/ /.test(r.came_from)) tags[r.came_from.split(' / ')[1]] = 1; });
    var dl = el('datalist', { id: 'mk-tags' }, Object.keys(tags).concat(['flyer-a5', 'qr-card', 'banner']).map(function (t) { return el('option', { value: t }); }));
    var tag = el('input', { placeholder: 'Campaign name, e.g. ibadan-test', list: 'mk-tags' });
    var amount = el('input', { type: 'text', inputmode: 'numeric', placeholder: 'Amount in ₦, e.g. 5000' });
    var note = el('input', { placeholder: 'Note (optional)' });
    var table = el('div'), entries = el('div');
    function draw(j) {
      table.innerHTML = ''; entries.innerHTML = '';
      if (!j.report.length) table.appendChild(el('p', { class: 'admin-empty', text: 'Nothing yet.' }));
      else table.appendChild(el('div', { class: 'admin-table-wrap' }, [el('table', { class: 'admin-table' }, [
        el('thead', null, [el('tr', null, ['Campaign', 'Spent', 'Enquiries', 'Paid', 'Cost / enquiry', 'Cost / paying customer', 'They paid you'].map(function (x) { return el('th', { text: x }); }))]),
        el('tbody', null, j.report.map(function (x) {
          return el('tr', null, [x.tag + ' (' + x.platforms + ')', naira(x.spend), String(x.leads), String(x.paid), x.perLead == null ? '-' : naira(x.perLead), x.perPaid == null ? '-' : naira(x.perPaid), naira(x.value)].map(function (v, i) { return el('td', { text: v, class: i === 6 && x.value > x.spend ? 'is-good' : '' }); }));
        }))
      ])]));
      entries.appendChild(el('ul', { class: 'admin-mini' }, j.spend.slice(0, 30).map(function (s) {
        return el('li', null, [niceDay(String(s.day).slice(0, 10)) + ' · ' + s.platform + ' · ', el('b', { text: s.tag }), ' · ' + naira(s.amount) + (s.note ? ' · ' + s.note : '') + ' ',
          el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: 'Delete', onclick: function () { api('POST', { action: 'mk_spend_del', spend_id: s.id }).then(draw).catch(fail); } })]);
      })));
    }
    [field('Date', day), field('Where', plat), field('Campaign', tag), field('Amount (₦)', amount), field('Note', note)].forEach(function (x) { card.appendChild(x); });
    card.appendChild(dl);
    card.appendChild(el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'Add', onclick: function () {
      api('POST', { action: 'mk_spend_add', entry: { day: day.value, platform: plat.value, tag: tag.value, amount: amount.value, note: note.value } }).then(function (j) { amount.value = ''; note.value = ''; flash('Added'); draw(j); }).catch(fail);
    } }));
    view.appendChild(card);
    view.appendChild(el('h2', { class: 'admin-h2', text: 'Which ads pay off' })); view.appendChild(table);
    view.appendChild(el('h2', { class: 'admin-h2', text: 'Entries' })); view.appendChild(entries);
    api('POST', { action: 'mk_spend' }).then(draw).catch(fail);
  }

  // ---------- Video maker: AI writes the scenes, this browser animates and records them ----------
  // Recorded with MediaRecorder from the canvas: MP4 where the browser can (newer Chrome, Safari), otherwise WebM.
  function vmMime() {
    if (!window.MediaRecorder) return null;
    var list = ['video/mp4;codecs=avc1.42E01E', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
    for (var i = 0; i < list.length; i++) if (MediaRecorder.isTypeSupported(list[i])) return list[i];
    return null;
  }
  var vmEase = function (x) { return x <= 0 ? 0 : x >= 1 ? 1 : 1 - Math.pow(1 - x, 3); };
  function vmTimeline(sc) {
    var parts = [{ kind: 'hook', d: 3.6, s: sc.hook }];
    sc.scenes.forEach(function (x) { parts.push({ kind: x.type, d: x.type === 'message' ? 4.2 : 5, s: x }); });
    parts.push({ kind: 'end', d: 5, s: sc });
    var t = 0; parts.forEach(function (p) { p.t0 = t; t += p.d; });
    return { parts: parts, total: t };
  }
  function vmTick(c, x, y, s) {
    c.save(); c.strokeStyle = MKC.gold; c.lineWidth = s * 0.16; c.lineCap = 'round'; c.lineJoin = 'round';
    c.beginPath(); c.moveTo(x, y - s * 0.35); c.lineTo(x + s * 0.35, y); c.lineTo(x + s, y - s * 0.75); c.stroke(); c.restore();
  }
  // Draws frame t (seconds). W×H is 720×1280 (scaled from the 1080 layouts by k).
  function vmDraw(c, W, H, sc, tl, t, q) {
    var k = W / 1080;
    bgFill(c, W, H);
    var part = tl.parts[tl.parts.length - 1];
    for (var i = 0; i < tl.parts.length; i++) if (t < tl.parts[i].t0 + tl.parts[i].d) { part = tl.parts[i]; break; }
    var lt = t - part.t0;
    var out = part.kind === 'end' ? 1 : 1 - vmEase((lt - (part.d - 0.35)) / 0.35);
    var at = function (t0) { return vmEase((lt - t0) / 0.5) * out; };
    var up = function (a) { return (1 - a) * 60 * k; };
    c.save(); c.scale(k, k);
    var w = 1080, h = 1920, a;
    if (part.kind === 'hook') {
      a = at(0.1); c.globalAlpha = a; mkLogo(c, w / 2, 520 - up(a) / k, 1.6, 'center');
      a = at(0.5); c.globalAlpha = a; var f = fitBox(c, part.s.title, 800, 140, 70, w - 168, 620, 1.04); font(c, 800, f.size); c.fillStyle = '#fff';
      var y = wrapText(c, part.s.title, w / 2, 760 + up(a) / k + f.size, w - 168, f.size * 1.04, f.lines, 'center');
      if (part.s.sub) { a = at(1.1); c.globalAlpha = a; font(c, 700, 56); c.fillStyle = MKC.gold; wrapText(c, part.s.sub, w / 2, y + 60 + up(a) / k, w - 200, 70, 3, 'center'); }
    } else if (part.kind === 'points' || part.kind === 'price') {
      // Centre the block vertically: work out its height first.
      var np = (part.s.points || []).length, blockH;
      if (part.kind === 'price') { var ps0 = fitBox(c, part.s.price, 800, 190, 90, w - 168, 220, 1).size; blockH = 40 + 30 + ps0 + 120 + np * 130; }
      else { var ft0 = fitBox(c, part.s.title, 800, 110, 60, w - 168, 360, 1.04); blockH = ft0.lines * ft0.size * 1.04 + 90 + np * 130; }
      var y0 = Math.max(300, (h - blockH) / 2);
      if (part.kind === 'price') {
        a = at(0.1); c.globalAlpha = a; font(c, 700, 40); c.fillStyle = MKC.gold; c.fillText(String(part.s.label || '').toUpperCase().split('').join(' '), 84, y0);
        a = at(0.35); c.globalAlpha = a; var ps = fitBox(c, part.s.price, 800, 190, 90, w - 168, 220, 1).size; font(c, 800, ps); c.fillStyle = MKC.gold; c.fillText(part.s.price, 84, y0 + 30 + ps + up(a) / k);
        y0 = y0 + 30 + ps + 120;
      } else {
        a = at(0.1); c.globalAlpha = a; var ft = fitBox(c, part.s.title, 800, 110, 60, w - 168, 360, 1.04); font(c, 800, ft.size); c.fillStyle = '#fff';
        y0 = wrapText(c, part.s.title, 84, y0 + ft.size + up(a) / k, w - 168, ft.size * 1.04, ft.lines) + 90;
      }
      (part.s.points || []).forEach(function (p, i) {
        a = at(0.7 + i * 0.4); c.globalAlpha = a;
        var dx = (1 - a) * -100;
        vmTick(c, 84 + dx, y0 + i * 130 - 12, 52);
        font(c, 700, 58); c.fillStyle = '#fff'; wrapText(c, p, 180 + dx, y0 + i * 130 + 6, w - 264, 64, 1);
      });
    } else if (part.kind === 'message') {
      a = at(0.1); c.globalAlpha = a; var fm = fitBox(c, part.s.title, 800, 120, 60, w - 168, 560, 1.04); font(c, 800, fm.size); c.fillStyle = '#fff';
      var ym = wrapText(c, part.s.title, 84, 620 + fm.size + up(a) / k, w - 168, fm.size * 1.04, fm.lines);
      a = at(0.9); c.globalAlpha = a; font(c, 700, 58); c.fillStyle = MKC.gold; wrapText(c, part.s.text, 84, ym + 90 + up(a) / k, w - 168, 72, 4);
    } else {
      a = at(0.1); c.globalAlpha = a; mkLogo(c, w / 2, 300, 2, 'center');
      a = at(0.4); c.globalAlpha = a; var fe = fitBox(c, sc.end, 800, 90, 50, w - 168, 220, 1.05); font(c, 800, fe.size); c.fillStyle = '#fff';
      wrapText(c, sc.end, w / 2, 470 + fe.size + up(a) / k, w - 168, fe.size * 1.05, fe.lines, 'center');
      a = at(0.7); c.globalAlpha = a; var qs = 420; qrTile(c, q, (w - qs) / 2, 760 + up(a) / k, qs);
      a = at(0.9); c.globalAlpha = a; font(c, 700, 36); c.fillStyle = MKC.soft; c.textAlign = 'center'; c.fillText('Scan or visit', w / 2, 1250); c.textAlign = 'left';
      a = at(1.1); c.globalAlpha = a; pill(c, 'sirraddo.com.ng', w / 2, 1290, 72);
      a = at(1.4); c.globalAlpha = a; font(c, 700, 44); c.fillStyle = '#fff'; c.textAlign = 'center'; c.fillText('WhatsApp 0901 165 3172', w / 2, 1520);
      a = at(1.6); c.globalAlpha = a; font(c, 500, 26); c.fillStyle = MKC.dim; c.fillText('SIRRADDO GLOBAL LIMITED · RC 9939920 · Ibadan', w / 2, 1580); c.textAlign = 'left';
    }
    c.restore(); c.globalAlpha = 1;
  }
  function mkVideoMaker(view) {
    var mime = vmMime();
    view.appendChild(el('p', { class: 'admin-intro', text: 'Describe the video you want. The AI writes it (you can change any line), then this phone or laptop animates it in your brand style and records it (about 20 seconds; keep the screen on). Tracked with its own QR tag.' }));
    if (!mime) view.appendChild(el('p', { class: 'admin-error', text: 'This browser can’t record video. Use Chrome on a laptop or a newer phone.' }));
    else if (/webm/.test(mime)) view.appendChild(el('p', { class: 'admin-hint', text: 'Note: this browser saves WebM videos. Instagram, TikTok and Facebook accept them; WhatsApp Status on some phones may not. For MP4, use Chrome on a laptop or an iPhone.' }));
    var idea = el('textarea', { rows: 3, placeholder: 'e.g. Christmas promo for online stores, mention the demo store', value: state.vmIdea || '' });
    var lang = select(['English', 'Nigerian Pidgin', 'Yoruba', 'Hausa', 'Igbo'], state.mkLang || 'English', { 'aria-label': 'Language' });
    var editor = el('div'), result = el('div');
    var card = el('div', { class: 'admin-card' }, [field('Your idea', idea), field('Language', lang)]);
    var write = el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: '✨ Write the video', onclick: function () {
      state.vmIdea = idea.value; state.mkLang = lang.value;
      write.disabled = true; write.textContent = 'Writing…';
      api('POST', { action: 'mk_video_script', idea: idea.value, lang: lang.value }).then(function (j) { state.vmScript = j.script; drawEditor(); })
        .catch(fail).then(function () { write.disabled = false; write.textContent = '✨ Write it again'; });
    } });
    card.appendChild(write);
    view.appendChild(card); view.appendChild(editor); view.appendChild(result);
    function inp(obj, key, label, max) {
      var x = el('input', { value: obj[key] || '', maxlength: max || 90 });
      x.addEventListener('input', function () { obj[key] = x.value; });
      return field(label, x);
    }
    function drawEditor() {
      var sc = state.vmScript; editor.innerHTML = ''; result.innerHTML = '';
      if (!sc) return;
      var box = el('div', { class: 'admin-card' }, [el('h2', { text: 'Your video (change anything)' })]);
      box.appendChild(el('h3', { text: '1. Opening' })); box.appendChild(inp(sc.hook, 'title', 'Big line')); box.appendChild(inp(sc.hook, 'sub', 'Small line'));
      sc.scenes.forEach(function (x, i) {
        box.appendChild(el('h3', { text: (i + 2) + '. ' + (x.type === 'price' ? 'Price' : x.type === 'message' ? 'Message' : 'Points') }));
        if (x.type === 'price') { box.appendChild(inp(x, 'label', 'Package')); box.appendChild(inp(x, 'price', 'Price')); }
        else box.appendChild(inp(x, 'title', 'Title'));
        if (x.type === 'message') box.appendChild(inp(x, 'text', 'Text', 140));
        (x.points || []).forEach(function (p, n) { var o = { v: p }; var f = inp(o, 'v', 'Point ' + (n + 1), 60); f.querySelector('input').addEventListener('input', function () { x.points[n] = o.v; }); box.appendChild(f); });
      });
      box.appendChild(el('h3', { text: (sc.scenes.length + 2) + '. Ending' })); box.appendChild(inp(sc, 'end', 'Call to action', 50));
      box.appendChild(inp(sc, 'caption', 'Caption for your post', 600));
      var make = el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: '🎬 Make the video', disabled: !mime, onclick: function () { record(sc, make); } });
      box.appendChild(make);
      editor.appendChild(box);
    }
    function record(sc, btn) {
      var W = 720, H = 1280, tl = vmTimeline(sc);
      var canvas = el('canvas', { class: 'mk-canvas', width: W, height: H });
      var status = el('p', { class: 'admin-hint', text: 'Getting ready…' });
      result.innerHTML = '';
      result.appendChild(el('div', { class: 'admin-card' }, [el('h2', { text: 'Recording' }), canvas, status]));
      result.scrollIntoView({ behavior: 'smooth' });
      btn.disabled = true;
      var c = canvas.getContext('2d');
      mkFonts().then(function () { return mkQr('video-' + sc.tag); }).then(function (q) {
        vmDraw(c, W, H, sc, tl, 0, q);
        var stream = canvas.captureStream(30), chunks = [];
        var rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 5000000 });
        rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
        var start = performance.now(), wake = null;
        try { if (navigator.wakeLock) navigator.wakeLock.request('screen').then(function (w) { wake = w; }).catch(function () {}); } catch (e) {}
        rec.onstop = function () {
          if (wake) wake.release().catch(function () {});
          var type = mime.split(';')[0], ext = /mp4/.test(type) ? 'mp4' : 'webm';
          var blob = new Blob(chunks, { type: type }), url = URL.createObjectURL(blob), name = 'sirraddo-video-' + sc.tag + '.' + ext;
          var caption = sc.caption || '';
          result.innerHTML = '';
          var acts = el('div', { class: 'admin-actions' });
          if (navigator.canShare && window.File) acts.appendChild(el('button', { class: 'admin-btn admin-btn--wa', type: 'button', text: 'Share', onclick: function () {
            if (navigator.clipboard && caption) navigator.clipboard.writeText(caption).catch(function () {});
            shareFile(new File([blob], name, { type: type }), caption).catch(function (err) { if (err && err.name !== 'AbortError') fail(err); });
          } }));
          acts.appendChild(el('a', { class: 'admin-btn', href: url, download: name, text: 'Download (' + ext.toUpperCase() + ')' }));
          if (caption) acts.appendChild(el('button', { class: 'admin-btn', type: 'button', text: 'Copy caption', onclick: function (e) { copyText(caption, 'Caption', e.currentTarget); } }));
          acts.appendChild(el('button', { class: 'admin-btn', type: 'button', text: 'Make it again', onclick: function (e) { record(sc, e.currentTarget); } }));
          result.appendChild(el('div', { class: 'admin-card mk-card' }, [el('h2', { text: 'Your video is ready' }),
            el('video', { src: url, controls: true, playsinline: true, class: 'mk-img' }),
            el('p', { class: 'admin-meta', text: Math.round(tl.total) + ' s · ' + ext.toUpperCase() + ' · QR tagged "video-' + sc.tag + '". Add music from the app’s own library when you post.' }),
            caption ? el('p', { class: 'mk-caption', text: caption }) : null, acts]));
          btn.disabled = false;
        };
        rec.start(250);
        (function frame() {
          var t = (performance.now() - start) / 1000;
          vmDraw(c, W, H, sc, tl, Math.min(t, tl.total), q);
          status.textContent = 'Recording… ' + Math.min(100, Math.round(100 * t / tl.total)) + '% (keep this screen on)';
          if (t < tl.total + 0.2) requestAnimationFrame(frame); else rec.stop();
        })();
      }).catch(function (e) { fail(e); btn.disabled = false; });
    }
    drawEditor();
  }

  // ---------- Today: a posting plan ----------
  var PLAN_WHERE = { story: 'WhatsApp Status + Instagram Story', video: 'WhatsApp Status + Reels / TikTok', square: 'Instagram + Facebook post', banner: 'Facebook page and groups' };
  function planFor(dayIndex, extras) {
    var items = ADS.filter(function (a) { return a.group !== 'print'; }).map(function (a) { return { ad: a }; });
    // Every few days: something made in the picture maker (proof beats prices).
    items.splice(2, 0, { make: 'showcase', title: 'A "We built this" post', where: 'WhatsApp Status + Instagram' });
    items.splice(6, 0, { make: 'reviews', title: 'A customer review card', where: 'WhatsApp Status + Facebook' });
    items.splice(9, 0, { make: 'referrals', title: 'Remind 3 happy customers about their referral link', where: 'WhatsApp (to each customer)' });
    if (extras.offer) items.unshift({ make: 'offer', title: 'Your offer: ' + extras.offer.title, where: 'Status, Instagram and Facebook' });
    return items[dayIndex % items.length];
  }
  function mkToday(view) {
    var today = new Date(Date.now() + 3600000), d0 = Math.floor(today.getTime() / 86400000);
    var key = function (i) { return 'sirraddo-posted-' + new Date((d0 + i) * 86400000).toISOString().slice(0, 10); };
    var posted = function (i) { try { return localStorage.getItem(key(i)) === '1'; } catch (e) { return false; } };
    var box = el('div');
    view.appendChild(box);
    api('POST', { action: 'mk_offer_get' }).catch(function () { return {}; }).then(function (j) {
      var o = j && j.offer, live = o && o.on && o.until >= today.toISOString().slice(0, 10);
      var extras = { offer: live ? o : null };
      var it = planFor(d0, extras);
      var head = el('div', { class: 'admin-card' }, [el('h2', { text: 'Post today' }), el('p', { class: 'admin-meta', text: 'Where: ' + (it.ad ? PLAN_WHERE[it.ad.group] : it.where) })]);
      var done = el('input', { type: 'checkbox' }); done.checked = posted(0);
      done.addEventListener('change', function () { try { localStorage.setItem(key(0), done.checked ? '1' : '0'); } catch (e) {} flash(done.checked ? 'Nice one! ✓' : 'Unmarked'); });
      if (it.ad) head.appendChild(el('div', { class: 'mk-grid' }, [adCard(it.ad)]));
      else head.appendChild(el('div', { class: 'admin-actions' }, [el('b', { text: it.title }), el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'Open ' + (MK_TABS.filter(function (t) { return t[0] === it.make; })[0] || ['', 'tab'])[1], onclick: function () { state.mkTab = it.make; render(); } })]));
      head.appendChild(el('label', { class: 'admin-hint' }, [done, ' I posted today']));
      box.appendChild(head);
      var next = el('ul', { class: 'admin-mini' });
      for (var i = 1; i <= 13; i++) {
        var n = planFor(d0 + i, extras), day = new Date((d0 + i) * 86400000);
        next.appendChild(el('li', null, [el('b', { text: day.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) }), ' · ' + (n.ad ? n.ad.title : n.title) + ' · ' + (n.ad ? PLAN_WHERE[n.ad.group] : n.where)]));
      }
      box.appendChild(el('details', { class: 'admin-card' }, [el('summary', { text: 'Next 2 weeks' }), next]));
      var bio = function (src) { return LINKS_URL + '?utm_source=' + src + '&utm_campaign=bio'; };
      box.appendChild(el('div', { class: 'admin-card' }, [el('h2', { text: 'Link in bio' }),
        el('p', { class: 'admin-hint', text: 'One page with your packages, demo store, reviews and WhatsApp. Put it in your Instagram, TikTok and Facebook bio; the offer bar shows there too.' }),
        el('div', { class: 'admin-actions' }, [
          el('a', { class: 'admin-btn', href: '/links', target: '_blank', rel: 'noopener', text: 'Open page' }),
          el('button', { class: 'admin-btn', type: 'button', text: 'Copy for Instagram', onclick: function (e) { copyText(bio('instagram'), 'Link', e.currentTarget); } }),
          el('button', { class: 'admin-btn', type: 'button', text: 'Copy for TikTok', onclick: function (e) { copyText(bio('tiktok'), 'Link', e.currentTarget); } }),
          el('button', { class: 'admin-btn', type: 'button', text: 'Copy for Facebook', onclick: function (e) { copyText(bio('facebook'), 'Link', e.currentTarget); } })
        ])]));
    });
  }

  // A file for the assistant: pictures are shrunk to a JPEG, PDFs sent as they are (max 4 MB), text files as text.
  function readAttachment(file) {
    var name = file.name || 'file';
    if (/^image\//.test(file.type) && window.SirReview) return window.SirReview.shrink(file, 1600).then(function (url) {
      return window.SirReview.shrink(file, 160).then(function (thumb) { return { name: name, mime: 'image/jpeg', data: url.split(',')[1], thumb: thumb }; });
    }).catch(function () { return { error: name + ': this picture could not be opened.' }; });
    if (file.type === 'application/pdf') {
      if (file.size > 4 * 1024 * 1024) return Promise.resolve({ error: name + ' is too big (PDFs up to 4 MB).' });
      return file.arrayBuffer().then(function (buf) { var b = '', a = new Uint8Array(buf); for (var i = 0; i < a.length; i += 0x8000) b += String.fromCharCode.apply(null, a.subarray(i, i + 0x8000)); return { name: name, mime: 'application/pdf', data: btoa(b) }; });
    }
    if (/^text\/|json$/.test(file.type) || /\.(txt|csv|md|json)$/i.test(name)) {
      if (file.size > 300 * 1024) return Promise.resolve({ error: name + ' is too big (text files up to 300 KB).' });
      return file.text().then(function (t) { return { name: name, mime: /json/.test(file.type) ? 'application/json' : 'text/plain', text: t }; });
    }
    return Promise.resolve({ error: name + ': attach a picture, a PDF or a text file.' });
  }
  // 📘 Learn by example: the assistant knows every part of the admin (phases 1–16) and answers with filled-in examples.
  var LEARN = ['📘 Teach me the brand kit studio step by step, with an example', '📘 How do I animate a flyer and send the customer a free preview?', '📘 Show me what to type in each design studio box for a cake business', '📘 How do I set up AI motion safely, and what will it cost?', '📘 Give me a filled-in example of a new animation preset for graduations'];
  function renderAssistant(view) {
    var job = asst.id ? state.requests.filter(function (r) { return r.id === asst.id; })[0] : null;
    var pick = select([['', 'All jobs (general help)']].concat(state.requests.slice(0, 200).map(function (r) {
      return [String(r.id), r.name + ' · ' + r.interest + ' · ' + r.status];
    })), job ? String(job.id) : '', null);
    pick.addEventListener('change', function () { asst = { id: pick.value ? Number(pick.value) : null, msgs: [], busy: false }; render(); });
    view.appendChild(el('div', { class: 'admin-card asst' }, [
      el('p', { class: 'admin-hint', text: 'Ask anything about running a job: what to do next, what went wrong, or how to set something up in Cloudflare, Whogohost, another domain seller or Paystack, and how to use any part of the admin with filled-in examples. It can see the job you pick (never any keys), and pictures, screenshots, PDFs or text files you attach with 📎, but it can\'t press buttons for you. Never paste keys or passwords here.' }),
      field('About', pick)
    ]));
    view.appendChild(savedMessages(job));
    if (isOwner()) view.appendChild(teachCard());
    var log = el('div', { class: 'asst-log', 'aria-live': 'polite' });
    if (!asst.msgs.length) {
      var starters = job
        ? (canDo('money') ? ['Suggest a price for this job (my saved prices first)'] : []).concat(['What should I do next for this job?', 'Is anything wrong with this job?', 'Their domain is stuck on waiting for nameservers. What should I check?', 'Write a WhatsApp message asking them for the missing details.'])
        : (isOwner() ? LEARN.concat(['🎓 What is switched off, and what can each one earn me?', '🎓 Teach me how to switch on Printing, box by box, with a sample', '🎓 Show me a sample bulk package I can copy', '🎓 Which add-ons should I switch on, and what do I put in each box?']) : ['🎓 How do print orders and package jobs move on the board?'])
          .concat(['Walk me through a job from lead to handover', 'How do I change nameservers at Whogohost?', 'A customer bought their domain on GoDaddy. What do they need to do?', 'Which jobs need my attention today?']);
      log.appendChild(el('div', { class: 'asst-starters' }, starters.map(function (q) {
        return el('button', { class: 'admin-btn', type: 'button', text: q, onclick: function () { sendAssistant(q); } });
      })));
    }
    asst.msgs.forEach(function (m) {
      var b = el('div', { class: 'asst-msg asst-msg--' + m.role });
      if (m.role === 'assistant') { renderAnswer(b, m.content, job); b.appendChild(el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: 'Copy all', onclick: function (e) { copyText(toWhatsApp(m.content), 'Answer', e.currentTarget); } })); }
      else {
        b.textContent = m.content;
        if ((m.files || []).length) b.appendChild(el('div', { class: 'asst-att' }, m.files.map(function (f) { return f.thumb ? el('img', { src: f.thumb, alt: f.name }) : el('span', { text: '📄 ' + f.name }); })));
      }
      log.appendChild(b);
    });
    if (asst.busy) log.appendChild(el('div', { class: 'asst-msg asst-msg--assistant', text: 'Thinking…' }));
    view.appendChild(log);
    var input = el('textarea', { rows: 3, placeholder: 'Ask a question, or describe what went wrong…', 'aria-label': 'Your question' });
    if (state.asstPrefill) { input.value = state.asstPrefill; state.asstPrefill = ''; setTimeout(function () { input.focus(); }, 50); }
    asst.pending = asst.pending || [];
    var chips = el('div', { class: 'asst-files' });
    function drawChips() {
      chips.textContent = '';
      asst.pending.forEach(function (f, i) {
        chips.appendChild(el('span', { class: 'asst-chip' }, [f.thumb ? el('img', { src: f.thumb, alt: '' }) : '📄', f.name,
          el('button', { type: 'button', text: '✕', 'aria-label': 'Remove ' + f.name, onclick: function () { asst.pending.splice(i, 1); drawChips(); } })]));
      });
    }
    var picker = el('input', { type: 'file', multiple: true, hidden: true, accept: 'image/*,application/pdf,.txt,.csv,.md,.json,text/plain,text/csv', onchange: function () {
      var list = Array.prototype.slice.call(picker.files || []); picker.value = '';
      Promise.all(list.map(readAttachment)).then(function (got) {
        got.forEach(function (f) { if (f.error) setError(f.error); else if (asst.pending.length < 4) asst.pending.push(f); else setError('Up to 4 files per question.'); });
        drawChips();
      });
    } });
    drawChips();
    var form = el('form', { class: 'asst-form', onsubmit: function (e) { e.preventDefault(); var t = input.value, f = asst.pending; input.value = ''; asst.pending = []; sendAssistant(t, f); } }, [
      input, chips, picker,
      el('div', { class: 'admin-actions' }, [
        el('button', { class: 'btn btn--navy', type: 'submit', text: asst.busy ? 'Waiting…' : 'Ask', disabled: asst.busy }),
        el('button', { class: 'admin-btn', type: 'button', text: '📎 Attach picture or file', title: 'Photos, screenshots, PDFs or text files (up to 4)', onclick: function () { picker.click(); } }),
        asst.msgs.length ? el('button', { class: 'admin-btn', type: 'button', text: 'New conversation', onclick: function () { asst.msgs = []; render(); } }) : null
      ])
    ]);
    view.appendChild(form);
    var l = view.querySelector('.asst-log'); if (l) l.scrollTop = l.scrollHeight;
  }

  // 🔳 QR card: the QR code with words that make people scan ("Scan to visit our website"), the business name and the
  // address, in the website's colours (or navy & gold, or black & white). Drawn here, downloaded or shared as a PNG.
  var QR_WORDS = ['Scan to visit our website', 'Scan to see our menu & prices', 'Scan to see our products', 'Scan to view our designs', 'Scan to see our styles', 'Scan to book or order on WhatsApp'];
  function qrPoster(into, j, fileName) {
    var guess = /menu|price list|restaurant|food|kitchen/i.test(j.interest + ' ' + j.name) ? 1 : /store|shop/i.test(j.interest) ? 2 : /fashion|tailor|stitch|boutique/i.test(j.name) ? 4 : /design|print/i.test(j.name) ? 3 : 0;
    var words = select(QR_WORDS.map(function (w) { return [w, w]; }).concat([['custom', 'My own words…']]), QR_WORDS[guess], null);
    var own = el('input', { type: 'text', maxlength: 40, placeholder: 'e.g. Scan for 10% off today', hidden: true });
    var COL = { site: ['Website colours', j.primary, j.accent], navy: ['Navy & gold', '#13254F', '#D4AF37'], black: ['Black & white', '#111111', '#FFFFFF'], green: ['WhatsApp green', '#075E54', '#25D366'] };
    var col = select(Object.keys(COL).map(function (k) { return [k, COL[k][0]]; }), 'site', null);
    var cv = el('canvas', { width: 1080, height: 1350, class: 'qr-card' });
    var qrImg = new Image();
    function lum(hex) { var m = String(hex).replace('#', ''); if (m.length === 3) m = m.replace(/./g, '$&$&'); var n = parseInt(m.slice(0, 6), 16); if (isNaN(n)) return 0; var c = [n >> 16 & 255, n >> 8 & 255, n & 255].map(function (v) { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }); return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]; }
    function fitText(ctx, t, max, size, weight) { do { ctx.font = weight + ' ' + size + 'px Inter, "Segoe UI", Arial, sans-serif'; size -= 2; } while (ctx.measureText(t).width > max && size > 20); }
    function draw() {
      var c = COL[col.value], bg = c[1] || '#13254F', ac = c[2] || '#D4AF37', ctx = cv.getContext('2d'), W = 1080, H = 1350;
      var ink = lum(bg) > .45 ? '#111111' : '#FFFFFF', acInk = Math.abs(lum(ac) - lum(bg)) < .25 ? ink : ac;
      ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = acInk; ctx.fillRect(0, 0, W, 18); ctx.fillRect(0, H - 18, W, 18);
      var t = words.value === 'custom' ? (own.value.trim() || 'Scan me') : words.value;
      ctx.textAlign = 'center'; ctx.fillStyle = ink; fitText(ctx, t, W - 140, 78, '900'); ctx.fillText(t, W / 2, 170);
      ctx.fillStyle = acInk; ctx.beginPath(); ctx.moveTo(W / 2 - 34, 212); ctx.lineTo(W / 2 + 34, 212); ctx.lineTo(W / 2, 252); ctx.closePath(); ctx.fill();
      // White card with the QR code (scanners need dark on light).
      var s = 720, x = (W - s) / 2, y = 290;
      ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x - 30, y - 30, s + 60, s + 60, 36); else ctx.rect(x - 30, y - 30, s + 60, s + 60); ctx.fill();
      ctx.strokeStyle = acInk; ctx.lineWidth = 8; ctx.stroke();
      if (qrImg.complete && qrImg.naturalWidth) ctx.drawImage(qrImg, x, y, s, s);
      ctx.fillStyle = ink; fitText(ctx, j.name || '', W - 120, 64, '800'); ctx.fillText(j.name || '', W / 2, 1150);
      ctx.fillStyle = acInk; fitText(ctx, j.url.replace(/^https?:\/\//, '').replace(/\/$/, ''), W - 120, 44, '700'); ctx.fillText(j.url.replace(/^https?:\/\//, '').replace(/\/$/, ''), W / 2, 1230);
    }
    qrImg.onload = draw; qrImg.src = j.png;
    words.addEventListener('change', function () { own.hidden = words.value !== 'custom'; draw(); });
    own.addEventListener('input', draw); col.addEventListener('change', draw);
    var card = fileName.replace(/qr-code\.png$/, 'scan-card.png');
    function blob(cb) { cv.toBlob(function (b) { cb(b); }, 'image/png'); }
    into.appendChild(el('div', { class: 'qr-maker' }, [
      field('Words above the code', words), own, field('Colours', col), cv,
      el('div', { class: 'admin-actions' }, [
        el('button', { class: 'admin-btn admin-btn--small admin-btn--primary', type: 'button', text: '⬇ Download card', onclick: function () { blob(function (b) { var a = el('a', { href: URL.createObjectURL(b), download: card }); document.body.appendChild(a); a.click(); a.remove(); }); } }),
        navigator.canShare ? el('button', { class: 'admin-btn admin-btn--small admin-btn--wa', type: 'button', text: '📲 Share card', onclick: function () { blob(function (b) { var f = new File([b], card, { type: 'image/png' }); if (navigator.canShare({ files: [f] })) navigator.share({ files: [f], text: (words.value === 'custom' ? own.value : words.value) + ': ' + j.url }).catch(function () {}); else flash('Download it, then share from your gallery'); }); } }) : null
      ])
    ]));
  }

  // ---------- Dashboard ----------
  function tile(label, value, note, onclick) {
    return el(onclick ? 'button' : 'div', { class: 'admin-tile', type: onclick ? 'button' : null, onclick: onclick },
      [el('span', { class: 'admin-tile-label', text: label }), el('strong', { text: String(value) }), note ? el('small', { text: note }) : null]);
  }
  // Which connections are set in Netlify (values are never sent to the browser).
  function setupCard() {
    var items = state.setup || [];
    if (!items.length) return null;
    var problems = items.filter(function (s) { return !s.ok || s.warn; }).length;
    var d = el('details', { class: 'admin-card admin-setup' });
    if (problems) d.open = true;
    d.appendChild(el('summary', null, [el('strong', { text: 'Setup status' }), ' ',
      badge(problems ? problems + ' to check' : 'All set', problems ? 'is-due' : 'is-won')]));
    // Only what needs a look is listed; the ones already set sit folded underneath.
    var row = function (s) {
      var mark = !s.ok ? '✗' : s.warn ? '!' : '✓';
      return el('li', { class: !s.ok ? 'is-bad' : s.warn ? 'is-warn' : 'is-ok' }, [
        el('span', { class: 'admin-setup-mark', text: mark, 'aria-label': !s.ok ? 'Not set' : s.warn ? 'Check' : 'Set' }),
        el('div', null, [el('b', { text: s.label }),
          s.note ? el('small', { text: s.note.replace(/\d{4}-\d{2}-\d{2}T[\d:.]+Z/g, function (m) { return when(m); }) }) : null,
          !s.ok ? el('small', { class: 'admin-setup-fix', text: 'How to fix: ' + s.fix }) : null])
      ]);
    };
    var need = items.filter(function (s) { return !s.ok; }).concat(items.filter(function (s) { return s.ok && s.warn; }));
    var done = items.filter(function (s) { return s.ok && !s.warn; });
    if (need.length) d.appendChild(el('ul', null, need.map(row)));
    if (done.length) d.appendChild(el('details', { class: 'admin-setup-done' }, [el('summary', { text: '✓ ' + done.length + ' already set up' }), el('ul', null, done.map(row))]));
    return d;
  }

  // Hosting is on Netlify's free plan while sales start. From the 2nd paid website project, suggest moving to a
  // paid home (Nigerian VPS yearly in naira, or Netlify Personal) until "Done" is tapped. TEST records don't count.
  // Done: the website moved to the RackNerd VPS (paid yearly) on 25 Nov 2026, so this reminder no longer shows.
  function paidHomeNudge(rs) {
    return null;
    if (!isOwner()) return null;
    if ((state.settings || {}).vercel_pro_at) return null;
    var paidProjects = rs.filter(function (r) { return r.status === 'won' && paid(r) > 0 && !/test/i.test((r.name || '') + ' ' + (r.business || '')); }).length;
    if (paidProjects < 2) return null;
    return el('div', { class: 'admin-card admin-callout admin-nudge' }, [
      el('strong', { text: 'Time to give the website a paid home' }),
      el('p', { text: 'You now have ' + paidProjects + ' paid website projects. The free Netlify plan pauses the site if its monthly credits run out. Move to a Nigerian VPS paid yearly in naira (ask Claude to set it up), or upgrade to Netlify Personal ($9 a month): Netlify → Team settings → Billing.' }),
      el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn', type: 'button', text: "Done", onclick: function (e) {
        e.currentTarget.disabled = true;
        api('POST', { action: 'settings', settings: { vercel_pro_at: new Date().toISOString().slice(0, 10) } }).then(function (j) {
          state.settings = j.settings; flash('Great, reminder removed'); render();
        }).catch(fail);
      } })])
    ]);
  }

  // Today: what is due, what is late, money in today, and customers waiting for a reply.
  function todayCard(rs) {
    var today = todayNg(), orders = rs.filter(function (r) { return isQuickRow(r) && r.status !== 'lost' && boardCol(r) !== 'delivered'; });
    var dueToday = orders.filter(function (r) { return r.deliver_by === today; }), late = orders.filter(function (r) { return r.deliver_by && r.deliver_by < today; });
    var money = 0, payers = 0;
    rs.forEach(function (r) { var got = payments(r).filter(function (p) { return p.date === today && Number(p.amount) > 0; }); if (got.length) { payers++; got.forEach(function (p) { money += Number(p.amount); }); } });
    var waitingReply = rs.filter(function (r) { return (r.desk || {}).reply || r.preview_status === 'changes' || (r.open_changes || 0) > 0; });
    var openQs = (state.unanswered || []).filter(function (q) { return !q.resolved; }).length;
    var t = function (label, big, small, onclick, cls) { return el(onclick ? 'button' : 'div', { class: 'admin-tile' + (cls ? ' ' + cls : ''), type: onclick ? 'button' : null, onclick: onclick }, [el('span', { class: 'admin-tile-label', text: label }), el('strong', { text: String(big) }), small ? el('span', { class: 'admin-tile-sub', text: small }) : null]); };
    var toBoard = function () { setTab('board'); };
    // ✅ Late and due-today jobs, each with a one-tap "Mark delivered" (for work sent on WhatsApp or by hand).
    var todo = late.concat(dueToday).slice(0, 8);
    var todoList = todo.length && canDo('customers') ? el('ul', { class: 'today-todo' }, todo.map(function (r) {
      var isLate = r.deliver_by < today;
      return el('li', null, [el('span', null, [el('b', { text: r.name }), ' · ' + r.interest + ' · ', el('span', { class: isLate ? 'is-late-text' : '', text: isLate ? 'late since ' + niceDay(r.deliver_by) : 'due today' })]),
        el('span', { class: 'admin-actions' }, [
          el('button', { class: 'admin-btn admin-btn--small admin-btn--primary', type: 'button', text: '✅ Mark delivered', onclick: function (e) { if (window.confirm('Mark ' + r.name + '’s ' + r.interest + ' as delivered?')) moveOrder(r, 'delivered', e.currentTarget); } }),
          el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: 'Open', onclick: function () { openOrder(r); } })])]);
    })) : null;
    return el('div', { class: 'admin-card today-card' }, [el('h2', { text: '☀️ Today · ' + niceDay(today) }), el('div', { class: 'admin-tiles' }, [
      t('Due today', dueToday.length, dueToday.slice(0, 3).map(function (r) { return r.name; }).join(', '), toBoard),
      t('Overdue', late.length, late.length ? late.slice(0, 3).map(function (r) { return r.name; }).join(', ') : 'none 👍', toBoard, late.length ? 'is-late' : ''),
      canDo('money') ? t('Money in today', naira(money), payers ? payers + ' customer' + (payers > 1 ? 's' : '') : 'nothing yet') : null,
      t('Waiting for your reply', waitingReply.length + openQs, [waitingReply.length ? waitingReply.length + ' customer' + (waitingReply.length > 1 ? 's' : '') : '', openQs ? openQs + ' chat question' + (openQs > 1 ? 's' : '') : ''].filter(Boolean).join(' · ') || 'all answered',
        function () { if (waitingReply.length) { state.filters = { q: waitingReply[0].contact || waitingReply[0].name, status: '', interest: '', due: false }; state.open[waitingReply[0].id] = true; setTab('requests'); } else setTab('questions'); })]), todoList]);
  }
  function renderDashboard(view) {
    var rs = state.requests;
    var aw = awayInfo();
    if (aw) view.appendChild(el('div', { class: 'admin-card admin-callout' }, [el('strong', { text: isOwner() ? 'Away mode is on until ' + niceDay(aw.until) + '.' : 'The owner is away until ' + niceDay(aw.until) + ': you are the first contact.' }),
      el('div', { class: 'admin-actions' }, [isOwner()
        ? el('button', { class: 'admin-btn', type: 'button', text: 'Change or turn off', onclick: function () { state.settingsTab = 'staff'; setTab('settings'); } })
        : el('button', { class: 'admin-btn', type: 'button', text: 'What to do', onclick: function () { setTab('access'); } })])]));
    view.appendChild(failuresCard());
    view.appendChild(todayCard(rs));
    if (isOwner() || canDo('customers')) view.appendChild(productRequestsCard());
    if (isOwner() || canDo('build')) view.appendChild(uptimeCard());
    var sc = setupCard();
    if (sc) view.appendChild(sc);
    var vn = paidHomeNudge(rs);
    if (vn) view.appendChild(vn);
    var eu = emailUsageStrip();
    if (eu) view.appendChild(eu);
    var weekAgo = Date.now() - 7 * 86400000;
    var thisWeek = rs.filter(function (r) { return new Date(r.created_at) > weekAgo; }).length;
    var open = rs.filter(isOpen).length;
    var due = rs.filter(followUpDue);
    var won = rs.filter(function (r) { return r.status === 'won'; });
    var lost = rs.filter(function (r) { return r.status === 'lost'; }).length;
    var winRate = won.length + lost ? Math.round(100 * won.length / (won.length + lost)) + '%' : '-';
    var valueWon = won.reduce(function (s, r) { return s + Number(r.quote_amount || 0); }, 0);
    var paidAll = rs.reduce(function (s, r) { return s + paid(r); }, 0);
    var outstanding = won.reduce(function (s, r) { return s + (balance(r) || 0); }, 0);
    var renewals = won.filter(function (r) { var d = daysUntil(r.renewal_due); return d !== null && d <= 30; });
    var openQs = state.unanswered.filter(function (q) { return !q.resolved; }).length;

    view.appendChild(el('div', { class: 'admin-tiles' }, [
      tile('New this week', thisWeek),
      tile('Open leads', open, null, function () { state.filters = { q: '', status: '', interest: '', due: false }; setTab('requests'); }),
      tile('Follow-ups due', due.length, due.length ? 'tap to see' : null, function () { state.filters.due = true; setTab('requests'); }),
      tile('Win rate', winRate, won.length + ' won, ' + lost + ' lost'),
      tile('Value won', naira(valueWon)),
      tile('Paid so far', naira(paidAll), 'projects and renewals'),
      tile('Outstanding', naira(outstanding), 'balances on won jobs'),
      tile('Renewals in 30 days', renewals.length, null, function () { setTab('clients'); }),
      tile('Unanswered questions', openQs, null, function () { setTab('questions'); }),
      tile('Client sites down', rs.filter(function (r) { return r.status === 'won' && r.site_status && r.site_status !== 'up'; }).length, 'checked every morning', function () { setTab('clients'); }),
      tile('Change requests waiting', rs.reduce(function (s, r) { return s + (r.open_changes || 0); }, 0), 'from clients\' change links', function () { setTab('clients'); })
    ].concat(state.totals ? [
      tile('Visitors this month', state.totals.visitorsMonth.toLocaleString('en-NG'), 'across all client websites'),
      tile('Store orders this month', state.totals.ordersMonth, state.totals.ordersMonth ? naira(state.totals.salesMonth) + ' paid online' : 'paid online')
    ] : [])));

    var counts = {};
    rs.forEach(function (r) { counts[r.interest] = (counts[r.interest] || 0) + 1; });
    var max = Math.max.apply(null, [1].concat(Object.keys(counts).map(function (k) { return counts[k]; })));
    view.appendChild(el('h2', { class: 'admin-h2', text: 'Requests by package' }));
    view.appendChild(rs.length ? el('div', { class: 'admin-bars' }, Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a]; }).map(function (k) {
      return el('div', { class: 'admin-bar-row' }, [
        el('span', { text: k }),
        el('span', { class: 'admin-bar-track' }, [el('span', { class: 'admin-bar-fill', style: 'width:' + Math.round(100 * counts[k] / max) + '%' })]),
        el('b', { text: String(counts[k]) })
      ]);
    })) : el('p', { class: 'admin-empty', text: 'No requests yet.' }));

    // Which ads and places bring customers (last 90 days): requests, and how many became paying customers.
    var since = Date.now() - 90 * 86400000, srcs = {};
    rs.forEach(function (r) {
      if (new Date(r.created_at) < since) return;
      var k = r.came_from || (r.source === 'manual' ? 'not set (added by you)' : 'direct / unknown');
      var o = srcs[k] = srcs[k] || { n: 0, won: 0, value: 0 };
      o.n++; if (r.status === 'won') { o.won++; o.value += Number(r.quote_amount || 0); }
    });
    var keys = Object.keys(srcs).sort(function (a, b) { return srcs[b].won - srcs[a].won || srcs[b].n - srcs[a].n; });
    view.appendChild(el('h2', { class: 'admin-h2', text: 'Where customers come from (90 days)' }));
    view.appendChild(keys.length ? el('ul', { class: 'admin-mini admin-from' }, keys.map(function (k) {
      var o = srcs[k];
      return el('li', null, [el('b', { text: k }), ' · ' + o.n + ' request' + (o.n === 1 ? '' : 's') + ' · ' + o.won + ' paid' + (o.won ? ' (' + naira(o.value) + ')' : '')]);
    })) : el('p', { class: 'admin-empty', text: 'No requests in the last 90 days.' }));
    view.appendChild(el('p', { class: 'admin-hint', text: 'Ads: add ?utm_source=facebook&utm_campaign=ibadan-test to the website link in your ad (any names you like) and it shows here. WhatsApp-only ads: set "Came from" on the customer.' }));
    var dbLine = el('p', { class: 'admin-hint' });
    view.appendChild(dbLine);
    if (isOwner()) api('POST', { action: 'mk_neon' }).then(function (j) {
      if (!j.configured || !j.usage) return;
      var u = j.usage, free = ((state.settings && state.settings.neon_plan) || 'free') === 'free', pct = Math.round(100 * u.cuh / j.free.cuh);
      dbLine.textContent = 'Database this month: ' + u.cuh + (free ? ' of ' + j.free.cuh + ' free hours (' + pct + '%)' + (pct >= 70 ? '. Upgrade soon: Packages → Database.' : '.') : ' hours (Launch plan).');
      if (free && pct >= 70) dbLine.className = 'admin-error';
    }).catch(function () {});

    if (due.length) {
      view.appendChild(el('h2', { class: 'admin-h2', text: 'Follow up now' }));
      view.appendChild(el('ul', { class: 'admin-mini' }, due.map(function (r) {
        var d = -daysUntil(r.follow_up_on);
        return el('li', null, [el('b', { text: r.name }), ' · ' + r.interest + ' · ' + (d ? d + ' day(s) overdue' : 'today')]);
      })));
    }
    if (renewals.length) {
      view.appendChild(el('h2', { class: 'admin-h2', text: 'Renewals coming up' }));
      view.appendChild(el('ul', { class: 'admin-mini' }, renewals.map(function (r) {
        var d = daysUntil(r.renewal_due);
        return el('li', null, [el('b', { text: r.name }), ' · ' + naira(r.renewal_amount) + ' · ' + (d < 0 ? (-d) + ' day(s) overdue' : d === 0 ? 'today' : 'in ' + d + ' day(s)')]);
      })));
    }
  }

  // ---------- Requests ----------
  function matches(r) {
    var f = state.filters;
    if (f.status && r.status !== f.status) return false;
    if (f.interest && r.interest !== f.interest) return false;
    if (f.due && !followUpDue(r)) return false;
    if (f.q) {
      var hay = [r.name, r.contact, r.email, r.business, r.details, r.notes, r.interest, 'sgl-' + String(r.id).padStart(4, '0')].join(' ').toLowerCase();
      if (hay.indexOf(f.q.toLowerCase()) === -1) return false;
    }
    return true;
  }
  function select(options, value, attrs) {
    var s = el('select', attrs);
    options.forEach(function (o) {
      var v = typeof o === 'string' ? o : o[0], label = typeof o === 'string' ? o : o[1];
      s.appendChild(new Option(label, v, false, v === (value || '')));
    });
    return s;
  }
  // ---------- Orders board (design and other quick orders): New → Waiting for customer → In progress → For approval → Delivered ----------
  var BOARD = [['new', 'New'], ['waiting', 'Waiting for customer'], ['progress', 'In progress'], ['approval', 'For approval'], ['printing', 'Printing'], ['ready', 'Ready for delivery or pickup'], ['delivered', 'Delivered']];
  function isPrintRow(r) { return Boolean(r.desk && r.desk.print); }
  // 📦 "+1 done" on a package's linked job. The last piece of a package needs it paid in full (or the owner's recorded reason).
  function pkgDone(r, delta, btn, extra) {
    if (btn) btn.disabled = true;
    api('POST', Object.assign({ action: 'bulk_done', id: r.id, delta: delta }, extra || {})).then(function (j) { replaceRequest(j.child); if (j.parent) replaceRequest(j.parent); flash(j.child.desk.pkg_line.done + ' of ' + j.child.desk.pkg_line.qty + ' done'); render(); })
      .catch(function (e) {
        if (btn) btn.disabled = false;
        if (/Not paid yet/.test(e.message) && isOwner() && !extra) {
          var why = window.prompt(e.message + '\n\nThis finishes the whole package. To finish it anyway, write the reason (it is recorded):');
          if (why) return pkgDone(r, delta, btn, { override_unpaid: true, override_reason: why });
          return;
        }
        fail(e);
      });
  }
  function flowOf(r) { var f = isPrintRow(r) ? ['new', 'waiting', 'printing', 'ready', 'delivered'] : ['new', 'waiting', 'progress', 'approval', 'delivered']; return BOARD.filter(function (b) { return f.indexOf(b[0]) >= 0; }); }
  function printBox(r) {
    var p = r.desk.print;
    var b = el('div', { class: 'admin-card' }, [el('b', { text: '🖨 ' + p.item_label + ': ' + p.size + ', ' + p.paper + ', ' + Number(p.qty).toLocaleString('en-NG') + ' pcs' }),
      el('p', { class: 'admin-meta', text: naira(p.price) + (p.method === 'delivery' ? ' + delivery ' + naira(p.fee) + ' (' + p.area_label + ')' : ' · pickup') + ' · your cost ' + naira(p.cost) + ' · profit ' + naira(p.price - p.cost) }),
      el('p', { class: 'admin-meta', text: (p.method === 'delivery' ? '🚚 ' + p.address : '🏢 Pickup') + ' · 📞 ' + p.phone }),
      p.design_ref ? el('p', { class: 'admin-meta', text: '🎨 Design: ' + p.design_ref }) : null,
      (p.files || []).length ? el('p', { class: 'admin-meta' }, ['📎 '].concat(p.files.map(function (f) { return el('a', { href: f.url, target: '_blank', rel: 'noopener', text: f.name + ' ' }); }))) : null,
      p.note ? el('p', { class: 'admin-meta', text: '📝 ' + p.note }) : null,
      p.printed_by ? el('p', { class: 'admin-meta', text: '🖨 Printed by ' + p.printed_by + ' · ' + when(p.printing_at) }) : null,
      p.delivered_by ? el('p', { class: 'admin-meta', text: '✅ ' + (p.method === 'delivery' ? 'Delivered by ' : 'Handed over by ') + p.delivered_by + ' · ' + when(p.delivered_at) }) : null]);
    b.appendChild(el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn', type: 'button', text: '📄 Order sheet for the printer', onclick: function (e) { sheetFor(r, e.currentTarget); } })]));
    return b;
  }
  // The printer-ready order sheet: send it by WhatsApp or email (no print partner is connected).
  function sheetFor(r, btn) {
    btn.disabled = true;
    api('POST', { action: 'print_sheet', id: r.id }).then(function (j) {
      var ta = el('textarea', { rows: '9', readonly: 'readonly', class: 'admin-sheet' }); ta.value = j.text;
      var n = j.printer_whatsapp ? waNumber(j.printer_whatsapp) : '';
      var box = el('div', { class: 'admin-card' }, [el('b', { text: 'Order sheet' }), ta, el('div', { class: 'admin-actions' }, [
        el('a', { class: 'admin-btn admin-btn--wa', href: (n ? 'https://wa.me/' + n : 'https://wa.me/') + '?text=' + encodeURIComponent(j.text), target: '_blank', rel: 'noopener', text: n ? 'Send to printer (WhatsApp)' : 'Send on WhatsApp' }),
        el('a', { class: 'admin-btn', href: 'mailto:' + (j.printer_email || '') + '?subject=' + encodeURIComponent('Print job SGL-' + String(r.id).padStart(4, '0')) + '&body=' + encodeURIComponent(j.text), text: 'Email' }),
        el('button', { class: 'admin-btn', type: 'button', text: 'Copy', onclick: function () { ta.select(); try { navigator.clipboard.writeText(j.text); } catch (er) { document.execCommand('copy'); } flash('Copied'); } })]),
        j.printer_whatsapp || j.printer_email ? null : el('p', { class: 'admin-hint', text: 'Add your printer’s WhatsApp number and email in Packages → Printing for one-tap sending.' })]);
      btn.replaceWith(box);
    }).catch(function (e) { btn.disabled = false; fail(e); });
  }
  function boardCol(r) {
    var s = r.job_stage || (payments(r).length ? 'paid' : 'received');
    if (s === 'done') return 'delivered';
    if ((r.desk || {}).waiting) return 'waiting';
    if (s === 'options') return 'approval';
    if (s === 'printing') return 'printing';
    if (s === 'ready') return 'ready';
    if (s === 'designing' || s === 'changes') return 'progress';
    return 'new';
  }
  function isUnpaid(r) { return r.quote_amount != null && Number(r.quote_amount) > 0 && (balance(r) || 0) > 0; }
  // Time left to the promised date (end of that day, Lagos time). Red once it has passed.
  function countdown(r) {
    if (!r.deliver_by || boardCol(r) === 'delivered') return null;
    var end = Date.parse(r.deliver_by + 'T23:59:59+01:00'), ms = end - Date.now(), h = Math.floor(Math.abs(ms) / 3600000), d = Math.floor(h / 24);
    if (ms < 0) return { late: true, text: 'Overdue by ' + (d ? d + ' day' + (d > 1 ? 's' : '') : h + 'h') };
    var today = todayNg();
    if (r.deliver_by === today) return { soon: true, text: 'Due today · ' + h + 'h left' };
    return { soon: h < 24, text: 'Due in ' + (d ? d + ' day' + (d > 1 ? 's' : '') + (h % 24 ? ' ' + (h % 24) + 'h' : '') : h + 'h') + ' · ' + niceDay(r.deliver_by) };
  }
  function orderRows() { return state.requests.filter(function (r) { return isQuickRow(r) && r.status !== 'lost'; }); }
  function openOrder(r) { state.open[r.id] = true; state.filters = { q: String(r.contact || r.name), status: '', interest: '', due: false }; setTab('requests'); }
  function moveOrder(r, to, btn) {
    var body = { action: 'desk_move', id: r.id, to: to };
    if (isPrintRow(r) && (to === 'printing' || to === 'delivered')) {
      var who = window.prompt(to === 'printing' ? 'Who is printing it? (printer or staff name)' : (r.desk.print.method === 'delivery' ? 'Who delivered it?' : 'Who handed it over? (e.g. picked up by the customer, given by Tunde)'), to === 'printing' ? (r.desk.print.printed_by || '') : '');
      if (!who) return Promise.resolve();
      body.who = who;
    }
    var go = function () {
      if (btn) btn.disabled = true;
      return api('POST', body).then(function (j) { replaceRequest(j.row); flash('Moved to ' + BOARD.filter(function (b) { return b[0] === to; })[0][1]); render(); })
        .catch(function (e) {
          if (btn) btn.disabled = false;
          if (/Not paid yet/.test(e.message) && !isPrintRow(r) && isOwner() && !body.override_unpaid) {
            var why = window.prompt(e.message + '\n\nTo deliver anyway, write the reason (it is recorded on the order):');
            if (why && window.confirm('Deliver ' + r.name + '’s order before payment? This is recorded.')) { body.override_unpaid = true; body.override_reason = why; return go(); }
            return;
          }
          fail(e);
        });
    };
    return go();
  }
  function renderBoard(view) {
    state.boardCol = state.boardCol || 'new';
    var rows = orderRows(), q = state.boardQ || '';
    var search = el('input', { type: 'search', placeholder: 'Search name or phone', value: q, 'aria-label': 'Search orders' });
    var counts = {}; BOARD.forEach(function (b) { counts[b[0]] = 0; }); var late = 0;
    rows.forEach(function (r) { counts[boardCol(r)]++; var c = countdown(r); if (c && c.late) late++; });
    var anyPrint = rows.some(isPrintRow), anyOther = rows.some(function (r) { return !isPrintRow(r); });
    var cols = BOARD.filter(function (b) { return (b[0] !== 'printing' && b[0] !== 'ready') || anyPrint || counts[b[0]]; }).filter(function (b) { return (b[0] !== 'progress' && b[0] !== 'approval') || anyOther || !anyPrint || counts[b[0]]; });
    var chips = el('div', { class: 'admin-tabs admin-subtabs board-cols' }, cols.map(function (b) {
      return el('button', { type: 'button', 'aria-pressed': String(state.boardCol === b[0]), onclick: function () { state.boardCol = b[0]; render(); } }, [b[1] + ' ', el('b', { text: String(counts[b[0]]) })]);
    }).concat([el('button', { type: 'button', 'aria-pressed': String(state.boardCol === 'followup'), onclick: function () { state.boardCol = 'followup'; render(); } }, ['💸 Unpaid & waiting'])]));
    if (state.boardCol === 'followup') { view.appendChild(chips); view.appendChild(followupView()); return; }
    view.appendChild(el('div', { class: 'admin-card' }, [search, late ? el('p', { class: 'admin-error', text: '⏰ ' + late + ' order(s) overdue. Our on-time promise: 20% off their next order when we are late.' }) : null]));
    view.appendChild(chips);
    var list = el('div', { class: 'board-list' }); view.appendChild(list);
    function draw() {
      list.textContent = '';
      var w = (state.boardQ || '').toLowerCase().trim(), digits = w.replace(/\D/g, '');
      var shown = rows.filter(function (r) {
        if (w) return (r.name + ' ' + (r.business || '')).toLowerCase().indexOf(w) >= 0 || (digits.length >= 4 && String(r.contact || '').replace(/\D/g, '').indexOf(digits) >= 0);
        return boardCol(r) === state.boardCol;
      }).sort(function (a, b) { return String(a.deliver_by || '9999').localeCompare(String(b.deliver_by || '9999')) || new Date(a.created_at) - new Date(b.created_at); });
      if (state.boardCol === 'delivered' && !w) shown = shown.reverse().slice(0, 40);
      if (!shown.length) list.appendChild(el('p', { class: 'admin-empty', text: w ? 'No order matches.' : 'Nothing here.' }));
      shown.forEach(function (r) { list.appendChild(boardCard(r)); });
    }
    var t; search.addEventListener('input', function () { clearTimeout(t); t = setTimeout(function () { state.boardQ = search.value; draw(); }, 200); });
    draw();
    clearInterval(state.boardTimer); state.boardTimer = setInterval(function () { if (state.tab === 'board' && document.activeElement !== search) draw(); else if (state.tab !== 'board') clearInterval(state.boardTimer); }, 60000);
  }
  // 💸 Unpaid orders and orders waiting on the customer: reminders sent, the next one, and "Remind now".
  function followupView() {
    var box = el('div', { class: 'board-list' });
    box.appendChild(el('p', { class: 'admin-meta', text: 'Loading…' }));
    function draw(j) {
      box.textContent = '';
      var S = j.settings;
      box.appendChild(el('p', { class: 'admin-hint', text: 'Reminders after ' + S.hours.map(function (h) { return h < 24 ? h + 'h' : Math.round(h / 24) + ' day' + (h >= 48 ? 's' : ''); }).join(', ') + ' (3 at most per order), by ' + (S.channel === 'both' ? 'email (sent by itself) and WhatsApp (one tap here)' : S.channel === 'email' ? 'email (sent by itself)' : 'WhatsApp (one tap here)') + '. Never to anyone who paid, cancelled or said stop. Change it in Settings → Order desk.' + (S.on ? '' : ' ⚠ Follow-up is switched off.') }));
      if (!j.list.length) { box.appendChild(el('p', { class: 'admin-empty', text: 'Nothing unpaid or waiting 👍' })); return; }
      j.list.forEach(function (x) {
        var num = waNumber(x.contact);
        var card = el('div', { class: 'admin-card board-card' + (x.due && !x.stopped ? ' is-due' : '') }, [
          el('div', { class: 'board-top' }, [el('b', { text: x.name }), badge(x.kind === 'unpaid' ? 'Unpaid · ' + naira(x.amount) : 'Waiting for them', x.kind === 'unpaid' ? 'is-due' : 'is-new')]),
          el('p', { class: 'admin-meta', text: x.interest + ' · SGL-' + String(x.id).padStart(4, '0') + ' · started ' + when(x.created_at) }),
          el('p', { class: 'admin-meta', text: x.stopped ? '🔕 Asked for no reminders' : (x.sent + ' of 3 reminders sent' + (x.last ? ' (last ' + when(x.last) + ')' : '') + (x.next ? ' · next ' + (x.due ? 'due now' : when(x.next)) : x.sent >= 3 ? ' · no more' : '')) })]);
        var acts = el('div', { class: 'admin-actions' });
        if (!x.stopped && x.sent < 3) {
          if (num) acts.appendChild(el('button', { class: 'admin-btn admin-btn--wa', type: 'button', text: 'Remind now (WhatsApp)', onclick: function (e) {
            var b = e.currentTarget; b.disabled = true;
            api('POST', { action: 'fu_remind', id: x.id, channel: 'whatsapp' }).then(function (k) {
              var a = el('a', { class: 'admin-btn admin-btn--wa', href: 'https://wa.me/' + num + '?text=' + encodeURIComponent(k.whatsapp), target: '_blank', rel: 'noopener', text: 'Open WhatsApp to send ↗' });
              b.replaceWith(a); flash('Ready: tap to send on WhatsApp');
            }).catch(function (er) { b.disabled = false; fail(er); });
          } }));
          if (x.email) acts.appendChild(el('button', { class: 'admin-btn', type: 'button', text: 'Email now', onclick: function (e) {
            e.currentTarget.disabled = true; api('POST', { action: 'fu_remind', id: x.id, channel: 'email' }).then(function (k) { flash('Reminder emailed'); draw(k); }).catch(fail);
          } }));
        }
        acts.appendChild(el('button', { class: 'admin-btn', type: 'button', text: x.stopped ? 'Allow reminders' : 'Stop reminders', onclick: function () { api('POST', { action: 'fu_stop', id: x.id, on: !x.stopped }).then(draw).catch(fail); } }));
        var r = state.requests.filter(function (q) { return q.id === x.id; })[0];
        if (r) acts.appendChild(el('button', { class: 'admin-btn', type: 'button', text: 'Open', onclick: function () { openOrder(r); } }));
        card.appendChild(acts);
        box.appendChild(card);
      });
    }
    api('POST', { action: 'fu_list' }).then(draw).catch(function (e) { box.textContent = ''; fail(e); });
    return box;
  }
  function followupCard() {
    var card = el('div', { class: 'admin-card admin-settings' }, [el('h2', { text: '💸 Follow-up on unpaid orders' }), el('p', { class: 'admin-intro', text: 'Orders with a price that isn’t paid, and orders on "Waiting for customer", get a polite reminder after the hours below (3 at most per order). Each has a button to that order’s own payment page and a "stop reminders" link. Email is sent by itself; WhatsApp is one tap from Orders → 💸 Unpaid & waiting. Nobody who paid, cancelled or said stop is ever messaged.' })]);
    var out = el('div'); card.appendChild(out);
    api('POST', { action: 'fu_settings' }).then(function (j) {
      var S = j.settings, on = el('input', { type: 'checkbox' }), hrs = el('input', { value: S.hours.join(', '), placeholder: '1, 24, 72' }), ch = select([['both', 'Email and WhatsApp'], ['email', 'Email only'], ['whatsapp', 'WhatsApp only (one tap)']], S.channel), w = el('input', { type: 'checkbox' });
      on.checked = S.on; w.checked = S.waiting_on;
      out.appendChild(el('label', { class: 'admin-check' }, [on, ' Follow-up is on']));
      out.appendChild(field('Hours after the order (up to 3)', hrs, 'e.g. 1, 24, 72 = after 1 hour, 1 day and 3 days'));
      out.appendChild(field('How', ch));
      out.appendChild(el('label', { class: 'admin-check' }, [w, ' Also remind orders waiting on the customer (lists what is missing)']));
      out.appendChild(el('button', { class: 'btn btn--navy', type: 'button', text: 'Save follow-up', onclick: function () {
        api('POST', { action: 'fu_settings_save', settings: { on: on.checked, hours: hrs.value, channel: ch.value, waiting_on: w.checked } }).then(function () { flash('Follow-up saved'); }).catch(fail);
      } }));
    }).catch(fail);
    return card;
  }
  function boardCard(r) {
    var FL = flowOf(r), col = boardCol(r), cd = countdown(r), i = FL.map(function (b) { return b[0]; }).indexOf(col), next = FL[i + 1];
    if (isPrintRow(r) && next && next[0] === 'waiting') next = FL[i + 2];
    if (((r.desk || {}).pkg_line && next && next[0] === 'delivered') || (r.desk || {}).package) next = null;
    var unpaid = isUnpaid(r);
    var card = el('div', { class: 'admin-card board-card' + (cd && cd.late ? ' is-late' : '') }, [
      el('div', { class: 'board-top' }, [el('b', { text: r.name }), (r.desk || {}).rush ? badge('⚡ Rush', 'is-due') : null, unpaid ? badge('Unpaid · ' + naira(balance(r)), 'is-due') : r.quote_amount ? badge('Paid', 'is-won') : null]),
      el('p', { class: 'admin-meta', text: r.interest + ' · SGL-' + String(r.id).padStart(4, '0') + (r.business ? ' · ' + r.business : '') }),
      r.assigned_to ? el('p', { class: 'admin-meta', text: '👤 ' + (((state.team || []).filter(function (t) { return t.id === r.assigned_to; })[0] || {}).name || (state.me && state.me.id === r.assigned_to ? 'You' : 'Staff #' + r.assigned_to)) + (r.desk && r.desk.commission && (isOwner() || canDo('money') || (state.me && state.me.id === r.assigned_to)) ? ' · commission ' + naira(r.desk.commission) : '') }) : null,
      (r.desk || {}).pkg_line ? el('p', { class: 'board-pkg', text: '📦 ' + r.desk.pkg_line.label + ': ' + (r.desk.pkg_line.done || 0) + ' of ' + r.desk.pkg_line.qty + ' done · ' + (r.desk.pkg_line.qty - (r.desk.pkg_line.done || 0)) + ' left · ' + r.desk.pkg_line.name + ' (SGL-' + String(r.desk.pkg_line.parent).padStart(4, '0') + ')' + (r.desk.pkg_line.until ? (r.desk.pkg_line.until < todayNg() ? ' · ⚠️ expired ' : ' · valid until ') + niceDay(r.desk.pkg_line.until) : '') }) : null,
      (r.desk || {}).package ? el('p', { class: 'board-pkg', text: '📦 ' + r.desk.package.name + ': ' + r.desk.package.lines.map(function (l) { return l.qty + ' × ' + l.label; }).join(', ') + ((r.desk.package.jobs || []).length ? ' · linked jobs made' : ' · jobs start when the deposit is paid') }) : null,
      isPrintRow(r) ? el('p', { class: 'admin-meta', text: '🖨 ' + r.desk.print.item_label + ', ' + r.desk.print.size + ', ' + r.desk.print.paper + ' × ' + r.desk.print.qty + ' · ' + (r.desk.print.method === 'delivery' ? '🚚 ' + r.desk.print.area_label : '🏢 Pickup') + (r.desk.print.printed_by ? ' · printed by ' + r.desk.print.printed_by : '') }) : null,
      cd ? el('p', { class: 'board-due' + (cd.late ? ' is-late' : cd.soon ? ' is-soon' : ''), text: (cd.late ? '🔴 ' : cd.soon ? '🟠 ' : '🕒 ') + cd.text }) : null,
      (r.desk || {}).waiting ? el('p', { class: 'admin-meta', text: '⏳ Waiting for the customer since ' + when(r.desk.waiting_since) }) : null,
      (r.desk || {}).reply ? el('p', { class: 'admin-callout', text: '💬 ' + r.desk.reply.text }) : null,
      (r.missing || []).length ? el('p', { class: 'admin-meta board-missing', text: '🧩 Missing: ' + r.missing.map(function (m) { return m.label.replace(/^(Your|The) /, '').toLowerCase(); }).join(', ') }) : null,
      col === 'delivered' && !(r.desk || {}).review_asked ? el('p', { class: 'admin-meta', text: '⭐ Review not asked yet (customers with an email are asked automatically)' }) : null,
    ]);
    if (col !== 'delivered' || !(r.desk || {}).review_asked) card.appendChild(quickReplyRow(r, col === 'delivered' ? 'review' : isUnpaid(r) ? 'remind' : (r.missing || []).length ? 'missing' : col === 'approval' ? 'ready' : isPrintRow(r) ? '' : (((state.quick || []).filter(function (x) { return x.interest === r.interest; })[0] || {}).design ? 'logo' : 'paid')));
    var sel = el('select', { 'aria-label': 'Move ' + r.name + ' to' }, FL.map(function (b) { var o = el('option', { value: b[0], text: b[1] }); if (b[0] === col) o.selected = true; return o; }));
    sel.addEventListener('change', function () { if (sel.value !== col) moveOrder(r, sel.value, null); });
    var num = waNumber(r.contact);
    card.appendChild(el('div', { class: 'admin-actions' }, [
      next ? el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: '→ ' + next[1], onclick: function (e) { moveOrder(r, next[0], e.currentTarget); } }) : null,
      isPrintRow(r) ? el('button', { class: 'admin-btn', type: 'button', text: '📄 Order sheet', onclick: function (e) { sheetFor(r, e.currentTarget); } }) : null,
      (r.desk || {}).pkg_line && (r.desk.pkg_line.done || 0) < r.desk.pkg_line.qty ? el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: '+1 done (' + ((r.desk.pkg_line.done || 0) + 1) + ' of ' + r.desk.pkg_line.qty + ')', onclick: function (e) { pkgDone(r, 1, e.currentTarget); } }) : null,
      (r.desk || {}).pkg_line && (r.desk.pkg_line.done || 0) > 0 ? el('button', { class: 'admin-btn', type: 'button', text: '−1', 'aria-label': 'Undo one done', onclick: function (e) { pkgDone(r, -1, e.currentTarget); } }) : null,
      sel,
      num ? el('a', { class: 'admin-btn admin-btn--wa', href: 'https://wa.me/' + num, target: '_blank', rel: 'noopener', text: 'WhatsApp' }) : null,
      el('button', { class: 'admin-btn', type: 'button', text: 'Open', onclick: function () { openOrder(r); } }),
      el('button', { class: 'admin-btn', type: 'button', text: '🗂 History', onclick: function (e) { var b = e.currentTarget; var h = customerHistory(r); b.replaceWith(h); h.open = true; } })]));
    // 🛠 Make it: the job's tools right here on the board (CV maker, studio, editor, QR poster, page builder).
    var bq = (state.quick || []).filter(function (x) { return x.interest === r.interest; })[0];
    if (bq && canDo('build') && hasJobTools(bq)) {
      var tools = el('details', { class: 'job-tools board-tools' }, [el('summary', { text: '🛠 Make it' })]);
      tools.addEventListener('toggle', function () { if (tools.open && tools.children.length === 1) jobTools(r, bq, tools); }, { once: false });
      card.appendChild(tools);
    }
    return card;
  }
  // Every order from the same customer (same phone number or email), newest first.
  function sameCustomer(r) {
    var d = String(r.contact || '').replace(/\D/g, '').slice(-10), em = (emailOf(r) || '').toLowerCase();
    return state.requests.filter(function (x) { var xd = String(x.contact || '').replace(/\D/g, '').slice(-10); return (d.length >= 10 && xd === d) || (em && (emailOf(x) || '').toLowerCase() === em); })
      .sort(function (a, b) { return new Date(b.created_at) - new Date(a.created_at); });
  }
  function customerHistory(r) {
    var all = sameCustomer(r), spent = all.reduce(function (s, x) { return s + paid(x); }, 0);
    return el('details', { class: 'admin-more customer-history' }, [el('summary', { text: '🗂 Customer history: ' + all.length + ' order' + (all.length === 1 ? '' : 's') + (spent ? ' · ' + naira(spent) + ' paid' : '') }),
      el('ul', { class: 'admin-mini' }, all.map(function (x) {
        return el('li', null, [el('b', { text: niceDay(String(x.created_at).slice(0, 10)) + ' · ' + x.interest }), ' · SGL-' + String(x.id).padStart(4, '0') + ' · ' + (isQuickRow(x) ? BOARD.filter(function (b) { return b[0] === boardCol(x); })[0][1] : x.status) + (x.quote_amount ? ' · ' + naira(x.quote_amount) : '') + ' ',
          x.id === r.id ? el('span', { class: 'admin-meta', text: '(this one)' }) : el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: 'Open', onclick: function () { openOrder(x); } })]);
      }))]);
  }

  // 🧪 Test orders: one tap makes a filled-in order of each kind (sample business, words, photos, extras; no email, ₦0),
  // to try the whole process from Instant draft to the download page; one tap removes them all with their files.
  function testOrdersBox() {
    var box = el('details', { class: 'admin-panel st-testbox' }), body = el('div'), msg = el('p', { class: 'admin-hint', role: 'status' });
    box.appendChild(el('summary', { text: '🧪 Test orders' }));
    box.appendChild(body);
    function draw(j) {
      body.textContent = '';
      body.appendChild(el('p', { class: 'admin-hint', text: 'Each makes a filled-in order like a real customer’s: a sample business, its words, sample photos and extras. Test orders have no email (nothing is sent), cost ₦0 and are named 🧪 TEST. Open one, tap 🎨 Instant draft, and go through every step to the download page.' }));
      body.appendChild(el('div', { class: 'st-testgrid' }, (j.kinds || []).map(function (k) {
        return el('button', { class: 'admin-btn', type: 'button', text: '＋ ' + k.label, onclick: function (e) {
          var b = e.currentTarget; b.disabled = true; msg.textContent = 'Making the ' + k.label + ' test order…';
          api('POST', { action: 'test_orders', make: k.key }).then(function (x) { b.disabled = false; state.testMsg = '✅ Made: ' + x.row.name + '. It’s in the list below.'; msg.textContent = state.testMsg; load(); refreshList(); }).catch(function (er) { b.disabled = false; msg.textContent = '⚠ ' + (er.message || er); });
        } });
      })));
      var n = (j.orders || []).length;
      body.appendChild(el('p', { class: 'admin-meta', text: n ? n + ' test order' + (n === 1 ? '' : 's') + ': ' + j.orders.map(function (o) { return o.name; }).join(', ') : 'No test orders now.' }));
      if (n) body.appendChild(el('button', { class: 'admin-btn admin-btn--danger', type: 'button', text: '🗑 Remove all ' + n + ' test order' + (n === 1 ? '' : 's') + ' and their files', onclick: function (e) {
        if (!confirm('Remove these ' + n + ' test orders and every file they made?\n\n' + j.orders.map(function (o) { return '• ' + o.name; }).join('\n') + '\n\nReal orders are not touched.')) return;
        var b = e.currentTarget; b.disabled = true; msg.textContent = 'Removing…';
        api('POST', { action: 'test_orders', remove: true }).then(function (x) { state.testMsg = msg.textContent = '✅ Removed ' + x.removed + ' test order' + (x.removed === 1 ? '' : 's') + ' and ' + x.files + ' file' + (x.files === 1 ? '' : 's') + '.'; load(); refreshList(); }).catch(function (er) { b.disabled = false; msg.textContent = '⚠ ' + (er.message || er); });
      } }));
      if (state.testMsg && !msg.textContent) msg.textContent = state.testMsg;
      body.appendChild(msg);
    }
    function refreshList() { api('POST', { action: 'test_orders' }).then(draw).catch(function (er) { body.textContent = '⚠ ' + (er.message || er); }); }
    // Stays open while you make several (the list redraws after each one).
    box.addEventListener('toggle', function () { state.testOpen = box.open; if (box.open && !body.firstChild) refreshList(); });
    if (state.testOpen) { box.open = true; refreshList(); }
    return box;
  }
  function renderRequests(view) {
    var f = state.filters;
    var search = el('input', { type: 'search', placeholder: 'Search name, phone, business…', value: f.q, 'aria-label': 'Search requests' });
    var timer;
    search.addEventListener('input', function () {
      clearTimeout(timer);
      timer = setTimeout(function () { f.q = search.value; drawList(); }, 200);
    });
    var status = select([['', 'All statuses']].concat(state.statuses.map(function (s) { return [s, cap(s)]; })), f.status, { 'aria-label': 'Status' });
    status.addEventListener('change', function () { f.status = status.value; drawList(); });
    var interest = select([['', 'All packages']].concat(PACKAGES), f.interest, { 'aria-label': 'Package' });
    interest.addEventListener('change', function () { f.interest = interest.value; drawList(); });
    var due = el('input', { type: 'checkbox', id: 'f-due' });
    due.checked = f.due;
    due.addEventListener('change', function () { f.due = due.checked; drawList(); });

    view.appendChild(el('div', { class: 'admin-toolbar' }, [
      search, status, interest,
      el('label', { class: 'admin-check', for: 'f-due' }, [due, ' Follow-ups due']),
      !canDo('customers') ? null : el('button', { class: 'btn btn--navy', type: 'button', text: '+ Add customer', onclick: function () { addForm.hidden = !addForm.hidden; } }),
      isOwner() ? el('button', { class: 'admin-btn', type: 'button', text: 'Export CSV', onclick: exportCsv }) : null
    ]));
    var addForm = renderAddForm();
    view.appendChild(addForm);
    if (isOwner()) view.appendChild(testOrdersBox());
    var count = el('p', { class: 'admin-count' });
    var list = el('div', { class: 'admin-list' });
    view.appendChild(count);
    view.appendChild(list);

    function drawList() {
      var rows = state.requests.filter(matches);
      count.textContent = rows.length + ' of ' + state.requests.length;
      list.textContent = '';
      if (!rows.length) list.appendChild(el('p', { class: 'admin-empty', text: state.requests.length ? 'Nothing matches.' : 'No requests yet.' }));
      // A short list (name, service, what needs doing, WhatsApp); tap a row for the full card with all its tools.
      rows.forEach(function (r) { list.appendChild(reqRow(r, rows.length === 1)); });
    }
    drawList();
  }
  function reqRow(r, onlyOne) {
    state.reqOpen = state.reqOpen || {};
    var ref = 'SGL-' + String(r.id).padStart(4, '0');
    var item = el('div', { class: 'req-item req-item--' + r.status });
    var body = el('div', { class: 'req-body' });
    // The one thing that needs you most, as a badge.
    var key = null, stage = r.job_stage || '';
    if (r.deliver_by && stage !== 'done' && todayNg() > r.deliver_by) key = badge('Late: promised ' + niceDay(r.deliver_by), 'is-due');
    else if (r.follow_up_on && isOpen(r) && daysUntil(r.follow_up_on) <= 0) { var d = daysUntil(r.follow_up_on); key = badge(d < 0 ? 'Follow-up ' + (-d) + 'd overdue' : 'Follow up today', 'is-due'); }
    else if (r.quote_amount != null && paid(r, 'project') < r.quote_amount && r.status !== 'lost') key = badge(paid(r, 'project') ? 'Part paid ' + naira(paid(r, 'project')) + ' of ' + naira(r.quote_amount) : 'Unpaid ' + naira(r.quote_amount));
    else if (r.quote_amount != null && paid(r, 'project') >= r.quote_amount) key = badge('Paid ' + naira(r.quote_amount), 'is-won');
    var head = el('button', { class: 'req-row', type: 'button', 'aria-expanded': 'false' }, [
      el('span', { class: 'req-main' }, [el('strong', { class: 'req-name', text: r.name }), el('span', { class: 'req-svc', text: r.interest })]),
      el('span', { class: 'req-sub' }, [badge(cap(r.status), 'is-' + r.status), key, el('small', { class: 'req-ref', text: ref + ' · ' + niceDay(String(r.created_at).slice(0, 10)) })]),
      el('span', { class: 'req-chev', 'aria-hidden': 'true', text: '›' })
    ]);
    var n = waNumber(r.contact);
    var wa = n ? el('a', { class: 'req-wa', href: 'https://wa.me/' + n, target: '_blank', rel: 'noopener', 'aria-label': 'WhatsApp ' + r.name, text: 'WhatsApp' }) : null;
    function setOpen(on) {
      state.reqOpen[r.id] = on; head.setAttribute('aria-expanded', on ? 'true' : 'false'); item.classList.toggle('is-open', on);
      body.textContent = ''; if (on) body.appendChild(requestCard(r));
    }
    head.addEventListener('click', function () { setOpen(!state.reqOpen[r.id]); });
    item.appendChild(el('div', { class: 'req-head' }, [head, wa]));
    item.appendChild(body);
    if (state.reqOpen[r.id] || state.open[r.id] || onlyOne) setOpen(true);
    return item;
  }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  // How a customer found us. Ads add their own label from the ad link (?utm_source=…), e.g. "facebook / ibadan-test".
  var FROM_CHOICES = ['', 'whatsapp ad', 'facebook / instagram ad', 'google ads', 'google (search)', 'google maps', 'referral', 'flyer', 'walk-in', 'other'];
  var FROM_LABELS = { '': 'How did they find us? (optional)' };
  function fromSelect(value) {
    var list = FROM_CHOICES.slice();
    if (value && list.indexOf(value) === -1) list.push(value);
    var s = el('select', { 'aria-label': 'How did they find us?' });
    list.forEach(function (v) { var o = el('option', { value: v, text: FROM_LABELS[v] || v }); if (v === (value || '')) o.selected = true; s.appendChild(o); });
    return s;
  }
  function renderAddForm() {
    var name = el('input', { required: true, placeholder: 'Name' });
    var contact = el('input', { required: true, placeholder: 'Phone (WhatsApp) or email' });
    var email = el('input', { type: 'email', placeholder: 'Email (optional, for receipts)' });
    var business = el('input', { placeholder: 'Business (optional)' });
    var interest = select(PACKAGES, 'Starter website', { 'aria-label': 'Package' });
    var details = el('textarea', { rows: 2, placeholder: 'What they need' });
    var from = fromSelect('');
    var form = el('form', { class: 'admin-card admin-add', hidden: true }, [
      el('h2', { text: 'Add a customer' }), name, contact, email, business, interest, from, details,
      el('button', { class: 'btn btn--navy', type: 'submit', text: 'Save' })
    ]);
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      api('POST', { action: 'create', name: name.value, contact: contact.value, email: email.value, business: business.value, interest: interest.value, details: details.value, came_from: from.value })
        .then(function (row) {
          state.requests.unshift(row); state.open[row.id] = true; flash('Customer added'); render();
        }).catch(fail);
    });
    return form;
  }

  function field(label, input, hint) {
    return el('label', { class: 'admin-field' }, [el('span', { text: label }), input, hint ? el('small', { text: hint }) : null]);
  }
  function badge(text, cls) { return el('span', { class: 'admin-badge ' + (cls || ''), text: text }); }

  function requestCard(r) {
    var card = el('article', { class: 'admin-card admin-card--' + r.status });
    var top = el('div', { class: 'admin-card-top' }, [el('h2', { text: r.name }), el('span', { class: 'admin-tag', text: r.interest })]);
    card.appendChild(top);
    var quick = (state.quick || []).filter(function (q) { return q.interest === r.interest; })[0];
    if (quick) card.appendChild(quickPanel(r, quick));

    var badges = el('div', { class: 'admin-badges' }, [badge(cap(r.status), 'is-' + r.status)]);
    var SOURCE = { manual: 'Added by hand', design: 'Design order', service: 'Service order', form: 'Package form', contact: 'Contact form', 'chat-form': 'Chat (no AI reply)' };
    if (SOURCE[r.source]) badges.appendChild(badge(SOURCE[r.source]));
    if (r.came_from && r.came_from !== 'direct') badges.appendChild(badge('From: ' + r.came_from, 'is-from'));
    if (r.wants) badges.appendChild(badge(r.wants === 'customer_accounts' ? 'Wants customer accounts' : 'Wants a custom system', 'is-due'));
    if (r.follow_up_on && isOpen(r)) {
      var d = daysUntil(r.follow_up_on);
      badges.appendChild(badge(d < 0 ? 'Follow-up ' + (-d) + 'd overdue' : d === 0 ? 'Follow up today' : 'Follow up ' + niceDate(r.follow_up_on), d <= 0 ? 'is-due' : ''));
    }
    if (r.quote_amount != null) badges.appendChild(badge('Quote ' + naira(r.quote_amount) + ' · paid ' + naira(paid(r, 'project'))));
    card.appendChild(badges);

    var meta = el('p', { class: 'admin-meta' }, [r.contact + (r.email && r.email !== r.contact ? ' · ' + r.email : '') + ' · ' + (r.business || 'No business given') + ' · ' + when(r.created_at)]);
    card.appendChild(meta);
    card.appendChild(/^ORDER: /.test(r.details || '') ? orderView(r.details) : el('p', { class: 'admin-details', text: r.details }));
    var ideas = r.chat_ideas || {}, ik = Object.keys(IDEA_LABELS).filter(function (k) { return ideas[k]; });
    if (ik.length) {
      var idd = el('details', { class: 'admin-ideas' }, [el('summary', { text: 'From the chat (' + ik.length + ')' + (ideas.recommended ? ' · suggested: ' + ideas.recommended.split(':')[0] : '') })]);
      idd.appendChild(el('dl', null, ik.reduce(function (a, k) { a.push(el('dt', { text: IDEA_LABELS[k] })); a.push(el('dd', { text: ideas[k] })); return a; }, [])));
      card.appendChild(idd);
      var rec = recommendedPackage(ideas.recommended);
      if (rec && (r.quote_amount == null || r.interest !== rec) && r.status !== 'won' && r.status !== 'lost') {
        card.appendChild(el('div', { class: 'admin-actions admin-rec' }, [el('button', { class: 'admin-btn admin-btn--small', type: 'button',
          text: 'Use suggested: ' + rec + ' · ' + naira(priceFor(rec)),
          onclick: function () {
            var f = { interest: rec, quote_amount: priceFor(rec) };
            if (r.status === 'new' || r.status === 'contacted') f.status = 'quoted';
            update(r, f, 'Package and quote set. Send the invoice from the card.');
          } })]));
      } else if (rec && r.quote_amount != null && r.status === 'quoted' && !(r.payments || []).length && waNumber(r.contact)) {
        card.appendChild(el('div', { class: 'admin-actions admin-rec' }, [el('button', { class: 'admin-btn admin-btn--small admin-btn--wa', type: 'button',
          text: 'Send invoice on WhatsApp (' + naira(r.quote_amount) + ')', onclick: function () { docAction(r, 'invoice', 'whatsapp'); } })]));
      }
    }
    if (r.source === 'site-check') card.appendChild(el('p', { class: 'admin-hint', text: checkMailStatus(r) }));
    card.appendChild(whatsAppRow(r));
    card.appendChild(el('button', { class: 'admin-btn admin-btn--small admin-ask', type: 'button', text: 'Ask assistant about this job', onclick: function () { askAbout(r, 'What should I do next for this job, and is anything wrong?'); } }));

    var details = el('details', { class: 'admin-manage' });
    details.open = Boolean(state.open[r.id]);
    details.addEventListener('toggle', function () { state.open[r.id] = details.open; });
    details.appendChild(el('summary', { text: 'Manage' }));
    details.appendChild(manageBody(r));
    card.appendChild(details);
    return card;
  }

  function fill(text, r) {
    var quote = r.quote_amount;
    if (!state.canPay || !r.doc_token) text = text.split('\n').filter(function (l) { return l.indexOf('{pay_link}') === -1; }).join('\n');
    var vals = {
      name: (r.name || '').split(' ')[0], package: r.interest, amount: naira(quote),
      deposit: quote ? naira(depositAmount(r)) : '-', deposit_pct: depositPct(r) + '%', paid: naira(paid(r, 'project')), balance: naira(balance(r)),
      renewal_amount: naira(r.renewal_amount), renewal_due: r.renewal_due ? niceDate(r.renewal_due) : '-',
      brief_link: r.brief_token ? briefUrl(r) : '(no project form link yet)',
      last_payment: payments(r).length ? naira(payments(r)[payments(r).length - 1].amount) : '-',
      doc_link: r._docType && r.doc_token ? docUrl(r, r._docType) : '',
      preview_link: r.preview_token ? previewUrl(r) : '(no preview link yet)',
      website: r.website_url || '(add their website address)',
      pay_link: r.doc_token ? location.origin + '/pay?t=' + r.doc_token + (r._docType === 'renewal' ? '&for=renewal' : '') : '',
      review_link: r.review_link || '(reload admin to get their review link)'
    };
    return text.replace(/\{(\w+)\}/g, function (m, k) { return k in vals ? vals[k] : m; });
  }
  function briefUrl(r) { return location.origin + '/brief?t=' + r.brief_token; }
  function previewUrl(r) { return location.origin + '/preview?t=' + r.preview_token; }
  // Quick services (flyers, cards, CVs…) are not websites: no project form, preview or renewal messages.
  function isQuickRow(r) { return (state.quick || []).some(function (q) { return q.interest === r.interest; }) || ['Printing', 'Bulk package', 'Design template', 'CV download', 'QR poster download'].indexOf(r.interest) >= 0; }
  // Quick services that are one-page websites: they also show under Clients, with preview and Go live.
  function isOnePage(r) { return r.interest === 'Mini website' || r.interest === 'QR menu / price list'; }
  var QUICK_TPLS = ['tpl_payment', 'tpl_invoice', 'tpl_receipt'];
  function suggestedTemplate(r) {
    if (isQuickRow(r)) return payments(r).length ? 'tpl_payment' : 'tpl_invoice';
    if (r.brief_token && !r.brief_submitted_at && !r.brief_saved_at) return 'tpl_brief';
    if (r.project_stage === 'live' && !(r.auto_sent || {}).handover && balance(r) === 0) return 'tpl_handover';
    if (r.preview_status === 'sent' && r.project_stage === 'review') return 'tpl_preview';
    if (r.status === 'won') {
      var d = daysUntil(r.renewal_due);
      if (d !== null && d <= 30) return 'tpl_renewal';
      return paid(r, 'project') ? 'tpl_payment' : 'tpl_won';
    }
    return r.status === 'quoted' ? 'tpl_quoted' : 'tpl_new';
  }
  // 🔎 Website check leads: where their emails stand (report, the one follow-up, or why none).
  function checkMailStatus(r) {
    var sent = r.auto_sent || {}, sc = (r.desk || {}).sitecheck || {};
    var d = function (x) { return new Date(x).toLocaleDateString('en-GB', { timeZone: 'Africa/Lagos', weekday: 'short', day: 'numeric', month: 'short' }); };
    if (!sc.emailOk) return '📧 No emails: they didn\'t give an email or didn\'t tick the box.';
    if (!sent.check1) return '📧 Report email not sent (email not set up, switched off, or the daily cap was reached).';
    var first = '📧 Report emailed ' + d(sent.check1) + '. ';
    if (sent.check2) return first + 'Follow-up sent ' + d(sent.check2) + '. No more emails.';
    if (sent.unsub) return first + 'They unsubscribed: no follow-up.';
    if (r.status !== 'new') return first + 'No follow-up: the lead is no longer "new".';
    var due = new Date(Date.parse(String(sent.check1).slice(0, 10) + 'T06:00:00Z') + 2 * 86400000);
    return first + 'Follow-up due ' + d(due) + ', about 7am, if still "new" (stops if you switch automatic emails off).';
  }
  function whatsAppRow(r) {
    var num = waNumber(r.contact);
    var email = /@/.test(r.contact) ? r.contact : null;
    if (!num && !email) return el('span');
    var keys = Object.keys(TEMPLATES).filter(function (k) { var t = TEMPLATES[k].text + (state.settings[k] || ''); return (!isQuickRow(r) || QUICK_TPLS.indexOf(k) !== -1) && (canDo('money') || !/\{(amount|deposit|balance|renewal_amount|renewal_due|paid|pay_link|doc_link|last_payment)\}/.test(t)) && (canDo('build') || !/\{preview_link\}/.test(t)); });
    var pick = suggestedTemplate(r); if (keys.indexOf(pick) === -1) pick = keys[0];
    var sel = select(keys.map(function (k) { return [k, TEMPLATES[k].label]; }), pick, { 'aria-label': 'Message for ' + r.name });
    var go = el('button', { class: 'admin-btn admin-btn--wa', type: 'button', text: num ? 'WhatsApp' : 'Email' });
    go.addEventListener('click', function () {
      var text = fill(state.settings[sel.value] || TEMPLATES[sel.value].text, r);
      var url = num ? 'https://wa.me/' + num + '?text=' + encodeURIComponent(text)
        : 'mailto:' + email + '?subject=' + encodeURIComponent('SIRRADDO: ' + r.interest) + '&body=' + encodeURIComponent(text);
      window.open(url, '_blank', 'noopener');
      if (r.status === 'new' && canDo('customers')) update(r, { status: 'contacted' }, 'Marked as contacted');
    });
    var copy = el('button', { class: 'admin-btn', type: 'button', text: 'Copy', onclick: function (e) { copyText(fill(state.settings[sel.value] || TEMPLATES[sel.value].text, r), 'Message', e.currentTarget); } });
    // ⭐ One tap: the review request for a live site, to send yourself on WhatsApp.
    var rv = r.status === 'won' && r.project_stage === 'live' ? el('button', { class: 'admin-btn', type: 'button', text: '⭐ Copy review request', onclick: function (e) { copyText(fill(state.settings.tpl_review || TEMPLATES.tpl_review.text, r), 'Review request', e.currentTarget); } }) : null;
    // ✍️ Draft reply: the AI writes a draft from their details and our real prices; you edit, copy or open WhatsApp.
    var out = el('div', { class: 'draft-box', hidden: true });
    var draftBtn = canDo('customers') ? el('button', { class: 'admin-btn', type: 'button', text: '✍️ Draft reply', onclick: function (e) {
      var b = e.currentTarget; b.disabled = true; b.textContent = 'Writing…'; out.hidden = false; out.textContent = '';
      api('POST', { action: 'draft_reply', id: r.id }).then(function (j) {
        out.textContent = '';
        if (j.off || j.attention) { out.appendChild(el('p', { class: 'draft-check', text: (j.attention ? '🙋 ' : '⏸ ') + j.note })); return; }
        if (j.check) out.appendChild(el('p', { class: 'draft-check', text: '⚠️ Check before sending' + (j.flags.length ? ': mentions ' + j.flags.join(', ') : '') + (j.removed && j.removed.length ? '. A price or offer not in our price list was taken out.' : '.') }));
        var ta = el('textarea', { rows: 7, 'aria-label': 'Draft reply to ' + r.name }); ta.value = j.draft;
        out.appendChild(ta);
        out.appendChild(el('div', { class: 'admin-actions' }, [
          el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'Copy', onclick: function (ev) { copyText(ta.value, 'Reply', ev.currentTarget); } }),
          email || r.email ? el('button', { class: 'admin-btn', type: 'button', text: 'Approve and send by email', onclick: function (ev) {
            var sb = ev.currentTarget; if (!window.confirm('Send this reply by email to ' + r.name + '?')) return;
            sb.disabled = true; api('POST', { action: 'draft_send', id: r.id, text: ta.value }).then(function (k) { flash('Sent to ' + k.to); sb.textContent = 'Sent ✓'; }).catch(function (er) { flash(er.message); sb.disabled = false; });
          } }) : null,
          num ? el('button', { class: 'admin-btn admin-btn--wa', type: 'button', text: 'Open in WhatsApp', onclick: function () { window.open('https://wa.me/' + num + '?text=' + encodeURIComponent(ta.value), '_blank', 'noopener'); } }) : null,
          el('p', { class: 'admin-hint', text: 'A draft only: nothing is sent until you send it yourself.' })]));
      }).catch(function (er) { out.textContent = er.message; }).then(function () { b.disabled = false; b.textContent = '✍️ Draft reply'; });
    } }) : null;
    return el('div', null, [el('div', { class: 'admin-wa' }, [sel, go, copy, rv, draftBtn]), out]);
  }

  // 👤 One email to clients who went live before My SIRRADDO, telling them about /my. Only when you press.
  function myIntroCard() {
    var card = el('section', { class: 'admin-card' }, [el('h3', { text: '👤 Tell existing clients about My SIRRADDO' }),
      el('p', { class: 'admin-hint', text: 'New handover packs already include the My SIRRADDO line. This sends ONE short email to live clients from before today (with an email on file): up to 40 per press, within the daily email cap.' })]);
    var body = el('div'); card.appendChild(body);
    function draw(j) {
      body.textContent = '';
      body.appendChild(el('p', { class: 'admin-meta', text: j.left ? j.left + ' client' + (j.left === 1 ? '' : 's') + ' not told yet' + (j.names && j.names.length ? ': ' + j.names.join(', ') : '') : 'Everyone has been told ✓' }));
      if (j.left) body.appendChild(el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'Email them now', onclick: function (e) {
        if (!window.confirm('Email ' + Math.min(40, j.left) + ' client(s) about My SIRRADDO?')) return;
        e.currentTarget.disabled = true;
        api('POST', { action: 'my_intro', send: true }).then(function (k) { flash(k.sent + ' sent' + (k.capped ? ' (daily cap reached, press again tomorrow)' : '') + (k.error ? ': ' + k.error : '')); return api('POST', { action: 'my_intro' }); }).then(draw).catch(fail);
      } }));
    }
    api('POST', { action: 'my_intro' }).then(draw).catch(function (e) { body.textContent = e.message; });
    return card;
  }
  // ⏸ One switch for the automatic follow-up emails (website check, quote, review) and AI drafts. Receipts still go.
  function autopilotCard() {
    var card = el('section', { class: 'admin-card' }, [el('h3', { text: '⏸ Automatic emails and AI drafts' })]);
    var body = el('div'); card.appendChild(body);
    function draw(j) {
      body.textContent = '';
      body.appendChild(el('p', { class: 'admin-hint', text: (j.off ? '⏸ OFF: no automatic follow-up emails and no AI drafts.' : '▶️ ON.') + ' Today: ' + j.sentToday + ' of ' + j.cap + ' automatic emails (the daily cap). Covers website-check, quote and review emails and the AI "Draft reply". Receipts and invoices are not affected.' }));
      if (isOwner()) body.appendChild(el('button', { class: 'admin-btn' + (j.off ? ' admin-btn--primary' : ''), type: 'button', text: j.off ? 'Switch back on' : 'Switch off now', onclick: function (e) { e.currentTarget.disabled = true; api('POST', { action: 'autopilot', set: j.off ? 'on' : 'off' }).then(function (k) { flash(k.off ? 'Switched off' : 'Switched on'); draw(k); }).catch(fail); } }));
    }
    api('POST', { action: 'autopilot' }).then(draw).catch(function (e) { body.textContent = e.message; });
    return card;
  }
  // 🗺 Website check → suggested fix: which real service (with its real price) each finding points to.
  function checkMapCard() {
    var card = el('section', { class: 'admin-card' }, [el('h3', { text: '🗺 Website check: suggested fixes' }), el('p', { class: 'admin-hint', text: 'For each finding the free website check can flag, pick the service it suggests and the short note shown with it. Prices come from your price list.' })]);
    var body = el('div'); card.appendChild(body);
    api('POST', { action: 'sitecheck_map' }).then(function (j) {
      var rows = {};
      Object.keys(j.map).forEach(function (k) {
        var sel = select(Object.keys(j.services).filter(function (s) { return j.prices[s]; }).map(function (s) { return [s, j.services[s] + ' (' + (j.prices[s].from ? 'from ' : '') + '₦' + Number(j.prices[s].price).toLocaleString() + ')']; }), j.map[k].svc, { 'aria-label': 'Service for ' + j.labels[k] });
        var note = el('input', { type: 'text', maxlength: 160, value: j.map[k].note, 'aria-label': 'Note for ' + j.labels[k] });
        if (!isOwner()) { sel.disabled = true; note.disabled = true; }
        rows[k] = { sel: sel, note: note };
        body.appendChild(el('div', { class: 'admin-grid' }, [field(j.labels[k], sel), field('Note', note)]));
      });
      if (isOwner()) body.appendChild(el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'Save', onclick: function (e) {
        var m = {}; Object.keys(rows).forEach(function (k) { m[k] = { svc: rows[k].sel.value, note: rows[k].note.value }; });
        api('POST', { action: 'sitecheck_map', map: m }).then(function () { flash('Saved'); }).catch(fail);
      } }));
    }).catch(function (e) { body.textContent = e.message; });
    return card;
  }

  function manageBody(r) {
    var wrap = el('div', { class: 'admin-manage-body' });
    if (sameCustomer(r).length > 1) wrap.appendChild(customerHistory(r));

    // Status and follow-up
    var status = select(state.statuses, r.status, null);
    if (!canDo('money') && r.status !== 'won') Array.prototype.forEach.call(status.options, function (o) { if (o.value === 'won') o.disabled = true; });
    status.addEventListener('change', function () {
      var f = { status: status.value };
      if (status.value === 'won') {
        if (r.quote_amount == null && priceFor(r.interest)) f.quote_amount = priceFor(r.interest);
        if (!isQuickRow(r) && r.renewal_amount == null && DEFAULT_RENEWAL[r.interest]) f.renewal_amount = DEFAULT_RENEWAL[r.interest];
        if (!isQuickRow(r) && !r.project_stage) f.project_stage = 'content';
        f.follow_up_on = null;
      }
      if (status.value === 'lost') f.follow_up_on = null;
      update(r, f, status.value === 'won' ? (isQuickRow(r) ? 'Won! Set its stage with the buttons above as you work.' : 'Won! It now appears under Clients.') : 'Status saved');
    });
    var follow = el('input', { type: 'date', value: r.follow_up_on || '' });
    follow.addEventListener('change', function () { update(r, { follow_up_on: follow.value }, 'Follow-up saved'); });
    var quick = el('div', { class: 'admin-quick' }, [['Tomorrow', 1], ['In 3 days', 3], ['Next week', 7]].map(function (o) {
      return el('button', { class: 'admin-chip', type: 'button', text: o[0], onclick: function () {
        var d = new Date(today() + 'T12:00:00'); d.setDate(d.getDate() + o[1]);
        update(r, { follow_up_on: d.toISOString().slice(0, 10) }, 'Follow-up saved');
      } });
    }));
    wrap.appendChild(el('div', { class: 'admin-grid' }, [field('Status', status), field('Follow up on', follow)]));
    wrap.appendChild(quick);

    // Quote and payments (staff without Money don't see them)
    if (canDo('money')) {
    var quote = el('input', { type: 'number', min: 0, step: 1000, inputmode: 'numeric', value: r.quote_amount == null ? '' : r.quote_amount, placeholder: priceFor(r.interest) || '' });
    quote.addEventListener('change', function () { update(r, { quote_amount: quote.value }, 'Quote saved'); });
    var bal = balance(r);
    // Instalments (Playbook): the deposit share to start, and an optional next instalment (e.g. 30% at preview approval).
    var dpct = select([['70', '70% (usual)'], ['50', '50%'], ['60', '60%'], ['100', '100% upfront'], ['30', '30%']], String(depositPct(r)), { 'aria-label': 'Deposit to start' });
    dpct.addEventListener('change', function () { update(r, { deposit_pct: dpct.value }, 'Deposit set to ' + dpct.value + '%'); });
    var nextPay = el('input', { type: 'number', min: 0, step: 1000, inputmode: 'numeric', value: r.next_payment == null ? '' : r.next_payment, placeholder: 'Optional' });
    nextPay.addEventListener('change', function () { update(r, { next_payment: nextPay.value }, nextPay.value ? 'Next instalment saved: their invoice and pay link ask for ' + naira(Number(nextPay.value)) : 'Next instalment cleared: they pay the whole balance'); });
    wrap.appendChild(el('div', { class: 'admin-grid' }, [
      field('Quote (₦)', quote, r.quote_amount ? depositPct(r) + '% deposit: ' + naira(depositAmount(r)) : 'Package price, e.g. ' + naira(priceFor(r.interest) || 50000)),
      el('div', { class: 'admin-field' }, [el('span', { text: 'Balance' }), el('strong', { class: bal ? 'admin-owed' : '', text: naira(bal) })]),
      field('Deposit to start', dpct, 'Instalments: 50% for ₦150,000+ (Playbook)'),
      field('Next instalment (₦)', nextPay, 'e.g. 30% when they approve the preview. Empty = the whole balance.')
    ]));
    wrap.appendChild(paymentsBlock(r));

    // Documents
    wrap.appendChild(docsBlock(r));
    }

    if (!isQuickRow(r)) wrap.appendChild(briefBlock(r));

    // Notes
    var notes = el('textarea', { rows: 2, placeholder: 'Your notes (saved when you leave the box)', value: r.notes || '' });
    notes.addEventListener('change', function () { update(r, { notes: notes.value }, 'Notes saved'); });
    wrap.appendChild(field('Notes', notes));

    // Edit details
    var edit = el('details', { class: 'admin-sub' }, [el('summary', { text: 'Edit customer details' })]);
    var n = el('input', { value: r.name }), c = el('input', { value: r.contact }), b = el('input', { value: r.business || '' });
    var em = el('input', { type: 'email', value: r.email || '', placeholder: 'For invoices and receipts' });
    var i = select(PACKAGES.indexOf(r.interest) === -1 ? PACKAGES.concat([r.interest]) : PACKAGES, r.interest, null);
    var dt = el('textarea', { rows: 3, value: r.details });
    var fr = fromSelect(r.came_from || '');
    var saveBtn = el('button', { class: 'admin-btn', type: 'button', text: 'Save details', onclick: function () {
      update(r, { name: n.value, contact: c.value, email: em.value, business: b.value, interest: i.value, details: dt.value, came_from: fr.value }, 'Details saved');
    } });
    [field('Name', n), field('Phone (WhatsApp)', c), field('Email', em), field('Business', b), field('Package', i), field('Came from', fr, 'Set by itself from ad links and Google; choose one for WhatsApp and walk-in customers.'), field('Summary', dt), saveBtn].forEach(function (x) { edit.appendChild(x); });
    wrap.appendChild(edit);

    // Conversation
    if (r.transcript && r.transcript.length) wrap.appendChild(transcript(r.transcript, 'Conversation (' + r.transcript.length + ' messages)'));

    // Delete
    if (isOwner()) wrap.appendChild(el('button', { class: 'admin-btn admin-btn--danger', type: 'button', text: 'Delete request', onclick: function () {
      if (!window.confirm('Delete ' + r.name + '? This cannot be undone.')) return;
      api('DELETE', null, '?id=' + r.id).then(function () {
        state.requests = state.requests.filter(function (x) { return x.id !== r.id; });
        flash('Deleted'); render();
      }).catch(fail);
    } }));
    // 🧪 Paid tests: Delete keeps money records, so this removes a test order completely, payments included.
    if (isOwner() && (r.payments || []).length) {
      var ref = 'SGL-' + String(r.id).padStart(4, '0');
      var paidSum = (r.payments || []).reduce(function (t, p) { return t + (Number(p.amount) || 0); }, 0);
      var viaPaystack = (r.payments || []).some(function (p) { return /paystack/i.test(String(p.note || '')); });
      wrap.appendChild(el('p', { class: 'admin-hint', text: 'Delete request keeps the payments and invoice (money records). If this order was only your own test, remove it completely so the ' + '\u20a6' + paidSum.toLocaleString('en-NG') + ' doesn\u2019t count in Accounts.' }));
      wrap.appendChild(el('button', { class: 'admin-btn admin-btn--danger', type: 'button', text: '\ud83e\uddea This was a test \u2014 remove it completely', onclick: function () {
        var typed = window.prompt('This removes ' + ref + ', its payments (' + '\u20a6' + paidSum.toLocaleString('en-NG') + ') and its invoice for good.' + (viaPaystack ? ' Some of it came through Paystack: only do this if it was your own test payment.' : '') + '\n\nType ' + ref + ' to confirm:');
        if (typed == null) return;
        api('POST', { action: 'delete_test_order', id: r.id, confirm: typed }).then(function () {
          state.requests = state.requests.filter(function (x) { return x.id !== r.id; });
          flash(ref + ' removed'); render();
        }).catch(fail);
      } }));
    }
    // Without Customers: the details are read-only (the server refuses changes anyway).
    if (!canDo('customers')) {
      Array.prototype.forEach.call(wrap.querySelectorAll('input, select, textarea'), function (x) { x.disabled = true; });
      Array.prototype.forEach.call(wrap.querySelectorAll('.admin-quick button, .admin-sub button'), function (x) { x.disabled = true; });
      wrap.insertBefore(el('p', { class: 'admin-hint', text: 'View only: your account can\u2019t change customer details. Message the owner if something needs updating.' }), wrap.firstChild);
    }
    return wrap;
  }

  // Project brief: the form the customer fills in after paying the deposit.
  function briefBlock(r) {
    var box = el('div', { class: 'admin-brief' }, [el('span', { class: 'admin-label', text: 'Project form' })]);
    if (!r.brief_token) {
      box.appendChild(el('p', { class: 'admin-empty', text: 'Created automatically when the deposit is recorded.' }));
      box.appendChild(el('button', { class: 'admin-btn', type: 'button', text: 'Create link now', onclick: function () {
        api('POST', { action: 'brief_link', id: r.id }).then(function (row) { replaceRequest(row); flash('Project form link created'); render(); }).catch(fail);
      } }));
      return box;
    }
    var st = r.brief_submitted_at ? 'Sent by customer ' + when(r.brief_submitted_at)
      : r.brief_saved_at ? 'Customer started it (saved ' + when(r.brief_saved_at) + ')' : 'Not opened yet';
    box.appendChild(el('p', { class: 'admin-meta' }, [badge(r.brief_submitted_at ? 'Received' : r.brief_saved_at ? 'In progress' : 'Waiting', r.brief_submitted_at ? 'is-won' : 'is-new'), ' ' + st]));
    var num = waNumber(r.contact);
    var actions = el('div', { class: 'admin-actions' });
    if (num) actions.appendChild(el('button', { class: 'admin-btn admin-btn--wa', type: 'button', text: 'Send form on WhatsApp', onclick: function () {
      var text = fill(state.settings.tpl_brief || TEMPLATES.tpl_brief.text, r);
      window.open('https://wa.me/' + num + '?text=' + encodeURIComponent(text), '_blank', 'noopener');
    } }));
    actions.appendChild(el('button', { class: 'admin-btn', type: 'button', text: 'Copy link', onclick: function () {
      var url = briefUrl(r);
      (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(function () { flash('Link copied'); })
        .catch(function () { window.prompt('Copy this link:', url); });
    } }));
    if (r.brief_saved_at) actions.appendChild(el('button', { class: 'admin-btn', type: 'button', text: 'View answers', onclick: function () { viewBrief(r); } }));
    // Big changes after launch (new products, photos, pages): open their form yourself, change it, Save; then
    // Website text → Write missing pages / Edit text if needed, and Go live → Update live site.
    if (r.brief_submitted_at) actions.appendChild(el('button', { class: 'admin-btn', type: 'button', text: 'Open form to edit', onclick: function () { window.open(briefUrl(r), '_blank', 'noopener'); } }));
    box.appendChild(actions);
    if (r.brief_submitted_at) box.appendChild(draftRow(r));
    else box.appendChild(el('p', { class: 'admin-hint', text: '✍️ The AI draft of the website text (and the preview) appears here as soon as they send this form. Not filling it? Tap "Open form to fill it yourself" with them on a call.' }, []));
    if (!r.brief_submitted_at && canDo('build')) actions.appendChild(el('button', { class: 'admin-btn', type: 'button', text: 'Open form to fill it yourself', onclick: function () { window.open(briefUrl(r), '_blank', 'noopener'); } }));
    return box;
  }

  // AI-written website text from the project form.
  function draftRow(r) {
    if (!canDo('build')) return el('p', { class: 'admin-hint', text: r.has_draft ? 'Website text: ready (the owner handles the text, design and preview).' : 'Website text: not written yet (the owner handles this).' });
    var row = el('div', { class: 'admin-draft' }, [el('span', { class: 'admin-label', text: 'Website text (AI draft)' })]);
    var status = r.has_draft ? 'Ready ' + when(r.draft_at) : r.draft_error ? 'Not written: ' + r.draft_error : 'Being written…';
    row.appendChild(el('p', { class: 'admin-meta' }, [badge(r.has_draft ? 'Ready' : r.draft_error ? 'Failed' : 'Writing', r.has_draft ? 'is-won' : r.draft_error ? 'is-due' : 'is-new'), ' ' + status]));
    var acts = el('div', { class: 'admin-actions' });
    if (r.has_draft) acts.appendChild(el('button', { class: 'admin-btn admin-btn--wa', type: 'button', text: 'View text', onclick: function () { viewDraft(r); } }));
    var write = el('button', { class: 'admin-btn', type: 'button', text: r.has_draft ? 'Rewrite' : 'Write website text' });
    write.addEventListener('click', function () {
      if (r.has_draft && !window.confirm('Write a new draft? The current one will be replaced.')) return;
      write.disabled = true; write.textContent = 'Writing… (up to a minute)';
      api('POST', { action: 'write_draft', id: r.id }).then(function (row2) { replaceRequest(row2); flash('Website text ready'); render(); })
        .catch(function (e) { write.disabled = false; write.textContent = 'Try again'; fail(e); });
    });
    acts.appendChild(write);
    // Some pages failed (the AI was busy): write only those, keeping everything else.
    if (r.has_draft && r.draft_missing) {
      var fill = el('button', { class: 'admin-btn admin-btn--wa', type: 'button', text: 'Write missing pages' });
      fill.addEventListener('click', function () {
        fill.disabled = true; fill.textContent = 'Writing…';
        api('POST', { action: 'write_draft', id: r.id, missingOnly: true }).then(function (row2) { replaceRequest(row2); flash(row2.draft_missing ? 'Some pages are still missing: try again in a minute' : 'Missing pages written'); render(); })
          .catch(function (e) { fill.disabled = false; fill.textContent = 'Try again'; fail(e); });
      });
      acts.insertBefore(fill, write);
      row.appendChild(el('p', { class: 'admin-hint', text: 'Some pages weren\'t written because the AI was busy. Tap "Write missing pages": the rest of the text stays as it is.' }));
    }
    if (r.has_draft) acts.appendChild(el('button', { class: 'admin-btn', type: 'button', text: 'Edit text', onclick: function () { editDraft(r); } }));
    if (r.has_draft) acts.appendChild(el('button', { class: 'admin-btn', type: 'button', text: '🔍 Delivery check', onclick: function () { proCheckView({ id: r.id, name: r.name }); } }));
    // 🛍 One clean photo per product (✨ AI studio photo, upload, remove; keep N per category).
    if (/store/i.test(String(r.interest || '')) && window.SirStorePhotos && canDo('build')) acts.appendChild(el('button', { class: 'admin-btn', type: 'button', text: '🛍 Product photos', onclick: function () { window.SirStorePhotos.open({ api: function (body) { return api('POST', body); }, request: r }); } }));
    row.appendChild(acts);
    if (r.has_draft && r.draft_gaps > 0) row.appendChild(el('p', { class: 'admin-hint', text: r.draft_gaps + ' highlighted gap' + (r.draft_gaps === 1 ? '' : 's') + ' ([ADD: …]) still in the text. Fill them with "Edit text", or the customer will see them marked "To be added".' }));
    if (r.has_draft) row.appendChild(previewBlock(r));
    return row;
  }

  // Edit the website text by hand (it is what the preview and the download are built from).
  function editDraft(r) {
    api('GET', null, '?view=draft&id=' + r.id).then(function (d) {
      var area = $('print-area');
      area.innerHTML = '';
      var ta = el('textarea', { class: 'draft-editor', 'aria-label': 'Website text', spellcheck: 'true' });
      ta.value = d.draft_md || '';
      var info = el('p', { class: 'draft-note' });
      function count() {
        var n = (ta.value.match(/\[ADD:[^\]]*\]/g) || []).length;
        info.textContent = 'Edit the text, then Save. Keep the "## Page:", "### Section" and "**Headline:**" lines: the preview is built from them. ' + (n ? n + ' [ADD: …] gap' + (n === 1 ? '' : 's') + ' left.' : 'No gaps left.');
      }
      ta.addEventListener('input', count); count();
      function close() { document.body.classList.remove('printing', 'viewing'); area.innerHTML = ''; }
      var save = el('button', { class: 'btn btn--navy admin-view-close', type: 'button', text: 'Save', onclick: function () {
        save.disabled = true; save.textContent = 'Saving…';
        api('PATCH', { id: r.id, draft_md: ta.value }).then(function (row) { replaceRequest(row); close(); flash('Website text saved'); render(); })
          .catch(function (e) { save.disabled = false; save.textContent = 'Save'; fail(e); });
      } });
      var cancel = el('button', { class: 'admin-btn admin-view-print', type: 'button', text: 'Cancel', onclick: function () {
        if (ta.value !== (d.draft_md || '') && !window.confirm('Close without saving your changes?')) return;
        close();
      } });
      area.appendChild(save); area.appendChild(cancel);
      area.appendChild(el('div', { class: 'doc draft-doc' }, [info, ta]));
      document.body.classList.add('printing', 'viewing');
      window.scrollTo(0, 0);
    }).catch(fail);
  }

  // The website preview the customer approves, and the download for hosting.
  function previewBlock(r) {
    var box = el('div', { class: 'admin-preview' }, [el('span', { class: 'admin-label', text: 'Website preview' })]);
    var st = PREVIEW_LABEL[r.preview_status];
    var meta = st ? [badge(st[0], st[1])] : [badge('Not sent yet', '')];
    if (r.preview_status === 'approved' && r.preview_approved_at) meta.push(' ' + when(r.preview_approved_at));
    box.appendChild(el('p', { class: 'admin-meta' }, meta));
    var fb = (r.preview_feedback || []).slice(-3).reverse();
    if (fb.length) box.appendChild(el('ul', { class: 'admin-feedback' }, fb.map(function (f) {
      return el('li', null, [el('b', { text: (f.result === 'approved' ? 'Approved' : 'Changes') + ' · ' + when(f.at) + (f.text ? ': ' : '') }), f.text || '']);
    })));
    function withLink(fn) {
      if (r.preview_token) return fn(r);
      return api('POST', { action: 'preview_link', id: r.id }).then(function (row) { replaceRequest(row); render(); return fn(row); }).catch(fail);
    }
    var acts = el('div', { class: 'admin-actions' });
    acts.appendChild(el('button', { class: 'admin-btn', type: 'button', text: 'Open preview', onclick: function () {
      var win = window.open('', '_blank');
      withLink(function (row) { if (win) win.location.href = previewUrl(row); else window.location.href = previewUrl(row); });
    } }));
    var num = waNumber(r.contact), mail = emailOf(r);
    if (num) acts.appendChild(el('button', { class: 'admin-btn admin-btn--wa', type: 'button', text: 'Send on WhatsApp', onclick: function () {
      var win = window.open('', '_blank');
      withLink(function (row) {
        var url = 'https://wa.me/' + num + '?text=' + encodeURIComponent(fill(state.settings.tpl_preview || TEMPLATES.tpl_preview.text, row));
        if (win) win.location.href = url; else window.location.href = url;
      });
    } }));
    if (mail) acts.appendChild(el('button', { class: 'admin-btn', type: 'button', text: 'Email preview', disabled: !state.canEmail, onclick: function (e) {
      var b = e.currentTarget; b.disabled = true;
      api('POST', { action: 'send_preview', id: r.id }).then(function (j) { if (j.row) replaceRequest(j.row); flash('Preview emailed to ' + j.to); render(); })
        .catch(function (err) { b.disabled = false; fail(err); });
    } }));
    acts.appendChild(el('button', { class: 'admin-btn', type: 'button', text: 'Download site (.zip)', onclick: function (e) { downloadSite(r, e.currentTarget); } }));
    box.appendChild(acts);
    // Designs (up to 3). With 2 or more, the customer switches between them on the preview and approves one.
    var choices = r.design_choices || [];
    var LET = 'ABC';
    var dsg = el('div', { class: 'admin-designs' }, [el('span', { class: 'admin-label', text: 'Designs' })]);
    function designAct(body, okMsg, btn) {
      if (btn) btn.disabled = true;
      return api('POST', Object.assign({ id: r.id }, body)).then(function (row) { replaceRequest(row); flash(okMsg); render(); })
        .catch(function (err) { if (btn) btn.disabled = false; fail(err); });
    }
    if (choices.length) dsg.appendChild(el('ul', { class: 'admin-design-list' }, choices.map(function (c, i) {
      var li = el('li', null, [el('b', { text: 'Design ' + LET[i] }), ' ' + (c.standard ? 'Standard' : (c.by || 'AI')) + ' · ' + when(c.at) + ' ',
        c.current ? badge(r.preview_status === 'approved' ? 'Chosen' : 'In download', 'is-won') : null]);
      if (!c.current) li.appendChild(el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: 'Use for download', onclick: function (e) { designAct({ action: 'design_option', op: 'use', option: c.id }, 'Design ' + LET[i] + ' is now used for the download', e.currentTarget); } }));
      li.appendChild(el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: 'Remove', onclick: function (e) {
        if (!window.confirm('Remove Design ' + LET[i] + '?')) return;
        designAct({ action: 'design_option', op: 'remove', option: c.id }, 'Design removed', e.currentTarget);
      } }));
      return li;
    })));
    // Websites the customer said they like (project form). The AI can't open links: look at them yourself and
    // write 2–3 things to borrow (e.g. "dark header, big photo at the top, rounded gold buttons").
    var liked = String((r.brief_wants || {}).examples || '').trim();
    var note = el('textarea', { rows: '2', maxlength: '600', placeholder: liked ? 'What to borrow from the sites they like, e.g. dark header, big photo at the top, rounded gold buttons' : 'Optional: describe the look you want, e.g. clean white, big photos, green buttons' });
    if (choices.length < 3) {
      if (liked) {
        var links = el('p', { class: 'admin-meta' }, [el('b', { text: 'Websites they like: ' })]);
        liked.split(/(https?:\/\/[^\s,]+)/).forEach(function (part) {
          if (/^https?:\/\//.test(part)) links.appendChild(el('a', { href: part, target: '_blank', rel: 'noopener noreferrer', text: part }));
          else if (part) links.appendChild(document.createTextNode(part));
        });
        dsg.appendChild(links);
      }
      dsg.appendChild(field('Design notes for the AI', note, liked ? 'Open their links, then note the colours, header, photos and buttons they like. The AI uses this as inspiration, never a copy.' : 'Optional.'));
      // Screenshots of the parts they like: the AI looks at these before designing (up to 3 of yours + 3 from their form).
      var shots = el('div', { class: 'admin-shots' });
      (r.example_shots || []).forEach(function (f) { shots.appendChild(el('a', { href: f.url, target: '_blank', rel: 'noopener', class: 'admin-shot' }, [el('img', { src: f.url, alt: f.name || 'screenshot', loading: 'lazy' }), el('span', { text: 'From their form' })])); });
      (r.design_refs || []).forEach(function (f) {
        shots.appendChild(el('span', { class: 'admin-shot' }, [el('img', { src: f.url, alt: f.name || 'screenshot', loading: 'lazy' }),
          el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: 'Remove', onclick: function (e) { designAct({ action: 'design_ref_remove', url: f.url }, 'Screenshot removed', e.currentTarget); } })]));
      });
      var pick = el('input', { type: 'file', accept: 'image/*', hidden: true });
      pick.addEventListener('change', function () {
        var file = pick.files && pick.files[0]; if (!file) return;
        flash('Uploading screenshot…');
        shrinkImage(file, 1600).then(function (img) {
          return api('POST', { action: 'design_ref_add', id: r.id, name: file.name, type: img.type, data: img.data });
        }).then(function (row) { replaceRequest(row); flash('Screenshot added: the AI design will look at it'); render(); }).catch(fail);
      });
      var nShots = (r.design_refs || []).length;
      dsg.appendChild(el('span', { class: 'admin-label', text: 'Screenshots of what they like' }));
      if ((r.example_shots || []).length || nShots) dsg.appendChild(shots);
      dsg.appendChild(el('div', { class: 'admin-actions' }, [pick, el('button', { class: 'admin-btn', type: 'button', text: '+ Add screenshot', disabled: nShots >= 3, onclick: function () { pick.click(); } })]));
      dsg.appendChild(el('p', { class: 'admin-hint', text: 'Open the site they like, screenshot the part they love (top of the page, a section, the colours) and add it here. The AI looks at it and makes theirs in the same spirit, in their own brand. Up to 3.' }));
    }
    var dz = el('div', { class: 'admin-actions' });
    if (choices.length < 3) {
      var dbtn = el('button', { class: 'admin-btn', type: 'button', text: choices.length ? 'Add another AI design' : 'AI design (custom look)', onclick: function () {
        var label = dbtn.textContent; dbtn.disabled = true; dbtn.textContent = 'Designing… (up to a minute)';
        api('POST', { action: 'design', id: r.id, note: note.value }).then(function (row) { replaceRequest(row); flash('New design ready. Tap "Open preview" to see it.'); render(); })
          .catch(function (e) { dbtn.disabled = false; dbtn.textContent = label; fail(e); });
      } });
      dz.appendChild(dbtn);
      if (!choices.some(function (c) { return c.by === 'Dark'; })) dz.appendChild(el('button', { class: 'admin-btn', type: 'button', text: choices.length ? 'Add dark design' : 'Offer standard + dark designs', onclick: function (e) { designAct({ action: 'design_option', op: 'add_dark' }, choices.length ? 'Dark design added as an option' : 'Standard and dark designs added. The customer can switch between them on the preview.', e.currentTarget); } }));
      if (choices.length && !choices.some(function (c) { return c.standard; })) dz.appendChild(el('button', { class: 'admin-btn', type: 'button', text: 'Add standard design as an option', onclick: function (e) { designAct({ action: 'design_option', op: 'add_standard' }, 'Standard design added as an option', e.currentTarget); } }));
    }
    if (choices.length) dz.appendChild(el('button', { class: 'admin-btn', type: 'button', text: 'Remove all designs', onclick: function (e) {
      if (!window.confirm('Remove all designs and go back to the standard look?')) return;
      designAct({ action: 'design_clear' }, 'Back to the standard design', e.currentTarget);
    } }));
    dsg.appendChild(dz);
    dsg.appendChild(el('p', { class: 'admin-hint', text: (r.design_error && !choices.length ? 'Last try failed: ' + r.design_error + ' ' : '') + (
      choices.length >= 2 ? 'The customer sees "Design A / B' + (choices.length > 2 ? ' / C' : '') + '" buttons on the preview, switches between them, and approves the one they like. Their choice is used for the download.'
      : choices.length === 1 ? 'Add another design (AI or the standard one) to let the customer choose between them. Only the look changes; your checked text, prices and photos stay the same.'
      : 'Optional: the AI designs a unique look. Make 2 or 3 and the customer picks their favourite on the preview. Only the look changes; your checked text, prices and photos stay the same.') }));
    box.appendChild(dsg);
    return box;
  }
  function downloadSite(r, btn) { downloadFile('/api/requests?view=export&id=' + r.id, 'website.zip', btn); }
  function downloadFile(url, fallback, btn) {
    var was = btn.textContent; btn.disabled = true; btn.textContent = 'Preparing…';
    fetch(url, { headers: { 'Authorization': 'Bearer ' + password } }).then(function (res) {
      if (!res.ok) return res.json().catch(function () { return {}; }).then(function (j) { throw Object.assign(new Error(j.error || 'Download failed'), { status: res.status }); });
      var name = ((res.headers.get('Content-Disposition') || '').match(/filename="([^"]+)"/) || [])[1] || fallback;
      return res.blob().then(function (b) {
        var a = el('a', { href: URL.createObjectURL(b), download: name });
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 10000);
        flash('Downloaded ' + name);
      });
    }).catch(fail).then(function () { btn.disabled = false; btn.textContent = was; });
  }

  // Go live on Cloudflare: domain -> publish -> (email forwarding). Pause/restore for renewals.
  function goLiveBlock(r) {
    var h = r.hosting || {};
    var box = el('div', { class: 'admin-golive' }, [el('span', { class: 'admin-label', text: 'Go live' })]);
    // The last thing that went wrong (why the badge says "Problem"), in plain words.
    if ((r.hosting || {}).lastError) box.appendChild(el('p', { class: 'admin-error', text: 'Last problem' + (r.hosting.lastErrorAt ? ' (' + new Date(r.hosting.lastErrorAt).toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' }) + ')' : '') + ': ' + r.hosting.lastError.replace(/^Cloudflare:\s*/, '') }));
    if (!state.canHost) {
      box.appendChild(el('p', { class: 'admin-hint', text: 'Connect Cloudflare once (Dashboard → Setup status → Customer websites) to publish customer websites in one tap. Until then, use "Download site (.zip)" and upload it by hand.' }));
      return box;
    }
    function act(body, okMsg, btn, busy) {
      var was = btn ? btn.textContent : '';
      if (btn) { btn.disabled = true; if (busy) btn.textContent = busy; }
      return api('POST', Object.assign({ id: r.id }, body)).then(function (j) {
        if (j.row) replaceRequest(j.row);
        flash(typeof okMsg === 'function' ? okMsg(j) : okMsg); render(); return j;
      }).catch(function (e) { if (btn) { btn.disabled = false; btn.textContent = was; } fail(e); });
    }
    // 1. Domain
    if (!h.domain) {
      var guess = (r.handover && r.handover.domain) || '';
      var din = el('input', { value: guess, placeholder: 'theirbusiness.com.ng', autocapitalize: 'none', spellcheck: 'false' });
      // Mini website: what they chose on the order (free address, or their 1st domain choice).
      var ad = (r.desk || {}).address;
      if (!guess && ad && ad.type === 'free' && ad.sub) din.value = ad.sub + '.sirraddo.com.ng';
      else if (!guess && ad && ad.type === 'own' && ad.names && ad.names[0]) din.value = ad.names[0];
      else if (isOnePage(r) && !guess) din.value = String((r.brief && r.brief.business_name) || r.business || r.name || '').toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '').slice(0, 30) + '.sirraddo.com.ng';
      if (ad && ad.type === 'own') box.appendChild(el('p', { class: 'admin-callout', text: '🌐 They paid for their own domain (' + ad.tld + '): buy the 1st choice ' + ad.names[0] + (ad.names[1] ? ' (or ' + ad.names[1] + ' if taken)' : '') + ' in their name, then Go live with it.' + (ad.emails ? ' Email names: ' + ad.emails + '.' : '') + (ad.forward ? ' Forward to: ' + ad.forward + '.' : '') }));
      box.appendChild(field('1. Their domain', din, isOnePage(r) ? 'Free address: name.sirraddo.com.ng (works at once, no nameservers). Or their own domain if they bought "Domain + business email".' : 'Buy it first (in their business name) if they don\'t have one. You can also publish without a domain and add it later. For a free address use name.sirraddo.com.ng.'));
      // Errors show right here, step by step (e.g. the one-time Cloudflare key fix for free addresses).
      var dErr = el('p', { class: 'admin-error', style: 'white-space:pre-line' });
      box.appendChild(el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn', type: 'button', text: 'Add domain to Cloudflare', onclick: function (e) {
        dErr.textContent = '';
        var free = /\.sirraddo\.com\.ng\s*$/i.test(din.value), b = e.currentTarget, was = b.textContent;
        b.disabled = true; b.textContent = 'Adding…';
        api('POST', { id: r.id, action: 'host_domain', domain: din.value }).then(function (j) {
          if (j.row) replaceRequest(j.row);
          flash(free ? 'Free address added. Publish below: it works within a few minutes.' : 'Domain added. Now set the nameservers below.'); render();
        }).catch(function (err) { b.disabled = false; b.textContent = was; dErr.textContent = err.message; if (err.status === 401 || err.status === 429) fail(err); });
      } })]));
      box.appendChild(dErr);
      box.appendChild(el('details', { class: 'admin-fold' }, [el('summary', null, [el('span', { class: 'admin-fold-title', text: '📋 Free address (name.sirraddo.com.ng): step by step' })]), el('ol', { class: 'admin-mini' }, [
        'Type a short name with .sirraddo.com.ng at the end, e.g. kassytreats.sirraddo.com.ng (letters, numbers and dashes only).',
        'Tap Add domain to Cloudflare. The system checks the name is free and not one of ours (www, admin, mail, pay, zappi…), and that your Cloudflare key may add it.',
        'Then tap Publish below. The address works within a few minutes, with the padlock (https).',
        'Send the customer the link, and make the 📱 QR poster on their order with it.',
        'First time only: if it says the Cloudflare key isn\'t allowed, follow the steps it shows (give the key "Zone · DNS · Edit" for sirraddo.com.ng), then tap Add again.',
        'No email on free addresses. If they want info@theirname, sell "Domain + business email" and switch the site to their own domain later in Go live.',
      ].map(function (t) { return el('li', { text: t }); }))]));
    } else {
      var active = h.zoneStatus === 'active';
      var meta = [el('b', { text: h.domain }), ' ', active ? badge('Active', 'is-won') : badge('Waiting for nameservers', 'is-due')];
      if (h.attached) meta.push(' ', badge(h.domainStatus === 'active' || !h.domainStatus ? 'Connected' : 'Connecting (' + h.domainStatus + ')', h.domainStatus && h.domainStatus !== 'active' ? 'is-new' : 'is-won'));
      box.appendChild(el('p', { class: 'admin-meta' }, meta));
      if (!active && (h.nameservers || []).length) {
        var ns = h.nameservers.join('\n');
        box.appendChild(el('p', { class: 'admin-hint', text: 'At the domain company (e.g. Whogohost → Domains → Nameservers → custom), replace the nameservers with these 2. It usually takes 1–24 hours; this updates by itself every morning, or tap Check now.' }));
        box.appendChild(el('pre', { class: 'admin-ns', text: ns }));
        var nsActs = el('div', { class: 'admin-actions' }, [
          el('button', { class: 'admin-btn', type: 'button', text: 'Copy nameservers', onclick: function (e) { copyText(ns, 'Nameservers', e.currentTarget); } }),
          el('button', { class: 'admin-btn', type: 'button', text: 'Check now', onclick: function (e) { act({ action: 'host_check' }, function (j) { return j.row && j.row.hosting && j.row.hosting.zoneStatus === 'active' ? 'Domain is active!' : 'Still waiting for the nameservers'; }, e.currentTarget, 'Checking…'); } })]);
        var num = waNumber(r.contact);
        if (num) nsActs.appendChild(el('button', { class: 'admin-btn admin-btn--wa', type: 'button', text: 'Ask customer on WhatsApp', onclick: function () {
          window.open('https://wa.me/' + num + '?text=' + encodeURIComponent('Hello ' + String(r.name).split(' ')[0] + ', to connect your website to ' + h.domain + ', please log in where you bought the domain and change its nameservers to:\n' + ns + '\nOr send me the login and I will do it for you.'), '_blank');
        } }));
        box.appendChild(nsActs);
      }
    }
    // 2. Publish / update
    var bal = balance(r), owing = r.quote_amount != null && bal > 0;
    var changed = h.publishedAt && [r.draft_at, r.design_at].some(function (t) { return t && Date.parse(t) > Date.parse(h.publishedAt); });
    if (h.publishedAt) {
      var info = [el('span', { text: (h.pausedAt ? 'Paused ' + when(h.pausedAt) : 'Published ' + when(h.publishedAt)) + ' · ' })];
      info.push(el('a', { href: h.attached ? 'https://' + h.domain : h.pagesUrl, target: '_blank', rel: 'noopener', text: h.attached ? h.domain : String(h.pagesUrl || '').replace('https://', '') }));
      if (changed && !h.pausedAt) info.push(' ', badge('Changes not published', 'is-due'));
      if (owing && !h.pausedAt && h.owingSince) {
        var left = 7 - Math.floor((Date.now() - Date.parse(h.owingSince)) / 86400000);
        info.push(' ', badge('Balance owed: pauses in ' + Math.max(0, left) + ' day' + (left === 1 ? '' : 's'), 'is-due'));
      }
      box.appendChild(el('p', { class: 'admin-meta' }, info));
      // Google Search Console: submitted by itself once the domain works.
      var gsc = h.google || {};
      if (h.domain) box.appendChild(el('p', { class: 'admin-hint', text: 'Google: ' + (gsc.step === 'done' ? 'submitted to Search Console ✓ (sitemap sent' + (gsc.ownersError ? '; owners not added: ' + gsc.ownersError : '') + ')' : gsc.error ? 'trying again by itself (' + gsc.error + ')' : 'will be submitted by itself once the domain works') + '.' }));
      // Website improvements: automatic (default) or the owner chose "Ask me first" in their Manage link.
      box.appendChild(el('p', { class: 'admin-hint', text: 'Improvements: ' + (h.lookMode === 'ask' ? 'the owner asked to approve them first' + (h.lookAsked && h.lookAsked !== h.look ? ' (new version offered, not applied yet)' : '') : 'applied automatically at 7am after our updates; the owner is emailed what changed') + '.' }));
    }
    var pubActs = el('div', { class: 'admin-actions' });
    if (!h.pausedAt) pubActs.appendChild(el('button', { class: 'btn btn--navy admin-golive-btn', type: 'button', text: h.publishedAt ? 'Update live site' : '2. Publish website', onclick: function (e) {
      var btn0 = e.currentTarget;
      // Delivery check first: a site with must-fix problems shouldn't reach the customer (you can still go ahead).
      deliveryGate(r).then(function (go) { if (go) publishNow(btn0); });
    } }));
    function publishNow(btn0) {
      var force = false;
      if (owing) { if (!window.confirm('The balance (' + naira(bal) + ') isn\'t paid yet.\n\nThe site will go only on the free .pages.dev address, not their domain. Their domain connects by itself once the balance is paid. If it\'s still unpaid after 7 days, the site pauses itself.\n\nPublish on .pages.dev now?')) return; force = true; }
      var btn = btn0, first = null;
      var msg = function (j) { return (first ? 'Live! Marked Live, renewal date set. ' : 'Updated. ') + (j.owed ? 'On ' + j.url + ' only until the balance is paid.' : j.waitingForDomain ? 'It\'s on ' + j.url + ' until the domain is active, then it connects by itself.' : j.url) + (j.photosLeft ? ' ' + j.photosLeft + ' photos are still uploading: they show from our server until then.' : ''); };
      // Big stores: each publish uploads photos for a few seconds; keep going until all are on the site.
      (function go(n) {
        act({ action: 'host_publish', force: force }, function (j) { if (first === null) first = j.firstTime; return msg(j); }, btn, n ? 'Uploading photos… ' + n : 'Publishing… (up to a minute)').then(function (j) {
          if (j && j.photosLeft > 0 && n < 60) { btn = document.querySelector('.admin-golive-btn') || btn; btn.disabled = true; btn.textContent = 'Uploading photos: ' + (j.photosTotal - j.photosLeft) + ' of ' + j.photosTotal + '…'; go(n + 1); }
        });
      })(0);
    }
    // Undo: put the version before the current one back live (e.g. the owner dislikes a new look). Cloudflare keeps them.
    var hist = h.history || [], ci = hist.map(function (v) { return v.id; }).indexOf(h.deploymentId), prevV = hist[ci >= 0 ? ci + 1 : 1];
    if (h.publishedAt && !h.pausedAt && prevV) pubActs.appendChild(el('button', { class: 'admin-btn', type: 'button', text: 'Restore previous version', onclick: function (e) {
      if (!window.confirm('Put back the version published ' + new Date(prevV.at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) + '?\n\nUse this when the owner dislikes a recent change or new look. Their website will then wait for their OK before our next improvements (Ask me first).\n\nNote: tapping "Update live site" or the owner saving in their Manage link publishes the newest version again.')) return;
      act({ action: 'host_rollback' }, 'Previous version is live again (Ask me first is now on)', e.currentTarget, 'Restoring…');
    } }));
    if (h.project) pubActs.appendChild(el('button', { class: 'admin-btn', type: 'button', text: h.noCredit ? 'Show "Website by SIRRADDO"' : 'Hide "Website by SIRRADDO"', onclick: function (e) {
      if (!h.noCredit && !window.confirm('Remove "Website by SIRRADDO · Get a website like this" from the footer of this site (white label, e.g. sold through an agency)? The live site is updated.')) return;
      act({ action: 'site_credit', on: Boolean(h.noCredit) }, h.noCredit ? 'Credit shown again' : 'Credit hidden', e.currentTarget, 'Updating…');
    } }));
    if (h.publishedAt && !h.pausedAt) pubActs.appendChild(el('button', { class: 'admin-btn', type: 'button', text: 'Pause site', onclick: function (e) {
      if (!window.confirm('Pause ' + (h.domain || 'this site') + '? Visitors will see "temporarily unavailable" and email forwarding stops until you restore it.')) return;
      act({ action: 'host_pause' }, 'Site paused', e.currentTarget, 'Pausing…');
    } }));
    // Domain still connecting, or email waiting for confirmation: check again now instead of waiting for the morning.
    if (h.zoneStatus === 'active' && ((h.project && !h.attached) || (h.email && h.email.status === 'verifying') || (h.attached && !h.pausedAt && (!h.google || h.google.step !== 'done')))) pubActs.appendChild(el('button', { class: 'admin-btn', type: 'button', text: 'Check now', onclick: function (e) {
      act({ action: 'host_check' }, function (j) { var hh = (j.row && j.row.hosting) || {}; return (hh.attached ? 'Connected to ' + hh.domain + '. ' : 'Still connecting (the padlock can take up to an hour). ') + (hh.email && hh.email.status === 'active' ? 'Email forwarding is working.' : hh.email && hh.email.status === 'verifying' ? 'Email: still waiting for the confirmation.' : ''); }, e.currentTarget, 'Checking…');
    } }));
    if (h.pausedAt) pubActs.appendChild(el('button', { class: 'btn btn--navy admin-golive-btn', type: 'button', text: 'Restore site', onclick: function (e) { act({ action: 'host_restore' }, 'Site restored', e.currentTarget, 'Restoring…'); } }));
    box.appendChild(pubActs);
    var why = h.pauseReason === 'balance' ? 'Paused because the balance wasn\'t paid within 7 days. It comes back by itself when the balance is paid.'
      : h.pauseReason === 'manual' ? 'Paused by you. Tap Restore to switch it back on.'
      : 'Paused because the renewal is overdue. It restores by itself when the renewal is paid (online or "Renewal paid").';
    box.appendChild(el('p', { class: 'admin-hint', text: h.pausedAt ? why
      : h.publishedAt ? 'After editing the text or design, tap "Update live site". Sites pause automatically 15 days after an unpaid renewal and come back when paid.'
      : 'Publishing uploads the approved design to Cloudflare, connects their domain (once active and the balance is paid), marks the project Live and sets the renewal date.' + (owing ? ' Balance still owed: ' + naira(bal) + ', so it can only go on the free .pages.dev address for now.' : '') }));
    // 3. Email forwarding
    if (h.domain && h.zoneStatus === 'active') {
      var em = h.email;
      if (em && em.status) {
        var lbl = em.status === 'active' ? badge('Working', 'is-won') : em.status === 'paused' ? badge('Paused', 'is-due') : badge('Waiting for them to confirm', 'is-new');
        // Grouped by inbox: "info@x, sales@x → owner@gmail.com · receipts@x → acc@gmail.com"
        var routes = em.routes || {}, groups = {};
        em.locals.forEach(function (l) { var to = routes[l] || em.to; (groups[to] = groups[to] || []).push(l + '@' + h.domain); });
        var inboxes = Object.keys(groups);
        box.appendChild(el('p', { class: 'admin-meta' }, [el('b', { text: 'Email: ' }), inboxes.map(function (to) { return groups[to].join(', ') + ' → ' + to; }).join(' · ') + ' ', lbl]));
        if (em.status === 'verifying') box.appendChild(el('p', { class: 'admin-hint', text: 'Cloudflare emailed ' + inboxes.join(' and ') + ' a link to confirm (sender: Cloudflare, subject like "Verify your email address"; check Spam and Promotions). Inboxes confirmed before need nothing. Once every inbox is confirmed, forwarding starts by itself (or tap Check now). No email after 10 minutes? Tap "Save and check" below to send a new one.' }));
      }
      // Starter includes 1 address, Business and Online Store up to 5. Prefilled with what they asked for on the project form.
      var allow = emailAllowance(r.interest);
      var asked = wantedEmails(r);
      var start = em ? em.locals.concat(asked.filter(function (x) { return em.locals.indexOf(x) < 0; })) : (asked.length ? asked : ['info']);
      var more = em && em.status !== 'verifying';
      var emailForm = function (into) {
        var lin = el('input', { value: start.slice(0, Math.max(allow, em ? em.locals.length : 1) || 1).join(', '), placeholder: 'info, sales' });
        var tin = el('input', { type: 'email', value: em ? em.to : (r.email || ''), placeholder: 'theirname@gmail.com' });
        into.appendChild(el('div', { class: 'admin-grid' }, [field('3. Business email addresses', lin, 'Before the @, e.g. info, sales' + (allow ? ' · package includes ' + allow : '') + (asked.length ? ' · they asked for ' + asked.join(', ') : '')), field('Forward to (their inbox)', tin)]));
        var rts = em && em.routes ? Object.keys(em.routes).map(function (l) { return l + ' ' + em.routes[l]; }).join('\n') : '';
        var rin = el('textarea', { rows: 2, placeholder: 'receipts accountant@gmail.com\norders manager@gmail.com' }); rin.value = rts;
        into.appendChild(field('Different inbox for some addresses (optional)', rin, 'One per line: the address name, then the inbox. Everything else goes to the inbox above. Each new inbox gets one confirmation email from Cloudflare.'));
        if (more) into.appendChild(el('p', { class: 'admin-hint', text: 'Keep the addresses already working in the list and add the new ones. Same inbox: no new confirmation needed.' }));
        return { lin: lin, tin: tin, rin: rin };
      };
      if (more) {
        var fold = el('details', { class: 'admin-fold' }, [el('summary', { text: 'Add or change email addresses (' + em.locals.length + (allow ? ' of ' + allow : '') + ' set up)' })]);
        box.appendChild(fold);
      }
      if (!em || em.status === 'verifying' || more) {
        var holder = more ? fold : box;
        var ef = emailForm(holder);
        var lin = ef.lin, tin = ef.tin, rin = ef.rin;
        var eacts = el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn', type: 'button', text: more ? 'Save addresses' : em ? 'Save and check' : 'Set up email forwarding', onclick: function (e) {
          act({ action: 'host_email', locals: lin.value, to: tin.value, routes: rin.value }, function (j) { var s = j.row && j.row.hosting && j.row.hosting.email; return s && s.status === 'active' ? 'Email forwarding is working' : 'Cloudflare sent a confirmation email to ' + (s ? [s.to].concat(Object.keys(s.routes || {}).map(function (k) { return s.routes[k]; })).filter(function (x, i, a) { return a.indexOf(x) === i; }).join(' and ') : 'their inbox') + ' (from Cloudflare; check Spam and Promotions)'; }, e.currentTarget, 'Setting up…');
        } })]);
        holder.appendChild(eacts);
      }
    }
    return box;
  }

  // "Manage my store" (Online Store) / "Manage my website" (others): a private link where the owner changes urgent things
  // themselves (prices and sold out for stores; hours, numbers, slogan, notice and which reviews show for everyone).
  function manageBlock(r, box) {
    var sh = r.shop || {};
    var store = r.interest === 'Online Store';
    var title = store ? 'Manage my store' : 'Manage my website';
      var out = el('p', { class: 'admin-hint', text: sh.manage && sh.manage.token ? 'They have a link (made ' + new Date(sh.manage.created).toLocaleDateString('en-NG') + '). It\'s also in the handover pack.' : sh.manage && sh.manage.revoked ? 'Link switched off on ' + new Date(sh.manage.revoked).toLocaleDateString('en-NG') + '.' : '' });
      var mlog = sh.manage && sh.manage.log && sh.manage.log.length ? el('details', { class: 'admin-more' }, [el('summary', { text: 'Link history (' + sh.manage.log.length + ')' }), el('ul', null, sh.manage.log.slice().reverse().map(function (x) { return el('li', { text: new Date(x.at).toLocaleString('en-NG') + ' · ' + x.what + (x.by ? ' · ' + x.by : '') + (x.why ? ' (' + x.why + ')' : '') }); }))]) : null;
      var get = function (renew, then) { api('POST', { action: 'manage_link', id: r.id, renew: renew }).then(function (j) { if (j.row) replaceRequest(j.row); then(j.url); }).catch(fail); };
      var msg = function (url) { return 'Hello ' + String(r.name).split(' ')[0] + ', here is your private link to manage your ' + (store ? 'store: change prices, mark items sold out, ' : 'website: ') + 'update your opening hours and numbers, change your slogan, add a short notice, and choose which customer reviews show. Your website updates within a minute:\n' + url + '\nPlease keep it private. For new products, photos or text, use your "Request a change" link.'; };
      var acts = el('div', { class: 'admin-actions' });
      if (waNumber(r.contact)) acts.appendChild(el('button', { class: 'admin-btn admin-btn--wa', type: 'button', text: 'Send "' + title + '" link', onclick: function () { var win = window.open('', '_blank'); get(false, function (url) { var u = 'https://wa.me/' + waNumber(r.contact) + '?text=' + encodeURIComponent(msg(url)); if (win) win.location = u; else window.location = u; }); } }));
      acts.appendChild(el('button', { class: 'admin-btn', type: 'button', text: 'Copy link', onclick: function () { get(false, function (url) { if (navigator.clipboard) navigator.clipboard.writeText(msg(url)).then(function () { flash('Message with the link copied'); }); }); } }));
      if (sh.manage && sh.manage.token) acts.appendChild(el('button', { class: 'admin-btn', type: 'button', text: 'Switch link off', onclick: function () { if (window.confirm('Switch their Manage link off now? It stops working until you make a new one.')) api('POST', { action: 'manage_link', id: r.id, revoke: true }).then(function (j) { if (j.row) replaceRequest(j.row); flash('Link switched off'); render(); }).catch(fail); } }));
      if (sh.manage) acts.appendChild(el('button', { class: 'admin-btn', type: 'button', text: 'New link (old stops)', onclick: function () { if (window.confirm('Make a new link? The old one stops working.')) get(true, function () { flash('New link made: send it to them'); render(); }); } }));
      box.appendChild(el('p', { class: 'admin-meta' }, [el('b', { text: title + ': ' }), 'a private link where they change ' + (store ? 'prices, sold out, ' : '') + 'opening hours, phone/WhatsApp, slogan, a short notice and which customer reviews show, themselves. Their live site updates within a minute and you get an email of what changed.']));
      box.appendChild(acts);
      box.appendChild(out);
      if (mlog) box.appendChild(mlog);
      // Their website's customer reviews: show, hide or delete (e.g. someone asked us to remove theirs).
      var rvBox = el('div', { class: 'admin-orders' });
      var drawRv = function (j) {
        rvBox.innerHTML = '';
        if (j.republished && j.republished !== true) rvBox.appendChild(el('p', { class: 'admin-error', text: 'Saved, but the live site didn\'t update: ' + j.republished }));
        if (!j.reviews.length) { rvBox.appendChild(el('p', { class: 'admin-hint', text: 'No reviews yet.' })); return; }
        j.reviews.forEach(function (x) {
          var st = { pending: ['New', 'is-new'], shown: ['On website', 'is-won'], hidden: ['Hidden', ''] }[x.status] || ['', ''];
          var setRv = function (status, btn) {
            if (status === 'delete' && !window.confirm('Delete this review for good?')) return;
            btn.disabled = true;
            api('POST', { action: 'site_review_set', id: r.id, reviewId: x.id, status: status }).then(function (j2) { flash(status === 'delete' ? 'Review deleted' : status === 'shown' ? 'Shown on their website' : 'Hidden'); drawRv(j2); }).catch(function (e) { btn.disabled = false; fail(e); });
          };
          rvBox.appendChild(el('div', { class: 'admin-golive' }, [
            el('p', null, [el('b', { text: new Array(x.stars + 1).join('\u2605') + new Array(6 - x.stars).join('\u2606') + '  ' + x.name }), ' ', badge(st[0], st[1])]),
            x.body ? el('p', { text: x.body }) : null,
            el('div', { class: 'admin-actions' }, [
              x.status !== 'shown' ? el('button', { class: 'admin-btn', type: 'button', text: 'Show on website', onclick: function (e) { setRv('shown', e.currentTarget); } }) : null,
              x.status !== 'hidden' ? el('button', { class: 'admin-btn', type: 'button', text: 'Hide', onclick: function (e) { setRv('hidden', e.currentTarget); } }) : null,
              el('button', { class: 'admin-btn', type: 'button', text: 'Delete', onclick: function (e) { setRv('delete', e.currentTarget); } })
            ])
          ]));
        });
      };
      box.appendChild(el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn', type: 'button', text: 'Customer reviews on their website', onclick: function (e) {
        var b = e.currentTarget; b.disabled = true;
        api('POST', { action: 'site_reviews', id: r.id }).then(function (j) { b.disabled = false; drawRv(j); }).catch(function (er) { b.disabled = false; fail(er); });
      } })]));
      box.appendChild(rvBox);
  }

  // Online Store: "Order on WhatsApp" always works; "Pay online" turns on once their own Paystack secret key is added.
  function storeBlock(r) {
    var sh = r.shop || {};
    var box = el('div', { class: 'admin-golive admin-store' }, [el('span', { class: 'admin-label', text: 'Online store payments' })]);
    box.appendChild(el('p', { class: 'admin-meta' }, sh.online
      ? [badge('Pay online is ON', 'is-won'), ' Their Paystack key …' + (sh.keyEnd || '') + (sh.keyMode === 'test' ? ' (TEST key: no real money)' : '')]
      : [badge('WhatsApp orders only', 'is-new'), ' Add their Paystack secret key to switch on "Pay online".']));
    function save(body, okMsg, btn, busy) {
      var was = btn.textContent; btn.disabled = true; btn.textContent = busy;
      return api('POST', Object.assign({ action: 'shop_settings', id: r.id }, body)).then(function (j) {
        if (j.row) replaceRequest(j.row); flash(okMsg); render();
      }).catch(function (e) { btn.disabled = false; btn.textContent = was; fail(e); });
    }
    var key = el('input', { type: 'password', placeholder: sh.online ? 'Paste a new key to replace it' : 'sk_live_…', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false' });
    var fee = el('input', { type: 'number', min: '0', step: '100', value: sh.deliveryFee == null ? '' : sh.deliveryFee, placeholder: 'e.g. 2000 (leave empty to agree it later)' });
    var notify = el('input', { type: 'email', value: sh.notify || '', placeholder: r.email || 'owner@gmail.com' });
    manageBlock(r, box);
    // Best way: send them a private "Connect Paystack" link. They paste their own key, with step-by-step help
    // (Live vs Test keys), so you never see or handle it. Pay online switches on by itself and you get an email.
    if (!sh.online || sh.keyMode === 'test') {
      var linkOut = el('p', { class: 'admin-hint', text: sh.connect && sh.connect.exp > Date.now() ? 'A Connect link was made; it works until ' + new Date(sh.connect.exp).toLocaleDateString('en-NG') + '.' : '' });
      var getLink = function (then) {
        return api('POST', { action: 'paystack_link', id: r.id }).then(function (j) { if (j.row) replaceRequest(j.row); linkOut.textContent = 'Link works until ' + new Date(j.expires).toLocaleDateString('en-NG') + ': ' + j.url; then(j.url); }).catch(fail);
      };
      var msg = function (url) { return 'Hello ' + String(r.name).split(' ')[0] + ', to switch on online payments for your store, open this private link and paste your Paystack Live Secret Key. It shows you exactly where to find it in Paystack:\n' + url + '\nPlease don\'t send the key to anyone by message. The link works once, for 14 days.'; };
      var cacts = el('div', { class: 'admin-actions' });
      if (waNumber(r.contact)) cacts.appendChild(el('button', { class: 'admin-btn admin-btn--wa', type: 'button', text: 'Send "Connect Paystack" link', onclick: function () {
        var win = window.open('', '_blank');
        getLink(function (url) { var u = 'https://wa.me/' + waNumber(r.contact) + '?text=' + encodeURIComponent(msg(url)); if (win) win.location = u; else window.location = u; });
      } }));
      cacts.appendChild(el('button', { class: 'admin-btn', type: 'button', text: 'Copy link', onclick: function () {
        getLink(function (url) { if (navigator.clipboard) navigator.clipboard.writeText(msg(url)).then(function () { flash('Message with the link copied'); }); });
      } }));
      box.appendChild(el('p', { class: 'admin-meta' }, [el('b', { text: 'Easiest: ' }), 'send them a private link to connect their own Paystack (with instructions to find the Live key). Pay online turns on by itself, you get an email, and they are told to test it themselves with a small amount. Check with them that it worked.']));
      box.appendChild(cacts);
      box.appendChild(linkOut);
    }
    box.appendChild(field('Or paste their Paystack secret key yourself', key, 'From THEIR Paystack (Live mode): Settings → API Keys & Webhooks → Live Secret Key (starts sk_live_; sk_test_ = practice only, no real money; pk_ = public key, not this one). Get it privately, paste it here and delete the message. It\'s checked with Paystack, stored encrypted and never shown again. Money goes straight to their account.'));
    box.appendChild(el('div', { class: 'admin-grid' }, [field('Delivery fee (₦, flat)', fee), field('Email new orders to', notify, 'Empty = the order-alert email from their form, else their email')]));
    box.appendChild(el('p', { class: 'admin-meta' }, [el('b', { text: 'Receipts: ' }), 'buyers save their receipt on the thank-you page as a picture or PDF. Nothing is emailed to buyers (our email is only for our own customers).']))
    var acts = el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn', type: 'button', text: 'Save store settings', onclick: function (e) {
      var body = { deliveryFee: fee.value.trim(), notify: notify.value.trim() };
      if (key.value.trim()) body.secretKey = key.value.trim();
      save(body, key.value.trim() ? 'Key accepted. "Pay online" is now on their website.' : 'Store settings saved', e.currentTarget, 'Checking…');
    } })]);
    if (sh.online) acts.appendChild(el('button', { class: 'admin-btn', type: 'button', text: 'Turn off Pay online', onclick: function (e) {
      if (!window.confirm('Remove their Paystack key? Their website goes back to WhatsApp orders only.')) return;
      save({ remove: true }, 'Pay online turned off', e.currentTarget, 'Removing…');
    } }));
    var list = el('div', { class: 'admin-orders' });
    acts.appendChild(el('button', { class: 'admin-btn', type: 'button', text: 'Show recent orders', onclick: function (e) {
      var b = e.currentTarget; b.disabled = true;
      api('POST', { action: 'shop_orders', id: r.id }).then(function (j) {
        b.disabled = false; list.innerHTML = '';
        if (!j.orders.length) { list.appendChild(el('p', { class: 'admin-hint', text: 'No online orders yet. (WhatsApp orders go straight to their WhatsApp.)' })); return; }
        j.orders.forEach(function (o) {
          var items = o.items.map(function (l) { return l.name + ' ×' + l.qty; }).join(', ');
          if (o.status === 'pending' || o.status === 'abandoned' || o.status === 'failed') list.appendChild(el('button', { class: 'admin-btn', type: 'button', text: 'Check payment: ' + naira(o.total) + ' · ' + (o.buyer.name || ''), onclick: function (e2) {
            var bb = e2.currentTarget; bb.disabled = true;
            api('POST', { action: 'shop_check', id: r.id, ref: o.ref }).then(function (k) { flash(k.order.status === 'paid' ? 'Paid: order confirmed, the owner was emailed and the receipt is ready' : 'Not paid (' + k.order.status + ') according to the payment company'); bb.textContent = k.order.status === 'paid' ? 'Paid \u2713' : 'Not paid'; })
              .catch(function (er) { bb.disabled = false; fail(er); });
          } }));
          list.appendChild(el('p', { class: 'admin-meta' }, [badge(o.status === 'paid' ? 'Paid' : o.status, o.status === 'paid' ? 'is-won' : ''), ' ' + naira(o.total) + ' · ' + (o.buyer.name || '') + ' · ' + items + ' · ' + when(o.paid_at || o.created_at)]));
        });
      }).catch(function (e2) { b.disabled = false; fail(e2); });
    } }));
    box.appendChild(acts);
    box.appendChild(list);
    // Playbook → "A buyer asks a store to delete their data" (after the store owner agrees).
    var erasePhone = el('input', { placeholder: 'Buyer\u2019s phone number', inputmode: 'tel' });
    box.appendChild(el('details', { class: 'admin-sub' }, [el('summary', { text: 'Delete a buyer\u2019s data' }),
      el('p', { class: 'admin-hint', text: 'Only after the store owner agrees. Deletes the buyer\u2019s account (Standard Store) and removes their name, phone, email and address from every order (amounts stay). The owner can also do it in My store.' }),
      erasePhone, el('button', { class: 'admin-btn admin-btn--danger', type: 'button', text: 'Delete their data', onclick: function () {
        if (!erasePhone.value.trim() || !window.confirm('Remove the data of ' + erasePhone.value + ' from this store? It can\u2019t be undone.')) return;
        api('POST', { action: 'shop_erase', id: r.id, phone: erasePhone.value }).then(function (k) { flash((k.account ? 'Account deleted; ' : 'No account; ') + 'details removed from ' + k.orders + ' order(s)'); erasePhone.value = ''; }).catch(fail);
      } })]));
    box.appendChild(el('p', { class: 'admin-hint', text: 'Every product with a plain price (e.g. 4500) gets "Add to cart". Buyers then choose "Pay online" (only when a key is set) or "Order on WhatsApp". Products priced like "from 5k" stay WhatsApp-only. Paid orders are emailed to the store owner; buyers save or share their receipt on the thank-you page (we never email buyers). No need to republish after changing these settings.' }));
    box.appendChild(storeOwnerBlock(r));
    box.appendChild(storeStaffBlock(r));
    if (isOwner()) box.appendChild(dpaBlock(r));
    if (isOwner()) box.appendChild(storeRefundBlock(r));
    box.appendChild(storeOptionsBlock(r));
    return box;
  }

  // The store owner's own login for My store (sirraddo.com.ng/mystore): username + temporary password sent on
  // WhatsApp; they must choose their own the first time and after every reset. The Manage link stays as a backup.
  function storeOwnerBlock(r) {
    if (!isOwner()) return document.createTextNode(''); // the store section is yours only
    var box = el('div', { class: 'admin-sub' }, [el('h4', { text: 'Store owner login (My store)' })]);
    var out = el('div');
    box.appendChild(el('p', { class: 'admin-hint', text: 'Their own admin at sirraddo.com.ng/mystore: orders (confirm transfers, mark delivered), products and stock, payment switches, customers (Standard Store) and shop details. Nothing about other stores.' }));
    box.appendChild(out);
    function sendBox(j) {
      var num = waNumber(r.contact);
      var msg = 'Hello ' + String(r.name).split(' ')[0] + ', here is the login for your store’s own admin.\nPage: ' + location.origin + '/mystore\nUsername: ' + j.login.username + '\nTemporary password: ' + j.password + '\nIt works for ' + (j.temp_days || 3) + ' days. When you log in you’ll choose your own password. Keep it private.\nThere you can see and confirm orders, change prices and stock, and switch ways to pay on or off.';
      return el('div', { class: 'admin-callout' }, [el('p', null, ['Username: ', el('b', { text: j.login.username })]), el('p', { class: 'admin-label', text: 'Temporary password (shown once)' }), el('p', { class: 'staff-pass', text: j.password }),
        el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn', type: 'button', text: 'Copy password', onclick: function (e) { copyText(j.password, 'Password', e.currentTarget); } }),
          num ? el('a', { class: 'admin-btn admin-btn--wa', href: 'https://wa.me/' + num + '?text=' + encodeURIComponent(msg), target: '_blank', rel: 'noopener', text: 'Send login on WhatsApp' }) : null])]);
    }
    function draw(j, shown) {
      out.textContent = '';
      var L = j.login;
      if (!L) {
        var u = el('input', { value: j.suggest || '', autocapitalize: 'none', spellcheck: 'false' });
        out.appendChild(field('Username for them', u, 'What they type to log in. Must be different for every store.'));
        out.appendChild(el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'Create their login', onclick: function (e) {
          var b = e.currentTarget; b.disabled = true;
          api('POST', { action: 'store_login', id: r.id, do: 'create', username: u.value }).then(function (k) { draw(k, sendBox(k)); flash('Login created: send it on WhatsApp'); }).catch(function (er) { b.disabled = false; fail(er); });
        } }));
        return;
      }
      var expired = L.must_change && L.temp_expires && Date.parse(L.temp_expires) < Date.now();
      out.appendChild(el('p', { class: 'admin-meta' }, [badge(!L.active ? 'Switched off' : L.must_change ? (expired ? 'Temporary password expired' : 'Waiting to choose their password') : 'Active', !L.active || expired ? 'is-due' : L.must_change ? 'is-new' : 'is-won'),
        ' Username: ' + L.username + ' · last seen ' + (L.last_seen_at ? when(L.last_seen_at) : 'never')]));
      if (shown) out.appendChild(shown);
      out.appendChild(el('div', { class: 'admin-actions' }, [
        el('button', { class: 'admin-btn', type: 'button', text: 'Reset password', onclick: function () {
          if (!window.confirm('Give them a new temporary password? They are logged out everywhere and must choose a new one.')) return;
          api('POST', { action: 'store_login', id: r.id, do: 'reset' }).then(function (k) { draw(k, sendBox(k)); }).catch(fail);
        } }),
        el('button', { class: 'admin-btn', type: 'button', text: 'Set a password myself', onclick: function () {
          var pw = window.prompt('New password for ' + L.username + ' (at least 8 characters). It works straight away; tell them privately.'); if (!pw) return;
          api('POST', { action: 'store_login', id: r.id, do: 'set', password: pw }).then(function (k) { draw(k); flash('Password changed'); }).catch(fail);
        } }),
        el('button', { class: 'admin-btn', type: 'button', text: 'Change username', onclick: function () {
          var nu = window.prompt('New username (they log in with it at /mystore):', L.username); if (!nu || nu === L.username) return;
          api('POST', { action: 'store_login', id: r.id, do: 'username', username: nu }).then(function (k) { draw(k); flash('Username changed: tell them on WhatsApp'); }).catch(fail);
        } }),
        el('button', { class: 'admin-btn', type: 'button', text: L.active ? 'Switch off' : 'Switch on', onclick: function () {
          api('POST', { action: 'store_login', id: r.id, do: 'active', active: !L.active }).then(function (k) { draw(k); flash(L.active ? 'Switched off: they are logged out' : 'Switched on'); }).catch(fail);
        } }),
        el('button', { class: 'admin-btn admin-btn--danger', type: 'button', text: 'Remove login', onclick: function () {
          if (!window.confirm('Remove their My store login? Their Manage link still works (unless it is switched off).')) return;
          api('POST', { action: 'store_login', id: r.id, do: 'delete' }).then(function (k) { k.suggest = j.suggest; draw(k); }).catch(fail);
        } })]));
    }
    api('POST', { action: 'store_login', id: r.id, do: 'get' }).then(function (j) { draw(j); }).catch(fail);
    return box;
  }

  // Staff & sales records (staff logins, positions, sales per person) and the Branches add-on: only you switch them,
  // and only you set how many branches a store may have. Turning Branches off keeps everything.
  // The store's own "Refunds and returns" page (filled from the template in Settings → Policies & notices).
  function storeRefundBlock(r) {
    var S = (r.desk || {}).store_refund || {};
    var on = el('input', { type: 'checkbox' }); on.checked = !!S.on;
    var rd = el('input', { value: S.return_days || 7, inputmode: 'numeric' }), fd = el('input', { value: S.refund_days || 7, inputmode: 'numeric' }), nr = el('input', { value: S.no_return_items || 'Food, cosmetics and underwear once opened, for hygiene reasons' });
    var pv = el('textarea', { rows: '8', readonly: 'readonly', class: 'pol-text' }); pv.value = S.text || '';
    return el('div', { class: 'admin-sub' }, [el('h4', { text: '↩️ Refunds and returns page' }),
      el('p', { class: 'admin-hint', text: 'Adds a "Refunds and returns" page to their store (link in the footer), from the template in Settings → Policies & notices, filled with their name, phone and email. Agree the details with the store owner; it is their policy. Then Update live site.' }),
      el('label', { class: 'admin-check' }, [on, ' Show the page on their store']),
      el('div', { class: 'admin-grid' }, [field('Days to report a problem / return', rd), field('Working days to pay a refund', fd), field('Items that can\u2019t be returned', nr)]),
      S.text ? pv : null,
      el('button', { class: 'admin-btn', type: 'button', text: 'Save', onclick: function () { api('POST', { action: 'store_refund_save', id: r.id, on: on.checked, return_days: rd.value, refund_days: fd.value, no_return_items: nr.value }).then(function (j) { pv.value = j.text; flash(j.on ? 'Saved: tap Update live site to publish it' : 'Saved (page off)'); return load(); }).catch(fail); } })]);
  }
  // 🛡 The data processing agreement the store owner accepts (their buyers' data, our role as processor).
  function dpaBlock(r) {
    var dpa = (r.desk || {}).dpa || {};
    var box = el('div', { class: 'admin-sub' }, [el('h4', { text: '🛡 Data processing agreement' }),
      el('p', { class: 'admin-meta', text: dpa.accepted_at ? '✅ Accepted by ' + dpa.accepted_by + ' on ' + when(dpa.accepted_at) + ' (version ' + dpa.version + ')' : (dpa.sent_at ? 'Sent ' + when(dpa.sent_at) + ', not accepted yet.' : 'Not sent yet. Send it when you switch on their store or staff module.') })]);
    box.appendChild(el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn', type: 'button', text: dpa.accepted_at ? 'Open accepted copy' : 'Send agreement on WhatsApp', onclick: function () {
      api('POST', { action: 'dp_dpa_link', id: r.id }).then(function (j) {
        if (j.status === 'accepted') { window.open(j.link, '_blank', 'noopener'); return; }
        var n = waNumber(r.contact);
        window.open('https://wa.me/' + (n || '') + '?text=' + encodeURIComponent('Hello ' + String(r.name).split(' ')[0] + ', before we switch on your store\u2019s customer and staff features, please read and accept our data processing agreement (who is responsible for your buyers\u2019 data). It takes 2 minutes:\n' + j.link), '_blank', 'noopener');
      }).catch(fail);
    } })]));
    return box;
  }
  function storeStaffBlock(r) {
    if (!isOwner()) return document.createTextNode('');
    var box = el('div', { class: 'admin-sub' }, [el('h4', { text: 'Staff & sales records · Branches' })]), out = el('div');
    box.appendChild(el('p', { class: 'admin-hint', text: 'Staff & sales records: the owner adds staff in My store (each gets a temporary password), sets positions and permissions, and sees sales per person. Branches is a paid add-on: while it is off, the owner sees nothing about branches.' }));
    box.appendChild(out);
    function draw(j) {
      out.textContent = '';
      var B = j.branches || {};
      out.appendChild(el('p', { class: 'admin-meta' }, [badge(j.module ? 'Staff module on' : 'Staff module off', j.module ? 'is-won' : ''), ' ', badge(B.on ? 'Branches on · limit ' + B.limit : 'Branches off', B.on ? 'is-won' : ''),
        ' ' + j.staff + ' staff' + (B.on_at ? ' · branches on since ' + when(B.on_at) : '') + (B.active ? ' · ' + B.active + ' branch(es) open' : '')]));
      var lim = el('select', { 'aria-label': 'Branch limit' }, [2, 3, 5, 10, 20].map(function (n) { var o = el('option', { value: String(n), text: 'Up to ' + n + ' branches' }); if (n === (B.limit || 3)) o.selected = true; return o; }));
      out.appendChild(el('div', { class: 'admin-actions' }, [
        el('button', { class: 'admin-btn' + (j.module ? '' : ' admin-btn--primary'), type: 'button', text: j.module ? 'Switch staff module off' : 'Switch staff module on', onclick: function () {
          if (j.module && !window.confirm('Switch Staff & sales records off? Staff can\u2019t log in until it is on again. Nothing is deleted.')) return;
          if (!j.module && !((r.desk || {}).dpa || {}).accepted_at && !window.confirm('They haven\u2019t accepted the data processing agreement yet (send it below). Switch on anyway?')) return;
          api('POST', { action: 'store_staff_admin', id: r.id, do: 'module', on: !j.module }).then(function (k) { draw(k); flash(k.module ? 'Staff module on: the owner sees Staff in My store' : 'Staff module off'); }).catch(fail);
        } }),
        lim,
        el('button', { class: 'admin-btn', type: 'button', text: B.on ? 'Save limit' : 'Switch Branches on', onclick: function () {
          api('POST', { action: 'store_staff_admin', id: r.id, do: 'branches', on: true, limit: Number(lim.value) }).then(function (k) { draw(k); flash('Branches on: up to ' + k.branches.limit); }).catch(fail);
        } }),
        B.on ? el('button', { class: 'admin-btn', type: 'button', text: 'Switch Branches off', onclick: function () {
          if (!window.confirm('Switch Branches off? Their branches and records are kept; the store works as one shop until you switch it on again.')) return;
          api('POST', { action: 'store_staff_admin', id: r.id, do: 'branches', on: false }).then(function (k) { draw(k); flash('Branches off (nothing deleted)'); }).catch(fail);
        } }) : null]));
      out.appendChild(el('p', { class: 'admin-hint', text: '💬 Change with chat (above) also sets it up: "add staff Ade, Chioma, Musa", "create staff Ade as cashier", "create a position called Supervisor that can give discounts up to 10%", "change Chioma to store manager", "show each person\u2019s sales this week".' }));
    }
    api('POST', { action: 'store_staff_admin', id: r.id, do: 'get' }).then(draw).catch(fail);
    return box;
  }

  // Ways to pay (each a switch, also in the owner's My store), the Standard Store features and the Manage link.
  function storeOptionsBlock(r) {
    var sh = r.shop || {}, t = sh.transfer || {}, d = sh.delivery || {};
    var box = el('div', { class: 'admin-sub' }, [el('h4', { text: 'Ways to pay and Standard Store features' })]);
    function tg(label, on, hint) { var c = el('input', { type: 'checkbox' }); c.checked = Boolean(on); return { c: c, row: el('label', { class: 'admin-check' }, [c, el('span', null, [el('b', { text: label }), hint ? ' ' + hint : ''])]) }; }
    var ps = tg('Paystack', sh.online && !sh.paystackOff, sh.online ? '(key …' + (sh.keyEnd || '') + ')' : '(not connected: send the Connect link above)');
    if (!sh.online) ps.c.disabled = true;
    var fw = tg('Flutterwave', sh.flwOnline && !sh.flwOff, sh.flwOnline ? '(key …' + (sh.flwKeyEnd || '') + ')' : '(not connected: the owner adds their key in My store → Payments)');
    if (!sh.flwOnline) fw.c.disabled = true;
    var tr = tg('Bank transfer to their account', t.on, '(the owner confirms each payment in My store)');
    var bank = el('input', { value: t.bank || '', placeholder: 'Bank' }), aname = el('input', { value: t.name || '', placeholder: 'Account name' }), anum = el('input', { value: t.number || '', placeholder: '10-digit account number', inputmode: 'numeric', maxlength: 10 });
    var dl = tg('Pay on delivery', d.on);
    var ac = tg('Customer accounts (Standard Store)', sh.accounts, '(buyers sign in, save addresses, see their orders; the owner can still switch it off on their site)');
    var gg = tg('Google sign-in for buyers', sh.google, '(optional extra: phone number + password stays the main sign-in; the store owner can switch Google off in My store)' + (sh.googleOff ? ' · the owner has switched it off' : ''));
    var mg = tg('Manage link works (backup)', !sh.manageOff, '(switch off once they use My store, if you like)');
    [ps.row, fw.row, tr.row, el('div', { class: 'admin-grid' }, [field('Bank', bank), field('Account name', aname), field('Account number', anum)]), dl.row, ac.row, gg.row, mg.row].forEach(function (x) { box.appendChild(x); });
    if (sh.flwOnline) box.appendChild(el('button', { class: 'admin-btn', type: 'button', text: 'Disconnect Flutterwave', onclick: function () {
      if (!window.confirm('Remove their Flutterwave key? They can add it again in My store \u2192 Payments.')) return;
      api('POST', { action: 'shop_settings', id: r.id, flwRemove: true }).then(function (j) { if (j.row) replaceRequest(j.row); flash('Flutterwave disconnected'); render(); }).catch(fail);
    } }));
    box.appendChild(el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'Save switches', onclick: function (e) {
      var b = e.currentTarget; b.disabled = true;
      var body = { action: 'shop_settings', id: r.id, transfer: { on: tr.c.checked, bank: bank.value, name: aname.value, number: anum.value }, delivery: { on: dl.c.checked }, accounts: ac.c.checked, google: gg.c.checked, manageOn: mg.c.checked };
      if (sh.online) body.paystackOn = ps.c.checked;
      if (sh.flwOnline) body.flwOn = fw.c.checked;
      api('POST', body).then(function (j) { if (j.row) replaceRequest(j.row); flash('Saved: their website shows it straight away'); render(); }).catch(function (er) { b.disabled = false; fail(er); });
    } }));
    return box;
  }

  // A tap-to-open section of a client card. The block's own heading moves into the bar, beside its status.
  var FOLD_PERM = { chat: 'changes', golive: 'build', handover: 'build', store: 'owner', services: 'money', referral: 'marketing', after: 'changes', manage: 'changes', brief: 'customers' };
  function fold(r, key, title, block, status, attention) {
    if (FOLD_PERM[key] && !canDo(FOLD_PERM[key])) return document.createTextNode('');
    state.folds = state.folds || {};
    var id = r.id + ':' + key;
    var d = el('details', { class: 'admin-fold', 'data-fold': id });
    d.open = state.folds[id] !== undefined ? state.folds[id] : Boolean(attention);
    d.addEventListener('toggle', function () { state.folds[id] = d.open; });
    var label = block.querySelector(':scope > .admin-label');
    if (label) label.remove();
    d.appendChild(el('summary', null, [el('span', { class: 'admin-fold-title', text: title }), status ? badge(status[0], status[1]) : null]));
    d.appendChild(block);
    return d;
  }

  // 💬 Change with chat (websites): say what to change, or paste the customer's message. The AI makes exact edits and
  // shows them on a preview; nothing goes live until Publish. Every published change is a version you can go back to.
  function siteChatBlock(r) {
    state.siteChat = state.siteChat || {};
    var S = state.siteChat[r.id] = state.siteChat[r.id] || { log: [], files: [], versions: null };
    var box = el('div', { class: 'admin-golive site-chat' });
    box.appendChild(el('p', { class: 'admin-hint', text: 'Describe a change in plain words ("make the phone number bigger on the home page", "add a Christmas notice", "change the price of meat pie to ₦1,500", "use green and gold", "fancier heading font and rounder buttons") or paste what the customer sent. You see a preview first; the live site changes only when you tap Publish. New layouts or fonts are done with a new design option instead.' }));
    var log = el('div', { class: 'site-chat-log' });
    box.appendChild(log);
    function entry(e) {
      var d = el('div', { class: 'site-chat-item' }, [el('p', { class: 'asst-msg asst-msg--user', text: (e.feedback ? '📨 Customer: ' : '') + e.message })]);
      if (e.error) { d.appendChild(el('p', { class: 'admin-error', text: e.error })); return d; }
      if (e.busy) { d.appendChild(el('p', { class: 'admin-hint', text: '✨ Working out the changes and making a preview… (up to a minute)' })); return d; }
      if (e.staff) { // Staff & sales records: done at once through the module's checked steps
        var st = e.staff;
        if (st.understood) d.appendChild(el('p', { class: 'admin-meta', text: '👥 ' + st.understood }));
        if ((st.results || []).length) d.appendChild(el('ul', { class: 'admin-ai-list' }, st.results.map(function (x) { return el('li', { class: x.ok ? '' : 'is-skip', text: (x.ok ? '✓ ' : '') + x.text }); })));
        (st.not_done || []).forEach(function (t) { d.appendChild(el('p', { class: 'admin-hint', text: 'Not done: ' + t })); });
        (st.logins || []).forEach(function (k) {
          d.appendChild(el('div', { class: 'admin-callout' }, [el('p', null, [el('b', { text: k.name }), ' · username ', el('b', { text: k.username })]), el('p', { class: 'admin-label', text: 'Temporary password (shown once, works ' + k.temp_days + ' days)' }), el('p', { class: 'staff-pass', text: k.password }),
            el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: 'Copy login', onclick: function (ev) { copyText('Store login: ' + location.origin + '/mystore\nUsername: ' + k.username + '\nTemporary password: ' + k.password + '\nYou will choose your own password the first time.', 'Login', ev.currentTarget); } })]));
        });
        if (st.report && st.report.byStaff) d.appendChild(el('table', { class: 'admin-table' }, [el('tr', null, [el('th', { text: 'Staff' }), el('th', { text: 'Sales' }), el('th', { text: 'Net' })])].concat(
          st.report.byStaff.map(function (x) { return el('tr', null, [el('td', { text: x.staff }), el('td', { text: String(x.sales) }), el('td', { text: nN(x.net) })]); }))));
        return d;
      }
      var p = e.plan || {};
      if (p.understood) d.appendChild(el('p', { class: 'admin-meta', text: 'AI understood: ' + p.understood }));
      if ((p.lines || []).length) d.appendChild(el('ul', { class: 'admin-ai-list' }, p.lines.map(function (t) { return el('li', { text: t }); })));
      else d.appendChild(el('p', { class: 'admin-hint', text: 'No edits found that the AI can make for this. Try saying it another way.' }));
      if ((p.not_done || []).length) d.appendChild(el('ul', { class: 'admin-ai-list' }, p.not_done.map(function (t) { return el('li', { class: 'is-skip', text: 'Not done: ' + t }); })));
      if (e.state === 'published') d.appendChild(el('p', { class: 'admin-status', text: '✓ Published. Live site: ' + (e.live || 'updated') }));
      else if (e.state === 'discarded') d.appendChild(el('p', { class: 'admin-hint', text: 'Not used.' }));
      else if (e.preview_url) {
        d.appendChild(el('iframe', { class: 'site-chat-frame', src: e.preview_url, title: 'Preview of the changes', loading: 'lazy' }));
        d.appendChild(el('div', { class: 'admin-actions' }, [
          el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: '🚀 Publish (put it live)', onclick: function (ev) {
            var b = ev.currentTarget; b.disabled = true; b.textContent = 'Publishing…';
            api('POST', { action: 'site_chat_publish', id: r.id, change_id: e.change_id }).then(function (j) { e.state = 'published'; e.live = j.live; S.versions = j.versions; S.pending = false; flash('Published'); draw(); }).catch(function (er) { b.disabled = false; b.textContent = '🚀 Publish (put it live)'; fail(er); });
          } }),
          el('a', { class: 'admin-btn', href: e.preview_url, target: '_blank', rel: 'noopener', text: 'Open preview' }),
          el('button', { class: 'admin-btn', type: 'button', text: 'Discard', onclick: function () {
            api('POST', { action: 'site_chat_discard', id: r.id, change_id: e.change_id }).then(function () { e.state = 'discarded'; S.pending = false; draw(); }).catch(fail);
          } })
        ]));
      }
      return d;
    }
    var vbox = el('div', { class: 'site-chat-versions' });
    function drawVersions() {
      vbox.textContent = '';
      if (!S.versions) { vbox.appendChild(el('button', { class: 'admin-btn', type: 'button', text: '🕘 Versions (undo / go back)', onclick: function (ev) { ev.currentTarget.disabled = true; api('POST', { action: 'site_versions', id: r.id }).then(function (j) { S.versions = j.versions; S.usage = j.usage; draw(); }).catch(fail); } })); return; }
      var vs = S.versions;
      vbox.appendChild(el('h4', { text: '🕘 Versions' }));
      if (!vs.length) { vbox.appendChild(el('p', { class: 'admin-hint', text: 'No AI changes have been published yet.' })); return; }
      function restore(n, label) {
        if (!confirm('Put the website back to ' + label + '? Later changes are undone and the live site is updated.')) return;
        api('POST', { action: 'site_restore', id: r.id, version: n }).then(function (j) { S.versions = j.versions; flash('Website is back to ' + label + '. Live site: ' + j.live); draw(); }).catch(fail);
      }
      vbox.appendChild(el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn', type: 'button', text: '↶ Undo the last change', onclick: function () { restore(vs.length - 1, vs.length - 1 ? 'version ' + (vs.length - 1) : 'how it was before AI changes'); } })]));
      var ol = el('ol', { class: 'site-chat-vlist', start: '0' }, [el('li', null, [el('b', { text: 'Before AI changes' }), ' ', el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: 'Restore', onclick: function () { restore(0, 'how it was before AI changes'); } })])]);
      vs.forEach(function (v, i) {
        ol.appendChild(el('li', null, [el('b', { text: 'Version ' + v.n }), ' · ' + when(v.at) + (v.by ? ' · ' + v.by : '') + ': ' + v.said,
          i === vs.length - 1 ? el('span', { class: 'admin-meta', text: ' (current)' }) : el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: 'Restore version ' + v.n, onclick: function () { restore(v.n, 'version ' + v.n); } })]));
      });
      vbox.appendChild(ol);
    }
    var input = el('textarea', { rows: '3', maxlength: '3500', placeholder: 'e.g. Make the opening hours 8am–6pm and add "Free delivery in Ibadan" to the home page' });
    var fb = el('input', { type: 'checkbox' });
    var chips = el('div', { class: 'asst-files' });
    function drawChips() { chips.textContent = ''; S.files.forEach(function (f, i) { chips.appendChild(el('span', { class: 'asst-chip' }, [f.thumb ? el('img', { src: f.thumb, alt: '' }) : '🖼', f.name, el('button', { type: 'button', text: '✕', 'aria-label': 'Remove ' + f.name, onclick: function () { S.files.splice(i, 1); drawChips(); } })])); }); }
    var pick = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', multiple: true, hidden: true, onchange: function () {
      var list = Array.prototype.slice.call(pick.files || []); pick.value = '';
      Promise.all(list.map(readAttachment)).then(function (got) { got.forEach(function (f) { if (f.error) setError(f.error); else if (S.files.length < 3) S.files.push(f); }); drawChips(); });
    } });
    var usage = el('span', { class: 'admin-meta' });
    var send = el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: '✨ Make the change' });
    send.onclick = function () {
      var text = input.value.trim(); if (text.length < 3) { setError('Type what should change first.'); return; }
      var e = { message: text, feedback: fb.checked, busy: true }; S.log.push(e); input.value = ''; var files = S.files; S.files = []; drawChips(); draw();
      api('POST', { action: 'site_chat', id: r.id, message: text, feedback: e.feedback, files: files.map(function (f) { return { name: f.name, type: f.mime, data: f.data }; }) }).then(function (j) {
        if (j.staff) { e.busy = false; e.staff = j.staff; S.usage = j.usage; draw(); return; }
        e.busy = false; e.plan = j.plan; e.change_id = j.change_id; e.preview_url = j.preview_url ? (function (u) { try { var x = new URL(u); return location.origin + x.pathname + x.search; } catch (er) { return u; } })(j.preview_url) : null; S.usage = j.usage; S.pending = !!j.preview_url; draw();
      }).catch(function (er) { e.busy = false; e.error = er.message; draw(); });
    };
    var form = el('div', { class: 'site-chat-form' }, [input, chips, pick, el('label', { class: 'admin-check' }, [fb, ' This is the customer\'s message (turn their feedback into changes)']),
      el('div', { class: 'admin-actions' }, [send, el('button', { class: 'admin-btn', type: 'button', text: '📎 Attach picture', onclick: function () { pick.click(); } }), usage])]);
    box.appendChild(form); box.appendChild(vbox);
    function draw() {
      log.textContent = ''; S.log.forEach(function (e) { log.appendChild(entry(e)); });
      usage.textContent = S.usage ? 'Chat changes today: ' + S.usage.used + ' of ' + S.usage.limit : '';
      drawVersions();
    }
    draw();
    return box;
  }

  // After launch: the customer's change requests and their visitor numbers.
  function aftercareBlock(r) {
    var box = el('div', { class: 'admin-golive admin-aftercare' }, [el('span', { class: 'admin-label', text: 'After launch: changes & visitors' })]);
    var out = el('div', { class: 'admin-changes' });
    function drawChanges(j) {
      out.innerHTML = '';
      out.appendChild(el('p', { class: 'admin-hint', text: j.free_until ? 'Free changes until ' + j.free_until + '. After that, requests are marked "Quote first".' : 'Free month starts when you set the go-live date.' }));
      if (!j.changes.length) out.appendChild(el('p', { class: 'admin-hint', text: 'No requests yet. Send them their link so they can ask for edits any time.' }));
      out.appendChild(el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn', type: 'button', text: 'Add a request from WhatsApp', onclick: function (e) {
        var text = window.prompt('Paste or type what the customer asked for (text only; for photos, ask them to use their change link):', '');
        if (!text || !text.trim()) return;
        var btn = e.currentTarget; btn.disabled = true;
        api('POST', { action: 'change_add', id: r.id, body: text.trim() }).then(function (k) {
          r.open_changes = k.changes.filter(function (x) { return x.status === 'open'; }).length;
          flash('Request added'); drawChanges(k);
        }).catch(function (er) { btn.disabled = false; fail(er); });
      } })]));
      j.changes.forEach(function (c) {
        var item = el('div', { class: 'admin-change' }, [
          el('p', { class: 'admin-meta' }, [badge(c.status === 'done' ? 'Done' : 'Open', c.status === 'done' ? 'is-won' : 'is-due'), ' ', badge(c.free ? 'Free' : 'Quote first', c.free ? '' : 'is-new'), ' ' + when(c.created_at)]),
          el('p', { class: 'admin-change-text', text: c.body })
        ]);
        if (c.files && c.files.length) item.appendChild(el('p', { class: 'admin-meta' }, c.files.map(function (f, i) { return el('a', { href: f.url, target: '_blank', rel: 'noopener', text: (i ? ' · ' : '') + f.name }); })));
        if (c.note) item.appendChild(el('p', { class: 'admin-hint', text: 'Note to customer: ' + c.note }));
        item.appendChild(aiBox(c));
        item.appendChild(el('div', { class: 'admin-actions' }, [c.status === 'done'
          ? el('button', { class: 'admin-btn', type: 'button', text: 'Reopen', onclick: function (e) { mark(c, false, null, e.currentTarget); } })
          : el('button', { class: 'admin-btn', type: 'button', text: 'Mark done & tell customer', onclick: function (e) {
              var note = window.prompt('Optional note for the customer (e.g. "New photo is on the home page"). Leave empty to skip.', '');
              if (note === null) return;
              mark(c, true, note.trim(), e.currentTarget);
            } })]));
        out.appendChild(item);
      });
    }
    // "Do it with AI": the AI reads the request (and photos) and lists the exact edits; you check, then apply.
    // The site keeps its design and all other text; only what they asked for changes. Undo puts it back.
    function aiBox(c) {
      var p = c.plan;
      var box = el('div', { class: 'admin-ai-change' });
      function act(action, btn, extra, msg) {
        btn.disabled = true;
        var was = btn.textContent;
        if (action === 'change_ai_plan') btn.textContent = 'Reading the request…';
        if (action === 'change_ai_apply') btn.textContent = 'Updating the website…';
        api('POST', Object.assign({ action: action, id: r.id, change_id: c.id }, extra || {})).then(function (j) {
          r.open_changes = j.changes.filter(function (x) { return x.status === 'open'; }).length;
          if (msg) flash(typeof msg === 'function' ? msg(j) : msg);
          drawChanges({ changes: j.changes, free_until: state.changeInfo && state.changeInfo[r.id] });
        }).catch(function (e) { btn.disabled = false; btn.textContent = was; fail(e); });
      }
      if (p && p.applied_at && c.can_undo) {
        box.appendChild(el('p', { class: 'admin-hint', text: (p.applied_by === 'customer' ? 'The customer approved the preview on ' : 'Done with AI on ') + when(p.applied_at) + '. Live site: ' + (p.live || '') + '.' }));
        if (p.results) box.appendChild(el('ul', { class: 'admin-ai-list' }, p.results.map(function (x) { return el('li', { class: x.ok ? '' : 'is-skip', text: (x.ok ? '✓ ' : '✗ ') + x.text }); })));
        box.appendChild(el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn', type: 'button', text: 'Undo', onclick: function (e) {
          if (!window.confirm('Put the website back as it was before this change? (The request goes back to Open; the customer is not emailed.)')) return;
          act('change_ai_undo', e.currentTarget, null, 'Undone. The website is back as it was.');
        } })]));
        return box;
      }
      if (c.status === 'done') return box;
      if (p && p.ops && !p.applied_at) {
        var url = location.origin + '/preview?c=' + encodeURIComponent(p.view_token || '');
        if (p.understood) box.appendChild(el('p', { class: 'admin-meta', text: 'AI understood: ' + p.understood }));
        box.appendChild(p.lines.length ? el('ul', { class: 'admin-ai-list' }, p.lines.map(function (t) { return el('li', { text: t }); }))
          : el('p', { class: 'admin-hint', text: 'No edits found that the AI can make.' }));
        if (p.not_done && p.not_done.length) {
          box.appendChild(el('p', { class: 'admin-hint', text: 'Not done by AI (do these yourself or ask the customer):' }));
          box.appendChild(el('ul', { class: 'admin-ai-list' }, p.not_done.map(function (t) { return el('li', { class: 'is-skip', text: t }); })));
        }
        if (p.customer && p.customer.result === 'changes') box.appendChild(el('p', { class: 'admin-ai-said', text: 'Customer looked at the preview and said: "' + p.customer.text + '". Tap Ask AI again (it reads this), check, then send again.' }));
        else if (p.sent_at) box.appendChild(el('p', { class: 'admin-hint', text: 'Preview sent to the customer ' + when(p.sent_at) + '. When they tap "Put these changes live", the site updates by itself.' }));
        var acts = el('div', { class: 'admin-actions' });
        if (p.lines.length && p.view_token) {
          acts.appendChild(el('a', { class: 'admin-btn', href: url, target: '_blank', rel: 'noopener', text: 'Open preview' }));
          var wnum = waNumber(r.contact);
          if (wnum) acts.appendChild(el('button', { class: 'admin-btn admin-btn--wa', type: 'button', text: 'Send preview on WhatsApp', onclick: function (e) {
            var w = window.open('', '_blank');
            var text = 'Hello ' + String(r.name).split(' ')[0] + ', the changes you asked for are ready. Please have a look:\n' + url + '\nIf it\'s right, tap "Put these changes live" at the bottom and your website updates straight away. If anything isn\'t right, tell us there.';
            var wurl = 'https://wa.me/' + wnum + '?text=' + encodeURIComponent(text);
            if (w) w.location = wurl; else window.open(wurl, '_blank');
            act('change_ai_sent', e.currentTarget, null, 'Marked as sent');
          } }));
          acts.appendChild(el('button', { class: 'admin-btn', type: 'button', text: 'Email preview', onclick: function (e) {
            act('change_ai_send', e.currentTarget, null, function (j) { return 'Preview emailed to ' + j.to; });
          } }));
        }
        acts.appendChild(el('button', { class: 'admin-btn', type: 'button', text: 'Ask AI again', onclick: function (e) { act('change_ai_plan', e.currentTarget); } }));
        box.appendChild(acts);
        if (p.lines.length) {
          var tell = el('input', { type: 'checkbox' }); tell.checked = true;
          var own = el('details', { class: 'admin-ai-own' }, [el('summary', { text: 'Or apply it yourself now (without the customer checking)' }),
            el('label', { class: 'admin-hint' }, [tell, ' Mark done & email the customer what changed']),
            el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'Apply & update live site', onclick: function (e) {
              act('change_ai_apply', e.currentTarget, { tell: tell.checked }, function (j) { return 'Website ' + (j.live === 'updated' ? 'updated' : 'saved (' + j.live + ')') + (tell.checked ? '. The customer has been emailed.' : '.'); });
            } })])]);
          box.appendChild(own);
        }
        return box;
      }
      box.appendChild(el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'Do it with AI', onclick: function (e) { act('change_ai_plan', e.currentTarget); } })]));
      return box;
    }
    function mark(c, done, note, btn) {
      btn.disabled = true;
      api('POST', { action: 'change_mark', id: r.id, change_id: c.id, done: done, note: note || undefined }).then(function (j) {
        r.open_changes = j.changes.filter(function (x) { return x.status === 'open'; }).length;
        flash(done ? 'Marked done. The customer has been emailed.' : 'Reopened');
        drawChanges({ changes: j.changes, free_until: state.changeInfo && state.changeInfo[r.id] });
      }).catch(function (e) { btn.disabled = false; fail(e); });
    }
    function withLink(fn, btn) {
      btn.disabled = true;
      api('POST', { action: 'changes', id: r.id }).then(function (j) {
        btn.disabled = false; state.changeInfo = state.changeInfo || {}; state.changeInfo[r.id] = j.free_until; fn(j);
      }).catch(function (e) { btn.disabled = false; fail(e); });
    }
    var num = waNumber(r.contact);
    var acts = el('div', { class: 'admin-actions' }, [
      el('button', { class: 'admin-btn', type: 'button', text: 'Show change requests', onclick: function (e) { withLink(drawChanges, e.currentTarget); } }),
      el('button', { class: 'admin-btn admin-btn--wa', type: 'button', text: 'Send change link on WhatsApp', disabled: !num, onclick: function (e) {
        var w = window.open('', '_blank');
        withLink(function (j) {
          var text = 'Hello ' + String(r.name).split(' ')[0] + ', here is your private link to request changes to your website any time (text, photos, prices):\n' + j.link + (j.free_until ? '\nChanges are free until ' + j.free_until + '.' : '') + '\nPlease keep it private.';
          var url = 'https://wa.me/' + num + '?text=' + encodeURIComponent(text);
          if (w) w.location = url; else window.open(url, '_blank');
        }, e.currentTarget);
      } }),
      el('button', { class: 'admin-btn', type: 'button', text: 'Copy change link', onclick: function (e) {
        withLink(function (j) {
          (navigator.clipboard ? navigator.clipboard.writeText(j.link) : Promise.reject()).then(function () { flash('Link copied'); }).catch(function () { window.prompt('Copy this link:', j.link); });
        }, e.currentTarget);
      } })
    ]);
    box.appendChild(acts);
    box.appendChild(out);

    var stats = el('div', { class: 'admin-stats' });
    var off = Boolean(r.hosting && r.hosting.reportsOff);
    var toggle = el('input', { type: 'checkbox' });
    toggle.checked = !off;
    toggle.addEventListener('change', function () {
      api('POST', { action: 'report_toggle', id: r.id, off: !toggle.checked }).then(function (j) { if (j.row) replaceRequest(j.row); flash(toggle.checked ? 'Monthly report on' : 'Monthly report off'); }).catch(fail);
    });
    box.appendChild(el('div', { class: 'admin-actions' }, [
      el('button', { class: 'admin-btn', type: 'button', text: 'Visitors (last 30 days)', onclick: function (e) {
        var b = e.currentTarget; b.disabled = true;
        api('POST', { action: 'site_stats', id: r.id }).then(function (j) {
          b.disabled = false; stats.innerHTML = '';
          var s = j.stats;
          if (!j.tracking) { stats.appendChild(el('p', { class: 'admin-hint', text: 'Counting starts after you publish (or tap Update live site) once.' })); return; }
          stats.appendChild(el('p', { class: 'admin-meta', text: s.visitors + ' visitors · ' + s.views + ' page views · ' + s.wa + ' WhatsApp taps' + (s.calls ? ' · ' + s.calls + ' call tap' + (s.calls === 1 ? '' : 's') : '') + (s.orders ? ' · ' + s.orders + ' paid orders (' + naira(s.sales) + ')' : '') }));
          if (s.pages.length) stats.appendChild(el('p', { class: 'admin-hint', text: 'Top pages: ' + s.pages.map(function (p) { return p.path + ' (' + p.n + ')'; }).join(', ') }));
          if (s.sources.length) stats.appendChild(el('p', { class: 'admin-hint', text: 'From: ' + s.sources.map(function (x) { return x.source + ' (' + x.n + ')'; }).join(', ') }));
        }).catch(function (e2) { b.disabled = false; fail(e2); });
      } }),
      el('button', { class: 'admin-btn', type: 'button', text: 'Email report now', onclick: function (e) {
        var b = e.currentTarget; b.disabled = true;
        api('POST', { action: 'report_send', id: r.id }).then(function (j) { b.disabled = false; flash('Report sent to ' + j.to); }).catch(function (e2) { b.disabled = false; fail(e2); });
      } })
    ]));
    box.appendChild(stats);
    box.appendChild(el('label', { class: 'admin-check' }, [toggle, ' Email them a visitor report on the 1st of every month']));
    box.appendChild(el('p', { class: 'admin-hint', text: 'Counts are private: no cookies or personal data. Sites published before this update start counting after one Update live site.' }));
    return box;
  }

  // Everything the customer needs after the balance is paid. Passwords never go in here.
  function handoverBlock(r) {
    var h = r.handover || {};
    var box = el('div', { class: 'admin-handover' }, [el('span', { class: 'admin-label', text: 'Handover pack' })]);
    var sent = (r.auto_sent || {}).handover;
    var bal = balance(r);
    var locked = r.quote_amount == null || bal > 0;
    box.appendChild(el('p', { class: 'admin-meta' }, [sent ? badge('Sent', 'is-won') : badge(locked ? 'Locked' : 'Ready to send', locked ? '' : 'is-new'),
      ' ' + (sent ? 'Emailed ' + when(sent) : locked ? (r.quote_amount == null ? 'Add the quote first.' : 'Unlocks when the balance (' + naira(bal) + ') is paid.') : 'Fill in the details, then send.')]));
    // What's left before this job is finished once and for all (same list the Assistant uses).
    var check = r.handover_check || [];
    if (check.length) {
      var left = check.filter(function (i) { return !i.done && !i.auto; }).length;
      var list = el('ul', { class: 'admin-checklist' }, check.map(function (i) {
        if (i.done) return el('li', { class: 'is-done' }, [el('b', { text: '✓ ' + i.label })]);
        var kids = [el('b', { text: '✗ ' + i.label }), i.auto ? badge('Automatic', 'is-new') : '', el('span', { class: 'admin-hint', text: i.fix })];
        if (i.steps && i.steps.length) kids.push(el('details', { class: 'admin-howto' }, [el('summary', { text: 'How to do it' }), el('ol', null, i.steps.map(function (t) { return el('li', { text: t }); }))]));
        if (i.tell) {
          var row = el('div', { class: 'admin-actions' });
          if (waNumber(r.contact)) row.appendChild(el('button', { class: 'admin-btn admin-btn--wa', type: 'button', text: 'Send steps to customer', onclick: function () { window.open('https://wa.me/' + waNumber(r.contact) + '?text=' + encodeURIComponent(i.tell), '_blank', 'noopener'); } }));
          row.appendChild(el('button', { class: 'admin-btn', type: 'button', text: 'Copy message', onclick: function () { if (navigator.clipboard) navigator.clipboard.writeText(i.tell).then(function () { flash('Message copied'); }); } }));
          if (i.tell2) {
            if (waNumber(r.contact)) row.appendChild(el('button', { class: 'admin-btn admin-btn--wa', type: 'button', text: i.tell2Label || 'Send guide', onclick: function () { window.open('https://wa.me/' + waNumber(r.contact) + '?text=' + encodeURIComponent(i.tell2), '_blank', 'noopener'); } }));
            row.appendChild(el('button', { class: 'admin-btn', type: 'button', text: 'Copy guide', onclick: function () { if (navigator.clipboard) navigator.clipboard.writeText(i.tell2).then(function () { flash('Guide copied'); }); } }));
          }
          kids.push(row);
        }
        return el('li', { class: 'is-todo' }, kids);
      }));
      box.appendChild(el('details', { class: 'admin-fold', open: left > 0 }, [el('summary', { text: left ? 'Before handover: ' + left + ' thing' + (left === 1 ? '' : 's') + ' for you to do' : check.every(function (i) { return i.done; }) ? 'Everything is handed over ✓ (only change requests remain)' : 'Nothing for you to do: the rest happens by itself' }), list]));
    }
    // Empty boxes are filled from Go live, your usual registrar (Settings) and the go-live date; what you type wins.
    var auto = handoverAuto(r);
    var by = el('select', null, [el('option', { value: 'us', text: 'We bought it for them' }), el('option', { value: 'customer', text: 'Their own domain' })]);
    by.value = h.domain_by === 'customer' ? 'customer' : 'us';
    var domain = el('input', { value: auto.domain || '', placeholder: 'theirbusiness.com.ng' });
    var registrar = el('input', { value: auto.registrar || '', placeholder: 'e.g. Whogohost' });
    var expires = el('input', { type: 'date', value: auto.domain_expires || '' });
    var emails = el('textarea', { rows: 2, value: auto.emails || '', placeholder: 'info@theirbusiness.com.ng (addresses only, no passwords)' });
    var inbox = el('input', { value: auto.inbox || '', placeholder: 'Where their business emails arrive, e.g. ada@gmail.com' });
    var webmail = el('input', { value: h.webmail || '', placeholder: 'Only if they log in to a mailbox, e.g. https://mail.zoho.com' });
    var notes = el('textarea', { rows: 2, value: h.notes || '', placeholder: 'Anything else for them (optional)' });
    var logins = el('input', { type: 'checkbox' }); logins.checked = Boolean(h.has_logins);
    var gbpDone = el('input', { type: 'checkbox' }); gbpDone.checked = Boolean(h.gbp_done);
    var gbpOwner = el('input', { type: 'email', value: auto.gbp_owner || '', placeholder: 'Gmail that owns their Google profile' });
    var isStore = r.interest === 'Online Store';
    var payEmail = el('input', { type: 'email', value: h.paystack_email || '', placeholder: 'Email they log in to Paystack with (optional)' });
    var waOnly = el('input', { type: 'checkbox' }); waOnly.checked = Boolean(h.whatsapp_only);
    by.addEventListener('change', function () {
      var t = handoverAuto({ handover: Object.assign({}, h, { domain_by: by.value, registrar: '', domain_expires: '' }), hosting: r.hosting, live_on: r.live_on });
      registrar.value = t.registrar || ''; expires.value = t.domain_expires || '';
    });
    // Mini website / QR menu on a free .sirraddo.com.ng address: nothing was bought and there's no business email,
    // so only the address shows. Own domain (or any other website): every box shows as before.
    var adr = (r.desk || {}).address;
    var freeAddr = isOnePage(r) && (Boolean((r.hosting || {}).sub) || (adr && adr.type === 'free') || (!adr && /\.sirraddo\.com\.ng$/i.test(auto.domain || '')));
    if (freeAddr) {
      box.appendChild(field('Web address', domain));
      box.appendChild(el('p', { class: 'admin-callout', text: '🌐 Free SIRRADDO address: no domain was bought and there is no business email, so those boxes are hidden. If they buy their own domain later, change the address in Go live and the boxes come back.' }));
    } else {
      box.appendChild(el('div', { class: 'admin-grid' }, [field('Domain', domain), field('Who bought the domain?', by), field('Registered with', registrar), field('Domain registered until', expires)]));
      box.appendChild(el('div', { class: 'admin-grid' }, [field('Business email addresses', emails), field('Emails arrive in', inbox), field('Webmail', webmail)]));
    }
    if (r.interest !== 'Starter website') box.appendChild(el('div', { class: 'admin-grid' }, [field('Google Business Profile owner', gbpOwner), el('label', { class: 'admin-check' }, [gbpDone, ' Google profile done (verified)'])]));
    if (isStore) box.appendChild(el('div', { class: 'admin-grid' }, [field('Their Paystack login email', payEmail), el('label', { class: 'admin-check' }, [waOnly, ' WhatsApp orders only (they don\'t want Paystack)'])]));
    box.appendChild(field('Note for the customer', notes));
    // A free address has no mailboxes, so there are never logins to hand over.
    if (freeAddr) logins.checked = false;
    else box.appendChild(el('label', { class: 'admin-check' }, [logins, ' I set up logins for them (e.g. Zoho mailboxes). The pack then says passwords come privately on WhatsApp.']));
    box.appendChild(el('p', { class: 'admin-hint', text: freeAddr ? 'The web address is filled in for you from Go live. The pack also lists their pages, their sitemap and the monthly report.' : 'Filled in for you from Go live (domain, email set-up), your usual registrar in Settings and the go-live date + 1 year. Check and change anything that is different. The pack also lists their pages, their store settings, their sitemap and the monthly report.' }));
    var save = el('button', { class: 'admin-btn', type: 'button', text: 'Save handover details', onclick: function () {
      update(r, { handover: { domain_by: by.value, domain: domain.value, registrar: registrar.value, domain_expires: expires.value, emails: emails.value, inbox: inbox.value, webmail: webmail.value, notes: notes.value, has_logins: logins.checked, gbp_done: gbpDone.checked, gbp_owner: gbpOwner.value, paystack_email: payEmail.value, whatsapp_only: waOnly.checked } }, 'Handover details saved');
    } });
    var ready = !locked && r.website_url;
    var why = locked ? 'Unlocks when the balance is paid' : !r.website_url ? 'Add their website address above first' : null;
    var acts = el('div', { class: 'admin-actions' }, [save,
      el('button', { class: 'admin-btn', type: 'button', text: 'View', disabled: !ready, title: why, onclick: function () { docAction(r, 'handover', 'view'); } })]);
    if (waNumber(r.contact)) acts.appendChild(el('button', { class: 'admin-btn admin-btn--wa', type: 'button', text: 'WhatsApp', disabled: !ready, title: why, onclick: function () { docAction(r, 'handover', 'whatsapp'); } }));
    if (emailOf(r)) acts.appendChild(el('button', { class: 'admin-btn', type: 'button', text: sent ? 'Email again' : 'Email', disabled: !ready || !state.canEmail, title: why, onclick: function () { docAction(r, 'handover', 'email'); } }));
    box.appendChild(acts);
    box.appendChild(el('p', { class: 'admin-hint', text: freeAddr ? 'Save the details before sending. There are no passwords: you manage the website for them.' : 'Save the details before sending. Usually there are no passwords: the website is managed by you and email forwarding goes to their own inbox. If you did set up logins, send them privately on WhatsApp, never by email.' }));
    return box;
  }

  // Resizes a photo in the browser (longest side max px) and returns { type, data (base64) } for upload.
  function shrinkImage(file, max) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var s = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas');
        c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
        var d = c.toDataURL('image/jpeg', 0.85); resolve({ type: 'image/jpeg', data: d.slice(d.indexOf(',') + 1) });
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('That file is not a picture')); };
      img.src = url;
    });
  }
  // Same as emailAllowance() / wantedEmails() in api/_lib/brief-schema.mjs and handover-check.mjs.
  function emailAllowance(interest) { return { 'Starter website': 1, 'Business website': 5, 'Online Store': 5 }[interest] || 0; }
  function wantedEmails(r) {
    var w = r.brief_wants || {}, seen = {};
    return [w.emails, w.emails5].filter(Boolean).join(',').split(/[\s,;]+/).map(function (s) { return s.replace(/@.*$/, '').toLowerCase().replace(/[^a-z0-9._-]/g, ''); })
      .filter(function (s) { if (!s || seen[s]) return false; seen[s] = true; return true; });
  }

  // Same rules as handoverAuto() in api/_lib/docs.mjs.
  function handoverAuto(r) {
    var typed = r.handover || {}, host = r.hosting || {}, mail = host.email || {};
    var freeSub = Boolean(host.sub) || /\.sirraddo\.com\.ng$/i.test(host.domain || typed.domain || '');
    var ours = typed.domain_by !== 'customer' && !freeSub;
    var expires = '';
    if (ours && r.live_on) { var t = new Date(String(r.live_on).slice(0, 10) + 'T12:00:00Z'); t.setUTCFullYear(t.getUTCFullYear() + 1); expires = t.toISOString().slice(0, 10); }
    var a = {
      domain: host.domain || '',
      registrar: ours ? (state.settings || {}).default_registrar || '' : '',
      domain_expires: expires,
      emails: host.domain && mail.locals && mail.locals.length ? mail.locals.map(function (l) { return l + '@' + host.domain; }).join('\n') : '',
      inbox: mail.to || '',
      gbp_owner: (r.brief_wants || {}).gbp_gmail || ''
    };
    var out = Object.assign({}, typed);
    Object.keys(a).forEach(function (k) { if (!String(out[k] == null ? '' : out[k]).trim() && a[k]) out[k] = a[k]; });
    return out;
  }

  // A small Markdown renderer for the draft: headings, bold, lists, rules, paragraphs.
  function mdToHtml(md) {
    var inline = function (t) { return h(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\*(.+?)\*/g, '<i>$1</i>').replace(/\[ADD:([^\]]*)\]/g, '<mark>[ADD:$1]</mark>'); };
    // Lists keep their numbers ("2." stays 2 even after a bullet), and indented bullets under a numbered step
    // are shown inside that step instead of breaking the list.
    var out = [], list = null, sub = false;
    var closeSub = function () { if (sub) { out.push('</ul></li>'); sub = false; } else if (list === 'ol') out.push('</li>'); };
    var closeList = function () { if (!list) return; closeSub(); out.push('</' + list + '>'); list = null; };
    md.split('\n').forEach(function (line) {
      var m;
      if (list === 'ol' && (m = line.match(/^\s{2,}[-*] (.*)/))) {
        if (!sub) { out.push('<ul>'); sub = true; }
        out.push('<li>' + inline(m[1]) + '</li>'); return;
      }
      if ((m = line.match(/^\s*(\d+)\. (.*)/))) {
        if (list === 'ol') closeSub(); else { closeList(); out.push('<ol start="' + m[1] + '">'); list = 'ol'; }
        out.push('<li>' + inline(m[2])); return;
      }
      if ((m = line.match(/^\s*[-*] (.*)/))) {
        if (list === 'ol' && /^\s/.test(line)) return; // handled above
        if (list !== 'ul') { closeList(); out.push('<ul>'); list = 'ul'; }
        out.push('<li>' + inline(m[1]) + '</li>'); return;
      }
      if (!line.trim() && list) return; // a blank line between list items keeps the list going
      closeList();
      if ((m = line.match(/^(#{1,4}) (.*)/))) out.push('<h' + (m[1].length + 1) + '>' + inline(m[2]) + '</h' + (m[1].length + 1) + '>');
      else if (/^---+\s*$/.test(line)) out.push('<hr>');
      else if (line.trim()) out.push('<p>' + inline(line) + '</p>');
    });
    closeList();
    return out.join('');
  }
  // 📋 Messages to send: the assistant puts each ready message between [SEND] and [/SEND]. They show as a card with
  // "Copy message" (just the message, in WhatsApp's own formatting) and "Open WhatsApp"; the advice stays outside.
  var SEND_RE = /\[SEND\][ \t]*\n?([\s\S]*?)\n?[ \t]*\[\/SEND\]/g;
  function toWhatsApp(t) {
    var out = String(t || '').replace(GO_RE, '').replace(/^[ \t]*\[\/?SEND\][ \t]*$/gm, '').replace(/\[\/?SEND\]/g, '')
      .replace(/^\s*(\*{3,}|-{3,}|_{3,}|\*)\s*$/gm, '')
      .replace(/^#{1,6}\s+(.+)$/gm, '*$1*')
      .replace(/\*\*(.+?)\*\*/g, '*$1*').replace(/__(.+?)__/g, '_$1_')
      .replace(/^(\s*)[-*]\s+/gm, '$1• ')
      .replace(/\n{3,}/g, '\n\n').trim();
    var q = out.match(/^["“]([\s\S]*)["”]$/); if (q && q[1].indexOf('"') < 0) out = q[1].trim();
    return out;
  }
  function waHtml(t) { return h(t).replace(/\*([^*\n]+)\*/g, '<b>$1</b>').replace(/(^|\s)_([^_\n]+)_(?=\s|$|[.,!?])/g, '$1<i>$2</i>').replace(/\n/g, '<br>'); }
  // ➡ "Take me there": GO lines from the assistant become buttons that open that place in the admin (or our website).
  var GO_RE = /^[ \t]*(?:➡️?\s*)?GO:\s*([^|\n]+?)\s*(?:\|\s*([^\n]+?))?\s*$/gm;
  var GO_SUB = { settings: 'settingsTab', marketing: 'mkTab', packages: 'pkgTab' };
  function goTo(target, job) {
    target = String(target || '').trim();
    if (target.charAt(0) === '/') { window.open(target, '_blank', 'noopener'); return; }
    var parts = target.toLowerCase().split('/'), tab = parts[0], sub = parts[1];
    if (tab === 'job') { if (!job) return flash('Pick the customer in "About" first'); state.filters.q = 'sgl-' + String(job.id).padStart(4, '0'); tab = 'requests'; }
    if (!tabAllowed(tab)) return flash('Your account can\'t open that. Ask Ridwan.');
    if (sub && GO_SUB[tab]) state[GO_SUB[tab]] = sub;
    setTab(tab);
  }
  function goButtons(list, job) {
    return el('div', { class: 'asst-go' }, list.map(function (g) {
      return el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '➡ ' + (g[1] || g[0]), onclick: function () { goTo(g[0], job); } });
    }));
  }
  function renderAnswer(box, content, job) {
    var gos = [], gm; GO_RE.lastIndex = 0;
    while ((gm = GO_RE.exec(content))) gos.push([gm[1], gm[2] || '']);
    content = content.replace(GO_RE, '').replace(/\n{3,}/g, '\n\n').trim();
    renderAnswer0(box, content, job);
    if (gos.length) box.appendChild(goButtons(gos.slice(0, 4), job));
  }
  function renderAnswer0(box, content, job) {
    var last = 0, m2, any = false; SEND_RE.lastIndex = 0;
    while ((m2 = SEND_RE.exec(content))) {
      any = true;
      var before = content.slice(last, m2.index).trim(); if (before) box.appendChild(htmlDiv(mdToHtml(before)));
      (function (msg) {
        box.appendChild(sendCard(msg, job));
      })(toWhatsApp(m2[1]));
      last = SEND_RE.lastIndex;
    }
    var rest = content.slice(last).trim();
    if (!any) box.innerHTML = mdToHtml(content); else if (rest) box.appendChild(htmlDiv(mdToHtml(rest)));
  }
  // One ready message: Copy, Send to the customer of the picked job (their WhatsApp), or Open WhatsApp, and ⭐ Save.
  function sendCard(msg, job, extra) {
    var num = job && waNumber(job.contact), first = job ? String(job.name || '').split(' ')[0] : '';
    var card = el('div', { class: 'asst-send' }, [el('div', { class: 'asst-send-label', text: extra && extra.label || '📋 Ready to send' }), htmlDiv(waHtml(msg), 'asst-send-text')]);
    var saveBox = el('div', { class: 'asst-save', hidden: true });
    card.appendChild(el('div', { class: 'admin-actions' }, [
      el('button', { class: 'admin-btn admin-btn--small admin-btn--primary', type: 'button', text: 'Copy message', onclick: function (e) { copyText(msg, 'Message', e.currentTarget); } }),
      num ? el('a', { class: 'admin-btn admin-btn--small admin-btn--wa', href: 'https://wa.me/' + num + '?text=' + encodeURIComponent(msg), target: '_blank', rel: 'noopener', text: 'Send to ' + first }) : null,
      el('a', { class: 'admin-btn admin-btn--small', href: 'https://wa.me/?text=' + encodeURIComponent(msg), target: '_blank', rel: 'noopener', text: num ? 'Other chat' : 'Open WhatsApp' }),
      extra && extra.del ? extra.del : el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '⭐ Save', onclick: function () { saveBox.hidden = !saveBox.hidden; if (!saveBox.hidden) drawSave(); } })
    ]));
    card.appendChild(saveBox);
    function drawSave() {
      saveBox.textContent = '';
      loadTemplates().then(function () {
        var guess = (msgTpl.trades || []).filter(function (t) { var hay = (job ? (job.business || '') + ' ' : '') + msg; return t.split(/[^a-z]+/i).some(function (w) { return w.length >= 4 && w !== 'business' && new RegExp('\\b' + w.slice(0, 4), 'i').test(hay); }); })[0] || 'any business';
        var trade = select((msgTpl.trades || ['any business']).map(function (t) { return [t, t]; }), guess, null);
        var title = el('input', { type: 'text', maxlength: 80, placeholder: 'Name, e.g. Mini website intro' });
        saveBox.appendChild(field('Kind of business', trade)); saveBox.appendChild(field('Name (optional)', title));
        saveBox.appendChild(el('button', { class: 'admin-btn admin-btn--small admin-btn--primary', type: 'button', text: 'Save message', onclick: function (e) {
          var b = e.currentTarget; b.disabled = true;
          api('POST', { action: 'msg_tpl_save', template: { text: msg, trade: trade.value, title: title.value } }).then(function (j) {
            msgTpl.list = j.templates; msgTpl.trades = j.trades; saveBox.textContent = ''; saveBox.appendChild(el('p', { class: 'admin-hint', text: '⭐ Saved. Find it under Saved messages.' }));
            var c = document.querySelector('.asst-saved summary'); if (c) c.textContent = '⭐ Saved messages (' + msgTpl.list.length + ')';
          }).catch(function (er) { b.disabled = false; setError(er.message); });
        } }));
      });
    }
    return card;
  }
  // 📝 Teach the website chat: your own explanation of a topic. ✨ rewrites it simply and checks it against what we
  // really offer; saved ones are used by the website chat (and the assistants) when a customer doesn't understand.
  function teachCard() {
    var box = el('div'), items = null, editing = null;
    var d = el('details', { class: 'admin-card asst-saved' }, [el('summary', { text: '📝 Teach the website chat (your own explanations)' }), box]);
    function draw() {
      box.textContent = '';
      box.appendChild(el('p', { class: 'admin-hint', text: 'Write how YOU explain something (e.g. Mini website). ✨ makes it simpler and tells you if anything doesn\'t match what we offer. Saved ones are used by the website chat when a customer asks about it or doesn\'t understand.' }));
      var topic = el('input', { type: 'text', maxlength: 80, placeholder: 'Topic, e.g. Mini website', value: editing ? editing.topic : '' });
      var text = el('textarea', { rows: 5, maxlength: 1200, placeholder: 'Your explanation, in your own words' }); text.value = editing ? editing.text : '';
      var out = el('div');
      box.appendChild(field('Topic', topic)); box.appendChild(field('Your explanation', text));
      box.appendChild(el('div', { class: 'admin-actions' }, [
        el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '✨ Make it simpler & check', onclick: function (e) {
          var b = e.currentTarget; b.disabled = true; out.textContent = 'Checking…';
          api('POST', { action: 'teach_rephrase', item: { topic: topic.value, text: text.value } }).then(function (j) {
            out.textContent = '';
            var card = el('div', { class: 'asst-send' }, [el('div', { class: 'asst-send-label', text: '✨ Simpler version' }), el('div', { class: 'asst-send-text', text: j.simple })]);
            (j.issues || []).forEach(function (x) { card.appendChild(el('p', { class: 'admin-hint', text: '⚠ ' + x })); });
            if (!(j.issues || []).length) card.appendChild(el('p', { class: 'admin-hint', text: '✅ It matches what we offer.' }));
            card.appendChild(el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn admin-btn--small admin-btn--primary', type: 'button', text: 'Use this version', onclick: function () { text.value = j.simple; out.textContent = ''; } })]));
            out.appendChild(card);
          }).catch(function (er) { out.textContent = ''; setError(er.message); }).then(function () { b.disabled = false; });
        } }),
        el('button', { class: 'admin-btn admin-btn--small admin-btn--primary', type: 'button', text: editing ? 'Save changes' : 'Save', onclick: function (e) {
          var b = e.currentTarget; b.disabled = true;
          api('POST', { action: 'teach_save', item: { id: editing && editing.id, topic: topic.value, text: text.value } }).then(function (j) { items = j.items; editing = null; draw(); flash('Saved. The website chat uses it now.'); }).catch(function (er) { b.disabled = false; setError(er.message); });
        } }),
        editing ? el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: 'Cancel', onclick: function () { editing = null; draw(); } }) : null
      ]));
      box.appendChild(out);
      (items || []).forEach(function (t) {
        box.appendChild(el('div', { class: 'asst-send' }, [el('div', { class: 'asst-send-label', text: '📝 ' + t.topic }), el('div', { class: 'asst-send-text', text: t.text }),
          el('div', { class: 'admin-actions' }, [
            el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: 'Edit', onclick: function () { editing = t; draw(); d.scrollIntoView({ block: 'start' }); } }),
            el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: 'Delete', onclick: function () { api('POST', { action: 'teach_delete', tid: t.id }).then(function (j) { items = j.items; draw(); }).catch(function (er) { setError(er.message); }); } })])]));
      });
    }
    d.addEventListener('toggle', function () { if (d.open && !items) api('POST', { action: 'teach_list' }).then(function (j) { items = j.items || []; draw(); }).catch(function (e) { setError(e.message); }); });
    return d;
  }
  var msgTpl = { list: null, trades: null };
  function loadTemplates() {
    if (msgTpl.list) return Promise.resolve(msgTpl);
    return api('POST', { action: 'msg_tpl_list' }).then(function (j) { msgTpl.list = j.templates || []; msgTpl.trades = j.trades || []; return msgTpl; });
  }
  // ⭐ Saved messages, by kind of business: copy, send to the picked customer, or delete.
  function savedMessages(job) {
    var box = el('div'), filter = 'all';
    var d = el('details', { class: 'admin-card asst-saved' }, [el('summary', { text: '⭐ Saved messages' + (msgTpl.list ? ' (' + msgTpl.list.length + ')' : '') }), box]);
    function draw() {
      box.textContent = '';
      if (!msgTpl.list.length) { box.appendChild(el('p', { class: 'admin-hint', text: 'None yet. Tap ⭐ Save under any "Ready to send" message the Assistant writes. The Assistant also copies the style of your saved messages for that kind of business.' })); return; }
      var used = msgTpl.trades.filter(function (t) { return msgTpl.list.some(function (x) { return x.trade === t; }); });
      var f = select([['all', 'All kinds of business']].concat(used.map(function (t) { return [t, t]; })), filter, null);
      f.addEventListener('change', function () { filter = f.value; draw(); });
      box.appendChild(field('Show', f));
      msgTpl.list.filter(function (t) { return filter === 'all' || t.trade === filter; }).forEach(function (t) {
        var mine = isOwner() || (state.me && t.by === state.me.name);
        box.appendChild(sendCard(t.text, job, { label: '⭐ ' + t.title + ' · ' + t.trade, del: mine ? el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: 'Delete', onclick: function () {
          api('POST', { action: 'msg_tpl_delete', tid: t.id }).then(function (j) { msgTpl.list = j.templates; d.querySelector('summary').textContent = '⭐ Saved messages (' + msgTpl.list.length + ')'; draw(); }).catch(function (e) { setError(e.message); });
        } }) : el('span') }));
      });
    }
    d.addEventListener('toggle', function () { if (d.open) loadTemplates().then(function () { d.querySelector('summary').textContent = '⭐ Saved messages (' + msgTpl.list.length + ')'; draw(); }).catch(function (e) { setError(e.message); }); });
    return d;
  }
  function htmlDiv(html, cls) { var d = document.createElement('div'); if (cls) d.className = cls; d.innerHTML = html; return d; }
  function plain(md) { return md.replace(/^#{1,4} /gm, '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/^\s*[-*] /gm, '• ').trim(); }
  function copyText(t, label, btn) {
    (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () {
      flash(label + ' copied');
      if (btn) { var was = btn.textContent; btn.textContent = 'Copied ✓'; setTimeout(function () { btn.textContent = was; }, 1800); }
    }).catch(function () { window.prompt('Copy this text:', t); });
  }

  // 🔍 Delivery check: a professional audit before handover (or of any address). Shows the last result, with
  // every finding's page, the exact bit, how to fix it and where to fix it in admin.
  // A flyer finished in steps: the pictures (and the videos, when made) each passed their own check, after the last change.
  // 🧩 Each kind of design's files, made from the design as it is now (d: { data, back, size }), straight into Final files.
  var PKG = {
    card: [['front', 'Front'], ['back', 'Back'], ['print-pdf', 'Print PDF (front + back, with bleed)']],
    logo: [['logo', 'Full colour (see-through background)'], ['logo-white', 'White (for dark backgrounds)'], ['logo-black', 'Black (one colour)'], ['icon', 'Icon only (app icon, website tab, stamps)'], ['profile', 'Profile picture (square)']],
    letterhead: [['letterhead', 'Letterhead'], ['letterhead-pdf', 'Print PDF (A4)']],
    social: [['post', 'Post (4:5)'], ['square', 'Square post (1:1)'], ['status', 'Status (9:16)']],
    menu: [['menu', 'Menu'], ['menu-pdf', 'Print PDF'], ['status', 'Status picture (9:16)']],
    posts: [1, 2, 3, 4, 5].map(function (n) { return ['post-' + n, 'Post ' + n]; }).concat([1, 2, 3, 4, 5].map(function (n) { return ['status-' + n, 'Post ' + n + ': status']; })),
    invite: [['e-invite', 'WhatsApp e-invite (tall)'], ['print-card', 'Print card (A5)'], ['print-pdf', 'Print PDF (A5, with bleed)']],
    custom: [['design', 'Design'], ['design-pdf', 'Print PDF (exact size)']],
  };
  function canvasOf(b64, mime) { return new Promise(function (ok, bad) { var im = new Image(); im.onload = function () { var c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; c.getContext('2d').drawImage(im, 0, 0); ok(c); }; im.onerror = function () { bad(new Error('The picture couldn’t be read.')); }; im.src = 'data:' + (mime || 'image/jpeg') + ';base64,' + b64; }); }
  function b64of(c, png) { return c.toDataURL(png ? 'image/png' : 'image/jpeg', 0.92).split(',')[1]; }
  // A see-through logo in one colour (white or black), keeping its edges smooth.
  function recolor(c, rgb) { var o = document.createElement('canvas'); o.width = c.width; o.height = c.height; var x = o.getContext('2d'); x.drawImage(c, 0, 0); var im = x.getImageData(0, 0, o.width, o.height), p = im.data; for (var i = 0; i < p.length; i += 4) { if (p[i + 3]) { p[i] = rgb[0]; p[i + 1] = rgb[1]; p[i + 2] = rgb[2]; } } x.putImageData(im, 0, 0); return o; }
  function padTo(c, W, H, fill, k) { var o = document.createElement('canvas'); o.width = W; o.height = H; var x = o.getContext('2d'); x.fillStyle = fill || '#FFFFFF'; x.fillRect(0, 0, W, H); var sc = Math.min(W * (k || 0.7) / c.width, H * (k || 0.7) / c.height); var w = c.width * sc, h = c.height * sc; x.drawImage(c, (W - w) / 2, (H - h) / 2, w, h); return o; }
  // Print bleed: 3 mm more on every side, filled with the colour at each edge, so a printer's cut never leaves white.
  function withBleed(c, mmW, mm) { var px = Math.round(c.width * mm / mmW), o = document.createElement('canvas'); o.width = c.width + px * 2; o.height = c.height + px * 2; var x = o.getContext('2d');
    x.drawImage(c, px, px); x.drawImage(c, 0, 0, c.width, 1, px, 0, c.width, px); x.drawImage(c, 0, c.height - 1, c.width, 1, px, c.height + px, c.width, px);
    x.drawImage(o, px, 0, 1, o.height, 0, 0, px, o.height); x.drawImage(o, px + c.width - 1, 0, 1, o.height, px + c.width, 0, px, o.height);
    return { c: o, px: px }; }
  var scriptP = {};
  function loadScript(src) { return scriptP[src] || (scriptP[src] = new Promise(function (ok, bad) { var s0 = document.createElement('script'); s0.src = src; s0.onload = ok; s0.onerror = function () { scriptP[src] = null; bad(new Error('Couldn’t load ' + src)); }; document.head.appendChild(s0); })); }
  function pdfOf(pages, mmW, mmH) { return loadScript('/assets/vendor/jspdf.umd.min.js').then(function () { var doc = new window.jspdf.jsPDF({ orientation: mmW > mmH ? 'landscape' : 'portrait', unit: 'mm', format: [mmW, mmH], compress: true }); pages.forEach(function (c, i) { if (i) doc.addPage([mmW, mmH], mmW > mmH ? 'landscape' : 'portrait'); doc.addImage(c.toDataURL('image/jpeg', 0.95), 'JPEG', 0, 0, mmW, mmH, undefined, 'FAST'); }); return doc.output('datauristring').split(',')[1]; }); }
  function hexes(data) { var out = []; (function walk(list) { (list || []).forEach(function (o) { [o.fill, o.stroke].forEach(function (v) { if (typeof v === 'string' && /^#([0-9a-f]{3}){1,2}$/i.test(v)) { var h = v.length === 4 ? '#' + v[1] + v[1] + v[2] + v[2] + v[3] + v[3] : v; h = h.toUpperCase(); if (out.indexOf(h) < 0 && h !== '#FFFFFF') out.push(h); } }); if (o.objects) walk(o.objects); }); })(data.objects); return out.slice(0, 5); }
  function fontsIn(data) { var out = []; (function walk(list) { (list || []).forEach(function (o) { if (o.fontFamily && out.indexOf(o.fontFamily) < 0) out.push(o.fontFamily); if (o.objects) walk(o.objects); }); })(data.objects); return out.slice(0, 3); }
  // 🎨 The brand sheet (brand kits): the logo on light and dark, the colours with their codes, the fonts and the rules.
  function brandSheet(name, logoC, whiteC, data) {
    var W = 2480, H = 3508, c = document.createElement('canvas'); c.width = W; c.height = H; var x = c.getContext('2d'), m = 180;
    x.fillStyle = '#FFFFFF'; x.fillRect(0, 0, W, H); x.fillStyle = '#13254F'; x.font = '700 110px Poppins, Inter, sans-serif'; x.fillText('Brand sheet', m, 300);
    x.fillStyle = '#5B6475'; x.font = '400 60px Inter, sans-serif'; x.fillText(name, m, 400);
    var bw = (W - m * 3) / 2, bh = 760;
    x.fillStyle = '#F4F6FA'; x.fillRect(m, 520, bw, bh); x.fillStyle = '#13254F'; x.fillRect(m * 2 + bw, 520, bw, bh);
    [[logoC, m], [whiteC, m * 2 + bw]].forEach(function (p) { var k = Math.min((bw - 160) / p[0].width, (bh - 160) / p[0].height), w = p[0].width * k, h = p[0].height * k; x.drawImage(p[0], p[1] + (bw - w) / 2, 520 + (bh - h) / 2, w, h); });
    x.fillStyle = '#13254F'; x.font = '700 70px Poppins, Inter, sans-serif'; x.fillText('Colours', m, 1440);
    var cols = hexes(data); if (!cols.length) cols = ['#13254F'];
    cols.forEach(function (h, i) { var cx = m + i * 430; x.fillStyle = h; x.fillRect(cx, 1500, 380, 380); x.strokeStyle = '#D8DDE8'; x.lineWidth = 4; x.strokeRect(cx, 1500, 380, 380); x.fillStyle = '#13254F'; x.font = '600 54px Inter, sans-serif'; x.fillText(h, cx, 1960); });
    x.fillStyle = '#13254F'; x.font = '700 70px Poppins, Inter, sans-serif'; x.fillText('Fonts', m, 2140);
    var fs = fontsIn(data); if (!fs.length) fs = ['Poppins'];
    fs.forEach(function (f, i) { x.fillStyle = '#13254F'; x.font = '600 80px "' + f + '", sans-serif'; x.fillText(f + ' Aa Bb 123', m, 2280 + i * 130); });
    x.fillStyle = '#13254F'; x.font = '700 70px Poppins, Inter, sans-serif'; x.fillText('Using the logo', m, 2760);
    x.fillStyle = '#3A4356'; x.font = '400 52px Inter, sans-serif';
    ['✓ Keep space around the logo, at least the height of its first letter.', '✓ Use the white logo on dark or busy backgrounds.', '✗ Don’t stretch, squash, rotate or recolour the logo.', '✗ Don’t put it on a photo where it’s hard to read.'].forEach(function (t, i) { x.fillText(t, m, 2860 + i * 95); });
    return c;
  }
  // 🔣 The logo's icon on its own: its symbol and initials without the name. A logo that is only the name gets an icon
  // made from its initials, in its own font and colours, in a circle.
  function iniOf(name) { var w = String(name || '').split(/[\s&+-]+/).filter(function (x) { return /^[A-Za-z]/.test(x) && !/^(and|of|the|ltd|limited|enterprises?|ventures?|global|nig|nigeria|co|company|services?)$/i.test(x); }); return (w.length > 1 ? w[0][0] + w[1][0] : (w[0] || 'B').slice(0, 2)).toUpperCase(); }
  function iconData(data, W, H, biz) {
    var objs = data.objects || [], area = function (o) { return o.radius ? Math.PI * Math.pow(o.radius * (o.scaleX || 1), 2) : (o.width || 0) * (o.scaleX || 1) * (o.height || 0) * (o.scaleY || 1); };
    var keep = objs.filter(function (o) { return /^(mark|initials)$/i.test(o.name || ''); });
    var big = keep.some(function (o) { return /^initials$/i.test(o.name || '') || area(o) > W * H * 0.04; });
    if (big) return JSON.parse(JSON.stringify(Object.assign({}, data, { background: '', objects: keep })));
    var nameObj = objs.filter(function (o) { return /business name/i.test(o.name || ''); })[0] || {}, cols = hexes(data), dark = cols[0] || '#13254F', acc = cols[1] || '#D4A017';
    var S = Math.min(W, H), r = S * 0.42, ini = iniOf(biz);
    return { version: data.version || '6.0.0', background: '', objects: [
      { type: 'Circle', name: 'Mark', left: W / 2 - r, top: H / 2 - r, radius: r, fill: dark, originX: 'left', originY: 'top' },
      { type: 'Circle', name: 'Mark', left: W / 2 - r * 0.86, top: H / 2 - r * 0.86, radius: r * 0.86, fill: '', stroke: acc, strokeWidth: S * 0.012, originX: 'left', originY: 'top' },
      { type: 'Textbox', name: 'Initials', left: W / 2 - r, top: H / 2 - r * 0.42, width: r * 2, text: ini, textAlign: 'center', fontSize: r * (ini.length > 1 ? 0.78 : 1), fontFamily: nameObj.fontFamily || 'Poppins', fontWeight: nameObj.fontWeight || 700, fill: '#FFFFFF', originX: 'left', originY: 'top' }] };
  }
  // When the AI can't change the words: the biggest text becomes the post's first line and the next biggest the rest;
  // the business name, phone, handles, address and prices stay as they are.
  // ✏️ Each post's own words in the chosen design, placed the way a designer would: the headline gets line 1 and is
  // sized to fit the space the old headline had (a longer headline never runs into what's below), the subtitle gets
  // line 2 (or goes when there's none), a 3rd line goes in the badge; a badge that would repeat the headline goes, with
  // its pill. The business name, phone, handles, address, prices and logo stay exactly as they are.
  var measureCtx = null;
  function linesOf(text, o, fs) {
    measureCtx = measureCtx || document.createElement('canvas').getContext('2d');
    measureCtx.font = (o.fontStyle && o.fontStyle !== 'normal' ? o.fontStyle + ' ' : '') + (o.fontWeight || 400) + ' ' + fs + 'px "' + (o.fontFamily || 'Poppins') + '", sans-serif';
    var w = Math.max(10, (o.width || 300)), n = 0;
    String(text || '').split('\n').forEach(function (para) {
      var line = '', words = para.split(/\s+/).filter(Boolean); n++;
      words.forEach(function (wd) { var t = line ? line + ' ' + wd : wd; if (measureCtx.measureText(t).width > w && line) { n++; line = wd; } else line = t; });
    });
    return Math.max(1, n);
  }
  function fitInto(o, text, origText) {
    var fs0 = o.fontSize || 40, maxH = linesOf(origText, o, fs0) * fs0 * 1.02, fs = fs0;
    o.text = text; o.styles = {}; // the old words' letter styles don't belong to the new words (they made odd letters)
    while (linesOf(text, o, fs) * fs > maxH && fs > fs0 * 0.55) fs = Math.round(fs * 0.94 * 10) / 10;
    o.fontSize = fs;
  }
  var norm = function (t) { return String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, ''); };
  /** Splits one line into a headline and a short highlight for the badge, or null. Only at a natural break. */
  function splitHighlight(line) {
    var t = String(line || '').trim(), m, ok = function (h, x) { h = h.trim().replace(/[:,;\-–]+$/, '').trim(); x = x.trim().replace(/^[:,;\-–]+/, '').trim(); return h.split(/\s+/).length >= 2 && x && x.split(/\s+/).length <= 6 && x.length <= 34 ? [h, x] : null; };
    if ((m = /^(.+?):\s*(.+)$/.exec(t))) return ok(m[1], m[2]);
    if ((m = /^(.+),\s*([^,]+)$/.exec(t))) return ok(m[1], m[2]);
    if ((m = /^(.+?)\s+((?:₦|N\d|\d)[^]*)$/.exec(t))) return ok(m[1], m[2]);
    return null;
  }
  function swapWords(data, words, others) {
    var dd = JSON.parse(JSON.stringify(data)), lines = String(words || '').split(/\n+/).map(function (x) { return x.trim(); }).filter(Boolean);
    var objs = dd.objects || [], isText = function (o) { return /text/i.test(o.type || ''); };
    var keep = /business|name|phone|contact|handle|social|address|price|logo|web|email|tag ?line|footer/i;
    var texts = objs.filter(function (o) { return isText(o) && !keep.test(o.name || '') && String(o.text || '').trim(); });
    if (!texts.length || !lines.length) return dd;
    var size = function (o) { return (o.fontSize || 0) * (o.scaleY || 1); };
    var head = texts.slice().sort(function (a, b) { return size(b) - size(a); })[0];
    var rest = texts.filter(function (o) { return o !== head; });
    // The badge may be named like a price ("Price badge"): look for it among all words, but never the contact lines.
    var badge = objs.filter(function (o) { return isText(o) && o !== head && /badge|offer|button|pill|cta|sticker|ribbon|price|circle|burst/i.test(o.name || '') && !/business|phone|contact|handle|social|address|logo|web|email|footer/i.test(o.name || '') && String(o.text || '').trim(); })[0];
    // 🟢 Keep the chosen design's circle: a post with one line puts its highlight in it, like a designer would
    // ("Weekend offer" + circle "10% off all cakes"; "Open Monday to Saturday" + circle "8am to 8pm"). No highlight, no circle.
    if (badge && lines.length === 1 && !/[\n]/.test(words || '')) { var hl = splitHighlight(lines[0]); if (hl) lines = [hl[0], '', hl[1]]; }
    var below = rest.filter(function (o) { return o !== badge && (o.top || 0) > (head.top || 0); }).sort(function (a, b) { return (a.top || 0) - (b.top || 0); });
    var sub = below[0];
    head.__orig = head.text; head.__fs0 = head.fontSize; if (badge) badge.__fs0 = badge.fontSize;
    fitInto(head, lines[0], head.text);
    if (sub) { if (lines[1]) fitInto(sub, lines[1], sub.text); else objs.splice(objs.indexOf(sub), 1); }
    if (badge) {
      if (lines[2]) fitInto(badge, lines[2], badge.text);
      else if ([lines[0], lines[1]].some(function (l) { return l && (norm(l).indexOf(norm(badge.text)) >= 0 || norm(badge.text).indexOf(norm(l)) >= 0); })) {
        // The badge would say what the headline already says: it goes, with the pill behind it.
        var bx = (badge.left || 0) + (badge.width || 0) * (badge.scaleX || 1) / 2, by = (badge.top || 0) + (badge.height || 0) * (badge.scaleY || 1) / 2;
        objs.filter(function (o) { return !isText(o) && !o.slot && !/background|photo|logo/i.test(o.name || '') && (o.left || 0) <= bx && bx <= (o.left || 0) + (o.width || 0) * (o.scaleX || 1) && (o.top || 0) <= by && by <= (o.top || 0) + (o.height || 0) * (o.scaleY || 1) && (o.width || 0) * (o.scaleX || 1) < (bg0(objs).width || 1080) * 0.9; })
          .forEach(function (o) { objs.splice(objs.indexOf(o), 1); });
        objs.splice(objs.indexOf(badge), 1);
      }
    }
    // Any other text that repeats this post's words, or carries ANOTHER post's message (left from the chosen design),
    // goes, with the pill behind it: each post says only its own thing.
    var CW = (bg0(objs).width || 1080) * (bg0(objs).scaleX || 1), CH = (bg0(objs).height || 1350) * (bg0(objs).scaleY || 1);
    var mine = lines.map(norm).filter(Boolean), theirs = (others || []).map(function (w) { return String(w || '').split(/\n+/).map(norm).filter(function (x) { return x.length > 5; }); }).reduce(function (a, b) { return a.concat(b); }, []);
    var same = function (a, b) { return a && b && (a === b || (a.length > 8 && b.length > 8 && (a.indexOf(b) >= 0 || b.indexOf(a) >= 0))); };
    var dropWith = function (o, maxArea) {
      var bx = (o.left || 0) + (o.width || 0) * (o.scaleX || 1) / 2, by = (o.top || 0) + (o.height || (o.fontSize || 20) * 1.2) * (o.scaleY || 1) / 2;
      objs.filter(function (s) { return !isText(s) && !s.slot && s !== bg0(objs) && !/background|photo|logo|image/i.test((s.name || '') + ' ' + (s.type || '')) && (s.left || 0) <= bx && bx <= (s.left || 0) + (s.width || 0) * (s.scaleX || 1) && (s.top || 0) <= by && by <= (s.top || 0) + (s.height || 0) * (s.scaleY || 1) && (s.width || 0) * (s.scaleX || 1) * (s.height || 0) * (s.scaleY || 1) < CW * CH * maxArea; })
        .forEach(function (s) { objs.splice(objs.indexOf(s), 1); });
      if (objs.indexOf(o) >= 0) objs.splice(objs.indexOf(o), 1);
    };
    // Judged by what a box SAYS, not its name (a badge may be called "Price badge"): only the business name, phone,
    // handles, emails and addresses are never touched here.
    var contactish = function (o) { return /business|phone|contact|handle|social|address|logo|web|email|footer/i.test(o.name || '') || /\d{3}[\s-]?\d{3}[\s-]?\d{4}|@\w|\.com|\bng\b/i.test(String(o.text || '')); };
    objs.filter(function (o) { return isText(o) && o !== head && !(o === sub && lines[1]) && !(o === badge && lines[2]) && !contactish(o) && String(o.text || '').trim(); }).forEach(function (o) {
      var t = norm(o.text);
      if (mine.some(function (l) { return same(l, t); }) || theirs.some(function (l) { return same(l, t) && !mine.some(function (m) { return same(m, t); }); })) dropWith(o, 0.12);
    });
    // The footer (business name, phone, handle) stays the same on every post, even on the post that is the phone number:
    // one look for the whole set. Taking a line out of it broke the Instagram icon and made that post look different.
    // ⚖️ Lay the post out like its chosen design: each text keeps the style and size of its place (the headline is not
    // blown up), the kept pieces (headline + its little rule, subtitle, circle) keep their order and are stacked with
    // even spacing, centred between the business name and the photos, never touching the photos or the corner dots.
    measureCtx = measureCtx || document.createElement('canvas').getContext('2d');
    var lh = function (o) { return o.lineHeight || 1.16; };
    var hOf = function (o) { return isText(o) ? linesOf(o.text, o, o.fontSize || 20) * (o.fontSize || 20) * lh(o) * 1.13 * (o.scaleY || 1) : (o.height || 0) * (o.scaleY || 1); }; // the editor's line box is 1.13× the font size
    var wOf = function (o) { return (o.width || 0) * (o.scaleX || 1); };
    // Boxes as drawn: a photo is placed from its centre (originX/Y 'center'), text usually from its top-left corner.
    var oxk = function (o) { return o.originX === 'center' ? 0.5 : o.originX === 'right' ? 1 : 0; }, oyk = function (o) { return o.originY === 'center' ? 0.5 : o.originY === 'bottom' ? 1 : 0; };
    var topOf = function (o) { return (o.top || 0) - hOf(o) * oyk(o); }, leftOf = function (o) { return (o.left || 0) - wOf(o) * oxk(o); };
    var bottomOf = function (o) { return topOf(o) + hOf(o); };
    var widestAt = function (o, txt, f) { measureCtx.font = (o.fontWeight || 400) + ' ' + f + 'px "' + (o.fontFamily || 'Poppins') + '", sans-serif'; var w = 0, line = '', mw = (o.width || 300);
      String(txt || '').split('\n').forEach(function (para) { line = ''; para.split(/\s+/).forEach(function (wd) { var t2 = line ? line + ' ' + wd : wd; if (measureCtx.measureText(t2).width > mw && line) { w = Math.max(w, measureCtx.measureText(line).width); line = wd; } else line = t2; }); w = Math.max(w, measureCtx.measureText(line).width); }); return w; };
    var center = function (o) { return { x: leftOf(o) + wOf(o) / 2, y: topOf(o) + hOf(o) / 2 }; };
    var inside = function (s, pt) { return leftOf(s) <= pt.x && pt.x <= leftOf(s) + wOf(s) && topOf(s) <= pt.y && pt.y <= topOf(s) + hOf(s); };
    var shapeOf = function (t) { var c = center(t); return objs.filter(function (s) { return !isText(s) && s !== bg0(objs) && !s.slot && !/photo|image|logo|background/i.test((s.name || '') + (s.type || '')) && inside(s, c) && wOf(s) < CW * 0.9; }); };
    // The headline: its own size or smaller; it may grow a little (≤ 1.15×) only if it stays on as many lines and no wider
    // than the chosen design's headline, and it never ends with one word alone on a line.
    var headLines0 = Math.max(1, linesOf(head.__orig || '', head, head.__fs0 || head.fontSize || 40)), headW0 = head.__orig ? widestAt(head, head.__orig, head.__fs0) : wOf(head);
    var pill = badge && lines[2] && objs.indexOf(badge) >= 0 ? shapeOf(badge).sort(function (a, b) { return wOf(a) * hOf(a) - wOf(b) * hOf(b); })[0] : null;
    // The pieces to stack, top to bottom; the corner dots and the photos stay where they are.
    var U = Math.max.apply(null, [0].concat(objs.filter(function (o) { return isText(o) && o !== head && topOf(o) < topOf(head) && keep.test(o.name || '') || (isText(o) && bottomOf(o) < topOf(head) && /business|name|logo/i.test(o.name || '')); }).map(bottomOf)));
    var photoTop = Math.min.apply(null, [CH * 0.86].concat(objs.filter(function (o) { return o !== bg0(objs) && !isText(o) && topOf(o) > topOf(head) - 2 && (o.slot || /image/i.test(o.type || '') || /photo|image|collage|grid|picture/i.test(o.name || '') || (wOf(o) * hOf(o) > CW * CH * 0.04 && !(pill && o === pill))); }).map(topOf)));
    // ⚫ Corner decorations (dots…) beside the top: the headline keeps clear of them sideways, like in the chosen design,
    // so it can stay big and close under the business name instead of being pushed down below them.
    var decoSide = objs.filter(function (o) { return !isText(o) && o !== bg0(objs) && !o.slot && !/photo|image|logo|background/i.test((o.name || '') + ' ' + (o.type || '')) && topOf(o) < photoTop && wOf(o) * hOf(o) < CW * CH * 0.03 && Math.abs(center(o).x - CW / 2) > CW * 0.18; });
    var halfSafe = Math.min.apply(null, [Infinity].concat(decoSide.map(function (o) { return center(o).x > CW / 2 ? leftOf(o) - CW / 2 : CW / 2 - (leftOf(o) + wOf(o)); }))) - CW * 0.025;
    if (isFinite(halfSafe) && halfSafe > CW * 0.22) headW0 = Math.min(headW0, 2 * halfSafe / (head.scaleX || 1));
    var alone = !(badge && lines[2] && objs.indexOf(badge) >= 0) && !(sub && lines[1] && objs.indexOf(sub) >= 0);
    var widow = function (f) { if (linesOf(head.text, head, f) < 2) return false; measureCtx.font = (head.fontWeight || 400) + ' ' + f + 'px "' + (head.fontFamily || 'Poppins') + '", sans-serif'; var line = ''; String(head.text).split(/\s+/).forEach(function (wd) { var t2 = line ? line + ' ' + wd : wd; if (measureCtx.measureText(t2).width > (head.width || 300) && line) line = wd; else line = t2; }); return line.split(/\s+/).length === 1; };
    // Alone on the post (no circle, no subtitle) the headline is the hero: up to 1.7× on up to 2 balanced lines.
    // With a circle: up to 1.45×, same lines as the chosen design. Never wider than the chosen design's headline (the dots).
    var maxL = alone ? Math.max(headLines0, 2) : headLines0, maxF = (head.__fs0 || head.fontSize || 40) * (alone ? 1.7 : 1.45);
    var fsH = head.fontSize || 40, w0 = head.width, best = 0, bestW = w0, lh0 = head.lineHeight || 1.16;
    var oneLine = function (f) { measureCtx.font = (head.fontWeight || 400) + ' ' + f + 'px "' + (head.fontFamily || 'Poppins') + '", sans-serif'; return measureCtx.measureText(String(head.text).replace(/\s+/g, ' ')).width; };
    var longestWord = function (f) { measureCtx.font = (head.fontWeight || 400) + ' ' + f + 'px "' + (head.fontFamily || 'Poppins') + '", sans-serif'; return Math.max.apply(null, String(head.text).split(/\s+/).map(function (x) { return measureCtx.measureText(x).width; })); };
    // Room for the headline: the space above the photos less the other pieces, the gaps and a clear margin.
    var others = (pill ? hOf(pill) : 0) + (sub && lines[1] && objs.indexOf(sub) >= 0 ? hOf(sub) : 0) + 20;
    var scriptF = /script|vibes|allura|dancing|pinyon|parisienne|sacramento|satisfy|cookie|tangerine/i.test(head.fontFamily || '');
    var fits = function (f, nl) { var l = nl > 1 ? Math.min(lh0, scriptF ? 0.9 : 1.02) : lh0; var sy = head.scaleY || 1; return nl * f * l * 1.13 * sy + (pill || (sub && lines[1]) ? others + f * sy * 0.45 * 1.4 : 0) <= (photoTop - U) - CH * 0.09; }; // a stretched text box (scaleY) is that much taller
    for (var f = Math.round((head.fontSize || 40) * 0.55); f <= maxF; f = Math.round(f * 1.03 * 10) / 10) {
      if (!fits(f, 1)) break;
      // One line, as wide as the chosen headline at most…
      head.width = w0; if (linesOf(head.text, head, f) <= headLines0 && widestAt(head, head.text, f) <= headW0 * 1.02 && !widow(f)) { if (f > best) { best = f; bestW = w0; } continue; }
      // …or (alone) two balanced lines: the box is narrowed to about half the line, so the words split evenly.
      if (maxL < 2) continue;
      // The narrowest box (from half the line, widening step by step) that splits the words into 2 even lines.
      var bw0 = Math.max(longestWord(f), oneLine(f) / 2 * 1.05); if (bw0 > headW0 * 1.02) break;
      for (var bw = bw0; bw <= headW0 * 1.02; bw *= 1.04) { head.width = bw; if (linesOf(head.text, head, f) <= 2 && !widow(f)) { if (fits(f, 2) && f > best) { best = f; bestW = bw; } break; } }
    }
    if (!best) { best = fsH; bestW = w0; }
    head.width = bestW; head.left = (head.left || 0) + (w0 - bestW) * (head.scaleX || 1) * (0.5 - oxk(head)); fsH = best;
    // Two lines of a script font: tighter leading, as a designer would set it.
    if (linesOf(head.text, head, fsH) > 1 && linesOf(head.text, head, fsH) > headLines0) head.lineHeight = Math.min(lh0, /script|vibes|allura|dancing|pinyon|parisienne|sacramento|satisfy|cookie|tangerine/i.test(head.fontFamily || '') ? 0.9 : 1.02); // (the same leading the room check used)
    head.fontSize = fsH;
    // The circle's words fill the circle like in the chosen design (bigger, at most 2 lines), centred in it.
    if (pill) { var bf = badge.fontSize || 20, bmax = (badge.__fs0 || bf) * 1.6; while (true) { var nb = Math.round(bf * 1.04 * 10) / 10; if (nb > bmax) break; var o2 = { width: Math.min(badge.width || 300, wOf(pill) * 0.84 / (badge.scaleX || 1)), fontFamily: badge.fontFamily, fontWeight: badge.fontWeight }; var nl = linesOf(badge.text, o2, nb); if (nl > 2 || nl * nb * lh(badge) > hOf(pill) * 0.74 || widestAt(o2, badge.text, nb) > o2.width) break; bf = nb; }
      badge.fontSize = bf; badge.width = Math.min(badge.width || 300, wOf(pill) * 0.84 / (badge.scaleX || 1)); badge.textAlign = 'center'; badge.originX = 'left'; badge.originY = 'top';
      badge.left = leftOf(pill) + (wOf(pill) - wOf(badge)) / 2; badge.top = topOf(pill) + (hOf(pill) - hOf(badge)) / 2; }
    var rule = objs.filter(function (o) { return !isText(o) && o !== bg0(objs) && !o.slot && hOf(o) < 30 && wOf(o) < CW * 0.5 && Math.abs(center(o).x - CW / 2) < CW * 0.2 && topOf(o) >= topOf(head) && topOf(o) < photoTop && !/photo|image|logo/i.test((o.name || '') + (o.type || '')); });
    var units = [{ m: [head], g: 0 }].concat(rule.length ? [{ m: rule, g: 0.5 }] : []).concat(sub && lines[1] && objs.indexOf(sub) >= 0 ? [{ m: [sub], g: 0.5 }] : []).concat(pill ? [{ m: [pill, badge], g: 0.7 }] : []);
    head.sirRole = 'head'; units.forEach(function (u) { u.m.forEach(function (o) { if (o !== head) o.sirRole = 'stack'; }); });
    units.forEach(function (u) { u.top = Math.min.apply(null, u.m.map(topOf)); u.h = Math.max.apply(null, u.m.map(bottomOf)) - u.top; });
    var unitGap = (head.fontSize || 40) * (head.scaleY || 1) * 0.45, avail = photoTop - U - CH * 0.08;
    var totalH = units.reduce(function (s, u, i) { return s + u.h + (i ? unitGap * (u.g || 0.5) * 2 : 0); }, 0);
    if (totalH > avail) { var k = Math.max(0.3, (avail - units.reduce(function (s, u) { return s + u.h; }, 0)) / Math.max(1, totalH - units.reduce(function (s, u) { return s + u.h; }, 0))); unitGap *= k; totalH = units.reduce(function (s, u, i) { return s + u.h + (i ? unitGap * (u.g || 0.5) * 2 : 0); }, 0); }
    var y = U + CH * 0.03 + Math.max(0, (avail - totalH) / 2);
    units.forEach(function (u, i) { if (i) y += unitGap * (u.g || 0.5) * 2; var dy = y - u.top; u.m.forEach(function (o) { o.top = (o.top || 0) + dy; }); y += u.h; });
    // Nothing runs off the edge: a box wider than the page is brought inside it, and a word too long for its box shrinks.
    objs.filter(isText).forEach(function (o) {
      var sx = o.scaleX || 1, w = (o.width || 0) * sx;
      if (w > CW * 0.96) { o.width = CW * 0.92 / sx; w = o.width * sx; }
      if ((o.left || 0) < CW * 0.02) o.left = CW * 0.04; if ((o.left || 0) + w > CW * 0.98) o.left = Math.max(CW * 0.04, CW * 0.96 - w);
      measureCtx = measureCtx || document.createElement('canvas').getContext('2d');
      var fs = o.fontSize || 20, longest = function () { measureCtx.font = (o.fontWeight || 400) + ' ' + fs + 'px "' + (o.fontFamily || 'Poppins') + '", sans-serif'; return Math.max.apply(null, String(o.text || '').split(/\s+/).map(function (x) { return measureCtx.measureText(x).width; })); };
      while (longest() > (o.width || 300) && fs > 8) fs = Math.round(fs * 0.94 * 10) / 10; o.fontSize = fs;
    });
    objs.forEach(function (o) { delete o.__orig; delete o.__fs0; delete o.__w; });
    return dd;
  }
  function bg0(objs) { return objs[0] || {}; }
  function settlePost(dd2, W, H, tries) {
        var E = window.SirEditor;
        tries = tries || 0; if (!E.measureDesign) return Promise.resolve(dd2);
        return E.measureDesign(dd2).then(function (ms) {
          var bgm = ms.filter(function (m) { return m.name === 'Background'; })[0] || ms[0], CH2 = bgm ? bgm.rect.height : H;
          var stack = ms.map(function (m, k) { return { m: m, k: k }; }).filter(function (x) { return x.m.role === 'head' || x.m.role === 'stack'; }); if (!stack.length) return dd2;
          var sTop = Math.min.apply(null, stack.map(function (x) { return x.m.rect.top; })), sBot = Math.max.apply(null, stack.map(function (x) { return x.m.rect.top + x.m.rect.height; }));
          var photos = ms.filter(function (m) { return m !== bgm && !m.role && !m.text && m.rect.top > sTop && (m.slot || /image/i.test(m.type) || /photo|image|collage|grid|picture/i.test(m.name) || m.rect.width * m.rect.height > (bgm ? bgm.rect.width : W) * CH2 * 0.04); });
          if (!photos.length) return dd2;
          var pTop = Math.min.apply(null, photos.map(function (m) { return m.rect.top; })), need = CH2 * 0.035;
          // What's above the block (the business name): the block never goes over it.
          var above = ms.filter(function (m) { return m.text && !m.role && m.rect.top + m.rect.height <= sTop + 2; }), U2 = above.length ? Math.max.apply(null, above.map(function (m) { return m.rect.top + m.rect.height; })) : 0;
          // Corner decorations (dots, stars…) where the words really reach count as "above" too: the block starts under them.
          var inkL = Math.min.apply(null, stack.map(function (x) { return x.m.ink ? x.m.ink.left : x.m.rect.left; })), inkR = Math.max.apply(null, stack.map(function (x) { return x.m.ink ? x.m.ink.right : x.m.rect.left + x.m.rect.width; }));
          ms.forEach(function (m) { if (m === bgm || m.role || m.text || photos.indexOf(m) >= 0) return; var r2 = m.rect; if (r2.width * r2.height > (bgm ? bgm.rect.width : W) * CH2 * 0.03 || r2.top >= pTop) return;
            if (r2.left < inkR + 12 && r2.left + r2.width > inkL - 12 && r2.top + r2.height > U2) U2 = Math.max(U2, r2.top + r2.height + 6); });
          var hS = sBot - sTop, room = pTop - U2 - need * 2;
          if (hS <= room) {
            // It fits: the whole block is centred between the business name and the photos (as measured, not guessed).
            var dy = U2 + need + (room - hS) / 2 - sTop;
            if (Math.abs(dy) > 1) stack.forEach(function (x) { dd2.objects[x.k].top = (dd2.objects[x.k].top || 0) + dy; });
            return dd2;
          }
          if (tries > 6) return dd2;
          // It doesn't fit: the headline gets smaller by what's missing, and what's under it moves up with it.
          var hk = stack.filter(function (x) { return x.m.role === 'head'; })[0]; if (!hk) return dd2;
          var ho = dd2.objects[hk.k], hh = hk.m.rect.height, f = Math.max(0.75, (hh - (hS - room) * 1.1) / hh);
          ho.fontSize = Math.round((ho.fontSize || 40) * f * 10) / 10;
          var lift = hh * (1 - f); stack.forEach(function (x) { if (x.k !== hk.k && x.m.rect.top >= hk.m.rect.top + hh * 0.5) dd2.objects[x.k].top = (dd2.objects[x.k].top || 0) - lift; });
          return settlePost(dd2, W, H, tries + 1);
        });
      }
  function cleanRoles(dd2) { (dd2.objects || []).forEach(function (o) { delete o.sirRole; }); return dd2; }
  /** 📱 One post of a set laid out exactly as its file is made (its words, the designer rules, measured), for the videos. */
  function layPost(data, size, list, i) {
    var E = window.SirEditor, Z = E.SIZES[size] || {}, bg = (data.objects || [])[0] || {}, W = Z.w || Math.round((bg.width || 1080) * (bg.scaleX || 1)), H = Z.h || Math.round((bg.height || 1080) * (bg.scaleY || 1));
    var words = (list || [])[i]; if (!words) return Promise.resolve(data);
    var pd = swapWords(data, words, list.filter(function (x, k) { return k !== i; }));
    return settlePost(pd, W, H).then(function () { return cleanRoles(pd); });
  }
  function makePackage(F, kind, part, d, step) {
    var E = window.SirEditor, Z = E.SIZES[d.size] || {}, bg = (d.data.objects || [])[0] || {}, W = Z.w || Math.round((bg.width || 1080) * (bg.scaleX || 1)), H = Z.h || Math.round((bg.height || 1080) * (bg.scaleY || 1));
    var put = function (pkg, b64, ext, keep) { step('📦 ' + pkg.replace(/-/g, ' ') + '…'); return F.addPkg(part, pkg, b64, ext, keep ? d.data : null, keep ? d.size : '', keep ? d.back : null); };
    if (kind === 'card') {
      return Promise.all([E.renderImage(d.data, W, H, Math.max(W, H)), d.back ? E.renderImage(d.back, W, H, Math.max(W, H)) : null]).then(function (bs) {
        return put('front', bs[0], 'jpg', true).then(function () { return bs[1] ? put('back', bs[1], 'jpg') : null; })
          .then(function () { return Promise.all(bs.filter(Boolean).map(function (b) { return canvasOf(b); })); })
          .then(function (cs) { var mm = Z.mm || [88.9, 50.8]; return pdfOf(cs.map(function (c) { return withBleed(c, mm[0], 3).c; }), mm[0] + 6, mm[1] + 6); })
          .then(function (pdf) { return put('print-pdf', pdf, 'pdf'); });
      });
    }
    if (kind === 'logo') {
      return E.renderImage(d.data, W, H, 1600, null, { transparent: true }).then(function (b) { return canvasOf(b, 'image/png'); }).then(function (lc) {
        var white = recolor(lc, [255, 255, 255]), black = recolor(lc, [17, 17, 17]);
        var bgc = typeof bg.fill === 'string' && bg.fill && !/^#?f{3,6}$/i.test(bg.fill.replace('#', '')) ? bg.fill : '#FFFFFF';
        return put('logo', b64of(lc, true), 'png', true).then(function () { return put('logo-white', b64of(white, true), 'png'); })
          .then(function () { return put('logo-black', b64of(black, true), 'png'); })
          .then(function () { return E.renderImage(iconData(d.data, W, H, F.biz), W, H, 1024, null, { transparent: true }); })
          .then(function (ib) { return put('icon', ib, 'png'); })
          .then(function () { return put('profile', b64of(padTo(lc, 1080, 1080, bgc, 0.72)), 'jpg'); })
          .then(function () { return d.kit ? put('brand-sheet', b64of(brandSheet(F.biz || '', lc, white, d.data)), 'jpg') : null; });
      });
    }
    if (kind === 'letterhead') {
      return E.renderImage(d.data, W, H, Math.max(W, H)).then(function (b) { return put('letterhead', b, 'jpg', true).then(function () { return canvasOf(b); }).then(function (c) { return pdfOf([c], 210, 297); }).then(function (pdf) { return put('letterhead-pdf', pdf, 'pdf'); }); });
    }
    if (kind === 'social' || kind === 'menu') {
      var main = kind === 'social' ? 'post' : 'menu';
      return E.renderImage(d.data, W, H, 1600).then(function (b) {
        return put(main, b, 'jpg', true).then(function () {
          if (kind === 'menu') return canvasOf(b).then(function (c) { var mm = Z.mm || [210, 297]; return pdfOf([c], mm[0], mm[1]); }).then(function (pdf) { return put('menu-pdf', pdf, 'pdf'); });
          return E.shapeDesign(d.data, 1).then(function (st) { return st ? E.renderImage(st.data, st.width, st.height, 1080) : canvasOf(b).then(function (c) { return b64of(padTo(c, 1080, 1080, typeof bg.fill === 'string' ? bg.fill : '#FFFFFF', 0.92)); }); }).then(function (sq) { return put('square', sq, 'jpg'); });
        }).then(function () { return E.statusDesign(d.data); }).then(function (st) {
          if (st && st.height / st.width > 1.7) return E.renderImage(st.data, st.width, st.height, 1920);
          return canvasOf(b).then(function (c) { return b64of(padTo(c, 1080, 1920, typeof bg.fill === 'string' ? bg.fill : '#FFFFFF', 0.94)); });
        }).then(function (sb) { return put('status', sb, 'jpg'); });
      });
    }
    // 📱 5 posts: the chosen design with each post's own words (the AI changes only the words), each with its status version.
    if (kind === 'posts' || kind === 'season') {
      var list = (d.posts || []).map(function (x) { return String(x || '').trim(); }), many = kind === 'posts' ? 5 : (d.names || []).length || list.length, key = kind === 'posts' ? 'post-' : 'design-';
      if (list.filter(Boolean).length < many) return Promise.reject(new Error('Fill in the words for every design first.'));
      // The words each post is made with, kept on the order: the check reads every post against its own words.
      F.postsWords && F.postsWords(part, list.slice(0, many));
      // The design's fonts are loaded first: words are measured in their real font (post 1 was measured in a stand-in
      // font while the script font was still loading, so its headline came out the wrong size and touched the photos).
      var fontsReady = (function () {
        if (!document.fonts || !document.fonts.load) return Promise.resolve();
        var want = {}; (d.data.objects || []).forEach(function (o) { if (/text/i.test(o.type || '') && o.fontFamily) want[(o.fontStyle || 'normal') + ' ' + (o.fontWeight || 400) + ' 60px "' + o.fontFamily + '"'] = String(o.text || 'Aa'); });
        return Promise.race([Promise.all(Object.keys(want).map(function (f) { return document.fonts.load(f, want[f] + list.join(' ')).catch(function () {}); })), new Promise(function (ok) { setTimeout(ok, 6000); })]);
      })();
      // 📏 The real check: the design is drawn and measured as the editor draws it. If the headline, circle and the rest
      // come closer than a clear margin to the photos, the headline gets smaller (and what's under it moves up) until
      // they don't. Estimates of text size can be off; this can't.
      var settle = function (dd2) { return settlePost(dd2, W, H); };
      var clean = function (dd2) { (dd2.objects || []).forEach(function (o) { delete o.sirRole; }); };
      // ✨ Fix all can ask for only the posts that have a problem: the others (and their status versions) are left as they are.
      var only = Array.isArray(d.only) && d.only.length ? d.only : null;
      return list.slice(0, many).reduce(function (p, words, i) {
        if (only && only.indexOf(i + 1) < 0) return p;
        return p.then(function () { return fontsReady; }).then(function () {
          step('✏️ Design ' + (i + 1) + ': putting its words in…');
          return { data: swapWords(d.data, words, list.slice(0, many).filter(function (x, k) { return k !== i; })) };
        }).then(function (rr) {
          var pd = rr && rr.data ? rr.data : d.data;
          return settle(pd).then(function () { return E.renderImage(pd, W, H, 1600); }).then(function (b) { return F.addPkg(part, key + (i + 1), b, 'jpg', i === 0 ? d.data : null, i === 0 ? d.size : ''); }) // the chosen design is kept as the base: every remake starts from it
            .then(function () { step('📱 Design ' + (i + 1) + ': status version…'); return E.statusDesign(pd); })
            .then(function (st) { return st ? settle(st.data).then(function () { return st; }) : st; })
            .then(function (st) { if (st) clean(st.data); clean(pd); return st; })
            .then(function (st) { return st && st.height / st.width > 1.7 ? E.renderImage(st.data, st.width, st.height, 1920) : E.renderImage(pd, W, H, 1600).then(function (b) { return canvasOf(b).then(function (c) { return b64of(padTo(c, 1080, 1920, typeof bg.fill === 'string' ? bg.fill : '#FFFFFF', 0.94)); }); }); })
            .then(function (sb) { return F.addPkg(part, 'status-' + (i + 1), sb, 'jpg'); });
        });
      }, Promise.resolve());
    }
    // 💌 Invitation: the tall e-invite and the A5 print card of the same design, and its print PDF with bleed.
    if (kind === 'invite') {
      var tall = H / W > 1.7;
      return (tall ? Promise.resolve({ data: d.data, width: W, height: H }) : E.statusDesign(d.data)).then(function (st) {
        st = st || { data: d.data, width: W, height: H };
        return E.renderImage(st.data, st.width, st.height, 1920).then(function (b) { return put('e-invite', b, 'jpg', true); });
      }).then(function () { return d.size === 'a5' ? { data: d.data, width: W, height: H } : E.shapeDesign(d.data, 210 / 148); }).then(function (pc) {
        if (pc) return E.renderImage(pc.data, pc.width, pc.height, 1748);
        return E.renderImage(d.data, W, H, 1600).then(function (b) { return canvasOf(b).then(function (c) { return b64of(padTo(c, 1748, 2480, typeof bg.fill === 'string' ? bg.fill : '#FFFFFF', 0.92)); }); });
      }).then(function (cb) { return put('print-card', cb, 'jpg').then(function () { return canvasOf(cb); }); })
        .then(function (c) { return pdfOf([withBleed(c, 148, 3).c], 154, 216); }).then(function (pdf) { return put('print-pdf', pdf, 'pdf'); });
    }
    if (kind === 'custom') {
      return E.renderImage(d.data, W, H, Math.max(W, H)).then(function (b) { return put('design', b, 'jpg', true).then(function () { return canvasOf(b); }).then(function (c) { var mm = Z.mm || [W * 25.4 / 300, H * 25.4 / 300]; return pdfOf([c], mm[0], mm[1]); }).then(function (pdf) { return put('design-pdf', pdf, 'pdf'); }); });
    }
    return Promise.reject(new Error('This kind of design has no files list yet.'));
  }
  // What still stops sending: each part (and the animated parts' videos) not checked, changed after its check, or
  // with must-fix items left. [] = ready.
  function stepsReport(F) {
    var names = (F.finals && F.finals()) || [], vids = names.some(function (n) { return /\.mp4$/i.test(n); });
    var parts = F.parts && F.parts.length ? F.parts : [{ part: 'Flyer', kind: 'flyer', label: 'Pictures' }], jobs = [];
    parts.forEach(function (p) { jobs.push({ part: p.part, kind: p.kind, what: 'pictures', label: p.label || p.part }); });
    if (vids) parts.filter(function (p) { return /^(flyer|posts|invite|season)$/.test(p.kind) && p.anim !== false; }).forEach(function (p) { jobs.push({ part: p.part, kind: p.kind, what: 'videos', label: '🎬 Animation' + (parts.length > 1 ? ' (' + p.part + ')' : '') }); });
    return Promise.all(jobs.map(function (j) { return F.partGet(j.what, j.part).then(function (x) {
      var why = !x || !x.result ? 'not checked yet' : !x.fresh ? 'changed after its check' : x.result.counts.must ? x.result.counts.must + ' must-fix left' : '';
      return why ? Object.assign(j, { why: why }) : null;
    }); })).then(function (xs) { return xs.filter(Boolean); }).catch(function () { return [{ part: '', what: '', label: 'The checks', why: 'couldn’t be read; try again' }]; });
  }
  function stepsPassed(F) {
    var names = (F.finals && F.finals()) || [], vids = names.some(function (n) { return /\.mp4$/i.test(n); });
    // Every part of the order (from the studio): each one's files passed; the flyer's videos too when made.
    var parts = F.parts && F.parts.length ? F.parts : [{ part: 'Flyer', kind: 'flyer' }];
    var gets = parts.map(function (p) { return F.partGet('pictures', p.part); });
    // The parts that are animated: their videos passed too.
    if (vids) parts.filter(function (p) { return /^(flyer|posts|invite|season)$/.test(p.kind) && p.anim !== false; }).forEach(function (p) { gets.push(F.partGet('videos', p.part)); });
    return Promise.all(gets).then(function (xs) {
      return xs.every(function (x) { return x && x.fresh && x.result && !x.result.counts.must; });
    }).catch(function () { return false; });
  }
  function deliveryGate(r, verb) {
    return api('POST', { action: 'procheck_get', id: r.id }).then(function (j) {
      var x = j.result;
      if (x && !x.counts.must) return true;
      var why = !x ? 'This work hasn\u2019t had a Delivery check yet.' : 'The last Delivery check found ' + x.counts.must + ' must-fix problem' + (x.counts.must === 1 ? '' : 's') + ' (score ' + x.score + '/100).';
      if (window.confirm(why + '\n\nOpen the Delivery check now? (recommended)')) { proCheckView({ id: r.id, name: r.name }); return false; }
      return window.confirm((verb || 'Publish') + ' anyway, without fixing?');
    }).catch(function () { return true; });
  }
  function reqById(id) { return (state.requests || []).filter(function (x) { return x.id === id; })[0] || null; }
  // Leave the report to fix something, with a way back.
  function pcBackPill(o) {
    var old = document.querySelector('.pc-back'); if (old) old.remove();
    var b = el('button', { class: 'pc-back', type: 'button', text: '← Back to Delivery check', onclick: function () { b.remove(); proCheckView(o); } });
    document.body.appendChild(b);
  }
  function pcGo(o, f) {
    var r = reqById(o.id); if (!r) { setError('Open the job in Requests first.'); return; }
    if (f.go === 'form' || f.go === 'photos') { window.open(briefUrl(r), '_blank', 'noopener'); flash('Their project form opened in a new tab: change it, Save, then come back and tap Check again'); return; }
    document.body.classList.remove('printing', 'viewing'); $('print-area').innerHTML = '';
    pcBackPill(o);
    if (f.go === 'text') { editDraft(r); return; }
    if (f.go === 'wakit') { openWaKit(r, f.spot); return; }
    if (f.go === 'cv' && window.SirCV) { window.SirCV.open({ request: r, phone: waNumber(r.contact) || '', api: function (body) { return api('POST', body); } }); return; }
    if (f.go === 'desk' || f.go === 'cv') { state.deskOpen = r.id; state.filters = { q: String(r.contact || r.name), status: '', interest: '', due: false }; state.open[r.id] = true; setTab('requests');
      setTimeout(function () { var t = document.querySelector('.desk-block[open]') || document.querySelector('.desk-block'); if (t) { t.open = true; t.scrollIntoView({ behavior: 'smooth', block: 'start' }); } }, 400); return; }
    var key = f.go === 'golive' ? 'golive' : f.go === 'store' ? 'store' : 'brief';
    state.folds = state.folds || {}; state.folds[r.id + ':' + key] = true;
    state.filters = { q: String(r.contact || r.name), status: '', interest: '', due: false }; state.open[r.id] = true; setTab('requests');
    setTimeout(function () { var t = document.querySelector('[data-fold="' + r.id + ':' + key + '"]'); if (t) { t.open = true; t.scrollIntoView({ behavior: 'smooth', block: 'start' }); } }, 400);
  }
  function proCheckView(o) {
    var area = $('print-area'); area.innerHTML = ''; document.body.style.overflow = ''; // a studio closed underneath can leave the page locked
    document.body.classList.add('printing', 'viewing'); window.scrollTo(0, 0);
    var shut = function () { document.body.classList.remove('printing', 'viewing'); area.innerHTML = ''; };
    area.appendChild(el('button', { class: 'btn btn--navy admin-view-close', type: 'button', text: 'Close', onclick: shut }));
    var doc = el('div', { class: 'doc pc-doc' }); area.appendChild(doc);
    doc.appendChild(el('h1', { text: '🔍 Delivery check' + (o.name ? ': ' + o.name : o.url ? ': ' + o.url : '') }));
    var body = el('div'); doc.appendChild(body);
    function run() {
      body.innerHTML = ''; body.appendChild(el('p', { class: 'admin-hint', text: 'Checking every page, the live address and Google Lighthouse… (up to a minute)' }));
      api('POST', o.id ? { action: 'procheck', id: o.id, ticks: o.ticks, domain: o.domain } : { action: 'procheck_url', url: o.url }).then(function (j) { if (j.id) { o.id = j.id; o.name = j.name; } draw(j.result); })
        .catch(function (e) { body.innerHTML = ''; body.appendChild(el('p', { class: 'admin-error', text: e.message })); body.appendChild(el('button', { class: 'admin-btn', type: 'button', text: 'Try again', onclick: run })); });
    }
    function plainReport(x) {
      var out = ['Delivery check: ' + x.score + '/100 · ' + x.verdict, ''];
      x.findings.forEach(function (f) { out.push('[' + ({ must: 'MUST FIX', should: 'SHOULD FIX', tip: 'TIP' })[f.sev] + '] ' + f.area + ': ' + f.title); f.where.forEach(function (w) { out.push('  • ' + w); }); out.push('  Fix: ' + f.fix); if (f.place) out.push('  Where: ' + f.place); out.push(''); });
      return out.join('\n');
    }
    var fixedNotes = [];
    function pcFix(f, d, btn) {
      btn.disabled = true; btn.textContent = 'Fixing…';
      return api('POST', { action: 'procheck_fix', id: o.id, auto: f.auto }).then(function (j) {
        if (j.row) replaceRequest(j.row);
        if (j.fixed) d.classList.add('pc-done'); btn.replaceWith(el('p', { class: j.fixed ? 'pc-fixed' : 'pc-notfixed', text: (j.fixed ? '✓ ' : '⚠️ ') + j.note }));
        if (j.fixed) { fixedNotes.push(j.note); showFixedBar(); }
      }).catch(function (e) { btn.disabled = false; btn.textContent = 'Try again'; setError(e.message); });
    }
    var bar = el('div', { class: 'pc-bar', hidden: true }); doc.insertBefore(bar, body);
    function showFixedBar() {
      var r = reqById(o.id), live = r && r.hosting && r.hosting.publishedAt;
      bar.hidden = false; bar.innerHTML = '';
      bar.appendChild(el('p', { text: '✓ ' + fixedNotes.length + ' fixed. ' + (live ? 'Put the fixes on the live website, then check again.' : 'Check again to see the new score.') }));
      bar.appendChild(el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: live ? 'Update live site and check again' : 'Check again', onclick: function (e) {
        var b = e.currentTarget; b.disabled = true; b.textContent = live ? 'Updating the live site…' : 'Checking…';
        (live ? api('POST', { action: 'host_publish', id: o.id }) : Promise.resolve()).then(function (j) { if (j && j.row) replaceRequest(j.row); fixedNotes = []; bar.hidden = true; run(); })
          .catch(function (er) { b.disabled = false; b.textContent = 'Try again'; setError(er.message); });
      } }));
    }
    function draw(x) {
      body.innerHTML = '';
      if (!x) { body.appendChild(el('p', { text: 'Not checked yet.' })); body.appendChild(el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'Check now', onclick: run })); return; }
      var tone = x.counts.must ? 'is-due' : x.ready ? 'is-won' : 'is-new';
      body.appendChild(el('div', { class: 'pc-top' }, [el('span', { class: 'pc-score ' + tone, text: x.score + '/100' }), el('div', null, [el('p', { class: 'pc-verdict', text: x.verdict }),
        el('p', { class: 'admin-meta', text: x.counts.must + ' must fix · ' + x.counts.should + ' should fix · ' + x.counts.tip + (x.counts.tip === 1 ? ' tip · ' : ' tips · ') + x.counts.pass + ' passed · checked ' + when(x.at) })])]));
      // Setup services: the service's own steps to tick; domain orders: which domain.
      if (x.kind === 'work' && x.plan) {
        if (x.plan.domain) {
          var dom = el('input', { type: 'text', value: x.domain || '', placeholder: 'theirname.com.ng', 'aria-label': 'Their domain' });
          body.appendChild(el('div', { class: 'pc-dom' }, [field('Their domain', dom), el('button', { class: 'admin-btn', type: 'button', text: 'Check the domain', onclick: function () { o.domain = dom.value.trim(); o.ticks = x.ticks; run(); } })]));
        }
        if (x.plan.steps && x.plan.steps.length) {
          var tk = Object.assign({}, x.ticks || {});
          var lst = el('div', { class: 'pc-steps' }, [el('h2', { class: 'pc-h', text: 'Steps (tick each one when done)' })]);
          x.plan.steps.forEach(function (t, i) {
            var c = el('input', { type: 'checkbox' }); c.checked = Boolean(tk[i]);
            c.addEventListener('change', function () { if (c.checked) tk[i] = true; else delete tk[i]; });
            lst.appendChild(el('label', { class: 'pc-step' }, [c, el('span', { text: t })]));
          });
          lst.appendChild(el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'Save ticks and check again', onclick: function () { o.ticks = tk; o.domain = x.domain; run(); } }));
          body.appendChild(lst);
        }
      }
      var designMust = o.id ? x.findings.filter(function (f) { return f.sev === 'must' && /design/i.test(f.area || '') && !f.auto; }) : [];
      if (designMust.length > 1) body.appendChild(el('button', { class: 'admin-btn admin-btn--primary pc-all', type: 'button', text: '✨ Fix all ' + designMust.length + ' design problems on their design', onclick: function () {
        var rq = reqById(o.id); if (!rq) return; state.fixPrefill = { id: rq.id, text: designMust.map(function (f) { return (f.title + (f.fix ? ' → ' + f.fix : '')).replace(/\s+/g, ' ').trim(); }).join('\n') }; shut(); pcBackPill(o); openStudio(rq);
      } }));
      var autos = o.id ? x.findings.filter(function (f) { return f.auto; }) : [];
      if (autos.length > 1) body.appendChild(el('button', { class: 'admin-btn admin-btn--primary pc-all', type: 'button', text: '✨ Fix the ' + autos.length + ' automatic ones', onclick: function (e) {
        var b = e.currentTarget; b.disabled = true; b.textContent = 'Fixing…';
        var items = Array.prototype.slice.call(body.querySelectorAll('.pc-item')).filter(function (d) { return d._f && d._f.auto; });
        items.reduce(function (p, d) { return p.then(function () { var bt = d.querySelector('.pc-acts .admin-btn--primary'); return bt ? pcFix(d._f, d, bt) : null; }); }, Promise.resolve()).then(function () { b.remove(); });
      } }));
      body.appendChild(el('p', { class: 'admin-hint', text: 'Checked: ' + (x.kind === 'work' ? (x.pages.join(', ') || 'the order') : o.id ? 'every page we deliver (' + x.pages.length + ')' : x.pages.length + ' pages') + (x.kind === 'work' ? (x.ai ? ' · checked by AI against the order' : '') : (x.live ? ' + the live address ' + x.live : ' (no live address yet: security, speed and Google Lighthouse run once it\u2019s live)') + (x.ai ? ' · spelling by AI' : '')) + '.' }));
      if (x.lighthouse) body.appendChild(el('p', { class: 'pc-lh' }, Object.keys(x.lighthouse).map(function (k) { var v = x.lighthouse[k]; return el('span', { class: 'pc-chip ' + (v >= 90 ? 'is-won' : v >= 50 ? 'is-new' : 'is-due'), text: ({ performance: 'Mobile speed', accessibility: 'Accessibility', 'best-practices': 'Best practices', seo: 'SEO' })[k] + ' ' + v }); })));
      [['must', 'Must fix before delivery'], ['should', 'Should fix (professional finish)'], ['tip', 'Tips']].forEach(function (g) {
        var list = x.findings.filter(function (f) { return f.sev === g[0]; }); if (!list.length) return;
        body.appendChild(el('h2', { class: 'pc-h pc-h--' + g[0], text: g[1] + ' (' + list.length + ')' }));
        list.forEach(function (f) {
          var d = el('details', { class: 'pc-item pc-item--' + f.sev }, [el('summary', null, [el('span', { class: 'pc-area', text: f.area }), ' ' + f.title, f.auto && o.id ? el('span', { class: 'pc-tag', text: '✨ auto-fix' }) : null])]); d._f = f;
          if (f.where.length) d.appendChild(el('div', null, [el('b', { text: 'Where: ' }), el('ul', null, f.where.map(function (w) { return el('li', { text: w }); }))]));
          d.appendChild(el('p', null, [el('b', { text: 'How to fix: ' }), f.fix]));
          if (f.place) d.appendChild(el('p', { class: 'pc-place' }, [el('b', { text: 'Fix it in: ' }), f.place]));
          // Business details you can correct right here (hours, address, socials, phone): saved to the job.
          if (f.edit && o.id) {
            var inputs = {};
            var form = el('div', { class: 'pc-edit' });
            f.edit.forEach(function (fe) {
              var inp = fe.long ? el('textarea', { rows: 3 }) : el('input', { type: 'text', placeholder: fe.hint || '' }); inp.value = fe.value || ''; inputs[fe.key] = inp;
              form.appendChild(field(fe.label, inp));
            });
            form.appendChild(el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'Save', onclick: function (e) {
              var vals = {}; Object.keys(inputs).forEach(function (k) { vals[k] = inputs[k].value; });
              pcFix({ auto: { kind: 'details', values: vals } }, d, e.currentTarget);
            } }));
            d.appendChild(form);
          }
          var acts = el('div', { class: 'admin-actions pc-acts' });
          // 🎨 A design problem: the fix as words to copy, or one tap makes it on their chosen design in the studio.
          if (/design/i.test(f.area || '') && o.id && !f.auto) {
            var fixText = (f.title + (f.fix ? ' → ' + f.fix : '')).replace(/\s+/g, ' ').trim();
            acts.appendChild(el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: '✨ Fix it on their design', onclick: function () { var rq = reqById(o.id); if (!rq) return; state.fixPrefill = { id: rq.id, text: fixText }; shut(); pcBackPill(o); openStudio(rq); } }));
            acts.appendChild(el('button', { class: 'admin-btn', type: 'button', text: '📋 Copy the fix', onclick: function (e) { var bb = e.currentTarget; (navigator.clipboard ? navigator.clipboard.writeText(fixText) : Promise.reject()).then(function () { bb.textContent = '✅ Copied'; }).catch(function () { prompt('Copy this:', fixText); }); } }));
          }
          if (f.auto && o.id) acts.appendChild(el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: f.autoLabel || '✨ Fix it', onclick: function (e) { pcFix(f, d, e.currentTarget); } }));
          var rr = reqById(o.id), noForm = (f.go === 'form' || f.go === 'photos') && !(rr && rr.brief_token);
          if (f.go && f.go !== 'builder' && f.go !== 'host' && o.id && !noForm) acts.appendChild(el('button', { class: 'admin-btn', type: 'button', text: f.go === 'form' || f.go === 'photos' ? 'Open their form ↗' : 'Go there →', onclick: function () { pcGo(o, f); } }));
          if (acts.childNodes.length) d.appendChild(acts);
          body.appendChild(d);
        });
      });
      if (!x.findings.length) body.appendChild(el('p', { class: 'pc-verdict', text: '✅ Nothing to fix. Ready to deliver.' }));
      if (x.passes.length) body.appendChild(el('details', { class: 'pc-pass' }, [el('summary', { text: '✓ Passed (' + x.passes.length + ')' }), el('ul', null, x.passes.map(function (p) { return el('li', { text: p.area + ': ' + p.title }); }))]));
      body.appendChild(el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'Check again', onclick: run }),
        el('button', { class: 'admin-btn', type: 'button', text: 'Copy report', onclick: function (e) { copyText(plainReport(x), 'Report', e.currentTarget); } })]));
    }
    // A result older than the newest file (a fix, a new final, a new design) is out of date: it checks again by itself.
    function newestFile(id) { var rq = reqById(id), F2 = (rq && rq.desk && rq.desk.files) || {}; return [].concat(F2.final || [], F2.design || []).reduce(function (m, f) { return f.at && f.at > m ? f.at : m; }, ''); }
    if (o.id) api('POST', { action: 'procheck_get', id: o.id }).then(function (j) { var nf = newestFile(o.id); if (j.result && !(nf && j.result.at && nf > j.result.at)) draw(j.result); else run(); }).catch(run); else run();
  }
  // Any address (a prospect's site, or one of ours elsewhere): the same professional check.
  function proCheckUrlCard() {
    var url = el('input', { type: 'url', inputmode: 'url', placeholder: 'e.g. www.theirbusiness.com.ng', 'aria-label': 'Website address' });
    return el('section', { class: 'admin-card' }, [el('h3', { text: '🔍 Professional website check (any address)' }),
      el('p', { class: 'admin-hint', text: 'The same check as Delivery check: content, SEO, phones and speed, security, accessibility, trust pages, Google Lighthouse and spelling. Every finding says where it is and how to fix it.' }),
      field('Website address', url), el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'Check', onclick: function () { if (url.value.trim()) proCheckView({ url: url.value.trim() }); } })]);
  }
  function viewDraft(r) {
    api('GET', null, '?view=draft&id=' + r.id).then(function (d) {
      if (!d.draft_md) { setError('No draft yet.'); return; }
      // Split into sections at each "## " heading so each can be copied on its own.
      var parts = d.draft_md.split(/\n(?=## )/);
      var area = $('print-area');
      area.innerHTML = '';
      var close = el('button', { class: 'btn btn--navy admin-view-close', type: 'button', text: 'Close', onclick: function () { document.body.classList.remove('printing', 'viewing'); area.innerHTML = ''; } });
      var all = el('button', { class: 'admin-btn admin-view-print', type: 'button', text: 'Copy all', onclick: function (e) { copyText(plain(d.draft_md), 'All text', e.currentTarget); } });
      var pr = el('button', { class: 'admin-btn admin-view-print', type: 'button', text: 'Print / Save PDF', onclick: function () { window.print(); } });
      area.appendChild(close); area.appendChild(all); area.appendChild(pr);
      var doc = el('div', { class: 'doc draft-doc' });
      doc.appendChild(el('p', { class: 'draft-note', text: 'AI draft for ' + r.name + ' (' + r.interest + '). Check every fact and replace each highlighted [ADD: …] before it goes on the site.' }));
      parts.forEach(function (part) {
        var sec = el('section', { class: 'draft-section' });
        var body = el('div');
        body.innerHTML = mdToHtml(part);
        if (/^## /.test(part)) {
          var title = part.split('\n')[0].replace(/^## /, '');
          sec.appendChild(el('button', { class: 'admin-btn draft-copy', type: 'button', text: 'Copy', 'aria-label': 'Copy ' + title, onclick: function (e) { copyText(plain(part.replace(/^## .*\n/, '')), title, e.currentTarget); } }));
        }
        sec.appendChild(body);
        doc.appendChild(sec);
      });
      area.appendChild(doc);
      document.body.classList.add('printing', 'viewing');
      window.scrollTo(0, 0);
    }).catch(fail);
  }

  function viewBrief(r) {
    fetch('/api/brief?t=' + encodeURIComponent(r.brief_token)).then(function (res) { return res.json(); }).then(function (d) {
      var parts = [];
      d.sections.forEach(function (s) {
        var rows = [];
        s.fields.forEach(function (f) {
          var v = f.type === 'files' ? (d.files[f.key] || []) : d.answers[f.key];
          var html = '';
          if (f.type === 'files') html = v.map(function (x) { return /^image\//.test(x.type || '') ? '<a href="' + h(x.url) + '"><img src="' + h(x.url) + '" alt="' + h(x.name) + '"></a>' : '<a href="' + h(x.url) + '">' + h(x.name) + '</a>'; }).join(' ');
          else if (f.type === 'rows') html = (v || []).map(function (row) { return f.columns.map(function (c) { return h(row[c.key]); }).filter(Boolean).join(' · '); }).filter(Boolean).join('<br>');
          else if (Array.isArray(v)) html = h(v.join(', '));
          else if (f.type === 'confirm') html = v ? 'Yes' : '';
          else html = h(v || '').replace(/\n/g, '<br>');
          if (html) rows.push('<tr><th>' + h(f.label) + '</th><td>' + html + '</td></tr>');
        });
        if (rows.length) parts.push('<h2>' + h(s.title) + '</h2><table class="brief-view">' + rows.join('') + '</table>');
      });
      var area = $('print-area');
      area.innerHTML = '<div class="doc"><div class="doc-head"><div>' + LOGO + '</div><div class="doc-co"><b>Project brief</b><br>' + h(r.name) + ' · ' + h(r.interest) + '<br>' + h(r.contact) + (d.submitted_at ? '<br>Sent ' + h(when(d.submitted_at)) : '<br>Not sent yet (draft)') + '</div></div>' + (parts.join('') || '<p>No answers yet.</p>') + '</div>';
      document.body.classList.add('printing', 'viewing');
      var close = el('button', { class: 'btn btn--navy admin-view-close', type: 'button', text: 'Close', onclick: function () { document.body.classList.remove('printing', 'viewing'); close.remove(); printBtn.remove(); } });
      var printBtn = el('button', { class: 'admin-btn admin-view-print', type: 'button', text: 'Print / Save PDF', onclick: function () { window.print(); } });
      area.prepend(printBtn); area.prepend(close);
      window.scrollTo(0, 0);
    }).catch(function () { setError('Could not load the answers.'); });
  }

  function depositPct(r) { return r.deposit_pct >= 10 && r.deposit_pct <= 100 ? r.deposit_pct : 70; }
  function depositAmount(r) { return r.quote_amount ? Math.round(r.quote_amount * depositPct(r) / 100) : 0; }
  function paymentsBlock(r) {
    var box = el('div', { class: 'admin-payments' }, [el('span', { class: 'admin-label', text: 'Payments' })]);
    var list = payments(r);
    if (list.length) {
      box.appendChild(el('ul', null, list.map(function (p, idx) {
        return el('li', null, [
          niceDate(p.date) + ' · ' + (p.amount < 0 ? 'REFUND ' + naira(-p.amount) : naira(p.amount)) + ' · ' + (p.kind === 'renewal' ? 'renewal' : p.kind === 'service' ? 'service' : 'project') + (p.note ? ' · ' + p.note : ''),
          el('button', { class: 'admin-x', type: 'button', 'aria-label': 'Remove payment', text: '×', onclick: function () {
            if (!window.confirm('Remove this payment of ' + naira(p.amount) + '?')) return;
            update(r, { payments: list.filter(function (_, j) { return j !== idx; }) }, 'Payment removed');
          } })
        ]);
      })));
    } else {
      box.appendChild(el('p', { class: 'admin-empty', text: 'No payments yet.' }));
    }
    var bal = balance(r);
    var suggested = paid(r, 'project') === 0 && r.quote_amount ? depositAmount(r) : (r.next_payment > 0 && r.next_payment < bal ? r.next_payment : bal) || '';
    var amount = el('input', { type: 'number', min: 1, step: 500, inputmode: 'numeric', placeholder: 'Amount ₦', value: suggested });
    var date = el('input', { type: 'date', value: today() });
    var kind = select([['project', 'Project'], ['renewal', 'Renewal']], 'project', { 'aria-label': 'Payment type' });
    var note = el('input', { placeholder: 'Note (e.g. transfer ref)' });
    var autoEmail = el('input', { type: 'checkbox', id: 'ae' + r.id });
    autoEmail.checked = Boolean(state.canEmail && emailOf(r));
    var autoLabel = state.canEmail && emailOf(r) ? el('label', { class: 'admin-check', for: 'ae' + r.id }, [autoEmail, ' Email the receipt to ' + emailOf(r)]) : null;
    // A refund (money paid back, Playbook → refund): recorded as a negative payment with the reason; no receipt email.
    var isRefund = el('input', { type: 'checkbox' });
    var refundLabel = isOwner() ? el('label', { class: 'admin-check' }, [isRefund, ' This is a refund (money we paid back)']) : null;
    isRefund.addEventListener('change', function () { add.textContent = isRefund.checked ? 'Record refund' : 'Add payment'; note.placeholder = isRefund.checked ? 'Why (required), e.g. cancelled before work started' : 'Note (e.g. transfer ref)'; if (autoLabel) autoLabel.hidden = isRefund.checked; });
    var add = el('button', { class: 'admin-btn', type: 'button', text: 'Add payment', onclick: function () {
      if (!Number(amount.value)) { setError(isRefund.checked ? 'Enter the amount refunded' : 'Enter the amount paid'); return; }
      if (isRefund.checked && !note.value.trim()) { setError('Write why the refund was made'); return; }
      if (isRefund.checked && !window.confirm('Record a refund of ' + naira(Number(amount.value)) + ' to ' + r.name + '? Their paid total goes down by it.')) return;
      var next = list.concat([isRefund.checked ? { date: date.value || today(), amount: -Math.abs(Number(amount.value)), kind: kind.value, note: note.value, refund: true } : { date: date.value || today(), amount: Number(amount.value), kind: kind.value, note: note.value }]);
      var sendMail = autoLabel && autoEmail.checked && !isRefund.checked;
      var wasWon = r.status === 'won';
      state.justPaid[r.id] = true;
      update(r, { payments: next }, 'Payment recorded').then(function () {
        var now = state.requests.filter(function (x) { return x.id === r.id; })[0];
        if (now && !wasWon && now.status === 'won') flash('Deposit recorded: marked won, project form link ready');
        if (!sendMail) return;
        api('POST', { action: 'send_doc', id: r.id, type: 'receipt' }).then(function (j) { flash('Payment recorded · receipt emailed to ' + j.to); })
          .catch(function (e) { setError('Receipt not emailed: ' + e.message); });
      });
    } });
    box.appendChild(el('div', { class: 'admin-pay-form' }, [amount, date, kind, note, refundLabel, autoLabel, add]));
    // "I paid online but it isn't showing": look it up on Paystack and record it (their receipt goes out by itself).
    var psRef = el('input', { type: 'text', placeholder: 'Paystack reference (optional, starts SGL…)', 'aria-label': 'Paystack reference' });
    var psOut = el('p', { class: 'admin-hint', role: 'status' });
    var psBtn = el('button', { class: 'admin-btn', type: 'button', text: '🔎 Paid online but not showing? Check Paystack', onclick: function () {
      psBtn.disabled = true; psOut.textContent = 'Checking Paystack…';
      api('POST', { action: 'paystack_sync', ref: psRef.value.trim() }).then(function (j) {
        if (j.added.length) {
          psOut.textContent = '✅ Found and recorded: ' + j.added.map(function (x) { return naira(x.amount) + ' from ' + x.name + ' (' + x.ref + ')'; }).join('; ') + '. Receipts were emailed.';
          state.requests = null; setTab(state.tab);
        } else psOut.textContent = 'Nothing missing: every successful Paystack payment ' + (psRef.value.trim() ? 'with that reference' : 'in the last 30 days') + ' is already recorded. Ask the customer for the reference on their Paystack receipt, or record a bank transfer above.';
      }).catch(function (e) { psOut.textContent = e.message; }).then(function () { psBtn.disabled = false; });
    } });
    box.appendChild(el('div', { class: 'admin-pay-check' }, [psRef, psBtn, psOut]));
    return box;
  }

  function transcript(messages, title) {
    var det = el('details', { class: 'admin-sub' }, [el('summary', { text: title })]);
    messages.forEach(function (m) {
      // "[photo] URL" / "[file] URL" lines are files the customer sent in the chat: show them.
      var parts = [el('strong', { text: (m.role === 'user' ? 'Customer' : 'Assistant') + ': ' })];
      String(m.content).split('\n').forEach(function (line, i) {
        var f = line.match(/^\[(photo|file)\] (https?:\/\/\S+)$/);
        if (f) parts.push(el('a', { href: f[2], target: '_blank', rel: 'noopener', class: 'admin-chat-file' }, [f[1] === 'photo' ? el('img', { src: f[2], alt: 'Photo they sent', loading: 'lazy' }) : '📄 File they sent']));
        else parts.push((i ? '\n' : '') + line);
      });
      det.appendChild(el('p', { class: 'admin-line' }, parts));
    });
    return det;
  }

  // ---------- Clients (won) and renewals ----------
  function renderClients(view) {
    // Website, store and app clients only: design and other side-service orders have no website, handover or
    // renewal; they are followed in Requests (stages: Working on it → Delivered).
    var won = state.requests.filter(function (r) { return r.status === 'won' && (!isQuickRow(r) || isOnePage(r)); });
    won.sort(function (a, b) {
      var da = a.renewal_due || '9999', db = b.renewal_due || '9999';
      return da < db ? -1 : da > db ? 1 : 0;
    });
    view.appendChild(el('p', { class: 'admin-intro', text: 'Website, store and app customers you have won. Track each build, then the yearly renewal. Renewals due in the next 30 days are also in the daily email. Design and other side-service orders stay in Requests, with their stage buttons.' }));
    if (!won.length) { view.appendChild(el('p', { class: 'admin-empty', text: 'No clients yet. Set a request to "won" and it appears here.' })); return; }
    var list = el('div', { class: 'admin-list' });
    won.forEach(function (r) { list.appendChild(clientCard(r)); });
    view.appendChild(list);
  }
  function clientCard(r) {
    var card = el('article', { class: 'admin-card admin-card--won' });
    card.appendChild(el('div', { class: 'admin-card-top' }, [el('h2', { text: r.name }), el('span', { class: 'admin-tag', text: r.interest })]));
    var badges = el('div', { class: 'admin-badges' }, [badge(STAGE_LABEL[r.project_stage || ''], r.project_stage === 'live' ? 'is-won' : '')]);
    var bal = balance(r);
    if (bal) badges.appendChild(badge('Owes ' + naira(bal), 'is-due'));
    var d = daysUntil(r.renewal_due);
    if (d !== null) badges.appendChild(badge(d < 0 ? 'Renewal ' + (-d) + 'd overdue' : d === 0 ? 'Renewal due today' : 'Renewal in ' + d + 'd', d <= 30 ? 'is-due' : ''));
    if (r.site_status) badges.appendChild(badge(r.site_status === 'up' ? 'Site up' : 'Site ' + r.site_status, r.site_status === 'up' ? 'is-won' : 'is-due'));
    card.appendChild(badges);
    card.appendChild(el('p', { class: 'admin-meta', text: r.contact + (r.business ? ' · ' + r.business : '') }));
    card.appendChild(whatsAppRow(r));
    card.appendChild(el('button', { class: 'admin-btn admin-btn--small admin-ask', type: 'button', text: 'Ask assistant about this job', onclick: function () { askAbout(r, 'What should I do next for this job, and is anything wrong?'); } }));

    var stage = select(state.stages.length ? [['', 'Not started']].concat(state.stages.map(function (s) { return [s, STAGE_LABEL[s]]; })) : [['', 'Not started']], r.project_stage || '', null);
    stage.addEventListener('change', function () {
      var f = { project_stage: stage.value };
      if (stage.value === 'live' && !r.live_on) {
        f.live_on = today();
        if (!r.renewal_due) f.renewal_due = addYears(today(), 1);
      }
      update(r, f, stage.value === 'live' ? 'Live! Renewal date set for a year from today.' : 'Stage saved');
    });
    var live = el('input', { type: 'date', value: r.live_on || '' });
    live.addEventListener('change', function () {
      var f = { live_on: live.value };
      if (live.value && !r.renewal_due) f.renewal_due = addYears(live.value, 1);
      update(r, f, 'Live date saved');
    });
    var ramount = el('input', { type: 'number', min: 0, step: 1000, inputmode: 'numeric', value: r.renewal_amount == null ? '' : r.renewal_amount, placeholder: DEFAULT_RENEWAL[r.interest] || '' });
    ramount.addEventListener('change', function () { update(r, { renewal_amount: ramount.value }, 'Renewal amount saved'); });
    var rdue = el('input', { type: 'date', value: r.renewal_due || '' });
    rdue.addEventListener('change', function () { update(r, { renewal_due: rdue.value }, 'Renewal date saved'); });
    var site = el('input', { type: 'url', inputmode: 'url', value: r.website_url || '', placeholder: 'https://theirbusiness.com.ng' });
    site.addEventListener('change', function () { update(r, { website_url: site.value }, 'Website saved. It will be checked every morning.'); });
    if (!canDo('build')) { stage.disabled = true; live.disabled = true; site.disabled = true; }
    card.appendChild(el('div', { class: 'admin-grid' }, [field('Project stage', stage), field('Went live on', live)].concat(canDo('money') ? [field('Renewal (₦/year)', ramount), field('Renewal due', rdue)] : [])));
    card.appendChild(field('Their website (checked daily)', site, r.site_checked_at
      ? 'Last check ' + when(r.site_checked_at) + ': ' + (r.site_status || '-') + (r.ssl_expires ? ' · SSL until ' + niceDate(r.ssl_expires) : '')
      : 'Add the address once the site is live.'));
    // 🔳 Their website's QR code: download it or share it on WhatsApp (it's also in the handover pack).
    if (r.website_url) {
      var qrOut = el('div', { class: 'qr-out' });
      card.appendChild(el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '🔳 Website QR code', onclick: function (e) {
        var b = e.currentTarget; b.disabled = true;
        api('POST', { action: 'site_qr', id: r.id }).then(function (j) {
          b.disabled = false; qrOut.textContent = '';
          var name = j.url.replace(/^https?:\/\//, '').replace(/[^a-z0-9.-]+/gi, '-').replace(/-+$/, '') + '-qr-code.png';
          qrPoster(qrOut, j, name);
          qrOut.appendChild(el('p', { class: 'admin-hint', text: 'Plain QR code (no words):' }));
          qrOut.appendChild(el('img', { src: j.png, alt: 'QR code for ' + j.url, width: '120', height: '120', class: 'qr-img' }));
          var acts = el('div', { class: 'admin-actions' }, [el('a', { class: 'admin-btn admin-btn--small', href: j.png, download: name, text: '⬇ Download plain QR' })]);
          if (navigator.canShare) acts.appendChild(el('button', { class: 'admin-btn admin-btn--small admin-btn--wa', type: 'button', text: '📲 Share', onclick: function () {
            fetch(j.png).then(function (x) { return x.blob(); }).then(function (bl) { var f = new File([bl], name, { type: 'image/png' }); if (navigator.canShare({ files: [f] })) return navigator.share({ files: [f], text: 'Scan to open ' + j.url }); flash('Download it, then share from your gallery'); }).catch(function () {});
          } }));
          qrOut.appendChild(acts);
          qrOut.appendChild(el('p', { class: 'admin-hint', text: 'Opens ' + j.url + '. It’s also in their handover pack with a download button.' }));
        }).catch(function (e2) { b.disabled = false; fail(e2); });
      } })]));
      card.appendChild(qrOut);
    }

    var renewed = el('button', { class: 'btn btn--navy', type: 'button', text: 'Renewal paid', disabled: !r.renewal_amount || !r.renewal_due, onclick: function () {
      if (!window.confirm('Record ' + naira(r.renewal_amount) + ' renewal paid today and move the next renewal to ' + niceDate(addYears(r.renewal_due, 1)) + '?')) return;
      update(r, {
        payments: payments(r).concat([{ date: today(), amount: r.renewal_amount, kind: 'renewal', note: 'Renewal for year to ' + addYears(r.renewal_due, 1) }]),
        renewal_due: addYears(r.renewal_due, 1)
      }, 'Renewal recorded');
    } });
    if (canDo('money')) card.appendChild(el('div', { class: 'admin-actions' }, [
      renewed,
      el('button', { class: 'admin-btn', type: 'button', text: 'Renewal invoice', disabled: !r.renewal_amount, onclick: function () { docAction(r, 'renewal', 'view'); } }),
      el('button', { class: 'admin-btn admin-btn--wa', type: 'button', text: 'Send renewal invoice', disabled: !r.renewal_amount || !waNumber(r.contact), onclick: function () { docAction(r, 'renewal', 'whatsapp'); } }),
      el('button', { class: 'admin-btn', type: 'button', text: 'Open in Requests', onclick: function () {
        state.filters = { q: r.contact, status: '', interest: '', due: false }; state.open[r.id] = true; setTab('requests');
      } }),
      (r.renewal_due || (r.services || []).some(function (x) { return x.active; })) && isOwner() ? el('button', { class: 'admin-btn admin-btn--danger', type: 'button', text: 'Stop renewals & services', onclick: function () {
        var why = window.prompt('Stop renewal reminders, renewal invoices, the overdue auto-pause and their monthly/yearly service fees for ' + r.name + '? (e.g. moved to another developer, business closed)\n\nReason (saved in notes):', 'Moved away');
        if (why === null) return;
        api('POST', { action: 'stop_renewals', id: r.id, reason: why }).then(function (j) { if (j.row) replaceRequest(j.row); flash('Renewals and services stopped. Their site stays as it is (Go live → Pause site to take it down).'); render(); }).catch(fail);
      } }) : null
    ]));
    if (!canDo('money')) card.appendChild(el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn', type: 'button', text: 'Open in Requests', onclick: function () {
      state.filters = { q: r.contact, status: '', interest: '', due: false }; state.open[r.id] = true; setTab('requests');
    } })]));
    // Each part of the job folds away, with its status on the closed bar; parts that need you open by themselves.
    var h = r.hosting || {};
    card.appendChild(fold(r, 'brief', 'Project form', briefBlock(r), r.brief_submitted_at ? ['Received', 'is-won'] : r.brief_saved_at ? ['In progress', 'is-new'] : ['Waiting', ''], false));
    if (r.has_draft || h.project) {
      var changed = h.publishedAt && [r.draft_at, r.design_at].some(function (t) { return t && Date.parse(t) > Date.parse(h.publishedAt); });
      card.appendChild(fold(r, 'golive', 'Go live', goLiveBlock(r),
        h.pausedAt ? ['Paused', 'is-due'] : h.lastError ? ['Problem', 'is-due'] : changed ? ['Changes not published', 'is-new'] : h.publishedAt ? [h.attached ? 'Live on ' + h.domain : 'Published', 'is-won'] : ['Not published', ''],
        Boolean(h.pausedAt || h.lastError || changed)));
    }
    if (r.has_draft) card.appendChild(fold(r, 'chat', '💬 Change with chat', siteChatBlock(r), (state.siteChat && state.siteChat[r.id] && state.siteChat[r.id].pending) ? ['Preview waiting', 'is-new'] : null, false));
    if (r.interest === 'Online Store' && (r.has_draft || r.brief_submitted_at)) {
      card.appendChild(fold(r, 'store', 'Store payments', storeBlock(r), r.shop && r.shop.online ? ['Pay online ON', 'is-won'] : ['WhatsApp orders only', ''], false));
    }
    else if (r.website_url || r.live_on || (r.hosting && r.hosting.publishedAt)) {
      var mb = el('div', { class: 'admin-golive' }, [el('span', { class: 'admin-label', text: 'Manage my website' })]);
      manageBlock(r, mb);
      card.appendChild(fold(r, 'manage', 'Manage my website', mb, r.shop && r.shop.manage ? ['Link made', 'is-won'] : null, false));
    }
    if (r.website_url || r.live_on) {
      var oc = r.open_changes || 0;
      card.appendChild(fold(r, 'after', 'After launch', aftercareBlock(r), oc ? [oc + ' change' + (oc === 1 ? '' : 's') + ' waiting', 'is-due'] : ['Up to date', 'is-won'], oc > 0));
    }
    if (r.status === 'won' && (r.website_url || r.live_on)) card.appendChild(fold(r, 'referral', 'Referrals', referralBlock(r), r.ref_code ? ['Code ' + r.ref_code, ''] : null, false));
    if (r.status === 'won') {
      var svcN = (r.services || []).filter(function (x) { return x.active; }).length;
      card.appendChild(fold(r, 'services', 'Monthly / yearly services', servicesBlock(r), svcN ? [svcN + ' active', 'is-won'] : null, false));
    }
    var hsent = (r.auto_sent || {}).handover, hbal = balance(r), hlocked = r.quote_amount == null || hbal > 0;
    card.appendChild(fold(r, 'handover', 'Handover pack', handoverBlock(r), hsent ? ['Sent', 'is-won'] : hlocked ? ['Locked', ''] : ['Ready to send', 'is-new'], !hsent && !hlocked));
    return card;
  }

  // ---------- Unanswered questions ----------
  function renderQuestions(view) {
    if (isOwner() || canDo('customers')) view.appendChild(ticketsCard());
    view.appendChild(el('p', { class: 'admin-intro', text: 'Questions the website chat could not answer. Tap ➕ Add to FAQ to answer one: it goes on /help and the chat uses it from then on. ✨ Ask the Assistant writes the answer for you.' }));
    var qs = state.unanswered;
    if (!qs.length) { view.appendChild(el('p', { class: 'admin-empty', text: 'No unanswered questions yet.' })); return; }
    view.appendChild(el('div', { class: 'admin-list' }, qs.map(function (q) {
      var box = el('input', { type: 'checkbox', id: 'q' + q.id });
      box.checked = q.resolved;
      if (!canDo('customers')) box.disabled = true;
      box.addEventListener('change', function () {
        api('POST', { action: 'question', id: q.id, resolved: box.checked }).then(function () { q.resolved = box.checked; flash('Saved'); render(); }).catch(fail);
      });
      return el('div', { class: 'admin-card admin-q' + (q.resolved ? ' is-done' : '') }, [
        el('label', { for: 'q' + q.id, class: 'admin-check' }, [box, ' ' + q.question]),
        el('small', { text: when(q.created_at) }),
        isOwner() && !q.resolved ? faqAddBox(q) : null,
        !canDo('customers') ? null : el('button', { class: 'admin-x', type: 'button', 'aria-label': 'Delete question', text: '×', onclick: function () {
          api('POST', { action: 'question', id: q.id, remove: true }).then(function () {
            state.unanswered = state.unanswered.filter(function (x) { return x.id !== q.id; }); render();
          }).catch(fail);
        } })
      ]);
    })));
  }

  // ---------- Chats ----------
  function renderChats(view) {
    view.appendChild(el('p', { class: 'admin-intro', text: 'Every conversation with the assistant from the last 90 days, newest first. Older ones are deleted automatically.' }));
    var search = el('input', { type: 'search', placeholder: 'Search conversations…', value: state.chatQuery, 'aria-label': 'Search conversations' });
    var list = el('div', { class: 'admin-list' });
    var count = el('p', { class: 'admin-count' });
    view.appendChild(el('div', { class: 'admin-toolbar' }, [search, el('button', { class: 'admin-btn', type: 'button', text: 'Refresh', onclick: function () { state.chats = null; setTab('chats'); } })]));
    view.appendChild(count);
    view.appendChild(list);
    function draw() {
      var qy = state.chatQuery.toLowerCase();
      var rows = (state.chats || []).filter(function (c) {
        return !qy || (c.messages || []).some(function (m) { return String(m.content).toLowerCase().indexOf(qy) !== -1; });
      });
      count.textContent = rows.length + ' conversation(s)';
      list.textContent = '';
      if (!rows.length) list.appendChild(el('p', { class: 'admin-empty', text: 'No conversations yet.' }));
      rows.forEach(function (c) {
        var msgs = c.messages || [];
        var first = (msgs.filter(function (m) { return m.role === 'user'; })[0] || {}).content || '';
        var badges = el('div', { class: 'admin-badges' }, [badge(msgs.length + ' messages')]);
        if (c.lead_saved) badges.appendChild(badge('Request saved', 'is-won'));
        if (c.fallbacks) badges.appendChild(badge(c.fallbacks + ' failed repl' + (c.fallbacks === 1 ? 'y' : 'ies'), 'is-due'));
        list.appendChild(el('article', { class: 'admin-card' }, [
          el('p', { class: 'admin-meta', text: when(c.updated_at) + ' · ' + (c.page || '') }),
          el('p', { class: 'admin-details', text: '“' + first.slice(0, 160) + (first.length > 160 ? '…' : '') + '”' }),
          badges,
          transcript(msgs, 'Read conversation'),
          // Data-deletion request (Playbook): delete this conversation and its photos. Chats also go after 90 days.
          isOwner() ? el('button', { class: 'admin-btn admin-btn--danger', type: 'button', text: 'Delete chat', onclick: function () {
            if (!window.confirm('Delete this conversation and any photos sent in it? It can\u2019t be undone.')) return;
            api('POST', { action: 'chat_delete', session_id: c.session_id }).then(function () { state.chats = (state.chats || []).filter(function (x) { return x.session_id !== c.session_id; }); flash('Chat deleted'); draw(); }).catch(fail);
          } }) : null
        ]));
      });
    }
    var t;
    search.addEventListener('input', function () { clearTimeout(t); t = setTimeout(function () { state.chatQuery = search.value; draw(); }, 200); });
    draw();
  }

  // ---------- 🔐 Login security (Phase 8): two-step login, sessions, timeout, activity log ----------
  function twofaCard() {
    var card = el('div', { class: 'admin-card admin-settings' }, [el('h2', { text: '🔐 Two-step login' })]);
    var out = el('div'); card.appendChild(out);
    function showRecovery(codes) {
      out.textContent = '';
      out.appendChild(el('p', { class: 'admin-warn', text: '✅ Two-step login is on. Save these 10 recovery codes somewhere safe (not on this phone). Each works once if you lose your phone. They are shown only now.' }));
      var ta = el('textarea', { rows: '6', readonly: 'readonly', class: 'admin-sheet' }); ta.value = codes.join('\n'); out.appendChild(ta);
      out.appendChild(el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn', type: 'button', text: 'Copy codes', onclick: function () { try { navigator.clipboard.writeText(codes.join('\n')); flash('Copied'); } catch (e) { ta.select(); } } }),
        el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'I saved them', onclick: function () { load2(); } })]));
    }
    function load2() {
      api('POST', { action: 'twofa_status' }).then(function (st) {
        out.textContent = '';
        if (st.on) {
          out.appendChild(el('p', { class: 'admin-meta', text: '✅ On: ' + (st.method === 'totp' ? 'authenticator app' : 'email codes to ' + st.email) + ' since ' + when(st.since) + ' · ' + st.recovery_left + ' recovery codes left' }));
          var code = el('input', { inputmode: 'numeric', placeholder: 'Current code or a recovery code' });
          out.appendChild(field('Switch it off (needs a current code)', code));
          out.appendChild(el('button', { class: 'admin-btn', type: 'button', text: 'Switch off two-step login', onclick: function () { if (!window.confirm('Switch off two-step login? Your account becomes easier to break into.')) return; api('POST', { action: 'twofa_disable', code: code.value }).then(function () { flash('Switched off'); load2(); }).catch(fail); } }));
          return;
        }
        out.appendChild(el('p', { class: 'admin-hint', text: (st.required ? '⚠️ The owner requires two-step login for your account. ' : '') + 'After your password, you also type a 6-digit code, so a stolen password alone can\u2019t open your admin. Best: a free authenticator app (Google Authenticator, Microsoft Authenticator or similar).' }));
        var setup = el('div');
        out.appendChild(el('div', { class: 'admin-actions' }, [
          el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: '📱 Set up authenticator app', onclick: function () {
            api('POST', { action: 'twofa_totp_start' }).then(function (j) {
              setup.textContent = '';
              var qrBox = el('div', { class: 'admin-qr' });
              try { var qr = window.qrcode(0, 'M'); qr.addData(j.uri); qr.make(); qrBox.innerHTML = qr.createSvgTag({ cellSize: 5, margin: 2, scalable: true }); } catch (e) { /* show the key instead */ }
              var code = el('input', { inputmode: 'numeric', placeholder: '123456', autocomplete: 'one-time-code' });
              setup.appendChild(el('ol', null, [el('li', { text: 'Open the authenticator app → Add (+) → Scan a QR code, and scan this. On the same phone? Tap "Enter a setup key" and type the key below.' }), el('li', { text: 'Type the 6-digit code it shows.' })]));
              setup.appendChild(qrBox); setup.appendChild(el('p', { class: 'admin-meta', text: 'Setup key: ' + j.secret.replace(/(.{4})/g, '$1 ').trim() }));
              setup.appendChild(field('Code from the app', code));
              setup.appendChild(el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'Switch on', onclick: function () { api('POST', { action: 'twofa_totp_confirm', code: code.value }).then(function (k) { showRecovery(k.recovery); }).catch(fail); } }));
            }).catch(fail);
          } }),
          el('button', { class: 'admin-btn', type: 'button', text: '✉️ Use email codes instead', onclick: function () {
            setup.textContent = '';
            var em = el('input', { type: 'email', placeholder: 'you@example.com' }), code = el('input', { inputmode: 'numeric', placeholder: '123456' });
            setup.appendChild(field('Email for the codes', em));
            setup.appendChild(el('button', { class: 'admin-btn', type: 'button', text: 'Send a code', onclick: function () { api('POST', { action: 'twofa_email_start', email: em.value }).then(function (j) { flash('Code sent to ' + j.sent_to); }).catch(fail); } }));
            setup.appendChild(field('Code from the email', code));
            setup.appendChild(el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'Switch on', onclick: function () { api('POST', { action: 'twofa_email_confirm', code: code.value }).then(function (k) { showRecovery(k.recovery); }).catch(fail); } }));
          } })]));
        out.appendChild(setup);
      }).catch(fail);
    }
    load2();
    return card;
  }
  function sessionsCard(ownerView) {
    var card = el('div', { class: 'admin-card admin-settings' }, [el('h2', { text: '📱 Where you\u2019re logged in' })]);
    var out = el('div'); card.appendChild(out);
    function draw() {
      api('POST', { action: 'sessions_list', all: ownerView && isOwner() }).then(function (j) {
        out.textContent = '';
        if (!j.sessions.length) out.appendChild(el('p', { class: 'admin-meta', text: 'No sessions listed (older "keep me logged in" devices are ended by Log out everywhere).' }));
        j.sessions.forEach(function (x) {
          out.appendChild(el('div', { class: 'acc-row' }, [el('b', { text: x.name + (x.id === j.current ? ' (this device)' : '') }), el('span', { text: x.method || '' }), el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: 'End', onclick: function () { api('POST', { action: 'session_end', id: x.id }).then(function () { flash('Ended'); draw(); }).catch(fail); } }),
            el('span', { class: 'acc-desc', text: (x.agent || 'Unknown device').replace(/\).*$/, ')').slice(0, 70) + ' · ' + (x.ip || '') + ' · last used ' + when(x.last_seen) })]));
        });
        out.appendChild(el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn', type: 'button', text: 'Log out everywhere', onclick: function () { if (!window.confirm('Log out on every device (this one too)?')) return; api('POST', { action: 'logout_all' }).then(function () { logout(); }).catch(fail); } }),
          ownerView && isOwner() ? el('button', { class: 'admin-btn', type: 'button', text: 'Log everyone out (staff too)', onclick: function () { if (!window.confirm('Log out every staff member and you, on every device?')) return; api('POST', { action: 'logout_all', everyone: true }).then(function () { logout(); }).catch(fail); } }) : null]));
      }).catch(fail);
    }
    draw();
    return card;
  }
  // 🛡️ Script protection: only the website's own scripts may run on its pages. If something stops working (for
  // example a payment page), switch to "Report only" at once, then send us the blocked list below.
  function cspCard() {
    var card = el('div', { class: 'admin-card admin-settings' }, [el('h2', { text: '🛡️ Script protection' }),
      el('p', { class: 'admin-intro', text: 'Stops harmful scripts (for example one slipped into a page) from running on your website and admin. Browsers tell us anything it blocks; that list shows here.' })]);
    var body = el('div'); card.appendChild(body);
    function draw(j) {
      body.innerHTML = '';
      var mode = select([['on', 'On: block (recommended)'], ['report', 'Report only: block nothing, just list it'], ['off', 'Off']], j.mode);
      body.appendChild(field('Protection', mode, 'If anything stops working after an update, choose “Report only” and Save: it takes effect within a minute.'));
      body.appendChild(el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'Save', onclick: function () {
        api('POST', { action: 'settings', settings: { csp_mode: mode.value } }).then(function () { flash('Saved'); load(); }).catch(fail); } })]));
      body.appendChild(el('h3', { text: 'Blocked recently (' + j.reports.length + ')' }));
      if (!j.reports.length) body.appendChild(el('p', { class: 'admin-hint', text: 'Nothing blocked. 👍' }));
      j.reports.slice(0, 15).forEach(function (r) {
        body.appendChild(el('p', { class: 'admin-meta', text: r.dir + ' · ' + (r.blocked || '(inline)') + ' · on ' + (r.page || '?') + ' · ' + r.n + '× · last ' + new Date(r.at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) }));
      });
      if (j.reports.length) body.appendChild(el('button', { class: 'admin-btn', type: 'button', text: 'Clear the list', onclick: function () { api('POST', { action: 'csp_reports', clear: true }).then(draw).catch(fail); } }));
    }
    function load() { api('POST', { action: 'csp_reports' }).then(draw).catch(fail); }
    load();
    return card;
  }
  function secSettingsCard() {
    var card = el('div', { class: 'admin-card admin-settings' }, [el('h2', { text: '⏱ Timeout and staff' })]);
    api('POST', { action: 'sec_get' }).then(function (j) {
      var idle = select([[30, '30 minutes'], [60, '1 hour'], [240, '4 hours'], [720, '12 hours'], [1440, '1 day'], [10080, '7 days']].map(function (x) { return [String(x[0]), x[1]]; }), String(j.settings.idle_minutes));
      var req = el('input', { type: 'checkbox' }); req.checked = j.settings.require_2fa_staff;
      card.appendChild(field('Log out after this long without using the admin', idle));
      card.appendChild(el('label', { class: 'admin-check' }, [req, ' Staff must use two-step login (they set it up in My access before doing anything else)']));
      card.appendChild(el('p', { class: 'admin-hint', text: 'Wrong passwords: 10 tries in 15 minutes, then that connection waits. Wrong two-step codes: 5 per login. A staff member who lost their phone and recovery codes: Settings → Staff, then "Reset two-step" below.' }));
      var sid = el('input', { inputmode: 'numeric', placeholder: 'Staff number (from Settings → Staff)' });
      card.appendChild(el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'Save', onclick: function () { api('POST', { action: 'sec_save', settings: { idle_minutes: Number(idle.value), require_2fa_staff: req.checked } }).then(function () { flash('Saved'); }).catch(fail); } }),
        sid, el('button', { class: 'admin-btn', type: 'button', text: 'Reset two-step', onclick: function () { if (sid.value && window.confirm('Reset two-step login for staff #' + sid.value + '? They set it up again at their next login.')) api('POST', { action: 'twofa_reset_staff', staff_id: Number(sid.value) }).then(function () { flash('Reset'); }).catch(fail); } })]));
    }).catch(fail);
    return card;
  }
  function activityCard() {
    var card = el('div', { class: 'admin-card admin-settings' }, [el('h2', { text: '📋 Activity log' }), el('p', { class: 'admin-hint', text: 'Who did what and when: logins (and failed ones), price changes, refunds, deletions, permission and settings changes. It can\u2019t be edited. Phone numbers and emails are hidden.' })]);
    var kind = select([['', 'Everything']].concat(['login', 'login_failed', 'logout', 'security', 'price', 'refund', 'delete', 'permission', 'settings'].map(function (k) { return [k, k.replace('_', ' ')]; })), '');
    var text = el('input', { placeholder: 'Search words' }), from = el('input', { type: 'date' }), to = el('input', { type: 'date' }), out = el('div');
    card.appendChild(el('div', { class: 'admin-grid' }, [field('Kind', kind), field('Contains', text), field('From', from), field('To', to)]));
    function args() { return { kind: kind.value, text: text.value, from: from.value, to: to.value }; }
    function find() {
      api('POST', Object.assign({ action: 'activity_list' }, args())).then(function (j) {
        out.textContent = '';
        if (!j.rows.length) out.appendChild(el('p', { class: 'admin-empty', text: 'Nothing found.' }));
        j.rows.forEach(function (x) { out.appendChild(el('div', { class: 'acc-row' }, [el('span', { text: when(x.at) }), el('b', { text: x.name }), el('span', { text: x.kind }), el('span', { class: 'acc-desc', text: x.what + (x.request_id ? ' · SGL-' + String(x.request_id).padStart(4, '0') : '') + (x.ip ? ' · ' + x.ip : '') })])); });
      }).catch(fail);
    }
    card.appendChild(el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'Find', onclick: find }),
      el('button', { class: 'admin-btn', type: 'button', text: '⬇ CSV', onclick: function () { api('POST', Object.assign({ action: 'activity_csv' }, args())).then(function (j) { saveText(j.name, j.csv); }).catch(fail); } })]));
    card.appendChild(out); find();
    return card;
  }

  // ---------- 💬 WhatsApp costs (Phase 8): free wa.me links now; ready for the paid platform later ----------
  function waCostCard() {
    var card = el('div', { class: 'admin-card admin-settings' }, [el('h2', { text: '💬 WhatsApp costs' }),
      el('p', { class: 'admin-hint', text: 'Every WhatsApp message here opens as a free wa.me link on your phone; nothing is sent by the paid WhatsApp Business Platform. Each message you open from admin is logged with a category, so if you ever move to the paid platform you can see what it would cost. Put each category\u2019s price per message from the platform\u2019s price list (leave 0 if you don\u2019t know). The monthly limit stops any automatic sending once reached; marketing is only ever sent to people who agreed.' })]);
    var out = el('div'); card.appendChild(out);
    function draw(j) {
      out.textContent = '';
      var ins = {};
      Object.keys(j.categories).forEach(function (k) { ins[k] = el('input', { value: j.settings[k] || 0, inputmode: 'decimal' }); out.appendChild(field(j.categories[k] + ': ₦ per message', ins[k])); });
      ins.monthly_limit = el('input', { value: j.settings.monthly_limit || 0, inputmode: 'numeric' }); out.appendChild(field('Monthly limit for automatic sending (₦, 0 = no automatic sending budget set)', ins.monthly_limit));
      out.appendChild(el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'Save', onclick: function () { var v = {}; Object.keys(ins).forEach(function (k) { v[k] = ins[k].value; }); api('POST', { action: 'wa_save', settings: v }).then(function (k) { flash('Saved'); draw(k); }).catch(fail); } }));
      var u = j.usage;
      out.appendChild(el('h3', { text: 'This month (' + u.month + ')' }));
      out.appendChild(el('p', { class: 'admin-meta', text: Object.keys(u.by).map(function (k) { return (j.categories[k] || k).split(' (')[0] + ': ' + u.by[k].messages + ' messages (would be ' + naira(u.by[k].estimate) + ')'; }).join(' · ') }));
      out.appendChild(el('p', { class: 'admin-meta', text: 'Estimated on the paid platform: ' + naira(u.estimate) + ' · actually paid: ₦0 (all were free links)' + (u.limit ? ' · limit ' + naira(u.limit) : '') }));
      out.appendChild(el('details', { class: 'admin-fold' }, [el('summary', { text: 'Latest messages (' + j.log.length + ')' }), el('div', null, j.log.map(function (x) { return el('p', { class: 'admin-meta', text: when(x.at) + ' · ' + x.category + ' · ' + (x.who || '') + (x.request_id ? ' · SGL-' + String(x.request_id).padStart(4, '0') : '') + ' · ' + (x.sent_by || '') + (x.kind ? ' (' + x.kind + ')' : '') }); }))]));
    }
    api('POST', { action: 'wa_get' }).then(draw).catch(fail);
    return card;
  }

  // ---------- 💰 Money (Phase 8): transactions, monthly summary, yearly exports, invoices & VAT ----------
  function saveText(name, text, type) { var a = el('a', { href: URL.createObjectURL(new Blob([text], { type: type || 'text/csv' })), download: name }); document.body.appendChild(a); a.click(); a.remove(); }
  function renderMoney(view) {
    var tabs = [['tx', 'Transactions'], ['sum', 'Monthly summary'], ['profit', 'Profit'], ['pl', 'Expenses & P&L'], ['exp', 'Yearly export']].concat(isOwner() ? [['vat', 'Invoices & VAT']] : []);
    var pick = state.moneyTab || 'tx';
    view.appendChild(el('div', { class: 'admin-tabs admin-subtabs' }, tabs.map(function (t) { return el('button', { type: 'button', 'aria-pressed': String(t[0] === pick), text: t[1], onclick: function () { state.moneyTab = t[0]; render(); } }); })));
    var card = el('div', { class: 'admin-card admin-settings' }); view.appendChild(card);
    var thisYear = Number(todayNg().slice(0, 4));
    var years = []; for (var y = thisYear; y >= 2026; y--) years.push([String(y), String(y)]);
    if (pick === 'tx') {
      var who = el('input', { placeholder: 'Name, phone, business or SGL-0012' }), from = el('input', { type: 'date', value: todayNg().slice(0, 8) + '01' }), to = el('input', { type: 'date', value: todayNg() });
      var out = el('div');
      card.appendChild(el('h2', { text: '🧾 Transactions' }));
      card.appendChild(el('p', { class: 'admin-hint', text: 'Every invoice, payment, refund and credit note, by customer and date. Kept for at least 6 years and never deleted (also when a customer\u2019s personal data is erased).' }));
      card.appendChild(el('div', { class: 'admin-grid' }, [field('Customer', who), field('From', from), field('To', to)]));
      function find() {
        api('POST', { action: 'acc_tx', who: who.value, from: from.value, to: to.value }).then(function (j) {
          out.textContent = '';
          var inn = 0, outm = 0; j.rows.forEach(function (x) { if (x.type.indexOf('Payment') === 0) inn += x.amount; if (x.type === 'Refund') outm += -x.amount; });
          out.appendChild(el('p', { class: 'admin-meta', text: j.rows.length + ' records · received ' + naira(inn) + ' · refunded ' + naira(outm) }));
          j.rows.forEach(function (x) {
            var docType = x.type === 'Invoice' ? 'invoice' : x.type === 'Credit note' ? 'credit' : x.type === 'Refund' ? '' : 'receipt';
            out.appendChild(el('div', { class: 'acc-row' }, [el('span', { text: x.date }), el('b', { text: x.type }), el('b', { class: x.amount < 0 ? 'acc-neg' : '', text: naira(x.amount) + (x.vat ? ' (VAT ' + naira(x.vat) + ')' : '') }), el('span', { class: 'acc-desc', text: (x.number || '') + ' · ' + x.ref + ' · ' + x.customer + ' · ' + x.service }),
              docType && x.token ? el('a', { href: '/doc?t=' + encodeURIComponent(x.token) + '&type=' + docType + (docType === 'credit' ? '&n=' + encodeURIComponent(x.number) : ''), target: '_blank', rel: 'noopener', text: 'Open' }) : el('span')]));
          });
        }).catch(fail);
      }
      card.appendChild(el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'Find', onclick: find }),
        el('button', { class: 'admin-btn', type: 'button', text: '⬇ CSV of these', onclick: function () { api('POST', { action: 'acc_csv', who: who.value, from: from.value, to: to.value }).then(function (j) { saveText(j.name, j.csv); }).catch(fail); } })]));
      card.appendChild(out); find();
    }
    if (pick === 'sum') {
      var ys = select(years, String(thisYear)), box = el('div');
      card.appendChild(el('h2', { text: '📈 Monthly sales summary' }));
      card.appendChild(el('div', { class: 'admin-actions' }, [ys, el('button', { class: 'admin-btn', type: 'button', text: '⬇ CSV', onclick: function () { api('POST', { action: 'acc_csv', kind: 'summary', year: ys.value }).then(function (j) { saveText(j.name, j.csv); }).catch(fail); } })]));
      card.appendChild(box);
      function show() {
        api('POST', { action: 'acc_summary', year: ys.value }).then(function (j) {
          box.textContent = '';
          var t = el('table', { class: 'acc-table' }, [el('thead', null, [el('tr', null, ['Month', 'Invoiced', 'Received', 'Refunds', 'Net'].map(function (h) { return el('th', { text: h }); }))]),
            el('tbody', null, j.months.filter(function (m) { return m.invoiced || m.received || m.refunds; }).map(function (m) { return el('tr', null, [m.month, naira(m.invoiced), naira(m.received), naira(m.refunds), naira(m.net)].map(function (v) { return el('td', { text: v }); })); })),
            el('tfoot', null, [el('tr', null, ['Total', naira(j.total.invoiced), naira(j.total.received), naira(j.total.refunds), naira(j.total.net)].map(function (v) { return el('th', { text: v }); }))])]);
          box.appendChild(el('div', { class: 'acc-scroll' }, [t]));
          if (j.total.vat) box.appendChild(el('p', { class: 'admin-meta', text: 'VAT inside the invoices: ' + naira(j.total.vat) }));
          if (j.services.length) box.appendChild(el('p', { class: 'admin-meta', text: 'Received by service: ' + j.services.map(function (x) { return x.service + ' ' + naira(x.amount); }).join(' · ') }));
        }).catch(fail);
      }
      ys.onchange = show; show();
    }
    if (pick === 'profit') {
      var yp = select(years, String(thisYear)), by = select([['service', 'By service'], ['month', 'By month'], ['customer', 'By customer'], ['order', 'Per order']], state.profitBy || 'service'), pbox = el('div');
      card.appendChild(el('h2', { text: '💹 Profit' }));
      card.appendChild(el('p', { class: 'admin-hint', text: 'Profit = money received (after refunds) minus the costs on each order: what you typed on the order (💹 Costs & profit), plus commission, printing cost and Paystack fees worked out for you. Orders count in the month of their first payment.' }));
      card.appendChild(el('div', { class: 'admin-actions' }, [yp, by, el('button', { class: 'admin-btn', type: 'button', text: '⬇ CSV per order', onclick: function () { api('POST', { action: 'acc_profit', year: yp.value, csv: true }).then(function (j) { saveText(j.name, j.csv); }).catch(fail); } })]));
      card.appendChild(pbox);
      function showP() {
        state.profitBy = by.value;
        api('POST', { action: 'acc_profit', year: yp.value }).then(function (j) {
          pbox.textContent = '';
          var list = by.value === 'service' ? j.by_service : by.value === 'month' ? j.by_month : by.value === 'customer' ? j.by_customer : j.orders;
          var name = function (x) { return by.value === 'service' ? x.service : by.value === 'month' ? x.month : by.value === 'customer' ? x.customer : x.ref + ' · ' + x.customer; };
          var tot = list.reduce(function (t, x) { t.i += x.income; t.c += (x.costs != null && typeof x.costs === 'number' ? x.costs : x.total_costs); t.p += x.profit; return t; }, { i: 0, c: 0, p: 0 });
          if (!list.length) { pbox.appendChild(el('p', { class: 'admin-meta', text: 'No paid orders in ' + yp.value + ' yet.' })); return; }
          pbox.appendChild(el('div', { class: 'acc-scroll' }, [el('table', { class: 'acc-table' }, [
            el('thead', null, [el('tr', null, [by.value === 'order' ? 'Order' : by.value === 'month' ? 'Month' : by.value === 'customer' ? 'Customer' : 'Service', 'In', 'Costs', 'Profit'].map(function (h) { return el('th', { text: h }); }))]),
            el('tbody', null, list.map(function (x) { var c = typeof x.costs === 'number' ? x.costs : x.total_costs; return el('tr', null, [el('td', { text: name(x) + (x.orders ? ' (' + x.orders + ')' : '') }), el('td', { text: naira(x.income) }), el('td', { text: naira(c) }), el('td', { class: x.profit < 0 ? 'acc-neg' : '', text: naira(x.profit) })]); })),
            el('tfoot', null, [el('tr', null, ['Total', naira(tot.i), naira(tot.c), naira(tot.p)].map(function (v) { return el('th', { text: v }); }))])])]));
        }).catch(fail);
      }
      yp.onchange = showP; by.onchange = showP; showP();
    }
    if (pick === 'pl') {
      var yl = select(years, String(thisYear)), lbox = el('div'), ebox = el('div');
      card.appendChild(el('h2', { text: '📒 Expenses & profit and loss' }));
      card.appendChild(el('p', { class: 'admin-hint', text: 'Log business costs that are not tied to one order (data, hosting, transport, rent…). Ad spend from Marketing → Ad spend is counted too. Profit = money in − order costs − expenses − ad spend.' }));
      var cats = el('select'), amt = el('input', { inputmode: 'numeric', placeholder: '₦' }), day = el('input', { type: 'date', value: todayNg() }), note = el('input', { placeholder: 'e.g. MTN data for the month' }), ord = el('input', { placeholder: 'SGL-0012 (optional)' });
      card.appendChild(el('div', { class: 'admin-grid' }, [field('Category', cats), field('Amount', amt), field('Date', day), field('Note', note), field('For an order?', ord)]));
      card.appendChild(el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: '+ Add expense', onclick: function () {
        api('POST', { action: 'acc_exp_add', expense: { category: cats.value, amount: amt.value, day: day.value, note: note.value, order: ord.value }, from: yl.value + '-01-01', to: yl.value + '-12-31' }).then(function (j) { amt.value = ''; note.value = ''; ord.value = ''; flash('Expense added'); showE(j.rows); showL(); }).catch(fail);
      } })]));
      card.appendChild(el('div', { class: 'admin-actions' }, [yl,
        el('button', { class: 'admin-btn', type: 'button', text: '⬇ P&L CSV', onclick: function () { api('POST', { action: 'acc_pl', year: yl.value, csv: true }).then(function (j) { saveText(j.name, j.csv); }).catch(fail); } }),
        el('button', { class: 'admin-btn', type: 'button', text: '⬇ Expenses CSV', onclick: function () { api('POST', { action: 'acc_exp_list', year: yl.value, from: yl.value + '-01-01', to: yl.value + '-12-31', csv: true }).then(function (j) { saveText(j.name, j.csv); }).catch(fail); } })]));
      card.appendChild(lbox); card.appendChild(el('h3', { text: 'Expenses' })); card.appendChild(ebox);
      function showE(rows) {
        ebox.textContent = '';
        if (!rows.length) { ebox.appendChild(el('p', { class: 'admin-meta', text: 'No expenses logged for ' + yl.value + '.' })); return; }
        rows.forEach(function (x) {
          ebox.appendChild(el('div', { class: 'acc-row' }, [el('span', { text: x.day }), el('b', { text: x.category }), el('b', { text: naira(x.amount) }), el('span', { class: 'acc-desc', text: (x.note || '') + (x.request_id ? ' · order #' + x.request_id : '') }),
            el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '✕', 'aria-label': 'Delete expense', onclick: function () { if (!confirm('Delete this expense?')) return; api('POST', { action: 'acc_exp_delete', expense_id: x.id, from: yl.value + '-01-01', to: yl.value + '-12-31' }).then(function (j) { showE(j.rows); showL(); }).catch(fail); } })]));
        });
      }
      function showL() {
        api('POST', { action: 'acc_pl', year: yl.value }).then(function (j) {
          lbox.textContent = '';
          var ms = j.months.filter(function (m) { return m.income || m.order_costs || m.expenses || m.ad_spend; });
          if (!ms.length) { lbox.appendChild(el('p', { class: 'admin-meta', text: 'Nothing for ' + yl.value + ' yet.' })); return; }
          lbox.appendChild(el('div', { class: 'acc-scroll' }, [el('table', { class: 'acc-table' }, [
            el('thead', null, [el('tr', null, ['Month', 'In', 'Profit', 'Order costs', 'Expenses', 'Ads'].map(function (h) { return el('th', { text: h }); }))]),
            el('tbody', null, ms.map(function (m) { return el('tr', null, [el('td', { text: m.month }), el('td', { text: naira(m.income) }), el('td', { class: m.profit < 0 ? 'acc-neg' : '', text: naira(m.profit) }), el('td', { text: naira(m.order_costs) }), el('td', { text: naira(m.expenses) }), el('td', { text: naira(m.ad_spend) })]); })),
            el('tfoot', null, [el('tr', null, ['Total', naira(j.total.income), naira(j.total.profit), naira(j.total.order_costs), naira(j.total.expenses), naira(j.total.ad_spend)].map(function (v) { return el('th', { text: v }); }))])])]));
          var cs = Object.keys(j.by_category); if (cs.length) lbox.appendChild(el('p', { class: 'admin-meta', text: 'Expenses by category: ' + cs.map(function (k) { return k + ' ' + naira(j.by_category[k]); }).join(' · ') }));
        }).catch(fail);
      }
      function loadE() { api('POST', { action: 'acc_exp_list', from: yl.value + '-01-01', to: yl.value + '-12-31' }).then(function (j) {
        if (!cats.options.length) j.categories.forEach(function (c) { cats.appendChild(el('option', { value: c, text: c })); });
        showE(j.rows);
        if (isOwner() && !card._fees) { card._fees = true; var f = j.fees, pct = el('input', { value: f.pct, inputmode: 'decimal' }), flat = el('input', { value: f.flat, inputmode: 'numeric' }), under = el('input', { value: f.flat_waived_under, inputmode: 'numeric' }), cap = el('input', { value: f.cap, inputmode: 'numeric' });
          card.appendChild(el('details', { class: 'profit-box' }, [el('summary', { text: '⚙️ Paystack fee estimate' }), el('p', { class: 'admin-hint', text: 'Used to work out payment fees on each online payment. Check the fees on your Paystack plan and change these to match.' }),
            el('div', { class: 'admin-grid' }, [field('Percent (%)', pct), field('Flat fee (₦)', flat), field('No flat fee under (₦)', under), field('Cap per payment (₦, 0 = none)', cap)]),
            el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'Save', onclick: function () { api('POST', { action: 'acc_fees_save', fees: { pct: pct.value, flat: flat.value, flat_waived_under: under.value, cap: cap.value } }).then(function () { flash('Saved'); showL(); }).catch(fail); } })])); }
      }).catch(fail); }
      yl.onchange = function () { loadE(); showL(); }; loadE(); showL();
    }
    if (pick === 'exp') {
      var ye = select(years, String(thisYear));
      card.appendChild(el('h2', { text: '📦 Yearly export for your accountant' }));
      card.appendChild(el('p', { class: 'admin-hint', text: 'All invoices, receipts, refunds and credit notes for the year, plus the monthly summary.' }));
      card.appendChild(el('div', { class: 'admin-actions' }, [ye,
        el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: '⬇ CSV (all records)', onclick: function () { api('POST', { action: 'acc_csv', year: ye.value }).then(function (j) { saveText(j.name, j.csv); }).catch(fail); } }),
        el('button', { class: 'admin-btn', type: 'button', text: '⬇ PDF', onclick: function (e) { var b = e.currentTarget; b.disabled = true; api('POST', { action: 'acc_pdf', year: ye.value }).then(function (j) { var bin = atob(j.pdf), u = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); saveText(j.name, u, 'application/pdf'); }).catch(fail).then(function () { b.disabled = false; }); } }),
        el('button', { class: 'admin-btn', type: 'button', text: '⬇ Monthly summary CSV', onclick: function () { api('POST', { action: 'acc_csv', kind: 'summary', year: ye.value }).then(function (j) { saveText(j.name, j.csv); }).catch(fail); } })]));
    }
    if (pick === 'vat') {
      card.appendChild(el('h2', { text: '🧾 Invoices & VAT' }));
      var info = el('div'); card.appendChild(info);
      api('POST', { action: 'acc_get' }).then(function (j) {
        var on = el('input', { type: 'checkbox' }); on.checked = j.tax.vat_on;
        var rate = el('input', { value: j.tax.vat_rate == null ? '' : j.tax.vat_rate, inputmode: 'decimal', placeholder: 'e.g. 7.5' });
        info.appendChild(el('p', { class: 'admin-hint', text: 'Invoices show the company name, RC, TIN, address, a number in unbroken order (SGL-INV-' + thisYear + '-00001, 00002…; orders from before ' + j.numbering_from + ' keep the number they were sent with), the date, every line with add-ons and discounts, the customer, and whether it is paid. Refunds get credit notes (SGL-CN-…).' }));
        info.appendChild(el('p', { class: 'admin-warn', text: '⚖️ VAT is ' + (j.tax.vat_on ? 'ON at ' + j.tax.vat_rate + '%' : 'OFF') + '. Only charge VAT if your accountant confirms you must. ' + j.note }));
        info.appendChild(el('label', { class: 'admin-check' }, [on, ' Charge VAT (shown inside your prices on new invoices)']));
        info.appendChild(field('VAT rate (%)', rate));
        info.appendChild(el('p', { class: 'admin-meta', text: 'Your prices stay the same: the invoice shows "Amount before VAT" and the VAT inside the total. Invoices already issued keep what they showed.' + (j.tax.vat_from ? ' VAT on since ' + j.tax.vat_from + '.' : '') }));
        info.appendChild(el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'Save', onclick: function () { api('POST', { action: 'acc_tax_save', tax: { vat_on: on.checked, vat_rate: rate.value } }).then(function () { flash('Saved'); render(); }).catch(fail); } }));
      }).catch(fail);
    }
  }

  // ---------- 🛡 Data protection (Phase 8): requests, retention, incidents, checklist, AI and processors ----------
  function dataProtCard() {
    var card = el('div', { class: 'admin-card admin-settings' }, [el('h2', { text: '🛡 Data protection' }),
      el('p', { class: 'admin-warn', text: '⚖️ A working aid for the Nigeria Data Protection Act, not legal advice. Check what applies to you with a lawyer or the NDPC.' })]);
    var tabs = [['req', 'Requests'], ['ret', 'Retention'], ['inc', 'Incidents'], ['chk', 'Checklist'], ['ai', 'AI & companies']];
    var pick = state.dpTab || 'req';
    var bar = el('div', { class: 'admin-tabs admin-subtabs' }, tabs.map(function (t) { return el('button', { type: 'button', 'aria-pressed': String(t[0] === pick), text: t[1], onclick: function () { state.dpTab = t[0]; render(); } }); }));
    card.appendChild(bar);
    var out = el('div'); card.appendChild(out);
    var D = null;
    function call(body) { return api('POST', body).then(function (j) { if (j.settings) { D = j; draw(); } return j; }); }
    function draw() {
      out.textContent = '';
      var today = todayNg();
      if (pick === 'req') {
        out.appendChild(el('p', { class: 'admin-hint', text: 'People ask on sirraddo.com.ng/my-data. Check it is really them (e.g. message the WhatsApp number on their order), then: Find their records → Send a copy, correct them in the order, or Erase. Erasing keeps invoices, receipts and payments (tax law) and removes everything else.' }));
        var days = el('input', { value: D.settings.response_days, inputmode: 'numeric' });
        out.appendChild(el('div', { class: 'admin-actions' }, [field('Days to answer', days), el('button', { class: 'admin-btn', type: 'button', text: 'Save', onclick: function () { call({ action: 'dp_save', settings: { response_days: days.value } }).then(function () { flash('Saved'); }).catch(fail); } })]));
        if (!D.requests.length) out.appendChild(el('p', { class: 'admin-empty', text: 'No data requests yet.' }));
        D.requests.forEach(function (q) {
          var late = q.status === 'open' && q.due < today, note = el('input', { value: q.note || '', placeholder: 'What you did (kept on record)' });
          var res = el('div');
          out.appendChild(el('div', { class: 'admin-card' + (late ? ' is-late' : '') }, [
            el('b', { text: 'DR-' + q.id + ' · ' + (D.kinds[q.kind] || q.kind) }), ' ', badge(q.status === 'open' ? (late ? 'Late: due ' + q.due : 'Due ' + q.due) : q.status === 'done' ? 'Done' : 'Refused', q.status === 'open' ? (late ? 'is-lost' : 'is-new') : 'is-won'),
            el('p', { class: 'admin-meta', text: q.name + ' · ' + (q.contact || '') + (q.email ? ' · ' + q.email : '') + ' · asked ' + when(q.created_at) }),
            q.details ? el('p', { text: q.details }) : null, note,
            el('div', { class: 'admin-actions' }, [
              el('button', { class: 'admin-btn', type: 'button', text: '🔎 Find their records', onclick: function () {
                api('POST', { action: 'dp_find', contact: q.contact, email: q.email }).then(function (j) {
                  res.textContent = '';
                  if (!j.records.length) { res.appendChild(el('p', { class: 'admin-meta', text: 'Nothing found with that phone or email.' })); return; }
                  var ids = j.records.map(function (x) { return x.id; });
                  res.appendChild(el('p', { class: 'admin-meta', text: j.records.map(function (x) { return 'SGL-' + String(x.id).padStart(4, '0') + ' ' + x.interest + ((x.payments || []).length ? ' (paid: money records kept)' : '') + (x.erased ? ' (already erased)' : ''); }).join(' · ') }));
                  res.appendChild(el('div', { class: 'admin-actions' }, [
                    el('button', { class: 'admin-btn', type: 'button', text: '⬇ Copy of their data (file)', onclick: function () {
                      api('POST', { action: 'dp_export', ids: ids }).then(function (x) { var a = el('a', { href: URL.createObjectURL(new Blob([JSON.stringify(x, null, 2)], { type: 'application/json' })), download: 'DR-' + q.id + '-data.json' }); document.body.appendChild(a); a.click(); a.remove(); flash('Downloaded: send it to them privately'); }).catch(fail);
                    } }),
                    el('button', { class: 'admin-btn', type: 'button', text: '🗑 Erase their data', onclick: function () {
                      if (!window.confirm('Erase ' + ids.length + ' record(s)? Orders with payments keep only name, business, what was bought and amounts (for tax). This can\u2019t be undone.')) return;
                      api('POST', { action: 'dp_erase', ids: ids }).then(function (x) { flash(x.deleted + ' deleted, ' + x.kept_for_tax + ' kept for tax'); note.value = (note.value ? note.value + '. ' : '') + 'Erased ' + x.deleted + ', kept for tax ' + x.kept_for_tax; }).catch(fail);
                    } })]));
                }).catch(fail);
              } }),
              el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: '✓ Mark done', onclick: function () { call({ action: 'dp_request_update', id: q.id, status: 'done', note: note.value }).then(function () { flash('Marked done'); }).catch(fail); } }),
              el('button', { class: 'admin-btn', type: 'button', text: 'Refuse (with reason)', onclick: function () { call({ action: 'dp_request_update', id: q.id, status: 'refused', note: note.value }).catch(fail); } }),
              q.status !== 'open' ? el('button', { class: 'admin-btn', type: 'button', text: 'Reopen', onclick: function () { call({ action: 'dp_request_update', id: q.id, status: 'open', note: note.value }).catch(fail); } }) : null]), res]));
        });
      }
      if (pick === 'ret') {
        var R = D.settings.retention, ins = {};
        [['lead_months', 'Leads that never ordered (months)'], ['unpaid_months', 'Orders never paid (months)'], ['files_months', 'Files after delivery when they ticked "Save my files" (months)'], ['files_short_months', 'Files after delivery when they did not tick it (months)'], ['delivered_months', 'Customer details on finished orders (months; money records always kept 6+ years)']].forEach(function (x) { ins[x[0]] = el('input', { value: R[x[0]], inputmode: 'numeric' }); out.appendChild(field(x[1], ins[x[0]])); });
        out.appendChild(el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn', type: 'button', text: 'Save periods', onclick: function () { var r = {}; Object.keys(ins).forEach(function (k) { r[k] = ins[k].value; }); call({ action: 'dp_save', settings: { retention: r } }).then(function () { flash('Saved'); }).catch(fail); } }),
          el('button', { class: 'admin-btn', type: 'button', text: '🔎 Check what is due now', onclick: function () { call({ action: 'dp_retention_check' }).then(function () { flash('Checked'); }).catch(fail); } })]));
        out.appendChild(el('p', { class: 'admin-hint', text: 'On the 1st of each month the list below is made and you get an email. Nothing is deleted until you tap Approve for a group. Invoices, receipts, payments and refunds are never deleted.' }));
        var due = D.due;
        if (!due) out.appendChild(el('p', { class: 'admin-empty', text: 'No list yet: tap "Check what is due now".' }));
        else [['leads', 'Old leads (deleted)'], ['unpaid', 'Orders never paid (deleted)'], ['files', 'Uploaded files of delivered orders (files removed)'], ['finished', 'Finished orders (personal details erased, money records kept)']].forEach(function (g) {
          var list = due[g[0]] || [];
          out.appendChild(el('details', { class: 'admin-fold' }, [el('summary', { text: g[1] + ': ' + list.length }),
            el('p', { class: 'admin-meta', text: list.slice(0, 60).map(function (x) { return x.ref + ' ' + x.name + ' (' + x.interest + ', ' + x.since + ')'; }).join(' · ') || 'Nothing due.' }),
            list.length ? el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'Approve: ' + g[1].split(' (')[0].toLowerCase() + ' (' + list.length + ')', onclick: function () {
              if (!window.confirm('Approve ' + list.length + '? This can\u2019t be undone.')) return;
              call({ action: 'dp_retention_approve', group: g[0] }).then(function (j) { flash('Done: ' + j.done.done); }).catch(fail);
            } }) : null]));
        });
        out.appendChild(el('p', { class: 'admin-meta', text: due ? 'List made ' + when(due.made) : '' }));
      }
      if (pick === 'inc') {
        out.appendChild(el('p', { class: 'admin-hint', text: 'Record any security incident with personal data: a lost phone with admin open, a wrong email with someone else\u2019s invoice, a leaked key, a hacked account. The NDPC may need to be told within 72 hours of you finding it; you get a reminder until it is reported or ticked.' }));
        var blank = { title: '', found_at: new Date().toISOString().slice(0, 16), steps: {} };
        [blank].concat(D.breaches).forEach(function (b) {
          var f = { title: el('input', { value: b.title || '', placeholder: 'e.g. Invoice emailed to the wrong customer' }), found: el('input', { type: 'datetime-local', value: String(b.found_at || '').slice(0, 16) }), happened: el('input', { value: b.happened || '', placeholder: 'When it happened (if known)' }),
            what: el('textarea', { rows: '3', placeholder: 'What happened' }), affected: el('textarea', { rows: '2', placeholder: 'Who is affected' }), types: el('input', { value: b.data_types || '', placeholder: 'What data (names, phones, emails, payments…)' }), people: el('input', { value: b.people == null ? '' : b.people, inputmode: 'numeric', placeholder: 'How many people' }),
            actions: el('textarea', { rows: '3', placeholder: 'What was done, with times' }), reported: el('input', { type: 'date', value: b.reported_at ? String(b.reported_at).slice(0, 10) : '' }), closed: el('input', { type: 'checkbox' }) };
          f.what.value = b.what || ''; f.affected.value = b.affected || ''; f.actions.value = b.actions || ''; f.closed.checked = b.status === 'closed';
          var steps = {}, stepBox = el('div', null, D.steps.map(function (st) { var c = el('input', { type: 'checkbox' }); c.checked = !!(b.steps || {})[st[0]]; steps[st[0]] = c; return el('label', { class: 'admin-check' }, [c, ' ' + st[1]]); }));
          var isNew = !b.id;
          out.appendChild(el('details', { class: 'admin-fold', open: isNew && !D.breaches.length ? null : null }, [el('summary', { text: isNew ? '＋ Record an incident' : (b.status === 'closed' ? '✅ ' : '⚠️ ') + b.title + ' · found ' + when(b.found_at) + (b.status === 'open' && !b.reported_at && !(b.steps || {}).ndpc ? ' · report by ' + when(b.deadline) : '') }),
            field('Title', f.title), field('Found (date and time)', f.found), field('Happened', f.happened), field('What happened', f.what), field('Who is affected', f.affected), field('What data', f.types), field('How many people', f.people), field('What was done', f.actions),
            el('b', { text: 'Checklist' }), stepBox, field('Reported to the NDPC on (if you reported it)', f.reported), el('label', { class: 'admin-check' }, [f.closed, ' Closed']),
            el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'Save', onclick: function () {
              var st = {}; Object.keys(steps).forEach(function (k) { st[k] = steps[k].checked; });
              call({ action: 'dp_breach_save', breach: { id: b.id, title: f.title.value, found_at: f.found.value ? new Date(f.found.value).toISOString() : '', happened: f.happened.value, what: f.what.value, affected: f.affected.value, data_types: f.types.value, people: f.people.value, actions: f.actions.value, steps: st, reported_at: f.reported.value || null, status: f.closed.checked ? 'closed' : 'open' } }).then(function () { flash('Saved'); }).catch(fail);
            } })]));
        });
      }
      if (pick === 'chk') {
        var C = D.settings.compliance, ci = {};
        out.appendChild(el('p', { class: 'admin-hint', text: 'Fill in what you know; leave blank what you don\u2019t. You get an email 30 days before the renewal and audit dates. Ask the NDPC or a lawyer whether you must register and file audit returns.' }));
        var status = select(D.statuses.map(function (x) { return [x, x || '— not set —']; }), C.registration_status); ci.registration_status = status;
        out.appendChild(field('NDPC registration status', status));
        [['registration_number', 'Registration number', 'text'], ['registration_date', 'Registered on', 'date'], ['registration_renewal', 'Renewal due', 'date'], ['audit_due', 'Next audit return due', 'date'], ['audit_last_filed', 'Last audit return filed', 'date'],
          ['dpo_name', 'Data protection officer: name', 'text'], ['dpo_email', 'DPO email', 'email'], ['dpo_phone', 'DPO phone', 'tel'], ['dpo_appointed', 'DPO appointed on', 'date'], ['dpco_name', 'Data protection compliance organisation (DPCO), if any', 'text']].forEach(function (x) {
          ci[x[0]] = el('input', { type: x[2], value: C[x[0]] || '' }); out.appendChild(field(x[1], ci[x[0]]));
        });
        ci.notes = el('textarea', { rows: '3' }); ci.notes.value = C.notes || ''; out.appendChild(field('Notes', ci.notes));
        out.appendChild(el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'Save checklist', onclick: function () { var c = {}; Object.keys(ci).forEach(function (k) { c[k] = ci[k].value; }); call({ action: 'dp_save', settings: { compliance: c } }).then(function () { flash('Saved'); }).catch(fail); } }));
      }
      if (pick === 'ai') {
        out.appendChild(el('h3', { text: 'What each AI feature sends' }));
        out.appendChild(el('ul', null, D.ai.map(function (a) { return el('li', null, [el('b', { text: a.feature + ': ' }), a.sends]); })));
        out.appendChild(el('p', { class: 'admin-hint', text: 'Payment card details never pass through our website (Paystack handles them). Passwords are stored only as scrambled hashes. Visitor statistics are counted on our own server, with no outside analytics.' }));
        out.appendChild(el('h3', { text: 'Companies that handle customer data' }));
        var list = D.settings.processors.map(function (p) { return Object.assign({}, p); }), box = el('div');
        function drawP() {
          box.textContent = '';
          list.forEach(function (p, i) {
            var ins2 = {}; ['name', 'role', 'data', 'where'].forEach(function (k) { ins2[k] = el('input', { value: p[k] || '', 'aria-label': k }); ins2[k].oninput = function () { p[k] = ins2[k].value; }; });
            box.appendChild(el('div', { class: 'print-row' }, [el('label', null, ['Company', ins2.name]), el('label', null, ['Does', ins2.role]), el('label', null, ['Data', ins2.data]), el('label', null, ['Where stored', ins2.where]), el('button', { class: 'admin-btn', type: 'button', text: '✕', 'aria-label': 'Remove', onclick: function () { list.splice(i, 1); drawP(); } })]));
          });
          box.appendChild(el('button', { class: 'admin-btn', type: 'button', text: '＋ Company', onclick: function () { list.push({ name: '', role: '', data: '', where: '' }); drawP(); } }));
        }
        drawP(); out.appendChild(box);
        out.appendChild(el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'Save list', onclick: function () { call({ action: 'dp_save', settings: { processors: list } }).then(function () { flash('Saved'); }).catch(fail); } }));
      }
    }
    call({ action: 'dp_get' }).catch(fail);
    return card;
  }

  // ---------- 📜 Policies & notices (Phase 8): every policy, notice and template, editable, with versions ----------
  function policiesCard() {
    var card = el('div', { class: 'admin-card admin-settings' }, [el('h2', { text: '📜 Policies & notices' }),
      el('p', { class: 'admin-warn', text: '⚖️ These are drafts written in plain language. Have a lawyer review them before you rely on them; nothing here is legal advice.' }),
      el('p', { class: 'admin-hint', text: 'Format: "## Heading" for a heading, an empty line between paragraphs, "- " at the start of a list line, **bold**, and [link text](/page). Saving makes a new version; consent records keep the version each person saw. The store templates use {store_name}, {store_phone}, {store_email}, {store_address}, {return_days}, {refund_days}, {no_return_items}, {date}.' })]);
    var out = el('div'); card.appendChild(out);
    function draw(d) {
      out.textContent = '';
      d.docs.forEach(function (doc) {
        var ta = el('textarea', { rows: doc.short ? '4' : '16', class: 'pol-text' }); ta.value = doc.body;
        var msg = el('p', { class: 'admin-meta' });
        out.appendChild(el('details', { class: 'admin-fold' }, [el('summary', { text: doc.title + ' · version ' + doc.version + (doc.custom ? ' · edited ' + when(doc.saved_at) : ' · built-in text') }),
          doc.page ? el('p', { class: 'admin-meta' }, ['Shows on ', el('a', { href: doc.page, target: '_blank', rel: 'noopener', text: 'sirraddo.com.ng' + doc.page })]) : null,
          ta, msg,
          el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'Save new version', onclick: function (e) {
            var b = e.currentTarget; b.disabled = true;
            api('POST', { action: 'policy_save', doc: doc.doc, body: ta.value }).then(function (j) { flash('Saved: version ' + j.docs.filter(function (x) { return x.doc === doc.doc; })[0].version); draw(j); }).catch(function (er) { msg.textContent = er.message; }).then(function () { b.disabled = false; });
          } })])]));
      });
      out.appendChild(el('details', { class: 'admin-fold' }, [el('summary', { text: '🧾 Consent records (latest 50)' }), el('div', null, (d.consents || []).slice(0, 50).map(function (c) {
        return el('p', { class: 'admin-meta', text: when(c.at) + ' · ' + c.form + (c.request_id ? ' · SGL-' + String(c.request_id).padStart(4, '0') : '') + ' · ' + (c.who || '') + ' · ' + (c.kind === 'notice' ? 'saw notice v' + c.version : (c.granted ? '✅ marketing yes' : '— marketing no') + ' (wording v' + c.version + ')') });
      }))]));
    }
    api('POST', { action: 'policy_list' }).then(draw).catch(fail);
    return card;
  }

  // ---------- Settings ----------
  // Settings are split into small sections (chips at the top) so there's no long scrolling.
  var SETTINGS_SECTIONS = [
    ['business', 'Bank & invoices'], ['messages', 'WhatsApp messages'], ['orders', 'Order desk'], ['policies', 'Policies & notices'], ['faq', 'FAQ'], ['samples', 'Design samples'], ['engine', 'Design engine'], ['health', 'Server health'], ['security', 'Login security'], ['activity', 'Activity log'], ['dataprot', 'Data protection'], ['wa', 'WhatsApp costs'], ['handover', 'Handover'],
    ['notices', 'Service notices'], ['reviews', 'Reviews'], ['email', 'Email usage'], ['keys', 'Keys & connections'], ['storelogins', 'Store logins'], ['ai', 'AI backup'], ['greetings', 'Festive greetings'], ['staff', 'Staff'], ['docs', 'Company documents'], ['backup', 'Backup']
  ];
  function renderSettings(view) {
    var s = state.settings;
    var pick = state.settingsTab || 'business';
    var bar = el('div', { class: 'admin-tabs admin-subtabs', role: 'group', 'aria-label': 'Settings sections' }, SETTINGS_SECTIONS.map(function (x) {
      return el('button', { type: 'button', 'aria-pressed': x[0] === pick ? 'true' : 'false', text: x[1], onclick: function () { state.settingsTab = x[0]; render(); } });
    }));
    view.appendChild(bar);
    // A form that saves only its own settings.
    function settingsForm(title, intro, build, check) {
      var inputs = {};
      function text(key, label, placeholder, area) {
        var inp = area ? el('textarea', { rows: 3, value: s[key] || '', placeholder: placeholder }) : el('input', { value: s[key] || '', placeholder: placeholder });
        inputs[key] = inp;
        return field(label, inp);
      }
      var form = el('form', { class: 'admin-card admin-settings' }, [el('h2', { text: title }), intro ? el('p', { class: 'admin-intro', text: intro }) : null]);
      build(form, text);
      form.appendChild(el('button', { class: 'btn btn--navy', type: 'submit', text: 'Save' }));
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var values = {};
        Object.keys(inputs).forEach(function (k) { values[k] = inputs[k].value.trim(); });
        var problem = check && check(values);
        if (problem) { setError(problem); return; }
        api('POST', { action: 'settings', settings: values }).then(function (j) { state.settings = j.settings || {}; setError(''); flash('Saved'); }).catch(fail);
      });
      return form;
    }
    if (pick === 'engine') { if (isOwner()) view.appendChild(engineCard()); else view.appendChild(el('p', { class: 'admin-empty', text: 'Only the owner can change this.' })); }
    if (pick === 'health') { if (isOwner()) view.appendChild(healthCard()); else view.appendChild(el('p', { class: 'admin-empty', text: 'Only the owner can see this.' })); }
    if (pick === 'samples') { if (isOwner()) view.appendChild(samplesCard()); else view.appendChild(el('p', { class: 'admin-empty', text: 'Only the owner can change this.' })); }
    if (pick === 'faq') { if (isOwner()) view.appendChild(faqCard()); else view.appendChild(el('p', { class: 'admin-empty', text: 'Only the owner can change the FAQ.' })); }
    if (pick === 'wa') view.appendChild(waCostCard());
    if (pick === 'security') { view.appendChild(twofaCard()); view.appendChild(sessionsCard(true)); view.appendChild(secSettingsCard()); if (isOwner()) view.appendChild(cspCard()); }
    if (pick === 'activity') view.appendChild(activityCard());
    if (pick === 'dataprot') { if (isOwner()) view.appendChild(dataProtCard()); else view.appendChild(el('p', { class: 'admin-empty', text: 'Only the owner can see this.' })); }
    if (pick === 'policies') { if (isOwner()) view.appendChild(policiesCard()); else view.appendChild(el('p', { class: 'admin-empty', text: 'Only the owner can change policies.' })); }
    if (pick === 'orders') {
      view.appendChild(autopilotCard());
      view.appendChild(proCheckUrlCard());
      view.appendChild(checkMapCard());
      if (isOwner()) view.appendChild(picSettingsCard());
      if (isOwner()) view.appendChild(animLibCard());
      if (isOwner()) view.appendChild(aiMotionCard());
      if (isOwner()) view.appendChild(animatePageCard());
      view.appendChild(settingsForm('Design approvals and downloads', 'How many free revisions each design order includes (more are flagged as paid), and how long a download link works.', function (f, text) {
        f.appendChild(text('free_revisions', 'Free revisions per order', '2'));
        f.appendChild(text('delivery_days', 'Download link works for (days)', '7'));
        f.appendChild(text('backup_keep_days', 'Keep daily backups for (days)', '14'));
      }, function (v) { return (v.free_revisions && !/^\d{1,2}$/.test(v.free_revisions)) || (v.delivery_days && !/^\d{1,3}$/.test(v.delivery_days)) || (v.backup_keep_days && !/^\d{1,3}$/.test(v.backup_keep_days)) ? 'Use whole numbers.' : ''; }));
      view.appendChild(followupCard());
      view.appendChild(quickRepliesCard());
      view.appendChild(alertsCard());
      view.appendChild(backupsCard());
    }
    if (pick === 'business') view.appendChild(settingsForm('Business phone', 'The number customers see on every page, button, email and document. It must be on WhatsApp too: the WhatsApp buttons use it. Leave empty to use 0901 165 3172.', function (f, text) {
      f.appendChild(text('business_phone', 'Business phone (also WhatsApp)', 'e.g. 0901 165 3172'));
    }, function (v) { var d = String(v.business_phone || '').replace(/\D/g, '').replace(/^234/, '0'); if (/^[789]\d{9}$/.test(d)) d = '0' + d; return v.business_phone && !/^0[789][01]\d{8}$/.test(d) ? 'Use a Nigerian mobile number, e.g. 0901 165 3172.' : ''; }));
    if (pick === 'business') view.appendChild(settingsForm('Bank details for invoices', null, function (f, text) {
      f.appendChild(text('bank_name', 'Bank', 'e.g. GTBank'));
      f.appendChild(text('account_name', 'Account name', 'SIRRADDO GLOBAL LIMITED'));
      f.appendChild(text('account_number', 'Account number', '10 digits'));
      f.appendChild(text('invoice_note', 'Note at the bottom of invoices', 'e.g. Work starts after the 70% deposit is received.', true));
    }, function (v) { return v.account_number && !/^\d{10}$/.test(v.account_number) ? 'Account number should be 10 digits.' : ''; }));
    if (pick === 'messages') view.appendChild(settingsForm('WhatsApp messages', 'Tap a message to change it. Leave it empty to use the standard one. You can use {name}, {package}, {amount}, {deposit}, {paid}, {balance}, {renewal_amount}, {renewal_due}, {preview_link} and {website}.', function (f, text) {
      // One fold per message, so the list stays short.
      Object.keys(TEMPLATES).forEach(function (k) {
        var custom = String(s[k] || '').trim();
        var d = el('details', { class: 'admin-fold' }, [el('summary', null, [el('span', { class: 'admin-fold-title', text: TEMPLATES[k].label }), badge(custom ? 'Your own' : 'Standard', custom ? 'is-new' : '')])]);
        var box = el('div', { class: 'admin-golive' }, [text(k, 'Message', TEMPLATES[k].text, true)]);
        d.appendChild(box);
        f.appendChild(d);
      });
    }));
    if (pick === 'handover' && isOwner()) view.appendChild(myIntroCard());
    if (pick === 'handover') view.appendChild(settingsForm('Handover pack', null, function (f, text) {
      f.appendChild(text('default_registrar', 'Domains I buy for customers are registered with (fills every handover pack)', 'e.g. Whogohost'));
      f.appendChild(text('handover_terms', 'Changes and support policy (shown in every handover pack)', DEFAULT_HANDOVER_TERMS, true));
    }));
    if (pick === 'notices') view.appendChild(noticesCard());
    if (pick === 'reviews') view.appendChild(reviewsCard());
    if (pick === 'email') view.appendChild(emailUsageCard());
    if (pick === 'greetings') view.appendChild(greetingsCard());
    if (pick === 'ai') view.appendChild(aiBackupCard());
    if (pick === 'keys') view.appendChild(vaultCard());
    if (pick === 'storelogins') { view.appendChild(storeLoginsCard()); view.appendChild(storeBranchesCard()); }
    if (pick === 'staff') staffSettings(view);
    if (pick === 'docs') companyDocs(view);
    if (pick === 'backup') view.appendChild(el('div', { class: 'admin-card admin-settings' }, [
      el('h2', { text: 'Backup' }),
      el('p', { class: 'admin-intro', text: 'Every Monday a backup of all your business data (customers, quotes, payments, website text, orders, change requests) is emailed to you as a file. Keep those emails. You can also download one now. It contains customer details, so keep it private.' }),
      el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn', type: 'button', text: 'Download backup now', onclick: function (e) { downloadFile('/api/requests?view=backup', 'sirraddo-backup.json.gz', e.currentTarget); } })])
    ]));
  }


  // ---------- Settings → AI backup: a third AI that answers when Gemini and Claude can't ----------

  // Settings → Keys & connections: every service key in one place, saved encrypted in the database (so a move to a new
  // server only needs the database address and the admin password). Values are never shown, only their last 4 characters.
  // All store owner logins (My store) in one place: reset, set a password yourself, switch on/off.
  // Every store's Staff & sales records and Branches status (for billing: on/off, limit, date switched on).
  function storeBranchesCard() {
    var list = el('div');
    var card = el('div', { class: 'admin-card' }, [el('h2', { text: 'Staff module and Branches (per store)' }),
      el('p', { class: 'admin-hint', text: 'Switch them on or off on each store\u2019s client card (Online store section). Branches is a paid add-on; the date it was switched on and the limit are here for billing.' }), list]);
    api('POST', { action: 'store_staff_admin', do: 'all' }).then(function (j) {
      if (!j.stores.length) { list.appendChild(el('p', { class: 'admin-meta', text: 'No store has them yet.' })); return; }
      list.appendChild(el('table', { class: 'admin-table' }, [el('tr', null, ['Store', 'Staff module', 'Staff', 'Branches', 'Limit', 'On since'].map(function (t) { return el('th', { text: t }); }))].concat(j.stores.map(function (x) {
        return el('tr', null, [el('td', { text: x.store + ' · SGL-' + String(x.id).padStart(4, '0') }), el('td', { text: x.module ? 'On' : 'Off' }), el('td', { text: String(x.staff) }),
          el('td', { text: x.branches.on ? 'On (' + x.branches.active + ' open)' : 'Off' }), el('td', { text: x.branches.limit ? String(x.branches.limit) : '' }), el('td', { text: x.branches.on && x.branches.on_at ? when(x.branches.on_at) : '' })]);
      }))));
    }).catch(fail);
    return card;
  }
  function storeLoginsCard() {
    var list = el('div');
    var card = el('div', { class: 'admin-card' }, [el('h2', { text: 'Store owner logins (My store)' }),
      el('p', { class: 'admin-hint', text: 'Every store owner who logs in at sirraddo.com.ng/mystore. “Reset password” gives a temporary one to send on WhatsApp (they choose their own when they log in). “Set a password myself” works straight away, e.g. for the demo store. To create a login, open the store’s client card → Online store → Store owner login.' }), list]);
    function draw() {
      api('POST', { action: 'store_logins_all' }).then(function (j) {
        list.innerHTML = '';
        if (!j.logins.length) list.appendChild(el('p', { class: 'admin-meta', text: 'No store logins yet.' }));
        j.logins.forEach(function (L) {
          var out = el('div');
          list.appendChild(el('div', { class: 'admin-golive' }, [
            el('div', null, [el('b', { text: (L.store || 'Store') + ' · SGL-' + String(L.request_id).padStart(4, '0') }),
              el('p', { class: 'admin-meta' }, [badge(!L.active ? 'Switched off' : L.must_change ? 'Waiting to choose their password' : 'Active', !L.active ? 'is-due' : L.must_change ? 'is-new' : 'is-won'), ' Username: ' + L.username + ' · last seen ' + (L.last_seen_at ? when(L.last_seen_at) : 'never')])]),
            el('div', { class: 'admin-actions' }, [
              el('button', { class: 'admin-btn', type: 'button', text: 'Reset password', onclick: function () {
                if (!window.confirm('Give ' + L.username + ' a new temporary password? They are logged out everywhere.')) return;
                api('POST', { action: 'store_login', id: L.request_id, do: 'reset' }).then(function (k) {
                  out.innerHTML = ''; out.appendChild(el('p', { class: 'admin-label', text: 'Temporary password (shown once): ' }));
                  out.appendChild(el('p', { class: 'staff-pass', text: k.password }));
                  out.appendChild(el('p', { class: 'admin-hint', text: 'Send it privately on WhatsApp. It works for ' + (k.temp_days || 3) + ' days.' }));
                }).catch(fail);
              } }),
              el('button', { class: 'admin-btn', type: 'button', text: 'Set a password myself', onclick: function () {
                var pw = window.prompt('New password for ' + L.username + ' (at least 8 characters). It works straight away.'); if (!pw) return;
                api('POST', { action: 'store_login', id: L.request_id, do: 'set', password: pw }).then(function () { flash('Password changed'); draw(); }).catch(fail);
              } }),
              el('button', { class: 'admin-btn', type: 'button', text: L.active ? 'Switch off' : 'Switch on', onclick: function () {
                api('POST', { action: 'store_login', id: L.request_id, do: 'active', active: !L.active }).then(function () { draw(); }).catch(fail);
              } }),
            ]), out]));
        });
      }).catch(function (e) { list.textContent = e.message; });
    }
    draw();
    return card;
  }
  function vaultCard() {
    var card = el('div', { class: 'admin-card admin-settings admin-vault' }, [
      el('h2', { text: 'Keys & connections' }),
      el('p', { class: 'admin-intro', text: 'The keys the website uses to talk to Paystack, email, AI, Cloudflare and Google. They are kept here encrypted, so if the site ever moves to another server it only needs the database address and your admin password: everything below comes along by itself. A new key is tested before it’s saved and works straight away. Keys are never shown again, only their last 4 characters.' })
    ]);
    var box = el('div', null, [el('p', { class: 'admin-meta', text: 'Loading…' })]);
    card.appendChild(box);
    var tests = {};
    function draw(j) {
      if (j.tests) tests = j.tests;
      box.innerHTML = '';
      if (j.locked) {
        var oldPw = el('input', { type: 'password', autocomplete: 'off', placeholder: 'Your previous admin password' });
        box.appendChild(el('div', { class: 'admin-hint' }, [
          el('b', { text: '🔒 These keys were saved with your previous admin password.' }),
          el('p', { text: 'Type the previous password once to unlock them with the new one.' }), oldPw,
          el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'Unlock', onclick: function () {
            api('POST', { action: 'vault_relock', old: oldPw.value }).then(function (r) { flash('Unlocked ' + r.relocked + ' key(s)'); draw(r); }).catch(fail);
          } })]));
      }
      (j.sealedProblems || []).forEach(function (t) { box.appendChild(el('p', { class: 'admin-error', text: '⚠️ ' + t })); });
      box.appendChild(el('div', { class: 'admin-actions' }, [
        el('button', { class: 'admin-btn', type: 'button', text: 'Test all', onclick: function () {
          this.disabled = true; var b = this; box.querySelectorAll('.vault-test').forEach(function (x) { x.textContent = 'Testing…'; });
          api('POST', { action: 'vault_test' }).then(draw).catch(fail).then(function () { b.disabled = false; });
        } }),
        el('button', { class: 'admin-btn', type: 'button', text: 'Copy keys from the server', title: 'Saves every key the server has into here', onclick: function () {
          if (!confirm('Copy every key the server has into here (replacing what is saved)?')) return;
          api('POST', { action: 'vault_import' }).then(function (r) { flash('Copied ' + r.copied + ' key(s)'); draw(r); }).catch(fail);
        } })
      ]));
      var group = '';
      j.keys.forEach(function (k) {
        if (k.group !== group) { group = k.group; box.appendChild(el('h3', { class: 'admin-h2', text: group })); }
        var t = tests[k.key];
        var state = k.saved ? ['Saved ' + (k.end || ''), 'is-won'] : k.envOnly ? ['On the server only', 'is-new'] : ['Missing', 'is-due'];
        var inp = k.key === 'GOOGLE_SERVICE_ACCOUNT' ? el('textarea', { rows: 3, autocomplete: 'off', spellcheck: 'false', placeholder: 'Paste the whole JSON key file' })
          : el('input', { type: 'password', autocomplete: 'off', spellcheck: 'false', placeholder: k.saved ? 'Paste a new value to replace it' : 'Paste the key' });
        var row = el('details', { class: 'admin-fold vault-row' }, [
          el('summary', null, [el('span', { class: 'admin-fold-title', text: k.label }), badge(state[0], state[1])]),
          el('p', { class: 'admin-meta vault-test', text: t ? (t.ok === true ? '✅ ' : t.ok === false ? '❌ ' : '• ') + t.note : (k.at ? 'Saved ' + niceDay(k.at.slice(0, 10)) + (k.from === 'server' ? ' (copied from the server)' : '') : '') }),
          el('p', { class: 'admin-hint', text: 'Where to get it: ' + k.where }),
          inp,
          el('div', { class: 'admin-actions' }, [
            el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'Test & save', onclick: function () {
              var b = this; b.disabled = true; b.textContent = 'Testing…';
              api('POST', { action: 'vault_save', key: k.key, value: inp.value }).then(function (r) { tests[k.key] = r.test; flash('Saved and working'); draw(r); })
                .catch(fail).then(function () { b.disabled = false; b.textContent = 'Test & save'; });
            } }),
            k.saved ? el('button', { class: 'admin-btn', type: 'button', text: 'Remove', onclick: function () {
              if (!confirm('Remove the saved ' + k.label + '? The site falls back to the server’s copy, if it has one.')) return;
              api('POST', { action: 'vault_remove', key: k.key }).then(draw).catch(fail);
            } }) : null
          ])
        ]);
        box.appendChild(row);
      });
    }
    api('POST', { action: 'vault' }).then(draw).catch(function (e) { box.textContent = ''; box.appendChild(el('p', { class: 'admin-error', text: e.message })); });
    return card;
  }
  function aiBackupCard() {
    var card = el('div', { class: 'admin-card admin-settings admin-aib' }, [el('h2', { text: 'AI backup' }),
      el('p', { class: 'admin-intro', text: 'A third AI that answers by itself whenever Gemini and Claude are busy, out of their limit or not working, so the website chat, "Write it for me" and your admin AI tools keep going. Customers don\'t see any difference.' })]);
    var box = el('div'); card.appendChild(box);
    box.appendChild(el('p', { class: 'admin-hint', text: 'Loading…' }));
    function draw(st) {
      box.textContent = '';
      var svc = el('select', { 'aria-label': 'AI service' });
      Object.keys(st.services).forEach(function (k) { svc.appendChild(el('option', { value: k, text: st.services[k].label })); });
      svc.value = st.service;
      var key = el('input', { type: 'password', autocomplete: 'off', placeholder: st.hasKey ? 'Saved (ends …' + st.keyEnd + '). Paste a new one to change it.' : 'Paste the API key here', spellcheck: 'false' });
      var model = el('input', { value: st.model, placeholder: '', spellcheck: 'false', autocapitalize: 'none' });
      var base = el('input', { value: st.base, placeholder: 'https://…/v1', spellcheck: 'false', autocapitalize: 'none' });
      var baseF = field('Service address (only for "Other")', base);
      var on = el('input', { type: 'checkbox' }); on.checked = st.hasKey ? st.on : true;
      var how = el('div', { class: 'admin-aib-how' });
      function sync() {
        var d = st.services[svc.value];
        model.placeholder = d.model || 'model name';
        if (!st.hasKey || svc.value !== st.service) model.value = d.model || model.value;
        baseF.hidden = svc.value !== 'custom';
        how.textContent = '';
        how.appendChild(el('b', { text: 'How to get the key' }));
        var ol = el('ol');
        if (d.keys) ol.appendChild(el('li', null, ['Open ', el('a', { href: d.keys, target: '_blank', rel: 'noopener', text: d.keys.replace(/^https:\/\//, '') }), ' and sign up or log in.']));
        ol.appendChild(el('li', { text: 'Create a new API key (name it "SIRRADDO website") and copy it.' }));
        ol.appendChild(el('li', { text: 'Paste it below, tap Save, then Test.' }));
        how.appendChild(ol);
        if (d.note) how.appendChild(el('p', { class: 'admin-hint', text: d.note }));
      }
      svc.addEventListener('change', sync);
      box.appendChild(field('AI service', svc));
      box.appendChild(how);
      box.appendChild(field('API key', key, 'Stored encrypted. It is never shown again, not even to you here. Don\'t paste it in WhatsApp or chats.'));
      box.appendChild(field('Model', model, 'Leave the suggested one unless you know you want another.'));
      box.appendChild(baseF);
      box.appendChild(el('label', { class: 'admin-check' }, [on, ' Use the backup when Gemini and Claude can\'t answer']));
      sync();
      var res = el('p', { class: 'admin-aib-res', role: 'status' });
      var save = el('button', { class: 'btn btn--navy', type: 'button', text: 'Save' });
      var test = el('button', { class: 'admin-btn', type: 'button', text: 'Test it', disabled: !st.hasKey });
      save.addEventListener('click', function () {
        save.disabled = true;
        api('POST', { action: 'ai_backup_save', service: svc.value, key: key.value.trim(), model: model.value.trim(), base: base.value.trim(), on: on.checked })
          .then(function (j) { flash('Saved'); draw(j); test2(); }).catch(function (e) { save.disabled = false; fail(e); });
      });
      function test2() {
        var t = box.querySelector('.admin-aib-test'); if (t) t.click();
      }
      test.classList.add('admin-aib-test');
      test.addEventListener('click', function () {
        test.disabled = true; res.className = 'admin-aib-res'; res.textContent = 'Asking the backup AI…';
        api('POST', { action: 'ai_backup_test' }).then(function (j) {
          test.disabled = false;
          res.className = 'admin-aib-res ' + (j.ok ? 'is-ok' : 'is-bad');
          res.textContent = j.ok ? '✓ Working. It answered in ' + (j.ms / 1000).toFixed(1) + ' s: "' + j.reply + '"' : '✗ ' + j.error;
        }).catch(function (e) { test.disabled = false; fail(e); });
      });
      box.appendChild(el('div', { class: 'admin-actions' }, [save, test]));
      box.appendChild(res);
      var u = st.used || {};
      var lines = [];
      if (st.hasKey) lines.push(st.on ? 'Status: on, ready to step in.' : 'Status: switched off.');
      if (u.count) lines.push('Answered ' + u.count + ' time' + (u.count === 1 ? '' : 's') + ' this month' + (u.lastAt ? ' (last: ' + new Date(u.lastAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) + ')' : '') + '.');
      else if (st.hasKey) lines.push('It hasn\'t had to answer this month: Gemini and Claude handled everything.');
      if (u.lastError && u.lastErrorAt && (!u.lastAt || u.lastErrorAt > u.lastAt)) lines.push('Last problem (' + new Date(u.lastErrorAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) + '): ' + u.lastError);
      lines.forEach(function (l) { box.appendChild(el('p', { class: 'admin-hint', text: l })); });
      if (st.hasKey) box.appendChild(el('button', { class: 'admin-btn admin-btn--danger', type: 'button', text: 'Remove the backup', onclick: function () {
        if (!window.confirm('Remove the backup AI and its key?')) return;
        api('POST', { action: 'ai_backup_save', remove: true }).then(function (j) { flash('Removed'); draw(j); }).catch(fail);
      } }));
    }
    api('POST', { action: 'ai_backup' }).then(draw).catch(function (e) { box.textContent = ''; box.appendChild(el('p', { class: 'admin-error', text: e.message })); });
    return card;
  }

  // ---------- CSV export ----------
  function exportCsv() {
    var cols = [
      ['id', 'ID'], ['created_at', 'Created'], ['source', 'Source'], ['name', 'Name'], ['contact', 'Contact'], ['email', 'Email'], ['business', 'Business'],
      ['interest', 'Package'], ['status', 'Status'], ['follow_up_on', 'Follow up on'], ['quote_amount', 'Quote (NGN)'],
      ['_paid', 'Paid (NGN)'], ['_balance', 'Balance (NGN)'], ['project_stage', 'Project stage'], ['live_on', 'Live on'],
      ['renewal_amount', 'Renewal (NGN)'], ['renewal_due', 'Renewal due'], ['details', 'Summary'], ['notes', 'Notes']
    ];
    var rows = state.requests.filter(matches);
    var q = function (v) {
      var s = v == null ? '' : String(v);
      if (/^[=+\-@]/.test(s)) s = "'" + s; // stop spreadsheets treating text as a formula
      return '"' + s.replace(/"/g, '""') + '"';
    };
    var lines = [cols.map(function (c) { return q(c[1]); }).join(',')];
    rows.forEach(function (r) {
      var x = Object.assign({}, r, { _paid: paid(r), _balance: balance(r) });
      lines.push(cols.map(function (c) { return q(x[c[0]]); }).join(','));
    });
    var blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    var a = el('a', { href: URL.createObjectURL(blob), download: 'sirraddo-requests-' + today() + '.csv' });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
    flash('Exported ' + rows.length + ' row(s)');
  }

  // ---------- Invoices and receipts (print, or Save as PDF) ----------
  var LOGO = '<svg viewBox="0 0 208 60" width="170" aria-hidden="true"><text x="0" y="33" textLength="206" lengthAdjust="spacing" font-family="Inter, Arial Black, Arial, sans-serif" font-weight="900" font-size="40" letter-spacing="-1"><tspan fill="#13254F">SI</tspan><tspan fill="#D9A21B">RR</tspan><tspan fill="#13254F">A</tspan><tspan fill="#D9A21B">DD</tspan><tspan fill="#13254F">O</tspan></text><rect fill="#13254F" x="1" y="40" width="168" height="3"/><rect fill="#D9A21B" x="169" y="40" width="37" height="3"/><text fill="#13254F" x="1" y="57" textLength="205" lengthAdjust="spacing" font-family="Inter, Arial, sans-serif" font-weight="700" font-size="10.5">GLOBAL LIMITED</text></svg>';
  function h(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }
  // Invoices and receipts live at /doc?t=...: a page the customer can open, print or save as PDF.
  function ensureDoc(r) {
    if (r.doc_token) return Promise.resolve(r);
    return api('POST', { action: 'doc_link', id: r.id }).then(function (row) { replaceRequest(row); return row; });
  }
  function docAction(r, type, how) {
    var label = type === 'receipt' ? 'receipt' : type === 'handover' ? 'handover pack' : 'invoice';
    if (how === 'email') {
      flash('Sending ' + label + '…');
      return api('POST', { action: 'send_doc', id: r.id, type: type })
        .then(function (j) { if (j.row) replaceRequest(j.row); setError(''); flash(cap(label) + ' emailed to ' + j.to); delete state.justPaid[r.id]; render(); })
        .catch(fail);
    }
    // Open the new tab straight away (phones block tabs opened after a delay), then point it at the link.
    var win = window.open('', '_blank');
    ensureDoc(r).then(function (row) {
      var url;
      if (how === 'whatsapp') {
        var tpl = type === 'receipt' ? 'tpl_receipt' : type === 'renewal' ? 'tpl_renewal' : type === 'handover' ? 'tpl_handover' : 'tpl_invoice';
        var withLink = Object.assign({}, row, { _docType: type });
        var text = fill(state.settings[tpl] || TEMPLATES[tpl].text, withLink);
        if (text.indexOf(docUrl(row, type)) === -1) text += '\n' + docUrl(row, type);
        url = 'https://wa.me/' + waNumber(row.contact) + '?text=' + encodeURIComponent(text);
        delete state.justPaid[r.id];
      } else url = docUrl(row, type);
      if (win) win.location.href = url; else window.location.href = url;
      render();
    }).catch(function (e) { if (win) win.close(); fail(e); });
  }
  function docsBlock(r) {
    var hasQuote = r.quote_amount != null, hasPay = payments(r).length > 0;
    var box = el('div', { class: 'admin-docs' }, [el('span', { class: 'admin-label', text: 'Invoice and receipt' })]);
    if (state.justPaid[r.id] && hasPay) box.appendChild(el('p', { class: 'admin-callout', text: 'Payment recorded. Send the receipt?' }));
    var num = waNumber(r.contact), mail = emailOf(r);
    function line(type, label, enabled, why) {
      var row = el('div', { class: 'admin-doc-row' }, [el('span', { text: label })]);
      row.appendChild(el('button', { class: 'admin-btn', type: 'button', text: 'View', disabled: !enabled, title: enabled ? null : why, onclick: function () { docAction(r, type, 'view'); } }));
      if (num) row.appendChild(el('button', { class: 'admin-btn admin-btn--wa', type: 'button', text: 'WhatsApp', disabled: !enabled, title: enabled ? null : why, onclick: function () { docAction(r, type, 'whatsapp'); } }));
      if (mail) row.appendChild(el('button', { class: 'admin-btn', type: 'button', text: 'Email', disabled: !enabled || !state.canEmail,
        title: !enabled ? why : !state.canEmail ? 'Set up a sending domain in Resend and LEAD_EMAIL_FROM first' : null, onclick: function () { docAction(r, type, 'email'); } }));
      return row;
    }
    box.appendChild(line('receipt', 'Receipt', hasPay, 'Record a payment first'));
    box.appendChild(line('invoice', 'Invoice', hasQuote, 'Add a quote first'));
    if (state.canPay && hasQuote && (balance(r) > 0 || !paid(r, 'project'))) {
      var payRow = el('div', { class: 'admin-doc-row' }, [el('span', { text: 'Pay online' })]);
      payRow.appendChild(el('button', { class: 'admin-btn', type: 'button', text: 'Copy pay link', onclick: function (e) {
        var b = e.currentTarget;
        ensureDoc(r).then(function (row) { copyText(location.origin + '/pay?t=' + row.doc_token, 'Pay link', b); }).catch(fail);
      } }));
      box.appendChild(payRow);
      box.appendChild(el('p', { class: 'admin-hint', text: 'Payments made on Paystack are recorded here automatically, with the receipt emailed. No need to add them by hand.' }));
    }
    if (!mail) box.appendChild(el('p', { class: 'admin-hint', text: 'No email for this customer. Add one under "Edit customer details" to email documents.' }));
    else if (!state.canEmail) box.appendChild(el('p', { class: 'admin-hint', text: 'Emailing customers starts once your domain is verified in Resend (LEAD_EMAIL_FROM).' }));
    return box;
  }

  // ---------- Start ----------
  // Log in: the password (or username + password) once → a server-side session token; with two-step login on, a code
  // from the authenticator app (or email) first. The password itself is never stored on the device.
  function keepToken(token, remember) {
    password = token;
    try {
      if (remember) { localStorage.setItem(LONG, token); sessionStorage.removeItem(KEY); }
      else { sessionStorage.setItem(KEY, token); localStorage.removeItem(LONG); }
    } catch (err) { /* ignore */ }
    state.remember = remember;
    load();
  }
  function askCode(j, remember) {
    var form = $('login'), err = $('login-error');
    var box = el('div', { class: 'admin-2fa' }, [el('h2', { text: 'Two-step login' }),
      el('p', { class: 'admin-hint', text: j.method === 'email' ? 'We emailed a 6-digit code to ' + (j.sent_to || 'your email') + '. Type it here (it works for 10 minutes).' : 'Open your authenticator app and type the 6-digit code for SIRRADDO admin.' })]);
    var code = el('input', { inputmode: 'numeric', autocomplete: 'one-time-code', placeholder: '123456', 'aria-label': 'Code', maxlength: '13' });
    var go = el('button', { class: 'btn btn--navy', type: 'button', text: 'Continue' });
    box.appendChild(code); box.appendChild(go);
    box.appendChild(el('p', { class: 'admin-hint', text: 'Lost your phone? Type one of your recovery codes (like a1b2c3-d4e5f6) instead.' }));
    form.style.display = 'none'; form.parentNode.insertBefore(box, form);
    code.focus();
    function send() {
      err.textContent = ''; go.disabled = true;
      fetch('/api/requests', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'login_2fa', ticket: j.ticket, code: code.value }) })
        .then(function (r) { return r.json().then(function (x) { if (!r.ok) throw Object.assign(new Error(x.error || 'Failed'), { status: r.status }); return x; }); })
        .then(function (x) { box.remove(); form.style.display = ''; keepToken(x.token, remember); })
        .catch(function (e2) { go.disabled = false; if (e2.status === 401 && /expired|again/i.test(e2.message)) { box.remove(); form.style.display = ''; } box.appendChild(el('p', { class: 'admin-error', text: e2.message })); });
    }
    go.addEventListener('click', send);
    code.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); send(); } });
  }
  $('login').addEventListener('submit', function (e) {
    e.preventDefault();
    $('login-error').textContent = '';
    var user = ($('username') && $('username').value || '').trim().toLowerCase();
    var remember = !!($('remember') && $('remember').checked);
    if (STAFF_PAGE) {
      if (!user) { $('login-error').textContent = 'Type your username.'; return; }
      typedPw = $('password').value;
      password = 'su.' + b64url(user) + '.' + b64url(typedPw);
    } else password = $('password').value;
    $('password').value = '';
    api('POST', { action: 'login', remember: remember }).then(function (j) {
      if (j.need_2fa) { password = null; askCode(j, remember); return; }
      keepToken(j.token, remember);
    }).catch(function (err) { logout(); $('login-error').textContent = err.message; });
  });
  $('logout').addEventListener('click', logout);
  Array.prototype.forEach.call(document.querySelectorAll('.admin-tabs button'), function (b) {
    b.addEventListener('click', function () { setTab(b.getAttribute('data-tab')); });
  });
  // An invite link (/staff?invite=…): choose your own password, then you're logged in.
  var inviteTok = STAFF_PAGE ? new URLSearchParams(location.search).get('invite') : null;
  if (inviteTok) {
    var lf = $('login');
    var pw1 = el('input', { type: 'password', autocomplete: 'new-password', placeholder: '8+ characters with a number' }), pw2 = el('input', { type: 'password', autocomplete: 'new-password' });
    var msg = el('p', { class: 'admin-error', role: 'alert' });
    var box = el('div', { class: 'admin-2fa' }, [el('h2', { text: 'Welcome to the SIRRADDO team' }), el('p', { class: 'admin-hint', text: 'Choose your password. Your username is in the email. Next time you log in at sirraddo.com.ng/staff.' }),
      field('New password', pw1), field('Type it again', pw2), msg,
      el('button', { class: 'btn btn--navy', type: 'button', text: 'Save and log in', onclick: function (e) {
        msg.textContent = '';
        if (pw1.value !== pw2.value) { msg.textContent = 'The two passwords are different.'; return; }
        var b = e.currentTarget; b.disabled = true;
        fetch('/api/requests', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'staff_invite_accept', invite: inviteTok, password: pw1.value }) })
          .then(function (r) { return r.json().then(function (x) { if (!r.ok) throw new Error(x.error || 'Failed'); return x; }); })
          .then(function (x) { history.replaceState(null, '', location.pathname); box.remove(); lf.style.display = ''; keepToken(x.token, false); })
          .catch(function (er) { b.disabled = false; msg.textContent = er.message; });
      } })]);
    lf.style.display = 'none'; lf.parentNode.insertBefore(box, lf);
  } else if (password) load();
})();
