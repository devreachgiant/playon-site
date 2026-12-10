/* Play On: published content layer.
   Public, small, no edit controls. It does two things:
   1. applies content.json (the published text, links, images, hidden sections);
   2. loads the editor (admin.js) only when the address ends in #admin. */
(function () {
  'use strict';
  var NS = (window.PlayOnContent = {});
  var EMPTY = function () { return { v: 1, text: {}, links: {}, images: {}, hidden: [] }; };
  var content = EMPTY();

  var LABELS = {
    header: 'Header', hero: 'Hero', s2: 'The transition', s3: 'What Play On is',
    s4: 'The difference', six: 'Why eight men', s6: 'How a circle works', s5: 'Membership',
    s8: 'The founder', s9: 'What Play On is not', s10: 'Gifted first circle',
    s11: 'Join Play On', faq: 'Questions', cta: 'Closing call to action', foot: 'Footer',
    'm-hero': 'Membership intro', 'm-options': 'Membership options', 'm-foot': 'Membership footer'
  };
  var SKIP = /^(SCRIPT|STYLE|SVG|TITLE|TEXTAREA|NOSCRIPT|HELMET|TEMPLATE)$/i;

  var origText = new WeakMap(), lastSet = new WeakMap(), keyOf = new WeakMap();
  var origHref = new WeakMap(), origImg = new WeakMap();
  var linkKey = new WeakMap(), imgKey = new WeakMap();

  NS.labels = LABELS;
  NS.empty = EMPTY;
  NS.get = function () { return content; };
  NS.use = function (c) {
    content = normalise(c);
    NS.apply();
  };

  function normalise(c) {
    var o = EMPTY();
    if (c && typeof c === 'object') {
      ['text', 'links', 'images'].forEach(function (k) {
        if (c[k] && typeof c[k] === 'object' && !Array.isArray(c[k])) o[k] = JSON.parse(JSON.stringify(c[k]));
      });
      if (Array.isArray(c.hidden)) o.hidden = c.hidden.slice();
    }
    return o;
  }

  NS.regions = function () {
    var out = [];
    var hdr = document.querySelector('header.hdr');
    var sheet = document.querySelector('nav.sheet');
    var hEls = [hdr, sheet].filter(Boolean);
    if (hEls.length) out.push({ id: 'header', label: LABELS.header, els: hEls, canHide: false });
    var secs = document.querySelectorAll('[data-sec]');
    for (var i = 0; i < secs.length; i++) {
      var el = secs[i];
      if (el.closest('.wz') || el.closest('[data-pa]')) continue;
      var id = el.getAttribute('data-sec');
      out.push({ id: id, label: LABELS[id] || id, els: [el], canHide: id !== 'foot' && id !== 'hero' });
    }
    return out;
  };

  function textNodes(root) {
    var list = [];
    var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: function (n) {
        if (!n.nodeValue || !n.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
        var p = n.parentNode;
        if (!p || SKIP.test(p.nodeName)) return NodeFilter.FILTER_REJECT;
        if (p.closest && (p.closest('svg') || p.closest('[data-pa]') || p.closest('.wz'))) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    while (w.nextNode()) list.push(w.currentNode);
    return list;
  }

  /* Index every editable piece. Keys are stable: section id + the original
     wording + which repeat of that wording it is inside the block. */
  NS.scan = function () {
    var regions = NS.regions();
    regions.forEach(function (r) {
      r.texts = []; r.links = []; r.images = [];
      r.els.forEach(function (root) {
        var seen = {}, lseen = {}, iseen = {};
        textNodes(root).forEach(function (n) {
          if (!origText.has(n)) origText.set(n, n.nodeValue);
          else if (lastSet.has(n) && n.nodeValue !== lastSet.get(n)) origText.set(n, n.nodeValue);
          var o = origText.get(n).trim();
          var c = seen[o] = (seen[o] || 0) + 1;
          var key = r.id + '|' + (c - 1) + '|' + o;
          keyOf.set(n, key);
          r.texts.push({ node: n, key: key, orig: o });
        });
        var as = root.querySelectorAll('a[href]');
        for (var a = 0; a < as.length; a++) {
          var el = as[a];
          if (el.closest('[data-pa]')) continue;
          if (!origHref.has(el)) origHref.set(el, el.getAttribute('href'));
          var oh = origHref.get(el);
          var lc = lseen[oh] = (lseen[oh] || 0) + 1;
          var lk = r.id + '|' + (lc - 1) + '|' + oh;
          linkKey.set(el, lk);
          r.links.push({ el: el, key: lk, orig: oh });
        }
        var ims = root.querySelectorAll('img');
        for (var m = 0; m < ims.length; m++) {
          var im = ims[m];
          if (!origImg.has(im)) origImg.set(im, { src: im.getAttribute('src'), alt: im.getAttribute('alt') || '' });
          var oi = origImg.get(im).src;
          var ic = iseen[oi] = (iseen[oi] || 0) + 1;
          var ik = r.id + '|' + (ic - 1) + '|' + oi;
          imgKey.set(im, ik);
          r.images.push({ el: im, key: ik, orig: origImg.get(im) });
        }
      });
    });
    return regions;
  };

  NS.keyForNode = function (n) { return keyOf.get(n); };
  NS.originalOf = function (n) { return (origText.get(n) || n.nodeValue).trim(); };
  NS.keyForLink = function (el) { return linkKey.get(el); };
  NS.originalHref = function (el) { return origHref.get(el); };
  NS.keyForImg = function (el) { return imgKey.get(el); };
  NS.originalImg = function (el) { return origImg.get(el); };

  NS.apply = function () {
    var regions = NS.scan();
    regions.forEach(function (r) {
      r.texts.forEach(function (t) {
        var o = origText.get(t.node);
        var want = o;
        if (Object.prototype.hasOwnProperty.call(content.text, t.key)) {
          var lead = /^\s*/.exec(o)[0], trail = /\s*$/.exec(o)[0];
          want = lead + content.text[t.key] + trail;
        }
        if (t.node.nodeValue !== want) t.node.nodeValue = want;
        lastSet.set(t.node, want);
      });
      r.links.forEach(function (l) {
        var want = Object.prototype.hasOwnProperty.call(content.links, l.key) ? content.links[l.key] : l.orig;
        if (l.el.getAttribute('href') !== want) l.el.setAttribute('href', want);
      });
      r.images.forEach(function (im) {
        var v = content.images[im.key];
        var src = v && v.src ? v.src : im.orig.src;
        var alt = v && typeof v.alt === 'string' ? v.alt : im.orig.alt;
        if (im.el.getAttribute('src') !== src) im.el.setAttribute('src', src);
        if ((im.el.getAttribute('alt') || '') !== alt) im.el.setAttribute('alt', alt);
      });
      var hide = r.canHide && content.hidden.indexOf(r.id) >= 0;
      r.els.forEach(function (el) {
        if (hide) { if (!el.hasAttribute('data-pa-hidden')) el.setAttribute('data-pa-hidden', ''); }
        else if (el.hasAttribute('data-pa-hidden')) el.removeAttribute('data-pa-hidden');
      });
    });
    return regions;
  };

  /* ---- start ---- */
  var st = document.createElement('style');
  st.textContent = '[data-pa-hidden]{display:none!important}';
  document.head.appendChild(st);

  var queued = false;
  function queue() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(function () { queued = false; NS.apply(); });
  }

  function start() {
    var mo = new MutationObserver(queue);
    mo.observe(document.body, { childList: true, subtree: true });
    fetch('content.json', { cache: 'no-cache' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { NS.published = normalise(j); if (!NS.adminActive) NS.use(j); })
      .catch(function () { NS.published = EMPTY(); });
    NS.apply();
  }

  /* ---- the editor loads only for #admin ---- */
  var loading = false;
  function loadAdmin() {
    if (loading || window.PlayOnAdmin) { if (window.PlayOnAdmin) window.PlayOnAdmin.open(); return; }
    loading = true;
    var s = document.createElement('script');
    s.src = 'admin.js';
    s.onload = function () { loading = false; };
    document.head.appendChild(s);
  }
  function wantAdmin() {
    var live = false;
    try { live = !!sessionStorage.getItem('pa.t'); } catch (e) {}
    return location.hash === '#admin' || live;
  }
  window.addEventListener('hashchange', function () { if (location.hash === '#admin') loadAdmin(); });

  // The page builds itself after load; wait for it, then start.
  var tries = 0;
  (function wait() {
    if (document.querySelector('[data-sec]') || tries > 200) {
      start();
      if (wantAdmin()) loadAdmin();
      return;
    }
    tries++;
    setTimeout(wait, 50);
  })();
})();
