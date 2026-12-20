(function () {
  'use strict';

  function normalize(s) {
    return String(s || '').normalize('NFC').toLowerCase()
      .replace(/[۰-۹٠-٩]/g, d => String(d.charCodeAt(0) & 15))
      .replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/[أإآ]/g, 'ا')
      .replace(/[ۀة]/g, 'ه').replace(/[ـ\u064b-\u065f\u0670\u200e\u200f]/g, '')
      .replace(/[\s\u200c\u200d]+/g, ' ').trim();
  }

  // Whole terms only: never match کار inside کارگر or strip a negation.
  const synonyms = new Map();
  for (const group of [
    'مهر مهریه صداق', 'زوج شوهر', 'ثمن بها', 'مشتری خریدار',
    'بایع فروشنده', 'اجرت مزد دستمزد', 'موجر اجارهدهنده',
    'مستاجر اجارهگیرنده', 'دین بدهی', 'مدیون بدهکار', 'داین طلبکار',
    'اولاد فرزند', 'وکیل وکلا', 'املاک ملک', 'اسناد سند',
    'شکایت شکواییه', 'رای ارا', 'حبس زندان', 'سرقت دزدی',
    'اموال مال', 'اشخاص شخص', 'شروط شرط', 'عقد عقود قرارداد توافق',
    'تعهدات تعهد', 'منافع منفعت', 'وظایف وظیفه', 'هزینه مخارج',
    'اسیب خسارت زیان ضرر', 'پایان خاتمه انقضا انقضاء', 'اغاز شروع',
    'سال سالانه', 'ضروری لازم', 'مجبور اکراه',
    'استفاده انتفاع استعمال', 'دستگیری بازداشت دستگیر',
    'تلف اتلاف', 'شیفت نوبت', 'کالا مبیع کالای', 'فروش بیع',
    'شنود استراقسمع', 'پیش قبل', 'استرداد مسترد',
    'مکالمه مکالمات', 'امضا امضاء', 'دعوای دعاوی دعوی دعوا',
    'اشتباه اشتباها اشتباهی', 'مصلحت صلاح', 'تصرف تصرفات',
    'استخدام گماردن بکارگیری', 'تشریفات ترتیب'
  ]) {
    const terms = group.split(' ');
    for (const term of terms) synonyms.set(normalize(term), terms[0]);
  }
  const stop = new Set(('و یا از به با در که را این ان برای است می ها های هایی قانون ماده مواد چه چگونه دارد ' +
    'ایا چرا چطور کجا کیست چیست کدام چند اگر من وقتی توانم شود کند توان').split(' '));

  // Limit suffix removal to known nouns rather than stemming arbitrary words.
  const nouns = new Set(('شخص مخارج هزینه قیمت مبلغ طلب بدهی سند قرارداد دادخواست ' +
    'شکایت درخواست پرونده وکیل موکل تلفن مهریه ساعت وظیفه مال مالک کارگر').split(' '));

  // Match attached Persian plurals like their spaced and ZWNJ forms.
  function canonical(term) {
    const base = term.replace(/^(\p{Script=Arabic}{3,}?)ها(?:یی|ی)?$/u, '$1');
    const stem = base.replace(/(?:مان|تان|شان|م|ت|ش|ی)$/, '');
    if (nouns.has(stem)) return synonyms.get(stem) || stem;
    return synonyms.get(base) || base;
  }

  function tokens(value) {
    const s = normalize(value).replace(/از بین (?:ببر|برد|می بر)[^ ]*/g, 'تلف').replace(/خود به خود|خودبه خود/g, 'قهرا').replace(/تمام (?:شدن|شود|شده|می شود)/g, 'انقضا').replace(/در نظر (?:بگیر|گرفت)[^ ]*/g, 'مراعات').replace(/[%٪]/g, ' درصد ')
      .replace(/اجاره (دهنده|گیرنده)/g, 'اجاره$1')
      .replace(/(^|[^\p{L}\p{N}])استراق سمع(?![\p{L}\p{N}])/gu, '$1استراقسمع')
      .replace(/(^|[^\p{L}\p{N}])پس (?:بگیر(?:م|ی|د|یم|ید|ند)?|گرفت(?:م|ی|یم|ید|ند|ن)?)(?![\p{L}\p{N}])/gu, '$1استرداد')
      .replace(/اجرت المثل/g, 'اجرتالمثل').replace(/حق الوکاله/g, 'حقالوکاله');
    return (s.match(/[\p{L}\p{N}]+/gu) || []).filter(t => !stop.has(t))
      .map(canonical);
  }

  function rank(arts, words) {
    const terms = new Set(tokens(Array.isArray(words) ? words.join(' ') : words));
    if (!terms.size || !Array.isArray(arts) || !arts.length) return [];
    const df = new Map();
    let total = 0;
    const docs = arts.map((article, index) => {
      const body = tokens(article[1]);
      total += body.length;
      const tf = new Map();
      for (const t of body) if (terms.has(t)) tf.set(t, (tf.get(t) || 0) + 1);
      for (const t of tf.keys()) df.set(t, (df.get(t) || 0) + 1);
      return { article, index, tf, length: body.length };
    });
    const avg = total / docs.length || 1, k1 = 1.2, b = 0.75;
    for (const doc of docs) {
      doc.score = 0;
      const penalty = k1 * (1 - b + b * doc.length / avg);
      for (const [t, count] of doc.tf) {
        const n = df.get(t);
        const idf = Math.log1p((docs.length - n + 0.5) / (n + 0.5));
        doc.score += idf * count * (k1 + 1) / (count + penalty);
      }
    }
    return docs.filter(d => d.score > 0).sort((a, b) => b.score - a.score || a.index - b.index)
      .slice(0, 3).map(d => d.article);
  }

  const aliases = {
    civil: ['ق.م'],
    'civil-procedure': ['قانون آیین دادرسی مدنی', 'آیین دادرسی مدنی', 'ق.آ.د.م'],
    cpc: ['آیین دادرسی کیفری', 'ق.آ.د.ک'],
    ipc: ['ق.م.ا'], tazirat: ['قانون تعزیرات', 'تعزیرات'],
    cheque: ['قانون چک'], constitution: ['قانون اساسی'],
    'financial-judgments': ['قانون اجرای محکومیت‌های مالی']
  };

  function names(law) {
    const title = normalize(law.title);
    const base = title.replace(/\s*\([^)]*\)$/, '');
    const result = [title, ...(aliases[law.key] || [])];
    // The three tenancy statutes cannot be identified without a year.
    if (/^lease-\d+$/.test(law.key)) {
      const year = law.key.slice(6);
      result.push(base + ' ' + year, base + ' مصوب ' + year);
    } else result.push(base);
    return new Set(result.map(normalize));
  }

  function parseNumbers(s) {
    const match = /^(ماده|مواد|اصل|اصول)\s*(.+)$/.exec(s);
    if (!match) return null;
    const prefix = match[1].startsWith('ا') ? 'اصل ' : 'ماده ';
    const parts = match[2].split(/\s*[,،]\s*|\s+و\s+/);
    const labels = new Set();
    for (let part of parts) {
      if (part.startsWith(prefix)) part = part.slice(prefix.length);
      if (!/^[1-9]\d*( مکرر)?$/.test(part)) return null;
      labels.add(prefix + part);
    }
    return [...labels];
  }

  async function lookup(q, manifest, getJson) {
    const query = normalize(q).replace(/[؟?!.]+$/, '').trim()
      .replace(/^(?:متن |لطفا |کامل )+/, '').replace(/ (?:چیست|را بنویس|را بیاور)$/, '');
    const matches = [];
    // Consume the entire citation, not a title substring inside another law.
    for (const law of manifest?.laws || []) {
      for (const name of names(law)) {
        let ref;
        if (query.endsWith(' ' + name)) ref = query.slice(0, -name.length).trim();
        else if (query.startsWith(name + ' ')) ref = query.slice(name.length).trim();
        else continue;
        const labels = parseNumbers(ref);
        if (labels) matches.push({ law, labels });
      }
    }
    if (matches.length !== 1) return [];
    const { law, labels } = matches[0];
    const path = 'laws/' + law.key + '.json';
    const data = await getJson(path);
    const byLabel = new Map();
    for (const article of data?.articles || []) {
      const label = normalize(article[0]).replace(/^(ماده|اصل)(?=\d)/, '$1 ');
      byLabel.set(label, byLabel.has(label) ? null : article);
    }
    const hits = [];
    for (const label of labels) {
      const row = byLabel.get(label);
      if (!row || !row[1]) return [];
      hits.push({ title: law.title + ' — ' + row[0], text: row[1], url: 'data/' + path });
    }
    return hits;
  }

  window.LegalSearch = { rank, lookup, tokens };
})();
