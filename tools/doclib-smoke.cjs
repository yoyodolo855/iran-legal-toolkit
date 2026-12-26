const { chromium } = require('playwright-core');
// No third-party page loads in a test: the analytics marker is set before any page script runs.
const ADD_OFF = page => page.addInitScript(() => {
  const mark = () => { const m = document.createElement('meta'); m.name = 'd8a-test'; m.content = 'off'; document.head.append(m); };
  if (document.head) mark(); else document.addEventListener('readystatechange', () => document.head && mark(), { once: true });
});
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME_BIN || '/usr/bin/chromium', args:['--disable-gpu'] });
  const p = await b.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
  p.on('dialog', d => d.type()==='prompt' ? d.accept('قرارداد الف') : d.accept());
  await p.route('**/*', r => new URL(r.request().url()).hostname==='127.0.0.1' ? r.continue() : r.abort());
    await ADD_OFF(p);
  await p.goto('http://127.0.0.1:8080/'); await p.click('#t-edit'); await p.waitForTimeout(1500);
  await p.evaluate(()=>{document.querySelector('#e-libbox').open=true});
  await p.locator('.legal-paper').waitFor({timeout:12000}); await p.click('.legal-paper'); await p.keyboard.insertText('متن نخست'); await p.waitForTimeout(900);
  await p.fill('#e-header','دفتر وکالت'); await p.check('#e-pagenum');
  await p.click('#e-save'); await p.waitForTimeout(800);
  console.log('opts', await p.$$eval('#e-lib option', o=>o.map(x=>x.textContent)));
  await p.click('#e-new'); await p.click('.legal-paper'); await p.keyboard.insertText('دوم'); await p.waitForTimeout(300);
  const id = await p.$eval('#e-lib option:nth-child(2)', o=>o.value);
  await p.selectOption('#e-lib', id); await p.waitForTimeout(800);
  console.log('doc', await p.$eval('.legal-paper', d=>d.innerText), 'hdr', await p.inputValue('#e-header'), await p.isChecked('#e-pagenum'));
  const n0 = await p.$$eval('#e-lib option', o=>o.length);
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#e-libexport')]);
  await p.setInputFiles('#e-libimport', await dl.path()); await p.waitForTimeout(1200);
  const n1 = await p.$$eval('#e-lib option', o=>o.length);
  if (n1 !== 2 * n0 - 1) throw new Error('restore count ' + n0 + ' -> ' + n1); console.log('restore', n0, n1);
  if (errs.length) throw new Error(errs.join('\n')); console.log('doclib smoke passed'); await b.close();
})();
