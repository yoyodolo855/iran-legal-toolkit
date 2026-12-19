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
console.log('citation-report tests passed');
