/* Play On: admin editor.
   Loaded only when the address ends in #admin. Nothing here is shipped to
   normal visitors. The password is never stored: only a salted, slow hash. */
(function () {
  'use strict';
  if (window.PlayOnAdmin) return;
  var C = window.PlayOnContent;
  if (!C) return;

  var SALT = '3764ad5e1432a287e30dc5cabf842250';
  var VERIFIER = '30a7afed8841cf01fd5f55e35b1e2c6cedeaec83e4c41cd071ef466f53c3463a';
  var ITER = 150000;
  var DRAFT = 'playon.admin.draft.v1';
  var VERS = 'playon.admin.versions.v1';
  var MAX_VERSIONS = 5;

  var state = { authed: false, sec: null, fails: 0, lockUntil: 0, panel: null };
  var ui = {};

  /* ---------- helpers ---------- */
  function h(tag, attrs, kids) {
    var el = document.createElement(tag);
    el.setAttribute('data-pa', '');
    for (var k in (attrs || {})) {
      if (k === 'text') el.textContent = attrs[k];
      else if (k === 'class') el.className = attrs[k];
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), attrs[k]);
      else el.setAttribute(k, attrs[k]);
    }
    (kids || []).forEach(function (c) { if (c) el.appendChild(c); });
    return el;
  }
  function hex(buf) {
    return Array.prototype.map.call(new Uint8Array(buf), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
  }
  function unhex(s) {
    var a = new Uint8Array(s.length / 2);
    for (var i = 0; i < a.length; i++) a[i] = parseInt(s.substr(i * 2, 2), 16);
    return a;
  }
  function derive(pw) {
    var enc = new TextEncoder();
    return crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']).then(function (k) {
      return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(SALT), iterations: ITER }, k, 256);
    });
  }
  function sha(bytes) { return crypto.subtle.digest('SHA-256', bytes).then(hex); }
  function checkToken(tokHex) {
    try { return sha(unhex(tokHex)).then(function (v) { return v === VERIFIER; }); }
    catch (e) { return Promise.resolve(false); }
  }

  /* ---------- styles (palette, type and radii from the brand) ---------- */
  var css = [
    '[data-pa]{box-sizing:border-box;font-family:Manrope,sans-serif}',
    '[data-pa] *{box-sizing:border-box}',
    '.pa-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:44px;padding:0 22px;border:0;border-radius:999px;font:700 15px/1 Manrope,sans-serif;cursor:pointer;text-decoration:none;white-space:nowrap;transition:background .25s ease,color .25s ease}',
    '.pa-sage{background:#8FA68E;color:#0D0D0C}.pa-sage:hover{background:#A9BFA6}',
    '.pa-ghost{background:transparent;color:#ECE9E3;box-shadow:inset 0 0 0 1px rgba(236,233,227,.34)}.pa-ghost:hover{background:rgba(169,191,166,.12);box-shadow:inset 0 0 0 1px #A9BFA6}',
    '.pa-btn:focus-visible,.pa-in:focus-visible{outline:2px solid #A9BFA6;outline-offset:3px}',
    '.pa-lab{display:block;margin:0 0 8px;font:700 14px/1.2 Manrope,sans-serif;color:#8FA68E}',
    '.pa-in{width:100%;min-height:48px;padding:12px 14px;border-radius:12px;border:1px solid rgba(236,233,227,.22);background:#0D0D0C;color:#ECE9E3;font:500 16px/1.5 Manrope,sans-serif}',
    'textarea.pa-in{min-height:120px;resize:vertical}',
    '.pa-in:focus{outline:none;border-color:#8FA68E;box-shadow:0 0 0 3px rgba(143,166,142,.25)}',
    '.pa-err{margin:10px 0 0;font:600 14px/1.4 Manrope,sans-serif;color:#E7A593}',
    /* gate */
    '.pa-scrim{position:fixed;inset:0;z-index:200;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(13,13,12,.88);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px)}',
    '.pa-card{width:100%;max-width:420px;padding:32px;border-radius:22px;background:#161615;border:1px solid rgba(236,233,227,.1);color:#ECE9E3}',
    '.pa-card h2{margin:0 0 6px;font:600 28px/1.1 Manrope,sans-serif;letter-spacing:-.025em}',
    '.pa-card p.sub{margin:0 0 22px;font:500 16px/1.5 Manrope,sans-serif;color:rgba(236,233,227,.7)}',
    '.pa-row{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:20px}',
    /* bar */
    '.pa-bar{position:fixed;left:50%;bottom:20px;transform:translateX(-50%);z-index:150;display:flex;align-items:center;gap:10px;flex-wrap:wrap;justify-content:center;width:max-content;max-width:calc(100vw - 24px);padding:8px 8px 8px 20px;border-radius:999px;background:#161615;border:1px solid rgba(236,233,227,.14);color:#ECE9E3;box-shadow:0 12px 40px rgba(0,0,0,.45)}',
    '.pa-tag{display:inline-flex;align-items:center;gap:9px;font:700 15px/1 Manrope,sans-serif;color:#8FA68E}',
    '.pa-tag::before{content:"";width:8px;height:8px;border-radius:50%;background:currentColor}',
    '.pa-status{font:600 14px/1.2 Manrope,sans-serif;color:rgba(236,233,227,.7);padding-right:4px}',
    '@media (max-width:760px){.pa-bar{border-radius:22px;padding:12px;bottom:12px}.pa-status{display:none}}',
    /* section pills */
    '.pa-pills{position:absolute;top:16px;right:16px;z-index:60;display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end}',
    '.pa-pills.hdr{top:calc(100% + 10px)}',
    '.pa-pills .pa-btn{min-height:40px;padding:0 16px;font-size:14px;background:#161615;color:#ECE9E3;box-shadow:inset 0 0 0 1px rgba(143,166,142,.6)}',
    '.pa-pills .pa-btn:hover{background:#345A4D}',
    '.pa-pills .pa-btn.on{background:#8FA68E;color:#0D0D0C;box-shadow:none}',
    'body.pa-admin footer[data-sec]{position:relative}',
    /* edit mode */
    '[data-pa-edit] [data-pa-unit]{outline:1.5px dashed rgba(143,166,142,.8);outline-offset:3px;border-radius:6px;cursor:text}',
    '[data-pa-edit] [data-pa-unit]:hover{outline-style:solid;background:rgba(143,166,142,.16)}',
    '[data-pa-edit] [data-pa-unit].pa-cur{outline:2px solid #A9BFA6;background:rgba(143,166,142,.22)}',
    '[data-pa-edit] img{outline:1.5px dashed rgba(143,166,142,.8);outline-offset:-3px;cursor:pointer}',
    '[data-pa-edit] img:hover{outline-style:solid}',
    'body.pa-admin [data-pa-hidden]{display:block!important;opacity:.3}',
    /* keep everything visible while editing */
    'body.pa-admin .armed .rv,body.pa-admin .up{opacity:1!important;transform:none!important;animation:none!important}',
    'body.pa-admin .armed .sec:not(.in) .seat{opacity:1!important;transform:none!important}',
    /* drawer */
    '.pa-drawer{position:fixed;right:16px;top:92px;z-index:160;width:380px;max-height:calc(100vh - 190px);overflow:auto;padding:24px;border-radius:22px;background:#161615;border:1px solid rgba(236,233,227,.14);color:#ECE9E3;box-shadow:0 20px 60px rgba(0,0,0,.5)}',
    '.pa-drawer h3{margin:0 0 4px;font:600 22px/1.15 Manrope,sans-serif;letter-spacing:-.02em}',
    '.pa-chip{display:inline-flex;margin:0 0 18px;padding:6px 12px;border-radius:999px;border:1px solid rgba(143,166,142,.38);font:700 13px/1 Manrope,sans-serif;color:#8FA68E}',
    '.pa-field{margin-bottom:18px}',
    '.pa-sub2{margin:0 0 16px;font:500 15px/1.5 Manrope,sans-serif;color:rgba(236,233,227,.7)}',
    '.pa-note{min-height:20px;margin:0 0 10px;font:600 14px/1.4 Manrope,sans-serif;color:#A9BFA6}',
    '.pa-empty{margin:0 0 18px;padding:18px;border-radius:12px;border:1px dashed rgba(236,233,227,.25);font:500 15px/1.5 Manrope,sans-serif;color:rgba(236,233,227,.7)}',
    '.pa-vers{list-style:none;margin:0 0 18px;padding:0;display:flex;flex-direction:column;gap:8px}',
    '.pa-ver{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 14px;border-radius:12px;background:#0D0D0C;border:1px solid rgba(236,233,227,.1)}',
    '.pa-ver-t{display:flex;flex-direction:column;gap:3px;min-width:0}.pa-ver-t b{font:700 15px/1.2 Manrope,sans-serif}.pa-ver-t span{font:500 13px/1.3 Manrope,sans-serif;color:rgba(236,233,227,.7)}',
    '.pa-btn.pa-sm{min-height:44px;padding:0 16px;font-size:14px}',
    '.pa-thumb{display:block;width:100%;max-height:160px;object-fit:cover;border-radius:12px;margin-bottom:14px;filter:grayscale(1)}',
    '@media (max-width:760px){.pa-drawer{left:12px;right:12px;top:auto;bottom:12px;width:auto;max-height:68vh}body.pa-panel-open .pa-bar{display:none}}'
  ].join('\n');

  /* ---------- draft storage ---------- */
  function loadDraft() {
    try { var j = JSON.parse(localStorage.getItem(DRAFT) || 'null'); return j; } catch (e) { return null; }
  }
  function saveDraft() {
    try { localStorage.setItem(DRAFT, JSON.stringify(C.get())); } catch (e) {
      setStatus('Could not save in this browser. Download the content file now.');
      return;
    }
    refreshStatus();
  }
  function count(c) {
    return Object.keys(c.text).length + Object.keys(c.links).length + Object.keys(c.images).length + c.hidden.length;
  }
  function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
  function refreshStatus() {
    var cur = C.get(), pub = C.published || C.empty();
    var n = count(cur);
    if (same(cur, pub)) setStatus('Matches the published page');
    else setStatus(n + (n === 1 ? ' change' : ' changes') + ' saved as a draft in this browser');
  }
  function setStatus(t) { if (ui.status) ui.status.textContent = t; }

  /* ---------- gate ---------- */
  function ensureStyle() {
    if (ui.style) return;
    var st = h('style', { text: css }); document.head.appendChild(st); ui.style = st;
  }
  function showGate() {
    if (ui.gate) return;
    ensureStyle();
    var err = h('p', { class: 'pa-err', role: 'alert', style: 'display:none' });
    var input = h('input', { class: 'pa-in', type: 'password', id: 'pa-pw', autocomplete: 'current-password', 'aria-label': 'Password' });
    var go = h('button', { class: 'pa-btn pa-sage', type: 'submit', text: 'Sign in' });
    var cancel = h('button', { class: 'pa-btn pa-ghost', type: 'button', text: 'Cancel', onclick: closeGate });
    var form = h('form', { onsubmit: submit }, [
      h('label', { class: 'pa-lab', for: 'pa-pw', text: 'Password' }), input, err,
      h('div', { class: 'pa-row' }, [go, cancel])
    ]);
    var card = h('div', { class: 'pa-card', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'pa-t' }, [
      h('h2', { id: 'pa-t', text: 'Admin sign in' }),
      h('p', { class: 'sub', text: 'Enter the admin password to edit this page.' }),
      form
    ]);
    var scrim = h('div', { class: 'pa-scrim', onkeydown: function (e) { if (e.key === 'Escape') closeGate(); } }, [card]);
    ui.gate = scrim; document.body.appendChild(scrim);
    setTimeout(function () { input.focus(); }, 30);

    function fail(msg) { err.textContent = msg; err.style.display = 'block'; go.disabled = false; input.select(); }
    function submit(e) {
      e.preventDefault();
      var now = Date.now();
      if (now < state.lockUntil) { fail('Too many tries. Wait ' + Math.ceil((state.lockUntil - now) / 1000) + ' seconds.'); return; }
      if (!window.crypto || !crypto.subtle) { fail('This browser cannot check the password here. Open the site over https.'); return; }
      go.disabled = true; err.style.display = 'none';
      derive(input.value).then(function (key) {
        return sha(key).then(function (v) { return { v: v, key: hex(key) }; });
      }).then(function (r) {
        if (r.v === VERIFIER) {
          try { sessionStorage.setItem('pa.t', r.key); } catch (e) {}
          closeGate(true); enter();
        } else {
          state.fails++;
          if (state.fails >= 3) state.lockUntil = Date.now() + Math.min(60000, 2000 * Math.pow(2, state.fails - 3));
          fail('That password is not right. Try again.');
        }
      }).catch(function () { fail('Something went wrong. Try again.'); });
    }
  }
  function closeGate(ok) {
    if (ui.gate) { ui.gate.remove(); ui.gate = null; }
    if (ok !== true) {
      try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
    }
  }

  /* ---------- admin mode ---------- */
  function enter() {
    if (state.authed) return;
    state.authed = true;
    C.adminActive = true;
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
    ensureStyle();
    document.body.classList.add('pa-admin');
    var d = loadDraft();
    C.use(d || C.published || C.empty());
    buildBar();
    refreshPills();
    refreshStatus();
    ui.mo = new MutationObserver(function (list) {
      var ours = list.every(function (m) { return m.target.nodeType === 1 && m.target.closest && m.target.closest('[data-pa]'); });
      if (ours) return;
      clearTimeout(ui.t);
      ui.t = setTimeout(function () { refreshPills(); if (state.sec) markUnits(); }, 120);
    });
    ui.mo.observe(document.body, { childList: true, subtree: true });
    document.addEventListener('click', onClick, true);
    document.addEventListener('keydown', onKey, true);
  }
  function leave() {
    try { sessionStorage.removeItem('pa.t'); } catch (e) {}
    closePanel(); setSection(null);
    document.removeEventListener('click', onClick, true);
    document.removeEventListener('keydown', onKey, true);
    if (ui.mo) ui.mo.disconnect();
    document.querySelectorAll('[data-pa]').forEach(function (n) { n.remove(); });
    document.body.classList.remove('pa-admin');
    ui = {}; state.authed = false; C.adminActive = false;
    C.use(C.published || C.empty());
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
  }

  function buildBar() {
    ui.status = h('span', { class: 'pa-status', 'aria-live': 'polite' });
    var bar = h('div', { class: 'pa-bar', role: 'region', 'aria-label': 'Admin' }, [
      h('span', { class: 'pa-tag', text: 'Admin' }),
      ui.status,
      h('button', { class: 'pa-btn pa-sage', type: 'button', text: 'Download content file', onclick: download }),
      h('button', { class: 'pa-btn pa-ghost', type: 'button', text: 'Version history', onclick: function () { openHistory(); } }),
      h('button', { class: 'pa-btn pa-ghost', type: 'button', text: 'Discard draft', onclick: discard }),
      h('button', { class: 'pa-btn pa-ghost', type: 'button', text: 'Sign out', onclick: leave })
    ]);
    ui.bar = bar; document.body.appendChild(bar);
  }

  function download() {
    addVersion('Downloaded for publishing');
    var blob = new Blob([JSON.stringify(C.get(), null, 2)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'content.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
    setStatus('Downloaded content.json. Add it to the site folder and publish again.');
  }
  function discard() {
    if (!count(C.get()) && !loadDraft()) { setStatus('There is no draft to discard'); return; }
    addVersion('Before discard');
    try { localStorage.removeItem(DRAFT); } catch (e) {}
    closePanel();
    C.use(C.published || C.empty());
    refreshStatus();
    setStatus('Draft discarded. Showing the published page.');
  }


  /* ---------- version history (latest 5, kept in this browser) ---------- */
  function loadVersions() {
    try { var v = JSON.parse(localStorage.getItem(VERS) || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; }
  }
  function storeVersions(list) {
    var l = list.slice(0, MAX_VERSIONS);
    while (l.length) {
      try { localStorage.setItem(VERS, JSON.stringify(l)); return l.length; }
      catch (e) { l.pop(); }
    }
    try { localStorage.removeItem(VERS); } catch (e) {}
    return 0;
  }
  function addVersion(kind) {
    var list = loadVersions();
    var snap = JSON.parse(JSON.stringify(C.get()));
    if (list.length && same(list[0].content, snap)) return 'same';
    list.unshift({ id: Date.now().toString(36), at: Date.now(), kind: kind, content: snap });
    var kept = storeVersions(list);
    return kept && loadVersions()[0].id === list[0].id ? 'ok' : 'full';
  }
  function when(t) {
    try { return new Date(t).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); }
    catch (e) { return new Date(t).toISOString(); }
  }
  function restore(v) {
    var cur = C.get();
    if (!same(cur, v.content)) addVersion('Before restore');
    C.use(JSON.parse(JSON.stringify(v.content)));
    saveDraft();
    refreshPills();
    setStatus('Restored the version from ' + when(v.at));
    openHistory();
  }
  function openHistory(note) {
    var list = loadVersions();
    var cur = C.get();
    var msg = h('p', { class: 'pa-note', 'aria-live': 'polite', text: note || '' });
    var rows = list.map(function (v) {
      var n = count(v.content);
      var isCur = same(v.content, cur);
      return h('li', { class: 'pa-ver' }, [
        h('div', { class: 'pa-ver-t' }, [
          h('b', { text: v.kind }),
          h('span', { text: when(v.at) + ' · ' + n + (n === 1 ? ' change' : ' changes') + (isCur ? ' · current' : '') })
        ]),
        isCur ? null : h('button', { class: 'pa-btn pa-ghost pa-sm', type: 'button', text: 'Restore', 'aria-label': 'Restore version from ' + when(v.at), onclick: function () { restore(v); } })
      ]);
    });
    var body = [
      h('p', { class: 'pa-sub2', text: 'The latest ' + MAX_VERSIONS + ' versions are kept in this browser. Older ones are replaced.' }),
      h('div', { class: 'pa-row', style: 'margin:0 0 16px' }, [
        h('button', { class: 'pa-btn pa-sage', type: 'button', text: 'Save version now', onclick: function () {
          var r = addVersion('Saved by you');
          openHistory(r === 'same' ? 'This is already the newest saved version.' : r === 'full' ? 'This browser is out of space. Download the content file instead.' : 'Version saved.');
        } })
      ]),
      msg,
      list.length ? h('ol', { class: 'pa-vers' }, rows)
        : h('p', { class: 'pa-empty', text: 'No saved versions yet. Press Save version now to keep this one.' }),
      h('div', { class: 'pa-row' }, [h('button', { class: 'pa-btn pa-ghost', type: 'button', text: 'Done', onclick: closePanel })])
    ];
    drawer('Version history', list.length + ' of ' + MAX_VERSIONS + ' saved', body);
  }

  /* ---------- section controls ---------- */
  function refreshPills() {
    var regions = C.regions();
    regions.forEach(function (r) {
      var host = r.els[0];
      var box = host.querySelector(':scope > .pa-pills');
      var hidden = C.get().hidden.indexOf(r.id) >= 0;
      var on = state.sec === r.id;
      var sig = (on ? '1' : '0') + (hidden ? '1' : '0');
      if (box && box.getAttribute('data-sig') === sig) return;
      if (!box) {
        box = h('div', { class: 'pa-pills' + (r.id === 'header' ? ' hdr' : ''), 'data-sec-id': r.id });
        host.appendChild(box);
      }
      box.setAttribute('data-sig', sig);
      box.textContent = '';
      box.appendChild(h('button', {
        class: 'pa-btn' + (on ? ' on' : ''), type: 'button',
        'aria-pressed': on ? 'true' : 'false',
        'aria-label': (on ? 'Finish editing ' : 'Edit ') + r.label.toLowerCase(),
        text: on ? 'Done editing' : 'Edit ' + r.label.toLowerCase(),
        onclick: function (e) { e.stopPropagation(); setSection(on ? null : r.id); }
      }));
      if (r.canHide) {
        box.appendChild(h('button', {
          class: 'pa-btn', type: 'button', text: hidden ? 'Show section' : 'Hide section',
          onclick: function (e) {
            e.stopPropagation();
            var c = C.get(), i = c.hidden.indexOf(r.id);
            if (i >= 0) c.hidden.splice(i, 1); else c.hidden.push(r.id);
            C.use(c); saveDraft(); refreshPills();
          }
        }));
      }
    });
  }

  function regionById(id) {
    var rs = C.scan();
    for (var i = 0; i < rs.length; i++) if (rs[i].id === id) return rs[i];
    return null;
  }

  function setSection(id) {
    document.querySelectorAll('[data-pa-edit]').forEach(function (el) { el.removeAttribute('data-pa-edit'); });
    document.querySelectorAll('[data-pa-unit]').forEach(function (el) { el.removeAttribute('data-pa-unit'); el.classList.remove('pa-cur'); });
    closePanel();
    state.sec = id;
    if (id) {
      var r = regionById(id);
      if (r) r.els.forEach(function (el) { el.setAttribute('data-pa-edit', ''); });
      markUnits();
      setStatus('Click any text or image in this section to change it');
    } else refreshStatus();
    refreshPills();
  }
  function markUnits() {
    var r = regionById(state.sec);
    if (!r) return;
    r.texts.forEach(function (t) { var p = t.node.parentElement; if (p && !p.hasAttribute('data-pa-unit')) p.setAttribute('data-pa-unit', ''); });
  }

  /* ---------- clicking in edit mode ---------- */
  function nodeAt(e) {
    var n = null;
    if (document.caretRangeFromPoint) { var rg = document.caretRangeFromPoint(e.clientX, e.clientY); n = rg && rg.startContainer; }
    else if (document.caretPositionFromPoint) { var cp = document.caretPositionFromPoint(e.clientX, e.clientY); n = cp && cp.offsetNode; }
    var t = e.target;
    if (n && n.nodeType === 3 && C.keyForNode(n) && n.parentElement && (t.contains(n) || n.parentElement.contains(t))) return n;
    var unit = t.closest && t.closest('[data-pa-unit]');
    if (!unit) return null;
    for (var i = 0; i < unit.childNodes.length; i++) {
      var c = unit.childNodes[i];
      if (c.nodeType === 3 && c.nodeValue.trim() && C.keyForNode(c)) return c;
    }
    return null;
  }
  function onClick(e) {
    if (!state.authed || !state.sec) return;
    var t = e.target;
    if (!t.closest || t.closest('[data-pa]')) return;
    var host = t.closest('[data-pa-edit]');
    if (!host) return;
    e.preventDefault(); e.stopPropagation();
    if (t.tagName === 'IMG') { openImage(t); return; }
    var n = nodeAt(e);
    if (n) openText(n);
  }
  function onKey(e) {
    if (e.key === 'Escape' && state.panel) { e.stopPropagation(); closePanel(); }
  }

  /* ---------- drawer ---------- */
  function closePanel() {
    if (ui.drawer) { ui.drawer.remove(); ui.drawer = null; }
    document.querySelectorAll('.pa-cur').forEach(function (el) { el.classList.remove('pa-cur'); });
    state.panel = null;
    document.body.classList.remove('pa-panel-open');
  }
  function drawer(title, chip, body) {
    closePanel();
    var d = h('div', { class: 'pa-drawer', role: 'dialog', 'aria-label': title }, [
      h('h3', { text: title }),
      h('span', { class: 'pa-chip', text: chip })
    ].concat(body));
    document.body.appendChild(d); ui.drawer = d; state.panel = true;
    document.body.classList.add('pa-panel-open');
    return d;
  }
  function labelOfSection() {
    var r = C.regions().filter(function (x) { return x.id === state.sec; })[0];
    return r ? r.label : '';
  }
  function openText(node) {
    var key = C.keyForNode(node);
    var orig = C.originalOf(node);
    var el = node.parentElement;
    el.classList.add('pa-cur');
    var cur = Object.prototype.hasOwnProperty.call(C.get().text, key) ? C.get().text[key] : orig;
    var ta = h('textarea', { class: 'pa-in', id: 'pa-text', rows: '4' });
    ta.value = cur;
    ta.addEventListener('input', function () {
      var c = C.get();
      var v = ta.value;
      if (v.trim() === orig || v.trim() === '') delete c.text[key]; else c.text[key] = v.replace(/\s*\n\s*/g, ' ').trim();
      C.use(c); saveDraft();
    });
    var body = [h('div', { class: 'pa-field' }, [h('label', { class: 'pa-lab', for: 'pa-text', text: 'Text' }), ta])];

    var a = el.closest('a[href]');
    var linkInput = null;
    if (a && !a.closest('[data-pa]')) {
      var lk = C.keyForLink(a);
      linkInput = h('input', { class: 'pa-in', id: 'pa-link', type: 'text', autocomplete: 'off' });
      linkInput.value = a.getAttribute('href');
      linkInput.addEventListener('input', function () {
        var c = C.get(), v = linkInput.value.trim(), o = C.originalHref(a);
        if (!v || v === o) delete c.links[lk]; else c.links[lk] = v;
        C.use(c); saveDraft();
      });
      body.push(h('div', { class: 'pa-field' }, [h('label', { class: 'pa-lab', for: 'pa-link', text: 'Link address' }), linkInput]));
    }
    body.push(h('div', { class: 'pa-row', style: 'margin-top:4px' }, [
      h('button', { class: 'pa-btn pa-sage', type: 'button', text: 'Done', onclick: closePanel }),
      h('button', { class: 'pa-btn pa-ghost', type: 'button', text: 'Reset to original', onclick: function () {
        var c = C.get(); delete c.text[key];
        if (a && linkInput) { delete c.links[C.keyForLink(a)]; }
        C.use(c); saveDraft(); ta.value = orig; if (linkInput) linkInput.value = C.originalHref(a);
      } })
    ]));
    drawer('Edit text', labelOfSection(), body);
    ta.focus();
  }

  function resize(file, max) {
    return new Promise(function (res, rej) {
      var fr = new FileReader();
      fr.onerror = rej;
      fr.onload = function () {
        var img = new Image();
        img.onerror = rej;
        img.onload = function () {
          var k = Math.min(1, max / Math.max(img.width, img.height));
          var cv = document.createElement('canvas');
          cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
          cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
          res(cv.toDataURL('image/jpeg', 0.82));
        };
        img.src = fr.result;
      };
      fr.readAsDataURL(file);
    });
  }
  function openImage(img) {
    var key = C.keyForImg(img), orig = C.originalImg(img);
    var thumb = h('img', { class: 'pa-thumb', alt: '' }); thumb.src = img.getAttribute('src');
    var file = h('input', { class: 'pa-in', id: 'pa-file', type: 'file', accept: 'image/*' });
    var msg = h('p', { class: 'pa-err', style: 'display:none' });
    var alt = h('input', { class: 'pa-in', id: 'pa-alt', type: 'text' }); alt.value = img.getAttribute('alt') || '';
    file.addEventListener('change', function () {
      var f = file.files && file.files[0]; if (!f) return;
      msg.style.display = 'none';
      resize(f, 1600).then(function (url) {
        var c = C.get(); c.images[key] = Object.assign({}, c.images[key], { src: url });
        C.use(c); saveDraft(); thumb.src = url;
      }).catch(function () { msg.textContent = 'That file could not be read as an image.'; msg.style.display = 'block'; });
    });
    alt.addEventListener('input', function () {
      var c = C.get(); c.images[key] = Object.assign({}, c.images[key], { alt: alt.value });
      C.use(c); saveDraft();
    });
    drawer('Edit image', labelOfSection(), [
      thumb,
      h('div', { class: 'pa-field' }, [h('label', { class: 'pa-lab', for: 'pa-file', text: 'Replace image' }), file, msg]),
      h('div', { class: 'pa-field' }, [h('label', { class: 'pa-lab', for: 'pa-alt', text: 'Description for screen readers' }), alt]),
      h('div', { class: 'pa-row', style: 'margin-top:4px' }, [
        h('button', { class: 'pa-btn pa-sage', type: 'button', text: 'Done', onclick: closePanel }),
        h('button', { class: 'pa-btn pa-ghost', type: 'button', text: 'Reset to original', onclick: function () {
          var c = C.get(); delete c.images[key]; C.use(c); saveDraft();
          thumb.src = orig.src; alt.value = orig.alt; file.value = '';
        } })
      ])
    ]);
  }

  /* ---------- public API ---------- */
  window.PlayOnAdmin = {
    open: function () {
      if (state.authed) return;
      var tok = null;
      try { tok = sessionStorage.getItem('pa.t'); } catch (e) {}
      if (tok && window.crypto && crypto.subtle) {
        checkToken(tok).then(function (ok) { if (ok) enter(); else { try { sessionStorage.removeItem('pa.t'); } catch (e) {} if (location.hash === '#admin') showGate(); } });
      } else if (location.hash === '#admin') showGate();
    }
  };
  window.addEventListener('hashchange', function () { if (location.hash === '#admin' && !state.authed) showGate(); });
  window.PlayOnAdmin.open();
})();
