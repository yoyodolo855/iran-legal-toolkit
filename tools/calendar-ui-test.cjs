// node tools/calendar-ui-test.cjs — drive the تقویم tab in a headless Chromium (CI).
// Uses the same local server + CHROME_BIN and analytics marker as the other browser tests.
const { chromium } = require('playwright-core');
const ADD_OFF = page => page.addInitScript(() => {
  const mark = () => { const m = document.createElement('meta'); m.name = 'd8a-test'; m.content = 'off'; document.head.append(m); };
  if (document.head) mark(); else document.addEventListener('readystatechange', () => document.head && mark(), { once: true });
});

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN || '/usr/bin/chromium', args: ['--disable-gpu'] });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    // Third-party requests are blocked on purpose (fonts, analytics); only page-side errors count.
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) errors.push(m.text()); });
    await ADD_OFF(page);
    // Local files are always revalidated: a version-stamped asset must never come from a stale cache.
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.hostname !== '127.0.0.1' && url.protocol !== 'data:') return route.abort();
      return route.continue({ headers: Object.assign({}, route.request().headers(), { 'cache-control': 'no-cache', pragma: 'no-cache' }) });
    });
    await page.goto('http://127.0.0.1:8080/#calendar');
    const cells = page.locator('#p-calendar .cal-plate .cal-grid .cal-cell:not(.empty)');
    await cells.first().waitFor({ timeout: 12000 });
    const title = () => page.locator('#cal-month-title').textContent();

    // One drawn month plus the two neighbour cards; the neighbours carry no day buttons.
    const days = await cells.count();
    if (days < 28 || days > 31) throw new Error('unexpected day count ' + days);
    if (await page.locator('#p-calendar .cal-wing').count() !== 2) throw new Error('neighbour spines missing');
    if (await page.locator('#p-calendar .cal-wing .cal-cell').count() !== 0) throw new Error('neighbour spines should hold no day buttons');
    if (await page.locator('#p-calendar .cal-plate').count() !== 1) throw new Error('exactly one month plate at a time');

    // The arrows roll the wheel one month each way.
    const before = await title();
    await page.click('#cal-next');
    await page.waitForFunction(t => document.getElementById('cal-month-title').textContent !== t, before, { timeout: 5000 });
    await page.click('#cal-prev');
    await page.waitForFunction(t => document.getElementById('cal-month-title').textContent === t, before, { timeout: 5000 });

    // A typed full date jumps to its month and selects the day; the panel shows the three calendars.
    await page.fill('#cal-jump', '۱۴۰۵/۰۹/۳۰');
    await page.press('#cal-jump', 'Enter');
    await page.locator('#p-calendar .cal-cell[data-day="30"].selected').waitFor({ timeout: 8000 });
    await page.waitForFunction(() => /آذر/.test(document.getElementById('cal-month-title').textContent), null, { timeout: 8000 });
    const convert = await page.locator('#p-calendar .cal-convert').textContent();
    if (!/۱۴۰۵\/۰۹\/۳۰/.test(convert)) throw new Error('conversion missing: ' + convert);

    // A note typed into the day's field and added with the button survives a reload. The panel keeps the same
    // field across redraws, so clicking it and typing is all a reader does.
    const note = page.locator('#p-calendar input#cal-note:visible');
    await note.waitFor({ timeout: 8000 });
    await note.click();
    await page.keyboard.type('جلسهٔ دادگاه');
    await page.waitForFunction(() => (document.getElementById('cal-note') || {}).value.length > 0, null, { timeout: 5000 })
      .catch(() => { throw new Error('the note field did not take the text'); });
    const typed = await page.evaluate(() => document.getElementById('cal-note').value);
    await page.click('#p-calendar .cal-note button[type="submit"]');
    await page.waitForFunction((want) => (localStorage.getItem('ilt:cal:events') || '').includes(want),
      JSON.stringify(typed).slice(1, -1), { timeout: 8000 }).catch(() => { throw new Error('note not stored'); });
    await page.reload();
    await page.locator('#p-calendar .cal-grid .cal-cell:not(.empty)').first().waitFor({ timeout: 12000 });
    await page.fill('#cal-jump', '۱۴۰۵/۰۹/۳۰');
    await page.press('#cal-jump', 'Enter');
    await page.locator('#p-calendar .cal-cell[data-day="30"].noted').waitFor({ timeout: 8000 }).catch(() => { throw new Error('note marker lost'); });
    if (await page.locator('#p-calendar .cal-cell[data-day="29"].noted').count() !== 0) throw new Error('note marker on the wrong day');

    // Keyboard: the arrow keys move between days.
    // A tap on a day opens that day in the panel beside the month (the pointer capture used to swallow it).
    // The day panel shows the picked day, even though a date was typed in the «برو» box before
    // (leaving that box used to put the old date back over the reader's click).
    await page.locator('#p-calendar .cal-cell[data-day="12"]').click();
    await page.waitForFunction(() => {
      const big = document.querySelector('#p-calendar .cal-big');
      const conv = document.querySelector('#p-calendar .cal-convert');
      return big && big.textContent.trim() === '۱۲' && conv && conv.textContent.includes('۱۴۰۵/۰۹/۱۲');
    }, null, { timeout: 5000 }).catch(() => { throw new Error('a clicked day does not appear in the panel'); });
    // and every day of a row behaves the same
    for (const day of ['7', '19', '26']) {
      await page.locator('#p-calendar .cal-cell[data-day="' + day + '"]').click();
      // The panel writes Persian digits, so the expected day is compared in Persian.
      const faDay = String(day).replace(/[0-9]/g, (x) => '۰۱۲۳۴۵۶۷۸۹'[+x]);
      await page.waitForFunction((d) => {
        const big = document.querySelector('#p-calendar .cal-big');
        return big && big.textContent.trim() === d;
      }, faDay, { timeout: 5000 }).catch(() => { throw new Error('day ' + day + ' is not shown in the panel'); });
    }
    // a swipe rolls the month instead of opening a day
    const stageBox = await page.locator('#p-calendar .cal-stage').boundingBox();
    const monthBefore = await page.locator('#cal-month-title').textContent();
    await page.mouse.move(stageBox.x + stageBox.width * 0.4, stageBox.y + stageBox.height * 0.5);
    await page.mouse.down();
    await page.mouse.move(stageBox.x + stageBox.width * 0.1, stageBox.y + stageBox.height * 0.5, { steps: 6 });
    await page.mouse.up();
    await page.waitForFunction((t) => document.getElementById('cal-month-title').textContent !== t, monthBefore, { timeout: 5000 })
      .catch(() => { throw new Error('the swipe did not roll the month'); });

    // The day card lists the holiday's own name, never the element itself.
    await page.fill('#cal-jump', '۱۴۰۵/۰۹/۰۹');
    await page.press('#cal-jump', 'Enter');
    await page.locator('#p-calendar .cal-cell[data-day="9"].selected').waitFor({ timeout: 5000 });
    const chips = await page.locator('#p-calendar .cal-chips li').allTextContents();
    if (!chips.length) throw new Error('the holiday of the day is not listed in the card');
    if (chips.some(t => /HTMLLIElement|object |null/.test(t))) throw new Error('the card prints an element instead of the holiday name: ' + JSON.stringify(chips));
    if (!chips.some(t => t.includes('فاطمه'))) throw new Error('unexpected holiday text: ' + JSON.stringify(chips));
    // and a note added to that day shows its text, not the element
    await page.click('#cal-note');
    await page.keyboard.type('یادداشت مادر');
    await page.click('#p-calendar .cal-note button[type="submit"]');
    await page.locator('#p-calendar .cal-events li').first().waitFor({ timeout: 5000 });
    const events = await page.locator('#p-calendar .cal-events li').allTextContents();
    if (events.some(t => /HTMLLIElement|object |null/.test(t))) throw new Error('the note row prints an element: ' + JSON.stringify(events));

    // Keyboard: the calendar is one tab stop; the arrow keys walk the days of the month.
    await page.locator('#p-calendar .cal-stage').focus();
    await page.evaluate(() => {
      const c = document.querySelector('#p-calendar .cal-cell.selected');
      window.__before = c ? c.getAttribute('data-day') : null;
    });
    await page.keyboard.press('ArrowLeft');
    await page.waitForFunction(() => {
      const c = document.querySelector('#p-calendar .cal-cell.selected');
      return !!c && c.getAttribute('data-day') !== window.__before;
    }, null, { timeout: 5000 }).catch(async () => {
      const info = await page.evaluate(() => ({ before: window.__before, now: (document.querySelector('#p-calendar .cal-cell.selected') || { getAttribute: () => null }).getAttribute('data-day'), active: document.activeElement && document.activeElement.className }));
      throw new Error('the arrow key did not move the day: ' + JSON.stringify(info));
    });
    // Home and End take the first and the last day of the month on screen.
    await page.keyboard.press('Home');
    await page.waitForFunction(() => (document.querySelector('#p-calendar .cal-cell.selected') || {}).getAttribute &&
      document.querySelector('#p-calendar .cal-cell.selected').getAttribute('data-day') === '1', null, { timeout: 5000 })
      .catch(() => { throw new Error('Home did not go to the first day'); });
    await page.keyboard.press('End');
    await page.waitForFunction(() => {
      const c = document.querySelector('#p-calendar .cal-cell.selected');
      return c && +c.getAttribute('data-day') >= 29;
    }, null, { timeout: 5000 }).catch(() => { throw new Error('End did not go to the last day'); });

    // The year strip has twelve months and switches the view.
    if (await page.locator('#p-calendar .cal-months .cal-month-card').count() !== 12) throw new Error('year strip');
    await page.locator('#p-calendar .cal-month-card').nth(2).click();
    await page.waitForFunction(() => /خرداد/.test(document.getElementById('cal-month-title').textContent), null, { timeout: 5000 }).catch(() => { throw new Error('month card failed'); });

    // The converter answers in all three calendars.
    await page.fill('#cal-conv-in', '2026/3/21');
    await page.selectOption('#cal-conv-kind', 'latin');
    await page.waitForFunction(() => document.querySelector('#p-calendar .cal-conv-out').textContent.includes('۱۴۰۵/۰۱/۰۱'), null, { timeout: 5000 })
      .catch(() => { throw new Error('converter failed'); });

    // Phone layout: no horizontal overflow, a day is a comfortable target, and the stage keeps its height.
    if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 2)) throw new Error('horizontal overflow on phone');
    const box = await page.locator('#p-calendar .cal-cell[data-day="1"]').first().boundingBox();
    if (!box || box.width < 34 || box.height < 34) throw new Error('day cell too small: ' + JSON.stringify(box));
    const stage = await page.locator('#p-calendar .cal-stage').boundingBox();
    if (!stage || stage.height > 470) throw new Error('the calendar stage stretched: ' + JSON.stringify(stage));
    if (errors.length) throw new Error(errors.join('\n'));
    console.log('calendar UI test passed');
  } finally {
    await browser.close();
  }
})();
