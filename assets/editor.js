/* 🖌️ Free design editor (admin only). A blank canvas, or a start from our ready-made designs, in the usual sizes.
   Add and edit text, shapes, lines and pictures (the customer's photos and logo), move, resize, rotate, layers,
   colours, fonts (our own free Google Fonts), opacity, alignment, undo/redo, duplicate, delete. A reference picture
   can sit beside the canvas. Exports PNG and PDF at print quality; designs are saved and can be linked to an order.
   Built on Fabric.js (assets/vendor/fabric.min.js, MIT), loaded only when the editor opens.
   Use: SirEditor.open({ api, order?: { id, name, interest, business, words, contact, colours, photos: [{ name, url }] }, orders?: [{ id, label }], designId?, draft? }) */
(function () {
  'use strict';
  var SIZES = {
    a4: { w: 2480, h: 3508, label: 'A4 flyer (print)', mm: [210, 297], tpl: 'a4' },
    a5: { w: 1748, h: 2480, label: 'A5 flyer (print)', mm: [148, 210], tpl: 'a4' },
    post: { w: 1080, h: 1350, label: 'Social post (4:5)', tpl: 'post' },
    square: { w: 1080, h: 1080, label: 'Square post', tpl: 'square' },
    story: { w: 1080, h: 1920, label: 'Story / WhatsApp status', tpl: 'status' },
    card: { w: 1050, h: 600, label: 'Business card', mm: [88.9, 50.8], tpl: null },
    logo: { w: 1000, h: 1000, label: 'Logo', tpl: 'logo' },
    banner: { w: 3600, h: 1200, label: 'Banner (3:1, e.g. 6 × 2 ft)', mm: [1829, 610], tpl: null },
    label: { w: 1063, h: 709, label: 'Label / sticker (90 × 60 mm)', mm: [90, 60], tpl: null },
    a4l: { w: 3508, h: 2480, label: 'A4 landscape (certificates)', mm: [297, 210], tpl: null }
  };
  var FONTS = ['Inter', 'Poppins', 'Montserrat', 'Playfair Display', 'DM Serif Display', 'Bebas Neue', 'Oswald', 'Lora', 'Great Vibes', 'Fredoka', 'Cinzel', 'Cormorant Garamond'];
  var PROPS = ['name', 'locked', 'ai', 'slot', 'subject', 'focus', 'cutout', 'selectable', 'lockMovementX', 'lockMovementY', 'lockScalingX', 'lockScalingY', 'lockRotation', 'hasControls'];
  var SWATCHES = ['#111111', '#FFFFFF', '#13254F', '#E8B230', '#B91C1C', '#C2410C', '#15803D', '#1D4ED8', '#6D28D9', '#DB2777', '#7C4A21', '#F7EFDC'];

  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k]; if (v == null || v === false) return;
      if (k === 'text') n.textContent = v; else if (k === 'class') n.className = v;
      else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), v); else if (k === 'value') n.value = v; else n.setAttribute(k, v === true ? '' : v);
    });
    (kids || []).forEach(function (c) { if (c != null && c !== false) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  var loaded = {};
  function script(src) {
    if (loaded[src]) return loaded[src];
    return (loaded[src] = new Promise(function (ok, bad) { var s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = function () { loaded[src] = null; bad(new Error('Could not load the editor. Check your connection and try again.')); }; document.head.appendChild(s); }));
  }
  // 📱 The social media icons (Instagram, TikTok, Facebook, X…) are characters of a brand-icon font
  // (Font Awesome Free brands, CC BY 4.0: assets/fonts/fa-brands-LICENSE.txt), loaded once as "SirIcons".
  var iconFont = null;
  function iconsReady() {
    if (iconFont) return iconFont;
    if (!window.FontFace || !document.fonts) return Promise.resolve();
    return (iconFont = new FontFace('SirIcons', 'url(/assets/fonts/fa-brands-400.woff2)').load().then(function (f) { document.fonts.add(f); }).catch(function () {}));
  }
  function fontsReady() {
    var p = window.SirStudio && window.SirStudio.fontsReady ? window.SirStudio.fontsReady() : Promise.resolve();
    return Promise.all([p, iconsReady()]).then(function () { return document.fonts && document.fonts.ready; }).catch(function () {});
  }
  // A link to one of our stored files on another of our addresses becomes this site's own path, so the canvas
  // can export it (pictures from other addresses would block the download).
  function local(url) {
    try { var u = new URL(url, location.href); if (u.origin !== location.origin && /^\/files\//.test(u.pathname) && /sirraddo|netlify\.app$/.test(u.hostname)) return u.pathname; return u.href; } catch (e) { return url; }
  }
  // Where the faces (or the main subject) are in a photo, 0–1 from the left/top. The phone's own face finder when it has
  // one; otherwise skin tones (all shades), detail and colour, weighted a little toward the upper middle.
  var FOCUS = {};
  function focusOf(im) {
    var key = im && (im.currentSrc || im.src);
    if (!key) return Promise.resolve(null);
    if (FOCUS[key]) return FOCUS[key];
    var W0 = im.naturalWidth || im.width, H0 = im.naturalHeight || im.height;
    var faces = window.FaceDetector ? new window.FaceDetector({ maxDetectedFaces: 6, fastMode: true }).detect(im).catch(function () { return []; }) : Promise.resolve([]);
    return (FOCUS[key] = faces.then(function (fs) {
      if (fs && fs.length) {
        var sx = 0, sy = 0, sw = 0; fs.forEach(function (f) { var b = f.boundingBox, a = b.width * b.height; sx += (b.x + b.width / 2) * a; sy += (b.y + b.height / 2) * a; sw += a; });
        return { x: sx / sw / W0, y: sy / sw / H0, face: true };
      }
      return guessFocus(im, W0, H0);
    }).catch(function () { return null; }));
  }
  function guessFocus(im, W0, H0) {
    try {
      var n = 64, w = W0 >= H0 ? n : Math.round(n * W0 / H0), h = W0 >= H0 ? Math.round(n * H0 / W0) : n, c = document.createElement('canvas'); c.width = w; c.height = h;
      var x = c.getContext('2d'); x.drawImage(im, 0, 0, w, h); var d = x.getImageData(0, 0, w, h).data, sc = new Float32Array(w * h), skinN = 0;
      for (var y = 0; y < h; y++) for (var i = 0; i < w; i++) {
        var p = (y * w + i) * 4, R = d[p], G = d[p + 1], B = d[p + 2], cb = 128 - 0.1687 * R - 0.3313 * G + 0.5 * B, cr = 128 + 0.5 * R - 0.4187 * G - 0.0813 * B;
        var skin = cb > 77 && cb < 127 && cr > 135 && cr < 173 && R > 45 ? 1 : 0; skinN += skin;
        var q = i + 1 < w ? p + 4 : p, e = Math.abs(R - d[q]) + Math.abs(G - d[q + 1]) + Math.abs(B - d[q + 2]), mx = Math.max(R, G, B), sat = mx ? (mx - Math.min(R, G, B)) / mx : 0;
        var bias = 1 - 0.5 * Math.abs(i / w - 0.5) - 0.4 * Math.abs(y / h - 0.42);
        sc[y * w + i] = (skin * 1.6 + Math.min(1, e / 90) * 0.7 + sat * 0.3) * bias;
      }
      // Skin found: the face is the top part of it (bodies and arms are skin too, lower down).
      if (skinN > w * h * 0.02) {
        var ys = [], xs = 0;
        for (var j = 0; j < sc.length; j++) { var p2 = j * 4, R2 = d[p2], G2 = d[p2 + 1], B2 = d[p2 + 2], cb2 = 128 - 0.1687 * R2 - 0.3313 * G2 + 0.5 * B2, cr2 = 128 + 0.5 * R2 - 0.4187 * G2 - 0.0813 * B2;
          if (cb2 > 77 && cb2 < 127 && cr2 > 135 && cr2 < 173 && R2 > 45) ys.push(Math.floor(j / w)); }
        ys.sort(function (a, b) { return a - b; });
        var fy0 = ys[Math.floor(ys.length * 0.2)], top = ys.slice(0, Math.ceil(ys.length * 0.4)), sx0 = 0, n0 = 0;
        for (var j2 = 0; j2 < sc.length; j2++) { var yy = Math.floor(j2 / w); if (yy <= top[top.length - 1]) { var p3 = j2 * 4, R3 = d[p3], G3 = d[p3 + 1], B3 = d[p3 + 2], cb3 = 128 - 0.1687 * R3 - 0.3313 * G3 + 0.5 * B3, cr3 = 128 + 0.5 * R3 - 0.4187 * G3 - 0.0813 * B3; if (cb3 > 77 && cb3 < 127 && cr3 > 135 && cr3 < 173 && R3 > 45) { sx0 += j2 % w; n0++; } } }
        if (n0) return { x: (sx0 / n0 + 0.5) / w, y: (fy0 + 0.5) / h, face: true };
      }
      var sorted = Array.prototype.slice.call(sc).sort(function (a, b) { return b - a; }), cut = sorted[Math.floor(sorted.length * 0.18)], sx = 0, sy = 0, sw = 0;
      for (var k = 0; k < sc.length; k++) if (sc[k] >= cut) { sx += (k % w) * sc[k]; sy += Math.floor(k / w) * sc[k]; sw += sc[k]; }
      if (!sw) return null;
      return { x: (sx / sw + 0.5) / w, y: (sy / sw + 0.5) / h, face: false };
    } catch (e) { return null; }
  }
  function b64(buf) { var s = '', a = new Uint8Array(buf); for (var i = 0; i < a.length; i += 0x8000) s += String.fromCharCode.apply(null, a.subarray(i, i + 0x8000)); return btoa(s); }
  // A picture file, resized (longest side `max`) and kept as PNG when it may have see-through parts.
  function prepImage(file, max) {
    if (file.type === 'image/svg+xml') return file.arrayBuffer().then(function (buf) { return { type: 'image/svg+xml', data: b64(buf) }; });
    return new Promise(function (ok, bad) {
      var img = new Image();
      img.onload = function () {
        var k = Math.min(1, (max || 3000) / Math.max(img.naturalWidth, img.naturalHeight)), w = Math.round(img.naturalWidth * k), h = Math.round(img.naturalHeight * k);
        var c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(img, 0, 0, w, h);
        var png = file.type === 'image/png' || file.type === 'image/webp' || file.type === 'image/gif';
        var url = c.toDataURL(png ? 'image/png' : 'image/jpeg', 0.92);
        URL.revokeObjectURL(img.src); ok({ type: png ? 'image/png' : 'image/jpeg', data: url.split(',')[1] });
      };
      img.onerror = function () { bad(new Error('That picture could not be opened.')); };
      img.src = URL.createObjectURL(file);
    });
  }
  function fam(f) { return String(f || '').split(',')[0].replace(/["']/g, '').trim(); }
  function hex(c) {
    c = String(c || '');
    if (/^#[0-9a-f]{6}$/i.test(c)) return c;
    if (/^#[0-9a-f]{3}$/i.test(c)) return '#' + c.slice(1).split('').map(function (x) { return x + x; }).join('');
    var m = c.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/); if (m) return '#' + [m[1], m[2], m[3]].map(function (x) { return ('0' + Number(x).toString(16)).slice(-2); }).join('');
    return '#111111';
  }

  // ---------- Ready-made designs as editable starting points ----------
  // The design is drawn by the design studio with its words kept apart, then rebuilt here: the background (shapes,
  // photos, textures) as one picture, and every word as real text you can change.
  var TEXT_FRAC = 1.13 * (1 - 0.222); // where Fabric puts the baseline of a line, as a share of the font size
  var meas = null;
  // Lines of one paragraph (same font, colour, place across and steady line gap) become one text with several lines.
  function joinLines(texts) {
    var out = [];
    texts.forEach(function (r) {
      var p = out[out.length - 1], size = Number((/([\d.]+)px/.exec(r.font || '') || [])[1]) || 0;
      var gap = p ? r.y - p.lastY : 0;
      if (p && size && p.font === r.font && p.align === r.align && p.base === r.base && p.fill === r.fill && p.stroke === r.stroke && p.x === r.x && p.maxW === r.maxW && String(p.m) === String(r.m)
        && gap > size * 0.85 && gap < size * 1.7 && (!p.gap || Math.abs(p.gap - gap) < 2) && String(r.text).trim()) {
        p.text += '\n' + r.text; p.gap = gap; p.lastY = r.y; return;
      }
      out.push(Object.assign({}, r, { lastY: r.y, gap: 0 }));
    });
    return out;
  }
  function textsToObjects(texts, k) {
    meas = meas || document.createElement('canvas').getContext('2d');
    var out = [];
    joinLines(texts).forEach(function (r) {
      var txt = String(r.text || ''); if (!txt.trim()) return;
      var first = txt.split('\n')[0], widest = txt.split('\n').reduce(function (a, b) { return b.length > a.length ? b : a; }, '');
      var m = /(?:(italic|oblique)\s+)?(?:(normal|bold|bolder|lighter|\d{3})\s+)?(?:[\w-]+\s+)*?([\d.]+)px\s+(.+)$/.exec(r.font || '');
      if (!m) return;
      var size = Number(m[3]), family = m[4].trim();
      meas.font = r.font; var mt = meas.measureText(first), mw = meas.measureText(widest).width;
      var asc = mt.fontBoundingBoxAscent || size * 0.8, desc = mt.fontBoundingBoxDescent || size * 0.2;
      var base = r.base === 'top' ? r.y + asc : r.base === 'middle' ? r.y + (asc - desc) / 2 : r.base === 'bottom' || r.base === 'ideographic' ? r.y - desc : r.base === 'hanging' ? r.y + asc * 0.8 : r.y;
      var M = r.m, sx = Math.sqrt(M[0] * M[0] + M[1] * M[1]), ang = Math.atan2(M[1], M[0]) * 180 / Math.PI;
      var ly = base - size * TEXT_FRAC, px = M[0] * r.x + M[2] * ly + M[4], py = M[1] * r.x + M[3] * ly + M[5];
      var scaleX = r.maxW && mw > r.maxW ? r.maxW / mw : 1;
      var o = new fabric.IText(txt, {
        left: px * k, top: py * k, angle: ang, originX: r.align === 'center' ? 'center' : r.align === 'right' || r.align === 'end' ? 'right' : 'left', originY: 'top',
        fontFamily: family, fontSize: size * sx * k, fontWeight: m[2] || 'normal', fontStyle: m[1] || 'normal', scaleX: scaleX, lineHeight: r.gap ? r.gap / (size * 1.13) : 1,
        textAlign: r.align === 'center' ? 'center' : r.align === 'right' || r.align === 'end' ? 'right' : 'left',
        fill: r.fill || (r.stroke ? 'rgba(0,0,0,0)' : '#111111'), stroke: r.stroke || null, strokeWidth: r.stroke ? (r.lw || 1) * sx * k : 0, paintFirst: 'stroke',
        opacity: r.alpha == null ? 1 : r.alpha, name: 'Text'
      });
      if (r.shadow && r.shadow.c && !/rgba\(0, 0, 0, 0\)/.test(r.shadow.c)) o.set('shadow', new fabric.Shadow({ color: r.shadow.c, blur: r.shadow.b * sx * k, offsetX: r.shadow.x * k, offsetY: r.shadow.y * k }));
      // Keep the left/top as the text's own corner, so later edits keep it in place.
      var c = o.getPointByOrigin('left', 'top'); o.set({ originX: 'left', originY: 'top', left: c.x, top: c.y }); o.setCoords();
      out.push(o);
    });
    return out;
  }
  function logoSvg(item) { return item.svg || '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 400" width="600" height="400">' + item.body + '</svg>'; }
  function svgImg(svg) { return el('img', { src: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg), alt: '' }); }

  var PREMIUM = 'Make this design look more premium: more space around everything, at most 2 or 3 colours taken from the ones already used, one elegant headline style, line everything up neatly, thinner lines and small refined accents, no crowding. Keep every word, price, date and phone number exactly as it is.';
  // ---------- The editor ----------
  function open(o) {
    o = o || {};
    // Headless: only the "make a finished draft" step (texts fitted, photo spots filled), for previews on public pages.
    if (o.headless) return { prepare: function (data, W, H) { return script('/assets/vendor/fabric.min.js').then(fontsReady).then(function () { return prepareDraft(data, W, H, true); }); } };
    var api = o.api;
    // o.inline: a host element on another page (e.g. the design studio) that shows only the new-designs grid; picking one
    // calls o.onPick, which opens the full editor.
    var inline = o.inline || null;
    var wrap = el('div', inline ? { class: 'ed-inline' } : { class: 'st-wrap ed-wrap', role: 'dialog', 'aria-label': 'Design editor' });
    var box = el('div', { class: inline ? 'ed-inline-box' : 'st-box ed-box' });
    wrap.appendChild(box); (inline || document.body).appendChild(wrap); if (!inline) document.body.style.overflow = 'hidden';
    var S = { id: null, size: null, W: 0, H: 0, title: '', dirty: false, versions: [], chat: [], requestId: o.order ? o.order.id : null, source: 'editor' };
    var canvas = null, hist = [], redo = [], quiet = false, saveTimer = null, ref = null;
    function close() {
      if (S.dirty && !confirm('You have changes that are not saved. Close anyway?')) return;
      window.removeEventListener('resize', fit); document.removeEventListener('keydown', keys);
      if (canvas) canvas.dispose();
      if (wrap.parentNode) wrap.parentNode.removeChild(wrap); if (!inline) document.body.style.overflow = '';
      if (o.onClose) o.onClose();
    }
    function status(msg, bad) {
      var s = box.querySelector('.ed-status');
      if (s) { s.textContent = msg || ''; s.classList.toggle('is-bad', !!bad); return; }
      if (bad) { box.textContent = ''; box.appendChild(el('div', { class: 'ed-home' }, [el('p', { class: 'admin-error', text: msg }), el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn', type: 'button', text: '← Back', onclick: home }), el('button', { class: 'admin-btn', type: 'button', text: 'Close', onclick: close })])])); }
    }

    box.appendChild(el('p', { class: 'admin-hint', style: 'padding:16px', text: 'Opening the editor…' }));
    Promise.all([script('/assets/vendor/fabric.min.js'), fontsReady()]).then(function () {
      fabric.InteractiveFabricObject.ownDefaults.cornerSize = 14; fabric.InteractiveFabricObject.ownDefaults.touchCornerSize = 34;
      fabric.InteractiveFabricObject.ownDefaults.cornerColor = '#E8B230'; fabric.InteractiveFabricObject.ownDefaults.cornerStrokeColor = '#13254F';
      fabric.InteractiveFabricObject.ownDefaults.borderColor = '#13254F'; fabric.InteractiveFabricObject.ownDefaults.transparentCorners = false;
      fabric.InteractiveFabricObject.ownDefaults.padding = 4;
      if (o.designId) return loadSaved(o.designId);
      if (o.draft) return startDraft(o.draft);
      if (o.flat) return startFlat(o.flat);
      if (o.logo) return startLogo('logo', o.logo);
      if (o.engine) return engineForm(o.engine.size, o.engine);
      home();
    }).catch(function (e) { box.textContent = ''; box.appendChild(el('div', { class: 'ed-home' }, [el('p', { class: 'admin-error', text: e.message }), el('button', { class: 'admin-btn', type: 'button', text: 'Close', onclick: close })])); });

    // ----- Home: pick a size, a start, or a saved design -----
    function home() {
      if (canvas) { canvas.dispose(); canvas = null; }
      S.id = null; S.title = ''; S.source = 'editor'; S.versions = []; S.chat = []; S.dirty = false; S.requestId = o.order ? o.order.id : null; ref = null;
      box.textContent = '';
      var top = el('div', { class: 'st-top' }, [el('h2', { style: 'margin:0', text: '🖌️ Design editor' + (o.order ? ' · ' + o.order.name : '') }), el('button', { class: 'admin-btn', type: 'button', text: '✕ Close', onclick: close })]);
      var body = el('div', { class: 'ed-home' });
      box.appendChild(top); box.appendChild(body);
      body.appendChild(el('h3', { text: '1. Pick a size' }));
      body.appendChild(el('div', { class: 'ed-sizes' }, Object.keys(SIZES).map(function (k) {
        var z = SIZES[k], r = z.h / z.w;
        return el('button', { class: 'ed-size', type: 'button', onclick: function () { starts(k); } }, [
          el('span', { class: 'ed-size-shape', style: 'width:' + Math.round(r > 1 ? 38 / r : 38) + 'px;height:' + Math.round(r > 1 ? 38 : 38 * r) + 'px' }),
          el('b', { text: z.label }), el('small', { text: z.w + ' × ' + z.h + (z.mm ? ' · ' + z.mm[0] + '×' + z.mm[1] + ' mm' : '') })
        ]);
      })));
      var saved = el('div', { class: 'ed-saved' }, [el('p', { class: 'admin-hint', text: 'Loading saved designs…' })]);
      body.appendChild(el('h3', { text: o.order ? 'Saved designs for this order' : 'Saved designs' }));
      body.appendChild(saved);
      api({ action: 'editor_list', id: o.order ? o.order.id : undefined }).then(function (j) { savedList(saved, j.designs || []); }).catch(function (e) { saved.textContent = e.message; });
    }
    function savedList(into, list) {
      into.textContent = '';
      if (!list.length) { into.appendChild(el('p', { class: 'admin-hint', text: 'None yet. Pick a size above to start.' })); return; }
      list.forEach(function (d) {
        into.appendChild(el('div', { class: 'ed-card' }, [
          el('button', { class: 'ed-card-pic', type: 'button', 'aria-label': 'Open ' + d.title, onclick: function () { loadSaved(d.id); } }, [d.thumb ? el('img', { src: d.thumb, alt: '' }) : el('span', { text: '🖌️' })]),
          el('b', { text: d.title }), el('small', { text: (SIZES[d.size] ? SIZES[d.size].label : d.width + '×' + d.height) + ' · ' + new Date(d.updated_at).toLocaleDateString('en-NG', { dateStyle: 'medium' }) + (d.source === 'ai' ? ' · AI draft' : d.source === 'engine' ? ' · New design' : '') }),
          el('div', { class: 'admin-actions' }, [
            el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: 'Open', onclick: function () { loadSaved(d.id); } }),
            el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: 'Duplicate', onclick: function () { api({ action: 'editor_duplicate', design_id: d.id }).then(function () { home(); }).catch(function (e) { alert(e.message); }); } }),
            el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: 'Delete', onclick: function () { if (confirm('Delete "' + d.title + '"? This can\'t be undone.')) api({ action: 'editor_delete', design_id: d.id }).then(function () { home(); }).catch(function (e) { alert(e.message); }); } })
          ])
        ]));
      });
    }
    // ----- Pick a start: blank, or one of our ready-made designs filled with the order's words -----
    function starts(sizeKey) {
      var z = SIZES[sizeKey];
      box.textContent = '';
      box.appendChild(el('div', { class: 'st-top' }, [el('button', { class: 'admin-btn', type: 'button', text: '← Back', onclick: home }), el('b', { text: z.label }), el('button', { class: 'admin-btn', type: 'button', text: '✕ Close', onclick: close })]));
      var body = el('div', { class: 'ed-home' });
      box.appendChild(body);
      body.appendChild(el('h3', { text: '2. Start from' }));
      var grid = el('div', { class: 'ed-tpls' });
      // ⭐ Your templates for this size (saved from designs you liked) come first.
      var mine = el('div', { class: 'ed-tpls ed-mytpls' });
      api({ action: 'editor_tpl_list', size: sizeKey }).then(function (j) {
        if (!(j.templates || []).length) return;
        body.insertBefore(el('h3', { text: '⭐ Your templates' }), mine);
        j.templates.forEach(function (t) {
          var tile = el('div', { class: 'ed-tpl' }, [
            el('button', { class: 'ed-tpl-pic', type: 'button', 'aria-label': 'Start from ' + t.title, onclick: function () { openTemplate(t); } }, [t.thumb ? el('img', { src: t.thumb, alt: '' }) : el('span', { text: '⭐' })]),
            el('b', { text: t.title }),
            el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn admin-btn--small admin-btn--primary', type: 'button', text: 'Use', onclick: function () { openTemplate(t); } }),
              el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: 'Delete', onclick: function () { if (confirm('Delete the template "' + t.title + '"?')) api({ action: 'editor_tpl_delete', template_id: t.id }).then(function () { tile.remove(); }).catch(function (e) { alert(e.message); }); } })])]);
          mine.appendChild(tile);
        });
      }).catch(function () {});
      body.insertBefore(mine, body.lastChild);
      body.appendChild(grid);
      grid.appendChild(el('button', { class: 'ed-tpl ed-tpl--blank', type: 'button', onclick: function () { startBlank(sizeKey); } }, [el('span', { text: '＋' }), el('b', { text: 'Blank canvas' })]));
      grid.appendChild(el('button', { class: 'ed-tpl ed-tpl--blank ed-tpl--ai', type: 'button', onclick: function () { engineForm(sizeKey); } }, [el('span', { text: '🧩' }), el('b', { text: 'New designs from the brief' }), el('small', { text: '8 different editable designs, no AI needed' })]));
      grid.appendChild(el('button', { class: 'ed-tpl ed-tpl--blank ed-tpl--ai', type: 'button', onclick: function () { aiForm(sizeKey); } }, [el('span', { text: '✨' }), el('b', { text: 'AI draft from a description' }), el('small', { text: 'Their words and sample → an editable layout' })]));
      if (!z.tpl || !window.SirStudio) { body.appendChild(el('p', { class: 'admin-hint', text: z.tpl ? '' : 'Ready-made starts aren\'t available for this size yet: start blank.' })); return; }
      var od = o.order || {};
      var info = { business: od.business || od.name || 'Your Business', words: od.words || 'Your headline here\nA short line about your offer\n20% OFF this week\n0800 000 0000', colours: od.colours || '', photos: od.photos || [], service: od.interest || '' };
      body.appendChild(el('p', { class: 'admin-hint', text: z.tpl === 'logo' ? 'Every part of a logo comes in separately: change the words, letters, colours and shapes.' : o.order ? 'These use the words and photos from the order. All words stay editable; the background (shapes and photos) comes in as one picture you can add to.' : 'Sample words: you change them in the editor. All words stay editable; the background (shapes and photos) comes in as one picture you can add to.' }));
      if (z.tpl === 'logo') {
        window.SirStudio.monograms(info.business, info.service + ' ' + info.words, info.colours).then(function (items) {
          (items || []).forEach(function (it) {
            grid.appendChild(el('button', { class: 'ed-tpl', type: 'button', onclick: function () { startLogo(sizeKey, it); } }, [el('span', { class: 'ed-tpl-pic ed-tpl-pic--logo' }, [svgImg(logoSvg(it))]), el('b', { text: it.name })]));
          });
        }).catch(function () {});
        return;
      }
      var looks = window.SirStudio.LOOKS || [];
      (function next(i) {
        if (i >= looks.length || !wrap.parentNode || !grid.parentNode) return;
        window.SirStudio.preview(Object.assign({}, info, { size: z.tpl, looks: [looks[i]], noMark: true }), 120).then(function (cvs) {
          var cv = cvs && cvs[0]; if (cv) grid.appendChild(el('button', { class: 'ed-tpl', type: 'button', onclick: function () { startTemplate(sizeKey, info, looks[i]); } }, [el('span', { class: 'ed-tpl-pic' }, [cv]), el('b', { text: (cv.meta && cv.meta.layout ? cv.meta.layout + ' · ' : '') + looks[i] })]));
          setTimeout(function () { next(i + 1); }, 30);
        }).catch(function () { next(i + 1); });
      })(0);
    }
    // ----- 🧩 Design engine: a pool of new, different designs from the brief (layouts × looks; no AI) -----
    function engineForm(sizeKey, pre) {
      var z = SIZES[sizeKey], od = o.order || {}; pre = pre || {};
      box.textContent = '';
      if (!inline) box.appendChild(el('div', { class: 'st-top' }, [el('button', { class: 'admin-btn', type: 'button', text: '← Back', onclick: function () { starts(sizeKey); } }), el('b', { text: '🧩 New designs · ' + z.label }), el('button', { class: 'admin-btn', type: 'button', text: '✕ Close', onclick: close })]));
      var page = el('div', { class: 'ed-home ed-ai' + (inline ? ' ed-ai--inline' : '') }); box.appendChild(page);
      // Inline (studio): the brief is folded away; the designs are made straight away.
      var body = inline ? el('details', { class: 'ed-brief' }, [el('summary', { text: '✏️ Change the words, colours or style' })]) : page;
      if (inline) page.appendChild(body);
      var cat = el('select', { 'aria-label': 'What it is' }), count = el('select', { 'aria-label': 'How many' });
      // 🎯 What it's for: decides what the design must show and how full it should be (auto-detected from the words).
      var purpose = el('select', { 'aria-label': 'What it\'s for' }, [el('option', { value: '', text: '🎯 Work it out from the words' })]);
      [4, 6, 8, 10, 12].concat([4, 6, 8, 10, 12].indexOf(pre.count) < 0 && pre.count ? [pre.count] : []).sort(function (a, b) { return a - b; }).forEach(function (n) { count.appendChild(el('option', { value: String(n), text: n + ' designs', selected: n === (pre.count || 6) })); });
      var business = el('input', { maxlength: '120', value: pre.business || od.business || od.name || '', placeholder: 'Business name' });
      var what = el('input', { maxlength: '200', value: pre.what || od.interest || '', placeholder: 'What they do, e.g. bakery, church, salon' });
      var words = el('textarea', { rows: '7', maxlength: '4000', placeholder: 'The words, one per line: headline, offer or price, items with prices (Meatpie - ₦1,500), date, venue, phone number…' }); words.value = pre.words != null ? pre.words : od.words || '';
      var colours = el('input', { maxlength: '200', value: pre.colours || od.colours || '', placeholder: 'Their colours (optional), e.g. wine and gold, #13254F' });
      var style = el('input', { maxlength: '200', value: pre.style || '', placeholder: 'Style words (optional): luxury, playful, Christmas…' });
      var note = el('p', { class: 'admin-hint', role: 'status', 'aria-live': 'polite' }), out = el('div', { class: 'ed-tpls' }), more = el('div', { class: 'admin-actions' });
      var go = el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: '🧩 Make the designs' });
      if (!inline) body.appendChild(el('p', { class: 'admin-hint', text: 'Every design is new: a different layout, look, colours and fonts each time, built from your style library. Words, prices and phone numbers stay exactly as typed and stay editable. ' + ((od.photos || []).length ? 'The order\'s photos go into the photo spots.' : 'Photo layouts appear when the order has photos.') }));
      body.appendChild(el('label', { class: 'st-field' }, ['What it is', cat]));
      body.appendChild(el('label', { class: 'st-field' }, ['What it\'s for', purpose]));
      body.appendChild(el('label', { class: 'st-field' }, ['Business name', business]));
      body.appendChild(el('label', { class: 'st-field' }, ['Business type', what]));
      body.appendChild(el('label', { class: 'st-field' }, ['Words on the design', words]));
      body.appendChild(el('label', { class: 'st-field' }, ['Colours', colours]));
      body.appendChild(el('label', { class: 'st-field' }, ['Style', style]));
      // Their reference design (optional): studied for its style only; stored with this order and deleted later.
      var refId = null, refBox = el('div', { class: 'asst-files' });
      var refPick = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', hidden: true, onchange: function () {
        var f = refPick.files[0]; refPick.value = ''; if (!f) return;
        if (!od.id) { refBox.textContent = 'Open the editor from an order to use the customer\'s reference.'; return; }
        refBox.textContent = '✨ Studying their reference (style only)…';
        prepImage(f, 1600).then(function (pi) { return api({ action: 'engine_ref_add', id: od.id, image: 'data:' + pi.type + ';base64,' + pi.data }); }).then(function (j) {
          refBox.textContent = '';
          if (j.error || !j.ref.notes) { refBox.appendChild(el('p', { class: 'admin-error', text: j.error || 'The style could not be read. Try again.' })); return; }
          refId = j.ref.id;
          var n = j.ref.notes;
          refBox.appendChild(el('p', { class: 'admin-hint', text: '🖼 Their reference: ' + (n.mood || []).join(', ') + ' · ' + n.fonts.headline + ' + ' + n.fonts.body + ' · ' + (n.palette || []).map(function (p) { return p.hex; }).join(' ') + '. New designs use this style (our own layouts; their words, logo and photos). Nothing is copied.' }));
          refBox.appendChild(el('div', { class: 'admin-actions' }, [
            el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: 'Don\'t use it', onclick: function () { refId = null; refBox.textContent = ''; } }),
            el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: 'Save these style notes to my library (not the picture)', onclick: function (e) { var b = e.currentTarget; api({ action: 'engine_ref_save_notes', id: od.id, ref_id: refId }).then(function () { b.textContent = 'Saved ✓'; b.disabled = true; }).catch(function (er) { b.textContent = er.message; }); } })
          ]));
        }).catch(function (e) { refBox.textContent = '⚠ ' + e.message; });
      } });
      body.appendChild(el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn', type: 'button', text: '🖼 Their reference design (optional)', onclick: function () { refPick.click(); } }), refPick]));
      body.appendChild(refBox);
      (inline ? page : body).appendChild(el('div', { class: 'admin-actions', hidden: pre.lite ? '' : null }, [count, go]));
      if (pre.lite) body.hidden = true; // lite (e.g. the status version of their choice): only the designs show
      // 🕘 One set of designs on screen at a time: asking for more moves the current set in here (folded), never lost.
      var earlier = el('details', { class: 'ed-earlier', hidden: '' }, [el('summary', { text: '🕘 Earlier designs' })]), earlierN = 0, setNo = 1;
      var standard = el('div', { class: 'ed-standard', role: 'status', 'aria-live': 'polite', hidden: '' });
      // 🏆 Checked designs come first, highest score first; designs not checked yet keep their order after them.
      function sortByScore() {
        var tiles = [].slice.call(out.children), scored = tiles.filter(function (t) { return t.hasAttribute('data-score'); });
        if (!scored.length) return;
        scored.sort(function (a, b) { return Number(b.getAttribute('data-score')) - Number(a.getAttribute('data-score')); });
        scored.concat(tiles.filter(function (t) { return !t.hasAttribute('data-score'); })).forEach(function (t) { out.appendChild(t); });
      }
      // Puts designs into 🕘 Earlier designs under a label (kept, never lost).
      function toEarlier(tiles, label) {
        var grp = el('div', { class: 'ed-tpls' }); tiles.forEach(function (t) { grp.appendChild(t); });
        earlier.insertBefore(el('div', { class: 'ed-earlier-set' }, [el('p', { class: 'admin-meta', text: label + ' · ' + tiles.length + (tiles.length === 1 ? ' design' : ' designs') }), grp]), earlier.children[1] || null);
        earlierN += tiles.length; earlier.firstChild.textContent = '🕘 Earlier designs (' + earlierN + ')'; earlier.hidden = false;
      }
      function newSet() {
        var tiles = [].slice.call(out.children).filter(function (t) { return !t.classList.contains('is-rejected'); });
        if (tiles.length) {
          var grp = el('div', { class: 'ed-tpls' }); tiles.forEach(function (t) { grp.appendChild(t); });
          earlier.insertBefore(el('div', { class: 'ed-earlier-set' }, [el('p', { class: 'admin-meta', text: 'Set ' + setNo + ' · ' + tiles.length + ' designs' }), grp]), earlier.children[1] || null);
          earlierN += tiles.length; setNo++;
          var sets = earlier.querySelectorAll('.ed-earlier-set'); for (var k = 4; k < sets.length; k++) { earlierN -= sets[k].querySelectorAll('.ed-tpl').length; sets[k].remove(); } // last 4 sets kept
          earlier.firstChild.textContent = '🕘 Earlier designs (' + earlierN + ')'; earlier.hidden = false;
        }
        out.textContent = ''; standard.hidden = true; standard.textContent = '';
      }
      page.appendChild(note); page.appendChild(standard); page.appendChild(out); page.appendChild(more); page.appendChild(earlier);
      if (pre.lite) more.hidden = true;
      api({ action: 'engine_cats', size: sizeKey }).then(function (j) {
        (j.categories || []).forEach(function (c) { cat.appendChild(el('option', { value: c.key, text: c.label })); });
        (j.purposes || []).forEach(function (p) { purpose.appendChild(el('option', { value: p.key, text: p.label + (p.density === 'full' ? ' (fully designed)' : p.density === 'airy' ? ' (clean, spacious)' : '') })); });
        if (pre.purpose) purpose.value = pre.purpose;
        if (typeof drawChecked === 'function' && checkedList.length) drawChecked();
        if (pre.category && (j.categories || []).some(function (c) { return c.key === pre.category; })) cat.value = pre.category;
        if (pre.auto) run(null, false);
      }).catch(function (e) { note.textContent = '⚠ ' + e.message; if (pre.onDone) { var cb = pre.onDone; pre.onDone = null; cb(); } });
      var shown = [], attempt = 0, last = null;
      // What the check is told: the words, and the colours the design really uses (so colours that don't suit are caught).
      function chkFields(d) { return { size: sizeKey, business: business.value, words: words.value, what: what.value, purpose: purpose.value, colours: colours.value, pal: d && d.pal || null, look: d && d.look || '', palette: d && d.palette != null ? String(d.palette) : '' }; }
      function brief() { return { business: business.value, what: what.value, words: words.value, colours: colours.value, style: style.value, purpose: purpose.value }; }
      // 🔍 AI check of one design: a score, what to fix, the words corrected (one tap to use them and remake),
      // and steps to make it 100.
      function aiCheck(ready, j, d) {
        var box = el('div', { class: 'ed-aichk' }), wrap;
        // Runs the check; resolves with the result (✨ Fix everything uses it to check its own work).
        function doCheck() {
          b.disabled = true; box.textContent = '🔍 Checking this design against the order… (up to a minute)';
          return bigPic(ready.data, j.width, j.height).then(function (img) {
            // A business card is checked front AND back.
            return (ready.back && ready.back.data ? bigPic(ready.back.data, j.width, j.height).catch(function () { return null; }) : Promise.resolve(null)).then(function (bk) {
              return api({ action: 'review_work', id: od.id, kind: 'design', images: bk ? [img, bk] : [img], fields: chkFields(d) });
            });
          }).then(function (r) {
            box.textContent = ''; wrap.result = r;
            var tl = wrap.closest('.ed-tpl'); if (tl && r.score != null) { tl.setAttribute('data-score', String(r.score)); sortByScore(); }
            keepChecked(ready, j, d, r, wrap.fixedFrom);
            window.SirReview.show(box, r);
            if (r.score) box.insertBefore(el('p', { class: 'ed-score' }, [el('b', { class: 'ed-pill ' + (r.score >= 90 ? 'is-good' : r.score >= 70 ? 'is-mid' : 'is-bad'), text: r.score + '/100' }), ' ' + (r.score >= 90 ? 'Ready for the customer' : 'Not yet: see what to fix below')]), box.firstChild);
            if (r.purpose && r.purpose.key === 'card') box.insertBefore(el('p', { class: 'admin-hint', text: '🎯 Judged as a business card, front and back (clean and spacious is right)' }), box.children[1] || null);
            else if (r.purpose) box.insertBefore(el('p', { class: 'admin-hint', text: '🎯 Judged as a ' + r.purpose.label.toLowerCase() + ' flyer (' + (r.purpose.density === 'full' ? 'should be fully designed' : r.purpose.density === 'airy' ? 'should be clean and spacious' : 'well filled but organised') + ')' + ((r.purpose.missing || []).length ? '. Not on it yet: ' + r.purpose.missing.map(function (m) { return m.label; }).join(', ') + '.' : '.') }), box.children[1] || null);
            // 🎨 Do the colours suit this kind of flyer? If not: the suggested colours, shown as swatches.
            if (r.colours && !r.colours.fit) {
              var sg = r.colours.suggest;
              box.insertBefore(el('div', { class: 'ed-colours' }, [el('b', { text: '🎨 Colours: ' + (r.colours.why || 'they don\'t suit this kind of flyer') }),
                sg ? el('div', { class: 'ed-swatches' }, [el('span', { class: 'ed-sw', style: 'background:' + sg.main, title: sg.main }), el('span', { class: 'ed-sw', style: 'background:' + sg.accent, title: sg.accent }), sg.pop ? el('span', { class: 'ed-sw', style: 'background:' + sg.pop, title: sg.pop }) : null, el('span', { text: 'Better: ' + (sg.name || [sg.main, sg.accent, sg.pop].filter(Boolean).join(' + ')) + (r.colours.brand ? ' (their brand colours kept)' : '') })]) : null]), box.children[1] || null);
            }
            // ✨ One tap fixes everything the check found: words, layout, photo, colours, then checks the result.
            // Anything short of 100 with something to change (a fix or a tip) can be fixed in one tap.
            if (r.score < 100 && (r.issues || []).some(function (x) { return x.level !== 'check'; })) {
              box.insertBefore(el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: '✨ Fix everything for me', onclick: function (e) {
                var bt = e.currentTarget, tl = bt.closest('.ed-tpl'), tm = bt.parentNode.querySelector('.ed-fixmsg') || el('p', { class: 'ed-fixmsg', role: 'status' });
                bt.parentNode.appendChild(tm); bt.disabled = true; bt.textContent = '✨ Fixing… (about a minute)';
                autoFix(d, r, 1, r.score, null, tl, { msg: tm, btn: bt });
              } })]), box.children[2] || null);
            }
            var c = r.corrected || {};
            if (c.words || c.business) {
              var fixBox = el('details', { class: 'ed-fixwords' }, [el('summary', { text: '✨ Corrected words (used by Fix everything)' })]);
              if (c.business) fixBox.appendChild(el('p', { class: 'admin-hint', text: 'Business name: ' + c.business }));
              if (c.words) fixBox.appendChild(el('pre', { class: 'ed-words-new', text: c.words }));
              fixBox.appendChild(el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: 'Use only these words and remake', onclick: function () {
                if (c.business) business.value = c.business; if (c.words) words.value = c.words; run(null, false);
              } }));
              box.appendChild(fixBox);
            }
            if ((r.directions || []).length) box.appendChild(el('div', { class: 'ed-dirs' }, [el('b', { text: 'To make it 100:' }), el('ol', null, r.directions.map(function (x) { return el('li', { text: x }); }))]));
            return r;
          }).catch(function (e) { box.textContent = '⚠ ' + (e.message || e); throw e; }).finally(function () { b.disabled = false; });
        }
        var b = el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '🔍 AI check', onclick: function () { doCheck().catch(function () {}); } });
        wrap = el('div', { class: 'ed-aichk-wrap' }, [b, box]);
        wrap.run = doCheck;
        return wrap;
      }
      // ✨ Fix everything: turns what the check found into changes and makes new designs in the same style:
      //  · words: the check's corrected words (and anything missing for what the flyer is for, from the order only);
      //  · empty space → fuller layouts; crowded → airier layouts; needs a photo → photo layouts;
      //  · headline/arrangement problems → a different layout; hard-to-read words → other colours of the same look;
      //    colours that clash → a different look.
      // Then it checks the best new design itself; still under 90 → one more round. Nothing for staff to do.
      // ✅ Checked designs: every checked (or fixed) design is kept on the server with its score, for this order and
      // this size, best first, so you can come back on any phone, ☆ Shortlist the ones to send, or open one to edit.
      var checkedBox = el('details', { class: 'ed-checked' }, [el('summary', { text: '✅ Checked designs' })]), checkedList = [];
      function keepChecked(ready, j, d, r, fixedFrom) {
        if (!od || !od.id || !d || !r || r.score == null) return;
        var key = [sizeKey, cat.value, d.id, d.structure].join('|');
        api({ action: 'design_checked_save', id: od.id, item: { key: key, name: d.structureName, look: d.lookName, size: sizeKey, category: cat.value, score: r.score, verdict: r.verdict, summary: r.summary,
          fixes: (r.issues || []).filter(function (x) { return x.level === 'fix'; }).length, fixed: fixedFrom != null, before: fixedFrom,
          brand: { lookKey: d.look, palette: String(d.palette), fonts: d.fonts }, pal: d.pal || null, width: j.width, height: j.height, thumb: ready.thumb, data: ready.data, back: ready.back ? ready.back.data : null,
          issues: r.issues, directions: r.directions, colours: r.colours, corrected: r.corrected, actions: r.actions, purpose: r.purpose } })
          .then(function (x) { checkedList = x.items || []; drawChecked(); }).catch(function () {});
      }
      // The design a saved entry came from, enough for ✨ Fix everything (layout, look, colours, fonts).
      function savedD(x) { var k = String(x.key).split('|'); return { id: k[2], structure: k[3], structureName: x.name, lookName: x.look, look: x.brand.lookKey, palette: x.brand.palette, fonts: x.brand.fonts, pal: x.pal || null }; }
      // What the check said, kept with the design: what to fix, the steps to 100, colours and missing details.
      function saidFold(x) {
        if (!x.issues && !x.directions) return el('small', { class: 'admin-hint', text: 'Checked before the details were kept: tap 🔍 Check again to see what to change.' });
        var f = el('details', { class: 'ed-said' }, [el('summary', { text: x.score >= 100 ? 'What the check said' : 'What the check said · how to make it 100' })]);
        if (x.colours && !x.colours.fit) f.appendChild(el('p', { text: '🎨 Colours: ' + (x.colours.why || 'don\'t suit') + (x.colours.suggest ? ' → better: ' + (x.colours.suggest.name || [x.colours.suggest.main, x.colours.suggest.accent, x.colours.suggest.pop].filter(Boolean).join(' + ')) : '') }));
        if (x.purpose && (x.purpose.missing || []).length) f.appendChild(el('p', { text: '🎯 Not on it yet: ' + x.purpose.missing.map(function (m) { return m.label; }).join(', ') }));
        if ((x.issues || []).length) f.appendChild(el('ul', null, x.issues.map(function (i) { return el('li', { text: (i.level === 'fix' ? '🔴 ' : i.level === 'check' ? '🟡 ' : '💡 ') + (i.where ? i.where + ': ' : '') + i.problem + (i.fix ? ' → ' + i.fix : '') }); })));
        if ((x.directions || []).length) f.appendChild(el('div', {}, [el('b', { text: 'To make it 100:' }), el('ol', null, x.directions.map(function (d) { return el('li', { text: d }); }))]));
        if (!(x.issues || []).length && !(x.directions || []).length) f.appendChild(el('p', { text: 'Nothing to change.' }));
        return f;
      }
      // 🔍 Check again a kept design (its picture is redrawn from the design itself), and keep the new result.
      function recheck(x, btn) {
        btn.disabled = true; btn.textContent = '🔍 Checking… (up to a minute)';
        bigPic(x.data, x.width, x.height).then(function (img) {
          return api({ action: 'review_work', id: od.id, kind: 'design', images: [img], fields: chkFields(savedD(x)) });
        }).then(function (r) {
          var dd = savedD(x);
          keepChecked({ thumb: x.thumb, data: x.data, back: x.back ? { data: x.back } : null }, { width: x.width, height: x.height }, dd, r, x.fixed ? x.before : null);
        }).catch(function (e) { btn.disabled = false; btn.textContent = '🔍 Check again'; alert(e.message || e); });
      }
      // 📊 What the checks keep saying, across every order: the problems that keep coming back are the ones to fix in
      // the design engine itself (copy the summary and send it to whoever maintains the code).
      function reportBtn() {
        var out2 = el('div', { class: 'ed-report' });
        var b = el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '📊 What the checks keep saying (all orders)', onclick: function () {
          if (out2.childNodes.length) { out2.textContent = ''; return; }
          b.disabled = true; out2.textContent = 'Adding up every check…';
          api({ action: 'design_checks_report' }).then(function (rp) {
            out2.textContent = '';
            if (!rp.withDetail) { out2.appendChild(el('p', { class: 'admin-hint', text: 'No checks with details yet: check a few designs first (older checks only kept the score).' })); return; }
            var lines = ['SIRRADDO design checks: ' + rp.withDetail + ' designs with details across ' + rp.orders + ' order(s); average ' + rp.average + '/100; ' + rp.perfect + ' at 100.'];
            out2.appendChild(el('p', { text: rp.withDetail + ' checked designs · average ' + rp.average + '/100 · ' + rp.perfect + ' at 100. The most common problems (fix these in the engine once):' }));
            out2.appendChild(el('ol', null, rp.problems.map(function (g) {
              lines.push('- ' + g.label + ': ' + g.designs + ' designs (' + g.share + '%), ' + g.fixes + ' must-fix, ' + g.tips + ' tips. E.g. ' + g.examples.map(function (e) { return '"' + e.problem + '" → ' + (e.fix || '') + (e.n > 1 ? ' (x' + e.n + ')' : ''); }).join('; '));
              return el('li', {}, [el('b', { text: g.label + ' · ' + g.designs + ' of ' + rp.withDetail + ' designs (' + g.share + '%)' }), el('ul', null, g.examples.map(function (e) { return el('li', { text: e.problem + (e.fix ? ' → ' + e.fix : '') + (e.n > 1 ? ' (×' + e.n + ')' : '') }); }))]);
            })));
            if (rp.directions.length) {
              out2.appendChild(el('b', { text: 'Steps to 100 it suggests most:' }));
              out2.appendChild(el('ol', null, rp.directions.map(function (d) { return el('li', { text: d.text + (d.n > 1 ? ' (×' + d.n + ')' : '') }); })));
              lines.push('Steps to 100 suggested most: ' + rp.directions.map(function (d) { return d.text + (d.n > 1 ? ' (x' + d.n + ')' : ''); }).join('; '));
            }
            out2.appendChild(el('button', { class: 'admin-btn admin-btn--small admin-btn--primary', type: 'button', text: '📋 Copy this summary', onclick: function (e) { var bb = e.currentTarget; (navigator.clipboard ? navigator.clipboard.writeText(lines.join('\n')) : Promise.reject()).then(function () { bb.textContent = '✅ Copied'; }).catch(function () { bb.textContent = 'Copy didn\'t work: select the text'; }); } }));
          }).catch(function (e) { out2.textContent = '⚠ ' + (e.message || e); }).then(function () { b.disabled = false; });
        } });
        return el('div', { class: 'ed-report-wrap' }, [b, out2]);
      }
      function drawChecked() {
        var mine = checkedList.filter(function (x) { return x.size === sizeKey && (!x.category || x.category === cat.value); }).sort(function (a, b) { return (b.score || 0) - (a.score || 0); });
        checkedBox.querySelector('summary').textContent = '✅ Checked designs · ' + mine.length + (mine.length ? ' (best ' + mine[0].score + '/100)' : '');
        while (checkedBox.children.length > 1) checkedBox.removeChild(checkedBox.lastChild);
        checkedBox.appendChild(reportBtn());
        if (!mine.length) { checkedBox.appendChild(el('p', { class: 'admin-hint', text: 'Every design you check or fix with AI is kept here with its score.' })); return; }
        checkedBox.appendChild(el('p', { class: 'admin-hint', text: 'Best first. ☆ Shortlist the ones you like, then tap View & send at the bottom: the customer gets one link to choose from.' }));
        checkedBox.appendChild(el('div', { class: 'ed-tpls ed-checked-grid' }, mine.map(function (x) {
          var info = { id: x.key, lookKey: x.brand.lookKey, palette: x.brand.palette, fonts: x.brand.fonts, name: x.name, look: x.look, data: x.data, back: x.back, thumb: x.thumb, width: x.width, height: x.height, size: x.size };
          return el('div', { class: 'ed-tpl' + (x.score >= 90 ? ' is-rec' : '') }, [
            el('span', { class: 'ed-rec ed-rec--small', text: (x.score >= 90 ? '✅ ' : '⚠️ ') + x.score + '/100' + (x.fixed && x.before != null && x.before < x.score ? ' · ✨ fixed from ' + x.before : '') }),
            el('span', { class: 'ed-tpl-pic' }, [el('img', { src: x.thumb, alt: x.name, loading: 'lazy' })]),
            el('b', { text: x.name }), el('small', { text: x.look + ' · checked ' + new Date(x.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) + (x.fixes ? ' · ' + x.fixes + ' to fix' : '') }),
            x.summary ? el('small', { class: 'admin-hint', text: x.summary }) : null,
            saidFold(x),
            el('div', { class: 'admin-actions' }, [
              el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '🔍 Check again', onclick: function (e) { recheck(x, e.currentTarget); } }),
              x.score < 100 && (x.issues || []).some(function (i) { return i.level !== 'check'; }) ? el('button', { class: 'admin-btn admin-btn--small admin-btn--primary', type: 'button', text: '✨ Fix everything', onclick: function (e) { e.currentTarget.disabled = true; checkedBox.open = true; autoFix(savedD(x), x, 1, x.score, x.key); } }) : null,
              el('button', { class: 'admin-btn admin-btn--small admin-btn--primary', type: 'button', text: 'Open in editor', onclick: function () {
                var dr = { size: sizeKey, title: (business.value || 'Design') + ' · ' + x.name, data: x.data, source: 'engine' };
                if (o.onPick) o.onPick(dr); else startDraft(dr);
              } }),
              el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: 'Remove', onclick: function () {
                if (!confirm('Remove this checked design from the list?')) return;
                api({ action: 'design_checked_remove', id: od.id, key: x.key }).then(function (y) { checkedList = y.items || []; drawChecked(); }).catch(function (e) { alert(e.message); });
              } })].concat(pre.extra ? pre.extra(info) : []))]);
        })));
      }
      cat.addEventListener('change', function () { drawChecked(); });
      if (od && od.id && !pre.lite) {
        page.insertBefore(checkedBox, note);
        api({ action: 'design_checked_list', id: od.id }).then(function (x) { checkedList = x.items || []; drawChecked(); }).catch(function () {}); // folded: only the 6 new designs show until you open it
      }
      var fixBanner = el('div', { class: 'ed-fixrun', role: 'status', 'aria-live': 'polite' });
      function autoFix(d, r, round, before, fromKey, fromTile, ui) {
        var acts = r.actions || [], did = [];
        ui = ui || {};
        if (!fixBanner.parentNode) page.insertBefore(fixBanner, out);
        // Progress shows right under the button you tapped (the banner at the top says it too); no jumping away.
        if (!ui.msg) fixBanner.scrollIntoView({ block: 'start', behavior: 'smooth' });
        // A fix that runs too long tells you, then stops cleanly so you can try again (it never just hangs).
        if (round === 1) {
          clearTimeout(ui.t1); clearTimeout(ui.t2); ui.done = false;
          ui.t1 = setTimeout(function () { if (!ui.done && ui.msg) ui.msg.textContent = '⏳ Still working: the AI is slow right now…'; }, 75000);
          ui.t2 = setTimeout(function () { if (ui.done) return; ui.done = true; ui.dead = true; if (ui.msg) ui.msg.textContent = '⚠ It took too long, so it stopped. Tap ✨ Fix everything for me again.'; if (ui.btn) { ui.btn.disabled = false; ui.btn.textContent = '✨ Fix everything for me'; } }, 180000);
        }
        function finished(t) { if (ui.dead) return; ui.done = true; clearTimeout(ui.t1); clearTimeout(ui.t2); if (ui.msg) ui.msg.textContent = t; if (ui.btn) { ui.btn.disabled = false; ui.btn.textContent = '✨ Fix everything for me'; } }
        var c = r.corrected || {};
        if (c.business) { business.value = c.business; did.push('business name'); }
        if (c.words) { words.value = c.words; did.push('words corrected'); }
        var needMore = (r.purpose && (r.purpose.missing || []).length) || acts.indexOf('fill') >= 0 && words.value.split('\n').filter(function (x) { return x.trim(); }).length < 4;
        var fix = { fill: acts.indexOf('fill') >= 0, airy: acts.indexOf('airy') >= 0, photo: acts.indexOf('photo') >= 0, decor: acts.indexOf('decor') >= 0, avoid: [] };
        if (fix.fill && fix.airy) fix.airy = false; // can't be both: empty space wins (the words are fuller now)
        if (['fill', 'airy', 'photo', 'headline', 'layout'].some(function (a) { return acts.indexOf(a) >= 0; }) && d) fix.avoid.push(d.structure);
        var brand = null, newCols = r.colours && !r.colours.fit && r.colours.suggest;
        // 🎨 Colours that don't suit: the suggested ones go in the Colours box, so every new design uses them.
        if (newCols) { colours.value = [newCols.main, newCols.accent, newCols.pop].filter(Boolean).join(' ') + (newCols.name ? ' (' + newCols.name + ')' : ''); if (acts.indexOf('colours') < 0) acts = acts.concat('colours'); }
        var newFonts = acts.indexOf('fonts') >= 0 && d ? (Number(d.fonts) || 0) + 1 : d && d.fonts;
        if (fix.decor) brand = null; // decoration comes from a look that has it (their colours stay if they gave any)
        else if (d && newCols) brand = { look: d.look, fonts: newFonts };
        else if (d && acts.indexOf('colours') < 0) brand = { look: d.look, palette: acts.indexOf('contrast') >= 0 ? (Number(d.palette) || 0) + 1 : d.palette === 'brand' ? 0 : Number(d.palette) || 0, fonts: newFonts };
        if (fix.decor) did.push('decoration that suits the theme'); if (acts.indexOf('fonts') >= 0) did.push('better fonts');
        if (fix.fill) did.push('fuller layout'); if (fix.airy) did.push('more space'); if (fix.photo) did.push('photo-led layout');
        if (acts.indexOf('headline') >= 0 || acts.indexOf('layout') >= 0) did.push('new arrangement');
        if (acts.indexOf('contrast') >= 0) did.push('more readable colours'); if (acts.indexOf('colours') >= 0) did.push(newCols ? 'colours that suit it (' + (newCols.name || newCols.main + ' + ' + newCols.accent) + ')' : 'new colours');
        function say(t) { if (ui.dead) return; fixBanner.textContent = '✨ Round ' + round + ': ' + t; if (ui.msg) ui.msg.textContent = '✨ Round ' + round + ': ' + t; }
        say('fixing ' + (did.length ? did.join(', ') : 'the details') + '…');
        var words0f = function () { return needMore ? api({ action: 'engine_words', id: od && od.id, business: business.value, what: what.value, words: words.value, purpose: purpose.value }).then(function (w) { if (w && w.words) { words.value = w.words; did.push('missing details added from the order'); } }).catch(function () {}) : Promise.resolve(); }; // the missing details, asked for only when new layouts are made
        // ✏️ First the check's own fixes are made on THIS design (the words, a missing icon, spacing, sizes, colours of
        // one part): the layout stays. New layouts are made only for layout problems (empty space, too crowded, photo),
        // or when the changes couldn't be made.
        var fixes = (r.issues || []).filter(function (x) { return x.level !== 'check' && (x.fix || x.problem); }).map(function (x) { return (x.where ? x.where + ': ' : '') + (x.fix || x.problem); });
        var layoutish = ['fill', 'airy', 'photo', 'headline', 'layout', 'decor'].some(function (a) { return acts.indexOf(a) >= 0; });
        var inPlace = d && d.data && od && od.id && fixes.length && (round === 1 || !layoutish);
        var made = inPlace ? (say('making the fixes on this design…'), api({ action: 'desk_edit', id: od.id, data: d.data, text: 'Make these fixes on this design and keep everything else exactly as it is:\n- ' + fixes.slice(0, 12).join('\n- ') }).then(function (res) {
          if (!res || !res.data || !(res.done || []).length) return null;
          did.push.apply(did, (res.done || []).slice(0, 4));
          return [Object.assign({}, d, { id: String(d.id || 'fix') + '.r' + round, data: res.data, structureName: d.structureName + ' (fixed)', recommended: false, checks: { passed: true } })];
        }).catch(function () { return null; })) : Promise.resolve(null);
        made.then(function (local) { return local ? local : words0f().then(function () { return null; }); }).then(function (local) {
          say(local ? 'drawing the fixed design…' : 'making 3 fixed designs in the same style…');
          run(local ? { local: local } : { count: 3, brand: brand, fix: fix, exclude: [] }, 'fix', function (drawn) {
            if (ui.dead) return;
            // The new design the rules score highest is the one checked (fewer AI checks keeps it quick).
            var best = drawn.filter(function (x) { return x.chk; }).sort(function (a, b) { return (b.d.score || 0) - (a.d.score || 0); })[0];
            // The other fixed versions fold into 🕘 Earlier designs: the set on screen keeps its designs and scores.
            function foldRest() { var rest = drawn.filter(function (x) { return x !== best && x.tile.parentNode && x.tile.parentNode !== out; }).map(function (x) { return x.tile; }); if (rest.length) toEarlier(rest, '✨ Other fixed versions'); }
            if (!best) { drawn.forEach(function (x) { out.appendChild(x.tile); }); fixBanner.textContent = '✨ Fixed designs added below. (Open the order to check them with AI.)'; finished('✨ Fixed designs added to the set.'); return; }
            say('checking the best new design…');
            best.chk.fixedFrom = before;
            best.chk.run().then(function (r2) {
              var up = r2.score || 0;
              var goal = before >= 90 ? 100 : 90; // already good → aim for 100; otherwise get it ready first
              if (up >= goal || round >= 2) {
                // The fixed design takes the place of the one you fixed when it scores higher; otherwise it joins the set.
                if (fromTile && fromTile.parentNode === out && up > (before || 0)) { out.insertBefore(best.tile, fromTile); toEarlier([fromTile], 'Before fixing'); }
                else out.appendChild(best.tile);
                foldRest();
                fixBanner.textContent = '';
                // The result shows on the fixed design itself (the old one may have folded into Earlier designs).
                if (ui.msg) { best.tile.appendChild(ui.msg); setTimeout(function () { best.tile.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, 300); }
                finished(up > (before || 0) ? '✅ Fixed: ' + (before || '?') + ' → ' + up + '/100. This is the fixed design.' : '⚠️ Still ' + up + '/100 after fixing: see what’s left above.');
                // Honest: a fix that didn't raise the score says so (what's left is usually a detail only the customer can give).
                fixBanner.appendChild(el('b', { text: up > (before || 0) ? (up >= 90 ? '✅ ' : '⚠️ ') + 'Fixed: ' + (before || '?') + ' → ' + up + '/100' : (up >= 90 ? '✅ ' : '⚠️ ') + 'Still ' + up + '/100 after fixing' }));
                fixBanner.appendChild(el('span', { text: (did.length ? ' · ' + did.join(', ') : '') + (up >= 90 ? '. The design marked ✅ is ready.' : '. Two rounds done: see what\'s left under the design marked ✅ (often a detail only the customer can give).') + (fromKey && up > (before || 0) ? ' In ✅ Checked designs the fixed one replaces the old ' + before + '/100 design.' : '') }));
                // Fixing a kept design replaces it: the old version leaves ✅ Checked designs once the fixed one scores higher.
                if (fromKey && up > (before || 0)) setTimeout(function () {
                  api({ action: 'design_checked_remove', id: od.id, key: fromKey }).then(function () { return api({ action: 'design_checked_list', id: od.id }); }).then(function (y) { checkedList = y.items || []; drawChecked(); }).catch(function () {});
                }, 1500);
                // The checked design is marked and kept first (the AI comparison may reorder the rest).
                best.tile.classList.add('is-rec');
                best.tile.insertBefore(el('span', { class: 'ed-rec ed-rec--checked', text: '✅ Checked: ' + up + '/100' }), best.tile.firstChild);
                sortByScore();
                return;
              }
              foldRest();
              say(up + '/100 after round 1: fixing what\'s left…');
              autoFix(best.d, r2, round + 1, before, fromKey, fromTile, ui);
            }).catch(function (e) { fixBanner.textContent = '⚠ The fixed designs are below, but the check didn\'t run: ' + (e.message || e); finished('⚠ The check didn’t run: ' + (e.message || e) + '. Tap again to retry.'); });
          });
        });
      }
      // 🏆 Is this set up to the professional standard? The best design (the AI's first pick, else the top score) is
      // checked once. 90+ → it's marked ✅. Below → what would fit best for this kind of work, with ✨ Fix the best one
      // or ＋ Make 6 more that fit (a new set built for its purpose: fuller or airier, photo-led, colours that suit).
      function judgeSet(j, drawn, cmp) {
        if (!od || !od.id || !drawn.length) return;
        function low(sc, describe, more, top, r) {
          standard.textContent = ''; standard.className = 'ed-standard is-low'; standard.hidden = false;
          standard.appendChild(el('p', { text: '⚠️ Not at the professional standard yet: the best of these scored ' + sc + '/100.' }));
          if (describe) standard.appendChild(el('p', { class: 'admin-hint', text: '🏆 What would fit best: ' + describe }));
          standard.appendChild(el('div', { class: 'admin-actions' }, [
            el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: '＋ Make ' + ((j.settings && j.settings.moreCount) || 6) + ' more that fit', onclick: function () { makeFit(j, r, more); } }),
            top && top.chk ? el('button', { class: 'admin-btn', type: 'button', text: '✨ Fix the best one', onclick: function (e) { var b = e.currentTarget; b.disabled = true; b.textContent = '🔍 Checking it first…'; (r && r.actions ? Promise.resolve(r) : top.chk.run()).then(function (rr) { autoFix(top.d, rr, 1, rr.score || sc, null, top.tile); }).catch(function (er) { b.textContent = '⚠ ' + (er.message || er); }); } }) : null]));
        }
        function ok(sc, top) {
          standard.textContent = ''; standard.className = 'ed-standard is-ok'; standard.hidden = false;
          standard.appendChild(el('p', { text: '✅ Meets the standard: “' + top.d.structureName + '” scored ' + sc + '/100 (marked ✅ below).' }));
          top.tile.classList.add('is-rec'); top.tile.insertBefore(el('span', { class: 'ed-rec ed-rec--checked', text: '✅ Best: ' + sc + '/100' }), top.tile.firstChild); if (top.tile.parentNode === out) out.insertBefore(top.tile, out.firstChild);
        }
        Promise.resolve(cmp).then(function (c) {
          if (drawn[0] && drawn[0].tile.parentNode !== out) return; // a newer set is showing
          // 🏆 The whole set was judged together: every design scored, and what to make if none is good enough.
          if (c && c.r && c.r.top != null) {
            var best = drawn.filter(function (x) { return x.setScore != null; }).sort(function (a, b) { return b.setScore - a.setScore; })[0] || c.picks[0];
            if (c.r.standard && best) return ok(c.r.top, best);
            return low(c.r.top, c.r.more && c.r.more.describe || (j.purpose && j.purpose.best), c.r.more || null, best || c.picks[0], null);
          }
          // No set check (AI comparison off, today's limit used, or fewer than 4 designs): the top design is checked alone.
          var top = drawn.filter(function (x) { return x.chk; }).sort(function (a, b) { return (b.d.recommended ? 1 : 0) - (a.d.recommended ? 1 : 0) || (b.d.score || 0) - (a.d.score || 0); })[0];
          if (!top) return;
          standard.className = 'ed-standard'; standard.hidden = false; standard.textContent = '🔍 Checking the best design against the professional standard…';
          return top.chk.run().then(function (r) { var sc = r.score || 0; if (sc >= 90) ok(sc, top); else low(sc, j.purpose && j.purpose.best, null, top, r); });
        }).catch(function () { standard.hidden = true; });
      }
      function makeFit(j, r, more) {
        var p = j.purpose || {}, acts = (r && r.actions) || [], poster = /flyer|post|menu|story|status/i.test(cat.value || ''), m = more || {};
        var fix = { fill: m.fill || poster && p.density === 'full' || acts.indexOf('fill') >= 0, airy: m.airy || poster && p.density === 'airy' || acts.indexOf('airy') >= 0, photo: m.photo || poster && !!p.photo || acts.indexOf('photo') >= 0, decor: m.decor || acts.indexOf('decor') >= 0, avoid: [] };
        if (fix.fill && fix.airy) fix.airy = false;
        var cs = m.colours || r && r.colours && r.colours.fit === false && r.colours.suggest;
        if (cs && !colours.value.trim()) colours.value = [cs.main, cs.accent, cs.pop].filter(Boolean).join(' ') + (cs.name ? ' (' + cs.name + ')' : '');
        if (r && r.corrected && r.corrected.words) words.value = r.corrected.words;
        run({ count: (j.settings && j.settings.moreCount) || 6, fix: fix }, 'set');
      }
      // 🎯 What the flyer is for, and what it should show that the words don't have yet (one tap adds it from the order).
      function purposeNote(j) {
        var p = j.purpose; if (!p) return null;
        var box = el('div', { class: 'ed-short' }, [el('p', { class: 'admin-hint', text: '🎯 Made as a ' + p.label.toLowerCase() + ' flyer: ' + (p.density === 'full' ? 'fully designed, little empty space' : p.density === 'airy' ? 'clean, with breathing space' : 'well filled but organised') + '. Not right? Change "What it\'s for".' })]);
        if ((p.missing || []).length) {
          box.appendChild(el('p', { class: 'admin-hint', text: '⚠️ A ' + p.label.toLowerCase() + ' flyer usually shows ' + p.missing.map(function (m) { return m.label; }).join(', ') + '. These aren\'t in the words yet.' }));
          var add = el('button', { class: 'admin-btn admin-btn--small admin-btn--primary', type: 'button', text: '✨ Add what\'s missing (from the order only)', onclick: function () {
            add.disabled = true; add.textContent = '✨ Writing…';
            api({ action: 'engine_words', id: od && od.id, business: business.value, what: what.value, words: words.value, purpose: purpose.value || p.key }).then(function (r) {
              box.appendChild(el('pre', { class: 'ed-words-new', text: r.words }));
              box.appendChild(el('p', { class: 'admin-hint', text: 'Anything not in the order is left out: ask the customer for it.' }));
              box.appendChild(el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: 'Use these words and remake the designs', onclick: function () { words.value = r.words; run(null, false); } }));
              add.remove();
            }).catch(function (e) { add.disabled = false; add.textContent = '✨ Add what\'s missing (from the order only)'; box.appendChild(el('p', { class: 'admin-error', text: e.message })); });
          } });
          box.appendChild(add);
        }
        return box;
      }
      // Too few words leave the designs half empty: say so, and offer fuller words built from what they gave.
      function fewWordsNote() {
        var lines = words.value.split('\n').filter(function (x) { return x.trim(); });
        if (words.value.trim().length >= 70 && lines.length >= 3) return null;
        var p = el('div', { class: 'ed-short' }, [el('p', { class: 'admin-hint', text: '⚠️ Only a few words: the designs will have empty space and small text. Add a headline, what they sell and a call to action.' })]);
        var w = el('button', { class: 'admin-btn admin-btn--small admin-btn--primary', type: 'button', text: '✨ Write fuller words', onclick: function () {
          w.disabled = true; w.textContent = '✨ Writing…';
          api({ action: 'engine_words', id: od && od.id, business: business.value, what: what.value, words: words.value }).then(function (r) {
            p.appendChild(el('pre', { class: 'ed-words-new', text: r.words }));
            p.appendChild(el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: 'Use these words and remake the designs', onclick: function () { words.value = r.words; run(null, false); } }));
            w.remove();
          }).catch(function (e) { w.disabled = false; w.textContent = '✨ Write fuller words'; p.appendChild(el('p', { class: 'admin-error', text: e.message })); });
        } });
        p.appendChild(w); return p;
      }
      // ✨ The words are proofread once per order before the first designs (spelling, punctuation, capitals, repeated
      // lines, phone spacing, their town and handles from the order). Every design starts clean; one tap undoes it.
      var proofBox = el('div', { class: 'ed-short ed-proof', role: 'status' }), proofTried = false;
      function proofKey() { var t = business.value + '|' + words.value, h = 0; for (var i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) | 0; return 'sir-proof-' + od.id + '-' + h; }
      function proofThen(go) {
        if (proofTried || !od || !od.id || !words.value.trim()) { proofTried = true; return go(); } // marked tried first, or empty words would loop forever
        proofTried = true;
        try { if (localStorage.getItem(proofKey())) return go(); } catch (e) {}
        note.textContent = '✨ Proofreading the words first…';
        var before = { business: business.value, words: words.value }, keyBefore = proofKey();
        api({ action: 'engine_proof', id: od.id, business: business.value, words: words.value }).then(function (p) {
          proofBox.textContent = '';
          if (p.words && p.words !== words.value || (p.business && p.business !== business.value)) {
            words.value = p.words; if (p.business) business.value = p.business;
            proofBox.appendChild(el('p', { class: 'admin-hint', text: '✨ Words proofread before designing' + ((p.changes || []).length ? ': ' + p.changes.join(' · ') : '.') }));
            proofBox.appendChild(el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '↶ Use their words as typed', onclick: function () { business.value = before.business; words.value = before.words; proofBox.textContent = ''; run(null, false); } }));
            if (!proofBox.parentNode) page.insertBefore(proofBox, note);
          }
          try { localStorage.setItem(proofKey(), '1'); localStorage.setItem(keyBefore, '1'); } catch (e) {}
        }).catch(function () {}).then(go);
      }
      function run(opts, append, then) {
        if (!opts && !append && !proofTried) return proofThen(function () { run(opts, append, then); });
        go.disabled = true; note.textContent = '🧩 Making the designs…';
        if (append !== true) [].forEach.call(page.querySelectorAll('.ed-aicmp'), function (n) { n.remove(); }); // one AI note per set, not a pile
        if (append === 'set' && !then && fixBanner.parentNode) fixBanner.remove(); // an old "Fixed" note doesn't sit over a new set
        if (append === 'set') newSet(); // a new set: the current one folds into 🕘 Earlier designs, and isn't repeated
        else if (!append) { newSet(); shown = []; } // Make the designs again: the old set folds into 🕘 Earlier designs
        var target = append === 'fix' ? el('div', { class: 'ed-tpls' }) : out; // ✨ fixing: made off-screen, only the best joins
        (opts && opts.local ? Promise.resolve(Object.assign({}, last || {}, { candidates: opts.local, built: opts.local.length, passedCount: opts.local.length, short: false, whole: false })) : api(Object.assign({ action: 'engine_pool', id: od.id, size: sizeKey, category: cat.value, brief: brief(), count: Number(count.value), exclude: shown, attempt: attempt++, ref_id: refId, brand: pre.brand || null, logo_url: pre.logoUrl || null, spread: pre.spread === true || undefined, prefer: pre.prefer || undefined }, opts || {}))).then(function (j) {
          last = j;
          note.textContent = (j.whole ? '⭐ Looked at ' + j.built + ' designs across every layout and look; here are the best ' + j.passedCount + '. ' : '') + 'Built ' + j.built + ', passed the checks ' + j.passedCount + (j.short ? ' (fewer than asked: the words may be too long for this size)' : '') + '. New designs (' + (j.businessType !== 'general' ? j.businessType + ', ' : '') + (j.brand ? 'their own colours' : 'colours from your looks') + '). Pick one to open it in the editor.' + (j.draftsUsed ? ' ⚠ Some looks are still Draft: approve looks in Settings → Design engine.' : '');
          j.candidates.forEach(function (d) { shown.push(d.structure); });
          j.candidates.sort(function (a, b) { return (b.recommended ? 1 : 0) - (a.recommended ? 1 : 0); }); // ⭐ recommended first
          var drawn = [];
          (function next(i) {
            if (i >= j.candidates.length) {
              var cmp = append === 'fix' || pre.lite ? null : aiCompare(j, drawn, brief());
              // 🏆 Scores back to whoever asked (the studio's logo tab picks the best of each kind for the customer).
              if (pre.onScored && append !== 'fix') Promise.resolve(cmp).catch(function () {}).then(function () { if (drawn[0] && drawn[0].tile.isConnected) pre.onScored(drawn.map(function (x) { return { d: x.d, tile: x.tile, real: x.setScore != null, score: x.setScore != null ? x.setScore : (x.d.score || 0) }; })); }); // a quick side job (status versions): no AI comparison if (!then && append !== true && append !== 'fix' && !pre.lite) judgeSet(j, drawn, cmp); if (pre.onDone) { var cb = pre.onDone; pre.onDone = null; cb(); }
              if (then) { drawn.sort(function (a, b) { return (b.d.recommended ? 1 : 0) - (a.d.recommended ? 1 : 0) || (b.d.score || 0) - (a.d.score || 0); }); then(drawn); }
              return;
            }
            var d = j.candidates[i];
            var ck = d.checks || {}, ckText = ck.passed === false ? ' · ❌ must fix' : ck.shouldFails ? ' · ⚠ ' + ck.shouldFails + ' to check' : ' · ✅ checks passed';
            var tile = el('div', { class: 'ed-tpl' + (d.recommended ? ' is-rec' : '') }, [d.recommended ? el('span', { class: 'ed-rec', text: '⭐ Recommended' }) : null, el('span', { class: 'ed-tpl-pic' }, [el('small', { text: 'Drawing…' })]), d.approach && pre.approachName ? el('span', { class: 'ed-kind', text: pre.approachName(d.approach) }) : null, el('b', { text: d.structureName }), el('small', { text: d.lookName + (d.lookStatus === 'draft' ? ' (draft look)' : '') + ckText })]);
            target.appendChild(tile);
            prepareDraft(d.data, j.width, j.height, true).then(function (ready) {
              // Business cards come as a front and a back.
              return d.back ? prepareDraft(d.back, j.width, j.height, true).then(function (bk) { ready.back = bk; return ready; }) : ready;
            }).then(function (ready) {
              var pic = tile.querySelector('.ed-tpl-pic'); pic.textContent = ''; pic.appendChild(el('img', { src: ready.thumb, alt: d.name + (ready.back ? ' (front)' : '') }));
              if (ready.back) { pic.classList.add('ed-tpl-pair'); pic.appendChild(el('img', { src: ready.back.thumb, alt: d.name + ' (back)' })); }
              // The similarity check: too close to one of your saved references → not shown, and a new one is made.
              api({ action: 'engine_similar', id: od.id, images: [ready.thumb] }).then(function (sj) {
                var r = (sj.results || [])[0] || {};
                if (r.tooClose) { tile.remove(); drawn = drawn.filter(function (x) { return x.tile !== tile; }); note.textContent += ' One was too close to “' + r.title + '”, so it was swapped for a new one.'; shown.push(d.structure); run({ count: 1 }, true); } // swapped in place: still 6
              }).catch(function () {});
              if (d.reference) tile.querySelector('small').textContent += ' · style of their reference';
              tile.appendChild(rateRow(d, j));
              var chk = od && od.id && window.SirReview ? aiCheck(ready, j, d) : null;
              if (chk) tile.appendChild(chk);
              drawn.push({ d: d, tile: tile, thumb: ready.thumb, chk: chk });
              tile.appendChild(el('div', { class: 'admin-actions' }, [
                el('button', { class: 'admin-btn admin-btn--small admin-btn--primary', type: 'button', text: 'Open in editor', onclick: function () {
                  api({ action: 'engine_pick', id: od.id, category: j.category, structure: d.structure, look: d.look, palette: d.palette, type: j.businessType }).catch(function () {});
                  var dr = { size: sizeKey, title: (business.value || 'Design') + ' · ' + d.structureName + (ready.back ? ' (front)' : ''), data: ready.data, source: 'engine' };
                  if (o.onPick) o.onPick(dr); else startDraft(dr);
                } }),
                el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '⭐ Save as template', onclick: function () { saveAsTemplate(ready.data, j.width, j.height, sizeKey, d.structureName + ' · ' + d.lookName, ready.thumb, ready.back ? ready.back.data : null); } }),
                ready.back ? el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: 'Open the back', onclick: function () {
                  var dr = { size: sizeKey, title: (business.value || 'Design') + ' · ' + d.structureName + ' (back)', data: ready.back.data, source: 'engine' };
                  if (o.onPick) o.onPick(dr); else startDraft(dr);
                } }) : null,
                el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '3 more in this style', onclick: function () { run({ count: (j.settings && j.settings.sameBrandCount) || 3, brand: { look: d.look, palette: d.palette === 'brand' ? 0 : Number(d.palette), fonts: d.fonts } }, 'set'); } })
              ].concat(pre.extra ? pre.extra({ id: d.id + '.' + (d.structure || ''), lookKey: d.look, palette: d.palette, fonts: d.fonts, recommended: !!d.recommended, name: d.structureName, look: d.lookName, data: ready.data, back: ready.back ? ready.back.data : null, thumb: ready.thumb, width: j.width, height: j.height, size: sizeKey }) || [] : [])));
              setTimeout(function () { next(i + 1); }, 20);
            }).catch(function (e) { tile.querySelector('.ed-tpl-pic').textContent = e.message; next(i + 1); });
          })(0);
          more.textContent = '';
          var pn = purposeNote(j); if (pn) more.appendChild(pn);
          var few = fewWordsNote(); if (few) more.appendChild(few);
          if (j.shorter && j.shorter !== words.value.trim()) more.appendChild(el('div', { class: 'ed-short' }, [el('p', { class: 'admin-hint', text: '✂ Shorter words that fit better (optional lines left out; prices, phone numbers, names and dates unchanged):' }), el('pre', { class: 'ed-short-pre', text: j.shorter }),
            el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: 'Use these words', onclick: function () { words.value = j.shorter; run(null, false); } })]));
          if (!j.whole) more.appendChild(el('button', { class: 'admin-btn', type: 'button', text: '⭐ Best ' + Number(count.value) + ' from the whole library', title: 'Tries every layout with your looks, scores them all and shows only the best', onclick: function () { run({ whole: true, exclude: [] }, 'set'); } }));
          if (j.layoutsLeft > 0 && !j.whole) more.appendChild(el('button', { class: 'admin-btn', type: 'button', text: '＋ Show ' + ((j.settings && j.settings.moreCount) || 6) + ' more (different styles)', onclick: function () { run({ count: (j.settings && j.settings.moreCount) || 6 }, 'set'); } }));
        }).catch(function (e) { note.textContent = '⚠ ' + e.message; if (pre.onDone) { var cb = pre.onDone; pre.onDone = null; cb(); } }).then(function () { go.disabled = false; });
      }
      go.onclick = function () { run(null, false); };
    }
    // 🤖 AI comparison: the set's best-scoring designs (up to 10) go to the AI once; its 3 picks become ⭐ Recommended
    // (first, with a reason). Off in Settings → Design engine, no AI or the daily limit used → the score's picks stay.
    function aiCompare(j, drawn, bf) {
      if (!(j.settings && j.settings.aiCompare) || drawn.length < 4) return null;
      var top = drawn.slice().sort(function (a, b) { return (b.d.score || 0) - (a.d.score || 0); }).slice(0, 10);
      var grid = top[0].tile.parentNode, note = el('p', { class: 'admin-meta ed-aicmp', text: '🤖 Comparing the top ' + top.length + ' with AI…' });
      if (grid && grid.parentNode) grid.parentNode.insertBefore(note, grid);
      return api({ action: 'engine_ai_compare', images: top.map(function (x) { return x.thumb; }), category: j.category || '', brief: { business: (bf || {}).business || '', what: (bf || {}).what || '', words: (bf || {}).words || '', purpose: (bf || {}).purpose || '' } }).then(function (r) {
        if (!r.ok) { note.textContent = r.reason === 'limit' ? '⭐ Recommended by score (today\'s AI comparison limit is used).' : r.reason === 'off' ? '' : '⭐ Recommended by score.'; if (!note.textContent) note.remove(); return null; }
        drawn.forEach(function (x) { var b = x.tile.querySelector('.ed-rec'); if (b) b.remove(); x.tile.classList.remove('is-rec'); });
        r.best.slice().reverse().forEach(function (b, k) {
          var x = top[b.n - 1]; if (!x) return;
          var rank = r.best.length - k;
          x.tile.classList.add('is-rec');
          x.tile.insertBefore(el('span', { class: 'ed-rec ed-rec--small', text: '🤖 AI pick ' + rank, title: b.why || null }), x.tile.firstChild); // short: the 🔍 AI check on each design says the rest
          if (x.tile.parentNode) x.tile.parentNode.insertBefore(x.tile, x.tile.parentNode.firstChild);
        });
        var ck = grid && grid.querySelector('.ed-rec--checked'); if (ck && ck.parentNode && grid) grid.insertBefore(ck.parentNode, grid.firstChild); // ✅ checked design stays first
        note.textContent = '🤖 The AI compared the top ' + top.length + ' and picked ' + r.best.length + ' (shown first)' + (r.usage ? ' · AI comparisons today: ' + r.usage.used + ' of ' + r.usage.limit : '') + '.';
        // The set check's score for every design, on each one.
        (r.scores || []).forEach(function (x) { var t = top[x.n - 1]; if (t) { t.setScore = x.score; var nm = t.tile.querySelector('b'), sc = el('small', { class: 'ed-setscore', text: '🏆 Set check: ' + x.score + '/100' + (x.note ? ' · ' + x.note : '') }); if (nm && nm.nextSibling) t.tile.insertBefore(sc, nm.nextSibling); else t.tile.appendChild(sc); } });
        return { picks: r.best.map(function (b) { return top[b.n - 1]; }).filter(Boolean), r: r };
      }).catch(function () { note.remove(); return null; });
    }
    // 👍 Good / 👎 Poor (with a reason): teaches the engine which looks work (ranking, ⭐ Recommended, monthly report).
    var REASONS = [['crowded', 'Too crowded'], ['colours', 'Colours don\'t work'], ['fonts', 'Fonts don\'t work'], ['layout', 'Layout doesn\'t work'], ['style', 'Not their style'], ['words', 'Words wrong or cut off'], ['other', 'Other']];
    function rateRow(d, j) {
      var row = el('div', { class: 'ed-rate' }), od = o.order || {};
      function send(rating, reason) {
        return api({ action: 'engine_rate', id: od.id, type: j.businessType, category: j.category, structure: d.structure, look: d.look, rating: rating, reason: reason || '' })
          .then(function () { row.textContent = ''; row.appendChild(el('small', { class: 'admin-meta', text: rating === 'good' ? '👍 Marked Good. Thanks!' : '👎 Marked Poor. Thanks!' })); })
          .catch(function (e) { row.appendChild(el('small', { class: 'admin-error', text: e.message })); });
      }
      row.appendChild(el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '👍 Good', 'aria-label': 'Good design', onclick: function () { send('good'); } }));
      row.appendChild(el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '👎 Poor', 'aria-label': 'Poor design', onclick: function () {
        row.textContent = '';
        var sel = el('select', { 'aria-label': 'Why poor' }, [el('option', { value: '', text: 'Why is it poor?' })].concat(REASONS.map(function (r) { return el('option', { value: r[0], text: r[1] }); })));
        sel.onchange = function () { if (sel.value) send('poor', sel.value); };
        row.appendChild(sel);
      } }));
      return row;
    }
    // ----- ✨ AI draft: what the customer wants (and their sample) → editable layouts -----
    function aiForm(sizeKey) {
      var z = SIZES[sizeKey], od = o.order || {};
      box.textContent = '';
      box.appendChild(el('div', { class: 'st-top' }, [el('button', { class: 'admin-btn', type: 'button', text: '← Back', onclick: function () { starts(sizeKey); } }), el('b', { text: '✨ AI draft · ' + z.label }), el('button', { class: 'admin-btn', type: 'button', text: '✕ Close', onclick: close })]));
      var body = el('div', { class: 'ed-home ed-ai' });
      box.appendChild(body);
      var brief = el('textarea', { rows: '8', maxlength: '4000', placeholder: 'e.g. Christmas promo for Kassy Treats: 20% off all cakes till 31 Dec. Call 0800 000 0000. Gold and black, luxury feel, big cake photo.' });
      brief.value = o.order ? [od.business ? 'Business: ' + od.business : '', od.interest ? 'Design: ' + od.interest : '', od.words || '', od.colours ? 'Colours: ' + od.colours : ''].filter(Boolean).join('\n') : '';
      var sample = null, sampleBox = el('div', { class: 'asst-files' });
      var pick = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', hidden: true, onchange: function () {
        var f = pick.files[0]; pick.value = ''; if (!f) return;
        prepImage(f, 1400).then(function (p) { sample = 'data:' + p.type + ';base64,' + p.data; sampleBox.textContent = ''; sampleBox.appendChild(el('span', { class: 'asst-chip' }, [el('img', { src: sample, alt: '' }), f.name, el('button', { type: 'button', text: '✕', 'aria-label': 'Remove sample', onclick: function () { sample = null; sampleBox.textContent = ''; } })])); });
      } });
      var count = el('select', null, [el('option', { value: '1', text: '1 option' }), el('option', { value: '2', text: '2 options', selected: true }), el('option', { value: '3', text: '3 options' })]);
      var go = el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: '✨ Make the draft' });
      var out = el('div', { class: 'ed-tpls' }), note = el('p', { class: 'admin-hint', role: 'status', 'aria-live': 'polite' });
      body.appendChild(el('p', { class: 'admin-hint', text: 'Type or paste what the customer wants: their words, prices, phone number, colours and style. Add their sample if they sent one. The AI plans the layout; every word stays real text you can change, and ' + ((od.photos || []).length ? 'the order\'s photos go into the photo spots.' : 'photo spots are left for you to fill (tap one, then "Put a picture here").') }));
      body.appendChild(el('label', { class: 'st-field' }, ['What the customer wants', brief]));
      body.appendChild(el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn', type: 'button', text: '🖼 Add their sample (optional)', onclick: function () { pick.click(); } }), pick, count, go]));
      body.appendChild(sampleBox); body.appendChild(note); body.appendChild(out);
      go.onclick = function () {
        go.disabled = true; out.textContent = ''; note.textContent = '✨ Planning the layout… (up to a minute)';
        api({ action: 'editor_ai', id: od.id, size: sizeKey, brief: brief.value, sample: sample, count: Number(count.value) }).then(function (j) {
          note.textContent = 'Pick one to open it in the editor.' + (j.missing && j.missing.length ? ' ⚠ Not on the draft yet: ' + j.missing.join(', ') + ' (add it in the editor).' : '') + ' AI drafts today: ' + j.used + ' of ' + j.limit + '.';
          j.designs.forEach(function (d) {
            var tile = el('div', { class: 'ed-tpl' }, [el('span', { class: 'ed-tpl-pic' }, [el('small', { text: 'Drawing…' })]), el('b', { text: d.name })]);
            out.appendChild(tile);
            prepareDraft(d.data, z.w, z.h).then(function (ready) {
              var pic = tile.querySelector('.ed-tpl-pic'); pic.textContent = ''; pic.appendChild(el('img', { src: ready.thumb, alt: d.name }));
              tile.appendChild(el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: 'Open in editor', onclick: function () { startDraft({ size: sizeKey, title: (od.business || 'AI draft') + ' · ' + d.name, data: ready.data }); } }));
            }).catch(function (e) { tile.querySelector('.ed-tpl-pic').textContent = e.message; });
          });
        }).catch(function (e) { note.textContent = '⚠ ' + e.message; }).then(function () { go.disabled = false; });
      };
    }
    // Draws a draft off-screen: photos go into their spots (cropped to fill), words that don't fit are made smaller.
    // Returns the finished design (the editor's format) and a small picture of it.
    // engine: designs from the design engine are already sized and checked on the server (print sizes, overlaps), so
    // only words that would run off the page are made smaller here.
    function prepareDraft(data, W, H, engine) {
      var k = Math.min(1, 300 / W), el2 = document.createElement('canvas');
      var sc = new fabric.StaticCanvas(el2, { width: Math.round(W * k), height: Math.round(H * k), renderOnAddRemove: false, enableRetinaScaling: false });
      var d = JSON.parse(JSON.stringify(data));
      (d.objects || []).forEach(function (x) { if (x.slot && x.slot.url) x.slot.url = local(x.slot.url); });
      var widths = (d.objects || []).map(function (x) { return x.width; });
      return sc.loadFromJSON(d).then(function () {
        sc.setZoom(k);
        fitTexts(sc, widths, W, H, engine);
        return fillSlots(sc);
      }).then(function () {
        sc.renderAll();
        var res = { data: sc.toObject(PROPS), thumb: sc.toDataURL({ format: 'jpeg', quality: 0.8 }) };
        sc.dispose(); return res;
      });
    }
    // A sharper picture of a design for the AI check (the gallery thumbnails are too small to read).
    function bigPic(data, W, H) {
      var k = Math.min(1, 1200 / Math.max(W, H)), c2 = document.createElement('canvas');
      var sc = new fabric.StaticCanvas(c2, { width: Math.round(W * k), height: Math.round(H * k), renderOnAddRemove: false, enableRetinaScaling: false });
      return sc.loadFromJSON(JSON.parse(JSON.stringify(data))).then(function () { sc.setZoom(k); sc.renderAll(); var u = sc.toDataURL({ format: 'jpeg', quality: 0.85 }); sc.dispose(); return u; });
    }
    // Circles and badges must sit fully on the page and not be cut by a box drawn over them: they shrink about their
    // middle (down to half) until they fit. Their words are fitted afterwards.
    function circlesFit(c, W, H) {
      var all = c.getObjects(), pad = W * 0.01;
      all.forEach(function (o, i) {
        if (!(o instanceof fabric.Circle || o instanceof fabric.Polygon) || o.name === 'Background') return;
        var later = all.slice(i + 1).filter(function (x) { return (x instanceof fabric.Rect || x instanceof fabric.Circle || x instanceof fabric.Polygon) && !x.slot && x.name !== 'Line'; });
        function cut() {
          var sh = shapeOf(o, true);
          if (sh.x - sh.r < -1 || sh.y - sh.r < -1 || sh.x + sh.r > W + 1 || sh.y + sh.r > H + 1) return true;
          return later.some(function (x) { var b = shapeOf(x, true); if (b.c) { var d = Math.hypot(b.x - sh.x, b.y - sh.y); return d < b.r + sh.r - pad && d > Math.abs(b.r - sh.r); }
            var r = { left: sh.x - sh.r, top: sh.y - sh.r, width: sh.r * 2, height: sh.r * 2 };
            var inBox = r.left >= b.left && r.top >= b.top && r.left + r.width <= b.left + b.width && r.top + r.height <= b.top + b.height;
            var covers = b.left <= r.left && b.top <= r.top && b.left + b.width >= r.left + r.width && b.top + b.height >= r.top + r.height;
            return !inBox && !covers && hits({ left: b.left, top: b.top, width: b.width, height: b.height }, { c: true, x: sh.x, y: sh.y, r: sh.r }, -pad); });
        }
        var k0 = o.scaleX || 1, ctr = o.getCenterPoint(), n = 0;
        while (n++ < 20 && cut() && o.scaleX > k0 * 0.5) { o.set({ scaleX: o.scaleX * 0.95, scaleY: o.scaleY * 0.95 }); o.setPositionByOrigin(ctr, 'center', 'center'); o.setCoords(); }
      });
    }
    function fitTexts(c, widths, W, H, engine) {
      if (!engine) circlesFit(c, W, H);
      c.getObjects().forEach(function (x, i) {
        if (!(x instanceof fabric.Textbox)) return;
        var want = widths[i] || x.width, n = 0;
        while (n++ < 40 && x.fontSize > 8 && (x.dynamicMinWidth > want + 1 || x.top + x.height * (x.scaleY || 1) > H * 0.985)) { x.set({ fontSize: x.fontSize * 0.94, width: want }); x.initDimensions(); }
        x.set('width', want); x.initDimensions(); x.setCoords();
      });
      if (!engine) unOverlap(c, H);
    }
    // Words must never sit on top of other words. Measured for real (a long line wraps and grows taller than the AI
    // planned): a text that runs into the one below is made smaller (down to 55%), and if that isn't enough the texts
    // below it move down. Shapes and boxes stay where they are.
    function unOverlap(c, H) {
      var texts = c.getObjects().filter(function (x) { return x instanceof fabric.Textbox; });
      var gap = H * 0.008;
      function box(x) { x.setCoords(); return x.getBoundingRect(); }
      function across(a, b) { return a.left < b.left + b.width && b.left < a.left + a.width; }
      var Wc = c.width / (c.getZoom() || 1);
      // Every word stays readable: never below 2.2% of the page width, a phone number never below 4%.
      texts.forEach(function (x) { var m = minSize(x, Wc); if (x.fontSize < m) { x.set('fontSize', m); x.initDimensions(); } x._fs0 = x.fontSize; x._min = m; });
      textsApart(c, texts, H, 3);
      clearOfShapes(c, texts);
      textsApart(c, texts, H, 1);
      texts.forEach(function (x) { delete x._fs0; delete x._min; });
    }
    var PHONE = /(\+?234|\b0)[789][01]\d[\s-]?\d{3}[\s-]?\d{4}/;
    function minSize(t, W) { return W * (PHONE.test(t.text || '') ? 0.04 : 0.022); }
    function textsApart(c, texts, H, passes) {
      var gap = H * 0.008;
      function box(x) { x.setCoords(); return x.getBoundingRect(); }
      function across(a, b) { return a.left < b.left + b.width && b.left < a.left + a.width; }
      for (var pass = 0; pass < passes; pass++) {
        texts.sort(function (a, b) { return box(a).top - box(b).top; });
        for (var i = 0; i < texts.length; i++) {
          var a = texts[i];
          for (var j = i + 1; j < texts.length; j++) {
            var b = texts[j], ra = box(a), rb = box(b);
            if (!across(ra, rb) || rb.top >= ra.top + ra.height + gap) continue;
            if (rb.top <= ra.top + 1) continue; // side by side at the same height
            var n = 0;
            while (n++ < 30 && a.fontSize > Math.max(a._fs0 * 0.55, a._min || 0) && box(a).top + box(a).height + gap > rb.top) { a.set('fontSize', a.fontSize * 0.95); a.initDimensions(); }
            ra = box(a);
            var push = ra.top + ra.height + gap - rb.top;
            if (push > 0) { b.set('top', b.top + push); b.setCoords(); }
          }
        }
      }
    }
    // Where the words really are (a centred line is narrower than its box).
    function ink(t) {
      var b = t.getBoundingRect(), w = 0, n = (t._textLines || []).length || 1;
      for (var i = 0; i < n; i++) w = Math.max(w, t.getLineWidth ? t.getLineWidth(i) : t.width);
      w *= (t.scaleX || 1);
      var off = t.textAlign === 'center' ? (b.width - w) / 2 : t.textAlign === 'right' ? b.width - w : 0;
      return { left: b.left + Math.max(0, off), top: b.top, width: Math.min(w, b.width), height: b.height };
    }
    // A shape as a circle (circles and star badges) or a box.
    function shapeOf(o, outer) {
      var b = o.getBoundingRect();
      if (o instanceof fabric.Circle) return { c: true, x: b.left + b.width / 2, y: b.top + b.height / 2, r: b.width / 2 };
      if (o instanceof fabric.Polygon) { var ctr = o.getCenterPoint(), R = Math.max.apply(null, o.points.map(function (p) { return Math.hypot(p.x - o.pathOffset.x, p.y - o.pathOffset.y); })) * (o.scaleX || 1); return { c: true, x: ctr.x, y: ctr.y, r: R * (outer ? 1 : 0.84) }; }
      return { c: false, left: b.left, top: b.top, width: b.width, height: b.height };
    }
    function hits(r, sh, pad) {
      if (sh.c) { var dx = Math.max(r.left - sh.x, 0, sh.x - (r.left + r.width)), dy = Math.max(r.top - sh.y, 0, sh.y - (r.top + r.height)); return dx * dx + dy * dy < (sh.r + pad) * (sh.r + pad); }
      return r.left < sh.left + sh.width + pad && sh.left - pad < r.left + r.width && r.top < sh.top + sh.height + pad && sh.top - pad < r.top + r.height;
    }
    function inside(r, sh, pad) {
      if (sh.c) { var far = Math.max(Math.abs(r.top - sh.y), Math.abs(r.top + r.height - sh.y)), half = Math.sqrt(Math.max(0, (sh.r - pad) * (sh.r - pad) - far * far)); return r.left >= sh.x - half && r.left + r.width <= sh.x + half; }
      return r.left >= sh.left + pad && r.left + r.width <= sh.left + sh.width - pad && r.top >= sh.top + pad * 0.5 && r.top + r.height <= sh.top + sh.height - pad * 0.5;
    }
    // Words must fit inside the shape they sit on, and no shape drawn on top may cover them: smaller words first
    // (down to 55%), then, if a shape on top still covers the words, they move up or down out of its way.
    function clearOfShapes(c, texts) {
      var all = c.getObjects(), W = c.width / (c.getZoom() || 1), pad = W * 0.012;
      var shapes = all.filter(function (o) { return !(o instanceof fabric.FabricText) && !(o instanceof fabric.FabricImage) && o.name !== 'Line' && o.name !== 'Background'; });
      texts.forEach(function (t) {
        var ti = all.indexOf(t), r = ink(t), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        var under = shapes.filter(function (o) { return all.indexOf(o) < ti; }).map(function (o) { var sh = shapeOf(o); sh.o = o; return sh; }).filter(function (sh) { return sh.c ? Math.hypot(cx - sh.x, cy - sh.y) < sh.r : cx > sh.left && cx < sh.left + sh.width && cy > sh.top && cy < sh.top + sh.height; });
        var home = under.length ? under.sort(function (a, b) { return (a.c ? a.r * a.r * 3.14 : a.width * a.height) - (b.c ? b.r * b.r * 3.14 : b.width * b.height); })[0] : null;
        // Shapes that must stay clear of the words: any drawn on top, and any behind that only reaches into part of them
        // (a badge's points poking into a line). The shape the words sit on, and panels around them, are fine.
        var contains = function (sh) { return sh.c ? Math.hypot(cx - sh.x, cy - sh.y) < sh.r : cx > sh.left && cx < sh.left + sh.width && cy > sh.top && cy < sh.top + sh.height; };
        var above = shapes.filter(function (o) { return all.indexOf(o) > ti; }).map(function (o) { return shapeOf(o, true); })
          .concat(shapes.filter(function (o) { return all.indexOf(o) < ti && !contains(shapeOf(o)); }).map(function (o) { return shapeOf(o, true); }));
        // A shape on top covering one side of the words: the words move into the free space beside it.
        above.forEach(function (sh) {
          var q = ink(t); if (!hits(q, sh, pad * 0.5)) return;
          var sl = sh.c ? sh.x - sh.r : sh.left, sr = sh.c ? sh.x + sh.r : sh.left + sh.width, L = t.left, R = t.left + t.width * (t.scaleX || 1), mid = (L + R) / 2;
          var nl = L, nr = R;
          if ((sl + sr) / 2 > mid) nr = Math.min(R, sl - pad); else nl = Math.max(L, sr + pad);
          if (nr - nl >= (R - L) * 0.4 && (nl !== L || nr !== R)) { t.set({ left: nl, width: (nr - nl) / (t.scaleX || 1) }); t.initDimensions(); t.setCoords(); }
        });
        // First try moving the words just clear of a shape (up or down, whichever is shorter), if that space is free.
        function clash() {
          var q = ink(t), Hp = c.height / (c.getZoom() || 1);
          if (q.top < 0 || q.top + q.height > Hp) return true;
          return texts.some(function (o) { if (o === t) return false; var r = ink(o); return r.left < q.left + q.width && q.left < r.left + r.width && r.top < q.top + q.height && q.top < r.top + r.height; })
            || above.some(function (sh) { return hits(q, sh, pad * 0.5); }) || (home && !inside(q, home, pad));
        }
        above.forEach(function (sh) {
          var q = ink(t); if (!hits(q, sh, pad * 0.5)) return;
          var top = sh.c ? sh.y - sh.r : sh.top, bot = sh.c ? sh.y + sh.r : sh.top + sh.height;
          var tries = [-(q.top + q.height + pad - top), bot + pad - q.top].sort(function (a, b) { return Math.abs(a) - Math.abs(b); });
          for (var k = 0; k < tries.length; k++) { var was = t.top; t.set('top', was + tries[k]); t.setCoords(); if (!clash()) return; t.set('top', was); t.setCoords(); }
        });
        function bad() { var q = ink(t); return (home && !inside(q, home, pad)) || above.some(function (sh) { return hits(q, sh, pad * 0.5); }); }
        var n = 0, f0 = t._fs0 || t.fontSize;
        // Words in a circle or badge that don't fit: first put them in its middle, where it is widest.
        var alone = home && texts.every(function (o) { if (o === t) return true; var q = ink(o), x = q.left + q.width / 2, y = q.top + q.height / 2; return home.c ? Math.hypot(x - home.x, y - home.y) >= home.r : !(x > home.left && x < home.left + home.width && y > home.top && y < home.top + home.height); });
        if (home && home.c && alone && bad()) { var q0 = ink(t); t.set('top', t.top + (home.y - (q0.top + q0.height / 2))); t.setCoords(); }
        // Words wrapping inside a box: first let them use the box's full width.
        if (home && !home.c && bad()) { var iw = home.width - pad * 2.4; if (t.width * (t.scaleX || 1) < iw) { t.set({ left: home.left + pad * 1.2, width: iw / (t.scaleX || 1) }); t.initDimensions(); t.setCoords(); } }
        var floor = home && home.c ? 0.4 : 0.55;
        while (n++ < 50 && t.fontSize > Math.max(f0 * floor, t._min || 0) && bad()) {
          var mid = t.getCenterPoint();
          t.set('fontSize', t.fontSize * 0.95); t.initDimensions(); t.setCoords();
          if (home) { var m2 = t.getCenterPoint(); t.set('top', t.top + (mid.y - m2.y)); t.setCoords(); } // shrink about its middle when inside a shape
        }
        // Still too big for its badge or circle at the smallest readable size: the badge grows (up to 1.8 times) instead.
        // A phone number that won't fit a badge or circle at a readable size: the badge becomes a rounded box (a pill)
        // in the same colour, wide enough for the number.
        if (home && home.c && home.o && PHONE.test(t.text || '') && bad()) {
          var ho = home.o, q1 = ink(t), cpt = { x: home.x, y: home.y };
          var pw = q1.width + pad * 4, ph = q1.height + pad * 2.4;
          var pill = new fabric.Rect({ left: cpt.x - pw / 2, top: cpt.y - ph / 2, width: pw, height: ph, rx: ph / 2, ry: ph / 2, fill: ho.fill, stroke: ho.stroke, strokeWidth: ho.strokeWidth || 0, name: 'Box' });
          var hi = all.indexOf(ho); c.remove(ho); c.insertAt(hi, pill); all = c.getObjects(); ti = all.indexOf(t);
          t.set('top', t.top + (cpt.y - (q1.top + q1.height / 2))); t.setCoords();
          home = shapeOf(pill); home.o = pill;
        }
        // Still too big for its box at the smallest readable size: the box grows around the words (keeping its middle).
        if (home && !home.c && home.o instanceof fabric.Rect && bad()) {
          var bo = home.o, bc = bo.getCenterPoint(), Wp = c.width / (c.getZoom() || 1), Hp = c.height / (c.getZoom() || 1);
          // One line if the page allows it: the text box widens to the words' natural width.
          var keepW = t.width; t.set('width', Wp * 4); t.initDimensions(); var natural = 0; for (var li = 0; li < t._textLines.length; li++) natural = Math.max(natural, t.getLineWidth(li));
          t.set({ width: Math.min(Wp - pad * 6, Math.max(keepW, natural + 2)) }); t.initDimensions(); t.set('left', bc.x - t.width * (t.scaleX || 1) / 2); t.setCoords();
          var qb = ink(t);
          var nw = Math.min(Wp - pad * 2, Math.max(bo.width * (bo.scaleX || 1), qb.width + pad * 4)), nhh = Math.max(bo.height * (bo.scaleY || 1), qb.height + pad * 2.4);
          bo.set({ width: nw / (bo.scaleX || 1), height: nhh / (bo.scaleY || 1) });
          bc = { x: Math.min(Wp - nw / 2 - pad, Math.max(nw / 2 + pad, bc.x)), y: Math.min(Hp - nhh / 2 - pad, Math.max(nhh / 2 + pad, bc.y)) }; // stay on the page
          bo.setPositionByOrigin(new fabric.Point(bc.x, bc.y), 'center', 'center'); bo.setCoords();
          var q3 = ink(t); t.set('left', t.left + (bc.x - (q3.left + q3.width / 2))); t.setCoords();
          var hb = shapeOf(bo); hb.o = bo; home = hb;
          var q2 = ink(t); t.set({ top: t.top + (bc.y - (q2.top + q2.height / 2)) }); t.setCoords();
        }
        if (home && home.c && home.o && bad()) {
          var o = home.o, k0 = o.scaleX || 1, ctr = o.getCenterPoint(), g = 0;
          while (g++ < 16 && bad()) {
            o.set({ scaleX: o.scaleX * 1.05, scaleY: o.scaleY * 1.05 }); o.setPositionByOrigin(ctr, 'center', 'center'); o.setCoords();
            var nh = shapeOf(o); nh.o = o; home = nh;
            if (o.scaleX > k0 * 1.8) break;
          }
        }
        above.forEach(function (sh) {
          var q = ink(t); if (!hits(q, sh, pad * 0.5)) return;
          var top = sh.c ? sh.y - sh.r : sh.top, bot = sh.c ? sh.y + sh.r : sh.top + sh.height;
          var up = q.top + q.height + pad - top, down = bot + pad - q.top;
          t.set('top', t.top + (up <= down ? -up : down)); t.setCoords();
        });
      });
    }
    // Puts a picture in a photo or logo spot (an AI draft's grey box): cropped to fill it, or whole for a logo.
    // 🎯 Photos are cropped around the faces (or the main subject), not just the middle.
    function fillSpot(c, r, url) {
      return fabric.FabricImage.fromURL(local(url), { crossOrigin: 'anonymous' }).then(function (img) {
        if (!img.width) return;
        var contain = r.slot && r.slot.shape === 'contain';
        return (contain ? Promise.resolve(null) : focusOf(img.getElement())).then(function (f) { return place(img, f); });
      });
      function place(img, f) {
        var bw = r.width * (r.scaleX || 1), bh = r.height * (r.scaleY || 1), contain = r.slot && r.slot.shape === 'contain';
        var k = contain ? Math.min(bw / img.width, bh / img.height) : Math.max(bw / img.width, bh / img.height);
        if (!contain) {
          var cw = bw / k, ch = bh / k, fx = f ? f.x : 0.5, fy = f ? f.y : 0.5;
          // A face sits a little above the middle of its frame (room for the shoulders, none wasted above the head).
          var cx = Math.max(0, Math.min(img.width - cw, fx * img.width - cw / 2)), cy = Math.max(0, Math.min(img.height - ch, fy * img.height - ch * (f && f.face ? 0.4 : 0.5)));
          img.set({ cropX: cx, cropY: cy, width: cw, height: ch, focus: f ? { x: +fx.toFixed(3), y: +fy.toFixed(3), face: !!f.face } : null });
        }
        var ctr = r.getCenterPoint();
        img.set({ originX: 'center', originY: 'center', left: ctr.x, top: ctr.y, scaleX: k, scaleY: k, angle: r.angle || 0, opacity: r.opacity == null ? 1 : r.opacity, name: r.slot && r.slot.as ? r.slot.as : contain ? 'Logo' : 'Photo' });
        var shape = r.slot && r.slot.shape, m = Math.min(img.width, img.height);
        if (shape === 'circle') img.set('clipPath', new fabric.Circle({ radius: m / 2, originX: 'center', originY: 'center' }));
        if (shape === 'rounded') img.set('clipPath', new fabric.Rect({ width: img.width, height: img.height, rx: m * 0.08, ry: m * 0.08, originX: 'center', originY: 'center' }));
        if (r.slot && r.slot.label) img.set('subject', r.slot.label);
        var i = c.getObjects().indexOf(r); c.remove(r); c.insertAt(i, img); img.setCoords();
        return img;
      }
    }
    function fillSlots(c) {
      return Promise.all(c.getObjects().filter(function (x) { return x.slot && x.slot.url; }).map(function (r) { return fillSpot(c, r, r.slot.url).catch(function () {}); }));
    }
    function startBlank(sizeKey) { build(sizeKey); canvas.backgroundColor = '#FFFFFF'; canvas.requestRenderAll(); snapshot(true); S.dirty = false; }
    function startTemplate(sizeKey, info, look) {
      var z = SIZES[sizeKey];
      busy('Making the editable copy…');
      window.SirStudio.preview(Object.assign({}, info, { size: z.tpl, looks: [look], noMark: true, split: true }), Math.round(z.w / 2)).then(function (cvs) {
        var cv = cvs[0], k = z.w / cv.width;
        var bg = document.createElement('canvas'); bg.width = z.w; bg.height = z.h; bg.getContext('2d').drawImage(cv, 0, 0, z.w, z.h);
        return api({ action: 'editor_upload', name: 'template-' + look, type: 'image/jpeg', data: bg.toDataURL('image/jpeg', 0.92).split(',')[1] }).then(function (up) {
          build(sizeKey); S.title = (info.business || 'Design') + ' · ' + look; S.source = 'template'; titleInput.value = S.title;
          return fabric.FabricImage.fromURL(local(up.url), { crossOrigin: 'anonymous' }).then(function (img) {
            img.set({ left: 0, top: 0, originX: 'left', originY: 'top', scaleX: z.w / img.width, scaleY: z.h / img.height, name: 'Background' });
            quiet = true; canvas.add(img); lockObj(img, true);
            textsToObjects(cv.texts || [], k).forEach(function (t) { canvas.add(t); });
            quiet = false; canvas.requestRenderAll(); snapshot(true); S.dirty = true; props();
            status('Tap any word to change it. The background is locked: tap it and press 🔓 to move it.');
          });
        });
      }).catch(function (e) { status(e.message, true); });
    }
    // A finished draft from the Design studio or the QR poster maker: the picture (without its words) becomes a locked
    // background and every word becomes editable text, so the editor (and its chat) can change it.
    // fl: { size, title, background: JPEG data URL, texts: captured words, k: editor width / the drawn canvas width }
    function startFlat(fl) {
      var z = SIZES[fl.size in SIZES ? fl.size : 'post'];
      busy('Making the editable copy…');
      api({ action: 'editor_upload', name: 'draft', type: 'image/jpeg', data: String(fl.background).split(',')[1] }).then(function (up) {
        build(fl.size in SIZES ? fl.size : 'post'); S.title = fl.title || 'Design'; S.source = 'template'; titleInput.value = S.title;
        return fabric.FabricImage.fromURL(local(up.url), { crossOrigin: 'anonymous' }).then(function (img) {
          img.set({ left: 0, top: 0, originX: 'left', originY: 'top', scaleX: z.w / img.width, scaleY: z.h / img.height, name: 'Background' });
          quiet = true; canvas.add(img); lockObj(img, true);
          var k = fl.k || 1;
          (fl.shapes || []).forEach(function (sh) { // shapes kept apart from the picture (e.g. the circle behind a logo's initials)
            if (sh.type === 'circle') canvas.add(new fabric.Circle({ left: (sh.x - sh.r) * k, top: (sh.y - sh.r) * k, radius: sh.r * k, fill: sh.fill, name: sh.name || 'Circle' }));
          });
          textsToObjects(fl.texts || [], k).forEach(function (t) { canvas.add(t); });
          quiet = false; canvas.requestRenderAll(); snapshot(true); S.dirty = true; props();
          status('Tap any word to change it, or 💬 Change with chat. The picture behind is locked: tap it and press 🔓 to move it.');
        });
      }).catch(function (e) { status(e.message, true); });
    }
    function startLogo(sizeKey, item) {
      build(sizeKey); canvas.backgroundColor = '#FFFFFF'; S.title = item.name; S.source = 'template'; titleInput.value = S.title;
      // Fonts are already loaded here: the logo's own embedded font block would trip the SVG reader.
      fabric.loadSVGFromString(logoSvg(item).replace(/<style[\s\S]*?<\/style>/gi, '')).then(function (res) {
        var objs = (res.objects || []).filter(Boolean);
        if (!objs.length) throw new Error('That logo could not be opened in the editor.');
        var g = fabric.util.groupSVGElements(objs, res.options), k = Math.min(S.W * 0.9 / g.width, S.H * 0.9 / g.height);
        g.scale(k); g.set({ left: S.W / 2, top: S.H / 2, originX: 'center', originY: 'center' });
        quiet = true; canvas.add(g); ungroup(g); quiet = false;
        canvas.requestRenderAll(); snapshot(true); S.dirty = true; props();
      }).catch(function (e) { status(e.message, true); });
    }
    function loadSaved(id) {
      busy('Opening…');
      api({ action: 'editor_get', design_id: id }).then(function (j) {
        var d = j.design; build(d.size in SIZES ? d.size : null, d.width, d.height);
        S.id = d.id; S.title = d.title; S.versions = d.versions || []; S.requestId = d.request_id || S.requestId; S.source = d.source; titleInput.value = d.title; if (linkSel) linkSel.value = S.requestId ? String(S.requestId) : '';
        return load(d.data).then(function () { snapshot(true); S.dirty = false; mark(); });
      }).catch(function (e) { status(e.message, true); });
    }
    // An AI draft (Phase 2): { size, title, data } in the editor's own format.
    // ⭐ Save as template: the design (and a card's back) goes to Your templates. The customer's photos, logo, phone
    // numbers, emails and QR code are taken out on the server, so a template never carries their details.
    function saveAsTemplate(data, W, H, size, title, thumb, back) {
      var name = window.prompt('Name for this template (it shows under "⭐ Your templates" for this size):', title || 'My template');
      if (name === null) return;
      // The preview is drawn from the cleaned template (no photos, logo, phone numbers or emails of the customer).
      var one = function (d, nm) { return api({ action: 'editor_tpl_save', template: { title: nm, size: size, width: W, height: H, data: d } }).then(function (j) {
        return renderImage(j.template.data, W, H, 300).then(function (b64) { return api({ action: 'editor_tpl_thumb', template_id: j.template.id, thumb: 'data:image/jpeg;base64,' + b64 }); }).catch(function () {});
      }); };
      void thumb;
      var p = one(data, name || 'My template');
      if (back) p = p.then(function () { return one(back, (name || 'My template') + ' (back)'); });
      p.then(function () { status('⭐ Saved to Your templates' + (back ? ' (front and back)' : '') + '. The customer\'s photos, logo, phone numbers and emails were taken out.'); try { window.alert('Saved to ⭐ Your templates.'); } catch (e) {} })
        .catch(function (e) { status(e.message, true); try { window.alert(e.message); } catch (er) {} });
    }
    function openTemplate(t) {
      api({ action: 'editor_tpl_get', template_id: t.id }).then(function (j) { startDraft({ size: j.template.size, title: j.template.title, data: j.template.data, source: 'template' }); }).catch(function (e) { alert(e.message); });
    }
    function startDraft(dr) {
      build(dr.size in SIZES ? dr.size : 'post'); S.title = dr.title || 'AI draft'; S.source = dr.source || 'ai'; titleInput.value = S.title;
      load(dr.data).then(function () { snapshot(true); S.dirty = true; mark(); status(S.source === 'changes' ? '✏️ The customer\'s changes are made. Check them, then tap ✅ Checklist and ➕ Add to the order for approval.' : (S.source === 'engine' ? 'New design' : S.source === 'template' ? 'From your template' : 'AI draft') + ': every word, shape and colour can be changed.'); });
    }
    function busy(msg) { if (!canvas) { box.textContent = ''; box.appendChild(el('p', { class: 'admin-hint', style: 'padding:16px', text: msg })); } else status(msg); }

    // ----- The work screen -----
    var titleInput, stage, holder, panel, refBox, linkSel, zoomLabel, fileInput, refInput, scrollBtn;
    function build(sizeKey, w, h) {
      var z = SIZES[sizeKey] || { w: w, h: h, label: w + ' × ' + h };
      S.size = sizeKey || 'custom'; S.W = z.w; S.H = z.h;
      box.textContent = '';
      titleInput = el('input', { class: 'ed-title', value: S.title || 'Untitled design', maxlength: '100', 'aria-label': 'Design name', oninput: function () { S.title = titleInput.value; touch(); } });
      fileInput = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/svg+xml', multiple: true, hidden: true, onchange: function () { addFiles(fileInput.files); fileInput.value = ''; } });
      refInput = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', hidden: true, onchange: function () { if (refInput.files[0]) setRef(URL.createObjectURL(refInput.files[0])); refInput.value = ''; } });
      var top = el('div', { class: 'st-top ed-top' }, [
        el('button', { class: 'admin-btn', type: 'button', text: '✕', title: 'Close', 'aria-label': 'Close', onclick: close }),
        titleInput,
        el('div', { class: 'ed-topbtns' }, [
          el('button', { class: 'admin-btn', type: 'button', text: '↶', title: 'Undo (Ctrl+Z)', 'aria-label': 'Undo', onclick: undo }),
          el('button', { class: 'admin-btn', type: 'button', text: '↷', title: 'Redo (Ctrl+Y)', 'aria-label': 'Redo', onclick: redoFn }),
          el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: '💾 Save', onclick: function () { save(false); } }),
          el('button', { class: 'admin-btn', type: 'button', text: '⬇ PNG', onclick: exportPng }),
          el('button', { class: 'admin-btn', type: 'button', text: '⬇ PDF', onclick: exportPdf })
        ])
      ]);
      var od = o.order;
      var tools = el('div', { class: 'ed-tools', role: 'toolbar', 'aria-label': 'Add to the design' }, [
        el('button', { class: 'admin-btn', type: 'button', text: '＋ Text', onclick: function () { addText('Your text here', 0.07, '700'); } }),
        el('button', { class: 'admin-btn', type: 'button', text: '＋ Heading', onclick: function () { addText('HEADLINE', 0.12, '900'); } }),
        shapeMenu(),
        el('button', { class: 'admin-btn', type: 'button', text: '＋ Picture / logo', onclick: function () { fileInput.click(); } }),
        od && (od.photos || []).length ? el('button', { class: 'admin-btn', type: 'button', text: '📎 Order files', onclick: orderFiles }) : null,
        el('button', { class: 'admin-btn', type: 'button', text: '🧑🏾 AI picture', onclick: aiPictures }),
        el('button', { class: 'admin-btn', type: 'button', text: '💬 Change with chat', onclick: chatPanel }),
        S.requestId ? el('button', { class: 'admin-btn', type: 'button', text: '🧠 Their corrections', onclick: correctionsSheet }) : null,
        el('button', { class: 'admin-btn', type: 'button', text: '✅ Checklist', onclick: checklist }),
        el('button', { class: 'admin-btn', type: 'button', text: '🤖 AI check', onclick: aiCheckSheet }),
        el('button', { class: 'admin-btn', type: 'button', text: '⭐ Save as template', onclick: function () { saveAsTemplate(canvas.toObject(PROPS), S.W, S.H, S.size, S.title, render(Math.min(1, 300 / S.W) * S.W / canvas.width, 'jpeg', 0.8)); } }),
        el('button', { class: 'admin-btn', type: 'button', text: '🖼 Reference', onclick: refMenu }),
        fileInput, refInput
      ]);
      holder = el('div', { class: 'ed-canvas' });
      stage = el('div', { class: 'ed-stage' }, [holder]);
      refBox = el('aside', { class: 'ed-ref', hidden: true });
      panel = el('div', { class: 'ed-props' });
      zoomLabel = el('span', { class: 'admin-meta' });
      var zoomBar = el('div', { class: 'ed-zoom' }, [
        el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '−', 'aria-label': 'Zoom out', onclick: function () { zoom(S.zoom / 1.25); } }),
        el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: 'Fit', onclick: fit }),
        el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '＋', 'aria-label': 'Zoom in', onclick: function () { zoom(S.zoom * 1.25); } }),
        scrollBtn = el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '✋ Scroll', title: 'Scroll mode: touching the design scrolls the page and moves nothing', onclick: function () { scrollMode(!S.scroll); } }),
        zoomLabel, el('span', { class: 'ed-status', role: 'status', 'aria-live': 'polite' })
      ]);
      box.appendChild(top); box.appendChild(tools);
      box.appendChild(el('div', { class: 'ed-main' }, [el('div', { class: 'ed-center' }, [refBox, stage, zoomBar]), panel]));
      var cnv = el('canvas'); holder.appendChild(cnv);
      canvas = new fabric.Canvas(cnv, { preserveObjectStacking: true, backgroundColor: '#FFFFFF', enableRetinaScaling: true, fireRightClick: false, selectionKey: 'shiftKey', allowTouchScrolling: true });
      canvas.on('object:added', changed); canvas.on('object:removed', changed); canvas.on('object:modified', changed);
      canvas.on('text:changed', function () { changed(); props(); });
      canvas.on('selection:created', props); canvas.on('selection:updated', props); canvas.on('selection:cleared', props);
      window.addEventListener('resize', fit); document.addEventListener('keydown', keys);
      setTimeout(fit, 0); props();
    }
    function fit() {
      if (!canvas || !stage) return;
      var phone = window.innerWidth < 800, chatting = phone && box.classList.contains('ed-chatting');
      var aw = Math.max(200, stage.clientWidth - 16), ah = Math.max(160, (chatting ? window.innerHeight * (box.classList.contains('ed-chat-min') ? 0.5 : 0.34) : phone ? window.innerHeight * 0.55 : stage.clientHeight) - 16);
      zoom(Math.min(aw / S.W, ah / S.H));
    }
    function zoom(z) {
      z = Math.max(0.03, Math.min(4, z)); S.zoom = z;
      canvas.setDimensions({ width: Math.round(S.W * z), height: Math.round(S.H * z) }); canvas.setZoom(z); canvas.requestRenderAll();
      zoomLabel.textContent = Math.round(z * 100) + '%';
    }
    function mark() { var b = box.querySelector('.ed-top .admin-btn--primary'); if (b) b.textContent = S.dirty ? '💾 Save' : '✓ Saved'; }
    function touch() { S.dirty = true; mark(); }
    // ----- Undo / redo: the whole design after each change (pictures are links, so this stays small) -----
    function json() { return canvas.toObject(PROPS); }
    function snapshot(reset) { var j = JSON.stringify(json()); if (reset) { hist = [j]; redo = []; return; } if (hist[hist.length - 1] === j) return; hist.push(j); if (hist.length > 60) hist.shift(); redo = []; }
    // ✂ Cut-outs: one photo at a time (our own background remover on the server), each saved as a see-through picture
    // in the same place and size; the frame shape is dropped so the person or product stands free with a soft shadow.
    var cutBusy = Promise.resolve(), cutWaiting = 0;
    function cutOut(list) {
      list.forEach(function (img) {
        cutWaiting++; status('✂ Cutting out… ' + (cutWaiting > 1 ? cutWaiting + ' photos waiting (one at a time)' : ''));
        cutBusy = cutBusy.then(function () {
          var el0 = img.getElement(), W0 = el0.naturalWidth || el0.width, H0 = el0.naturalHeight || el0.height, k = Math.min(1, 1600 / Math.max(W0, H0));
          var cv = document.createElement('canvas'); cv.width = Math.round(W0 * k); cv.height = Math.round(H0 * k); cv.getContext('2d').drawImage(el0, 0, 0, cv.width, cv.height);
          return api({ action: 'remove_bg', image: cv.toDataURL('image/jpeg', 0.92) })
            .then(function (j) { return api({ action: 'editor_upload', name: 'cutout.png', type: 'image/png', data: j.image.split(',')[1] }); })
            .then(function (up) { return fabric.FabricImage.fromURL(local(up.url), { crossOrigin: 'anonymous' }); })
            .then(function (cut) {
              var b = img.getBoundingRect(), kk = Math.min(b.width / cut.width, b.height / cut.height);
              cut.set({ originX: 'center', originY: 'center', left: b.left + b.width / 2, top: b.top + b.height / 2, scaleX: kk, scaleY: kk, name: (img.name || 'Photo') + ' (cut out)', cutout: true, subject: img.subject || '',
                shadow: new fabric.Shadow({ color: 'rgba(0,0,0,.28)', blur: 30, offsetX: 0, offsetY: 14 }) });
              var i = canvas.getObjects().indexOf(img); if (i < 0) return; canvas.remove(img); canvas.insertAt(i, cut); cut.setCoords(); canvas.requestRenderAll(); changed();
            })
            .catch(function (e) { status((e && e.message) || 'Couldn’t cut out that photo.', true); })
            .then(function () { cutWaiting--; status(cutWaiting ? '✂ ' + cutWaiting + ' more to cut out…' : '✓ Cut out. Undo puts the photo back.'); props(); });
        });
      });
    }
    function changed() { if (quiet) return; touch(); clearTimeout(saveTimer); saveTimer = setTimeout(function () { snapshot(); }, 200); }
    function load(data) {
      quiet = true;
      var d = typeof data === 'string' ? JSON.parse(data) : JSON.parse(JSON.stringify(data));
      (d.objects || []).forEach(function fix(x) { if (x.src) x.src = local(x.src); (x.objects || []).forEach(fix); });
      return canvas.loadFromJSON(d).then(function () { canvas.getObjects().forEach(function (x) { if (x.locked) lockObj(x, true); }); quiet = false; canvas.requestRenderAll(); props(); }).catch(function (e) { quiet = false; throw e; });
    }
    function undo() { if (hist.length < 2) return; redo.push(hist.pop()); load(hist[hist.length - 1]).then(touch); }
    function redoFn() { if (!redo.length) return; var j = redo.pop(); hist.push(j); load(j).then(touch); }

    // ----- Adding things -----
    function place(obj) { quiet = false; canvas.add(obj); canvas.setActiveObject(obj); canvas.requestRenderAll(); props(); }
    function addText(t, frac, weight) {
      var size = Math.round(Math.min(S.W, S.H) * frac);
      place(new fabric.Textbox(t, { left: S.W * 0.1, top: S.H * 0.4, width: S.W * 0.8, fontSize: size, fontWeight: weight, fontFamily: weight === '900' ? 'Montserrat' : 'Poppins', fill: '#111111', textAlign: 'center', name: 'Text', lineHeight: 1.1 }));
    }
    function shapeMenu() {
      var d = el('details', { class: 'ed-menu' }, [el('summary', { class: 'admin-btn', text: '＋ Shape ▾' })]);
      var list = el('div', { class: 'ed-menu-list' });
      var m = Math.min(S.W, S.H), base = { left: S.W / 2, top: S.H / 2, originX: 'center', originY: 'center', fill: '#E8B230', name: 'Shape' };
      [['Rectangle', function () { return new fabric.Rect(Object.assign({}, base, { width: m * 0.5, height: m * 0.3 })); }],
        ['Rounded box', function () { return new fabric.Rect(Object.assign({}, base, { width: m * 0.5, height: m * 0.3, rx: m * 0.04, ry: m * 0.04 })); }],
        ['Circle', function () { return new fabric.Circle(Object.assign({}, base, { radius: m * 0.18 })); }],
        ['Triangle', function () { return new fabric.Triangle(Object.assign({}, base, { width: m * 0.35, height: m * 0.3 })); }],
        ['Star', function () { var pts = [], R = m * 0.18, r = R * 0.45; for (var i = 0; i < 10; i++) { var a = Math.PI / 5 * i - Math.PI / 2, q = i % 2 ? r : R; pts.push({ x: Math.cos(a) * q, y: Math.sin(a) * q }); } return new fabric.Polygon(pts, Object.assign({}, base)); }],
        ['Line', function () { return new fabric.Line([S.W * 0.25, S.H / 2, S.W * 0.75, S.H / 2], { stroke: '#111111', strokeWidth: Math.max(4, m * 0.008), name: 'Line', strokeLineCap: 'round' }); }],
        ['Banner ribbon', function () { var w = m * 0.6, h = m * 0.12, n = h * 0.4; return new fabric.Polygon([{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w - n, y: h / 2 }, { x: w, y: h }, { x: 0, y: h }, { x: n, y: h / 2 }], Object.assign({}, base, { fill: '#B91C1C' })); }]
      ].forEach(function (s) { list.appendChild(el('button', { class: 'admin-btn', type: 'button', text: s[0], onclick: function () { d.open = false; place(s[1]()); } })); });
      d.appendChild(list); return d;
    }
    function addFiles(files) {
      files = Array.prototype.slice.call(files || []);
      (function next(i) {
        if (i >= files.length) { status(''); return; }
        status('Uploading picture ' + (i + 1) + ' of ' + files.length + '…');
        prepImage(files[i], 3000).then(function (p) { return api({ action: 'editor_upload', name: files[i].name, type: p.type, data: p.data }); })
          .then(function (up) { return addImage(up.url, files[i].name); }).then(function () { next(i + 1); })
          .catch(function (e) { status(e.message, true); });
      })(0);
    }
    var spotTarget = null;
    function addImage(url, name, ai) {
      if (spotTarget && canvas.getObjects().indexOf(spotTarget) >= 0) {
        var r = spotTarget; spotTarget = null; closeSheet();
        return fillSpot(canvas, r, url).then(function (img) { if (img) { if (ai) img.set({ ai: true, name: 'AI picture' }); canvas.setActiveObject(img); canvas.requestRenderAll(); changed(); props(); } });
      }
      spotTarget = null;
      return fabric.FabricImage.fromURL(local(url), { crossOrigin: 'anonymous' }).then(function (img) {
        if (!img.width) throw new Error('That picture could not be opened.');
        var k = Math.min(S.W * 0.6 / img.width, S.H * 0.6 / img.height);
        img.set({ left: S.W / 2, top: S.H / 2, originX: 'center', originY: 'center', scaleX: k, scaleY: k, name: ai ? 'AI picture' : /logo/i.test(name || '') ? 'Logo' : 'Picture', ai: !!ai });
        place(img);
      });
    }
    function orderFiles() {
      var pics = (o.order.photos || []).filter(function (p) { return /\.(jpe?g|png|webp|svg)(\?|$)/i.test(p.name || '') || /\.(jpe?g|png|webp|svg)(\?|$)/i.test(p.url || ''); });
      var list = el('div', { class: 'ed-files' }, pics.map(function (p) {
        return el('div', { class: 'ed-file' }, [el('img', { src: local(p.url), alt: p.name, loading: 'lazy' }), el('small', { text: p.name }), el('div', { class: 'admin-actions' }, [
          el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: 'Add', onclick: function () { status('Adding…'); addImage(p.url, p.name).then(function () { status(''); }).catch(function (e) { status(e.message, true); }); } }),
          el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: 'Reference', onclick: function () { setRef(local(p.url)); } })])]);
      }));
      sheet('📎 Files from the order', pics.length ? list : el('p', { class: 'admin-hint', text: 'No pictures on this order.' }));
    }
    // ----- 🧑🏾 AI pictures: people, scenes and backgrounds from a description (no words in them) -----
    var ASPECT = { a4: '3:4', a5: '3:4', post: '4:5', square: '1:1', story: '9:16', card: '16:9', logo: '1:1' };
    function aiPictures() {
      var body = el('div', { class: 'ed-pics' }, [el('p', { class: 'admin-hint', text: 'Loading…' })]);
      sheet('🧑🏾 AI picture', body);
      api({ action: 'picture_list' }).then(function (j) { drawPics(body, j); }).catch(function (e) { body.textContent = e.message; });
    }
    function drawPics(body, j) {
      body.textContent = '';
      var usage = el('p', { class: 'admin-meta' });
      function showUsage(u) { usage.textContent = 'Today: ' + u.used + ' of ' + u.limit + ' pictures (about $' + (u.used * u.price_usd).toFixed(2) + ').'; }
      showUsage(j.usage);
      var desc = el('textarea', { rows: '4', maxlength: '1500', placeholder: 'e.g. young Nigerian woman in NYSC khaki uniform and green cap, smiling, standing at a school gate, holding a blank board up to the camera, natural daylight' });
      var picks = {};
      var pickRow = el('div', { class: 'ed-row' }, Object.keys(j.picks || {}).map(function (k) {
        var sel = el('select', { 'aria-label': k }, [el('option', { value: '', text: k.charAt(0).toUpperCase() + k.slice(1) + ': any' })].concat(j.picks[k].map(function (v) { return el('option', { value: v, text: v }); })));
        picks[k] = sel; return sel;
      }));
      var aspect = el('select', { 'aria-label': 'Shape' }, [['', 'Shape: fits this design'], ['1:1', 'Square'], ['3:4', 'Portrait'], ['9:16', 'Tall (status)'], ['16:9', 'Wide']].map(function (x) { return el('option', { value: x[0], text: x[1] }); }));
      var count = el('select', { 'aria-label': 'How many' }, [2, 3, 4].map(function (n) { return el('option', { value: String(n), text: n + ' versions' }); }));
      var go = el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: '✨ Make pictures' });
      var note = el('p', { class: 'admin-hint', role: 'status', 'aria-live': 'polite' }), out = el('div', { class: 'ed-files' });
      var last = null;
      function pickVals() { var o2 = {}; Object.keys(picks).forEach(function (k) { if (picks[k].value) o2[k] = picks[k].value; }); return o2; }
      function run(body2, label) {
        go.disabled = true; note.textContent = label + ' (up to a minute)…';
        return api(body2).then(function (r) {
          showUsage(r.usage); note.textContent = (r.failed ? r.failed + ' version(s) failed. ' : '') + 'Check faces and hands, then add the best one.';
          r.pictures.forEach(function (pic) { out.insertBefore(card(pic), out.firstChild); });
        }).catch(function (e) { note.textContent = '⚠ ' + e.message; }).then(function () { go.disabled = false; });
      }
      function card(pic) {
        function edit(change, ask) { var t = prompt(ask); if (t && t.trim()) run({ action: 'picture_edit', picture_id: pic.id, change: change, text: t, count: Number(count.value) }, '✨ Changing the ' + (change === 'edit' ? 'picture' : change)); }
        var add = function () { addImage(pic.url, 'AI picture', true).then(closeSheet).catch(function (e) { note.textContent = e.message; }); };
        var menu = el('details', { class: 'ed-pic-more' }, [el('summary', { class: 'admin-btn admin-btn--small', text: '✏️ Change ▾' }), el('div', { class: 'ed-pic-menu' }, [
          el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: 'Outfit', onclick: function () { menu.open = false; edit('outfit', 'New outfit (e.g. blue agbada, chef\'s jacket):'); } }),
          el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: 'Background', onclick: function () { menu.open = false; edit('background', 'New background (e.g. modern office, plain gold studio):'); } }),
          el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: 'Something else', onclick: function () { menu.open = false; edit('edit', 'What should change (everything else stays the same)?'); } })])]);
        return el('div', { class: 'ed-file ed-pic' }, [el('button', { class: 'ed-pic-img', type: 'button', title: 'Add to design', 'aria-label': 'Add this picture to the design', onclick: add }, [el('img', { src: local(pic.url), alt: 'AI picture', loading: 'lazy' })]),
          el('div', { class: 'ed-pic-row' }, [el('button', { class: 'admin-btn admin-btn--small admin-btn--primary', type: 'button', text: '＋ Add', onclick: add }), menu])]);
      }
      go.onclick = function () {
        last = { action: 'picture_generate', description: desc.value, picks: pickVals(), count: Number(count.value), aspect: aspect.value || ASPECT[S.size] || '1:1' };
        run(last, '✨ Making ' + count.value + ' pictures');
      };
      var again = el('button', { class: 'admin-btn', type: 'button', text: '↻ Regenerate', onclick: function () { if (last) run(last, '✨ Making new versions'); else go.click(); } });
      body.appendChild(el('p', { class: 'admin-hint', text: 'Describe anyone or anything: age, look, clothes, pose, place, light. Pictures never contain words: boards and flyers come out blank so you put the real design on top. No lookalikes of real people.' }));
      [usage, desc, pickRow, el('div', { class: 'admin-actions' }, [aspect, count, go, again]), note, out].forEach(function (x) { body.appendChild(x); });
      if ((j.pictures || []).length) {
        body.appendChild(el('h4', { text: 'Recent AI pictures' }));
        var recent = el('div', { class: 'ed-files' }); j.pictures.forEach(function (pic) { recent.appendChild(card(pic)); }); body.appendChild(recent);
      }
    }
    // ----- 💬 Change with chat: say what to change (or paste the customer's message); the AI edits the layout -----
    // Every chat change is kept as a version (saved with the design): Undo (↶) or "Restore" any version.
    function partsForChat() {
      return canvas.getObjects().map(function (o) {
        var b = o.getBoundingRect(), pc = function (v, t) { return Math.round(v / t * 1000) / 10; };
        var p = { kind: isText(o) ? 'text' : o instanceof fabric.FabricImage ? (o.ai ? 'AI picture' : 'photo') : o instanceof fabric.Line ? 'line' : o instanceof fabric.Circle ? 'circle' : o instanceof fabric.Polygon ? 'badge' : o instanceof fabric.Group ? 'group' : 'box',
          name: o.name || undefined, x: pc(b.left, S.W), y: pc(b.top, S.H), w: pc(b.width, S.W), h: pc(b.height, S.H) };
        if (isText(o)) Object.assign(p, { text: String(o.text).slice(0, 300), font: fam(o.fontFamily), size: pc(o.fontSize * (o.scaleY || 1), S.W), weight: String(o.fontWeight), color: typeof o.fill === 'string' ? o.fill : undefined, align: o.textAlign });
        else if (o instanceof fabric.Line) p.color = o.stroke;
        else if (!(o instanceof fabric.FabricImage)) p.color = typeof o.fill === 'string' ? o.fill : 'gradient';
        if (o instanceof fabric.FabricImage) p.src = o.getSrc ? o.getSrc() : undefined;
        if (o.angle) p.angle = Math.round(o.angle);
        if (o.opacity != null && o.opacity < 1) p.opacity = o.opacity;
        if (o.locked) p.locked = true;
        return p;
      });
    }
    // After a chat change: every word must still stand out from what is really behind it (shapes, the picture behind).
    // A word that now blends in gets its old colour back if that stood out, else the design's colour that stands out most.
    function rgbOf(c) {
      c = String(c || '').trim(); var m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c);
      if (m) { var h = m[1].length === 3 ? m[1].replace(/./g, '$&$&') : m[1]; return [0, 2, 4].map(function (i) { return parseInt(h.substr(i, 2), 16); }); }
      m = /^rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)$/i.exec(c);
      return m && (m[4] == null || Number(m[4]) > 0.6) ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
    }
    function lumRgb(a) { var f = function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(a[0]) + 0.7152 * f(a[1]) + 0.0722 * f(a[2]); }
    function standsOut(a, b) { var x = lumRgb(a), y = lumRgb(b), r = (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); return r >= 1.6 || Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) >= 110; }
    // What is behind each word: the design drawn once with every word hidden, averaged over each word's box.
    function behindColours() {
      var texts = canvas.getObjects().filter(function (o) { return isText(o) && o.visible !== false; }), out = new Map();
      texts.forEach(function (t) { t.visible = false; });
      try {
        var m = Math.min(1, 400 / canvas.width), cv = canvas.toCanvasElement(m, { enableRetinaScaling: false }), k = cv.width / S.W, x = cv.getContext('2d');
        texts.forEach(function (t) {
          var b = t.getBoundingRect(), x0 = Math.max(0, Math.floor(b.left * k)), y0 = Math.max(0, Math.floor(b.top * k));
          if (x0 >= cv.width || y0 >= cv.height) return;
          var d = x.getImageData(x0, y0, Math.max(1, Math.min(cv.width - x0, Math.ceil(b.width * k))), Math.max(1, Math.min(cv.height - y0, Math.ceil(b.height * k)))).data, sm = [0, 0, 0], n = 0;
          for (var i = 0; i < d.length; i += 4) { if (d[i + 3] < 128) continue; sm[0] += d[i]; sm[1] += d[i + 1]; sm[2] += d[i + 2]; n++; }
          out.set(t, n ? sm.map(function (v) { return v / n; }) : rgbOf(canvas.backgroundColor) || [255, 255, 255]);
        });
      } catch (e) { /* a picture from another site can't be read: skip the check */ }
      finally { texts.forEach(function (t) { t.visible = true; }); }
      return out;
    }
    function readable(t, under) { var fc = rgbOf(t.fill); return !fc || !under || standsOut(fc, under); }
    // Only words that were readable before the change and aren't now are fixed.
    function keepReadable(before) {
      var fixed = 0, palette = [], after = behindColours();
      canvas.getObjects().forEach(function (o) { [o.fill, o.stroke].forEach(function (c) { if (typeof c === 'string' && rgbOf(c) && palette.indexOf(c) < 0) palette.push(c); }); });
      after.forEach(function (under, t) {
        if (typeof t.fill !== 'string' || readable(t, under)) return;
        var was = before.get(t); if (!was || !readable({ fill: was.fill }, was.under)) return;
        var oc = rgbOf(was.fill);
        if (oc && standsOut(oc, under)) t.set('fill', was.fill);
        else { var best = palette.filter(function (c) { return standsOut(rgbOf(c), under); }).sort(function (p, q) { return Math.abs(lumRgb(rgbOf(q)) - lumRgb(under)) - Math.abs(lumRgb(rgbOf(p)) - lumRgb(under)); })[0];
          t.set('fill', best || (lumRgb(under) > 0.4 ? '#111111' : '#FFFFFF')); }
        fixed++;
      });
      return fixed;
    }
    function applyOps(ops) {
      var objs = canvas.getObjects(), done = [], pics = [];
      var before = new Map(); behindColours().forEach(function (under, t) { before.set(t, { fill: t.fill, under: under }); });
      quiet = true;
      var pending = [];
      ops.forEach(function (op) {
        var o = op.i != null ? objs[op.i] : null;
        if (op.op === 'set' && o) {
          if (op.text !== undefined && isText(o)) o.set('text', op.text);
          if (op.font && isText(o)) o.set('fontFamily', op.font);
          if (op.weight && isText(o)) o.set('fontWeight', op.weight);
          if (op.size !== undefined && isText(o)) o.set('fontSize', op.size / 100 * S.W / (o.scaleY || 1));
          if (op.align && isText(o)) o.set('textAlign', op.align);
          if (op.color) { if (o instanceof fabric.Line) o.set('stroke', op.color); else if (!(o instanceof fabric.FabricImage)) o.set('fill', op.color); }
          if (op.stroke) o.set('stroke', op.stroke);
          if (op.strokeWidth !== undefined) o.set('strokeWidth', op.strokeWidth / 100 * S.W);
          if (op.spacing !== undefined && isText(o)) o.set('charSpacing', op.spacing);
          if (op.lineHeight !== undefined && isText(o)) o.set('lineHeight', op.lineHeight);
          if (op.opacity !== undefined) o.set('opacity', op.opacity);
          if (op.shadow !== undefined && isText(o)) o.set('shadow', op.shadow ? new fabric.Shadow({ color: 'rgba(0,0,0,.35)', blur: o.fontSize * 0.08, offsetX: 0, offsetY: o.fontSize * 0.03 }) : null);
          if (op.angle !== undefined) o.rotate(op.angle);
          if (o.initDimensions) o.initDimensions();
          o.setCoords();
          var b = o.getBoundingRect();
          if (op.w !== undefined || op.h !== undefined) {
            var tw = op.w !== undefined ? op.w / 100 * S.W : null, th = op.h !== undefined ? op.h / 100 * S.H : null;
            if (o instanceof fabric.Textbox && tw) { o.set('width', tw / (o.scaleX || 1)); o.initDimensions(); }
            else {
              var kx = tw ? tw / b.width : null, ky = th ? th / b.height : null;
              if (o instanceof fabric.Circle || o instanceof fabric.Polygon || o instanceof fabric.FabricImage || isText(o)) { var k = kx && ky ? Math.min(kx, ky) : kx || ky; o.set({ scaleX: o.scaleX * k, scaleY: o.scaleY * k }); }
              else { if (kx) o.set('scaleX', o.scaleX * kx); if (ky) o.set('scaleY', o.scaleY * ky); }
            }
            o.setCoords(); b = o.getBoundingRect();
          }
          if (op.x !== undefined || op.y !== undefined) {
            var dx = op.x !== undefined ? op.x / 100 * S.W - b.left : 0, dy = op.y !== undefined ? op.y / 100 * S.H - b.top : 0;
            o.set({ left: o.left + dx, top: o.top + dy }); o.setCoords();
          }
          done.push(o);
        } else if (op.op === 'add' && op.object) {
          // A new box/circle/badge goes behind the words it overlaps (never covers them); new words go on top.
          pending.push(fabric.util.enlivenObjects([op.object]).then(function (list) { list.forEach(function (x) {
            if (isText(x)) { canvas.add(x); return; }
            canvas.add(x); x.setCoords();
            var b = x.getBoundingRect(), all = canvas.getObjects(), at = -1;
            all.forEach(function (t, n) { if (t === x || !isText(t)) return; var r = t.getBoundingRect(); if (r.left < b.left + b.width && b.left < r.left + r.width && r.top < b.top + b.height && b.top < r.top + r.height && (at < 0 || n < at)) at = n; });
            if (at >= 0) { canvas.remove(x); canvas.insertAt(at, x); }
          }); }));
        } else if (op.op === 'remove' && o) { canvas.remove(o); }
        else if (op.op === 'layer' && o) { if (op.to === 'back') canvas.sendObjectToBack(o); else canvas.bringObjectToFront(o); }
        else if (op.op === 'background') canvas.backgroundColor = op.color;
        else if (op.op === 'picture' && o) pics.push({ o: o, op: op });
      });
      return Promise.all(pending).then(function () { canvas.renderAll(); pics.readable = keepReadable(before); quiet = false; canvas.requestRenderAll(); changed(); props(); return pics; });
    }
    function addVersion(label) {
      S.versions = (S.versions || []).concat([{ label: String(label).slice(0, 160), at: new Date().toISOString(), data: json() }]).slice(-15);
    }
    // A new version of an AI picture replaces it at the same place and size.
    function swapPicture(o, url) {
      return fabric.FabricImage.fromURL(local(url), { crossOrigin: 'anonymous' }).then(function (img) {
        if (canvas.getObjects().indexOf(o) < 0) throw new Error('That picture was removed.');
        var w = o.getScaledWidth(), h = o.getScaledHeight(), k = Math.max(w / img.width, h / img.height), ctr = o.getCenterPoint();
        img.set({ scaleX: k, scaleY: k, angle: o.angle, opacity: o.opacity, clipPath: o.clipPath, name: 'AI picture', ai: true, flipX: o.flipX, flipY: o.flipY });
        img.setPositionByOrigin(ctr, 'center', 'center');
        var i = canvas.getObjects().indexOf(o); canvas.remove(o); canvas.insertAt(i, img); img.setCoords(); canvas.requestRenderAll(); changed();
      });
    }
    function chatPanel() {
      S.chat = S.chat || [];
      var body = el('div', { class: 'ed-chat' });
      sheet('💬 Change with chat', body);
      sheetEl.classList.add('ed-sheet--chat');
      box.classList.add('ed-chatting');
      if (window.innerWidth < 800 && !S.scroll) { S.autoScroll = true; scrollMode(true); }
      var minBtn = el('button', { class: 'admin-btn admin-btn--small ed-chat-minbtn', type: 'button', text: '▾ Minimise', onclick: function () {
        var on = !box.classList.contains('ed-chat-min'); box.classList.toggle('ed-chat-min', on); minBtn.textContent = on ? '▴ Show chat' : '▾ Minimise'; setTimeout(fit, 0);
      } });
      var top = sheetEl.querySelector('.ed-ref-top'); top.insertBefore(minBtn, top.lastChild);
      setTimeout(fit, 0);
      var log = el('div', { class: 'ed-chat-log ed-chat-more' });
      var input = el('textarea', { rows: '3', maxlength: '3000', value: S.chatPrefill || '', placeholder: 'e.g. make the headline bigger and gold · move the phone number to the top · use green instead of blue · make it look more modern' });
      var fb = el('input', { type: 'checkbox' });
      var ref = null, refChip = el('div', { class: 'asst-files' });
      var pick = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', hidden: true, onchange: function () {
        var f = pick.files[0]; pick.value = ''; if (!f) return;
        prepImage(f, 1400).then(function (p) { ref = 'data:' + p.type + ';base64,' + p.data; refChip.textContent = ''; refChip.appendChild(el('span', { class: 'asst-chip' }, [el('img', { src: ref, alt: '' }), f.name, el('button', { type: 'button', text: '✕', 'aria-label': 'Remove picture', onclick: function () { ref = null; refChip.textContent = ''; } })])); });
      } });
      var send = el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: '✨ Change it' });
      var usage = el('span', { class: 'admin-meta' });
      var vbox = el('div', { class: 'ed-chat-versions ed-chat-more' });
      function drawVersions() {
        vbox.textContent = '';
        var vs = S.versions || [];
        if (!vs.length) return;
        vbox.appendChild(el('h4', { text: '🕘 Versions (saved with the design)' }));
        vbox.appendChild(el('ol', { class: 'site-chat-vlist' }, vs.map(function (v, i) {
          return el('li', null, [el('b', { text: 'Version ' + (i + 1) }), ' · ' + v.label + ' ', el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: 'Restore', onclick: function () {
            load(v.data).then(function () { changed(); addVersion('Restored version ' + (i + 1)); drawVersions(); status('Restored version ' + (i + 1) + '. Save to keep it.'); });
          } })]);
        })));
      }
      function drawLog() {
        log.textContent = '';
        S.chat.forEach(function (e) {
          var d = el('div', { class: 'site-chat-item' }, [el('p', { class: 'asst-msg asst-msg--user', text: (e.feedback ? '📨 Customer: ' : '') + e.message })]);
          if (e.busy) d.appendChild(el('p', { class: 'admin-hint', text: '✨ Working on it…' }));
          if (e.error) d.appendChild(el('p', { class: 'admin-error', text: e.error }));
          if (e.understood) d.appendChild(el('p', { class: 'admin-meta', text: (e.count ? '✓ ' + e.count + ' change(s) made. ' : 'Nothing changed. ') + e.understood }));
          if (e.note) d.appendChild(el('p', { class: 'admin-hint', text: e.note }));
          (e.not_done || []).forEach(function (t) { d.appendChild(el('p', { class: 'admin-hint', text: 'Not done: ' + t })); });
          if (e.before) d.appendChild(compareBox(e));
          (e.pics || []).forEach(function (pc) {
            var row = el('div', { class: 'ed-files' });
            d.appendChild(el('p', { class: 'admin-meta', text: pc.note }));
            (pc.pictures || []).forEach(function (pic) { row.appendChild(el('div', { class: 'ed-file ed-pic' }, [el('img', { src: local(pic.url), alt: 'New version' }), el('button', { class: 'admin-btn admin-btn--small admin-btn--primary', type: 'button', text: 'Use this', onclick: function () { swapPicture(pc.o, pic.url).then(function () { addVersion('New ' + pc.change + ' for the AI picture'); drawVersions(); }).catch(function (er) { status(er.message, true); }); } })])); });
            d.appendChild(row);
          });
          log.appendChild(d);
        });
        log.scrollTop = log.scrollHeight;
      }
      send.onclick = function () {
        var text = input.value.trim(); if (text.length < 2) return;
        var a = canvas.getActiveObject(), sel = a ? canvas.getObjects().indexOf(a) : -1;
        var e = { message: text, feedback: fb.checked, busy: true }; S.chat.push(e); input.value = ''; send.disabled = true; drawLog();
        if (!(S.versions || []).length) addVersion('Before chat changes');
        api({ action: 'design_chat', message: text, feedback: e.feedback, parts: partsForChat(), width: S.W, height: S.H, background: canvas.backgroundColor || 'transparent', image: ref, selected: sel }).then(function (j) {
          usage.textContent = 'Chat changes today: ' + j.usage.used + ' of ' + j.usage.limit;
          e.understood = j.understood; e.not_done = j.not_done; e.count = j.ops.filter(function (o) { return o.op !== 'picture'; }).length;
          return applyOps(j.ops).then(function (pics) {
            if (pics.readable) e.note = '👁 ' + pics.readable + ' word(s) would have been hard to read on what is behind them, so their colour was kept readable.';
            if (e.count) addVersion(text);
            if (e.count && S.beforeFix) { e.before = S.beforeFix; S.beforeFix = null; }
            e.busy = false; drawLog(); drawVersions();
            // AI pictures: new versions of the outfit / background to pick from.
            pics.forEach(function (pc) {
              var item = { o: pc.o, change: pc.op.change, note: '🧑🏾 Making new versions (' + pc.op.change + ': ' + pc.op.text + ')…' };
              e.pics = (e.pics || []).concat([item]); drawLog();
              if (!pc.op.picture_id) { item.note = 'That picture isn\'t one of our AI pictures, so it can\'t be changed this way.'; drawLog(); return; }
              api({ action: 'picture_edit', picture_id: pc.op.picture_id, change: pc.op.change, text: pc.op.text, count: 2 }).then(function (r) { item.pictures = r.pictures; item.note = 'Pick a new version (' + pc.op.change + '):'; drawLog(); })
                .catch(function (er) { item.note = '⚠ ' + er.message; drawLog(); });
            });
          });
        }).catch(function (er) { e.busy = false; e.error = er.message; drawLog(); }).then(function () { send.disabled = false; });
      };
      [el('p', { class: 'admin-hint ed-chat-more', text: 'Say what to change in plain words, or paste the customer\'s message. Tap a part first to change just that one ("make this bigger"). Every change is a version: ↶ undoes it, or restore any version below. Nothing is sent to the customer.' }),
        log, input, refChip, pick,
        el('label', { class: 'admin-check ed-chat-more' }, [fb, ' This is the customer\'s message (turn their feedback into changes)']),
        el('div', { class: 'admin-actions' }, [send, el('button', { class: 'admin-btn ed-chat-more', type: 'button', text: '🖼 Reference picture', onclick: function () { pick.click(); } }), usage]),
        vbox].forEach(function (x) { body.appendChild(x); });
      drawLog(); drawVersions();
      if (S.chatAuto && input.value.trim()) { S.chatAuto = false; send.onclick(); }
    }
    // ----- 🔁 Before / after a fix: the design before the fix next to now, with the checklist counts -----
    function fixSnapshot(label, counts) {
      var t = null; try { t = render(Math.min(1, 260 / S.W) * S.W / canvas.width, 'jpeg', 0.75); } catch (er) {}
      S.beforeFix = { thumb: t, label: label, counts: counts || null };
    }
    function countsText(c) { return c ? (c.mustFails ? '❌ ' + c.mustFails + ' must-fix' : '✅ no must-fix') + (c.shouldFails ? ' · ⚠ ' + c.shouldFails + ' should-fix' : '') : '—'; }
    function compareBox(e) {
      var wrapC = el('div', { class: 'ed-compare' });
      var btn = el('button', { class: 'admin-btn admin-btn--small admin-btn--primary', type: 'button', text: '🔁 Re-check (before / after)', onclick: function () {
        btn.disabled = true; btn.textContent = 'Checking…';
        runCheck().then(function (j) {
          var after = null; try { after = render(Math.min(1, 260 / S.W) * S.W / canvas.width, 'jpeg', 0.75); } catch (er) {}
          wrapC.textContent = '';
          var better = e.before.counts ? (j.mustFails < e.before.counts.mustFails || (j.mustFails === e.before.counts.mustFails && j.shouldFails < e.before.counts.shouldFails)) : null;
          wrapC.appendChild(el('div', { class: 'ed-compare-row' }, [
            el('figure', null, [e.before.thumb ? el('img', { src: e.before.thumb, alt: 'Before' }) : null, el('figcaption', { text: 'Before · ' + countsText(e.before.counts) })]),
            el('figure', null, [after ? el('img', { src: after, alt: 'After' }) : null, el('figcaption', { text: 'After · ' + countsText(j) })])]));
          wrapC.appendChild(el('p', { class: 'admin-meta', text: better === true ? '✅ Better than before.' : better === false ? (j.mustFails ? '⚠ Still something to fix: open the checklist.' : 'No new problems.') : '' }));
          wrapC.appendChild(el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '🤖 Check again with AI', onclick: aiCheckSheet }), el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '↶ Undo the fix', onclick: undo })]));
        }).catch(function (er) { btn.disabled = false; btn.textContent = '🔁 Re-check'; status(er.message, true); });
      } });
      wrapC.appendChild(btn);
      return wrapC;
    }
    // ----- 🤖 Check with AI: problems with a ready prompt for the chat (edit it, copy it, or send it) -----
    function aiCheckSheet() {
      var body = el('div', { class: 'ed-check ed-aicheck' }, [el('p', { class: 'admin-hint', text: '🤖 Looking at the design… (about 10–20 seconds)' })]);
      sheet('🤖 Check with AI', body);
      var od = o.order || {}, img = null, thumb = null;
      try { img = render(Math.min(1, 900 / Math.max(S.W, S.H)) * S.W / canvas.width, 'jpeg', 0.85); thumb = render(Math.min(1, 320 / S.W) * S.W / canvas.width, 'jpeg', 0.8); } catch (er) {}
      api({ action: 'editor_ai_check', image: img, thumb: thumb, request_id: S.requestId, business: od.business || '', parts: checkParts(), background: typeof canvas.backgroundColor === 'string' ? canvas.backgroundColor : '#FFFFFF', width: S.W, height: S.H, size: S.size, brief: od.words || od.colours ? { words: od.words || '', colours: od.colours || '' } : null }).then(function (j) {
        body.textContent = '';
        body.appendChild(el('p', { class: 'ed-check-sum ' + (j.score >= 8 ? 'is-ok' : j.score >= 5 ? 'is-warn' : 'is-bad'), text: (j.source === 'ai' ? '🤖 ' : '✅ ') + 'Ready to send: ' + j.score + '/10 · ' + (j.summary || '') }));
        if (j.note) body.appendChild(el('p', { class: 'admin-hint', text: 'ℹ ' + j.note }));
        if (j.usage) body.appendChild(el('p', { class: 'admin-meta', text: 'AI checks today: ' + j.usage.used + ' of ' + j.usage.limit }));
        (j.good || []).forEach(function (g) { body.appendChild(el('p', { class: 'admin-hint', text: '👍 ' + g })); });
        if (!j.issues.length) body.appendChild(el('p', { class: 'admin-hint', text: 'Nothing to fix.' }));
        j.issues.forEach(function (x) {
          var ta = el('textarea', { rows: '2', maxlength: '600', 'aria-label': 'Prompt for the chat' }); ta.value = x.prompt;
          var cp = el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: 'Copy', onclick: function () { copyText(ta.value, cp); } });
          body.appendChild(el('div', { class: 'ed-check-prob ed-ai-issue is-' + x.level }, [
            el('p', null, [el('b', { text: (x.level === 'fix' ? '❌ ' : x.level === 'check' ? '🔎 ' : '💡 ') + (x.where || 'Design') + ': ' }), x.problem, x.source === 'rules' ? el('small', { class: 'admin-meta', text: ' (checklist)' }) : null,
              x.i != null ? ' ' : null, x.i != null ? el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '👁 Show it', onclick: function () { pickObj(x.i); } }) : null]),
            el('small', { class: 'admin-hint', text: '💬 Prompt for the chat (edit it before sending if you like):' }), ta,
            el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn admin-btn--small admin-btn--primary', type: 'button', text: '💬 Send to chat', onclick: function () { if (ta.value.trim().length < 3) return; fixSnapshot(ta.value, j.rules); toChat(ta.value.trim(), true); } }),
              el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: 'Put in chat (edit there)', onclick: function () { fixSnapshot(ta.value, j.rules); toChat(ta.value.trim(), false); } }), cp])
          ]));
        });
        var fixes = j.issues.filter(function (x) { return x.level === 'fix'; }).map(function (x) { return x.prompt; });
        body.appendChild(el('div', { class: 'admin-actions' }, [
          fixes.length > 1 ? el('button', { class: 'admin-btn', type: 'button', text: '💬 Send all ' + fixes.length + ' must-fix prompts', onclick: function () { fixSnapshot('All must-fix items', j.rules); toChat(fixes.join(' Then: '), true); } }) : null,
          el('button', { class: 'admin-btn', type: 'button', text: '✨ Make it more premium', onclick: function () { fixSnapshot('Make it more premium', j.rules); toChat(j.premium, true); } })]));
      }).catch(function (er) { body.textContent = '⚠ ' + er.message; });
    }
    // ----- ✅ Checklist: the same checks as new designs, measured here with the real fonts -----
    function checkParts() {
      return canvas.getObjects().map(function (o, i) {
        var b = o.getBoundingRect(), name = o.name || '';
        if (isText(o)) {
          var lw = (o.__lineWidths && o.__lineWidths.length ? Math.max.apply(null, o.__lineWidths) : o.width) * (o.scaleX || 1);
          return { i: i, type: 'text', name: name || 'Text', text: String(o.text || ''), x: b.left, y: b.top, w: (o.width || 0) * (o.scaleX || 1), h: (o.height || 0) * (o.scaleY || 1), size: o.fontSize * (o.scaleY || 1),
            font: fam(o.fontFamily), weight: String(o.fontWeight), color: typeof o.fill === 'string' ? o.fill : null, maxLine: lw, lines: (o._textLines || []).length || 1, align: o.textAlign, opacity: o.opacity == null ? 1 : o.opacity, angle: o.angle || 0 };
        }
        var img = o instanceof fabric.FabricImage;
        return { i: i, type: img ? 'image' : o instanceof fabric.Circle ? 'circle' : o instanceof fabric.Polygon ? 'poly' : 'rect', name: name || (img ? 'Picture' : 'Shape'), x: b.left, y: b.top, w: b.width, h: b.height,
          fill: typeof o.fill === 'string' ? o.fill : o.fill && o.fill.colorStops ? o.fill.colorStops[0].color : null, opacity: o.opacity == null ? 1 : o.opacity,
          photo: !/^QR/i.test(name) && ((img && !/logo|background/i.test(name)) || (!!o.slot && name !== 'Logo spot')), logo: /logo/i.test(name), empty: !!o.slot && !(o.slot && o.slot.url) && !img, stretch: img ? (o.scaleX || 1) / (o.scaleY || 1) : 1, background: name === 'Background', angle: o.angle || 0 };
      });
    }
    function runCheck() {
      var od = o.order || {};
      var thumb = null; try { thumb = render(Math.min(1, 320 / S.W) * S.W / canvas.width, 'jpeg', 0.8); } catch (e) {}
      return api({ action: 'editor_check', thumb: thumb, request_id: S.requestId, parts: checkParts(), background: typeof canvas.backgroundColor === 'string' ? canvas.backgroundColor : '#FFFFFF', width: S.W, height: S.H, size: S.size, brief: od.words || od.colours ? { words: od.words || '', colours: od.colours || '' } : null });
    }
    function pickObj(i) { var x = canvas.getObjects()[i]; if (!x) return; canvas.setActiveObject(x); canvas.requestRenderAll(); props(); }
    function toChat(text, auto) { S.chatPrefill = text; S.chatAuto = !!auto; closeSheet(); chatPanel(); S.chatPrefill = ''; S.chatAuto = false; }
    function copyText(t, btn) { try { navigator.clipboard.writeText(t); btn.textContent = 'Copied ✓'; } catch (e) { window.prompt('Copy this:', t); } }
    // 🧠 The order's remembered corrections (the customer's notes and change requests, plus yours): applied to this
    // design in one tap, so the post, status, card… get the same fixes as the flyer they corrected.
    function correctionsSheet() {
      var body = el('div', { class: 'ed-check' }, [el('p', { class: 'admin-hint', text: 'Loading…' })]);
      sheet('🧠 Their corrections', body);
      function draw(list) {
        body.textContent = '';
        body.appendChild(el('p', { class: 'admin-hint', text: list.length ? 'Remembered for this order. ✨ applies them to this design (only where they fit), then check it.' : 'Nothing remembered yet. Their notes and change requests are saved here by themselves; you can add your own too.' }));
        body.appendChild(el('ol', null, list.map(function (c, k) { return el('li', null, [el('span', { text: c.text + ' (' + c.by + ') ' }), el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '✕', 'aria-label': 'Forget this one', onclick: function () { api({ action: 'desk_corrections', id: S.requestId, remove: k }).then(function (j) { draw(j.corrections); }); } })]); })));
        var add = el('input', { maxlength: '600', placeholder: 'Add one, e.g. Phone always 0810 838 3146 first' });
        body.appendChild(el('div', { class: 'admin-actions' }, [add, el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '＋ Remember', onclick: function () { if (add.value.trim().length < 3) return; api({ action: 'desk_corrections', id: S.requestId, add: add.value }).then(function (j) { draw(j.corrections); }); } })]));
        var res = el('div');
        if (list.length) body.appendChild(el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: '✨ Apply them to this design', onclick: function (e) {
          var b = e.currentTarget; b.disabled = true; res.textContent = '✨ Applying ' + list.length + ' correction' + (list.length === 1 ? '' : 's') + '…';
          api({ action: 'desk_corrections', id: S.requestId, apply: true, data: json() }).then(function (j) {
            return load(j.data).then(function () { snapshot(); touch(); b.disabled = false; res.textContent = '';
              res.appendChild(el('p', { text: j.done.length ? '✅ Done: ' + j.done.join(' · ') + ' (↶ Undo puts it back)' : '👍 Nothing to change: this design already follows them.' }));
              if (j.cannot.length) res.appendChild(el('p', { class: 'admin-hint', text: '🙋 Needs you: ' + j.cannot.join(' · ') }));
            });
          }).catch(function (er) { b.disabled = false; res.textContent = '⚠ ' + (er.message || er); });
        } }));
        body.appendChild(res);
      }
      api({ action: 'desk_corrections', id: S.requestId }).then(function (j) { draw(j.corrections || []); }).catch(function (e) { body.textContent = '⚠ ' + e.message; });
    }
    function checklist() {
      var body = el('div', { class: 'ed-check' }, [el('p', { class: 'admin-hint', text: 'Checking…' })]);
      sheet('✅ Checklist', body);
      runCheck().then(function (j) {
        body.textContent = '';
        var pass = j.items.filter(function (x) { return x.status !== 'fail'; }).length;
        body.appendChild(el('p', { class: 'ed-check-sum ' + (j.mustFails ? 'is-bad' : j.shouldFails ? 'is-warn' : 'is-ok'), text: (j.mustFails ? '❌ ' + j.mustFails + ' must-fix' : j.shouldFails ? '⚠ ' + j.shouldFails + ' should-fix' : '✅ All good') + ' · ' + pass + ' of ' + j.items.length + ' checks pass' }));
        body.appendChild(el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: '🤖 Check with AI', onclick: aiCheckSheet }),
          el('button', { class: 'admin-btn', type: 'button', text: '✨ Make it more premium', onclick: function () { fixSnapshot('Make it more premium', j); toChat(PREMIUM, true); } })]));
        j.items.forEach(function (it) {
          var d = el('details', { class: 'ed-check-item is-' + it.status + ' sev-' + it.severity }, [el('summary', null, [el('span', { text: it.status === 'fail' ? (it.severity === 'must' ? '❌ ' : '⚠ ') : it.status === 'na' ? '➖ ' : '✅ ' }), el('span', { text: it.label + (it.status === 'fail' ? ' (' + (it.severity === 'must' ? 'Must fix' : 'Should fix') + ')' : it.status === 'na' ? ' (not needed)' : '') })])]);
          d.open = it.status === 'fail' && it.severity === 'must';
          it.problems.forEach(function (p) {
            var cp = el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: 'Copy', onclick: function () { copyText(p.fix, cp); } });
            d.appendChild(el('div', { class: 'ed-check-prob' }, [
              el('p', null, [p.detail, p.i != null ? ' ' : null, p.i != null ? el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '👁 Show it', onclick: function () { pickObj(p.i); } }) : null]),
              el('p', { class: 'ed-check-fix', text: '💬 ' + p.fix }),
              el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn admin-btn--small admin-btn--primary', type: 'button', text: '💬 Send to chat', onclick: function () { fixSnapshot(p.fix, j); toChat(p.fix, true); } }), el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: 'Edit in chat', onclick: function () { fixSnapshot(p.fix, j); toChat(p.fix, false); } }), cp])
            ]));
          });
          body.appendChild(d);
        });
        if (j.fixAll) body.appendChild(el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn', type: 'button', text: '💬 Fix all must-fix items in chat', onclick: function () { fixSnapshot('Fix all', j); toChat(j.fixAll, true); } })]));
        // Add to the order for the customer's approval (any failing item needs your confirmation first).
        if (S.requestId) body.appendChild(el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: '➕ Add to the order for approval', onclick: function (e) {
          var fails = j.items.filter(function (x) { return x.status === 'fail'; });
          if (fails.length && !window.confirm('These checks fail:\n• ' + fails.map(function (x) { return x.label; }).join('\n• ') + '\n\nAdd it to the order anyway? (Nothing is sent to the customer until you send the approval link.)')) return;
          var btn = e.currentTarget; btn.disabled = true; status('Adding the design to the order…');
          var data = render().split(',')[1];
          api({ action: 'desk_file', id: S.requestId, kind: 'design', name: fileName('png'), data: data, src: JSON.stringify(json()), size: S.size || '', checklist: fails.length ? 'confirmed with failing items: ' + fails.map(function (x) { return x.label; }).join('; ') : 'all checks passed' })
            .then(function () { status('Added to the order. Send the approval link from the order when you\'re ready.'); btn.textContent = 'Added ✓'; })
            .catch(function (er) { btn.disabled = false; status(er.message, true); });
        } })]));
        else body.appendChild(el('p', { class: 'admin-hint', text: 'Link the design to an order (Save → order) to add it for the customer\'s approval.' }));
      }).catch(function (e) { body.textContent = e.message; });
    }
    function refMenu() {
      var body = el('div', null, [
        el('p', { class: 'admin-hint', text: 'A picture of what the customer wants (their sample or a screenshot). It shows beside the canvas while you work and is never part of the design.' }),
        el('div', { class: 'admin-actions' }, [el('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: 'Choose a picture', onclick: function () { closeSheet(); refInput.click(); } }),
          ref ? el('button', { class: 'admin-btn', type: 'button', text: 'Hide reference', onclick: function () { closeSheet(); setRef(null); } }) : null])
      ]);
      sheet('🖼 Reference picture', body);
    }
    function setRef(url) {
      ref = url; refBox.textContent = ''; refBox.hidden = !url;
      if (url) refBox.appendChild(el('div', null, [el('div', { class: 'ed-ref-top' }, [el('b', { text: 'Reference' }), el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '✕', 'aria-label': 'Hide reference', onclick: function () { setRef(null); } })]), el('img', { src: url, alt: 'Reference design' })]));
      closeSheet(); setTimeout(fit, 0);
    }
    var sheetEl = null;
    function sheet(title, content) {
      closeSheet();
      sheetEl = el('div', { class: 'ed-sheet', role: 'dialog', 'aria-label': title }, [el('div', { class: 'ed-ref-top' }, [el('b', { text: title }), el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '✕', 'aria-label': 'Close', onclick: closeSheet })]), content]);
      box.appendChild(sheetEl);
    }
    function closeSheet() {
      var wasChat = box.classList.contains('ed-chatting');
      if (sheetEl && sheetEl.parentNode) sheetEl.parentNode.removeChild(sheetEl); sheetEl = null;
      if (wasChat) { box.classList.remove('ed-chatting', 'ed-chat-min'); if (S.autoScroll) { S.autoScroll = false; scrollMode(false); } setTimeout(fit, 0); }
    }
    // Scroll mode (phones): touches scroll the page and select nothing, so looking around never drags a part.
    function scrollMode(on) {
      S.scroll = !!on;
      if (!canvas) return;
      canvas.skipTargetFind = S.scroll; canvas.selection = !S.scroll;
      if (S.scroll) { canvas.discardActiveObject(); canvas.requestRenderAll(); props(); }
      if (canvas.upperCanvasEl) canvas.upperCanvasEl.style.touchAction = S.scroll ? 'pan-x pan-y' : 'none';
      if (canvas.wrapperEl) canvas.wrapperEl.style.touchAction = S.scroll ? 'pan-x pan-y' : 'none';
      if (scrollBtn) { scrollBtn.textContent = S.scroll ? '✏️ Edit' : '✋ Scroll'; scrollBtn.setAttribute('aria-pressed', S.scroll ? 'true' : 'false'); }
    }

    // ----- Properties of what is selected (or of the page) -----
    function field(label, input) { return el('label', { class: 'st-field' }, [label, input]); }
    function colour(value, set) {
      var inp = el('input', { type: 'color', value: hex(value), oninput: function () { set(inp.value); canvas.requestRenderAll(); }, onchange: function () { changed(); } });
      var row = el('div', { class: 'ed-colours' }, [inp].concat(SWATCHES.map(function (c) { return el('button', { type: 'button', class: 'ed-sw', style: 'background:' + c, 'aria-label': 'Colour ' + c, onclick: function () { inp.value = c; set(c); canvas.requestRenderAll(); changed(); } }); })));
      return row;
    }
    function num(value, min, max, step, set) {
      var inp = el('input', { type: 'number', value: String(Math.round(value * 100) / 100), min: String(min), max: String(max), step: String(step || 1), oninput: function () { var v = Number(inp.value); if (!isNaN(v)) { set(Math.max(min, Math.min(max, v))); canvas.requestRenderAll(); } }, onchange: function () { changed(); props(); } });
      return inp;
    }
    function range(value, min, max, step, set) {
      return el('input', { type: 'range', min: String(min), max: String(max), step: String(step), value: String(value), oninput: function (e) { set(Number(e.target.value)); canvas.requestRenderAll(); }, onchange: function () { changed(); } });
    }
    function btn(text, fn, title) { return el('button', { class: 'admin-btn admin-btn--small', type: 'button', text: text, title: title || null, 'aria-label': title || null, onclick: fn }); }
    function isText(x) { return x instanceof fabric.FabricText; }
    function kind(x) { return x instanceof fabric.ActiveSelection ? 'many' : isText(x) ? 'text' : x instanceof fabric.FabricImage ? 'image' : x instanceof fabric.Line ? 'line' : x instanceof fabric.Group ? 'group' : x instanceof fabric.Rect ? 'rect' : 'shape'; }
    function props() {
      if (!panel) return;
      panel.textContent = '';
      var a = canvas && canvas.getActiveObject();
      if (!a) return pageProps();
      var K = kind(a), many = K === 'many', items = many ? a.getObjects() : [a];
      var set = function (k, v) { items.forEach(function (x) { x.set(k, v); x.setCoords(); }); };
      panel.appendChild(el('h3', { text: many ? items.length + ' selected' : (a.name || K) + (a.locked ? ' 🔒' : '') }));
      if (K === 'text') {
        var ta = el('textarea', { rows: '3', 'aria-label': 'Words', oninput: function () { a.set('text', ta.value); if (a.initDimensions) a.initDimensions(); a.setCoords(); canvas.requestRenderAll(); }, onchange: changed });
        ta.value = a.text; panel.appendChild(field('Words', ta));
        var fsel = el('select', { onchange: function () { set('fontFamily', fsel.value); canvas.requestRenderAll(); changed(); } }, FONTS.map(function (f) { return el('option', { value: f, text: f, style: 'font-family:"' + f + '"' }); }));
        if (FONTS.indexOf(fam(a.fontFamily)) < 0) fsel.insertBefore(el('option', { value: a.fontFamily, text: fam(a.fontFamily) }), fsel.firstChild);
        fsel.value = FONTS.indexOf(fam(a.fontFamily)) >= 0 ? fam(a.fontFamily) : a.fontFamily;
        panel.appendChild(field('Font', fsel));
        panel.appendChild(el('div', { class: 'ed-row' }, [field('Size', num(a.fontSize * (a.scaleY || 1), 4, 2000, 1, function (v) { a.set({ fontSize: v / (a.scaleY || 1) }); })),
          field('Line gap', num(a.lineHeight || 1.16, 0.5, 3, 0.05, function (v) { a.set('lineHeight', v); })), field('Spacing', num(a.charSpacing || 0, -200, 1000, 10, function (v) { a.set('charSpacing', v); }))]));
        var w = String(a.fontWeight), bold = w === 'bold' || Number(w) >= 600;
        panel.appendChild(el('div', { class: 'admin-actions ed-toggles' }, [
          btn(bold ? 'B ✓' : 'B', function () { set('fontWeight', bold ? 'normal' : '800'); changed(); props(); }, 'Bold'),
          btn(a.fontStyle === 'italic' ? 'I ✓' : 'I', function () { set('fontStyle', a.fontStyle === 'italic' ? 'normal' : 'italic'); changed(); props(); }, 'Italic'),
          btn(a.underline ? 'U ✓' : 'U', function () { set('underline', !a.underline); changed(); props(); }, 'Underline'),
          btn('Aa→AA', function () { a.set('text', a.text.toUpperCase()); changed(); props(); canvas.requestRenderAll(); }, 'Capital letters'),
          btn('⟸', function () { set('textAlign', 'left'); changed(); canvas.requestRenderAll(); }, 'Align text left'),
          btn('⟺', function () { set('textAlign', 'center'); changed(); canvas.requestRenderAll(); }, 'Centre text'),
          btn('⟹', function () { set('textAlign', 'right'); changed(); canvas.requestRenderAll(); }, 'Align text right')
        ]));
        panel.appendChild(field('Colour', colour(a.fill, function (c) { set('fill', c); })));
        panel.appendChild(el('div', { class: 'ed-row' }, [field('Outline', colour(a.stroke || '#000000', function (c) { set('stroke', c); if (!a.strokeWidth) set('strokeWidth', Math.max(1, a.fontSize * 0.04)); set('paintFirst', 'stroke'); })),
          field('Outline width', num(a.strokeWidth || 0, 0, 200, 1, function (v) { set('strokeWidth', v); set('paintFirst', 'stroke'); }))]));
        panel.appendChild(el('div', { class: 'admin-actions' }, [btn(a.shadow ? 'Remove shadow' : 'Add shadow', function () { set('shadow', a.shadow ? null : new fabric.Shadow({ color: 'rgba(0,0,0,.45)', blur: a.fontSize * 0.15, offsetX: a.fontSize * 0.04, offsetY: a.fontSize * 0.05 })); changed(); props(); canvas.requestRenderAll(); }),
          !(a instanceof fabric.Textbox) ? btn('Wrap lines', function () { toTextbox(a); }, 'Make it a box that wraps long text') : null]));
      } else if (K === 'line') {
        panel.appendChild(field('Colour', colour(a.stroke, function (c) { set('stroke', c); })));
        panel.appendChild(field('Thickness', num(a.strokeWidth, 1, 400, 1, function (v) { set('strokeWidth', v); })));
      } else if (K === 'image') {
        if (a.ai) panel.appendChild(el('p', { class: 'admin-hint', text: '🤖 Made by AI. Check faces and hands before sending; it is recorded as AI-made.' }));
        panel.appendChild(el('div', { class: 'admin-actions' }, [
          btn('⇋ Flip', function () { set('flipX', !a.flipX); changed(); canvas.requestRenderAll(); }, 'Flip left-right'), btn('⇵ Flip', function () { set('flipY', !a.flipY); changed(); canvas.requestRenderAll(); }, 'Flip upside down'),
          btn('Fill the page', function () { var k = Math.max(S.W / a.width, S.H / a.height); a.set({ scaleX: k, scaleY: k, angle: 0, originX: 'center', originY: 'center', left: S.W / 2, top: S.H / 2 }); a.setCoords(); changed(); canvas.requestRenderAll(); }),
          btn('Rounded corners', function () { var r = Math.min(a.width, a.height) * 0.08; a.set('clipPath', a.clipPath ? null : new fabric.Rect({ width: a.width, height: a.height, rx: r, ry: r, originX: 'center', originY: 'center' })); changed(); canvas.requestRenderAll(); props(); })
        ]));
        if (!/^(logo|qr)/i.test(a.name || '') && !a.cutout) {
          var photosAll = canvas.getObjects().filter(function (x) { return x instanceof fabric.FabricImage && !/^(logo|qr)/i.test(x.name || '') && !x.cutout; });
          panel.appendChild(el('div', { class: 'admin-actions' }, [btn('✂ Cut out (remove background)', function () { cutOut([a]); }),
            photosAll.length > 1 ? btn('✂ Cut out all ' + photosAll.length + ' photos', function () { cutOut(photosAll); }) : null].filter(Boolean)));
        }
        panel.appendChild(field('Shadow', el('div', { class: 'admin-actions' }, [btn(a.shadow ? 'Remove' : 'Add', function () { set('shadow', a.shadow ? null : new fabric.Shadow({ color: 'rgba(0,0,0,.35)', blur: 40, offsetX: 0, offsetY: 18 })); changed(); props(); canvas.requestRenderAll(); })])));
      } else if (K === 'group') {
        panel.appendChild(el('div', { class: 'admin-actions' }, [btn('Ungroup (edit each part)', function () { ungroup(a); changed(); props(); })]));
      } else {
        panel.appendChild(field('Fill', colour(typeof a.fill === 'string' ? a.fill : '#E8B230', function (c) { set('fill', c); })));
        panel.appendChild(el('div', { class: 'ed-row' }, [field('Border', colour(a.stroke || '#111111', function (c) { set('stroke', c); if (!a.strokeWidth) set('strokeWidth', 6); })),
          field('Border width', num(a.strokeWidth || 0, 0, 200, 1, function (v) { set('strokeWidth', v); }))]));
        if (a.slot) panel.appendChild(el('div', { class: 'admin-actions' }, [btn('🖼 Put a picture here', function () { spotTarget = a; fileInput.click(); })].concat((o.order && (o.order.photos || []).length) ? [btn('📎 From the order', function () { spotTarget = a; orderFiles(); })] : [])));
        if (K === 'rect') panel.appendChild(field('Round corners', range(a.rx || 0, 0, Math.min(a.width, a.height) / 2, 1, function (v) { a.set({ rx: v, ry: v }); })));
        if (many) panel.appendChild(el('div', { class: 'admin-actions' }, [btn('Group', function () { var objs = canvas.getActiveObjects(); canvas.discardActiveObject(); objs.forEach(function (x) { canvas.remove(x); }); var g = new fabric.Group(objs, { name: 'Group' }); place(g); })]));
      }
      panel.appendChild(field('See-through', range(Math.round((a.opacity == null ? 1 : a.opacity) * 100), 5, 100, 1, function (v) { set('opacity', v / 100); })));
      if (!many) panel.appendChild(field('Turn (degrees)', num(a.angle || 0, -360, 360, 1, function (v) { a.rotate(v); a.setCoords(); })));
      panel.appendChild(el('h4', { text: 'Line up on the page' }));
      panel.appendChild(el('div', { class: 'admin-actions ed-toggles' }, [['⇤', 'left', 'Left edge'], ['↔', 'hcenter', 'Centre across'], ['⇥', 'right', 'Right edge'], ['⤒', 'top', 'Top edge'], ['↕', 'vcenter', 'Centre up and down'], ['⤓', 'bottom', 'Bottom edge']].map(function (x) { return btn(x[0], function () { alignTo(a, x[1]); }, x[2]); })));
      panel.appendChild(el('h4', { text: 'Layer' }));
      panel.appendChild(el('div', { class: 'admin-actions ed-toggles' }, [
        btn('⤒ Front', function () { canvas.bringObjectToFront(a); changed(); canvas.requestRenderAll(); }, 'Bring to front'), btn('↑', function () { canvas.bringObjectForward(a); changed(); canvas.requestRenderAll(); }, 'Bring forward'),
        btn('↓', function () { canvas.sendObjectBackwards(a); changed(); canvas.requestRenderAll(); }, 'Send backward'), btn('⤓ Back', function () { canvas.sendObjectToBack(a); changed(); canvas.requestRenderAll(); }, 'Send to back')]));
      panel.appendChild(el('div', { class: 'admin-actions ed-toggles' }, [
        btn('⧉ Duplicate', duplicate), !many ? btn(a.locked ? '🔓 Unlock' : '🔒 Lock', function () { lockObj(a, !a.locked); changed(); props(); }) : null,
        el('button', { class: 'admin-btn admin-btn--small ed-danger', type: 'button', text: '🗑 Delete', onclick: removeSel })]));
    }
    function pageProps() {
      panel.appendChild(el('h3', { text: 'Page' }));
      panel.appendChild(el('p', { class: 'admin-hint', text: (SIZES[S.size] ? SIZES[S.size].label + ' · ' : '') + S.W + ' × ' + S.H + ' px. Tap anything on the design to change it.' }));
      panel.appendChild(field('Background colour', colour(canvas.backgroundColor || '#FFFFFF', function (c) { canvas.backgroundColor = c; })));
      panel.appendChild(el('label', { class: 'st-check' }, [el('input', { type: 'checkbox', checked: !canvas.backgroundColor, onchange: function (e) { canvas.backgroundColor = e.target.checked ? '' : '#FFFFFF'; canvas.requestRenderAll(); changed(); props(); } }), 'See-through background (for logos: the PNG has no background)']));
      if (o.orders && o.orders.length) {
        linkSel = el('select', { onchange: function () { S.requestId = linkSel.value ? Number(linkSel.value) : null; touch(); } }, [el('option', { value: '', text: 'Not linked to an order' })].concat(o.orders.map(function (x) { return el('option', { value: String(x.id), text: x.label }); })));
        linkSel.value = S.requestId ? String(S.requestId) : '';
        panel.appendChild(field('Order', linkSel));
      } else linkSel = null;
      panel.appendChild(el('div', { class: 'admin-actions' }, [btn('Save as a new copy', function () { save(true); }), btn('My designs', function () { if (!S.dirty || confirm('Leave without saving?')) home(); })]));
      var objs = canvas.getObjects().slice().reverse();
      panel.appendChild(el('h4', { text: 'Layers (top first)' }));
      panel.appendChild(el('ol', { class: 'ed-layers' }, objs.map(function (x) {
        var label = isText(x) ? '“' + String(x.text).slice(0, 24) + '”' : x.name || x.type;
        return el('li', null, [el('button', { type: 'button', text: label + (x.locked ? ' 🔒' : ''), onclick: function () { canvas.setActiveObject(x); canvas.requestRenderAll(); props(); } })]);
      })));
      panel.appendChild(el('p', { class: 'admin-hint', text: 'Keys: Delete removes · Ctrl+Z / Ctrl+Y undo and redo · Ctrl+D duplicates · arrows nudge (Shift for bigger steps). Double-tap a word to type on the design.' }));
    }
    function opts(x, extra) { var j = x.toObject(PROPS); delete j.type; delete j.text; delete j.version; return Object.assign(j, extra || {}); }
    function toTextbox(a) {
      var tb = new fabric.Textbox(a.text, opts(a, { width: Math.max(a.width * (a.scaleX || 1), S.W * 0.3), scaleX: 1, scaleY: 1, fontSize: a.fontSize * (a.scaleY || 1) }));
      var i = canvas.getObjects().indexOf(a); quiet = true; canvas.remove(a); quiet = false; canvas.insertAt(i, tb); canvas.setActiveObject(tb); canvas.requestRenderAll(); props();
    }
    function ungroup(g) {
      var i = canvas.getObjects().indexOf(g), items = g.removeAll();
      canvas.remove(g);
      items.forEach(function (x, n) {
        if (x instanceof fabric.FabricText && !(x instanceof fabric.IText)) x = new fabric.IText(x.text, opts(x, { name: 'Text' }));
        canvas.insertAt(i + n, x); x.setCoords();
      });
      canvas.discardActiveObject(); canvas.requestRenderAll();
    }
    function lockObj(x, on) {
      x.set({ locked: on, lockMovementX: on, lockMovementY: on, lockScalingX: on, lockScalingY: on, lockRotation: on, hasControls: !on });
    }
    function alignTo(a, where) {
      var r = a.getBoundingRect(), dx = 0, dy = 0;
      if (where === 'left') dx = -r.left; if (where === 'right') dx = S.W - (r.left + r.width); if (where === 'hcenter') dx = S.W / 2 - (r.left + r.width / 2);
      if (where === 'top') dy = -r.top; if (where === 'bottom') dy = S.H - (r.top + r.height); if (where === 'vcenter') dy = S.H / 2 - (r.top + r.height / 2);
      a.set({ left: a.left + dx, top: a.top + dy }); a.setCoords(); changed(); canvas.requestRenderAll();
    }
    function duplicate() {
      var a = canvas.getActiveObject(); if (!a) return;
      a.clone(PROPS).then(function (c) {
        canvas.discardActiveObject();
        var off = Math.min(S.W, S.H) * 0.03;
        if (c instanceof fabric.ActiveSelection) { c.canvas = canvas; c.forEachObject(function (x) { canvas.add(x); }); c.set({ left: c.left + off, top: c.top + off }); c.setCoords(); canvas.setActiveObject(c); }
        else { c.set({ left: c.left + off, top: c.top + off }); if (c.locked) lockObj(c, false); canvas.add(c); canvas.setActiveObject(c); }
        canvas.requestRenderAll(); props();
      });
    }
    function removeSel() { var objs = canvas.getActiveObjects(); if (!objs.length) return; canvas.discardActiveObject(); objs.forEach(function (x) { canvas.remove(x); }); canvas.requestRenderAll(); props(); }
    function keys(e) {
      if (!canvas || !wrap.parentNode) return;
      var t = e.target, typing = /INPUT|TEXTAREA|SELECT/.test(t.tagName) || t.isContentEditable, a = canvas.getActiveObject(), editing = a && a.isEditing;
      if (typing || editing) return;
      var mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
      if (mod && k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
      else if (mod && (k === 'y' || (k === 'z' && e.shiftKey))) { e.preventDefault(); redoFn(); }
      else if (mod && k === 'd') { e.preventDefault(); duplicate(); }
      else if (mod && k === 's') { e.preventDefault(); save(false); }
      else if ((k === 'delete' || k === 'backspace') && a) { e.preventDefault(); removeSel(); }
      else if (a && /^arrow/.test(k) && !a.locked) {
        e.preventDefault(); var step = (e.shiftKey ? 20 : 2) / S.zoom;
        a.set({ left: a.left + (k === 'arrowleft' ? -step : k === 'arrowright' ? step : 0), top: a.top + (k === 'arrowup' ? -step : k === 'arrowdown' ? step : 0) }); a.setCoords(); canvas.requestRenderAll(); changed();
      }
    }

    // ----- Save and export -----
    function render(mult, fmt, q) {
      canvas.discardActiveObject(); canvas.renderAll();
      // Exactly the design's size (the screen canvas is rounded to whole pixels, so scale the last pixel back in).
      var c = canvas.toCanvasElement(mult || S.W / canvas.width, { enableRetinaScaling: false }), W = mult ? c.width : S.W, H = mult ? c.height : S.H;
      if (c.width !== W || c.height !== H || fmt === 'jpeg') {
        var e = document.createElement('canvas'); e.width = W; e.height = H; var x = e.getContext('2d');
        if (fmt === 'jpeg') { x.fillStyle = '#FFFFFF'; x.fillRect(0, 0, W, H); }
        x.drawImage(c, 0, 0, W, H); c = e;
      }
      return c.toDataURL(fmt === 'jpeg' ? 'image/jpeg' : 'image/png', q || 0.92);
    }
    function save(asNew) {
      if (!canvas) return;
      var a = canvas.getActiveObject(); if (a && a.isEditing) a.exitEditing();
      var data = json();
      var pasted = JSON.stringify(data).indexOf('"src":"data:') >= 0;
      if (pasted) { status('A picture is still uploading. Try again in a moment.', true); return; }
      status('Saving…');
      var thumb = render(Math.min(1, 360 / S.W) * S.W / canvas.width, 'jpeg', 0.7);
      return api({ action: 'editor_save', design: { id: asNew ? null : S.id, title: titleInput.value, size: S.size, width: S.W, height: S.H, data: data, thumb: thumb, request_id: S.requestId, source: S.source, versions: S.versions || [] } }).then(function (j) {
        S.id = j.design.id; S.dirty = false; mark(); status(asNew ? 'Saved as a new copy.' : 'Saved.'); if (o.onSaved) o.onSaved(j.design);
      }).catch(function (e) { status(e.message, true); });
    }
    function fileName(ext) { return (titleInput.value || 'design').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').slice(0, 60) + '.' + ext; }
    function download(url, name) { var a = el('a', { href: url, download: name }); document.body.appendChild(a); a.click(); a.remove(); }
    function exportPng() {
      status('Making the PNG…');
      setTimeout(function () { try { download(render(), fileName('png')); status('PNG downloaded (' + S.W + ' × ' + S.H + ').'); } catch (e) { status('Could not make the PNG: ' + e.message, true); } }, 30);
    }
    function exportPdf() {
      status('Making the PDF…');
      script('/assets/vendor/jspdf.umd.min.js').then(function () {
        var z = SIZES[S.size], mm = z && z.mm, w = mm ? mm[0] : S.W * 0.75, h = mm ? mm[1] : S.H * 0.75;
        var doc = new window.jspdf.jsPDF({ orientation: w > h ? 'landscape' : 'portrait', unit: mm ? 'mm' : 'pt', format: [w, h], compress: true });
        doc.addImage(render(null, 'jpeg', 0.95), 'JPEG', 0, 0, w, h, undefined, 'FAST');
        doc.save(fileName('pdf')); status('PDF downloaded' + (mm ? ' (' + mm[0] + ' × ' + mm[1] + ' mm, 300 dpi).' : '.'));
      }).catch(function (e) { status('Could not make the PDF: ' + e.message, true); });
    }
  }
  // 🎬 A design (editor format) as animation layers for assets/anim.js: the words are recorded as they're drawn, so
  // every animation style works on new designs too.
  function animLayers(data, W, H, w) {
    return script('/assets/vendor/fabric.min.js').then(fontsReady).then(function () {
      var h = Math.round(w * H / W), cv = document.createElement('canvas');
      var sc = new fabric.StaticCanvas(cv, { width: w, height: h, renderOnAddRemove: false, enableRetinaScaling: false });
      return sc.loadFromJSON(JSON.parse(JSON.stringify(data))).then(function () {
        sc.getObjects().forEach(function (x) { x.objectCaching = false; });
        sc.setZoom(w / W);
        var bg = typeof sc.backgroundColor === 'string' && sc.backgroundColor ? sc.backgroundColor : '#FFFFFF';
        var L = window.SirAnim.layersFrom(w, h, function (c) { sc.renderCanvas(c, sc.getObjects()); }, bg);
        sc.dispose(); return L;
      });
    });
  }
  // A design as a JPEG (base64, no prefix) for sending: the longest side maxSide; a card's back goes under its front.
  function trimAlpha(cv) {
    var d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data, x0 = cv.width, y0 = cv.height, x1 = -1, y1 = -1;
    for (var y = 0; y < cv.height; y++) for (var x = 0; x < cv.width; x++) if (d[(y * cv.width + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < 0) return cv;
    var pad = Math.round(Math.max(x1 - x0, y1 - y0) * 0.04), w = x1 - x0 + 1 + pad * 2, h = y1 - y0 + 1 + pad * 2, out = document.createElement('canvas');
    out.width = w; out.height = h; out.getContext('2d').drawImage(cv, x0 - pad, y0 - pad, w, h, 0, 0, w, h); return out;
  }
  // opts.transparent: a see-through PNG without the page colour (for a logo used on other designs).
  function renderImage(data, W, H, maxSide, back, opts) {
    opts = opts || {};
    return script('/assets/vendor/fabric.min.js').then(fontsReady).then(function () {
      var k = Math.min(1, (maxSide || 1600) / Math.max(W, H)), w = Math.round(W * k), h = Math.round(H * k);
      function one(d) {
        var sc = new fabric.StaticCanvas(document.createElement('canvas'), { width: w, height: h, renderOnAddRemove: false, enableRetinaScaling: false });
        return sc.loadFromJSON(JSON.parse(JSON.stringify(d))).then(function () {
          if (opts.transparent) { sc.backgroundColor = ''; sc.getObjects().filter(function (x) { return x.name === 'Background'; }).forEach(function (x) { sc.remove(x); }); }
          sc.setZoom(k); sc.renderAll(); var c = sc.toCanvasElement(); sc.dispose(); return c;
        });
      }
      return Promise.all([one(data), back ? one(back) : null]).then(function (cs) {
        var gap = cs[1] ? Math.round(h * 0.06) : 0, out = document.createElement('canvas'); out.width = w; out.height = h * (cs[1] ? 2 : 1) + gap;
        var x = out.getContext('2d'); if (!opts.transparent) { x.fillStyle = '#FFFFFF'; x.fillRect(0, 0, out.width, out.height); } x.drawImage(cs[0], 0, 0); if (cs[1]) x.drawImage(cs[1], 0, h + gap);
        if (opts.transparent) out = trimAlpha(out); // the empty space around a logo is cut away so it fills its spot
        return opts.transparent ? out.toDataURL('image/png').split(',')[1] : out.toDataURL('image/jpeg', 0.9).split(',')[1];
      });
    });
  }
  /** Measures a design as the editor really draws it: each object's box (canvas units), with its name, slot and role. */
  function measureDesign(data) {
    return script('/assets/vendor/fabric.min.js').then(fontsReady).then(function () {
      var sc = new fabric.StaticCanvas(document.createElement('canvas'), { width: 10, height: 10, renderOnAddRemove: false, enableRetinaScaling: false });
      return sc.loadFromJSON(JSON.parse(JSON.stringify(data))).then(function () {
        var out = sc.getObjects().map(function (o) { if (o.initDimensions) o.initDimensions(); o.setCoords(); var r = o.getBoundingRect(), ink = null;
          // Text: where its letters really are (a centred line is narrower than its box).
          if (o.text && o._textLines && o.getLineWidth) { var lw = 0; for (var li = 0; li < o._textLines.length; li++) lw = Math.max(lw, o.getLineWidth(li)); lw *= o.scaleX || 1; var al = o.textAlign || 'left', x0 = al === 'center' || al === 'justify-center' ? r.left + (r.width - lw) / 2 : al === 'right' ? r.left + r.width - lw : r.left; ink = { left: x0, right: x0 + lw }; }
          return { name: o.name || '', type: o.type || '', slot: o.slot || 0, role: o.sirRole || '', text: !!o.text, ink: ink, rect: { left: r.left, top: r.top, width: r.width, height: r.height } }; });
        sc.dispose(); return out;
      });
    });
  }
  // 📱 The same design re-laid out for the tall 9:16 screen (WhatsApp status, Stories), the way a designer would:
  // nothing new is added and nothing is cut. The extra height goes to the photos (taller cells, still cropped to fill)
  // and to the space between the text blocks; the contact bar and anything at the bottom stay at the bottom;
  // backgrounds and full-height panels stretch. Text keeps its size. Returns { data, width, height } or null.
  function toStatus(data, ratio, shrink) {
    var d = JSON.parse(JSON.stringify(data || {})), objs = d.objects || [];
    var bg = objs.filter(function (o) { return o.name === 'Background'; })[0] || objs[0]; if (!bg) return null;
    // Photos already placed in the design go back to being photo spots, so they can grow and be re-cropped to fill.
    objs.forEach(function (o, i) {
      if (!((o.type === 'Image' || o.type === 'image') && o.src && !/logo|qr|background/i.test(o.name || ''))) return;
      var bw = (o.width || 0) * (o.scaleX || 1), bh = (o.height || 0) * (o.scaleY || 1), cx = o.originX === 'center' ? o.left : o.left + bw / 2, cy = o.originY === 'center' ? o.top : o.top + bh / 2;
      var shape = o.clipPath ? (/circle/i.test(o.clipPath.type || '') ? 'circle' : 'rounded') : 'rect';
      objs[i] = { type: 'Rect', name: o.name || 'Photo', left: cx - bw / 2, top: cy - bh / 2, width: bw, height: bh, fill: '#D9DEE7', strokeWidth: 0, originX: 'left', originY: 'top', opacity: o.opacity == null ? 1 : o.opacity, angle: o.angle || 0, slot: { url: o.src, shape: shape, focus: o.focus || null, as: o.name || null } };
    });
    var W = Math.round((bg.width || 0) * (bg.scaleX || 1)), H0 = Math.round((bg.height || 0) * (bg.scaleY || 1)); if (!W || !H0) return null;
    // ratio: height ÷ width of the new shape (16/9 for status). shrink: a shorter shape (a 4:5 post made square) takes
    // the height from the photos and the space between blocks the same way, only when there are photos to give it.
    var H = Math.round(W * (ratio || 16 / 9)), extra = H - H0;
    if (shrink && extra < 0) { if (!objs.some(function (o) { return (o.slot || o.type === 'Image' || o.type === 'image') && !/logo|qr|background/i.test(o.name || ''); })) return null; }
    else if (extra <= W * 0.02) return { data: d, width: W, height: H0 };
    function hOf(o) { return (o.height || 0) * (o.scaleY || 1); }
    function topOf(o) { return (o.originY === 'center' ? (o.top || 0) - hOf(o) / 2 : o.top || 0); }
    var isPhoto = function (o) { return (o.slot || o.type === 'Image' || o.type === 'image') && !/logo|qr|background/i.test(o.name || ''); };
    var photos = objs.filter(isPhoto);
    // Bottom-anchored: the contact bar and anything starting in the last 16% of the page.
    var bottomStart = H0 * 0.84;
    objs.forEach(function (o) { if (o !== bg && /contact|phone/i.test(o.name || '') && topOf(o) > H0 * 0.6) bottomStart = Math.min(bottomStart, topOf(o)); });
    var P0 = photos.length ? Math.min.apply(null, photos.map(topOf)) : null, P1 = photos.length ? Math.max.apply(null, photos.map(function (o) { return topOf(o) + hOf(o); })) : null;
    var pts = [[0, 0]];
    if (photos.length && P1 <= bottomStart) { var ex = Math.round(extra * 0.55); pts.push([P0, P0], [P1, P1 + ex]); }
    pts.push([bottomStart, bottomStart + extra], [H0, H]);
    function f(y) { for (var i = 1; i < pts.length; i++) { var a = pts[i - 1], b = pts[i]; if (y <= b[0]) return b[0] === a[0] ? b[1] : a[1] + (y - a[0]) * (b[1] - a[1]) / (b[0] - a[0]); } return y + extra; }
    objs.forEach(function (o) {
      if (o === bg) { o.height = H / (o.scaleY || 1); return; }
      var t = topOf(o), h = hOf(o), b = t + h;
      // Photos and panels (rectangles) stretch with the space they cover; text, circles and shapes keep their size.
      var stretch = isPhoto(o) || (o.type === 'Rect' && !/line|pill|contact/i.test(o.name || '') && h > H0 * 0.05);
      if (stretch) { var nt = f(t), nb = f(b); o.height = Math.max(1, (nb - nt) / (o.scaleY || 1)); o.top = o.originY === 'center' ? nt + (nb - nt) / 2 : nt; }
      else { var dy = f(t + h / 2) - (t + h / 2); o.top = (o.top || 0) + dy; }
      if (o.clipPath && stretch && o.clipPath.height) o.clipPath.height = o.height;
    });
    d.width = W; d.height = H;
    return { data: d, width: W, height: H };
  }
  // 📱 The tall version, ready to use: re-laid out (toStatus) and every photo cropped again to fill its taller spot
  // (keeping the part of the photo that matters in view). Resolves with { data, width, height }.
  function statusDesign(data) { return filledDesign(toStatus(data)); }
  /** The same design re-laid for another shape (e.g. square 1:1 from a 4:5 post), or null when it can't be done well. */
  function shapeDesign(data, ratio) { return filledDesign(toStatus(data, ratio, true)); }
  // Photo spots in a design filled with their photos (cropped to fill, focus kept). st: { data, width, height }.
  function filledDesign(st) {
    if (!st) return Promise.resolve(null);
    return script('/assets/vendor/fabric.min.js').then(fontsReady).then(function () {
      var c = new fabric.StaticCanvas(document.createElement('canvas'), { width: st.width, height: st.height, renderOnAddRemove: false, enableRetinaScaling: false });
      return c.loadFromJSON(st.data).then(function () {
        return Promise.all(c.getObjects().filter(function (r) { return r.slot && r.slot.url; }).map(function (r) {
          return fabric.FabricImage.fromURL(local(r.slot.url), { crossOrigin: 'anonymous' }).then(function (img) {
            if (!img.width) return;
            var bw = r.width * (r.scaleX || 1), bh = r.height * (r.scaleY || 1), k = Math.max(bw / img.width, bh / img.height), cw = bw / k, ch = bh / k;
            var f = r.slot.focus || {}, fx = f.x == null ? 0.5 : f.x, fy = f.y == null ? 0.5 : f.y;
            var cxp = Math.max(0, Math.min(img.width - cw, fx * img.width - cw / 2)), cyp = Math.max(0, Math.min(img.height - ch, fy * img.height - ch * (f.face ? 0.4 : 0.5)));
            var ctr = r.getCenterPoint(), m = Math.min(cw, ch);
            img.set({ cropX: cxp, cropY: cyp, width: cw, height: ch, originX: 'center', originY: 'center', left: ctr.x, top: ctr.y, scaleX: k, scaleY: k, angle: r.angle || 0, opacity: r.opacity == null ? 1 : r.opacity, name: r.slot.as || 'Photo', focus: r.slot.focus || null });
            if (r.slot.shape === 'circle') img.set('clipPath', new fabric.Circle({ radius: m / 2, originX: 'center', originY: 'center' }));
            if (r.slot.shape === 'rounded') img.set('clipPath', new fabric.Rect({ width: cw, height: ch, rx: m * 0.08, ry: m * 0.08, originX: 'center', originY: 'center' }));
            var i = c.getObjects().indexOf(r); c.remove(r); c.insertAt(i, img);
          }).catch(function () {});
        }));
      }).then(function () { var out = { data: c.toObject(PROPS), width: st.width, height: st.height }; out.data.width = st.width; out.data.height = st.height; c.dispose(); return out; });
    });
  }
  window.SirEditor = { open: open, SIZES: SIZES, FONTS: FONTS, animLayers: animLayers, renderImage: renderImage, measureDesign: measureDesign, focusOf: focusOf, toStatus: toStatus, statusDesign: statusDesign, shapeDesign: shapeDesign, filledDesign: filledDesign };
})();
