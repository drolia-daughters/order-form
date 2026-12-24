/* 1.31.0 — Sentire Command Center: never more than 10 rows on screen in any list.
   Every table with more than 10 rows gets "◀ Prev · Page 1 of 5 · Next ▶" under it.
   Works on all pages by itself (loaded from auth_config.js). Item-entry tables inside forms and pop-ups are left alone.
   A table can opt out with data-nopage. Printing still prints every row. */
(function () {
  var DEF = 10, state = new WeakMap(), busy = false;
  var css = document.createElement('style');
  css.textContent = 'tr.pg-hide{display:none!important}.st-pager{display:flex;gap:8px;align-items:center;justify-content:center;margin:10px 0 4px;font:600 12px/1 system-ui,sans-serif;color:#9fb3d1}' +
    '.st-pager button{padding:6px 12px;border-radius:6px;border:1px solid rgba(120,150,200,.35);background:rgba(59,130,246,.12);color:#93c5fd;cursor:pointer;font:600 12px system-ui,sans-serif}' +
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
    p.innerHTML = '<button type="button" data-d="-1">◀ Prev</button><span></span><button type="button" data-d="1">Next ▶</button>';
    p.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      var st = state.get(t) || { page: 1, n: 0 }; st.page += +b.dataset.d; state.set(t, st); apply(t);
    });
    anchor.parentNode.insertBefore(p, anchor.nextSibling);
    return p;
  }
  function apply(t) {
    var PER = +t.getAttribute('data-perpage') || DEF;   // 1.34.1: a table can ask for more rows per page (Stock Items: 15)
    var rows = rowsOf(t), n = rows.length, st = state.get(t) || { page: 1, n: n };
    if (st.n !== n) { st.page = 1; st.n = n; }                // list changed (search / filter / new data) → back to page 1
    var pages = Math.max(1, Math.ceil(n / PER));
    if (st.page > pages) st.page = pages; if (st.page < 1) st.page = 1;
    state.set(t, st);
    var from = (st.page - 1) * PER, to = from + PER;
    rows.forEach(function (r, i) { var h = n > PER && (i < from || i >= to); if (r.classList.contains('pg-hide') !== h) r.classList.toggle('pg-hide', h); });
    var anchor = t.closest('.table-wrap,.tbl-wrap,.table-container') || t, ex = anchor.nextElementSibling;
    if (n <= PER) { if (ex && ex.classList && ex.classList.contains('st-pager') && ex._t === t) ex.remove(); return; }
    var p = pagerFor(t), txt = 'Page ' + st.page + ' of ' + pages + ' · ' + n + ' entries';
    var sp = p.querySelector('span'); if (sp.textContent !== txt) sp.textContent = txt;
    p.children[0].disabled = st.page <= 1; p.children[2].disabled = st.page >= pages;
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
