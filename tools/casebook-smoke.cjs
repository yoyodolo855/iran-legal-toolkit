// Browser smoke for casebook: create, redact, deadline, cross-case search. Needs server on 127.0.0.1:8080.
const { chromium } = require('playwright-core');
// No third-party page loads in a test: the analytics marker is set before any page script runs.
const ADD_OFF = page => page.addInitScript(() => {
  const mark = () => { const m = document.createElement('meta'); m.name = 'd8a-test'; m.content = 'off'; document.head.append(m); };
  if (document.head) mark(); else document.addEventListener('readystatechange', () => document.head && mark(), { once: true });
});
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME_BIN || '/usr/bin/chromium', args: ['--disable-gpu'] });
  const p = await b.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  p.on('dialog', d => d.accept());
  await p.route('**/*', r => new URL(r.request().url()).hostname === '127.0.0.1' ? r.continue() : r.abort());
    await ADD_OFF(p);
  await p.goto('http://127.0.0.1:8080/'); await p.click('#t-edit');
  const cb = p.locator('#casebook');
  await cb.getByRole('button', { name: 'فعال‌سازی' }).click();
  await cb.locator('input').first().fill('پروندهٔ آزمون');
  await cb.getByRole('button', { name: 'ایجاد پرونده' }).click();
  await cb.locator('textarea').waitFor();
  await cb.locator('textarea').fill('خواهان علی رضایی همراه ' + '0912' + '123' + '4567' + ' مطالبه چک');
  await cb.getByLabel('نام‌هایی که').fill('علی رضایی');
  await cb.getByRole('button', { name: 'پوشاندن' }).click();
  const red = await cb.locator('textarea').inputValue();
  if (red !== 'خواهان [نام] همراه [تلفن همراه] مطالبه چک') throw new Error('redact: ' + red);
  await cb.getByRole('button', { name: 'ذخیره در پرونده' }).click();
  await cb.locator('details').first().waitFor();
  const jp = Object.fromEntries(new Intl.DateTimeFormat('en-u-ca-persian-nu-latn', { timeZone: 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()).map(x => [x.type, x.value]));
  await cb.getByLabel('یا: تاریخ ابلاغ').fill(jp.year + '/' + jp.month + '/' + jp.day);
  await cb.getByLabel('+ تعداد روز').fill('10');
  await cb.getByRole('button', { name: 'محاسبهٔ تاریخ' }).click();
  await cb.getByLabel('شرح مهلت').fill('مهلت تجدیدنظر');
  await cb.getByRole('button', { name: 'ذخیرهٔ مهلت' }).click();
  await cb.getByText('مهلت‌های ۳۰ روز آینده').waitFor();
  await cb.getByLabel('جست‌وجو در همهٔ پرونده‌ها').fill('چك');
  await cb.getByRole('button', { name: 'جست‌وجو', exact: true }).click();
  await cb.getByText('۱ نتیجه').waitFor();
  // Download the backup, then restore it: the case is added beside the original, not overwritten.
  const [dl] = await Promise.all([p.waitForEvent('download'), cb.getByRole('button', { name: 'دریافت پشتیبان JSON' }).click()]);
  await cb.getByLabel('بازیابی از پشتیبان JSON').setInputFiles(await dl.path());
  await cb.getByText('۱ پرونده بازیابی شد.').waitFor();
  const names = await cb.getByLabel('پروندهٔ فعال').locator('option').allTextContents();
  if (names.join('|') !== 'پروندهٔ آزمون|پروندهٔ آزمون (بازیابی 1)') throw new Error('restore: ' + names);
  if (errs.length) throw new Error(errs.join('\n'));
  console.log('casebook smoke passed'); await b.close();
})().catch(e => { console.error(e); process.exit(1); });
