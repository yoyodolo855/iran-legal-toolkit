// node tools/calendar-test.cjs — Jalali conversion, month grids, holidays and the deadline helper.
const assert = require('node:assert/strict');
const J = require('../docs/assets/calendar.js');

// Published Nowruz dates (۱ فروردین) for ۱۳۷۵–۱۴۱۰, from the official Iranian calendar tables.
const NOWRUZ = {
  1375: [1996, 3, 20], 1376: [1997, 3, 21], 1377: [1998, 3, 21], 1378: [1999, 3, 21], 1379: [2000, 3, 20],
  1380: [2001, 3, 21], 1381: [2002, 3, 21], 1382: [2003, 3, 21], 1383: [2004, 3, 20], 1384: [2005, 3, 21],
  1385: [2006, 3, 21], 1386: [2007, 3, 21], 1387: [2008, 3, 20], 1388: [2009, 3, 21], 1389: [2010, 3, 21],
  1390: [2011, 3, 21], 1391: [2012, 3, 20], 1392: [2013, 3, 21], 1393: [2014, 3, 21], 1394: [2015, 3, 21],
  1395: [2016, 3, 20], 1396: [2017, 3, 21], 1397: [2018, 3, 21], 1398: [2019, 3, 21], 1399: [2020, 3, 20],
  1400: [2021, 3, 21], 1401: [2022, 3, 21], 1402: [2023, 3, 21], 1403: [2024, 3, 20], 1404: [2025, 3, 21],
  1405: [2026, 3, 21], 1406: [2027, 3, 21], 1407: [2028, 3, 20], 1408: [2029, 3, 20], 1409: [2030, 3, 21],
  1410: [2031, 3, 21]
};
for (const [jy, [gy, gm, gd]] of Object.entries(NOWRUZ)) {
  const jdn = J.jalaliToJdn(+jy, 1, 1);
  assert.equal(jdn, J.gregorianToJdn(gy, gm, gd), `Nowruz ${jy}`);
  assert.deepEqual(J.jdnToGregorian(jdn), { gy, gm, gd });
  assert.deepEqual(J.jdnToJalali(jdn), { jy: +jy, jm: 1, jd: 1 });
}

// Every day 1900–2100 converts and converts back.
for (let jdn = J.gregorianToJdn(1900, 1, 1); jdn <= J.gregorianToJdn(2100, 12, 31); jdn++) {
  const j = J.jdnToJalali(jdn);
  assert.equal(J.jalaliToJdn(j.jy, j.jm, j.jd), jdn, 'round trip ' + jdn);
  assert.ok(j.jm >= 1 && j.jm <= 12 && j.jd >= 1 && j.jd <= J.monthLength(j.jy, j.jm));
}

// Leap years of the official calendar around now.
assert.equal(J.isLeapJalali(1403), true);
assert.equal(J.isLeapJalali(1404), false);   // the 2820-year rule gets this one wrong
assert.equal(J.isLeapJalali(1408), true);
assert.equal(J.isLeapJalali(1412), true);
assert.equal(J.monthLength(1404, 12), 29);
assert.equal(J.monthLength(1403, 12), 30);
assert.equal(J.yearStart(1404) - J.yearStart(1403), 366);
assert.equal(J.yearStart(1405) - J.yearStart(1404), 365);

// Week numbering: ۱ فروردین ۱۴۰۵ is a Saturday, ۱ فروردین ۱۴۰۴ a Friday.
assert.equal(J.weekday(J.jalaliToJdn(1405, 1, 1)), 0);
assert.equal(J.weekday(J.jalaliToJdn(1404, 1, 1)), 6);
assert.equal(J.WEEK[J.weekday(J.jalaliToJdn(1405, 1, 1))], 'شنبه');

// Month grid.
const g = J.grid(1405, 1);
assert.equal(g.length % 7, 0);
assert.equal(g.filter(Boolean).length, 31);
assert.equal(g[0], 1);
assert.ok(J.grid(1404, 12).length <= 42);

