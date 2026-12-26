// node tools/fa-test.cjs — the editor's Persian clean-up (docs/assets/fa.js).
const assert = require('node:assert/strict');
global.window = {};
require('../docs/assets/fa.js');
const F = window.FA;

// نیم‌فاصله of the prefix, plural and comparative suffixes.
assert.equal(F.cleanup('می روم', {}), 'می\u200cروم');
assert.equal(F.cleanup('نمی خواهم', {}), 'نمی\u200cخواهم');
assert.equal(F.cleanup('کتاب ها', {}), 'کتاب\u200cها');
// Closed words that modern Persian writes with نیم‌فاصله.
assert.equal(F.cleanup('آنها آمدند', {}), 'آن\u200cها آمدند');
assert.equal(F.cleanup('اینطور نوشت', {}), 'این\u200cطور نوشت');
// Arabic letters, digits and punctuation.
assert.equal(F.cleanup('كتاب يك', {}), 'کتاب یک');
assert.equal(F.cleanup('قرارداد 12/5/1400', {}), 'قرارداد ۱۲/۵/۱۴۰۰');
assert.equal(F.cleanup('مبلغ 1,000,000 ریال', {}), 'مبلغ ۱٬۰۰۰٬۰۰۰ ریال');
// Latin runs are left alone.
assert.equal(F.cleanup('https://qavanin.ir test', {}), 'https://qavanin.ir test');
assert.equal(F.cleanup('client101@', {}), 'client101@');
// Writing-style rule only when asked.
assert.equal(F.cleanup('سند می باشد', {}), 'سند می\u200cباشد');
assert.equal(F.cleanup('سند می باشد', { hashv: true }), 'سند است');
console.log('fa clean-up tests passed');
