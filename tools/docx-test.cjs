// node tools/docx-test.cjs — exercise the actual store-only DOCX package.
const assert = require('node:assert/strict');
require('../docs/assets/docx.js');

async function unpack(blocks, opts) {
  const blob = DOCX.build(blocks, 'عنوان <&>', opts);
  assert.equal(blob.type, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  const zip = Buffer.from(await blob.arrayBuffer());
  const end = zip.length - 22;
  assert.equal(zip.readUInt32LE(end), 0x06054b50);
  const files = new Map();
  let p = zip.readUInt32LE(end + 16);
  while (p < end) {
    assert.equal(zip.readUInt32LE(p), 0x02014b50);
    const offset = zip.readUInt32LE(p + 42), length = zip.readUInt16LE(p + 28);
    const name = zip.toString('utf8', p + 46, p + 46 + length);
    assert.equal(zip.readUInt32LE(offset), 0x04034b50);
    assert.equal(zip.readUInt16LE(offset + 8), 0);
    assert.equal(zip.toString('utf8', offset + 30, offset + 30 + length), name);
    const start = offset + 30 + length, bytes = zip.subarray(start, start + zip.readUInt32LE(p + 24));
    assert.equal(DOCX.crc32(bytes), zip.readUInt32LE(p + 16));
    assert(!files.has(name));
    files.set(name, bytes);
    p += 46 + length;
  }
  assert.equal(p, end);
  assert.equal(files.size, zip.readUInt16LE(end + 10));
  const xml = name => files.get(name).toString();
  assert.match(xml('docProps/core.xml'), /عنوان &lt;&amp;&gt;/);
  return { xml, files, doc: xml('word/document.xml'), types: xml('[Content_Types].xml'),
    rels: xml('word/_rels/document.xml.rels'), numbering: xml('word/numbering.xml') };
}

const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const gif = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';
const jpeg = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAAP/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AP//Z';
const image = src => ({ type: 'image', src, alt: 'سند"<&' });

async function test() {
  assert.equal(DOCX.crc32(Buffer.from('123456789')), 0xcbf43926);
  const { files, doc, types, rels, numbering } = await unpack([
    { type: 'h1', runs: [{ text: 'عنوان' }] },
    { type: 'p', runs: [{ text: 'قبل' }, image(png), { text: 'بعد' }] },
    { type: 'table', rows: [
      [{ header: true, runs: [{ text: 'راست\n<&', u: true, i: true }] }, { runs: [{ text: 'چپ' }] }],
      [{ runs: [image(gif)] }]
    ] }, image(jpeg),
    { type: 'li', list: 'ol', listId: 7, runs: [{ text: 'یک' }] },
    { type: 'li', list: 'ol', listId: 7, runs: [{ text: 'دو' }] },
    { type: 'li', list: 'ul', runs: [{ text: 'گلوله' }] }
  ]);
  assert.match(doc, /w:pStyle w:val="Title".*قبل.*<w:drawing>.*بعد.*<w:tbl>.*<\/w:tbl>.*<w:drawing>.*یک/);
  assert.equal(doc.match(/<w:numId w:val="1"/g).length, 2);
  assert.match(numbering, /<w:num w:numId="2"><w:abstractNumId w:val="0"/);
  const tbl = doc.match(/<w:tbl>.*?<\/w:tbl>/)[0];
  assert.match(tbl, /<w:bidiVisual\/>.*<w:tblBorders>.*<w:tblGrid>/);
  assert.equal(tbl.match(/<w:tr>/g).length, 2);
  assert.equal(tbl.match(/<w:tc>/g).length, 4);
  assert.equal(tbl.match(/<w:pPr><w:bidi\/>/g).length, 4);
  assert.match(tbl, /<w:bCs\/>.*<w:iCs\/>.*<w:u .*<w:rtl\/>.*راست.*<w:br\/>.*&lt;&amp;.*چپ.*<w:drawing>/);
  assert.match(doc, /<wp:extent cx="9525" cy="9525"\/>.*descr="سند&quot;&lt;&amp;"/);
  assert.doesNotMatch(rels, /TargetMode/);
  [png, gif, jpeg].forEach((src, index) => {
    const kind = src.split(/[\/;]/)[1], target = 'media/image' + (index + 1) + '.' + kind;
    assert.deepEqual(files.get('word/' + target), Buffer.from(src.split(',')[1], 'base64'));
    assert(types.includes('Extension="' + kind + '" ContentType="image/' + kind + '"'));
    assert(rels.split('<Relationship ').some(r => r.startsWith('Id="rId' + (index + 4) + '"') && r.includes('/image" Target="' + target + '"')));
    assert(doc.includes('r:embed="rId' + (index + 4) + '"'));
    assert(doc.includes('<wp:docPr id="' + (index + 1) + '"'));
  });
  const wide = Buffer.from(gif.split(',')[1], 'base64');
  wide.writeUInt16LE(1240, 6);
  const asGif = () => 'data:image/gif;base64,' + wide.toString('base64');
  assert.match((await unpack([image(asGif())])).doc, /wp:extent cx="5904230" cy="4761"/);
  wide.writeUInt16LE(65535, 6);
  const invalid = ['https://example.org/a.png', 'file:///a', 'blob:test', 'data:image/svg+xml;base64,PHN2Zy8+',
    'data:image/webp;base64,AAAA', png.replace('png', 'jpeg'), png.slice(0, -4), gif + '!!!!', asGif(),
    'data:image/png;base64,' + 'A'.repeat(7 * 1024 * 1024)];
  const bad = await unpack([...invalid.map(image), { type: 'image' }, { type: 'table', rows: [], runs: [{ text: 'متن' }] }]);
  assert.equal(bad.files.size, 8);
  assert.doesNotMatch(bad.doc + bad.rels + bad.types, /w:drawing|data:image|example.org|file:|blob:|media\/|image\//);
  assert.equal(bad.doc.match(/سند&quot;&lt;&amp;/g).length, invalid.length);
  assert.match(bad.doc, /\[تصویر\].*متن/);
  assert.match((await unpack([])).doc, /<w:body><w:p><w:pPr><w:bidi\/>/);
  const hf = await unpack([{ type: 'p', runs: [{ text: 'بدنه' }] }], { header: 'دفتر <وکالت>', footer: 'محرمانه', pageNumbers: true });
  assert.match(hf.xml('word/header1.xml'), /<w:hdr [^>]*>.*دفتر &lt;وکالت&gt;/);
  assert.match(hf.xml('word/footer1.xml'), /محرمانه.*PAGE/);
  assert.match(hf.doc, /<w:sectPr><w:headerReference w:type="default" r:id="rIdHF1"\/><w:footerReference w:type="default" r:id="rIdHF2"\/>/);
  assert.match(hf.rels, /Id="rIdHF2"[^>]*\/footer" Target="footer1.xml"/);
  assert.match(hf.types, /\/word\/header1.xml[^>]*header\+xml/);
  const pn = await unpack([], { pageNumbers: true });
  assert(!pn.files.has('word/header1.xml') && pn.files.has('word/footer1.xml'));
  assert.doesNotMatch((await unpack([])).doc, /headerReference|footerReference/);
  console.log('DOCX package tests passed');
}
test().catch(error => { console.error(error); process.exitCode = 1; });
