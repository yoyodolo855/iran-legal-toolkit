// Temporary: screenshots of the chat panel (desktop + phone) with a mocked gateway.
const { chromium } = require('playwright-core');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN, args: ['--disable-gpu'] });
  try {
    for (const vp of [{ width: 1280, height: 900, name: 'desktop' }, { width: 390, height: 844, name: 'phone' }]) {
      const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height } });
      await page.addInitScript(() => { const m = document.createElement('meta'); m.name = 'd8a-test'; m.content = 'off'; document.head.append(m); });
      await page.route('**/*', r => (new URL(r.request().url()).hostname === '127.0.0.1' ? r.continue() : r.abort()));
      await page.route('**/gateway/models', r => r.fulfill({ json: { data: [
        { id: 'kilo-auto/free', name: 'Auto Free', isFree: true, architecture: { output_modalities: ['text'] } },
        { id: 'nvidia/nemotron-3.5-super-vl:free', name: 'Nemotron 3.5 Super (free)', isFree: true, architecture: { output_modalities: ['text'] } }
      ] }, headers: { 'Access-Control-Allow-Origin': '*' } }));
      await page.route('**/gateway/chat/completions', r => {
        const answer = 'مهلت درخواست تجدیدنظر برای احکام قابل تجدیدنظر، بیست روز از تاریخ ابلاغ حکم است [1].\n\n' +
          'مرجع: دادگاه تجدیدنظر استان. قدم بعدی: لایحهٔ تجدیدنظرخواهی را ظرف همین مهلت ثبت کنید.\n\n' +
          'اگر حکم غیابی باشد، اول واخواهی مطرح می‌شود.';
        const data = JSON.stringify({ choices: [{ delta: { content: answer }, finish_reason: 'stop' }] });
        return r.fulfill({ contentType: 'text/event-stream', headers: { 'Access-Control-Allow-Origin': '*' }, body: 'data: ' + data + '\n\ndata: [DONE]\n' });
      });
      await page.goto('http://127.0.0.1:8080/?tool=chat');
      await page.waitForTimeout(900);
      await page.fill('#q', 'مهلت تجدیدنظر در حکم دادگاه حقوقی چند روز است؟');
      await page.click('#send');
      await page.waitForFunction(() => document.querySelector('#log').innerText.includes('بیست روز'), null, { timeout: 20000 }).catch(() => {});
      await page.waitForTimeout(600);
      await page.screenshot({ path: `/tmp/chat-${vp.name}.png` });
      // with the sources panel open
      await page.locator('#log .trace summary').first().click();
      await page.waitForTimeout(300);
      await page.screenshot({ path: `/tmp/chat-${vp.name}-trace.png` });
      await page.close();
    }
  } finally { await browser.close(); }
  console.log('shots done');
})();
