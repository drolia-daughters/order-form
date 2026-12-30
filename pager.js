/* 1.31.0 (1.34.3: keeps the page through a refresh) — Sentire Command Center: never more than 10 rows on screen in any list.
   Every table with more than 10 rows gets "◀ Prev · Page 1 of 5 · Next ▶" under it.
   Works on all pages by itself (loaded from auth_config.js). Item-entry tables inside forms and pop-ups are left alone.
   A table can opt out with data-nopage. Printing still prints every row. */
(function () {
  var DEF = 10, state = new WeakMap(), busy = false;
  // 1.34.3: remember the page of each list in this browser tab, so a refresh (F5 / Ctrl+F5, or the app's own
  // reload when new data comes in) stays on the same page. Opening the screen fresh still starts at page 1.
  var RELOAD = (function () { try { var e = performance.getEntriesByType('navigation')[0]; if (e) return e.type === 'reload'; return !!(performance.navigation && performance.navigation.type === 1); } catch (x) { return false; } })();
  var SKEY = 'st_pg|' + location.pathname, saved = {};
  try { saved = RELOAD ? (JSON.parse(sessionStorage.getItem(SKEY) || '{}') || {}) : {}; if (!RELOAD) sessionStorage.removeItem(SKEY); } catch (e) { saved = {}; }
  var userAt = 0;                                         // when the person last typed or picked something (search / filter)
  function mark(e) { var t = e.target; if (!(t && t.closest && t.closest('.st-pager'))) userAt = Date.now(); }
  document.addEventListener('input', mark, true); document.addEventListener('change', mark, true);
  function tkey(t) { var tb = t.tBodies && t.tBodies[0]; if (tb && tb.id) return tb.id; if (t.id) return t.id; return 'i' + Array.prototype.indexOf.call(document.querySelectorAll('table'), t); }
  function save(t, page) { saved[tkey(t)] = page; try { sessionStorage.setItem(SKEY, JSON.stringify(saved)); } catch (e) {} }
  var css = document.createElement('style');
  css.textContent = 'tr.pg-hide{display:none!important}.st-pager{display:flex;gap:8px;align-items:center;justify-content:center;margin:10px 0 4px;font:600 12px/1 system-ui,sans-serif;color:#9fb3d1}' +
    '.st-pager button{padding:6px 12px;border-radius:6px;border:1px solid rgba(120,150,200,.35);background:rgba(59,130,246,.12);color:#93c5fd;cursor:pointer;font:600 12px system-ui,sans-serif}' +
    '.st-pager{flex-wrap:wrap}.st-goto{display:inline-flex;gap:6px;align-items:center;margin-left:10px}.st-goto input{width:64px;padding:6px 8px;border-radius:6px;border:1px solid rgba(120,150,200,.35);background:rgba(15,23,42,.6);color:#e2e8f0;font:600 12px system-ui,sans-serif;text-align:center}' +
    '.st-pager button:disabled{opacity:.35;cursor:default}' +
    '@media print{tr.pg-hide{display:table-row!important}.st-pager{display:none!important}}';
  document.head.appendChild(css);
  function skip(t) {
    return t.hasAttribute('data-nopage') || t.closest('form,.st-ov,.st-md,#ov,.modal,[role=dialog],.items-tbl') || t.classList.contains('items-tbl');
  }
  function rowsOf(t) {
    var out = [];
    for (var b = 0; b < t.tBodies.length; b++) {
      var rs = t.tBodies[b].rows;
      for (var i = 0; i < rs.length; i++) {
        var r = rs[i];
        if (r.style.display === 'none') continue;            // hidden by the page's own search / filter
        if (r.cells.length === 1 && r.cells[0].colSpan > 1 && !r.classList.contains('pg-hide') && rs.length === 1) continue; // "No data" message row
        out.push(r);
      }
    }
    return out;
  }
  function pagerFor(t) {
    var anchor = t.closest('.table-wrap,.tbl-wrap,.table-container') || t;
    var p = anchor.nextElementSibling;
    if (p && p.classList && p.classList.contains('st-pager') && p._t === t) return p;
    p = document.createElement('div'); p.className = 'st-pager'; p._t = t;
    p.innerHTML = '<button type="button" data-d="-1">◀ Prev</button><span></span><button type="button" data-d="1">Next ▶</button>' +
      '<label class="st-goto">Go to page <input type="number" min="1" step="1" inputmode="numeric" aria-label="Page number"><button type="button" data-go="1">Go</button></label>';   // 1.39.0
    p.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      if (b.dataset.go) { e.preventDefault(); go(); return; }
      var st = state.get(t) || { page: 1, n: 0 }; st.page += +b.dataset.d; state.set(t, st); apply(t);
    });
    var box = p.querySelector('.st-goto input');
    function go() { var n = parseInt(box.value, 10); if (!(n > 0)) { box.focus(); return; } var st = state.get(t) || { page: 1, n: 0 }; st.page = n; st.want = 0; state.set(t, st); box.value = ''; box.blur(); apply(t); }
    box.addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); go(); } });
    anchor.parentNode.insertBefore(p, anchor.nextSibling);
    return p;
  }
  function apply(t) {
    var PER = +t.getAttribute('data-perpage') || DEF;   // 1.34.1: a table can ask for more rows per page (Stock Items: 15)
    var rows = rowsOf(t), n = rows.length, st = state.get(t);
    if (!st) { var w = +saved[tkey(t)] || 0; st = { page: 1, n: n, want: w > 1 ? w : 0 }; }
    if (st.n !== n) {                                       // the list changed
      st.n = n;
      if (Date.now() - userAt < 1500) { st.page = 1; st.want = 0; }   // the person searched / filtered → page 1; new data from the database keeps the page
    }
    if (st.want && n > 0) { st.page = st.want; st.want = 0; }          // page remembered from before the refresh
    var pages = Math.max(1, Math.ceil(n / PER));
    if (st.page > pages) st.page = pages; if (st.page < 1) st.page = 1;
    state.set(t, st);
    if (n > 0 && !st.want) save(t, st.page);
    var from = (st.page - 1) * PER, to = from + PER;
    rows.forEach(function (r, i) { var h = n > PER && (i < from || i >= to); if (r.classList.contains('pg-hide') !== h) r.classList.toggle('pg-hide', h); });
    var anchor = t.closest('.table-wrap,.tbl-wrap,.table-container') || t, ex = anchor.nextElementSibling;
    if (n <= PER) { if (ex && ex.classList && ex.classList.contains('st-pager') && ex._t === t) ex.remove(); return; }
    var p = pagerFor(t), txt = 'Page ' + st.page + ' of ' + pages + ' · ' + n + ' entries';
    var sp = p.querySelector('span'); if (sp.textContent !== txt) sp.textContent = txt;
    p.children[0].disabled = st.page <= 1; p.children[2].disabled = st.page >= pages;
    p.children[3].style.display = pages > 2 ? '' : 'none'; p.querySelector('.st-goto input').max = pages;
  }
  function run() {
    busy = true;
    try { var ts = document.querySelectorAll('table'); for (var i = 0; i < ts.length; i++) if (!skip(ts[i])) apply(ts[i]); }
    finally { busy = false; }
  }
  var queued = false;
  function soon() { if (queued) return; queued = true; requestAnimationFrame(function () { queued = false; run(); }); }
  function start() {
    run();
    new MutationObserver(function (ms) {
      if (busy) return;
      for (var i = 0; i < ms.length; i++) { var t = ms[i].target; if (!(t.closest && t.closest('.st-pager'))) { soon(); return; } }
    }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['style'] });
  }
  window.SentirePager = { refresh: run };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
