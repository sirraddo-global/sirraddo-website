// 🎨 /design-samples in the browser: draws each sample with the real design tools (assets/studio.js) only when it
// scrolls into view (fast on a slow phone), marks sample contacts with a faint SAMPLE, plays the animated status
// samples with the Phase 9 styles, and runs the filters (business, occasion, colour, design type).
(function () {
  'use strict';
  var dataEl = document.getElementById('dsx-data');
  if (!dataEl) return;
  var D; try { D = JSON.parse(dataEl.textContent); } catch (e) { return; }
  var byId = {}; D.samples.forEach(function (s) { byId[s.id] = s; });
  var SAMPLE_RE = /0800\s?000\s?0000|08000000000|yourbusiness|@yourbusiness/i;
  var W = 360; // drawing width (CSS shows it at the card's width; sharp on phones)

  function ready(fn) { if (window.SirStudio && window.SirAnim) fn(); else setTimeout(function () { ready(fn); }, 120); }
  function el(t, cls) { var n = document.createElement(t); if (cls) n.className = cls; return n; }
  function colours(s) { var c = String(s.colours || '').split(',').map(function (x) { return x.trim(); }); return { bg: c[0] || '#13254F', accent: c[1] || '#D9A21B', light: c[2] || '#F7F5F0' }; }
  // Text on the accent colour: dark ink on a light accent, white on a dark one.
  function onAccent(a, dark) { var h = String(a).replace('#', ''); if (h.length !== 6) return dark; var r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16); return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.55 ? dark : '#FFFFFF'; }
  function fname(u) { return String(u).split('/').pop().split('?')[0]; }

  // ---------- the faint SAMPLE mark over sample phone numbers, e-mails and web addresses ----------
  function markSamples(cv, recs) {
    var c = cv.getContext('2d');
    (recs || []).forEach(function (r) {
      if (!SAMPLE_RE.test(r.text)) return;
      c.save(); c.setTransform(r.m[0], r.m[1], r.m[2], r.m[3], r.m[4], r.m[5]); c.font = r.font; c.textAlign = r.align || 'left'; c.textBaseline = r.base || 'alphabetic';
      var full = c.measureText(r.text).width, w = Math.min(full, r.maxW || 1e9), k = full ? w / full : 1, h = parseFloat((/(\d+(?:\.\d+)?)px/.exec(r.font) || [0, 20])[1]);
      var x0 = r.align === 'center' ? r.x - w / 2 : r.align === 'right' || r.align === 'end' ? r.x - w : r.x, yc = r.y - h * 0.35;
      // The mark sits on the number or address itself, not on the words before it ("Call / WhatsApp:").
      var m = SAMPLE_RE.exec(r.text), mx = x0 + w / 2;
      if (m) { var a = c.measureText(r.text.slice(0, m.index)).width * k, b = c.measureText(m[0]).width * k; mx = x0 + a + b / 2; }
      stamp(c, mx, yc, Math.max(h * 0.9, 9), r.fill || '#000');
      c.restore();
    });
  }
  function stamp(c, x, y, size, ink) {
    c.save(); c.translate(x, y); c.rotate(-0.12); c.font = '800 ' + size + 'px Inter, Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.globalAlpha = 0.32; c.lineWidth = Math.max(1, size * 0.12); c.strokeStyle = '#FFFFFF'; c.strokeText('SAMPLE', 0, 0); c.fillStyle = '#C62828'; c.fillText('SAMPLE', 0, 0); c.restore();
  }
  // Puts a drawn design into the card at full width (CSS keeps its shape).
  function show(box, cv, label) { cv.className = 'dsx-cv'; cv.setAttribute('aria-hidden', 'true'); box.innerHTML = ''; box.appendChild(cv); box.classList.add('is-drawn'); }

  // ---------- designs from the studio (flyers, menus, posts, packs, invitations, cards, status) ----------
  var packIndex = {};
  D.samples.forEach(function (s) { if (s.kind === 'pack' && !s.own) { packIndex[s.pack] = packIndex[s.pack] || 0; s._pi = packIndex[s.pack]++; } });
  function studioOpts(s) {
    var size = s.size === 'status' ? 'status' : s.size === 'square' ? 'square' : 'post';
    var o = { service: s.kind === 'pack' ? s.service : s.kind === 'invite' ? 'Invitation design' : s.kind === 'social' ? 'Flyer design' : s.service, size: size, words: s.words, business: s.business,
      info: Object.assign({ phone: D.phone, address: s.place }, s.info || {}), photos: (s.photos || []).map(function (u) { return { url: u, name: fname(u) }; }), noMark: true };
    if (s.kind === 'card') { o.kind = 'card'; o.words = [s.words, (s.info || {}).email, (s.info || {}).web].filter(Boolean).join('\n'); }
    if (s.layout) o.layout = s.layout;
    if (s.look) o.looks = [s.look];
    if (s.kind === 'pack' && !s.own) o.theme = window.SirStudio.seasonTheme(s.pack, s._pi || 0);
    else o.colours = s.colours;
    if (!s.look && s.fonts) o.fonts = s.fonts;
    return o;
  }
  function drawStudio(s, box) {
    var S = window.SirStudio, o = studioOpts(s);
    return Promise.all([S.preview(o, W), S.preview(Object.assign({}, o, { split: true }), W)]).then(function (r) {
      var cv = r[0] && r[0][0], sp = r[1] && r[1][0];
      if (!cv) throw new Error('nothing drawn');
      markSamples(cv, sp && sp.texts);
      if (s.kind === 'status') return playStatus(s, box, cv);
      show(box, cv);
    });
  }
  // Animated status samples: the design moves with its style while on screen, and rests when scrolled away.
  var players = [];
  function playStatus(s, box, art) {
    var cv = el('canvas'); cv.width = 270; cv.height = 480; show(box, cv);
    // The animation's name goes under the design, so it never covers the business name.
    var badge = el('span', 'dsx-anim'); badge.textContent = '▶ Animated: ' + (window.SirAnim.byId(s.anim).label || 'moving design'); box.parentNode.insertBefore(badge, box.nextSibling);
    var p = { cv: cv, art: art, s: s, run: null };
    players.push(p);
    watchPlay(p);
  }
  var playObs = 'IntersectionObserver' in window ? new IntersectionObserver(function (es) {
    es.forEach(function (e) { var p = e.target.__p; if (!p) return; if (e.isIntersecting && !p.run) p.run = window.SirAnim.preview(p.cv, { flat: p.art, bg: colours(p.s).bg }, { style: p.s.anim || 'fade', format: 'story', loop: true }); else if (!e.isIntersecting && p.run) { p.run.stop(); p.run = null; } });
  }, { rootMargin: '100px' }) : null;
  function watchPlay(p) { p.cv.__p = p; if (playObs) playObs.observe(p.cv); else p.run = window.SirAnim.preview(p.cv, { flat: p.art }, { style: p.s.anim, format: 'story', loop: true }); }

  // ---------- logos: colour options, on dark, black and white, and simple mockups ----------
  function svgImg(svg) { return new Promise(function (ok) { var im = new Image(); im.onload = function () { ok(im); }; im.onerror = function () { ok(null); }; im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); }); }
  function drawLogo(s, box) {
    var t = colours(s);
    return window.SirStudio.monograms(s.business, s.what || '', s.colours).then(function (list) {
      var L = list.filter(function (l) { return /icon/i.test(l.name); })[0] || list[0];
      if (!L) throw new Error('no logo');
      var P = t.bg.toLowerCase(), Ac = t.accent.toLowerCase(), paper = L.paper;
      // "Other colours" is always a different pair from the business's own (green and gold, else navy and gold).
      var alt = /^#(0E5A3A|2F6B4F)$/i.test(t.bg) ? ['#13254F', '#E8B230'] : ['#0E5A3A', '#F4C430'];
      var rep = function (svg, map) { Object.keys(map).forEach(function (k) { svg = svg.split(k).join(map[k]); svg = svg.split(k.toUpperCase()).join(map[k]); }); return svg; };
      var variants = [
        { label: 'Original', bg: '#FFFFFF', svg: rep(L.svg, (function () { var m = {}; m[paper] = '#ffffff'; return m; })()) },
        { label: 'On dark', bg: t.bg, svg: rep(L.svg, (function () { var m = {}; m[paper] = t.bg; m[P] = '#ffffff'; return m; })()) },
        { label: 'Black & white', bg: '#FFFFFF', svg: rep(L.svg, (function () { var m = {}; m[paper] = '#ffffff'; m[P] = '#111111'; m[Ac] = '#6b6b6b'; return m; })()) },
        { label: 'Other colours', bg: '#FFFFFF', svg: rep(L.svg, (function () { var m = {}; m[paper] = '#ffffff'; m[P] = alt[0]; m[Ac] = alt[1]; return m; })()) },
      ];
      return Promise.all(variants.map(function (v) { return svgImg(v.svg); })).then(function (imgs) {
        var cw = 1080, ch = 1350, cv = el('canvas'); cv.width = cw; cv.height = ch; var c = cv.getContext('2d');
        c.fillStyle = '#F4F5F7'; c.fillRect(0, 0, cw, ch);
        var tile = function (i, x, y, w, h) { var v = variants[i], im = imgs[i]; c.fillStyle = v.bg; c.fillRect(x, y, w, h); if (im) { var k = Math.min(w * 0.82 / im.width, h * 0.72 / im.height); c.drawImage(im, x + (w - im.width * k) / 2, y + (h - im.height * k) / 2 - 10, im.width * k, im.height * k); }
          c.font = '600 26px Inter, Arial'; c.fillStyle = v.bg === '#FFFFFF' ? '#555' : 'rgba(255,255,255,.8)'; c.textAlign = 'center'; c.fillText(v.label, x + w / 2, y + h - 18); };
        var g = 12, w2 = (cw - g * 3) / 2, h2 = 300;
        for (var i = 0; i < 4; i++) tile(i, g + (i % 2) * (w2 + g), g + Math.floor(i / 2) * (h2 + g), w2, h2);
        // Mockups: a shop signboard, a social profile picture and a product box.
        var my = g * 3 + h2 * 2, im0 = imgs[0], imD = imgs[1];
        c.fillStyle = '#d9d4cc'; c.fillRect(g, my, cw - g * 2, 330); // wall
        c.fillStyle = t.bg; c.fillRect(g + 60, my + 40, cw - g * 2 - 120, 170); // signboard
        if (imD) { var k = Math.min((cw - 300) / imD.width, 140 / imD.height); c.drawImage(imD, (cw - imD.width * k) / 2, my + 55, imD.width * k, imD.height * k); }
        c.fillStyle = '#6b5a45'; c.fillRect(g + 140, my + 210, 16, 120); c.fillRect(cw - g - 156, my + 210, 16, 120);
        c.font = '600 26px Inter, Arial'; c.fillStyle = '#4b4b4b'; c.textAlign = 'center'; c.fillText('Shop signboard', cw / 2, my + 312);
        var py = my + 350, cx = g + 170, cy = py + 160;
        c.fillStyle = '#FFFFFF'; c.fillRect(g, py, cw - g * 2, ch - py - g);
        c.save(); c.beginPath(); c.arc(cx, cy, 120, 0, Math.PI * 2); c.clip(); c.fillStyle = '#FFFFFF'; c.fillRect(cx - 120, cy - 120, 240, 240); if (im0) { var k2 = Math.min(200 / im0.width, 200 / im0.height); c.drawImage(im0, cx - im0.width * k2 / 2, cy - im0.height * k2 / 2, im0.width * k2, im0.height * k2); } c.restore();
        c.strokeStyle = t.accent; c.lineWidth = 6; c.beginPath(); c.arc(cx, cy, 122, 0, Math.PI * 2); c.stroke();
        c.fillStyle = '#4b4b4b'; c.fillText('Profile picture', cx, py + 320);
        // product box
        var bx = cw - g - 420, by = py + 40;
        c.fillStyle = t.light; c.fillRect(bx, by + 40, 300, 220); c.fillStyle = t.bg; c.beginPath(); c.moveTo(bx, by + 40); c.lineTo(bx + 60, by); c.lineTo(bx + 360, by); c.lineTo(bx + 300, by + 40); c.fill();
        c.fillStyle = t.accent; c.beginPath(); c.moveTo(bx + 300, by + 40); c.lineTo(bx + 360, by); c.lineTo(bx + 360, by + 220); c.lineTo(bx + 300, by + 260); c.fill();
        if (im0) { var k3 = Math.min(240 / im0.width, 160 / im0.height); c.drawImage(im0, bx + 150 - im0.width * k3 / 2, by + 150 - im0.height * k3 / 2, im0.width * k3, im0.height * k3); }
        c.fillStyle = '#4b4b4b'; c.fillText('Product box', bx + 170, py + 320);
        show(box, cv);
      });
    });
  }

  // ---------- labels, stickers, banners and letterheads ----------
  function lines(s) { return String(s.words || '').split('\n').map(function (x) { return x.trim(); }).filter(Boolean); }
  function fontOf(s, w) { var f = (s.fonts || {}); return [w === 'head' ? f.head : f.body, 'Inter, Arial, sans-serif'].filter(Boolean).map(function (x) { return /,/.test(x) ? x : '"' + x + '"'; }).join(', '); }
  function fitText(c, text, maxW, size, font, weight) { do { c.font = (weight || 700) + ' ' + size + 'px ' + font; size -= 1; } while (c.measureText(text).width > maxW && size > 8); return size + 1; }
  function centred(c, text, x, y, maxW, size, font, weight, color) { var sz = fitText(c, text, maxW, size, font, weight); c.fillStyle = color; c.textAlign = 'center'; c.fillText(text, x, y); return sz; }
  function drawLabel(s, box) {
    var t = colours(s), L = lines(s), round = s.shape === 'round', w = 1080, h = round ? 1080 : 720, cv = el('canvas'); cv.width = w; cv.height = h; var c = cv.getContext('2d'), hf = fontOf(s, 'head'), bf = fontOf(s, 'body');
    c.fillStyle = '#ECEEF1'; c.fillRect(0, 0, w, h);
    if (round) { c.fillStyle = t.bg; c.beginPath(); c.arc(w / 2, h / 2, 470, 0, Math.PI * 2); c.fill(); c.strokeStyle = t.accent; c.lineWidth = 14; c.beginPath(); c.arc(w / 2, h / 2, 430, 0, Math.PI * 2); c.stroke();
      centred(c, L[0] || s.business, w / 2, h / 2 - 40, 640, 110, hf, 700, '#FFFFFF'); centred(c, L[1] || '', w / 2, h / 2 + 60, 600, 54, bf, 600, t.accent); centred(c, L[2] || '', w / 2, h / 2 + 140, 520, 44, bf, 500, 'rgba(255,255,255,.85)');
    } else {
      var x = 60, y = 60, bw = w - 120, bh = h - 120;
      c.fillStyle = t.light; c.fillRect(x, y, bw, bh); c.fillStyle = t.bg; c.fillRect(x, y, bw, 150); c.fillStyle = t.accent; c.fillRect(x, y + 150, bw, 12);
      centred(c, s.business, w / 2, y + 100, bw - 80, 64, hf, 700, '#FFFFFF');
      centred(c, L[0] || '', w / 2, y + 250, bw - 80, 66, hf, 700, t.bg);
      L.slice(1).forEach(function (l, i) { var ph = /____|\[your/i.test(l); centred(c, l, w / 2, y + 330 + i * 62, bw - 100, 40, bf, ph ? 700 : 500, ph ? '#B54708' : '#333'); });
      c.font = '600 28px ' + bf; c.fillStyle = t.bg; c.textAlign = 'center'; var ft = D.phone + ' · ' + (s.place || ''); c.fillText(ft, w / 2, y + bh - 30); stamp(c, w / 2 - c.measureText(ft).width / 2 + c.measureText(D.phone).width / 2, y + bh - 40, 30);
    }
    show(box, cv);
  }
  function drawBanner(s, box) {
    var t = colours(s), L = lines(s), w = 1500, h = 500, cv = el('canvas'); cv.width = w; cv.height = h; var c = cv.getContext('2d'), hf = fontOf(s, 'head'), bf = fontOf(s, 'body');
    var g = c.createLinearGradient(0, 0, w, h); g.addColorStop(0, t.bg); g.addColorStop(1, t.bg); c.fillStyle = g; c.fillRect(0, 0, w, h);
    c.fillStyle = t.accent; c.beginPath(); c.moveTo(w * 0.72, 0); c.lineTo(w, 0); c.lineTo(w, h); c.lineTo(w * 0.62, h); c.fill();
    c.globalAlpha = 0.12; c.fillStyle = '#FFFFFF'; c.beginPath(); c.arc(w * 0.86, h * 0.5, 210, 0, Math.PI * 2); c.fill(); c.globalAlpha = 1;
    c.textAlign = 'left'; c.fillStyle = 'rgba(255,255,255,.8)'; c.font = '600 30px ' + bf; c.fillText(s.business.toUpperCase(), 60, 80);
    var sz = fitText(c, L[0] || '', w * 0.6, 92, hf, 800); c.fillStyle = '#FFFFFF'; c.fillText(L[0] || '', 60, 200);
    c.font = '500 40px ' + bf; c.fillStyle = 'rgba(255,255,255,.9)'; (L.slice(1, 3)).forEach(function (l, i) { fitText(c, l, w * 0.58, 40, bf, 500); c.fillText(l, 60, 280 + i * 56); });
    var call = 'Call / WhatsApp: ', pre; c.font = '800 34px ' + bf; pre = c.measureText(call).width; var cw = pre + c.measureText(D.phone).width + 44;
    c.fillStyle = t.accent; c.fillRect(60, h - 110, cw, 70); c.fillStyle = onAccent(t.accent, t.bg); c.fillText(call + D.phone, 82, h - 62); stamp(c, 82 + pre + c.measureText(D.phone).width / 2, h - 75, 36);
    show(box, cv);
  }
  function drawLetterhead(s, box) {
    var t = colours(s), L = lines(s), w = 1240, h = 1754, cv = el('canvas'); cv.width = w; cv.height = h; var c = cv.getContext('2d'), hf = fontOf(s, 'head'), bf = fontOf(s, 'body');
    c.fillStyle = '#FFFFFF'; c.fillRect(0, 0, w, h);
    c.fillStyle = t.bg; c.fillRect(0, 0, w, 24); c.fillStyle = t.accent; c.fillRect(0, 24, w * 0.35, 8);
    c.fillStyle = t.bg; c.beginPath(); c.arc(130, 160, 62, 0, Math.PI * 2); c.fill(); c.fillStyle = t.accent; c.font = '700 58px ' + hf; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(String(L[0] || s.business).replace(/[^A-Za-z ]/g, '').split(/\s+/).filter(Boolean).slice(0, 2).map(function (x) { return x[0]; }).join('').toUpperCase(), 130, 162); c.textBaseline = 'alphabetic';
    c.textAlign = 'left'; fitText(c, L[0] || s.business, w - 320, 60, hf, 700); c.fillStyle = t.bg; c.fillText(L[0] || s.business, 220, 160);
    c.font = '500 26px ' + bf; c.fillStyle = '#555'; c.fillText(L[1] || '', 220, 205);
    c.strokeStyle = t.accent; c.lineWidth = 3; c.beginPath(); c.moveTo(80, 260); c.lineTo(w - 80, 260); c.stroke();
    c.fillStyle = '#E7E9EE'; for (var i = 0; i < 18; i++) c.fillRect(110, 360 + i * 62, i % 6 === 5 ? 520 : w - 220, 14); // the letter goes here
    c.fillStyle = t.bg; c.fillRect(0, h - 120, w, 120); c.fillStyle = '#FFFFFF'; c.font = '500 26px ' + bf; c.textAlign = 'center'; c.fillText(L[1] || '', w / 2, h - 52);
    stamp(c, w / 2, h - 62, 44);
    show(box, cv);
  }

  // Invitations: a printed card look (frame, corner ornaments, the names or occasion big, then each detail on its own line).
  function wrapLines(c, text, maxW) { var w = String(text).split(/\s+/), out = [], cur = ''; w.forEach(function (x) { var t = cur ? cur + ' ' + x : x; if (c.measureText(t).width > maxW && cur) { out.push(cur); cur = x; } else cur = t; }); if (cur) out.push(cur); return out; }
  function drawInvite(s, box) {
    var t = colours(s), L = lines(s), w = 1080, h = 1350, cv = el('canvas'); cv.width = w; cv.height = h; var c = cv.getContext('2d'), hf = fontOf(s, 'head'), bf = fontOf(s, 'body');
    var dark = s.occasion === 'funeral' || s.occasion === 'graduation';
    c.fillStyle = dark ? t.bg : t.light; c.fillRect(0, 0, w, h);
    var ink = dark ? '#FFFFFF' : t.bg, soft = dark ? 'rgba(255,255,255,.82)' : '#3f3f46';
    c.strokeStyle = t.accent; c.lineWidth = 6; c.strokeRect(50, 50, w - 100, h - 100); c.lineWidth = 2; c.strokeRect(72, 72, w - 144, h - 144);
    [[72, 72, 1, 1], [w - 72, 72, -1, 1], [72, h - 72, 1, -1], [w - 72, h - 72, -1, -1]].forEach(function (k) { c.save(); c.translate(k[0], k[1]); c.scale(k[2], k[3]); c.fillStyle = t.accent;
      c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(70, 8, 110, 0); c.quadraticCurveTo(60, 22, 0, 40); c.closePath(); c.fill(); c.beginPath(); c.arc(26, 26, 9, 0, Math.PI * 2); c.fill(); c.restore(); });
    var y = 230;
    c.textAlign = 'center'; c.fillStyle = t.accent; c.font = '600 30px ' + bf; c.fillText(({ wedding: 'YOU ARE INVITED', birthday: "LET'S CELEBRATE", naming: 'A NEW BLESSING', funeral: 'IN LOVING MEMORY', graduation: 'CONGRATULATIONS', anniversary: 'CELEBRATING LOVE' })[s.occasion] || 'YOU ARE INVITED', w / 2, y);
    y += 40; var hs = fitText(c, s.business, w - 260, /Vibes|Script/.test(hf) ? 150 : 110, hf, /Vibes/.test(hf) ? 400 : 700); c.fillStyle = ink; y += hs; c.fillText(s.business, w / 2, y);
    y += 50; c.strokeStyle = t.accent; c.lineWidth = 3; c.beginPath(); c.moveTo(w / 2 - 120, y); c.lineTo(w / 2 + 120, y); c.stroke(); c.fillStyle = t.accent; c.beginPath(); c.arc(w / 2, y, 8, 0, Math.PI * 2); c.fill();
    y += 80; c.font = '500 44px ' + bf;
    L.forEach(function (l, i) { c.font = (i === 0 ? '600 46px ' : '500 40px ') + bf; c.fillStyle = i === 0 ? ink : soft; wrapLines(c, l, w - 300).forEach(function (x) { c.fillText(x, w / 2, y); y += i === 0 ? 62 : 56; }); y += 10; });
    var rsvp = 'RSVP: ' + D.phone; c.font = '700 38px ' + bf; var rw = c.measureText(rsvp).width + 80; c.fillStyle = t.accent; c.beginPath(); c.roundRect ? c.roundRect(w / 2 - rw / 2, h - 230, rw, 76, 38) : c.rect(w / 2 - rw / 2, h - 230, rw, 76); c.fill();
    c.fillStyle = dark ? t.bg : '#FFFFFF'; c.fillText(rsvp, w / 2, h - 180); stamp(c, w / 2 - c.measureText(rsvp).width / 2 + c.measureText('RSVP: ').width + c.measureText(D.phone).width / 2, h - 194, 34);
    show(box, cv);
  }

  // ---------- drawing on demand ----------
  var queue = [], busy = false;
  function draw(fig) {
    var s = byId[fig.getAttribute('data-id')], box = fig.querySelector('.dsx-canvas');
    if (!s || !box || box.__done) return; box.__done = true;
    queue.push(function () {
      var p = s.kind === 'logo' ? drawLogo(s, box) : s.kind === 'label' ? Promise.resolve(drawLabel(s, box)) : s.kind === 'banner' ? Promise.resolve(drawBanner(s, box)) : s.kind === 'letterhead' ? Promise.resolve(drawLetterhead(s, box)) : s.kind === 'invite' ? Promise.resolve(drawInvite(s, box)) : drawStudio(s, box);
      return p.catch(function () { box.innerHTML = '<span class="dsx-load">Couldn’t draw this one.</span>'; });
    });
    pump();
  }
  // One at a time, between frames, so scrolling stays smooth on a slow phone.
  // A picture that never arrives can't hold up the rest: each one gets 12 seconds, then the next is drawn.
  function pump() { if (busy || !queue.length) return; busy = true; var job = queue.shift(); (window.requestIdleCallback ? function (f) { window.requestIdleCallback(f, { timeout: 400 }); } : setTimeout)(function () {
    var done = false, next = function () { if (done) return; done = true; busy = false; pump(); };
    setTimeout(next, 12000); Promise.resolve().then(job).then(next, next);
  }); }
  ready(function () {
    window.SirAnim && fetch('/api/order?anim=1').then(function (r) { return r.json(); }).then(function (j) { window.SirAnim.setStyles(j.custom, j.off); }).catch(function () {});
    var fonts = window.SirStudio.loadFonts ? window.SirStudio.loadFonts() : Promise.resolve();
    Promise.resolve(fonts).catch(function () {}).then(function () {
      var figs = document.querySelectorAll('.dsx-fig');
      if ('IntersectionObserver' in window) { var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { io.unobserve(e.target); draw(e.target); } }); }, { rootMargin: '300px' }); figs.forEach(function (f) { io.observe(f); }); }
      else figs.forEach(draw);
    });
  });

  // ---------- filters ----------
  var form = document.getElementById('dsx-filters'), count = document.getElementById('dsx-count');
  function apply() {
    var f = {}; ['biz', 'occ', 'col', 'type'].forEach(function (k) { f[k] = form.elements[k].value; });
    var n = 0;
    document.querySelectorAll('.dsx-fig').forEach(function (fig) { var s = byId[fig.getAttribute('data-id')], ok = s && window.SirSamplesLib.match(s, f); fig.hidden = !ok; if (ok) n++; });
    document.querySelectorAll('.dsx-sec').forEach(function (sec) { sec.hidden = !sec.querySelector('.dsx-fig:not([hidden])'); });
    var any = f.biz || f.occ || f.col || f.type;
    // While filtering, every match shows (not just the best 2), and the "See all" buttons step aside.
    document.documentElement.classList.toggle('dsx-filtering', !!any);
    count.textContent = any ? n + ' design' + (n === 1 ? '' : 's') + ' match' + (n === 1 ? 'es' : '') : '';
    var q = new URLSearchParams(location.search); ['biz', 'occ', 'col', 'type'].forEach(function (k) { if (f[k]) q.set(k, f[k]); else q.delete(k); });
    try { history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : '') + location.hash); } catch (e) { /* ignore */ }
  }
  if (form && window.SirSamplesLib) {
    var q0 = new URLSearchParams(location.search); ['biz', 'occ', 'col', 'type'].forEach(function (k) { if (q0.get(k) && form.elements[k].querySelector('option[value="' + q0.get(k).replace(/"/g, '') + '"]')) form.elements[k].value = q0.get(k); });
    form.addEventListener('change', apply); form.addEventListener('reset', function () { setTimeout(apply, 0); }); form.addEventListener('submit', function (e) { e.preventDefault(); });
    apply();
  }
})();
