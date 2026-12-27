// 🎬 Animation styles (Phase 9): any design can use any style. A style is DATA (where each part starts, how big,
// how see-through, how it eases in, an optional wipe or typewriter), so new styles are added in Admin → Settings →
// Order desk → Animation styles without changing code. The same engine draws the live previews (customer and
// admin) and the frames that are recorded for the video export.
//   SirAnim.styles()               → the styles that are on (built-ins + yours)
//   SirAnim.frame(ctx, W, H, layers, settings, t)   draws one moment (t seconds)
//   SirAnim.preview(canvas, layers, settings)        loops a live preview; returns { stop() }
//   layers = { picture: canvas (design without words), texts: [text records] } or { flat: canvas } (a finished picture)
(function () {
  'use strict';
  var BUILT_IN = [
    { id: 'none', label: 'None (still)', from: {} },
    { id: 'fade', label: 'Fade', from: { alpha: 0 }, ease: 'smooth' },
    { id: 'slide-left', label: 'Slide from left', from: { x: -1, alpha: 0 }, ease: 'out' },
    { id: 'slide-right', label: 'Slide from right', from: { x: 1, alpha: 0 }, ease: 'out' },
    { id: 'slide-bottom', label: 'Slide from bottom', from: { y: 1, alpha: 0 }, ease: 'out' },
    { id: 'zoom-in', label: 'Zoom in', from: { scale: 0.6, alpha: 0 }, ease: 'out' },
    { id: 'bounce', label: 'Bounce', from: { y: -0.6 }, ease: 'bounce', dur: 1 },
    { id: 'pop-in', label: 'Pop-in', from: { scale: 0.2, alpha: 0 }, ease: 'back' },
    { id: 'typewriter', label: 'Typewriter text', from: { alpha: 0 }, ease: 'smooth', type: 'typewriter', dur: 1.6 },
    { id: 'wipe', label: 'Reveal wipe', from: {}, wipe: 'left', ease: 'smooth' },
  ];
  var custom = [], off = {};
  // Suggestions by kind of business: the customer's choice always wins.
  var SUGGEST = [[/cake|bak|pastr|chin|party|birthday|kids|toy|sweet|snack/i, 'bounce'], [/clinic|hospital|pharm|health|law|church|mosque|school|bank|insur|consult/i, 'fade'],
    [/fashion|boutique|salon|hair|beauty|makeup|wig|spa|jewel/i, 'wipe'], [/food|restaurant|kitchen|chops|grill|catering|drink|zobo/i, 'slide-bottom'],
    [/tech|phone|gadget|computer|software|digital|print/i, 'typewriter'], [/sale|discount|promo|offer|deal/i, 'pop-in']];
  // "design": the video takes the design's own shape (an A4 or 4:5 flyer stays that shape: no empty bands, like any
  // flyer people post). Its size is set when a design is animated (setDesignShape).
  var FORMATS = { design: { w: 1080, h: 1350, label: 'Same shape as the design (no empty space)' }, story: { w: 1080, h: 1920, label: 'Vertical 9:16 (TikTok, WhatsApp status)' }, square: { w: 1080, h: 1080, label: 'Square 1:1 (Instagram)' }, portrait: { w: 1080, h: 1350, label: 'Portrait 4:5 (Instagram, Facebook feed)' }, wide: { w: 1920, h: 1080, label: 'Horizontal 16:9' } };
  var DEFAULTS = { style: 'slide-bottom', speed: 1, first: 'picture', gap: 0.3, loop: true, format: 'design', length: 10 };
  function setDesignShape(w, h) { if (!(w > 0 && h > 0)) return; var W = 1080, H = Math.round(W * h / w / 2) * 2; if (H > 1920) { H = 1920; W = Math.round(H * w / h / 2) * 2; } FORMATS.design.w = W; FORMATS.design.h = H; }

  function setStyles(list, offMap) { custom = (list || []).filter(function (s) { return s && s.id && s.label; }); off = offMap || {}; }
  function all() { return BUILT_IN.concat(custom.filter(function (c) { return !BUILT_IN.some(function (b) { return b.id === c.id; }); })); }
  function styles() { return all().filter(function (s) { return !off[s.id] || s.id === 'none'; }); }
  function byId(id) { return all().filter(function (s) { return s.id === id; })[0] || BUILT_IN[0]; }
  function suggest(text) { for (var i = 0; i < SUGGEST.length; i++) if (SUGGEST[i][0].test(text || '')) return SUGGEST[i][1]; return DEFAULTS.style; }
  function clean(s) {
    s = s || {}; var n = function (v, lo, hi, d) { v = Number(v); return isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d; };
    return { style: byId(s.style).id === s.style ? s.style : DEFAULTS.style, speed: n(s.speed, 0.5, 2, 1), first: s.first === 'text' ? 'text' : 'picture', gap: n(s.gap, 0, 2, DEFAULTS.gap),
      loop: s.loop !== false, format: FORMATS[s.format] ? s.format : DEFAULTS.format, length: n(s.length, 3, 30, DEFAULTS.length) };
  }

  // ---------- easing ----------
  var EASE = {
    smooth: function (x) { return x * x * (3 - 2 * x); },
    out: function (x) { return 1 - Math.pow(1 - x, 3); },
    back: function (x) { var c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); },
    bounce: function (x) { var n = 7.5625, d = 2.75; if (x < 1 / d) return n * x * x; if (x < 2 / d) return n * (x -= 1.5 / d) * x + 0.75; if (x < 2.5 / d) return n * (x -= 2.25 / d) * x + 0.9375; return n * (x -= 2.625 / d) * x + 0.984375; },
    linear: function (x) { return x; },
  };

  // When each part enters (seconds), for these settings: [picture, text].
  function timing(st) {
    var S = byId(st.style), d = (S.dur || 0.8) / st.speed, a = 0.15, b = a + d * 0.6 + st.gap;
    return st.first === 'text' ? { text: a, picture: b, dur: d, end: b + d } : { picture: a, text: b, dur: d, end: b + d };
  }

  // ---------- drawing ----------
  function drawRecord(c, r, upto) {
    c.save();
    c.setTransform(r.m[0], r.m[1], r.m[2], r.m[3], r.m[4], r.m[5]);
    c.font = r.font; c.textAlign = r.align || 'left'; c.textBaseline = r.base || 'alphabetic'; c.globalAlpha *= r.alpha == null ? 1 : r.alpha;
    if (r.shadow) { c.shadowColor = r.shadow.c; c.shadowBlur = r.shadow.b; c.shadowOffsetX = r.shadow.x; c.shadowOffsetY = r.shadow.y; }
    var txt = upto == null ? r.text : r.text.slice(0, upto);
    if (r.stroke) { c.strokeStyle = r.stroke; c.lineWidth = r.lw || 1; r.maxW ? c.strokeText(txt, r.x, r.y, r.maxW) : c.strokeText(txt, r.x, r.y); }
    if (r.fill) { c.fillStyle = r.fill; r.maxW ? c.fillText(txt, r.x, r.y, r.maxW) : c.fillText(txt, r.x, r.y); }
    c.restore();
  }
  // Draws a part (a canvas, or the text records) at progress p (0 → 1) for style S into the box (x, y, w, h).
  function part(c, box, p, S, src, srcW, srcH, isText) {
    var f = S.from || {}, e = (EASE[S.ease] || EASE.out)(Math.max(0, Math.min(1, p)));
    if (p <= 0 && (f.alpha === 0 || f.x || f.y || f.scale != null || S.wipe || S.type)) return;
    var alpha = f.alpha == null ? 1 : f.alpha + (1 - f.alpha) * Math.min(1, p * 1.4);
    var scale = f.scale == null ? 1 : f.scale + (1 - f.scale) * e;
    var dx = (f.x || 0) * box.w * (1 - e), dy = (f.y || 0) * box.h * (1 - e);
    c.save();
    c.globalAlpha = Math.max(0, Math.min(1, alpha));
    if (S.wipe && p < 1) { c.beginPath(); var ww = box.w * e; if (S.wipe === 'right') c.rect(box.x + box.w - ww, box.y, ww, box.h); else if (S.wipe === 'down') c.rect(box.x, box.y, box.w, box.h * e); else c.rect(box.x, box.y, ww, box.h); c.clip(); }
    c.translate(box.x + box.w / 2 + dx, box.y + box.h / 2 + dy); c.scale(scale, scale); c.translate(-box.w / 2, -box.h / 2);
    if (isText) {
      c.scale(box.w / srcW, box.h / srcH);
      var base = c.getTransform(), recs = src, total = 0, i;
      for (i = 0; i < recs.length; i++) total += recs[i].text.length;
      var shown = S.type === 'typewriter' && p < 1 ? Math.floor(total * Math.max(0, p)) : Infinity;
      for (i = 0; i < recs.length && shown > 0; i++) {
        var r = recs[i], m = new DOMMatrix([r.m[0], r.m[1], r.m[2], r.m[3], r.m[4], r.m[5]]), mm = base.multiply(m);
        drawRecord(c, { text: r.text, x: r.x, y: r.y, maxW: r.maxW, m: [mm.a, mm.b, mm.c, mm.d, mm.e, mm.f], font: r.font, align: r.align, base: r.base, alpha: r.alpha, fill: r.fill, stroke: r.stroke, lw: r.lw, shadow: r.shadow }, Math.min(r.text.length, shown));
        shown -= r.text.length;
      }
    } else c.drawImage(src, 0, 0, box.w, box.h);
    c.restore();
  }
  // Where the design sits in the chosen format: fills it when the shapes match, otherwise centred on a soft backdrop.
  function fitBox(W, H, aw, ah) { var k = Math.min(W / aw, H / ah), w = aw * k, h = ah * k; return { x: (W - w) / 2, y: (H - h) / 2, w: w, h: h }; }
  // The space around a design of another shape takes the design's own edge colour (clean, no blurry photo bands).
  var edgeCache = typeof WeakMap === 'function' ? new WeakMap() : null;
  function backdrop(c, W, H, src, bg) {
    var col = bg || '#13254F';
    if (src && src.width) {
      var hit = edgeCache && edgeCache.get(src);
      if (!hit) { try { var T = document.createElement('canvas'); T.width = src.width; T.height = src.height; var x = T.getContext('2d'); x.drawImage(src, 0, 0);
        var r = 0, g = 0, b = 0; [[2, 2], [src.width - 3, 2], [2, src.height - 3], [src.width - 3, src.height - 3]].forEach(function (p) { var d = x.getImageData(p[0], p[1], 1, 1).data; r += d[0]; g += d[1]; b += d[2]; });
        hit = 'rgb(' + Math.round(r / 4) + ',' + Math.round(g / 4) + ',' + Math.round(b / 4) + ')'; if (edgeCache) edgeCache.set(src, hit); } catch (e) { hit = null; } }
      if (hit) col = hit;
    }
    c.fillStyle = col; c.fillRect(0, 0, W, H);
  }
  /** One frame. t in seconds. */
  function frame(c, W, H, layers, st, t) {
    st = clean(st); var S = byId(st.style), T = timing(st);
    var src = layers.picture || layers.flat, aw = layers.w || (src && src.width) || W, ah = layers.h || (src && src.height) || H;
    var box = fitBox(W, H, aw, ah);
    if (Math.abs(box.w - W) > 2 || Math.abs(box.h - H) > 2) backdrop(c, W, H, layers.full || src, layers.bg); else { c.fillStyle = layers.bg || '#13254F'; c.fillRect(0, 0, W, H); }
    var textDur = S.type === 'typewriter' ? T.dur * 1.6 : T.dur, endAll = Math.max(T.picture + T.dur, T.text + textDur);
    // A finished picture shown in bands (top to bottom), each one coming in after the one above: like the real video,
    // where the parts arrive one after another instead of all together.
    var bands = layers.flat ? Math.max(1, Math.min(6, layers.bands || 1)) : 1, step = Math.max(0.25, Math.min(0.6, T.dur * 0.55 + st.gap * 0.3));
    if (bands > 1) endAll = T.picture + (bands - 1) * step + T.dur;
    // A short video still ends with everything in place: the entrances speed up to finish by 85% of the length.
    if (!st.loop && endAll > st.length * 0.85) t = t * endAll / (st.length * 0.85);
    var loopT = st.loop ? t % Math.max(endAll + 2.5, 4) : t; // previews repeat; the video plays once then holds
    var still = S.id === 'none';
    if (layers.flat && bands > 1) {
      var fsb = S.type === 'typewriter' ? byId('wipe') : S;
      for (var k = 0; k < bands; k++) {
        var y0 = Math.floor(box.y + (box.h * k) / bands), y1 = Math.ceil(box.y + (box.h * (k + 1)) / bands);
        c.save(); c.beginPath(); c.rect(0, y0, W, y1 - y0); c.clip();
        part(c, box, still ? 1 : (loopT - T.picture - k * step) / T.dur, fsb, layers.flat, aw, ah, false);
        c.restore();
      }
    } else if (layers.flat) {
      var fs = S.type === 'typewriter' ? byId('wipe') : S;
      part(c, box, still ? 1 : (loopT - T.picture) / T.dur, fs, layers.flat, aw, ah, false);
    } else {
      part(c, box, still ? 1 : (loopT - T.picture) / T.dur, S.type === 'typewriter' ? byId('fade') : S, layers.picture, aw, ah, false);
      if (layers.texts && layers.texts.length) part(c, box, still ? 1 : (loopT - T.text) / textDur, S, layers.texts, aw, ah, true);
    }
  }
  /** Loops a live preview on a canvas until stop(). Pauses when the canvas is off screen. */
  function preview(cv, layers, st) {
    var c = cv.getContext('2d'), t0 = performance.now(), on = true, raf = 0;
    st = Object.assign(clean(st), { loop: true });
    var gone = 0; // stops by itself a few seconds after its canvas leaves the page
    (function tick() { if (!on) return; if (cv.isConnected === false) { if (++gone > 180) { on = false; return; } } else { gone = 0; frame(c, cv.width, cv.height, layers, st, (performance.now() - t0) / 1000); } raf = requestAnimationFrame(tick); })();
    return { stop: function () { on = false; cancelAnimationFrame(raf); }, restart: function () { t0 = performance.now(); } };
  }
  /** Layers from a drawing function that paints the whole design on a 2D context (words recorded, not painted). */
  function layersFrom(w, h, paint, bg) {
    var pic = document.createElement('canvas'); pic.width = w; pic.height = h;
    var texts = [], pf = CanvasRenderingContext2D.prototype, oF = pf.fillText, oS = pf.strokeText;
    var grab = function (kind) { return function (txt, x, y, maxW) {
      if (this.canvas !== pic || (kind === 'fill' ? typeof this.fillStyle : typeof this.strokeStyle) !== 'string') return (kind === 'fill' ? oF : oS).apply(this, arguments); // gradient words stay painted
      var m = this.getTransform(), last = texts[texts.length - 1];
      var rec = { text: String(txt), x: x, y: y, maxW: maxW, m: [m.a, m.b, m.c, m.d, m.e, m.f], font: this.font, align: this.textAlign, base: this.textBaseline, alpha: this.globalAlpha,
        fill: kind === 'fill' && typeof this.fillStyle === 'string' ? this.fillStyle : null, stroke: kind === 'stroke' && typeof this.strokeStyle === 'string' ? this.strokeStyle : null, lw: this.lineWidth,
        shadow: this.shadowBlur ? { c: this.shadowColor, b: this.shadowBlur, x: this.shadowOffsetX, y: this.shadowOffsetY } : null };
      if (last && last.text === rec.text && last.x === x && last.y === y && String(last.m) === String(rec.m)) { if (rec.fill) last.fill = rec.fill; if (rec.stroke) { last.stroke = rec.stroke; last.lw = rec.lw; } return; }
      texts.push(rec);
    }; };
    pf.fillText = grab('fill'); pf.strokeText = grab('stroke');
    try { paint(pic.getContext('2d')); } finally { pf.fillText = oF; pf.strokeText = oS; }
    return { picture: pic, texts: texts, w: w, h: h, bg: bg };
  }

  window.SirAnim = { setDesignShape: setDesignShape, styles: styles, all: all, byId: byId, setStyles: setStyles, suggest: suggest, clean: clean, frame: frame, preview: preview, layersFrom: layersFrom, timing: timing, FORMATS: FORMATS, DEFAULTS: DEFAULTS, BUILT_IN: BUILT_IN };
})();
