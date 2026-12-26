// Browser smoke: DOCX import keeps tables and images. Needs server on 127.0.0.1:8080.
// The package is built by DOCX.build, then re-zipped with deflate (as Word does) before opening.
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), zlib = require('node:zlib');
const { chromium } = require('playwright-core');
// No third-party page loads in a test: the analytics marker is set before any page script runs.
const ADD_OFF = page => page.addInitScript(() => {
  const mark = () => { const m = document.createElement('meta'); m.name = 'd8a-test'; m.content = 'off'; document.head.append(m); };
  if (document.head) mark(); else document.addEventListener('readystatechange', () => document.head && mark(), { once: true });
});

function crc32(b) { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; } return ~c >>> 0; }
function deflateZip(files) {
  const local = [], central = []; let offset = 0;
  for (const [name, data] of files) {
    const n = Buffer.from(name), z = zlib.deflateRawSync(data), crc = crc32(data);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(8, 8);
    h.writeUInt32LE(crc, 14); h.writeUInt32LE(z.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(8, 10);
    c.writeUInt32LE(crc, 16); c.writeUInt32LE(z.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(offset, 42);
    local.push(h, n, z); central.push(c, n); offset += 30 + n.length + z.length;
  }
  const cd = Buffer.concat(central), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10);
  e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, cd, e]);
}
function storedFiles(zip) {
  const end = zip.length - 22, out = []; let p = zip.readUInt32LE(end + 16);
  while (p < end) {
    const off = zip.readUInt32LE(p + 42), len = zip.readUInt16LE(p + 28), name = zip.toString('utf8', p + 46, p + 46 + len);
    const start = off + 30 + len; out.push([name, zip.subarray(start, start + zip.readUInt32LE(p + 24))]); p += 46 + len;
  }
  return out;
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN || '/usr/bin/chromium', args: ['--disable-gpu'] });
  try {
    const page = await browser.newPage(), errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('dialog', d => d.accept());
    await page.route('**/*', r => new URL(r.request().url()).hostname === '127.0.0.1' ? r.continue() : r.abort());
    await ADD_OFF(page);
    await page.goto('http://127.0.0.1:8080/'); await page.click('#t-edit');
    await page.locator('.legal-paper').waitFor({ timeout: 12000 });
    const gif = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';
    const stored = Buffer.from(await page.evaluate(async src => {
      const blob = DOCX.build([
        { type: 'h2', runs: [{ text: 'دادخواست' }] },
        { type: 'table', rows: [[{ header: true, runs: [{ text: 'خواهان' }] }, { header: true, runs: [{ text: 'خوانده', b: true }] }],
          [{ runs: [{ text: 'الف' }, { text: '\n' }, { text: 'سطر دوم' }] }, { runs: [{ type: 'image', src, alt: 'مهر' }] }]] },
        { type: 'p', runs: [{ text: 'پیش از تصویر ' }, { type: 'image', src, alt: 'امضا' }] }
      ], 'آزمون');
      return Array.from(new Uint8Array(await blob.arrayBuffer()));
    }, gif));
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'docx-')), 'sample.docx');
    fs.writeFileSync(file, deflateZip(storedFiles(stored)));
    await page.setInputFiles('#e-open', file);
    await page.waitForFunction(() => document.querySelector('.legal-paper table'));
    const got = await page.$eval('.legal-paper', d => ({
      h: d.querySelector('h2') && d.querySelector('h2').innerText,
      cells: Array.from(d.querySelectorAll('table tr'), tr => Array.from(tr.cells, c => c.tagName + ':' + c.innerText.trim())),
      imgs: Array.from(d.querySelectorAll('img'), i => [i.alt, i.getAttribute('src')]),
      bold: !!d.querySelector('th b, th strong')
    }));
    if (process.env.DUMP) console.log(await page.$eval('.legal-paper', d => d.innerHTML.replace(/base64,[^"]+/g,'b64')));
    assert.equal(got.h, 'دادخواست');
    assert.deepEqual(got.cells, [['TH:خواهان', 'TH:خوانده'], ['TD:الف\nسطر دوم', 'TD:']]);
    // SunEditor lifts images out of table cells into their own block; content is kept, placement is not.
    assert.deepEqual(got.imgs, [['مهر', gif], ['امضا', gif]]);
    assert(got.bold);
    assert.deepEqual(errors, []);
    console.log('docx import smoke passed');
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
