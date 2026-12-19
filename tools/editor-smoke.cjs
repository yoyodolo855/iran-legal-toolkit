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
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
