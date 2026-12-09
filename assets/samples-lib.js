// Small shared helpers for the design samples page and the order form (also loaded by the tests in Node).
//   SirSamplesLib.parseOrder(search)  → what "Order this look" asked for: service, layout, look, size, animation
//   SirSamplesLib.match(sample, filters) → does a sample pass the filters (business, occasion, colour, design type)
(function (root) {
  'use strict';
  var SIZES = { post: 'WhatsApp / Instagram post (square)', square: 'WhatsApp / Instagram post (square)', status: 'WhatsApp / Instagram status (tall)', a4: 'A4 print', card: 'Business card' };
  function parseOrder(search) {
    var q = new URLSearchParams(String(search || '').replace(/^\?/, ''));
    var clean = function (v, n) { return String(v || '').replace(/[<>"]/g, '').trim().slice(0, n || 60); };
    var size = clean(q.get('size'), 12);
    return { svc: clean(q.get('d'), 20), layout: clean(q.get('layout')), look: clean(q.get('look')), size: SIZES[size] ? size : '', sizeLabel: SIZES[size] || '',
      animated: q.get('animated') === '1', anim: clean(q.get('anim'), 30), sample: clean(q.get('sample'), 40) };
  }
  function match(s, f) {
    f = f || {};
    return (!f.biz || s.set === f.biz) && (!f.occ || s.occasion === f.occ) && (!f.col || s.colour === f.col) && (!f.type || s.type === f.type);
  }
  var lib = { parseOrder: parseOrder, match: match, SIZES: SIZES };
  if (typeof module === 'object' && module.exports) module.exports = lib;
  root.SirSamplesLib = lib;
})(typeof window !== 'undefined' ? window : globalThis);
