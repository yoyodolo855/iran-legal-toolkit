// Run against docs served locally; Playwright is a CI-only dependency.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const errors = [], requests = [];
    page.on('pageerror', err => { errors.push(err.message); console.error(err); });
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      requests.push(url.pathname);
      return url.hostname === '127.0.0.1' ? route.continue() : route.abort();
    });
    await page.goto('http://127.0.0.1:8080/#calc');
    assert(!requests.some(p => p.includes('suneditor')));
    await page.evaluate(() => localStorage.setItem('ilt:doc', JSON.stringify('<p>حقوق</p><img src="https://example.org/blocked-image">')));
    await page.reload();
    await page.click('#t-edit');
    const paper = page.locator('.legal-paper');
    await paper.waitFor({ timeout: 12000 });
    assert.equal(await paper.getAttribute('dir'), 'rtl');
    assert.match(await paper.innerText(), /حقوق/);
    assert(!requests.includes('/blocked-image'));
    await paper.click();
    await page.keyboard.press('End');
    await page.keyboard.insertText(' دادگاه');
    await page.click('#e-fix');
    await page.waitForFunction(() => localStorage.getItem('ilt:doc').includes('دادگاه'), null, {timeout: 5000});
    await page.reload();
    await paper.waitFor();
    assert.match(await paper.innerText(), /دادگاه/);
    await page.click('#t-get');
    await page.click('#t-edit');
    assert.equal(await paper.count(), 1);
    page.on('dialog', dialog => dialog.accept());
    await page.setInputFiles('#e-open', { name: 'sample.txt', mimeType: 'text/plain', buffer: Buffer.from('قرارداد') });
    await page.waitForFunction(() => document.querySelector('.legal-paper').innerText.includes('قرارداد'));
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('#e-docx')]);
    assert.match(download.suggestedFilename(), /sample.docx$/);
    // Exercise the real plugin data and UI without submitting chat content to a provider.
    const calls = [];
    await page.route('**/gateway/chat/completions', route => {
      calls.push(route.request().postDataJSON());
      const content = calls.length === 2 ? 'در داوری داخلی مادهٔ ۴۸۹ را بررسی کنید. [۲] [۹۹]' : calls.length === 3 ? 'پاسخ مستقل مقایسه' : 'ابطال Anfشای Askهیته در一般 1234';
      const data = JSON.stringify({ choices: [{ delta: { content }, finish_reason: 'stop' }] });
      return route.fulfill({ contentType: 'text/event-stream', headers: { 'Access-Control-Allow-Origin': '*' }, body: 'data: ' + data + '\n\ndata: [DONE]\n' });
    });
    await page.click('#t-chat');
    await page.fill('#q', 'ابطال رای داوری چیست؟');
    await page.click('#send');
    await page.waitForFunction(() => document.querySelector('#log').innerText.includes('در داوری داخلی'));
    assert.equal(calls.length, 2);
    const trace = page.locator('#log .trace').first();
    assert.match(await trace.innerText(), /خارج از فهرست/);
    await trace.locator('summary').nth(1).click();
    assert.match(await trace.innerText(), /قابلیت اجرایی/);
    await page.getByRole('button', { name: /مقایسه بدون/ }).click();
    await page.getByText('پاسخ مستقل مقایسه', { exact: true }).waitFor();
    assert.deepEqual(calls[2].messages, [{ role: 'user', content: 'ابطال رای داوری چیست؟' }]);
    for (const n of ['۴۸۹', '۴۹۰', '۴۹۲']) assert(calls[0].messages[0].content.includes('مادهٔ ' + n));
    await page.fill('#q', 'مهلت ابطال رأی داوری چیست؟');
    await page.click('#send');
    await page.waitForFunction(() => document.querySelector('#log').innerText.includes('متن زیر از منابع'));
    assert.equal(calls.length, 5);
    assert(!JSON.stringify(calls).includes('پاسخ مستقل مقایسه'));
    await page.selectOption('#chat-mode', 'law');
    await page.fill('#q', 'ماده ۱۰ قانون مدنی');
    await page.click('#send');
    await page.waitForFunction(() => document.querySelector('#log').innerText.includes('قراردادهای خصوصی'));
    assert.equal(calls.length, 5);
    await page.getByRole('button', { name: 'انتقال به ویرایشگر' }).last().click();
    await paper.waitFor();
    assert.match(await paper.innerText(), /قراردادهای خصوصی/);
    assert(!(await page.innerText('#log')).includes('Anf'));
    assert(!JSON.stringify(calls).includes('Anf'));
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
