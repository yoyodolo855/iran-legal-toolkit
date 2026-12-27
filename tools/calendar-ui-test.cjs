// node tools/calendar-ui-test.cjs — drive the تقویم tab in a headless Chromium (CI).
// Uses the same local server + CHROME_BIN and analytics marker as the other browser tests.
const { chromium } = require('playwright-core');
const ADD_OFF = page => page.addInitScript(() => {
  const mark = () => { window.__traceFill = true; const m = document.createElement('meta'); m.name = 'd8a-test'; m.content = 'off'; document.head.append(m); };
  if (document.head) mark(); else document.addEventListener('readystatechange', () => document.head && mark(), { once: true });
});

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN || '/usr/bin/chromium', args: ['--disable-gpu'] });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.text().startsWith('FILL')) console.log(m.text().slice(0, 400)); });
    await ADD_OFF(page);
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      return url.hostname === '127.0.0.1' || url.protocol === 'data:' ? route.continue() : route.abort();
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

    // A note typed into the day's field and added with the button survives a reload. The panel is drawn
    // again after the jump, so the field is located and typed into in one go on the visible element.
    const note = page.locator('#p-calendar input#cal-note:visible');
    await note.waitFor({ timeout: 8000 });
    await page.evaluate(() => {
      window.__noteNode = document.getElementById('cal-note');
      window.__formNode = document.querySelector('.cal-note');
      window.__asideNode = document.querySelector('.cal-detail');
      window.__marker = Math.random();
    });
    await note.click();
    console.log('DEBUG focus', JSON.stringify(await page.evaluate(() => {
      const a = document.activeElement, n = document.getElementById('cal-note');
      const b = n.getBoundingClientRect();
      const top = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
      return { active: a && (a.id || a.tagName), isNote: a === n, count: document.querySelectorAll('#cal-note').length,
        top: top && (top.id || top.className || top.tagName), rect: [Math.round(b.x), Math.round(b.y), Math.round(b.width), Math.round(b.height)],
        hasFocus: document.hasFocus(), tabIndex: n.tabIndex, disabled: n.disabled,
        inStage: document.querySelector('.cal-stage').contains(n), sameNode: window.__noteNode === n, hadMarker: !!window.__noteNode, url: location.href, ready: document.readyState, mounts: window.__mounts, fills: window.__fills,
        asideSame: window.__asideNode === document.querySelector('.cal-detail'), formSame: window.__formNode === document.querySelector('.cal-note'),
        oldConnected: window.__noteNode && window.__noteNode.isConnected, marker: window.__marker, path: (() => { const out = []; let e = n; while (e && out.length < 6) { out.push(e.tagName + '.' + (e.className || '').toString().split(' ')[0]); e = e.parentElement; } return out.join(' < '); })() };
    })));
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
    await page.locator('#p-calendar .cal-cell[data-day="30"]').focus();
    await page.keyboard.press('ArrowLeft');
    await page.locator('#p-calendar .cal-cell[data-day="1"].selected').waitFor({ timeout: 8000 }).catch(() => { throw new Error('keyboard move failed'); });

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
