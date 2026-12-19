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

  // Presence in the retrieved set only, not support for an interpretation.
  window.citationReport = function (answer, src) {
    const found = new Set();
    const passages = [];
    function record(label, law) {
      found.add(label);
      if (law) found.add(label + ' ' + law);
    }
    for (const source of Array.isArray(src) ? src.slice(0, 64) : []) {
      const title = normalize(source?.title, 512);
      const body = normalize(source?.text, 16000);
      passages.push(body);
      // Only the item label identifies the decision; the body can cite others.
      decisions(title.replace(/\d+ (?:تا|–|-) \d+/g, '…'), record);
      const law = lawName(title);
      // A cross-reference in an individual article is not a retrieved article.
      let numbered = false;
      scan(title, law, (label, name) => {
        numbered = true;
        record(label, name);
      });
      if (!numbered) scan(body, law, record);
    }
    const warnings = new Set();
    const text = normalize(answer, 32000);
    function check(label, law) {
      const key = law ? label + ' ' + law : label;
      if (!found.has(key) && warnings.size < 20) {
        const display = key.replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);
        warnings.add('ارجاع به «' + display + '» در منابع بازیابی‌شده پیدا نشد.');
      }
    }
    scan(text, '', check);
    decisions(text, check);
    checkQuotes(text, passages, warnings);
    return [...warnings];
  };
})();
