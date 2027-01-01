// ═══════════════════════════════════════════════════════════════
//  SENTIRE LIVE SYNC — included after auth.js on every app page.
//  Keeps the business data (orders, clients, jobs, stock ...) in Supabase so every user on every
//  workstation sees the same data. The apps still read and write the browser's own storage as before;
//  this file copies changes to the database, brings other people's changes in, and refreshes the screen.
//  Needs supabase_update_3_sync.sql (see LOGIN_SETUP.txt). Without it the apps simply work per browser.
// ═══════════════════════════════════════════════════════════════
(function () {
  var A = window.SentireAuth;
  if (!A || !A.enabled || !A.client) return;
  var page = (location.pathname.split('/').pop() || 'index.html');
  if (page === 'login.html' || page === 'users.html' || page === 'hub.html') return;

  // Which browser-storage names are shared business data (everything else stays on this computer).
  // Admin section data — names starting sfin_ (Smart Finance) and lc_batches (Loadcell Calculator): shared ONLY between the Admin and Sub Admin.
  // The database refuses them to everyone else (supabase_update_9_smart_finance.sql), and they are wiped from
  // this browser when anyone else is logged in here.
  var SHARED_ALL = /^(ordersheet_|prod_|fin_|st_|inv_|crm_|jw_(?!admin_until)|stmt_|repairs_)/, PRIVATE = /^(sfin_|lc_batches$)/;
  var SHARED = { test: function (k) { k = String(k); return SHARED_ALL.test(k) || (PRIVATE.test(k) && A.isSecurityAdmin()); } };
  function wipePrivate() {
    if (A.isSecurityAdmin()) return;
    for (var i = localStorage.length - 1; i >= 0; i--) { var k = localStorage.key(i); if (PRIVATE.test(k)) { localStorage.removeItem(k); delete meta.v[k]; delete meta.h[k]; } }
    saveMeta();
  }
  var META = 'sentire_sync_meta';
  var nGet = Storage.prototype.getItem, nSet = Storage.prototype.setItem;
  var applying = false, ready = false;
  var meta = { v: {}, h: {} };                    // v: last version synced per key, h: fingerprint of what was synced
  var base = {};                                  // last synced value per key (in memory)
  var pending = {}, timer = null, pushing = false, retry = null;

  try { var m0 = JSON.parse(nGet.call(localStorage, META) || 'null'); if (m0 && m0.v && m0.h) meta = m0; } catch (e) {}
  var metaRaw = '';
  function saveMeta() {                           // windows of one browser share these notes: a newer note of another window is kept
    try { var t = nGet.call(localStorage, META); if (t && t !== metaRaw) { var o = JSON.parse(t); for (var k in o.v) if (o.v[k] > (meta.v[k] || 0) && !pending[k]) { meta.v[k] = o.v[k]; meta.h[k] = o.h[k]; delete base[k]; } } } catch (e) {}
    try { metaRaw = JSON.stringify(meta); nSet.call(localStorage, META, metaRaw); } catch (e) {}
  }
  function readMeta() {                           // another window has downloaded the news already: no second download here
    try { var t = nGet.call(localStorage, META); if (!t || t === metaRaw) return; var o = JSON.parse(t); metaRaw = t; for (var k in o.v) if (o.v[k] > (meta.v[k] || 0) && !pending[k]) { meta.v[k] = o.v[k]; meta.h[k] = o.h[k]; delete base[k]; } } catch (e) {}
  }

  // What was on this computer when the page opened. It is the common ground for a change made in the first seconds, before the online data is in.
  var snap = {}, snapH = {};
  try { Object.keys(meta.h).forEach(function (k) { if (SHARED.test(k) && meta.h[k]) { snap[k] = nGet.call(localStorage, k); snapH[k] = meta.h[k]; } }); } catch (e) {}
  function needBase(k) {
    if (base[k] !== undefined || snap[k] == null) { delete snap[k]; return; }
    try { var v = JSON.parse(snap[k]); if (snapH[k] === meta.h[k] && fp(v) === snapH[k]) base[k] = v; } catch (e) {} delete snap[k];
  }

  // ── helpers ────────────────────────────────────────────────────
  function canon(x) {                             // JSON text with sorted keys, so the same data always looks the same
    if (x === null || typeof x !== 'object') return JSON.stringify(x === undefined ? null : x);
    if (Array.isArray(x)) return '[' + x.map(canon).join(',') + ']';
    return '{' + Object.keys(x).sort().map(function (k) { return JSON.stringify(k) + ':' + canon(x[k]); }).join(',') + '}';
  }
  function hash(s) { var h = 5381, i = s.length; while (i) h = (h * 33) ^ s.charCodeAt(--i); return (h >>> 0).toString(36) + ':' + s.length; }
  function readLocal(k) { try { var t = nGet.call(localStorage, k); return t == null ? undefined : JSON.parse(t); } catch (e) { return undefined; } }
  function writeLocal(k, v) { applying = true; try { nSet.call(localStorage, k, JSON.stringify(v)); } finally { applying = false; } }
  function fp(v) { return hash(canon(v)); }
  function isObj(x) { return x && typeof x === 'object' && !Array.isArray(x); }
  function idOf(x) {
    if (isObj(x)) {
      if (x.id != null) return 'i' + x.id; if (x.orderNo != null) return 'o' + x.orderNo; if (x.jobNo != null) return 'j' + x.jobNo;
      if (x.code != null) return 'c' + x.code; return 'h' + canon(x);
    }
    return 'p' + canon(x);
  }
  function byId(arr) { var m = {}; (arr || []).forEach(function (x) { m[idOf(x)] = x; }); return m; }

  // Three-way merge: base = what both started from, mine = this computer, theirs = the database.
  // base may be undefined (then everything that only exists on one side is simply kept).
  function merge(b, mine, theirs) {
    if (Array.isArray(mine) && Array.isArray(theirs)) {
      var hasB = Array.isArray(b), bm = byId(hasB ? b : []), lm = byId(mine), rm = byId(theirs), out = [];
      theirs.forEach(function (r) {
        var id = idOf(r), l = lm[id], bb = bm[id];
        if (l === undefined) {                    // not on this computer
          if (hasB && bb !== undefined) { if (canon(bb) !== canon(r)) out.push(r); }   // I deleted it (unless they changed it)
          else out.push(r);                       // new from them
        } else if (bb !== undefined) {
          var lc = canon(l) !== canon(bb), rc = canon(r) !== canon(bb);
          out.push(lc && rc ? merge(bb, l, r) : (lc ? l : r));
        } else out.push(canon(l) === canon(r) ? r : merge(undefined, l, r));
      });
      mine.forEach(function (l) {
        var id = idOf(l);
        if (rm[id] !== undefined) return;
        if (hasB && bm[id] !== undefined) { if (canon(l) !== canon(bm[id])) out.push(l); }   // they deleted it (unless I changed it)
        else out.push(l);                         // new from me
      });
      return out;
    }
    if (isObj(mine) && isObj(theirs)) {
      var bo = isObj(b) ? b : null, o = {}, keys = {};
      Object.keys(theirs).forEach(function (k) { keys[k] = 1; }); Object.keys(mine).forEach(function (k) { keys[k] = 1; });
      Object.keys(keys).forEach(function (k) {
        var inL = k in mine, inR = k in theirs, inB = bo && k in bo;
        if (inL && inR) {
          if (canon(mine[k]) === canon(theirs[k])) o[k] = theirs[k];
          else if (inB) { var lc = canon(mine[k]) !== canon(bo[k]), rc = canon(theirs[k]) !== canon(bo[k]); o[k] = lc && rc ? merge(bo[k], mine[k], theirs[k]) : (lc ? mine[k] : theirs[k]); }
          else o[k] = merge(undefined, mine[k], theirs[k]);
        } else if (inL) { if (!(inB && canon(mine[k]) === canon(bo[k]))) o[k] = mine[k]; }       // theirs deleted it unless I changed it
        else { if (!(inB && canon(theirs[k]) === canon(bo[k]))) o[k] = theirs[k]; }
      });
      return o;
    }
    if (b !== undefined && canon(mine) === canon(b)) return theirs;
    return (b === undefined) ? theirs : mine;      // plain values: what this computer changed wins; with no base the database wins
  }

  // ── cover the page until the latest data is in ─────────────────
  var cover = document.createElement('style');
  cover.textContent = 'html::before{content:"Loading the latest data…";position:fixed;inset:0;z-index:2147483646;background:#0c0f14;color:#7a8599;font:14px sans-serif;display:flex;align-items:center;justify-content:center;}';
  // 1.49.0: this computer already holds the data of the last visit: show it AT ONCE and bring the news in silently behind it
  var INSTANT = !!(A.user && Object.keys(meta.v).length > 5), touched = false;
  if (!INSTANT) (document.head || document.documentElement).appendChild(cover);
  function uncover() { if (cover.parentNode) cover.parentNode.removeChild(cover); }
  setTimeout(uncover, 9000);

  // ── push local changes to the database ─────────────────────────
  function queue(k) { pending[k] = 1; if (!ready) return; clearTimeout(timer); timer = setTimeout(flush, 60); }
  function flush() {
    if (pushing || !ready) return; var keys = Object.keys(pending); if (!keys.length) return;
    pushing = true;
    keys.reduce(function (p, k) { return p.then(function () { delete pending[k]; return pushKey(k); }); }, Promise.resolve())
      .catch(function () {}).then(function () { pushing = false; if (Object.keys(pending).length) timer = setTimeout(flush, 500); });
  }
  function pushKey(k, n) {
    n = n || 0; needBase(k); var local = readLocal(k); if (local === undefined) return Promise.resolve();
    if (base[k] !== undefined && canon(local) === canon(base[k]) && meta.v[k]) return Promise.resolve();
    return A.client.rpc('kv_put', { p_key: k, p_value: local, p_base: meta.v[k] || 0 }).then(function (r) {
      if (r.error) {
        var msg = r.error.message || '';
        if (/can delete/i.test(msg)) { tellDeny(k); return; }
        pending[k] = 1; scheduleRetry(); return;     // network or other trouble: keep it and try again
      }
      var d = r.data;
      if (d && d.ok) { meta.v[k] = d.version; meta.h[k] = fp(local); base[k] = local; saveMeta(); return; }
      if (d && n < 5) {                           // someone saved first: merge their version with mine and try again
        var merged = merge(base[k], local, d.value); writeLocal(k, merged);
        base[k] = d.value; meta.v[k] = d.version; saveMeta(); changed([k]);
        return pushKey(k, n + 1);
      }
    }, function () { pending[k] = 1; scheduleRetry(); });
  }
  function scheduleRetry() { if (!retry) retry = setTimeout(function () { retry = null; flush(); }, 15000); }
  function tellDeny(k) {                          // a non-admin tried to delete: put the real data back
    A.client.from('kv_store').select('value,version').eq('key', k).single().then(function (r) {
      if (r.data) { writeLocal(k, r.data.value); base[k] = r.data.value; meta.v[k] = r.data.version; meta.h[k] = fp(r.data.value); saveMeta(); }
      banner('Only the Admin or Sub Admin can delete. Your change was undone.', true); dirty = false; changed([k]);
    });
  }

  // ── bring other people's changes in ────────────────────────────
  function takeRemote(k, remote, ver) {           // returns true when this computer's copy changed
    needBase(k);
    var local = readLocal(k), cleanLocal = local === undefined || (meta.h[k] && fp(local) === meta.h[k]);
    var result = remote, mustPush = false;
    if (!cleanLocal) { result = merge(base[k], local, remote); mustPush = canon(result) !== canon(remote); }
    var diff = local === undefined || canon(result) !== canon(local);
    if (diff) writeLocal(k, result);
    base[k] = remote; meta.v[k] = ver; meta.h[k] = mustPush ? (meta.h[k] || '') : fp(result); saveMeta();
    if (mustPush) { pending[k] = 1; }
    return diff;
  }
  function checkVersions(first) {
    return A.client.from('kv_store').select('key,version').then(function (r) {
      if (r.error) throw r.error;
      readMeta(); var need = [];
      (r.data || []).forEach(function (row) {
        if (!SHARED.test(row.key)) return;
        if (meta.v[row.key] === row.version && base[row.key] !== undefined) return;      // nothing new: no work at all
        needBase(row.key); if (meta.v[row.key] === row.version && base[row.key] !== undefined) return;
        var local = readLocal(row.key), same = false;
        var knownClean = meta.v[row.key] === row.version && local !== undefined && meta.h[row.key] && fp(local) === meta.h[row.key];
        if (!same && !knownClean) need.push(row.key);
        else if (knownClean && base[row.key] === undefined) base[row.key] = local;
      });
      if (!need.length) return [];
      return A.client.from('kv_store').select('key,value,version').in('key', need).then(function (r2) {
        if (r2.error) throw r2.error;
        var ch = []; (r2.data || []).forEach(function (row) { if (takeRemote(row.key, row.value, row.version)) ch.push(row.key); });
        return ch;
      });
    });
  }

  // ── show new data on screen ────────────────────────────────────
  var bar = null, waiting = false;
  function banner(text, bad) {
    if (!bar) { bar = document.createElement('div'); bar.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:16px;z-index:2147483000;padding:9px 16px;border-radius:8px;font:13px sans-serif;color:#fff;box-shadow:0 4px 20px rgba(0,0,0,.4);'; (document.body || document.documentElement).appendChild(bar); }
    bar.style.background = bad ? '#b91c1c' : '#2563eb'; bar.textContent = text; bar.style.display = 'block';
    clearTimeout(bar._t); bar._t = setTimeout(function () { bar.style.display = 'none'; }, bad ? 6000 : 3500);
  }
  // 1.48.0 (owner, 1 Jan 2027): new data from others NEVER reloads the page or throws anybody out of his work.
  // The list on screen is drawn again in its place, silently, and only when the hands are off: no typing, no mouse, no open box, no half-filled form.
  var lastAct = Date.now(), dirty = false, SEARCH = /srch|search|filt|^q$/i;
  ['keydown', 'mousedown', 'wheel', 'touchstart', 'touchmove', 'mousemove', 'scroll'].forEach(function (n) { document.addEventListener(n, function (e) { if (e.isTrusted !== false && !drawing) lastAct = Date.now(); }, { capture: true, passive: true }); });
  function typed(e) { var t = e.target; if (e.isTrusted === false || !t || !/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.type === 'search' || SEARCH.test(t.id || '') || (t.closest && t.closest('.st-pager'))) return; dirty = true; }
  document.addEventListener('input', typed, true); document.addEventListener('change', typed, true);
  document.addEventListener('click', function (e) { if (e.target && e.target.closest && e.target.closest('.tab-btn')) dirty = false; }, true);
  function boxOpen() {                            // a pop-up, bill or dialog is open
    if (document.querySelector('.st-ov,[class*="modal"].open,[class*="overlay"].open,.ov.open,dialog[open]')) return true;
    var w = window.innerWidth, h = window.innerHeight, el = w && h && document.elementFromPoint(w / 2, h / 2);
    for (; el && el !== document.body && el !== document.documentElement; el = el.parentElement) { if (getComputedStyle(el).position === 'fixed') { var r = el.getBoundingClientRect(); if (r.width > w * .6 && r.height > h * .6) return true; } }
    return false;
  }
  function busy() {
    var a = document.activeElement, t = a && a.tagName;
    if (document.hasFocus() && (t === 'INPUT' || t === 'TEXTAREA' || t === 'SELECT' || (a && a.isContentEditable))) return true;
    return dirty || Date.now() - lastAct < 4000 || boxOpen();
  }
  function changed(keys) {
    if (!keys || !keys.length) return;
    try { document.dispatchEvent(new CustomEvent('st-sync', { detail: { keys: keys } })); } catch (e) {}
    if (typeof window.sentireRefresh === 'function') { try { window.sentireRefresh(keys); } catch (e) {} return; }
    if (waiting) return; waiting = true;
    (function tick() { if (busy()) { setTimeout(tick, 2000); return; } waiting = false; redraw(); })();
  }
  function firstDraw(keys) {                      // right after opening: the news goes on the screen at once if nothing was touched yet
    try { document.dispatchEvent(new CustomEvent('st-sync', { detail: { keys: keys } })); } catch (e) {}
    if (typeof window.sentireRefresh === 'function') { try { window.sentireRefresh(keys); } catch (e) {} return; }
    if (touched || dirty || boxOpen()) { changed(keys); return; }
    if (!redraw() && !document.querySelector('.view.active')) { var k2 = 'sx_rl_' + page, l2 = +(sessionStorage.getItem(k2) || 0); if (Date.now() - l2 > 15000) { sessionStorage.setItem(k2, String(Date.now())); location.reload(); } }
  }
  ['keydown', 'mousedown', 'touchstart'].forEach(function (n) { document.addEventListener(n, function () { touched = true; }, { capture: true, passive: true }); });
  var drawing = false;
  function redraw() {                             // draw the open tab again, same tab, same place, same page of the list
    var v = document.querySelector('.view.active'), fn = window.showV || window.showView; if (!v || !/^v_/.test(v.id) || typeof fn !== 'function') return false;
    var y = window.scrollY, x = window.scrollX, kept = [], picks = [], f = document.activeElement; drawing = true;
    [].forEach.call(document.querySelectorAll('.view.active, .view.active *'), function (e) { if (e.scrollTop || e.scrollLeft) kept.push([e, e.scrollTop, e.scrollLeft]); });
    [].forEach.call(document.querySelectorAll('select[id],input[id]'), function (e) { if (e.type !== 'file') picks.push([e.id, e.value]); });
    try { fn(v.id.slice(2)); } catch (e) { console.warn('redraw', e); }
    var back = false; picks.forEach(function (p) { var e = document.getElementById(p[0]); if (e && e.value !== p[1] && p[1]) { if (e.tagName === 'SELECT' && ![].some.call(e.options, function (o) { return o.value === p[1]; })) return; e.value = p[1]; if (SEARCH.test(p[0])) back = true; } });
    if (back) try { fn(v.id.slice(2)); } catch (e) {}
    if (document.activeElement !== f && document.activeElement && document.activeElement.blur) document.activeElement.blur();
    function put() { kept.forEach(function (k) { k[0].scrollTop = k[1]; k[0].scrollLeft = k[2]; }); window.scrollTo(x, y); }
    put(); requestAnimationFrame(function () { put(); setTimeout(function () { drawing = false; }, 50); }); return true;
  }

  // ── Admin-only delete: hide the buttons, and block the functions, for everyone else ──
  var APV = ['approveOrder', 'approveLaser', 'approvePacking', 'approveBill'];
  var DEL = ['cancelOrder', 'deletePartyName', 'deleteSavedLogo', 'delMove', 'delParty', 'deleteCompetitor', 'deleteLead', 'delEntry', 'delAppr', 'delHol', 'delBOM', 'delBatch', 'delRem', 'delImport'];
  function lockList(list, allowed, text) {
    if (allowed) return;
    var css = document.createElement('style');
    css.textContent = list.map(function (f) { return '[onclick^="' + f + '("]'; }).join(',') + '{display:none !important;}';
    (document.head || document.documentElement).appendChild(css);
    list.forEach(function (f) { if (typeof window[f] === 'function') window[f] = function () { alert(text); }; });
  }
  function lockDeletes() {
    lockList(DEL, A.canDelete(), 'Only the Admin or Sub Admin can delete.');
    lockList(APV, A.canApprove(), 'Only the Admin, Sub Admin or an approver can approve.');
  }
  A.ready.then(function () { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', lockDeletes); else lockDeletes(); });

  // ── watch the shared storage writes made by the apps ───────────
  Storage.prototype.setItem = function (k, v) {
    nSet.apply(this, arguments);
    if (this === localStorage && !applying && SHARED.test(String(k))) { dirty = false; queue(String(k)); }   // saved: nothing half-filled any more
  };

  // another window of this browser (the Main Page around this app) took the new data in first: draw it here too
  window.addEventListener('storage', function (e) { if (ready && e.key && e.newValue !== e.oldValue && SHARED.test(e.key)) changed([e.key]); });

  // ── start ──────────────────────────────────────────────────────
  var started = false;
  function start(me) {
    wipePrivate();
    for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (SHARED.test(k) && !meta.h[k]) pending[k] = 1; }
    return checkVersions(true).then(function (ch) {
      ready = true; started = true; flush();
      var key = 'sx_rl_' + page, last = +(sessionStorage.getItem(key) || 0);
      if (INSTANT && ch.length) firstDraw(ch);
      else if (ch.length && cover.parentNode && Date.now() - last > 15000) { sessionStorage.setItem(key, String(Date.now())); location.reload(); return; }
      uncover(); if (!INSTANT) changed(ch);                     // the page was already in use (slow internet): never reload it
      try { document.dispatchEvent(new CustomEvent('st-ready')); } catch (e) {}   // 1.37.0: online data is in
      // live updates: the database tells us at once; we also look every 15 seconds and when the window comes back
      var go = (function () { var t; return function () { clearTimeout(t); t = setTimeout(function () { checkVersions().then(function (c) { flush(); changed(c); }).catch(function () {}); }, window.top === window ? 150 : 1200); }; })();   // the Main Page window downloads first, the apps inside it then find the news here
      try { A.client.channel('sx-kv').on('postgres_changes', { event: '*', schema: 'public', table: 'kv_store' }, go).subscribe(); } catch (e) {}
      setInterval(go, 15000);
      document.addEventListener('visibilitychange', function () { if (!document.hidden) go(); });
      window.addEventListener('online', function () { go(); flush(); });
    }).catch(function () {                         // no internet, or update 3 not run yet: work on this computer and try again later
      uncover(); if (!started) setTimeout(function () { start(me); }, 30000);
    });
  }
  A.ready.then(function (me) { if (!me) { uncover(); return; } return start(me); }).catch(function () { uncover(); });

  window.SentireSync = { isReady: function () { return started; }, flush: flush, check: function () { return checkVersions().then(function (c) { flush(); changed(c); }); } };
})();

// ═══ Client / vendor / party names are always saved in CAPITAL letters (22 Nov 2026) ═══
// Any box listed here turns what is typed into capitals as you type (also in pop-up dialogs added later).
(function () {
  var NAME_BOXES = ['c_n', 'v_n', 't_n', 'nv_n', 'nc_n', 'p_name', 'partyNewInput', 'partyEditInput', 'transporterNewInput',
    'jf_party', 'if_supplier', 'ef_party', 'oParty', 'lf_company', 'cm_company'];
  function up(e) {
    var el = e.target;
    if (!el || el.tagName !== 'INPUT' || NAME_BOXES.indexOf(el.id) < 0) return;
    var v = el.value, u = v.toUpperCase();
    if (v === u) return;
    var a = el.selectionStart, b = el.selectionEnd;
    el.value = u;
    try { el.setSelectionRange(a, b); } catch (_) {}
  }
  document.addEventListener('input', up, true);
  document.addEventListener('change', up, true);
  document.addEventListener('focusout', up, true);
})();

// ═══ WhatsApp without piles of tabs (22 Nov 2026) ═══
// WhatsApp Web refuses to let other sites reuse its tab (security setting), so every message opened a new tab.
// Each laptop now chooses once (remembered on that laptop):
//   "app"     → the WhatsApp Desktop app (whatsapp://send) — ONE window all day, no browser tabs   ← recommended
//   "browser" → WhatsApp Web in a new tab (old way)
// Phones always use the normal wa.me link (opens the WhatsApp app).
(function () {
  var KEY = 'sentire_wa_mode';
  var MOBILE = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
  function digits(phone) {
    var p = String(phone || '').replace(/[^0-9]/g, '');
    if (p.length === 11 && p[0] === '0') p = p.slice(1);
    if (p.length === 10) p = '91' + p;
    return p;
  }
  function mode() { try { return localStorage.getItem(KEY) || ''; } catch (_) { return ''; } }
  function setMode(m) { try { localStorage.setItem(KEY, m); } catch (_) {} }
  function appUrl(p, t) { return 'whatsapp://send?' + (p ? 'phone=' + p : '') + (t ? (p ? '&' : '') + 'text=' + encodeURIComponent(t) : ''); }
  function webUrl(p, t) { return p ? 'https://web.whatsapp.com/send?phone=' + p + (t ? '&text=' + encodeURIComponent(t) : '') : 'https://wa.me/?text=' + encodeURIComponent(t || ''); }
  function launchApp(url) { var a = document.createElement('a'); a.href = url; a.style.display = 'none'; document.body.appendChild(a); a.click(); setTimeout(function () { a.remove(); }, 1000); }

  // One-time question on each laptop
  function ask() {
    return new Promise(function (res) {
      var ov = document.createElement('div');
      ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:99999;display:flex;align-items:center;justify-content:center;font-family:system-ui,sans-serif;';
      ov.innerHTML = '<div style="background:#141820;color:#e8ecf4;border:1px solid #262d3a;border-radius:12px;padding:22px;max-width:440px;width:92%;">' +
        '<div style="font-size:18px;font-weight:700;margin-bottom:8px;">How does this laptop send WhatsApp?</div>' +
        '<div style="font-size:14px;color:#9aa5b8;margin-bottom:16px;line-height:1.5;">Asked once on this laptop.<br><b style="color:#22c55e;">WhatsApp app</b> = every message opens in the same WhatsApp Desktop window, no new tabs. Needs the WhatsApp app installed and logged in.</div>' +
        '<button data-m="app" style="width:100%;padding:13px;border:0;border-radius:9px;background:#22c55e;color:#fff;font-size:16px;font-weight:700;cursor:pointer;margin-bottom:8px;">WhatsApp app (recommended)</button>' +
        '<button data-m="browser" style="width:100%;padding:11px;border:1px solid #262d3a;border-radius:9px;background:transparent;color:#e8ecf4;font-size:14px;cursor:pointer;margin-bottom:8px;">Browser (WhatsApp Web, opens a tab each time)</button>' +
        '<button data-m="" style="width:100%;padding:8px;border:0;background:transparent;color:#7a8599;font-size:13px;cursor:pointer;">Cancel</button></div>';
      ov.addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; ov.remove(); var m = b.getAttribute('data-m'); if (m) setMode(m); res(m); });
      document.body.appendChild(ov);
    });
  }
  function deliver(m, p, t) {
    if (MOBILE) { window.open('https://wa.me/' + p + (t ? '?text=' + encodeURIComponent(t) : ''), '_blank'); return; }
    if (m === 'app') launchApp(appUrl(p, t));
    else window.open(webUrl(p, t), '_blank');
  }
  function openWA(phone, text) {
    var p = digits(phone), m = MOBILE ? 'mobile' : mode();
    if (m) { deliver(m, p, text); return; }
    ask().then(function (m2) { if (m2) deliver(m2, p, text); });
  }
  window.SentireWA = {
    open: openWA,
    reserve: function () { return null; },
    send: function (_w, phone, text) { openWA(phone, text); },
    setMode: setMode, mode: mode,
    reset: function () { try { localStorage.removeItem(KEY); } catch (_) {} }
  };
  // Any WhatsApp link clicked anywhere in the software goes the same way
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!a) return;
    try {
      var u = new URL(a.getAttribute('href'), location.href), phone = null;
      if (/(^|\.)wa\.me$/i.test(u.hostname)) phone = u.pathname.replace(/\//g, '');
      else if (/(api|web)\.whatsapp\.com$/i.test(u.hostname)) phone = u.searchParams.get('phone') || '';
      if (phone === null) return;
      e.preventDefault();
      openWA(phone, u.searchParams.get('text') || '');
    } catch (_) {}
  }, true);
})();
