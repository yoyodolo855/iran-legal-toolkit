// Run against docs served locally; Playwright is a CI-only dependency.
const { chromium } = require('playwright-core');
// Drop the analytics marker into the head as soon as the parser has one, before any page script runs.
const ADD_OFF = page => page.addInitScript(() => {
  const mark = () => { const m = document.createElement('meta'); m.name = 'd8a-test'; m.content = 'off'; document.head.append(m); };
  if (document.head) mark(); else document.addEventListener('readystatechange', () => document.head && mark(), { once: true });
});
const assert = require('node:assert/strict');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN, args:['--disable-gpu'] });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const errors = [], requests = [];
    page.on('pageerror', err => { errors.push(err.message); console.error(err); });
    // No third-party page loads in a test: the analytics marker is set before any page script runs.
    await ADD_OFF(page);
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      requests.push(url.pathname);
      return url.hostname === '127.0.0.1' ? route.continue() : route.abort();
    });
    await page.goto('http://127.0.0.1:8080/#calc');
    assert(!requests.some(p => p.includes('suneditor')));
    await page.click('#t-chat');
    await page.locator('details:has(#bank-go) > summary').click();
    await page.fill('#bank-query','ابطال رأی داور');
    await page.click('#bank-go');
    await page.locator('#bank-results summary').first().waitFor({timeout:45000});
    assert.equal(await page.locator('#bank-results summary').count(),8);
    await page.goto('http://127.0.0.1:8080/#calc');
    await page.evaluate(() => localStorage.setItem('ilt:doc', JSON.stringify('<p>حقوق</p><img src="https://example.org/blocked-image">')));
    await page.reload();
    await page.click('#t-edit');
    const paper = page.locator('.legal-paper');
    await paper.waitFor({ timeout: 12000 });
    assert.equal(await paper.getAttribute('dir'), 'rtl');
    assert.match(await paper.innerText(), /حقوق/);
    assert(!requests.includes('/blocked-image'));
    await page.waitForTimeout(900);   // let the restored draft finish its own autosave before editing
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
    await paper.evaluate(node => {
      const table = document.createElement('table');
      table.insertRow().insertCell().textContent = 'ستون';
      const img = document.createElement('img');
      img.src = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';
      node.append(table,img);
    });
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('#e-docx')]);
    assert.match(download.suggestedFilename(), /sample.docx$/);
    const bytes = require('node:fs').readFileSync(await download.path());
    assert(bytes.includes('<w:tbl>') && bytes.includes('word/media/image1.gif'));
    const book = page.locator('#casebook');
    await book.getByText(/فعال‌سازی دفتر محلی/).click();
    await book.getByLabel('نام پروندهٔ جدید').fill('پرونده آزمایشی');
    await book.getByText('ایجاد پرونده').click();
    await book.locator('textarea').fill('متن آزمایش محلی');
    await book.getByText('ذخیره در پرونده').click();
    await book.locator('summary').filter({hasText:'متن آزمایش محلی'}).click({timeout:5000});
    await book.getByText('متن آزمایش محلی',{exact:true}).waitFor({timeout:5000});
    await book.getByText(/بستن و پنهان/).click();
    // Exercise the real plugin data and UI without submitting chat content to a provider.
    const calls = [];
    // The first request answers with an empty message, the way a reasoning model that spent its whole budget
    // on thinking does; the page must move to the next model instead of showing nothing.
    await page.route('**/gateway/chat/completions', route => {
      calls.push(route.request().postDataJSON());
      const content = calls.length === 1 ? '' : calls.length === 2 ? 'در داوری داخلی مادهٔ ۴۸۹ را بررسی کنید. [۲] [۹۹]'
        : calls.length === 3 ? 'پاسخ مستقل مقایسه' : 'ابطال Anfشای Askهیته در一般 1234';
      const delta = content ? { content } : { role: 'assistant', reasoning: 'طولانی' };
      const data = JSON.stringify({ choices: [{ delta, finish_reason: content ? 'stop' : 'length' }] });
      return route.fulfill({ contentType: 'text/event-stream', headers: { 'Access-Control-Allow-Origin': '*' }, body: 'data: ' + data + '\n\ndata: [DONE]\n' });
    });
    await page.click('#t-chat');
    await page.fill('#q', 'ابطال رای داوری چیست؟');
    await page.click('#send');
    await page.waitForFunction(() => document.querySelector('#log').innerText.includes('در داوری داخلی'));
    assert.equal(calls.length, 2);
    assert.notEqual(calls[1].model, calls[0].model, 'the empty answer hands over to the next model');
    assert.equal(calls[0].max_tokens, 3000);
    const trace = page.locator('#log .trace').first();
    await trace.locator('> summary').click();          // open the sources block
    assert.match(await trace.innerText(), /خارج از فهرست/);
    await trace.locator('.src summary').nth(1).click();
    assert.match(await trace.innerText(), /قابلیت اجرایی/);
    await page.getByRole('button', { name: /مقایسه بدون/ }).click();
    await page.getByText('پاسخ مستقل مقایسه', { exact: true }).waitFor();
    assert.deepEqual(calls[2].messages, [{ role: 'user', content: 'ابطال رای داوری چیست؟' }]);
    for (const n of ['۴۸۹', '۴۹۰', '۴۹۲']) assert(calls[0].messages[0].content.includes('مادهٔ ' + n));
    await page.fill('#q', 'مهلت ابطال رأی داوری چیست؟');
    await page.click('#send');
    await page.waitForFunction(() => document.querySelector('#log').innerText.includes('متن زیر از منابع'));
    // Every model of the chain was tried (three), then the retrieved texts are shown instead.
    assert.equal(calls.length, 6);
    assert.equal(new Set([calls[3].model, calls[4].model, calls[5].model]).size, 3, 'three different models tried');
    assert(!JSON.stringify(calls).includes('پاسخ مستقل مقایسه'));
    await page.selectOption('#chat-mode', 'law');
    await page.fill('#q', 'ماده ۱۰ قانون مدنی');
    await page.click('#send');
    await page.waitForFunction(() => document.querySelector('#log').innerText.includes('قراردادهای خصوصی'));
    assert.equal(calls.length, 6);   // the direct lookup answers locally: no model call
    await page.getByRole('button', { name: 'انتقال به ویرایشگر' }).last().click();
    await paper.waitFor();
    assert.match(await paper.innerText(), /قراردادهای خصوصی/);
    assert(!(await page.innerText('#log')).includes('Anf'));
    assert(!JSON.stringify(calls).includes('Anf'));
    await page.click('#t-chat');
    const lab = [];
    // The optional Worker is configured per reader (ilt:worker); point it at a stand-in address first.
    await page.evaluate(() => localStorage.setItem('ilt:worker', JSON.stringify('https://lab-test.workers.dev')));
    await page.route('https://lab-test.workers.dev/**', route => {
      const path = new URL(route.request().url()).pathname;
      lab.push(path);
      const json = path === '/health' ? {version:1, cf:true, gemini:true} : path === '/rank' ? {scores:JSON.parse(route.request().postData()).text.slice(1).map((_,i)=>i%2)} : {text:'در این مورد مادهٔ ۹۹۹۹ را ببینید.',model:'آزمایش'};
      return route.fulfill({ json, headers:{'Access-Control-Allow-Origin':'*'} });
    });
    await page.reload();
    await page.locator('details:has(#lab-check) > summary').click();   // the model lab panel of the chat tab
    await page.click('#lab-check');
    await page.selectOption('#model','worker:cf');
    // Back to the plugin mode after the direct-lookup check, or the page will not call the model at all.
    await page.selectOption('#chat-mode','general');
    await page.check('#semantic');
    await page.fill('#q','ماده ۱۰ قانون مدنی');
    await page.click('#send');
    // The reply is checked for readable Persian before display, so wait for the answer itself and not just
    // for the send button (which also frees while the first reply is still being validated). If that check
    // rejects the stand-in answer, the page retries once: that retry is a second chat call before this point.
    await page.locator('#log').getByText('۹۹۹۹').first().waitFor({ timeout: 15000 });
    assert.equal(lab[0], '/health', 'health check first');
    assert.ok(!lab.includes('/rank') || lab.indexOf('/rank') < lab.indexOf('/chat'), 'ranking before chat');
    assert.ok(lab.filter(p => p === '/chat').length <= 2, 'one chat plus at most one retry');
    await page.fill('#q','ابطال رای داوری چیست؟');
    await page.click('#send');
    // The stand-in answer already shows once; the second reply is the one next to the new question.
    await page.locator('#log .msg.bot').last().getByText('در این مورد مادهٔ ۹۹۹۹ را ببینید').waitFor({ timeout: 15000 });
    // The Worker route: the health probe, the chat call, and — only when the answer passes the readable
    // check — the semantic ranking before the chat. A retry after a rejected reply adds one more /chat.
    assert.equal(lab[0], '/health');
    assert.ok(lab.includes('/chat'), 'the model is called');
    assert.ok(lab.filter(p => p === '/chat').length <= 2, 'one chat plus at most one retry');
    assert.equal(lab[lab.length - 1], '/chat');
    assert.equal(calls.length,5);
    if (lab.includes('/rank')) assert.match(await page.locator('#log .trace').last().innerText(),/بازچینی معنایی/);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