// Parse: Persian and Latin digits, separators; impossible dates rejected.
assert.deepEqual(J.parse('۱۴۰۵/۰۹/۳۰'), { jy: 1405, jm: 9, jd: 30 });
assert.deepEqual(J.parse('1405-9-7'), { jy: 1405, jm: 9, jd: 7 });
assert.deepEqual(J.parse('۱۴۰۵.۱۰.۵'), { jy: 1405, jm: 10, jd: 5 });
assert.equal(J.parse('۱۴۰۴/۱۲/۳۰'), null);
assert.equal(J.parse('۱۴۰۵/۱۳/۰۱'), null);
assert.equal(J.parse('abc'), null);
assert.equal(J.parse(''), null);

// Arithmetic.
assert.deepEqual(J.addDays({ jy: 1405, jm: 12, jd: 29 }, 1), { jy: 1406, jm: 1, jd: 1 });
assert.deepEqual(J.addDays({ jy: 1405, jm: 6, jd: 31 }, 1), { jy: 1405, jm: 7, jd: 1 });
assert.equal(J.diff({ jy: 1405, jm: 1, jd: 1 }, { jy: 1405, jm: 1, jd: 31 }), 30);
assert.deepEqual(J.addMonths({ jy: 1405, jm: 12, jd: 29 }, 1), { jy: 1406, jm: 1, jd: 29 });
assert.equal(J.remaining({ jy: 1405, jm: 1, jd: 11 }, { jy: 1405, jm: 1, jd: 1 }), 10);

// Hijri round trip and year length.
for (const d of [{ jy: 1405, jm: 1, jd: 1 }, { jy: 1405, jm: 10, jd: 20 }, { jy: 1410, jm: 7, jd: 1 }]) {
  const h = J.hijri(d), jdn = J.jalaliToJdn(d.jy, d.jm, d.jd);
  assert.equal(J.hijriToJdn(h.hy, h.hm, h.hd), jdn);
  assert.ok([354, 355].includes(J.hijriToJdn(h.hy + 1, 1, 1) - J.hijriToJdn(h.hy, 1, 1)));
}

// Holidays: Nowruz, a Friday, and a ۱۴۰۵ lunar date.
assert.ok(J.events({ jy: 1405, jm: 1, jd: 1 }).includes('نوروز'));
assert.deepEqual(J.events({ jy: 1404, jm: 1, jd: 8 }), ['جمعه']);
// Lunar holidays arrive with the yearly data, not from arithmetic.
assert.ok(!J.events({ jy: 1405, jm: 9, jd: 20 }).includes('عید فطر'));
assert.equal(J.setLunar(require('../tools/calendar_events.json')), 1);
assert.ok(J.events({ jy: 1405, jm: 12, jd: 8 }).includes('سالروز استقلال کانون وکلای دادگستری و روز وکیل مدافع'));
assert.ok(J.events({ jy: 1405, jm: 2, jd: 19 }).some(t => t.indexOf('عید سعید فطر') >= 0));
assert.ok(J.events({ jy: 1405, jm: 4, jd: 4 }).some(t => t.indexOf('عاشورا') >= 0));
assert.ok(J.isDayOff({ jy: 1405, jm: 4, jd: 4 }), 'عاشورا تعطیل است');
assert.ok(!J.isDayOff({ jy: 1405, jm: 12, jd: 2 }), 'روز پدر تعطیل رسمی نیست');
assert.equal(J.hasLunar(1406), false);
assert.equal(J.isHoliday({ jy: 1404, jm: 1, jd: 1 }), true);
assert.equal(J.isHoliday({ jy: 1405, jm: 7, jd: 1 }), false);

// Text helpers.
assert.equal(J.toFa(1405), '۱۴۰۵');
assert.equal(J.toEn('۱۴۰۵'), '1405');
assert.equal(J.format(1405, 9, 30), '۱۴۰۵/۰۹/۳۰');
assert.equal(J.format(1405, 9, 30, 'en'), '1405/09/30');

// "today" reads the local date of the device (Tehran users see the Tehran day).
const realNow = Date;
global.Date = class extends realNow { constructor(...a) { super(...(a.length ? a : [2026, 2, 21, 0, 30])); } };
assert.deepEqual(J.today(), { jy: 1405, jm: 1, jd: 1 });
global.Date = realNow;

console.log('calendar tests passed');
