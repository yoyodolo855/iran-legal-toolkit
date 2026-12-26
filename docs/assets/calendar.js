/*!
 * calendar.js — Persian (Jalali) calendar engine for the تقویم tab.
 *
 * Arithmetic, no Intl dependency, so every browser gives the same answer:
 *   · Jalali — official leap cycle (33 years, residues ۱، ۵، ۹، ۱۳، ۱۷، ۲۲، ۲۶، ۳۰) calibrated on the
 *              published Nowruz dates ۱۳۷۵–۱۴۱۰. The 2820-year Borkowski rule (used by most libraries)
 *              disagrees with the official calendar from ۱۴۰۴ on and is deliberately not used.
 *   · Gregorian — proleptic, via Julian Day Number.
 *   · Hijri — tabular civil rule; ±۱ day from local sighting, shown as a secondary calendar only.
 * Week starts Saturday. Public holidays fixed to the solar year are built in; lunar ones are listed for ۱۴۰۵.
 */
(function (root) {
  'use strict';

  var FA = '۰۱۲۳۴۵۶۷۸۹';
  var MONTHS = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'];
  var WEEK = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه'];
  var HIJRI = ['محرم', 'صفر', 'ربیع‌الاول', 'ربیع‌الثانی', 'جمادی‌الاول', 'جمادی‌الثانی', 'رجب', 'شعبان', 'رمضان', 'شوال', 'ذی‌القعده', 'ذی‌الحجه'];
  var SEASONS = ['بهار', 'تابستان', 'پاییز', 'زمستان'];

  var CYCLE = 33, CYCLE_DAYS = 33 * 365 + 8;
  var LEAP = { 1: 1, 5: 1, 9: 1, 13: 1, 17: 1, 22: 1, 26: 1, 30: 1 };
  var ANCHOR_YEAR = 1396, ANCHOR_JDN = 2457834;   // 1 Farvardin 1396 = 21 March 1997

  function div(a, b) { return Math.floor(a / b); }
  function mod(a, b) { return a - Math.floor(a / b) * b; }

  function isLeapJalali(jy) { return !!LEAP[mod(jy, CYCLE)]; }

  function yearStart(jy) {
    var cycles = div(jy - ANCHOR_YEAR, CYCLE), rest = mod(jy - ANCHOR_YEAR, CYCLE), days = cycles * CYCLE_DAYS + rest * 365;
    for (var r = 0; r < rest; r++) if (isLeapJalali(ANCHOR_YEAR + r)) days += 1;
    return ANCHOR_JDN + days;
  }

  function jalaliToJdn(jy, jm, jd) { return yearStart(jy) + dayOfYear(jm, jd) - 1; }

  function jdnToJalali(jdn) {
    var jy = ANCHOR_YEAR + Math.round((jdn - ANCHOR_JDN) / 365.2424);
    while (yearStart(jy) > jdn) jy--;
    while (yearStart(jy + 1) <= jdn) jy++;
    var doy = jdn - yearStart(jy) + 1;
    var jm = doy <= 186 ? Math.ceil(doy / 31) : Math.ceil((doy - 6) / 30);
    return { jy: jy, jm: jm, jd: doy - (jm <= 7 ? (jm - 1) * 31 : 186 + (jm - 7) * 30) };
  }

  function gregorianToJdn(gy, gm, gd) {
    var a = div(14 - gm, 12), y = gy + 4800 - a, m = gm + 12 * a - 3;
    return gd + div(153 * m + 2, 5) + 365 * y + div(y, 4) - div(y, 100) + div(y, 400) - 32045;
  }

  function jdnToGregorian(jdn) {
    var a = jdn + 32044, b = div(4 * a + 3, 146097), c = a - div(146097 * b, 4),
      d = div(4 * c + 3, 1461), e = c - div(1461 * d, 4), m = div(5 * e + 2, 153),
      day = e - div(153 * m + 2, 5) + 1, month = m + 3 - 12 * div(m, 10), year = 100 * b + d - 4800 + div(m, 10);
    return { gy: year, gm: month, gd: day };
  }

  function hijriToJdn(hy, hm, hd) {
    return hd + Math.ceil(29.5 * (hm - 1)) + (hy - 1) * 354 + div(3 + 11 * hy, 30) + 1948440 - 1;
  }

  function jdnToHijri(jdn) {
    var l0 = jdn - 1948440 + 10632, n = div(l0 - 1, 10631), l1 = l0 - 10631 * n + 354;
    var j = div(10985 - l1, 5316) * div(50 * l1, 17719) + div(l1, 5670) * div(43 * l1, 15238);
    var l2 = l1 - div(30 - j, 15) * div(17719 * j, 50) - div(j, 16) * div(15238 * j, 43) + 29;
    var m = div(24 * l2, 709), d = l2 - div(709 * m, 24), y = 30 * n + j - 30;
    return { hy: y, hm: m, hd: d };
  }

  function monthLength(jy, jm) {
    if (jm <= 6) return 31;
    if (jm <= 11) return 30;
    return isLeapJalali(jy) ? 30 : 29;
  }

  function dayOfYear(jm, jd) { return (jm <= 7 ? (jm - 1) * 31 : 186 + (jm - 7) * 30) + jd; }

  // 0 = Saturday … 6 = Friday (JDN 0 is a Monday).
  function weekday(jdn) { return mod(jdn + 2, 7); }

  function today() {
    var now = new Date();
    return jdnToJalali(gregorianToJdn(now.getFullYear(), now.getMonth() + 1, now.getDate()));
  }

  function toFa(value) { return String(value).replace(/[0-9]/g, function (d) { return FA[+d]; }); }
  function toEn(value) { return String(value).replace(/[۰-۹]/g, function (d) { return FA.indexOf(d); }).replace(/[٠-٩]/g, function (d) { return d.charCodeAt(0) - 0x660; }); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function format(jy, jm, jd, digits) {
    var s = jy + '/' + pad(jm) + '/' + pad(jd);
    return digits === 'en' ? s : toFa(s);
  }

  function formatDate(date, digits) { return format(date.jy, date.jm, date.jd, digits); }

  function parse(text) {
    var s = toEn(String(text == null ? '' : text)).replace(/[.\-_\s]+/g, '/').replace(/\/+/g, '/').replace(/^\/|\/$/g, '');
    var m = /^(\d{4})\/(\d{1,2})\/(\d{1,2})$/.exec(s);
    if (!m) return null;
    var jy = +m[1], jm = +m[2], jd = +m[3];
    if (jm < 1 || jm > 12 || jd < 1 || jd > monthLength(jy, jm)) return null;
    return { jy: jy, jm: jm, jd: jd };
  }

  function addDays(date, n) { return jdnToJalali(jalaliToJdn(date.jy, date.jm, date.jd) + n); }

  function gregorianToJalali(gy, gm, gd) { return jdnToJalali(gregorianToJdn(gy, gm, gd)); }

  /** A Gregorian-looking date typed into the Jalali field (e.g. 2026/3/21) -> Jalali, or null. */
  function parseGregorian(text) {
    var p = toEn(String(text == null ? '' : text)).split(/[^0-9]+/).filter(Boolean).map(Number);
    if (p.length !== 3 || p[0] < 622 || p[0] > 2200 || p[1] < 1 || p[1] > 12 || p[2] < 1 || p[2] > 31) return null;
    var probe = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
    if (probe.getUTCFullYear() !== p[0] || probe.getUTCMonth() + 1 !== p[1] || probe.getUTCDate() !== p[2]) return null;
    return gregorianToJalali(p[0], p[1], p[2]);
  }

  function addMonths(date, n) {
    var total = date.jy * 12 + (date.jm - 1) + n, jy = div(total, 12), jm = mod(total, 12) + 1;
    return { jy: jy, jm: jm, jd: Math.min(date.jd, monthLength(jy, jm)) };
  }

  function diff(a, b) { return jalaliToJdn(b.jy, b.jm, b.jd) - jalaliToJdn(a.jy, a.jm, a.jd); }

  /** Six-week grid starting Saturday; cells outside the month are null. */
  function grid(jy, jm) {
    var cells = [], i, lead = weekday(jalaliToJdn(jy, jm, 1));
    for (i = 0; i < lead; i++) cells.push(null);
    for (i = 1; i <= monthLength(jy, jm); i++) cells.push(i);
    while (cells.length % 7) cells.push(null);
    return cells;
  }

  function hijri(date) { return jdnToHijri(jalaliToJdn(date.jy, date.jm, date.jd)); }
  function gregorian(date) { return jdnToGregorian(jalaliToJdn(date.jy, date.jm, date.jd)); }
  function season(jm) { return SEASONS[div(jm - 1, 3)]; }

  // ── public holidays ────────────────────────────────────────────────────────
  var SOLAR = {
    1: { 1: 'نوروز', 2: 'عیدنوروز', 3: 'عیدنوروز', 4: 'عیدنوروز', 12: 'روز جمهوری اسلامی', 13: 'جشن سیزده‌بدر' },
    3: { 14: 'رحلت امام خمینی', 15: 'قیام ۱۵ خرداد' },
    11: { 22: 'پیروزی انقلاب اسلامی' },
    12: { 29: 'ملی شدن صنعت نفت' }
  };
  // Every solar holiday is an official day off except the two cultural days marked غیرتعطیل below.
  var NOT_OFF = {};
  // Lunar holidays drift through the solar year and are fixed by the yearly official calendar, not by
  // arithmetic. They arrive with the data (docs/data/calendar.json) and are loaded by the tab through setLunar;
  // before that only the fixed solar holidays and Fridays are known.
  var LUNAR = {};

  /** Holidays of one day: [{title, kind}] with kind 'official' (تعطیل) or 'religious'. */
  /** Occasions of one day. The lunar entry is [kind, title] from the yearly calendar: تعطیل رسمی or مناسبت. */
  function holidays(date) {
    var out = [];
    var solar = SOLAR[date.jm] && SOLAR[date.jm][date.jd];
    if (solar) out.push({ title: solar, kind: NOT_OFF[date.jm + '/' + date.jd] ? 'cultural' : 'official' });
    var l = LUNAR[date.jy] && LUNAR[date.jy][date.jm] && LUNAR[date.jy][date.jm][date.jd];
    if (l) out.push({ title: Array.isArray(l) ? l[1] : l, kind: Array.isArray(l) && l[0] === 'مناسبت' ? 'cultural' : 'official' });
    var c = CIVIC[date.jy] && CIVIC[date.jy][date.jm] && CIVIC[date.jy][date.jm][date.jd];
    if (c) out.push({ title: c, kind: 'cultural' });
    return out;
  }

  /** Only official days off: Fridays, Nowruz, the solar anniversaries and the lunar holidays marked as such. */
  function isDayOff(date) {
    return weekday(jalaliToJdn(date.jy, date.jm, date.jd)) === 6 || holidays(date).some(function (h) { return h.kind === 'official'; });
  }

  /** Weekday + holidays, as short strings for a day cell and the detail pane. */
  function events(date) {
    var list = holidays(date).map(function (h) { return h.title; });
    if (weekday(jalaliToJdn(date.jy, date.jm, date.jd)) === 6 && list.length === 0) list.push('جمعه');
    return list;
  }

  function isHoliday(date) { return isDayOff(date); }

  /** loadLunar({years:{"1405":{"1/10":"عاشورا", ...}}}) from docs/data/calendar.json. */
  var CIVIC = {};
  function setLunar(data) {
    LUNAR = {}; CIVIC = {};
    var years = (data && data.years) || {}, civil = (data && data.civil) || {};
    Object.keys(years).forEach(function (year) {
      var map = {};
      Object.keys(years[year]).forEach(function (key) {
        var parts = key.split('/');
        (map[+toEn(parts[0])] = map[+toEn(parts[0])] || {})[+toEn(parts[1])] = years[year][key];
      });
      LUNAR[+year] = map;
    });
    Object.keys(civil).forEach(function (year) {
      var map = {};
      Object.keys(civil[year]).forEach(function (key) {
        var parts = key.split('/');
        (map[+toEn(parts[0])] = map[+toEn(parts[0])] || {})[+toEn(parts[1])] = civil[year][key];
      });
      CIVIC[+year] = map;
    });
    return Object.keys(LUNAR).length;
  }

  function hasLunar(jy) { return !!LUNAR[jy]; }

  /** Days from `from` to `deadline`: 0 today, 1 tomorrow, negative when passed. */
  function remaining(deadline, from) { return diff(from || today(), deadline); }

  var api = {
    MONTHS: MONTHS, WEEK: WEEK, HIJRI: HIJRI, SEASONS: SEASONS,
    jalaliToJdn: jalaliToJdn, jdnToJalali: jdnToJalali, gregorianToJdn: gregorianToJdn, jdnToGregorian: jdnToGregorian,
    gregorianToJalali: gregorianToJalali, parseGregorian: parseGregorian,
    hijriToJdn: hijriToJdn, jdnToHijri: jdnToHijri, yearStart: yearStart,
    isLeapJalali: isLeapJalali, monthLength: monthLength, dayOfYear: dayOfYear, weekday: weekday,
    today: today, toFa: toFa, toEn: toEn, format: format, formatDate: formatDate, parse: parse,
    addDays: addDays, addMonths: addMonths, diff: diff, grid: grid,
    hijri: hijri, gregorian: gregorian, season: season, setLunar: setLunar, hasLunar: hasLunar,
    holidays: holidays, events: events, isHoliday: isHoliday, isDayOff: isDayOff, remaining: remaining
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.Jalali = api;
})(typeof window !== 'undefined' ? window : globalThis);
