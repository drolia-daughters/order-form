/* 1.46.0 — Sentire Command Center: monthly targets (Admin and Sub Admin only).
   The targets, margins and expenses live ONLY in the private Admin list sfin_targets (the database refuses it to
   everyone else). No figures are kept in this file. Sold pieces are counted from the posted GST sales bills
   (items on each bill); Repairing is counted from the charges of repair jobs dispatched in the month. */
(function () {
  var K = 'sfin_targets';
  function get(k, d) { try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } }
  function norm(s) { return String(s == null ? '' : s).toUpperCase().replace(/\s+/g, ' ').trim(); }
  // What each target row counts on the sales bills (start of the item name). Empty = can't be counted: type it by hand.
  var MATCH = { 'REGULAR': 'REGULAR LOADCELL', 'JUMBO': 'JUMBO LOADCELL', 'DLC': 'DLC', 'ALC': 'ALC', 'AS': 'AS', 'DS': 'DS', 'IT': 'INTEL', 'REPAIRING': '#REPAIRS' };
  function defMatch(name) { var n = norm(name); return MATCH[n] != null ? MATCH[n] : ''; }
  function hits(prod, m) {
    prod = norm(prod); m = norm(m); if (!m || m.charAt(0) === '#') return false;
    if (/^(AS|DS|ALC|DLC)$/.test(m)) return prod === m || prod.indexOf(m + '-') === 0 || prod.indexOf(m + ' ') === 0;
    return prod.indexOf(m) === 0;
  }
  function all() { return get(K, { months: {} }) || { months: {} }; }
  function months() { return Object.keys(all().months || {}).sort(); }
  function curMonth() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2); }
  function calc(month) {
    var M = (all().months || {})[month]; if (!M) return null;
    var sales = get('fin_entries', []).filter(function (e) { return e.kind === 'sale' && String(e.date || '').slice(0, 7) === month && /^GST/i.test(String(e.invoiceNo || e.ref || '')); });
    var noItems = sales.filter(function (e) { return !(Array.isArray(e.items) && e.items.length); }).length;
    var repairs = get('repairs_jobs', []).filter(function (j) { return String(j.dispatched || '').slice(0, 7) === month; });
    var repEarned = repairs.reduce(function (a, j) { return a + (+j.charge || 0); }, 0);
    var rows = (M.rows || []).map(function (r) {
      var m = r.match != null ? r.match : defMatch(r.name), piece = +r.pcs > 0, o = { id: r.id, name: r.name, pcs: piece ? +r.pcs : null, margin: piece ? (+r.margin || 0) : null, match: m, byHand: r.manual != null && r.manual !== '' };
      o.target = piece ? o.pcs * o.margin : (+r.amount || 0);
      if (piece) {
        o.sold = o.byHand ? +r.manual : (m ? sales.reduce(function (a, e) { return a + (e.items || []).reduce(function (b, it) { return b + (hits(it.product || it.code || it.name, m) ? (+it.qty || 0) : 0); }, 0); }, 0) : null);
        o.earned = o.sold == null ? null : o.sold * o.margin;
        o.behindPcs = o.sold == null ? null : Math.max(0, o.pcs - o.sold);
      } else {
        o.earned = o.byHand ? +r.manual : (m === '#REPAIRS' ? repEarned : null);
      }
      o.behind = o.earned == null ? null : Math.max(0, o.target - o.earned);
      o.pct = o.earned == null || !o.target ? null : Math.round(o.earned / o.target * 1000) / 10;
      o.from = o.byHand ? 'typed by hand' : (m === '#REPAIRS' ? 'repair jobs dispatched' : m ? 'sales bills: ' + m : 'not on bills, type by hand');
      return o;
    });
    var T = { month: month, rows: rows, expenses: +M.expenses || 0, noItems: noItems, bills: sales.length };
    T.target = rows.reduce(function (a, r) { return a + r.target; }, 0);
    T.earned = rows.reduce(function (a, r) { return a + (r.earned || 0); }, 0);
    T.pcsTarget = rows.reduce(function (a, r) { return a + (r.pcs || 0); }, 0);
    T.pcsSold = rows.reduce(function (a, r) { return a + (r.pcs ? (r.sold || 0) : 0); }, 0);
    T.pcsBehind = Math.max(0, T.pcsTarget - T.pcsSold);
    T.behind = Math.max(0, T.target - T.earned);
    T.pctBehind = T.target ? Math.round(T.behind / T.target * 1000) / 10 : 0;
    T.loss = T.earned - T.expenses;
    T.uncounted = rows.filter(function (r) { return r.earned == null; }).map(function (r) { return r.name; });
    return T;
  }
  // Paste: one line each — month, item, pieces, margin per piece   |   month, item, , amount   |   month, Expenses, , amount
  function parse(text) {
    var out = [], bad = [];
    String(text || '').split(/\r?\n/).forEach(function (line, i) {
      if (!line.trim()) return;
      var p = line.split(/\t|,|;/).map(function (x) { return x.trim(); });
      var mo = p[0], name = p[1], num = function (x) { x = String(x == null ? '' : x).replace(/[₹\s]/g, ''); return x === '' ? null : +x; };
      if (!/^\d{4}-\d{2}$/.test(mo || '') || !name) { bad.push(i + 1); return; }
      var a = num(p[2]), b = num(p[3]);
      if ((a != null && isNaN(a)) || (b != null && isNaN(b)) || (a == null && b == null)) { bad.push(i + 1); return; }
      out.push({ month: mo, name: name, pcs: a, val: b });
    });
    return { lines: out, bad: bad };
  }
  function apply(lines) {
    var D = all(); D.months = D.months || {};
    lines.forEach(function (l) {
      var M = D.months[l.month] = D.months[l.month] || { rows: [], expenses: 0 };
      if (norm(l.name) === 'EXPENSES') { M.expenses = l.val != null ? l.val : l.pcs; return; }
      var r = (M.rows || []).find(function (x) { return norm(x.name) === norm(l.name); });
      if (!r) { r = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name: l.name }; M.rows.push(r); }
      if (l.pcs != null && l.val != null) { r.pcs = l.pcs; r.margin = l.val; delete r.amount; } else { r.amount = l.val != null ? l.val : l.pcs; delete r.pcs; delete r.margin; }
    });
    localStorage.setItem(K, JSON.stringify(D));
  }
  function setManual(month, id, v) { var D = all(), M = (D.months || {})[month]; if (!M) return; var r = (M.rows || []).find(function (x) { return x.id === id; }); if (!r) return; if (v === '' || v == null) delete r.manual; else r.manual = +v; localStorage.setItem(K, JSON.stringify(D)); }
  function removeMonth(month) { var D = all(); if (D.months) delete D.months[month]; localStorage.setItem(K, JSON.stringify(D)); }
  window.SentireTargets = { calc: calc, months: months, curMonth: curMonth, parse: parse, apply: apply, setManual: setManual, removeMonth: removeMonth };
})();
