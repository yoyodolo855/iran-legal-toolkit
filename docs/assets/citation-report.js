(function () {
  'use strict';

  function normalize(value, limit) {
    return typeof value !== 'string' ? '' : value.slice(0, limit).normalize('NFC')
      .replace(/[۰-۹٠-٩]/g, d => String(d.charCodeAt(0) & 15))
      .replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/[ۀة]/g, 'ه')
      .replace(/[ـ\u064b-\u065f\u0670\u200e\u200f*]/g, '')
      .replace(/[\s\u200c\u200d]+/g, ' ');
  }

  // Canonical names double as display labels. Only identify explicit names.
  const laws = [
    ['قانون آیین دادرسی مدنی', /(?:قانون )?[اآ]یین دادرسی (?:دادگاه های عمومی و انقلاب در امور )?مدنی|ق\.آ\.د\.م/],
    ['قانون آیین دادرسی کیفری', /(?:قانون )?[اآ]یین دادرسی کیفری|ق\.آ\.د\.ک/],
    ['قانون مجازات اسلامی', /قانون مجازات اسلامی|ق\.م\.ا/],
    ['قانون مدنی', /قانون مدنی|ق\.م/],
    ['قانون کار', /قانون کار/],
    ['قانون تجارت', /قانون تجارت/],
    ['قانون صدور چک', /قانون (?:صدور )?چک/],
    ['قانون حمایت خانواده', /قانون حمایت خانواده/],
    ['قانون اجرای احکام مدنی', /قانون اجرای احکام مدنی/],
    ['قانون اساسی', /قانون اساسی/]
  ].map(([label, re]) => [label, new RegExp('(?:' + re.source + ')(?![آ-ی])')]);

  function lawName(text, side) {
    for (const [label, pattern] of laws) {
      const match = pattern.exec(text);
      if (!match) continue;
      if (side === 'after' && !/^ ?(?:از )?$/.test(text.slice(0, match.index))) continue;
      if (side === 'before' && !/^[ .:،—–-]*$/.test(text.slice(match.index + match[0].length))) continue;
      return label;
    }
    return '';
  }

  function scan(text, fallback, visit) {
    const group = /(?:^|[^آ-ی])(ماده|مواد|اصل|اصول)(?: ?(?:های|ها|ی))? ?(?:شماره ?)?[:：-]? ?/g;
    const item = /\(? ?(\d{1,12})(?!\d)(?: ?\))?( ?مکرر)?/y;
    const next = / ?(?:[،,] ?و?|و|یا|تا) ?(?:(ماده|اصل) ?)?/y;
    let match;
    while ((match = group.exec(text))) {
      const kind = match[1].startsWith('ا') ? 'اصل ' : 'ماده ';
      const labels = [];
      item.lastIndex = group.lastIndex;
      let number;
      while ((number = item.exec(text))) {
        labels.push(kind + number[1] + (number[2] ? ' مکرر' : ''));
        group.lastIndex = next.lastIndex = item.lastIndex;
        const separator = next.exec(text);
        if (!separator || (separator[1] && !kind.startsWith(separator[1]))) break;
        item.lastIndex = next.lastIndex;
      }
      if (!labels.length) continue;
      const law = lawName(text.slice(group.lastIndex, group.lastIndex + 100), 'after') ||
        lawName(text.slice(Math.max(0, match.index - 100), match.index), 'before') || fallback;
      for (const label of labels) visit(label, law);
    }
  }

  // Match explicit labels, never bare numbers, dates or collection ranges.
  function decisions(text, visit) {
    const ruling = /(?:^|[^آ-ی\d])ر[اأ]ی (?:وحدت رویه ?(?:شماره ?)?|شماره ?(?=\d{1,6} وحدت رویه))[:：-]? ?\(?(\d{1,6})(?![\dآ-ی]| ?[\/⁄∕]|[.-]\d)/g;
    const opinion = /(?:^|[^آ-ی\d])(?:نظریه(?: مشورتی)?|نظر مشورتی) ?(?:شماره ?)?[:：-]? ?\(?(\d{1,2} ?\/ ?\d{4} ?\/ ?\d{1,8})(?![\dآ-ی]| ?\/|[.-]\d)/g;
    for (const match of text.matchAll(ruling)) visit('رأی وحدت رویه ' + match[1]);
    for (const match of text.matchAll(opinion)) visit('نظریه مشورتی ' + match[1].replace(/ /g, ''));
  }

  function checkQuotes(text, passages, warnings) {
    const quotes = /«([^«»]+)»|“([^“”]+)”|"([^"]+)"/g;
    for (const match of text.matchAll(quotes)) {
      if (warnings.size >= 20) break;
      const quote = (match[1] || match[2] || match[3]).trim();
      // Ignore short terms and titles. Don't stitch excerpts or accept fuzzy matches.
      if (quote.length < 24 || quote.split(' ').length < 4) continue;
      const ref = /^ ?\[(\d+)\]/.exec(text.slice(match.index + match[0].length));
      const candidates = ref ? [passages[Number(ref[1]) - 1]] : passages;
      const exact = candidates.some(body => {
        if (!body) return false;
        // A substring ending in e.g. 12 must not match 120.
        const word = /[\p{L}\p{N}]/u;
        for (let i = body.indexOf(quote); i >= 0; i = body.indexOf(quote, i + 1)) {
          if (word.test(quote[0]) && word.test(body.charAt(i - 1))) continue;
          if (word.test(quote.at(-1)) && word.test(body.charAt(i + quote.length))) continue;
          return true;
        }
        return false;
      });
      if (!exact) {
        const preview = quote.length > 64 ? quote.slice(0, 64) + '…' : quote;
        warnings.add('نقل‌قول «' + preview + '» در متن بازیابی‌شده' + (ref ? ' [' + ref[1] + ']' : '') +
          ' عیناً پیدا نشد؛ ممکن است متن ناقص یا حاصل OCR باشد. با اصل منبع تطبیق دهید.');
      }
    }
  }

  // Persian number words (up to the thousands) as digits, so «بیست روز» supports "20 روز".
  const units = {یک:1,دو:2,سه:3,چهار:4,پنج:5,شش:6,شیش:6,هفت:7,هشت:8,نه:9};
  const teens = {ده:10,یازده:11,دوازده:12,سیزده:13,چهارده:14,پانزده:15,پونزده:15,شانزده:16,هفده:17,هجده:18,هیجده:18,نوزده:19};
  const tens = {بیست:20,سی:30,چهل:40,پنجاه:50,شصت:60,هفتاد:70,هشتاد:80,نود:90};
  const hundreds = {صد:100,یکصد:100,دویست:200,سیصد:300,چهارصد:400,پانصد:500,ششصد:600,هفتصد:700,هشتصد:800,نهصد:900};
  const words = Object.assign({}, units, teens, tens, hundreds);
  function wordNumbers(text) {
    const out = [];
    const re = new RegExp('(?:^|[^آ-ی])((?:(?:' + Object.keys(words).sort((a, b) => b.length - a.length).join('|') +
      '|هزار|میلیون|میلیارد)(?: و |\\s)?)+)(?![آ-ی])', 'g');
    for (const match of text.matchAll(re)) {
      let total = 0, part = 0;
      for (const w of match[1].trim().split(/ و | /)) {
        if (w === 'هزار' || w === 'میلیون' || w === 'میلیارد') {
          total += (part || 1) * (w === 'هزار' ? 1e3 : w === 'میلیون' ? 1e6 : 1e9); part = 0;
        } else if (words[w]) part += words[w];
      }
      if (total + part) out.push(String(total + part));
    }
    return out;
  }
  function numbers(text) {
    const set = new Set(wordNumbers(text));
    for (const m of text.replace(/(\d)[,،٬](?=\d{3}(?!\d))/g, '$1').matchAll(/\d+(?:[.\/٫]\d+)*/g)) {
      set.add(m[0]);
      for (const part of m[0].split(/[\/.٫]/)) set.add(String(Number(part)));
    }
    return set;
  }
  // Explicit quantities and dates in the answer must appear somewhere in the sources.
  function checkFigures(text, passages, warnings) {
    const pool = numbers(passages.join('\n'));
    const plain = text.replace(/(\d)[,،٬](?=\d{3}(?!\d))/g, '$1');
    const unit = /(?:^|[^\d\/])(\d{1,13})(?: ?(میلیون|میلیارد|هزار))? ?(روز|ماه|سال|ساعت|هفته|ریال|تومان|درصد)(?![آ-ی])/g;
    for (const m of plain.matchAll(unit)) {
      if (warnings.size >= 20) break;
      const scale = m[2] === 'هزار' ? 1e3 : m[2] === 'میلیون' ? 1e6 : m[2] === 'میلیارد' ? 1e9 : 1;
      const n = Number(m[1]) * scale;
      // Calendar years ("سال ۱۴۰۳") and small counts like «۱ ماه» are not figures to verify.
      if (m[3] === 'سال' && n >= 1300 && n <= 1500) continue;
      if (n <= 1) continue;
      const ok = pool.has(String(n)) || (m[3] === 'تومان' && pool.has(String(n * 10)));
      if (!ok) warnings.add('رقم «' + fa(m[1] + (m[2] ? ' ' + m[2] : '') + ' ' + m[3]) + '» در منابع بازیابی‌شده پیدا نشد؛ مهلت یا مبلغ را با متن رسمی تطبیق دهید.');
      else if (m[3] === 'تومان' && !pool.has(String(n)))
        warnings.add('مبلغ «' + fa(m[1] + ' تومان') + '» در منابع به ریال آمده است؛ واحد پول را بررسی کنید.');
    }
    for (const m of plain.matchAll(/(?:^|[^\d\/])(1[34]\d\d)[\/.-](\d{1,2})[\/.-](\d{1,2})(?![\d\/])/g)) {
      if (warnings.size >= 20) break;
      const pad = x => x.padStart(2, '0');
      const ok = passages.some(body => {
        const b = body.replace(/(\d+)[\/.-](\d+)[\/.-](\d+)/g, (_, y, mo, d) => y + '/' + pad(mo) + '/' + pad(d));
        return b.indexOf(m[1] + '/' + pad(m[2]) + '/' + pad(m[3])) >= 0 || b.indexOf(pad(m[3]) + '/' + pad(m[2]) + '/' + m[1]) >= 0;
      });
      if (!ok) warnings.add('تاریخ «' + fa(m[1] + '/' + m[2] + '/' + m[3]) + '» در منابع بازیابی‌شده پیدا نشد.');
    }
  }
  const fa = s => s.replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);
  const repealedText = /^[ (\[]*(?:منسوخ|ملغی|ملغا|حذف شد|نسخ شد)/;

  // Presence in the retrieved set only, not support for an interpretation.
  window.citationReport = function (answer, src) {
    const found = new Set(), repealed = new Set();
    const passages = [], figures = [];
    function record(label, law) {
      found.add(label);
      if (law) found.add(label + ' ' + law);
    }
    for (const source of Array.isArray(src) ? src.slice(0, 64) : []) {
      const title = normalize(source?.title, 512);
      const body = normalize(source?.text, 16000);
      passages.push(body);
      figures.push(title, body);
      // Only the item label identifies the decision; the body can cite others.
      decisions(title.replace(/\d+ (?:تا|–|-) \d+/g, '…'), record);
      const law = lawName(title);
      // A cross-reference in an individual article is not a retrieved article.
      let numbered = false;
      scan(title, law, (label, name) => {
        numbered = true;
        record(label, name);
        if (repealedText.test(body)) repealed.add(name ? label + ' ' + name : label);
      });
      if (!numbered) scan(body, law, record);
    }
    const warnings = new Set();
    const text = normalize(answer, 32000);
    function check(label, law) {
      const key = law ? label + ' ' + law : label;
      if (warnings.size >= 20) return;
      if (!found.has(key)) warnings.add('ارجاع به «' + fa(key) + '» در منابع بازیابی‌شده پیدا نشد.');
      else if (repealed.has(key) || (!law && [...repealed].some(r => r.startsWith(label + ' '))))
        warnings.add('«' + fa(key) + '» در منبع بازیابی‌شده منسوخ یا حذف‌شده درج شده است؛ متن جایگزین یا قانون لاحق را بررسی کنید.');
    }
    scan(text, '', check);
    decisions(text, check);
    checkQuotes(text, passages, warnings);
    checkFigures(text, figures, warnings);
    return [...warnings];
  };
})();
