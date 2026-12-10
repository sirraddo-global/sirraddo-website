// 🎬 The public "Animate your flyer" page (switched on in Admin → Settings → Order desk).
// 1 upload → 2 brush what moves → 3 pick a look (free preview with PREVIEW across it, made on this phone)
// → 4 details → the full video is recorded on this phone and sent to us privately → pay. We check it, then send it.
(function () {
  'use strict';
  var M = window.SirMotion, AM = window.AM || {}, $ = function (id) { return document.getElementById(id); };
  var scene = null, plan = null, plans = [], minis = [], big = null, flyerName = 'flyer';
  function naira(x) { return '₦' + Number(x || 0).toLocaleString('en-NG'); }
  function show(id) { ['s2', 's3', 's4'].forEach(function (k) { $(k).hidden = ['s2', 's3', 's4'].indexOf(k) > ['s2', 's3', 's4'].indexOf(id); }); $(id).scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  function stopAll() { minis.forEach(function (p) { p.stop(); }); minis = []; if (big) { big.stop(); big = null; } }

  // 1. Upload
  $('file').addEventListener('change', function () {
    var f = this.files && this.files[0]; if (!f) return;
    if (!/^image\//.test(f.type)) { alert('Please choose a picture (JPG or PNG).'); return; }
    flyerName = f.name || 'flyer';
    var im = new Image();
    im.onload = function () {
      stopAll(); $('s3').hidden = true; $('s4').hidden = true; $('s2').hidden = false;
      M.flatEditor($('brush'), im, {
        onCancel: function () { $('s2').hidden = true; $('file').value = ''; },
        onDone: function (sc) { scene = sc; pick(); show('s3'); $('s4').hidden = false; }
      });
      $('s2').scrollIntoView({ behavior: 'smooth' });
    };
    im.onerror = function () { alert('Couldn’t open that picture. Try another one.'); };
    im.src = URL.createObjectURL(f);
  });

  // 3. Looks for the occasion, each with a small live preview, and the big preview.
  (AM.occasions || []).forEach(function (o) { var x = document.createElement('option'); x.value = o; x.textContent = o; $('occ').appendChild(x); });
  $('occ').addEventListener('change', pick);
  $('back2').addEventListener('click', function () { stopAll(); $('s3').hidden = true; $('s4').hidden = true; $('s2').scrollIntoView({ behavior: 'smooth' }); });
  function pick() {
    if (!scene) return;
    stopAll(); $('plans').textContent = '';
    plans = M.suggestPlans(scene.els, $('occ').value, M.PRESETS, 3);
    plans.forEach(function (p, i) {
      var cv = document.createElement('canvas'), k = 120 / Math.max(scene.w, scene.h); cv.width = Math.round(scene.w * k); cv.height = Math.round(scene.h * k);
      var b = document.createElement('button'); b.type = 'button'; b.className = 'plan' + (i === 0 ? ' on' : '');
      var nm = document.createElement('b'); nm.textContent = p.label; b.appendChild(cv); b.appendChild(nm);
      b.addEventListener('click', function () { use(i); Array.prototype.forEach.call($('plans').children, function (x) { x.classList.toggle('on', x === b); }); });
      $('plans').appendChild(b); minis.push(M.preview(cv, scene, p, { fps: 12 }));
    });
    use(0);
  }
  function use(i) {
    plan = plans[i];
    if (big) big.stop();
    var F = fmt(), cv = $('pv'); cv.width = F.w / 3; cv.height = F.h / 3;
    big = M.preview(cv, scene, plan);
  }
  function fmt() { var f = $('fmt').value; return f === 'square' ? { w: 1080, h: 1080 } : f === 'portrait' ? { w: 1080, h: 1350 } : { w: 1080, h: 1920 }; }
  $('fmt').addEventListener('change', function () { if (plan) use(plans.indexOf(plan)); });

  // 4. Standard or AI motion, and the permission ticks for AI.
  var kinds = [['standard', 'Standard animation', AM.price, 'What you see in the preview, without PREVIEW across it.']];
  if (AM.ai) kinds.push(['ai', 'AI motion: the photo comes alive', AM.ai, 'People smile and move, steam rises… made by AI, checked by us.']);
  kinds.forEach(function (k, i) {
    var l = document.createElement('label'); l.className = 'kind';
    l.innerHTML = '<input type="radio" name="kind" value="' + k[0] + '"' + (i ? '' : ' checked') + '><span><b></b> · <span class="p"></span><br><span class="muted"></span></span>';
    l.querySelector('b').textContent = k[1]; l.querySelector('.p').textContent = naira(k[2]); l.querySelector('.muted').textContent = k[3];
    $('kinds').appendChild(l);
  });
  function kind() { var x = document.querySelector('input[name=kind]:checked'); return x ? x.value : 'standard'; }
  function price() { return kind() === 'ai' ? AM.ai : AM.price; }
  function sync() { $('aiOk').hidden = kind() !== 'ai'; $('gRow').hidden = $('child').value !== 'yes'; $('go').textContent = 'Order and pay ' + naira(price()); }
  document.addEventListener('change', function (e) { if (e.target.name === 'kind' || e.target.id === 'child') sync(); });
  sync();

  function say(t, ok) { $('msg').textContent = t; $('msg').className = 'msg' + (ok ? ' ok' : ''); }
  $('go').addEventListener('click', function () {
    if (!scene || !plan) { say('Upload your flyer and choose what moves first.'); return; }
    var name = $('nm').value.trim(), ph = $('ph').value.trim();
    if (name.length < 2) { say('Please type your name.'); $('nm').focus(); return; }
    if (ph.replace(/\D/g, '').length < 10) { say('Please type your WhatsApp number.'); $('ph').focus(); return; }
    var consent = null;
    if (kind() === 'ai') {
      consent = { customer: $('c1').checked, people: $('c2').checked, child: $('child').value === 'yes' ? true : $('child').value === 'no' ? false : null, guardian: $('c3').checked };
      if (!consent.customer || !consent.people || consent.child === null || (consent.child && !consent.guardian)) { say('Please tick the permission boxes for AI motion.'); return; }
    }
    $('go').disabled = true; say('Making your video on this phone… keep this page open.', true);
    record(function (err, video) {
      if (err) { $('go').disabled = false; say(err); return; }
      say('Sending your order…', true);
      var flyer = scene.whole.toDataURL('image/jpeg', 0.9);
      fetch('/api/order', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
        action: 'animate_order', t: AM.t, name: name, contact: ph, email: $('em').value.trim(), kind: kind(), consent: consent, occasion: $('occ').value,
        format: $('fmt').value, look: plan.label, wish: $('wish').value.trim(), plan: M.describe(scene.els, plan), length: plan.length, flyer: flyer, video: video }) })
        .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'Couldn’t send your order.'); return j; }); })
        .then(function (j) { say('✅ Order ' + j.ref + ' received. Taking you to payment…', true); if (j.pay) setTimeout(function () { location.href = j.pay; }, 900); })
        .catch(function (e) { $('go').disabled = false; say(e.message); });
    });
  });

  // The full video (no PREVIEW), recorded on this phone: 720 on the short side, 30 frames a second.
  function record(done) {
    if (!window.MediaRecorder) { done('This browser can’t make videos. Please open this page in Chrome.'); return; }
    var F = fmt(), k = 720 / Math.min(F.w, F.h), W = Math.round(F.w * k), H = Math.round(F.h * k), c = document.createElement('canvas'); c.width = W; c.height = H;
    var ctx = c.getContext('2d'), P = Object.assign({}, plan, { loop: false }), DUR = Math.max(5, P.length || 8);
    var types = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'], mime = types.filter(function (t) { return MediaRecorder.isTypeSupported(t); })[0];
    if (!mime) { done('This browser can’t make videos. Please open this page in Chrome.'); return; }
    var rec, chunks = [];
    try { rec = new MediaRecorder(c.captureStream(30), { mimeType: mime, videoBitsPerSecond: 2500000 }); } catch (e) { done('Couldn’t start making the video. Please try again in Chrome.'); return; }
    rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
    rec.onstop = function () {
      $('bar').hidden = true;
      var blob = new Blob(chunks, { type: mime.split(';')[0] });
      if (blob.size > 11 * 1024 * 1024) { done('The video came out too big. Choose a shorter look and try again.'); return; }
      var rd = new FileReader(); rd.onload = function () { done(null, String(rd.result)); }; rd.onerror = function () { done('Couldn’t read the video.'); }; rd.readAsDataURL(blob);
    };
    $('bar').hidden = false; var bar = $('bar').firstElementChild;
    M.frame(ctx, W, H, scene, P, 0); rec.start(500);
    var t0 = performance.now();
    (function tick() {
      var t = (performance.now() - t0) / 1000;
      bar.style.width = Math.min(100, t / DUR * 100) + '%';
      if (t >= DUR) { M.frame(ctx, W, H, scene, P, DUR); setTimeout(function () { rec.stop(); }, 150); return; }
      M.frame(ctx, W, H, scene, P, t); requestAnimationFrame(tick);
    })();
  }
})();
