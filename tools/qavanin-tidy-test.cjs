// node tools/qavanin-tidy-test.cjs — the Persian tidy-up applied to texts from qavanin.ir.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');

function tidy(text) {
  return execFileSync('python3', ['-c', 'import sys; sys.path.insert(0, "tools"); from qavanin_tidy import tidy; sys.stdout.write(tidy(sys.stdin.read()))'],
    { input: text, encoding: 'utf8' });
}

// The site writes a space before its ZWNJ and splits words this way.
assert.equal(tidy('شورای حل ‌اختلاف'), 'شورای حل‌اختلاف');
assert.equal(tidy('قوه ‌قضاییه مجاز'), 'قوه‌قضاییه مجاز');
assert.equal(tidy('آیین ‌نامه ‌ای که'), 'آیین‌نامه‌ای که');
assert.equal(tidy('می ‌تواند'), 'می‌تواند');
assert.equal(tidy('می باشد'), 'می‌باشد');
assert.equal(tidy('اولویت‌ های استخدام'), 'اولویت‌های استخدام');
// The scanned text repeats a garbled word and the right one in brackets.
assert.equal(tidy('و حچسن [حسن] رفتار'), 'و حچسن حسن رفتار');
assert.equal(tidy('و حچسن حسن رفتار'), 'و حچسن حسن رفتار');  // the scanner artefact needs the bracket
// Spacing and punctuation; digits and words stay untouched.
assert.equal(tidy('شرط  ۲- تابعیت ، ایران'), 'شرط ۲- تابعیت، ایران');
assert.equal(tidy('کتاب ها'), 'کتاب‌ها');
assert.equal(tidy('لازم‌الاجرا شدن این قانون'), 'لازم‌الاجرا شدن این قانون');
assert.equal(tidy('مبلغ ۱۴۰۱ ریال'), 'مبلغ ۱۴۰۱ ریال');
console.log('qavanin tidy tests passed');
