'use strict';
const assert = require('node:assert/strict');
global.window = {};
require('../docs/assets/citation-report.js');
const report = window.citationReport;
const sources = [
  { title: 'قانون مدنی — مادهٔ ۱۰', text: 'طبق ماده ۱۲', url: 'data/laws/civil.json' },
  { title: 'قانون کار (مصوب ۱۳۶۹)', text: 'ماده ۱۱ — متن نمونه' },
  { title: 'قانون مدنی — ماده ۱۵ مکرر' },
  { title: 'قانون آیین دادرسی دادگاه‌های عمومی و انقلاب در امور مدنی — ماده ۲' }
];
const check = answer => report(answer, sources);
assert.deepEqual(check('در سال ۱۴۰۳، ۱۲ روز [۱]'), []);
assert.deepEqual(check('مادۀ۱۰، ماده‌ی (١١) قانون كار و ماده ۱۵ مکرر'), []);
assert.deepEqual(check('مادهٔ شماره 10 قانون مدني و ماده ۲ آیین دادرسی مدنی'), []);
assert.match(check('ماده ۱۰ قانون کار [۱]')[0], /۱۰ قانون کار/);
assert.match(check('قانون مدنی: ماده ۱۱')[0], /۱۱ قانون مدنی/);
assert.match(check('ماده ۲ قانون مدنی')[0], /۲ قانون مدنی/);
assert.equal(check('ماده ۱ و ماده ۱۰۰، ماده ۱۲، ماده ۱۵').length, 4);
assert.equal(check('ماده ۱۲ و مادهٔ ١٢').length, 1);
const list = check('مواد (۱۰)، ١١ و ۱۲ قانون مدنی');
assert.equal(list.length, 2);
assert.match(list[0], /۱۱ قانون مدنی/);
assert.match(list[1], /۱۲ قانون مدنی/);
assert.equal(check('ماده ۱۰ و اصل ۱۰').length, 1);
assert.equal(check('ماده ۱۰\nماده ۱۲').length, 1);
assert.deepEqual(report(null, null), []);
assert.equal(report('ماده ۹', []).length, 1);
assert.equal(report('مواد ' + Array.from({length: 5000}, (_, i) => i + 1).join('،')).length, 20);

const quote = 'تسلیم مال به خریدار در این مورد الزامی است';
const decisions = [
  { title: 'آرای وحدت رویه (شمارهٔ ۸۳۲ تا ۸۶۰) — رأی وحدت رویهٔ ۸۳۵ (۱۴۰۲/۵/۳)',
    text: 'طبق رأی وحدت رویه ۸۳۶، تسلیم مال به خريدار در این\nمورد الزامی است.' },
  { title: 'نظریه‌های مشورتی — نظریهٔ ۷/۱۴۰۴/۷۴۱ (۱۴۰۴/۱۲/۰۹)',
    text: 'نظریه مشورتی ۷/۱۴۰۴/۷۴۲' }
];
const verify = answer => report(answer, decisions);
assert.equal(report('رأی وحدت رویه ۸۳۲', [{title: 'رأی وحدت رویه ۸۳۲ تا ۸۶۰'}]).length, 1);
assert.deepEqual(verify('راي وحدت رويه شمارهٔ 835 و نظریه مشورتی شماره ٧ / ١٤٠٤ / ٧٤١'), []);
assert.deepEqual(verify('رأی شماره ۸۳۵ وحدت رویه و نظر مشورتی 7/1404/741'), []);
assert.deepEqual(verify('شماره ۸۳۶، رأی وحدت رویه مورخ ۱۴۰۲/۵/۳، نظریه ۱۴۰۴/۱۲/۰۹'), []);
assert.equal(verify('رأی وحدت رویه ۸۳۲، رأی وحدت رویه ۸۳، رأی وحدت رویه ۸۳۶').length, 3);
assert.match(verify('نظریهٔ 7/1404/742 و نظریه مشورتی ۷/۱۴۰۴/۷۴۲')[0], /۷\/۱۴۰۴\/۷۴۲/);
assert.equal(verify('نظریه ۷/۱۴۰۴/۷۴ و نظریه ۷/۱۴۰۳/۷۴۱').length, 2);
assert.deepEqual(verify('«' + quote + '» [۱] و «اصطلاح کوتاه»'), []);
assert.match(verify('«' + quote + '» [۲]')[0], /نقل‌قول.*ممکن است/);
assert.equal(verify('“' + quote.replace('است', 'نیست') + '”').length, 1);
assert.equal(report('"' + quote + '"', [{ text: quote.slice(0, 12) }, { text: quote.slice(12) }]).length, 1);
assert.equal(report('«' + quote + ' ۱۲»', [{ text: quote + ' ۱۲۰' }]).length, 1);
assert.equal(report('«' + quote + '»', [{ title: quote }]).length, 1);
// Figures, dates, toman/rial and repealed articles.
const fees = [{ title: 'قانون مدنی — مادهٔ ۹۴۷', text: 'حذف شد (اصلاحی مطابق قانون ۱۳۸۷)' },
  { title: 'قانون کار — مادهٔ ۶۴', text: 'مرخصی سالانه بیست و شش روز است. هزینه ۱٬۴۴۵٬۶۰۰ ریال. مصوب 1369/08/29 و ۱۰ درصد' }];
const fig = answer => report(answer, fees);
assert.deepEqual(fig('مرخصی ۲۶ روز است و هزینه ۱۴۴۵۶۰۰ ریال و ۱۰ درصد، مصوب ۱۳۶۹/۸/۲۹ در سال ۱۴۰۳.'), []);
assert.match(fig('مهلت ۲۰ روز است.')[0], /۲۰ روز.*پیدا نشد/);
assert.match(fig('۱۴۴۵۶۰ تومان')[0], /واحد پول/);
assert.match(fig('تاریخ ۱۳۶۹/۰۹/۲۹')[0], /تاریخ/);
assert.match(fig('ماده ۹۴۷ قانون مدنی')[0], /منسوخ یا حذف/);
assert.deepEqual(fig('ماده ۶۴ قانون کار'), []);
console.log('citation-report tests passed');
