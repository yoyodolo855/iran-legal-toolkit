/* Diyeh (blood money) estimate. Pure function + optional UI wiring. No network. */
(function () {
  'use strict';
  // Circular of the head of the judiciary dated 1404/12/27 under IPC art. 549:
  // full diyeh in non-sacred months from the start of 1405 = 21,000,000,000 rial.
  var RATES = { 1405: 21000000000 };

  function parseShare(value) {
    var s = String(value == null ? '' : value).trim()
      .replace(/[۰-۹٠-٩]/g, function (d) { return String(d.charCodeAt(0) & 15); })
      .replace(/[٫,]/g, '.').replace(/[٪%]/g, '').replace(/\s+/g, '');
    var m = /^(\d+)\/(\d+)$/.exec(s);
    if (m) return Number(m[2]) > 0 ? Number(m[1]) / Number(m[2]) * 100 : NaN;
    return /^\d+(?:\.\d+)?$/.test(s) ? Number(s) : NaN;
  }

  // share: percent of full diyeh (0-100). sacred: art. 555 adds one third to diyeh of the soul only.
  function diyeh(opts) {
    var year = opts && opts.year || 1405, full = RATES[year];
    var share = parseShare(opts && opts.share);
    if (!full) return { error: 'نرخ این سال در ابزار ثبت نشده است.' };
    if (!(share > 0 && share <= 100)) return { error: 'سهم دیه را به درصد (۰ تا ۱۰۰) یا کسر مانند ۱/۳ وارد کنید.' };
    var base = Math.round(full * share / 100);
    var soul = !!(opts.soul);
    var extra = soul && opts.sacred ? Math.round(base / 3) : 0;
    var lines = [['دیهٔ کامل سال ' + String(year).replace(/\d/g, function (d) { return '۰۱۲۳۴۵۶۷۸۹'[d]; }), full], ['سهم ' + share.toLocaleString('fa-IR', { maximumFractionDigits: 4 }) + ' درصد', base]];
    if (extra) lines.push(['تغلیظ ماه حرام (یک‌سوم، مادهٔ ۵۵۵)', extra]);
    var total = base + extra;
    var note = [];
    if (opts.sacred && !soul) note.push('تغلیظ ماه حرام طبق مادهٔ ۵۵۵ فقط در دیهٔ نفس و وقتی رفتار و فوت هر دو در ماه حرام باشد اعمال می‌شود.');
    if (opts.female) note.push('طبق مادهٔ ۵۵۰ دیهٔ زن نصف دیهٔ مرد است؛ مبلغ بالا دیهٔ مرد است و طبق تبصرهٔ مادهٔ ۵۵۱ تفاوت تا سقف دیهٔ مرد از صندوق تأمین خسارت‌های بدنی پرداخت می‌شود. در دیهٔ اعضا قواعد ویژه (مانند مادهٔ ۵۶۰) را بررسی کنید.');
    return { full: full, base: base, extra: extra, total: total, lines: lines, notes: note };
  }

  var api = { diyeh: diyeh, parseShare: parseShare, RATES: RATES };
  if (typeof window !== 'undefined') window.Diyeh = api;
  if (typeof document === 'undefined') return;

  function $(s) { return document.querySelector(s); }
  function fmt(n) { return n.toLocaleString('fa-IR') + ' ریال'; }
  function render() {
    var out = $('#d-result');
    if (!out) return;
    var r = diyeh({ share: $('#d-share').value, sacred: $('#d-sacred').checked, soul: $('#d-soul').checked, female: $('#d-female').checked });
    out.textContent = '';
    if (r.error) { var e = document.createElement('p'); e.className = 'help'; e.textContent = r.error; out.append(e); return; }
    var ul = document.createElement('ul'); ul.className = 'lines';
    r.lines.forEach(function (l) { var li = document.createElement('li'); li.textContent = l[0] + ': ' + fmt(l[1]); ul.append(li); });
    var t = document.createElement('p'); t.className = 'total'; t.textContent = fmt(r.total);
    var tm = document.createElement('p'); tm.className = 'total-sub'; tm.textContent = (r.total / 10).toLocaleString('fa-IR') + ' تومان';
    out.append(t, tm, ul);
    r.notes.forEach(function (n) { var p = document.createElement('p'); p.className = 'help'; p.textContent = n; out.append(p); });
  }
  document.addEventListener('DOMContentLoaded', function () {
    ['#d-share', '#d-sacred', '#d-soul', '#d-female'].forEach(function (s) {
      var el = $(s); if (el) el.addEventListener('input', render), el.addEventListener('change', render);
    });
    var form = $('#d-form');
    if (form) form.addEventListener('submit', function (e) { e.preventDefault(); });
    render();
  });
})();
