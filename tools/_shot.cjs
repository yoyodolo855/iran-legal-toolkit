// Temporary: final screenshots of the calendar (desktop and phone) for review.
const { chromium } = require('playwright-core');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN, args: ['--disable-gpu'] });
  try {
    for (const vp of [{ width: 1280, height: 900, name: 'desktop' }, { width: 390, height: 844, name: 'phone' }]) {
      const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height } });
      await page.addInitScript(() => { const m = document.createElement('meta'); m.name = 'd8a-test'; m.content = 'off'; document.head.append(m); });
      await page.route('**/*', r => (new URL(r.request().url()).hostname === '127.0.0.1' ? r.continue() : r.abort()));
      await page.goto('http://127.0.0.1:8080/?tool=calendar');
      await page.locator('#p-calendar .cal-cell:not(.empty)').first().waitFor({ timeout: 15000 });
      await page.waitForTimeout(600);
      await page.screenshot({ path: `/tmp/final-${vp.name}.png` });
      // roll one month to show the turn mid-way
      await page.click('#cal-next');
      await page.waitForTimeout(110);
      await page.screenshot({ path: `/tmp/final-${vp.name}-rolling.png` });
      await page.waitForTimeout(500);
      await page.screenshot({ path: `/tmp/final-${vp.name}-after.png` });
      await page.close();
    }
  } finally { await browser.close(); }
  console.log('shots done');
})();
