/* 1.41.0: 📂 → 🚚 / 🔧  The two folders inside the Tally export folder of the accounts PC, read and posted by themselves.
   Sentire Tally Sender puts every file of the folder "LR" and of the folder "JW" in fin_migration (folder 'lr' / 'jw', src 'folder').
   L.R. copy  → bill number on the L.R. (or in the file name) → its order: L.R. no. + date are posted. Without a bill number: the only despatched job of that client.
   JW bill    → a job worker's bill = his process is finished. Goods already moved on by hand: the bill is only noted on that challan.
                Otherwise the goods go to the next place, when that item always went to the same place before.
   Anything that is not sure stays "needs you" and nothing is changed. What was entered by hand is never overwritten.
   Runs for the Admin, Sub Admin and approvers, on the Main Page (or a page opened alone), one window at a time. */
(function () {
var FA = window.FolderAgent = {};
var KEY = 'fin_migration', FMT = 'fin_mig_formats', MK = 'jw_moves', PK = 'jw_parties', HOME = 'Baroda Factory', OWN = ['Baroda Factory', 'Ahmedabad Factory'];
var A = window.SentireAuth;
function get(k, d) { try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } }
function put(k, v) { localStorage.setItem(k, JSON.stringify(v)); }
function list() { return get(KEY, []); }
function upd(id, fn) { var l = list(), ch = false; l.forEach(function (x) { if (x.id !== id) return; var a = JSON.stringify(x); fn(x); if (JSON.stringify(x) !== a) ch = true; }); if (ch) put(KEY, l); return ch; }
function me() { return (A && A.user && (A.user.name || A.user.login_id)) || ''; }
function client() { return A && A.client; }
async function blobOf(x) { var r = await client().storage.from('invoices').download(x.path); if (r.error || !r.data) throw new Error(r.error ? r.error.message : 'could not get the file'); return r.data; }

/* ───── reading + learnt formats ───── */
function lines(t) { return String(t || '').split('\n').map(function (l) { return l.replace(/\s+/g, ' ').trim(); }).filter(Boolean); }
function norm(s) { return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
var COMMON = /^(THE|AND|FOR|FROM|WITH|DATE|TOTAL|NAME|ADDRESS|PHONE|MOBILE|GSTIN|STATE|CODE|INVOICE|COPY|PAGE|ORIGINAL|DUPLICATE|NUMBER|CONSIGNOR|CONSIGNEE|WEIGHT|PACKAGES|AMOUNT|FREIGHT|INDIA|GUJARAT|LIMITED|PRIVATE|LTD|PVT)$/;
function keysOf(t) { var out = []; lines(t).slice(0, 8).join(' ').toUpperCase().split(/[^A-Z]+/).forEach(function (w) { if (w.length >= 4 && !COMMON.test(w) && out.indexOf(w) < 0) out.push(w); }); return out.slice(0, 4); }
function fmtFor(folder, t) { var U = ' ' + String(t || '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ') + ' '; return get(FMT, []).filter(function (m) { return m.folder === folder && m.keys.length && m.keys.every(function (k) { return U.indexOf(' ' + k + ' ') >= 0; }); })[0] || null; }
function escRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
// learn: the words just before the typed value (same line), or the line above when the value starts its own line
function learn(t, val) {
  if (!val) return null; var L = lines(t), nv = norm(val);
  for (var i = 0; i < L.length; i++) {
    var ln = L[i], idx = ln.toUpperCase().indexOf(String(val).toUpperCase());
    if (idx < 0 && norm(ln).indexOf(nv) >= 0) { var m = ln.match(new RegExp(String(val).split('').filter(function (ch) { return /[A-Za-z0-9]/.test(ch); }).map(escRe).join('[^A-Za-z0-9]*'), 'i')); if (m) idx = m.index; }
    if (idx < 0) continue;
    var bw = ln.slice(0, idx).replace(/[:\-#.\s]+$/, '').trim().split(' '), bk = []; for (var q = bw.length - 1; q >= 0 && bk.length < 3; q--) { if (/\d/.test(bw[q])) { if (bk.length) break; else continue; } bk.unshift(bw[q]); } var before = bk.join(' ');
    if (before.replace(/[^A-Za-z]/g, '').length >= 2) return { anchor: before, next: false };
    if (i > 0) return { anchor: L[i - 1].split(' ').slice(-3).join(' '), next: true };
  }
  return null;
}
function pick(t, rule, kind) {
  if (!rule) return ''; var L = lines(t), a = rule.anchor.toUpperCase();
  var pat = kind === 'date' ? '(\\d{1,2}[\\/\\-.][\\d A-Za-z]{1,9}[\\/\\-.]\\d{2,4})' : '([A-Za-z0-9][A-Za-z0-9\\-\\/]{1,24})';
  for (var i = 0; i < L.length; i++) {
    var U = L[i].toUpperCase(), p = U.indexOf(a); if (p < 0) continue;
    if (rule.next) { var nx = L[i + 1] || '', m1 = nx.match(new RegExp(pat)); if (m1) return m1[1]; continue; }
    var m = L[i].slice(p + a.length).match(new RegExp('^[\\s:\\-#.]*' + pat)); if (m) return m[1];
  }
  return '';
}
function guessLR(t) { var re = /(?:\bL\.?\s?R\.?|\bG\.?\s?R\.?|\bG\.?\s?C\.?\s?(?:NOTE|N\.?)?|\bC\.?\s?N\.?|DOCKET|CONSIGNMENT|BILTY|BUILTY|AWB|WAYBILL)\s*(?:NO\.?|NUMBER|#)?\s*[:\-.#]?\s*([A-Z0-9][A-Z0-9\-\/]{2,20})/gi, m; while ((m = re.exec(String(t)))) { if (/\d/.test(m[1])) return m[1]; } return ''; }
function guessDate(t) { var m = String(t).match(/\b(\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4})\b/); return m ? m[1] : ''; }
function toISO(d) { var m = String(d || '').match(/(\d{1,2})[\/\-. ]+(\d{1,2}|[A-Za-z]{3})[A-Za-z]*[\/\-. ]+(\d{2,4})/); if (!m) return ''; var M = { JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12 }; var mo = /\d/.test(m[2]) ? +m[2] : M[m[2].toUpperCase()]; var y = m[3].length === 2 ? '20' + m[3] : m[3]; if (!mo || mo > 12) return ''; return y + '-' + String(mo).padStart(2, '0') + '-' + String(+m[1]).padStart(2, '0'); }
function parties() { var s = {}; Object.keys(ST.clients() || {}).forEach(function (n) { s[n] = 1; }); (ST.orders() || []).forEach(function (o) { if (o.partyName) s[o.partyName] = 1; }); Object.keys(get('ordersheet_vendors', {}) || {}).forEach(function (n) { s[n] = 1; }); return Object.keys(s).filter(Boolean).sort(); }
var GST_RE = /\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]/g;
function gstParty(t) { var our = (InvoiceEngine.ourGstin && InvoiceEngine.ourGstin()) || '', found = (String(t || '').toUpperCase().replace(/\s+/g, '').match(GST_RE) || []).filter(function (g) { return g !== our; }); if (!found.length) return ''; var cl = ST.clients() || {}, vd = get('ordersheet_vendors', {}) || {}, hit = ''; [cl, vd].forEach(function (m) { Object.keys(m).forEach(function (n) { var g = String((m[n] || {}).gstin || '').toUpperCase(); if (g && found.indexOf(g) >= 0 && !hit) hit = n; }); }); return hit; }
function partyIn(t) { var g = gstParty(t); if (g) return g; var U = norm(t), best = ''; parties().forEach(function (p) { var n = norm(p).replace(/(PVTLTD|PRIVATELIMITED|LIMITED|LTD|LLP)$/, ''); if (n.length >= 5 && U.indexOf(n) >= 0 && n.length > norm(best).length) best = p; }); return best; }
function trOf(j) { var o = j.orderRef && ST.findOrder(j.orderRef); return (o && o.transporterName) || j.transporter || ''; }
function waitingLR() { return ST.jobs().filter(function (j) { return j.stage === 'Dispatched' && !j.lrNumber && !ST.isSelf(trOf(j)); }); }
async function textOf(x) { if (x.text) return x.text; var bl = await blobOf(x); var t = await InvoiceEngine.pdfText(new File([bl], x.name, { type: x.type || bl.type || '' })); t = String(t || '').slice(0, 20000); upd(x.id, function (y) { y.text = t; }); return t; }


/* ───── L.R. copies ───── */
function saleBills() { return ST.get(ST.K.fin, []).filter(function (e) { return e && e.kind === 'sale' && /^GST/i.test(e.invoiceNo || ''); }); }
function billNo(s) { var m = String(s || '').toUpperCase().match(/GST[\s_\-]*(\d{3,5})/); return m ? +m[1] : 0; }
// the bill numbers written on the paper (a photo often gives the letter O for a zero)
function billsOn(t) { var out = [], m, re = /GST[\s_\-:]{0,2}([O0-9]{3,5})(?![A-Z0-9])/g, U = String(t || '').toUpperCase(); while ((m = re.exec(U))) { var n = +m[1].replace(/O/g, '0'); if (n && out.indexOf(n) < 0) out.push(n); } return out; }
function orderOfBill(e) { var no = String(e.invoiceNo).toUpperCase(); return ST.orders().find(function (o) { return o.status !== 'cancelled' && ((e.orderNo && o.orderNo === e.orderNo) || (o.billNo && String(o.billNo).toUpperCase() === no)); }) || null; }
var GENERIC = /^(MS|SHREE|SHRI|THE|NEW|WEIGHING|WEIGH|SCALE|SCALES|SYSTEM|SYSTEMS|INDIA|ENTERPRISE|ENTERPRISES|ENGINEERS|ENGINEERING|TECHNOLOGIES|ELECTRONICS|SERVICES|SERVICE|TRADERS|COMPANY|PRIVATE|LIMITED|PVT|LTD|AND|SENTIRE|DIGITAL|EQUIPMENT|EQUIPMENTS)$/;
function nameIn(party, t) {
  var n = norm(party).replace(/(PVTLTD|PRIVATELIMITED|LIMITED|LTD|LLP)$/, ''), U = norm(t); if (n.length >= 5 && U.indexOf(n) >= 0) return true;
  var w = String(party).toUpperCase().split(/[^A-Z]+/).filter(function (x) { return x.length >= 5 && !GENERIC.test(x); }), T = ' ' + String(t).toUpperCase().replace(/[^A-Z]+/g, ' ') + ' ';
  return w.length > 0 && T.indexOf(' ' + w[0] + ' ') >= 0;
}
function numsIn(t) { return (String(t || '').match(/\d[\d,]*(?:\.\d+)?/g) || []).map(function (x) { return parseFloat(x.replace(/,/g, '')); }); }
// a bill number read from a photo counts only when a second thing of the same bill is on the paper: client, amount, e-way bill or GST number
function sureBill(e, t) {
  if (nameIn(e.party, t)) return true; var N = numsIn(t);
  if (e.total > 99 && N.some(function (n) { return Math.abs(n - e.total) < 1; })) return true;
  var D = String(t).replace(/\s+/g, '').toUpperCase(); return !!((e.ewayBill && D.indexOf(String(e.ewayBill)) >= 0) || (e.gstin && D.indexOf(String(e.gstin).toUpperCase()) >= 0));
}
function lrNoOf(t, name) {
  var fm = fmtFor('lr', t), ok = function (v) { return v && (String(v).match(/\d/g) || []).length >= 5 && !/^24AFYPD/i.test(v) ? String(v).toUpperCase() : ''; };
  var fn = String(name || '').replace(/\.[a-z]+$/i, ''), m = fn.match(/\b(?:L\.?R|BILTY|BILTI|DOCKET)[\s._\-]*(?:NO\.?|NUMBER)?[\s._\-]*([A-Z]{0,4}[\-\/]?\d[A-Z0-9\-\/]{4,18})/i);
  if (m && ok(m[1])) return ok(m[1]);
  var twice = {}; (String(t).match(/\b1\d{8,9}\b/g) || []).forEach(function (n) { twice[n] = (twice[n] || 0) + 1; });      // VRL prints its number twice: top and beside the bar code
  var two = Object.keys(twice).filter(function (n) { return twice[n] > 1; }); if (two.length === 1) return two[0];
  var learnt = ok(fm && pick(t, fm.lr, 'code')); if (learnt) return learnt;
  var bk = String(t).match(/Booking\s*Date[^\n]*?\b(1\d{8,9})\b/i); if (bk) return bk[1];
  return ok(guessLR(t));
}
function lrDateOf(t, name, from) {
  var fm = fmtFor('lr', t), D = '(\\d{1,2}[\\/\\-.]\\d{1,2}[\\/\\-.]\\d{2,4})', all = [], fn = String(name || '').match(new RegExp(D)); if (fn) all.push(fn[1]);
  var bk = String(t).match(new RegExp('(?:Booking|L\\.?R\\.?|G\\.?R\\.?|Docket)\\s*(?:Date|Dt)\\.?\\s*[:\\-]?\\s*' + D, 'i')); if (bk) all.push(bk[1]);
  if (fm) all.push(pick(t, fm.date, 'date')); all = all.concat(String(t).match(new RegExp(D, 'g')) || []);
  var td = ST.today(); return all.map(toISO).filter(function (d) { if (!d || d > td) return false; if (!from) return true; var n = ST.daysBetween(from, d); return n >= -3 && n <= 45; })[0] || '';
}
function canTake(o) {          // '' = the L.R. may be posted on this order, else the reason why not
  if (o.lrNumber) return 'has'; if (ST.isSelf(o.transporterName)) return 'self';
  var j = ST.jobs().find(function (y) { return y.orderRef === o.orderNo; }); if (j && j.lrNumber) return 'has';
  if (ST.isPart(o)) return 'part'; if (o.status !== 'completed' && !(j && j.stage === 'Dispatched')) return 'open'; return '';
}
function putLR(o, lr, dod, x) {
  ST.recordDespatch(o.orderNo, { lr: lr, dod: dod, transporter: '' });
  var jobs = ST.jobs(), j = jobs.find(function (y) { return y.orderRef === o.orderNo; });
  if (j) { j.lrFile = x.path; (j.history = j.history || []).push({ stage: 'Dispatched', date: new Date().toISOString(), note: 'L.R. ' + lr + ' from the L.R. copy ' + x.name }); ST.set('prod_jobs', jobs); }
}
function done(x, note, more) { return upd(x.id, function (y) { y.state = 'posted'; y.sentAt = y.sentAt || new Date().toISOString(); y.sentBy = y.sentBy || me(); y.note = note; Object.assign(y, more || {}); }); }
function ask(x, note, more) { return upd(x.id, function (y) { y.state = 'check'; delete y.sentAt; delete y.sentBy; y.note = note; Object.assign(y, more || {}); }); }
function lrOne(x) {
  var t = x.text || '', all = saleBills(), fnB = billsOn(x.name.replace(/_/g, ' ')), nos = fnB.length ? fnB : billsOn(t), lr = x.lr || lrNoOf(t, x.name);
  // same number in two years: the newest bill
  var hits = nos.map(function (n) { return all.filter(function (e) { return billNo(e.invoiceNo) === n && (fnB.length || sureBill(e, t)); }).sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); })[0]; }).filter(Boolean);
  if (!hits.length) { var D = String(t).replace(/\s+/g, ''); hits = all.filter(function (e) { return /^\d{12}$/.test(e.ewayBill || '') && D.indexOf(e.ewayBill) >= 0; }); }
  if (hits.length) {
    var B = hits.map(function (e) { return e.invoiceNo; }), P = hits[0].party, d0 = hits[0].date, dt = x.lrDate || lrDateOf(t, x.name, d0), base = { party: P, bills: B, lrGuess: lr, dateGuess: dt };
    if (!lr) return ask(x, 'Bill ' + B.join(', ') + ' (' + P + ') found, but the L.R. number could not be read — type it once', base);
    if (!hits.every(function (e) { return ST.sameParty(e.party, P); })) return ask(x, 'Bills of different clients on one L.R. — please check', base);
    var put1 = [], had = [], wait = [];
    hits.forEach(function (e) { var o = orderOfBill(e), w = o ? canTake(o) : 'none'; if (o && w === 'has' && o.lrNumber === lr) put1.push(o.orderNo); else if (o && !w) { putLR(o, lr, dt || (o.dod || e.date), x); put1.push(o.orderNo); } else if (o && w === 'has') had.push(o.orderNo); else wait.push(e.invoiceNo); });
    var j = ST.jobs().find(function (y) { return y.orderRef === (put1[0] || had[0]); });
    return done(x, 'L.R. ' + lr + (dt ? ' · ' + ST.fmtDate(dt) : ' · date not read, bill date kept') + (put1.length ? ' → ' + put1.join(', ') : '') + (had.length ? ' · ' + had.join(', ') + ' had an L.R. already, not changed' : '') + (wait.length ? ' · kept with bill ' + wait.join(', ') : ''), { party: P, bills: B, lr: lr, lrDate: dt, job: (j && j.jobNo) || x.job || '', open: wait.length ? 1 : 0 });
  }
  var p = partyIn(t); if (/^SENTIRE/i.test(p)) p = '';
  var c = p ? waitingLR().filter(function (j) { return ST.sameParty(j.party, p); }) : [];
  if (lr && c.length === 1 && c[0].orderRef && ST.findOrder(c[0].orderRef)) {
    var o1 = ST.findOrder(c[0].orderRef), dA = lrDateOf(t, x.name, o1.dod || o1.date);
    if (dA && !canTake(o1)) { putLR(o1, lr, dA, x); return done(x, 'L.R. ' + lr + ' · ' + ST.fmtDate(dA) + ' → ' + o1.orderNo, { party: c[0].party, lr: lr, lrDate: dA, job: c[0].jobNo }); }
  }
  return ask(x, (nos.length ? 'Bill GST' + nos.join(', ') + ' is not in Accounts, or does not fit this L.R.' : 'No bill number found on it') + (lr ? '' : ' · L.R. number not read') + (p ? ' · ' + p : '') + ' — type it once', { lrGuess: lr, dateGuess: lrDateOf(t, x.name, ''), party: p || x.party || '' });
}

/* ───── job-work bills ───── */
function moves() { return get(MK, []); }
function isConv(m) { return !!(m.outItem && parseFloat(m.outQty) > 0); }
FA.held = function (party) {
  var b = {}; moves().forEach(function (m) { var i = String(m.item || '').trim(), q = parseFloat(m.qty) || 0, add = function (k, n, u) { b[k] = b[k] || { item: k, qty: 0, unit: u || 'pcs', in: '' }; b[k].qty += n; };
    if (m.to === party && m.type !== 'scrap') { var k = isConv(m) ? m.outItem.trim() : i; add(k, isConv(m) ? parseFloat(m.outQty) : q, isConv(m) ? m.outUnit : m.unit); if (m.date > b[k].in) b[k].in = m.date; }
    if (m.from === party) add(i, -q, m.unit); });
  return Object.keys(b).map(function (k) { return b[k]; }).filter(function (r) { return r.qty > 1e-6; });
};
function jwVendor(x) {
  var P = get(PK, []), t = x.text || '', fn = x.name.replace(/[_\-.]+/g, ' '), G = String(t).toUpperCase().replace(/\s+/g, '').match(GST_RE) || [];
  var h = P.filter(function (p) { return p.gstin && G.indexOf(String(p.gstin).toUpperCase()) >= 0; }); if (h.length === 1) return h[0].name;
  h = P.filter(function (p) { return norm(p.name).length >= 5 && norm(fn + ' ' + t).indexOf(norm(p.name)) >= 0; }); if (h.length === 1) return h[0].name;
  // first word of the name, when no other job worker has it: USHMA 500 PCS.pdf
  var first = function (p) { return (String(p.name).toUpperCase().match(/[A-Z]{4,}/) || [''])[0]; }, T = ' ' + (fn + ' ' + String(t).split('\n').slice(0, 10).join(' ')).toUpperCase().replace(/[^A-Z]+/g, ' ') + ' ';
  h = P.filter(function (p) { var w = first(p); return w && !GENERIC.test(w) && T.indexOf(' ' + w + ' ') >= 0 && P.filter(function (q) { return first(q) === w; }).length === 1; });
  return h.length === 1 ? h[0].name : '';
}
// → the pieces on the bill; .also = numbers that could be the rate as well (they count only when they are exactly the goods with him)
function qtysOf(t) {
  var out = [], also = [], add = function (n) { if (n > 0 && out.indexOf(n) < 0) out.push(n); }, m, re = /(\d[\d,]*(?:\.\d+)?)\s*(?:PCS|PC|NOS|PIECES|PIECE|KGS|KG|SETS|SET)\b/gi;
  while ((m = re.exec(t))) add(parseFloat(m[1].replace(/,/g, '')));
  out.also = also; if (out.length) return out;
  lines(t).forEach(function (l) { var n = numsIn(l).slice(0, 14); for (var i = 0; i < n.length; i++) for (var j = i + 1; j < n.length; j++) for (var k = j + 1; k < n.length; k++) if (n[i] >= 2 && n[j] >= 0.5 && n[k] >= 100 && Math.abs(n[i] * n[j] - n[k]) <= 1) { add(n[i]); if (also.indexOf(n[j]) < 0) also.push(n[j]); } });
  return out;
}
function itemIn(item, t) {
  var N = numsIn(String(item).replace(/[xX×*]/g, ' '));
  if (N.length >= 2) return lines(t).some(function (l) { var L = numsIn(l.replace(/[xX×*]/g, ' ')); return N.every(function (n) { return L.indexOf(n) >= 0; }); });
  var n = norm(item); return n.length >= 5 && norm(t).indexOf(n) >= 0;
}
function jwBillNo(t) { var re = /(?:TAX\s*)?(?:INVOICE|INV|BILL|CHALLAN)\s*(?:NO|NUMBER|#)\.?\s*[:.\-#]*\s*([A-Z0-9][A-Z0-9\/\-]{0,18})/gi, m; while ((m = re.exec(String(t || '')))) if (/\d/.test(m[1])) return m[1].toUpperCase(); return ''; }
function jwDate(t) { var a = String(t || '').match(/\d{1,2}[\/\-. ](?:\d{1,2}|[A-Za-z]{3,9})[\/\-. ]\d{2,4}/g) || [], td = ST.today(); return a.map(toISO).filter(function (d) { return d && d <= td && ST.daysBetween(d, td) <= 120; })[0] || ''; }
function nextChallan() { var mx = 0; moves().forEach(function (m) { var x = String(m.challan || '').match(/JW-(\d+)/); if (x) mx = Math.max(mx, +x[1]); }); return 'JW-' + String(mx + 1).padStart(4, '0'); }
function route(party, item) { var r = moves().filter(function (m) { return !m.auto && m.from === party && (m.type === 'transfer' || m.type === 'receive') && m.to && String(m.item || '').trim() === item && !isConv(m); }), to = {}; r.forEach(function (m) { to[m.to] = m; }); var k = Object.keys(to); return k.length === 1 ? to[k[0]] : null; }
function jwOne(x) {
  var J = x.jw || {}, t = x.text || '', T = x.name.replace(/_/g, ' ') + '\n' + t, v = J.set ? J.party : jwVendor(x), no = J.set ? J.billNo : jwBillNo(t), d = J.set ? J.date : jwDate(t);
  if (!v) return ask(x, 'Which job worker is this bill from? The name on it is not in Job Work → Job Workers');
  var mine = FA.held(v), outs = moves().filter(function (m) { return m.from === v && (m.type === 'transfer' || m.type === 'receive') && !m.jwBill && ST.daysBetween(m.date, d || String(x.at).slice(0, 10)) <= 60; });
  var qs = J.set ? [J.qty] : qtysOf(T), qa = qs.concat(qs.also || []), c = [], add = function (o) { if (!c.some(function (y) { return y.item === o.item && y.q === o.q; })) c.push(o); };
  outs.forEach(function (m) { var q = parseFloat(m.qty) || 0; if ((!J.set || J.item === String(m.item).trim()) && qa.indexOf(q) >= 0) add({ item: String(m.item).trim(), q: q, unit: m.unit, move: m }); });
  mine.forEach(function (r) { qa.forEach(function (q, k) { if (J.set ? J.item === r.item && q <= r.qty + 1e-6 : (q <= r.qty + 1e-6 && ((k < qs.length && itemIn(r.item, T)) || Math.abs(q - r.qty) < 1e-6))) add({ item: r.item, q: q, unit: r.unit, row: r }); }); });
  var info = { party: v, billNo: no, date: d }; if (J.set) info = J;
  var copy = !J.set && no && list().find(function (y) { return y.id !== x.id && y.folder === 'jw' && y.state === 'posted' && y.jw && y.jw.party === v && y.jw.billNo === no; });
  if (copy) return done(x, 'Same bill as ' + copy.name + ' (' + v + ', bill ' + no + ') — nothing posted again', { party: v });
  if (!c.length) return ask(x, v + (no ? ' · bill ' + no : '') + ' — ' + (qs.length ? 'the pieces on the bill do not fit any goods recorded with him in Job Work' : 'the quantity could not be read') + '. Fill it once', { jw: info, party: v });
  if (c.length > 1) return ask(x, v + (no ? ' · bill ' + no : '') + ' — fits more than one entry (' + c.map(function (y) { return y.item + ' × ' + y.q; }).join(', ') + '). Pick it once', { jw: info, party: v });
  var h = c[0], again = list().find(function (y) { return y.id !== x.id && y.folder === 'jw' && y.state === 'posted' && y.jw && y.jw.party === v && y.jw.item === h.item && +y.jw.qty === h.q && (!no || !y.jw.billNo || y.jw.billNo === no); });
  if (again && !J.set) return ask(x, 'Looks like the same bill as ' + again.name + ' (' + v + ', ' + h.item + ' × ' + h.q + ') — nothing posted', { jw: info, party: v });
  var jw = Object.assign({}, info, { party: v, item: h.item, qty: h.q, unit: h.unit || 'pcs', billNo: no, date: d }), B = { id: x.id, no: no, date: d, path: x.path }, txt = v + (no ? ' · bill ' + no : '') + ' · ' + h.item + ' × ' + h.q + ' ' + jw.unit, all = moves();
  if (h.move) { all.forEach(function (m) { if (m.id === h.move.id) m.jwBill = B; }); put(MK, all); return done(x, txt + ' → was already moved with challan ' + h.move.challan + ', bill noted on it', { jw: jw, party: v, job: h.move.challan }); }
  var r = route(v, h.item), P = get(PK, []).find(function (p) { return p.name === v; }) || {};
  jw.finished = 1;
  if (!r) return ask(x, '✅ ' + txt + ' — ' + (P.process || 'his process') + ' is finished. Where did the goods go? In Job Work press → Next', { jw: jw, party: v });
  var td = ST.today(), day = d && d <= td && (!h.row.in || d >= h.row.in) ? d : td, id = 'jwb-' + x.id, np = get(PK, []).find(function (p) { return p.name === r.to; }) || {};
  if (!all.some(function (m) { return m.id === id; })) { var ch = nextChallan(); all.push({ id: id, type: r.type, challan: ch, date: day, from: v, to: r.to, item: h.item, qty: h.q, unit: jw.unit, process: OWN.indexOf(r.to) >= 0 ? '' : (r.process || np.process || ''), expected: '', orderRef: '', vehicle: '', remarks: 'By itself from the job-work bill' + (no ? ' ' + no : '') + ' of ' + v, created: Date.now(), auto: true, jwBill: B }); put(MK, all); }
  return done(x, txt + ' finished → ' + r.to + ' (challan ' + all.find(function (m) { return m.id === id; }).challan + ')', { jw: jw, party: v, job: all.find(function (m) { return m.id === id; }).challan });
}
// 🎓 fill in a bill that could not be read; the GST number of the job worker is learnt for next time
FA.askJW = async function (id) {
  var x = list().find(function (y) { return y.id === id; }); if (!x) return false; var E = ST.esc, J = x.jw || {}, P = get(PK, []).map(function (p) { return p.name; }), v0 = J.party || jwVendor(x);
  var items = function (v) { var s = {}; FA.held(v).forEach(function (r) { s[r.item] = r.qty + ' ' + r.unit + ' with him'; }); moves().forEach(function (m) { if (m.from === v && (m.type === 'transfer' || m.type === 'receive') && !m.jwBill) { var k = String(m.item).trim(); s[k] = (s[k] ? s[k] + ', ' : '') + m.qty + ' moved on ' + ST.fmtDate(m.date); } }); return Object.keys(s).map(function (k) { return '<option value="' + E(k) + '"' + (k === J.item ? ' selected' : '') + '>' + E(k + ' (' + s[k] + ')') + '</option>'; }).join(''); };
  setTimeout(function () { var p = document.getElementById('fa_p'); if (p) p.onchange = function () { document.getElementById('fa_i').innerHTML = items(p.value); }; }, 60);
  var r = await ST.modal({ title: '🔧 Job-work bill — ' + E(x.name), sub: 'Fill it from the bill. The goods then go to the next process by themselves.',
    html: '<label>Job worker</label><select id="fa_p"><option value="">Choose</option>' + P.map(function (n) { return '<option' + (n === v0 ? ' selected' : '') + '>' + E(n) + '</option>'; }).join('') + '</select><label>Goods on the bill</label><select id="fa_i">' + items(v0) + '</select><label>Quantity on the bill</label><input id="fa_q" type="number" min="0" step="any" value="' + E(J.qty || '') + '"><label>His bill number</label><input id="fa_n" value="' + E(J.billNo || jwBillNo(x.text)) + '"><label>Bill date</label><input id="fa_d" type="date" value="' + E(J.date || jwDate(x.text)) + '">',
    buttons: [{ label: 'Cancel', value: null }, { label: '✓ Save & post', cls: 'ok', onClick: function (ov, err) { var q = function (i) { return ov.querySelector('#' + i).value.trim(); }; if (!q('fa_p')) { err.textContent = 'Choose the job worker.'; return false; } if (!q('fa_i')) { err.textContent = 'Nothing is recorded with this job worker. First enter the goods sent to him in Job Work.'; return false; } if (!(parseFloat(q('fa_q')) > 0)) { err.textContent = 'Type the quantity.'; return false; } return { set: 1, party: q('fa_p'), item: q('fa_i'), qty: parseFloat(q('fa_q')), billNo: q('fa_n').toUpperCase(), date: q('fa_d') }; } }] });
  if (!r) return false;
  var our = (InvoiceEngine.ourGstin && InvoiceEngine.ourGstin()) || '', G = (String(x.text || '').toUpperCase().replace(/\s+/g, '').match(GST_RE) || []).filter(function (g, i, a) { return g !== our && a.indexOf(g) === i; }), ps = get(PK, []);
  if (G.length === 1) { var ch = false; ps.forEach(function (p) { if (p.name === r.party && !String(p.gstin || '').match(GST_RE)) { p.gstin = G[0]; ch = true; } }); if (ch) put(PK, ps); }
  upd(id, function (y) { y.jw = r; }); jwOne(list().find(function (y) { return y.id === id; })); return true;
};
FA.pendingJW = function () { return list().filter(function (x) { return x.folder === 'jw' && (!x.sentAt || x.state === 'check'); }); };

/* ───── running ───── */
var busy = false;
// read = also read new files (a photo takes some seconds); without it only what was read before is matched again
FA.run = async function (ids, say) {
  var res = { read: 0, posted: 0, check: 0 }, l = list().filter(function (x) { return (x.folder === 'lr' || x.folder === 'jw') && (ids ? ids.indexOf(x.id) >= 0 : (!x.sentAt || x.state === 'check' || x.open)); });
  for (var i = 0; i < l.length; i++) {
    var x = l[i];
    if (!x.text && !(x.jw && x.jw.set) && !x.open) {
      if (x.state === 'check' && !ids && (x.tries || 0) >= 3) continue;
      if (say) say('Reading ' + x.name + '… (' + (i + 1) + ' of ' + l.length + ') — photos take a few seconds');
      try { await textOf(x); res.read++; } catch (e) { upd(x.id, function (y) { y.tries = (y.tries || 0) + 1; }); ask(x, 'Could not read: ' + e.message + ' — type it once'); res.check++; if (!billsOn(x.name).length && x.folder === 'lr') continue; }
    }
    x = list().find(function (y) { return y.id === x.id; }); if (!x || (x.sentAt && x.state !== 'check' && !x.open)) continue;      // meanwhile done by somebody else
    try { (x.folder === 'lr' ? lrOne : jwOne)(x); } catch (e) { console.warn('folder agent', x.name, e); ask(x, 'Could not be posted: ' + e.message); }
    var y = list().find(function (z) { return z.id === x.id; }) || {}; if (y.state === 'posted') { if (x.state !== 'posted') res.posted++; } else res.check++;
  }
  return res;
};
FA.auto = function (after) {
  var top1 = true; try { top1 = window.top === window || !window.top.FolderAgent; } catch (e) {}
  if (!top1 || (A && A.enabled && !(A.canApprove && A.canApprove()))) return;
  var go = function () {
    if (busy) return; if (!list().some(function (x) { return (x.folder === 'lr' || x.folder === 'jw') && (!x.sentAt || x.state === 'check' || x.open); })) return; busy = true;
    var work = function () { return FA.run().then(function (r) { if (r.posted && after) after(r); }); };
    var p = navigator.locks ? navigator.locks.request('sentire-folder-agent', { ifAvailable: true }, function (k) { return k ? work() : null; }) : work();
    Promise.resolve(p).catch(function (e) { console.warn('folder agent', e); }).then(function () { busy = false; });
  };
  var soon, later = function () { clearTimeout(soon); soon = setTimeout(go, 1500); };
  if (A && A.enabled) { if (window.SentireSync && SentireSync.isReady()) later(); document.addEventListener('st-ready', later); document.addEventListener('st-sync', later); } else later();
  window.addEventListener('storage', function (e) { if (/^(fin_migration|jw_moves|jw_parties|fin_entries)$/.test(e.key || '')) later(); });
};
Object.assign(FA, { lines: lines, norm: norm, keysOf: keysOf, fmtFor: fmtFor, learn: learn, pick: pick, guessLR: guessLR, guessDate: guessDate, toISO: toISO, parties: parties, partyIn: partyIn, trOf: trOf, waitingLR: waitingLR, textOf: textOf, blobOf: blobOf, putLR: putLR, lrOne: lrOne, jwOne: jwOne, qtysOf: qtysOf });
})();
