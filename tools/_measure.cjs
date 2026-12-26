// Temporary: open the calendar page in a real Chromium, measure, and capture screenshots.
const { chromium } = require('playwright-core');
const fs = require('node:fs');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN, args: ['--disable-gpu'] });
  const shots = [];
  try {
    for (const vp of [{ width: 1280, height: 900, name: 'desktop' }, { width: 390, height: 844, name: 'phone' }]) {
      const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 1 });
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.addInitScript(() => {
        const m = document.createElement('meta'); m.name = 'd8a-test'; m.content = 'off'; document.head.append(m);
      });
      await page.route('**/*', route => {
        const u = new URL(route.request().url());
        return u.hostname === '127.0.0.1' ? route.continue() : route.abort();
      });
      await page.goto('http://127.0.0.1:8080/?tool=calendar');
      await page.locator('#p-calendar .cal-cell:not(.empty)').first().waitFor({ timeout: 15000 });
      await page.waitForTimeout(500);
      const info = await page.evaluate(() => {
        const r = el => { if (!el) return null; const b = el.getBoundingClientRect(); const cs = getComputedStyle(el); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), display: cs.display, pos: cs.position, over: cs.overflow }; };
        return {
          scrollW: document.documentElement.scrollWidth, innerW: innerWidth, scrollH: document.documentElement.scrollHeight,
          main: r(document.querySelector('main')),
          panel: r(document.querySelector('#p-calendar')).h,
          head: r(document.querySelector('.cal-head')),
          stage: r(document.querySelector('.cal-stage')),
          wheel: r(document.querySelector('.cal-wheel')),
          plate: r(document.querySelector('.cal-plate')),
          wingPrev: r(document.querySelector('.cal-wing.prev')),
          wingNext: r(document.querySelector('.cal-wing.next')),
          detail: r(document.querySelector('.cal-detail')),
          conv: r(document.querySelector('.cal-conv')),
          year: r(document.querySelector('.cal-year')),
          footer: r(document.querySelector('footer')),
          tabs: r(document.querySelector('.seg')),
          cells: document.querySelectorAll('#p-calendar .cal-cell:not(.empty)').length,
          wings: document.querySelectorAll('#p-calendar .cal-wing').length,
          plates: document.querySelectorAll('#p-calendar .cal-plate').length,
          cell0: r(document.querySelector('#p-calendar .cal-cell:not(.empty)')),
          grid: r(document.querySelector('#p-calendar .cal-grid')),
          gridStyle: (() => { const g = document.querySelector('#p-calendar .cal-grid'); if (!g) return null; const cs = getComputedStyle(g); return { rows: cs.gridTemplateRows && cs.gridTemplateRows.slice(0, 80), autoRows: cs.gridAutoRows, cols: cs.gridTemplateColumns, flow: cs.gridAutoFlow, gap: cs.gap, height: cs.height, align: cs.alignContent }; })(),
          cellsRect: [...document.querySelectorAll('#p-calendar .cal-grid .cal-cell')].slice(0, 8).map(c => { const b = c.getBoundingClientRect(); return [Math.round(b.x), Math.round(b.y), Math.round(b.width), Math.round(b.height)]; }),
          sheetRules: [...document.styleSheets].flatMap(sh => { try { return [...sh.cssRules]; } catch (e) { return []; } }).filter(r => r.selectorText && /cal-grid|cal-cell|cal-plate/.test(r.selectorText)).map(r => r.selectorText + '{' + (r.style.cssText || '').slice(0, 90) + '}').slice(0, 10),
          spines: [...document.querySelectorAll('#p-calendar .cal-wing')].map(w => { const b = w.getBoundingClientRect(); return w.className.replace('cal-wing ', '') + '|' + w.textContent + '|x=' + Math.round(b.x); }),
          plateKids: [...document.querySelectorAll('#p-calendar .cal-plate > *')].map(k => { const b = k.getBoundingClientRect(); return k.className + ':' + Math.round(b.height); }),
          errors: []
        };
      });
      info.errors = errors;
      console.log(vp.name, JSON.stringify(info, null, 0));
      const p1 = `/tmp/shot-${vp.name}.png`;
      await page.screenshot({ path: p1, fullPage: false });
      shots.push([vp.name, fs.readFileSync(p1).toString('base64')]);
      // full page shot (calendar tab only, trimmed to the panel)
      const p2 = `/tmp/shot-${vp.name}-full.png`;
      await page.locator('#p-calendar').screenshot({ path: p2 }).catch(() => {});
      if (fs.existsSync(p2)) shots.push([vp.name + '-panel', fs.readFileSync(p2).toString('base64')]);
      // every tab and the legal pages: overflow and a shot of the first screen
      for (const tab of ['chat', 'calc', 'edit', 'get']) {
        await page.goto(`http://127.0.0.1:8080/?tool=${tab}`);
        await page.waitForTimeout(900);
        const o = await page.evaluate(() => ({ w: document.documentElement.scrollWidth, i: innerWidth }));
        if (o.w > o.i + 2) console.log('OVERFLOW on', tab, JSON.stringify(o));
        const shot = `/tmp/shot-${vp.name}-${tab}.png`;
        await page.screenshot({ path: shot });
        shots.push([vp.name + '-' + tab, fs.readFileSync(shot).toString('base64')]);
      }
      if (vp.name === 'phone') {
        for (const p2 of ['articles', 'hazineh-dadrasi-1405', 'mohlat-tajdid-nazar']) {
          await page.goto(`http://127.0.0.1:8080/${p2}.html`);
          await page.waitForTimeout(500);
          const o = await page.evaluate(() => ({ w: document.documentElement.scrollWidth, i: innerWidth }));
          if (o.w > o.i + 2) console.log('OVERFLOW on page', p2, JSON.stringify(o));
          const st = await page.evaluate(() => { const p = document.querySelector('.doc-page .lead') || document.querySelector('.doc-page p'); const c = p && getComputedStyle(p); const b = p && p.getBoundingClientRect(); return { align: c && c.textAlign, dir: c && c.direction, w: b && Math.round(b.width), h1: (() => { const h = document.querySelector('.doc-page h1'); return h && getComputedStyle(h).textAlign; })() }; });
          console.log('PAGE', p2, JSON.stringify(st));
          const shot = `/tmp/shot-${vp.name}-${p2}.png`;
          await page.screenshot({ path: shot });
          shots.push([vp.name + '-' + p2, fs.readFileSync(shot).toString('base64')]);
        }
      }
      await page.close();
    }
  } finally {
    await browser.close();
  }
  fs.writeFileSync('/tmp/shots.json', JSON.stringify(shots));
  console.log('shots saved');
})();
