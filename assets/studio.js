// Design studio (admin): turns a customer's photos, words and colours into 3 finished flyer drafts — no Canva needed.
// Auto-enhances the photos (brighter, richer colour, sharper), lets you edit every text, pick colours, the main photo
// and the logo, and downloads PNGs for WhatsApp post, status or print.
// Use: SirStudio.open({ photos: [{ url, name }], words, business, contact, colours, title })
(function () {
  'use strict';
  var FONT = 'Inter, "Segoe UI", Arial, sans-serif';
  var SERIF = 'Georgia, "Noto Serif", "Times New Roman", serif';
  var HEAD = null; // a look's headline font (big, bold words); null = same as FONT
  function fam(weight) { return Number(weight) >= 800 && HEAD ? HEAD : FONT; }
  var SIZES = {
    post: { w: 1080, h: 1350, label: 'WhatsApp / Instagram post' },
    square: { w: 1080, h: 1080, label: 'Square post' },
    status: { w: 1080, h: 1920, label: 'WhatsApp status' },
    a4: { w: 2480, h: 3508, label: 'A4 print (300 dpi)' },
  };
  var THEMES = [
    { name: 'Navy & gold', bg: '#13254F', accent: '#E8B230', light: '#F4F1E8' },
    { name: 'Chocolate & gold', bg: '#4A2417', accent: '#D9A85B', light: '#FBF5EC' },
    { name: 'Sunset', bg: '#9A2A0C', accent: '#FDCB3C', light: '#FFF4E6' },
    { name: 'Emerald', bg: '#0E5A3A', accent: '#F4C430', light: '#EEF7F0' },
    { name: 'Royal purple', bg: '#3F1D6B', accent: '#F5B841', light: '#F4EFFA' },
    { name: 'Rose', bg: '#8E1F4E', accent: '#FFC2D1', light: '#FFF1F5' },
    { name: 'Charcoal & lime', bg: '#1E2229', accent: '#B8E04A', light: '#F2F4F0' },
    { name: 'Ocean', bg: '#0B4F6C', accent: '#FF9F1C', light: '#EEF6FA' },
    { name: 'Wine & cream', bg: '#5B1A2A', accent: '#F1D3A1', light: '#FBF5EC' },
  ];
  var COLOUR_WORDS = { red: '#B91C1C', maroon: '#7F1D1D', wine: '#5B1A2A', orange: '#C2410C', yellow: '#FACC15', gold: '#E8B230', green: '#15803D', lime: '#84CC16', teal: '#0F766E', blue: '#1D4ED8', 'sky': '#0EA5E9', navy: '#13254F', purple: '#6D28D9', violet: '#7C3AED', pink: '#DB2777', rose: '#E11D48', black: '#111111', brown: '#7C4A21', cream: '#F7EFDC', white: '#FFFFFF', grey: '#4B5563', gray: '#4B5563', silver: '#9CA3AF' };

  // ---------- picture topics (same words as the server's picture matching) ----------
  var TOPICS = { cake: /\b(cakes?|cupcakes?|bento|red velvet|frosting|icing)\b/i, chinchin: /\b(chin ?-?chin)\b/i, 'small chops': /\b(small ?chops|puff ?-?puff|samosa|spring rolls?)\b/i,
    pastry: /\b(pastr(y|ies)|meat ?pies?|doughnuts?|donuts?|bread|cookies?|muffins?)\b/i, drink: /\b(drinks?|juices?|zobo|smoothies?|parfaits?|yog(h)?urt|cocktails?|mocktails?|wines?|coffee|milkshakes?)\b/i,
    food: /\b(food|jollof|fried rice|rice|soups?|egusi|stew|suya|shawarma|pizza|burgers?|chicken|meals?|catering|menu)\b/i, clothing: /\b(cloth(es|ing)|fashion|dress(es)?|gowns?|ankara|shoes|bags?|fabrics?)\b/i,
    'hair & beauty': /\b(hair|wigs?|braids?|salon|nails?|lashes|makeup|skin ?care|beauty)\b/i };
  function topicIn(text) { var best = null, n = 0; Object.keys(TOPICS).forEach(function (k) { var m = String(text || '').match(new RegExp(TOPICS[k].source, 'gi')); if (m && m.length > n) { best = k; n = m.length; } }); return best; }
  function matchPhoto(photos, names, text, used) { var t = topicIn(text); if (!t) return -1; for (var i = 0; i < names.length; i++) if (photos[i] && TOPICS[t].test(names[i] || '') && (used || []).indexOf(i) < 0) return i; for (var j = 0; j < names.length; j++) if (photos[j] && TOPICS[t].test(names[j] || '')) return j; return -1; }

  // ---------- helpers ----------
  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k]; if (v == null) return;
      if (k === 'text') n.textContent = v; else if (k === 'class') n.className = v;
      else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), v); else if (k === 'value') n.value = v; else n.setAttribute(k, v);
    });
    (kids || []).forEach(function (c) { if (c) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  function lum(hex) { var h = hex.replace('#', ''); var r = parseInt(h.substr(0, 2), 16), g = parseInt(h.substr(2, 2), 16), b = parseInt(h.substr(4, 2), 16); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; }
  function onColour(hex) { return lum(hex) > 0.6 ? '#111827' : '#FFFFFF'; }
  function rr(c, x, y, w, h, r) { r = Math.min(r, w / 2, h / 2); c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
  // No photo yet: a soft panel in the design's colours with an icon that suits the business, instead of an empty box.
  var PHT = null; // { t: theme, icon: 'cake', label: true }
  function photoSpot(c, x, y, w, h) {
    if (!PHT || !window.Path2D) { c.fillStyle = 'rgba(255,255,255,.15)'; c.fillRect(x, y, w, h); return; }
    var t = PHT.t, g = c.createLinearGradient(x, y, x + w, y + h);
    g.addColorStop(0, mixHex(t.light || '#ffffff', '#ffffff', 0.3)); g.addColorStop(1, mixHex(t.light || '#ffffff', t.accent, 0.28));
    c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); c.fillStyle = g; c.fillRect(x, y, w, h);
    var step = Math.max(14, Math.min(w, h) / 9); c.fillStyle = mixHex(t.accent, '#ffffff', 0.35); c.globalAlpha = 0.35;
    for (var yy = y + step / 2; yy < y + h; yy += step) for (var xx = x + ((yy - y) / step % 2 ? step : step / 2); xx < x + w; xx += step * 2) { c.beginPath(); c.arc(xx, yy, Math.max(1.2, step * 0.07), 0, Math.PI * 2); c.fill(); }
    c.globalAlpha = 1;
    var ic = LOGO_ICONS[PHT.icon] || LOGO_ICONS.sparkle, sz = Math.min(w, h) * 0.42, k = sz / 100, cx = x + w / 2, cy = y + h / 2 - (PHT.label ? sz * 0.12 : 0);
    c.translate(cx - sz / 2, cy - sz / 2); c.scale(k, k); c.lineCap = 'round'; c.lineJoin = 'round';
    var path = new Path2D(ic.d); c.strokeStyle = t.bg; c.fillStyle = t.bg; c.globalAlpha = 0.55;
    if (ic.s) c.fill(path, 'evenodd'); else { c.lineWidth = 5; c.stroke(path); }
    c.restore();
    if (PHT.label && w > 90) { c.save(); c.font = '600 ' + Math.max(10, Math.min(w, h) * 0.06) + 'px ' + FONT; c.fillStyle = t.bg; c.globalAlpha = 0.6; c.textAlign = 'center'; c.fillText('Your photo here', cx, cy + sz * 0.72); c.restore(); }
  }
  function cover(c, img, x, y, w, h, fy) {
    if (!img) { photoSpot(c, x, y, w, h); return; }
    if (img.__cut) { // background removed: show the whole product, centred, with a soft glow and shadow
      c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip();
      var gl = c.createRadialGradient(x + w / 2, y + h * 0.55, 0, x + w / 2, y + h * 0.55, Math.max(w, h) * 0.6);
      gl.addColorStop(0, 'rgba(255,255,255,.28)'); gl.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = gl; c.fillRect(x, y, w, h);
      var k = Math.min((w * 0.86) / img.width, (h * 0.8) / img.height), iw = img.width * k, ih = img.height * k;
      c.shadowColor = 'rgba(0,0,0,.35)'; c.shadowBlur = Math.max(w, h) * 0.04; c.shadowOffsetY = Math.max(w, h) * 0.02;
      c.drawImage(img, x + (w - iw) / 2, y + (h - ih) * 0.55, iw, ih);
      c.restore(); return;
    }
    var s = Math.max(w / img.width, h / img.height), iw = img.width * s, ih = img.height * s;
    c.drawImage(img, x + (w - iw) / 2, y + (h - ih) * (fy == null ? 0.4 : fy), iw, ih);
  }
  // Wrap text into at most maxLines, shrinking the font until it fits.
  function fit(c, text, maxW, maxLines, big, small, weight) {
    text = String(text || '').trim();
    // Details on separate lines (never crammed together with dots) when this layout has room for them; otherwise
    // they are paired up ("A · B") just enough to fit. Nothing is ever dropped.
    var paras = text.split(/\n+/).map(function (x) { return x.trim(); }).filter(Boolean);
    if (paras.length > 1) {
      for (var per = Math.max(1, Math.ceil(paras.length / maxLines)); per <= paras.length; per++) {
        var g = []; for (var gi = 0; gi < paras.length; gi += per) g.push(paras.slice(gi, gi + per).join(' \u00B7 '));
        var r = fitParas(c, g, maxW, maxLines, big, Math.max(small, big * 0.5), weight);
        if (r) return r;
      }
      text = paras.join(' \u00B7 ');
    }
    return fitParas(c, [text], maxW, maxLines, big, small, weight) || (function () { c.font = weight + ' ' + small + 'px ' + fam(weight); return { lines: [text], size: small }; })();
  }
  function fitParas(c, paras, maxW, maxLines, big, small, weight) {
    for (var size = big; size >= small; size -= Math.max(1, Math.round(big / 40))) {
      c.font = weight + ' ' + size + 'px ' + fam(weight);
      var lines = [];
      for (var pi = 0; pi < paras.length; pi++) {
        var words = paras[pi].split(/\s+/), cur = '';
        for (var i = 0; i < words.length; i++) {
          var t = cur ? cur + ' ' + words[i] : words[i];
          if (c.measureText(t).width <= maxW) cur = t; else { if (cur) lines.push(cur); cur = words[i]; }
        }
        if (cur) lines.push(cur);
      }
      var widest = Math.max.apply(null, lines.map(function (l) { return c.measureText(l).width; }).concat([0]));
      if (lines.length <= maxLines && widest <= maxW) {
        // No lonely last word ("31." on its own line): pull one word down from the line above.
        var n = lines.length;
        if (paras.length === 1 && n >= 2 && lines[n - 1].indexOf(' ') === -1) {
          var prev = lines[n - 2].split(' ');
          if (prev.length >= 3) { var moved = prev.pop() + ' ' + lines[n - 1]; if (c.measureText(moved).width <= maxW) { lines[n - 2] = prev.join(' '); lines[n - 1] = moved; } }
        }
        return { lines: lines, size: size };
      }
    }
    return null;
  }
  function drawLines(c, f, x, y, lh, color, weight, align) {
    c.font = weight + ' ' + f.size + 'px ' + fam(weight); c.fillStyle = color; c.textAlign = align || 'left'; c.textBaseline = 'alphabetic';
    f.lines.forEach(function (l, i) { c.fillText(l, x, y + f.size + i * f.size * lh); });
    c.textAlign = 'left';
    return y + f.size + (f.lines.length - 1) * f.size * lh;
  }

  // ---------- photo enhancement (works on every phone browser: plain pixel maths) ----------
  function enhance(img) {
    var max = 1600, s = Math.min(1, max / Math.max(img.width, img.height));
    var cv = document.createElement('canvas'); cv.width = Math.round(img.width * s); cv.height = Math.round(img.height * s);
    var c = cv.getContext('2d'); c.drawImage(img, 0, 0, cv.width, cv.height);
    var d; try { d = c.getImageData(0, 0, cv.width, cv.height); } catch (e) { return cv; }
    var p = d.data, n = p.length, hist = new Uint32Array(256), i;
    for (i = 0; i < n; i += 16) hist[(p[i] * 0.299 + p[i + 1] * 0.587 + p[i + 2] * 0.114) | 0]++;
    var total = 0; for (i = 0; i < 256; i++) total += hist[i];
    var lo = 0, hi = 255, acc = 0;
    for (i = 0; i < 256; i++) { acc += hist[i]; if (acc > total * 0.01) { lo = i; break; } }
    acc = 0; for (i = 255; i >= 0; i--) { acc += hist[i]; if (acc > total * 0.01) { hi = i; break; } }
    if (hi - lo < 40) { lo = Math.max(0, lo - 20); hi = Math.min(255, hi + 20); }
    var scale = 255 / Math.max(1, hi - lo), lut = new Uint8ClampedArray(256);
    for (i = 0; i < 256; i++) { var v = (i - lo) * scale; v = 255 * Math.pow(Math.max(0, v) / 255, 0.92); lut[i] = v; }
    for (i = 0; i < n; i += 4) {
      var r = lut[p[i]], g = lut[p[i + 1]], b = lut[p[i + 2]], m = (r + g + b) / 3;
      p[i] = m + (r - m) * 1.18; p[i + 1] = m + (g - m) * 1.18; p[i + 2] = m + (b - m) * 1.18;
    }
    // light sharpen (unsharp: centre 1.6, neighbours -0.15)
    var w = cv.width, h = cv.height, src = new Uint8ClampedArray(p), y, x, k;
    for (y = 1; y < h - 1; y++) for (x = 1; x < w - 1; x++) {
      i = (y * w + x) * 4;
      for (k = 0; k < 3; k++) {
        p[i + k] = src[i + k] * 1.6 - 0.15 * (src[i + k - 4] + src[i + k + 4] + src[i + k - w * 4] + src[i + k + w * 4]);
      }
    }
    c.putImageData(d, 0, 0);
    cv.__cut = !!img.__cut;
    if (!cv.__cut && decheck(cv)) cv.__cut = true;
    return cv;
  }

  function load(src) {
    return new Promise(function (resolve) {
      if (!src) return resolve(null);
      var go = function (u) { var img = new Image(); img.onload = function () { resolve(img); }; img.onerror = function () { resolve(null); }; img.src = u; };
      if (/^(blob:|data:)/.test(src)) return go(src);
      // Same-site path, so the browser lets us edit the pixels (files are stored on the site under /files/…).
      var path; try { var u = new URL(src, location.href); path = u.origin === location.origin ? u.href : u.pathname; } catch (e) { path = src; }
      fetch(path).then(function (r) { if (!r.ok) throw new Error(); return r.blob(); })
        .then(function (b) { go(URL.createObjectURL(b)); }).catch(function () { resolve(null); });
    });
  }

  // ---------- guessing the text from the order ----------
  // "including, Spaghetti" → "including Spaghetti"; "10 percent" → "10%"; stray spaces before commas.
  function tidy(x) {
    return String(x || '').replace(/\b(including|such as|like|e\.g\.|plus|also)\s*,\s*/gi, '$1 ').replace(/\s+([,.;:!?])/g, '$1').replace(/,\s*,+/g, ',')
      .replace(/\bbetween\s+([^,.;\n]{2,30}?)\s+and\s+(\d{1,2}(?:st|nd|rd|th)?|[A-Z][a-z]+\s+\d{1,2})\b/g, 'from $1 to $2').replace(/(\d{1,2})\s*(?:per\s*cent|percent)\b/gi, '$1%').replace(/(\d)\s+%/g, '$1%').replace(/[ \t]{2,}/g, ' ');
  }
  // A naira amount: 3500, 3,500, 3.5, 25,000.50: commas only between groups of 3 digits (never a trailing comma).
  var MONEY_NUM = '(?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d+)?';
  // Badges, offers and short lines never end with a stray comma, dot, dash or colon ("FROM ₦3,500," → "FROM ₦3,500").
  function badgeText(x) { return String(x || '').replace(/\s+/g, ' ').replace(/[\s,;:.\-\u2013\u2014\u00B7|]+$/, '').trim(); }
  var normLine = function (x) { return String(x || '').toLowerCase().replace(/[^a-z0-9\u20A6]+/g, ' ').trim(); };
  // One line is never printed twice on a design: drop repeats, and lines (or "·" parts) already shown elsewhere.
  function uniqueLines(list, avoid) {
    var seen = (avoid || []).map(normLine).filter(Boolean), out = [];
    (list || []).forEach(function (l) { var n = normLine(l); if (!n || seen.some(function (x) { return x === n || (n.length > 12 && x.indexOf(n) >= 0); })) return; seen.push(n); out.push(l); });
    return out;
  }
  // "A · B · C" or "A | B | C" crammed on one line → separate lines.
  function splitCrammed(l) { var parts = String(l).split(/\s+[\u00B7|]\s+|\s*\u00B7\s*(?=[A-Z0-9\u20A6])/).map(function (x) { return x.trim(); }).filter(Boolean); return parts.length >= 2 ? parts : [l]; }
  function guess(o) {
    var words = tidy(String(o.words || '').replace(/\r/g, ''));
    var info = o.info || {};
    var phone = (info.phone || '').split(/[,;\/]/)[0].trim() || (words.match(/(\+?234|0)[789][01]\d[\s-]?\d{3}[\s-]?\d{4}/) || [])[0] || o.contact || '';
    var offer = (words.match(new RegExp('\\d{1,2}\\s?%\\s?off\\b|buy \\d+ get \\d+( free)?|free delivery|(?:from\\s)?\u20A6\\s?' + MONEY_NUM + '\\s?[mk]?\\b', 'i')) || [])[0] || '';
    var lines = words.split(/\n|(?<=[!?])\s+|(?<!\b(?:Reg|No|Dr|Mr|Mrs|Barr|Pst|Rev|St|Rd|Ave))\.\s+/).map(function (l) { return l.replace(/^[\s•\-*]+/, '').trim(); }).filter(Boolean);
    var biz = o.business || '';
    if (!biz && lines[0] && lines[0].indexOf(':') > 0 && lines[0].indexOf(':') < 40) biz = lines[0].split(':')[0];
    // "Call 0801…" loses the number and the word before it; "Swap your old phone" keeps its last word.
    var clean = function (l) { var had = !!phone && l.indexOf(phone) >= 0; l = l.replace(phone, '').replace(biz ? new RegExp('^' + biz.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*[:\\-–]?\\s*', 'i') : /$^/, ''); return (had ? l.replace(/\b(call|whatsapp|phone)\b[:\s]*$/i, '') : l).trim(); };
    var rest = lines.map(clean).filter(function (l) { return l.length > 1; });
    var headline = rest.shift() || 'Your headline here';
    // "10 percent discount of every order…" / "10% discount on…" → "10% OFF every order…"
    var pct = headline.match(/^(?:get\s+)?(\d{1,2})\s*(?:%|per\s*cent|percent)\s*(?:off|discount)?\s*(?:of|on|for)?\s*/i);
    if (pct) { headline = pct[1] + '% OFF ' + headline.slice(pct[0].length); offer = ''; }
    // Dates go under the headline: "from December 1 to 31", "till Sunday", "this weekend only"…
    var MONTH = '(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*';
    var dateRe = new RegExp('\\s*,?\\s*\\b((?:from|between|starting|valid|on|till|until|ends?|this)\\b.*(?:' + MONTH + '|\\d{1,2}(?:st|nd|rd|th)?|weekend|week|month|sunday|saturday|friday|today|only)\\.?)$', 'i');
    var dm = headline.match(dateRe);
    if (dm && dm.index > 8) { var when = dm[1].replace(/^from\s+/i, ''); rest.unshift(when.charAt(0).toUpperCase() + when.slice(1)); headline = headline.slice(0, dm.index); }
    if (headline.length > 48) {
      // Break at a natural word ("from", "at", "for"…) rather than mid-phrase.
      var brk = headline.slice(0, 48).search(/\s(?:from|at|for|with|in|till|until|on)\s(?!.*\s(?:from|at|for|with|in|till|until|on)\s)/i);
      var cut = brk > 12 ? brk : headline.slice(0, 48).lastIndexOf(' ');
      rest.unshift(headline.slice(cut + 1)); headline = headline.slice(0, cut);
    }
    // A discount mentioned lower down becomes the badge ("15 percent discount" → 15% OFF).
    rest = rest.map(function (l) { return l.replace(/(\d{1,2})\s*(?:%|per\s*cent|percent)\s*(?:off|discount)/i, '$1% off'); });
    var crammed = rest.some(function (l) { return splitCrammed(l).length > 1; });
    rest = uniqueLines([].concat.apply([], rest.map(splitCrammed)), [headline]);
    if (!pct && !offer) { var pm = rest.join(' ').match(/(\d{1,2})% off/i); if (pm) offer = pm[1] + '% OFF'; }
    return { business: biz, headline: headline, details: rest.slice(0, crammed ? 6 : 3).join('\n'), offer: badgeText(offer).toUpperCase(), contact: phone ? (/invit|wedding|birthday party|burial|naming/i.test(String(o.service || o.interest || '')) ? 'RSVP: ' : 'Call / WhatsApp: ') + phone : '' };
  }
  function themeFrom(colours) {
    // Colour codes in the order ("#0B2545, #D4AF37, #F8F5EE") are used exactly: main, accent, light.
    var hx = (String(colours || '').match(/#[0-9a-f]{6}\b/gi) || []).map(function (h) { return h.toUpperCase(); });
    if (hx.length >= 2) return { name: 'Their colours', bg: hx[0], accent: hx[1], light: hx[2] || '#F7F5F0' };
    var found = [];
    String(colours || '').toLowerCase().replace(/[a-z]+/g, function (w) { if (COLOUR_WORDS[w] && found.indexOf(COLOUR_WORDS[w]) === -1) found.push(COLOUR_WORDS[w]); return w; });
    if (!found.length) return null;
    var dark = found.filter(function (h) { return lum(h) < 0.55; }), bright = found.filter(function (h) { return lum(h) >= 0.55; });
    var bg = dark[0] || '#13254F', accent = bright[0] || dark[1] || '#E8B230';
    return { name: 'Their colours', bg: bg, accent: accent, light: '#F7F5F0' };
  }

  // ---------- the 3 layouts ----------
  function logoBadge(c, logo, x, y, r, alignLeft) {
    if (!logo) return;
    var ar = logo.width / logo.height;
    if (ar > 1.3) { // wide logo (name beside the icon): a rounded white plate, right edge where the circle's was
      var w = r * 3.6, h = Math.max(r * 1.3, w / ar + r * 0.3);
      // never taller than the circle it replaces, so it can't spill over photos or lines below
      if (h > r * 2) { h = r * 2; w = Math.min(w, (h - r * 0.3) * ar + r * 0.3); }
      var left = alignLeft ? x - r : x + r - w, top = y - h / 2;
      c.save(); c.shadowColor = 'rgba(0,0,0,.25)'; c.shadowBlur = r * 0.3; c.fillStyle = '#fff'; rr(c, left, top, w, h, r * 0.3); c.fill(); c.restore();
      var sw = Math.min((w - r * 0.3) / logo.width, (h - r * 0.2) / logo.height);
      c.drawImage(logo, left + (w - logo.width * sw) / 2, top + (h - logo.height * sw) / 2, logo.width * sw, logo.height * sw);
      return;
    }
    c.save(); c.shadowColor = 'rgba(0,0,0,.25)'; c.shadowBlur = r * 0.3; c.fillStyle = '#fff'; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); c.restore();
    var s = Math.min((r * 1.5) / logo.width, (r * 1.5) / logo.height);
    c.drawImage(logo, x - logo.width * s / 2, y - logo.height * s / 2, logo.width * s, logo.height * s);
  }
  function offerBadge(c, t, text, x, y, r) {
    if (!text) return;
    c.save(); c.shadowColor = 'rgba(0,0,0,.3)'; c.shadowBlur = r * 0.25; c.fillStyle = t.accent; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); c.restore();
    c.strokeStyle = onColour(t.accent); c.globalAlpha = 0.35; c.lineWidth = r * 0.04; c.setLineDash([r * 0.08, r * 0.08]); c.beginPath(); c.arc(x, y, r * 0.86, 0, Math.PI * 2); c.stroke(); c.setLineDash([]); c.globalAlpha = 1;
    var f = fit(c, text, r * 1.5, 3, r * 0.5, r * 0.18, 900);
    var lh = 1.05, hh = f.size + (f.lines.length - 1) * f.size * lh;
    drawLines(c, f, x, y - hh / 2 - f.size * 0.12, lh, onColour(t.accent), 900, 'center');
  }
  function pill(c, t, text, cx, y, maxW, size) {
    if (!text) return;
    var fs = size; c.font = '800 ' + fs + 'px ' + FONT; // measured in the font it is drawn in
    while (c.measureText(text).width > maxW - fs * 2.2 && fs > size * 0.5) { fs -= 1; c.font = '800 ' + fs + 'px ' + FONT; }
    var f = { size: fs, lines: [text] }, w = Math.min(maxW, c.measureText(text).width + fs * 2.2), h = fs * 2.3;
    c.fillStyle = t.accent; rr(c, cx - w / 2, y, w, h, h / 2); c.fill();
    c.fillStyle = onColour(t.accent); c.textAlign = 'center'; c.fillText(f.lines[0], cx, y + h / 2 + f.size * 0.36); c.textAlign = 'left';
  }

  function sticker(c, t, text, x, y, r) {
    c.save(); c.translate(x, y); c.rotate(-0.18);
    c.fillStyle = t.accent; c.beginPath();
    for (var k = 0; k < 24; k++) { var a = k * Math.PI / 12, rr2 = k % 2 ? r * 0.9 : r; c.lineTo(Math.cos(a) * rr2, Math.sin(a) * rr2); }
    c.closePath(); c.shadowColor = 'rgba(0,0,0,.3)'; c.shadowBlur = r * 0.2; c.fill(); c.shadowColor = 'transparent';
    var words = String(text).split(' '), lines = words.length > 2 ? [words.slice(0, Math.ceil(words.length / 2)).join(' '), words.slice(Math.ceil(words.length / 2)).join(' ')] : [text];
    var Hd0 = HEAD; HEAD = null; var f = fit(c, lines.reduce(function (a, b) { return a.length > b.length ? a : b; }), r * 1.5, 1, r * 0.42, r * 0.16, 900); HEAD = Hd0;
    c.font = '900 ' + f.size + 'px ' + FONT; c.fillStyle = onColour(t.accent); c.textAlign = 'center';
    lines.forEach(function (l, n) { c.fillText(l, 0, f.size * 0.35 + (n - (lines.length - 1) / 2) * f.size * 1.1); });
    c.restore(); c.textAlign = 'left';
  }
  // Photos saved from the internet often have a grey-and-white check pattern printed in (a fake "transparent"
  // background). Find it from the edges and clear it, so the product shows on the design's own background.
  function decheck(cv) {
    var w = cv.width, h = cv.height, c = cv.getContext('2d'), d, p;
    try { d = c.getImageData(0, 0, w, h); } catch (e) { return false; }
    p = d.data;
    function light(i) { var r = p[i], g = p[i + 1], b = p[i + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b); return mx - mn < 22 && mn > 175; }
    var white = 0, grey = 0, n = 0, step = Math.max(1, Math.floor((w + h) / 400));
    function edge(x, y) { var i = (y * w + x) * 4; n++; if (light(i)) { if (p[i] > 238) white++; else grey++; } }
    for (var x = 0; x < w; x += step) { edge(x, 0); edge(x, h - 1); }
    for (var y = 0; y < h; y += step) { edge(0, y); edge(w - 1, y); }
    if (n < 20 || (white + grey) / n < 0.6 || white / n < 0.15 || grey / n < 0.15) return false;
    var seen = new Uint8Array(w * h), stack = [], k;
    for (x = 0; x < w; x++) { stack.push(x, (h - 1) * w + x); }
    for (y = 0; y < h; y++) { stack.push(y * w, y * w + w - 1); }
    var cleared = 0;
    while (stack.length) {
      k = stack.pop(); if (seen[k]) continue; seen[k] = 1;
      if (!light(k * 4)) continue;
      p[k * 4 + 3] = 0; cleared++;
      var px = k % w, py = (k - px) / w;
      if (px > 0) stack.push(k - 1); if (px < w - 1) stack.push(k + 1); if (py > 0) stack.push(k - w); if (py < h - 1) stack.push(k + w);
    }
    if (cleared < w * h * 0.08) return false;
    // soften the cut edge: half-clear light pixels touching the cleared area
    for (k = w; k < w * h - w; k++) if (p[k * 4 + 3] && light(k * 4) && (!p[(k - 1) * 4 + 3] || !p[(k + 1) * 4 + 3] || !p[(k - w) * 4 + 3] || !p[(k + w) * 4 + 3])) p[k * 4 + 3] = 90;
    c.putImageData(d, 0, 0);
    return true;
  }
  var LAYOUTS = [
    { name: 'Bold photo', draw: function (c, W, H, d, t) {
      var u = W / 1080, tall = H / W > 1.5, photoH = H * (tall ? 0.6 : 0.56), pad = 60 * u;
      c.fillStyle = t.bg; c.fillRect(0, 0, W, H);
      c.save(); c.beginPath(); c.rect(0, 0, W, photoH); c.clip(); cover(c, d.photo, 0, 0, W, photoH, 0.4); c.restore();
      var g = c.createLinearGradient(0, photoH - 300 * u, 0, photoH); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, t.bg);
      c.fillStyle = g; c.fillRect(0, photoH - 300 * u, W, 302 * u);
      var tg = c.createLinearGradient(0, 0, 0, 220 * u); tg.addColorStop(0, 'rgba(0,0,0,.55)'); tg.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = tg; c.fillRect(0, 0, W, 220 * u);
      if (d.business && !d.logoWide) { c.font = '800 ' + 30 * u + 'px ' + FONT; c.fillStyle = '#fff'; c.fillText(d.business.toUpperCase(), pad, 92 * u, W - (d.logo ? 260 : 120) * u); }
      logoBadge(c, d.logo, W - 110 * u, 110 * u, 66 * u);
      var pillTop = H - (d.contact ? 150 : 60) * u, textW = W - pad * 2 - (d.offer && !tall ? 200 * u : 0);
      var top = photoH + 20 * u, room = pillTop - 30 * u - top, hf, df, block, k = 1;
      do { // shrink until the words fit above the contact button
        hf = fit(c, d.headline, textW, tall ? 4 : 3, (tall ? 124 : 104) * u * k, 40 * u * k, 900);
        df = d.details ? fit(c, d.details, W - pad * 2, 3, (tall ? 42 : 38) * u * k, 22 * u, 500) : null;
        block = 36 * u + hf.size * (1 + (hf.lines.length - 1) * 1.04) + (df ? 26 * u + df.size * (1 + (df.lines.length - 1) * 1.3) : 0);
        k -= 0.06;
      } while (block > room && k > 0.5);
      var y = top + Math.max(0, (room - block) / 2);
      c.fillStyle = t.accent; c.fillRect(pad, y, 90 * u, 10 * u);
      y = drawLines(c, hf, pad, y + 26 * u, 1.04, onColour(t.bg), 900);
      if (df) drawLines(c, df, pad, y + 26 * u, 1.3, onColour(t.bg) === '#FFFFFF' ? 'rgba(255,255,255,.85)' : '#374151', 500);
      offerBadge(c, t, d.offer, W - 170 * u, photoH - 40 * u, 120 * u);
      pill(c, t, d.contact, W / 2, pillTop, W - 120 * u, 38 * u);
    } },
    { name: 'Split', draw: function (c, W, H, d, t) {
      var u = W / 1080, tall = H / W > 1.5, pad = 64 * u;
      c.fillStyle = t.bg; c.fillRect(0, 0, W, H);
      c.fillStyle = t.accent; c.globalAlpha = 0.12; c.beginPath(); c.arc(W * 0.92, H * 0.08, 300 * u, 0, Math.PI * 2); c.fill(); c.beginPath(); c.arc(0, H, 260 * u, 0, Math.PI * 2); c.fill(); c.globalAlpha = 1;
      var px, py, pw, ph;
      if (tall) { pw = W - pad * 2.4; ph = H * 0.42; px = (W - pw) / 2; py = 260 * u; }
      else { pw = W * 0.46; ph = H * 0.62; px = W - pw - pad * 0.7; py = H * 0.16; }
      c.save(); c.translate(18 * u, 18 * u); c.fillStyle = t.accent; rr(c, px, py, pw, ph, pw / 2 > 0 ? Math.min(pw / 2, 280 * u) : 0); c.fill(); c.restore();
      c.save(); rr(c, px, py, pw, ph, Math.min(pw / 2, 280 * u)); c.clip(); cover(c, d.photo, px, py, pw, ph, 0.4); c.restore();
      if (d.business && !d.logoWide) { c.font = '800 ' + 28 * u + 'px ' + FONT; c.fillStyle = t.accent; c.fillText(d.business.toUpperCase(), pad, 110 * u, W - pad * 2 - (d.logo ? 140 * u : 0)); }
      logoBadge(c, d.logo, W - 100 * u, 100 * u, 56 * u);
      var x = pad, tw = tall ? W - pad * 2 : W - pw - pad * 2.2, y = tall ? py + ph + 50 * u : 190 * u;
      var hf = fit(c, d.headline, tw, tall ? 3 : 5, tall ? 110 * u : 96 * u, 44 * u, 900);
      y = drawLines(c, hf, x, y, 1.02, onColour(t.bg), 900);
      if (d.details) { var df = fit(c, d.details, tw, tall ? 3 : 5, 36 * u, 24 * u, 500); y = drawLines(c, df, x, y + 30 * u, 1.35, onColour(t.bg) === '#FFFFFF' ? 'rgba(255,255,255,.82)' : '#374151', 500); }
      if (d.offer) {
        c.font = '900 ' + 44 * u + 'px ' + FONT; var ow = Math.min(tw, c.measureText(d.offer).width + 60 * u);
        var of = fit(c, d.offer, ow - 40 * u, 1, 44 * u, 24 * u, 900);
        c.fillStyle = t.accent; rr(c, x, y + 40 * u, ow, 90 * u, 14 * u); c.fill();
        drawLines(c, of, x + 24 * u, y + 40 * u + (90 * u - of.size) / 2 - of.size * 0.1, 1, onColour(t.accent), 900);
      }
      c.fillStyle = 'rgba(0,0,0,.25)'; c.fillRect(0, H - 130 * u, W, 130 * u);
      var cf = fit(c, d.contact, W - pad * 2, 1, 40 * u, 24 * u, 800);
      drawLines(c, cf, W / 2, H - 130 * u + (130 * u - cf.size) / 2 - cf.size * 0.12, 1, '#fff', 800, 'center');
    } },
    { name: 'Clean frame', draw: function (c, W, H, d, t) {
      var u = W / 1080, pad = 60 * u, photos = d.photos.filter(Boolean);
      c.fillStyle = t.light; c.fillRect(0, 0, W, H);
      c.fillStyle = t.bg; c.fillRect(0, 0, W, 16 * u);
      var hx = pad; if (d.logo) { logoBadge(c, d.logo, pad + 44 * u, 100 * u, d.logoWide ? 60 * u : 44 * u, true); hx = pad + 110 * u; }
      if (d.business && !d.logoWide) { c.font = '900 ' + 34 * u + 'px ' + FONT; c.fillStyle = t.bg; c.fillText(d.business.toUpperCase(), hx, 120 * u, W - hx - pad); }
      var top = 180 * u, bottomBar = 140 * u, avail = H - top - bottomBar;
      var tallC = H / W > 1.5, ph = avail * (tallC ? 0.58 : 0.5);
      if (photos.length >= 2 && W / H > 0.6) {
        var n = Math.min(3, photos.length), gap = 18 * u, bigW = (W - pad * 2) * (n === 3 ? 0.6 : 0.5) - gap / 2;
        c.save(); rr(c, pad, top, bigW, ph, 28 * u); c.clip(); cover(c, photos[0], pad, top, bigW, ph); c.restore();
        var sw = W - pad * 2 - bigW - gap, sh = n === 3 ? (ph - gap) / 2 : ph;
        for (var i = 1; i < n; i++) { var sy = top + (i - 1) * (sh + gap); c.save(); rr(c, pad + bigW + gap, sy, sw, sh, 28 * u); c.clip(); cover(c, photos[i], pad + bigW + gap, sy, sw, sh); c.restore(); }
      } else {
        c.save(); c.shadowColor = 'rgba(0,0,0,.18)'; c.shadowBlur = 40 * u; c.shadowOffsetY = 16 * u; c.fillStyle = '#fff'; rr(c, pad, top, W - pad * 2, ph, 32 * u); c.fill(); c.restore();
        c.save(); rr(c, pad, top, W - pad * 2, ph, 32 * u); c.clip(); cover(c, d.photo, pad, top, W - pad * 2, ph); c.restore();
      }
      if (d.offer && d.offer.length > 9) offerBadge(c, t, d.offer, W - pad - 80 * u, top + 60 * u, 100 * u);
      else if (d.offer) {
        c.save(); c.translate(W - pad - 10 * u, top + 10 * u); c.rotate(Math.PI / 4);
        c.font = '900 ' + 34 * u + 'px ' + FONT; var rw = Math.max(320 * u, c.measureText(d.offer).width + 160 * u);
        c.fillStyle = t.accent; c.fillRect(-rw / 2, -10 * u, rw, 70 * u);
        var of = fit(c, d.offer, rw - 140 * u, 1, 34 * u, 18 * u, 900);
        drawLines(c, of, 0, -10 * u + (70 * u - of.size) / 2 - of.size * 0.12, 1, onColour(t.accent), 900, 'center'); c.restore();
      }
      var region = top + ph + 30 * u, room = H - bottomBar - 30 * u - region, hf, df, block, k = 1;
      do {
        hf = fit(c, d.headline, W - pad * 2, tallC ? 4 : 3, (tallC ? 112 : 96) * u * k, 36 * u * k, 900);
        df = d.details ? fit(c, d.details, W - pad * 2, 3, (tallC ? 40 : 36) * u * k, 22 * u, 500) : null;
        block = hf.size * (1 + (hf.lines.length - 1) * 1.04) + 32 * u + (df ? 26 * u + df.size * (1 + (df.lines.length - 1) * 1.35) : 0);
        k -= 0.06;
      } while (block > room && k > 0.5);
      var y = region + Math.max(0, (room - block) / 2);
      y = drawLines(c, hf, W / 2, y, 1.04, t.bg, 900, 'center');
      c.fillStyle = t.accent; c.fillRect(W / 2 - 50 * u, y + 24 * u, 100 * u, 8 * u);
      if (df) drawLines(c, df, W / 2, y + 50 * u, 1.35, '#374151', 500, 'center');
      c.fillStyle = t.bg; c.fillRect(0, H - bottomBar, W, bottomBar);
      var cf = fit(c, d.contact, W - pad * 2, 1, 40 * u, 24 * u, 800);
      drawLines(c, cf, W / 2, H - bottomBar + (bottomBar - cf.size) / 2 - cf.size * 0.12, 1, onColour(t.bg), 800, 'center');
    } },
    { name: 'Full-bleed overlay', draw: function (c, W, H, d, t) {
      var u = W / 1080, pad = 64 * u, tall = H / W > 1.5;
      c.fillStyle = t.bg; c.fillRect(0, 0, W, H);
      if (d.photo && d.photo.__cut) { var gb = c.createRadialGradient(W / 2, H * 0.38, 0, W / 2, H * 0.38, W * 0.8); gb.addColorStop(0, t.accent); gb.addColorStop(1, t.bg); c.globalAlpha = 0.35; c.fillStyle = gb; c.fillRect(0, 0, W, H); c.globalAlpha = 1; cover(c, d.photo, 0, 60 * u, W, H * 0.62); }
      else cover(c, d.photo, 0, 0, W, H, 0.35);
      var g = c.createLinearGradient(0, H, 0, H * 0.3); g.addColorStop(0, 'rgba(0,0,0,.92)'); g.addColorStop(0.45, 'rgba(0,0,0,.6)'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(0, H * 0.3, W, H * 0.7);
      if (d.business && !d.logoWide) { c.font = '800 ' + 28 * u + 'px ' + FONT; c.fillStyle = '#fff'; c.fillText(d.business.toUpperCase(), pad, 90 * u, W - pad * 2 - (d.logo ? 130 * u : 0)); }
      logoBadge(c, d.logo, W - 100 * u, 100 * u, 56 * u);
      if (d.offer) sticker(c, t, d.offer, W - 190 * u, H * 0.42, 130 * u);
      // words sit just above the WhatsApp button, however many lines they take
      var hf = fit(c, d.headline, W - pad * 2, 3, (tall ? 120 : 100) * u, 44 * u, 900);
      var df = d.details ? fit(c, d.details, W - pad * 2, 2, 36 * u, 22 * u, 500) : null;
      var block = 34 * u + hf.size * (1 + (hf.lines.length - 1) * 1.04) + (df ? 22 * u + df.size * (1 + (df.lines.length - 1) * 1.3) : 0);
      var y = H - 130 * u - 50 * u - block;
      c.fillStyle = t.accent; c.fillRect(pad, y, 120 * u, 6 * u);
      y = drawLines(c, hf, pad, y + 28 * u, 1.04, '#FFFFFF', 900);
      if (df) drawLines(c, df, pad, y + 22 * u, 1.3, 'rgba(255,255,255,.85)', 500);
      pill(c, t, d.contact, W / 2, H - 130 * u, W - 120 * u, 34 * u);
    } },
    { name: 'Centered hero', draw: function (c, W, H, d, t) {
      var u = W / 1080, pad = 60 * u, tall = H / W > 1.5;
      c.fillStyle = t.light; c.fillRect(0, 0, W, H);
      c.fillStyle = t.bg; c.fillRect(0, 0, W, H * (tall ? 0.42 : 0.47));
      if (d.business) { var bf = fit(c, d.business, W - pad * 2, 1, 40 * u, 22 * u, 800); drawLines(c, bf, W / 2, 70 * u, 1, t.accent, 800, 'center'); }
      var r = Math.min(W * (tall ? 0.34 : 0.27), H * 0.2), cx = W / 2, cy = H * (tall ? 0.36 : 0.4);
      c.save(); c.shadowColor = 'rgba(0,0,0,.3)'; c.shadowBlur = 40 * u; c.shadowOffsetY = 16 * u; c.fillStyle = '#fff'; c.beginPath(); c.arc(cx, cy, r + 14 * u, 0, Math.PI * 2); c.fill(); c.restore();
      c.strokeStyle = t.accent; c.lineWidth = 6 * u; c.beginPath(); c.arc(cx, cy, r + 14 * u, 0, Math.PI * 2); c.stroke();
      c.save(); c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.clip(); if (d.photo && d.photo.__cut) { c.fillStyle = t.light; c.fillRect(cx - r, cy - r, r * 2, r * 2); } cover(c, d.photo, cx - r, cy - r, r * 2, r * 2, 0.45); c.restore();
      if (d.offer) sticker(c, t, d.offer, cx + r * 0.82, cy - r * 0.72, 92 * u);
      var y = cy + r + 70 * u, hf = fit(c, d.headline, W - pad * 2, 2, (tall ? 104 : 86) * u, 40 * u, 900);
      y = drawLines(c, hf, W / 2, y, 1.04, t.bg, 900, 'center');
      if (d.details) { var df = fit(c, d.details, W - pad * 3, 2, 34 * u, 22 * u, 500); drawLines(c, df, W / 2, y + 20 * u, 1.3, '#4B5563', 500, 'center'); }
      pill(c, t, d.contact, W / 2, H - 120 * u, W - 120 * u, 34 * u);
    } },
    { name: 'Editorial', draw: function (c, W, H, d, t) {
      var u = W / 1080, pad = 70 * u, tall = H / W > 1.5;
      c.fillStyle = t.light; c.fillRect(0, 0, W, H);
      c.strokeStyle = t.bg; c.lineWidth = 2 * u; c.strokeRect(34 * u, 34 * u, W - 68 * u, H - 68 * u);
      c.font = '600 ' + 22 * u + 'px ' + FONT; c.fillStyle = t.bg; c.fillText((d.business || '').toUpperCase().split('').join(String.fromCharCode(8202)), pad, 100 * u, W - pad * 2);
      c.fillRect(pad, 120 * u, W - pad * 2, 1.5 * u); c.save(); c.globalAlpha = 0.22; c.fillStyle = t.accent; c.fillRect(36 * u, 36 * u, W - 72 * u, 100 * u); c.restore();
      var hf = fit(c, d.headline, W - pad * 2, 3, (tall ? 108 : 88) * u, 36 * u, 900), y = drawLines(c, hf, pad, 160 * u, 1.02, t.bg, 900);
      if (d.details) { var df = fit(c, d.details, W - pad * 2, 2, 32 * u, 20 * u, 500); y = drawLines(c, df, pad, y + (HEAD && /Vibes|Script/.test(HEAD) ? 40 : 26) * u, 1.35, '#4B4038', 500); }
      var py = y + 48 * u, ph = H - py - 200 * u;
      c.save(); rr(c, pad, py, W - pad * 2, ph, 4 * u); c.clip(); if (d.photo && d.photo.__cut) { c.fillStyle = '#EFE7DA'; c.fillRect(pad, py, W - pad * 2, ph); } cover(c, d.photo, pad, py, W - pad * 2, ph, 0.45); c.restore();
      c.strokeStyle = t.bg; c.lineWidth = 2 * u; c.strokeRect(pad, py, W - pad * 2, ph);
      if (d.offer) sticker(c, t, d.offer, W - pad - 70 * u, py + 70 * u, 86 * u);
      c.fillStyle = t.bg; c.fillRect(pad, H - 150 * u, W - pad * 2, 1.5 * u);
      var cf = fit(c, d.contact, W - pad * 2, 1, 32 * u, 18 * u, 700); drawLines(c, cf, W / 2, H - 125 * u, 1, t.bg, 700, 'center');
    } },
    { name: 'Diagonal sticker', draw: function (c, W, H, d, t) {
      var u = W / 1080, pad = 64 * u, tall = H / W > 1.5;
      c.fillStyle = t.bg; c.fillRect(0, 0, W, H);
      c.save(); c.beginPath(); c.moveTo(0, 0); c.lineTo(W, 0); c.lineTo(W, H * 0.5); c.lineTo(0, H * 0.62); c.closePath(); c.clip(); cover(c, d.photo, 0, 0, W, H * 0.62, 0.4); c.restore();
      c.fillStyle = t.accent; c.beginPath(); c.moveTo(0, H * 0.62); c.lineTo(W, H * 0.5); c.lineTo(W, H * 0.5 + 22 * u); c.lineTo(0, H * 0.62 + 22 * u); c.closePath(); c.fill();
      if (d.business && !d.logoWide) { c.fillStyle = t.bg; c.font = '800 ' + 26 * u + 'px ' + FONT; var bw = c.measureText(d.business.toUpperCase()).width + 40 * u; rr(c, pad, 60 * u, Math.min(bw, W - pad * 2), 54 * u, 27 * u); c.fill(); c.fillStyle = onColour(t.bg); c.fillText(d.business.toUpperCase(), pad + 20 * u, 96 * u, W - pad * 2 - 40 * u); }
      logoBadge(c, d.logo, W - 100 * u, 100 * u, 56 * u);
      if (d.offer) { c.save(); c.translate(W - 230 * u, H * 0.5 - 40 * u); c.rotate(-0.12); c.fillStyle = t.accent; rr(c, -150 * u, -46 * u, 300 * u, 92 * u, 14 * u); c.fill(); var of = fit(c, d.offer, 260 * u, 1, 40 * u, 18 * u, 900); drawLines(c, of, 0, -of.size * 0.42, 1, onColour(t.accent), 900, 'center'); c.restore(); }
      // The words always end above the WhatsApp button: they shrink a little, then move up, on a square post.
      var y = H * 0.62 + 70 * u, limit = H - 150 * u, k = 1, hf, df, block;
      do {
        hf = fit(c, d.headline, W - pad * 2, 3, (tall ? 110 : 92) * u * k, Math.max(30, 40 * k) * u, 900);
        df = d.details ? fit(c, d.details, W - pad * 2, 2, 34 * u * Math.max(k, 0.7), 18 * u, 500) : null;
        block = hf.size * (1 + (hf.lines.length - 1) * 1.02) + (df ? 18 * u + df.size * (1 + (df.lines.length - 1) * 1.3) : 0);
        k -= 0.06;
      } while (y + block > limit && k > 0.6);
      if (y + block > limit) y = Math.max(H * 0.5 + 40 * u, limit - block);
      y = drawLines(c, hf, pad, y, 1.02, onColour(t.bg), 900);
      if (df) drawLines(c, df, pad, y + 18 * u, 1.3, onColour(t.bg) === '#FFFFFF' ? 'rgba(255,255,255,.85)' : '#374151', 500);
      pill(c, t, d.contact, W / 2, H - 120 * u, W - 120 * u, 32 * u);
    } },
    { name: 'Poster type', draw: function (c, W, H, d, t) {
      var u = W / 1080, pad = 60 * u, tall = H / W > 1.5;
      c.fillStyle = t.accent; c.fillRect(0, 0, W, H);
      var ph = H * (tall ? 0.42 : 0.4), py = H - ph - 130 * u;
      if (d.business) { c.font = '800 ' + 26 * u + 'px ' + FONT; c.fillStyle = onColour(t.accent); c.fillText(d.business.toUpperCase(), pad, 80 * u, W - pad * 2); }
      var room = py - 30 * u - 110 * u, k = 1, hf, df, block;
      do { // shrink until the words fit above the photo
        hf = fit(c, String(d.headline).toUpperCase(), W - pad * 2, 3, (tall ? 160 : 130) * u * k, 36 * u * k, 900);
        df = d.details ? fit(c, d.details, W - pad * 2, 2, 34 * u * k, 18 * u, 600) : null;
        block = hf.size * (1 + (hf.lines.length - 1) * 0.95) + (df ? 16 * u + df.size * (1 + (df.lines.length - 1) * 1.3) : 0); k -= 0.06;
      } while (block > room && k > 0.4);
      // Short words sit a little lower, so there's no big empty band above the photo.
      var y = drawLines(c, hf, pad, 110 * u + Math.max(0, (room - block) * 0.4), 0.95, t.bg, 900);
      if (df) drawLines(c, df, pad, y + 16 * u, 1.3, onColour(t.accent) === '#FFFFFF' ? 'rgba(255,255,255,.9)' : '#1F2937', 600);
      c.save(); c.beginPath(); c.rect(0, py, W, ph); c.clip(); c.fillStyle = t.bg; c.fillRect(0, py, W, ph); cover(c, d.photo, 0, py, W, ph, 0.45); c.restore();
      if (d.offer) sticker(c, t, d.offer, W - 150 * u, py, 110 * u);
      c.fillStyle = t.bg; c.fillRect(0, H - 130 * u, W, 130 * u);
      var cf = fit(c, d.contact, W - pad * 2, 1, 34 * u, 18 * u, 800); drawLines(c, cf, W / 2, H - 130 * u + (130 * u - cf.size) / 2 - cf.size * 0.12, 1, onColour(t.bg), 800, 'center');
    } },
    { name: 'Magazine cover', draw: function (c, W, H, d, t) {
      var u = W / 1080, pad = 56 * u;
      c.fillStyle = t.bg; c.fillRect(0, 0, W, H);
      if (d.photo && d.photo.__cut) { var gb = c.createRadialGradient(W / 2, H * 0.55, 0, W / 2, H * 0.55, W * 0.75); gb.addColorStop(0, t.accent); gb.addColorStop(1, t.bg); c.globalAlpha = 0.45; c.fillStyle = gb; c.fillRect(0, 0, W, H); c.globalAlpha = 1; cover(c, d.photo, 0, H * 0.13, W, H * 0.56); }
      else cover(c, d.photo, 0, 0, W, H, 0.4);
      var g = c.createLinearGradient(0, 0, 0, H * 0.3); g.addColorStop(0, 'rgba(0,0,0,.6)'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(0, 0, W, H * 0.3);
      var mf = fit(c, (d.business || '').toUpperCase(), W - pad * 2, 1, 150 * u, 50 * u, 900); drawLines(c, mf, W / 2, 40 * u, 1, t.accent, 900, 'center');
      var g2 = c.createLinearGradient(0, H * 0.55, 0, H); g2.addColorStop(0, 'rgba(0,0,0,0)'); g2.addColorStop(1, 'rgba(0,0,0,.85)'); c.fillStyle = g2; c.fillRect(0, H * 0.55, W, H * 0.45);
      var hf = fit(c, d.headline, W * 0.62, 3, 76 * u, 30 * u, 900), dfh = d.details ? fit(c, d.details, W * 0.62, 3, 30 * u, 18 * u, 500) : null;
      var block = hf.size * (1 + (hf.lines.length - 1) * 1.05) + (dfh ? 18 * u + dfh.size * (1 + (dfh.lines.length - 1) * 1.3) : 0), y = H - 150 * u - block;
      c.fillStyle = t.accent; c.fillRect(pad, y - 22 * u, 60 * u, 6 * u);
      y = drawLines(c, hf, pad, y, 1.05, '#FFFFFF', 900); if (dfh) drawLines(c, dfh, pad, y + 18 * u, 1.3, 'rgba(255,255,255,.85)', 500);
      if (d.offer) sticker(c, t, d.offer, W - 160 * u, H - 330 * u, 110 * u);
      pill(c, t, d.contact, W / 2, H - 112 * u, W - 112 * u, 30 * u);
    } },
    { name: 'Polaroid', draw: function (c, W, H, d, t) {
      var u = W / 1080, pad = 60 * u, tall = H / W > 1.5;
      c.fillStyle = t.bg; c.fillRect(0, 0, W, H);
      c.fillStyle = t.accent; c.globalAlpha = 0.18; for (var k = 0; k < 9; k++) { c.beginPath(); c.arc((k * 173 % 1000) * u + 40 * u, (k * 311 % 1300) * u * H / 1350 / u * u, (30 + k * 7) * u, 0, Math.PI * 2); c.fill(); } c.globalAlpha = 1;
      var pw = W * 0.62, phh = pw * 1.05, cx = W / 2, cy = (tall ? H * 0.32 : H * 0.36);
      // Room for the words under the photo: a long headline shrinks the photo, so the words never run over its caption.
      var hf0 = fit(c, d.headline, W - pad * 2, 2, (tall ? 100 : 80) * u, 36 * u, 900), df0 = d.details ? fit(c, d.details, W - pad * 2, 2, 30 * u, 18 * u, 500) : null;
      var need = hf0.size * (1 + (hf0.lines.length - 1) * 1.04) + (df0 ? 14 * u + df0.size * (1 + (df0.lines.length - 1) * 1.3) : 0) + 146 * u + 40 * u;
      for (var shrink = 0; shrink < 8 && cy + phh / 2 + 110 * u > H - need; shrink++) { pw *= 0.92; phh = pw * 1.05; cy = Math.max(phh / 2 + 50 * u, cy - 10 * u); }
      c.save(); c.translate(cx, cy); c.rotate(-0.06); c.shadowColor = 'rgba(0,0,0,.35)'; c.shadowBlur = 36 * u; c.shadowOffsetY = 18 * u; c.fillStyle = '#FFFFFF'; c.fillRect(-pw / 2 - 22 * u, -phh / 2 - 22 * u, pw + 44 * u, phh + 120 * u); c.shadowColor = 'transparent';
      c.save(); c.beginPath(); c.rect(-pw / 2, -phh / 2, pw, phh); c.clip(); c.fillStyle = '#F3EEE6'; c.fillRect(-pw / 2, -phh / 2, pw, phh); cover(c, d.photo, -pw / 2, -phh / 2, pw, phh, 0.45); c.restore();
      if (d.business) { var bf = fit(c, d.business, pw, 1, 46 * u, 22 * u, 700); c.font = '700 ' + bf.size + 'px ' + SERIF; c.fillStyle = '#333'; c.textAlign = 'center'; c.fillText(d.business, 0, phh / 2 + 70 * u, pw); c.textAlign = 'left'; }
      c.restore();
      if (d.offer) sticker(c, t, d.offer, cx + pw / 2, cy - phh / 2, 100 * u);
      var hf = fit(c, d.headline, W - pad * 2, 2, (tall ? 100 : 80) * u, 36 * u, 900), df = d.details ? fit(c, d.details, W - pad * 2, 2, 30 * u, 18 * u, 500) : null;
      var block = hf.size * (1 + (hf.lines.length - 1) * 1.04) + (df ? 14 * u + df.size * (1 + (df.lines.length - 1) * 1.3) : 0);
      var y = Math.min(cy + phh / 2 + 160 * u, H - 110 * u - 36 * u - block);
      y = drawLines(c, hf, W / 2, y, 1.04, onColour(t.bg), 900, 'center');
      if (df) drawLines(c, df, W / 2, y + 14 * u, 1.3, onColour(t.bg) === '#FFFFFF' ? 'rgba(255,255,255,.85)' : '#374151', 500, 'center');
      pill(c, t, d.contact, W / 2, H - 110 * u, W - 120 * u, 30 * u);
    } },
    { name: 'Side band', draw: function (c, W, H, d, t) {
      var u = W / 1080, band = 150 * u, pad = 56 * u;
      c.fillStyle = t.light; c.fillRect(0, 0, W, H);
      c.fillStyle = t.bg; c.fillRect(0, 0, band, H);
      c.save(); c.translate(band / 2 + 16 * u, H - 60 * u); c.rotate(-Math.PI / 2); var bf = fit(c, (d.business || '').toUpperCase(), H - 120 * u, 1, 70 * u, 30 * u, 900); c.font = '900 ' + bf.size + 'px ' + fam(900); c.fillStyle = t.accent; c.fillText((d.business || '').toUpperCase(), 0, 0, H - 120 * u); c.restore();
      var x = band + pad, w = W - x - pad, ph = H * 0.46;
      c.save(); rr(c, x, pad, w, ph, 18 * u); c.clip(); c.fillStyle = '#EFE7DA'; c.fillRect(x, pad, w, ph); cover(c, d.photo, x, pad, w, ph, 0.45); c.restore();
      if (d.offer) sticker(c, t, d.offer, x + w - 60 * u, pad + ph - 40 * u, 90 * u);
      var y = pad + ph + 60 * u, hf = fit(c, d.headline, w, 3, 86 * u, 34 * u, 900);
      y = drawLines(c, hf, x, y, 1.04, t.bg, 900);
      if (d.details) { var df = fit(c, d.details, w, 3, 30 * u, 20 * u, 500); drawLines(c, df, x, y + 16 * u, 1.35, '#4B5563', 500); }
      var cf = fit(c, d.contact, w, 2, 30 * u, 18 * u, 800); c.fillStyle = t.bg; c.fillRect(x, H - 150 * u, w, 2 * u); drawLines(c, cf, x, H - 120 * u, 1.2, t.bg, 800);
    } },
    { name: 'Ticket', draw: function (c, W, H, d, t) {
      var u = W / 1080, pad = 70 * u, m = 46 * u;
      c.fillStyle = t.bg; c.fillRect(0, 0, W, H);
      var tx = m, ty = m, tw = W - m * 2, th = H - m * 2, cut = H * 0.6;
      c.save(); c.shadowColor = 'rgba(0,0,0,.35)'; c.shadowBlur = 30 * u; c.fillStyle = t.light; rr(c, tx, ty, tw, th, 26 * u); c.fill(); c.restore();
      c.fillStyle = t.bg; [tx, tx + tw].forEach(function (x) { c.beginPath(); c.arc(x, ty + cut, 34 * u, 0, Math.PI * 2); c.fill(); });
      c.strokeStyle = t.bg; c.setLineDash([14 * u, 12 * u]); c.lineWidth = 3 * u; c.beginPath(); c.moveTo(tx + 50 * u, ty + cut); c.lineTo(tx + tw - 50 * u, ty + cut); c.stroke(); c.setLineDash([]);
      var px = tx + 30 * u, py = ty + 30 * u, pw = tw - 60 * u, ph = cut * 0.52;
      c.save(); rr(c, px, py, pw, ph, 18 * u); c.clip(); c.fillStyle = '#EFE7DA'; c.fillRect(px, py, pw, ph); cover(c, d.photo, px, py, pw, ph, 0.45); c.restore();
      if (d.offer) sticker(c, t, d.offer, px + pw - 50 * u, py + 50 * u, 84 * u);
      var y = py + ph + 50 * u, hf = fit(c, d.headline, tw - pad * 2, 2, 78 * u, 34 * u, 900); y = drawLines(c, hf, W / 2, y, 1.04, t.bg, 900, 'center');
      if (d.details) { var df = fit(c, d.details, tw - pad * 2, 2, 28 * u, 18 * u, 500); drawLines(c, df, W / 2, y + 12 * u, 1.3, '#4B5563', 500, 'center'); }
      if (d.business) { var bf = fit(c, (d.business || '').toUpperCase(), tw - pad * 2, 1, 40 * u, 20 * u, 900); drawLines(c, bf, W / 2, ty + cut + 60 * u, 1, darkAccent(t), 900, 'center'); }
      var cf = fit(c, d.contact, tw - pad * 2, 2, 30 * u, 18 * u, 700); drawLines(c, cf, W / 2, ty + th - 150 * u, 1.3, t.bg, 700, 'center');
    } },
    { name: 'Sweet boutique', draw: function (c, W, H, d, t) { boutique(c, W, H, d, t, false); } },
    { name: 'Product showcase', draw: function (c, W, H, d, t) { showcase(c, W, H, d, t, false); } }
  ];

  // ---------- the editor ----------

  // ---------- menu / price-list flyers (a business with a list of products) ----------
  var PHONE_RE = /(\+?234|0)[789][01]\d[\s-]?\d{3}[\s-]?\d{4}/g;
  // Social handles with their platform: "IG @a, TikTok @b, FB Kassy Treats" → ["IG @a", "TikTok @b", "FB Kassy Treats"],
  // so a handle is always shown with the platform it belongs to. Plain "@a" stays as it is.
  var SOC = { ig: 'IG', insta: 'IG', instagram: 'IG', tiktok: 'TikTok', tt: 'TikTok', fb: 'FB', facebook: 'FB', x: 'X', twitter: 'X', youtube: 'YouTube', yt: 'YouTube', snap: 'Snapchat', snapchat: 'Snapchat' };
  function socialList(text) {
    var out = [];
    String(text || '').split(/\s*[,;\n]\s*/).forEach(function (bit) {
      bit = bit.trim(); if (!bit) return;
      var m = bit.match(/^(ig|insta(?:gram)?|tiktok|tt|fb|facebook|x|twitter|youtube|yt|snap(?:chat)?)(?:\s*[:\-]\s*|\s+)(.+)$/i);
      if (m) { var v = m[2].trim().replace(/^https?:\/\/\S*\//, ''); var lab = SOC[m[1].toLowerCase()]; if (lab !== 'FB' && v.charAt(0) !== '@' && !/\s/.test(v)) v = '@' + v; v = lab + ' ' + v; if (out.indexOf(v) === -1) out.push(v); return; }
      bit.split(/\s+/).forEach(function (h) { if (!h) return; h = h.charAt(0) === '@' ? h : '@' + h; if (out.indexOf(h) === -1) out.push(h); });
    });
    return out;
  }
  // "IG @kassy" → { k: 'ig', t: '@kassy' }: the design shows the platform's little logo, then the handle only.
  var SOC_KEY = { IG: 'ig', TikTok: 'tt', FB: 'fb', X: 'x', YouTube: 'yt', Snapchat: 'snap' };
  function socialSplit(h) { var m = String(h).match(/^(IG|TikTok|FB|X|YouTube|Snapchat) (.+)$/); return m ? { k: SOC_KEY[m[1]], t: m[2] } : { k: 'social', t: String(h) }; }
  // One centred line of handles (each with its logo) and the place, for footer bars.
  function socialLine(c, socials, place, cx, y, fs, color, maxW, weight) {
    var items = (socials || []).map(socialSplit); if (place) items.push({ k: 'place', t: place });
    if (!items.length) return;
    var gap = fs * 1.1, ic = fs * 1.4, total;
    for (var tries = 0; tries < 12; tries++) {
      c.font = (weight || 700) + ' ' + fs + 'px ' + FONT;
      total = items.reduce(function (a, it) { return a + ic + fs * 0.3 + c.measureText(it.t).width; }, 0) + gap * (items.length - 1);
      if (total <= maxW) break; fs *= 0.92; gap = fs * 1.1; ic = fs * 1.4;
    }
    var x = cx - Math.min(total, maxW) / 2;
    items.forEach(function (it) {
      icon(c, it.k, x + ic / 2, y - fs * 0.34, ic / 2, 'rgba(0,0,0,0)', color);
      c.font = (weight || 700) + ' ' + fs + 'px ' + FONT;
      x += ic + fs * 0.3; c.fillStyle = color; c.textAlign = 'left'; c.fillText(it.t, x, y); x += c.measureText(it.t).width + gap;
    });
  }
  // Reads the customer's words as a menu: name, list title, items, a note ("We also offer…"), phones, handles, place.
  function parseMenu(o) {
    var lines = tidy(String(o.words || '').replace(/\r/g, '')).split('\n').map(function (l) { return l.replace(/^[\s•\-*◆♦▪·]+/, '').trim(); });
    var m = { brand: o.business || '', listTitle: '', items: [], note: '', phones: [], socials: [], place: '' };
    var mode = 'items';
    lines.forEach(function (l, i) {
      if (!l) return;
      if (!m.brand && i === lines.findIndex(function (x) { return x; }) && l.length <= 40 && !PHONE_RE.test(l)) { PHONE_RE.lastIndex = 0; m.brand = l; return; }
      PHONE_RE.lastIndex = 0;
      if (/^(contact|call|reach)\s*(us)?\s*(for|on)?\s*:?$/i.test(l) && /for/i.test(l)) { m.listTitle = l.replace(/:$/, ''); m.titled = true; mode = 'items'; return; }
      if (/^(our\s+)?((service|product)s?\s+)?(menu|services|products|price ?list|we (sell|offer|make))\s*:?$/i.test(l)) { m.listTitle = l.replace(/:$/, ''); m.titled = true; mode = 'items'; return; }
      if (/^contact\s*(info|information|us|details)?\s*:?$/i.test(l)) { mode = 'contact'; return; }
      var phones = l.match(PHONE_RE) || [];
      phones.forEach(function (p) { var n = p.replace(/[\s-]/g, ''); if (m.phones.indexOf(n) === -1) m.phones.push(n); });
      var handles = l.match(/@[A-Za-z0-9_.]{2,}/g) || [];
      handles.forEach(function (h) { if (m.socials.indexOf(h) === -1) m.socials.push(h); });
      var rest = l.replace(PHONE_RE, '').replace(/@[A-Za-z0-9_.]{2,}/g, '').replace((phones.length || handles.length) ? /^(tel|phone|call|whatsapp|ig|instagram|tiktok|facebook)\s*[:\-]?/i : /^(tel|phone|call|whatsapp|ig|instagram|tiktok|facebook)\s*[:\-]\s*/i, '').replace(/^[\s,;:/|]+|[\s,;:/|]+$/g, '');
      if (!rest) return;
      if (/\b(ibadan|lagos|abuja|nationwide|located|address|street|road|avenue|state)\b/i.test(rest) && rest.length < 70 && (mode === 'contact' || !/^we /i.test(rest))) { m.place = m.place ? m.place + ' · ' + rest : rest; return; }
      // "We wash: shirts, trousers, duvets…" → list title + items.
      var inline = rest.match(/^([^:]{2,30}):\s*(.+)$/);
      if (inline && inline[2].split(/,(?!\d{3}\b)/).length >= 3) {
        if (!m.listTitle) m.listTitle = inline[1].trim();
        m.titled = true;
        inline[2].replace(/\band\b/gi, ',').split(/,(?!\d{3}\b)/).forEach(function (x) { x = x.trim().replace(/[.]$/, ''); if (x) m.items.push(x.charAt(0).toUpperCase() + x.slice(1)); });
        return;
      }
      var nd = rest.match(/^(.{2,32}?)\s*(?::|\s[-–—]\s|[–—])\s*(.{6,})$/);
      if (nd && mode !== 'contact' && !/^(open|opening|hours?|address|location|tel|phone|email|e-mail|website|web|call|whatsapp|contact|note|ps|delivery|deliver|we|our|follow|price|prices)\b/i.test(nd[1]) && !/^we\s/i.test(rest) && nd[1].split(/\s+/).length <= 4) { m.items.push(nd[1].charAt(0).toUpperCase() + nd[1].slice(1) + ' - ' + nd[2].replace(/[.]+$/, '')); return; }
      if (rest.length > 40 || /[.!]\s*$/.test(rest) || /^we\s/i.test(rest)) { m.note = m.note ? m.note + ' ' + rest : rest; return; }
      if (mode === 'contact') return;
      // commas inside prices (₦3,500) don't split an item
      (rest.split(/,(?!\d{3}\b)(?![^(]*\))/).length >= 3 ? rest.split(/,(?!\d{3}\b)/) : [rest]).forEach(function (x) { x = x.trim(); if (x) m.items.push(x.charAt(0).toUpperCase() + x.slice(1)); });
    });
    if (!m.listTitle) m.listTitle = m.items.length ? 'Contact us for' : '';
    var inf = o.info || {};
    (inf.phone || '').split(/[,;\/]+/).forEach(function (p) { p = p.replace(/[^\d+]/g, ''); if (p.length >= 10 && m.phones.indexOf(p) === -1) m.phones.unshift(p); });
    socialList(inf.socials).forEach(function (h) { var bare = h.replace(/^\S+ (?=@)/, ''); m.socials = m.socials.filter(function (x) { return x !== bare; }); if (m.socials.indexOf(h) === -1) m.socials.push(h); });
    if (inf.address) m.place = inf.address;
    if (!m.phones.length && o.contact) m.phones.push(String(o.contact).replace(/[^\d+]/g, ''));
    return m;
  }
  // A menu or price list only when it really is one: 4+ items AND (most have prices, or the customer wrote a list
  // heading like "Our services:", or every item is a short name like "Shirts"). Event details (date, venue, dress code)
  // and property details stay a flyer.
  function isMenu(mp) {
    var items = mp.items || [];
    if (items.length < 4) return false;
    var priced = items.filter(function (x) { return /₦|\bN\s?\d|\d\s*(k|naira)\b|\bfrom\s+\d/i.test(x); }).length;
    if (priced * 2 >= items.length || mp.titled) return true;
    return items.every(function (x) { return x.split(/\s+/).length <= 3 && !/\d|:/.test(x); });
  }
  // "KASSYtreats&more" → big "KASSY", small "treats & more".
  function brandParts(b) {
    b = String(b || '').trim();
    var m = b.match(/^([A-Z0-9][A-Z0-9'’]{2,})\s*([a-z&].*)$/);
    if (m) return { big: m[1], small: m[2].replace(/\s*&\s*/g, ' & ').trim() };
    // "Bola's Kitchen & more" → small line "& more"; any other name stays whole.
    var amp = b.match(/^(.{3,}?)\s+(&\s*more|and\s+more|treats.*|enterprises?|ventures?|limited|ltd\.?|global.*)$/i);
    if (amp) return { big: amp[1], small: amp[2] };
    return { big: b, small: '' };
  }
  function wrapText(c, text, maxW) {
    var words = String(text || '').split(/\s+/), lines = [], cur = '';
    words.forEach(function (w) { var t = cur ? cur + ' ' + w : w; if (c.measureText(t).width <= maxW || !cur) cur = t; else { lines.push(cur); cur = w; } });
    if (cur) lines.push(cur);
    return lines;
  }
  // Fits a list into a box: tries 1–3 columns and shrinking sizes. Returns { cols, size, rows }.
  function listFit(c, items, w, h, maxS, minS, weight, maxCols) {
    for (var size = maxS; size >= minS; size -= Math.max(1, maxS / 30)) {
      c.font = weight + ' ' + size + 'px ' + FONT;
      for (var cols = 1; cols <= (maxCols || 3); cols++) {
        var gap = size * 1.2, colW = (w - gap * (cols - 1)) / cols, rows = Math.ceil(items.length / cols);
        if (rows * size * 1.55 > h) continue;
        if (items.every(function (it) { return c.measureText(it).width + size * 1.4 <= colW; })) return { cols: cols, size: size, rows: rows, colW: colW, gap: gap };
      }
    }
    c.font = weight + ' ' + minS + 'px ' + FONT;
    var cs = Math.min(maxCols || 3, 2), r = Math.ceil(items.length / cs);
    return { cols: cs, size: minS, rows: r, colW: (w - minS * 1.2) / cs, gap: minS * 1.2 };
  }
  function drawList(c, items, x, y, fitd, color, bullet) {
    c.font = fitd.weight + ' ' + fitd.size + 'px ' + FONT;
    items.forEach(function (it, i) {
      var col = Math.floor(i / fitd.rows), row = i % fitd.rows;
      var lh = fitd.lh || 1.55, ix = x + col * (fitd.colW + fitd.gap), iy = y + row * fitd.size * lh;
      var bs = fitd.size * 0.32;
      c.save(); c.translate(ix + bs, iy + fitd.size * 0.62); c.rotate(Math.PI / 4); c.fillStyle = bullet; c.fillRect(-bs / 2, -bs / 2, bs, bs); c.restore();
      c.fillStyle = color; c.textBaseline = 'alphabetic';
      var pm = it.match(/^(.*?)\s*[-–—:]\s*((?:from\s+)?\u20A6\s?[\d,]+(?:\s*\/\s*\w+)?|\d[\d,]*\s*naira)\s*$/i);
      var label = pm ? pm[1] : it, price = pm ? pm[2] : '', maxW = fitd.colW - fitd.size * 1.3;
      var pw = price ? c.measureText(price).width + fitd.size * 0.6 : 0;
      while (c.measureText(label).width > maxW - pw && label.length > 3) label = label.slice(0, -2) + '…';
      c.fillText(label, ix + fitd.size * 1.15, iy + fitd.size * 0.98);
      if (price) { c.fillStyle = bullet; c.textAlign = 'right'; c.fillText(price, ix + fitd.colW - fitd.size * 0.2, iy + fitd.size * 0.98); c.textAlign = 'left'; }
    });
    return y + fitd.rows * fitd.size * (fitd.lh || 1.55);
  }
  function photoGrid(c, tiles, x, y, w, h, cols, gap, frame, t, u) {
    if (!tiles.length) return;
    var rows = Math.ceil(tiles.length / cols), tw = (w - gap * (cols - 1)) / cols, th = (h - gap * (rows - 1)) / rows;
    tiles.forEach(function (tile, i) {
      var r = Math.floor(i / cols), col = i % cols, inRow = Math.min(cols, tiles.length - r * cols);
      var off = inRow < cols ? (cols - inRow) * (tw + gap) / 2 : 0; // centre a short last row
      var tx = x + off + col * (tw + gap), ty = y + r * (th + gap), rad = Math.min(tw, th) * 0.09;
      c.save(); c.shadowColor = 'rgba(0,0,0,.28)'; c.shadowBlur = 18 * u; c.shadowOffsetY = 6 * u; c.fillStyle = frame; rr(c, tx - 5 * u, ty - 5 * u, tw + 10 * u, th + 10 * u, rad + 5 * u); c.fill(); c.restore();
      c.save(); rr(c, tx, ty, tw, th, rad); c.clip(); cover(c, tile.img, tx, ty, tw, th, 0.45); c.restore();
      if (tile.caption) {
        var fs = Math.max(18 * u, Math.min(30 * u, tw * 0.085));
        c.font = '700 ' + fs + 'px ' + FONT;
        var cw = Math.min(tw * 0.86, c.measureText(tile.caption).width + fs * 1.6), chh = fs * 1.75;
        c.fillStyle = 'rgba(255,255,255,.94)'; rr(c, tx + (tw - cw) / 2, ty + th - chh - fs * 0.55, cw, chh, chh / 2); c.fill();
        c.fillStyle = '#2B2118'; c.textAlign = 'center';
        var cap = tile.caption; while (c.measureText(cap).width > cw - fs && cap.length > 3) cap = cap.slice(0, -2) + '…';
        c.fillText(cap, tx + tw / 2, ty + th - fs * 0.55 - chh / 2 + fs * 0.36); c.textAlign = 'left';
      }
    });
  }
  function icon(c, kind, x, y, r, bg, fg) {
    c.fillStyle = bg; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
    c.strokeStyle = fg; c.fillStyle = fg; c.lineWidth = r * 0.16;
    if (kind === 'phone') { rr(c, x - r * 0.32, y - r * 0.52, r * 0.64, r * 1.04, r * 0.14); c.stroke(); c.fillRect(x - r * 0.1, y + r * 0.3, r * 0.2, r * 0.08); }
    else if (kind === 'place') { c.beginPath(); c.arc(x, y - r * 0.15, r * 0.3, Math.PI, 0); c.lineTo(x, y + r * 0.55); c.closePath(); c.fill(); c.fillStyle = bg; c.beginPath(); c.arc(x, y - r * 0.15, r * 0.12, 0, Math.PI * 2); c.fill(); }
    else if (kind === 'mail') { rr(c, x - r * 0.5, y - r * 0.34, r, r * 0.68, r * 0.1); c.stroke(); c.beginPath(); c.moveTo(x - r * 0.46, y - r * 0.28); c.lineTo(x, y + r * 0.06); c.lineTo(x + r * 0.46, y - r * 0.28); c.stroke(); }
    else if (kind === 'web') { c.beginPath(); c.arc(x, y, r * 0.5, 0, Math.PI * 2); c.stroke(); c.beginPath(); c.ellipse(x, y, r * 0.2, r * 0.5, 0, 0, Math.PI * 2); c.stroke(); c.beginPath(); c.moveTo(x - r * 0.5, y); c.lineTo(x + r * 0.5, y); c.stroke(); }
    else if (kind === 'ig') { rr(c, x - r * 0.48, y - r * 0.48, r * 0.96, r * 0.96, r * 0.28); c.stroke(); c.beginPath(); c.arc(x, y, r * 0.22, 0, Math.PI * 2); c.stroke(); c.beginPath(); c.arc(x + r * 0.27, y - r * 0.27, r * 0.07, 0, Math.PI * 2); c.fill(); }
    else if (kind === 'tt') { c.lineWidth = r * 0.17; c.beginPath(); c.moveTo(x + r * 0.05, y + r * 0.22); c.lineTo(x + r * 0.05, y - r * 0.52); c.quadraticCurveTo(x + r * 0.12, y - r * 0.22, x + r * 0.46, y - r * 0.2); c.stroke(); c.beginPath(); c.arc(x - r * 0.17, y + r * 0.24, r * 0.22, 0, Math.PI * 2); c.stroke(); }
    else if (kind === 'fb') { c.font = '900 ' + r * 1.25 + 'px Arial, sans-serif'; c.textAlign = 'center'; c.fillText('f', x + r * 0.04, y + r * 0.45); c.textAlign = 'left'; }
    else if (kind === 'x') { c.lineWidth = r * 0.17; c.beginPath(); c.moveTo(x - r * 0.4, y - r * 0.42); c.lineTo(x + r * 0.4, y + r * 0.42); c.moveTo(x + r * 0.4, y - r * 0.42); c.lineTo(x - r * 0.4, y + r * 0.42); c.stroke(); }
    else if (kind === 'yt') { rr(c, x - r * 0.55, y - r * 0.38, r * 1.1, r * 0.76, r * 0.2); c.fill(); c.fillStyle = bg === 'rgba(0,0,0,0)' ? '#fff' : bg; c.beginPath(); c.moveTo(x - r * 0.14, y - r * 0.2); c.lineTo(x + r * 0.22, y); c.lineTo(x - r * 0.14, y + r * 0.2); c.closePath(); c.fill(); }
    else if (kind === 'snap') { c.beginPath(); c.arc(x, y - r * 0.08, r * 0.34, Math.PI, 0); c.lineTo(x + r * 0.4, y + r * 0.42); c.lineTo(x - r * 0.4, y + r * 0.42); c.closePath(); c.stroke(); }
    else { c.font = '800 ' + r * 1.15 + 'px ' + FONT; c.textAlign = 'center'; c.fillText('@', x, y + r * 0.4); c.textAlign = 'left'; }
  }
  // Contact lines: phones, handles, place. Returns the height used (or needed when draw is false).
  function contactBlock(c, d, x, y, w, size, color, iconBg, iconFg, draw) {
    var rows = [];
    // Phones share a line when it fits, otherwise one per line.
    c.font = '700 ' + size + 'px ' + FONT;
    if (d.phones.length && c.measureText(d.phones.join(', ')).width <= w - size * 2.2) rows.push(['phone', d.phones.join(', ')]);
    else d.phones.forEach(function (p) { rows.push(['phone', p]); });
    d.socials.forEach(function (h) { var sp = socialSplit(h); rows.push([sp.k, sp.t]); });
    if (d.place) rows.push(['place', d.place]);
    var lh = size * 1.75;
    if (draw) rows.forEach(function (r, i) {
      var cy = y + i * lh + lh / 2;
      icon(c, r[0], x + size * 0.75, cy, size * 0.72, iconBg, iconFg);
      c.font = '700 ' + size + 'px ' + FONT;
      // Too long? Shrink the text a little first, then wrap to a second line, so nothing gets cut.
      var fs = size, room = w - size * 2.2, t = r[1];
      c.font = '700 ' + fs + 'px ' + FONT;
      while (c.measureText(t).width > room && fs > size * 0.78) { fs -= 1; c.font = '700 ' + fs + 'px ' + FONT; }
      c.fillStyle = color;
      var parts = c.measureText(t).width > room ? wrapText(c, t, room).slice(0, 2) : [t];
      parts.forEach(function (line, k) { c.fillText(line, x + size * 1.9, cy + size * 0.36 + (k - (parts.length - 1) / 2) * fs * 1.15); });
    });
    return rows.length * lh;
  }
  function brandBlock(c, d, x, y, w, t, color, sub, align, maxBig) {
    var bp = brandParts(d.business), u = w / 500;
    var big = fit(c, bp.big || 'Your business', w, 1, maxBig, maxBig * 0.35, 800);
    c.font = '800 ' + big.size + 'px ' + SERIF; c.fillStyle = color; c.textAlign = align || 'left';
    var bx = align === 'center' ? x + w / 2 : x;
    while (c.measureText(bp.big).width > w && big.size > 20) { big.size -= 2; c.font = '800 ' + big.size + 'px ' + SERIF; }
    c.fillText(bp.big || 'Your business', bx, y + big.size * 0.9);
    var yy = y + big.size * 1.02;
    if (bp.small) {
      var ss = big.size * 0.46;
      c.font = 'italic 400 ' + ss + 'px ' + SERIF; c.fillStyle = sub;
      while (c.measureText(bp.small).width > w && ss > 14) { ss -= 1; c.font = 'italic 400 ' + ss + 'px ' + SERIF; }
      c.fillText(bp.small, bx, yy + ss * 0.95); yy += ss * 1.25;
    }
    c.textAlign = 'left';
    return yy;
  }
  function tilesOf(d, max) { return d.menuPhotos.slice(0, max); }


  // ---------- "Sweet boutique": sparkle background, script name, tagline ribbon, arched photos, icon contacts,
  // delivery / occasions strip. For cakes, fashion, beauty and events. Menu mode shows the list; promo the headline.
  function boutique(c, W, H, d, t, menu) {
    var u = W / 1080, pad = 54 * u, tall = H / W > 1.5, sq = H / W < 1.1;
    var own = t && t.name === 'Their colours';
    var plum = own ? t.bg : '#5B1E4F', gold = own ? t.accent : '#C9A227', blush = own ? (t.light || '#FBF1F4') : '#FCEAF1';
    var SCRIPT = '"Great Vibes", "Playfair Display", Georgia, serif', SERIFF = '"Playfair Display", Georgia, serif', BODY = '"Poppins", Inter, Arial, sans-serif';
    // sparkle background
    var g = c.createRadialGradient(W * 0.75, H * 0.25, 0, W * 0.6, H * 0.4, Math.max(W, H)); g.addColorStop(0, '#FFFFFF'); g.addColorStop(0.45, blush); g.addColorStop(1, own ? blush : '#F3C9DA'); c.fillStyle = g; c.fillRect(0, 0, W, H);
    var seed = 7; function rnd() { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; }
    for (var i = 0; i < 70; i++) { var bx = rnd() * W, by = rnd() * H, br = (8 + rnd() * 46) * u; c.globalAlpha = 0.08 + rnd() * 0.22; c.fillStyle = i % 3 ? '#FFFFFF' : gold; c.beginPath(); c.arc(bx, by, br, 0, Math.PI * 2); c.fill(); }
    c.globalAlpha = 1;
    for (i = 0; i < 26; i++) { var sx = rnd() * W, sy = rnd() * H, ss = (4 + rnd() * 9) * u; c.fillStyle = '#FFFFFF'; c.globalAlpha = 0.5 + rnd() * 0.5; c.beginPath(); c.moveTo(sx, sy - ss); c.lineTo(sx + ss * 0.25, sy); c.lineTo(sx, sy + ss); c.lineTo(sx - ss * 0.25, sy); c.closePath(); c.fill(); }
    c.globalAlpha = 1;
    var stripH = (tall ? 150 : sq ? 104 : 124) * u;
    // right: photos (one big arched, two small rounded)
    var pics = (menu ? (d.menuPhotos || []).map(function (x) { return x.img; }) : (d.photos || [])).filter(Boolean);
    var hasPics = pics.length > 0, colW = hasPics ? W * 0.52 - pad : W - pad * 2, px = W * 0.54, pw = W - px - pad * 0.8;
    var top = pad * 0.9, bottom = H - stripH - 30 * u;
    if (hasPics) {
      var bigH = pics.length > 1 ? (bottom - top) * 0.6 : bottom - top - 10 * u, arch = pw / 2;
      c.save(); c.shadowColor = 'rgba(91,30,79,.28)'; c.shadowBlur = 30 * u; c.shadowOffsetY = 10 * u; c.fillStyle = '#FFFFFF';
      c.beginPath(); c.moveTo(px - 8 * u, top + bigH + 8 * u); c.lineTo(px - 8 * u, top + arch); c.arc(px + pw / 2, top + arch, arch + 8 * u, Math.PI, 0); c.lineTo(px + pw + 8 * u, top + bigH + 8 * u); c.closePath(); c.fill(); c.restore();
      c.save(); c.beginPath(); c.moveTo(px, top + bigH); c.lineTo(px, top + arch); c.arc(px + pw / 2, top + arch, arch, Math.PI, 0); c.lineTo(px + pw, top + bigH); c.closePath(); c.clip();
      var ag = c.createLinearGradient(0, top, 0, top + bigH); ag.addColorStop(0, '#FFFFFF'); ag.addColorStop(1, own ? blush : '#F7D3E2'); c.fillStyle = ag; c.fillRect(px, top, pw, bigH);
      cover(c, pics[0], px, top, pw, bigH, 0.45); c.restore();
      c.strokeStyle = gold; c.lineWidth = 3 * u; c.beginPath(); c.moveTo(px - 18 * u, top + bigH + 18 * u); c.lineTo(px - 18 * u, top + arch); c.arc(px + pw / 2, top + arch, arch + 18 * u, Math.PI, 0); c.lineTo(px + pw + 18 * u, top + bigH * 0.55); c.stroke();
      var small = pics.slice(1, 3);
      if (small.length) {
        var sy0 = top + bigH + 30 * u, sh = bottom - sy0, sw = small.length > 1 ? (pw - 20 * u) / 2 : pw;
        small.forEach(function (im, k) {
          var x0 = px + k * (sw + 20 * u);
          c.save(); c.shadowColor = 'rgba(91,30,79,.25)'; c.shadowBlur = 18 * u; c.shadowOffsetY = 6 * u; c.fillStyle = '#FFFFFF'; rr(c, x0 - 6 * u, sy0 - 6 * u, sw + 12 * u, sh + 12 * u, 26 * u); c.fill(); c.restore();
          c.save(); rr(c, x0, sy0, sw, sh, 22 * u); c.clip(); cover(c, im, x0, sy0, sw, sh, 0.45); c.restore();
        });
      }
    }
    // left: logo, script name, small line with flourishes, ribbon
    var y = top;
    if (d.logo) { logoBadge(c, d.logo, pad + 60 * u, y + 60 * u, 60 * u, true); y += 130 * u; }
    var bp = brandParts(d.business || 'Your business'), nameS = (tall ? 150 : 132) * u;
    c.font = '400 ' + nameS + 'px ' + SCRIPT; while (c.measureText(bp.big).width > colW && nameS > 60 * u) { nameS -= 4 * u; c.font = '400 ' + nameS + 'px ' + SCRIPT; }
    if (c.measureText(bp.big).width > colW) { var nf = fit(c, bp.big, colW, 2, 90 * u, 50 * u, 400); nameS = nf.size; c.font = '400 ' + nameS + 'px ' + SCRIPT; nf.lines.forEach(function (l, k) { c.fillStyle = plum; c.fillText(l, pad, y + nameS * (0.95 + k * 0.95)); }); y += nameS * (0.95 * nf.lines.length) + 6 * u; }
    else { c.fillStyle = plum; c.fillText(bp.big, pad, y + nameS * 0.95); y += nameS * 1.02 + (bp.small ? nameS * 0.22 : 0); }
    if (bp.small) {
      var ss2 = 46 * u; c.font = 'italic 700 ' + ss2 + 'px ' + SERIFF; while (c.measureText(bp.small).width > colW * 0.7 && ss2 > 22 * u) { ss2 -= 2 * u; c.font = 'italic 700 ' + ss2 + 'px ' + SERIFF; }
      var sw2 = c.measureText(bp.small).width; c.font = '400 ' + nameS + 'px ' + SCRIPT; var nw = Math.min(colW, c.measureText(bp.big).width || colW); c.font = 'italic 700 ' + ss2 + 'px ' + SERIFF;
      var cx2 = Math.max(pad + sw2 / 2 + 100 * u, Math.min(pad + colW - sw2 / 2 - 100 * u, pad + nw * 0.6)); if (sw2 + 200 * u > colW) cx2 = pad + colW / 2;
      c.fillStyle = gold; c.textAlign = 'center'; c.fillText(bp.small, cx2, y + ss2 * 0.8); c.textAlign = 'left';
      c.strokeStyle = gold; c.lineWidth = 2 * u; c.beginPath(); c.moveTo(cx2 - sw2 / 2 - 90 * u, y + ss2 * 0.5); c.lineTo(cx2 - sw2 / 2 - 16 * u, y + ss2 * 0.5); c.moveTo(cx2 + sw2 / 2 + 16 * u, y + ss2 * 0.5); c.lineTo(cx2 + sw2 / 2 + 90 * u, y + ss2 * 0.5); c.stroke();
      y += ss2 * 1.3;
    }
    var ribbon = menu ? (d.listTitle && !/^contact us for$/i.test(d.listTitle) ? d.listTitle : 'Freshly made, just for you') : (d.headline || '');
    if (ribbon) {
      var rf = fit(c, ribbon, colW - 70 * u, 2, 40 * u, 22 * u, 700), rh = rf.lines.length * rf.size * 1.25 + 34 * u;
      c.fillStyle = plum; c.beginPath(); c.moveTo(pad, y + 14 * u); c.lineTo(pad + colW - 16 * u, y); c.lineTo(pad + colW, y + rh / 2); c.lineTo(pad + colW - 16 * u, y + rh); c.lineTo(pad + 6 * u, y + rh - 8 * u); c.lineTo(pad + 24 * u, y + rh / 2); c.closePath(); c.fill();
      c.font = 'italic 700 ' + rf.size + 'px ' + SERIFF; c.fillStyle = '#FFFFFF'; c.textAlign = 'center';
      rf.lines.forEach(function (l, k) { c.fillText(l, pad + colW / 2 + 6 * u, y + 17 * u + rf.size * (0.95 + k * 1.25)); }); c.textAlign = 'left';
      y += rh + 24 * u;
    }
    var FB = FONT; FONT = BODY;
    try {
      // contacts (at the bottom of the column), list/details above them
      var cSize = (tall ? 34 : sq ? 24 : 28) * u, contactH = contactBlock(c, d, 0, 0, colW, cSize, '', '', '', false);
      var cTop = bottom - contactH;
      if (menu && d.items && d.items.length) {
        var room = cTop - y - 20 * u, fl = listFit(c, d.items, colW, room, (tall ? 40 : 32) * u, 16 * u, 700, 2); fl.weight = 700; fl.lh = Math.max(1.4, Math.min(tall ? 2.4 : 1.9, room / (fl.rows * fl.size)));
        y = drawList(c, d.items, pad + 4 * u, y, fl, plum, gold) + 10 * u;
      } else if (!menu && d.details) {
        var df = fit(c, d.details, colW, 4, (tall ? 38 : 32) * u, 20 * u, 600); y = drawLines(c, df, pad, y, 1.3, '#4A2340', 600) + 20 * u;
      }
      if (menu && d.note && cTop - y > 70 * u) { var nf2 = fit(c, d.note, colW, 2, 24 * u, 16 * u, 500); c.globalAlpha = 0.85; drawLines(c, nf2, pad, y, 1.3, '#4A2340', 500); c.globalAlpha = 1; }
      if (contactH) {
        c.strokeStyle = gold; c.globalAlpha = 0.6; c.lineWidth = 2 * u; c.beginPath(); c.moveTo(pad, cTop - 12 * u); c.lineTo(pad + colW * 0.9, cTop - 12 * u); c.stroke(); c.globalAlpha = 1;
        contactBlock(c, d, pad, cTop, colW, cSize, plum, plum, '#FFFFFF', true);
      }
      // bottom strip: delivery or place on the left, occasions / order line on the right
      var sy = H - stripH; c.fillStyle = plum; c.fillRect(0, sy, W, stripH); c.fillStyle = gold; c.fillRect(0, sy, W, 5 * u);
      var deliv = /nationwide|deliver|dispatch|ship/i.test((d.place || '') + ' ' + (d.note || '') + ' ' + (d.details || '') + ' ' + (d.offer || ''));
      var leftT = deliv ? 'Delivery available' : (d.offer || 'Order today'), half = W / 2;
      c.font = '400 ' + (tall ? 62 : 52) * u + 'px ' + SCRIPT; c.fillStyle = gold; c.textAlign = 'center';
      var ls = (tall ? 62 : 52) * u; while (c.measureText(leftT).width > half - 60 * u && ls > 26 * u) { ls -= 2 * u; c.font = '400 ' + ls + 'px ' + SCRIPT; }
      c.fillText(leftT, half / 2, sy + stripH / 2 + ls * 0.32);
      c.strokeStyle = 'rgba(255,255,255,.45)'; c.lineWidth = 2 * u; c.beginPath(); c.moveTo(half, sy + 24 * u); c.lineTo(half, sy + stripH - 20 * u); c.stroke();
      var rt1 = d.phones && d.phones.length ? 'Order on WhatsApp' : 'Perfect for every occasion', rt2 = d.phones && d.phones.length ? d.phones[0] : 'Birthdays · Weddings · Events';
      c.font = '700 ' + 28 * u + 'px ' + BODY; c.fillStyle = '#FFFFFF'; c.fillText(rt1, half * 1.5, sy + stripH / 2 - 6 * u, half - 50 * u);
      c.font = '600 ' + 24 * u + 'px ' + BODY; c.fillStyle = gold; c.fillText(rt2, half * 1.5, sy + stripH / 2 + 30 * u, half - 50 * u); c.textAlign = 'left';
    } finally { FONT = FB; }
    if (!menu && d.offer && hasPics) offerBadge(c, t, d.offer, px + pw - 30 * u, top + 60 * u, 90 * u);
  }
  // ---------- "Product showcase": logo + name top left, "OUR Products" top right, category cards with icons down
  // the left (name + a short line each), product photos on shelves on the right, a round badge, and a footer bar
  // with WhatsApp, the main social handle and a thank-you. For perfumes, beauty, shops and any product range.
  // "Perfumes - Luxury scents that last" → { name: 'Perfumes', desc: 'Luxury scents that last' }; prices stay with the name.
  function splitItem(it) {
    it = String(it || '').trim();
    if (/[-–—:]\s*(?:from\s+)?₦\s?[\d,]+(?:\s*\/\s*\w+)?\s*$/i.test(it)) return { name: it, desc: '' };
    var m = it.match(/^(.{2,32}?)\s*(?::|\s[-–—]\s|[–—])\s*(.{6,})$/);
    return m ? { name: m[1].trim(), desc: m[2].trim() } : { name: it, desc: '' };
  }
  function itemKind(s) {
    s = String(s || '').toLowerCase();
    var map = [['spray', /spray|mist/], ['rollon', /roll-?ons?\b|deodor|stick/], ['bottle', /perfume|fragrance|scent|cologne|oud|attar|oil perfume/], ['gift', /gift|hamper|set|package|bundle|box|souvenir/],
      ['cake', /cake|cupcake|pastr|bread|doughnut|pie|cookie|chin/], ['cup', /drink|juice|zobo|smoothie|water|coffee|tea|parfait|yoghurt|wine/], ['shoe', /shoe|sneaker|slipper|heel|sandal|boot/],
      ['bag', /bag|purse|wallet|luggage/], ['shirt', /dress|cloth|shirt|wear|gown|ankara|fabric|kaftan|jean|top|skirt|abaya|hijab/], ['jar', /cream|lotion|skin|soap|serum|butter|scrub|body|oil|cosmetic|makeup/],
      ['plate', /food|rice|meal|chops|grill|soup|stew|small chops|catering|kitchen|snack/], ['phone', /phone|gadget|laptop|charger|accessor/]];
    for (var i = 0; i < map.length; i++) if (map[i][1].test(s)) return map[i][0];
    return 'star';
  }
  function itemIcon(c, k, x, y, r, col) {
    c.save(); c.fillStyle = col; c.strokeStyle = col; c.lineWidth = r * 0.09; c.lineJoin = 'round';
    if (k === 'bottle') { rr(c, x - r * 0.42, y - r * 0.12, r * 0.84, r * 0.78, r * 0.18); c.fill(); c.fillRect(x - r * 0.12, y - r * 0.34, r * 0.24, r * 0.22); rr(c, x - r * 0.24, y - r * 0.6, r * 0.48, r * 0.26, r * 0.06); c.fill(); }
    else if (k === 'spray') { rr(c, x - r * 0.3, y - r * 0.1, r * 0.6, r * 0.78, r * 0.12); c.fill(); c.fillRect(x - r * 0.1, y - r * 0.3, r * 0.2, r * 0.2); rr(c, x - r * 0.2, y - r * 0.5, r * 0.4, r * 0.2, r * 0.05); c.fill(); c.lineWidth = r * 0.06; for (var s = -1; s <= 1; s++) { c.beginPath(); c.moveTo(x + r * 0.32, y - r * 0.42 + s * r * 0.1); c.lineTo(x + r * 0.62, y - r * 0.42 + s * r * 0.2); c.stroke(); } }
    else if (k === 'rollon') { rr(c, x - r * 0.28, y - r * 0.2, r * 0.56, r * 0.86, r * 0.12); c.fill(); c.beginPath(); c.arc(x, y - r * 0.2, r * 0.28, Math.PI, 0); c.fill(); }
    else if (k === 'gift') { c.fillRect(x - r * 0.5, y - r * 0.12, r, r * 0.74); c.fillRect(x - r * 0.58, y - r * 0.34, r * 1.16, r * 0.24); c.lineWidth = r * 0.1; c.beginPath(); c.ellipse(x - r * 0.2, y - r * 0.48, r * 0.2, r * 0.12, -0.4, 0, Math.PI * 2); c.ellipse(x + r * 0.2, y - r * 0.48, r * 0.2, r * 0.12, 0.4, 0, Math.PI * 2); c.stroke(); c.globalCompositeOperation = 'destination-out'; c.fillRect(x - r * 0.06, y - r * 0.34, r * 0.12, r * 0.96); c.restore(); return; }
    else if (k === 'cake') { rr(c, x - r * 0.55, y - r * 0.05, r * 1.1, r * 0.6, r * 0.08); c.fill(); rr(c, x - r * 0.38, y - r * 0.4, r * 0.76, r * 0.32, r * 0.08); c.fill(); c.fillRect(x - r * 0.04, y - r * 0.66, r * 0.08, r * 0.22); }
    else if (k === 'cup') { c.beginPath(); c.moveTo(x - r * 0.4, y - r * 0.45); c.lineTo(x + r * 0.4, y - r * 0.45); c.lineTo(x + r * 0.28, y + r * 0.6); c.lineTo(x - r * 0.28, y + r * 0.6); c.closePath(); c.fill(); c.fillRect(x + r * 0.05, y - r * 0.75, r * 0.08, r * 0.32); }
    else if (k === 'shoe') { c.beginPath(); c.moveTo(x - r * 0.6, y + r * 0.35); c.lineTo(x - r * 0.6, y - r * 0.35); c.lineTo(x - r * 0.2, y - r * 0.35); c.quadraticCurveTo(x - r * 0.05, y, x + r * 0.4, y + r * 0.02); c.quadraticCurveTo(x + r * 0.65, y + r * 0.1, x + r * 0.62, y + r * 0.35); c.closePath(); c.fill(); }
    else if (k === 'bag') { rr(c, x - r * 0.5, y - r * 0.2, r, r * 0.8, r * 0.1); c.fill(); c.beginPath(); c.arc(x, y - r * 0.2, r * 0.26, Math.PI, 0); c.stroke(); }
    else if (k === 'shirt') { c.beginPath(); c.moveTo(x - r * 0.2, y - r * 0.55); c.lineTo(x - r * 0.62, y - r * 0.32); c.lineTo(x - r * 0.46, y); c.lineTo(x - r * 0.32, y - r * 0.08); c.lineTo(x - r * 0.32, y + r * 0.6); c.lineTo(x + r * 0.32, y + r * 0.6); c.lineTo(x + r * 0.32, y - r * 0.08); c.lineTo(x + r * 0.46, y); c.lineTo(x + r * 0.62, y - r * 0.32); c.lineTo(x + r * 0.2, y - r * 0.55); c.quadraticCurveTo(x, y - r * 0.3, x - r * 0.2, y - r * 0.55); c.fill(); }
    else if (k === 'jar') { rr(c, x - r * 0.48, y - r * 0.15, r * 0.96, r * 0.7, r * 0.14); c.fill(); rr(c, x - r * 0.52, y - r * 0.42, r * 1.04, r * 0.22, r * 0.06); c.fill(); }
    else if (k === 'plate') { c.beginPath(); c.arc(x, y + r * 0.15, r * 0.55, Math.PI, 0); c.closePath(); c.fill(); c.fillRect(x - r * 0.68, y + r * 0.2, r * 1.36, r * 0.1); c.fillRect(x - r * 0.05, y - r * 0.55, r * 0.1, r * 0.18); }
    else if (k === 'phone') { rr(c, x - r * 0.3, y - r * 0.55, r * 0.6, r * 1.1, r * 0.1); c.fill(); }
    else { c.beginPath(); for (var i = 0; i < 8; i++) { var a = i * Math.PI / 4 - Math.PI / 2, rad = i % 2 ? r * 0.2 : r * 0.62; c.lineTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad); } c.closePath(); c.fill(); }
    c.restore();
  }
  function waIcon(c, x, y, r, bg, fg) {
    c.save(); c.fillStyle = bg; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
    c.strokeStyle = fg; c.fillStyle = fg; c.lineWidth = r * 0.12;
    c.beginPath(); c.arc(x, y, r * 0.52, Math.PI * 0.75, Math.PI * 2.6); c.lineTo(x - r * 0.55, y + r * 0.58); c.closePath(); c.stroke();
    c.beginPath(); c.arc(x - r * 0.08, y - r * 0.02, r * 0.17, Math.PI * 0.6, Math.PI * 1.4); c.stroke(); c.restore();
  }
  function showcase(c, W, H, d, t, menu) {
    var u = W / 1080, pad = 46 * u, tall = H / W > 1.5, sq = H / W < 1.1;
    var own = t && t.name === 'Their colours';
    var navy = own ? t.bg : '#13234B', gold = own ? t.accent : '#C9A24B', cream = own ? (t.light || '#FBF8F2') : '#FBF8F2';
    var deep = lum(navy) > 0.45 ? '#1F2937' : navy, onNavy = onColour(navy);
    var SCRIPT = '"Great Vibes", "Playfair Display", Georgia, serif', SERIFF = '"Playfair Display", Georgia, serif', BODY = '"Montserrat", "Poppins", Inter, Arial, sans-serif';
    // soft light background with a glow and a few gold curves
    var g = c.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#FFFFFF'); g.addColorStop(0.55, cream); g.addColorStop(1, '#EFE8DC'); c.fillStyle = g; c.fillRect(0, 0, W, H);
    var rg = c.createRadialGradient(W * 0.72, H * 0.45, 0, W * 0.72, H * 0.45, W * 0.6); rg.addColorStop(0, 'rgba(255,255,255,.95)'); rg.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = rg; c.fillRect(0, 0, W, H);
    c.fillStyle = navy; c.beginPath(); c.moveTo(0, 0); c.lineTo(W * 0.2, 0); c.quadraticCurveTo(W * 0.06, H * 0.03, 0, H * 0.09); c.closePath(); c.fill();
    c.strokeStyle = gold; c.lineWidth = 3 * u; c.beginPath(); c.moveTo(W * 0.24, 0); c.quadraticCurveTo(W * 0.08, H * 0.04, 0, H * 0.12); c.stroke();
    c.fillStyle = navy; c.beginPath(); c.moveTo(W, H * 0.62); c.quadraticCurveTo(W * 0.9, H * 0.72, W * 0.93, H); c.lineTo(W, H); c.closePath(); c.globalAlpha = 0.9; c.fill(); c.globalAlpha = 1;
    var FB = FONT; FONT = BODY;
    try {
      var footH = (tall ? 150 : sq ? 104 : 124) * u, hdrH = (tall ? 360 : sq ? 230 : 290) * u, bodyBottom = H - footH - 24 * u;
      var raw = menu ? (d.items || []) : (d.services || []), descs = menu ? (d.descs || []) : [];
      var allItems = raw.map(function (it, i) { var s = splitItem(it); return { name: s.name, desc: descs[i] || s.desc }; }), cap = tall ? 8 : sq ? 5 : 6;
      var compact = allItems.length > cap, items = compact ? allItems.slice(0, 24) : allItems;
      var pics = (menu ? (d.menuPhotos || []).map(function (x) { return x.img; }) : (d.photos || [])).filter(Boolean).slice(0, 9);
      var leftW = pics.length ? W * 0.45 - pad : W - pad * 2, rx = W * 0.48, rw = W - rx - pad * 0.7;
      // --- top left: logo, name, small line, tagline
      var y = (tall ? 70 : 54) * u, cx = pad + leftW / 2;
      if (d.logo) {
        var lh = (tall ? 150 : sq ? 92 : 120) * u, lw = Math.min(leftW * 0.6, lh * d.logo.width / d.logo.height), lhh = lw * d.logo.height / d.logo.width;
        c.drawImage(d.logo, cx - lw / 2, y, lw, lhh); y += lhh + 10 * u;
      }
      var words = String(d.business || 'Your business').trim().split(/\s+/), bp = brandParts(d.business || 'Your business');
      var big = bp.small ? bp.big : words.length > 1 ? words.slice(0, -1).join(' ') : words[0], small = bp.small || (words.length > 1 ? words[words.length - 1] : '');
      var bf = fit(c, big.toUpperCase(), leftW, 1, (tall ? 76 : 62) * u, 30 * u, 700); c.font = '700 ' + bf.size + 'px ' + SERIFF; c.fillStyle = deep; c.textAlign = 'center'; c.fillText(bf.lines[0], cx, y + bf.size * 0.85);
      while (c.measureText(bf.lines[0]).width > leftW && bf.size > 24 * u) { bf.size -= 2 * u; c.font = '700 ' + bf.size + 'px ' + SERIFF; }
      y += bf.size * 1.05;
      if (small) {
        var st = small.toUpperCase().split('').join(String.fromCharCode(8202, 8202)), ss = 24 * u; c.font = '600 ' + ss + 'px ' + BODY;
        while (c.measureText(st).width > leftW * 0.6 && ss > 12 * u) { ss -= 1 * u; c.font = '600 ' + ss + 'px ' + BODY; }
        var sw = c.measureText(st).width; c.fillStyle = deep; c.fillText(st, cx, y + ss);
        c.strokeStyle = gold; c.lineWidth = 2 * u; c.beginPath(); c.moveTo(cx - sw / 2 - 70 * u, y + ss * 0.65); c.lineTo(cx - sw / 2 - 14 * u, y + ss * 0.65); c.moveTo(cx + sw / 2 + 14 * u, y + ss * 0.65); c.lineTo(cx + sw / 2 + 70 * u, y + ss * 0.65); c.stroke();
        y += ss * 1.6;
      }
      var tag = d.note && d.note.length <= 48 ? d.note.replace(/[.…]+$/, '') : (menu ? '' : (d.tagline || ''));
      if (tag) { var ts = (tall ? 44 : 36) * u; c.font = '400 ' + ts + 'px ' + SCRIPT; while (c.measureText(tag).width > leftW && ts > 20 * u) { ts -= 2 * u; c.font = '400 ' + ts + 'px ' + SCRIPT; } c.fillStyle = deep; c.fillText(tag, cx, y + ts * 0.85); y += ts * 1.1; }
      c.textAlign = 'left';
      var bodyTop = Math.max(y + 24 * u, hdrH);
      // --- top right: "OUR" + script word
      var lt = menu ? (d.listTitle && !/^contact us for$/i.test(d.listTitle) ? d.listTitle : 'Our Products') : 'Our Products';
      var om = lt.match(/^(our|the|my)\s+(.+)$/i), w1 = om ? om[1].toUpperCase() : '', w2 = om ? om[2] : lt;
      w2 = w2.charAt(0).toUpperCase() + w2.slice(1);
      var hx = pics.length ? rx + rw / 2 : W / 2;
      if (pics.length || !menu) {
        var o1 = (tall ? 150 : sq ? 96 : 124) * u; c.font = '700 ' + o1 + 'px ' + SERIFF; c.fillStyle = deep; c.textAlign = 'center';
        var hy = 40 * u + o1 * 0.85;
        if (w1) c.fillText(w1, hx, hy);
        var s2 = (tall ? 120 : sq ? 80 : 100) * u; c.font = '400 ' + s2 + 'px ' + SCRIPT; while (c.measureText(w2).width > rw && s2 > 40 * u) { s2 -= 3 * u; c.font = '400 ' + s2 + 'px ' + SCRIPT; }
        c.fillStyle = gold; c.fillText(w2, hx + (w1 ? 20 * u : 0), w1 ? hy + s2 * 0.9 : hy);
        c.strokeStyle = gold; c.lineWidth = 2 * u; var lw2 = c.measureText(w2).width; c.beginPath(); c.moveTo(hx - lw2 * 0.4, hy + s2 * 1.12); c.quadraticCurveTo(hx, hy + s2 * 1.2, hx + lw2 * 0.55, hy + s2 * 1.08); c.stroke();
        c.textAlign = 'left';
        if (!menu && d.headline && pics.length) bodyTop = Math.max(bodyTop, hy + s2);
        bodyTop = Math.max(bodyTop, (w1 ? hy + s2 * 0.9 : hy) + 56 * u);
      }
      // --- right: product photos standing on shelves
      if (pics.length) {
        var rows = pics.length <= 2 ? 1 : pics.length <= 4 ? 2 : 3, per = Math.ceil(pics.length / rows), shelfGap = 26 * u;
        var areaH = bodyBottom - bodyTop, rowH = (areaH - shelfGap * (rows - 1)) / rows;
        c.save(); c.fillStyle = 'rgba(255,255,255,.7)'; c.shadowColor = 'rgba(19,35,75,.12)'; c.shadowBlur = 30 * u; rr(c, rx - 10 * u, bodyTop - 16 * u, rw + 20 * u, areaH + 32 * u, 40 * u); c.fill(); c.restore();
        for (var r = 0; r < rows; r++) {
          var rowPics = pics.slice(r * per, r * per + per); if (!rowPics.length) break;
          var ry = bodyTop + r * (rowH + shelfGap), n = rowPics.length, gap = 16 * u, pw = (rw - gap * (n - 1) - 20 * u) / n, ph = rowH - 26 * u;
          // the shelf: a soft gold-edged ellipse
          c.save(); c.fillStyle = '#FFFFFF'; c.shadowColor = 'rgba(0,0,0,.18)'; c.shadowBlur = 16 * u; c.shadowOffsetY = 6 * u; c.beginPath(); c.ellipse(rx + rw / 2, ry + ph + 8 * u, rw / 2, 18 * u, 0, 0, Math.PI * 2); c.fill(); c.restore();
          c.strokeStyle = gold; c.lineWidth = 2.5 * u; c.beginPath(); c.ellipse(rx + rw / 2, ry + ph + 8 * u, rw / 2, 18 * u, 0, 0, Math.PI); c.stroke();
          rowPics.forEach(function (im, k) {
            var px = rx + 10 * u + k * (pw + gap);
            c.save(); c.shadowColor = 'rgba(0,0,0,.22)'; c.shadowBlur = 14 * u; c.shadowOffsetY = 6 * u; c.fillStyle = '#FFFFFF'; rr(c, px, ry, pw, ph, 18 * u); c.fill(); c.restore();
            c.save(); rr(c, px + 4 * u, ry + 4 * u, pw - 8 * u, ph - 8 * u, 15 * u); c.clip(); cover(c, im, px + 4 * u, ry + 4 * u, pw - 8 * u, ph - 8 * u, 0.45); c.restore();
          });
        }
      }
      // --- left: category cards (or the headline and details when there is no list)
      var deliv = /nationwide|deliver|dispatch|ship/i.test([d.place, d.note, d.details, d.offer].join(' '));
      var place = String(d.place || '').replace(/[·,]?\s*(we\s+)?deliver[^·,]*|[·,]?\s*(available\s+)?nationwide/ig, '').replace(/^available\s+in\s+/i, '').replace(/^[\s·,]+|[\s·,]+$/g, '');
      var featH = (place || deliv) ? (place && deliv ? 150 : 80) * u : 0;
      var listTop = bodyTop, listBottom = bodyBottom - featH - (featH ? 20 * u : 0) - (menu && d.note && d.note.length > 48 ? 70 * u : 0);
      if (items.length && compact) {
        // A long menu: every item in a neat 2-column list on a navy panel (cards would cut it short).
        c.save(); c.shadowColor = 'rgba(0,0,0,.2)'; c.shadowBlur = 14 * u; c.fillStyle = navy; rr(c, pad, listTop, leftW, listBottom - listTop, 26 * u); c.fill(); c.restore();
        c.strokeStyle = gold; c.globalAlpha = 0.55; c.lineWidth = 1.5 * u; rr(c, pad + 8 * u, listTop + 8 * u, leftW - 16 * u, listBottom - listTop - 16 * u, 20 * u); c.stroke(); c.globalAlpha = 1;
        var panelH = listBottom - listTop - 50 * u, cols = items.length * 46 * u <= panelH ? 1 : 2, rowsN = Math.ceil(items.length / cols), colW2 = (leftW - 60 * u) / cols, rowH = panelH / rowsN;
        var fsz = Math.min((cols === 1 ? 32 : 26) * u, rowH * 0.55), names = items.map(function (it) { return it.name; });
        c.font = '600 ' + fsz + 'px ' + BODY; while (fsz > 18 * u && names.filter(function (n) { return c.measureText(n).width > colW2 - 34 * u; }).length > names.length / 3) { fsz -= 1 * u; c.font = '600 ' + fsz + 'px ' + BODY; }
        names.forEach(function (n, k) {
          var cx3 = pad + 30 * u + Math.floor(k / rowsN) * colW2, cy3 = listTop + 25 * u + (k % rowsN) * rowH + rowH / 2;
          c.fillStyle = gold; c.beginPath(); c.moveTo(cx3 + 7 * u, cy3 - 7 * u); c.lineTo(cx3 + 14 * u, cy3); c.lineTo(cx3 + 7 * u, cy3 + 7 * u); c.lineTo(cx3, cy3); c.closePath(); c.fill();
          c.fillStyle = onNavy; c.fillText(n, cx3 + 26 * u, cy3 + fsz * 0.35, colW2 - 34 * u);
        });
      } else if (items.length) {
        var gapC = 16 * u, cardH = Math.min((tall ? 215 : 140) * u, (listBottom - listTop - gapC * (items.length - 1)) / items.length), ir = cardH * 0.46;
        items.forEach(function (it, i) {
          var cy = listTop + i * (cardH + gapC), x0 = pad + ir * 0.9, cw = leftW - ir * 0.9;
          c.save(); c.shadowColor = 'rgba(0,0,0,.22)'; c.shadowBlur = 12 * u; c.shadowOffsetY = 5 * u; c.fillStyle = navy; rr(c, x0, cy, cw, cardH, cardH * 0.22); c.fill(); c.restore();
          c.strokeStyle = gold; c.globalAlpha = 0.55; c.lineWidth = 1.5 * u; rr(c, x0 + 5 * u, cy + 5 * u, cw - 10 * u, cardH - 10 * u, cardH * 0.18); c.stroke(); c.globalAlpha = 1;
          var icx = pad + ir, icy = cy + cardH / 2;
          c.save(); c.shadowColor = 'rgba(0,0,0,.3)'; c.shadowBlur = 10 * u; c.fillStyle = navy; c.beginPath(); c.arc(icx, icy, ir, 0, Math.PI * 2); c.fill(); c.restore();
          var ringG = c.createLinearGradient(icx - ir, icy - ir, icx + ir, icy + ir); ringG.addColorStop(0, '#F3DDA0'); ringG.addColorStop(0.5, gold); ringG.addColorStop(1, '#8C6A22');
          c.strokeStyle = ringG; c.lineWidth = ir * 0.12; c.beginPath(); c.arc(icx, icy, ir * 0.9, 0, Math.PI * 2); c.stroke();
          itemIcon(c, itemKind(it.name + ' ' + it.desc), icx, icy, ir * 0.62, gold);
          var tx = icx + ir + 18 * u, tw = x0 + cw - tx - 16 * u;
          c.font = '700 10px ' + SERIFF; var nmax = Math.min(40 * u, cardH * 0.3), nf = fit(c, it.name.toUpperCase(), tw, 1, nmax, nmax * 0.72, 700); c.font = '700 ' + nf.size + 'px ' + SERIFF; if (c.measureText(nf.lines[0]).width > tw) nf = fit(c, it.name.toUpperCase(), tw, 2, nmax * 0.85, 14 * u, 700);
          var df = it.desc ? fit(c, it.desc, tw, 3, Math.min(25 * u, cardH * 0.19), 13 * u, 500) : null;
          var blockH = nf.size * (1 + (nf.lines.length - 1) * 1.05) + (df ? 8 * u + df.size * (1 + (df.lines.length - 1) * 1.25) : 0);
          while (df && blockH > cardH - 20 * u && df.size > 12 * u) { df = fit(c, it.desc, tw, 3, df.size - 1 * u, 11 * u, 500); blockH = nf.size * (1 + (nf.lines.length - 1) * 1.05) + 8 * u + df.size * (1 + (df.lines.length - 1) * 1.25); }
          var ty = cy + (cardH - blockH) / 2;
          c.font = '700 ' + nf.size + 'px ' + SERIFF; c.fillStyle = onNavy;
          nf.lines.forEach(function (l, k) { c.fillText(l, tx, ty + nf.size * (0.85 + k * 1.05), tw); });
          if (df) { var dy = ty + nf.size * (1 + (nf.lines.length - 1) * 1.05) + 8 * u; c.font = '500 ' + df.size + 'px ' + BODY; c.fillStyle = onNavy; c.globalAlpha = 0.85; df.lines.forEach(function (l, k) { c.fillText(l, tx, dy + df.size * (0.9 + k * 1.25)); }); c.globalAlpha = 1; }
        });
      } else {
        // no list: the headline and details, centred in the space, with a gold rule between
        var hf = fit(c, d.headline || 'Your offer', leftW, 4, (tall ? 110 : 92) * u, 30 * u, 700);
        var ddf = d.details ? fit(c, d.details, leftW, 5, (tall ? 42 : 36) * u, 18 * u, 500) : null;
        var hh = hf.size * (1 + (hf.lines.length - 1) * 1.08), dh = ddf ? 50 * u + ddf.size * (1 + (ddf.lines.length - 1) * 1.35) : 0;
        var y0 = listTop + Math.max(0, (listBottom - listTop - hh - dh) / 2);
        c.font = '700 ' + hf.size + 'px ' + SERIFF; c.fillStyle = deep;
        hf.lines.forEach(function (l, k) { c.fillText(l, pad, y0 + hf.size * (0.9 + k * 1.08), leftW); });
        if (ddf) { var yy = y0 + hh + 22 * u; c.fillStyle = gold; c.fillRect(pad, yy, 90 * u, 5 * u); drawLines(c, ddf, pad, yy + 14 * u, 1.35, '#374151', 500); }
      }
      // --- place and delivery lines
      var fy = bodyBottom - featH + 6 * u;
      function feat(kind, a, b) {
        var r0 = 30 * u, ix = pad + r0;
        c.save(); c.fillStyle = deep; c.strokeStyle = deep; c.lineWidth = 4 * u;
        if (kind === 'place') { c.beginPath(); c.arc(ix, fy + r0 * 0.75, r0 * 0.55, Math.PI, 0); c.lineTo(ix, fy + r0 * 1.9); c.closePath(); c.stroke(); c.beginPath(); c.arc(ix, fy + r0 * 0.75, r0 * 0.2, 0, Math.PI * 2); c.fill(); }
        else { c.strokeRect(ix - r0 * 0.9, fy + r0 * 0.5, r0 * 1.1, r0 * 0.9); c.beginPath(); c.moveTo(ix + r0 * 0.2, fy + r0 * 0.8); c.lineTo(ix + r0 * 0.7, fy + r0 * 0.8); c.lineTo(ix + r0 * 0.95, fy + r0 * 1.1); c.lineTo(ix + r0 * 0.95, fy + r0 * 1.4); c.lineTo(ix + r0 * 0.2, fy + r0 * 1.4); c.stroke(); c.beginPath(); c.arc(ix - r0 * 0.5, fy + r0 * 1.55, r0 * 0.18, 0, Math.PI * 2); c.arc(ix + r0 * 0.6, fy + r0 * 1.55, r0 * 0.18, 0, Math.PI * 2); c.fill(); }
        c.restore();
        var fw = leftW - r0 * 2.6; c.fillStyle = deep;
        var af = fit(c, a, fw, 1, 24 * u, 14 * u, 600); c.font = '600 ' + af.size + 'px ' + BODY; c.fillText(af.lines[0], pad + r0 * 2.4, fy + af.size + 4 * u);
        var bf2 = fit(c, b.toUpperCase(), fw, 1, 28 * u, 14 * u, 800); c.font = '800 ' + bf2.size + 'px ' + BODY; c.fillText(bf2.lines[0], pad + r0 * 2.4, fy + af.size + bf2.size + 12 * u);
        fy += 72 * u;
      }
      if (menu && d.note && !(d.note.length <= 48) && items.length) {
        var ntop = listTop + items.length * (cardH + gapC), nroom = bodyBottom - featH - ntop - 10 * u;
        if (nroom > 40 * u) { var nf3 = fit(c, d.note, leftW, 2, 24 * u, 15 * u, 500); c.font = 'italic 500 ' + nf3.size + 'px ' + SERIFF; c.fillStyle = deep; nf3.lines.forEach(function (l, k) { c.fillText(l, pad, ntop + 6 * u + nf3.size * (0.9 + k * 1.25), leftW); }); }
      }
      if (place) feat('place', 'AVAILABLE IN', place);
      if (deliv) feat('truck', 'WE DELIVER', /nationwide/i.test([d.place, d.note, d.details].join(' ')) ? 'Nationwide' : 'To your door');
      // --- round badge over the photos
      var badge = d.offer || 'Perfect for every occasion', br = (tall ? 120 : sq ? 84 : 104) * u, bx = W - pad * 0.7 - br, by = bodyBottom - br * 0.75;
      if (pics.length || d.offer) {
        c.save(); c.shadowColor = 'rgba(0,0,0,.3)'; c.shadowBlur = 20 * u; c.fillStyle = navy; c.beginPath(); c.arc(bx, by, br, 0, Math.PI * 2); c.fill(); c.restore();
        c.strokeStyle = gold; c.lineWidth = 4 * u; c.beginPath(); c.arc(bx, by, br * 0.9, 0, Math.PI * 2); c.stroke();
        var bfit = fit(c, badge.toUpperCase(), br * 1.4, 4, br * (badge.length <= 12 ? 0.36 : 0.24), br * 0.12, 700); c.font = '700 ' + bfit.size + 'px ' + SERIFF; c.fillStyle = onNavy; c.textAlign = 'center';
        var bh = bfit.size * 1.15 * bfit.lines.length; bfit.lines.forEach(function (l, k) { c.fillText(l, bx, by - bh / 2 + bfit.size * (0.9 + k * 1.15) - br * 0.06); });
        c.strokeStyle = gold; c.lineWidth = 2.5 * u; c.beginPath(); var hy2 = by + bh / 2 + br * 0.1, hs = br * 0.1; c.moveTo(bx, hy2 + hs); c.bezierCurveTo(bx - hs * 2, hy2 - hs * 0.4, bx - hs * 0.6, hy2 - hs * 1.6, bx, hy2 - hs * 0.4); c.bezierCurveTo(bx + hs * 0.6, hy2 - hs * 1.6, bx + hs * 2, hy2 - hs * 0.4, bx, hy2 + hs); c.stroke();
        c.textAlign = 'left';
      }
      // --- footer: WhatsApp | main social | thank you
      var fyb = H - footH; c.fillStyle = navy; c.fillRect(0, fyb, W, footH); c.fillStyle = gold; c.fillRect(0, fyb, W, 4 * u);
      var cells = [];
      if (d.phones && d.phones.length) cells.push({ k: 'wa', a: 'WHATSAPP', b: d.phones.slice(0, 2).join(' · ') });
      var soc = (d.socials || [])[0];
      if (soc) { var sp = socialSplit(soc), nm = { ig: 'INSTAGRAM', tt: 'TIKTOK', fb: 'FACEBOOK', x: 'X', yt: 'YOUTUBE', snap: 'SNAPCHAT' }[sp.k] || 'FOLLOW US'; cells.push({ k: sp.k, a: nm, b: sp.t }); }
      var soc2 = (d.socials || [])[1];
      if (soc2) { var sp2 = socialSplit(soc2), nm2 = { ig: 'INSTAGRAM', tt: 'TIKTOK', fb: 'FACEBOOK', x: 'X', yt: 'YOUTUBE', snap: 'SNAPCHAT' }[sp2.k] || 'FOLLOW US'; cells.push({ k: sp2.k, a: nm2, b: sp2.t }); }
      else cells.push({ k: 'thanks' });
      var cw2 = W / cells.length, mid = fyb + footH / 2 + 2 * u;
      cells.forEach(function (cl, i) {
        var x0 = i * cw2;
        if (i) { c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = 2 * u; c.beginPath(); c.moveTo(x0, fyb + 22 * u); c.lineTo(x0, fyb + footH - 18 * u); c.stroke(); }
        if (cl.k === 'thanks') {
          var tt = 'Thank you for choosing us', ts2 = (tall ? 50 : 40) * u; c.font = '400 ' + ts2 + 'px ' + SCRIPT; c.fillStyle = gold; c.textAlign = 'center';
          var lines2 = c.measureText(tt).width > cw2 - 40 * u ? ['Thank you for', 'choosing us'] : [tt];
          lines2.forEach(function (l, k) { c.fillText(l, x0 + cw2 / 2, mid + ts2 * 0.3 + (k - (lines2.length - 1) / 2) * ts2 * 0.95); }); c.textAlign = 'left'; return;
        }
        var ir2 = (tall ? 34 : 28) * u, ix2 = x0 + 34 * u + ir2;
        if (cl.k === 'wa') waIcon(c, ix2, mid, ir2, 'rgba(0,0,0,0)', onNavy); else { c.save(); c.lineWidth = 3 * u; icon(c, cl.k, ix2, mid, ir2, 'rgba(0,0,0,0)', onNavy); c.restore(); }
        var tx2 = ix2 + ir2 + 16 * u, tw2 = x0 + cw2 - tx2 - 14 * u;
        var a = fit(c, cl.a, tw2, 1, 20 * u, 12 * u, 600), b = fit(c, cl.b, tw2, 1, (tall ? 38 : 32) * u, 14 * u, 700);
        c.fillStyle = onNavy; c.font = '600 ' + a.size + 'px ' + BODY; c.globalAlpha = 0.85; c.fillText(a.lines[0], tx2, mid - 4 * u); c.globalAlpha = 1;
        c.font = '700 ' + b.size + 'px ' + BODY; c.fillText(b.lines[0], tx2, mid + b.size + 2 * u, tw2);
      });
    } finally { FONT = FB; c.textAlign = 'left'; }
  }
  var MENU_LAYOUTS = [
    { name: 'Classic menu', draw: function (c, W, H, d, t) {
      var u = W / 1080, pad = 56 * u, tall = H / W > 1.5;
      c.fillStyle = t.light; c.fillRect(0, 0, W, H);
      c.fillStyle = t.bg; c.globalAlpha = 0.06; for (var gx = 18 * u; gx < W; gx += 34 * u) for (var gy = 18 * u; gy < H; gy += 34 * u) { c.beginPath(); c.arc(gx, gy, 1.6 * u, 0, Math.PI * 2); c.fill(); } c.globalAlpha = 1;
      var tiles = tilesOf(d, 6), hasPics = tiles.length > 0;
      var colW = (hasPics ? W * 0.47 : W - pad * 2) - pad, px = W * 0.49, pTop = H * (tall ? 0.17 : 0.2);
      if (hasPics) {
        c.fillStyle = t.bg; c.beginPath(); var R = 90 * u; c.moveTo(px + R, pTop); c.lineTo(W, pTop); c.lineTo(W, H); c.lineTo(px, H); c.lineTo(px, pTop + R); c.arcTo(px, pTop, px + R, pTop, R); c.fill();
        c.strokeStyle = t.accent; c.lineWidth = 3 * u; c.beginPath(); c.moveTo(px - 14 * u, H); c.lineTo(px - 14 * u, pTop + R + 14 * u); c.arcTo(px - 14 * u, pTop - 14 * u, px + R, pTop - 14 * u, R + 14 * u); c.lineTo(W, pTop - 14 * u); c.stroke();
        var cols = tiles.length >= 3 ? 2 : 1, gx0 = px + 40 * u, gw = W - gx0 - 36 * u;
        photoGrid(c, tiles, gx0, pTop + 44 * u, gw, H - pTop - 84 * u, cols, 34 * u, t.accent, t, u);
      }
      // top right: logo and/or badge
      if (d.logo) logoBadge(c, d.logo, W - 150 * u, pTop / 2, Math.min(105 * u, pTop * 0.42));
      if (d.offer) offerBadge(c, t, d.offer, d.logo ? W - 400 * u : W - 160 * u, pTop / 2, Math.min(98 * u, pTop * 0.42));
      // left column
      var y = brandBlock(c, d, pad, pad * 0.9, colW + (hasPics && !d.logo && !d.offer ? 40 * u : 0), t, t.bg, t.accent, 'left', 150 * u);
      c.strokeStyle = t.bg; c.lineWidth = 2 * u; c.beginPath(); c.moveTo(pad, y + 18 * u); c.lineTo(pad + colW * 0.82, y + 18 * u); c.stroke();
      c.fillStyle = t.accent; c.beginPath(); c.arc(pad + colW * 0.82 + 12 * u, y + 18 * u, 6 * u, 0, Math.PI * 2); c.fill();
      y += 46 * u;
      var cSize = (tall ? 38 : 30) * u, contactH = contactBlock(c, d, 0, 0, colW, cSize, '', '', '', false) + (contactBlock(c, d, 0, 0, 0, cSize, '', '', '', false) ? 70 * u : 0);
      var noteFont = (tall ? 34 : 27) * u; c.font = '600 ' + noteFont + 'px ' + FONT;
      var noteLines = d.note ? wrapText(c, d.note, colW - 56 * u) : [], noteH = noteLines.length ? noteLines.length * noteFont * 1.4 + 52 * u : 0;
      var titleH = d.listTitle ? 70 * u : 0;
      var listH = H - pad - y - titleH - noteH - contactH - 50 * u;
      if (d.listTitle) {
        c.fillStyle = t.bg; rr(c, pad, y, colW * 0.88, 60 * u, 8 * u); c.fill();
        c.fillStyle = t.accent; c.fillRect(pad, y + 64 * u, colW * 0.88, 4 * u);
        var lf = fit(c, d.listTitle, colW * 0.8, 1, 32 * u, 18 * u, 700); drawLines(c, lf, pad + 22 * u, y + (60 * u - lf.size) / 2 - lf.size * 0.12, 1, onColour(t.bg), 700);
        y += titleH + 16 * u;
      }
      if (d.items.length) { var fl = listFit(c, d.items, colW, listH, (tall ? 54 : 42) * u, 18 * u, 800, 2); fl.weight = 800; fl.lh = Math.max(1.55, Math.min(2.2, listH / (fl.rows * fl.size))); y = drawList(c, d.items, pad + 6 * u, y, fl, t.bg, t.accent) + 18 * u; }
      if (noteLines.length) {
        c.fillStyle = t.bg; rr(c, pad, y, colW, noteH - 18 * u, 18 * u); c.fill();
        c.strokeStyle = t.accent; c.globalAlpha = 0.6; c.lineWidth = 2 * u; rr(c, pad + 10 * u, y + 10 * u, colW - 20 * u, noteH - 38 * u, 12 * u); c.stroke(); c.globalAlpha = 1;
        c.font = '600 ' + noteFont + 'px ' + FONT; c.fillStyle = onColour(t.bg);
        noteLines.forEach(function (l, i) { c.fillText(l, pad + 28 * u, y + 26 * u + noteFont + i * noteFont * 1.4); });
        y += noteH;
      }
      if (contactH) {
        var g = c.createLinearGradient(pad, 0, pad + colW * 0.6, 0); g.addColorStop(0, t.accent); g.addColorStop(1, lum(t.accent) > 0.5 ? '#F3DDA8' : t.accent);
        c.fillStyle = g; rr(c, pad, y, colW * 0.62, 52 * u, 26 * u); c.fill();
        c.font = '800 ' + 26 * u + 'px ' + FONT; c.fillStyle = onColour(t.accent); c.textAlign = 'center'; c.fillText('Contact info', pad + colW * 0.31, y + 35 * u); c.textAlign = 'left';
        contactBlock(c, d, pad, y + 62 * u, colW + (hasPics ? 0 : 0), cSize, t.bg, t.bg, t.light, true);
      }
    } },
    { name: 'Dark menu', draw: function (c, W, H, d, t) {
      var u = W / 1080, pad = 60 * u, tall = H / W > 1.5;
      c.fillStyle = t.bg; c.fillRect(0, 0, W, H);
      var g = c.createRadialGradient(W * 0.5, 0, 0, W * 0.5, 0, W); g.addColorStop(0, 'rgba(255,255,255,.10)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, W, H);
      if (d.logo) logoBadge(c, d.logo, W / 2, pad + 60 * u, 60 * u);
      var y = brandBlock(c, d, pad, pad + (d.logo ? 140 * u : 10 * u), W - pad * 2, t, onColour(t.bg), t.accent, 'center', 140 * u);
      if (d.offer) { c.font = '800 ' + 24 * u + 'px ' + FONT; var ow = c.measureText(d.offer).width + 60 * u; c.fillStyle = t.accent; rr(c, (W - ow) / 2, y + 12 * u, ow, 46 * u, 23 * u); c.fill(); c.fillStyle = onColour(t.accent); c.textAlign = 'center'; c.fillText(d.offer, W / 2, y + 43 * u); c.textAlign = 'left'; y += 64 * u; }
      y += 26 * u;
      var tiles = tilesOf(d, tall ? 6 : 4);
      if (tiles.length) {
        var cols = tall ? Math.min(3, tiles.length) : tiles.length === 4 ? 2 : Math.min(3, tiles.length), rows = Math.ceil(tiles.length / cols);
        var gh = tall ? H * 0.40 : rows > 1 ? H * 0.34 : H * 0.25;
        // leave the price list room for readable rows (and the note/footer below it), shrinking the photos if needed
        var barH0 = (d.phones.length || d.socials.length || d.place ? 64 * u + (d.socials.length || d.place ? 54 * u : 0) : 0);
        c.font = '500 ' + 26 * u + 'px ' + FONT;
        var noteH0 = d.note ? wrapText(c, d.note, W - pad * 2 - 40 * u).length * 26 * u * 1.4 + 30 * u : 0;
        var listNeed = d.items.length ? Math.ceil(d.items.length / (tall ? 2 : 3)) * 24 * u * 1.55 + 60 * u : 0;
        gh = Math.max(H * 0.18, Math.min(gh, H - y - 40 * u - barH0 - noteH0 - listNeed - 50 * u - 20 * u));
        photoGrid(c, tiles, pad, y, W - pad * 2, gh, cols, 22 * u, t.accent, t, u);
        y += gh + 40 * u;
      }
      var barH = (d.phones.length || d.socials.length || d.place ? 64 * u + (d.socials.length || d.place ? 54 * u : 0) : 0);
      c.font = '500 ' + 26 * u + 'px ' + FONT;
      var noteLines = d.note ? wrapText(c, d.note, W - pad * 2 - 40 * u) : [], noteH = noteLines.length ? noteLines.length * 26 * u * 1.4 + 30 * u : 0;
      var titleH = d.listTitle ? 50 * u : 0, fl = null;
      if (d.items.length) { var avl = H - y - titleH - barH - noteH - 50 * u; fl = listFit(c, d.items, W - pad * 2, avl, (tall ? 52 : 40) * u, 18 * u, 700, tall ? 2 : 3); fl.weight = 700; fl.lh = Math.max(1.3, Math.min(2.1, avl / (fl.rows * fl.size))); }
      // No photos: the list sits in the middle of the space, not at the top with a big gap above the footer.
      if (!tiles.length && fl) { var spare = H - barH - 30 * u - y - (titleH + fl.rows * fl.size * fl.lh + 10 * u + noteH); if (spare > 0) y += spare / 2; }
      if (d.listTitle) { c.font = '800 ' + 26 * u + 'px ' + FONT; c.fillStyle = t.accent; c.textAlign = 'center'; c.fillText(d.listTitle.toUpperCase().split('').join(String.fromCharCode(8202)), W / 2, y + 26 * u); c.textAlign = 'left'; y += 50 * u; }
      if (fl) y = drawList(c, d.items, pad + 10 * u, y, fl, onColour(t.bg), t.accent) + 10 * u;
      if (noteLines.length) { c.font = 'italic 500 ' + 26 * u + 'px ' + FONT; c.fillStyle = onColour(t.bg); c.globalAlpha = 0.85; c.textAlign = 'center'; noteLines.forEach(function (l, i) { c.fillText(l, W / 2, y + 26 * u + i * 26 * u * 1.4); }); c.globalAlpha = 1; c.textAlign = 'left'; }
      if (barH) {
        c.fillStyle = t.accent; c.fillRect(0, H - barH, W, barH);
        c.fillStyle = onColour(t.accent); c.textAlign = 'center';
        c.font = '800 ' + 32 * u + 'px ' + FONT; c.fillText(d.phones.length ? 'Call / WhatsApp: ' + d.phones.join(' · ') : '', W / 2, H - barH + 44 * u);
        socialLine(c, d.socials, d.place, W / 2, H - barH + 96 * u, 30 * u, onColour(t.accent), W - pad * 2);
        c.textAlign = 'left';
      }
    } },
    { name: 'Photo grid', draw: function (c, W, H, d, t) {
      var u = W / 1080, pad = 54 * u, tall = H / W > 1.5;
      c.fillStyle = t.light; c.fillRect(0, 0, W, H);
      var headH = (tall ? 250 : 210) * u;
      c.fillStyle = t.bg; c.fillRect(0, 0, W, headH);
      c.fillStyle = t.accent; c.fillRect(0, headH, W, 8 * u);
      brandBlock(c, d, pad, (headH - 150 * u) / 2, W - pad * 2 - (d.logo ? 170 * u : 0), t, onColour(t.bg), t.accent, 'left', 110 * u);
      if (d.logo) logoBadge(c, d.logo, W - pad - 70 * u, headH / 2, 70 * u);
      var y = headH + 40 * u, tiles = tilesOf(d, 6);
      if (tiles.length) {
        var cols = tiles.length >= 5 ? 3 : tiles.length >= 2 ? 2 : 1, rows = Math.ceil(tiles.length / cols);
        var gh = Math.min(H * (tall ? 0.46 : 0.4), rows * (W - pad * 2) / cols * (tall ? 1.15 : 0.8));
        photoGrid(c, tiles, pad, y, W - pad * 2, gh, cols, 22 * u, '#FFFFFF', t, u);
        y += gh + 36 * u;
      }
      var barH = d.phones.length || d.socials.length || d.place ? 110 * u : 0;
      if (d.offer) offerBadge(c, t, d.offer, W - pad - 70 * u, headH + 10 * u, 70 * u);
      if (d.listTitle) { c.font = '800 ' + 30 * u + 'px ' + SERIF; c.fillStyle = t.bg; c.textAlign = 'center'; c.fillText(d.listTitle, W / 2, y + 28 * u); c.textAlign = 'left'; y += 48 * u; }
      // items as chips
      var avail = H - y - barH - 30 * u - (d.note ? 80 * u : 0), fs = (tall ? 42 : 30) * u, chips;
      for (; fs >= 16 * u; fs -= 1 * u) {
        c.font = '700 ' + fs + 'px ' + FONT; chips = []; var line = [], lw = 0, maxW = W - pad * 2;
        d.items.forEach(function (it) { var w = c.measureText(it).width + fs * 1.6; if (lw + w > maxW && line.length) { chips.push(line); line = []; lw = 0; } line.push([it, w]); lw += w + fs * 0.5; });
        if (line.length) chips.push(line);
        if (chips.length * fs * 2.3 <= avail) break;
      }
      var used = (chips || []).length * fs * 2.3 + (d.note ? 80 * u : 0);
      y += Math.max(0, (H - barH - 30 * u - y - used) / 2);
      (chips || []).forEach(function (row) {
        var total = row.reduce(function (a, r) { return a + r[1]; }, 0) + fs * 0.5 * (row.length - 1), x = (W - total) / 2;
        row.forEach(function (r) { c.fillStyle = t.bg; rr(c, x, y, r[1], fs * 1.8, fs * 0.9); c.fill(); c.fillStyle = onColour(t.bg); c.fillText(r[0], x + fs * 0.8, y + fs * 1.22); x += r[1] + fs * 0.5; });
        y += fs * 2.3;
      });
      if (d.note) { var nf = (tall ? 30 : 24) * u; c.font = 'italic 500 ' + nf + 'px ' + FONT; c.fillStyle = t.bg; c.textAlign = 'center'; wrapText(c, d.note, W - pad * 2).slice(0, 3).forEach(function (l, i) { c.fillText(l, W / 2, y + nf + i * nf * 1.35); }); c.textAlign = 'left'; }
      if (barH) {
        c.fillStyle = t.bg; c.fillRect(0, H - barH, W, barH); c.fillStyle = t.accent; c.fillRect(0, H - barH, W, 6 * u);
        c.textAlign = 'center'; c.fillStyle = onColour(t.bg);
        c.font = '800 ' + 32 * u + 'px ' + FONT; c.fillText(d.phones.join('  ·  '), W / 2, H - barH + 50 * u, W - pad * 2);
        socialLine(c, d.socials, d.place, W / 2, H - barH + 94 * u, 28 * u, t.accent, W - pad * 2);
        c.textAlign = 'left';
      }
    } },
    { name: 'Sweet boutique', draw: function (c, W, H, d, t) { boutique(c, W, H, d, t, true); } },
    { name: 'Product showcase', draw: function (c, W, H, d, t) { showcase(c, W, H, d, t, true); } }
  ];



  // ---------- Look library: fonts, textures and finishing touches, picked to suit the business ----------
  var LOOK_FONTS = [
    ['Playfair Display', 700, 'playfair-display-latin-700-normal'], ['Playfair Display', 900, 'playfair-display-latin-900-normal'],
    ['Poppins', 500, 'poppins-latin-500-normal'], ['Poppins', 700, 'poppins-latin-700-normal'], ['Poppins', 800, 'poppins-latin-800-normal'],
    ['Montserrat', 500, 'montserrat-latin-500-normal'], ['Montserrat', 800, 'montserrat-latin-800-normal'], ['Montserrat', 900, 'montserrat-latin-900-normal'],
    ['Bebas Neue', 400, 'bebas-neue-latin-400-normal'], ['Great Vibes', 400, 'great-vibes-latin-400-normal'], ['DM Serif Display', 400, 'dm-serif-display-latin-400-normal'],
    ['Oswald', 500, 'oswald-latin-500-normal'], ['Oswald', 700, 'oswald-latin-700-normal'], ['Lora', 500, 'lora-latin-500-normal'], ['Lora', 700, 'lora-latin-700-normal'], ['Fredoka', 600, 'fredoka-latin-600-normal'], ['Fredoka', 700, 'fredoka-latin-700-normal'],
    ['Cinzel', 600, 'cinzel-latin-600-normal'], ['Cormorant Garamond', 500, 'cormorant-garamond-latin-500-normal'], ['Cormorant Garamond', 600, 'cormorant-garamond-latin-600-normal'],
  ];
  var looksFontsReady = null;
  function loadLookFonts() {
    if (looksFontsReady) return looksFontsReady;
    if (!window.FontFace || !document.fonts) return (looksFontsReady = Promise.resolve());
    looksFontsReady = Promise.all(LOOK_FONTS.map(function (f) {
      var ff = new FontFace(f[0], 'url(/assets/fonts/looks/' + f[2] + '.woff2) format("woff2")', { weight: String(f[1]) });
      return ff.load().then(function (x) { document.fonts.add(x); }).catch(function () {});
    }));
    return looksFontsReady;
  }
  var SANS = function (n) { return '"' + n + '", Inter, Arial, sans-serif'; }, SER = function (n) { return '"' + n + '", Georgia, serif'; };
  // tags: words in the order that suggest this look. theme: its own colours (used when the customer gave none).
  var LOOKS = [
    { name: 'Classic', layout: 0, font: FONT, serif: SERIF, tex: '', deco: '', tags: [] },
    { name: 'Luxury gold', layout: 3, head: SER('Playfair Display'), font: SANS('Montserrat'), serif: SER('Playfair Display'), tex: 'grain', deco: 'goldframe', theme: { bg: '#111111', accent: '#D4AF37', light: '#F8F4EA' }, tags: ['cake', 'perfume', 'jewel', 'hair', 'wig', 'beauty', 'luxury', 'fashion', 'boutique', 'event', 'real estate', 'property', 'spa', 'lash', 'nail'] },
    { name: 'Elegant script', layout: 5, head: SER('Great Vibes'), font: SANS('Poppins'), serif: SER('Great Vibes'), tex: 'paper', deco: 'flourish', theme: { bg: '#5B1A2A', accent: '#E9C46A', light: '#FBF5EC' }, tags: ['wedding', 'bridal', 'cake', 'makeup', 'beauty', 'bakery', 'event', 'decor', 'flower', 'bouquet'] },
    { name: 'Bold street', layout: 6, head: SANS('Bebas Neue'), font: SANS('Oswald'), serif: SANS('Bebas Neue'), tex: 'grain', deco: 'slashes', theme: { bg: '#141414', accent: '#FF5A1F', light: '#F2F2F2' }, tags: ['barber', 'shoe', 'sneaker', 'clothing', 'wear', 'gym', 'music', 'phone', 'gadget', 'shawarma', 'burger', 'grill', 'thrift', 'okrika'] },
    { name: 'Clean corporate', layout: 1, head: SANS('Montserrat'), font: SANS('Montserrat'), serif: SER('Lora'), tex: '', deco: 'lines', theme: { bg: '#0B3C5D', accent: '#3FC1C9', light: '#F3F7FA' }, tags: ['consult', 'finance', 'account', 'school', 'limited', 'ltd', 'law', 'legal', 'logistics', 'property', 'agency', 'tech', 'software', 'training', 'clinic', 'pharmacy', 'hospital'] },
    { name: 'Warm bakery', layout: 4, head: SER('DM Serif Display'), font: SANS('Poppins'), serif: SER('DM Serif Display'), tex: 'paper', deco: 'dots', theme: { bg: '#6B3E26', accent: '#F4A261', light: '#FFF6EC' }, tags: ['cake', 'bread', 'snack', 'chops', 'pastry', 'kitchen', 'food', 'meat pie', 'doughnut', 'chin chin', 'treat', 'bakery', 'pizza', 'cookies'] },
    { name: 'Afro print', layout: 10, head: SER('DM Serif Display'), font: SANS('Poppins'), serif: SER('DM Serif Display'), tex: 'paper', deco: 'ankara', theme: { bg: '#1B4332', accent: '#F4A300', light: '#FFF8E7' }, tags: ['ankara', 'tailor', 'fashion', 'adire', 'aso', 'native', 'african', 'culture', 'amala', 'buka', 'canteen', 'restaurant', 'event'] },
    { name: 'Fresh & natural', layout: 2, font: SANS('Poppins'), serif: SER('Lora'), tex: 'paper', deco: 'leaves', theme: { bg: '#2D6A4F', accent: '#B7E4C7', light: '#F1FAF3' }, tags: ['juice', 'zobo', 'smoothie', 'farm', 'organic', 'salad', 'skin', 'herbal', 'natural', 'soap', 'fruit', 'vegetable', 'tigernut', 'parfait', 'water'] },
    { name: 'Party pop', layout: 9, font: SANS('Poppins'), serif: SER('DM Serif Display'), tex: '', deco: 'confetti', theme: { bg: '#3A0CA3', accent: '#FFD60A', light: '#FFF9E6' }, tags: ['party', 'birthday', 'celebration', 'kids', 'balloon', 'event', 'surprise', 'money bouquet', 'gift', 'small chops'] },
    { name: 'Night glow', layout: 8, head: SANS('Montserrat'), font: SANS('Montserrat'), serif: SER('Playfair Display'), tex: 'grain', deco: 'glow', theme: { bg: '#0D0221', accent: '#FF2E88', light: '#F6F1FF' }, tags: ['club', 'lounge', 'bar', 'music', 'concert', 'show', 'night', 'drinks', 'cocktail', 'hookah', 'shawarma', 'grill', 'suya'] },
    { name: 'Royal', layout: 11, head: SER('Playfair Display'), font: SANS('Montserrat'), serif: SER('Playfair Display'), tex: 'grain', deco: 'ornate', theme: { bg: '#2B124C', accent: '#E0B354', light: '#F7F2FB' }, tags: ['church', 'wedding', 'royal', 'king', 'queen', 'gala', 'award', 'luxury', 'hotel', 'anniversary', 'coronation'] },
    { name: 'Faith & calm', layout: 5, head: SER('Playfair Display'), font: SER('Lora'), serif: SER('Playfair Display'), tex: 'paper', deco: 'rays', theme: { bg: '#2F4A3A', accent: '#9DBF9E', light: '#F4F8F3' }, tags: ['church', 'mosque', 'ministry', 'crusade', 'revival', 'prayer', 'ramadan', 'jumat', 'service', 'worship', 'fellowship', 'thanksgiving', 'easter'] },
    { name: 'Festive', layout: 7, head: SER('Playfair Display'), font: SANS('Poppins'), serif: SER('Playfair Display'), tex: '', deco: 'sparkle', theme: { bg: '#8B0000', accent: '#FFD166', light: '#FFF7EB' }, tags: ['christmas', 'xmas', 'december', 'new year', 'sallah', 'eid', 'easter', 'independence', 'valentine', 'festive', 'season', 'holiday', 'black friday', 'sale'] },
    { name: 'Sporty', layout: 6, head: SANS('Oswald'), font: SANS('Oswald'), serif: SANS('Oswald'), tex: 'grain', deco: 'speed', theme: { bg: '#0A1931', accent: '#00D1FF', light: '#EEF6FF' }, tags: ['gym', 'fitness', 'sport', 'football', 'delivery', 'logistics', 'dispatch', 'car', 'auto', 'mechanic', 'wash'] },
    { name: 'Kids fun', layout: 9, head: SANS('Fredoka'), font: SANS('Fredoka'), serif: SANS('Fredoka'), tex: '', deco: 'bubbles', theme: { bg: '#FF6B6B', accent: '#FFD23F', light: '#E3F6FF' }, tags: ['school', 'kids', 'children', 'toy', 'creche', 'lesson', 'tutor', 'baby', 'nursery', 'summer'] },
    { name: 'Minimal', layout: 5, head: SER('Playfair Display'), font: SANS('Montserrat'), serif: SER('Playfair Display'), tex: 'paper', deco: '', theme: { bg: '#3B2416', accent: '#B08D57', light: '#F7F3EC' }, tags: ['studio', 'photography', 'architect', 'interior', 'design', 'tech', 'consult', 'portfolio'] },
    { name: 'Sweet boutique', layout: 12, head: SER('Great Vibes'), font: SANS('Poppins'), serif: SER('Playfair Display'), tex: '', deco: '', theme: { bg: '#5B1E4F', accent: '#C9A227', light: '#FCEAF1' }, tags: ['cake', 'cupcake', 'bakery', 'pastr', 'clothing', 'fashion', 'boutique', 'aso ebi', 'ankara', 'beauty', 'makeup', 'lash', 'nail', 'event', 'decor', 'bouquet', 'gift'] },
    { name: 'Luxury showcase', layout: 13, head: SER('Playfair Display'), font: SANS('Montserrat'), serif: SER('Playfair Display'), tex: '', deco: '', theme: { bg: '#13234B', accent: '#C9A24B', light: '#FBF8F2' }, tags: ['perfume', 'scent', 'fragrance', 'cologne', 'oud', 'body spray', 'body mist', 'roll-on', 'cosmetic', 'skincare', 'skin care', 'cream', 'lotion', 'products', 'store', 'mart', 'collection', 'gift set'] }
  ];
  function lookByName(n) { for (var i = 0; i < LOOKS.length; i++) if (LOOKS[i].name === n) return LOOKS[i]; return LOOKS[0]; }
  // The 3 looks that suit this business best (by words in the order), different from each other.
  function suggestLooks(text) {
    var t = ' ' + String(text || '').toLowerCase() + ' ';
    var scored = LOOKS.slice(1).map(function (L, i) { var sc = 0; L.tags.forEach(function (g) { if (t.indexOf(g) !== -1) sc += g.length > 5 ? 2 : 1; }); return { L: L, sc: sc, i: i }; })
      .sort(function (a, b) { return b.sc - a.sc || a.i - b.i; });
    var out = scored.filter(function (x) { return x.sc > 0; }).slice(0, 3).map(function (x) { return x.L.name; });
    ['Luxury gold', 'Bold street', 'Clean corporate', 'Warm bakery'].forEach(function (n) { if (out.length < 3 && out.indexOf(n) === -1) out.push(n); });
    return out;
  }
  var NOISE = null;
  function noise() {
    if (NOISE) return NOISE;
    NOISE = document.createElement('canvas'); NOISE.width = NOISE.height = 160;
    var c = NOISE.getContext('2d'), d = c.createImageData(160, 160);
    for (var i = 0; i < d.data.length; i += 4) { var v = Math.random() * 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; }
    c.putImageData(d, 0, 0); return NOISE;
  }
  function texture(c, W, H, kind) {
    if (!kind) return;
    c.save();
    if (kind === 'grain' || kind === 'paper') {
      c.globalAlpha = kind === 'grain' ? 0.07 : 0.05; c.globalCompositeOperation = 'overlay';
      c.fillStyle = c.createPattern(noise(), 'repeat'); c.fillRect(0, 0, W, H);
    }
    if (kind === 'paper') { // soft warm edges
      c.globalCompositeOperation = 'multiply'; c.globalAlpha = 1;
      var g = c.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.45, W / 2, H / 2, Math.max(W, H) * 0.75);
      g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(120,90,60,.16)'); c.fillStyle = g; c.fillRect(0, 0, W, H);
    }
    c.restore();
  }
  // Finishing touches kept to the edges and corners, so they never sit on the words.
  function deco(c, W, H, kind, t) {
    if (!kind) return;
    var u = Math.min(W, H) / 1080, a = t.accent;
    c.save(); c.strokeStyle = a; c.fillStyle = a;
    if (kind === 'goldframe') {
      c.lineWidth = 3 * u; c.globalAlpha = 0.9; c.strokeRect(22 * u, 22 * u, W - 44 * u, H - 44 * u);
      c.lineWidth = 1.2 * u; c.globalAlpha = 0.6; c.strokeRect(32 * u, 32 * u, W - 64 * u, H - 64 * u);
    } else if (kind === 'ornate') {
      c.lineWidth = 3 * u; c.globalAlpha = 0.85;
      [[0, 0, 1, 1], [W, 0, -1, 1], [0, H, 1, -1], [W, H, -1, -1]].forEach(function (p) {
        var x = p[0] + p[2] * 26 * u, y = p[1] + p[3] * 26 * u;
        c.beginPath(); c.moveTo(x, y + p[3] * 90 * u); c.lineTo(x, y); c.lineTo(x + p[2] * 90 * u, y); c.stroke();
        c.beginPath(); c.arc(x + p[2] * 14 * u, y + p[3] * 14 * u, 6 * u, 0, Math.PI * 2); c.fill();
        c.beginPath(); c.moveTo(x + p[2] * 30 * u, y + p[3] * 12 * u); c.quadraticCurveTo(x + p[2] * 50 * u, y + p[3] * 40 * u, x + p[2] * 12 * u, y + p[3] * 30 * u); c.stroke();
      });
    } else if (kind === 'flourish') {
      c.lineWidth = 2.5 * u; c.globalAlpha = 0.7;
      [[W - 40 * u, 40 * u, -1], [40 * u, H - 40 * u, 1]].forEach(function (p) {
        c.beginPath(); c.moveTo(p[0], p[1]); c.bezierCurveTo(p[0] + p[2] * 60 * u, p[1] - p[2] * 10 * u, p[0] + p[2] * 90 * u, p[1] + p[2] * 50 * u, p[0] + p[2] * 150 * u, p[1] + p[2] * 20 * u); c.stroke();
        c.beginPath(); c.arc(p[0] + p[2] * 150 * u, p[1] + p[2] * 20 * u, 5 * u, 0, Math.PI * 2); c.fill();
      });
    } else if (kind === 'slashes') {
      c.globalAlpha = 0.9;
      for (var i = 0; i < 4; i++) { var x0 = W - (200 - i * 34) * u; c.beginPath(); c.moveTo(x0, 0); c.lineTo(x0 + 18 * u, 0); c.lineTo(x0 - 40 * u, 70 * u); c.lineTo(x0 - 58 * u, 70 * u); c.closePath(); c.fill(); }
    } else if (kind === 'lines') {
      c.lineWidth = 4 * u; c.globalAlpha = 0.9;
      c.beginPath(); c.moveTo(W - 34 * u, 34 * u + 120 * u); c.lineTo(W - 34 * u, 34 * u); c.lineTo(W - 34 * u - 120 * u, 34 * u); c.stroke();
      c.beginPath(); c.moveTo(34 * u, H - 34 * u - 120 * u); c.lineTo(34 * u, H - 34 * u); c.lineTo(34 * u + 120 * u, H - 34 * u); c.stroke();
    } else if (kind === 'corner') {
      c.globalAlpha = 0.95; c.fillRect(W - 70 * u, 30 * u, 40 * u, 6 * u); c.fillRect(W - 36 * u, 30 * u, 6 * u, 40 * u);
    } else if (kind === 'dots') {
      c.globalAlpha = 0.35;
      for (var r = 0; r < 4; r++) for (var q = 0; q < 6 - r; q++) { c.beginPath(); c.arc(W - 24 * u - q * 26 * u, 24 * u + r * 26 * u, 5 * u, 0, Math.PI * 2); c.fill(); }
    } else if (kind === 'ankara') { // a band of African-print diamonds and triangles along the top edge
      var h = 26 * u, s = 52 * u; c.globalAlpha = 1; c.fillStyle = t.bg; c.fillRect(0, 0, W, h);
      for (var x = 0; x < W + s; x += s) {
        c.fillStyle = a; c.beginPath(); c.moveTo(x, h / 2); c.lineTo(x + s / 4, 2 * u); c.lineTo(x + s / 2, h / 2); c.lineTo(x + s / 4, h - 2 * u); c.closePath(); c.fill();
        c.fillStyle = '#FFFFFF'; c.globalAlpha = 0.85; c.beginPath(); c.moveTo(x + s / 2, h); c.lineTo(x + s * 0.75, h * 0.35); c.lineTo(x + s, h); c.closePath(); c.fill(); c.globalAlpha = 1;
        c.fillStyle = t.bg; c.beginPath(); c.arc(x + s / 4, h / 2, 3 * u, 0, Math.PI * 2); c.fill();
      }
      c.fillStyle = a; c.fillRect(0, h, W, 4 * u);
    } else if (kind === 'leaves') {
      c.globalAlpha = 0.55;
      [[W - 30 * u, 30 * u, 2.4], [W - 90 * u, 20 * u, 2.9], [36 * u, H - 40 * u, -0.7]].forEach(function (p) {
        c.save(); c.translate(p[0], p[1]); c.rotate(p[2]); c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(26 * u, -30 * u, 0, -80 * u); c.quadraticCurveTo(-26 * u, -30 * u, 0, 0); c.fill(); c.restore();
      });
    } else if (kind === 'confetti') {
      var cols = [a, '#FF6B6B', '#4ECDC4', '#FFFFFF'], seed = 7;
      var rnd = function () { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
      for (var k = 0; k < 26; k++) {
        var corner = k % 2, cx = corner ? W - rnd() * 220 * u : rnd() * 220 * u, cy = corner ? rnd() * 140 * u : H - rnd() * 120 * u;
        c.fillStyle = cols[k % cols.length]; c.globalAlpha = 0.85; c.save(); c.translate(cx, cy); c.rotate(rnd() * 3); c.fillRect(-6 * u, -2.5 * u, 12 * u, 5 * u); c.restore();
      }
    } else if (kind === 'glow') {
      c.globalCompositeOperation = 'screen';
      [[W, 0], [0, H]].forEach(function (p) { var g = c.createRadialGradient(p[0], p[1], 0, p[0], p[1], 420 * u); g.addColorStop(0, a); g.addColorStop(1, 'rgba(0,0,0,0)'); c.globalAlpha = 0.35; c.fillStyle = g; c.fillRect(0, 0, W, H); });
    } else if (kind === 'rays') {
      c.globalCompositeOperation = 'screen'; c.globalAlpha = 0.1; c.fillStyle = '#FFFFFF';
      for (var n = 0; n < 7; n++) { var dx = (n - 3) * W * 0.2; c.beginPath(); c.moveTo(W / 2, -40 * u); c.lineTo(W / 2 + dx - 40 * u, H * 0.75); c.lineTo(W / 2 + dx + 40 * u, H * 0.75); c.closePath(); c.fill(); }
    } else if (kind === 'sparkle') {
      c.globalAlpha = 0.9;
      [[W - 60 * u, 60 * u, 22], [W - 120 * u, 110 * u, 12], [W - 40 * u, 140 * u, 9], [60 * u, H - 70 * u, 14], [W - 60 * u, H - 70 * u, 14]].forEach(function (p) {
        var r = p[2] * u; c.beginPath(); c.moveTo(p[0], p[1] - r * 2); c.quadraticCurveTo(p[0], p[1], p[0] + r * 2, p[1]); c.quadraticCurveTo(p[0], p[1], p[0], p[1] + r * 2); c.quadraticCurveTo(p[0], p[1], p[0] - r * 2, p[1]); c.quadraticCurveTo(p[0], p[1], p[0], p[1] - r * 2); c.fill();
      });
    } else if (kind === 'speed') {
      c.globalAlpha = 0.6; c.lineWidth = 5 * u; c.lineCap = 'round';
      [0, 1, 2, 3].forEach(function (i) { var y = 40 * u + i * 18 * u; c.beginPath(); c.moveTo(W - 40 * u, y); c.lineTo(W - (160 + i * 40) * u, y); c.stroke(); });
    } else if (kind === 'bubbles') {
      c.globalAlpha = 0.3;
      [[W - 50 * u, 50 * u, 34], [W - 120 * u, 34 * u, 16], [W - 30 * u, 120 * u, 12], [46 * u, H - 50 * u, 26], [100 * u, H - 30 * u, 12]].forEach(function (p) { c.beginPath(); c.arc(p[0], p[1], p[2] * u, 0, Math.PI * 2); c.fill(); });
    }
    c.restore();
  }
  // Colours taken from their own photo: the deepest rich colour as the main, the brightest as the accent.
  function photoTheme(img) {
    if (!img) return null;
    var cv = document.createElement('canvas'); cv.width = 48; cv.height = 48;
    var c = cv.getContext('2d'); c.drawImage(img, 0, 0, 48, 48);
    var d; try { d = c.getImageData(0, 0, 48, 48).data; } catch (e) { return null; }
    var best = null, bestS = 0, acc = null, accS = 0;
    for (var i = 0; i < d.length; i += 16) {
      var r = d[i], g = d[i + 1], b = d[i + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b), sat = mx ? (mx - mn) / mx : 0, L = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      if (sat > 0.3 && L > 0.15 && L < 0.6 && sat * (1 - Math.abs(L - 0.35)) > bestS) { bestS = sat * (1 - Math.abs(L - 0.35)); best = [r, g, b]; }
      if (sat > 0.45 && L > 0.5 && sat * L > accS) { accS = sat * L; acc = [r, g, b]; }
    }
    if (!best) return null;
    var dark = best.map(function (v) { return Math.round(v * 0.42); });
    var hx = function (a) { return '#' + a.map(function (v) { return ('0' + Math.max(0, Math.min(255, v)).toString(16)).slice(-2); }).join(''); };
    var accent = acc ? hx(acc) : '#E8B230';
    if (Math.abs(lum(accent) - lum(hx(dark))) < 0.35) accent = '#F4C430';
    return { name: 'From their photos', bg: hx(dark), accent: accent, light: '#FBF7F0' };
  }

  // ---------- Business cards (3.5 × 2 in at 300 dpi, front and back) ----------
  var CARD = { w: 1050, h: 600 };
  var TITLE_RE = /\b(director|manager|ceo|c\.e\.o|founder|co-founder|owner|officer|secretary|designer|developer|engineer|consultant|chairman|chairperson|president|md|coo|cfo|cto|head|lead|agent|realtor|stylist|chef|baker|caterer|photographer|lawyer|barrister|solicitor|doctor|nurse|pharmacist|accountant|architect|surveyor|tailor|fashion|coordinator|executive|partner|proprietor|proprietress|principal|pastor|teacher|tutor|vendor|sales|marketer|specialist|analyst|administrator|assistant|representative|artist|makeup|planner)\b/i;
  var ADDR_RE = /\b(no\.?\s*\d+|plot|block|flat|suite|street|st\.|road|rd\.?|avenue|ave|close|crescent|quarters|estate|layout|junction|off|opposite|beside|behind|along|ibadan|lagos|abuja|oyo|ogun|osun|kwara|ondo|ekiti|rivers|port harcourt|kano|kaduna|enugu|anambra|delta|edo|state|nigeria)\b/i;
  function titleCase(x) { return String(x || '').toLowerCase().replace(/(^|[\s\-\/(])([a-z])/g, function (m, a, b) { return a + b.toUpperCase(); }).replace(/\b(Ceo|Md|Coo|Cfo|Cto)\b/g, function (w) { return w.toUpperCase(); }); }
  function parseCard(o) {
    var words = String(o.words || '').replace(/\r/g, '');
    var d = { name: '', title: '', phones: [], email: '', web: '', socials: [], address: '', tagline: '', business: o.business || '' };
    (words.match(/[\w.+-]+@[\w-]+\.[\w.]+/g) || []).slice(0, 1).forEach(function (e) { d.email = e.toLowerCase(); });
    (words.match(PHONE_RE) || []).forEach(function (p) { p = p.replace(/[\s-]/g, ''); if (d.phones.indexOf(p) === -1 && d.phones.length < 3) d.phones.push(p); });
    // A labelled slogan ("Slogan for the back: Baked with love in Ibadan") is the tagline, never an address.
    var sl = /(?:^|\n)\s*(?:slogan|tagline|motto|catch ?phrase)(?:\s+(?:for|on)\s+the\s+(?:back|front))?\s*[:\-–]\s*([^\n]{2,80})/i.exec(words);
    if (sl) { d.tagline = sl[1].trim(); words = words.replace(sl[0], '\n'); }
    var rest = words.replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, ' ').replace(PHONE_RE, ' ');
    (rest.match(/(?:^|\s)@[A-Za-z0-9_.]{2,}/g) || []).forEach(function (h) { d.socials.push(h.trim()); });
    var web = rest.match(/\b(?:https?:\/\/)?(?:www\.)?[a-z0-9-]+\.(?:com\.ng|com|ng|org|net|co|io|africa)\b(?:\/\S*)?/i); if (web) d.web = web[0].replace(/^https?:\/\//i, '');
    rest = rest.replace(/(?:^|\s)@[A-Za-z0-9_.]{2,}/g, ' ').replace(web ? web[0] : /$^/, ' ');
    var bits = rest.split(/\n|,|·|\||;|\s-\s/).map(function (x) { return x.replace(/^\s*(name|full name|title|position|role|phone|tel|mobile|whatsapp|email|e-mail|address|office|website|web|ig|instagram)\s*[:\-]\s*/i, '').trim(); }).filter(function (x) { return x && /[a-z]/i.test(x); });
    var addr = [];
    bits.forEach(function (b) {
      if (d.business && b.toLowerCase().replace(/\W/g, '') === d.business.toLowerCase().replace(/\W/g, '')) return;
      if (!d.title && TITLE_RE.test(b) && b.split(/\s+/).length <= 5) { d.title = titleCase(b); return; }
      if (ADDR_RE.test(b) || addr.length) { if (addr.join(', ').length < 90) addr.push(b); return; }
      if (!d.business && /\b(limited|ltd|enterprises?|ventures?|global|services|nig\.?|company|stores?|concepts?|& sons)\b/i.test(b)) { d.business = b; return; }
      if (!d.name && /^[A-Za-z.'\- ]{3,40}$/.test(b) && b.split(/\s+/).length <= 4) { d.name = b; return; }
      if (!d.tagline && b.length > 8 && b.length < 60) d.tagline = b;
    });
    d.address = titleCase(addr.join(', ')).replace(/\bNo\b\.?\s*/g, 'No. ');
    if (d.name && d.name === d.name.toLowerCase()) d.name = titleCase(d.name);
    var inf = o.info || {};
    if (inf.person) d.name = inf.person;
    if (inf.title) d.title = inf.title;
    if (inf.email) d.email = inf.email;
    if (inf.web) d.web = inf.web.replace(/^https?:\/\//i, '');
    if (inf.address) d.address = inf.address;
    if (inf.phone) d.phones = inf.phone.split(/[,;\/]+/).map(function (p) { return p.trim(); }).filter(Boolean).concat(d.phones).filter(function (p, i, a) { return a.indexOf(p) === i; }).slice(0, 3);
    if (inf.socials) socialList(inf.socials).forEach(function (h) { var bare = h.replace(/^\S+ (?=@)/, ''); d.socials = d.socials.filter(function (x) { return x !== bare; }); if (d.socials.indexOf(h) === -1) d.socials.push(h); });
    if (!d.phones.length && o.contact) d.phones.push(String(o.contact).replace(/[^\d+]/g, ''));
    return d;
  }
  function fitFam(c, text, maxW, big, small, weight, fam) {
    var size = big; c.font = weight + ' ' + size + 'px ' + fam;
    while (c.measureText(text).width > maxW && size > small) { size -= 1; c.font = weight + ' ' + size + 'px ' + fam; }
    return size;
  }
  // Contact rows with icons; returns the y after the last row.
  function cardRows(c, d, x, y, w, size, color, iconBg, iconFg, measure) {
    var rows = [];
    if (d.phones.length) rows.push(['phone', d.phones.join('  ·  ')]);
    if (d.email) rows.push(['mail', d.email]);
    if (d.web) rows.push(['web', d.web]);
    (d.socials || []).forEach(function (h) { var sp = socialSplit(h); rows.push([sp.k, sp.t]); });
    if (d.address) rows.push(['place', d.address]);
    var lh = size * 1.85;
    rows.forEach(function (r) {
      var fs = size, room = w - size * 2; c.font = '600 ' + fs + 'px ' + FONT;
      while (c.measureText(r[1]).width > room && fs > size * 0.8) { fs -= 1; c.font = '600 ' + fs + 'px ' + FONT; }
      var lines = c.measureText(r[1]).width > room ? wrapText(c, r[1], room).slice(0, 2) : [r[1]];
      var h = lines.length > 1 ? lh + fs * 1.15 : lh, cy = y + h / 2;
      if (measure) { y += h; return; }
      icon(c, r[0], x + size * 0.6, cy, size * 0.62, iconBg, iconFg);
      c.font = '600 ' + fs + 'px ' + FONT; c.fillStyle = color; c.textAlign = 'left';
      lines.forEach(function (l, k) { c.fillText(l, x + size * 1.6, cy + fs * 0.36 + (k - (lines.length - 1) / 2) * fs * 1.15); });
      y += h;
    });
    return y;
  }
  function cardBrand(c, d, cx, cy, maxW, color, sub, big) {
    if (d.logo) {
      var lw = d.logo.width, lh2 = d.logo.height, k = Math.min(maxW * 0.7 / lw, big * 2.4 / lh2);
      c.drawImage(d.logo, cx - lw * k / 2, cy - lh2 * k / 2 - (d.tagline ? big * 0.3 : 0), lw * k, lh2 * k);
      if (d.tagline) { c.font = 'italic 500 ' + big * 0.36 + 'px ' + SERIF; c.fillStyle = sub; c.textAlign = 'center'; c.fillText(d.tagline, cx, cy + lh2 * k / 2 + big * 0.35, maxW); c.textAlign = 'left'; }
      return;
    }
    var name = d.business || 'Your business', fs = fitFam(c, name, maxW, big, big * 0.4, '800', SERIF), lines = [name];
    var w = name.split(/\s+/);
    if (fs < big * 0.78 && w.length > 1) { // long name: two lines read better than tiny letters
      var half = Math.ceil(w.length / 2); if (w.length === 3 && w[2].length > 6) half = 2;
      lines = [w.slice(0, half).join(' '), w.slice(half).join(' ')];
      fs = Math.min(fitFam(c, lines[0], maxW, big, big * 0.4, '800', SERIF), fitFam(c, lines[1], maxW, big, big * 0.4, '800', SERIF));
    }
    c.font = '800 ' + fs + 'px ' + SERIF; c.textAlign = 'center'; c.fillStyle = color;
    var lh = fs * 1.08, y0 = cy + fs * 0.35 - (lines.length - 1) * lh / 2 - (d.tagline ? big * 0.25 : 0);
    lines.forEach(function (l, i) { c.fillText(l, cx, y0 + i * lh); });
    var ly = y0 + (lines.length - 1) * lh + fs * 0.42;
    c.fillStyle = sub; c.fillRect(cx - big * 0.6, ly, big * 1.2, Math.max(3, big * 0.05));
    if (d.tagline) { c.font = 'italic 500 ' + Math.max(14, big * 0.36) + 'px ' + SERIF; c.fillText(d.tagline, cx, ly + big * 0.6, maxW); }
    c.textAlign = 'left';
  }
  function cardName(c, d, x, y, w, big, color, accent, align, measure) {
    var fs = fitFam(c, d.name || 'Your Name', w, big, big * 0.5, '800', FONT);
    if (measure) return y + fs + (d.title ? big * 0.6 : 0) + (d.special ? big * 0.55 : 0);
    c.textAlign = align || 'left'; c.fillStyle = color; c.fillText(d.name || 'Your Name', x, y + fs);
    var ty = y + fs;
    if (d.title) { c.font = '600 ' + big * 0.42 + 'px ' + FONT; c.fillStyle = accent; c.fillText(d.title, x, ty + big * 0.6, w); ty += big * 0.6; }
    if (d.special) { c.font = '500 ' + big * 0.34 + 'px ' + FONT; c.fillStyle = '#6B7280'; c.fillText(d.special, x, ty + big * 0.55, w); ty += big * 0.55; }
    c.textAlign = 'left';
    return ty;
  }
  // Top y that centres name + gap + contact rows between top and bottom.
  function cardTop(c, d, nameArgs, gap, rowArgs, top, bottom) {
    var nh = cardName.apply(null, [c, d, 0, 0].concat(nameArgs, [true]));
    var rh = cardRows.apply(null, [c, d, 0, 0].concat(rowArgs, [null, null, null, true]));
    return top + Math.max(0, (bottom - top - (nh + gap + rh)) / 2);
  }
  var CARD_LAYOUTS = [
    { name: 'Classic card',
      front: function (c, W, H, d, t) {
        var u = W / 1050; c.fillStyle = t.light; c.fillRect(0, 0, W, H);
        c.fillStyle = t.bg; c.fillRect(0, 0, 22 * u, H); c.fillStyle = t.accent; c.fillRect(22 * u, 0, 8 * u, H);
        if (d.logo) logoBadge(c, d.logo, W - 95 * u, 95 * u, 55 * u);
        else if (d.business) { c.font = '800 ' + 22 * u + 'px ' + FONT; c.fillStyle = t.bg; c.textAlign = 'right'; c.fillText(d.business.toUpperCase(), W - 60 * u, 80 * u, W * 0.5); c.textAlign = 'left'; }
        var nw = W - (d.logo ? 330 : 150) * u, y0 = cardTop(c, d, [nw, 64 * u, t.bg, t.bg, 'left'], 50 * u, [W - 150 * u, 25 * u], 110 * u, H - 50 * u);
        var y = cardName(c, d, 90 * u, y0, nw, 64 * u, t.bg, darkAccent(t), 'left');
        c.fillStyle = t.accent; c.fillRect(90 * u, y + 26 * u, 80 * u, 5 * u);
        cardRows(c, d, 90 * u, y + 50 * u, W - 150 * u, 25 * u, '#1F2937', t.bg, '#FFFFFF');
      },
      back: function (c, W, H, d, t) { cardBack(c, W, H, d, t, 'border'); } },
    { name: 'Split card',
      front: function (c, W, H, d, t) {
        var u = W / 1050, pw = W * 0.36; c.fillStyle = '#FFFFFF'; c.fillRect(0, 0, W, H);
        c.fillStyle = t.bg; c.beginPath(); c.moveTo(0, 0); c.lineTo(pw + 40 * u, 0); c.lineTo(pw - 40 * u, H); c.lineTo(0, H); c.closePath(); c.fill();
        c.strokeStyle = t.accent; c.lineWidth = 8 * u; c.beginPath(); c.moveTo(pw + 52 * u, 0); c.lineTo(pw - 28 * u, H); c.stroke();
        cardBrand(c, d, pw / 2 - 10 * u, H / 2, pw - 90 * u, onColour(t.bg), t.accent, 52 * u);
        var x = pw + 70 * u, y0 = cardTop(c, d, [W - x - 50 * u, 54 * u, t.bg, t.bg, 'left'], 34 * u, [W - x - 40 * u, 22 * u], 40 * u, H - 40 * u);
        var y = cardName(c, d, x, y0, W - x - 50 * u, 54 * u, t.bg, darkAccent(t), 'left');
        cardRows(c, d, x, y + 34 * u, W - x - 40 * u, 22 * u, '#1F2937', t.accent, onColour(t.accent));
      },
      back: function (c, W, H, d, t) { cardBack(c, W, H, d, t, 'light'); } },
    { name: 'Minimal card',
      front: function (c, W, H, d, t) {
        var u = W / 1050; c.fillStyle = '#FFFFFF'; c.fillRect(0, 0, W, H);
        c.fillStyle = t.bg; c.fillRect(0, H - 18 * u, W, 18 * u); c.fillStyle = t.accent; c.fillRect(0, H - 26 * u, W, 8 * u);
        var y0 = cardTop(c, d, [W - 160 * u, 60 * u, t.bg, t.bg, 'center'], 52 * u, [W - 300 * u, 22 * u], 40 * u, H - 60 * u);
        var y = cardName(c, d, W / 2, y0, W - 160 * u, 60 * u, t.bg, darkAccent(t), 'center');
        c.fillStyle = t.accent; c.beginPath(); c.arc(W / 2, y + 30 * u, 5 * u, 0, Math.PI * 2); c.fill();
        c.fillRect(W / 2 - 70 * u, y + 29 * u, 50 * u, 2 * u); c.fillRect(W / 2 + 20 * u, y + 29 * u, 50 * u, 2 * u);
        c.font = '600 ' + 22 * u + 'px ' + FONT;
        var widest = Math.max.apply(null, [d.phones.join('  ·  '), d.email, [d.web].concat(d.socials).filter(Boolean).join('  ·  '), d.address].map(function (x) { return x ? c.measureText(x).width : 0; }));
        var rw = Math.min(W - 160 * u, widest + 22 * u * 2.2);
        cardRows(c, d, (W - rw) / 2, y + 52 * u, rw, 22 * u, '#374151', t.light, t.bg);
      },
      back: function (c, W, H, d, t) { cardBack(c, W, H, d, t, 'stripe'); } },
    { name: 'Luxury foil card',
      front: function (c, W, H, d, t) {
        var u = W / 1050, bg = mixHex(t.bg, '#000000', 0.35), gold = foilGrad(c, t.accent, W, H); c.fillStyle = bg; c.fillRect(0, 0, W, H);
        foilFrame(c, W, H, u, gold);
        var mx = 205 * u; cardMark(c, d, mx, H / 2, 112 * u, gold, bg);
        c.fillStyle = gold; c.fillRect(352 * u, 110 * u, 2 * u, H - 220 * u);
        var x = 400 * u, w = W - x - 70 * u;
        var nm = (d.name || 'Your Name').toUpperCase(), fs = fitFam(c, nm, w, 50 * u, 26 * u, '600', '"Cinzel", Georgia, serif');
        var rowsH = cardRows(c, d, 0, 0, w, 21 * u, '#fff', bg, '#fff', true), top = Math.max(70 * u, (H - (fs + 70 * u + rowsH)) / 2);
        c.fillStyle = gold; c.font = '600 ' + fs + 'px "Cinzel", Georgia, serif'; c.fillText(nm, x, top + fs);
        if (d.title) { c.font = '500 ' + 19 * u + 'px ' + FONT; c.fillStyle = '#E8E1D0'; c.fillText(spaced(d.title.toUpperCase()), x, top + fs + 34 * u, w); }
        cardRows(c, d, x, top + fs + 62 * u, w, 21 * u, '#F3EEE2', bg, t.accent);
      },
      back: function (c, W, H, d, t) {
        var u = W / 1050, bg = mixHex(t.bg, '#000000', 0.35), gold = foilGrad(c, t.accent, W, H); c.fillStyle = bg; c.fillRect(0, 0, W, H);
        foilFrame(c, W, H, u, gold);
        var link = waLink(d), cx = link ? W * 0.4 : W / 2;
        cardMark(c, d, cx, H * 0.4, 100 * u, gold, bg);
        var bn = (d.business || 'Your business').toUpperCase(), fs = fitFam(c, bn, (link ? W * 0.62 : W - 200 * u), 36 * u, 18 * u, '600', '"Cinzel", Georgia, serif');
        c.textAlign = 'center'; c.fillStyle = gold; c.fillText(bn, cx, H * 0.4 + 150 * u);
        if (d.tagline) { c.font = 'italic 500 ' + 22 * u + 'px "Cormorant Garamond", ' + SERIF; c.fillStyle = '#E8E1D0'; c.fillText(d.tagline, cx, H * 0.4 + 190 * u, W * 0.6); }
        c.textAlign = 'left';
        if (link) { var qs = 150 * u, qx = W - qs - 80 * u, qy = H - qs - 110 * u; c.fillStyle = '#FFFFFF'; rr(c, qx - 12 * u, qy - 12 * u, qs + 24 * u, qs + 24 * u, 10 * u); c.fill(); drawQR(c, link, qx, qy, qs, '#111111');
          c.font = '600 ' + 15 * u + 'px ' + FONT; c.fillStyle = '#E8E1D0'; c.textAlign = 'center'; c.fillText(qrLabel(d).replace(/ on WhatsApp$/, ''), qx + qs / 2, qy + qs + 40 * u); c.textAlign = 'left'; }
      } },
    { name: 'Monogram card',
      front: function (c, W, H, d, t) {
        var u = W / 1050; c.fillStyle = '#FFFFFF'; c.fillRect(0, 0, W, H);
        var pw = 330 * u; c.fillStyle = t.light; c.fillRect(0, 0, pw, H); c.fillStyle = t.accent; c.fillRect(pw, 0, 6 * u, H);
        cardMark(c, d, pw / 2, H / 2 - 20 * u, 100 * u, t.accent, t.light, t.bg);
        if (!d.logo) { var bn = (d.business || '').toUpperCase(); if (bn) { var bfs = fitFam(c, spaced(bn), pw - 60 * u, 18 * u, 11 * u, '700', FONT); c.textAlign = 'center'; c.fillStyle = t.bg; c.fillText(spaced(bn), pw / 2, H / 2 + 120 * u); c.textAlign = 'left'; } }
        var x = pw + 70 * u, w = W - x - 60 * u, y0 = cardTop(c, d, [w, 56 * u, t.bg, t.bg, 'left'], 36 * u, [w, 22 * u], 50 * u, H - 50 * u);
        var y = cardName(c, d, x, y0, w, 56 * u, t.bg, darkAccent(t), 'left');
        c.fillStyle = t.accent; c.fillRect(x, y + 16 * u, 60 * u, 4 * u);
        cardRows(c, d, x, y + 36 * u, w, 22 * u, '#1F2937', t.bg, '#FFFFFF');
      },
      back: function (c, W, H, d, t) { cardBack(c, W, H, d, t, 'mono'); } },
  ];
  // Letter-spaced capitals for small labels.
  function spaced(x) { return String(x).split('').join(String.fromCharCode(8202)); }
  function foilGrad(c, acc, W, H) {
    var g = c.createLinearGradient(0, 0, W, H); acc = acc.toLowerCase();
    g.addColorStop(0, mixHex(acc, '#ffffff', 0.45)); g.addColorStop(0.35, acc); g.addColorStop(0.6, mixHex(acc, '#000000', 0.3)); g.addColorStop(0.8, mixHex(acc, '#ffffff', 0.3)); g.addColorStop(1, acc);
    return g;
  }
  function foilFrame(c, W, H, u, gold) {
    c.strokeStyle = gold; c.lineWidth = 3 * u; c.strokeRect(28 * u, 28 * u, W - 56 * u, H - 56 * u); c.lineWidth = 1 * u; c.strokeRect(38 * u, 38 * u, W - 76 * u, H - 76 * u);
    c.lineWidth = 3 * u; [[28, 28, 1, 1], [W / u - 28, 28, -1, 1], [28, H / u - 28, 1, -1], [W / u - 28, H / u - 28, -1, -1]].forEach(function (k) {
      var x = k[0] * u, y = k[1] * u; c.beginPath(); c.moveTo(x + k[2] * 40 * u, y + k[3] * 22 * u); c.lineTo(x + k[2] * 22 * u, y + k[3] * 22 * u); c.lineTo(x + k[2] * 22 * u, y + k[3] * 40 * u); c.stroke();
    });
  }
  // The brand mark: their logo, or their initials in a fine double ring.
  function cardMark(c, d, cx, cy, r, col, bg, letterCol) {
    if (d.logo) { var k = Math.min(r * 1.7 / d.logo.width, r * 1.7 / d.logo.height); if (bg && lum(bg) < 0.3) { c.fillStyle = '#FFFFFF'; c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.fill(); k = Math.min(r * 1.35 / d.logo.width, r * 1.35 / d.logo.height); } c.drawImage(d.logo, cx - d.logo.width * k / 2, cy - d.logo.height * k / 2, d.logo.width * k, d.logo.height * k); return; }
    var u = r / 100; c.strokeStyle = col; c.lineWidth = 4 * u; c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.stroke(); c.lineWidth = 1.5 * u; c.beginPath(); c.arc(cx, cy, r - 10 * u, 0, Math.PI * 2); c.stroke();
    var ini = initialsOf(d.business || d.name || 'A'), fs = ini.length > 1 ? 74 * u : 96 * u;
    c.font = '600 ' + fs + 'px "Cinzel", Georgia, serif'; c.fillStyle = letterCol || col; c.textAlign = 'center'; var mm = c.measureText(ini), asc = mm.actualBoundingBoxAscent || fs * 0.7, dsc = mm.actualBoundingBoxDescent || 0; c.fillText(ini, cx, cy + (asc - dsc) / 2); c.textAlign = 'left';
  }
  // Accent text on light card backgrounds: use the accent only if it's dark enough to read, else the main colour.
  function darkAccent(t) { return lum(t.accent) < 0.55 ? t.accent : t.bg; }
  function cardData(d) { return { name: d.name, title: d.title, special: d.special || '', services: d.services || [], email: d.email, address: d.address, tagline: d.tagline, web: d.web, socials: d.cardSocials || [], phones: d.cardPhones || [], logo: d.logo, business: d.business }; }
  function drawQR(c, text, x, y, size, dark) {
    if (typeof window.qrcode !== 'function') return false;
    var q = window.qrcode(0, 'M'); q.addData(text); q.make();
    var n = q.getModuleCount(), m = size / n; c.fillStyle = dark;
    for (var r = 0; r < n; r++) for (var k = 0; k < n; k++) if (q.isDark(r, k)) c.fillRect(x + k * m, y + r * m, Math.ceil(m), Math.ceil(m));
    return true;
  }
  function qrLabel(d) { var p = String((d.phones || [])[0] || '').replace(/\D/g, ''); return p ? (/order|shop|sell|food|cake|chops|store|boutique/i.test([d.business, d.special].join(' ')) ? 'Scan to order on WhatsApp' : 'Scan to chat on WhatsApp') : d.web ? 'Scan to visit our website' : ''; }
  function waLink(d) { var p = String((d.phones || [])[0] || '').replace(/\D/g, ''); if (!p) return d.web ? (/^https?:/i.test(d.web) ? d.web : 'https://' + d.web) : ''; if (p.charAt(0) === '0') p = '234' + p.slice(1); return 'https://wa.me/' + p + '?text=' + encodeURIComponent('Hello ' + (d.business || '') + ', I would like to order'); }
  // Back of every card: brand, up to 4 services, social handle, and a "Scan to order on WhatsApp" code.
  function cardBack(c, W, H, d, t, style) {
    var u = W / 1050, dark = style === 'light' ? t.bg : onColour(t.bg), bgc = style === 'light' ? t.light : t.bg, acc = style === 'light' ? darkAccent(t) : t.accent;
    c.fillStyle = bgc; c.fillRect(0, 0, W, H);
    if (style === 'border') { c.strokeStyle = t.accent; c.lineWidth = 3 * u; c.strokeRect(26 * u, 26 * u, W - 52 * u, H - 52 * u); }
    if (style === 'light') { c.fillStyle = t.bg; c.fillRect(0, H - 18 * u, W, 18 * u); c.fillStyle = t.accent; c.fillRect(0, H - 26 * u, W, 8 * u); }
    if (style === 'mono') { c.strokeStyle = t.accent; c.lineWidth = 2 * u; c.strokeRect(30 * u, 30 * u, W - 60 * u, H - 60 * u); }
    if (style === 'stripe') { c.globalAlpha = 0.07; c.fillStyle = t.accent; for (var i = -H; i < W; i += 46 * u) { c.beginPath(); c.moveTo(i, H); c.lineTo(i + H, 0); c.lineTo(i + H + 14 * u, 0); c.lineTo(i + 14 * u, H); c.closePath(); c.fill(); } c.globalAlpha = 1; }
    var link = waLink(d), qs = 250 * u, qx = W - qs - 90 * u, qy = (H - qs) / 2 - 22 * u, left = 80 * u, lw = (link ? qx - 50 * u : W - 160 * u) - left;
    var y = 120 * u;
    if (d.logo) { var k = Math.min(lw * 0.5 / d.logo.width, 90 * u / d.logo.height); c.drawImage(d.logo, left, y - 60 * u, d.logo.width * k, d.logo.height * k); y += 50 * u; }
    else { var fs = fitFam(c, d.business || 'Your business', lw, 60 * u, 30 * u, '800', SERIF); c.fillStyle = dark; c.fillText(d.business || 'Your business', left, y); y += 14 * u; }
    c.fillStyle = acc; c.fillRect(left, y, 70 * u, 5 * u); y += 46 * u;
    var sv = (d.services || []).slice(0, 4);
    if (sv.length) {
      c.font = '600 ' + 24 * u + 'px ' + FONT; var colW = lw / 2;
      sv.forEach(function (x, n) { var cx = left + (n % 2) * colW, cy = y + Math.floor(n / 2) * 44 * u; c.fillStyle = acc; c.beginPath(); c.arc(cx + 7 * u, cy - 8 * u, 6 * u, 0, Math.PI * 2); c.fill(); c.fillStyle = dark; c.fillText(x.charAt(0).toUpperCase() + x.slice(1), cx + 24 * u, cy, colW - 30 * u); });
      y += Math.ceil(sv.length / 2) * 44 * u + 18 * u;
    }
    // Fill the lower left: tagline, then what they sell (when no services were listed), then every handle / website.
    if (d.tagline && y < H - 150 * u) { var tf = fit(c, d.tagline, lw, 2, 26 * u, 16 * u, '500'); c.font = 'italic 500 ' + tf.size + 'px ' + SERIF; c.fillStyle = dark; c.globalAlpha = 0.85; tf.lines.forEach(function (l, k) { c.fillText(l, left, y + tf.size * k * 1.3); }); c.globalAlpha = 1; y += tf.lines.length * tf.size * 1.3 + 20 * u; }
    if (!sv.length && d.special && y < H - 150 * u) { var spf = fit(c, d.special, lw, 2, 24 * u, 16 * u, '600'); c.font = '600 ' + spf.size + 'px ' + FONT; c.fillStyle = dark; spf.lines.forEach(function (l, k) { c.fillText(l, left, y + spf.size * k * 1.35); }); y += spf.lines.length * spf.size * 1.35 + 18 * u; }
    var handles = (d.socials || []).map(function (x) { return socialSplit(x).t; }).concat(d.web ? [d.web] : []).filter(function (x, i, a) { return x && a.indexOf(x) === i; }).slice(0, 3);
    c.font = '700 ' + 24 * u + 'px ' + FONT; c.fillStyle = acc;
    handles.forEach(function (h, k) { var hy = Math.min(y + 10 * u + k * 36 * u, H - 70 * u - (handles.length - 1 - k) * 36 * u); c.fillText(h, left, hy, lw); });
    if (link) {
      c.save(); c.shadowColor = 'rgba(0,0,0,.18)'; c.shadowBlur = 18 * u; c.fillStyle = '#FFFFFF'; rr(c, qx - 18 * u, qy - 18 * u, qs + 36 * u, qs + 80 * u, 16 * u); c.fill(); c.restore();
      if (!drawQR(c, link, qx, qy, qs, '#111111')) { c.fillStyle = '#EEE'; c.fillRect(qx, qy, qs, qs); }
      c.font = '800 ' + 19 * u + 'px ' + FONT; c.fillStyle = '#111111'; c.textAlign = 'center'; c.fillText(qrLabel(d), qx + qs / 2, qy + qs + 42 * u, qs + 20 * u); c.textAlign = 'left';
    }
  }
  // Both sides on one preview: front above, back below.
  var CARD_PREVIEW = CARD_LAYOUTS.map(function (L) {
    return { name: L.name, side: function (which, c, W, H, d, t) { L[which](c, W, H, cardData(d), t); }, draw: function (c, W, H, d, t) {
      d = cardData(d);
      // Both cards sit on a soft backdrop with even space around them (a full-width card left a grey strip that looked like a mistake).
      var cw = W, ch = Math.round(W * CARD.h / CARD.w), k = Math.min(0.9, (H * 0.92) / (2 * ch + W * 0.05)), dw = cw * k, dh = ch * k, x = (W - dw) / 2, gap = (H - 2 * dh) / 3;
      var bg = c.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#F1F3F6'); bg.addColorStop(1, '#E2E6EC'); c.fillStyle = bg; c.fillRect(0, 0, W, H);
      [[L.front, gap], [L.back, gap * 2 + dh]].forEach(function (p) {
        var cv = document.createElement('canvas'); cv.width = cw; cv.height = ch; p[0](cv.getContext('2d'), cw, ch, d, t);
        c.save(); c.shadowColor = 'rgba(0,0,0,.22)'; c.shadowBlur = W * 0.03; c.shadowOffsetY = W * 0.012; c.drawImage(cv, x, p[1], dw, dh); c.restore();
      });
    } };
  });


  function promoList(looks) {
    var used = [];
    return looks.map(function (n, i) {
      var L = lookByName(n), k = L.layout != null ? L.layout : i;
      if (used.indexOf(k) !== -1) for (var j = 0; j < LAYOUTS.length; j++) if (used.indexOf(j) === -1) { k = j; break; }
      used.push(k); return LAYOUTS[k];
    });
  }
  // The contact line gets the place, but never a part already printed in the body (no line twice on one design).
  function withPlace(contact, place, avoid) {
    var body = normLine(avoid || ''), parts = String(place || '').split(/\s*\u00B7\s*/).filter(function (p) { var n = normLine(p); return n && body.indexOf(n) < 0 && normLine(contact).indexOf(n) < 0; });
    place = parts.join(' \u00B7 ');
    return contact && place ? contact + '  \u00B7  ' + place : contact || place || '';
  }

  // Instagram profile preview: the set as it would sit on their profile grid (4:5 tiles, newest first).
  function igGrid(posts, d, t) {
    var W = 1080, head = 330, tile = (W - 8) / 3, th = tile * 1.25, rows = Math.ceil(posts.length / 3), H = head + rows * (th + 4);
    var cv = document.createElement('canvas'); cv.width = W; cv.height = H; var c = cv.getContext('2d');
    c.fillStyle = '#FFFFFF'; c.fillRect(0, 0, W, H);
    var cx = 130, cy = 140, r = 90;
    c.save(); c.beginPath(); c.arc(cx, cy, r + 8, 0, Math.PI * 2); var ring = c.createLinearGradient(cx - r, cy + r, cx + r, cy - r); ring.addColorStop(0, '#F9CE34'); ring.addColorStop(0.5, '#EE2A7B'); ring.addColorStop(1, '#6228D7'); c.fillStyle = ring; c.fill(); c.restore();
    c.save(); c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.clip(); c.fillStyle = t.bg; c.fillRect(cx - r, cy - r, r * 2, r * 2);
    if (d.logo) { var k = Math.min(r * 1.4 / d.logo.width, r * 1.4 / d.logo.height); c.drawImage(d.logo, cx - d.logo.width * k / 2, cy - d.logo.height * k / 2, d.logo.width * k, d.logo.height * k); }
    else { c.font = '800 70px ' + FONT; c.fillStyle = t.accent; c.textAlign = 'center'; c.fillText(String(d.business || '?').replace(/[^A-Za-z]/g, '').slice(0, 2).toUpperCase(), cx, cy + 25); c.textAlign = 'left'; }
    c.restore();
    var handle = (d.socials && d.socials[0] && socialSplit(d.socials[0]).t) || ('@' + (String(d.business || '').toLowerCase().replace(/[^a-z0-9]+/g, '') || 'business'));
    c.fillStyle = '#111'; c.font = '700 40px ' + FONT; c.fillText(handle.replace(/^@/, ''), 260, 110, W - 300);
    c.font = '600 32px ' + FONT; c.fillText(d.business || '', 260, 160, W - 300);
    c.font = '400 28px ' + FONT; c.fillStyle = '#444'; c.fillText(String(d.place || d.special || '').slice(0, 60), 260, 205, W - 300);
    c.fillStyle = '#EFEFEF'; c.fillRect(40, 250, W - 80, 56); c.fillStyle = '#111'; c.font = '700 26px ' + FONT; c.textAlign = 'center'; c.fillText('Follow', W / 2, 287); c.textAlign = 'left';
    posts.forEach(function (p, i) {
      var x = (i % 3) * (tile + 4), y = head + Math.floor(i / 3) * (th + 4);
      var k = Math.max(tile / p.width, th / p.height), w = p.width * k, h = p.height * k;
      c.save(); c.beginPath(); c.rect(x, y, tile, th); c.clip(); c.drawImage(p, x + (tile - w) / 2, y + (th - h) / 2, w, h); c.restore();
    });
    return cv;
  }
  // Business cards printed and lying on a table: back card tilted behind, front card on top, soft shadows.
  function cardMockup(front, back, t) {
    var W = 1600, H = 1100, cv = document.createElement('canvas'); cv.width = W; cv.height = H; var c = cv.getContext('2d');
    var g = c.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#E9E1D6'); g.addColorStop(1, '#CFC3B3'); c.fillStyle = g; c.fillRect(0, 0, W, H);
    c.globalAlpha = 0.06; c.globalCompositeOperation = 'multiply'; c.fillStyle = c.createPattern(noise(), 'repeat'); c.fillRect(0, 0, W, H); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    function place(img, x, y, a, s) {
      c.save(); c.translate(x, y); c.rotate(a); var w = img.width * s, h = img.height * s;
      c.shadowColor = 'rgba(40,25,10,.35)'; c.shadowBlur = 40; c.shadowOffsetX = 14; c.shadowOffsetY = 24; c.fillStyle = '#fff'; c.fillRect(-w / 2, -h / 2, w, h);
      c.shadowColor = 'transparent'; c.drawImage(img, -w / 2, -h / 2, w, h);
      var sh = c.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2); sh.addColorStop(0, 'rgba(255,255,255,.18)'); sh.addColorStop(0.5, 'rgba(255,255,255,0)'); sh.addColorStop(1, 'rgba(0,0,0,.06)'); c.fillStyle = sh; c.fillRect(-w / 2, -h / 2, w, h);
      c.restore();
    }
    place(back, W * 0.6, H * 0.4, 0.12, 0.85);
    place(front, W * 0.42, H * 0.6, -0.08, 0.9);
    return cv;
  }
  // Seasonal packs: their own colours on one draft, the season's colours on the others, and a small seasonal mark.
  var SEASONS = {
    xmas: { re: /christmas|xmas|new year/i, themes: [{ name: 'Christmas red', bg: '#8B0000', accent: '#FFD166', light: '#FFF7EB' }, { name: 'Christmas green', bg: '#0F4D2E', accent: '#E9C46A', light: '#F4FAF6' }] },
    // Ramadan and Sallah are separate packs: a Ramadan design never says Eid Mubarak, and the other way round.
    ramadan: { re: /ramadan|iftar|suhoor/i, themes: [{ name: 'Ramadan night', bg: '#1B2A4A', accent: '#D4AF37', light: '#F7F5EE' }, { name: 'Ramadan lantern', bg: '#3B1F4A', accent: '#E9C46A', light: '#F8F4FA' }] },
    sallah: { re: /sallah|eid/i, themes: [{ name: 'Eid green', bg: '#0B5D3B', accent: '#E9C46A', light: '#F3FAF6' }, { name: 'Eid gold', bg: '#5C4A12', accent: '#F4D35E', light: '#FBF8EE' }] },
    easter: { re: /easter/i, themes: [{ name: 'Easter purple', bg: '#5B3F8F', accent: '#F7C948', light: '#FBF7FF' }, { name: 'Easter spring', bg: '#2F6B4F', accent: '#F4A7B9', light: '#F6FBF8' }] },
    independence: { re: /independence|october 1|1st october/i, themes: [{ name: 'Naija green', bg: '#008751', accent: '#E9C46A', light: '#F2FAF6' }, { name: 'Green & white', bg: '#0B3D2A', accent: '#7FD1A8', light: '#F2FAF6' }] },
  };
  function seasonOf(text) { if (/ramadan\s*&\s*sallah/i.test(String(text || ''))) return 'sallah'; for (var k in SEASONS) if (SEASONS[k].re.test(String(text || ''))) return k; return ''; }
  function seasonMark(c, W, H, k, t) {
    if (!k) return; var u = Math.min(W, H) / 1080; c.save();
    if (k === 'xmas') {
      c.strokeStyle = '#FFFFFF'; c.globalAlpha = 0.55; c.lineWidth = 3 * u; c.lineCap = 'round';
      [[0.08, 0.1, 26], [0.9, 0.16, 20], [0.85, 0.05, 14], [0.15, 0.24, 12], [0.93, 0.32, 10]].forEach(function (f) { var x = W * f[0], y = H * f[1], r = f[2] * u; for (var a = 0; a < 3; a++) { var an = a * Math.PI / 3; c.beginPath(); c.moveTo(x - Math.cos(an) * r, y - Math.sin(an) * r); c.lineTo(x + Math.cos(an) * r, y + Math.sin(an) * r); c.stroke(); } });
      c.globalAlpha = 1; var bx = W - 120 * u, by = 0; c.strokeStyle = t.accent; c.lineWidth = 2 * u; c.beginPath(); c.moveTo(bx, by); c.lineTo(bx, 70 * u); c.stroke();
      c.fillStyle = t.accent; c.beginPath(); c.arc(bx, 96 * u, 26 * u, 0, Math.PI * 2); c.fill(); c.fillRect(bx - 9 * u, 64 * u, 18 * u, 10 * u);
      c.fillStyle = 'rgba(255,255,255,.35)'; c.beginPath(); c.arc(bx - 9 * u, 88 * u, 7 * u, 0, Math.PI * 2); c.fill();
    } else if (k === 'sallah' || k === 'ramadan') {
      var mx = W - 120 * u, my = 120 * u, r = 54 * u; c.fillStyle = t.accent;
      c.save(); c.beginPath(); c.arc(mx, my, r, 0, Math.PI * 2); c.clip(); c.beginPath(); c.arc(mx, my, r, 0, Math.PI * 2); c.arc(mx + r * 0.42, my - r * 0.2, r * 0.86, 0, Math.PI * 2, true); c.fill('evenodd'); c.restore();
      [[mx - r * 1.5, my + r * 0.9, 12], [mx + r * 0.6, my + r * 1.4, 9], [mx - r * 2.2, my - r * 0.4, 7]].forEach(function (s) { c.beginPath(); for (var i = 0; i < 10; i++) { var a = -Math.PI / 2 + i * Math.PI / 5, rr = (i % 2 ? 0.42 : 1) * s[2] * u; c.lineTo(s[0] + rr * Math.cos(a), s[1] + rr * Math.sin(a)); } c.closePath(); c.fill(); });
    } else if (k === 'easter') {
      [[W - 110 * u, 110 * u, '#F4A7B9'], [W - 175 * u, 140 * u, t.accent], [W - 60 * u, 165 * u, '#9ED9C4']].forEach(function (e) { c.fillStyle = e[2]; c.beginPath(); c.ellipse(e[0], e[1], 26 * u, 34 * u, 0, 0, Math.PI * 2); c.fill(); c.strokeStyle = 'rgba(255,255,255,.8)'; c.lineWidth = 3 * u; c.beginPath(); c.moveTo(e[0] - 22 * u, e[1]); c.quadraticCurveTo(e[0], e[1] - 8 * u, e[0] + 22 * u, e[1]); c.stroke(); });
    } else if (k === 'independence') {
      var bw = 26 * u; c.fillStyle = '#008751'; c.fillRect(0, 0, bw, H); c.fillRect(W - bw, 0, bw, H); c.fillStyle = '#FFFFFF'; c.fillRect(bw, 0, 6 * u, H); c.fillRect(W - bw - 6 * u, 0, 6 * u, H);
    }
    c.restore();
  }
  // ---------- Quick preview for the public order form: 3 small drafts from what the customer typed ----------
  var prevCache = {};
  // Draws with fn(ctx) on cv while keeping the words apart: they are recorded (for the editor) instead of painted.
  function captureTexts(cv, fn) {
    var texts = [], pf = CanvasRenderingContext2D.prototype, oFill = pf.fillText, oStroke = pf.strokeText;
    var grab = function (kind) { return function (txt, x, y, maxW) {
      if (this.canvas !== cv) return (kind === 'fill' ? oFill : oStroke).apply(this, arguments);
      var m = this.getTransform(), fs = typeof this.fillStyle === 'string' ? this.fillStyle : null, ss = typeof this.strokeStyle === 'string' ? this.strokeStyle : null, last = texts[texts.length - 1];
      var rec = { text: String(txt), x: x, y: y, maxW: maxW, m: [m.a, m.b, m.c, m.d, m.e, m.f], font: this.font, align: this.textAlign, base: this.textBaseline, alpha: this.globalAlpha,
        fill: kind === 'fill' ? fs : null, stroke: kind === 'stroke' ? ss : null, lw: this.lineWidth, shadow: this.shadowBlur ? { c: this.shadowColor, b: this.shadowBlur, x: this.shadowOffsetX, y: this.shadowOffsetY } : null };
      if (last && last.text === rec.text && last.x === x && last.y === y && last.font === rec.font && String(last.m) === String(rec.m)) { if (rec.fill) last.fill = rec.fill; if (rec.stroke) { last.stroke = rec.stroke; last.lw = rec.lw; } return; }
      texts.push(rec);
    }; };
    pf.fillText = grab('fill'); pf.strokeText = grab('stroke');
    try { fn(cv.getContext('2d')); } finally { pf.fillText = oFill; pf.strokeText = oStroke; }
    return texts;
  }
  function previewDesigns(o, width) {
    o = o || {}; width = width || 300;
    // A social media pack is a set of separate posts (one per line), never a menu, however many lines they typed.
    // Invitations and greetings are never menus, however many lines they have (date, time, venue, dress code…).
    var mode = o.kind === 'card' ? 'card' : /social|monthly.*posts|invit|wedding|birthday|naming|burial|funeral|anniversary|graduation/i.test(o.service || '') ? 'promo' : (o.layout && LAYOUTS.some(function (L) { return L.name === o.layout; })) ? 'promo' : isMenu(parseMenu(o)) ? 'menu' : 'promo';
    var urls = (o.photos || []).filter(function (p) { return /\.(jpe?g|png|webp)(\?|$)/i.test(p.name || p.url || '') || /^blob:/.test(p.url || ''); }).slice(0, 6);
    return Promise.all([loadLookFonts()].concat(urls.map(function (p) {
      if (prevCache[p.url]) return prevCache[p.url];
      return (prevCache[p.url] = load(p.url).then(function (img) { return img ? enhance(img) : null; }));
    }))).then(function (res) {
      var imgs = res.slice(1), logoI = urls.findIndex(function (p) { return /logo/i.test(p.name || ''); });
      var logo = logoI >= 0 ? imgs[logoI] : null, photos = imgs.filter(function (x, i) { return x && i !== logoI; });
      var pnames = urls.filter(function (x, i) { return imgs[i] && i !== logoI; }).map(function (p) { return p.name || ''; });
      // The main picture fits the words ("10% off cakes" → the cake photo), not just the first upload.
      var mi = matchPhoto(photos, pnames, [o.words, (o.info || {}).sell].join(' '));
      if (mi > 0) { photos = [photos[mi]].concat(photos.filter(function (x, i) { return i !== mi; })); pnames = [pnames[mi]].concat(pnames.filter(function (x, i) { return i !== mi; })); }
      var g = guess(o), mp = parseMenu(o), cd = parseCard(o), inf = o.info || {};
      var d = { business: o.business || g.business, headline: g.headline, details: g.details, offer: g.offer, contact: g.contact,
        photo: photos[0] || null, photos: photos, logo: logo, logoWide: logo ? logo.width / logo.height > 1.3 : false,
        listTitle: mp.listTitle, items: mp.items.map(function (x) { return splitItem(x).name; }), descs: mp.items.map(function (x) { return splitItem(x).desc; }), note: mp.note, phones: mp.phones, socials: mp.socials, place: mp.place,
        menuPhotos: photos.map(function (img) { return { img: img, caption: '' }; }),
        name: cd.name, title: cd.title, email: cd.email, address: cd.address, tagline: cd.tagline, web: cd.web, cardSocials: cd.socials, cardPhones: cd.phones };
      var list = mode === 'menu' ? MENU_LAYOUTS : mode === 'card' ? CARD_PREVIEW : null;
      var looks = o.looks || suggestLooks([o.business, o.words, inf.sell, o.service].join(' ')), custom = themeFrom(o.colours), pt = custom ? null : photoTheme(photos[0]);
      // Sample book: a set layout, exact colours and fonts can be asked for (o.layout, o.theme {bg, accent, light}, o.fonts {head, body}).
      if (o.layout) { var pool = mode === 'menu' ? MENU_LAYOUTS : mode === 'card' ? CARD_PREVIEW : LAYOUTS, hit = pool.filter(function (L) { return L.name === o.layout; }); if (hit.length) list = hit; }
      list = list || promoList(looks);
      // A price from the list isn't an offer: it would sit on the menu as a lone badge ("₦25,000").
      if (mode === 'menu' && /^(from\s*)?\u20A6/i.test(d.offer || '')) d.offer = ''; d.contact = withPlace(d.contact, d.place, [d.headline, d.details].join('\n')); d.special = inf.sell || ''; d.services = (inf.sell || '').split(/,|\band\b/).map(function (x) { return x.trim(); }).filter(Boolean).slice(0, 4);
      var season = seasonOf(o.service), icon = o.icon || (/invit/i.test(o.service || '') ? 'heart' : iconsFor([o.business, o.words, inf.sell].join(' '))[0]);
      // Social media pack: each draft shows a different post from their list, so they see the set, not one post three times.
      var postUsed = [];
      var posts = /social/i.test(o.service || '') ? String(o.words || '').split(/\s*(?:post\s*\d+\s*[:\-–.]|\n)\s*/i).map(function (x) { return x.replace(/[.\s]+$/, '').trim(); }).filter(function (x) { return x.length > 2; }) : [];
      return list.map(function (L, i) {
        var look = lookByName(looks[i]), t = custom || (i === 0 && pt) || (look.theme ? Object.assign({ name: look.name }, look.theme) : THEMES[0]);
        // Seasonal packs: the first drafts use the season's colours; the last one is "your own colours" (when there are any).
        var ownT = custom || pt, seasonT = false;
        if (season && mode !== 'card') { if (i < list.length - 1 || !ownT) { t = SEASONS[season].themes[i % 2]; seasonT = true; } else t = Object.assign({}, ownT, { name: 'Your own colours' }); }
        if (o.theme) t = Object.assign({ name: look.name, light: '#F7F5F0' }, o.theme);
        var dd = d;
        if (posts.length > 1 && mode === 'promo') { var pg = guess({ words: posts[i % posts.length], business: d.business, info: inf }); dd = Object.assign({}, d, { headline: pg.headline, details: pg.details, offer: pg.offer || '', photo: (function () { var k = matchPhoto(photos, pnames, posts[i % posts.length], postUsed); if (k < 0) k = i % Math.max(1, photos.length); postUsed.push(k); return photos[k] || null; })() }); }
        var sz = SIZES[o.size] || SIZES.post, W = width, H = mode === 'card' ? Math.round(width * (CARD.h * 2 + 90) / CARD.w) : Math.round(width * sz.h / sz.w);
        var big = 2, cv = document.createElement('canvas'); cv.width = W * big; cv.height = H * big;
        var c = cv.getContext('2d'), F = FONT, S = SERIF, Hd = HEAD;
        FONT = look.font; SERIF = look.serif; HEAD = look.head || null;
        if (o.fonts) { FONT = SANS(o.fonts.body); SERIF = SER(o.fonts.head); HEAD = SER(o.fonts.head); }
        PHT = { t: t, icon: icon, label: false }; // quick previews show a picture for their trade, never the words "Your photo here"
        // Note each font family the design draws with (cards draw on their own canvases too), so its details can name them.
        var used = [], fd = window.CanvasRenderingContext2D && Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype, 'font');
        if (fd) Object.defineProperty(CanvasRenderingContext2D.prototype, 'font', { configurable: true, enumerable: fd.enumerable, get: function () { return fd.get.call(this); }, set: function (v) { fd.set.call(this, v); var f = String(v).replace(/^.*?[\d.]+px\s+/, '').split(',')[0].replace(/["']/g, '').trim(); if (f && used.indexOf(f) < 0) used.push(f); } });
        // Editor templates (o.split): the words are kept apart as editable text instead of being painted on.
        var texts = null, pf = CanvasRenderingContext2D.prototype, oFill = pf.fillText, oStroke = pf.strokeText;
        if (o.split) {
          texts = [];
          var grab = function (kind) { return function (txt, x, y, maxW) {
            if (this.canvas !== cv) return (kind === 'fill' ? oFill : oStroke).apply(this, arguments);
            var m = this.getTransform(), fs = typeof this.fillStyle === 'string' ? this.fillStyle : null, ss = typeof this.strokeStyle === 'string' ? this.strokeStyle : null, last = texts[texts.length - 1];
            var rec = { text: String(txt), x: x, y: y, maxW: maxW, m: [m.a, m.b, m.c, m.d, m.e, m.f], font: this.font, align: this.textAlign, base: this.textBaseline, alpha: this.globalAlpha,
              fill: kind === 'fill' ? fs : null, stroke: kind === 'stroke' ? ss : null, lw: this.lineWidth, shadow: this.shadowBlur ? { c: this.shadowColor, b: this.shadowBlur, x: this.shadowOffsetX, y: this.shadowOffsetY } : null };
            // An outlined word is drawn twice (stroke then fill, or fill then stroke): keep it as one text.
            if (last && last.text === rec.text && last.x === x && last.y === y && last.font === rec.font && String(last.m) === String(rec.m)) { if (rec.fill) last.fill = rec.fill; if (rec.stroke) { last.stroke = rec.stroke; last.lw = rec.lw; } return; }
            texts.push(rec);
          }; };
          pf.fillText = grab('fill'); pf.strokeText = grab('stroke');
        }
        try {
          L.draw(c, cv.width, cv.height, dd, t);
          if (mode !== 'card') { texture(c, cv.width, cv.height, look.tex); deco(c, cv.width, cv.height, look.deco, t); seasonMark(c, cv.width, cv.height, season, t); }
        } finally { FONT = F; SERIF = S; HEAD = Hd; PHT = null; if (fd) Object.defineProperty(CanvasRenderingContext2D.prototype, 'font', fd); pf.fillText = oFill; pf.strokeText = oStroke; }
        if (texts) cv.texts = texts;
        // "Preview" mark, so it isn't used as the finished design (left off only for our own sample book)
        // A small PREVIEW sash in the top corner (website previews), so the design itself stays clear; mark: 'center' for the old big stamp.
        if (!o.noMark && o.mark !== 'center') { var sw = cv.width, sz = Math.round(sw * 0.034), off = sw * 0.13, left = mode === 'card'; c.save(); c.translate(left ? off * 0.72 : sw - off * 0.72, off * 0.72); c.rotate(left ? -Math.PI / 4 : Math.PI / 4);
          c.fillStyle = 'rgba(17,24,39,.78)'; c.fillRect(-sw * 0.3, -sz * 0.95, sw * 0.6, sz * 1.9); c.fillStyle = '#FFFFFF'; c.font = '800 ' + sz + 'px Inter, Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
          c.fillText('PREVIEW', 0, 0); c.restore(); }
        else if (!o.noMark) { c.save(); c.translate(cv.width / 2, cv.height / 2); c.rotate(-0.5); c.globalAlpha = 0.16; c.fillStyle = '#FFFFFF'; c.strokeStyle = '#000000'; c.lineWidth = 2;
        c.font = '900 ' + Math.round(cv.width * 0.12) + 'px Inter, Arial, sans-serif'; c.textAlign = 'center'; c.strokeText('PREVIEW', 0, 0); c.fillText('PREVIEW', 0, 0); c.restore(); }
        // What was drawn, in words (for the sample book and anyone checking a design without seeing it)
        var fam = function (f) { return String(f || '').split(',')[0].replace(/["']/g, '').trim(); };
        cv.meta = { layout: L.name, look: mode === 'card' ? '' : (season ? t.name : look.name), colours: { main: t.bg, accent: t.accent, light: t.light || '' },
          fonts: mode === 'card' ? used.slice(0, 4) : o.fonts ? [o.fonts.head, o.fonts.body] : [fam(look.head || look.serif), fam(look.font)].filter(function (x, k, a) { return x && a.indexOf(x) === k; }),
          text: mode === 'menu' ? [dd.business, dd.listTitle].concat(dd.items.map(function (x, k) { return x + (dd.descs[k] ? ' – ' + dd.descs[k] : ''); }), [dd.note, (dd.phones || []).join(', '), (dd.socials || []).join(', '), dd.place]).filter(Boolean)
            : mode === 'card' ? [dd.name, dd.title, dd.business, (dd.cardPhones || dd.phones || []).join(', '), dd.email, dd.web, (dd.cardSocials || []).join(', '), dd.address, dd.special].filter(Boolean)
            : [dd.business, dd.headline, dd.details, dd.offer, dd.contact].filter(Boolean) };
        cv.title = (mode === 'card' ? L.name : L.name + ' · ' + (season ? t.name : look.name)) + (posts.length > 1 && mode === 'promo' ? ' (post ' + (i % posts.length + 1) + ')' : '');
        return cv;
      });
    });
  }

  // ---------- Monogram logos (instant, no AI): the business initials in 6 classic styles ----------
  // Fonts are put inside each SVG, so the PNG download and any phone show them the same.
  var MONO_FONTS = { 'Playfair Display|900': 'playfair-display-latin-900-normal', 'Playfair Display|700': 'playfair-display-latin-700-normal', 'Great Vibes|400': 'great-vibes-latin-400-normal',
    'Bebas Neue|400': 'bebas-neue-latin-400-normal', 'DM Serif Display|400': 'dm-serif-display-latin-400-normal', 'Montserrat|500': 'montserrat-latin-500-normal', 'Montserrat|800': 'montserrat-latin-800-normal',
    'Cinzel|600': 'cinzel-latin-600-normal', 'Cormorant Garamond|600': 'cormorant-garamond-latin-600-normal', 'Cormorant Garamond|500': 'cormorant-garamond-latin-500-normal' };
  var fontData = {};
  function fontB64(key) {
    if (fontData[key]) return fontData[key];
    return (fontData[key] = fetch('/assets/fonts/looks/' + MONO_FONTS[key] + '.woff2').then(function (r) { return r.arrayBuffer(); }).then(function (buf) {
      var b = '', a = new Uint8Array(buf); for (var i = 0; i < a.length; i += 0x8000) b += String.fromCharCode.apply(null, a.subarray(i, i + 0x8000)); return btoa(b);
    }));
  }
  var GENERIC = /^(the|and|&|of|global|limited|ltd|ltd\.|ventures?|enterprises?|nig|nigeria|co|company|int'?l|international|more)$/i;
  function initialsOf(name) {
    var words = String(name || '').replace(/[^A-Za-z0-9&' ]+/g, ' ').trim().split(/\s+/).filter(Boolean);
    var key = words.filter(function (w) { return !GENERIC.test(w); });
    if (!key.length) key = words;
    var s = key.slice(0, 2).map(function (w) { return w.charAt(0).toUpperCase(); }).join('');
    return s || 'A';
  }
  function esc(t) { return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  var mctx = document.createElement('canvas').getContext('2d');
  function measure(text, fam, wt, size, ls) { mctx.font = wt + ' ' + size + 'px "' + fam + '"'; return mctx.measureText(text).width + (ls || 0) * Math.max(0, text.length - 1); }
  function fitSize(text, fam, wt, size, maxW, ls) { while (size > 10 && measure(text, fam, wt, size, ls * size) > maxW) size -= 1; return size; }
  // A <text> that keeps fitting its width when the name is edited later (see logoSvg).
  function txt(id, text, x, y, fam, wt, size, maxW, fill, opts) {
    opts = opts || {}; var ls = opts.ls || 0, up = opts.upper ? String(text).toUpperCase() : String(text);
    var s = fitSize(up, fam, wt, size, maxW, ls);
    return '<text' + (id ? ' id="' + id + '"' : '') + ' x="' + x + '" y="' + y + '" text-anchor="' + (opts.anchor || 'middle') + '" font-family="\'' + fam + '\', serif" font-weight="' + wt + '" font-size="' + s + '"' +
      (ls ? ' letter-spacing="' + (ls * s).toFixed(1) + '"' : '') + ' fill="' + fill + '" data-maxw="' + maxW + '" data-size="' + size + '" data-ls="' + ls + '"' + (opts.upper ? ' data-case="upper"' : '') + '>' + esc(up) + '</text>';
  }
  // ---- More styles: luxury crest, circle stamp, elegant overlap, swoosh initial, script signature, arc seal, star badge ----
  function n1(v) { return Math.round(v * 10) / 10; }
  function laurel(cx, cy, R, a0, a1, count, size, fill) {
    var out = '';
    for (var i = 0; i < count; i++) {
      var a = (a0 + (a1 - a0) * i / (count - 1)) * Math.PI / 180, x = cx + R * Math.cos(a), y = cy + R * Math.sin(a);
      var tang = a * 180 / Math.PI + (a1 > a0 ? 90 : -90), s = size * (0.7 + 0.3 * Math.sin(Math.PI * i / (count - 1)));
      out += '<ellipse cx="' + n1(x) + '" cy="' + n1(y) + '" rx="' + n1(s) + '" ry="' + n1(s * 0.38) + '" fill="' + fill + '" transform="rotate(' + n1(tang - 35) + ' ' + n1(x) + ' ' + n1(y) + ') translate(' + n1(s * 0.8) + ' 0)"/>';
      out += '<ellipse cx="' + n1(x) + '" cy="' + n1(y) + '" rx="' + n1(s) + '" ry="' + n1(s * 0.38) + '" fill="' + fill + '" transform="rotate(' + n1(tang + 35) + ' ' + n1(x) + ' ' + n1(y) + ') translate(' + n1(s * 0.8) + ' 0)"/>';
    }
    return out + '<path d="M' + n1(cx + R * Math.cos(a0 * Math.PI / 180)) + ' ' + n1(cy + R * Math.sin(a0 * Math.PI / 180)) + ' A' + R + ' ' + R + ' 0 0 ' + (a1 > a0 ? 1 : 0) + ' ' + n1(cx + R * Math.cos(a1 * Math.PI / 180)) + ' ' + n1(cy + R * Math.sin(a1 * Math.PI / 180)) + '" fill="none" stroke="' + fill + '" stroke-width="2.5"/>';
  }
  function crown(cx, y, w, fill) {
    var h = w * 0.55;
    return '<path d="M' + (cx - w / 2) + ' ' + (y + h) + ' L' + (cx - w / 2) + ' ' + (y + h * 0.3) + ' L' + (cx - w / 4) + ' ' + (y + h * 0.62) + ' L' + cx + ' ' + y + ' L' + (cx + w / 4) + ' ' + (y + h * 0.62) + ' L' + (cx + w / 2) + ' ' + (y + h * 0.3) + ' L' + (cx + w / 2) + ' ' + (y + h) + ' Z" fill="' + fill + '"/>' +
      '<rect x="' + (cx - w / 2) + '" y="' + (y + h + 3) + '" width="' + w + '" height="' + (h * 0.22) + '" fill="' + fill + '"/>' +
      [-w / 2, 0, w / 2].map(function (dx, k) { return '<circle cx="' + (cx + dx) + '" cy="' + (k === 1 ? y - 4 : y + h * 0.3 - 4) + '" r="' + (w * 0.07) + '" fill="' + fill + '"/>'; }).join('');
  }
  // A scroll flourish: drawn for the right side, mirrored for the left.
  function flourish(cx, y, len, fill, mirror) {
    var d = 'M0 0 C' + len * 0.3 + ' ' + (-len * 0.22) + ' ' + len * 0.55 + ' ' + len * 0.2 + ' ' + len * 0.8 + ' 0 C' + len * 0.95 + ' ' + (-len * 0.12) + ' ' + len * 0.86 + ' ' + (-len * 0.3) + ' ' + len * 0.74 + ' ' + (-len * 0.2) +
      ' C' + len * 0.66 + ' ' + (-len * 0.12) + ' ' + len * 0.74 + ' ' + (-len * 0.02) + ' ' + len * 0.82 + ' ' + (-len * 0.08);
    return '<path d="' + d + '" fill="none" stroke="' + fill + '" stroke-width="3" stroke-linecap="round" transform="translate(' + cx + ' ' + y + ')' + (mirror ? ' scale(-1 1)' : '') + '"/>' +
      '<circle cx="0" cy="0" r="3.5" fill="' + fill + '" transform="translate(' + cx + ' ' + y + ')"/>';
  }
  // Text around a circle: top (reads left to right over the top) or bottom (reads left to right under).
  function arcText(id, text, cx, cy, r, top, fam, wt, size, fill, ls, upper) {
    var up = upper ? String(text).toUpperCase() : String(text), pathId = 'arc-' + Math.random().toString(36).slice(2, 8);
    var len = Math.PI * r * 0.92, s = fitSize(up, fam, wt, size, len, ls);
    var d = top ? 'M' + (cx - r) + ' ' + cy + ' A' + r + ' ' + r + ' 0 0 1 ' + (cx + r) + ' ' + cy : 'M' + (cx - r) + ' ' + cy + ' A' + r + ' ' + r + ' 0 0 0 ' + (cx + r) + ' ' + cy;
    return '<path id="' + pathId + '" d="' + d + '" fill="none"/><text text-anchor="middle"><textPath' + (id ? ' id="' + id + '"' : '') + ' href="#' + pathId + '" startOffset="50%" font-family="\'' + fam + '\', serif" font-weight="' + wt + '" font-size="' + s + '" letter-spacing="' + (ls * s).toFixed(1) + '" fill="' + fill + '" data-maxw="' + n1(len) + '" data-size="' + size + '" data-ls="' + ls + '"' + (upper ? ' data-case="upper"' : '') + '>' + esc(up) + '</textPath></text>';
  }
  function star(x, y, r, fill) { var p = ''; for (var i = 0; i < 10; i++) { var a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.42 : r; p += (i ? 'L' : 'M') + n1(x + rr * Math.cos(a)) + ' ' + n1(y + rr * Math.sin(a)); } return '<path d="' + p + 'Z" fill="' + fill + '"/>'; }
  // ---------- Line icons for icon logos (100×100 box). s: drawn solid (filled) rather than as a line. ----------
  var LOGO_ICONS = {
    cake: { d: 'M20 88 H80 M24 88 V62 H76 V88 M30 62 V44 H70 V62 M24 72 C34 78 42 66 50 72 C58 78 66 66 76 72 M50 44 V32 M50 20 C45 26 46 31 50 32 C54 31 55 26 50 20' },
    bottle: { d: 'M38 10 H62 V24 H38 Z M44 24 V34 M56 24 V34 M30 34 H70 Q78 34 78 42 V82 Q78 90 70 90 H30 Q22 90 22 82 V42 Q22 34 30 34 Z M36 58 H64' },
    leaf: { d: 'M20 80 C20 40 45 18 82 18 C82 55 60 80 20 80 Z M20 80 C40 60 55 45 70 32' },
    house: { d: 'M12 50 L50 16 L88 50 M24 40 V86 H76 V40 M42 86 V62 H58 V86' },
    food: { d: 'M30 12 V40 M22 12 V34 C22 42 38 42 38 34 V12 M30 40 V88 M68 88 V12 C56 20 54 40 58 52 H68' },
    scissors: { d: 'M22 70 a12 12 0 1 0 24 0 a12 12 0 1 0 -24 0 M54 70 a12 12 0 1 0 24 0 a12 12 0 1 0 -24 0 M42 60 L70 14 M58 60 L30 14' },
    crown: { d: 'M14 74 L20 30 L38 52 L50 20 L62 52 L80 30 L86 74 Z M18 86 H82', s: 1 },
    drop: { d: 'M50 10 C50 10 20 46 20 64 A30 30 0 0 0 80 64 C80 46 50 10 50 10 Z M36 64 A14 14 0 0 0 50 78' },
    flame: { d: 'M50 8 C58 28 76 40 76 62 A26 26 0 0 1 24 62 C24 48 34 40 36 28 C42 38 44 44 50 46 C54 36 52 22 50 8 Z', s: 1 },
    book: { d: 'M50 26 C40 18 24 16 12 20 V82 C24 78 40 80 50 88 C60 80 76 78 88 82 V20 C76 16 60 18 50 26 Z M50 26 V88' },
    health: { d: 'M40 14 H60 V40 H86 V60 H60 V86 H40 V60 H14 V40 H40 Z', s: 1 },
    cart: { d: 'M8 18 H22 L32 66 H78 L88 32 H26 M32 84 a6 6 0 1 0 12 0 a6 6 0 1 0 -12 0 M66 84 a6 6 0 1 0 12 0 a6 6 0 1 0 -12 0' },
    hanger: { d: 'M50 36 V30 A9 9 0 1 1 59 21 M50 36 L10 66 Q5 73 14 73 H86 Q95 73 90 66 Z' },
    camera: { d: 'M14 32 H32 L38 22 H62 L68 32 H86 V80 H14 Z M36 56 a14 14 0 1 0 28 0 a14 14 0 1 0 -28 0' },
    lotus: { d: 'M50 18 C63 33 63 58 50 74 C37 58 37 33 50 18 Z M50 74 C34 72 20 60 16 42 C30 42 42 52 50 74 M50 74 C66 72 80 60 84 42 C70 42 58 52 50 74 M22 86 H78' },
    hotel: { d: 'M22 88 V16 H78 V88 M14 88 H86 M34 30 H44 M56 30 H66 M34 46 H44 M56 46 H66 M34 62 H44 M56 62 H66 M44 88 V76 H56 V88' },
    cross: { d: 'M50 8 V92 M26 32 H74' },
    bolt: { d: 'M56 6 L22 56 H48 L42 94 L78 40 H52 Z', s: 1 },
    heart: { d: 'M50 84 C20 62 10 46 18 30 C26 16 44 18 50 32 C56 18 74 16 82 30 C90 46 80 62 50 84 Z', s: 1 },
    sparkle: { d: 'M50 8 C54 38 62 46 92 50 C62 54 54 62 50 92 C46 62 38 54 8 50 C38 46 46 38 50 8 Z', s: 1 },
    cup: { d: 'M20 30 H70 V58 A22 22 0 0 1 48 80 H42 A22 22 0 0 1 20 58 Z M70 38 H78 A10 10 0 0 1 78 58 H70 M16 90 H74 M36 10 C32 16 40 18 36 24 M50 10 C46 16 54 18 50 24' },
    car: { d: 'M10 64 V52 L22 48 L34 28 H66 L80 48 L90 52 V64 Z M22 64 a9 9 0 1 0 18 0 a9 9 0 1 0 -18 0 M60 64 a9 9 0 1 0 18 0 a9 9 0 1 0 -18 0 M36 30 L30 48 H72 L64 30' },
  };
  var ICON_WORDS = [
    ['bottle', /perfume|scent|fragrance|oud|cologne|body spray|mist/], ['cake', /cake|bak(e|ery)|pastr|cupcake|dessert|treat|confection|doughnut|chin/],
    ['food', /food|kitchen|restaurant|eatery|catering|chop|grill|suya|rice|cuisine|chef|buka|meal|snack|bistro/], ['cup', /coffee|cafe|tea|drink|juice|smoothie|zobo|parfait|lounge|bar\b/],
    ['house', /estate|property|properties|realty|real estate|homes?\b|housing|rent|apartment|construction|builder/], ['hotel', /hotel|suites|short.?let|lodge|inn\b|resort|guest/],
    ['scissors', /salon|barb|hair|tailor|stitch|sew|fashion design/], ['hanger', /boutique|fashion|cloth|wear|apparel|outfit|fabric|ankara|thrift/],
    ['lotus', /spa|beauty|makeup|skin|cosmetic|wellness|nail|lash|glow/], ['health', /clinic|hospital|pharma|medic|health|care\b|diagnos|laborator|dental/],
    ['cross', /church|ministr|chapel|gospel|cathedral|assembly/], ['book', /school|academy|college|tutor|education|learning|lesson|books?\b|institute/],
    ['drop', /water|oil|lubricant|laundry|clean|wash|plumb/], ['flame', /gas|lpg|fuel|petrol|energy|grill/], ['bolt', /electric|power|solar|inverter|tech|digital|gadget|phone|computer|network/],
    ['cart', /store|shop|mart|supermarket|mall|market|retail|wholesale|provision/], ['camera', /photo|studio|media|film|video|print/], ['car', /auto|car\b|cars|motor|garage|mechanic|logistics|haulage|transport|ride/],
    ['leaf', /farm|agro|organic|natural|herbal|garden|green|plant|fresh/], ['crown', /royal|luxury|king|queen|empire|regal|prestige|premium/], ['heart', /love|gift|charity|foundation|wedding|event|care/],
  ];
  function iconsFor(text) {
    text = String(text || '').toLowerCase(); var out = [];
    ICON_WORDS.forEach(function (w) { if (w[1].test(text) && out.indexOf(w[0]) === -1) out.push(w[0]); });
    ['sparkle', 'crown', 'leaf'].forEach(function (k) { if (out.length < 2 && out.indexOf(k) === -1) out.push(k); });
    return out;
  }
  // The icon at (x, y) (top-left), size px, in colour col. solid: filled; otherwise a clean line icon.
  function iconSvg(k, x, y, size, col, forceSolid) {
    var ic = LOGO_ICONS[k] || LOGO_ICONS.sparkle, s = size / 100, solid = forceSolid || ic.s;
    return '<g transform="translate(' + n1(x) + ' ' + n1(y) + ') scale(' + n1(s * 1000) / 1000 + ')"><path d="' + ic.d + '" fill="' + (solid ? col : 'none') + '" stroke="' + col + '" stroke-width="' + (solid ? 2 : 6) + '" stroke-linecap="round" stroke-linejoin="round" fill-rule="evenodd"/></g>';
  }
  function mixHex(a, b, k) {
    var p = function (h) { h = h.replace('#', ''); if (h.length === 3) h = h.replace(/./g, '$&$&'); return [0, 2, 4].map(function (i) { return parseInt(h.substr(i, 2), 16); }); };
    var x = p(a), y = p(b); return '#' + x.map(function (v, i) { return ('0' + Math.round(v + (y[i] - v) * k).toString(16)).slice(-2); }).join('');
  }
  function monoLogos(name, tag, what, P, A) {
    name = String(name || '').trim(); tag = String(tag || '').trim(); what = (String(what || '') + ' ' + name).toLowerCase(); P = P.toLowerCase(); A = A.toLowerCase(); var K = '#fefefd'; // K = "paper": white on light, the main colour on dark
    var ini = initialsOf(name), one = ini.charAt(0), two = ini.charAt(1) || '';
    var shape = /perfume|scent|fragrance|oud|cologne|spray|mist/.test(what) ? 'bottle' : /school|church|ministry|law|legal|academy|college|security|insurance|estate|property/.test(what) ? 'shield' : 'circle';
    var tagT = function (y, maxW, x, anchor) { return tag ? txt('tagline', tag, x || 300, y, 'Montserrat', 500, 20, maxW || 420, P, { ls: 0.18, upper: true, anchor: anchor }) : ''; };
    var out = [];
    // 1. Emblem: the initials inside a shape that suits the business (a perfume bottle, a crest, or a round seal)
    var em = '', cy = 135;
    if (shape === 'bottle') em = '<rect x="262" y="14" width="76" height="34" rx="6" fill="' + A + '"/><rect x="284" y="48" width="32" height="22" fill="' + A + '"/><rect x="214" y="70" width="172" height="160" rx="26" fill="' + P + '"/><rect x="224" y="80" width="152" height="140" rx="20" fill="none" stroke="' + A + '" stroke-width="3"/>';
    else if (shape === 'shield') em = '<path d="M300 18 L392 46 L392 132 C392 190 352 222 300 244 C248 222 208 190 208 132 L208 46 Z" fill="' + P + '"/><path d="M300 32 L378 56 L378 132 C378 182 344 210 300 229 C256 210 222 182 222 132 L222 56 Z" fill="none" stroke="' + A + '" stroke-width="3"/>';
    else em = '<circle cx="300" cy="128" r="108" fill="' + P + '"/><circle cx="300" cy="128" r="96" fill="none" stroke="' + A + '" stroke-width="3"/>';
    if (shape === 'bottle') cy = 150;
    out.push({ name: shape === 'bottle' ? 'Bottle monogram' : shape === 'shield' ? 'Crest monogram' : 'Round seal', fonts: ['Playfair Display|900', 'Montserrat|500'],
      body: em + txt('', ini, 300, cy + 38, 'Playfair Display', 900, 104, shape === 'bottle' ? 140 : 132, A, { ls: 0.02 }) + txt('name', name, 300, 300, 'Playfair Display', 900, 50, 540, P, { upper: true, ls: 0.04 }) + tagT(340) });
    // 2. Interlocked letters: the two initials overlapping, the second in the accent colour, cut out with a thin gap
    out.push({ name: 'Interlocked letters', fonts: ['Playfair Display|900', 'Montserrat|500'],
      body: (two ? '<text x="252" y="214" text-anchor="middle" font-family="\'Playfair Display\', serif" font-weight="900" font-size="220" fill="' + P + '">' + esc(one) + '</text>' +
        '<text x="352" y="214" text-anchor="middle" font-family="\'Playfair Display\', serif" font-weight="900" font-size="220" fill="' + A + '" opacity="0.95">' + esc(two) + '</text>'
        : '<text x="300" y="214" text-anchor="middle" font-family="\'Playfair Display\', serif" font-weight="900" font-size="230" fill="' + P + '">' + esc(one) + '</text><rect x="240" y="226" width="120" height="6" fill="' + A + '"/>') +
        txt('name', name, 300, 298, 'Montserrat', 800, 40, 540, P, { upper: true, ls: 0.12 }) + tagT(338) });
    // 3. Seal beside the name
    out.push({ name: 'Seal and name', fonts: ['DM Serif Display|400', 'Montserrat|500'],
      body: '<circle cx="122" cy="200" r="104" fill="none" stroke="' + A + '" stroke-width="6"/><circle cx="122" cy="200" r="90" fill="' + P + '"/>' + txt('', ini, 122, 232, 'DM Serif Display', 400, 96, 136, A) +
        '<rect x="252" y="200" width="70" height="5" fill="' + A + '"/>' + txt('name', name, 252, 184, 'DM Serif Display', 400, 72, 330, P, { anchor: 'start' }) + (tag ? txt('tagline', tag, 252, 246, 'Montserrat', 500, 20, 330, P, { ls: 0.16, upper: true, anchor: 'start' }) : '') });
    // 4. Script initial with the name across it
    out.push({ name: 'Script initial', fonts: ['Great Vibes|400', 'Playfair Display|700', 'Montserrat|500'],
      body: '<text x="292" y="200" text-anchor="middle" font-family="\'Great Vibes\', cursive" font-size="200" fill="' + A + '">' + esc(one) + '</text>' +
        txt('name', name, 300, 300, 'Playfair Display', 700, 50, 500, P, { upper: true, ls: 0.06 }) + tagT(342) });
    // 5. Bold block beside the name
    out.push({ name: 'Bold block', fonts: ['Bebas Neue|400', 'Montserrat|500'],
      body: '<rect x="36" y="110" width="180" height="180" rx="22" fill="' + P + '"/><rect x="36" y="262" width="180" height="28" rx="0" fill="' + A + '"/>' + txt('', ini, 126, 250, 'Bebas Neue', 400, 150, 150, A, { ls: 0.02 }) +
        txt('name', name, 240, 222, 'Bebas Neue', 400, 92, 330, P, { anchor: 'start', ls: 0.03 }) + (tag ? txt('tagline', tag, 242, 262, 'Montserrat', 500, 18, 330, P, { ls: 0.16, upper: true, anchor: 'start' }) : '') });
    // 6. Diamond frame
    out.push({ name: 'Diamond frame', fonts: ['DM Serif Display|400', 'Montserrat|500'],
      body: '<rect x="225" y="38" width="150" height="150" fill="none" stroke="' + A + '" stroke-width="5" transform="rotate(45 300 113)"/><rect x="243" y="56" width="114" height="114" fill="' + P + '" transform="rotate(45 300 113)"/>' +
        txt('', ini, 300, 140, 'DM Serif Display', 400, 74, 110, A) + '<line x1="120" y1="262" x2="200" y2="262" stroke="' + A + '" stroke-width="3"/><line x1="400" y1="262" x2="480" y2="262" stroke="' + A + '" stroke-width="3"/>' +
        txt('name', name, 300, 312, 'DM Serif Display', 400, 54, 520, P, { upper: true, ls: 0.08 }) + tagT(352) });
    var two2 = ini.length > 1 ? ini : one;
    // 7. Luxury crest: crown, laurel wreath round the initials, scroll flourishes, rules, name in spaced capitals
    out.push({ name: 'Luxury crest', fonts: ['Cinzel|600', 'Cormorant Garamond|600', 'Montserrat|500'],
      body: crown(300, 22, 34, A) + laurel(300, 124, 70, 110, 250, 9, 14, A) + laurel(300, 124, 70, 70, -70, 9, 14, A) +
        txt('', two2, 300, 146, 'Cormorant Garamond', 600, 70, 104, A) +
        flourish(386, 176, 110, A) + flourish(214, 176, 110, A, true) +
        '<rect x="110" y="210" width="380" height="2.5" fill="' + A + '"/><rect x="110" y="216" width="380" height="1" fill="' + A + '"/>' +
        txt('name', name, 300, 264, 'Cinzel', 600, 46, 520, A, { upper: true, ls: 0.16 }) +
        (tag ? txt('tagline', tag, 300, 296, 'Montserrat', 500, 19, 400, A, { upper: true, ls: 0.22 }) : '') +
        '<rect x="200" y="' + (tag ? 312 : 284) + '" width="200" height="1.5" fill="' + A + '"/>' + flourish(300, tag ? 340 : 312, 90, A) + flourish(300, tag ? 340 : 312, 90, A, true) });
    // 8. Circle stamp: the name round a double ring, the initials in the middle
    out.push({ name: 'Circle stamp', fonts: ['Cormorant Garamond|500', 'Montserrat|500'],
      body: '<circle cx="300" cy="200" r="178" fill="none" stroke="' + P + '" stroke-width="2.5"/><circle cx="300" cy="200" r="118" fill="none" stroke="' + P + '" stroke-width="1.5"/>' +
        arcText('name', name, 300, 200, 148, true, 'Montserrat', 500, 30, P, 0.3, true) + arcText('', tag || name, 300, 200, 160, false, 'Montserrat', 500, 30, P, 0.3, true) +
        '<circle cx="152" cy="200" r="4" fill="' + A + '"/><circle cx="448" cy="200" r="4" fill="' + A + '"/>' +
        '<text x="' + (two ? 282 : 300) + '" y="218" text-anchor="middle" font-family="\'Cormorant Garamond\', serif" font-weight="500" font-size="120" fill="' + P + '">' + esc(one) + '</text>' +
        (two ? '<text x="322" y="262" text-anchor="middle" font-family="\'Cormorant Garamond\', serif" font-weight="500" font-size="120" fill="' + A + '">' + esc(two) + '</text>' : '') });
    // 9. Elegant overlap: two tall thin letters overlapping, name in small spaced capitals
    out.push({ name: 'Elegant overlap', fonts: ['Cormorant Garamond|500', 'Montserrat|500'],
      body: '<text x="' + (two ? 270 : 300) + '" y="220" text-anchor="middle" font-family="\'Cormorant Garamond\', serif" font-weight="500" font-size="240" fill="' + P + '">' + esc(one) + '</text>' +
        (two ? '<text x="330" y="220" text-anchor="middle" font-family="\'Cormorant Garamond\', serif" font-weight="500" font-size="240" fill="' + A + '" opacity="0.95">' + esc(two) + '</text>' : '') +
        txt('name', name, 300, 300, 'Montserrat', 500, 30, 500, P, { upper: true, ls: 0.3 }) + (tag ? txt('tagline', tag, 300, 336, 'Montserrat', 500, 16, 360, A, { upper: true, ls: 0.3 }) : '') });
    // 10. Swoosh initial: a ring with a gap, a big serif initial and two swooshes through it
    out.push({ name: 'Swoosh initial', fonts: ['Playfair Display|700', 'Montserrat|500'],
      body: '<path d="M366 52 A100 100 0 1 0 392 150" fill="none" stroke="' + A + '" stroke-width="7" stroke-linecap="round"/>' +
        '<text x="300" y="186" text-anchor="middle" font-family="\'Playfair Display\', serif" font-weight="700" font-size="150" fill="' + P + '" stroke="' + K + '" stroke-width="8" paint-order="stroke" stroke-linejoin="round">' + esc(one) + '</text>' +
        '<path d="M160 196 C240 148 330 156 450 132 C360 168 260 178 160 196 Z" fill="' + A + '"/><path d="M190 214 C260 188 340 188 430 164 C350 198 270 204 190 214 Z" fill="' + A + '" opacity="0.7"/>' +
        txt('name', name, 300, 292, 'Montserrat', 800, 40, 520, P, { upper: true, ls: 0.14 }) + tagT(330) });
    // 11. Script signature: the name in flowing script with a small sparkle, tagline in spaced capitals
    out.push({ name: 'Script signature', fonts: ['Great Vibes|400', 'Montserrat|500'],
      body: star(300, 92, 16, A) + star(272, 108, 7, A) + star(328, 108, 7, A) +
        txt('name', name, 300, 222, 'Great Vibes', 400, 104, 540, P) +
        '<rect x="230" y="252" width="140" height="2" fill="' + A + '"/>' + (tag ? txt('tagline', tag, 300, 292, 'Montserrat', 500, 20, 460, P, { upper: true, ls: 0.3 }) : '') });
    // 12. Arc seal: initials in a thin ring with the name round the top and fine waves at the bottom
    var waves = ''; for (var wv = 0; wv < 6; wv++) waves += '<path d="M200 ' + (296 + wv * 6) + ' C250 ' + (276 + wv * 6) + ' 300 ' + (316 + wv * 6) + ' 400 ' + (290 + wv * 6) + '" fill="none" stroke="' + A + '" stroke-width="1.6" opacity="' + (1 - wv * 0.12) + '"/>';
    out.push({ name: 'Arc seal', fonts: ['Cormorant Garamond|600', 'Montserrat|500'],
      body: '<defs><clipPath id="arcseal-clip"><circle cx="300" cy="200" r="146"/></clipPath></defs><circle cx="300" cy="200" r="150" fill="none" stroke="' + A + '" stroke-width="3"/>' + arcText('name', name, 300, 200, 124, true, 'Montserrat', 500, 26, P, 0.3, true) +
        txt('', ini, 300, 238, 'Cormorant Garamond', 600, 120, 200, A, { ls: -0.02 }) + '<g clip-path="url(#arcseal-clip)">' + waves + '</g>' });
    // 13. Star badge: a thick ring with the name on top, tagline below, stars at the sides, initial in the middle
    out.push({ name: 'Star badge', fonts: ['Cinzel|600', 'Montserrat|800'],
      body: '<circle cx="300" cy="200" r="186" fill="' + P + '"/><circle cx="300" cy="200" r="178" fill="none" stroke="' + A + '" stroke-width="3"/><circle cx="300" cy="200" r="126" fill="' + K + '"/><circle cx="300" cy="200" r="120" fill="none" stroke="' + A + '" stroke-width="2"/>' +
        arcText('name', name, 300, 200, 146, true, 'Cinzel', 600, 34, A, 0.12, true) + (tag ? arcText('tagline', tag, 300, 200, 162, false, 'Cinzel', 600, 24, A, 0.2, true) : star(300, 356, 9, A) + star(270, 350, 6, A) + star(330, 350, 6, A)) +
        star(140, 200, 11, A) + star(460, 200, 11, A) + txt('', one, 300, 248, 'Cinzel', 600, 140, 180, A) });
    // 14–18. Icon logos: a clean icon that suits what they do, with the name (like the big logo makers)
    var ics = iconsFor(what), i1 = ics[0], i2 = ics[1] || ics[0];
    var nameWords = name.split(/\s+/), w1 = nameWords[0] || name, wRest = nameWords.slice(1).join(' ');
    function twoTone(x, y, size, maxW, anchor, fam, wt, ls) {
      var full = name.toUpperCase(), sz = fitSize(full, fam, wt, size, maxW, ls || 0);
      return '<text id="name" x="' + x + '" y="' + y + '" text-anchor="' + (anchor || 'middle') + '" font-family="\'' + fam + '\', sans-serif" font-weight="' + wt + '" font-size="' + sz + '" letter-spacing="' + ((ls || 0) * sz).toFixed(1) + '" fill="' + P + '" data-maxw="' + maxW + '" data-size="' + size + '" data-ls="' + (ls || 0) + '" data-case="upper">' + esc(w1.toUpperCase()) + (wRest ? ' <tspan fill="' + A + '">' + esc(wRest.toUpperCase()) + '</tspan>' : '') + '</text>';
    }
    out.push({ name: 'Icon stacked', fonts: ['Montserrat|800', 'Montserrat|500'],
      body: iconSvg(i1, 240, 22, 120, A) + twoTone(300, 236, 54, 540, 'middle', 'Montserrat', 800, 0.04) + (tag ? txt('tagline', tag, 300, 278, 'Montserrat', 500, 20, 440, P, { upper: true, ls: 0.28 }) : '') });
    out.push({ name: 'Icon beside', fonts: ['Montserrat|800', 'Montserrat|500'],
      body: '<circle cx="128" cy="200" r="86" fill="' + P + '"/><circle cx="128" cy="200" r="76" fill="none" stroke="' + A + '" stroke-width="3"/>' + iconSvg(i1, 88, 160, 80, A) +
        (wRest ? txt('name', w1, 236, 186, 'Montserrat', 800, 66, 340, P, { anchor: 'start', upper: true }) + txt('', wRest, 238, 228, 'Montserrat', 800, 36, 340, A, { anchor: 'start', upper: true, ls: 0.12 })
          : txt('name', name, 236, 210, 'Montserrat', 800, 66, 340, P, { anchor: 'start', upper: true })) + '<rect x="238" y="246" width="80" height="5" fill="' + A + '"/>' +
        (tag ? txt('tagline', tag, 238, 284, 'Montserrat', 500, 18, 330, P, { anchor: 'start', upper: true, ls: 0.2 }) : '') });
    out.push({ name: 'Icon badge', fonts: ['Cinzel|600', 'Montserrat|500'],
      body: '<path d="M300 20 L378 65 V155 L300 200 L222 155 V65 Z" fill="none" stroke="' + A + '" stroke-width="5" stroke-linejoin="round"/><path d="M300 34 L366 72 V148 L300 186 L234 148 V72 Z" fill="' + P + '"/>' + iconSvg(i2, 260, 70, 80, A) +
        txt('name', name, 300, 268, 'Cinzel', 600, 48, 540, P, { upper: true, ls: 0.12 }) + (tag ? txt('tagline', tag, 300, 304, 'Montserrat', 500, 18, 420, A, { upper: true, ls: 0.3 }) : '') });
    out.push({ name: 'Line icon & serif', fonts: ['Cormorant Garamond|600', 'Montserrat|500'],
      body: iconSvg(i2, 255, 30, 90, A) + '<rect x="150" y="146" width="110" height="1.5" fill="' + A + '"/><rect x="340" y="146" width="110" height="1.5" fill="' + A + '"/>' + star(300, 147, 7, A) +
        txt('name', name, 300, 236, 'Cormorant Garamond', 600, 72, 540, P) + (tag ? txt('tagline', tag, 300, 280, 'Montserrat', 500, 18, 420, P, { upper: true, ls: 0.34 }) : '') });
    out.push({ name: 'App icon', fonts: ['Montserrat|800', 'Montserrat|500'],
      body: '<rect x="40" y="110" width="180" height="180" rx="44" fill="' + P + '"/><rect x="58" y="128" width="144" height="144" rx="32" fill="none" stroke="' + A + '" stroke-width="3"/>' + iconSvg(i1, 85, 155, 90, A) +
        (wRest ? txt('name', w1, 246, 196, 'Montserrat', 800, 64, 330, P, { anchor: 'start' }) + txt('', wRest, 248, 240, 'Montserrat', 500, 40, 330, A, { anchor: 'start' })
          : txt('name', name, 246, 214, 'Montserrat', 800, 64, 330, P, { anchor: 'start' })) + (tag ? txt('tagline', tag, 248, 280, 'Montserrat', 500, 18, 330, P, { anchor: 'start', upper: true, ls: 0.2 }) : '') });
    var keys = []; out.forEach(function (l) { l.fonts.forEach(function (k) { if (keys.indexOf(k) === -1) keys.push(k); }); });
    return Promise.all(keys.map(fontB64)).then(function (b64) {
      var face = {}; keys.forEach(function (k, i) { var p = k.split('|'); face[k] = '@font-face{font-family:\'' + p[0] + '\';font-weight:' + p[1] + ';src:url(data:font/woff2;base64,' + b64[i] + ') format(\'woff2\');}'; });
      return out.map(function (l) {
        return { name: l.name, primary: P, accent: A, paper: K, mono: true,
          svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 400"><defs><style>' + l.fonts.map(function (k) { return face[k]; }).join('') + '</style></defs>' + l.body + '</svg>' };
      });
    });
  }
  function open(o) {
    o = o || {};
    var g = guess(o), mp = parseMenu(o);
    var menuMode = isMenu(mp);
    var state = { size: 'post', layout: 0, mode: o.kind === 'card' ? 'card' : menuMode ? 'menu' : 'promo', captions: [], theme: themeFrom(o.colours) || (menuMode ? THEMES[1] : THEMES[0]), enhance: true, photoIdx: 0, logoIdx: -1, photos: [], raw: [] };
    var layouts = function () { return state.mode === 'menu' ? MENU_LAYOUTS : state.mode === 'card' ? CARD_PREVIEW : promoList(state.looks); };
    var cd = parseCard(o);
    state.looks = suggestLooks([o.title, o.business, o.words, (o.info || {}).sell, o.style].join(' '));
    state.themePicked = !!themeFrom(o.colours); state.photoTheme = null;
    if (o.prefer) { // "Look 2: Split · Festive" from the order form preview
      var pm = String(o.prefer).match(/^Look (\d): [^·]+(?:· (.+))?$/);
      if (pm) { state.layout = Math.min(layouts().length - 1, Number(pm[1]) - 1); if (pm[2] && lookByName(pm[2].trim()).name === pm[2].trim()) state.looks[state.layout] = pm[2].trim(); }
    }
    // Each option = a layout + a look; colours come from the customer, else option 1 from their photos, else the look's own.
    function themeFor(i) {
      if (state.themePicked) return state.theme;
      var SK = seasonOf(o.interest || o.service);
      if (SK && state.mode !== 'card') { var nOpt = Math.max(1, (state.looks || []).length), own = themeFrom(o.colours) || state.photoTheme; if (i < nOpt - 1 || !own) return SEASONS[SK].themes[i % 2]; return Object.assign({}, own, { name: 'Your own colours' }); }
      if (state.mode === 'card') i = 0; // one brand colour for all three cards
      if (i === 0 && state.photoTheme && !(state.lookTouched || {})[0]) return state.photoTheme;
      var L = lookByName(state.looks[i]); return L.theme ? Object.assign({ name: L.name }, L.theme) : state.theme;
    }
    function withLook(i, fn) {
      var L = lookByName(state.looks[i]), F = FONT, S = SERIF, Hd = HEAD;
      FONT = L.font; SERIF = L.serif; HEAD = L.head || null;
      if (fHead.value) { SERIF = SER(fHead.value); HEAD = SER(fHead.value); }
      if (fBody.value) FONT = SANS(fBody.value);
      try { return fn(L, themeFor(i)); } finally { FONT = F; SERIF = S; HEAD = Hd; }
    }
    var srcs = (o.photos || []).filter(function (p) { return !/\.pdf(\?|$)/i.test((p.name || '') + ' ' + (p.url || '')) && /\.(jpe?g|png|webp)(\?|$)/i.test(p.name || p.url || '') || /^blob:/.test(p.url); });
    // A file called "logo…" is the logo; the rest are photos.
    var LBL = o.labels || {}; // saved picture labels (url → label) from picture matching
    var logoGuess = srcs.findIndex(function (p) { return LBL[p.url] === 'logo'; });
    if (logoGuess < 0) logoGuess = srcs.findIndex(function (p) { return /logo/i.test(p.name || '') && !LBL[p.url]; });
    var PICKS = (o.picks || []).filter(function (d) { return d && d.url; });
    // Without matching: the picture whose file name fits the words best, else the first that isn't a logo.
    function bestGuess(imgs) {
      var t = topicIn(o.words || '') || topicIn([o.business, (o.info || {}).sell].join(' '));
      var hit = t ? srcs.findIndex(function (p, i) { return imgs[i] && i !== state.logoIdx && !notMain(i) && (LBL[p.url] === t || TOPICS[t].test(p.name || '')); }) : -1;
      return hit >= 0 ? hit : imgs.findIndex(function (im, i) { return im && i !== state.logoIdx && !notMain(i); });
    }
    var notMain = function (i) { var l = srcs[i] && LBL[srcs[i].url]; return l === 'logo' || l === 'screenshot' || l === 'document'; };

    var wrap = el('div', { class: 'st-wrap', role: 'dialog', 'aria-label': 'Design studio' });
    var close = el('button', { class: 'admin-btn', type: 'button', text: '✕ Close', onclick: function () { document.body.removeChild(wrap); document.body.style.overflow = ''; } });
    var preview = el('canvas', { class: 'st-canvas' });
    var thumbs = el('div', { class: 'st-thumbs' });
    var f = {
      business: el('input', { value: g.business || mp.brand, maxlength: '60' }),
      headline: el('textarea', { rows: '2', maxlength: '120' }),
      details: el('textarea', { rows: '3', maxlength: '240' }),
      place: el('input', { value: parseMenu(o).place, maxlength: '70', placeholder: 'e.g. Ibadan · Available nationwide' }),
      offer: el('input', { value: menuMode ? '' : g.offer, maxlength: '30', placeholder: 'e.g. 20% OFF or Nationwide delivery (empty for none)' }),
      contact: el('input', { value: g.contact, maxlength: '70' }),
    };
    f.headline.value = g.headline; f.details.value = g.details;
    // ✏️ Words corrected earlier and saved to the order win over the guess from the brief.
    var oi = o.info || {};
    if (oi.headline) f.headline.value = oi.headline;
    if (oi.lines) f.details.value = String(oi.lines).split(/\s+\/\s+/).join('\n');
    if (oi.badge) f.offer.value = oi.badge;
    state.wordsEdited = !!(oi.headline || oi.lines);
    ['business', 'headline', 'details', 'offer', 'contact', 'place'].forEach(function (k) { f[k].addEventListener('input', function () { state.wordsEdited = true; if (window.__engWordsChanged) window.__engWordsChanged();
      // Saved to the order by itself a moment after you stop typing (so it's there next time).
      clearTimeout(state.autoSave); state.autoSave = setTimeout(function () { if (saveBtn && !saveBtn.disabled && document.body.contains(saveBtn)) saveBtn.click(); }, 1800); }); });
    var showPrices = el('input', { type: 'checkbox' }); showPrices.checked = true;
    var mf = {
      listTitle: el('input', { value: mp.listTitle, maxlength: '40', placeholder: 'e.g. Contact us for / Our menu' }),
      items: el('textarea', { rows: '7', maxlength: '900' }),
      note: el('textarea', { rows: '3', maxlength: '300', placeholder: 'e.g. We also offer spaghetti, rice dishes and soups' }),
      phones: el('input', { value: mp.phones.join(', '), maxlength: '80' }),
      socials: el('input', { value: mp.socials.join(', '), maxlength: '120', placeholder: 'IG @kassytreats, TikTok @kassy_tt, FB Kassy Treats' }),
      place: el('input', { value: mp.place, maxlength: '70', placeholder: 'e.g. Ibadan · Available nationwide' }),
    };
    mf.items.value = mp.items.join('\n'); mf.note.value = mp.note;
    var captionBox = el('div', { class: 'st-captions' });
    var capMsg = el('small', { class: 'st-bgmsg' });
    var capBtn = el('button', { class: 'admin-btn', type: 'button', text: '\u2728 Name the photos with AI', onclick: function () { nameStuff(true); } });
    var sizeSel = el('select', null, Object.keys(SIZES).map(function (k) { return el('option', { value: k, text: SIZES[k].label }); }));
    var themeRow = el('div', { class: 'st-themes' });
    var photoSel = el('select'), logoSel = el('select');
    // Picture tiles instead of a plain list of file names, so you can see which photo you're choosing.
    var photoTiles = el('div', { class: 'st-tiles' }), logoTiles = el('div', { class: 'st-tiles' });
    function fillTiles(box, sel, withNone) {
      box.innerHTML = '';
      Array.prototype.forEach.call(sel.options, function (op) {
        var i = Number(op.value), src = i >= 0 && srcs[i] ? srcs[i].url : '';
        var kids = src && state.raw && state.raw[i] ? [el('img', { src: src, alt: '', loading: 'lazy' })] : [el('span', { class: 'st-tile-none', text: i < 0 ? 'None' : '?' })];
        kids.push(el('small', { text: i < 0 ? 'No logo' : String(i + 1) }));
        var b = el('button', { type: 'button', class: 'st-tile' + (sel.value === op.value ? ' is-on' : ''), title: op.textContent, onclick: function () {
          sel.value = op.value; sel.dispatchEvent(new Event('change'));
          Array.prototype.forEach.call(box.children, function (x) { x.classList.toggle('is-on', x === b); });
        } }, kids);
        box.appendChild(b);
      });
    }
    var enh = el('input', { type: 'checkbox' }); enh.checked = true;
    var addPhotos = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', multiple: '' });
    var c1 = el('input', { type: 'color', value: state.theme.bg, title: 'Main colour' }), c2 = el('input', { type: 'color', value: state.theme.accent, title: 'Accent colour' }), c3 = el('input', { type: 'color', value: state.theme.light || '#F7F5F0', title: 'Light colour (backgrounds)' });
    // Exact colours typed as codes: "#0B2545, #D4AF37, #F8F5EE" (main, accent, light).
    var hexIn = el('input', { maxlength: '40', placeholder: '#0B2545, #D4AF37, #F8F5EE', 'aria-label': 'Colour codes: main, accent, light' });
    // Fonts the customer asked for (headings and body); "Look's own" keeps the look's pair.
    var FONT_NAMES = LOOK_FONTS.map(function (x) { return x[0]; }).concat(['Inter', 'Georgia']).filter(function (x, i, a) { return a.indexOf(x) === i; });
    var fontOpts = function () { return [el('option', { value: '', text: "Look's own" })].concat(FONT_NAMES.map(function (n) { return el('option', { value: n, text: n }); })); };
    var fHead = el('select', { 'aria-label': 'Heading font' }, fontOpts()), fBody = el('select', { 'aria-label': 'Body font' }, fontOpts());
    // The picture shown in empty photo spaces when there's no photo (house, cross, bottle…).
    var iconSel = el('select', { 'aria-label': 'Icon for empty photo spaces' }, [el('option', { value: '', text: 'Auto (from what they do)' })].concat(Object.keys(LOGO_ICONS).map(function (k) { return el('option', { value: k, text: k.charAt(0).toUpperCase() + k.slice(1) }); })));
    var status = el('p', { class: 'admin-hint', text: 'Loading photos…' });

    // ---------- Logo ideas (AI draws 3 original SVG logos; you edit name, tagline and colours) ----------
    var lg = {
      tagline: el('input', { maxlength: '50', placeholder: 'Optional, e.g. Fresh from the oven' }),
      what: el('textarea', { rows: '2', maxlength: '300', placeholder: 'What they sell / do, e.g. cakes and small chops for parties' }),
      style: el('input', { maxlength: '200', placeholder: 'e.g. elegant, playful, bold, traditional' }),
    };
    lg.what.value = (((o.info || {}).sell ? o.info.sell + '. ' : '') + (o.words || '')).replace(/\s+/g, ' ').trim().slice(0, 300);
    lg.style.value = o.style || '';
    var logoOut = el('div', { class: 'st-logos' }), logoMsg = el('p', { class: 'admin-hint' });
    var foil = el('input', { type: 'checkbox' }); foil.addEventListener('change', function () { drawLogos(); });
    var logos = [];
    var logoBtn = el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: '✨ Make 3 logo ideas', onclick: function () { makeLogos(); } });
    var monoBtn = el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: '🔤 18 instant logos', onclick: function () { makeMono(); } });
    var logoBox = el('details', { class: 'st-logobox' }, [
      el('summary', { text: '✨ Logo ideas' }),
      el('p', { class: 'admin-hint', text: 'Uses the business name above and the colours you picked. 🔤 Monogram logos are instant: their initials (e.g. GS for Glameenah Scents) in 6 styles, with a perfume bottle, crest or seal to suit the business. ✨ AI makes 3 original logos with a small icon. Change the name, tagline or colours and they update. Download as SVG (sharp at any size) or PNG.' }),
      lab('Tagline', lg.tagline), lab('What they do', lg.what), lab('Style', lg.style), el('label', { class: 'st-check' }, [foil, ' ✨ Gold foil finish (metallic shine on the accent colour)']), el('div', { class: 'admin-actions' }, [monoBtn, logoBtn]), logoMsg,
    ]);
    // onDark: the reversed version for dark backgrounds (main colour becomes white, accent stays).
    function logoSvg(l, onDark) {
      var svg = l.svg.split(l.primary).join(onDark ? '#ffffff' : state.theme.bg.toLowerCase()).split(l.accent).join(state.theme.accent.toLowerCase());
      if (l.paper) svg = svg.split(l.paper).join(onDark ? state.theme.bg.toLowerCase() : '#ffffff');
      var doc = new DOMParser().parseFromString(svg, 'image/svg+xml'), root = doc.documentElement;
      if (root.nodeName.toLowerCase() !== 'svg') return '';
      // Instant logos are rebuilt whenever the name or tagline changes, so their text is already right (and keeps its two colours).
      var n = l.mono ? null : doc.getElementById('name'); if (n) n.textContent = f.business.value.trim() || n.textContent;
      var t = l.mono ? null : doc.getElementById('tagline'); if (t) { if (lg.tagline.value.trim()) t.textContent = lg.tagline.value.trim(); else t.parentNode.removeChild(t); }
      // Gold foil finish: the accent colour becomes a metallic gradient (light → accent → deep → light).
      if (foil.checked) {
        var acc = state.theme.accent.toLowerCase(), uses = root.querySelectorAll('[fill="' + acc + '"],[stroke="' + acc + '"]');
        if (uses.length) {
          var ns = 'http://www.w3.org/2000/svg', defs = root.querySelector('defs') || root.insertBefore(doc.createElementNS(ns, 'defs'), root.firstChild);
          var gr = doc.createElementNS(ns, 'linearGradient'); gr.setAttribute('id', 'sir-foil'); gr.setAttribute('x1', '0'); gr.setAttribute('y1', '0'); gr.setAttribute('x2', '1'); gr.setAttribute('y2', '1');
          [[0, mixHex(acc, '#ffffff', 0.45)], [0.35, acc], [0.6, mixHex(acc, '#000000', 0.3)], [0.8, mixHex(acc, '#ffffff', 0.3)], [1, acc]].forEach(function (st) { var e = doc.createElementNS(ns, 'stop'); e.setAttribute('offset', st[0]); e.setAttribute('stop-color', st[1]); gr.appendChild(e); });
          gr.setAttribute('gradientUnits', 'userSpaceOnUse'); gr.setAttribute('x1', '0'); gr.setAttribute('y1', '0'); gr.setAttribute('x2', '600'); gr.setAttribute('y2', '400');
          defs.appendChild(gr);
          [].forEach.call(uses, function (e) { if (e.getAttribute('fill') === acc) e.setAttribute('fill', 'url(#sir-foil)'); if (e.getAttribute('stroke') === acc) e.setAttribute('stroke', 'url(#sir-foil)'); });
        }
      }
      // Monogram logos: keep the edited name and tagline inside their width.
      [n, t].forEach(function (x) {
        if (!x || !x.parentNode || !x.getAttribute('data-maxw')) return;
        if (x.getAttribute('data-case') === 'upper') x.textContent = x.textContent.toUpperCase();
        var fam = (x.getAttribute('font-family') || '').split(',')[0].replace(/'/g, ''), wt = x.getAttribute('font-weight'), ls = Number(x.getAttribute('data-ls')) || 0;
        var sz = fitSize(x.textContent, fam, wt, Number(x.getAttribute('data-size')), Number(x.getAttribute('data-maxw')), ls);
        x.setAttribute('font-size', sz); if (ls) x.setAttribute('letter-spacing', (ls * sz).toFixed(1));
      });
      // Every bit of text gets a colour of its own (never left to default), so exports always show the words.
      [].forEach.call(root.querySelectorAll('text, textPath, tspan'), function (x) { if (!x.getAttribute('fill') && !(x.parentNode && x.parentNode.getAttribute && x.parentNode.getAttribute('fill'))) x.setAttribute('fill', onDark ? '#ffffff' : state.theme.bg.toLowerCase()); });
      root.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      return new XMLSerializer().serializeToString(root);
    }
    // bg: '#ffffff' for a white background (safe in WhatsApp/galleries), null for a see-through PNG.
    function svgToPng(svg, W, cb, bg) {
      var ready = document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve();
      ready.then(function () { svgToPng2(svg, W, cb, bg); });
    }
    function svgToPng2(svg, W, cb, bg) {
      var img = new Image(), url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
      img.onload = function () { var cv = document.createElement('canvas'); cv.width = W; cv.height = Math.round(W * 2 / 3); var x = cv.getContext('2d'); x.clearRect(0, 0, cv.width, cv.height); x.drawImage(img, 0, 0, cv.width, cv.height); URL.revokeObjectURL(url); if (bg) { var w = document.createElement('canvas'); w.width = cv.width; w.height = cv.height; var wx = w.getContext('2d'); wx.fillStyle = bg; wx.fillRect(0, 0, w.width, w.height); wx.drawImage(cv, 0, 0); w.__trimFrom = cv; cv = w; } cb(cv); };
      img.src = url;
    }
    function padWhite(cv) { var p = Math.round(cv.width * 0.08), w = document.createElement('canvas'); w.width = cv.width + p * 2; w.height = cv.height + p * 2; var x = w.getContext('2d'); x.fillStyle = '#ffffff'; x.fillRect(0, 0, w.width, w.height); x.drawImage(cv, p, p); return w; }
    // Cut away the empty space around a logo so it fills its spot on the flyer.
    function trim(cv) {
      var c = cv.getContext('2d'), d = c.getImageData(0, 0, cv.width, cv.height).data, x0 = cv.width, y0 = cv.height, x1 = 0, y1 = 0;
      for (var y = 0; y < cv.height; y += 2) for (var x = 0; x < cv.width; x += 2) {
        if (d[(y * cv.width + x) * 4 + 3] > 10) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      }
      if (x1 <= x0 || y1 <= y0) return cv;
      var pad = 12, out = document.createElement('canvas'); out.width = x1 - x0 + pad * 2; out.height = y1 - y0 + pad * 2;
      out.getContext('2d').drawImage(cv, x0 - pad, y0 - pad, out.width, out.height, 0, 0, out.width, out.height);
      return out;
    }
    function save(blob, name) { var a = el('a', { href: URL.createObjectURL(blob), download: name }); document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000); }
    // Logo orders: what the send box can send (the ticked ones, all, or one).
    function sendChoices() {
      if (!o.logoOnly || typeof sendWhich === 'undefined') return;
      var keep = sendWhich.value; sendWhich.innerHTML = '';
      var nTick = logos.filter(function (l) { return l.pick; }).length;
      sendWhich.appendChild(el('option', { value: 'ticked', text: nTick ? 'The ' + nTick + ' I ticked' : 'The ones I tick (tick "Send this" on each)' }));
      sendWhich.appendChild(el('option', { value: 'all', text: 'All ' + logos.length + ' logo options' }));
      logos.forEach(function (l, i) { sendWhich.appendChild(el('option', { value: String(i), text: 'Logo option ' + (i + 1) + ': ' + l.name })); });
      if ([].some.call(sendWhich.options, function (op) { return op.value === keep; })) sendWhich.value = keep;
    }
    function drawLogos() {
      logoOut.innerHTML = '';
      sendChoices();
      logos.forEach(function (l, i) {
        var svg = logoSvg(l); if (!svg) return;
        var light = el('div', { class: 'st-logo st-logo--light' }), dark = el('div', { class: 'st-logo', style: 'background:' + state.theme.bg });
        light.innerHTML = svg; dark.innerHTML = logoSvg(l, true);
        var slug = (f.business.value || 'logo').replace(/\W+/g, '-').toLowerCase() + '-logo-option-' + (i + 1);
        logoOut.appendChild(el('figure', { class: 'st-logocard' }, [el('div', { class: 'st-logopair' }, [light, dark]),
          el('figcaption', { text: 'Option ' + (i + 1) + ': ' + l.name }),
          o.logoOnly ? el('label', { class: 'st-check st-pick' }, [el('input', { type: 'checkbox', checked: l.pick ? '' : null, onchange: function (e) { l.pick = e.target.checked; sendChoices(); if (l.pick) sendWhich.value = 'ticked'; } }), ' Send this']) : null,
          el('div', { class: 'admin-actions' }, [
            o.editApi ? el('button', { class: 'admin-btn', type: 'button', text: '🖌️ Edit', title: 'Open this logo in the design editor', onclick: function () { o.editApi({ logo: { name: (f.business.value || 'Logo') + ' · ' + l.name, svg: logoSvg(l) } }); } }) : null,
            el('button', { class: 'admin-btn', type: 'button', text: 'SVG', onclick: function () { save(new Blob([logoSvg(l)], { type: 'image/svg+xml' }), slug + '.svg'); } }),
            el('button', { class: 'admin-btn', type: 'button', text: 'PNG', title: 'On a white background: opens the same everywhere (WhatsApp, gallery, print)', onclick: function () { svgToPng(logoSvg(l), 1800, function (cv) { padWhite(trim(cv.__trimFrom || cv)).toBlob(function (b) { save(b, slug + '.png'); }, 'image/png'); }, '#ffffff'); } }),
            el('button', { class: 'admin-btn', type: 'button', text: 'See-through PNG', title: 'No background, for putting on other designs', onclick: function () { svgToPng(logoSvg(l), 1800, function (cv) { trim(cv).toBlob(function (b) { save(b, slug + '-transparent.png'); }, 'image/png'); }); } }),
            el('button', { class: 'admin-btn', type: 'button', text: 'White PNG', title: 'White logo with no background, for dark designs (looks empty on a white screen)', onclick: function () { svgToPng(logoSvg(l, true), 1800, function (cv) { trim(cv).toBlob(function (b) { save(b, slug + '-white.png'); }, 'image/png'); }); } }),
            o.logoOnly ? null : el('button', { class: 'admin-btn', type: 'button', text: 'Use on flyer', onclick: function () {
              svgToPng(logoSvg(l), 900, function (cv) { trim(cv).toBlob(function (b) { srcs.push({ url: URL.createObjectURL(b), name: 'logo-option-' + (i + 1) + '.png' }); logoGuess = srcs.length - 1; status.textContent = 'Loading photos…'; loadAll(); }, 'image/png'); });
            } }),
          ])]));
      });
    }
    function makeMono(liked) {
      if (f.business.value.trim().length < 2) { logoMsg.textContent = 'Type the business name first (above).'; f.business.focus(); return; }
      monoBtn.disabled = true; logoMsg.textContent = 'Making monogram logos…'; if (oldLogos) oldLogos.open = true;
      loadLookFonts().then(function () { return monoLogos(f.business.value, lg.tagline.value, lg.what.value, state.theme.bg, state.theme.accent); }).then(function (list) {
        var picked = logos.filter(function (l) { return l.pick; }).map(function (l) { return l.name; });
        list.forEach(function (l) { if (picked.indexOf(l.name) > -1) l.pick = true; });
        logos = list.concat(logos.filter(function (l) { return !l.mono; }));
        logoMsg.textContent = liked === true ? logoMsg.textContent : (typeof liked === 'string' ? '⭐ The customer liked “' + liked + '” on the order form. ' : '') + 'Initials used: ' + initialsOf(f.business.value) + '. Shown on white and on your main colour. Change the colours ' + (o.logoOnly ? 'further down' : 'above') + ' to try other looks.';
        drawLogos(); if (liked !== true) logoOut.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }).catch(function () { logoMsg.textContent = 'Could not make the monograms. Try again.'; }).then(function () { monoBtn.disabled = false; });
    }
    function makeLogos() {
      if (!o.logoApi) { logoMsg.textContent = 'Logo ideas work from the admin page.'; return; }
      if (f.business.value.trim().length < 2) { logoMsg.textContent = 'Type the business name first (above).'; f.business.focus(); return; }
      logoBtn.disabled = true; if (oldLogos) oldLogos.open = true; logoMsg.textContent = 'Drawing 3 logos… (about 15 seconds)';
      o.logoApi({ business: f.business.value.trim(), tagline: lg.tagline.value, what: lg.what.value, style: lg.style.value, primary: state.theme.bg, accent: state.theme.accent })
        .then(function (j) {
          logos = (j.logos || []).map(function (l) { return { name: l.name, svg: l.svg, primary: j.primary, accent: j.accent }; }).concat(logos.filter(function (l) { return l.mono; }));
          logoMsg.textContent = logos.length + ' logo idea(s). Shown on white and on your main colour. Not happy? Change the style words and try again.';
          drawLogos();
          logoOut.scrollIntoView({ behavior: 'smooth', block: 'start' });
        })
        .catch(function (e) { logoMsg.textContent = (e && e.message) || 'Could not make logos. Try again.'; })
        .then(function () { logoBtn.disabled = false; });
    }
    // The instant logos are rebuilt from the new name/tagline/what they do (they fit the words to the space); AI ones just update.
    var monoTimer;
    function refreshMono() { clearTimeout(monoTimer); monoTimer = setTimeout(function () { if (logos.some(function (l) { return l.mono; })) makeMono(true); else drawLogos(); }, 500); }
    lg.tagline.addEventListener('input', refreshMono); f.business.addEventListener('input', refreshMono); lg.what.addEventListener('input', refreshMono);
    if (o.openLogos && !o.logoOnly && !(o.editApi && window.SirEditor)) { logoBox.open = true; setTimeout(function () { logoBox.scrollIntoView({ block: 'start' }); }, 300); }
    // The customer liked a monogram on the order form: make them straight away and say which one.
    var likedMono = String(o.prefer || '').match(/^Logo idea (\d+): (.+)$/);
    if (likedMono && o.openLogos) setTimeout(function () { makeMono(likedMono[2]); }, 400);

    // The customer's style sample(s): shown for reference only, never put on the design.
    var sampleBox = (o.samples || []).length ? el('div', { class: 'st-samples' }, [
      el('b', { text: '✨ Style they like (match the look, don\u2019t copy it)' }),
      el('div', { class: 'st-samplerow' }, o.samples.map(function (smp) {
        return el('a', { href: smp.url, target: '_blank', rel: 'noopener' }, [el('img', { src: smp.url, alt: 'Customer sample: ' + smp.name, loading: 'lazy' })]);
      })),
      el('small', { text: 'Its colours are the dashed swatch (used automatically if they gave no colours). Pick the layout closest to it below. Use only the customer\u2019s own words, logo and photos.' }),
    ]) : null;
    // Remove the main photo's background (runs on our VPS). The original is kept so it can be put back.
    var bgMsg = el('small', { class: 'st-bgmsg' });
    var bgBtn = el('button', { class: 'admin-btn', type: 'button', text: '\u2702\uFE0F Remove background', onclick: function () { cutMain(); } });
    var bgUndo = el('button', { class: 'admin-btn', type: 'button', text: 'Put background back', hidden: '', onclick: function () {
      var i = state.photoIdx; if (state.orig && state.orig[i]) { state.raw[i] = state.orig[i]; state.orig[i] = null; process(); draw(); } bgUndo.hidden = true; bgMsg.textContent = '';
    } });
    var autoCut = el('input', { type: 'checkbox' }); try { autoCut.checked = localStorage.getItem('sir-autocut') !== '0'; } catch (e) { autoCut.checked = true; }
    autoCut.addEventListener('change', function () { try { localStorage.setItem('sir-autocut', autoCut.checked ? '1' : '0'); } catch (e) {} });
    var bgRow = el('div', { class: 'st-bgrow' }, [bgBtn, bgUndo, bgMsg, el('label', { class: 'st-check' }, [autoCut, ' Cut out the main product automatically'])]);
    function cutMain() {
      var i = state.photoIdx, img = state.raw[i];
      if (!img) { bgMsg.textContent = 'Choose a photo first.'; return; }
      if (!o.bgApi) { bgMsg.textContent = 'Works from the admin page.'; return; }
      var k = Math.min(1, 2000 / Math.max(img.width, img.height)), cv = document.createElement('canvas');
      cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
      bgBtn.disabled = true; bgMsg.textContent = 'Removing the background… (about 5–10 seconds)';
      o.bgApi(cv.toDataURL('image/jpeg', 0.92)).then(function (j) {
        return new Promise(function (ok, bad) { var im = new Image(); im.onload = function () { ok(im); }; im.onerror = bad; im.src = j.image; });
      }).then(function (im) {
        // Trim the empty space where the background was, so the product fills its spot.
        var full = document.createElement('canvas'); full.width = im.width; full.height = im.height; full.getContext('2d').drawImage(im, 0, 0);
        var cut = trim(full);
        cut.__cut = true;
        state.orig = state.orig || []; state.orig[i] = state.orig[i] || state.raw[i];
        state.raw[i] = cut; process(); draw();
        bgUndo.hidden = false; bgMsg.textContent = 'Done. The product now sits on your colours.';
      }).catch(function (e) { bgMsg.textContent = (e && e.message) || 'Could not remove the background.'; })
        .then(function () { bgBtn.disabled = false; });
    }
    var cf = {
      name: el('input', { value: cd.name, maxlength: '40', placeholder: 'e.g. Adeyemo Ridwan' }),
      title: el('input', { value: cd.title, maxlength: '50', placeholder: 'e.g. Managing Director' }),
      phones: el('input', { value: cd.phones.join(', '), maxlength: '60', placeholder: 'e.g. 08112999073, 09011653172' }),
      email: el('input', { value: cd.email, maxlength: '60', placeholder: 'e.g. info@business.com' }),
      web: el('input', { value: [cd.web].concat(cd.socials).filter(Boolean).join(', '), maxlength: '120', placeholder: 'e.g. www.business.com, IG @business, TikTok @business' }),
      address: el('textarea', { rows: '2', maxlength: '120', placeholder: 'e.g. No. 12 Atofarati Quarters, Olode, Ibadan' }),
      special: el('input', { value: (o.info || {}).sell || '', maxlength: '70', placeholder: 'Under the name, e.g. Cakes · Small chops · Parfait · Zobo' }),
      services: el('textarea', { rows: '3', placeholder: 'Back of the card, up to 4 lines, e.g. Birthday cakes' }),
      tagline: el('input', { value: cd.tagline, maxlength: '50', placeholder: 'Optional line on the back, e.g. Quality you can trust' }),
    };
    cf.address.value = cd.address;
    cf.services.value = ((o.info || {}).sell || '').split(/,|\band\b/).map(function (x) { return x.trim(); }).filter(Boolean).slice(0, 4).join('\n');
    if (o.kind === 'card' && cd.business && !o.business) f.business.value = cd.business;
    var modeBtns = {};
    var modeRow = el('div', { class: 'st-mode' }, [['menu', '\uD83D\uDCCB Menu / price list'], ['promo', '\uD83D\uDCE3 Promo / offer'], ['card', '\uD83D\uDCB3 Business card']].map(function (m) {
      modeBtns[m[0]] = el('button', { type: 'button', class: 'admin-btn', text: m[1], onclick: function () { setMode(m[0]); } });
      return modeBtns[m[0]];
    }));
    // AI labels for each photo (e.g. "Cakes", "Zobo"), picked from the item list where one fits. Runs once by itself.
    var named = false;
    function nameStuff(force) {
      if ((named && !force) || !o.captionApi) return Promise.resolve();
      var idx = []; var imgs = [];
      state.raw.forEach(function (img, i) {
        if (!img || i === state.logoIdx) return;
        var k = Math.min(1, 512 / Math.max(img.width, img.height)), cv = document.createElement('canvas');
        cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k); cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        idx.push(i); imgs.push(cv.toDataURL('image/jpeg', 0.8));
      });
      if (!imgs.length) return Promise.resolve();
      named = true; capBtn.disabled = true; capMsg.textContent = 'Naming the photos…';
      return o.captionApi(imgs.slice(0, 6), data().items).then(function (j) {
        (j.labels || []).forEach(function (l, n) { if (idx[n] != null && l && (force || !state.captions[idx[n]])) state.captions[idx[n]] = String(l).slice(0, 24); });
        capMsg.textContent = 'Labels added. Change any of them below.'; refreshSelects(); draw();
      }).catch(function (e) { capMsg.textContent = (e && e.message) || 'Could not name the photos.'; })
        .then(function () { capBtn.disabled = false; });
    }
    function setMode(m) {
      if (state.mode !== m || !o.prefer) state.layout = 0; state.mode = m;
      Object.keys(modeBtns).forEach(function (k) { modeBtns[k].classList.toggle('admin-btn--primary', k === m); });
      promoBox.hidden = m !== 'promo'; menuBox.hidden = m !== 'menu'; cardBox.hidden = m !== 'card';
      notCard.forEach(function (n) { n.hidden = m === 'card'; });
      setBox.hidden = m === 'card' || !setN;
      if (m === 'menu') nameStuff(false);
      draw();
    }
    function lab(text, input) { return el('label', { class: 'st-field' }, [el('span', { text: text }), input]); }
    var ideaMsg = el('small', { class: 'st-bgmsg' }), ideaRow = el('div', { class: 'st-chips' });
    var ideaBtn = el('button', { class: 'admin-btn', type: 'button', text: '\u2728 Headline ideas (AI)', onclick: function () {
      if (!o.ideasApi) { ideaMsg.textContent = 'Works from the admin page.'; return; }
      ideaBtn.disabled = true; ideaMsg.textContent = 'Writing 3 ideas…'; ideaRow.innerHTML = '';
      // The AI gets the brief AND what's in the boxes now (so a cut-off headline like "Delicious Cakes &" gets finished).
      var now = [f.headline.value.trim() ? 'Headline so far: ' + f.headline.value.trim() : '', f.details.value.trim() ? 'Other lines: ' + f.details.value.trim().replace(/\n+/g, '; ') : '', f.contact.value.trim()].filter(Boolean).join('\n');
      o.ideasApi({ business: f.business.value, what: (o.info || {}).sell || '', words: [now, o.words || ''].filter(Boolean).join('\n') }).then(function (j) {
        ideaMsg.textContent = (j.ideas || []).length ? 'Tap one to use it (you can still edit). The designs update when you tap “↻ Update the designs”.' : 'No ideas came back. Try again.';
        (j.ideas || []).forEach(function (x) { ideaRow.appendChild(el('button', { type: 'button', class: 'st-chip st-idea', onclick: function () {
          f.headline.value = x.headline;
          // Their other lines stay; the idea's line goes on top (once).
          var rest = f.details.value.split('\n').map(function (l) { return l.trim(); }).filter(function (l) { return l && normLine(l) !== normLine(x.line); });
          f.details.value = [x.line].concat(rest).filter(Boolean).slice(0, 4).join('\n');
          f.headline.dispatchEvent(new Event('input')); draw();
          ideaMsg.textContent = '✓ Using “' + x.headline + '”. Saved to the order.';
        } }, [el('b', { text: x.headline }), el('span', { text: x.line })])); });
      }).catch(function (e) { ideaMsg.textContent = (e && e.message) || 'Could not get ideas.'; }).then(function () { ideaBtn.disabled = false; });
    } });
    var promoBox = el('div', { class: 'st-group' }, [el('div', { class: 'st-bgrow' }, [ideaBtn, ideaMsg]), ideaRow, lab('Headline (the big words)', f.headline), lab('Details (smaller text)', f.details), lab('Contact line', f.contact)]);
    var cardBox = el('div', { class: 'st-group' }, [
      lab('Name', cf.name), lab('Job title', cf.title), lab('Phone number(s)', cf.phones), lab('Email', cf.email),
      lab('Website / social handles (e.g. www.kassy.com.ng IG @kassy)', cf.web), lab('Address', cf.address), lab('Line under the name (what you do)', cf.special), lab('Services on the back (up to 4, one per line)', cf.services), lab('Line on the back (optional)', cf.tagline),
      el('p', { class: 'admin-hint', text: 'Print size 3.5 × 2 inches (300 dpi). Downloads give a front and a back for each option. Tap a logo below to put it on the card.' }),
    ]);
    var menuBox = el('div', { class: 'st-group' }, [
      lab('List title', mf.listTitle), lab('Items (one per line)', mf.items), el('label', { class: 'st-check' }, [showPrices, ' Show prices (write them like “Cake - from ₦18,000”)']), lab('Extra note (box)', mf.note),
      lab('Phone numbers', mf.phones), lab('Social handles (write the platform before each: IG, TikTok, FB, X)', mf.socials), lab('Location line', mf.place),
      el('div', { class: 'st-field' }, [el('span', { text: 'Photo labels' }), captionBox, el('div', { class: 'st-bgrow' }, [capBtn, capMsg])]),
    ]);
    // Save what you corrected here back to the order, so the next time the studio opens it starts with it.
    var saveMsg = el('span', { class: 'admin-hint', role: 'status' });
    var saveBtn = null, saveRow = o.saveApi ? el('div', { class: 'st-bgrow' }, [saveBtn = el('button', { class: 'admin-btn', type: 'button', text: '💾 Save these details to the order', onclick: function (e) {
      var b = saveBtn, nums = function (t) { return (String(t).match(PHONE_RE) || []).map(function (p) { return p.replace(/[\s-]/g, ''); }).join(', '); }; PHONE_RE.lastIndex = 0;
      var info = { 'Business name': f.business.value.trim() };
      if (state.mode === 'menu') { info['Phone on design'] = mf.phones.value.trim(); info['Social handles'] = socialList(mf.socials.value).join(', '); info['Address / area'] = mf.place.value.trim(); }
      else if (state.mode === 'card') { info['Name on card'] = cf.name.value.trim(); info['Job title'] = cf.title.value.trim(); info['Phone on design'] = cf.phones.value.trim(); info['Email on design'] = cf.email.value.trim(); info['Address / area'] = cf.address.value.trim();
        var dd = data(); if (dd.cardSocials.length) info['Social handles'] = dd.cardSocials.join(', '); info['Website'] = dd.web || ''; }
      else { var ph = nums(f.contact.value); if (ph) info['Phone on design'] = ph; info['Address / area'] = f.place.value.trim(); }
      if (state.mode !== 'menu' && state.mode !== 'card') { info['Headline on design'] = f.headline.value.trim(); info['Smaller text on design'] = f.details.value.trim().split(/\n+/).map(function (x) { return x.trim(); }).filter(Boolean).join(' / '); info['Badge on design'] = f.offer.value.trim(); }
      b.disabled = true; saveMsg.textContent = 'Saving…';
      o.saveApi(info).then(function () {
        o.info = o.info || {}; if (info['Headline on design'] != null) { o.info.headline = info['Headline on design']; o.info.lines = info['Smaller text on design']; o.info.badge = info['Badge on design']; }
        if (info['Social handles'] != null) o.info.socials = info['Social handles']; if (info['Address / area'] != null) o.info.address = info['Address / area']; if (info['Phone on design'] != null) o.info.phone = info['Phone on design'];
        saveMsg.textContent = 'Saved ✓ Next time you open the studio for this order, these are filled in.';
      }).catch(function (er) { saveMsg.textContent = (er && er.message) || 'Could not save.'; }).then(function () { b.disabled = false; });
    } }), saveMsg]) : el('span');
    var lookRow = el('div', { class: 'st-chips' }), lookLab = el('div', { class: 'st-field' }, [el('span', { text: 'Look' }), lookRow]);
    var sizeLab = lab('Size', sizeSel), badgeLab = lab('Badge (optional)', f.offer), placeLab = lab('Location line (optional)', f.place);
    var mainPhotoLab = el('div', { class: 'st-field' }, [el('span', { text: 'Main photo (tap one)' }), photoTiles]);
    promoBox.appendChild(placeLab);
    var notCard = [sizeLab, badgeLab, mainPhotoLab, bgRow];
    var panel = el('div', { class: 'st-panel' }, [
      el('h2', { text: '🎨 Design studio' }),
      el('p', { class: 'admin-hint', text: 'Ready designs from the customer’s photos, words and colours (3 for flyers, 4 for menus and price lists). Change anything below; the designs update as you type. Download the best 2–3, put them through the Mockup maker and send as Option 1, 2, 3.' }),
      status,
      sizeLab,
      modeRow,
      lookLab,
      lab('Business name', f.business),
      promoBox, menuBox, cardBox,
      saveRow,
      badgeLab,
      el('div', { class: 'st-field' }, [el('span', { text: 'Colours' }), themeRow, el('div', { class: 'st-custom' }, [c1, c2, c3, el('small', { text: 'or pick your own: main, accent and light' })]), lab('Or type colour codes', hexIn)]),
      el('div', { class: 'st-field' }, [el('span', { text: 'Fonts (if the customer asked for them)' }), el('div', { class: 'st-custom' }, [fHead, fBody, el('small', { text: 'headings, then body text' })])]),
      lab('Icon in empty photo spaces', iconSel),
      mainPhotoLab, bgRow, el('div', { class: 'st-field' }, [el('span', { text: 'Logo (tap one)' }), logoTiles]),
      el('label', { class: 'st-check' }, [enh, ' Auto-enhance photos (brighter, richer colour, sharper)']),
      lab('Add more photos from this phone', addPhotos),
      el('p', { class: 'admin-hint', text: 'Tip: if a photo has a messy background, choose another photo or ask the customer for one taken against a plain wall in daylight.' }),
      logoBox,
    ]);
    // Send to the customer straight from here: WhatsApp (the phone's share sheet attaches the pictures) or email.
    var sendWhich = el('select', { 'aria-label': 'What to send' }, [el('option', { value: 'this', text: 'This design' }), el('option', { value: 'all', text: 'All options' })]);
    var sendNote = el('textarea', { rows: '2', maxlength: '600', placeholder: 'Message (optional), e.g. Here are your options. Which one do you like?' });
    var sendMsg = el('span', { class: 'admin-hint', role: 'status' });
    function logoFiles() {
      var slug = (f.business.value || 'logo').replace(/\W+/g, '-').toLowerCase();
      var pick = sendWhich.value === 'all' ? logos.map(function (l, i) { return i; }) : sendWhich.value === 'ticked' ? logos.map(function (l, i) { return l.pick ? i : -1; }).filter(function (i) { return i > -1; }) : [Number(sendWhich.value)];
      if (!pick.length) return Promise.reject(new Error('Tick "Send this" on the logos you want to send first.'));
      return Promise.all(pick.filter(function (i) { return logos[i]; }).map(function (i) {
        return new Promise(function (ok) {
          svgToPng(logoSvg(logos[i]), 1500, function (cv) {
            var w = document.createElement('canvas'); w.width = cv.width; w.height = cv.height; var x = w.getContext('2d');
            x.fillStyle = '#ffffff'; x.fillRect(0, 0, w.width, w.height); x.drawImage(cv, 0, 0);
            w.toBlob(function (b) { ok(new File([b], slug + '-logo-option-' + (i + 1) + '.jpg', { type: 'image/jpeg' })); }, 'image/jpeg', 0.92);
          });
        });
      }));
    }
    function designFiles() {
      if (o.logoOnly) return logos.length ? logoFiles() : Promise.reject(new Error('Make the logos first.'));
      var idx = sendWhich.value === 'all' ? layouts().map(function (L, i) { return i; }) : [state.layout];
      var slug = (f.business.value || 'design').replace(/\W+/g, '-').toLowerCase(), jobs = [];
      idx.forEach(function (i) {
        if (state.mode === 'card') ['front', 'back'].forEach(function (side) { jobs.push({ name: slug + '-card-option-' + (i + 1) + '-' + side + '.jpg', make: function () { var cv = document.createElement('canvas'); cv.width = CARD.w; cv.height = CARD.h; withLook(i, function (L, t) { CARD_PREVIEW[i].side(side, cv.getContext('2d'), CARD.w, CARD.h, data(), t); }); return cv; } }); });
        else jobs.push({ name: slug + '-option-' + (i + 1) + '.jpg', make: function () { var sz = SIZES[state.size]; return render(i, sz.w, sz.h); } });
      });
      return Promise.all(jobs.map(function (j) { return new Promise(function (ok) { j.make().toBlob(function (b) { ok(new File([b], j.name, { type: 'image/jpeg' })); }, 'image/jpeg', 0.9); }); }));
    }
    var defaultText = function (n) { return (sendNote.value.trim() || ('Hello' + (o.customer ? ' ' + o.customer : '') + ', here ' + (n > 1 ? 'are your design options. Which one do you like (Option 1, 2, 3…)?' : 'is your design. Let us know if you\'d like any changes.'))) + '\n\nSIRRADDO GLOBAL LIMITED'; };
    // ✅ After sending one finished design: "Was this the final design?" marks the job delivered (options don't).
    var delivBox = el('div', { class: 'st-deliv', hidden: true });
    function offerDelivered(n) {
      if (!o.markDelivered || n !== 1) return;
      delivBox.hidden = false; delivBox.textContent = '';
      delivBox.appendChild(el('span', { text: 'Was this the final design? ' }));
      delivBox.appendChild(el('button', { class: 'admin-btn admin-btn--primary admin-btn--small', type: 'button', text: '✅ Mark as delivered', onclick: function (e) {
        var b = e.currentTarget; b.disabled = true;
        Promise.resolve(o.markDelivered()).then(function () { delivBox.textContent = '✅ Marked delivered. It leaves Overdue and the morning email.'; }, function () { b.disabled = false; });
      } }));
      delivBox.appendChild(el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: 'Not yet', onclick: function () { delivBox.hidden = true; } }));
    }
    var waBtn = el('button', { class: 'admin-btn admin-btn--wa', type: 'button', text: '📲 Send on WhatsApp', onclick: function (e) {
      var b = e.currentTarget; b.disabled = true; sendMsg.textContent = 'Preparing…';
      designFiles().then(function (files) {
        var text = defaultText(files.length);
        if (navigator.canShare && navigator.canShare({ files: files })) {
          return navigator.share({ files: files, text: text }).then(function () { sendMsg.textContent = files.length > 1 ? 'Shared ✓ Then set the stage to “Options sent”.' : 'Shared ✓'; offerDelivered(files.length); }, function (er) { sendMsg.textContent = er && er.name === 'AbortError' ? '' : 'Couldn\'t open sharing: downloading instead.'; });
        }
        // No file sharing here (e.g. a laptop): download the pictures and open their chat with the message.
        files.forEach(function (fl, n) { setTimeout(function () { var a = el('a', { href: URL.createObjectURL(fl), download: fl.name }); document.body.appendChild(a); a.click(); setTimeout(function () { a.remove(); }, 1000); }, n * 400); });
        if (o.phone) window.open('https://wa.me/' + o.phone + '?text=' + encodeURIComponent(text), '_blank', 'noopener');
        sendMsg.textContent = 'Downloaded. Attach the picture' + (files.length > 1 ? 's' : '') + ' in the WhatsApp chat (📎).'; offerDelivered(files.length);
      }).catch(function (er) { sendMsg.textContent = (er && er.message) || 'Couldn\'t prepare the design.'; }).then(function () { b.disabled = false; });
    } });
    var mailBtn = o.emailApi ? el('button', { class: 'admin-btn', type: 'button', text: '✉️ Email to customer', disabled: o.email ? null : '', title: o.email ? 'Send to ' + o.email : 'No email address on this order', onclick: function (e) {
      var b = e.currentTarget; b.disabled = true; sendMsg.textContent = 'Sending…';
      designFiles().then(function (files) {
        return Promise.all(files.map(function (fl) { return new Promise(function (ok) { var rd = new FileReader(); rd.onload = function () { ok({ name: fl.name, data: rd.result }); }; rd.readAsDataURL(fl); }); }))
          .then(function (imgs) { return o.emailApi(imgs, sendNote.value.trim()); });
      }).then(function (j) { sendMsg.textContent = 'Emailed to ' + ((j && j.to) || o.email) + ' ✓'; offerDelivered(sendWhich.value === 'all' ? 2 : 1); })
        .catch(function (er) { sendMsg.textContent = (er && er.message) || 'Couldn\'t send the email.'; }).then(function () { b.disabled = !o.email; });
    } }) : null;
    // 🔍 A second check by the AI before sending: the designs chosen above, compared with the order.
    var reviewBtn = window.SirReview && o.reviewApi ? window.SirReview.button('🔍 AI check before sending', function () {
      return designFiles().then(function (files) { return Promise.all(files.slice(0, 4).map(function (f) { return window.SirReview.shrink(f, 1400); })); })
        .then(function (images) { return { images: images }; });
    }, function (p) { return o.reviewApi(p.images); }) : null;
    var sendBox = el('div', { class: 'st-send' }, [el('b', { text: 'Send to the customer' }), el('div', { class: 'st-bgrow' }, [sendWhich, waBtn, mailBtn]), sendNote, sendMsg, delivBox, reviewBtn,
      o.email ? null : (o.emailApi ? el('p', { class: 'admin-hint', text: 'No email on this order: WhatsApp only.' }) : null)]);
    var dl = el('div', { class: 'admin-actions' }, [
      el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'Download this design', onclick: function () { download(state.layout); } }),
      el('button', { class: 'admin-btn', type: 'button', text: 'Download all', onclick: function () { layouts().forEach(function (L, i) { setTimeout(function () { download(i); }, i * 900); }); } }),
      o.sellApi ? el('button', { class: 'admin-btn', type: 'button', text: '🛍 Sell as template', title: 'Put this design in the template shop (you set the price; buyers see a PREVIEW-marked copy)', onclick: function () {
        var i = state.layout, cv, name = (f.business.value || 'Design');
        if (state.mode === 'card') { cv = document.createElement('canvas'); cv.width = CARD.w; cv.height = CARD.h; withLook(i, function (L, t) { CARD_PREVIEW[i].side('front', cv.getContext('2d'), CARD.w, CARD.h, data(), t); }); }
        else { var sz = SIZES[state.size]; cv = render(i, sz.w, sz.h); }
        var cat = state.mode === 'card' ? 'Business cards' : state.size === 'status' ? 'WhatsApp status' : state.size === 'a4' ? 'Flyers' : 'Social posts';
        var image = cv.toDataURL('image/jpeg', 0.95);
        close.click();
        o.sellApi({ image: image, title: name, cat: cat });
      } }) : null,
      o.editApi ? el('button', { class: 'admin-btn', type: 'button', text: '🖌️ Open in editor', title: 'Every word becomes a part you can change (by hand or with chat)', onclick: function () { toEditor(state.layout); } }) : null,
    ]);
    // 🖌️ The chosen option in the design editor: the words become editable parts, the rest a locked picture behind them.
    function toEditor(i) {
      var big, texts, size, title = (f.business.value || 'Design') + ' · Option ' + (i + 1);
      if (state.mode === 'card') {
        big = document.createElement('canvas'); big.width = CARD.w; big.height = CARD.h; size = 'card'; title += ' (front)';
        texts = captureTexts(big, function (c) { withLook(i, function (L, t) { CARD_PREVIEW[i].side('front', c, CARD.w, CARD.h, data(), t); }); });
      } else {
        var s = SIZES[state.size]; size = { post: 'post', square: 'square', status: 'story', a4: 'a4' }[state.size] || 'post';
        big = document.createElement('canvas'); big.width = s.w; big.height = s.h;
        texts = captureTexts(big, function (c) { renderOn(c, i, s.w, s.h); });
      }
      o.editApi({ flat: { size: size, title: title, background: big.toDataURL('image/jpeg', 0.92), texts: texts, k: 1 } });
    }
    // 💬 Change with chat: the AI changes the settings below (words, layout, look, colours, fonts, size) and the designs redraw.
    var chatBtn = o.chatApi && window.SirFormChat ? window.SirFormChat.button({ api: o.chatApi, tool: o.logoOnly ? 'Logo maker' : 'Design studio', host: wrap, scrollTo: o.logoOnly ? logoOut : preview,
      after: function () { draw(); if (logos.length) refreshMono(); }, fields: chatFields,
      context: function () { return (o.title || '') + '. ' + (o.logoOnly ? 'Logo ideas for the business (instant monogram logos and AI logos use the business name, tagline, what they do, style and the main/accent colours).' : 'Ready designs drawn from these settings; there are ' + layouts().length + ' options (each a layout + a look). The option being worked on is ' + (state.layout + 1) + '.') + (o.words ? ' The customer wrote: ' + String(o.words).slice(0, 600) : ''); } }) : null;
    function chatFields() {
      var F = window.SirFormChat.field, out = [F('business', 'Business name', f.business)];
      if (o.logoOnly) return out.concat([F('tagline', 'Logo tagline', lg.tagline), F('what', 'What they do', lg.what), F('style', 'Logo style', lg.style), F('foil', 'Gold foil finish', foil),
        F('main', 'Main colour', c1), F('accent', 'Accent colour', c2)]);
      out.push({ key: 'mode', label: 'Kind of design', type: 'choice', options: [{ value: 'promo', text: 'Promo / offer flyer' }, { value: 'menu', text: 'Menu / price list' }, { value: 'card', text: 'Business card' }],
        get: function () { return state.mode; }, set: function (v) { setMode(v); } });
      out.push({ key: 'option', label: 'Option being worked on', type: 'choice', options: layouts().map(function (L, i) { return { value: String(i + 1), text: 'Option ' + (i + 1) + ': ' + L.name }; }),
        get: function () { return String(state.layout + 1); }, set: function (v) { state.layout = Math.max(0, Math.min(layouts().length - 1, Number(v) - 1)); } });
      out.push({ key: 'look', label: 'Look of the option being worked on (fonts, texture, finishing touches)', type: 'choice', options: LOOKS.map(function (L) { return { value: L.name, text: L.name }; }),
        get: function () { return state.looks[state.layout] || LOOKS[0].name; }, set: function (v) { state.looks[state.layout] = v; (state.lookTouched = state.lookTouched || {})[state.layout] = true; } });
      if (state.mode !== 'card') out.push(F('size', 'Size', sizeSel), F('badge', 'Badge (empty for none)', f.offer));
      if (state.mode === 'promo') out.push(F('headline', 'Headline (the big words)', f.headline), F('details', 'Details (smaller text)', f.details), F('contact', 'Contact line', f.contact), F('place', 'Location line', f.place));
      if (state.mode === 'menu') out.push(F('listTitle', 'List title', mf.listTitle), F('items', 'Items, one per line (e.g. Cake - from ₦18,000)', mf.items), F('showPrices', 'Show prices', showPrices),
        F('note', 'Extra note (box)', mf.note), F('phones', 'Phone numbers', mf.phones), F('socials', 'Social handles', mf.socials), F('menuPlace', 'Location line', mf.place));
      if (state.mode === 'card') out.push(F('name', 'Name on card', cf.name), F('title', 'Job title', cf.title), F('cardPhones', 'Phone number(s)', cf.phones), F('email', 'Email', cf.email),
        F('web', 'Website / social handles', cf.web), F('address', 'Address', cf.address), F('special', 'Line under the name', cf.special), F('services', 'Services on the back (up to 4, one per line)', cf.services), F('tagline', 'Line on the back', cf.tagline));
      return out.concat([F('main', 'Main colour', c1), F('accent', 'Accent colour', c2), F('light', 'Light colour (backgrounds)', c3),
        F('headFont', 'Heading font', fHead), F('bodyFont', 'Body font', fBody), F('icon', 'Icon in empty photo spaces', iconSel)]);
    }
    // 🧩 New designs from the design engine come first (new layouts, looks and logos each time). The older quick layouts,
    // with their animation, mockups and send box, are folded away and only drawn when opened (keeps phones fast).
    var useEngine = !!o.editApi && !!(window.SirEditor && window.SirEditor.open);
    var oldBox = useEngine && !o.logoOnly ? el('details', { class: 'st-old' }, [el('summary', { text: '🗂 Older quick layouts (mockups, send)' }), preview, thumbs, dl, sendBox]) : null;
    // The older instant monograms / AI logos fold away too (they open when you make them from the logo panel).
    var oldLogos = useEngine ? el('details', { class: 'st-old' }, [el('summary', { text: '🗂 Older quick logos (instant monograms, AI logos)' }), logoOut]) : null;
    var animSlot = useEngine && !o.logoOnly && state.mode !== 'card' ? el('div', { class: 'st-animslot' }) : null, animWhat = el('p', { class: 'st-animwhat' });
    var engBox = useEngine ? engineBlock() : null;
    wrap.appendChild(el('div', { class: 'st-box' }, [el('div', { class: 'st-top' }, [el('b', { text: o.title || 'Design studio' }), chatBtn, close]),
      el('div', { class: 'st-body' }, [el('div', { class: 'st-left' }, useEngine ? [sampleBox, engBox] : [sampleBox, preview, thumbs, dl, sendBox, logoOut]), panel])]));
    if (oldBox) oldBox.addEventListener('toggle', function () { if (oldBox.open && state.stale) draw(); if (oldBox.open && !state.animEng) animPreview(); });
    // The words each part needs: a card and a letterhead get the person, phone, email, website and address.
    // The flyer's words: once you've corrected them in the boxes (or saved corrections), those; else the brief as sent.
    function flyerWords() {
      if (!state.wordsEdited) return o.words || '';
      return [f.headline.value, f.details.value, f.offer.value, f.contact.value, f.place.value].map(function (x) { return String(x || '').trim(); }).filter(Boolean).join('\n');
    }
    function cardWords() { var d = parseCard(o); if (state.wordsEdited && f.headline.value.trim()) d.tagline = f.headline.value.trim(); return [f.business.value, d.tagline, d.name, d.title, d.phones.join(' · '), d.email, d.web, d.address].concat(d.socials || []).filter(Boolean).join('\n'); }
    function logoWords() { return [f.business.value, lg && lg.tagline ? lg.tagline.value : ''].filter(Boolean).join('\n'); }
    // 🧩 One tab per part of the order (a brand kit: logo, business card, flyers + animation, letterhead). Each tab makes
    // its new designs the first time it's opened (one at a time keeps phones fast); its older designs are folded inside.
    // 🎉 A seasonal pack's designs, in order.
    function SEASONS(title) {
      var t = String(title || '').toLowerCase();
      return /christmas/.test(t) ? ['Christmas sale', 'Season’s greetings', 'Happy New Year'] : /ramadan/.test(t) ? ['Ramadan Kareem', 'Ramadan offer'] : /sallah|eid/.test(t) ? ['Eid Mubarak', 'Sallah offer']
        : /easter/.test(t) ? ['Easter offer', 'Happy Easter'] : /independence/.test(t) ? ['Independence Day offer', 'Happy Independence Day'] : null;
    }
    function engineBlock() {
      var isLogo = !!o.openLogos || !!o.logoOnly, kit = !o.logoOnly && /brand kit|launch pack/i.test(o.title || ''), isMenu = state.mode === 'menu' && !kit, isCard = state.mode === 'card' && !kit, flyer = /flyer|poster|launch/i.test(o.title || '');
      var promoSizes = isCard ? [['card', 'Business card', 'card']] : isMenu ? [['a4', 'A4 menu', 'menu'], ['post', 'Post', 'menu'], ['story', 'Status', 'menu']]
        : [[flyer ? 'a4' : 'post', flyer ? 'A4 flyer' : 'Post', flyer ? 'flyer' : 'post'], [flyer ? 'post' : 'a4', flyer ? 'Post' : 'A4 flyer', flyer ? 'post' : 'flyer'], ['story', 'WhatsApp status', 'status'], ['square', 'Square', 'post']];
      var tabs = [];
      var brandKit = kit && /brand kit/i.test(o.title || '');
      if (isLogo) tabs.push({ part: 'Logo', kind: 'logo', label: '🔤 Logo', list: [['logo', 'Logo', 'logo']], words: logoWords, fold: oldLogos, count: 12 });
      if (kit && !isCard) tabs.push({ part: 'Business card', kind: 'card', label: '🪪 Business card', list: [['card', 'Business card (front + back)', 'card']], words: cardWords, count: 6 });
      // A brand kit's social media part: 3 templates (post, square, status) of the chosen design, no animation.
      if (brandKit) tabs.push({ part: 'Social templates', kind: 'social', label: '📱 Social templates', list: [['post', 'Social post (4:5)', 'post']], words: flyerWords, fold: oldBox, count: 6 });
      // 📱 Social media designs: the chosen look made into 5 posts. 💌 Invitations: an e-invite and a print card.
      else if (!o.logoOnly && !kit && /social media/i.test(o.title || '')) tabs.push({ part: 'Posts', kind: 'posts', label: '📱 5 posts', list: [['post', 'Social post (4:5)', 'post'], ['square', 'Square', 'post']], words: flyerWords, fold: oldBox, anim: !!o.animated, count: 6 });
      else if (!o.logoOnly && !kit && SEASONS(o.title)) tabs.push({ part: 'Designs', kind: 'season', label: '🎉 ' + SEASONS(o.title).length + ' designs', names: SEASONS(o.title), list: [['post', 'Social post (4:5)', 'post'], ['square', 'Square', 'post'], ['story', 'WhatsApp status', 'status']], words: flyerWords, fold: oldBox, anim: !!o.animated, count: 6 });
      else if (!o.logoOnly && !kit && /something else|we quote|custom/i.test(o.title || '')) tabs.push({ part: 'Design', kind: 'custom', label: '🧩 Their design', list: [['a4', 'A4', 'flyer'], ['banner', 'Banner (3:1)', 'banner'], ['label', 'Label / sticker', 'label'], ['a4l', 'Certificate (A4 landscape)', 'certificate'], ['post', 'Social post', 'post'], ['story', 'Status', 'status']], words: flyerWords, fold: oldBox, count: 6 });
      else if (!o.logoOnly && !kit && /invitation|invite/i.test(o.title || '')) tabs.push({ part: 'Invitation', kind: 'invite', label: '💌 Invitation', list: [['story', 'WhatsApp e-invite', 'invitation'], ['a5', 'A5 card', 'invitation']], words: flyerWords, fold: oldBox, anim: !!o.animated, count: 6 });
      else if (!o.logoOnly) tabs.push({ part: isCard ? 'Business card' : isMenu ? 'Menu' : 'Flyer', kind: isCard ? 'card' : isMenu ? 'menu' : 'flyer', label: isCard ? '🪪 Business card' : isMenu ? '📋 Menu' : o.animated ? '🧩 Flyer + animation' : '🖼 Flyer', list: promoSizes, words: isCard ? cardWords : flyerWords, fold: oldBox, anim: !isCard && !isMenu, count: 6 });
      if (brandKit) tabs.push({ part: 'Letterhead', kind: 'letterhead', label: '📄 Letterhead', list: [['a4', 'A4 letterhead', 'letterhead']], words: cardWords, count: 6 });
      // 📍 The launch pack's Google Maps listing: set up with the customer on Google, so it's a checklist, not a design.
      if (kit && /launch pack/i.test(o.title || '')) tabs.push({ part: 'Google Maps', kind: 'maps', label: '📍 Google Maps', list: [['logo', 'Checklist', 'logo']], words: cardWords, count: 0 });
      if (isLogo && !kit && !o.logoOnly && oldLogos) tabs[0].fold = oldLogos;
      if (!tabs.some(function (t) { return t.fold === oldLogos; }) && oldLogos) tabs[tabs.length - 1].extraFold = oldLogos;
      var brief = el('details', { class: 'st-brief' }, [el('summary', { text: '📌 The brief: ' + (f.business.value || 'their business') }),
        el('pre', { class: 'st-briefwords', text: String(o.words || '').trim() || '(no words yet)' }),
        el('small', { class: 'admin-hint', text: [o.colours ? 'Colours: ' + o.colours : '', o.style ? 'Style: ' + o.style : '', o.prefer ? '⭐ They liked: ' + o.prefer : ''].filter(Boolean).join(' · ') })]);
      var chips = el('div', { class: 'st-tabs', role: 'tablist' }), panels = el('div');
      // ✏️ You changed the words: one tap makes this part's designs again with them (the other parts when you open them).
      var upd = el('div', { class: 'st-wordsbar', hidden: '' }, [el('span', { text: '✏️ You changed the words.' }),
        el('button', { class: 'admin-btn admin-btn--primary admin-btn--small', type: 'button', text: '↻ Update the designs', onclick: function () { upd.hidden = true; tabs.forEach(function (t) { if (t.started) t.stale = true; }); var cur = tabs.filter(function (t) { return t.isOn; })[0] || tabs[0]; cur.stale = false; cur.start(); } })]);
      window.__engWordsChanged = function () { if (tabs.some(function (t) { return t.started; })) upd.hidden = false; };
      var boxEl = el('div', { class: 'st-eng' }, [brief, upd, chips, panels]);
      tabs.forEach(function (tb, n) {
        var host = el('div', { class: 'st-enghost' }), pick = el('select', { 'aria-label': 'Size' }, tb.list.map(function (x, i) { return el('option', { value: String(i), text: x[1] }); }));
        var again = el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '↻ New set', onclick: function () { start(); } });
        var ch = o.chose && o.chose[tb.part];
        // 🔒 Brand lock: once they chose a logo, the other parts use it with its look, colours and fonts.
        var lockB = tb.part !== 'Logo' && o.chose && o.chose.Logo && o.chose.Logo.brand ? o.chose.Logo.brand : null;
        var lock = lockB ? el('input', { type: 'checkbox', checked: '' }) : null;
        if (lock) lock.addEventListener('change', function () { start(); });
        var choseBox = ch ? el('div', { class: 'st-chose' }, [ch.url ? el('img', { src: ch.url, alt: '' }) : null, el('span', { text: '⭐ The customer chose: ' + ch.name })]) : null;
        var panel = el('div', { class: 'st-engsec', role: 'tabpanel', hidden: n ? '' : null }, [choseBox,
          lock ? el('label', { class: 'st-check st-lock' }, [lock, ' 🔒 Brand lock: use their chosen logo (' + o.chose.Logo.name + ') with its look, colours and fonts']) : null, el('div', { class: 'st-enghead' }, [tb.list.length > 1 ? pick : el('b', { text: tb.list[0][1] }), again]), host,
          tb.anim && animSlot ? animSlot : null, tb.fold || null, tb.extraFold || null]);
        var chip = el('button', { class: 'st-tab' + (n ? '' : ' is-on'), type: 'button', role: 'tab', text: tb.label, onclick: function () { show(); } });
        tb.started = false;
        function start() {
          if (animSlot && o.finish && !(ch && !tb.forceNew)) animSlot.hidden = true; // designs page: making and choosing designs only
          if (tb.kind === 'maps') return mapsPage();
          if (ch && !tb.forceNew) return finish(); // they chose: work on their choice only
          tb.finishing = false; trayFor(tb);
          var x = tb.list[Number(pick.value)]; host.textContent = ''; tb.started = true;
          var locked = lock && lock.checked;
          // 🔤 Logos: advice first (the kind of business and the kinds of logo that suit it), then 12 logos across every
          // kind, and the best-scoring logo of each kind is shortlisted for the customer by itself.
          var isLogoTab = tb.kind === 'logo', KINDN = { letters: '🔠 Letter logo', symbol: '🔣 Symbol', emblem: '🛡 Badge', word: '✍ Name logo', naija: '🇳🇬 Naija style' };
          var advice = isLogoTab ? el('div', { class: 'st-advice' }, [el('b', { text: '🧭 Logo advice: reading the business…' })]) : null;
          var prefer = null;
          function drawAdvice(p) {
            advice.textContent = '';
            advice.appendChild(el('b', { text: '🧭 Logo advice for ' + (f.business.value || 'this business') }));
            advice.appendChild(el('small', { text: 'Kind of business: ' + p.type + (p.deals ? ' · ' + p.deals : '') + (p.initials ? ' · letters: ' + p.initials : '') }));
            advice.appendChild(el('ol', {}, p.recommend.map(function (x, i) { return el('li', {}, [el('b', { text: (KINDN[x.approach] || x.name) + (i === 0 ? ' (best fit)' : '') + ': ' }), document.createTextNode(x.why)]); })));
            if (p.naija && !p.recommend.some(function (x) { return x.why === p.naija; })) advice.appendChild(el('small', { text: '🇳🇬 ' + p.naija }));
            if (p.avoid && p.avoid.length) advice.appendChild(el('small', { text: 'Avoid: ' + p.avoid.join('; ') }));
            advice.appendChild(el('small', { class: 'admin-hint', text: 'Every kind is still made below. The best of each kind is ★ shortlisted for the customer by itself; change it any time.' }));
          }
          function bestOfEach(list) {
            var best = {};
            list.forEach(function (x) { var k = x.d.approach || 'letters'; if (!best[k] || x.score > best[k].score) best[k] = x; });
            Object.keys(best).forEach(function (k) {
              var x = best[k], star = x.tile.querySelector('.st-star');
              if (!x.tile.querySelector('.ed-bestkind')) x.tile.insertBefore(el('span', { class: 'ed-rec ed-bestkind', text: '🏆 Best ' + (KINDN[k] || k).replace(/^\S+ /, '').toLowerCase() + (x.real ? ': ' + x.score + '/100' : '') }), x.tile.firstChild);
              if (star && !star.classList.contains('is-on')) star.click();
            });
          }
          var go0 = function () { o.editApi({ inline: host, engine: { size: x[0], category: x[2], auto: true, count: tb.count, spread: isLogoTab || undefined, prefer: prefer || undefined,
            approachName: isLogoTab ? function (k) { return KINDN[k] || k; } : null, onScored: isLogoTab ? bestOfEach : null, business: f.business.value, words: tb.words(), colours: o.colours || '', style: o.style || '', what: (lg && lg.what && lg.what.value) || '',
            brand: locked ? { look: lockB.look, palette: lockB.palette === 'brand' || lockB.palette === '' ? null : Number(lockB.palette), fonts: lockB.fonts } : null, logoUrl: locked ? lockB.logo_url || null : null,
            onDone: function () { chip.textContent = tb.label + ' ✓'; }, extra: function (info) { return [starBtn(info, tb.part)].concat(tb.anim && !o.finish ? animButton(info) : []); } },
            onPick: function (dr) { o.editApi({ draft: dr }); } });
            if (advice) host.insertBefore(advice, host.firstChild);
          };
          if (!isLogoTab || !o.logoPlanApi) return go0();
          host.appendChild(advice);
          o.logoPlanApi({ business: f.business.value, what: (lg && lg.what && lg.what.value) || '', words: tb.words() }).then(function (j) {
            if (j && j.plan) { drawAdvice(j.plan); prefer = j.plan.recommend.map(function (r0) { return r0.approach; }); }
          }).catch(function () { advice.textContent = ''; advice.appendChild(el('small', { text: '🧭 The advice couldn’t load; every kind of logo is still made.' })); }).then(go0);
        }
        // 📍 Google Maps (launch pack): the steps done with the customer on Google, ticked here. All ticked = passed.
        function mapsPage() {
          host.textContent = ''; tb.started = true; pick.hidden = true; again.hidden = true; tb.finishing = true; trayFor(tb);
          var SF = o.finish, steps0 = ['Searched Google Maps first: not already listed (or they claimed the old listing)', 'They own the listing with their own Gmail (we guide, we are not added as manager)',
            'Name, category, address or service area, phone and website or Instagram are filled in', 'Opening hours added', 'Verified (video of the shop and sign, phone code or postcard)',
            '5–10 good photos, the logo and a short description added', 'WhatsApp link added', 'It shows on Google Maps', 'Their review link sent to them to share'];
          var box = el('section', { class: 'st-guide' }, [el('h4', { text: '📍 Google Maps listing: the steps' }), el('p', { class: 'admin-hint', text: 'Done with the customer on Google (business.google.com). Tick each step as it’s done; the order can be sent when all are ticked.' })]);
          var msg = el('p', { class: 'st-guide-msg', role: 'status' }), boxes = [];
          function save() {
            if (!SF || !SF.partManual) return; msg.textContent = 'Saving…';
            SF.partManual('pictures', tb.part, steps0.map(function (t, i) { return { title: t, done: boxes[i].checked }; })).then(function (j) { var c = j.result.counts; msg.textContent = c.must ? '⬜ ' + c.must + ' still to do' : '✅ Every step done'; chip.textContent = tb.label + (c.must ? '' : ' ✓'); }).catch(function (e) { msg.textContent = '⚠ ' + (e.message || e); });
          }
          steps0.forEach(function (t) { var cb = el('input', { type: 'checkbox' }); cb.onchange = save; boxes.push(cb); box.appendChild(el('label', { class: 'st-check' }, [cb, el('span', { text: t })])); });
          box.appendChild(msg); host.appendChild(box);
          if (SF && SF.partGet) SF.partGet('pictures', tb.part).then(function (j) { var it = j && j.result && j.result.items; if (it) it.forEach(function (x, i) { if (boxes[i]) boxes[i].checked = !!x.done; }); if (j && j.result) msg.textContent = j.result.counts.must ? '⬜ ' + j.result.counts.must + ' still to do' : '✅ Every step done'; });
        }
        // ⭐ They chose: no new designs here, only their choice. Finish it (their note or changes made in one tap),
        // animate it, check it, then send. "Make new designs anyway" is there if they change their mind.
        function finish() {
          host.textContent = ''; tb.started = true; pick.hidden = true; again.hidden = true; chip.textContent = tb.label + ' ✓';
          tb.finishing = true; trayFor(tb); // their choice only: nothing to shortlist, so the shortlist bar steps aside
          var rp = o.reply || {}, note = rp.kind === 'changes' ? (rp.request || String(rp.text || '').replace(/^Revision[^:]*:\s*/, '')) : rp.kind === 'chosen' && /note:/.test(rp.text || '') ? String(rp.text).replace(/^.*?note:\s*/, '') : '';
          var out = el('div', { class: 'st-finish-out' }), srcP = null, latest = null;
          // The design as it is now: their choice, or the last fixed version (every fix builds on the one before).
          function src() {
            if (latest) return Promise.resolve(latest);
            if (!srcP) srcP = (o.finish && o.finish.latestSrc ? o.finish.latestSrc(tb.part) : Promise.resolve(null)).then(function (fx) {
              // The last fix kept in Final files. Its size comes from their original choice when it wasn't kept with it
              // (fixes saved before), else the design would be drawn on the wrong canvas and look zoomed in.
              if (fx && fx.size) { latest = { data: fx.data, size: fx.size, back: fx.back || null }; state.latestDesign = latest; return latest; }
              var orig = o.srcApi ? o.srcApi(ch.i, ch.url) : Promise.reject(new Error('Open the studio from the order.'));
              if (fx) return orig.then(function (or) { state.repairSize = true; latest = { data: fx.data, size: (or && or.size) || '' }; state.latestDesign = latest; return latest; }, function () { latest = { data: fx.data, size: '' }; state.latestDesign = latest; return latest; });
              return orig;
              return o.srcApi ? o.srcApi(ch.i, ch.url) : Promise.reject(new Error('Open the studio from the order.'));
            });
            srcP.catch(function () { srcP = null; }); return srcP;
          }
          // 🪪 A business card's correction runs on its back too ("change the phone number" is usually on the back); only
          // what changed is kept. Returns what was done on the back.
          function editBack(back, text) {
            if ((tb.kind || '') !== 'card' || !back || !o.finish || !o.finish.edit) return Promise.resolve({ back: back, done: [] });
            return o.finish.edit(back, text, false).then(function (rb) { var d0 = (rb && rb.done) || []; return { back: d0.length ? rb.data : back, done: d0.map(function (x) { return 'Back: ' + x; }) }; }).catch(function () { return { back: back, done: [] }; });
          }
          // 📦 What they'll get, always first and in order: the flyer, the tall status picture, the moving flyer and the
          // status video, straight from Final files. A fix replaces the one it changes, right here.
          var pkg = el('div', { class: 'st-pkg' });
          var KIND = tb.kind || 'flyer', isKit = KIND !== 'flyer';
          function kitDraw(F0) {
            var spec = (F0.pkgSpec && F0.pkgSpec(KIND, tabs.some(function (t) { return t.kind === 'social'; }), tb.names)) || [], files = (F0.finalFiles ? F0.finalFiles() : []).filter(function (f) { return f.pkg && f.part === tb.part; });
            pkg.textContent = '';
            pkg.appendChild(el('b', { text: (tb.step === 'send' ? '📦 What they’ll get: ' : '🗂 ') + tb.label.replace(/^\S+ /, '') + ' (' + spec.length + ' files)' }));
            var grid = el('div', { class: 'st-pkg-grid' }, spec.map(function (sp, n) {
              var f = files.filter(function (x) { return x.pkg === sp[0]; }).pop(), u = f ? f.url + (f.url.indexOf('?') >= 0 ? '&' : '?') + 'v=' + encodeURIComponent(f.at || '') : '';
              var dark = sp[0] === 'logo-white', media = !f ? el('div', { class: 'st-pkg-empty', text: 'Made with 📦 Make the files' })
                : /\.pdf$/i.test(f.name) ? el('a', { class: 'st-pkg-pdf', href: u, target: '_blank', rel: 'noopener', text: '📄 PDF · open' })
                : el('a', { href: u, target: '_blank', rel: 'noopener', class: dark ? 'st-pkg-dark' : (/\.png$/i.test(f.name) ? 'st-pkg-check' : '') }, [el('img', { src: u, alt: sp[1] })]);
              // 🕒 When each file was made: after "Make the files again" every tile shows the new time.
              var made = f && f.at ? new Date(f.at) : null, ago = made && !isNaN(made) ? (Date.now() - made < 864e5 ? made.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : made.toLocaleDateString([], { day: 'numeric', month: 'short' })) : '';
              return el('div', { class: 'st-pkg-tile' + (f ? ' is-done' : '') }, [media, el('small', { text: (f ? '✅ ' : '⬜ ') + (n + 1) + '. ' + sp[1] }), ago ? el('span', { class: 'st-pkg-time', text: 'made ' + ago }) : null]);
            }));
            pkg.appendChild(grid);
          }
          function pkgDraw() {
            var F0 = o.finish; if (!F0) return;
            if (isKit && tb.step !== 'animation') return kitDraw(F0);
            var files = F0.finalFiles ? F0.finalFiles() : [], find = function (re) { return files.filter(function (f) { return re.test(f.name); }).pop(); };
            var flyer = find(/-final\.(jpe?g|png|webp)$/i), stat = find(/-status\.(jpe?g|png)$/i), vid = find(/^(?!.*-status\.mp4$).*\.mp4$/i), svid = find(/-status\.mp4$/i);
            pkg.textContent = '';
            var stp = tb.step || 'pictures', showPics = stp !== 'animation', showVids = o.animated && stp !== 'pictures';
            pkg.appendChild(el('b', { text: stp === 'pictures' ? '🖼 The pictures (flyer + status picture)' : stp === 'animation' ? '🎬 The videos (moving flyer + status video)' : '📦 What they’ll get' + (o.animated ? ' (4 things)' : '') }));
            function tile(n, label, f, fallback, isVid, wait) {
              // The newest copy (a same-name replacement mustn't show the old one from the phone's cache); videos show a
              // moment near the end, when the whole design is on screen, not the empty first frame.
              var u = f ? f.url + (f.url.indexOf('?') >= 0 ? '&' : '?') + 'v=' + encodeURIComponent(f.at || f.size || '') : '';
              var media = f ? (isVid ? el('video', { src: u + '#t=3.5', controls: '', playsinline: '', muted: '', loop: '', preload: 'metadata' }) : el('a', { href: u, target: '_blank', rel: 'noopener' }, [el('img', { src: u, alt: label })]))
                : fallback ? el('img', { src: fallback, alt: label, style: 'opacity:.55' }) : el('div', { class: 'st-pkg-empty', text: wait });
              return el('div', { class: 'st-pkg-tile' + (f ? ' is-done' : '') }, [media, el('small', { text: (f ? '✅ ' : '⬜ ') + n + '. ' + label })]);
            }
            var grid = el('div', { class: 'st-pkg-grid' }, (showPics ? [
              tile(1, 'Flyer', flyer, ch.url, false, ''), tile(2, 'Status picture (9:16)', stat, null, false, 'Made by itself when the flyer goes into Final files')] : [])
              .concat(showVids ? [tile(3, KIND === 'invite' ? 'Moving e-invite' : KIND === 'posts' ? 'Moving post' : KIND === 'season' ? 'Moving design' : 'Moving flyer', vid, null, true, 'Tap 🎬 Make both videos')].concat(KIND === 'invite' ? [] : [tile(4, 'Status video (9:16)', svid, null, true, 'Recorded by itself right after the moving flyer')]) : []));
            pkg.appendChild(grid);
            // The pictures changed after the videos were made: the videos show the old version.
            if (showVids && stp === 'animation' && vid && flyer && String(flyer.at || '') > String(vid.at || '')) pkg.appendChild(el('p', { class: 'st-warn', text: '⚠ The pictures were corrected after these videos were made. Make the videos again so they match.' }));
            if (showPics && !flyer) pkg.appendChild(el('small', { class: 'admin-hint', text: '📦 Putting their choice in Final files (clean, full size) with its status picture…' }));
          }
          tb.hooks = tb.hooks || {};
          window.__pkgRedraw = tb.hooks.__pkgRedraw = function () { if (pkg.isConnected) pkgDraw(); if (window.__stepsRedraw) window.__stepsRedraw(); };
          function dims(j) { var z = window.SirEditor && window.SirEditor.SIZES && window.SirEditor.SIZES[j.size]; var bg = (j.data.objects || [])[0] || {}; return z ? { w: z.w, h: z.h } : { w: Math.round(bg.width || 1080), h: Math.round(bg.height || 1350) }; }
          function openEd(data, size, title) { o.editApi({ draft: { size: size || 'post', title: title, data: data, source: 'engine' } }); }
          function fail(e) { out.textContent = '⚠ ' + (e.message || e); }
          var vid = o.finish && o.finish.video && o.finish.video();
          pkgDraw();
          var picsBody = el('div', {}, [
            !o.finish && ch.url ? el('a', { href: ch.url, target: '_blank', rel: 'noopener', title: 'See it full size' }, [el('img', { class: 'st-changed-pic', src: ch.url, alt: 'Their choice: ' + ch.name })]) : null,
            !o.finish && vid ? el('video', { class: 'st-changed-pic', src: vid.url, controls: '', playsinline: '', muted: '', preload: 'metadata' }) : null,
            el('p', { class: 'admin-hint', text: '⭐ Working on their choice only (no new designs here). ' + (note ? 'Their note: “' + note + '”' : 'They didn’t ask for changes.') }),
            el('div', { class: 'admin-actions' }, [
              note && o.changesApi ? el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: '✨ Make their changes', onclick: function (e) {
                var b = e.currentTarget; b.disabled = true; out.textContent = '✨ Making their changes…';
                o.changesApi(ch.i, note, ch.url).then(function (j) { b.disabled = false; changed(j); }).catch(function (er) { b.disabled = false; fail(er); });
              } }) : null,
              el('button', { class: 'admin-btn', type: 'button', text: '🖌 Edit their choice', onclick: function () { src().then(function (j) { openEd(j.data, j.size, (f.business.value || 'Design') + ' · ' + ch.name); }).catch(fail); } }),
              tb.anim && !o.finish ? el('button', { class: 'admin-btn', type: 'button', text: '🎬 Animate their choice', onclick: function () { src().then(function (j) { animate(j.data, j.size); }).catch(fail); } }) : null,
              // 🔍 The professional check of their choice: score, what to fix, ✨ one tap fixes it (then re-checked).
              // (The professional check is the step's own check, below.)
            ]),
            o.finish ? el('div', { class: 'admin-actions' }, [(function () { var ta = el('textarea', { rows: '2', maxlength: '600', placeholder: 'Anything to correct on their choice? Type it, e.g. Make the phone number bigger' }); return ta; })()].concat([el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '✨ Correct it (no editor)', onclick: function (e) {
              var ta = e.currentTarget.previousSibling, txt = ta.value.trim(); if (txt.length < 3) { ta.focus(); return; } var b = e.currentTarget; b.disabled = true; out.textContent = '✨ Correcting…';
              src().then(function (j) { return o.finish.edit(j.data, txt, false).then(function (r) { return editBack(j.back, txt).then(function (bk) { latest = latest || { data: j.data, size: j.size, back: j.back || null }; latest.back = bk.back; r.done = (r.done || []).concat(bk.done); if (bk.done.length) r.cannot = []; return r; }); }).then(function (r) { b.disabled = false; ta.value = ''; changed({ data: r.data, size: j.size, done: r.done, cannot: r.cannot, title: (f.business.value || 'Design') + ' · ' + ch.name }); }); }).catch(function (er) { b.disabled = false; fail(er); });
            } })])) : null,
            note ? el('p', { class: 'admin-meta', text: 'After their changes: in the editor ✅ Checklist → ➕ Add to the order for approval, then 👀 Send for approval on the order.' }) : null,
            out, isKit ? null : statusBox(), o.finish ? null : sendBox(),
            el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '↻ Make new designs anyway (only if they want something different)', onclick: function () { if (!confirm('They already chose ' + ch.name + '. Make new designs anyway?')) return; tb.forceNew = true; if (animSlot) { animSlot.hidden = false; panel.insertBefore(animSlot, host.nextSibling); } pick.hidden = false; again.hidden = false; start(); } })]);
          // 1️⃣ Pictures → 2️⃣ Animation → 3️⃣ Send: each step on its own page with its own check, so a correction on the
          // flyer never touches videos that were already good, and the last page only brings everything together to send.
          var box = el('div', { class: 'st-finish' });
          if (!o.finish) { box.appendChild(picsBody); }
          else {
            var canAnim = !isKit || KIND === 'posts' || KIND === 'invite' || KIND === 'season', SF = o.finish, order = o.animated && canAnim ? ['pictures', 'animation', 'send'] : ['pictures', 'send'];
            var KN = { flyer: '🖼 Pictures', logo: '🔤 Logo files', card: '🪪 Card files', letterhead: '📄 Letterhead files', social: '📱 Template files', menu: '📋 Menu files', posts: '📱 The 5 posts', invite: '💌 Invitation files', season: '🎉 The designs', custom: '🧩 Design files' };
            var names = { pictures: KN[KIND] || '🖼 Pictures', animation: '🎬 Animation', send: '📦 Send' }, partOf = { pictures: 'pictures', animation: 'videos' };
            state.brandKit = tabs.some(function (t) { return t.kind === 'social'; });
            // Every part of the order and its kind: the Send page needs all of them passed.
            SF.parts = tabs.map(function (t) { return { part: t.part, kind: t.kind || 'flyer', label: t.label, anim: (!!t.anim && !!o.animated) || ((t.kind || 'flyer') === 'flyer' && !!o.animated) }; });
            var CKIND = KIND === 'season' ? 'season:' + (tb.names || []).length : KIND; // the check needs how many seasonal designs
            var logoFirst = KIND !== 'logo' && tabs.some(function (t) { return t.kind === 'logo'; }), logoOk = !logoFirst;
            var stState = {}, bar = el('div', { class: 'st-steps', role: 'tablist' });
            var pages = { pictures: el('div', { class: 'st-step' }), animation: el('div', { class: 'st-step' }), send: el('div', { class: 'st-step' }) };
            function stepOk(k) { var x = stState[k]; return !!(x && x.fresh && x.result && !x.result.counts.must); }
            function drawBar() {
              bar.textContent = ''; drawNexts();
              order.forEach(function (k, i) {
                var done = k !== 'send' && stepOk(k), open = !i || readyUpTo(order[i - 1]);
                bar.appendChild(el('button', { class: 'st-stepbtn' + ((tb.step || 'pictures') === k ? ' is-on' : '') + (done ? ' is-done' : ''), type: 'button', role: 'tab', disabled: open ? null : '', title: open ? '' : whyNot(order[i - 1]), text: (done ? '✅ ' : open ? (i + 1) + '. ' : '🔒 ') + names[k], onclick: function () { if (open) go(k); } }));
              });
            }
            window.__stepsRedraw = tb.hooks.__stepsRedraw = function () { if (bar.isConnected) { loadState(); if (typeof drawMake === 'function') drawMake(); } };
            function loadState() {
              return Promise.all(['pictures', 'animation'].filter(function (k) { return order.indexOf(k) >= 0; }).map(function (k) {
                return SF.partGet ? SF.partGet(partOf[k], tb.part).then(function (j) { stState[k] = j || null; }) : null;
              }).concat(logoFirst ? [SF.partGet('pictures', 'Logo').then(function (j) { logoOk = !!(j && j.fresh && j.result && !j.result.counts.must); })] : [])
                .concat([drawSendList()])).then(function () { drawBar(); drawChecks(); drawLock(); });
            }
            // The step's own check: score, what's wrong and how to fix it.
            var checkBox = { pictures: el('div', { class: 'st-stepcheck' }), animation: el('div', { class: 'st-stepcheck' }) };
            function drawCheck(k) {
              var w = checkBox[k], x = stState[k], rs = x && x.result; w.textContent = '';
              var btn = el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: '🔍 Professional check (' + (k === 'pictures' ? (isKit ? 'the files' : 'the 2 pictures') : 'the 2 videos') + ')', onclick: function (e) {
                var b = e.currentTarget; b.disabled = true; b.textContent = '🔍 Checking… (about a minute)';
                SF.partCheck(partOf[k], tb.part, CKIND, true).then(function (j) { stState[k] = j; drawBar(); drawChecks(); drawSendList(); }).catch(function (er) { b.disabled = false; b.textContent = '🔍 Try the check again'; w.appendChild(el('p', { class: 'st-warn', text: '⚠ ' + (er.message || er) })); });
              } });
              w.appendChild(btn);
              if (!rs) { w.appendChild(el('p', { class: 'admin-hint', text: k === 'pictures' ? (isKit ? 'Checks every file they’ll get for this part, word for word against the order, the strictest way.' : 'Checks the flyer and status picture they’ll get, word for word against the order.') : 'Checks the moving flyer and status video they’ll get against the checked flyer.' })); return; }
              var must = rs.findings.filter(function (f) { return f.sev === 'must'; }), should = rs.findings.filter(function (f) { return f.sev !== 'must'; });
              w.appendChild(el('p', { class: 'st-score ' + (must.length ? 'is-bad' : 'is-good'), text: (must.length ? '⚠ ' : '✅ ') + rs.score + '/100 · ' + (x.fresh ? rs.verdict : 'Changed since this check: check again') }));
              if (rs.summary) w.appendChild(el('p', { class: 'admin-hint', text: rs.summary }));
              if (rs.same) w.appendChild(el('p', { class: 'admin-hint', text: '↺ Nothing changed since the last check, so this is the same result. Make a fix first, then check again.' }));
              must.concat(should).forEach(function (f) {
                // 👍 Staff can overrule the AI: a finding that isn't really a problem goes, and stays gone on later checks.
                var nap = /^ai_/.test(f.key || '') && SF.partDismiss ? el('button', { class: 'admin-btn admin-btn--small st-nap', type: 'button', text: '👍 Not a problem', onclick: function (e) {
                  var b = e.currentTarget; b.disabled = true; b.textContent = '…';
                  SF.partDismiss(partOf[k], tb.part, f.key).then(function (j) { stState[k] = j; drawBar(); drawChecks(); drawSendList(); }).catch(function (er) { b.disabled = false; b.textContent = '⚠ ' + (er.message || er); });
                } }) : null;
                w.appendChild(el('div', { class: 'st-finding' }, [el('b', { text: (f.sev === 'must' ? '🔴 ' : f.sev === 'should' ? '🟠 ' : '🔹 ') + f.title }), f.fix ? el('small', { text: 'Fix: ' + f.fix }) : null, nap]));
              });
              // 📱 The status picture doesn't match the flyer: made again from the flyer (the flyer itself isn't touched).
              var stBad = rs.findings.some(function (f) { return f.key === 'status_old' || (f.sev === 'must' && /status|9:16|tall/i.test(f.title + ' ' + (f.where || []).join(' '))); });
              if (k === 'pictures' && stBad && x.fresh && !isKit) {
                var smsg = el('small', { class: 'admin-hint', role: 'status' });
                w.append(el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: '✨ Make the status picture again from the flyer', onclick: function (e) {
                  var b = e.currentTarget; b.disabled = true; smsg.textContent = '📱 Making it from the flyer…';
                  src().then(function (j) { return SF.statusFrom(j.data, null); }).then(function () {
                    if (window.__pkgRedraw) window.__pkgRedraw(); smsg.textContent = '🔍 Checking the pictures again…';
                    return SF.partCheck('pictures').then(function (j2) { stState.pictures = j2; drawBar(); drawChecks(); });
                  }).catch(function (er) { b.disabled = false; smsg.textContent = '⚠ ' + (er.message || er); });
                } }), smsg);
              }
              var isSet = KIND === 'posts' || KIND === 'season';
              if (k === 'pictures' && (must.length || should.length) && x.fresh && isSet) {
                // 📱 A set: each post's problems come from placing its words, so the files are made again with the designer
                // rules (each post only its own words, no repeats, nothing off the edge) and checked again. No AI guesswork.
                var fmsg = el('p', { class: 'st-guide-msg', role: 'status' });
                // Only the posts with a problem are made again; a problem not tied to one post makes them all again.
                var nums = must.concat(should).map(function (f) { var m = /^(?:Post|Design) (\d+)$/.exec((f.where || [])[0] || ''); return m ? Number(m[1]) : 0; });
                var only = nums.indexOf(0) >= 0 ? null : nums.filter(function (n, i) { return nums.indexOf(n) === i; }).sort();
                w.append(el('button', { class: 'admin-btn', type: 'button', text: only ? '✨ Fix ' + (KIND === 'posts' ? 'post ' : 'design ') + only.join(' and ') + ' (make ' + (only.length > 1 ? 'them' : 'it') + ' again)' : '✨ Fix all ' + (must.length + should.length) + ' and make the files again', onclick: function (e) {
                  var b = e.currentTarget; b.disabled = true; fmsg.textContent = '📦 Making ' + (only ? (KIND === 'posts' ? 'post ' : 'design ') + only.join(' and ') : 'all the ' + (KIND === 'posts' ? 'posts' : 'designs')) + ' again with the fixes…';
                  mfBtn.__only = only;
                  var watch = setInterval(function () { var m = mfMsg.textContent; if (m) fmsg.textContent = m; if (!mfBtn.disabled) { clearInterval(watch); b.disabled = false; fmsg.textContent = /⚠/.test(m) ? m : '✅ Made again and checked (the result is above).'; } }, 700);
                  mfBtn.click();
                } }), fmsg, el('p', { class: 'admin-hint', text: 'If something is still wrong in a post’s words, change them in ✏️ The words for each post, then make the files again.' }));
              }
              if (k === 'pictures' && (must.length || should.length) && x.fresh && !isSet) w.appendChild(el('button', { class: 'admin-btn', type: 'button', text: '✨ Fix all ' + (must.length + should.length) + (isKit ? ' and make the files again' : ' on the flyer and status picture'), onclick: function () {
                var all = must.concat(should), mech = all.filter(function (f) { return /^(no_flyer|no_status|status_old|missing_)/.test(f.key || ''); }), design = all.filter(function (f) { return mech.indexOf(f) < 0; });
                var step0 = !mech.length ? Promise.resolve() : (isKit ? (mfBtn.click(), Promise.resolve()) : (mech.some(function (f) { return f.key === 'no_flyer'; }) ? putChoice(true) : src().then(function (j) { return SF.statusFrom(j.data, null); }).then(function () { if (window.__pkgRedraw) window.__pkgRedraw(); return window.__stepRecheck('pictures'); })));
                step0.then(function () {
                  if (!design.length) return;
                  // Only the design changes go to the AI, short and clear (a long list makes it slow).
                  var txt = design.slice(0, 6).map(function (f) { return f.fix || f.title; }).join('. ');
                  // 🪪 A card: the fixes never take away what a card must keep.
                  if (KIND === 'card') txt = 'Keep the QR code, the BK monogram, the person\u2019s name and role and every contact detail exactly as they are; keep each contact detail on one line. Change only this: ' + txt;
                  var ta0 = pages.pictures.querySelector('textarea'), bt0 = ta0 && ta0.nextSibling; if (!ta0 || !bt0) return; ta0.value = txt.slice(0, 590); bt0.click();
                });
              } }));
              // 🎬 The videos are made again from the checked pictures (same movement), then checked again by themselves.
              if (k === 'animation' && (must.length || should.length) && x.fresh) {
                var vmsg = el('small', { class: 'admin-hint', role: 'status' });
                w.append(el('button', { class: 'admin-btn', type: 'button', text: '✨ Fix it: make both videos again from the checked pictures', onclick: function (e) {
                  var b = e.currentTarget; b.disabled = true; vmsg.textContent = '🎬 Making the videos again (keep this screen open)…';
                  state.afterVideos = function () { vmsg.textContent = '🔍 Checking the new videos…'; SF.partCheck('videos').then(function (j) { stState.animation = j; drawBar(); drawChecks(); }).catch(function (er) { vmsg.textContent = '⚠ ' + (er.message || er); }); };
                  if (window.__makeVideos) { window.__makeVideos(); vmsg.textContent = '🎬 Making them again: see step ①.'; return; }
                } }), vmsg);
              }
            }
            // 📦 Their choice into Final files: the clean flyer from its editable design and the status picture from the same
            // design, so the two always match. Done by itself when the Pictures page opens without them (no AI needed).
            var putting = null;
            function putChoice(force) {
              if (isKit || !SF.addFinal || putting) return putting || Promise.resolve();
              var fl = (SF.finalFiles ? SF.finalFiles() : []);
              var hasFlyer = fl.some(function (f) { return /-final\.(jpe?g|png|webp)$/i.test(f.name) && f.from !== 'video'; });
              if (hasFlyer && !force) return Promise.resolve();
              putting = src().then(function (j) {
                return SF.render(j.data, j.size, 2400).then(function (b64) {
                  return SF.addFinal(b64, String(tb.part || 'design').toLowerCase() + '-final', j.data, j.size).then(function () { return SF.statusFrom(j.data, b64); });
                });
              }).then(function () { putting = null; if (window.__pkgRedraw) window.__pkgRedraw(); return window.__stepRecheck ? window.__stepRecheck('pictures') : null; })
                .catch(function (er) { putting = null; var p0 = pkg.querySelector('.admin-hint'); if (p0) p0.textContent = '⚠ Couldn’t put it in Final files: ' + (er.message || er) + '. Make a correction to try again.'; });
              return putting;
            }
            tb.hooks.__putChoice = putChoice;
            window.__stepRecheck = tb.hooks.__stepRecheck = function (k) { return SF.partCheck(partOf[k] || k, tb.part, CKIND).then(function (j) { stState[k] = j; drawBar(); drawChecks(); drawSendList(); }).catch(function () {}); };
            // 📦 Make the files (other kinds): every file of this part's package from the design as it is now.
            var mfBtn = el('button', { class: 'admin-btn admin-btn--primary st-guide-btn', type: 'button', text: '📦 Make the files' }), mfMsg = el('p', { class: 'st-guide-msg', role: 'status' });
            // 📱 The words of each of the 5 posts: what the customer wrote, the rest suggested (✨), all checkable here first.
            var postBoxes = [], postsBox = null;
            if (KIND === 'posts' || KIND === 'season') {
              var NM = KIND === 'season' ? tb.names : ['Post 1', 'Post 2', 'Post 3', 'Post 4', 'Post 5'];
              postsBox = el('section', { class: 'st-guide' }, [el('h4', { text: KIND === 'season' ? '✏️ The words for each design' : '✏️ The words for each post' }), el('p', { class: 'admin-hint', text: 'Loading what they asked for…' })]);
              (SF.postsPlan ? SF.postsPlan({ words: o.words || '', count: NM.length, names: KIND === 'season' ? NM : [] }) : Promise.resolve({ posts: [] })).then(function (j) {
                postsBox.lastChild.remove();
                var saved = tb.postsWords || null;
                (j.posts || []).concat([{}, {}, {}, {}, {}]).slice(0, NM.length).forEach(function (p0, i) {
                  var ta = el('textarea', { rows: '3', maxlength: '400', placeholder: NM[i] + ': a short headline, then a line or two' }); ta.value = saved ? saved[i] : (p0.words || '');
                  postBoxes.push(ta);
                  postsBox.appendChild(el('label', { class: 'st-postw' }, [el('b', { text: NM[i] + (p0.suggested && !saved ? ' ✨ suggested: check it' : '') }), ta]));
                });
              }).catch(function () { postsBox.lastChild.textContent = 'Type the words for each post.'; });
            }
            mfBtn.onclick = function () {
              var pw = postBoxes.map(function (t) { return t.value.trim(); });
              if (KIND === 'posts' || KIND === 'season') { if (pw.filter(Boolean).length < pw.length || !pw.length) { mfMsg.textContent = '⚠ Fill in the words for every design first.'; return; } tb.postsWords = pw; }
              mfBtn.disabled = true; mfMsg.textContent = '📦 Getting their design…';
              var only = mfBtn.__only || null; mfBtn.__only = null;
              src().then(function (j) { return SF.makePackage(KIND, tb.part, { data: j.data, size: j.size, back: j.back || null, kit: state.brandKit, posts: tb.postsWords, names: tb.names, only: only }, function (t) { mfMsg.textContent = t; }); }).then(function () {
                if (window.__pkgRedraw) window.__pkgRedraw(); mfMsg.textContent = '✅ Made. 🔍 Checking them…'; return window.__stepRecheck('pictures');
              }).then(function () { mfBtn.disabled = false; mfBtn.textContent = '📦 Make the files again'; mfMsg.textContent = '✅ Made and checked (see below).'; })
                .catch(function (er) { mfBtn.disabled = false; mfMsg.textContent = '⚠ ' + (er.message || er); });
            };
            // 🔤 Brand kits: every part uses the logo, so the logo is finished and checked first.
            var lockBox = el('div', { class: 'st-guide', hidden: '' }, [el('h4', { text: '🔒 Finish the 🔤 Logo first' }), el('p', { class: 'admin-hint', text: 'Every part of the kit uses the logo. Open the 🔤 Logo tab, make its files and pass its check, then come back.' })]);
            function drawLock() { if (!logoFirst) return; lockBox.hidden = logoOk; [].forEach.call(pages.pictures.children, function (c) { if (c !== lockBox && c !== pkg) c.hidden = !logoOk; }); }
            // The Send page: every part of the order with its check, so nothing goes out half done.
            var sendList = el('div', { class: 'st-guide' });
            function drawSendList() {
              if (!SF.parts || SF.parts.length < 2) { sendList.hidden = true; return Promise.resolve(); }
              return Promise.all(SF.parts.map(function (p) { return SF.partGet('pictures', p.part).then(function (j) { return { p: p, ok: !!(j && j.fresh && j.result && !j.result.counts.must), j: j }; }); })).then(function (xs) {
                sendList.hidden = false; sendList.textContent = '';
                sendList.appendChild(el('h4', { text: 'Every part of the order' }));
                xs.forEach(function (x) { sendList.appendChild(el('p', { class: 'st-guide-msg', text: (x.ok ? '✅ ' : '⬜ ') + x.p.label + (x.ok ? ' · ' + x.j.result.score + '/100' : x.j && x.j.result ? ' · changed or not passed: check again' : ' · not checked yet') })); });
              });
            }
            function drawChecks() {
              drawCheck('pictures'); if (o.animated) drawCheck('animation');
              var left = order.filter(function (k) { return k !== 'send' && !stepOk(k); }).map(function (k) { return names[k]; });
              sendHint.textContent = left.length ? '⚠ Not checked yet (or changed since): ' + left.join(', ') + '. Go back and check first.' : '✅ Each part passed its own check. Open the link first to see what they’ll get, then send it.';
            }
            // A page opens only when this one and every page before it passed its check (after the last change).
            function readyUpTo(k) { var i = order.indexOf(k); return order.slice(0, i + 1).every(function (n) { return n === 'send' || stepOk(n); }); }
            function whyNot(k) {
              var n = order.slice(0, order.indexOf(k) + 1).filter(function (m) { return m !== 'send' && !stepOk(m); })[0]; if (!n) return '';
              var x = stState[n], rs = x && x.result;
              return !rs ? 'Run the professional check on ' + names[n] + ' first.' : !x.fresh ? names[n] + ' changed after the check: check again.' : 'Fix the must-fix items on ' + names[n] + ', then check again.';
            }
            var nexts = [];
            function nextBtn(k) {
              var i = order.indexOf(k), nx = order[i + 1]; if (!nx) return null;
              var b = el('button', { class: 'admin-btn admin-btn--primary st-next', type: 'button', disabled: '', text: 'Next: ' + names[nx] + ' →', onclick: function () { if (readyUpTo(k)) go(nx); } });
              var why = el('small', { class: 'admin-hint st-nextwhy' });
              nexts.push({ k: k, b: b, why: why });
              return el('div', { class: 'st-nextwrap' }, [b, why]);
            }
            function drawNexts() { nexts.forEach(function (n) { var ok = readyUpTo(n.k); n.b.disabled = !ok; n.why.textContent = ok ? '' : '🔒 ' + whyNot(n.k); }); }
            // 1. Pictures: the flyer and the tall status picture, corrected here until they're right.
            // ↺ Start again from the customer's original choice: every remake builds on the design kept with the first file,
            // and that one may carry earlier fixes (older "Fix all" runs had the AI edit it). This drops them and makes all
            // the files again from what they chose.
            var freshBtn = isKit && KIND !== 'logo' && o.srcApi ? el('button', { class: 'admin-btn st-fresh', type: 'button', text: '↺ Start again from their original choice', onclick: function (e) {
              if (mfBtn.disabled) return; var b = e.currentTarget; b.disabled = true; mfMsg.textContent = '↺ Getting their original choice…';
              o.srcApi(ch.i, ch.url).then(function (or) {
                if (KIND !== 'posts' && KIND !== 'season') { latest = { data: or.data, size: or.size || '', back: or.back || null }; state.latestDesign = latest; srcP = Promise.resolve(latest); b.disabled = false; mfBtn.click(); return; }
                latest = { data: or.data, size: or.size || '', back: or.back || null }; state.latestDesign = latest; srcP = Promise.resolve(latest);
                b.disabled = false; mfBtn.click();
              }).catch(function (er) { b.disabled = false; mfMsg.textContent = '⚠ ' + (er.message || er); });
            } }) : null;
            // ⬇ The chosen design's layout as a file (positions, sizes, fonts, words; photos only as links) so a layout
            // problem can be looked at exactly as it is.
            var dataBtn = (KIND === 'posts' || KIND === 'season') && o.srcApi ? el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '⬇ Download the design file (for checking a layout)', onclick: function (e) {
              var b = e.currentTarget; b.disabled = true;
              Promise.all([o.srcApi(ch.i, ch.url), src().catch(function () { return null; })]).then(function (v) {
                var blob = new Blob([JSON.stringify({ kind: KIND, words: tb.postsWords || null, choice: v[0] && { size: v[0].size, data: v[0].data }, base: v[1] && { size: v[1].size, data: v[1].data } })], { type: 'application/json' });
                var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'design-layout-' + KIND + '.json'; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 2000); b.disabled = false;
              }).catch(function (er) { b.disabled = false; b.textContent = '⚠ ' + (er.message || er); });
            } }) : null;
            if (isKit) pages.pictures.append(lockBox, postsBox || '', el('section', { class: 'st-guide' }, [el('h4', { text: '① Make the files' }), mfBtn, mfMsg, freshBtn ? el('p', { class: 'admin-hint', text: 'Files look the same however often you make them? They may be built on an older fixed copy:' }) : '', freshBtn || '', dataBtn || '']), picsBody,
              el('section', { class: 'st-guide' }, [el('h4', { text: '② Professional check' }), checkBox.pictures]), el('section', { class: 'st-guide' }, [el('h4', { text: '③ Next' }), nextBtn('pictures')]));
            else pages.pictures.append(lockBox, picsBody, checkBox.pictures, nextBtn('pictures') || '');
            // 2. Animation: only the videos, made from the checked pictures.
            // 2. Animation, as three simple steps in order: ① make both videos, ② professional check (runs by itself),
            // ③ next. "Change how it moves" is optional and folded away; after a change, step ① says to make them again.
            var animHost = el('div'), moveTouched = false, making = false;
            var mkMsg = el('p', { class: 'st-guide-msg', role: 'status' }), mkBtn = el('button', { class: 'admin-btn admin-btn--primary st-guide-btn', type: 'button' });
            var moveBox = el('details', { class: 'st-move' }, [el('summary', { text: '🎛 Change how it moves (optional)' }),
              el('p', { class: 'admin-hint', text: 'Pick another style or describe the movement. Then tap ① 🎬 Make the videos again: the videos are only made from step ①.' }), animHost]);
            moveBox.addEventListener('toggle', function () { if (moveBox.open) { moveTouched = true; drawMake(); } });
            // The video maker's progress, shown here (its own panel is folded away).
            try { new MutationObserver(function () { if (making && vidMsg.textContent) mkMsg.textContent = vidMsg.textContent; }).observe(vidMsg, { childList: true, characterData: true, subtree: true }); } catch (e) {}
            function vidState() {
              var fl = (SF.finalFiles && SF.finalFiles()) || [], at = function (re) { var f = fl.filter(function (x) { return re.test(x.name); }).pop(); return f ? String(f.at || '') : ''; };
              var v = at(/^(?!.*-status\.mp4$).*\.mp4$/i), sv = at(/-status\.mp4$/i), pic = at(/-final\.(jpe?g|png|webp)$/i);
              // A kit kind's pictures are its package files (an e-invite has one video, no status video).
              if (isKit) pic = ((SF.finalFiles && SF.finalFiles()) || []).filter(function (x) { return x.pkg && x.part === tb.part && !/pdf$/i.test(x.pkg); }).reduce(function (m, x) { return String(x.at || '') > m ? String(x.at || '') : m; }, '');
              return { none: !v || (!sv && KIND !== 'invite'), old: !!(v && pic && pic > v) };
            }
            function drawMake() {
              if (making) return;
              var vs = vidState();
              mkBtn.disabled = false;
              mkBtn.textContent = vs.none ? '🎬 Make both videos' : '🎬 Make the videos again';
              mkMsg.textContent = vs.none ? 'Makes the moving flyer and the tall status video from the checked pictures (about a minute; keep this screen open).'
                : vs.old ? '⚠ The pictures were corrected after these videos: make them again so they match.'
                : moveTouched ? 'If you changed how it moves, make the videos again to use it.' : '✅ Both videos are made (shown at the top).';
            }
            function makeBoth() {
              making = true; mkBtn.disabled = true; mkBtn.textContent = '🎬 Making the videos…'; mkMsg.textContent = '🎬 Getting the checked pictures…';
              state.afterVideos = function () { making = false; drawMake(); mkMsg.textContent = '✅ Both videos are made. 🔍 Checking them…'; window.__stepRecheck('animation').then(function () { drawMake(); }); };
              src().then(function (j) {
                // 📱 A set: the moving post is post 1 exactly as its file (its own words), not the design with every post's words.
                if ((KIND === 'posts' || KIND === 'season') && SF.layPost && tb.postsWords && tb.postsWords.length) return SF.layPost(j.data, j.size, tb.postsWords, 0).then(function (pd) { state.videoDesign = { data: pd, size: j.size }; return { data: pd, size: j.size }; });
                state.videoDesign = null; return j;
              }).then(function (j) { animate(j.data, j.size, function () { makeVideo(false); }); }).catch(function (er) { making = false; drawMake(); mkMsg.textContent = '⚠ ' + (er.message || er); });
            }
            mkBtn.onclick = makeBoth;
            window.__makeVideos = tb.hooks.__makeVideos = makeBoth;
            var guideRow = function (n, title, kids) { return el('section', { class: 'st-guide' }, [el('h4', { text: n + ' ' + title })].concat(kids)); };
            if (o.animated) pages.animation.append(
              guideRow('①', 'Make the videos', [mkBtn, mkMsg]),
              guideRow('②', 'Professional check', [el('p', { class: 'admin-hint', text: 'Runs by itself when the videos are made.' }), checkBox.animation]),
              guideRow('③', 'Next', [nextBtn('animation')]),
              moveBox);
            // 3. Send: everything together, the payment and the download link. Nothing to check here.
            var sendHint = el('p', { class: 'admin-hint' }); pages.send.append(sendHint, sendList, sendBox());
            function go(k) {
              var i0 = order.indexOf(k); if (i0 > 0 && !readyUpTo(order[i0 - 1])) k = order.filter(function (n, j) { return j === 0 || readyUpTo(order[j - 1]); }).pop();
              tb.step = k; Object.keys(pages).forEach(function (n) { pages[n].hidden = n !== k; });
              pages[k].insertBefore(pkg, pages[k].firstChild); pkgDraw(); drawBar(); if (k === 'animation') drawMake(); if (k === 'send') { loadState(); if (window.__sendRedraw) window.__sendRedraw(); } // fresh from the server each time
              // The animation tools live on the Animation page only.
              if (animSlot) { if (k === 'animation') { animSlot.hidden = false; animHost.appendChild(animSlot); } else { animSlot.hidden = true; panel.insertBefore(animSlot, host.nextSibling); } }
              bar.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
            box.append(bar, pages.pictures, pages.animation, pages.send);
            setTimeout(function () { var want = tb.step; go('pictures'); loadState().then(function () { if (want && want !== 'pictures') go(want); putChoice(); }); }, 0);
          }
          // 📱 Their choice made again in the tall 9:16 shape (WhatsApp status, TikTok): same look, colours and fonts,
          // laid out for the tall screen, so the status fills the screen with the design (no plain bands). Pick one →
          // ✅ it goes into Final files, then 🎬 Animate it for the status video.
          function statusBox() {
            var x = tb.list.filter(function (s) { return s[0] === 'story'; })[0]; if (!x || !o.editApi || x[0] === (ch.size || '')) return null;
            var w = el('div', { class: 'st-statusbox' }), shost = el('div');
            // 📱 Their exact design on the tall screen: the same picture, centred, over a soft blurred copy of itself
            // (how professional status/story versions are made), so nothing about it changes.
            function fitted() {
              var F0 = o.finish;
              return (F0 && F0.statusData ? F0.statusData(ch.i, ch.url) : Promise.resolve(null)).then(function (st) {
                if (st && st.height / st.width > 1.7) return window.SirEditor.renderImage(st.data, st.width, st.height, 1920).then(function (b64) { return 'data:image/jpeg;base64,' + b64; });
                return blurred();
              });
            }
            function blurred() {
              return new Promise(function (ok, bad) {
                var im = new Image(); im.crossOrigin = 'anonymous';
                im.onload = function () {
                  var W = 1080, H = 1920, c = document.createElement('canvas'); c.width = W; c.height = H; var x = c.getContext('2d');
                  var cover = Math.max(W / im.width, H / im.height), cw = im.width * cover, chh = im.height * cover;
                  x.filter = 'blur(42px) brightness(0.72)'; x.drawImage(im, (W - cw) / 2 - 40, (H - chh) / 2 - 40, cw + 80, chh + 80); x.filter = 'none';
                  var fit = Math.min((W - 64) / im.width, (H - 64) / im.height), fw = im.width * fit, fh = im.height * fit, fx = (W - fw) / 2, fy = (H - fh) / 2;
                  x.shadowColor = 'rgba(0,0,0,.35)'; x.shadowBlur = 36; x.shadowOffsetY = 10; x.drawImage(im, fx, fy, fw, fh);
                  try { ok(c.toDataURL('image/jpeg', 0.92)); } catch (e) { bad(e); }
                };
                im.onerror = function () { bad(new Error('Couldn\u2019t open their design')); }; im.src = ch.url;
              });
            }
            var exact = el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: '📱 Make the status version (their exact design)', onclick: function () {
              exact.disabled = true; exact.textContent = 'Making it…'; shost.textContent = '';
              fitted().then(function (url) {
                exact.hidden = true;
                var use = el('button', { class: 'admin-btn admin-btn--small admin-btn--primary', type: 'button', text: '✅ Use as their status', onclick: function () {
                  use.disabled = true; use.textContent = 'Adding…';
                  o.finish.addFinal(url.split(',')[1], 'status').then(function () { use.textContent = '✅ In Final files (their status picture)'; if (window.__sendRedraw) window.__sendRedraw(); }).catch(function (e) { use.disabled = false; use.textContent = '⚠ ' + (e.message || e); });
                } });
                shost.appendChild(el('div', { class: 'st-statusfit' }, [el('img', { src: url, alt: 'Status version of their design', style: 'width:100%;max-width:240px;border-radius:12px;display:block;margin:6px 0' }),
                  el('small', { class: 'admin-hint', text: 'Their design laid out for the tall screen: same words, photos, colours and fonts, no empty space.' }), el('div', { class: 'admin-actions' }, [use])]));
              }).catch(function (e) { exact.disabled = false; exact.textContent = '📱 Make the status version (their exact design)'; shost.textContent = '⚠ ' + (e.message || e); });
            } });
            w.appendChild(exact);
            var go = el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '🎨 Or re-arrange it for the tall screen (new layouts)', onclick: function () {
              go.hidden = true; shost.textContent = '';
              var b = ch.brand && ch.brand.look ? { look: ch.brand.look, palette: ch.brand.palette === 'brand' || ch.brand.palette === '' ? null : Number(ch.brand.palette), fonts: ch.brand.fonts } : null;
              w.insertBefore(el('p', { class: 'admin-hint', text: b ? 'Same look, colours and fonts as their choice, laid out for the tall screen. Pick the one that matches best:' : 'Pick the status version that matches their choice best:' }), shost);
              o.editApi({ inline: shost, engine: { size: 'story', category: x[2], auto: true, count: 3, lite: true, business: f.business.value, words: tb.words(), colours: o.colours || '', style: o.style || '', brand: b, logoUrl: (ch.brand && ch.brand.logo_url) || null,
                extra: function (info) { return [el('button', { class: 'admin-btn admin-btn--small admin-btn--primary', type: 'button', text: '✅ Use as their status', onclick: function (e) {
                  var bt = e.currentTarget; bt.disabled = true; bt.textContent = 'Adding…';
                  window.SirEditor.renderImage(info.data, info.width, info.height, 1920).then(function (b64) { return o.finish.addFinal(b64, 'status'); }).then(function () { bt.textContent = '✅ In Final files (their status picture)'; }).catch(function (er) { bt.disabled = false; bt.textContent = '⚠ ' + (er.message || er); });
                } })].concat(tb.anim && !o.finish ? animButton(Object.assign({}, info, { name: ch.name + ' (status)' })) : []); } },
                onPick: function (dr) { o.editApi({ draft: dr }); } });
            } });
            w.appendChild(go); w.appendChild(shost); return w;
          }
          // 📦 Send it: their choice into Final files → (the video, for animated orders) → payment → the download link.
          function sendBox() {
            var F = o.finish; if (!F) return null;
            var wrap = el('div', { class: 'st-sendbox' }), res = el('div');
            window.__sendRedraw = (tb.hooks = tb.hooks || {}).__sendRedraw = function () { if (wrap.isConnected) draw(); if (window.__pkgRedraw) window.__pkgRedraw(); };
            function draw() {
              wrap.textContent = '';
              var finals = F.finals(), owed = F.unpaid(), hasPic = F.hasFinalFrom ? F.hasFinalFrom(ch.url, ch.newer) : finals.some(function (n) { return /\.(jpe?g|png|webp|pdf)$/i.test(n); }), hasVid = finals.some(function (n) { return /\.mp4$/i.test(n) && !/-status\.mp4$/i.test(n); });
              wrap.appendChild(el('b', { text: '📦 Send their choice' }));
              var ol = el('ol', { class: 'next-steps' });
              function step(done, text, btn) { ol.appendChild(el('li', { class: done ? 'is-done' : '' }, [el('span', { text: (done ? '✅ ' : '⬜ ') + text })].concat(btn ? [btn] : []))); }
              // On the Send page (studio steps) the files were made and checked on their own pages: only payment and the link.
              var stepsMode = !!F.stepsOk;
              if (stepsMode) hasPic = finals.length > 0;
              if (!stepsMode) step(hasPic, hasPic ? 'Their choice is in Final files' : 'Put their choice in Final files', hasPic ? null : el('button', { class: 'admin-btn admin-btn--small admin-btn--primary', type: 'button', text: '📦 Put it in Final files', onclick: function (e) { e.currentTarget.disabled = true; F.fromChoice(ch.i, ch.url, ch.newer, tb.part).then(function () { return F.makeStatus ? F.makeStatus(ch.url, ch.i).catch(function () {}) : null; }).then(draw).catch(fail); } }));
              var hasStatus = finals.some(function (n) { return /-status\.jpg$/i.test(n); }), hasStatusVid = finals.some(function (n) { return /-status\.mp4$/i.test(n); });
              if (!stepsMode) step(hasStatus, hasStatus ? 'Their 9:16 status picture is in Final files' : 'The 9:16 status picture is made by itself when their choice goes into Final files');
              if (o.animated && !stepsMode) step(hasStatusVid, hasStatusVid ? 'The status video (9:16) is in Final files' : 'The status video is recorded by itself right after 🎬 Make the video');
              if (o.animated && !stepsMode) step(hasVid, hasVid ? 'The video is in Final files' : 'The video: 🎬 Animate their choice above → ✅ Check with AI → 🎬 Make the video (it goes into Final files by itself)');
              step(!owed, owed ? 'Payment: ₦' + Number(owed).toLocaleString('en-NG') + ' still to pay (the download link waits for it)' : 'Paid', owed && F.payLink && F.wa ? el('a', { class: 'admin-btn admin-btn--small admin-btn--wa', target: '_blank', rel: 'noopener', href: 'https://wa.me/' + F.wa + '?text=' + encodeURIComponent('Hello ' + F.first + ', your design is ready 🎉 Please pay the balance here and we\'ll send your final files straight away: ' + F.payLink), text: 'Send the payment link' }) : null);
              var sendBtn;
              // The Send button asks the server what's left (a video remade after its check makes that check old), and says
              // exactly what, with a button to check it again right here.
              if (stepsMode && F.stepsReport) F.stepsReport().then(function (left) {
                if (!left.length || !sendBtn) return;
                sendBtn.disabled = true; sendBtn.title = 'Every part must pass its check first';
                var li = el('li', {}, [el('span', { class: 'st-warn', text: '🔒 Before sending:' })]);
                left.forEach(function (x) {
                  var msg0 = el('small', { class: 'admin-hint', role: 'status' });
                  li.appendChild(el('div', { class: 'st-todo' }, [el('span', { text: x.label + ': ' + x.why }), x.part ? el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '🔍 Check it again', onclick: function (e) {
                    var bb = e.currentTarget; bb.disabled = true; msg0.textContent = 'Checking… (about a minute)';
                    F.partCheck(x.what, x.part, x.kind === 'season' ? 'season:' + ((tabs.filter(function (t) { return t.part === x.part; })[0] || {}).names || []).length : x.kind).then(function () { msg0.textContent = ''; draw(); if (window.__stepsRedraw) window.__stepsRedraw(); })
                      .catch(function (er) { bb.disabled = false; msg0.textContent = '⚠ ' + (er.message || er); });
                  } }) : null, msg0]));
                });
                ol.appendChild(li);
              });
              step(false, 'Send the download link', sendBtn = el('button', { class: 'admin-btn admin-btn--small admin-btn--primary', type: 'button', text: '📦 Send download link', disabled: !hasPic || owed ? '' : null, onclick: function (e) {
                var b = e.currentTarget; b.disabled = true; res.textContent = '';
                F.deliver().then(function (j) { b.disabled = false; if (!j) return; var txt = 'Hello ' + F.first + ', your final files are ready 🎉\nDownload them here (the link works for ' + j.days + ' day' + (j.days > 1 ? 's' : '') + '): ' + j.link + '\nThank you for choosing SIRRADDO!';
                  res.appendChild(el('p', { class: 'admin-hint', text: '✅ Download link ready. Open it first to check the files, then send it.' }));
                  res.appendChild(el('a', { class: 'admin-btn', target: '_blank', rel: 'noopener', href: j.link, text: '👀 See what they’ll get' }));
                  if (F.wa) res.appendChild(el('a', { class: 'admin-btn admin-btn--wa', target: '_blank', rel: 'noopener', href: 'https://wa.me/' + F.wa + '?text=' + encodeURIComponent(txt), text: 'Send it on WhatsApp' }));
                  if (o.markDelivered) res.appendChild(el('button', { class: 'admin-btn', type: 'button', text: '✅ Mark as delivered', onclick: function (ev) { ev.currentTarget.disabled = true; Promise.resolve(o.markDelivered()).then(function () { res.appendChild(el('p', { class: 'admin-meta', text: '✅ Marked delivered.' })); }); } }));
                }).catch(function (er) { b.disabled = false; res.textContent = '⚠ ' + (er.message || er); });
              } }));
              wrap.appendChild(ol); wrap.appendChild(res);
            }
            draw(); return wrap;
          }
          // ✏️ The changed design, all without the editor: see it, the check runs by itself, ✨ fix what it found or type
          // another correction, then ✅ send it to them for approval. (🖌 Edit by hand stays as an option.)
          function changed(j) {
            var F = o.finish, data = j.data, size = j.size || 'post', round = 0, edited = !j.checkOnly;
            out.textContent = '';
            var pic = el('img', { class: 'st-changed-pic', alt: 'The changed design' }), info = el('div'), chk = el('div', { class: 'admin-hint' }), sent = el('div');
            var more = el('textarea', { rows: '2', maxlength: '600', placeholder: 'Another correction? e.g. Make the phone number white and the headline a bit smaller' });
            function say(done, cannot) { info.textContent = ''; info.appendChild(el('p', { text: done.length ? '✅ ' + done.join(' · ') : j.checkOnly && !round ? '🔍 Their design as it is now:' : '👍 Nothing needed changing.' })); if ((cannot || []).length) info.appendChild(el('p', { class: 'admin-hint', text: '🙋 Needs you: ' + cannot.join(' · ') })); }
            function redraw() {
              if (!F) return Promise.resolve();
              pic.removeAttribute('src'); chk.textContent = '🖼 Drawing it…';
              return F.render(data, size, 1600).then(function (b64) { pic.src = 'data:image/jpeg;base64,' + b64; last64 = b64; chk.textContent = '🔍 Checking it…';
                return F.check(b64).then(function (r) {
                  chk.textContent = '';
                  var fixes = (r.issues || []).filter(function (x) { return x.level !== 'tip' && x.fix; });
                  chk.appendChild(el('p', { text: (r.score >= 90 ? '✅ ' : '⚠️ ') + 'Check: ' + (r.score || '?') + '/100' + (r.summary ? ' · ' + r.summary : '') }));
                  if (fixes.length && round < 3) chk.appendChild(el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '✨ Fix what the check found (' + fixes.length + ')', onclick: function (e) { e.currentTarget.disabled = true; correct(fixes.map(function (x) { return (x.where ? x.where + ': ' : '') + x.fix; }).join('\n'), false); } }));
                }).catch(function () { chk.textContent = ''; });
              });
            }
            var last64 = null;
            function correct(text, fromCustomer) {
              if (!F || text.trim().length < 3) return; round++; info.textContent = '✨ Correcting…';
              F.edit(data, text, fromCustomer).then(function (r) { return editBack(latest && latest.back, text).then(function (bk) { if (latest) latest.back = bk.back; r.done = (r.done || []).concat(bk.done); if (bk.done.length) r.cannot = []; return r; }); }).then(function (r) { data = r.data; var did = (r.done || []).length; if (did) edited = true; say(r.done, r.cannot); return redraw().then(function () { if (did || state.repairSize) { state.repairSize = false; return applyFix(); } }); }).catch(function (er) { info.textContent = '⚠ ' + (er.message || er); });
            }
            say(j.done, j.cannot);
            // ✨ A fix goes straight into Final files (replacing the flyer, the status picture made again from it) and,
            // when the videos were made, they're made again from the fixed design: the four things at the top stay current.
            function applyFix() {
              if (!F || !F.addFinal || !last64) return Promise.resolve();
              var back0 = latest && latest.back || null;
              latest = { data: data, size: size, back: back0 }; state.latestDesign = latest; // the videos are made from this version
              if (isKit) {
                sent.textContent = '📦 Making the files again with the fix…';
                return F.makePackage(KIND, tb.part, { data: data, size: size, back: back0, kit: !!state.brandKit, posts: tb.postsWords, names: tb.names }, function (t) { sent.textContent = t; }).then(function () {
                  if (window.__pkgRedraw) window.__pkgRedraw(); pkg.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  if (window.__stepRecheck) { sent.textContent = '✅ Fixed. 🔍 Checking the files again…'; return window.__stepRecheck('pictures').then(function () { sent.textContent = '✅ Fixed and checked again (see the result below).'; }); }
                }).catch(function (er) { sent.textContent = '⚠ ' + (er.message || er); });
              }
              sent.textContent = '📦 Putting the fixed flyer in Final files…';
              return F.addFinal(last64, String(tb.part || 'design').toLowerCase() + '-final', data, size).then(function () {
                sent.textContent = '📱 Making the status picture again…';
                return F.statusFrom(data, last64);
              }).then(function () {
                if (window.__pkgRedraw) window.__pkgRedraw(); if (window.__sendRedraw) window.__sendRedraw();
                var hadVid = (F.finals() || []).some(function (n) { return /\.mp4$/i.test(n); });
                // Only the pictures change here. The videos are made on the Animation page (from this fixed version).
                sent.textContent = '✅ Fixed: the flyer and status picture at the top are updated. Check them again' + (tb.anim && hadVid ? ', then make the videos again on 🎬 Animation.' : '.');
                pkg.scrollIntoView({ behavior: 'smooth', block: 'start' });
                // The pictures are checked again by themselves after every fix (the result shows under them).
                if (window.__stepRecheck) { sent.textContent = '✅ Fixed. 🔍 Checking the pictures again…'; window.__stepRecheck('pictures').then(function () { sent.textContent = '✅ Fixed and checked again (see the result below).'; }); }
              }).catch(function (er) { sent.textContent = '⚠ ' + (er.message || er); });
            }
            out.appendChild(el('div', { class: 'st-changed' }, [info, chk,
              el('div', { class: 'admin-actions' }, [more, el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '✨ Correct it', onclick: function () { correct(more.value, false); more.value = ''; } })]),
              el('div', { class: 'admin-actions' }, [
                el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '👀 A big change? Send it to them for approval', onclick: function (e) {
                  var b = e.currentTarget; if (!last64) return; b.disabled = true; sent.textContent = 'Adding it to the order…';
                  F.forApproval(data, size, last64, ch.name + ' changes', tb.part).then(function (a) { sent.textContent = ''; sent.appendChild(el('p', { class: 'admin-hint', text: '✅ The new version is on their approval link. Open it first to see exactly what they’ll get, then send it.' }));
                    sent.appendChild(el('a', { class: 'admin-btn', target: '_blank', rel: 'noopener', href: a.link, text: '👀 See what they’ll see' }));
                    if (F.wa) sent.appendChild(el('a', { class: 'admin-btn admin-btn--wa', target: '_blank', rel: 'noopener', href: 'https://wa.me/' + F.wa + '?text=' + encodeURIComponent(a.text), text: 'Send it on WhatsApp' })); }).catch(function (er) { b.disabled = false; sent.textContent = '⚠ ' + (er.message || er); });
                } }),
                tb.anim && !o.finish ? el('button', { class: 'admin-btn', type: 'button', text: '🎬 Animate it', onclick: function () { animate(data, size); } }) : null,
                el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '🖌 Edit by hand (optional)', onclick: function () { openEd(data, size, j.title); } })]),
              sent]));
            // A kept fix that was drawn at the wrong size (zoomed) is remade at the right size the first time it's opened here.
            redraw().then(function () { if ((!j.checkOnly && (j.done || []).length) || state.repairSize) { state.repairSize = false; applyFix(); } });
          }
          // 🎬 Their choice brought to life: the movement that suits it is picked (✨ Animate for me), then the
          // professional check runs by itself and says what would make it better (✨ Fix everything does it).
          function animate(data, size, then) {
            var d = dims({ data: data, size: size });
            var b = animButton({ name: ch.name, look: (ch.brand && ch.brand.look) || '', data: data, width: d.w, height: d.h, after: function () {
              Promise.resolve(animateForMe()).then(function () { if (then) { setTimeout(then, 800); return; } setTimeout(function () { checkAnim(); if (checkOut && checkOut.scrollIntoView) checkOut.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 600); });
            } })[0]; b.click();
          }
          host.appendChild(box);
          // ✨ Sent here from the delivery check: the fix is made on their choice straight away (then checked).
          if (o.prefillFix && o.finish) { var pf = o.prefillFix; o.prefillFix = ''; setTimeout(function () { var ta0 = box.querySelector('textarea'), bt0 = ta0 && ta0.nextSibling; if (!ta0 || !bt0) return; ta0.value = pf; ta0.scrollIntoView({ behavior: 'smooth', block: 'center' }); bt0.click(); }, 400); }
        }
        function show() {
          [].forEach.call(chips.children, function (c) { c.classList.toggle('is-on', c === chip); });
          [].forEach.call(panels.children, function (p) { p.hidden = p !== panel; });
          tabs.forEach(function (t) { t.isOn = t === tb; }); trayFor(tb);
          // This tab's own hooks (each part's page refreshes, checks and redraws only itself), then a fresh look at its
          // checks: another tab may have changed what this one waits for (the logo, in a brand kit).
          if (tb.hooks) { Object.keys(tb.hooks).forEach(function (k) { window[k] = tb.hooks[k]; }); if (tb.hooks.__stepsRedraw) tb.hooks.__stepsRedraw(); }
          if (!tb.started || tb.stale) { tb.stale = false; start(); }
        }
        tb.start = start; tb.isOn = !n;
        pick.addEventListener('change', start);
        chips.appendChild(chip); panels.appendChild(panel);
        if (!n) setTimeout(start, 300);
      });
      return boxEl;
    }
    // ★ The shortlist: the best options from every tab, kept on this phone until sent. Sending uploads each one as an
    // option for its part (Logo, Business card, Flyer…) and makes the approval link, where the customer picks one each.
    var SKEY = 'sir-short-' + (o.orderId || 'new'), starLabs = [];
    state.short = (function () { try { return JSON.parse(localStorage.getItem(SKEY) || '[]') || []; } catch (e) { return []; } })();
    var trayCount = el('b'), trayMsg = el('p', { class: 'admin-hint', role: 'status' }), trayBody = el('div', { class: 'st-traybody', hidden: '' });
    var trayBtn = el('button', { class: 'admin-btn admin-btn--primary admin-btn--small', type: 'button', text: 'View & send', onclick: function () { trayBody.hidden = !trayBody.hidden; trayBtn.textContent = trayBody.hidden ? 'View & send' : 'Hide'; drawTray(); } });
    var tray = el('div', { class: 'st-tray' }, [el('div', { class: 'st-traybar' }, [trayCount, trayBtn]), trayBody]);
    // ★ The shortlist bar only shows where there are designs to shortlist (not on a part the customer already chose).
    function trayFor(tb) { if (typeof tray !== 'undefined' && tray) tray.hidden = !!(tb && tb.finishing) && !state.short.length; }
    function inShort(id) { return state.short.some(function (x) { return x.id === id; }); }
    function saveShort() {
      try { localStorage.setItem(SKEY, JSON.stringify(state.short)); } catch (e) { trayMsg.textContent = '⚠ This phone is short of space for the shortlist: send it soon.'; }
      drawTray();
    }
    function starBtn(info, part) {
      var b = el('button', { class: 'admin-btn admin-btn--small st-star', type: 'button' });
      function lab() { var on = inShort(info.id); b.textContent = on ? '★ Shortlisted' : '☆ Shortlist'; b.classList.toggle('is-on', on); }
      b.onclick = function () {
        if (inShort(info.id)) state.short = state.short.filter(function (x) { return x.id !== info.id; });
        else state.short.push({ id: info.id, part: part, name: info.name, look: info.look, brand: { look: info.lookKey, palette: info.palette, fonts: info.fonts }, data: info.data, back: info.back, width: info.width, height: info.height, thumb: info.thumb, size: info.size });
        saveShort();
      };
      starLabs.push(lab); lab(); return b;
    }
    function drawTray() {
      starLabs.forEach(function (f) { f(); });
      trayCount.textContent = '★ Shortlist · ' + state.short.length;
      tray.classList.toggle('is-empty', !state.short.length);
      if (trayBody.hidden) return;
      trayBody.textContent = '';
      if (o.animated) trayBody.appendChild(el('p', { class: 'admin-hint', text: o.finish ? '🎬 This order has animation: on their approval link the customer sees each design moving and picks the style. You make the videos after they choose, on the 🎬 Animation page.' : '🎬 This order has an animated video: before sending, tap 🎬 Animate this on your favourite, then 👀 Free preview for the customer. The preview goes with these options, so they watch it while choosing.' }));
      if (!state.short.length) { trayBody.appendChild(el('p', { class: 'admin-hint', text: 'Tap ☆ Shortlist on the designs you like best in each tab (2 or 3 per part is ideal).' })); return; }
      var parts = []; state.short.forEach(function (x) { if (parts.indexOf(x.part) < 0) parts.push(x.part); });
      parts.forEach(function (p) {
        var items = state.short.filter(function (x) { return x.part === p; });
        trayBody.appendChild(el('h4', { text: p + ' · ' + items.length + ' option' + (items.length === 1 ? '' : 's') }));
        trayBody.appendChild(el('div', { class: 'st-traygrid' }, items.map(function (x, n) {
          return el('figure', null, [el('img', { src: x.thumb, alt: x.name }), el('figcaption', { text: 'Option ' + (n + 1) + ' · ' + x.name }),
            el('button', { type: 'button', class: 'st-trayx', 'aria-label': 'Remove ' + x.name, text: '✕', onclick: function () { state.short = state.short.filter(function (y) { return y.id !== x.id; }); saveShort(); } })]);
        })));
      });
      var sendBtn = el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: '📤 Send for the customer to choose', onclick: function () { sendShort(sendBtn); } });
      trayBody.appendChild(el('div', { class: 'admin-actions' }, [sendBtn, el('button', { class: 'admin-btn', type: 'button', text: 'Clear', onclick: function () { if (confirm('Clear the shortlist?')) { state.short = []; saveShort(); } } })]));
      trayBody.appendChild(trayMsg);
    }
    function sendShort(btn) {
      if (!o.shortlistApi) { trayMsg.textContent = 'Open the studio from an order to send.'; return; }
      var parts = []; state.short.forEach(function (x) { if (parts.indexOf(x.part) < 0) parts.push(x.part); });
      if (!confirm('Send ' + state.short.length + ' option(s) in ' + parts.length + ' group(s) (' + parts.join(', ') + ') for ' + (o.customer || 'the customer') + ' to choose?')) return;
      btn.disabled = true; var files = [], n = 0, stamp = Date.now().toString(36);
      var counts = {};
      state.short.reduce(function (p, x) { return p.then(function () {
        n++; trayMsg.textContent = 'Preparing ' + n + ' of ' + state.short.length + '…';
        counts[x.part] = (counts[x.part] || 0) + 1;
        var brand = x.brand && x.brand.look ? { look: x.brand.look, palette: x.brand.palette, fonts: x.brand.fonts } : null, ci = counts[x.part];
        // A logo option also gets a see-through PNG, so if it's chosen it can go on the card, flyer and letterhead.
        var png = x.part === 'Logo' && brand && o.uploadApi ? window.SirEditor.renderImage(x.data, x.width, x.height, 1000, null, { transparent: true }).then(function (p64) {
          return o.uploadApi({ name: 'logo-option-' + ci, type: 'image/png', data: p64 }).then(function (up) { brand.logo_url = up.url; });
        }).catch(function () {}) : Promise.resolve();
        return png.then(function () { return window.SirEditor.renderImage(x.data, x.width, x.height, 1600, x.back); }).then(function (b64) {
          files.push({ name: x.part.toLowerCase().replace(/\W+/g, '-') + '-option-' + ci + '-' + stamp + '.jpg', data: b64, part: x.part, option: 'Option ' + ci + (x.back ? ' (front and back)' : ''), brand: brand, src: JSON.stringify(x.data), src_back: x.back ? JSON.stringify(x.back) : null, size: x.size || '' }); // the editable file: changes can be made on it later
        });
      }); }, Promise.resolve()).then(function () {
        return o.shortlistApi(files, function (i, t) { trayMsg.textContent = 'Uploading ' + i + ' of ' + t + '…'; });
      }).then(function (j) {
        state.short = []; saveShort(); trayBody.hidden = false; trayBtn.textContent = 'Hide';
        var msg = 'Hello ' + (o.customer || '') + ', here are your design options from SIRRADDO. Tap the link and pick your favourite' + (parts.length > 1 ? ' in each group (' + parts.join(', ') + ')' : '') + ': ' + j.link;
        trayBody.appendChild(el('div', { class: 'st-sent' }, [el('b', { text: j.emailed ? '✅ Sent for choosing, and emailed to ' + j.emailed + ' (auto-send). Also send it on WhatsApp:' : '✅ Sent for choosing. Share the link:' }), el('input', { value: j.link, readonly: '', 'aria-label': 'Link' }),
          el('div', { class: 'admin-actions' }, [
            o.phone ? el('a', { class: 'admin-btn admin-btn--primary', href: 'https://wa.me/' + o.phone + '?text=' + encodeURIComponent(msg), target: '_blank', rel: 'noopener', text: 'Send on WhatsApp' }) : null,
            el('button', { class: 'admin-btn', type: 'button', text: 'Copy message', onclick: function (e) { var b = e.currentTarget; (navigator.clipboard ? navigator.clipboard.writeText(msg) : Promise.reject()).then(function () { b.textContent = 'Copied ✓'; }).catch(function () { b.textContent = 'Copy failed: select the link'; }); } })])]));
      }).catch(function (e) { trayMsg.textContent = '⚠ ' + ((e && e.message) || 'Could not send.'); }).then(function () { btn.disabled = false; });
    }
    if (engBox) engBox.appendChild(tray);
    drawTray();
    // 🎬 Animate a new design: its words and pictures become animation layers; the animation box below plays it.
    function animButton(info) {
      return [el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '🎬 Animate this', onclick: function (e) {
        var b = e.currentTarget; b.disabled = true; b.textContent = 'Preparing…';
        Promise.all([window.SirEditor.animLayers(info.data, info.width, info.height, 720), window.SirMotion ? window.SirMotion.build(info.data, info.width, info.height, { res: 1100 }) : null]).then(function (r) {
          var L = r[0];
          state.animEng = { name: info.name, look: info.look || '', layers: L, motion: r[1], w: info.width, h: info.height };
          // The video takes the design's own shape (no empty bands); a 9:16 design stays 9:16.
          if (A && A.setDesignShape) { A.setDesignShape(info.width, info.height); var tall = Math.abs(info.height / info.width - 16 / 9) < 0.05; setAnim({ format: tall ? 'story' : 'design' }); if (anFormat) anFormat.value = curAnim().format; }
          state.plan = r[1] ? pickPlan(r[1].els) : null;
          resetVersions('Their preview');
          drawMotionBox();
          animWhat.textContent = '🎬 Animating: ' + info.name + (info.look ? ' (' + info.look + ')' : '') + (r[1] ? ' · every part moves on its own' : '');
          animPreview(); if (animSlot) animSlot.scrollIntoView({ behavior: 'smooth', block: 'start' });
          if (info.after) info.after();
        }).catch(function (er) { animWhat.textContent = '⚠ ' + er.message; }).then(function () { b.disabled = false; b.textContent = '🎬 Animate this'; });
      } })];
    }
    document.body.appendChild(wrap); document.body.style.overflow = 'hidden';
    // Logo orders: the flyer drafts aren't needed. Show the logo tools first and make the monograms straight away.
    if (o.logoOnly) {
      [preview, thumbs, dl].forEach(function (x) { if (x) x.hidden = true; });
      [].forEach.call(panel.children, function (ch) { if (!(ch.tagName === 'H2' || ch === logoBox || ch === status || ch.contains(f.business) || ch.contains(themeRow))) ch.hidden = true; });
      var left = useEngine ? engBox.parentNode : logoOut.parentNode;
      left.insertBefore(el('p', { class: 'admin-hint st-logohint', text: useEngine ? '🔤 Older quick monograms: tap "🔤 18 instant logos" in the logo panel to make them (✨ AI makes 3 more with an icon).' : '🔤 Logo order: 18 instant logos from their name, initials and what they do are below (tick ✨ Gold foil for a metallic finish) (✨ AI further down makes 3 more with an icon; the colours are there too). Pick the best, download PNG/SVG, or send them straight to the customer.' }), left.firstChild);
      if (!useEngine) { left.insertBefore(logoMsg, left.children[1]); left.insertBefore(logoOut, left.children[2]); }
      logoBox.open = true;
      if (useEngine) left.insertBefore(engBox, left.firstChild);
      if (!likedMono && !useEngine) setTimeout(function () { makeMono(); }, 400);
    }

    THEMES.forEach(function (t) { themeRow.appendChild(el('button', { type: 'button', class: 'st-swatch', title: t.name, style: 'background:linear-gradient(135deg,' + t.bg + ' 60%,' + t.accent + ' 60%)', onclick: function () { state.theme = t; state.themePicked = true; c1.value = t.bg; c2.value = t.accent; draw(); } })); });
    if (o.colours && themeFrom(o.colours)) themeRow.insertBefore(el('button', { type: 'button', class: 'st-swatch', title: 'Their colours: ' + o.colours, style: 'background:linear-gradient(135deg,' + state.theme.bg + ' 60%,' + state.theme.accent + ' 60%);outline:2px solid #D9A21B', onclick: function () { state.theme = themeFrom(o.colours); state.themePicked = true; c1.value = state.theme.bg; c2.value = state.theme.accent; draw(); } }), themeRow.firstChild);
    // Colours from their style sample: the most common dark colour (main) and bright colour (accent).
    function sampleTheme(img) {
      var cv = document.createElement('canvas'); cv.width = 64; cv.height = 64;
      var c = cv.getContext('2d'); c.drawImage(img, 0, 0, 64, 64);
      var d; try { d = c.getImageData(0, 0, 64, 64).data; } catch (e) { return null; }
      var dark = {}, bright = {};
      for (var i = 0; i < d.length; i += 4) {
        var r = d[i], g = d[i + 1], b = d[i + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b), sat = mx ? (mx - mn) / mx : 0;
        var key = '#' + [r, g, b].map(function (v) { return ('0' + (Math.min(255, Math.round(v / 24) * 24)).toString(16)).slice(-2); }).join('');
        var L = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
        if (L < 0.45 && (sat > 0.25 || L < 0.15)) dark[key] = (dark[key] || 0) + 1;
        else if (L >= 0.45 && sat > 0.45) bright[key] = (bright[key] || 0) + 1;
      }
      var top = function (o) { return Object.keys(o).sort(function (a, b) { return o[b] - o[a]; })[0]; };
      var bg = top(dark), accent = top(bright);
      if (!bg || !accent) return null;
      return { name: 'From their sample', bg: bg, accent: accent, light: '#F7F5F0' };
    }
    if ((o.samples || []).length) load(o.samples[0].url).then(function (img) {
      var t = img && sampleTheme(img); if (!t) return;
      themeRow.insertBefore(el('button', { type: 'button', class: 'st-swatch', title: 'From their sample', style: 'background:linear-gradient(135deg,' + t.bg + ' 60%,' + t.accent + ' 60%);outline:2px dashed #D9A21B', onclick: function () { state.theme = t; state.themePicked = true; c1.value = t.bg; c2.value = t.accent; draw(); } }), themeRow.firstChild);
      if (!themeFrom(o.colours)) { state.theme = t; state.themePicked = true; c1.value = t.bg; c2.value = t.accent; draw(); }
    });
    function customTheme() { state.themePicked = true; state.theme = { name: 'Custom', bg: c1.value, accent: c2.value, light: c3.value }; draw(); }
    c1.addEventListener('input', customTheme); c2.addEventListener('input', customTheme); c3.addEventListener('input', customTheme);
    hexIn.addEventListener('change', function () {
      var hx = (hexIn.value.match(/#?[0-9a-f]{6}\b/gi) || []).map(function (h) { return '#' + h.replace('#', '').toUpperCase(); });
      if (!hx.length) return;
      c1.value = hx[0]; if (hx[1]) c2.value = hx[1]; if (hx[2]) c3.value = hx[2];
      customTheme();
    });
    [fHead, fBody, iconSel].forEach(function (x) { x.addEventListener('change', function () { draw(); }); });
    // Fonts named in the order ("Fonts: Cinzel, Poppins") are picked for them: the first for headings, the second for body text.
    (function () {
      var said = [o.colours, o.style, o.words, o.fonts].join(' ').toLowerCase(), named = FONT_NAMES.filter(function (n) { return said.indexOf(n.toLowerCase()) !== -1; })
        .sort(function (a, b) { return said.indexOf(a.toLowerCase()) - said.indexOf(b.toLowerCase()); });
      if (named[0]) fHead.value = named[0]; if (named[1]) fBody.value = named[1];
    })();

    // The business name sometimes sits in the customer's list ("KASSYtreats&more"); it's already the title, so leave it out.
    function squash(x) { return String(x || '').toLowerCase().replace(/[^a-z0-9]/g, ''); }
    // Loose match: "KASSYtreats&more" vs "Kassy treat & more" — ignores spaces, symbols, "and"/"more" and plural s.
    function brandKey(x) { return squash(String(x || '').replace(/&|\band\b|\bmore\b|\b(ltd|limited|enterprises?|ventures?)\b/gi, ' ')).replace(/s/g, ''); }
    function notBrand(item) {
      var b = brandKey(f.business.value), it = brandKey(item);
      if (b.length < 4 || it.length < 4) return true;
      var n = 0; while (n < b.length && n < it.length && b[n] === it[n]) n++;
      return !(n >= 5 && n >= Math.max(b.length, it.length) * 0.8);
    }
    function data() {
      var photos = state.photos.filter(function (p, i) { return i !== state.logoIdx && p; });
      var main = state.photos[state.photoIdx] && state.photoIdx !== state.logoIdx ? state.photos[state.photoIdx] : photos[0] || null;
      var rawItems = mf.items.value.split('\n').map(function (x) { x = x.replace(/^[\s•\-*◆♦]+/, '').trim(); return showPrices.checked ? x : x.replace(/\s*[-–—:]\s*(?:from\s+)?\u20A6\s?[\d,]+.*$/i, ''); }).filter(Boolean).filter(notBrand);
      return { business: f.business.value.trim(), headline: f.headline.value.trim(), details: f.details.value.trim(), offer: badgeText(f.offer.value).toUpperCase(), contact: withPlace(f.contact.value.trim(), f.place.value.trim(), [f.headline.value, f.details.value].join('\n')),
        photo: main, photos: [main].concat(photos.filter(function (p) { return p !== main; })), logo: state.logoIdx >= 0 ? state.raw[state.logoIdx] : null,
        logoWide: state.logoIdx >= 0 && state.raw[state.logoIdx] ? state.raw[state.logoIdx].width / state.raw[state.logoIdx].height > 1.3 : false,
        listTitle: mf.listTitle.value.trim(), items: rawItems.map(function (x) { return splitItem(x).name; }), descs: rawItems.map(function (x) { return splitItem(x).desc; }),
        note: mf.note.value.trim(), phones: mf.phones.value.split(/[,;\/]+/).map(function (x) { return x.trim(); }).filter(Boolean),
        socials: socialList(mf.socials.value),
        place: mf.place.value.trim(),
        special: cf.special.value.trim(), services: cf.services.value.split('\n').map(function (x) { return x.trim(); }).filter(Boolean).slice(0, 4),
        name: cf.name.value.trim(), title: cf.title.value.trim(), email: cf.email.value.trim(), address: cf.address.value.trim().replace(/\s*\n\s*/g, ', '), tagline: cf.tagline.value.trim(),
        web: (cf.web.value.match(/(?:^|[\s,])((?:https?:\/\/)?(?:www\.)?[a-z0-9-]+\.[a-z]{2,}[^\s,]*)/i) || ['', ''])[1], cardSocials: socialList(cf.web.value.replace(/(?:^|[\s,])(?:https?:\/\/)?(?:www\.)?[a-z0-9-]+\.[a-z]{2,}[^\s,]*/ig, ',').replace(/^[\s,]+/, '')), cardPhones: cf.phones.value.split(/[,;\/]+/).map(function (x) { return x.trim(); }).filter(Boolean),
        menuPhotos: state.photos.map(function (img, i) { return { img: img, caption: state.captions[i] || '', i: i }; }).filter(function (x) { return x.img && x.i !== state.logoIdx; }) };
    }
    function render(i, W, H, photoIdx, over) {
      var cv = document.createElement('canvas'); cv.width = W; cv.height = H;
      renderOn(cv.getContext('2d'), i, W, H, photoIdx, over);
      return cv;
    }
    function renderOn(c, i, W, H, photoIdx, over) {
      c.textBaseline = 'alphabetic';
      var keep = state.photoIdx; if (photoIdx != null) state.photoIdx = photoIdx;
      try {
        withLook(i, function (L, t) {
          PHT = { t: t, icon: iconSel.value || (/invit/i.test(o.interest || o.service || '') ? 'heart' : null) || iconsFor([f.business.value, o.words, (o.info || {}).sell].join(' '))[0], label: false };
          try {
            layouts()[i].draw(c, W, H, over ? Object.assign(data(), over) : data(), t);
            if (state.mode !== 'card') { texture(c, W, H, L.tex); deco(c, W, H, L.deco, t); seasonMark(c, W, H, seasonOf(o.interest || o.service), t); }
          } finally { PHT = null; }
        });
      } finally { state.photoIdx = keep; }
    }
    // ---------- Set of N (e.g. 5 social media posts): same look, a different photo on each ----------
    var setN = Math.max(0, Math.min(10, Number(o.set) || 0));
    // Each post can have its own words (empty = the main headline); the AI can write them from the photo labels.
    var igOut = el('div', { class: 'st-vid' }), setMsg = el('small', { class: 'st-bgmsg' }), setText = [], setWords = el('div', { class: 'st-setwords' });
    for (var sn = 0; sn < setN; sn++) (function (n) {
      var h = el('input', { maxlength: '60', placeholder: 'Post ' + (n + 1) + ' headline (empty = main headline)' }), l = el('input', { maxlength: '110', placeholder: 'Post ' + (n + 1) + ' line' });
      h.addEventListener('input', function () { drawSet(); }); l.addEventListener('input', function () { drawSet(); });
      setText.push({ h: h, l: l }); setWords.appendChild(el('div', { class: 'st-bgrow' }, [h, l]));
    })(sn);
    // Each post's words: what you typed for it, else the customer's own post list ("Post 1: …"), else that photo's caption.
    var orderPosts = String(o.words || '').split(/\s*(?:post\s*\d+\s*[:\-–.]|\n)\s*/i).map(function (x) { return tidy(x).replace(/[.\s]+$/, '').trim(); }).filter(function (x) { return x.length > 2; });
    function setOver(n) {
      var x = setText[n]; if (x && x.h.value.trim()) return { headline: x.h.value.trim(), details: x.l.value.trim() };
      if (orderPosts.length > 1 && orderPosts[n]) { var g = guess({ words: orderPosts[n], business: f.business.value }); return { headline: g.headline, details: g.details, offer: g.offer || f.offer.value.trim().toUpperCase() }; }
      var pi = setOrder()[n], cap = pi != null && state.captions[pi];
      return cap ? { headline: cap.charAt(0).toUpperCase() + cap.slice(1) } : null;
    }
    function writeSet() {
      if (!o.ideasApi) { setMsg.textContent = 'Works from the admin page.'; return; }
      // First make sure every photo in the set has a name (the AI looks at each photo), so each headline matches its own picture.
      var missing = setOrder().some(function (pi) { return pi != null && !state.captions[pi]; });
      setMsg.textContent = missing ? 'Looking at the photos…' : 'Writing ' + setN + ' posts…';
      (missing ? nameStuff(true) : Promise.resolve()).then(function () {
      var topics = setOrder().map(function (pi) { return (pi != null && state.captions[pi]) || ''; });
      setMsg.textContent = 'Writing ' + setN + ' posts…';
      return o.ideasApi({ business: f.business.value, what: (o.info || {}).sell || '', words: o.words || f.headline.value, topics: topics }).then(function (j) {
        (j.ideas || []).forEach(function (x, n) { if (setText[n]) { setText[n].h.value = x.headline; setText[n].l.value = x.line; } });
        setMsg.textContent = 'Done. Each headline names the item in its photo. Edit any of them.'; drawSet();
      });
      }).catch(function (e) { setMsg.textContent = (e && e.message) || 'Could not write them.'; });
    }
    var setRow = el('div', { class: 'st-thumbs' }), setBox = el('div', { class: 'st-set', hidden: setN ? null : '' }, [
      el('b', { text: 'The set of ' + setN + ' (same look as the chosen option, a different photo on each)' }), setRow,
      el('div', { class: 'st-bgrow' }, [el('button', { class: 'admin-btn', type: 'button', text: '\u2728 Write different words for each post (AI)', onclick: writeSet }), setMsg]), setWords,
      el('button', { class: 'admin-btn', type: 'button', text: '\uD83D\uDCF1 Instagram grid preview', onclick: function () {
        var posts = setOrder().map(function (pi, n) { return render(state.layout, 540, 675, pi, setOver(n)); }).reverse();
        var dd = data(), cv = igGrid(posts, { logo: dd.logo, business: dd.business, socials: (dd.socials || []).concat(dd.cardSocials || []), place: dd.place || f.place.value, special: (o.info || {}).sell }, themeFor(state.layout));
        var url = cv.toDataURL('image/jpeg', 0.9); igOut.innerHTML = '';
        igOut.appendChild(el('img', { src: url, alt: 'Instagram grid preview', style: 'max-width:320px;width:100%;border-radius:12px;border:1px solid #ddd' }));
        igOut.appendChild(el('a', { class: 'admin-btn', href: url, download: 'instagram-grid-preview.jpg', text: 'Download preview' }));
      } }), igOut,
      el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'Download the set of ' + setN, onclick: function () { setOrder().forEach(function (pi, n) { setTimeout(function () { download(state.layout, pi, n + 1, setOver(n)); }, n * 450); }); } }),
      el('small', { class: 'admin-hint', text: 'Change the words between downloads if each post needs its own message.' }),
    ]);
    function setOrder() {
      var pool = state.photos.map(function (p, i) { return p && i !== state.logoIdx && !notMain(i) ? i : -1; }).filter(function (i) { return i >= 0; });
      // Picture matching chose one per post: use it (a manual choice in the order wins), else rotate from the main photo.
      if (PICKS.length > 1 && !state.photoTouched) { var byPost = []; for (var m = 0; m < setN; m++) { var d = PICKS.filter(function (x) { return x.i === m; })[0], k = d ? srcs.findIndex(function (p) { return p.url === d.url; }) : -1; byPost.push(k >= 0 && state.photos[k] ? k : null); } if (byPost.some(function (x) { return x !== null; })) return byPost.map(function (x, n) { return x !== null ? x : pool[n % Math.max(1, pool.length)]; }); }
      if (!pool.length) pool = [null];
      var start = Math.max(0, pool.indexOf(state.photoIdx)), out = [];
      for (var n = 0; n < setN; n++) out.push(pool[(start + n) % pool.length]);
      return out;
    }
    function drawSet() {
      if (!setN) return;
      var s = SIZES[state.size]; setRow.innerHTML = '';
      setOrder().forEach(function (pi, n) { setRow.appendChild(el('div', { class: 'st-thumb' }, [render(state.layout, Math.round(s.w * 0.16), Math.round(s.h * 0.16), pi, setOver(n)), el('span', { text: 'Post ' + (n + 1) })])); });
    }

    // ---------- 🎬 Animation (any style on any design; previews of this design; video recorded here) ----------
    var A = window.SirAnim, AN = A ? A.clean(((o.anim || {}).all) || { style: A.suggest([o.business, o.words, (o.info || {}).sell].join(' ')) }) : null, animPer = Object.assign({}, (o.anim || {}).per || {});
    var vidMsg = el('small', { class: 'st-bgmsg' }), vidOut = el('div', { class: 'st-vid' });
    var vidBtn = el('button', { class: 'admin-btn' + (o.animated ? ' admin-btn--primary' : ''), type: 'button', text: '🎬 Make the video', onclick: function () { makeVideo(false); } });
    // 👀 A free preview for the customer: 4 seconds, small, with PREVIEW written across it. The full video comes after
    // they approve and pay.
    var prevBtn = o.videoApi && !o.finish ? el('button', { class: 'admin-btn', type: 'button', text: '👀 Free preview for the customer (4 s, watermarked)', onclick: function () { makeVideo(true); } }) : null;
    var styleRow = el('div', { class: 'an-styles' }), bigPrev = el('canvas', { class: 'an-big' }), prevs = [];
    var anSpeed = el('select', null, [['0.5', 'Slow'], ['0.75', 'Calm'], ['1', 'Normal'], ['1.5', 'Quick'], ['2', 'Fast']].map(function (x) { return el('option', { value: x[0], text: x[1] }); }));
    var anFirst = el('select', null, [['picture', 'Picture first'], ['text', 'Words first']].map(function (x) { return el('option', { value: x[0], text: x[1] }); }));
    var anGap = el('select', null, [['0', 'No delay'], ['0.3', 'Short delay'], ['0.7', 'Medium delay'], ['1.2', 'Long delay']].map(function (x) { return el('option', { value: x[0], text: x[1] }); }));
    var anFormat = el('select', null, Object.keys(A ? A.FORMATS : {}).map(function (k) { return el('option', { value: k, text: A.FORMATS[k].label }); }));
    var anLen = el('input', { type: 'number', min: '5', max: '30', step: '1', 'aria-label': 'Length in seconds' }), anLoop = el('input', { type: 'checkbox' });
    var anFor = el('select');
    var anSave = el('button', { class: 'admin-btn', type: 'button', text: 'Save animation for this order', onclick: function () {
      if (!o.animApi) { vidMsg.textContent = 'Works from the admin page.'; return; }
      o.animApi({ all: animAll, per: animPer }).then(function () { vidMsg.textContent = 'Saved. The customer sees this style on their order page.'; }).catch(function (e) { vidMsg.textContent = (e && e.message) || 'Could not save.'; });
    } });
    var animAll = AN;
    function curAnim() { var k = anFor.value; return k === 'all' ? animAll : (animPer[k] || animAll); }
    // ⭐ The movement shown to the customer on their approval page (the one suggested for this design and what it's for):
    // the real videos use exactly that movement, so the video is what they were shown.
    function pickPlan(els) { var M = window.SirMotion; if (!M) return null; var a = curAnim(); return (M.planFromPick && M.planFromPick(els, a.style, { length: a.length, overlay: motionOverlay() })) || M.makePlan(els, { length: a.length, overlay: motionOverlay(), stagger: 0.35 }); }
    function setAnim(patch) { var k = anFor.value, next = A.clean(Object.assign({}, curAnim(), patch)); if (k === 'all') animAll = next; else animPer[k] = next; syncAnim(); }
    function syncAnim() {
      var a = curAnim(); anSpeed.value = String(a.speed); anFirst.value = a.first; anGap.value = String(a.gap); anFormat.value = a.format; anLen.value = String(a.length); anLoop.checked = a.loop;
      Array.prototype.forEach.call(styleRow.children, function (b) { b.classList.toggle('on', b.dataset.id === a.style); });
      animPreview();
    }
    function animLayers(w) {
      if (state.animEng) return state.animEng.layers;
      var s0 = SIZES[state.size === 'a4' ? 'post' : state.size], h = Math.round(w * s0.h / s0.w), postN = anFor.value === 'all' ? null : Number(anFor.value), pi = postN != null && setN ? setOrder()[postN] : null;
      return A.layersFrom(w, h, function (c) { renderOn(c, state.layout, w, h, pi, postN != null && setN ? setOver(postN) : undefined); }, themeFor(state.layout).bg);
    }
    function animPreview() {
      if (!A || state.mode === 'card') return;
      // New-designs mode: nothing to play until a design is picked (the older layouts only when their fold is open).
      if (animSlot && !state.animEng && !(oldBox && oldBox.open)) { prevs.forEach(function (p) { p.stop(); }); prevs = []; return; }
      prevs.forEach(function (p) { p.stop(); }); prevs = [];
      if (state.animEng && state.animEng.motion && state.plan) {
        var aa = curAnim(), FF = A.FORMATS[aa.format]; bigPrev.width = Math.round(FF.w / 3); bigPrev.height = Math.round(FF.h / 3);
        state.plan.length = aa.length; state.plan.loop = aa.loop;
        prevs.push(window.SirMotion.preview(bigPrev, state.animEng.motion, state.plan)); styleRow.hidden = true; return;
      }
      styleRow.hidden = false;
      var a = curAnim(), F = A.FORMATS[a.format], small = animLayers(240), big = animLayers(540);
      bigPrev.width = Math.round(F.w / 4); bigPrev.height = Math.round(F.h / 4);
      prevs.push(A.preview(bigPrev, big, a));
      Array.prototype.forEach.call(styleRow.children, function (b) { var cv = b.querySelector('canvas'); cv.width = 96; cv.height = Math.round(96 * F.h / F.w); A.frame(cv.getContext('2d'), cv.width, cv.height, small, Object.assign({}, a, { style: b.dataset.id, loop: false }), 0.45); });
      if (window.IntersectionObserver && !bigPrev.__io) { bigPrev.__io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (!e.isIntersecting) { prevs.forEach(function (p) { p.stop(); }); prevs = []; bigPrev.__off = true; } else if (bigPrev.__off) { bigPrev.__off = false; animPreview(); } }); }); bigPrev.__io.observe(bigPrev); }
    }
    // 🔊 Sound effects (our own, no music): placed on the animation's timing when the server makes the MP4.
    var snSel = el('select', { 'aria-label': 'Sound effects' }, [el('option', { value: '', text: 'No sound effects' })]), snMsg = el('small', { class: 'st-bgmsg' }), snAudio = null;
    var btSel = el('select', { 'aria-label': 'Background beat' }, [el('option', { value: '', text: 'No beat' })]);
    var snPlay = el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '▶ Listen', onclick: function () {
      if (!snSel.value && !btSel.value) { snMsg.textContent = 'Pick a beat or a sound first.'; return; }
      var a = curAnim(); if (snAudio) snAudio.pause();
      snAudio = new Audio('/api/order?sound=' + encodeURIComponent(snSel.value) + '&beat=' + encodeURIComponent(btSel.value) + '&style=' + encodeURIComponent(a.style) + '&speed=' + a.speed + '&first=' + a.first + '&gap=' + a.gap + '&length=' + Math.min(12, a.length));
      snAudio.play().then(function () { snMsg.textContent = '🔊 Playing (timed to this animation).'; }).catch(function () { snMsg.textContent = 'Turn your phone\u2019s sound up and tap again.'; });
    } });
    function saveSound() {
      if (!o.soundApi) { snMsg.textContent = 'Works from the admin page.'; return; }
      o.soundApi(snSel.value, btSel.value).then(function () { snMsg.textContent = snSel.value || btSel.value ? '✓ Saved. It goes into the next video you make.' : 'No beat or sound effects.'; }).catch(function (e) { snMsg.textContent = (e && e.message) || 'Could not save.'; });
    }
    snSel.addEventListener('change', saveSound); btSel.addEventListener('change', saveSound);
    var soundRow = el('div', { class: 'st-set an-sound' }, [el('b', { text: '🥁 Beat and 🔊 sound effects (optional)' }), el('small', { class: 'admin-hint', text: 'Drums and beats (African drums, Afrobeats, Amapiano, highlife, celebration…) and whooshes, pops and chimes, all made by us: free to use in adverts on Instagram, TikTok, Facebook and WhatsApp. The beat plays under the animation; the effects land as the picture and words arrive. Added when the server makes the MP4. Their own music, if added, replaces the beat.' }),
      el('div', { class: 'st-bgrow' }, [btSel, snSel, snPlay]), snMsg]);
    function buildStyles(lib) {
      if (!A) return; if (lib) A.setStyles(lib.custom, lib.off);
      if (lib && lib.sounds && snSel.options.length === 1) { lib.sounds.forEach(function (x) { snSel.appendChild(el('option', { value: x.id, text: '🔊 ' + x.label })); }); snSel.value = o.sound || ''; }
      if (lib && lib.beats && btSel.options.length === 1) { lib.beats.forEach(function (x) { btSel.appendChild(el('option', { value: x.id, text: '🥁 ' + x.label })); }); btSel.value = o.beat || ''; }
      if (lib && lib.max_len) anLen.max = String(lib.max_len);
      styleRow.innerHTML = '';
      A.styles().forEach(function (S) { styleRow.appendChild(el('button', { type: 'button', class: 'an-style', 'data-id': S.id, 'aria-label': S.label, onclick: function () { setAnim({ style: S.id }); } }, [el('canvas'), el('span', { text: S.label })])); });
      anFor.innerHTML = ''; anFor.appendChild(el('option', { value: 'all', text: 'All designs' }));
      for (var k = 0; k < setN; k++) anFor.appendChild(el('option', { value: String(k), text: 'Only post ' + (k + 1) + (animPer[k] ? ' (own style)' : '') }));
      syncAnim();
    }
    [anSpeed, anFirst, anGap, anFormat].forEach(function (x, j) { x.addEventListener('change', function () { setAnim(j === 0 ? { speed: +x.value } : j === 1 ? { first: x.value } : j === 2 ? { gap: +x.value } : { format: x.value }); }); });
    anLen.addEventListener('change', function () { setAnim({ length: +anLen.value }); }); anLoop.addEventListener('change', function () { setAnim({ loop: anLoop.checked }); });
    anFor.addEventListener('change', syncAnim);
    var motionBox = el('div', { class: 'mo-box', hidden: '' });
    // 🖌 A flat picture (a flyer sent as one image): brush the parts that should move, or let the AI suggest them.
    var flatBtn = window.SirMotion && window.SirMotion.flatEditor ? el('button', { class: 'admin-btn', type: 'button', text: '🖌 Animate a flat picture (one image)', onclick: openFlat }) : null;
    function openFlat() {
      var M = window.SirMotion, sheet = el('div', { class: 'mf-sheet', role: 'dialog', 'aria-label': 'Animate a flat picture' }), body = el('div', { class: 'mf-body' });
      function close() { sheet.remove(); document.body.style.overflow = ''; }
      sheet.appendChild(el('div', { class: 'mf-head' }, [el('b', { text: '🖌 Animate a flat picture' }), el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '✕ Close', onclick: close })]));
      sheet.appendChild(body); document.body.appendChild(sheet); document.body.style.overflow = 'hidden';
      var file = el('input', { type: 'file', accept: 'image/*' });
      file.onchange = function () { if (file.files[0]) start(URL.createObjectURL(file.files[0]), file.files[0].name); };
      var pics = (o.photos || []).filter(function (p) { return /\.(jpe?g|png|webp)(\?|$)/i.test(p.name || p.url || '') || /^blob:/.test(p.url || ''); }).slice(0, 12);
      body.appendChild(el('p', { class: 'admin-hint', text: 'Pick the picture. Only the parts you brush will move; everything else stays exactly as it is. Works best when the background behind the words is plain or a smooth colour.' }));
      body.appendChild(el('label', { class: 'admin-btn' }, ['📷 Upload a picture', file]));
      if (pics.length) body.appendChild(el('div', { class: 'mf-pics' }, pics.map(function (p) { return el('button', { type: 'button', class: 'mf-pic', onclick: function () { start(p.url, p.name); } }, [el('img', { src: p.url, alt: p.name || 'photo' })]); })));
      function start(url, name) {
        var im = new Image(); im.crossOrigin = 'anonymous';
        im.onload = function () {
          M.flatEditor(body, im, {
            suggest: o.chatApi ? function (img) { return o.chatApi({ action: 'motion_suggest_parts', image: img }); } : null,
            onCancel: close,
            onDone: function (sc) {
              close();
              state.animEng = { name: name || 'Flat picture', layers: null, motion: sc };
              state.plan = M.makePlan(sc.els, { length: curAnim().length, overlay: 'none' });
              resetVersions('Suggested (flat picture)');
              animWhat.textContent = '🎬 Animating: ' + (name || 'your picture') + ' · the brushed parts move, the rest stays still';
              drawMotionBox(); animPreview();
            } });
        };
        im.onerror = function () { body.appendChild(el('p', { class: 'admin-error', text: 'Couldn’t open that picture.' })); };
        im.src = url;
      }
    }
    // 🤖 AI motion (optional; only when the owner has turned it on): a photo made to move by an AI video model.
    // Needs permission ticks (a parent or guardian for a child); the admin reviews every result; if it fails, the
    // normal animation is used. Shown with what it costs.
    var aiBtn = o.chatApi && o.orderId ? el('button', { class: 'admin-btn', type: 'button', text: '🤖 AI motion for a photo (optional)', hidden: '', onclick: openAiMotion }) : null;
    if (aiBtn) o.chatApi({ action: 'ai_motion_settings' }).then(function (j) { if (j.settings && j.settings.on) { aiBtn.hidden = false; aiBtn.dataset.cost = j.usage.estimate_usd; aiBtn.dataset.left = Math.max(0, j.usage.limit - j.usage.used); } }).catch(function () {});
    function openAiMotion() {
      var sheet = el('div', { class: 'mf-sheet', role: 'dialog', 'aria-label': 'AI motion' }), body = el('div', { class: 'mf-body' });
      function close() { clearInterval(poll); sheet.remove(); document.body.style.overflow = ''; }
      sheet.appendChild(el('div', { class: 'mf-head' }, [el('b', { text: '🤖 AI motion for a photo' }), el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '✕ Close', onclick: close })]));
      sheet.appendChild(body); document.body.appendChild(sheet); document.body.style.overflow = 'hidden';
      var pics = (o.photos || []).filter(function (p) { return /\.(jpe?g|png|webp)(\?|$)/i.test(p.name || p.url || ''); }).slice(0, 12), chosen = null, poll = null;
      var grid = el('div', { class: 'mf-pics' }), prompt = el('textarea', { rows: '3', maxlength: '500', placeholder: 'What should move? e.g. She smiles and blinks; gentle breeze in her hair; slow camera push-in.' });
      function tick(t) { var c = el('input', { type: 'checkbox' }); return { box: c, row: el('label', { class: 'admin-check' }, [c, ' ' + t]) }; }
      var t1 = tick('The customer agreed to this photo being sent to our AI provider to make it move.'), t2 = tick('Every person in the photo agreed (or there are no people in it).');
      var child = el('select', null, [el('option', { value: '', text: 'Is a child (under 18) in the photo?' }), el('option', { value: 'no', text: 'No child in the photo' }), el('option', { value: 'yes', text: 'Yes, a child is in the photo' })]);
      var t3 = tick('A parent or guardian of the child agreed.'); t3.row.hidden = true; child.onchange = function () { t3.row.hidden = child.value !== 'yes'; };
      var msg = el('p', { class: 'admin-meta', role: 'status' }), out = el('div');
      var go = el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: '🤖 Make it move', onclick: submit });
      pics.forEach(function (p) { var b = el('button', { type: 'button', class: 'mf-pic' }, [el('img', { src: p.url, alt: p.name || 'photo' })]); b.onclick = function () { chosen = p; Array.prototype.forEach.call(grid.children, function (x) { x.classList.toggle('is-on', x === b); }); prompt.value = prompt.value || defaultPrompt(p); }; grid.appendChild(b); });
      function defaultPrompt(p) { var lab = String((o.labels || {})[p.url] || '').toLowerCase(); return /cake|food|drink|chops|rice/.test(lab) ? 'Steam rises gently and light glints on the food; slow camera push-in. Keep everything else the same.' : /person|people|portrait|celebrant|couple/.test(lab) ? 'The person smiles and blinks naturally; gentle movement in hair and clothes; slow camera push-in. Keep their face exactly the same.' : 'Gentle, natural movement only; slow camera push-in. Keep everything in the photo the same.'; }
      body.appendChild(el('p', { class: 'admin-hint', text: 'Optional and paid: about $' + aiBtn.dataset.cost + ' per clip on your AI key (' + aiBtn.dataset.left + ' left today). You check the result before anyone sees it. If the AI can’t do it, the normal animation is used.' }));
      body.appendChild(pics.length ? grid : el('p', { class: 'admin-empty', text: 'This order has no photos.' }));
      [el('b', { text: 'What should move' }), prompt, el('b', { text: 'Permission (needed)' }), t1.row, t2.row, child, t3.row, el('div', { class: 'admin-actions' }, [go]), msg, out].forEach(function (x) { body.appendChild(x); });
      function submit() {
        if (!chosen) { msg.textContent = 'Pick a photo first.'; return; }
        var im = new Image(); im.crossOrigin = 'anonymous';
        im.onload = function () {
          var k = Math.min(1, 1280 / Math.max(im.naturalWidth, im.naturalHeight)), c = el('canvas'); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
          go.disabled = true; msg.textContent = 'Sending…';
          o.chatApi({ action: 'ai_motion_start', id: o.orderId, image: c.toDataURL('image/jpeg', 0.9), prompt: prompt.value, aspect: curAnim().format === 'wide' ? '16:9' : '9:16',
            consent: { customer: t1.box.checked, people: t2.box.checked, child: child.value === 'yes' ? true : child.value === 'no' ? false : null, guardian: t3.box.checked } })
            .then(function (j) { msg.textContent = '⏳ The AI is making it (usually 1–3 minutes). You can close this; it waits in Settings → Order desk → AI motion for your review.'; watch(j.job.id); })
            .catch(function (e) { go.disabled = false; msg.textContent = e.message; });
        };
        im.onerror = function () { msg.textContent = 'Couldn’t open that photo.'; }; im.src = chosen.url;
      }
      function watch(id) {
        poll = setInterval(function () {
          o.chatApi({ action: 'ai_motion_view', job: id }).then(function (j) {
            var s0 = j.job.status; if (s0 === 'queued' || s0 === 'running') return;
            clearInterval(poll); go.disabled = false;
            if (s0 === 'fallback') { msg.textContent = '↩ ' + (j.job.error || 'The AI couldn’t do it.') + ' Nothing was added; the normal animation stays.'; return; }
            if (s0 === 'review') reviewBox(id, out, msg);
          }).catch(function () {});
        }, 5000);
      }
    }
    // The review: watch it, then Approve (added to this order's designs, behind approval and payment) or Reject.
    function reviewBox(id, out, msg) {
      msg.textContent = '👀 Ready for your review. Check faces, hands and any words closely.';
      o.chatApi({ action: 'ai_motion_video', job: id }).then(function (v) {
        out.textContent = '';
        out.appendChild(el('video', { src: v.video, controls: '', playsinline: '', loop: '', muted: '', autoplay: '', class: 'mo-aivid' }));
        out.appendChild(el('div', { class: 'admin-actions' }, [
          el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: '✓ Approve: add to designs', onclick: function () { decide('approve'); } }),
          el('button', { class: 'admin-btn', type: 'button', text: '✕ Reject and delete', onclick: function () { decide('reject'); } })]));
      });
      function decide(d) { o.chatApi({ action: 'ai_motion_review', job: id, decision: d }).then(function () { out.textContent = ''; msg.textContent = d === 'approve' ? '✓ Added to this order’s designs. Send it for approval as usual.' : 'Rejected and deleted.'; }).catch(function (e) { msg.textContent = e.message; }); }
    }
    var vidBox = el('div', { class: 'st-set an-box' }, [
      el('b', { text: o.animated ? '🎬 This order includes an animated video' : '🎬 Animation (extra)' }),
      el('small', { class: 'admin-hint', text: 'Pick a style for these words and pictures (the big preview plays the chosen one). Any style works on any design.' }),
      flatBtn, aiBtn, styleRow, motionBox, el('div', { class: 'an-prev' }, [bigPrev]),
      el('div', { class: 'st-bgrow an-ctrl' }, [anFor, anSpeed, anFirst, anGap, anFormat]),
      el('label', { class: 'st-check' }, ['Length (s) ', anLen]), el('label', { class: 'st-check' }, [anLoop, ' Loop the preview']),
      soundRow, o.musicApi ? musicRow() : null,
      el('div', { class: 'admin-actions' }, [anSave, vidBtn, prevBtn]), vidMsg, vidOut,
    ]);
    // 🎞 Each part's own animation (new designs): an entrance and a loop per part, "all photos" at once, movement level
    // and a whole-design effect. Phone numbers, prices, dates and addresses only come in, then stay still (🔒).
    function motionOverlay() { var s0 = motionBox.querySelector('.mo-overlay'); return s0 ? s0.value : 'none'; }
    var ICON = { photo: '🖼', logo: '🔤', badge: '🏷', headline: '🅰', text: '📝', protected: '🔒', shape: '◼', qr: '🔳', background: '▭' };
    // ✨ Animate for me: 2–3 ready plans from the presets that suit this brief (occasion, business), each with a small
    // live preview; tap one to use it, then change any part below.
    var presetCache = null, planPrevs = [];
    var forMe = el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: '✨ Animate for me', onclick: animateForMe });
    var plansBox = el('div', { class: 'mo-plans' });
    function briefText() { return [o.title, o.what, o.category, o.words, f.business.value, f.headline.value, f.details.value, f.offer.value].filter(Boolean).join(' '); }
    function animateForMe() {
      var M = window.SirMotion, sc = state.animEng && state.animEng.motion; if (!sc) return;
      forMe.disabled = true;
      return (presetCache ? Promise.resolve(presetCache) : (o.chatApi ? o.chatApi({ action: 'anim_lib' }).then(function (j) { return j.presets; }) : Promise.reject())).catch(function () { return M.PRESETS; }).then(function (list) {
        presetCache = list; forMe.disabled = false;
        planPrevs.forEach(function (p) { p.stop(); }); planPrevs = []; plansBox.textContent = '';
        var F = A.FORMATS[curAnim().format];
        var mine = o.finish && M.planFromPick ? pickPlan(sc.els) : null; if (mine) { var SL = (A.styles().filter(function (x) { return x.id === curAnim().style; })[0] || {}).label || curAnim().style; mine.label = '⭐ ' + SL; mine.why = 'The movement they were shown on their approval page'; }
        (mine ? [mine] : M.suggestPlans(sc.els, briefText(), list, 3, state.animEng.look || '')).forEach(function (plan, n) {
          var cv = el('canvas'); cv.width = Math.round(F.w / 8); cv.height = Math.round(F.h / 8);
          var card = el('button', { class: 'mo-plan' + (n === 0 ? ' is-on' : ''), type: 'button' }, [cv, el('b', { text: plan.label }), el('small', { text: plan.why })]);
          card.onclick = function () { use(plan); Array.prototype.forEach.call(plansBox.children, function (x) { x.classList.toggle('is-on', x === card); }); };
          plansBox.appendChild(card); planPrevs.push(M.preview(cv, sc, plan));
          if (n === 0) use(plan);
        });
        if (!plansBox.parentNode) motionBox.insertBefore(plansBox, forMe.nextSibling);
      });
      function use(plan) { setAnim({ length: plan.length }); state.plan = JSON.parse(JSON.stringify(plan)); pushVersion('Animate for me: ' + plan.label); drawMotionBox(); animPreview(); }
    }
    // 💬 Change it in plain words ("make the headline bounce in", "less movement", "add confetti", "9 seconds"),
    // 🕘 versions with Undo and "restore version N", and ✅ Check with AI (pictures of a few moments + the rule checks).
    var versions = [];
    function resetVersions(note) { versions = state.plan ? [{ plan: JSON.parse(JSON.stringify(state.plan)), note: note }] : []; chatOut.textContent = ''; checkOut.textContent = ''; }
    function pushVersion(note) { if (!state.plan) return; var last = versions[versions.length - 1]; if (last && JSON.stringify(last.plan) === JSON.stringify(state.plan)) return; versions.push({ plan: JSON.parse(JSON.stringify(state.plan)), note: note }); if (versions.length > 40) versions.shift(); }
    function applyVersion(n, note) { var v = versions[n - 1]; if (!v) return false; state.plan = JSON.parse(JSON.stringify(v.plan)); setAnim({ length: state.plan.length }); pushVersion(note || ('Restored version ' + n)); drawMotionBox(); animPreview(); return true; }
    function undo() { if (versions.length < 2) { say('Nothing to undo.'); return; } versions.pop(); var v = versions[versions.length - 1]; state.plan = JSON.parse(JSON.stringify(v.plan)); setAnim({ length: state.plan.length }); drawMotionBox(); animPreview(); say('↩ Undone. Now at version ' + versions.length + '.'); }
    var chatIn = el('input', { placeholder: 'e.g. make the headline bounce in, add confetti', 'aria-label': 'Tell me what to change', maxlength: '300' });
    var chatOut = el('div', { class: 'mo-chatout', 'aria-live': 'polite' }), checkOut = el('div', { class: 'mo-check' }), verBox = el('details', { class: 'mo-vers' });
    function say(t) { chatOut.textContent = ''; String(t).split('\n').forEach(function (l) { chatOut.appendChild(el('p', { text: l })); }); }
    function sendChat(text) {
      var M = window.SirMotion, sc = state.animEng && state.animEng.motion; text = String(text || chatIn.value).trim(); if (!sc || !text) return;
      chatIn.value = '';
      var rv = /(?:restore|go back to|back to|use) (?:version|v)\s*(\d+)/i.exec(text);
      if (rv) { say(applyVersion(Number(rv[1])) ? '🕘 Restored version ' + rv[1] + '.' : 'There’s no version ' + rv[1] + ' (1–' + versions.length + ').'); return; }
      if (/^\s*undo\b/i.test(text)) { undo(); return; }
      var r = M.chat(text, sc.els, state.plan);
      if (r.understood) { state.plan = r.plan; setAnim({ length: r.plan.length }); pushVersion('“' + text.slice(0, 50) + '”'); drawMotionBox(); animPreview(); say('✓ ' + r.done.join('\n✓ ')); return; }
      if (!o.chatApi) { say(r.done.length ? r.done.join('\n') : 'I didn’t understand. Try “make the headline pop in”, “photos zoom slowly”, “add confetti” or “less movement”.'); return; }
      say('💬 Asking the AI…');
      o.chatApi({ action: 'motion_chat', text: text, summary: M.describe(sc.els, state.plan) }).then(function (j) {
        if (!j.ok) { say(j.reply); return; }
        var a = M.applyChanges(sc.els, state.plan, j);
        if (!a.done.length) { say(j.reply || 'Nothing to change.'); return; }
        state.plan = a.plan; setAnim({ length: a.plan.length }); pushVersion('“' + text.slice(0, 50) + '” (AI)'); drawMotionBox(); animPreview();
        say((j.reply ? j.reply + '\n' : '') + '✓ ' + a.done.join('\n✓ '));
      }).catch(function (e) { say(e.message || 'Couldn’t ask the AI.'); });
    }
    chatIn.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); sendChat(); } });
    function frames(sc, plan) {
      var M = window.SirMotion, F = A.FORMATS[curAnim().format], k = 360 / Math.min(F.w, F.h), w = Math.round(F.w * k), h = Math.round(F.h * k), c = el('canvas'); c.width = w; c.height = h;
      return [0.6, plan.length * 0.45, plan.length * 0.75, plan.length - 0.1].map(function (t) { M.frame(c.getContext('2d'), w, h, sc, plan, t); return c.toDataURL('image/jpeg', 0.7); });
    }
    // ✅ Check with AI: how it reads, and whether the WAY it moves suits this flyer's look and purpose (a classic
    // flyer moves calmly, a promo can pop, food photos zoom slowly). ✨ Fix everything applies every change in one tap
    // (the AI's exact changes, each issue's instruction, then the style rules), checks again, and Undo puts it back.
    // Measured facts the AI is told (and held to): when the headline comes in, and that phone/price/date never move.
    function animFacts(els, plan) { var h = els.filter(function (e) { return e.type === 'headline'; })[0], p = h && plan.parts[h.i]; return { headline: p ? p.start : null, protectedStill: els.filter(function (e) { return e.type === 'protected'; }).every(function (e) { var q = plan.parts[e.i]; return !q || q.loop === 'none'; }) }; }
    // 📐 The video's shape against the design's: a different shape leaves empty bands above/below (or at the sides).
    function shapeIssue() {
      var e = state.animEng, F = A && A.FORMATS[curAnim().format]; if (!e || !F || !e.w || !e.h) return null;
      var dr = e.h / e.w, vr = F.h / F.w; if (Math.abs(dr - vr) / dr < 0.03) return null;
      return { level: 'fix', where: 'Video shape', problem: 'The video is ' + F.label.split(' (')[0] + ' but the design is a different shape, so there are empty bands ' + (vr > dr ? 'above and below' : 'at the sides') + '. Flyers people post keep their own shape.', prompt: 'Same shape as the design', apply: { format: 'design' }, style: true };
    }
    function animStyle() { return window.SirMotion.styleFor(briefText(), state.animEng && state.animEng.look || ''); }
    function checkAnim(before) {
      var M = window.SirMotion, sc = state.animEng && state.animEng.motion; if (!sc) return Promise.resolve(null);
      var st = animStyle(), rules = M.checkPlan(sc.els, state.plan).concat(M.styleIssues(sc.els, state.plan, st)), sh = shapeIssue(); if (sh) rules.unshift(sh);
      checkOut.textContent = before ? before.note + ' Checking the result…' : 'Checking…';
      var go = o.chatApi ? o.chatApi({ action: 'motion_check', frames: frames(sc, state.plan), summary: M.describe(sc.els, state.plan), rules: rules, brief: briefText(), look: state.animEng.look || '', facts: animFacts(sc.els, state.plan) })
        : Promise.resolve({ source: 'rules', issues: rules, score: Math.max(10, 100 - 15 * rules.filter(function (x) { return x.level === 'fix'; }).length - 7 * rules.filter(function (x) { return x.level === 'check'; }).length), style: { fit: !rules.some(function (x) { return x.style && x.level !== 'tip'; }), label: st.label, why: 'It should feel ' + st.label + ' to suit ' + st.why + '.' }, summary: rules.length ? rules.length + ' thing(s) to look at.' : 'Looks good.' });
      return go.then(function (j) {
        checkOut.textContent = '';
        if (before) checkOut.appendChild(fixedNote(before.done, before.score, j.score));
        var sc100 = j.score || 0;
        checkOut.appendChild(el('p', { class: 'ed-score' }, [el('b', { class: 'ed-pill ' + (sc100 >= 90 ? 'is-good' : sc100 >= 70 ? 'is-mid' : 'is-bad'), text: 'Movement ' + sc100 + '/100' }), ' ' + (j.source === 'ai' ? '🤖 ' : '✅ ') + (j.summary || '') + (j.note ? ' ' + j.note : '')]));
        if (j.style) checkOut.appendChild(el('p', { class: 'admin-hint', text: (j.style.fit ? '🎯 Movement suits it: ' : '🎯 Movement doesn’t suit it yet: ') + (j.style.why || '') + (j.style.fit ? '' : ' Best: ' + st.label + '.') }));
        var fixable = (j.issues || []).some(function (x) { return x.level !== 'check' || x.prompt; }) || (j.changes || []).length || (j.style && !j.style.fit);
        if (sc100 < 100 && fixable) checkOut.appendChild(el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: '✨ Fix everything for me', onclick: function (e) { var bt = e.currentTarget; bt.disabled = true; bt.textContent = '✨ Fixing…'; try { if (!fixAnim(j, true)) { bt.disabled = false; bt.textContent = '✨ Fix everything for me'; } } catch (er) { bt.disabled = false; bt.textContent = '✨ Fix everything for me'; checkOut.insertBefore(el('p', { class: 'admin-error', text: '⚠ Couldn’t fix it: ' + (er.message || er) }), checkOut.firstChild); } checkOut.scrollIntoView({ block: 'start', behavior: 'smooth' }); } })]));
        (j.issues || []).forEach(function (x) {
          checkOut.appendChild(el('div', { class: 'mo-issue is-' + x.level }, [el('b', { text: (x.level === 'fix' ? '⛔ ' : x.level === 'check' ? '⚠️ ' : '💡 ') + x.where }), el('span', { text: ' ' + x.problem }),
            x.where === 'Video shape' ? el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '📐 Use the design\'s own shape', onclick: function () { setAnim({ format: 'design' }); if (anFormat) anFormat.value = 'design'; animPreview(); checkAnim(); } })
              : x.prompt ? el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '💬 ' + x.prompt, onclick: function () { sendChat(x.prompt); } }) : null]));
        });
        if (!(j.issues || []).length) checkOut.appendChild(el('p', { class: 'admin-meta', text: '👍 Nothing to fix.' }));
        return j;
      }).catch(function (e) { checkOut.textContent = e.message || 'Couldn’t check.'; return null; });
    }
    // Short: how many things changed and the score; the full list is folded.
    function fixedNote(done, from, to) {
      return el('div', { class: 'ed-fixed' }, [el('span', { text: '✨ Fixed ' + done.length + ' thing' + (done.length === 1 ? '' : 's') + ' in the movement' + (to ? ' · movement ' + from + ' → ' + to + '/100' : '') + ' · ↩ Undo puts it back' }),
        el('details', { class: 'mo-fixed-more' }, [el('summary', { text: 'What changed' }), el('ul', null, done.map(function (d) { return el('li', { text: d }); }))])]);
    }
    function fixAnim(j, again) {
      var M = window.SirMotion, sc = state.animEng && state.animEng.motion; if (!sc) return;
      var els = sc.els, P = state.plan, done = [], st = animStyle();
      function add(list) { (list || []).forEach(function (d) { if (done.indexOf(d) < 0) done.push(d); }); }
      if ((j.changes || []).length || j.overlay || j.movement != null || j.length != null) { var a = M.applyChanges(els, P, j); P = a.plan; add(a.done); }
      (j.issues || []).forEach(function (x) { if (!x.prompt) return; var r = M.chat(x.prompt, els, P); if (r.understood) { P = r.plan; add(r.done); } });
      if (shapeIssue()) { setAnim({ format: 'design' }); if (anFormat) anFormat.value = 'design'; add(['Video shape: same as the design (no empty bands)']); }
      var f = M.styleFix(els, P, st); P = f.plan; add(f.done);
      M.checkPlan(els, P).forEach(function (x) { if (!x.prompt) return; var r = M.chat(x.prompt, els, P); if (r.understood) { P = r.plan; add(r.done); } });
      P = M.styleFix(els, P, st).plan; // the style wins over anything above
      if (done.length) { state.plan = P; setAnim({ length: P.length }); pushVersion('✨ Fixed by the check'); drawMotionBox(); animPreview(); }
      // Every fix is checked again, so you always see the new score (and the button never stays on "Fixing…").
      if (again && done.length) checkAnim({ note: '✨ Fixed ' + done.length + ' thing' + (done.length === 1 ? '' : 's') + '.', done: done, score: j.score || 0 });
      else checkOut.insertBefore(done.length ? fixedNote(done, j.score || 0, null) : el('p', { class: 'ed-fixed', text: '✨ Nothing could be changed automatically: use the 💬 buttons below.' }), checkOut.firstChild);
      return done.length > 0;
    }
    function drawVersions() {
      verBox.textContent = '';
      verBox.appendChild(el('summary', { text: '🕘 Versions (' + versions.length + ')' }));
      versions.slice().reverse().forEach(function (v, r) {
        var n = versions.length - r;
        verBox.appendChild(el('div', { class: 'mo-ver' }, [el('span', { text: 'v' + n + ' · ' + v.note + (n === versions.length ? ' (now)' : '') }),
          n === versions.length ? null : el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: 'Restore', onclick: function () { applyVersion(n); say('🕘 Restored version ' + n + '.'); } })]));
      });
    }
    var chatBox = el('div', { class: 'mo-chat' }, [
      el('b', { text: '💬 Change it in your own words' }),
      el('div', { class: 'mo-chatrow' }, [chatIn, el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'Send', onclick: function () { sendChat(); } })]),
      chatOut,
      el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '↩ Undo', onclick: undo }), el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '✅ Check the movement', onclick: function () { checkAnim(); } })]),
      el('small', { class: 'admin-hint', text: 'This checks how the preview moves. The professional check of the finished videos (what the customer gets) is on the Animation page, after 🎬 Make the video.' }),
      checkOut, verBox]);
    function drawMotionBox() {
      var M = window.SirMotion, sc = state.animEng && state.animEng.motion;
      motionBox.textContent = ''; motionBox.hidden = !sc;
      if (!sc) { planPrevs.forEach(function (p) { p.stop(); }); planPrevs = []; plansBox.textContent = ''; }
      if (!sc) return;
      var P = state.plan;
      function refresh() { state.plan = M.cleanPlan(P, sc.els); P = state.plan; pushVersion('Changed by hand'); drawVersions(); animPreview(); }
      function sel(list, val, labels, on) { var x = el('select', null, list.map(function (k) { return el('option', { value: k, text: labels[k].label || labels[k] }); })); x.value = val; x.onchange = function () { on(x.value); refresh(); }; return x; }
      var mv = el('select', { 'aria-label': 'Movement' }, [['0.6', 'Less movement'], ['1', 'Normal movement'], ['1.5', 'More movement']].map(function (x) { return el('option', { value: x[0], text: x[1] }); })); mv.value = String(P.movement === 1 ? 1 : P.movement);
      mv.onchange = function () { P.movement = Number(mv.value); refresh(); };
      var ov = sel(Object.keys(M.OVERLAY), P.overlay, M.OVERLAY, function (v) { P.overlay = v; }); ov.classList.add('mo-overlay');
      motionBox.appendChild(el('b', { text: '🎞 Each part moves on its own' }));
      motionBox.appendChild(forMe); if (plansBox.children.length) motionBox.appendChild(plansBox);
      motionBox.appendChild(chatBox); drawVersions();
      motionBox.appendChild(el('small', { class: 'admin-hint', text: 'Pick how each part comes in and how it moves after. 🔒 Phone numbers, prices, dates and addresses only come in, then stay still and sharp.' }));
      motionBox.appendChild(el('div', { class: 'st-bgrow' }, [mv, el('label', { class: 'mo-lab' }, ['Whole design: ', ov]), el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '↺ Suggested', onclick: function () { state.plan = M.makePlan(sc.els, { length: curAnim().length, overlay: P.overlay, movement: P.movement }); pushVersion('Back to suggested'); drawMotionBox(); animPreview(); } })]));
      var photos = sc.els.filter(function (e) { return e.type === 'photo'; });
      if (photos.length > 1) {
        var c0 = M.choices(photos[0]);
        motionBox.appendChild(el('div', { class: 'mo-row mo-all' }, [el('span', { text: '🖼 All ' + photos.length + ' photos' }),
          sel(c0.enter, P.parts[photos[0].i].enter, M.ENTER, function (v) { photos.forEach(function (e) { P.parts[e.i].enter = v; }); }),
          sel(c0.loop, P.parts[photos[0].i].loop, M.LOOP, function (v) { photos.forEach(function (e) { P.parts[e.i].loop = v; }); })]));
      }
      // Repeated decorations (8 "Pattern" dots) are one row that sets them all.
      var seen = {}, group = {};
      sc.els.forEach(function (e) { if (e.type === 'shape') (group[e.name] = group[e.name] || []).push(e); });
      sc.els.filter(function (e) { return e.type !== 'background'; }).forEach(function (e) {
        var pp = P.parts[e.i]; if (!pp) return; var c1 = M.choices(e), same = e.type === 'shape' ? group[e.name] : null;
        if (same && same.length > 1) {
          if (seen[e.name]) return; seen[e.name] = 1;
          motionBox.appendChild(el('div', { class: 'mo-row' }, [el('span', { class: 'mo-name', text: '◼ ' + e.name + ' ×' + same.length }),
            sel(c1.enter, pp.enter, M.ENTER, function (v) { same.forEach(function (x) { P.parts[x.i].enter = v; P.parts[x.i].dur = v === 'none' ? 0 : 0.8; }); }),
            sel(c1.loop, pp.loop, M.LOOP, function (v) { same.forEach(function (x) { P.parts[x.i].loop = v; }); })]));
          return;
        }
        motionBox.appendChild(el('div', { class: 'mo-row' + (e.type === 'protected' ? ' is-locked' : '') }, [el('span', { class: 'mo-name', text: (ICON[e.type] || '•') + ' ' + (e.label || e.type) }),
          sel(c1.enter, pp.enter, M.ENTER, function (v) { pp.enter = v; pp.dur = v === 'none' ? 0 : v === 'typewriter' ? 1.4 : 0.8; }),
          e.type === 'protected' ? el('small', { class: 'admin-meta', text: 'then stays still' }) : sel(c1.loop, pp.loop, M.LOOP, function (v) { pp.loop = v; })]));
      });
    }
    function musicRow() {
      var mf = el('input', { type: 'file', accept: 'audio/mpeg,audio/mp4,audio/aac,audio/wav,audio/ogg,.mp3,.m4a,.aac,.wav,.ogg' }), ok = el('input', { type: 'checkbox' }), mm = el('small', { class: 'st-bgmsg', text: o.music ? '🎵 ' + o.music.name + ' (added by ' + o.music.by + ')' : 'No music: the video is silent.' });
      return el('div', { class: 'st-set an-music' }, [el('b', { text: '🎵 Music or voiceover (optional)' }), el('small', { class: 'admin-hint', text: 'Only music you have the right to use: your own recording, music bought with a licence, or free-to-use music. Songs from the radio or artists aren\u2019t allowed.' }),
        mf, el('label', { class: 'st-check' }, [ok, ' I have the right to use this music']),
        el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: 'Add music', onclick: function () {
          var file = mf.files && mf.files[0]; if (!file) { mm.textContent = 'Choose a music file first.'; return; } if (!ok.checked) { mm.textContent = 'Tick that you have the right to use it.'; return; }
          if (file.size > 8 * 1048576) { mm.textContent = '8 MB at most.'; return; }
          mm.textContent = 'Uploading…'; var rd = new FileReader(); rd.onload = function () { o.musicApi({ name: file.name, data: String(rd.result).split(',')[1], rights: true }).then(function (j) { mm.textContent = '🎵 ' + j.music.name + ' added. It plays in the next video you make.'; }).catch(function (e) { mm.textContent = e.message || 'Could not add it.'; }); }; rd.readAsDataURL(file);
        } }), el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: 'Remove music', onclick: function () { o.musicApi({ data: null }).then(function () { mm.textContent = 'No music: the video is silent.'; }).catch(function (e) { mm.textContent = e.message; }); } })]), mm]);
    }
    if (A) { if (o.animLib) buildStyles(o.animLib); else fetch('/api/order?anim=1').then(function (r) { return r.json(); }).then(buildStyles).catch(function () { buildStyles(null); }); }
    if (dl.parentNode) { dl.parentNode.insertBefore(vidBox, dl.nextSibling); dl.parentNode.insertBefore(setBox, dl.nextSibling); } // (a logo-only studio has no download row)
    // Mockups of the chosen option, and "Add to portfolio" (before = their photo, after = this design).
    function shot(i, maxSide) {
      var s0 = state.mode === 'card' ? { w: CARD.w, h: CARD.h } : SIZES[state.size === 'a4' ? 'post' : state.size], cv;
      if (state.mode === 'card') { cv = document.createElement('canvas'); cv.width = CARD.w; cv.height = CARD.h; withLook(i, function (L, t) { CARD_PREVIEW[i].side('front', cv.getContext('2d'), CARD.w, CARD.h, data(), t); }); }
      else cv = render(i, s0.w, s0.h);
      var k = Math.min(1, (maxSide || 1400) / Math.max(cv.width, cv.height)); if (k === 1) return cv;
      var out = document.createElement('canvas'); out.width = Math.round(cv.width * k); out.height = Math.round(cv.height * k); out.getContext('2d').drawImage(cv, 0, 0, out.width, out.height); return out;
    }
    var mkOut = el('div', { class: 'mk-out' }), pfMsg = el('small', { class: 'st-bgmsg' });
    var pfCat = el('select', null, ['Food & drinks', 'Fashion & beauty', 'Events & invitations', 'Church & mosque', 'Business & services', 'Sales & offers'].map(function (c) { return el('option', { value: c, text: c }); }));
    var pfTitle = el('input', { maxlength: '60', placeholder: 'Title, e.g. Kassy Treats menu' });
    var extraBox = el('div', { class: 'st-set' }, [
      el('b', { text: 'Show it off' }),
      el('div', { class: 'admin-actions' }, [
        el('button', { class: 'admin-btn', type: 'button', text: '🖼️ Mockups of this option', onclick: function () {
          mkOut.innerHTML = '';
          if (state.mode === 'card') { // print mockup of the chosen card: front and back on a table
            var sides = ['front', 'back'].map(function (side) { var cv = document.createElement('canvas'); cv.width = CARD.w; cv.height = CARD.h; withLook(state.layout, function (L, t) { CARD_PREVIEW[state.layout].side(side, cv.getContext('2d'), CARD.w, CARD.h, data(), t); }); return cv; });
            var mk = cardMockup(sides[0], sides[1], themeFor(state.layout)).toDataURL('image/jpeg', 0.9);
            mkOut.appendChild(el('figure', { class: 'mk-fig' }, [el('img', { src: mk, alt: 'Printed business cards' }), el('a', { class: 'admin-btn', href: mk, download: 'business-card-mockup.jpg', text: 'Download mockup' })]));
            return;
          }
          if (!o.mockupApi) { pfMsg.textContent = 'Works from the admin page.'; return; }
          o.mockupApi(shot(state.layout, 1600), 'Option ' + (state.layout + 1)).forEach(function (m) {
            var data = m[1].toDataURL('image/jpeg', 0.9), name = (f.business.value || 'design').replace(/\W+/g, '-').toLowerCase() + '-option-' + (state.layout + 1) + '-' + m[0].toLowerCase().replace(/\W+/g, '-') + '.jpg';
            mkOut.appendChild(el('figure', { class: 'mk-fig' }, [el('img', { src: data, alt: m[0] }), el('a', { class: 'admin-btn', href: data, download: name, text: 'Download ' + m[0].toLowerCase() })]));
          });
        } }),
      ]),
      mkOut,
      el('div', { class: 'st-bgrow' }, [pfCat, pfTitle]),
      el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn', type: 'button', text: '⭐ Add to portfolio (website)', onclick: function () {
        if (!o.galleryApi) { pfMsg.textContent = 'Works from the admin page.'; return; }
        if (!confirm('Only add work the customer is happy for you to show. Add it to the website portfolio?')) return;
        var i = state.photoIdx, src = (state.orig && state.orig[i]) || state.raw[i], before = '';
        if (src && state.mode !== 'card') { var k = Math.min(1, 1400 / Math.max(src.width, src.height)), bc = document.createElement('canvas'); bc.width = Math.round(src.width * k); bc.height = Math.round(src.height * k); bc.getContext('2d').drawImage(src, 0, 0, bc.width, bc.height); try { before = bc.toDataURL('image/jpeg', 0.85); } catch (e) { before = ''; } }
        pfMsg.textContent = 'Saving…';
        o.galleryApi({ cat: pfCat.value, title: pfTitle.value || f.business.value, before: before, after: shot(state.layout, 1400).toDataURL('image/jpeg', 0.88) })
          .then(function () { pfMsg.textContent = 'Added. It shows on sirraddo.com.ng/design under “Before and after”.'; }).catch(function (e) { pfMsg.textContent = (e && e.message) || 'Could not save.'; });
      } }), pfMsg]),
    ]);
    if (vidBox.parentNode) vidBox.parentNode.insertBefore(extraBox, vidBox.nextSibling);
    if (animSlot) { animWhat.textContent = 'Tap 🎬 Animate this on a design above to animate it.'; vidBox.insertBefore(animWhat, vidBox.children[1]); animSlot.appendChild(vidBox); }
    function pickMime() {
      var list = ['video/mp4;codecs=avc1.42E01E', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
      for (var i = 0; i < list.length; i++) if (window.MediaRecorder && MediaRecorder.isTypeSupported(list[i])) return list[i];
      return '';
    }
    function watermark(c, W, H) {
      c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 0.28; c.fillStyle = '#FFFFFF'; c.strokeStyle = 'rgba(0,0,0,.55)'; c.lineWidth = Math.max(1, W / 360);
      c.font = '800 ' + Math.round(Math.min(W, H) / 11) + 'px Inter, Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.translate(W / 2, H / 2); c.rotate(-Math.PI / 6);
      for (var y = -H; y <= H; y += Math.min(W, H) / 3.2) { c.strokeText('PREVIEW · SIRRADDO', 0, y); c.fillText('PREVIEW · SIRRADDO', 0, y); }
      c.restore();
      c.save(); c.globalAlpha = 0.85; c.fillStyle = '#0F1B3D'; var bh = Math.round(H * 0.06); c.fillRect(0, H - bh, W, bh);
      c.fillStyle = '#FFFFFF'; c.font = '700 ' + Math.round(bh * 0.42) + 'px Inter, Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('Preview only · the full video comes without the watermark', W / 2, H - bh / 2); c.restore();
    }
    function makeVideo(isPreview, variant, eng) {
      if (state.mode === 'card') { vidMsg.textContent = 'Videos are for posts and flyers, not business cards.'; return; }
      if (!A) { vidMsg.textContent = 'Animation isn\'t loaded yet. Try again in a moment.'; return; }
      if (animSlot && !state.animEng && !(oldBox && oldBox.open)) { vidMsg.textContent = 'Tap 🎬 Animate this on a design first.'; return; }
      var mime = pickMime();
      if (!mime || !HTMLCanvasElement.prototype.captureStream) { vidMsg.textContent = 'This browser can\'t record video. Open admin in Chrome and try again.'; return; }
      var loopIt = curAnim().loop !== false;
      var a = A.clean(Object.assign({}, curAnim(), { loop: false }, variant === 'status' ? { format: 'story' } : {})), F = A.FORMATS[a.format], k = (isPreview ? 480 : 720) / Math.min(F.w, F.h), W = Math.round(F.w * k), H = Math.round(F.h * k), DUR = isPreview ? 4 : Math.max(5, a.length), FPS = 30;
      if (isPreview) loopIt = false;
      var layers = eng && eng.layers ? eng.layers : animLayers(Math.max(W, H) >= 1280 && a.format === 'wide' ? 720 : 720);
      var cv = el('canvas', { style: 'position:fixed;left:-9999px;top:0' }); cv.width = W; cv.height = H; document.body.appendChild(cv);
      var c = cv.getContext('2d');
      var rec = new MediaRecorder(cv.captureStream(FPS), { mimeType: mime, videoBitsPerSecond: o.videoApi ? 3500000 : 6000000 }), chunks = [];
      rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
      rec.onstop = function () {
        cv.remove(); vidBtn.disabled = false; if (prevBtn) prevBtn.disabled = false;
        var mp4 = /mp4/.test(mime), blob = new Blob(chunks, { type: mp4 ? 'video/mp4' : 'video/webm' }), url = URL.createObjectURL(blob);
        var name = (f.business.value || 'design').replace(/\W+/g, '-').toLowerCase() + '-' + a.style + (variant === 'status' ? '-status' : '-' + a.format) + (isPreview ? '-preview' : '') + '.' + (mp4 ? 'mp4' : 'webm');
        // 📱 The status video (9:16) is recorded straight after the main video, for an order with their choice.
        var thenStatus = !isPreview && !variant && o.finish && o.animated && a.format !== 'story';
        function makeStatusNext() {
          var F1 = o.finish, chs = o.chose && Object.keys(o.chose).map(function (k) { return o.chose[k]; })[0];
          // From the latest fixed version when there is one (not their original choice).
          ((state.videoDesign || state.latestDesign) && window.SirEditor && window.SirEditor.statusDesign ? window.SirEditor.statusDesign((state.videoDesign || state.latestDesign).data)
            : F1 && F1.statusData && chs ? F1.statusData(chs.i, chs.url) : Promise.resolve(null)).then(function (st) {
            if (!st || st.height / st.width < 1.7) return null;
            return Promise.all([window.SirEditor.animLayers(st.data, st.width, st.height, 720), window.SirMotion ? window.SirMotion.build(st.data, st.width, st.height, { res: 1100 }) : null]).then(function (rr) {
              return { layers: rr[0], motion: rr[1], plan: rr[1] ? pickPlan(rr[1].els) : null };
            });
          }).catch(function () { return null; }).then(function (eng2) { makeVideo(false, 'status', eng2); });
        }
        var choiceMode = !isPreview && !!o.finish;
        var onDone = function () { if (o.finish && o.finish.refresh) o.finish.refresh().then(function () { if (window.__pkgRedraw) window.__pkgRedraw(); if (window.__sendRedraw) window.__sendRedraw(); if (variant === 'status') { if (state.afterVideos) { var go2 = state.afterVideos; state.afterVideos = null; go2(); } else if (window.__stepRecheck) window.__stepRecheck('animation'); } }).catch(function () {}); };
        if (variant === 'status') {
          if (choiceMode) { if (o.videoApi) o.videoApi(blob, { name: name, anim: Object.assign({}, a, { length: DUR, variant: 'status', steps: true }), mime: mime, still: null, preview: false, onDone: onDone }, sm, el('div')); return; }
          so.appendChild(el('video', { src: url, controls: '', playsinline: '', loop: '', muted: '', autoplay: '', style: 'max-width:200px' }));
          if (o.videoApi) o.videoApi(blob, { name: name, anim: Object.assign({}, a, { length: DUR, variant: 'status' }), mime: mime, still: null, preview: false }, sm, so); else sm.textContent = 'Done.';
          return; }
        vidOut.innerHTML = '';
        // Their choice: the video goes to the four things at the top (no second copy or download buttons here).
        if (choiceMode) {
          if (thenStatus) setTimeout(function () { makeStatusNext(); }, 600);
          if (o.videoApi) o.videoApi(blob, { name: name, anim: Object.assign({}, a, { length: DUR, steps: true }), mime: mime, still: stillShot(), preview: false, onDone: onDone }, vidMsg, el('div'));
          return;
        }
        vidOut.appendChild(el('video', { src: url, controls: '', playsinline: '', loop: '', muted: '', autoplay: '' }));
        vidOut.appendChild(el('a', { class: 'admin-btn admin-btn--primary', href: url, download: name, text: 'Download video (' + (mp4 ? 'MP4' : 'WebM') + ', ' + Math.round(blob.size / 1024) + ' KB)' }));
        // 🖼 The still picture: the finished moment at full size (1080 on the short side).
        var still = isPreview ? null : stillShot();
        if (still) vidOut.appendChild(el('a', { class: 'admin-btn', href: still, download: name.replace(/\.\w+$/, '.jpg'), text: '🖼 Download still picture' }));
        // The status video animates the design re-laid out for the tall screen (no empty bands); without its
        // editable file, the same animation in the tall frame.
        if (thenStatus) setTimeout(makeStatusNext, 600);
        if (o.videoApi) o.videoApi(blob, { name: name, anim: Object.assign({}, a, { length: DUR }), mime: mime, still: still, preview: !!isPreview }, vidMsg, vidOut);
        else vidMsg.textContent = mp4 ? 'Done. Send the MP4 on WhatsApp; it plays as a status.' : 'Done, but this browser saved WebM. WhatsApp needs MP4: use Chrome on Android (it records MP4), or convert the file before sending.';
      };
      // The status video gets its own place under the main one (the main video's progress stays visible).
      var so = null, sm = vidMsg;
      if (variant === 'status') { so = el('div', { class: 'st-statusvid' }); sm = el('p', { class: 'admin-hint' }); vidOut.appendChild(el('b', { text: '📱 Status video (9:16)' })); vidOut.appendChild(sm); vidOut.appendChild(so); }
      else vidOut.innerHTML = '';
      vidBtn.disabled = true; if (prevBtn) prevBtn.disabled = true; sm.textContent = 'Recording… 0 / ' + DUR + ' s';
      var MOT = eng ? eng.motion : state.animEng && state.animEng.motion, PL = eng ? eng.plan : state.plan;
      var MO = MOT && PL ? Object.assign({}, PL, { length: DUR, loop: false }) : null;
      var raw = MO ? function (x, w, h, t) { window.SirMotion.frame(x, w, h, MOT, MO, t); } : function (x, w, h, t) { A.frame(x, w, h, layers, a, t); };
      // 🔁 Loop: the last half-second fades into the first frame, so the video joins up when it plays again.
      var first = loopIt ? el('canvas') : null; if (first) { first.width = W; first.height = H; raw(first.getContext('2d'), W, H, 0); }
      var paint = function (t) {
        raw(c, W, H, Math.min(t, DUR));
        if (isPreview) watermark(c, W, H);
        if (first && t > DUR - 0.5) { c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = Math.min(1, (t - (DUR - 0.5)) / 0.5); c.drawImage(first, 0, 0); c.restore(); }
      };
      function stillShot() {
        try { var sk = 1080 / Math.min(F.w, F.h), sw = Math.round(F.w * sk), sh = Math.round(F.h * sk), sc = el('canvas'); sc.width = sw; sc.height = sh;
          raw(sc.getContext('2d'), sw, sh, Math.max(0.1, DUR * 0.8)); return sc.toDataURL('image/jpeg', 0.92); } catch (e) { return null; }
      }
      paint(0); rec.start(500);
      var t0 = performance.now();
      (function tick() {
        var t = (performance.now() - t0) / 1000;
        if (t >= DUR) { paint(DUR); setTimeout(function () { rec.stop(); }, 120); return; }
        paint(t); sm.textContent = 'Recording' + (variant === 'status' ? ' the status video' : '') + '… ' + Math.floor(t) + ' / ' + DUR + ' s (keep this screen open)';
        requestAnimationFrame(tick);
      })();
    }
    function draw() {
      // The older layouts are folded away: draw only the logos until they're opened.
      if (oldBox && !oldBox.open) { state.stale = true; if (logos.length) drawLogos(); return; }
      state.stale = false;
      if (A && state.mode !== 'card' && styleRow && styleRow.children.length) { clearTimeout(state.animT); state.animT = setTimeout(animPreview, 500); }
      if (logos.length) drawLogos();
      var s = curSize(), scale = 540 / s.w;
      var big = render(state.layout, Math.round(s.w * scale * 2), Math.round(s.h * scale * 2));
      preview.width = big.width; preview.height = big.height; preview.getContext('2d').drawImage(big, 0, 0);
      drawSet(); drawLookChips();
      thumbs.innerHTML = '';
      layouts().forEach(function (L, i) {
        var t = render(i, Math.round(s.w * 0.24), Math.round(s.h * 0.24));
        var b = el('button', { type: 'button', class: 'st-thumb' + (i === state.layout ? ' is-on' : ''), title: L.name, onclick: function () { state.layout = i; draw(); } }, [t, el('span', { text: 'Option ' + (i + 1) + ': ' + L.name }), el('small', { class: 'st-lookname', text: state.looks[i] })]);
        thumbs.appendChild(b);
      });
    }
    function drawLookChips() {
      lookRow.innerHTML = '';
      LOOKS.forEach(function (L) {
        lookRow.appendChild(el('button', { type: 'button', class: 'st-chip' + (state.looks[state.layout] === L.name ? ' is-on' : ''), text: L.name, onclick: function () { state.looks[state.layout] = L.name; (state.lookTouched = state.lookTouched || {})[state.layout] = true; draw(); } }));
      });
      lookLab.firstChild.textContent = 'Look for Option ' + (state.layout + 1) + ' (fonts, texture, finishing touches)';
    }
    function curSize() { return state.mode === 'card' ? { w: CARD.w, h: CARD.h * 2 + 90 } : SIZES[state.size]; }
    function saveCanvas(cv, name) {
      cv.toBlob(function (b) {
        var a = el('a', { href: URL.createObjectURL(b), download: name });
        document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
      }, 'image/png');
    }
    function download(i, photoIdx, postNo, over) {
      if (state.mode === 'card') { // a front and a back, print size
        var slug = (cf.name.value || f.business.value || 'card').replace(/\W+/g, '-').toLowerCase();
        ['front', 'back'].forEach(function (side, n) {
          setTimeout(function () {
            var cv = document.createElement('canvas'); cv.width = CARD.w; cv.height = CARD.h;
            withLook(i, function (L, t) { CARD_PREVIEW[i].side(side, cv.getContext('2d'), CARD.w, CARD.h, data(), t); });
            saveCanvas(cv, slug + '-card-option-' + (i + 1) + '-' + side + '.png');
          }, n * 350);
        });
        return;
      }
      var s = SIZES[state.size], cv = render(i, s.w, s.h, photoIdx, over);
      cv.toBlob(function (b) {
        var a = el('a', { href: URL.createObjectURL(b), download: (f.business.value || 'design').replace(/\W+/g, '-').toLowerCase() + (postNo ? '-post-' + postNo : '-option-' + (i + 1)) + '-' + state.size + '.png' });
        document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
      }, 'image/png');
    }
    function refreshSelects() {
      photoSel.innerHTML = ''; logoSel.innerHTML = '';
      logoSel.appendChild(el('option', { value: '-1', text: 'No logo' }));
      srcs.forEach(function (p, i) {
        photoSel.appendChild(el('option', { value: String(i), text: (i + 1) + '. ' + (p.name || 'photo') }));
        logoSel.appendChild(el('option', { value: String(i), text: (i + 1) + '. ' + (p.name || 'photo') }));
      });
      photoSel.value = String(state.photoIdx); logoSel.value = String(state.logoIdx);
      fillTiles(photoTiles, photoSel); fillTiles(logoTiles, logoSel);
      captionBox.innerHTML = '';
      srcs.forEach(function (p, i) {
        if (i === state.logoIdx) return;
        var inp = el('input', { value: state.captions[i] || '', maxlength: '24', placeholder: 'Label for photo ' + (i + 1) + ' (e.g. Cakes)' });
        inp.addEventListener('input', function () { state.captions[i] = inp.value.trim(); draw(); });
        captionBox.appendChild(el('label', { class: 'st-cap' }, [state.raw && state.raw[i] ? el('img', { src: p.url, alt: '' }) : el('span'), inp]));
      });
    }
    function process() { state.photos = state.raw.map(function (img) { return img ? (state.enhance ? enhance(img) : img) : null; }); }
    function loadAll() {
      return Promise.all(srcs.map(function (p) { return load(p.url); })).then(function (imgs) {
        state.raw = imgs;
        if (logoGuess >= 0 && imgs[logoGuess]) state.logoIdx = logoGuess;
        // The main picture: the one matched to this design (labels + words), never just the first upload.
        var picked = PICKS.length ? srcs.findIndex(function (p) { return p.url === PICKS[0].url; }) : -1;
        state.photoIdx = picked >= 0 && imgs[picked] ? picked : bestGuess(imgs);
        if (state.photoIdx < 0) state.photoIdx = 0;
        process(); refreshSelects();
        var missing = imgs.filter(function (x) { return !x; }).length;
        status.textContent = !srcs.length ? 'No photos on this order: add some below, or the designs use colour blocks.' : missing ? missing + ' file(s) could not be opened (PDFs or old links). Add them below if needed.' : srcs.length + ' photo(s) loaded' + (state.enhance ? ' and enhanced.' : '.');
        draw();
      });
    }
    Object.keys(f).forEach(function (k) { f[k].addEventListener('input', draw); });
    showPrices.addEventListener('change', draw);
    Object.keys(mf).forEach(function (k) { mf[k].addEventListener('input', draw); });
    Object.keys(cf).forEach(function (k) { cf[k].addEventListener('input', draw); });
    sizeSel.addEventListener('change', function () { state.size = sizeSel.value; draw(); });
    photoSel.addEventListener('change', function () { state.photoTouched = true; state.photoIdx = Number(photoSel.value); bgUndo.hidden = !(state.orig && state.orig[state.photoIdx]); bgMsg.textContent = ''; draw(); });
    logoSel.addEventListener('change', function () { state.logoIdx = Number(logoSel.value); refreshSelects(); draw(); });
    enh.addEventListener('change', function () { state.enhance = enh.checked; process(); draw(); });
    addPhotos.addEventListener('change', function () {
      Array.prototype.forEach.call(addPhotos.files, function (file) { srcs.push({ url: URL.createObjectURL(file), name: file.name }); });
      addPhotos.value = ''; status.textContent = 'Loading photos…'; loadAll();
    });
    var fontsReady = document.fonts && document.fonts.load ? Promise.all([document.fonts.load('900 40px Inter'), document.fonts.load('500 40px Inter'), document.fonts.load('800 40px Inter')]).catch(function () {}) : Promise.resolve();
    fontsReady = Promise.all([fontsReady, loadLookFonts()]);
    fontsReady.then(loadAll).then(function () {
      state.photoTheme = state.themePicked ? null : photoTheme(state.raw[state.photoIdx]);
      if (state.photoTheme) themeRow.insertBefore(el('button', { type: 'button', class: 'st-swatch', title: 'From their photos', style: 'background:linear-gradient(135deg,' + state.photoTheme.bg + ' 60%,' + state.photoTheme.accent + ' 60%);outline:2px dotted #D9A21B', onclick: function () { state.theme = state.photoTheme; state.themePicked = true; c1.value = state.theme.bg; c2.value = state.theme.accent; draw(); } }), themeRow.firstChild);
      setMode(state.mode);
      // Products look premium cut out with a soft glow: done once for the main photo when the box is ticked.
      if (autoCut.checked && o.bgApi && state.mode === 'promo' && state.raw[state.photoIdx] && !state.raw[state.photoIdx].__cut) cutMain();
    });
    return { draw: draw, render: render, state: state };
  }

  window.SirStudio = { open: open, preview: previewDesigns, capture: captureTexts, fontsReady: loadLookFonts, FONTS: LOOK_FONTS.map(function (f) { return f[0]; }).filter(function (x, i, a) { return a.indexOf(x) === i; }), SIZES: SIZES, THEMES: THEMES, suggestLooks: suggestLooks, LOOKS: LOOKS.map(function (L) { return L.name; }), monograms: function (name, what, colours) { var t = themeFrom(colours) || { bg: '#13234B', accent: '#C9A24B' }; return loadLookFonts().then(function () { return monoLogos(name, '', what, t.bg, t.accent); }); }, guess: guess, themeFrom: themeFrom, parseMenu: parseMenu, isMenu: isMenu, withPlace: withPlace, seasonOf: seasonOf, badgeText: badgeText, seasonTheme: function (k, i) { var S = SEASONS[k]; return S ? Object.assign({}, S.themes[(i || 0) % S.themes.length]) : null; }, loadFonts: loadLookFonts };
})();
