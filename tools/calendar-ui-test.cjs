// node tools/calendar-ui-test.cjs — drive the تقویم tab in a headless Chromium (CI).
// Uses the same local server + CHROME_BIN as the other browser tests.
const { chromium } = require('playwright-core');
// Drop the analytics marker into the head as soon as the parser has one, before any page script runs.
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
    const warns = [];
    page.on('console', m => { if (m.type() === 'warning' || m.type() === 'error') warns.push(m.text()); });
    // No third-party page loads in a test: the analytics marker is set before any page script runs.
    await ADD_OFF(page);
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      return url.hostname === '127.0.0.1' || url.protocol === 'data:' ? route.continue() : route.abort();
    });
    await page.goto('http://127.0.0.1:8080/#calendar');
    await page.locator('#calendar .cal-grid .cal-cell:not(.empty)').first().waitFor({ timeout: 12000 });

    // One grid per live month; the two ghost months are previews only.
    const cells = await page.locator('#calendar .cal-grid .cal-cell:not(.empty)').count();
    if (cells < 28 || cells > 31) throw new Error('unexpected day count ' + cells);

    // The month title follows the view and the arrows roll the wheel.
    const title = async () => page.locator('#calendar .cal-month-label').first().textContent();
    const before = await title();
    await page.click('#cal-next');
    const after = await title();
    if (before === after) throw new Error('month did not change');
    await page.click('#cal-prev');
    if (await title() !== before) throw new Error('month did not roll back');

    // Type a full date: it jumps to its month and selects the day. The check waits for the page to get
    // there instead of reading the title at once (a slow runner otherwise sees the previous month).
    await page.fill('#cal-jump', '۱۴۰۵/۰۹/۳۰');
    await page.press('#cal-jump', 'Enter');
    await page.locator('#calendar .cal-cell[data-day="30"].selected').waitFor({ timeout: 8000 });
    // Jump to a known month and pick a day; the detail pane shows the three calendars.
    await page.fill('#cal-jump', '۱۴۰۵/۰۹/۰۱');
    await page.press('#cal-jump', 'Enter');
    await page.locator('#calendar .cal-cell[data-day="1"].selected').waitFor({ timeout: 8000 });
    // The selected day is the proof; the month label is re-rendered on its own, so wait for it as well.
    await page.locator('#cal-month-title').getByText('آذر', { exact: false }).waitFor({ timeout: 8000 })
      .catch(async () => { throw new Error('jump failed: ' + await title()); });
    const convert = await page.locator('#calendar .cal-convert').textContent();
    if (!/۱۴۰۵\/۰۹\/۰۱/.test(convert)) throw new Error('conversion missing: ' + convert);

    // A note made on the selected day survives a reload. The field is unique on the page, so it is found
    // by its id and the text is typed into it; the note is added with the button a reader presses.
    // The note field is opened only inside the real panel: a hidden ancestor would refuse the typing.
    await page.locator('#calendar .cal-panel-check').count();
    console.log('DEBUG visibility', JSON.stringify(await page.evaluate(() => {
      const n = document.getElementById('cal-note');
      const chain = [];
      for (let e = n; e && chain.length < 8; e = e.parentElement) chain.push((e.tagName || '') + (e.id ? '#' + e.id : '') + (e.hidden ? '[hidden]' : '') + (e.style && e.style.display ? '[display:' + e.style.display + ']' : '') + (e.getAttribute('aria-hidden') ? '[aria-hidden]' : ''));
      return { chain, focusedBefore: document.activeElement && document.activeElement.id };
    })));
    const note = page.locator('#cal-note');
    const noteError = await page.evaluate(() => {
      const i = document.getElementById('cal-note');
      return i && typeof i.focus === 'function' ? '' : 'note field missing or unusable';
    });
    if (noteError) throw new Error(noteError);
    await note.fill('جلسهٔ دادگاه');
    const typed = await note.inputValue();
    if (!typed) {
      const dump = await page.evaluate(() => {
        const n = document.getElementById('cal-note');
        return { value: n && n.value, disabled: n && n.disabled, readOnly: n && n.readOnly, vis: n && n.offsetParent !== null, type: n && n.type, sameNode: n === document.querySelector('#cal-note') };
      });
      throw new Error('the note field did not take the text: ' + JSON.stringify(dump));
    }
    await page.click('#calendar .cal-note-form button[type="submit"]');
    await page.waitForFunction((want) => (localStorage.getItem('ilt:cal:events') || '').includes(want),
      JSON.stringify(typed).slice(1, -1), { timeout: 8000 })
      .catch(async () => {
        const dump = await page.evaluate(() => ({ note: (document.getElementById('cal-note') || {}).value, ids: [...document.querySelectorAll('#cal-note')].length, error: (document.getElementById('cal-note') || {}).outerHTML || '' }));
        throw new Error('note not stored; ' + JSON.stringify(dump));
      });
    if (await note.inputValue() !== '') throw new Error('the field was not cleared after saving');
    await page.reload();
    await page.locator('#calendar .cal-grid .cal-cell:not(.empty)').first().waitFor({ timeout: 12000 });
    await page.fill('#cal-jump', '۱۴۰۵/۰۹');
    await page.press('#cal-jump', 'Enter');
    await page.locator('#calendar .cal-cell[data-day="1"]').waitFor({ timeout: 8000 });
    if (await page.locator('#calendar .cal-cell[data-day="1"].has-events').count() !== 1) throw new Error('note marker lost');
    if (await page.locator('#calendar .cal-cell[data-day="2"].has-events').count() !== 0) throw new Error('note marker on the wrong day');

    // Keyboard: arrow keys move between days.
    await page.locator('#calendar .cal-cell[data-day="1"]').focus();
    await page.keyboard.press('ArrowLeft');
    if (await page.locator('#calendar .cal-cell[data-day="2"].selected').count() !== 1) throw new Error('keyboard move failed');

    // The year strip has twelve months and switches the view.
    if (await page.locator('#calendar .cal-month-card').count() !== 12) throw new Error('year strip');
    await page.locator('#calendar .cal-month-card').nth(2).click();
    if (!/خرداد/.test(await title())) throw new Error('month card failed');

    if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 2)) throw new Error('horizontal overflow on phone');
    if (errors.length) throw new Error(errors.join('\n'));
    console.log('calendar UI test passed');
  } finally {
    await browser.close();
  }
})();
