/* 🖼 WhatsApp Business pictures, drawn on the phone (no AI cost): a 🎨 card for each service in the catalogue and
   the cover photo, in the business's colours. Also shrinks a chosen photo before it's uploaded.
   Used by the admin setup kit (assets/wakit.js) and the customer's form (assets/wa-details.js). */
(function () {
  'use strict';
  var NAVY = '#14254A', GOLD = '#D9A21B';
  // Services get a card; things you can hold get a photo (same words as the server's pictureKind).
  var SERVICE = /\b(design|designs|website|web|site|online store|store setup|domain|email|cover letter|letter|setup|set up|listing|service|services|repair|cleaning|consult\w*|training|class|classes|lesson|tutor\w*|cv|resume|logo|branding|install\w*|hosting|writing|editing|marketing|management|delivery|photography|video\w*|printing|print|plan|package|subscription|care|support|booking|session|registration|makeover|styling|coaching|audit|seo|ads?)\b/i;
  // A service business (web designer, printer, consultant…) gets cards for everything.
  var SERVICE_BIZ = /design|agency|consult|service|printing|print|marketing|software|it\b|web|tech|media|training|school|repair|clean|logistic|photograph|studio|salon|event|account|legal|lawyer|real estate|travel/i;
  function kind(name, kit) {
    var cat = String((kit && kit.profile && kit.profile.category) || '');
    return SERVICE.test(String(name || '')) || SERVICE_BIZ.test(cat) ? 'card' : 'ai';
  }

  function lum(hex) {
    var n = parseInt(String(hex).slice(1), 16), c = [n >> 16 & 255, n >> 8 & 255, n & 255].map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }
  function contrast(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
  function colours(kit) {
    var g = (kit && kit.pictures) || {}, bg = /^#[0-9a-f]{6}$/i.test(g.color || '') ? g.color : NAVY;
    var ink = contrast(bg, '#FFFFFF') >= 4.5 ? '#FFFFFF' : '#111111';
    var acc = /^#[0-9a-f]{6}$/i.test(g.accent || '') ? g.accent : GOLD;
    if (contrast(bg, acc) < 2.2) acc = ink;
    return { bg: bg, ink: ink, acc: acc };
  }
  function fonts() {
    if (!document.fonts || !document.fonts.load) return Promise.resolve();
    return Promise.all(['900 100px Inter', '800 100px Inter', '600 50px Inter'].map(function (f) { return document.fonts.load(f).catch(function () {}); }));
  }
  function img(url) {
    return new Promise(function (ok) { if (!url) return ok(null); var i = new Image(); i.onload = function () { ok(i); }; i.onerror = function () { ok(null); }; i.src = url; });
  }
  function stripes(x, w, h, ink) {
    x.save(); x.globalAlpha = 0.07; x.strokeStyle = ink; x.lineWidth = 5;
    for (var k = 0; k < 14; k++) { var s = w * 0.7 + k * (w * 0.022); x.beginPath(); x.moveTo(s + h * 0.25, 0); x.lineTo(s, h); x.stroke(); }
    x.restore();
  }
  // Words on lines no wider than max, at the biggest size (down to min) that fits in `lines` lines.
  function fit(x, text, weight, max, start, min, lines) {
    for (var size = start; size >= min; size -= 4) {
      x.font = weight + ' ' + size + 'px Inter, Arial, sans-serif';
      var words = String(text).split(/\s+/), out = [], cur = '';
      for (var i = 0; i < words.length; i++) {
        var t = cur ? cur + ' ' + words[i] : words[i];
        if (x.measureText(t).width <= max || !cur) cur = t; else { out.push(cur); cur = words[i]; }
      }
      if (cur) out.push(cur);
      if (out.length <= lines && out.every(function (l) { return x.measureText(l).width <= max; })) return { size: size, lines: out };
    }
    x.font = weight + ' ' + min + 'px Inter, Arial, sans-serif';
    return { size: min, lines: [String(text).slice(0, 40)] };
  }
  // Simple line icons in a 100×100 box.
  var ICONS = [
    [/whatsapp|chat|social|instagram|facebook|message/i, function (x) { x.beginPath(); x.moveTo(20, 20); x.lineTo(80, 20); x.quadraticCurveTo(88, 20, 88, 28); x.lineTo(88, 62); x.quadraticCurveTo(88, 70, 80, 70); x.lineTo(42, 70); x.lineTo(24, 86); x.lineTo(26, 70); x.lineTo(20, 70); x.quadraticCurveTo(12, 70, 12, 62); x.lineTo(12, 28); x.quadraticCurveTo(12, 20, 20, 20); x.stroke(); dot(x, 34, 45); dot(x, 50, 45); dot(x, 66, 45); }],
    [/map|location|google|direction/i, function (x) { x.beginPath(); x.moveTo(50, 90); x.bezierCurveTo(30, 64, 20, 50, 20, 38); x.arc(50, 38, 30, Math.PI, 0); x.bezierCurveTo(80, 50, 70, 64, 50, 90); x.stroke(); x.beginPath(); x.arc(50, 38, 11, 0, 7); x.stroke(); }],
    [/logo|brand/i, function (x) { x.beginPath(); for (var i = 0; i < 10; i++) { var a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 17 : 40; x.lineTo(50 + r * Math.cos(a), 52 + r * Math.sin(a)); } x.closePath(); x.stroke(); }],
    [/\bcv\b|resume|cover letter/i, function (x) { page(x); x.beginPath(); x.arc(50, 34, 9, 0, 7); x.stroke(); line(x, 36, 56, 64, 56); line(x, 36, 68, 64, 68); line(x, 36, 80, 56, 80); }],
    [/store|shop|e-?commerce/i, function (x) { x.beginPath(); x.moveTo(20, 36); x.lineTo(80, 36); x.lineTo(76, 88); x.lineTo(24, 88); x.closePath(); x.stroke(); x.beginPath(); x.moveTo(36, 46); x.lineTo(36, 30); x.arc(50, 30, 14, Math.PI, 0); x.lineTo(64, 46); x.stroke(); }],
    [/web|site|landing|domain|email|hosting|app/i, function (x) { x.beginPath(); rr(x, 10, 18, 80, 64, 8); x.stroke(); line(x, 10, 36, 90, 36); dot(x, 21, 27); dot(x, 31, 27); dot(x, 41, 27); line(x, 26, 54, 74, 54); line(x, 26, 66, 58, 66); }],
    [/photo|video|camera|shoot/i, function (x) { x.beginPath(); rr(x, 12, 30, 76, 54, 8); x.stroke(); x.beginPath(); x.moveTo(36, 30); x.lineTo(42, 18); x.lineTo(58, 18); x.lineTo(64, 30); x.stroke(); x.beginPath(); x.arc(50, 57, 15, 0, 7); x.stroke(); }],
    [/flyer|poster|design|print|card|banner|graphic|invitation|sticker/i, function (x) { page(x); line(x, 36, 34, 64, 34); x.beginPath(); rr(x, 36, 44, 28, 20, 3); x.stroke(); line(x, 36, 74, 64, 74); }],
    [/./, function (x) { x.beginPath(); x.moveTo(50, 12); x.quadraticCurveTo(54, 46, 88, 50); x.quadraticCurveTo(54, 54, 50, 88); x.quadraticCurveTo(46, 54, 12, 50); x.quadraticCurveTo(46, 46, 50, 12); x.closePath(); x.stroke(); }]];
  function rr(x, a, b, w, h, r) { x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r); x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath(); }
  function line(x, a, b, c, d) { x.beginPath(); x.moveTo(a, b); x.lineTo(c, d); x.stroke(); }
  function dot(x, a, b) { x.save(); x.fillStyle = x.strokeStyle; x.beginPath(); x.arc(a, b, 3.2, 0, 7); x.fill(); x.restore(); }
  function page(x) { x.beginPath(); x.moveTo(26, 10); x.lineTo(62, 10); x.lineTo(76, 24); x.lineTo(76, 90); x.lineTo(26, 90); x.closePath(); x.stroke(); }

  function canvas(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function out(c) { return c.toDataURL('image/jpeg', 0.9); }
  function logoAt(x, logo, cx, cy, maxW, maxH) {
    var s = Math.min(maxW / logo.width, maxH / logo.height), w = logo.width * s, h = logo.height * s;
    x.drawImage(logo, cx - w / 2, cy - h / 2, w, h); return w;
  }

  // The price as it goes on a card: "From ₦5,000" and "then ₦25,000/year" (or "renewal quoted per store").
  function priceParts(p) {
    p = String(p || '');
    var m = /₦\s?\d[\d,]*/.exec(p); if (!m) return null;
    var main = (/^\s*from\b/i.test(p) ? 'From ' : '') + m[0].replace(/\s/g, '');
    var r = /then\s*(₦\s?\d[\d,]*)\s*(?:\/|a|per|every)?\s*(year|yr|month|mo)\b/i.exec(p);
    var sub = r ? 'then ' + r[1].replace(/\s/g, '') + '/' + (/^m/i.test(r[2]) ? 'month' : 'year') : /per\s*year|\/\s*year|yearly/i.test(p.slice(m.index + m[0].length)) ? 'per year' : '';
    if (!sub) { var q = /\(([^)]*(renew|quoted)[^)]*)\)/i.exec(p); if (q) sub = q[1].trim(); }
    return { main: main, sub: sub };
  }
  // Inter has no ₦, so it's drawn as an N with two bars (the same on every phone). Centred on cx.
  function nairaText(x, text, cx, y, size) {
    var parts = String(text).split('₦'), w = 0, i;
    for (i = 0; i < parts.length; i++) { w += x.measureText(parts[i]).width; if (i < parts.length - 1) w += x.measureText('N').width; }
    var px = cx - w / 2; x.textAlign = 'left';
    for (i = 0; i < parts.length; i++) {
      x.fillText(parts[i], px, y); px += x.measureText(parts[i]).width;
      if (i < parts.length - 1) { var nw = x.measureText('N').width; x.fillText('N', px, y); var bh = Math.max(3, size * 0.07); x.fillRect(px - size * 0.04, y - size * 0.47, nw + size * 0.08, bh); x.fillRect(px - size * 0.04, y - size * 0.3, nw + size * 0.08, bh); px += nw; }
    }
    x.textAlign = 'center';
  }

  /** 🎨 A 1080×1080 card for a service: icon, the item's name, the business name. No price (WhatsApp shows it). */
  function card(item, kit) {
    var co = colours(kit), name = String((item && item.name) || '').trim(), biz = String((kit && kit.profile && kit.profile.name) || '').trim();
    return Promise.all([fonts(), img(kit && kit.pictures && kit.pictures.logo)]).then(function (r) {
      var logo = r[1], c = canvas(1080, 1080), x = c.getContext('2d');
      x.fillStyle = co.bg; x.fillRect(0, 0, 1080, 1080); stripes(x, 1080, 1080, co.ink);
      var draw = ICONS.filter(function (i) { return i[0].test(name); })[0][1];
      x.save(); x.translate(540 - 130, 160); x.scale(2.6, 2.6); x.strokeStyle = co.acc; x.lineWidth = 6; x.lineCap = 'round'; x.lineJoin = 'round'; draw(x); x.restore();
      // With "price on cards" on, the price (and any renewal) goes under the name.
      var pp = kit && kit.pictures && kit.pictures.price_on_cards ? priceParts(item && item.price) : null;
      var t = fit(x, name, '800', 880, pp ? 100 : 112, 56, pp ? 2 : 3), lh = t.size * 1.12, top = (pp ? 560 : 640) - (t.lines.length * lh) / 2 + t.size * 0.8;
      x.fillStyle = co.ink; x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.font = '800 ' + t.size + 'px Inter, Arial, sans-serif';
      t.lines.forEach(function (l, i) { x.fillText(l, 540, top + i * lh); });
      x.fillStyle = co.acc; x.fillRect(480, top + (t.lines.length - 1) * lh + 40, 120, 10);
      if (pp) {
        var py = top + (t.lines.length - 1) * lh + 150;
        x.fillStyle = co.acc; x.font = '900 104px Inter, Arial, sans-serif'; nairaText(x, pp.main, 540, py, 104);
        if (pp.sub) { x.fillStyle = co.ink; x.font = '600 42px Inter, Arial, sans-serif'; nairaText(x, pp.sub, 540, py + 62, 42); }
      }
      if (biz) {
        var b = fit(x, biz, '600', logo ? 760 : 880, 42, 26, 1); x.font = '600 ' + b.size + 'px Inter, Arial, sans-serif';
        var tw = x.measureText(b.lines[0]).width, lw = logo ? 70 : 0, gap = logo ? 20 : 0, sx = 540 - (tw + lw + gap) / 2;
        if (logo) logoAt(x, logo, sx + lw / 2, 975, 70, 70);
        x.globalAlpha = 0.9; x.fillStyle = co.ink; x.textAlign = 'left'; x.fillText(b.lines[0], sx + lw + gap, 975 + b.size * 0.35); x.globalAlpha = 1;
      }
      return out(c);
    });
  }

  /** The 1920×1080 cover photo. Everything sits in the top half and the middle, where WhatsApp's profile photo
      circle and camera button never cover it. No street address. */
  function cover(kit) {
    var co = colours(kit), p = (kit && kit.profile) || {};
    return Promise.all([fonts(), img(kit && kit.pictures && kit.pictures.logo)]).then(function (r) {
      var logo = r[1], c = canvas(1920, 1080), x = c.getContext('2d');
      x.fillStyle = co.bg; x.fillRect(0, 0, 1920, 1080); stripes(x, 1920, 1080, co.ink);
      x.textAlign = 'center'; x.textBaseline = 'alphabetic';
      var y = 120;
      if (logo) { logoAt(x, logo, 960, y + 60, 300, 120); y += 150; }
      var n = fit(x, p.name || '', '900', 1240, 150, 70, 2); x.font = '900 ' + n.size + 'px Inter, Arial, sans-serif'; x.fillStyle = co.ink;
      n.lines.forEach(function (l) { y += n.size; x.fillText(l, 960, y); y += n.size * 0.12; });
      var wide = Math.min(900, Math.max.apply(null, n.lines.map(function (l) { return x.measureText(l).width; })));
      x.fillStyle = co.acc; x.fillRect(960 - wide / 2, y + 22, wide, 10); y += 32;
      if (p.about) { var a = fit(x, p.about, '600', 1300, 66, 36, 1); x.font = '600 ' + a.size + 'px Inter, Arial, sans-serif'; x.fillStyle = co.acc; y += a.size + 40; x.fillText(a.lines[0], 960, y); }
      var site = String(p.website || '').replace(/^https?:\/\//, '').replace(/\/$/, '');
      if (site) { x.font = '600 46px Inter, Arial, sans-serif'; x.fillStyle = co.ink; y += 46 + 28; x.fillText(site, 960, y); }
      return out(c);
    });
  }

  /** 📣 A 1080×1920 WhatsApp status picture: "Our catalogue is now on WhatsApp" with up to 4 of their items. */
  function status(kit, link) {
    var co = colours(kit), p = (kit && kit.profile) || {}, items = ((kit && kit.catalogue) || []).filter(function (x) { return x.name; }).slice(0, 4);
    return Promise.all([fonts(), img(kit && kit.pictures && kit.pictures.logo)].concat(items.map(function (x) { return x.photo_kind === 'card' ? null : img(x.photo); }))).then(function (r) {
      var logo = r[1], pics = r.slice(2), c = canvas(1080, 1920), x = c.getContext('2d');
      x.fillStyle = co.bg; x.fillRect(0, 0, 1080, 1920); stripes(x, 1080, 1920, co.ink);
      x.textAlign = 'center'; x.textBaseline = 'alphabetic';
      var y = 150;
      if (logo) { logoAt(x, logo, 540, y + 50, 260, 100); y += 130; }
      if (p.name) { var n = fit(x, p.name, '700', 900, 54, 34, 1); x.font = '700 ' + n.size + 'px Inter, Arial, sans-serif'; x.fillStyle = co.ink; x.globalAlpha = 0.9; y += n.size; x.fillText(n.lines[0], 540, y); x.globalAlpha = 1; }
      var t = fit(x, 'Our catalogue is now on WhatsApp', '900', 900, 104, 60, 3); x.font = '900 ' + t.size + 'px Inter, Arial, sans-serif'; x.fillStyle = co.ink;
      y += 60; t.lines.forEach(function (l) { y += t.size; x.fillText(l, 540, y); y += t.size * 0.1; });
      x.fillStyle = co.acc; x.fillRect(480, y + 26, 120, 10); y += 90;
      // Up to 4 items, two by two (one row when there are 1–2), each with its name under it.
      var n2 = items.length, cols = n2 === 1 ? 1 : 2, size = n2 === 1 ? 560 : 400, gap = 40, rows = Math.ceil(n2 / cols);
      for (var i = 0; i < n2; i++) {
        var col = i % cols, row = Math.floor(i / cols), inRow = Math.min(cols, n2 - row * cols), rowW = inRow * size + (inRow - 1) * gap;
        var px = 540 - rowW / 2 + col * (size + gap), py = y + row * (size + 110);
        x.save(); x.beginPath(); rr(x, px, py, size, size, 28); x.clip(); x.fillStyle = co.ink; x.globalAlpha = 0.12; x.fillRect(px, py, size, size); x.globalAlpha = 1;
        // Real photos are shown; a designed card would repeat the name, so its icon is drawn instead.
        var im = pics[i]; if (im) { var s = Math.max(size / im.width, size / im.height), w = im.width * s, h = im.height * s; x.drawImage(im, px + (size - w) / 2, py + (size - h) / 2, w, h); }
        else { var ic = ICONS.filter(function (q) { return q[0].test(items[i].name); })[0][1], k2 = size * 0.5 / 100; x.save(); x.translate(px + size * 0.25, py + size * 0.25); x.scale(k2, k2); x.strokeStyle = co.acc; x.lineWidth = 6; x.lineCap = 'round'; x.lineJoin = 'round'; ic(x); x.restore(); }
        x.restore();
        var nm = fit(x, items[i].name, '700', size, 38, 26, 1); x.font = '700 ' + nm.size + 'px Inter, Arial, sans-serif'; x.fillStyle = co.ink; x.fillText(nm.lines[0], px + size / 2, py + size + 52);
      }
      y += rows * (size + 110) + 30;
      x.font = '700 50px Inter, Arial, sans-serif'; x.fillStyle = co.acc; x.fillText('Tap to see prices and order', 540, Math.min(y + 50, 1760));
      var l = String(link || '').replace(/^https?:\/\//, '');
      if (l) { x.font = '600 42px Inter, Arial, sans-serif'; x.fillStyle = co.ink; x.fillText(l, 540, Math.min(y + 120, 1830)); }
      return out(c);
    });
  }

  /** A chosen photo made smaller on the phone first (longest side 1600px), as a JPEG data URL. */
  function shrink(file, max) {
    max = max || 1600;
    return new Promise(function (ok, no) {
      if (!file || !/^image\//.test(file.type)) return no(new Error('Please choose a photo.'));
      var u = URL.createObjectURL(file), i = new Image();
      i.onload = function () {
        var s = Math.min(1, max / Math.max(i.width, i.height)), c = canvas(Math.round(i.width * s), Math.round(i.height * s)), x = c.getContext('2d');
        x.fillStyle = '#FFFFFF'; x.fillRect(0, 0, c.width, c.height); x.drawImage(i, 0, 0, c.width, c.height); URL.revokeObjectURL(u); ok(c.toDataURL('image/jpeg', 0.86));
      };
      i.onerror = function () { URL.revokeObjectURL(u); no(new Error('That photo couldn\'t be opened. Please choose another.')); };
      i.src = u;
    });
  }
  window.SirWaPics = { priceParts: priceParts, kind: kind, card: card, cover: cover, status: status, shrink: shrink, colours: colours };
})();
