/*!
 * docx.js — minimal right-to-left .docx writer and reader for the editor.
 * No dependencies. Writer: store-only ZIP + WordprocessingML with w:bidi / w:rtl.
 * Reader: ZIP (stored or deflate via DecompressionStream) -> paragraphs, runs, tables and PNG/JPEG/GIF images.
 * Block model: {type:'p'|'h1'|'h2'|'h3'|'li', list:'ol'|'ul', listId:number, runs:[{text,b,i,u}]}
 * Export also accepts {type:'image',src,alt} as block or run (PNG/JPEG/GIF data URI),
 * and {type:'table',rows:[[{runs,header}]]}. Unsupported images use alt text.
 */
(function (root) {
  'use strict';
  var enc = new TextEncoder();

  /* ---------------- CRC32 + ZIP (store) ---------------- */
  var CRC = (function () { var t = new Uint32Array(256); for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(b) { var c = 0xFFFFFFFF; for (var i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  function zip(files) {
    var parts = [], central = [], offset = 0;
    var d = new Date(), time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1),
      date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    files.forEach(function (f) {
      var name = enc.encode(f.name), data = typeof f.data === 'string' ? enc.encode(f.data) : f.data, crc = crc32(data);
      var h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
      h.setUint16(10, time, true); h.setUint16(12, date, true); h.setUint32(14, crc, true);
      h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, name.length, true);
      parts.push(new Uint8Array(h.buffer), name, data);
      var c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true);
      c.setUint16(12, time, true); c.setUint16(14, date, true); c.setUint32(16, crc, true);
      c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, name.length, true);
      c.setUint32(42, offset, true);
      central.push(new Uint8Array(c.buffer), name);
      offset += 30 + name.length + data.length;
    });
    var size = central.reduce(function (n, p) { return n + p.length; }, 0);
    var e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true);
    e.setUint32(12, size, true); e.setUint32(16, offset, true);
    return new Blob(parts.concat(central, [new Uint8Array(e.buffer)]), { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
  }

  /* ---------------- writer ---------------- */
  function esc(s) { return String(s).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  var NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
  var FONT = 'Vazirmatn';

  function run(r) {
    var pr = '<w:rFonts w:ascii="' + FONT + '" w:hAnsi="' + FONT + '" w:cs="' + FONT + '"/>' +
      (r.b ? '<w:b/><w:bCs/>' : '') + (r.i ? '<w:i/><w:iCs/>' : '') + (r.u ? '<w:u w:val="single"/>' : '') + '<w:rtl/>';
    return String(r.text).split('\n').map(function (line, i) {
      return '<w:r><w:rPr>' + pr + '</w:rPr>' + (i ? '<w:br/>' : '') + '<w:t xml:space="preserve">' + esc(line) + '</w:t></w:r>';
    }).join('');
  }

  // Inspect raster headers locally. Never resolve a URL or use caller-supplied paths.
  function dimensions(kind, data) {
    var v = new DataView(data.buffer), n = data.length;
    if (kind === 'png') {
      if (n >= 57 && v.getUint32(0) === 0x89504e47 && v.getUint32(4) === 0x0d0a1a0a &&
          v.getUint32(8) === 13 && v.getUint32(12) === 0x49484452 && v.getUint32(n - 8) === 0x49454e44 &&
          crc32(data.subarray(12, 29)) === v.getUint32(29)) return [v.getUint32(16), v.getUint32(20)];
    } else if (kind === 'gif') {
      if (n >= 26 && v.getUint32(0) === 0x47494638 && (data[4] === 55 || data[4] === 57) &&
          data[5] === 97 && data[n - 1] === 59) return [v.getUint16(6, true), v.getUint16(8, true)];
    } else if (n >= 16 && v.getUint16(0) === 0xffd8 && v.getUint16(n - 2) === 0xffd9) {
      // JPEG segment lengths include the length field, but not the marker.
      for (var p = 2; p + 4 <= n && data[p] === 255;) {
        while (data[p] === 255) p++;
        var marker = data[p++];
        if (p + 2 > n || marker === 0xda) break;
        var len = v.getUint16(p);
        if (len < 2 || p + len > n - 2) break;
        if (marker >= 0xc0 && marker <= 0xc2 && len >= 11) return [v.getUint16(p + 5), v.getUint16(p + 3)];
        p += len;
      }
    }
  }

  function raster(src, remaining) {
    var limit = Math.min(remaining, 5 * 1024 * 1024);
    if (typeof src !== 'string' || src.length > Math.ceil(limit / 3) * 4 + 24) return;
    var match = /^data:image\/(png|jpeg|gif);base64,/i.exec(src);
    if (!match) return;
    var payload = src.slice(match[0].length), kind = match[1].toLowerCase();
    if (!payload || payload.length % 4 || /[^A-Za-z0-9+/=]/.test(payload)) return;
    try {
      var raw = atob(payload);
      if (raw.length > limit || btoa(raw) !== payload) return;
      var bytes = new Uint8Array(raw.length);
      for (var i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
      var size = dimensions(kind, bytes);
      if (size && size[0] && size[1] && size[0] <= 16384 && size[1] <= 16384 && size[0] * size[1] <= 32000000)
        return { kind: kind, data: bytes, width: size[0], height: size[1] };
    } catch (_) { return; }
  }

  var drawingNS = 'http://schemas.openxmlformats.org/drawingml/2006/';
  var pageWidth = 9298; // printable width in twips
  function drawing(img, id, alt, width) {
    var scale = Math.min(9525, width * 635 / img.width, 13958 * 635 / img.height);
    var extent = ' cx="' + Math.max(1, Math.round(img.width * scale)) + '" cy="' + Math.max(1, Math.round(img.height * scale)) + '"/>';
    var props = ' id="' + id + '" name="Image ' + id + '" descr="' + esc(alt || '') + '"/>';
    return '<w:r><w:rPr><w:rtl/></w:rPr><w:drawing><wp:inline xmlns:wp="' + drawingNS + 'wordprocessingDrawing" xmlns:a="' + drawingNS + 'main" xmlns:pic="' + drawingNS + 'picture">' +
      '<wp:extent' + extent + '<wp:docPr' + props + '<wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr>' +
      '<a:graphic><a:graphicData uri="' + drawingNS + 'picture"><pic:pic><pic:nvPicPr><pic:cNvPr' + props + '<pic:cNvPicPr/></pic:nvPicPr>' +
      '<pic:blipFill><a:blip r:embed="rId' + (id + 3) + '"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>' +
      '<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext' + extent + '</a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>' +
      '</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>';
  }

  // opts: {header:'text', footer:'text', pageNumbers:true}. Header/footer are plain centered text.
  function build(blocks, title, opts) {
    opts = opts || {};
    var lists = [], media = [], types = {}, rels = '', remaining = 20 * 1024 * 1024;
    function inline(r, width) {
      if (r.type !== 'image' && r.type !== 'img' && r.src == null) return r.text ? run(r) : '';
      var img = media.length < 256 && raster(r.src, remaining);
      if (!img) return run(Object.assign({}, r, { text: r.alt || r.text || '[تصویر]' }));
      remaining -= img.data.length;
      var id = media.length + 1, target = 'media/image' + id + '.' + img.kind;
      media.push({ name: 'word/' + target, data: img.data });
      types[img.kind] = '<Default Extension="' + img.kind + '" ContentType="image/' + img.kind + '"/>';
      rels += '<Relationship Id="rId' + (id + 3) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="' + target + '"/>';
      return drawing(img, id, r.alt, width);
    }
    function paragraph(b, width) {
      var pPr = '<w:bidi/>', style = { h1: 'Title', h2: 'Heading1', h3: 'Heading2' }[b.type];
      if (style) pPr = '<w:pStyle w:val="' + style + '"/>' + pPr;
      if (b.type === 'li') {
        var key = b.list + ':' + (b.listId || 0), num = lists.indexOf(key);
        if (num < 0) { lists.push(key); num = lists.length - 1; }
        pPr = '<w:pStyle w:val="ListParagraph"/><w:numPr><w:ilvl w:val="0"/><w:numId w:val="' + (num + 1) + '"/></w:numPr>' + '<w:bidi/>';
      }
      var runs = (b.runs || []).map(function (r) { return inline(r, width); }).join('');
      return '<w:p><w:pPr>' + pPr + '</w:pPr>' + runs + '</w:p>';
    }
    function table(b) {
      var rows = (b.rows || []).map(function (row) { return Array.isArray(row) ? row : row.cells || []; });
      var cols = rows.reduce(function (n, row) { return Math.max(n, row.length); }, 0);
      if (!cols) return paragraph(b, pageWidth);
      var width = Math.floor(pageWidth / cols);
      var borders = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(function (side) {
        return '<w:' + side + ' w:val="single" w:sz="4" w:color="808080"/>';
      }).join('');
      return '<w:tbl><w:tblPr><w:bidiVisual/><w:tblW w:w="5000" w:type="pct"/><w:tblBorders>' + borders +
        '</w:tblBorders></w:tblPr><w:tblGrid>' + ('<w:gridCol w:w="' + width + '"/>').repeat(cols) + '</w:tblGrid>' +
        rows.map(function (row) {
          var cells = '';
          for (var i = 0; i < cols; i++) {
            var cell = row[i] || {}, header = cell.header || cell.th;
            var runs = Array.isArray(cell) ? cell : cell.runs || [typeof cell === 'string' ? { text: cell } : cell];
            if (header) runs = runs.map(function (r) { return Object.assign({}, r, { b: true }); });
            cells += '<w:tc><w:tcPr><w:tcW w:w="' + width + '" w:type="dxa"/></w:tcPr>' +
              paragraph({ type: 'p', runs: runs }, Math.max(1, width - 216)) + '</w:tc>';
          }
          // A row of header cells repeats on each page and is read back as header.
          var head = row.length && row.every(function (c) { return c && (c.header || c.th); });
          return '<w:tr>' + (head ? '<w:trPr><w:tblHeader/></w:trPr>' : '') + cells + '</w:tr>';
        }).join('') + '</w:tbl>';
    }
    var body = blocks.map(function (b) {
      if (b.type === 'table') return table(b);
      if (b.type === 'image' || b.type === 'img') return paragraph({ runs: [b] }, pageWidth);
      return paragraph(b, pageWidth);
    }).join('');
    var hf = [], hfRefs = '';
    function hfPart(kind, text, pageNo) {
      text = String(text || '').trim().slice(0, 300);
      if (!text && !pageNo) return;
      var runs = text ? run({ text: text }) : '';
      if (pageNo) runs += (text ? run({ text: ' — ' }) : '') + run({ text: 'صفحهٔ ' }) +
        '<w:r><w:rPr><w:rtl/></w:rPr><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:rPr><w:rtl/></w:rPr><w:instrText xml:space="preserve"> PAGE \\* arabic </w:instrText></w:r><w:r><w:rPr><w:rtl/></w:rPr><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:rPr><w:rtl/></w:rPr><w:t>1</w:t></w:r><w:r><w:rPr><w:rtl/></w:rPr><w:fldChar w:fldCharType="end"/></w:r>';
      var tag = kind === 'header' ? 'hdr' : 'ftr', id = 'rIdHF' + (hf.length + 1), name = kind + '1.xml';
      hf.push({ name: 'word/' + name, kind: kind, id: id, data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:' + tag + ' ' + NS + '><w:p><w:pPr><w:bidi/><w:jc w:val="center"/></w:pPr>' + runs + '</w:p></w:' + tag + '>' });
      hfRefs += '<w:' + kind + 'Reference w:type="default" r:id="' + id + '"/>';
    }
    hfPart('header', opts.header, false);
    hfPart('footer', opts.footer, !!opts.pageNumbers);
    hf.forEach(function (h) {
      rels += '<Relationship Id="' + h.id + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/' + h.kind + '" Target="' + h.name.slice(5) + '"/>';
      types['_' + h.kind] = '<Override PartName="/' + h.name + '" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.' + h.kind + '+xml"/>';
    });
    var sect = '<w:sectPr>' + hfRefs + '<w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1304" w:bottom="1440" w:left="1304" w:header="709" w:footer="709" w:gutter="0"/><w:bidi/></w:sectPr>';
    var doc = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ' + NS + '><w:body>' + (body || '<w:p><w:pPr><w:bidi/></w:pPr></w:p>') + sect + '</w:body></w:document>';

    var lvl = function (ol) {
      return '<w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="' + (ol ? 'decimal' : 'bullet') + '"/><w:lvlText w:val="' + (ol ? '%1.' : '•') + '"/><w:lvlJc w:val="left"/><w:pPr><w:bidi/><w:ind w:start="720" w:hanging="360"/></w:pPr><w:rPr><w:rFonts w:cs="' + FONT + '"/><w:rtl/></w:rPr></w:lvl>';
    };
    var numbering = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:numbering ' + NS + '>' +
      '<w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="singleLevel"/>' + lvl(false) + '</w:abstractNum>' +
      '<w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="singleLevel"/>' + lvl(true) + '</w:abstractNum>' +
      lists.map(function (k, i) {
        var ol = k.indexOf('ol') === 0;
        return '<w:num w:numId="' + (i + 1) + '"><w:abstractNumId w:val="' + (ol ? 1 : 0) + '"/>' + (ol ? '<w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride>' : '') + '</w:num>';
      }).join('') + '</w:numbering>';

    var rDef = '<w:rFonts w:ascii="' + FONT + '" w:eastAsia="' + FONT + '" w:hAnsi="' + FONT + '" w:cs="' + FONT + '"/><w:sz w:val="24"/><w:szCs w:val="24"/><w:lang w:val="fa-IR" w:bidi="fa-IR"/>';
    var hs = function (id, name, sz, extra) {
      return '<w:style w:type="paragraph" w:styleId="' + id + '"><w:name w:val="' + name + '"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="120"/>' + (extra || '') + '<w:bidi/></w:pPr><w:rPr><w:b/><w:bCs/><w:sz w:val="' + sz + '"/><w:szCs w:val="' + sz + '"/><w:rtl/></w:rPr></w:style>';
    };
    var styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles ' + NS + '>' +
      '<w:docDefaults><w:rPrDefault><w:rPr>' + rDef + '</w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:bidi/><w:spacing w:after="120" w:line="360" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>' +
      '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/><w:pPr><w:bidi/><w:jc w:val="both"/></w:pPr><w:rPr><w:rtl/></w:rPr></w:style>' +
      hs('Title', 'Title', 36, '<w:jc w:val="center"/>') + hs('Heading1', 'heading 1', 30) + hs('Heading2', 'heading 2', 26) +
      '<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:pPr><w:ind w:start="720"/><w:bidi/></w:pPr></w:style>' +
      '</w:styles>';
    var settings = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:settings ' + NS + '><w:defaultTabStop w:val="720"/><w:themeFontLang w:val="fa-IR" w:bidi="fa-IR"/><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>';
    var now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
    var core = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>' + esc(title || '') + '</dc:title><dc:language>fa-IR</dc:language><dcterms:created xsi:type="dcterms:W3CDTF">' + now + '</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">' + now + '</dcterms:modified></cp:coreProperties>';

    return zip([
      { name: '[Content_Types].xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' + Object.values(types).join('') + '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/><Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>' },
      { name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>' },
      { name: 'docProps/core.xml', data: core },
      { name: 'word/_rels/document.xml.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>' + rels + '</Relationships>' },
      { name: 'word/document.xml', data: doc },
      { name: 'word/styles.xml', data: styles },
      { name: 'word/numbering.xml', data: numbering },
      { name: 'word/settings.xml', data: settings }
    ].concat(hf.map(function (h) { return { name: h.name, data: h.data }; }), media));
  }

  /* ---------------- reader ---------------- */
  async function inflate(data) {
    if (typeof DecompressionStream === 'undefined') throw new Error('مرورگر شما از بازکردن فایل فشرده پشتیبانی نمی‌کند؛ مرورگر را به‌روز کنید.');
    var ds = new DecompressionStream('deflate-raw');
    var out = new Blob([data]).stream().pipeThrough(ds);
    return new Uint8Array(await new Response(out).arrayBuffer());
  }
  // wanted: list of names or a predicate. Returns raw bytes per name.
  async function unzip(buf, wanted) {
    var want = typeof wanted === 'function' ? wanted : function (n) { return wanted.indexOf(n) >= 0; };
    var u8 = new Uint8Array(buf), dv = new DataView(buf), eocd = -1;
    for (var i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error('این فایل ورد (docx) معتبر نیست.');
    var count = dv.getUint16(eocd + 10, true), p = dv.getUint32(eocd + 16, true), out = {}, dec = new TextDecoder();
    for (var n = 0; n < count; n++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      var method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nlen = dv.getUint16(p + 28, true),
        xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
      var name = dec.decode(u8.subarray(p + 46, p + 46 + nlen));
      p += 46 + nlen + xlen + clen;
      if (!want(name)) continue;
      var start = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true), raw = u8.subarray(start, start + csize);
      out[name] = method === 0 ? raw : method === 8 ? await inflate(raw) : new Uint8Array();
    }
    return out;
  }

  var W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  function kids(el, name) { var r = []; for (var c = el.firstElementChild; c; c = c.nextElementSibling) if (c.namespaceURI === W && c.localName === name) r.push(c); return r; }
  function one(el, name) { return el && kids(el, name)[0]; }
  function on(rPr, name) { var e = one(rPr, name); if (!e) return false; var v = e.getAttributeNS(W, 'val'); return v !== 'false' && v !== '0' && v !== 'none'; }

  var R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  function b64(bytes) {
    var s = '';
    for (var i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }
  async function read(buf) {
    var parts = ['word/document.xml', 'word/numbering.xml', 'word/styles.xml', 'word/_rels/document.xml.rels'];
    var raw = await unzip(buf, function (n) { return parts.indexOf(n) >= 0 || /^word\/media\/[^/]+\.(png|jpe?g|gif)$/i.test(n); });
    var files = {}, dec = new TextDecoder();
    parts.forEach(function (n) { if (raw[n]) files[n] = dec.decode(raw[n]); });
    if (!files['word/document.xml']) throw new Error('بخش متن در این فایل ورد پیدا نشد.');
    var parser = new DOMParser(), doc = parser.parseFromString(files['word/document.xml'], 'application/xml');
    // rId -> image data URL; only real PNG/JPEG/GIF whose header matches, 20 MB in total.
    var images = {}, budget = 20 * 1024 * 1024;
    if (files['word/_rels/document.xml.rels']) {
      var rx = parser.parseFromString(files['word/_rels/document.xml.rels'], 'application/xml');
      Array.prototype.forEach.call(rx.getElementsByTagName('Relationship'), function (r) {
        if (!/\/image$/.test(r.getAttribute('Type') || '') || r.getAttribute('TargetMode') === 'External') return;
        var target = (r.getAttribute('Target') || '').replace(/^\/?(word\/)?/, 'word/'), bytes = raw[target];
        var kind = (/\.(png|jpe?g|gif)$/i.exec(target) || [])[1];
        if (!bytes || !kind || bytes.length > Math.min(budget, 5 * 1024 * 1024)) return;
        kind = kind.toLowerCase().replace('jpg', 'jpeg');
        if (!dimensions(kind, bytes)) return;
        budget -= bytes.length;
        images[r.getAttribute('Id')] = 'data:image/' + kind + ';base64,' + b64(bytes);
      });
    }
    function picture(el) {
      var blip = el.getElementsByTagNameNS('*', 'blip')[0] || el.getElementsByTagNameNS('*', 'imagedata')[0];
      var id = blip && (blip.getAttributeNS(R, 'embed') || blip.getAttributeNS(R, 'id'));
      var pr = el.getElementsByTagNameNS('*', 'docPr')[0], alt = pr ? (pr.getAttribute('descr') || pr.getAttribute('title') || '') : '';
      return images[id] ? { type: 'image', src: images[id], alt: alt || 'تصویر' } : { text: '[تصویر]' };
    }
    // numId -> bullet?  (numbering.xml: num -> abstractNum -> lvl[0].numFmt)
    var bullets = {};
    if (files['word/numbering.xml']) {
      var nx = parser.parseFromString(files['word/numbering.xml'], 'application/xml'), abs = {};
      Array.prototype.forEach.call(nx.getElementsByTagNameNS(W, 'abstractNum'), function (a) {
        var lvl = one(a, 'lvl'), fmt = lvl && one(lvl, 'numFmt');
        abs[a.getAttributeNS(W, 'abstractNumId')] = fmt && fmt.getAttributeNS(W, 'val') === 'bullet';
      });
      Array.prototype.forEach.call(nx.getElementsByTagNameNS(W, 'num'), function (n) {
        var a = one(n, 'abstractNumId'); bullets[n.getAttributeNS(W, 'numId')] = !!(a && abs[a.getAttributeNS(W, 'val')]);
      });
    }
    var styleNames = {};
    if (files['word/styles.xml']) {
      var sx = parser.parseFromString(files['word/styles.xml'], 'application/xml');
      Array.prototype.forEach.call(sx.getElementsByTagNameNS(W, 'style'), function (s) {
        var nm = one(s, 'name'); styleNames[s.getAttributeNS(W, 'styleId')] = (nm ? nm.getAttributeNS(W, 'val') : '').toLowerCase();
      });
    }
    var body = doc.getElementsByTagNameNS(W, 'body')[0], blocks = [];
    if (!body) return blocks;
    function para(p) {
      var pPr = one(p, 'pPr'), st = pPr && one(pPr, 'pStyle'), sid = st ? st.getAttributeNS(W, 'val') : '', sname = (styleNames[sid] || sid).toLowerCase();
      var type = /^title$/.test(sname) ? 'h1' : /heading\s*1$/.test(sname) ? 'h2' : /heading\s*[2-9]$/.test(sname) ? 'h3' : 'p';
      var numPr = pPr && one(pPr, 'numPr'), b = { type: type, runs: [] };
      if (numPr) { var nid = one(numPr, 'numId'), id = nid ? nid.getAttributeNS(W, 'val') : '0'; if (id !== '0') { b.type = 'li'; b.list = bullets[id] ? 'ul' : 'ol'; b.listId = Number(id); } }
      var runs = [];
      (function walk(el) {
        for (var c = el.firstElementChild; c; c = c.nextElementSibling) {
          if (c.namespaceURI !== W) continue;
          if (c.localName === 'r') {
            var rPr = one(c, 'rPr'), fmt = { b: on(rPr, 'b') || on(rPr, 'bCs'), i: on(rPr, 'i') || on(rPr, 'iCs'), u: on(rPr, 'u') }, text = '';
            for (var t = c.firstElementChild; t; t = t.nextElementSibling) {
              if (t.localName === 't') text += t.textContent; else if (t.localName === 'tab') text += '\t'; else if (t.localName === 'br' || t.localName === 'cr') text += '\n';
              else if (t.localName === 'drawing' || t.localName === 'pict') {
                if (text) runs.push({ text: text, b: fmt.b, i: fmt.i, u: fmt.u });
                text = ''; runs.push(picture(t));
              }
            }
            if (text) runs.push({ text: text, b: fmt.b, i: fmt.i, u: fmt.u });
          } else if (c.localName === 'hyperlink' || c.localName === 'ins' || c.localName === 'smartTag' || c.localName === 'sdt' || c.localName === 'sdtContent' || c.localName === 'fldSimple') walk(c);
        }
      })(p);
      b.runs = runs;
      return b;
    }
    // Cell paragraphs are joined with line breaks; nested tables are flattened to their text.
    function cellRuns(tc) {
      var runs = [];
      Array.prototype.forEach.call(tc.getElementsByTagNameNS(W, 'p'), function (p) {
        if (runs.length) runs.push({ text: '\n' });
        runs.push.apply(runs, para(p).runs);
      });
      return runs;
    }
    function table(tbl) {
      var rows = kids(tbl, 'tr').map(function (tr) {
        var trPr = one(tr, 'trPr'), header = !!(trPr && one(trPr, 'tblHeader'));
        var cells = [];
        (function collect(el) {
          for (var c = el.firstElementChild; c; c = c.nextElementSibling) {
            if (c.namespaceURI !== W) continue;
            if (c.localName === 'tc') {
              var pr = one(c, 'tcPr'), span = pr && one(pr, 'gridSpan'), cell = { header: header, runs: cellRuns(c) };
              var n = span ? parseInt(span.getAttributeNS(W, 'val'), 10) : 1;
              if (n > 1 && n < 64) cell.colspan = n;
              cells.push(cell);
            } else if (c.localName === 'sdt' || c.localName === 'sdtContent' || c.localName === 'customXml') collect(c);
          }
        })(tr);
        return cells;
      }).filter(function (r) { return r.length; });
      return { type: 'table', rows: rows.slice(0, 2000) };
    }
    (function walkBody(el) {
      for (var c = el.firstElementChild; c; c = c.nextElementSibling) {
        if (c.namespaceURI !== W) continue;
        if (c.localName === 'p') blocks.push(para(c));
        else if (c.localName === 'tbl') blocks.push(table(c));
        else if (c.localName === 'sdt' || c.localName === 'sdtContent') walkBody(c);
      }
    })(body);
    return blocks;
  }

  root.DOCX = { build: build, read: read, zip: zip, crc32: crc32 };
})(typeof window !== 'undefined' ? window : globalThis);
