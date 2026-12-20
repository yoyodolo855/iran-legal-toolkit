'use strict';
const assert = require('node:assert/strict');
const manifest = require('../docs/data/manifest.json');
global.window = {};
require('../docs/assets/legal-search.js');
const { lookup, rank } = window.LegalSearch;
const load = async path => require('../docs/data/' + path);
let checks = 0;

async function exact(key, query, rows) {
  const law = manifest.laws.find(l => l.key === key);
  const path = 'laws/' + key + '.json';
  const actual = await lookup(query, manifest, async requested => {
    assert.equal(requested, path, query);
    return load(requested);
  });
  assert.deepEqual(actual, rows.map(([label, text]) => ({
    title: law.title + ' — ' + label, text, url: 'data/' + path
  })), query);
  checks++;
}

async function main() {
  for (const key of ['civil', 'civil-procedure', 'cpc', 'ipc', 'labor', 'constitution']) {
    const law = manifest.laws.find(l => l.key === key);
    const { articles } = await load('laws/' + key + '.json');
    const plain = articles.filter(([label]) => /^(مادهٔ|اصل) [۰-۹]+$/.test(label));
    for (let i = 0; i < 25; i++) {
      const row = plain[Math.floor(i * (plain.length - 1) / 24)];
      const label = row[0].replace('ٔ', '').replace(/[۰-۹]/g, d =>
        '۰۱۲۳۴۵۶۷۸۹0123456789٠١٢٣٤٥٦٧٨٩'[10 * (i % 3) + d.charCodeAt(0) - 1776]);
      const title = law.title.split(' (')[0];
      await exact(key, i % 2 ? title + ' ' + label : label + ' ' + title, [row]);
    }
    if (key === 'labor') {
      const long = plain.find(row => row[1].length > 3500);
      await exact(key, long[0] + ' قانون کار', [long]);
    }
  }
  const civil = (await load('laws/civil.json')).articles;
  const procedure = (await load('laws/civil-procedure.json')).articles;
  await exact('civil', 'ماده ۱۰ قانون مدنی', [civil[9]]);
  await exact('civil', 'مواد ١٠، ۱ و ۲ قانون مدني', [civil[9], civil[0], civil[1]]);
  await exact('civil', 'ماده ۲۱۸ مکرر قانون مدنی', [civil.find(a => a[0] === 'مادهٔ ۲۱۸ مکرر')]);
  await exact('civil-procedure', 'متن ماده ۴۸۹ قانون آیین دادرسی مدنی چیست؟', [procedure[488]]);
  await exact('civil-procedure', 'ماده ۱۰ آيين دادرسي مدني', [procedure[9]]);
  for (const q of ['ماده ۱۰', '۱۰ قانون مدنی', 'ماده ۱۰ مدنی', 'ماده ۱۰ قانون ناشناس',
    'ماده 10 قانون مدنی و قانون کار', 'ماده ۱۰ قانون روابط موجر و مستأجر',
    'ماده ۱۰ قانون آیین دادرسی', 'ماده 10 تا 12 قانون مدنی', 'ماده ۱۲/۳ قانون مدنی',
    'ماده 99999 قانون مدنی', 'مواد ۱ و 99999 قانون مدنی', 'تبصره ۱ قانون کار',
    'ماده ۱۰ مکرر قانون مدنی', 'ماده ۱۰ قانون اساسی']) {
    assert.deepEqual(await lookup(q, manifest, load), [], q);
  }
  const docs = [['A', 'صداق زوجه'], ['B', 'مزد کارگر'], ['C', 'اجاره‌بها مستأجر'],
    ['D', 'مدیون و داین'], ['E', 'ضرر و زیان'], ['F', 'فروشنده و خریدار']];
  for (const [q, expected] of [['مَهريه', 'A'], ['دستمزد كارگر', 'B'], ['مستاجر', 'C'],
    ['طلبکار بدهکار', 'D'], ['خسارت', 'E'], ['بایع مشتری', 'F']]) {
    assert.deepEqual(rank(docs, q.split(' ')).map(a => a[0]), [expected], q);
  }
  assert.deepEqual(rank(docs, ['کار']), []);
  assert.deepEqual(rank(docs, []), []);
  const samples = [['A', 'شرط ضمن عقد'], ['B', 'سندهای رسمی'], ['C', 'امضای شاهد']];
  for (const q of ['شروط', 'شرط‌ها', 'شرطهایی', 'توافق', 'عقود']) {
    assert.deepEqual(rank(samples, q), [samples[0]], q);
  }
  assert.deepEqual(rank(samples, ['اسناد', 'رسمی']), [samples[1]]);
  assert.deepEqual(rank(samples, 'سند'), [samples[1]]);
  const forms = [['A', 'استرداد سند'], ['B', 'مخارج ضروری'], ['C', 'نرخ ۱۲٪'],
    ['D', 'استراق سمع'], ['E', 'انقضاء'], ['F', 'شکایت']];
  for (const [q, index] of [['سندشان', 0], ['پس‌گرفتیم', 0], ['پس بگیرید', 0],
    ['هزینه لازم', 1], ['درصد', 2], ['شنود', 3], ['پایان', 4], ['شکایتم', 5]]) {
    assert.deepEqual(rank(forms, q), [forms[index]], q);
  }
  assert.deepEqual(rank(forms, 'سندیت'), []);
  assert.deepEqual(rank(forms, 'پس نگرفتیم'), []);
  assert.deepEqual(rank(forms, 'غیرضروری'), []);
  assert.deepEqual(rank(samples, 'آیا چگونه می‌شود؟'), []);
  assert.deepEqual(rank([['A', 'مجاز'], ['B', 'غیرمجاز']], 'غیرمجاز'), [['B', 'غیرمجاز']]);
  const corpus = ['سند '.repeat(1) + 'متن '.repeat(80), 'سند', 'سند سند', 'سند', 'رهن سند'].map((t,i) => [i,t]);
  assert.deepEqual(rank(corpus, ['سند','رهن']).map(a => a[0]), [4,2,1]);
  assert.ok(rank(civil, ['قراردادهای', 'خصوصی']).includes(civil[9]));
  const { tokens } = window.LegalSearch;
  // New term groups: whole-word synonyms and two fixed phrases.
  assert.deepEqual(tokens('اشتباهی'), tokens('اشتباه'));
  assert.deepEqual(tokens('استخدام'), tokens('گماردن'));
  assert.deepEqual(tokens('تمام شدن مدت'), tokens('انقضا مدت'));
  assert.deepEqual(tokens('در نظر بگیرد'), tokens('مراعات'));
  assert.notDeepEqual(tokens('کار'), tokens('کارگر'));
  assert.ok(checks >= 100);
  console.log(checks + ' exact checks, ambiguity and ranking tests passed');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
