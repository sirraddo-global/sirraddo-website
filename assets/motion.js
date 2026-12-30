// 🎞 Motion (Phase 16): animation for ANY design, element by element.
// A design made in our studio or editor is a list of parts (photos, words, logo, shapes, badges). Each part becomes its
// own picture, drawn once at full size; parts that don't move are drawn together and stay pixel-identical in every
// frame. Each moving part gets an entrance (fade, slide, pop, zoom, reveal, typewriter…) with its own start, length
// and easing, then an optional gentle loop (Ken Burns zoom/pan, shine, glow, pulse, float, sway, shimmer, rotate,
// steam). Whole-design effects (confetti, sparkles, snow, hearts, balloons, light flash) stay off the words.
// Phone numbers, prices, dates and addresses only fade/slide in, then never move again.
//
//   SirMotion.classify(objects, W, H)       → elements (type, box, protected…)   [also works in Node, for tests]
//   SirMotion.makePlan(elements, opts)      → a plan with suggestions; SirMotion.cleanPlan(plan, elements)
//   SirMotion.state(elPlan, t, movement)    → { dx, dy, scale, alpha, rot, reveal, … } for one part at t seconds
//   SirMotion.build(data, W, H, { res })    → Promise<scene> (browser: each part drawn once with the editor's engine)
//   SirMotion.frame(ctx, OW, OH, scene, plan, t) draws one moment; SirMotion.preview(canvas, scene, plan) loops it.
(function (root) {
  'use strict';

  // ---------- the effects library (data; your own are added in admin later) ----------
  var ENTER = {
    none: { label: 'Already there' },
    fade: { label: 'Fade in', alpha: 0 },
    'slide-up': { label: 'Slide up', dy: 0.25, alpha: 0 },
    'slide-down': { label: 'Slide down', dy: -0.25, alpha: 0 },
    'slide-left': { label: 'Slide in from the right', dx: 0.3, alpha: 0 },
    'slide-right': { label: 'Slide in from the left', dx: -0.3, alpha: 0 },
    pop: { label: 'Pop in', scale: 0.3, alpha: 0, ease: 'back' },
    zoom: { label: 'Zoom in', scale: 0.85, alpha: 0 },
    drop: { label: 'Drop in', dy: -0.6, ease: 'bounce' },
    reveal: { label: 'Reveal (wipe)', reveal: true },
    typewriter: { label: 'Typewriter (headlines)', reveal: true, steps: true, textOnly: true },
  };
  var LOOP = {
    none: { label: 'Stay still' },
    'zoom-out': { label: 'Slow zoom out (Ken Burns)', photo: true },
    'zoom-in': { label: 'Slow zoom in (Ken Burns)', photo: true },
    pan: { label: 'Slow pan', photo: true },
    shine: { label: 'Shine sweep' },
    glow: { label: 'Soft glow' },
    pulse: { label: 'Pulse' },
    float: { label: 'Float' },
    sway: { label: 'Sway' },
    shimmer: { label: 'Shimmer' },
    rotate: { label: 'Slow rotate' },
    drift: { label: 'Drift' },
    steam: { label: 'Steam rising (food, drinks)' },
    sparkle: { label: 'Sparkle on it' },
  };
  var OVERLAY = { none: 'None', confetti: 'Confetti', sparkles: 'Sparkles', snow: 'Snow', hearts: 'Floating hearts', balloons: 'Balloons', flash: 'Light flash' };
  var EASE = {
    linear: function (x) { return x; },
    smooth: function (x) { return x * x * (3 - 2 * x); },
    out: function (x) { return 1 - Math.pow(1 - x, 3); },
    in: function (x) { return x * x * x; },
    back: function (x) { var c = 1.70158, d = c + 1; return 1 + d * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); },
    bounce: function (x) { var n = 7.5625, d = 2.75; if (x < 1 / d) return n * x * x; if (x < 2 / d) return n * (x -= 1.5 / d) * x + 0.75; if (x < 2.5 / d) return n * (x -= 2.25 / d) * x + 0.9375; return n * (x -= 2.625 / d) * x + 0.984375; },
  };

  // ---------- what each part is ----------
  var PHONE = /(\+?234|\b0)[789][01]\d[\s-]?\d{3}[\s-]?\d{4}|\b0\d{10}\b/, PRICE = /₦\s?\d|\bN\d{1,3}(,\d{3})+|\d+\s?(k|naira)\b|\d+\s?%/i;
  var DATE = /\b(\d{1,2}(st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*|(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2}|\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}|(mon|tues?|wed(nes)?|thu(rs)?|fri|sat(ur)?|sun)(day)?\b|\d{1,2}(:\d{2})?\s?(am|pm))/i;
  var ADDRESS = /\b(street|st\.|road|rd\.|close|avenue|ave\.|layout|estate|junction|opposite|beside|plaza|ibadan|lagos|abuja|nationwide)\b|@[\w.]+|www\.|\.com|\.ng\b/i;
  function isText(o) { return /text/i.test(String(o.type || '')); }
  function boxOf(o) {
    var w = (o.width || 0) * Math.abs(o.scaleX || 1), h = (o.height || 0) * Math.abs(o.scaleY || 1);
    if (o.type === 'Circle' || o.type === 'circle') { w = h = (o.radius || 0) * 2 * Math.abs(o.scaleX || 1); }
    if (isText(o) && !h) h = (o.fontSize || 20) * (o.lineHeight || 1.16) * Math.max(1, String(o.text || '').split('\n').length) * Math.abs(o.scaleY || 1);
    var x = o.originX === 'center' ? o.left - w / 2 : o.originX === 'right' ? o.left - w : o.left;
    var y = o.originY === 'center' ? o.top - h / 2 : o.originY === 'bottom' ? o.top - h : o.top;
    return { x: x || 0, y: y || 0, w: w || 0, h: h || 0 };
  }
  /** The parts of a design and what kind each is. Hidden parts are left out. */
  function classify(objects, W, H) {
    var els = [], maxText = 0;
    (objects || []).forEach(function (o) { if (isText(o) && (o.fontSize || 0) > maxText) maxText = o.fontSize || 0; });
    (objects || []).forEach(function (o, i) {
      if (!o || o.visible === false) return;
      var name = String(o.name || ''), b = boxOf(o), area = (b.w * b.h) / (W * H), type, label = name;
      if (isText(o)) {
        var t = String(o.text || '');
        var prot = PHONE.test(t) ? 'phone' : PRICE.test(t) ? 'price' : DATE.test(t) ? 'date' : ADDRESS.test(t) ? 'address' : '';
        type = prot ? 'protected' : (o.fontSize || 0) >= maxText * 0.95 ? 'headline' : 'text';
        label = t.replace(/\s+/g, ' ').slice(0, 40);
        return els.push({ i: i, type: type, kind: prot || type, name: name, label: label, box: b, text: t, fontSize: o.fontSize || 0 });
      }
      if (/^(background|card|panel|frame|border)$/i.test(name) || area > 0.6) type = 'background';
      else if (/^QR/i.test(name)) type = 'qr';
      else if (/logo|initials|mark/i.test(name)) type = 'logo';
      else if (/^photo (frame|ring|shade)/i.test(name)) type = 'shape'; // decorations around a photo
      else if (/image/i.test(String(o.type)) || /^photo( spot| \d+)?$/i.test(name)) type = 'photo';
      else if (/badge|burst|pill|sticker|seal|offer|price/i.test(name)) type = 'badge';
      else type = 'shape';
      var subject = (o.slot && o.slot.label) || o.subject || ''; // filled in by picture labelling (person, food, product, place…)
      els.push({ i: i, type: type, kind: type === 'photo' ? photoKind(subject, name) : type, name: name, label: label || type, box: b, subject: subject });
    });
    return els;
  }
  function photoKind(subject, name) {
    var s = (subject + ' ' + name).toLowerCase();
    if (/person|people|face|portrait|celebrant|couple|bride|groom|man|woman|child/.test(s)) return 'person';
    if (/cake|food|chops|chinchin|pastry|meal|rice|drink|juice|zobo|coffee|tea|soup/.test(s)) return 'food';
    if (/house|property|land|shop front|building|hall|venue|room|estate|place/.test(s)) return 'place';
    if (/product|bottle|perfume|phone|shoe|bag|cloth|dress|wig|hair/.test(s)) return 'product';
    return 'photo';
  }

  // ---------- suggestions ----------
  // What suits each kind of part (the first one is used; the rest are offered in the menu).
  var SUGGEST = {
    person: { enter: ['fade', 'zoom'], loop: ['zoom-out', 'zoom-in', 'pan'] },
    food: { enter: ['zoom', 'fade'], loop: ['zoom-in', 'shine', 'steam', 'sparkle', 'glow'] },
    product: { enter: ['pop', 'zoom'], loop: ['shine', 'float', 'glow', 'sparkle', 'zoom-in'] },
    place: { enter: ['fade'], loop: ['pan', 'zoom-in', 'zoom-out'] },
    photo: { enter: ['fade', 'zoom'], loop: ['zoom-in', 'zoom-out', 'pan'] },
    logo: { enter: ['reveal', 'pop', 'fade'], loop: ['shine', 'pulse', 'glow'] },
    badge: { enter: ['pop', 'zoom'], loop: ['pulse', 'sway', 'glow'] },
    headline: { enter: ['slide-up', 'typewriter', 'pop', 'fade', 'reveal'], loop: ['none', 'shimmer'] },
    text: { enter: ['slide-up', 'fade'], loop: ['none'] },
    phone: { enter: ['fade', 'slide-up'], loop: ['none'] }, price: { enter: ['pop', 'fade'], loop: ['none'] },
    date: { enter: ['fade', 'slide-up'], loop: ['none'] }, address: { enter: ['fade', 'slide-up'], loop: ['none'] },
    shape: { enter: ['fade', 'none'], loop: ['none', 'drift', 'float', 'rotate', 'shimmer'] },
    qr: { enter: ['fade', 'none'], loop: ['none'] }, background: { enter: ['none'], loop: ['none'] },
  };
  function choices(el) { var s = SUGGEST[el.kind] || SUGGEST.shape; return { enter: s.enter.concat(Object.keys(ENTER).filter(function (k) { return s.enter.indexOf(k) < 0 && (!ENTER[k].textOnly || el.type === 'headline'); })), loop: el.type === 'protected' || el.type === 'qr' || el.type === 'background' ? ['none'] : s.loop.concat(Object.keys(LOOP).filter(function (k) { return s.loop.indexOf(k) < 0 && (!LOOP[k].photo || el.type === 'photo'); })) }; }

  /** A whole plan: photos first (staggered), then headline, then the other words in reading order. */
  function makePlan(els, opts) {
    opts = opts || {};
    var plan = { length: num(opts.length, 3, 30, 8), loop: opts.loop !== false, movement: num(opts.movement, 0.3, 2, 1), overlay: OVERLAY[opts.overlay] ? opts.overlay : 'none', parts: {} };
    var t = 0.2, shapes = 0, gap = num(opts.stagger, 0.05, 1.5, 0.35) / plan.movement;
    var order = els.slice().sort(function (a, b) { return rank(a) - rank(b) || a.box.y - b.box.y || a.box.x - b.box.x; });
    if (opts.wordsFirst) order.sort(function (a, b) { return (isWord(a) ? 0 : 1) - (isWord(b) ? 0 : 1); });
    order.forEach(function (el) {
      var P0 = opts.pick || {}, pick = P0[el.kind] || (el.type === 'photo' && P0.photo) || {}, c = choices(el);
      var enter = pick.enter && c.enter.indexOf(pick.enter) >= 0 ? pick.enter : c.enter[0], loop = pick.loop && c.loop.indexOf(pick.loop) >= 0 ? pick.loop : c.loop[0];
      if (el.type === 'background' || el.type === 'qr') { plan.parts[el.i] = { enter: 'none', loop: 'none', start: 0, dur: 0 }; return; }
      var dur = enter === 'typewriter' ? 1.4 : enter === 'none' ? 0 : 0.8;
      plan.parts[el.i] = { enter: enter, loop: loop, start: round(t), dur: dur, ease: ENTER[enter] && ENTER[enter].ease || 'out' };
      if (el.type === 'shape') { plan.parts[el.i].start = round(0.1 + (shapes++ % 6) * 0.08); return; } // decorations come in together, early
      if (enter !== 'none') t += gap;
    });
    return cleanPlan(plan, els);
  }
  /** ⭐ The style the customer picked on their approval page (assets/anim.js ids), as a plan for the real video: every
   *  part enters with that same movement, one after another (like the preview), within the rules (protected words only
   *  fade/slide, typewriter only on headlines, backgrounds stay). */
  var FROM_PICK = { fade: 'fade', 'slide-left': 'slide-right', 'slide-right': 'slide-left', 'slide-bottom': 'slide-up', 'zoom-in': 'zoom', bounce: 'drop', 'pop-in': 'pop', typewriter: 'typewriter', wipe: 'reveal' };
  function planFromPick(els, styleId, opts) {
    var want = FROM_PICK[styleId]; if (!want) return null;
    var plan = makePlan(els, Object.assign({ stagger: 0.35 }, opts || {}));
    (els || []).forEach(function (el) {
      var p = plan.parts[el.i]; if (!p || el.type === 'background' || el.type === 'qr' || p.enter === 'none' && el.type === 'shape') return;
      var ok = choices(el).enter, e = want === 'typewriter' ? (el.type === 'headline' && ok.indexOf('typewriter') >= 0 ? 'typewriter' : 'fade') : want;
      if (ok.indexOf(e) < 0) e = ok.indexOf('fade') >= 0 ? 'fade' : p.enter;
      p.enter = e; p.dur = e === 'typewriter' ? 1.4 : e === 'none' ? 0 : (want === 'drop' ? 1 : 0.8); p.ease = ENTER[e] && ENTER[e].ease || 'out'; p.loop = 'none';
    });
    plan = cleanPlan(plan, els); plan.pick = styleId; return plan;
  }
  function rank(el) { return { background: 0, shape: 1, photo: 2, logo: 3, badge: 5, headline: 4, text: 6, protected: 7, qr: 8 }[el.type] || 6; }
  function isWord(el) { return el.type === 'headline' || el.type === 'text' || el.type === 'protected'; }
  function num(v, lo, hi, d) { v = Number(v); return isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d; }
  function round(x) { return Math.round(x * 100) / 100; }

  /** The rules, whatever was asked: protected words never move after they appear; QR codes and backgrounds stay;
   *  typewriter only on headlines; Ken Burns only on photos; everything finishes entering by 70% of the length. */
  function cleanPlan(plan, els) {
    plan = plan || {}; var out = { length: num(plan.length, 3, 30, 8), loop: plan.loop !== false, movement: num(plan.movement, 0.3, 2, 1), overlay: OVERLAY[plan.overlay] ? plan.overlay : 'none', parts: {} };
    var byI = {}; (els || []).forEach(function (e) { byI[e.i] = e; });
    var prot = (els || []).filter(function (e) { return e.type === 'protected'; });
    function behindProtected(el) { return el.type !== 'photo' && prot.some(function (q) { var cx = q.box.x + q.box.w / 2, cy = q.box.y + q.box.h / 2; return cx > el.box.x && cx < el.box.x + el.box.w && cy > el.box.y && cy < el.box.y + el.box.h; }); }
    Object.keys(plan.parts || {}).forEach(function (k) {
      var el = byI[k], p = plan.parts[k] || {}; if (!el) return;
      var enter = ENTER[p.enter] ? p.enter : 'fade', loop = LOOP[p.loop] ? p.loop : 'none';
      if (ENTER[enter].textOnly && el.type !== 'headline') enter = 'reveal';
      if (el.type === 'protected') { if (['fade', 'slide-up', 'slide-down', 'slide-left', 'slide-right', 'pop', 'zoom', 'none'].indexOf(enter) < 0) enter = 'fade'; loop = 'none'; }
      if (el.type === 'qr' || el.type === 'background') { loop = 'none'; if (el.type === 'background') enter = 'none'; }
      if (LOOP[loop].photo && el.type !== 'photo') loop = 'none';
      if (el.type !== 'protected' && el.type !== 'background' && behindProtected(el)) loop = 'none'; // the phone's pill stays still under it
      var dur = enter === 'none' ? 0 : num(p.dur, 0.2, 3, 0.8), start = num(p.start, 0, out.length, 0);
      var last = out.length * 0.7; if (start + dur > last) { start = Math.max(0, last - dur); }
      out.parts[k] = { enter: enter, loop: loop, start: round(start), dur: round(dur), ease: EASE[p.ease] ? p.ease : (ENTER[enter].ease || 'out') };
    });
    return out;
  }

  /** Where one part is at t seconds. movement 0.3 (calm) … 2 (lively) scales every loop. */
  function state(p, t, movement, seed) {
    var s = { dx: 0, dy: 0, scale: 1, alpha: 1, rot: 0, reveal: 1, steps: false, zoom: 1, panX: 0, shine: -1, glow: 0, steam: 0, sparkle: 0 };
    if (!p) return s;
    var m = movement == null ? 1 : movement, E = ENTER[p.enter] || ENTER.none, dur = p.dur || 0;
    if (dur > 0) {
      var x = Math.max(0, Math.min(1, (t - p.start) / dur)), e = (EASE[p.ease] || EASE.out)(x), k = 1 - e;
      if (E.alpha === 0) s.alpha = Math.min(1, x * 1.6);
      if (E.dx) s.dx = E.dx * k; if (E.dy) s.dy = E.dy * k;
      if (E.scale) s.scale = E.scale + (1 - E.scale) * e;
      if (E.reveal) { s.reveal = E.steps ? x : e; s.steps = !!E.steps; }
      if (t < p.start) { s.alpha = 0; s.reveal = 0; } // not on screen before its turn
    }
    var L = p.loop, after = t - (p.start + dur), lt = Math.max(0, after), ph = (seed || 0) * 1.7;
    if (L && L !== 'none' && after > -0.01) {
      if (L === 'zoom-in') s.zoom = 1 + 0.12 * m * EASE.smooth(Math.min(1, lt / 8));
      if (L === 'zoom-out') s.zoom = 1 + 0.12 * m * (1 - EASE.smooth(Math.min(1, lt / 8)));
      if (L === 'pan') { s.zoom = 1 + 0.1 * m; s.panX = Math.sin(lt * 0.35 + ph) * 0.5; }
      if (L === 'pulse') s.scale *= 1 + 0.035 * m * Math.sin(lt * 3 + ph);
      if (L === 'float') s.dy += 0.03 * m * Math.sin(lt * 1.6 + ph);
      if (L === 'sway') s.rot += 0.035 * m * Math.sin(lt * 1.8 + ph);
      if (L === 'shimmer') s.alpha *= 0.86 + 0.14 * (0.5 + 0.5 * Math.cos(lt * 3 + ph));
      if (L === 'rotate') s.rot += 0.12 * m * lt;
      if (L === 'drift') { s.dx += 0.02 * m * Math.sin(lt * 0.7 + ph); s.dy += 0.02 * m * Math.cos(lt * 0.5 + ph); }
      if (L === 'shine') { var c = (lt % 3.2) / 1.1; s.shine = c <= 1 ? c : -1; }
      if (L === 'glow') s.glow = (0.5 + 0.5 * Math.sin(lt * 2.2 + ph)) * m;
      if (L === 'steam') s.steam = m;
      if (L === 'sparkle') s.sparkle = m;
    }
    if (p.loop === 'none' && dur > 0 && t >= p.start + dur) { s.dx = 0; s.dy = 0; s.scale = 1; s.alpha = 1; s.reveal = 1; } // still and sharp once in
    return s;
  }

  // ---------- presets by occasion and business (defaults; edited in Settings → Animation) ----------
  // pick: per kind of part → { enter, loop }. Kinds: person, food, product, place, photo, logo, badge, headline, text, shape.
  var PRESETS = [
    { key: 'birthday', label: '🎂 Birthday', words: 'birthday,bday,celebrant,turning,cake,party,surprise', overlay: 'confetti', movement: 1.2, length: 8,
      pick: { person: { enter: 'zoom', loop: 'zoom-out' }, headline: { enter: 'pop' }, badge: { enter: 'pop', loop: 'pulse' }, logo: { enter: 'pop' } } },
    { key: 'wedding', label: '💍 Wedding & engagement', words: 'wedding,engagement,bride,groom,introduction,traditional,marriage,anniversary,love', overlay: 'hearts', movement: 0.7, length: 9,
      pick: { person: { enter: 'fade', loop: 'zoom-in' }, headline: { enter: 'reveal' }, text: { enter: 'fade' }, logo: { enter: 'fade', loop: 'glow' } } },
    { key: 'remembrance', label: '🕊 Remembrance & burial', words: 'burial,funeral,remembrance,memorial,rip,transition,celebration of life,in loving memory,thanksgiving service', overlay: 'none', movement: 0.5, length: 10,
      pick: { person: { enter: 'fade', loop: 'zoom-in' }, headline: { enter: 'fade' }, text: { enter: 'fade' }, shape: { enter: 'fade', loop: 'none' }, badge: { enter: 'fade', loop: 'none' } } },
    { key: 'church', label: '⛪ Church & programme', words: 'church,crusade,service,revival,programme,program,conference,praise,worship,ministry,mosque,ramadan,eid,jumat', overlay: 'sparkles', movement: 0.9, length: 8,
      pick: { headline: { enter: 'slide-up', loop: 'shimmer' }, person: { enter: 'fade', loop: 'zoom-out' } } },
    { key: 'christmas', label: '🎄 Christmas & New Year', words: 'christmas,xmas,new year,happy new year,season,festive,yuletide,december', overlay: 'snow', movement: 1, length: 8,
      pick: { headline: { enter: 'pop', loop: 'shimmer' }, logo: { enter: 'reveal', loop: 'shine' } } },
    { key: 'food', label: '🍲 Food & drinks', words: 'food,kitchen,restaurant,chops,small chops,cake,pastry,bakery,catering,rice,jollof,drinks,zobo,juice,shawarma,grill,suya', overlay: 'none', movement: 1, length: 8,
      pick: { food: { enter: 'zoom', loop: 'steam' }, photo: { enter: 'zoom', loop: 'zoom-in' }, badge: { enter: 'pop', loop: 'pulse' }, headline: { enter: 'slide-up' }, logo: { enter: 'pop', loop: 'shine' } } },
    { key: 'sale', label: '🏷 Sale & promo', words: 'sale,promo,discount,off,offer,deal,black friday,bonanza,price,now only,limited', overlay: 'flash', movement: 1.4, length: 6,
      pick: { badge: { enter: 'pop', loop: 'pulse' }, product: { enter: 'pop', loop: 'shine' }, photo: { enter: 'pop', loop: 'zoom-in' }, headline: { enter: 'pop', loop: 'none' }, price: { enter: 'pop' } } },
    { key: 'property', label: '🏠 Property & real estate', words: 'property,real estate,land,plot,house,apartment,duplex,bungalow,rent,lease,estate,shortlet', overlay: 'none', movement: 0.8, length: 9,
      pick: { place: { enter: 'fade', loop: 'pan' }, photo: { enter: 'fade', loop: 'pan' }, headline: { enter: 'slide-right' }, badge: { enter: 'pop', loop: 'none' } } },
    { key: 'fashion', label: '👗 Fashion & beauty', words: 'fashion,clothing,boutique,wig,hair,salon,makeup,beauty,skincare,perfume,fabric,ankara,tailor,nails,lashes', overlay: 'sparkles', movement: 1, length: 7,
      pick: { product: { enter: 'zoom', loop: 'shine' }, person: { enter: 'fade', loop: 'zoom-out' }, headline: { enter: 'reveal' }, logo: { enter: 'reveal', loop: 'shine' } } },
    { key: 'business', label: '💼 Business & services', words: 'business,company,limited,ltd,services,consult,agency,logistics,school,admission,training,clinic,hospital,pharmacy,tech,printing', overlay: 'none', movement: 0.8, length: 7,
      pick: { headline: { enter: 'slide-up' }, text: { enter: 'fade' }, logo: { enter: 'reveal', loop: 'shine' }, photo: { enter: 'fade', loop: 'zoom-in' }, badge: { enter: 'fade', loop: 'none' } } },
  ];
  // The three general looks offered when nothing above fits (and to fill up to three).
  var GENERAL = [
    { key: 'lively', label: '⚡ Lively', words: '', overlay: 'sparkles', movement: 1.4, length: 6, pick: { headline: { enter: 'pop' }, badge: { enter: 'pop', loop: 'pulse' }, photo: { enter: 'zoom', loop: 'zoom-in' }, logo: { enter: 'pop', loop: 'shine' } } },
    { key: 'classic', label: '✨ Classic', words: '', overlay: 'none', movement: 1, length: 8, pick: {} },
    { key: 'calm', label: '🌿 Calm & classy', words: '', overlay: 'none', movement: 0.6, length: 9, pick: { headline: { enter: 'fade' }, text: { enter: 'fade' }, photo: { enter: 'fade', loop: 'zoom-in' }, badge: { enter: 'fade', loop: 'none' }, logo: { enter: 'fade', loop: 'glow' } } },
  ];
  var KINDS = ['person', 'food', 'product', 'place', 'photo', 'logo', 'badge', 'headline', 'text', 'phone', 'price', 'date', 'address', 'shape'];

  /** A preset made safe: known effects only, sensible numbers. */
  function cleanPreset(p) {
    p = p || {};
    var out = { key: String(p.key || p.label || 'preset').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 30) || 'preset', label: String(p.label || 'Preset').slice(0, 40),
      words: String(p.words || '').toLowerCase().split(',').map(function (w) { return w.trim().slice(0, 30); }).filter(Boolean).slice(0, 40).join(','),
      overlay: OVERLAY[p.overlay] ? p.overlay : 'none', movement: num(p.movement, 0.3, 2, 1), length: num(p.length, 5, 30, 8), pick: {} };
    if (p.off) out.off = true;
    KINDS.forEach(function (k) { var x = (p.pick || {})[k]; if (!x) return; var y = {}; if (ENTER[x.enter]) y.enter = x.enter; if (LOOP[x.loop]) y.loop = x.loop; if (y.enter || y.loop) out.pick[k] = y; });
    return out;
  }
  function presetPlan(els, preset, opts) {
    var p = cleanPreset(preset);
    return Object.assign(makePlan(els, { length: (opts && opts.length) || p.length, overlay: p.overlay, movement: p.movement, pick: p.pick }), { preset: p.key, label: p.label });
  }
  /** "Animate for me": 2–3 different plans for this design. The occasion/business presets whose words are in the brief
   *  come first (best match first), then general looks so there are always three to choose from. */
  function suggestPlans(els, brief, presets, n) {
    n = n || 3;
    var text = ' ' + String(brief || '').toLowerCase().replace(/[^a-z0-9₦ ]+/g, ' ') + ' ';
    var list = (presets || PRESETS).map(cleanPreset).filter(function (p) { return !p.off; });
    var scored = list.map(function (p) { var hits = 0; p.words.split(',').forEach(function (w) { if (w && text.indexOf(' ' + w.replace(/[^a-z0-9₦ ]+/g, ' ') + ' ') >= 0) hits += 1 + w.split(' ').length * 0.2; }); return { p: p, hits: hits }; })
      .filter(function (x) { return x.hits > 0; }).sort(function (a, b) { return b.hits - a.hits; }).map(function (x) { return x.p; });
    var calmFirst = scored[0] && scored[0].key === 'remembrance';
    var chosen = scored.slice(0, n);
    (calmFirst ? [GENERAL[2], GENERAL[1]] : GENERAL).forEach(function (g) { if (chosen.length < n && !chosen.some(function (c) { return c.key === g.key; })) chosen.push(cleanPreset(g)); });
    var st = arguments[4] ? styleFor(brief, arguments[4]) : null;
    return chosen.slice(0, n).map(function (p, i) { var plan = presetPlan(els, p); if (st && i === 0) { var fx = styleFix(els, plan, st); plan = Object.assign(fx.plan, { preset: p.key, label: p.label }); } plan.why = i < scored.length ? 'Matches “' + p.words.split(',').filter(function (w) { return text.indexOf(' ' + w + ' ') >= 0; }).slice(0, 2).join('”, “') + '” in the brief' : 'A ' + p.label.replace(/^\S+\s/, '').toLowerCase() + ' option'; if (st && i === 0) plan.why += ' · ' + st.label + ', to suit ' + st.why; return plan; });
  }

  // ---------- 💬 chat: plain-words changes to a plan (free, instant; the AI only for what this doesn't understand) ----------
  // Never changes the customer's words; only how parts move. Returns { plan, done: [what changed], understood }.
  var ENTER_WORDS = [[/typewrit|type ?out|typing/, 'typewriter'], [/bounce|drop/, 'drop'], [/reveal|wipe/, 'reveal'], [/pop/, 'pop'], [/from (the )?left|slide right/, 'slide-right'], [/from (the )?right|slide left/, 'slide-left'],
    [/from (the )?top|slide down/, 'slide-down'], [/from (the )?bottom|slide up|slides? in|slide/, 'slide-up'], [/fade/, 'fade'], [/zoom(s|ing)? in to view|grow/, 'zoom'], [/already there|no entrance|just appear|appear at once/, 'none']];
  var LOOP_WORDS = [[/ken ?burns|slow(ly)? zoom(s|ing)? in|zoom(s|ing)? in slowly/, 'zoom-in'], [/slow(ly)? zoom(s|ing)? out|zoom(s|ing)? out/, 'zoom-out'], [/\bpan/, 'pan'], [/shine|shiny|gleam/, 'shine'], [/glow/, 'glow'],
    [/puls|heartbeat|beat/, 'pulse'], [/float|hover/, 'float'], [/sway|swing|wiggle/, 'sway'], [/shimmer|twinkle/, 'shimmer'], [/rotat|spin/, 'rotate'], [/drift/, 'drift'], [/steam|smok/, 'steam'], [/sparkl/, 'sparkle'],
    [/stay still|stop moving|don'?t move|no movement|keep (it )?still|not move/, 'none']];
  var TARGETS = [[/headline|title|heading|big words/, function (e) { return e.type === 'headline'; }], [/photo|picture|image|pic\b|celebrant/, function (e) { return e.type === 'photo'; }],
    [/logo/, function (e) { return e.type === 'logo'; }], [/badge|sticker|tag|burst/, function (e) { return e.type === 'badge'; }], [/phone|number|contact/, function (e) { return e.kind === 'phone'; }],
    [/price|amount|naira|₦/, function (e) { return e.kind === 'price'; }], [/date|time|day/, function (e) { return e.kind === 'date'; }], [/address|location|venue/, function (e) { return e.kind === 'address'; }],
    [/decoration|shape|dots|pattern/, function (e) { return e.type === 'shape'; }], [/other words|small words|text|details|words/, function (e) { return e.type === 'text'; }],
    [/everything|all parts|whole design|all of it/, function (e) { return e.type !== 'background' && e.type !== 'qr'; }]];
  function chat(text, els, plan) {
    var t = ' ' + String(text || '').toLowerCase().replace(/[“”"]/g, '"') + ' ', P = JSON.parse(JSON.stringify(plan)), done = [], hit = false;
    // whole design
    var mv = /more movement|livelier|more lively|more energy|more action|busier/.test(t) ? 1.4 : /less movement|calmer|more subtle|subtle|gentler|less busy|too much movement|too busy/.test(t) ? 0.7 : 0;
    if (mv) { P.movement = Math.max(0.3, Math.min(2, Math.round(P.movement * mv * 10) / 10)); done.push((mv > 1 ? 'More' : 'Less') + ' movement'); hit = true; }
    // "at 1.0 seconds" / "after 2 s" is WHEN a part comes in, not the video's length.
    var atT = /\b(?:at|after|by|within)\s+(\d{1,2}(?:\.\d)?)\s*(?:s\b|sec|second)/.exec(t);
    var len = atT ? null : /(\d{1,2}(\.\d)?)\s*(s\b|sec|second)/.exec(t);
    if (len) { P.length = Math.max(5, Math.min(30, Number(len[1]))); done.push('Length ' + P.length + ' s'); hit = true; }
    var ov = Object.keys(OVERLAY).filter(function (k) { return k !== 'none' && t.indexOf(k.replace(/s$/, '')) >= 0; })[0];
    if (/no (confetti|effect|sparkle|snow|heart|balloon|flash|overlay)|remove (the )?(confetti|effect|sparkles|snow|hearts|balloons|flash)|without (confetti|effects?)/.test(t)) { P.overlay = 'none'; done.push('No whole-design effect'); hit = true; }
    else if (ov && /add|put|want|with|more|use|some|\bgive/.test(t)) { P.overlay = ov; done.push('Whole design: ' + OVERLAY[ov]); hit = true; }
    var speed = /faster|quicker|speed (it )?up/.test(t) ? 0.7 : /slower|slow (it )?down|take (its|it'?s) time/.test(t) ? 1.35 : 0;
    // parts: quoted words or a label first, then kinds
    var targets = [], q = /"([^"]{2,60})"/.exec(t);
    (els || []).forEach(function (e) { var lab = String(e.label || '').toLowerCase(); if (lab.length > 2 && ((q && lab.indexOf(q[1]) >= 0) || (lab.length > 5 && t.indexOf(' ' + lab + ' ') >= 0))) targets.push(e); });
    if (!targets.length) TARGETS.forEach(function (x) { if (x[0].test(t)) (els || []).forEach(function (e) { if (x[1](e) && targets.indexOf(e) < 0) targets.push(e); }); });
    var enter = null, loop = null;
    ENTER_WORDS.some(function (x) { if (x[0].test(t)) { enter = x[1]; return true; } });
    LOOP_WORDS.some(function (x) { if (x[0].test(t)) { loop = x[1]; return true; } });
    if (enter === 'zoom' && loop === 'zoom-in') enter = null;
    var first = /\b(first|before everything|at the start|straight away|immediately)\b/.test(t), last = /\b(last|at the end|after everything)\b/.test(t);
    var sooner = /\b(earlier|sooner|quicker to appear|faster to appear)\b/.test(t), later = /\b(later)\b/.test(t), together = /\b(together|at once|same time|all at once|group)\b/.test(t);
    var t0 = together && targets.length > 1 ? Math.min.apply(null, targets.map(function (e) { return P.parts[e.i] ? P.parts[e.i].start : 99; })) : null;
    targets.forEach(function (e) {
      var pp = P.parts[e.i]; if (!pp) return;
      if (t0 != null && t0 < 99 && pp.start !== t0) { pp.start = t0; if (!enter) { pp.enter = pp.enter === 'none' ? 'none' : 'fade'; pp.dur = 0.8; } hit = true; }
      var c = choices(e), what = [];
      if (atT || sooner || later) { var was = pp.start; pp.start = atT ? Math.max(0, Math.min(P.length - 1, Number(atT[1]))) : sooner ? Math.max(0.2, Math.min(was - 1, 1.5)) : Math.min(P.length - 2, was + 1); pp.start = Math.round(pp.start * 10) / 10; if (pp.enter === 'none' && e.type !== 'background') { pp.enter = 'fade'; pp.dur = 0.8; } if (pp.start !== was) what.push('comes in at ' + pp.start + ' s'); }
      if (enter && (c.enter.indexOf(enter) >= 0 || enter === 'none')) { pp.enter = enter; pp.dur = enter === 'none' ? 0 : enter === 'typewriter' ? 1.4 : 0.8; what.push(ENTER[enter].label.toLowerCase()); }
      if (loop && c.loop.indexOf(loop) >= 0) { pp.loop = loop; what.push(loop === 'none' ? 'then stays still' : LOOP[loop].label.toLowerCase()); }
      else if (loop && e.type === 'protected') what.push('🔒 stays still (phone, price, date and address never move)');
      if (speed && pp.dur) { pp.dur = Math.max(0.2, Math.min(3, Math.round(pp.dur * speed * 100) / 100)); what.push(speed < 1 ? 'faster' : 'slower'); }
      if (first) { pp.start = 0.1; what.push('first'); } if (last) { pp.start = Math.max(0, P.length * 0.7 - (pp.dur || 0.8)); what.push('last'); }
      if (what.length) { done.push((e.label || e.type) + ': ' + what.join(', ')); hit = true; }
    });
    if (!targets.length && speed) { Object.keys(P.parts).forEach(function (k) { var pp = P.parts[k]; if (pp.dur) pp.dur = Math.max(0.2, Math.min(3, Math.round(pp.dur * speed * 100) / 100)); }); done.push(speed < 1 ? 'Everything comes in faster' : 'Everything comes in slower'); hit = true; }
    if (/change (the )?(words|text|spelling)|rewrite|correct the|wrong (spelling|number)/.test(t)) done.push('✋ Words are kept exactly as the customer typed them: change them in the design, then animate again');
    return { plan: cleanPlan(P, els), done: done, understood: hit };
  }

  // ---------- ✅ rule checks for an animation (also the fallback when there's no AI) ----------
  function checkPlan(els, plan) {
    var out = [], parts = plan.parts || {}, byI = {}; els.forEach(function (e) { byI[e.i] = e; });
    var moving = Object.keys(parts).filter(function (k) { var p = parts[k]; return p.enter !== 'none' || p.loop !== 'none'; });
    if (!moving.length) out.push({ level: 'fix', where: 'Whole animation', problem: 'Nothing moves.', prompt: 'Make the headline pop in and the photos zoom slowly' });
    var lastIn = 0; Object.keys(parts).forEach(function (k) { var p = parts[k]; if (p.dur) lastIn = Math.max(lastIn, p.start + p.dur); });
    if (plan.length - lastIn < 2) out.push({ level: 'fix', where: 'Timing', problem: 'Everything is only fully on screen for ' + Math.max(0, plan.length - lastIn).toFixed(1) + ' s: not long enough to read.', prompt: 'Make it ' + Math.min(30, Math.ceil(lastIn + 3)) + ' seconds' });
    var head = els.filter(function (e) { return e.type === 'headline'; })[0];
    if (head && parts[head.i] && parts[head.i].start > 2.5) out.push({ level: 'check', where: 'Headline', problem: 'The headline only starts coming in at ' + parts[head.i].start + ' s; people scroll past in 2–3 s.', prompt: 'Bring the headline in first' });
    var loops = Object.keys(parts).filter(function (k) { return parts[k].loop !== 'none' && byI[k] && byI[k].type !== 'shape'; }).length;
    if (loops * plan.movement > 5) out.push({ level: 'check', where: 'Whole animation', problem: loops + ' parts keep moving at once: it can look busy.', prompt: 'Less movement' });
    var prot = els.filter(function (e) { return e.type === 'protected'; });
    prot.forEach(function (e) { var p = parts[e.i]; if (p && p.start + p.dur > plan.length - 2.5) out.push({ level: 'fix', where: e.label || e.kind, problem: 'The ' + e.kind + ' appears too late to be read.', prompt: 'Make the ' + e.kind + ' come in earlier' }); });
    var starts = moving.map(function (k) { return parts[k].start; }); if (starts.length > 3 && Math.max.apply(null, starts) - Math.min.apply(null, starts) < 0.3) out.push({ level: 'tip', where: 'Timing', problem: 'Everything comes in at the same moment.', prompt: 'Make the headline come in first, then the photos' });
    if (plan.overlay !== 'none' && plan.movement > 1.3 && loops > 3) out.push({ level: 'tip', where: 'Whole design', problem: 'A whole-design effect on top of lots of movement can distract from the words.', prompt: 'Remove the effect' });
    return out;
  }
  /** A short description of a plan, for the AI and for the versions list. */
  function describe(els, plan) {
    var byI = {}; els.forEach(function (e) { byI[e.i] = e; });
    return 'Length ' + plan.length + ' s, movement ' + plan.movement + ', whole-design effect: ' + (plan.overlay || 'none') + '\n' + Object.keys(plan.parts).map(function (k) { var e = byI[k], p = plan.parts[k]; if (!e || e.type === 'background') return ''; return '#' + k + ' ' + e.type + (e.kind !== e.type ? '/' + e.kind : '') + ' "' + String(e.label || '').slice(0, 40) + '": comes in ' + p.enter + ' at ' + p.start + ' s for ' + p.dur + ' s, then ' + p.loop; }).filter(Boolean).join('\n');
  }

  /** The AI's answer to a chat message, applied safely (known effects only; the rules still win). */
  function applyChanges(els, plan, j) {
    var P = JSON.parse(JSON.stringify(plan)), done = [];
    j = j || {};
    if (OVERLAY[j.overlay]) { P.overlay = j.overlay; done.push('Whole design: ' + OVERLAY[j.overlay]); }
    if (j.movement != null && isFinite(j.movement)) { P.movement = num(j.movement, 0.3, 2, P.movement); done.push('Movement ' + P.movement); }
    if (j.length != null && isFinite(j.length)) { P.length = num(j.length, 5, 30, P.length); done.push('Length ' + P.length + ' s'); }
    (Array.isArray(j.changes) ? j.changes.slice(0, 30) : []).forEach(function (c) {
      var k = String(c.part || '').replace(/^#/, ''), pp = P.parts[k], e = els.filter(function (x) { return String(x.i) === k; })[0]; if (!pp || !e) return;
      var what = [];
      if (ENTER[c.enter]) { pp.enter = c.enter; what.push(ENTER[c.enter].label.toLowerCase()); }
      if (LOOP[c.loop]) { pp.loop = c.loop; what.push(c.loop === 'none' ? 'then still' : LOOP[c.loop].label.toLowerCase()); }
      if (c.start != null && isFinite(c.start)) { pp.start = num(c.start, 0, 30, pp.start); what.push('at ' + pp.start + ' s'); }
      if (c.dur != null && isFinite(c.dur)) { pp.dur = num(c.dur, 0.2, 3, pp.dur); }
      if (what.length) done.push((e.label || e.type) + ': ' + what.join(', '));
    });
    return { plan: cleanPlan(P, els), done: done };
  }
  // ---------- 🎯 the style that suits THIS design (what a motion designer would choose) ----------
  // By what it's for and how it looks: an elegant or minimal flyer moves calmly (fade, reveal, slow zoom, no confetti),
  // a loud promo can pop and flash, a burial notice barely moves, food photos zoom slowly (steam on hot food).
  var STYLES = {
    solemn: { label: 'quiet and respectful', move: [0.3, 0.6], overlays: ['none'], noEnter: ['drop', 'pop', 'typewriter', 'zoom'], soft: 'fade', maxLoops: 1 },
    calm: { label: 'calm and elegant', move: [0.5, 0.9], overlays: ['none', 'sparkles'], noEnter: ['drop', 'pop'], soft: 'reveal', maxLoops: 3 },
    balanced: { label: 'lively but tidy', move: [0.8, 1.2], overlays: ['none', 'sparkles', 'flash'], noEnter: ['drop'], soft: 'slide-up', maxLoops: 4 },
    lively: { label: 'bold and energetic', move: [1.1, 1.6], overlays: ['none', 'sparkles', 'flash', 'confetti'], noEnter: [], soft: 'pop', maxLoops: 5 },
  };
  function styleFor(brief, look) {
    var t = ' ' + String(brief || '').toLowerCase() + ' ', L = String(look || '').toLowerCase(), key, why;
    if (/burial|funeral|remembrance|memorial|\brip\b|in loving memory|condolence|transition/.test(t)) { key = 'solemn'; why = 'a remembrance notice'; }
    else if (/\b(sale|promo|discount|% off|black friday|bonanza|clearance)\b/.test(t) || /bold|loud|promo|playful|street|sport/.test(L)) { key = 'lively'; why = /bold|loud|promo|playful|street|sport/.test(L) ? 'the ' + look + ' look' : 'a sale or promo'; }
    else if (/classic|elegant|luxury|minimal|clean|corporate|faith|calm|beauty/.test(L)) { key = 'calm'; why = 'the ' + look + ' look'; }
    else if (/\b(notice|vacancy|hiring|property|land|plot|apartment|clinic|hospital|law|legal|consult|corporate|wedding|engagement)\b/.test(t)) { key = 'calm'; why = 'what this flyer is for'; }
    else { key = 'balanced'; why = look ? 'the ' + look + ' look' : 'this kind of flyer'; }
    var S = STYLES[key], overlays = S.overlays.slice();
    if (key !== 'solemn') {
      if (/birthday|bday|party|celebrant/.test(t)) overlays.push('confetti', 'balloons');
      if (/wedding|engagement|valentine|love/.test(t)) overlays.push('hearts');
      if (/christmas|xmas|new year|festive/.test(t)) overlays.push('snow', 'sparkles');
    }
    return { key: key, label: S.label, why: why, move: S.move, overlays: overlays, noEnter: S.noEnter, soft: S.soft, maxLoops: S.maxLoops, food: /food|kitchen|chops|cake|pastr|bak|restaurant|cater|grill|shawarma|jollof|snack|meal|treats|zobo|parfait|meat ?pie|burger|drinks?|juice/.test(t) };
  }
  /** What doesn't suit the style, each with the exact change that fixes it ("apply"). */
  function styleIssues(els, plan, st) {
    var out = [], parts = plan.parts || {}, byI = {}; els.forEach(function (e) { byI[e.i] = e; });
    var mv = plan.movement;
    if (mv > st.move[1] + 0.01) out.push({ level: 'check', where: 'Style', problem: 'Too much movement for ' + st.why + ': it should feel ' + st.label + '.', prompt: 'Less movement', apply: { movement: st.move[1] }, style: true });
    if (mv < st.move[0] - 0.01) out.push({ level: 'tip', where: 'Style', problem: 'Very little movement for ' + st.why + ': it can feel ' + st.label + ' with a bit more life.', prompt: 'More movement', apply: { movement: st.move[0] }, style: true });
    if (plan.overlay && plan.overlay !== 'none' && st.overlays.indexOf(plan.overlay) < 0) out.push({ level: 'fix', where: 'Whole design', problem: OVERLAY[plan.overlay] + ' doesn\u2019t suit ' + st.why + '.', prompt: 'Remove the effect', apply: { overlay: 'none' }, style: true });
    var loud = els.filter(function (e) { var p = parts[e.i]; return p && (e.type === 'headline' || e.type === 'logo' || e.type === 'text') && st.noEnter.indexOf(p.enter) >= 0; });
    if (loud.length) out.push({ level: 'check', where: loud.map(function (e) { return e.label || e.type; }).slice(0, 2).join(', '), problem: '“' + ENTER[parts[loud[0].i].enter].label + '” looks out of place on ' + st.why + ': ' + ENTER[st.soft].label.toLowerCase() + ' suits it better.', prompt: 'Make the headline ' + ENTER[st.soft].label.toLowerCase(), apply: { enter: loud.map(function (e) { return e.i; }), to: st.soft }, style: true });
    // The headline comes first (within 1 s): people must know what it is before the details and photos.
    var hd = els.filter(function (e) { return e.type === 'headline' && parts[e.i]; })[0];
    if (hd && parts[hd.i].enter !== 'none' && parts[hd.i].start > 1.0) out.push({ level: 'fix', where: hd.label || 'Headline', problem: 'The headline comes in at ' + (Math.round(parts[hd.i].start * 10) / 10) + ' s: it should come first, within 1 second, so people know what it is.', prompt: 'Make the headline come first', apply: { headlineFirst: hd.i }, style: true });
    // Decoration (pattern dots, small shapes) comes in together, in one soft fade: one by one is visual noise.
    var deco = els.filter(function (e) { var p = parts[e.i]; return e.type === 'shape' && p && p.enter !== 'none'; });
    if (deco.length >= 3) { var ds = deco.map(function (e) { return parts[e.i].start; }), loud2 = deco.some(function (e) { return ['pop', 'drop', 'zoom'].indexOf(parts[e.i].enter) >= 0; });
      if (Math.max.apply(null, ds) - Math.min.apply(null, ds) > 0.15 || loud2) out.push({ level: 'fix', where: 'Pattern shapes', problem: deco.length + ' small decoration shapes come in one by one: they should fade in together, quietly.', prompt: 'Make the pattern shapes fade in together', apply: { decoTogether: deco.map(function (e) { return e.i; }) }, style: true }); }
    // Phone, price, date: fully on screen at least 3 s before the end, so people can read and save it.
    var late = els.filter(function (e) { var p = parts[e.i]; return e.type === 'protected' && p && p.start + (p.dur || 0) > plan.length - 3; });
    if (late.length) out.push({ level: 'fix', where: late[0].label || late[0].kind, problem: 'The ' + (late[0].kind || 'phone') + ' comes in too late to read and save.', prompt: 'Make the phone come in earlier', apply: { contact: late.map(function (e) { return e.i; }) }, style: true });
    var loops = Object.keys(parts).filter(function (k) { return parts[k].loop !== 'none' && byI[k] && byI[k].type !== 'shape' && byI[k].type !== 'photo'; });
    if (loops.length > st.maxLoops) out.push({ level: 'check', where: 'Whole animation', problem: loops.length + ' words, badges or logos keep moving: too busy for ' + st.why + '.', prompt: 'Less movement', apply: { still: loops.slice(st.maxLoops) }, style: true });
    if (st.food && st.key !== 'solemn') {
      var flat = els.filter(function (e) { var p = parts[e.i]; return e.type === 'photo' && p && p.loop === 'none'; });
      if (flat.length) out.push({ level: 'tip', where: 'Photos', problem: 'Food photos look tastier with a slow zoom (and steam on hot food) than standing still.', prompt: 'Photos zoom slowly', apply: { foodPhotos: flat.map(function (e) { return e.i; }) }, style: true });
    }
    return out;
  }
  /** Every style issue fixed (and only what's needed), then the usual rules. */
  function styleFix(els, plan, st) {
    var P = JSON.parse(JSON.stringify(plan)), done = [];
    styleIssues(els, P, st).forEach(function (x) {
      var a = x.apply || {};
      if (a.movement != null) { P.movement = a.movement; done.push((a.movement < plan.movement ? 'Calmer' : 'Livelier') + ' movement (' + st.label + ')'); }
      if (a.overlay) { P.overlay = a.overlay; done.push('Removed ' + String(OVERLAY[plan.overlay] || 'effect').toLowerCase()); }
      if (a.enter) { a.enter.forEach(function (i) { var p = P.parts[i]; if (p) { p.enter = a.to; p.dur = a.to === 'typewriter' ? 1.4 : 0.8; p.ease = ENTER[a.to].ease || 'out'; } }); done.push('Headline/words: ' + ENTER[a.to].label.toLowerCase()); }
      if (a.still) { a.still.forEach(function (i) { if (P.parts[i]) P.parts[i].loop = 'none'; }); done.push('Fewer parts moving at once'); }
      if (a.headlineFirst != null) {
        var h0 = P.parts[a.headlineFirst], early = els.filter(function (e) { var q = P.parts[e.i]; return q && e.i !== a.headlineFirst && e.type !== 'background' && e.type !== 'protected' && q.enter !== 'none' && q.start < 0.6; }).sort(function (x, y) { return P.parts[x.i].start - P.parts[y.i].start; });
        if (h0) { h0.start = 0.2; h0.dur = Math.min(h0.dur || 0.8, 0.9); }
        early.forEach(function (e, n) { P.parts[e.i].start = Math.round((0.7 + n * 0.25) * 10) / 10; });
        done.push('Headline comes first (0.2 s)');
      }
      if (a.decoTogether) { var t0 = Math.min.apply(null, a.decoTogether.map(function (i) { return P.parts[i] ? P.parts[i].start : 0; })); a.decoTogether.forEach(function (i) { var q = P.parts[i]; if (!q) return; q.start = Math.round(Math.min(t0, 0.4) * 10) / 10; q.enter = 'fade'; q.dur = 0.8; q.ease = 'out'; }); done.push('Pattern shapes fade in together'); }
      if (a.contact) { a.contact.forEach(function (i, n) { var q = P.parts[i]; if (!q) return; q.start = Math.round(Math.max(0.6, Math.min(q.start, P.length - 3.8, 1.8 + n * 0.3)) * 10) / 10; if (q.enter === 'none') { q.enter = 'fade'; } q.dur = 0.8; }); done.push('Phone/price comes in earlier, with time to read it'); }
      if (a.foodPhotos) { var steamed = false; a.foodPhotos.forEach(function (i) { var p = P.parts[i], e = els.filter(function (x) { return x.i === i; })[0]; if (!p) return; p.loop = !steamed && e && e.kind === 'food' && /hot|rice|jollof|soup|stew|grill|suya|meal|spaghetti|pie/i.test(e.label || '') ? 'steam' : 'zoom-in'; if (p.loop === 'steam') steamed = true; }); done.push('Food photos zoom slowly'); }
    });
    return { plan: cleanPlan(P, els), done: done };
  }

  var core = { planFromPick: planFromPick, FROM_PICK: FROM_PICK, styleFor: styleFor, styleIssues: styleIssues, styleFix: styleFix, STYLES: STYLES, applyChanges: applyChanges, chat: chat, checkPlan: checkPlan, describe: describe, ENTER: ENTER, PRESETS: PRESETS, GENERAL: GENERAL, KINDS: KINDS, cleanPreset: cleanPreset, presetPlan: presetPlan, suggestPlans: suggestPlans, LOOP: LOOP, OVERLAY: OVERLAY, EASE: EASE, SUGGEST: SUGGEST, classify: classify, choices: choices, makePlan: makePlan, cleanPlan: cleanPlan, state: state, boxOf: boxOf };
  if (typeof module !== 'undefined' && module.exports) { module.exports = core; return; }

  // ===================== browser: drawing =====================
  function canvas(w, h) { var c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }
  function script(src) { return window.fabric ? Promise.resolve() : new Promise(function (ok, no) { var s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = function () { no(new Error('Couldn’t load the drawing engine')); }; document.head.appendChild(s); }); }

  /** Draws each part once. res = the longest side in pixels (600 for previews, 1100 for videos). */
  // The social icons (Instagram, TikTok…) are characters of the "SirIcons" font: loaded before any part is drawn, or
  // the video would show the handle without its icon (the "@" pushed against an empty space).
  var iconsP = null;
  function iconFontReady() {
    if (iconsP) return iconsP;
    if (!window.FontFace || !document.fonts) return Promise.resolve();
    var has = false; try { document.fonts.forEach(function (f) { if (/SirIcons/.test(f.family) && f.status === 'loaded') has = true; }); } catch (e) {}
    return (iconsP = has ? Promise.resolve() : new FontFace('SirIcons', 'url(/assets/fonts/fa-brands-400.woff2)').load().then(function (f) { document.fonts.add(f); }).catch(function () {}));
  }
  function build(data, W, H, opts) {
    opts = opts || {};
    return script('/assets/vendor/fabric.min.js').then(iconFontReady).then(function () { return document.fonts && document.fonts.ready; }).then(function () {
      var k = Math.min(1, (opts.res || 1000) / Math.max(W, H)), w = Math.round(W * k), h = Math.round(H * k);
      var full = canvas(w, h), sc = new fabric.StaticCanvas(full, { width: w, height: h, renderOnAddRemove: false, enableRetinaScaling: false });
      return sc.loadFromJSON(JSON.parse(JSON.stringify(data))).then(function () {
        var objs = sc.getObjects(), els = classify(data.objects || [], W, H);
        // Real boxes (wrapped text height, rotation) from the drawing engine, measured before zooming.
        els.forEach(function (e) { var o = objs[e.i]; if (!o) return; try { o.setCoords(); var r = o.getBoundingRect(); if (r && r.width) e.box = { x: r.left, y: r.top, w: r.width, h: r.height }; } catch (_) {} });
        sc.setZoom(k);
        objs.forEach(function (o) { o.objectCaching = false; });
        var bg = typeof sc.backgroundColor === 'string' && sc.backgroundColor ? sc.backgroundColor : '#FFFFFF';
        function only(list) { objs.forEach(function (o, i) { o.visible = list.indexOf(i) >= 0 && (data.objects[i] || {}).visible !== false; }); sc.backgroundColor = ''; sc.renderAll(); var c = canvas(w, h); c.getContext('2d').drawImage(full, 0, 0); return c; }
        // Every part on its own, cut to where it actually has pixels (so a photo's zoom stays inside its frame).
        var parts = els.map(function (e) {
          var c = only([e.i]), b = alphaBox(c, e.box, k);
          var pic = canvas(b.w, b.h); pic.getContext('2d').drawImage(c, b.x, b.y, b.w, b.h, 0, 0, b.w, b.h);
          return { i: e.i, el: e, pic: pic, x: b.x, y: b.y, w: b.w, h: b.h };
        });
        objs.forEach(function (o, i) { o.visible = (data.objects[i] || {}).visible !== false; }); sc.backgroundColor = bg; sc.renderAll();
        var whole = canvas(w, h); whole.getContext('2d').drawImage(full, 0, 0);
        sc.dispose();
        return { w: w, h: h, k: k, W: W, H: H, bg: bg, parts: parts, els: els, whole: whole, cache: {} };
      });
    });
  }
  function alphaBox(c, box, k) {
    var pad = 24, x0 = Math.max(0, Math.floor(box.x * k) - pad), y0 = Math.max(0, Math.floor(box.y * k) - pad);
    var x1 = Math.min(c.width, Math.ceil((box.x + box.w) * k) + pad), y1 = Math.min(c.height, Math.ceil((box.y + box.h) * k) + pad);
    if (x1 <= x0 || y1 <= y0) { x0 = 0; y0 = 0; x1 = c.width; y1 = c.height; }
    var d = c.getContext('2d').getImageData(x0, y0, x1 - x0, y1 - y0).data, W = x1 - x0, a = W, b = y1 - y0, cx = -1, cy = -1;
    for (var y = 0; y < y1 - y0; y++) for (var x = 0; x < W; x++) if (d[(y * W + x) * 4 + 3] > 4) { if (x < a) a = x; if (x > cx) cx = x; if (y < b) b = y; if (y > cy) cy = y; }
    if (cx < 0) return { x: x0, y: y0, w: 1, h: 1 };
    return { x: x0 + a, y: y0 + b, w: cx - a + 1, h: cy - b + 1 };
  }

  // Runs of parts that don't move are drawn together (pixel-identical every frame). Cached per plan.
  function layersFor(scene, plan) {
    var key = JSON.stringify(plan.parts), hit = scene.cache.layers;
    if (hit && hit.key === key) return hit.list;
    var list = [], run = null;
    scene.parts.forEach(function (p) {
      var pp = plan.parts[p.i], moves = pp && (pp.enter !== 'none' || pp.loop !== 'none');
      if (moves) { run = null; list.push({ part: p, plan: pp }); return; }
      if (!run) { run = { still: canvas(scene.w, scene.h) }; list.push(run); }
      run.still.getContext('2d').drawImage(p.pic, p.x, p.y);
    });
    scene.cache.layers = { key: key, list: list };
    return list;
  }
  var tmp = null;
  function tmpCanvas(w, h) { if (!tmp) tmp = canvas(w, h); if (tmp.width < w || tmp.height < h) { tmp.width = Math.max(tmp.width, Math.ceil(w)); tmp.height = Math.max(tmp.height, Math.ceil(h)); } return tmp; }

  /** One moment. OW×OH = the video (or preview) size; the design sits inside it (on a soft backdrop if the shapes differ). */
  function frame(c, OW, OH, scene, plan, t) {
    var s = Math.min(OW / scene.w, OH / scene.h), dw = scene.w * s, dh = scene.h * s, ox = (OW - dw) / 2, oy = (OH - dh) / 2;
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    if (Math.abs(dw - OW) > 2 || Math.abs(dh - OH) > 2) backdrop(c, OW, OH, scene);
    else { c.fillStyle = scene.bg; c.fillRect(0, 0, OW, OH); }
    c.beginPath(); c.rect(ox, oy, dw, dh); c.clip();
    c.fillStyle = scene.bg; c.fillRect(ox, oy, dw, dh);
    c.translate(ox, oy); c.scale(s, s);
    var m = plan.movement, protectedBoxes = [];
    layersFor(scene, plan).forEach(function (L, n) {
      if (L.still) { c.drawImage(L.still, 0, 0); return; }
      var p = L.part, st = state(L.plan, t, m, n);
      if (p.el.type === 'protected' || p.el.type === 'headline' || p.el.type === 'text') protectedBoxes.push(p);
      drawPart(c, p, st, scene);
    });
    if (plan.overlay && plan.overlay !== 'none') overlay(c, scene, plan, t, scene.parts.filter(function (p) { return p.el.type === 'protected' || p.el.type === 'headline' || p.el.type === 'text' || p.el.type === 'qr'; }));
    c.restore();
  }
  // When the video's shape differs from the design (an A4 or 4:5 flyer in a 9:16 status), the space above and below
  // is filled with the design's own edge colour, so it looks like one clean design (no blurry photo bands).
  function edgeColour(src) {
    try { var T = tmpCanvas(src.width, src.height), x = T.getContext('2d'); x.drawImage(src, 0, 0);
      var pts = [[2, 2], [src.width - 3, 2], [2, src.height - 3], [src.width - 3, src.height - 3]], r = 0, g = 0, b = 0;
      pts.forEach(function (p) { var d = x.getImageData(p[0], p[1], 1, 1).data; r += d[0]; g += d[1]; b += d[2]; });
      return 'rgb(' + Math.round(r / 4) + ',' + Math.round(g / 4) + ',' + Math.round(b / 4) + ')'; } catch (e) { return null; }
  }
  function backdrop(c, W, H, scene) {
    if (!scene.edge) scene.edge = (scene.whole && edgeColour(scene.whole)) || scene.bg;
    c.fillStyle = scene.edge; c.fillRect(0, 0, W, H);
  }
  function drawPart(c, p, st, scene) {
    if (st.alpha <= 0.001 || st.reveal <= 0.001) return;
    var cx = p.x + p.w / 2, cy = p.y + p.h / 2, src = p.pic;
    // Ken Burns: the photo zooms/pans inside its own shape (a circle stays a circle).
    if (st.zoom !== 1 || st.panX) {
      var T = tmpCanvas(p.w, p.h), x = T.getContext('2d');
      x.save(); x.clearRect(0, 0, T.width, T.height);
      var z = st.zoom, zw = p.w * z, zh = p.h * z, px = (zw - p.w) * st.panX;
      x.drawImage(p.pic, (p.w - zw) / 2 - px, (p.h - zh) / 2, zw, zh);
      x.globalCompositeOperation = 'destination-in'; x.drawImage(p.pic, 0, 0); x.restore();
      src = T;
    }
    c.save();
    c.globalAlpha = st.alpha;
    c.translate(cx + st.dx * p.w, cy + st.dy * p.h);
    if (st.rot) c.rotate(st.rot);
    if (st.scale !== 1) c.scale(st.scale, st.scale);
    if (st.reveal < 1) {
      var r = st.steps ? stepReveal(p, st.reveal) : st.reveal;
      c.beginPath(); c.rect(-p.w / 2 - 2, -p.h / 2 - 2, p.w * r + 4, p.h + 4); c.clip();
    }
    if (st.glow > 0) { c.shadowColor = 'rgba(255,240,200,' + Math.min(0.9, 0.5 * st.glow) + ')'; c.shadowBlur = 8 + 26 * st.glow; }
    c.drawImage(src, 0, 0, p.w, p.h, -p.w / 2, -p.h / 2, p.w, p.h);
    c.shadowBlur = 0;
    if (st.shine >= 0) shine(c, p, src, st.shine);
    c.restore();
    if (st.steam > 0) steam(c, p, st.steam);
    if (st.sparkle > 0) sparkleOn(c, p, st.sparkle);
  }
  // Typewriter: the wipe moves in steps, one per letter (roughly), like typing.
  function stepReveal(p, x) { var n = Math.max(4, (p.el.text || '').replace(/\s/g, '').length); return Math.ceil(x * n) / n; }
  function shine(c, p, src, x) {
    var T = tmpCanvas(p.w, p.h), t = T.getContext('2d');
    t.save(); t.clearRect(0, 0, T.width, T.height); t.drawImage(src, 0, 0, p.w, p.h, 0, 0, p.w, p.h);
    t.globalCompositeOperation = 'source-atop';
    var bx = -p.w * 0.6 + x * p.w * 2.2, g = t.createLinearGradient(bx, 0, bx + p.w * 0.35, p.h * 0.35);
    g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(255,255,255,0.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    t.fillStyle = g; t.fillRect(0, 0, p.w, p.h); t.restore();
    c.globalAlpha = 1; c.drawImage(T, 0, 0, p.w, p.h, -p.w / 2, -p.h / 2, p.w, p.h);
  }
  function rnd(n) { var x = Math.sin(n * 12.9898) * 43758.5453; return x - Math.floor(x); }
  var NOW = 0;
  function steam(c, p, m) {
    c.save();
    for (var n = 0; n < 5; n++) {
      var life = ((NOW * 0.35 + rnd(n + p.i) ) % 1), x = p.x + p.w * (0.3 + 0.4 * rnd(n * 3 + p.i)) + Math.sin(life * 6 + n) * p.w * 0.04, y = p.y + p.h * 0.15 - life * p.h * 0.45;
      var r = p.w * (0.05 + 0.08 * life), g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(255,255,255,' + (0.28 * m * (1 - life)) + ')'); g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
    }
    c.restore();
  }
  function star(c, x, y, r) { c.beginPath(); for (var k = 0; k < 8; k++) { var a = (k * Math.PI) / 4, rr = k % 2 ? r * 0.3 : r; c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } c.closePath(); c.fill(); }
  function sparkleOn(c, p, m) {
    c.save(); c.fillStyle = '#FFFFFF';
    for (var n = 0; n < 6; n++) { var ph = (NOW * 1.3 + rnd(n + p.i * 7)) % 1, a = Math.sin(ph * Math.PI); if (a < 0.05) continue; c.globalAlpha = a * 0.9 * Math.min(1, m); star(c, p.x + p.w * rnd(n * 5 + 1), p.y + p.h * rnd(n * 9 + 2), Math.max(3, p.w * 0.03) * a); }
    c.restore();
  }
  // Whole-design effects, kept off the words (a particle over a word isn't drawn).
  function overlay(c, scene, plan, t, keep) {
    var W = scene.w, H = scene.h, kind = plan.overlay, m = plan.movement, n = kind === 'flash' ? 0 : Math.round((kind === 'snow' ? 60 : kind === 'balloons' ? 9 : 34) * Math.min(1.6, m));
    var pad = W * 0.03;
    function blocked(x, y) { for (var i = 0; i < keep.length; i++) { var p = keep[i]; if (x > p.x - pad && x < p.x + p.w + pad && y > p.y - pad && y < p.y + p.h + pad) return true; } return false; }
    var cols = ['#E8B230', '#E4572E', '#2E9E5B', '#3B82F6', '#EC4899', '#FFFFFF'];
    c.save();
    if (kind === 'flash') { var f = (t % 4) / 4, a = f < 0.12 ? Math.sin((f / 0.12) * Math.PI) * 0.22 : 0; if (a > 0) { c.fillStyle = 'rgba(255,255,255,' + a + ')'; c.fillRect(0, 0, W, H); } }
    for (var i = 0; i < n; i++) {
      var sp = 0.08 + 0.12 * rnd(i + 3), life = (t * sp + rnd(i)) % 1, x = W * rnd(i * 7 + 1), y, r = W * 0.012 * (0.6 + rnd(i * 3));
      if (kind === 'balloons' || kind === 'hearts') { y = H * (1.1 - life * 1.25); x += Math.sin(t * 1.2 + i) * W * 0.02; } else { y = H * (life * 1.15 - 0.08); x += Math.sin(t * 2 + i) * W * 0.015; }
      if (blocked(x, y)) continue;
      c.globalAlpha = kind === 'sparkles' ? Math.abs(Math.sin(t * 3 + i)) : 0.9;
      c.fillStyle = kind === 'snow' ? '#FFFFFF' : cols[i % cols.length];
      if (kind === 'confetti') { c.save(); c.translate(x, y); c.rotate(t * 3 + i); c.fillRect(-r, -r * 0.45, r * 2, r * 0.9); c.restore(); }
      else if (kind === 'sparkles') { c.fillStyle = '#FFF6D6'; star(c, x, y, r * 1.6); }
      else if (kind === 'snow') { c.beginPath(); c.arc(x, y, r * 0.55, 0, Math.PI * 2); c.fill(); }
      else if (kind === 'hearts') { heart(c, x, y, r * 1.4); }
      else if (kind === 'balloons') { c.beginPath(); c.ellipse(x, y, r * 2.6, r * 3.2, 0, 0, Math.PI * 2); c.fill(); c.strokeStyle = 'rgba(255,255,255,.7)'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(x, y + r * 3.2); c.quadraticCurveTo(x + r, y + r * 6, x, y + r * 9); c.stroke(); }
    }
    c.restore();
  }
  function heart(c, x, y, r) { c.beginPath(); c.moveTo(x, y + r * 0.6); c.bezierCurveTo(x - r * 1.6, y - r * 0.4, x - r * 0.5, y - r * 1.5, x, y - r * 0.5); c.bezierCurveTo(x + r * 0.5, y - r * 1.5, x + r * 1.6, y - r * 0.4, x, y + r * 0.6); c.fill(); }

  function draw(c, OW, OH, scene, plan, t) { NOW = t; frame(c, OW, OH, scene, plan, t); }
  /** A looping live preview; returns { stop() }. */
  // Only draws while it's on screen (phones stay cool); small previews draw 15 times a second, not 60.
  function preview(cv, scene, plan, opts) {
    var stop = false, t0 = performance.now(), c = cv.getContext('2d'), seen = true, last = 0, gap = 1000 / ((opts && opts.fps) || (cv.width < 300 ? 15 : 30)), io = null;
    if (window.IntersectionObserver) { io = new IntersectionObserver(function (es) { seen = es[es.length - 1].isIntersecting; }); io.observe(cv); }
    (function tick(now) {
      if (stop) return;
      if (!cv.isConnected && now && now - t0 > 2000) { stop = true; if (io) io.disconnect(); return; }
      if (seen && (!now || now - last >= gap)) {
        last = now || 0;
        var t = (performance.now() - t0) / 1000; if (plan.loop) t = t % (plan.length + 0.6); else t = Math.min(t, plan.length);
        draw(c, cv.width, cv.height, scene, plan, t);
      }
      requestAnimationFrame(tick);
    })();
    return { stop: function () { stop = true; if (io) io.disconnect(); } };
  }

  // ===================== 🖌 flat pictures (Phase 16g) =====================
  // A flyer sent as ONE picture has no parts. The admin brushes over the parts that should move (or lets the AI
  // suggest boxes, then corrects them). Each brushed part is cut out; the picture behind it is filled in from the
  // colours around it (so a part can slide in over a believable background). Parts nobody brushed never move.
  // Works well on plain or gradient backgrounds; on busy photos behind the words the filled-in area can look smudged
  // while a part is moving in (once it's in place, the original pixels are back exactly).
  var FLAT_TYPES = { headline: '🅰 Headline', text: '📝 Words', photo: '🖼 Photo', logo: '🔤 Logo', badge: '🏷 Badge / sticker', shape: '◼ Decoration', phone: '🔒 Phone', price: '🔒 Price', date: '🔒 Date', address: '🔒 Address' };
  var COLORS = ['#E4572E', '#2E9E5B', '#3B82F6', '#EC4899', '#E8B230', '#8B5CF6', '#14B8A6', '#F97316', '#0EA5E9', '#84CC16', '#A855F7', '#EF4444', '#10B981', '#6366F1'];
  function isWordType(t) { return /^(headline|text|phone|price|date|address)$/.test(t); }

  // Fills holes (mask=1) with the surrounding colours: "push-pull" over halving sizes, then smooth blending back up.
  function inpaint(d, hole, w, h) {
    var L = [], R = new Float32Array(w * h), G = new Float32Array(w * h), B = new Float32Array(w * h), Wt = new Float32Array(w * h);
    for (var i = 0; i < w * h; i++) { var k = hole[i] ? 0 : 1; Wt[i] = k; R[i] = d[i * 4] * k; G[i] = d[i * 4 + 1] * k; B[i] = d[i * 4 + 2] * k; }
    L.push({ w: w, h: h, R: R, G: G, B: B, W: Wt });
    while (L[L.length - 1].w > 2 || L[L.length - 1].h > 2) {
      var p = L[L.length - 1], nw = Math.ceil(p.w / 2), nh = Math.ceil(p.h / 2), n = { w: nw, h: nh, R: new Float32Array(nw * nh), G: new Float32Array(nw * nh), B: new Float32Array(nw * nh), W: new Float32Array(nw * nh) };
      for (var y = 0; y < p.h; y++) for (var x = 0; x < p.w; x++) { var a = y * p.w + x, b = (y >> 1) * nw + (x >> 1); n.R[b] += p.R[a]; n.G[b] += p.G[a]; n.B[b] += p.B[a]; n.W[b] += p.W[a]; }
      for (var j = 0; j < nw * nh; j++) if (n.W[j] > 1) { var s = 1 / n.W[j]; n.R[j] *= s; n.G[j] *= s; n.B[j] *= s; n.W[j] = 1; }
      L.push(n);
    }
    for (var l = L.length - 2; l >= 0; l--) {
      var f = L[l], c = L[l + 1];
      for (var yy = 0; yy < f.h; yy++) for (var xx = 0; xx < f.w; xx++) {
        var q = yy * f.w + xx, fw = Math.min(1, f.W[q]); if (fw >= 1) continue;
        // bilinear sample of the coarser level (normalised colour)
        var cx = Math.max(0, Math.min(c.w - 1, (xx + 0.5) / 2 - 0.5)), cy = Math.max(0, Math.min(c.h - 1, (yy + 0.5) / 2 - 0.5)), x0 = Math.floor(cx), y0 = Math.floor(cy), x1 = Math.min(c.w - 1, x0 + 1), y1 = Math.min(c.h - 1, y0 + 1), tx = cx - x0, ty = cy - y0;
        var r = 0, g = 0, bb = 0, ws = 0;
        [[x0, y0, (1 - tx) * (1 - ty)], [x1, y0, tx * (1 - ty)], [x0, y1, (1 - tx) * ty], [x1, y1, tx * ty]].forEach(function (z) { var e = z[1] * c.w + z[0], cw = c.W[e]; if (cw > 0) { r += c.R[e] / cw * z[2]; g += c.G[e] / cw * z[2]; bb += c.B[e] / cw * z[2]; ws += z[2]; } });
        if (ws > 0) { r /= ws; g /= ws; bb /= ws; }
        var k2 = 1 - fw; f.R[q] += r * k2; f.G[q] += g * k2; f.B[q] += bb * k2; f.W[q] = 1;
      }
    }
    var F = L[0];
    for (var m = 0; m < w * h; m++) if (hole[m]) { var ww = F.W[m] || 1; d[m * 4] = F.R[m] / ww; d[m * 4 + 1] = F.G[m] / ww; d[m * 4 + 2] = F.B[m] / ww; d[m * 4 + 3] = 255; }
  }

  // Words inside an AI box: keep only the letters (pixels unlike the box's edge colour), so the background around
  // them doesn't slide in as a rectangle.
  function letterMask(src, mk, box) {
    var x0 = Math.max(0, Math.floor(box[0])), y0 = Math.max(0, Math.floor(box[1])), bw = Math.min(src.width - x0, Math.ceil(box[2])), bh = Math.min(src.height - y0, Math.ceil(box[3]));
    if (bw < 3 || bh < 3) return;
    var d = src.getContext('2d').getImageData(x0, y0, bw, bh).data, edge = [];
    for (var x = 0; x < bw; x++) { edge.push(x, (bh - 1) * bw + x); } for (var y = 0; y < bh; y++) { edge.push(y * bw, y * bw + bw - 1); }
    var rs = [], gs = [], bs = []; edge.forEach(function (i) { rs.push(d[i * 4]); gs.push(d[i * 4 + 1]); bs.push(d[i * 4 + 2]); });
    function med(a) { a.sort(function (p, q) { return p - q; }); return a[a.length >> 1]; }
    var R0 = med(rs), G0 = med(gs), B0 = med(bs), m = mk.getContext('2d'), out = m.createImageData(bw, bh), on = new Uint8Array(bw * bh);
    for (var i = 0; i < bw * bh; i++) if (Math.abs(d[i * 4] - R0) + Math.abs(d[i * 4 + 1] - G0) + Math.abs(d[i * 4 + 2] - B0) > 70) on[i] = 1;
    var grow = Math.max(2, Math.round(Math.min(bw, bh) * 0.04));
    for (var yy = 0; yy < bh; yy++) for (var xx = 0; xx < bw; xx++) {
      var hit = 0; for (var dy = -grow; dy <= grow && !hit; dy++) for (var dx = -grow; dx <= grow; dx++) { var X = xx + dx, Y = yy + dy; if (X >= 0 && Y >= 0 && X < bw && Y < bh && on[Y * bw + X]) { hit = 1; break; } }
      if (hit) { var o = (yy * bw + xx) * 4; out.data[o] = out.data[o + 1] = out.data[o + 2] = 255; out.data[o + 3] = 255; }
    }
    m.putImageData(out, x0, y0);
  }

  /** Builds a scene (same as build()) from a flat picture and its brushed parts [{type, label, mask (canvas)}]. */
  function fromImage(src, regions, name) {
    var w = src.width, h = src.height, base = canvas(w, h), bx = base.getContext('2d'); bx.drawImage(src, 0, 0);
    var img = bx.getImageData(0, 0, w, h), hole = new Uint8Array(w * h), parts = [], els = [];
    parts.push({ i: 0, el: { i: 0, type: 'background', kind: 'background', name: 'Background', label: 'Background' }, pic: base, x: 0, y: 0, w: w, h: h });
    els.push(parts[0].el);
    regions.forEach(function (r, n) {
      // The brushed area, grown by 1px (so no faint outline of a moving part stays behind).
      var md = r.mask.getContext('2d').getImageData(0, 0, w, h).data, on = new Uint8Array(w * h), x0 = w, y0 = h, x1 = -1, y1 = -1;
      for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) if (md[(y * w + x) * 4 + 3] > 20) { var q = y * w + x; on[q] = 1; if (x > 0) on[q - 1] = 1; if (x < w - 1) on[q + 1] = 1; if (y > 0) on[q - w] = 1; if (y < h - 1) on[q + w] = 1; }
      for (var y3 = 0; y3 < h; y3++) for (var x3 = 0; x3 < w; x3++) if (on[y3 * w + x3]) { hole[y3 * w + x3] = 1; if (x3 < x0) x0 = x3; if (x3 > x1) x1 = x3; if (y3 < y0) y0 = y3; if (y3 > y1) y1 = y3; }
      if (x1 < 0) return;
      var pw = x1 - x0 + 1, ph = y1 - y0 + 1, pic = canvas(pw, ph), pc = pic.getContext('2d');
      // Sharp-edged cut (in or out, like the hole behind it), so a part that isn't moving matches the picture exactly.
      pc.drawImage(src, x0, y0, pw, ph, 0, 0, pw, ph);
      var pd = pc.getImageData(0, 0, pw, ph), pa = pd.data;
      for (var yy = 0; yy < ph; yy++) for (var xx = 0; xx < pw; xx++) { var o = (yy * pw + xx) * 4; pa[o + 3] = on[(y0 + yy) * w + x0 + xx] ? 255 : 0; }
      pc.putImageData(pd, 0, 0);
      var prot = /^(phone|price|date|address)$/.test(r.type), type = prot ? 'protected' : r.type, i = n + 1;
      var el = { i: i, type: type, kind: prot ? r.type : type === 'photo' ? photoKind(r.label || '', '') : type, name: FLAT_TYPES[r.type] || r.type, label: r.label || String(FLAT_TYPES[r.type] || r.type).replace(/^\S+\s/, ''), box: { x: x0, y: y0, w: pw, h: ph }, text: isWordType(r.type) ? (r.label || '') : undefined };
      els.push(el); parts.push({ i: i, el: el, pic: pic, x: x0, y: y0, w: pw, h: ph });
    });
    inpaint(img.data, hole, w, h); bx.putImageData(img, 0, 0);
    var whole = canvas(w, h); whole.getContext('2d').drawImage(src, 0, 0);
    var c0 = src.getContext('2d').getImageData(0, 0, 1, 1).data;
    return { w: w, h: h, k: 1, W: w, H: h, bg: 'rgb(' + c0[0] + ',' + c0[1] + ',' + c0[2] + ')', parts: parts, els: els, whole: whole, cache: {}, flat: true, name: name || 'Flat picture' };
  }

  /** The brush screen. opts: { suggest(dataUrl) → Promise<{parts, note}>, onDone(scene), onCancel() }. */
  function flatEditor(host, image, opts) {
    opts = opts || {};
    var k = Math.min(1, 1100 / Math.max(image.naturalWidth || image.width, image.naturalHeight || image.height));
    var W = Math.round((image.naturalWidth || image.width) * k), H = Math.round((image.naturalHeight || image.height) * k);
    var src = canvas(W, H); src.getContext('2d').drawImage(image, 0, 0, W, H);
    var regions = [], cur = -1, erase = false, size = Math.round(Math.max(W, H) / 40);
    function E(tag, attrs, kids) { var e = document.createElement(tag); Object.keys(attrs || {}).forEach(function (a) { if (a === 'text') e.textContent = attrs[a]; else if (a.indexOf('on') === 0) e[a] = attrs[a]; else e.setAttribute(a, attrs[a]); }); (kids || []).forEach(function (c) { if (c) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); }); return e; }
    var view = canvas(W, H); view.className = 'mf-canvas'; view.style.touchAction = 'none';
    var list = E('div', { class: 'mf-list' }), msg = E('p', { class: 'admin-meta mf-msg', text: 'Tap “＋ New part”, choose what it is, then brush over it. Or let the AI suggest the parts.' });
    var brushBtn = E('button', { class: 'admin-btn admin-btn--small is-on', type: 'button', text: '🖌 Brush', onclick: function () { erase = false; brushBtn.classList.add('is-on'); eraseBtn.classList.remove('is-on'); } });
    var eraseBtn = E('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '🧽 Eraser', onclick: function () { erase = true; eraseBtn.classList.add('is-on'); brushBtn.classList.remove('is-on'); } });
    var sizeIn = E('input', { type: 'range', min: '4', max: String(Math.round(Math.max(W, H) / 8)), value: String(size), 'aria-label': 'Brush size' }); sizeIn.oninput = function () { size = +sizeIn.value; };
    var typeSel = E('select', { 'aria-label': 'What the new part is' }, Object.keys(FLAT_TYPES).map(function (t) { return E('option', { value: t, text: FLAT_TYPES[t] }); }));
    var aiBtn = opts.suggest ? E('button', { class: 'admin-btn', type: 'button', text: '✨ Suggest animated parts', onclick: suggest }) : null;
    var done = E('button', { class: 'admin-btn admin-btn--primary', type: 'button', text: '🎬 Animate it', onclick: finish });
    host.textContent = '';
    host.appendChild(E('div', { class: 'mf' }, [
      E('div', { class: 'admin-actions' }, [aiBtn, E('button', { class: 'admin-btn', type: 'button', text: '＋ New part', onclick: function () { add(typeSel.value, ''); } }), typeSel]),
      E('div', { class: 'mf-stage' }, [view]),
      E('div', { class: 'admin-actions mf-tools' }, [brushBtn, eraseBtn, E('label', { class: 'mo-lab' }, ['Size ', sizeIn])]),
      msg, list,
      E('div', { class: 'admin-actions' }, [done, E('button', { class: 'admin-btn', type: 'button', text: 'Cancel', onclick: function () { if (opts.onCancel) opts.onCancel(); } })])]));
    function add(type, label, box) {
      var mk = canvas(W, H), r = { type: type, label: label || '', mask: mk, color: COLORS[regions.length % COLORS.length] };
      if (box) {
        var b = [box[0] / 100 * W, box[1] / 100 * H, box[2] / 100 * W, box[3] / 100 * H];
        if (isWordType(type)) letterMask(src, mk, b); else { var m = mk.getContext('2d'); m.fillStyle = '#fff'; if (type === 'badge' || type === 'logo') { m.beginPath(); m.ellipse(b[0] + b[2] / 2, b[1] + b[3] / 2, b[2] / 2, b[3] / 2, 0, 0, Math.PI * 2); m.fill(); if (type === 'logo') m.fillRect(b[0], b[1], b[2], b[3]); } else m.fillRect(b[0], b[1], b[2], b[3]); }
      }
      regions.push(r); cur = regions.length - 1; drawList(); paint();
    }
    function drawList() {
      list.textContent = '';
      regions.forEach(function (r, n) {
        var sel = E('select', { 'aria-label': 'Part type' }, Object.keys(FLAT_TYPES).map(function (t) { return E('option', { value: t, text: FLAT_TYPES[t] }); })); sel.value = r.type; sel.onchange = function () { r.type = sel.value; };
        var lab = E('input', { value: r.label, placeholder: 'e.g. Happy Birthday', 'aria-label': 'Name' }); lab.oninput = function () { r.label = lab.value; };
        var row = E('div', { class: 'mf-row' + (n === cur ? ' is-on' : '') }, [E('span', { class: 'mf-dot', style: 'background:' + r.color }), sel, lab,
          E('button', { class: 'admin-btn admin-btn--small', type: 'button', text: '✕', 'aria-label': 'Remove part', onclick: function (ev) { ev.stopPropagation(); regions.splice(n, 1); cur = Math.min(cur, regions.length - 1); drawList(); paint(); } })]);
        row.onclick = function (ev) { if (ev.target.tagName === 'SELECT' || ev.target.tagName === 'INPUT') { cur = n; return; } cur = n; drawList(); paint(); };
        list.appendChild(row);
      });
    }
    function paint() {
      var c = view.getContext('2d'); c.clearRect(0, 0, W, H); c.drawImage(src, 0, 0);
      var tint = canvas(W, H), t = tint.getContext('2d');
      regions.forEach(function (r, n) {
        t.clearRect(0, 0, W, H); t.globalCompositeOperation = 'source-over'; t.drawImage(r.mask, 0, 0); t.globalCompositeOperation = 'source-in'; t.fillStyle = r.color; t.fillRect(0, 0, W, H);
        c.globalAlpha = n === cur ? 0.55 : 0.35; c.drawImage(tint, 0, 0); c.globalAlpha = 1;
      });
    }
    var down = false, last = null;
    function at(ev) { var b = view.getBoundingClientRect(); return { x: (ev.clientX - b.left) * W / b.width, y: (ev.clientY - b.top) * H / b.height }; }
    function stroke(p) {
      if (cur < 0) { add(typeSel.value, ''); }
      var m = regions[cur].mask.getContext('2d'); m.save(); m.globalCompositeOperation = erase ? 'destination-out' : 'source-over'; m.strokeStyle = m.fillStyle = '#fff'; m.lineCap = 'round'; m.lineWidth = size;
      m.beginPath(); if (last) { m.moveTo(last.x, last.y); m.lineTo(p.x, p.y); m.stroke(); } else { m.arc(p.x, p.y, size / 2, 0, Math.PI * 2); m.fill(); } m.restore();
      last = p; paint();
    }
    view.addEventListener('pointerdown', function (ev) { down = true; last = null; view.setPointerCapture(ev.pointerId); stroke(at(ev)); ev.preventDefault(); });
    view.addEventListener('pointermove', function (ev) { if (down) stroke(at(ev)); });
    ['pointerup', 'pointercancel'].forEach(function (n) { view.addEventListener(n, function () { down = false; last = null; }); });
    function suggest() {
      aiBtn.disabled = true; msg.textContent = '✨ Looking at the picture…';
      var k2 = Math.min(1, 1024 / Math.max(W, H)), sm = canvas(W * k2, H * k2); sm.getContext('2d').drawImage(src, 0, 0, sm.width, sm.height);
      opts.suggest(sm.toDataURL('image/jpeg', 0.85)).then(function (j) {
        (j.parts || []).forEach(function (p) { add(p.type, p.label, p.box); });
        msg.textContent = (j.parts && j.parts.length ? '✨ ' + j.parts.length + ' parts suggested. Check each one: brush to add, eraser to remove, ✕ to drop a part. ' : '') + (j.note || '');
      }).catch(function (e) { msg.textContent = (e && e.message) || 'Couldn’t suggest parts. Brush them yourself.'; }).then(function () { aiBtn.disabled = false; });
    }
    function finish() {
      if (!regions.length) { msg.textContent = 'Brush at least one part first (the parts you brush are the ones that move).'; return; }
      done.disabled = true; msg.textContent = 'Getting it ready…';
      setTimeout(function () { var sc = fromImage(src, regions); done.disabled = false; if (opts.onDone) opts.onDone(sc); }, 20);
    }
    paint();
    return { regions: regions, add: add, finish: finish, src: src };
  }

  root.SirMotion = Object.assign({}, core, { build: build, frame: draw, preview: preview, fromImage: fromImage, flatEditor: flatEditor, inpaint: inpaint, FLAT_TYPES: FLAT_TYPES });
})(typeof window !== 'undefined' ? window : this);
