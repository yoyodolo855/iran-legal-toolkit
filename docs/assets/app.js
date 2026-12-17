/* جعبه‌ابزار حقوقی ایران — app.js: tabs, chat, court-fee calculator, editor, downloads. No build step. */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var FAd = window.FA;
  var DATA = new URL('data/', location.href).href;
  var REPO = 'https://github.com/yoyodolo855/iran-legal-toolkit';
  var RAW = REPO + '/raw/main/dist/';

  /* ---------------- helpers ---------------- */
  var store = {
    get: function (k, d) { try { var v = localStorage.getItem('ilt:' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem('ilt:' + k, JSON.stringify(v)); } catch (e) { /* storage full or blocked */ } }
  };
  var toastTimer;
  function toast(msg) {
    var t = $('#toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.hidden = true; }, 2600);
  }
  function el(tag, props, kids) {
    var e = document.createElement(tag);
    if (props) Object.keys(props).forEach(function (k) {
      if (k === 'text') e.textContent = props[k]; else if (k === 'class') e.className = props[k]; else e.setAttribute(k, props[k]);
    });
    (kids || []).forEach(function (c) { if (c != null) e.append(c); });
    return e;
  }
  function download(blob, name) {
    var a = el('a', { href: URL.createObjectURL(blob), download: name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
  }
  var cache = {};
  function getJson(path) {
    if (!cache[path]) cache[path] = fetch(DATA + path, { cache: 'force-cache' }).then(function (r) {
      if (!r.ok) throw new Error('دریافت ' + path + ' ناموفق بود'); return r.json();
    }).catch(function (e) { delete cache[path]; throw e; });
    return cache[path];
  }

  /* ---------------- tabs ---------------- */
  var TABS = ['chat', 'calc', 'edit', 'get'];
  var tabs = TABS.map(function (k) { return $('#t-' + k); });
  var thumb = $('.seg-thumb');
  function selectTab(i, focus, push) {
    tabs.forEach(function (t, j) {
      var on = i === j;
      t.setAttribute('aria-selected', on); t.tabIndex = on ? 0 : -1;
      $('#' + t.getAttribute('aria-controls')).hidden = !on;
    });
    // RTL: the thumb starts at the right edge; each next tab is one width to the left.
    thumb.style.transform = 'translateX(' + (-100 * i) + '%)';
    if (focus) tabs[i].focus();
    if (push !== false && location.hash !== '#' + TABS[i]) history.replaceState(null, '', '#' + TABS[i]);
    if (TABS[i] === 'chat' && !chatReady) initChat();
  }
  tabs.forEach(function (t, i) {
    t.addEventListener('click', function () { selectTab(i); });
    t.addEventListener('keydown', function (e) {
      var n = null;
      if (e.key === 'ArrowLeft') n = (i + 1) % tabs.length;       // RTL: left = next
      else if (e.key === 'ArrowRight') n = (i - 1 + tabs.length) % tabs.length;
      else if (e.key === 'Home') n = 0; else if (e.key === 'End') n = tabs.length - 1;
      if (n !== null) { e.preventDefault(); selectTab(n, true); }
    });
  });
  function fromHash() { var i = TABS.indexOf(location.hash.slice(1)); return i < 0 ? 0 : i; }
  window.addEventListener('hashchange', function () { selectTab(fromHash(), false, false); });

  /* ======================================================================
     ۱. گفت‌وگو (Puter, user-pays) + retrieval from docs/data
     ====================================================================== */
  var chatReady = false, manifest = null, guides = null, systemPrompt = '', convo = [];
  var ui = { model: $('#model'), send: $('#send'), q: $('#q'), log: $('#log'), status: $('#chat-status'), srcBox: $('#sources-box'), src: $('#sources') };

  var norm = function (s) {   // mirrors loose() in find_article.py
    return FAd.toEnDigits(FAd.fixChars(String(s || ''))).replace(/[\u064B-\u0652\u0654]/g, '').replace(/[\u200c\u200f\u200e\s]+/g, ' ').trim().toLowerCase();
  };
  var TOPICS = {
    'iran-family-law': ['مهریه', 'طلاق', 'حضانت', 'نفقه', 'ازدواج', 'جهیزیه', 'ملاقات فرزند', 'تمکین'],
    'iran-labor-law': ['کارگر', 'کارفرما', 'اخراج', 'سنوات', 'بیمه', 'اداره کار', 'عیدی', 'دستمزد', 'بیکاری'],
    'iran-property-lease': ['اجاره', 'مستاجر', 'موجر', 'تخلیه', 'ودیعه', 'رهن', 'شارژ', 'آپارتمان'],
    'iran-contracts-deeds': ['قرارداد', 'قولنامه', 'مبایعه', 'سند', 'چک', 'سفته', 'وکالت', 'پیش فروش'],
    'iran-criminal-procedure': ['بازداشت', 'جرم', 'شکایت کیفری', 'شکواییه', 'وثیقه', 'کلاهبرداری', 'دادسرا', 'مجازات', 'سرقت', 'توهین'],
    'iran-civil-litigation': ['دادخواست', 'تجدیدنظر', 'دادگاه', 'اجرای حکم', 'خسارت', 'مطالبه', 'ابلاغ', 'هزینه دادرسی', 'تصادف'],
    'iran-official-letters': ['نامه', 'اظهارنامه', 'درخواست اداری', 'لایحه']
  };
  var LAWWORDS = { cheque: ['چک'], family: ['مهریه', 'طلاق', 'حضانت', 'نفقه'], labor: ['کارگر', 'کارفرما', 'سنوات'], 'lease-1376': ['اجاره', 'مستاجر', 'تخلیه'], 'third-party-insurance': ['بیمه شخص ثالث', 'تصادف'], 'computer-crimes': ['اینترنت', 'هک', 'رایانه'], 'financial-judgments': ['اعسار', 'زندان بدهی'] };
  function topics(nq) {
    return Object.keys(TOPICS).filter(function (k) { return TOPICS[k].some(function (w) { return nq.indexOf(norm(w)) >= 0; }); });
  }
  async function loadBase() {
    if (manifest) return;
    var r = await Promise.all([getJson('manifest.json'), getJson('guides.json'),
      fetch(DATA + 'system-prompt.md', { cache: 'force-cache' }).then(function (x) { return x.ok ? x.text() : ''; })]);
    manifest = r[0]; guides = r[1]; systemPrompt = r[2];
  }
  async function retrieve(q) {
    await loadBase();
    var nq = norm(q), keys = topics(nq), hits = [];
    var tokens = nq.split(/[^\p{L}\p{N}]+/u).filter(function (t) { return t.length > 2; });
    var nums = []; nq.replace(/(?:ماده|مواد|اصل)\s*(?:ی|ٔ)?\s*(\d+)/g, function (m, n) { nums.push(n); return m; });
    // 1. guides of the matched topics (SKILL.md first, then the reference with most token hits)
    keys.slice(0, 2).forEach(function (k) {
      var paths = manifest.guides.filter(function (p) { return p.indexOf(k + '/') === 0; });
      var best = paths.map(function (p) {
        var t = norm(guides[p]); return { p: p, s: tokens.reduce(function (n, w) { return n + (t.indexOf(w) >= 0 ? 1 : 0); }, 0) + (/SKILL\.md$/.test(p) ? 0.5 : 0) };
      }).sort(function (a, b) { return b.s - a.s; })[0];
      if (best && guides[best.p]) hits.push({ title: 'راهنما: ' + best.p.replace(/\.md$/, ''), text: String(guides[best.p]).slice(0, 5000), url: REPO + '/blob/main/plugins/iran-legal-toolkit/skills/' + best.p });
    });
    if (/هزینه.?(?:ی )?دادرسی|تعرفه|کارمزد/.test(nq)) ['iran-legal-core/references/court-fees-1405.md', 'iran-legal-core/references/fees-1405.md'].forEach(function (p) {
      if (guides[p]) hits.push({ title: 'راهنما: ' + p.replace(/\.md$/, ''), text: String(guides[p]).slice(0, 4500), url: REPO + '/blob/main/plugins/iran-legal-toolkit/skills/' + p });
    });
    // 2. laws: title in question, key words, or topic default
    var defaults = { 'iran-family-law': 'family', 'iran-labor-law': 'labor', 'iran-property-lease': 'lease-1376', 'iran-contracts-deeds': 'civil', 'iran-criminal-procedure': 'cpc', 'iran-civil-litigation': 'civil-procedure' };
    var laws = manifest.laws.map(function (l) {
      var title = norm(l.title).replace(/\s*\(.*?\)\s*/g, ' ').trim(), s = 0;
      if (title && nq.indexOf(title) >= 0) s += 20 + title.length / 10;
      else { var tw = title.split(' ').filter(function (w) { return w.length > 2 && ['قانون', 'مصوب', 'اصلاحی'].indexOf(w) < 0; }); var m = tw.filter(function (w) { return tokens.indexOf(w) >= 0; }).length; if (tw.length && m === tw.length) s += 8; else s += m; }
      if (keys.some(function (k) { return defaults[k] === l.key; })) s += 3;
      if ((LAWWORDS[l.key] || []).some(function (w) { return nq.indexOf(w) >= 0; })) s += 6;
      return { law: l, s: s };
    }).filter(function (x) { return x.s >= 3; }).sort(function (a, b) { return b.s - a.s; }).slice(0, 2).map(function (x) { return x.law; });
    if (!laws.length && nums.length) laws = manifest.laws.filter(function (l) { return l.key === 'civil'; });
    for (var i = 0; i < laws.length; i++) {
      var law = laws[i], d = await getJson('laws/' + law.key + '.json'), arts = d.articles || [], picked = [];
      if (nums.length) picked = arts.filter(function (a) { var lab = norm(a[0]).replace(/[^\p{N}]/gu, ' ').trim().split(' ')[0]; return nums.indexOf(lab) >= 0 && !/تبصره/.test(a[0]); });
      if (!picked.length) {
        var words = tokens.concat(LAWWORDS[law.key] || []);
        var scored = arts.map(function (a) { var t = norm(a[1]); return { a: a, s: words.reduce(function (n, w) { return n + (t.indexOf(w) >= 0 ? 1 : 0); }, 0) }; }).sort(function (a, b) { return b.s - a.s; });
        var need = scored.some(function (x) { return x.s >= 2; }) ? 2 : 1;
        picked = scored.filter(function (x) { return x.s >= need; }).slice(0, 3).map(function (x) { return x.a; });
      }
      picked.slice(0, 3).forEach(function (a) { hits.push({ title: law.title + ' — ' + a[0], text: String(a[1]).slice(0, 3500), url: DATA + 'laws/' + law.key + '.json' }); });
    }
    return hits.slice(0, 7);
  }
  function addMsg(role, text) {
    var m = el('div', { class: 'msg ' + role }, [el('p', { text: text })]);
    ui.log.append(m); ui.log.scrollTop = ui.log.scrollHeight; return m;
  }
  function showSources(src) {
    ui.src.replaceChildren.apply(ui.src, src.map(function (s) { return el('li', null, [el('a', { href: s.url, target: '_blank', rel: 'noopener', text: s.title })]); }));
    ui.srcBox.hidden = !src.length;
  }
  function modelId(m) { return typeof m === 'string' ? m : (m.id || m.name || m.model || m.slug); }
  async function loadModels() {
    ui.status.textContent = 'در حال دریافت فهرست مدل‌ها از Puter…';
    if (!window.puter || !puter.ai || !puter.ai.listModels) throw new Error('کتابخانهٔ Puter بارگیری نشد. اتصال اینترنت یا مسدودکنندهٔ تبلیغات را بررسی کنید.');
    var raw = await puter.ai.listModels(), list = Array.isArray(raw) ? raw : (raw.models || raw.data || []);
    var usable = list.filter(modelId), free = usable.filter(function (m) { var c = m.costs || {}; return /:free$/.test(modelId(m)) || (c.input === 0 && c.output === 0); });
    var rest = usable.filter(function (m) { return free.indexOf(m) < 0; }), chosen = free.concat(rest).slice(0, 120), saved = store.get('model');
    var groups = [[free, 'هزینهٔ اعلامی صفر (سهمیهٔ Puter همچنان اعمال می‌شود)'], [rest, 'مدل‌های دیگر (از سهمیهٔ حساب شما کم می‌کند)']];
    ui.model.replaceChildren.apply(ui.model, groups.filter(function (g) { return g[0].length; }).map(function (g) {
      return el('optgroup', { label: g[1] }, g[0].filter(function (m) { return chosen.indexOf(m) >= 0; }).map(function (m) { return el('option', { value: modelId(m), text: modelId(m) }); }));
    }));
    if (saved && chosen.some(function (m) { return modelId(m) === saved; })) ui.model.value = saved;
    ui.model.disabled = ui.send.disabled = !chosen.length;
    ui.status.textContent = chosen.length ? chosen.length.toLocaleString('fa-IR') + ' مدل آماده است. برای ارسال، Puter از شما می‌خواهد وارد شوید.' : 'مدلی از Puter دریافت نشد.';
  }
  function initChat() {
    chatReady = true;
    loadModels().catch(function (e) { ui.status.textContent = e.message; chatReady = false; });
  }
  async function send(e) {
    e.preventDefault();
    var q = ui.q.value.trim();
    if (!q) return;
    if (!window.puter || !puter.ai || !puter.ai.chat) { toast('Puter در دسترس نیست'); return; }
    ui.q.value = ''; addMsg('user', q);
    var bot = addMsg('bot typing', 'در حال یافتن متن قانون'), p = bot.firstChild;
    ui.send.disabled = true;
    try {
      var src = await retrieve(q); showSources(src);
      p.textContent = 'در حال نوشتن پاسخ';
      var ctx = src.length ? src.map(function (s, i) { return '[' + (i + 1) + '] ' + s.title + '\n' + s.text; }).join('\n\n') : '(منبعی پیدا نشد)';
      var system = (systemPrompt || 'تو دستیار اطلاعات عمومی حقوق ایران هستی، نه وکیل.') +
        '\n\nقواعد این صفحه: فقط به فارسی پاسخ بده. فقط بر پایهٔ منابع زیر حرف بزن و برای هر حکم شمارهٔ منبع [n] و نام قانون و ماده را بیاور. اگر منابع کافی نیست، صریح بگو و حدس نزن. پاسخ اطلاعات عمومی است، نه مشاورهٔ وکالتی.\n\nمنابع بازیابی‌شده:\n' + ctx;
      var stream = await puter.ai.chat([{ role: 'system', content: system }].concat(convo.slice(-8), [{ role: 'user', content: q }]), { model: ui.model.value, stream: true });
      var answer = '';
      if (stream && typeof stream[Symbol.asyncIterator] === 'function') {
        for await (var chunk of stream) {
          if (chunk && chunk.type === 'error') throw new Error(chunk.message || 'خطای مدل');
          answer += (chunk && (chunk.text || (chunk.delta && chunk.delta.text))) || '';
          if (answer) { bot.classList.remove('typing'); p.textContent = answer; ui.log.scrollTop = ui.log.scrollHeight; }
        }
      } else answer = String((stream && stream.message && stream.message.content) || stream || '');
      bot.classList.remove('typing');
      p.textContent = answer || 'پاسخی دریافت نشد. مدل دیگری را امتحان کنید.';
      convo.push({ role: 'user', content: q }, { role: 'assistant', content: answer });
      ui.status.textContent = src.length ? 'پاسخ آماده شد. پیش از استفاده، متن منابع را خودتان ببینید.' : 'منبعی پیدا نشد؛ به پاسخ بدون منبع اعتماد نکنید.';
    } catch (err) {
      bot.className = 'msg bot err';
      p.textContent = 'خطا: ' + ((err && (err.message || (err.error && err.error.message))) || 'پاسخ دریافت نشد') + '\nاگر وارد Puter نشده‌اید یا سهمیه‌تان تمام شده، ورود را کامل کنید یا مدل دیگری انتخاب کنید.';
      ui.status.textContent = 'درخواست ناموفق بود.';
    } finally { ui.send.disabled = false; ui.q.focus(); }
  }
  $('#chat-form').addEventListener('submit', send);
  ui.q.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!ui.send.disabled) $('#chat-form').requestSubmit(); } });
  ui.q.addEventListener('input', function () { ui.q.style.height = 'auto'; ui.q.style.height = Math.min(200, ui.q.scrollHeight) + 'px'; });
  ui.model.addEventListener('change', function () { store.set('model', ui.model.value); });
  $('#models-reload').addEventListener('click', function () { loadModels().catch(function (e) { ui.status.textContent = e.message; }); });
  $('#chat-clear').addEventListener('click', function () {
    convo = []; ui.log.replaceChildren(); showSources([]);
    addMsg('bot', 'گفت‌وگوی تازه. چیزی از گفت‌وگوی قبلی نگه داشته نشد.');
  });

  /* ======================================================================
     ۲. هزینهٔ دادرسی ۱۴۰۵ — court-fees-1405.md + fees-1405.md (rial)
     ====================================================================== */
  var OFFICE = { file: 1445600, extra: 132050 };
  var calc = { kind: $('#c-kind'), amount: $('#c-amount'), unit: $('#c-unit'), office: $('#c-office'), extra: $('#c-extra') };
  var ONES = ['', 'یک', 'دو', 'سه', 'چهار', 'پنج', 'شش', 'هفت', 'هشت', 'نه'], TEENS = ['ده', 'یازده', 'دوازده', 'سیزده', 'چهارده', 'پانزده', 'شانزده', 'هفده', 'هجده', 'نوزده'],
    TENS = ['', '', 'بیست', 'سی', 'چهل', 'پنجاه', 'شصت', 'هفتاد', 'هشتاد', 'نود'], HUND = ['', 'یکصد', 'دویست', 'سیصد', 'چهارصد', 'پانصد', 'ششصد', 'هفتصد', 'هشتصد', 'نهصد'],
    SCALE = ['', 'هزار', 'میلیون', 'میلیارد', 'هزار میلیارد'];
  function words3(n) {
    var h = Math.floor(n / 100), r = n % 100, out = [];
    if (h) out.push(HUND[h]);
    if (r >= 10 && r < 20) out.push(TEENS[r - 10]); else { if (r >= 20) out.push(TENS[Math.floor(r / 10)]); if (r % 10) out.push(ONES[r % 10]); }
    return out.join(' و ');
  }
  function toWords(n) {
    n = Math.floor(n); if (!n) return 'صفر'; var parts = [], i = 0;
    while (n > 0 && i < SCALE.length) { var c = n % 1000; if (c) parts.unshift(words3(c) + (SCALE[i] ? ' ' + SCALE[i] : '')); n = Math.floor(n / 1000); i++; }
    return parts.join(' و ');
  }
  function parseAmount(s) { var d = FAd.toEnDigits(s).replace(/[^\d]/g, ''); return d ? Number(d.slice(0, 16)) : 0; }
  function stage() { var r = $('input[name=stage]:checked'); return r ? r.value : 'first'; }
  var KIND = {
    money: { stages: ['first', 'appeal', 'cassation'], amount: 'ارزش خواسته' },
    property: { stages: ['first', 'appeal', 'cassation'], amount: 'ارزش معاملاتی ملک' },
    unknown: { stages: [], amount: null }, nonmoney: { stages: [], amount: null },
    criminal: { stages: ['first', 'appeal'], amount: null }, cheque: { stages: [], amount: 'مبلغ چک' }, admin: { stages: ['first', 'appeal'], amount: null }
  };
  function courtFee(kind, st, amt) {
    var pct, basis = 'بند ۱۲ مادهٔ ۳ قانون وصول برخی از درآمدهای دولت، با نرخ‌های قانون بودجهٔ ۱۴۰۵ (ردیف ۱۴۰۱۰۱).';
    if (kind === 'money' || kind === 'property') {
      pct = st === 'appeal' ? 4.5 : st === 'cassation' ? 5.5 : amt > 200000000 ? 3.5 : 2.5;
      return { fee: Math.round(amt * pct / 100), label: 'هزینهٔ دادرسی (' + FAd.toFaDigits(String(pct).replace('.', '٫')) + ' درصد)',
        basis: basis + (kind === 'property' ? ' در دعوای ملکی هزینه بر پایهٔ ارزش معاملاتی منطقه حساب می‌شود، نه بهایی که خواهان می‌نویسد.' : '') + (st === 'first' ? ' نرخ پلکانی نیست: بالای ۲۰۰ میلیون ریال، ۳٫۵ درصد بر کل خواسته.' : '') };
    }
    if (kind === 'unknown') return { fee: 1500000, label: 'هزینهٔ دادرسی (مقطوع)', basis: 'دعوای مالی که قیمت خواسته هنگام تقدیم دادخواست معلوم نیست؛ قانون بودجهٔ ۱۴۰۵. پس از تعیین بها، مابه‌التفاوت گرفته می‌شود.' };
    if (kind === 'nonmoney') return { fee: 400000, max: 1800000, label: 'هزینهٔ دادرسی (بسته به نوع دعوا)', basis: 'دعوای غیرمالی، تأمین دلیل و تأمین خواسته: ۴۰۰٬۰۰۰ تا ۱٬۸۰۰٬۰۰۰ ریال طبق بخشنامهٔ رئیس قوهٔ قضاییه؛ قانون بودجهٔ ۱۴۰۵.' };
    if (kind === 'criminal') return st === 'appeal' ? { fee: 300000, label: 'تجدیدنظر از حکم کیفری', basis: 'قانون بودجهٔ ۱۴۰۵، امور کیفری.' }
      : { fee: 100000, label: 'تقدیم شکایت کیفری', basis: 'قانون بودجهٔ ۱۴۰۵. ناتوان مالی به تشخیص دادستان یا رئیس حوزه معاف است.' };
    if (kind === 'cheque') {
      var f = amt > 0 ? 60000 : 0;
      if (amt > 1000000) f += 300000;
      if (amt > 10000000) f += 400000;
      if (amt > 100000000) f += Math.round((amt - 100000000) / 1000);
      return { fee: f, label: 'شکایت کیفری چک بلامحل (پلکانی)', basis: 'تا یک میلیون ریال ۶۰٬۰۰۰؛ مازاد تا ده میلیون ۳۰۰٬۰۰۰؛ مازاد تا صد میلیون ۴۰۰٬۰۰۰؛ مازاد بر صد میلیون یک در هزار. قانون بودجهٔ ۱۴۰۵.' };
    }
    if (kind === 'admin') return st === 'appeal' ? { fee: 400000, label: 'تجدیدنظر در دیوان عدالت اداری', basis: 'قانون بودجهٔ ۱۴۰۵.' } : { fee: 200000, label: 'دادخواست به شعب دیوان عدالت اداری', basis: 'قانون بودجهٔ ۱۴۰۵.' };
  }
  function line(label, v, muted) { return el('li', muted ? { class: 'muted' } : null, [el('span', { text: label }), el('span', { text: v })]); }
  function runCalc() {
    var kind = KIND[calc.kind.value] ? calc.kind.value : 'money', k = KIND[kind];
    var stages = k.stages; $('#f-stage').hidden = !stages.length;
    $$('input[name=stage]').forEach(function (r) { r.parentNode.hidden = stages.indexOf(r.value) < 0; });
    if (stages.length && stages.indexOf(stage()) < 0) $('input[name=stage][value=first]').checked = true;
    $('#f-amount').hidden = !k.amount; if (k.amount) $('#l-amount').textContent = k.amount;
    var raw = parseAmount(calc.amount.value), amt = calc.unit.value === 'toman' ? raw * 10 : raw;
    $('#c-words').textContent = raw ? toWords(raw) + (calc.unit.value === 'toman' ? ' تومان' : ' ریال') + (calc.unit.value === 'toman' ? ' (' + FAd.group(amt) + ' ریال)' : '') : '';
    var extra = Math.max(0, Math.min(200, parseInt(FAd.toEnDigits(calc.extra.value), 10) || 0));
    $('#f-extra').hidden = !calc.office.checked;
    var lines = $('#r-lines');
    if (k.amount && !amt) {
      $('#r-total').textContent = '—'; $('#r-toman').textContent = k.amount + ' را وارد کنید.';
      lines.replaceChildren(); $('#r-basis').textContent = ''; return;
    }
    var c = courtFee(kind, stage(), amt), office = calc.office.checked ? OFFICE.file + extra * OFFICE.extra : 0;
    var total = c.fee + office, max = c.max ? c.max + office : 0;
    $('#r-total').textContent = (max ? FAd.group(total) + ' تا ' + FAd.group(max) : FAd.group(total)) + ' ریال';
    $('#r-toman').textContent = 'برابر ' + (max ? FAd.group(total / 10) + ' تا ' + FAd.group(max / 10) : FAd.group(total / 10)) + ' تومان';
    var L = [line(c.label, c.max ? FAd.group(c.fee) + ' تا ' + FAd.group(c.max) : FAd.group(c.fee))];
    if (calc.office.checked) {
      L.push(line('کارمزد ثبت در دفتر خدمات', FAd.group(OFFICE.file)));
      if (extra) L.push(line('نفر یا صفحهٔ اضافه (' + FAd.toFaDigits(extra) + ' × ' + FAd.group(OFFICE.extra) + ')', FAd.group(extra * OFFICE.extra)));
      L.push(line('اگر متن را آماده نبرید، کارمزد تدوین', '+ ' + FAd.group(2814750), true));
    }
    lines.replaceChildren.apply(lines, L);
    $('#r-basis').textContent = 'مستند: ' + c.basis + (calc.office.checked ? ' کارمزد دفتر: تعرفهٔ مصوب ۱۴۰۵ دفاتر خدمات الکترونیک قضایی.' : '');
    store.set('calc', { kind: kind, stage: stage(), amount: calc.amount.value, unit: calc.unit.value, office: calc.office.checked, extra: extra });
  }
  calc.amount.addEventListener('input', function () {
    var n = parseAmount(calc.amount.value), pos = calc.amount.value.length - calc.amount.selectionStart;
    calc.amount.value = n ? FAd.group(n) : '';
    var p = Math.max(0, calc.amount.value.length - pos); calc.amount.setSelectionRange(p, p);
  });
  $('#calc-form').addEventListener('input', runCalc);
  $('#calc-form').addEventListener('change', runCalc);
  $('#calc-form').addEventListener('submit', function (e) { e.preventDefault(); });
  (function restoreCalc() {
    var s = store.get('calc'); if (!s) return;
    if (KIND[s.kind]) calc.kind.value = s.kind;
    var r = $('input[name=stage][value="' + s.stage + '"]'); if (r) r.checked = true;
    calc.amount.value = s.amount || ''; calc.unit.value = s.unit === 'toman' ? 'toman' : 'rial';
    calc.office.checked = s.office !== false; calc.extra.value = s.extra || 0;
  })();
  runCalc();

  /* ======================================================================
     ۳. ویرایشگر — contenteditable + درست‌نویسی + docx
     ====================================================================== */
  var doc = $('#doc'), eStatus = $('#e-status'), saveTimer, fileName = store.get('docName', 'سند');
  function stats() {
    var t = doc.innerText.trim(), w = t ? t.split(/\s+/).length : 0;
    return FAd.toFaDigits(w) + ' واژه · ' + FAd.toFaDigits(t.replace(/\s/g, '').length) + ' نویسه';
  }
  function setStatus(msg) { eStatus.textContent = (msg ? msg + ' · ' : '') + stats(); }
  function autosave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () { store.set('doc', doc.innerHTML); setStatus('ذخیره شد در همین مرورگر'); }, 600);
  }
  // keep only the structure the exporter understands
  var ALLOWED = { P: 1, H1: 1, H2: 1, H3: 1, UL: 1, OL: 1, LI: 1, B: 1, STRONG: 1, I: 1, EM: 1, U: 1, BR: 1, DIV: 1 };
  function sanitize(root) {
    $$('*', root).reverse().forEach(function (n) {
      if (!ALLOWED[n.tagName]) { if (/^(SCRIPT|STYLE|IFRAME|OBJECT|IMG|SVG|META|LINK)$/.test(n.tagName)) n.remove(); else n.replaceWith.apply(n, Array.prototype.slice.call(n.childNodes)); return; }
      Array.prototype.slice.call(n.attributes).forEach(function (a) { n.removeAttribute(a.name); });
    });
    return root;
  }
  doc.innerHTML = '';
  var saved = store.get('doc');
  if (saved) { var tmp = document.createElement('div'); tmp.innerHTML = saved; doc.append.apply(doc, Array.prototype.slice.call(sanitize(tmp).childNodes)); }
  setStatus(saved ? 'سند قبلی بازیابی شد' : '');
  try { document.execCommand('defaultParagraphSeparator', false, 'p'); } catch (e) { /* older browsers */ }

  function exec(cmd, val) { doc.focus(); document.execCommand(cmd, false, val); autosave(); syncTools(); }
  $$('.ico[data-cmd]').forEach(function (b) {
    b.addEventListener('mousedown', function (e) { e.preventDefault(); });
    b.addEventListener('click', function () { exec(b.dataset.cmd); });
  });
  $('#e-block').addEventListener('change', function (e) { exec('formatBlock', '<' + e.target.value + '>'); });
  function insertZwnj() { doc.focus(); document.execCommand('insertText', false, '\u200c'); }
  $('[data-zwnj]').addEventListener('mousedown', function (e) { e.preventDefault(); });
  $('[data-zwnj]').addEventListener('click', insertZwnj);
  function syncTools() {
    $$('.ico[data-cmd]').forEach(function (b) { var on = false; try { on = document.queryCommandState(b.dataset.cmd); } catch (e) { /* */ } b.setAttribute('aria-pressed', on); b.style.background = on ? 'var(--accent-soft)' : ''; });
    var s = getSelection(); if (!s.rangeCount || !doc.contains(s.anchorNode)) return;
    var n = s.anchorNode.nodeType === 1 ? s.anchorNode : s.anchorNode.parentNode;
    while (n && n !== doc && !/^(P|H1|H2|H3|LI|DIV)$/.test(n.tagName)) n = n.parentNode;
    $('#e-block').value = n && /^H[1-3]$/.test(n.tagName) ? n.tagName.toLowerCase() : 'p';
  }
  document.addEventListener('selectionchange', function () { if (doc.contains(document.activeElement) || document.activeElement === doc) syncTools(); });
  doc.addEventListener('keydown', function (e) {
    if (e.key === ' ' && e.shiftKey) { e.preventDefault(); insertZwnj(); }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); saveDocx(); }
  });
  doc.addEventListener('input', autosave);
  doc.addEventListener('paste', function (e) {
    e.preventDefault();
    var text = (e.clipboardData || window.clipboardData).getData('text/plain');
    var html = text.split(/\r?\n/).map(function (l) { return '<p>' + (l.replace(/&/g, '&amp;').replace(/</g, '&lt;') || '<br>') + '</p>'; }).join('');
    document.execCommand(text.indexOf('\n') < 0 ? 'insertText' : 'insertHTML', false, text.indexOf('\n') < 0 ? text : html);
  });

  // cleanup: each block's text nodes, rules applied per node so formatting survives
  $('#e-fix').addEventListener('click', function () {
    var walker = document.createTreeWalker(doc, NodeFilter.SHOW_TEXT), n, changed = 0, opts = { hashv: $('#e-hashv').checked };
    var nodes = []; while ((n = walker.nextNode())) nodes.push(n);
    nodes.forEach(function (t) { var v = FAd.cleanup(t.nodeValue, opts); if (v !== t.nodeValue) { t.nodeValue = v; changed++; } });
    autosave();
    setStatus(changed ? FAd.toFaDigits(changed) + ' بخش درست شد' : 'ایرادی پیدا نشد');
    toast(changed ? 'درست‌نویسی انجام شد' : 'متن ایراد آشکاری نداشت');
  });

  // DOM <-> blocks
  function runsOf(node, fmt, out) {
    Array.prototype.forEach.call(node.childNodes, function (c) {
      if (c.nodeType === 3) { if (c.nodeValue) out.push({ text: c.nodeValue.replace(/\s*\n\s*/g, ' '), b: fmt.b, i: fmt.i, u: fmt.u }); return; }
      if (c.nodeType !== 1) return;
      if (c.tagName === 'BR') { out.push({ text: '\n', b: fmt.b, i: fmt.i, u: fmt.u }); return; }
      var cs = c.style || {};
      runsOf(c, { b: fmt.b || /^(B|STRONG)$/.test(c.tagName) || cs.fontWeight === 'bold' || Number(cs.fontWeight) >= 600, i: fmt.i || /^(I|EM)$/.test(c.tagName) || cs.fontStyle === 'italic', u: fmt.u || c.tagName === 'U' || /underline/.test(cs.textDecoration || '') }, out);
    });
    return out;
  }
  function trimRuns(r) { while (r.length && r[r.length - 1].text === '\n') r.pop(); return r; }
  function toBlocks() {
    var blocks = [], listId = 0, loose = [];
    function flush() { if (loose.length) { blocks.push({ type: 'p', runs: trimRuns(loose) }); loose = []; } }
    Array.prototype.forEach.call(doc.childNodes, function (n) {
      if (n.nodeType === 3 || (n.nodeType === 1 && /^(B|STRONG|I|EM|U|BR|SPAN)$/.test(n.tagName))) { var w = document.createElement('span'); w.append(n.cloneNode(true)); runsOf(w, {}, loose); return; }
      if (n.nodeType !== 1) return;
      flush();
      if (n.tagName === 'UL' || n.tagName === 'OL') { listId++; $$(':scope > li', n).forEach(function (li) { blocks.push({ type: 'li', list: n.tagName.toLowerCase(), listId: listId, runs: trimRuns(runsOf(li, {}, [])) }); }); return; }
      var type = /^H[1-3]$/.test(n.tagName) ? n.tagName.toLowerCase() : 'p';
      blocks.push({ type: type, runs: trimRuns(runsOf(n, {}, [])) });
    });
    flush();
    return blocks;
  }
  function fromBlocks(blocks) {
    var frag = document.createDocumentFragment(), list = null, listKey = '';
    blocks.forEach(function (b) {
      var holder;
      if (b.type === 'li') {
        var key = b.list + b.listId;
        if (!list || key !== listKey) { list = el(b.list); listKey = key; frag.append(list); }
        holder = el('li'); list.append(holder);
      } else { list = null; holder = el(b.type); frag.append(holder); }
      b.runs.forEach(function (r) {
        var parts = r.text.split('\n');
        parts.forEach(function (t, i) {
          if (i) holder.append(el('br'));
          if (!t) return;
          var node = document.createTextNode(t);
          if (r.u) { var u = el('u'); u.append(node); node = u; }
          if (r.i) { var it = el('i'); it.append(node); node = it; }
          if (r.b) { var bb = el('b'); bb.append(node); node = bb; }
          holder.append(node);
        });
      });
      if (!holder.childNodes.length) holder.append(el('br'));
    });
    doc.replaceChildren(frag);
  }
  function plainText() { return toBlocks().map(function (b) { return (b.type === 'li' ? (b.list === 'ol' ? '- ' : '• ') : '') + b.runs.map(function (r) { return r.text; }).join(''); }).join('\n'); }
  function baseName() { return String(fileName || 'سند').replace(/\.(docx|txt|md)$/i, '').replace(/[\\/:*?"<>|]+/g, '-').slice(0, 80) || 'سند'; }
  function saveDocx() {
    var blocks = toBlocks();
    if (!blocks.some(function (b) { return b.runs.length; })) { toast('سند خالی است'); return; }
    download(DOCX.build(blocks, baseName()), baseName() + '.docx'); setStatus('فایل ورد ساخته شد');
  }
  $('#e-docx').addEventListener('click', saveDocx);
  $('#e-txt').addEventListener('click', function () { download(new Blob(['\ufeff' + plainText()], { type: 'text/plain;charset=utf-8' }), baseName() + '.txt'); });
  $('#e-copy').addEventListener('click', function () {
    var t = plainText();
    (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { toast('متن کپی شد'); }, function () {
      var r = document.createRange(); r.selectNodeContents(doc); var s = getSelection(); s.removeAllRanges(); s.addRange(r); document.execCommand('copy'); s.removeAllRanges(); toast('متن کپی شد');
    });
  });
  $('#e-new').addEventListener('click', function () {
    if (doc.innerText.trim() && !confirm('سند فعلی پاک شود؟ پیش از آن می‌توانید فایل ورد آن را بگیرید.')) return;
    doc.replaceChildren(); fileName = 'سند'; store.set('docName', fileName); autosave(); doc.focus();
  });
  $('#e-open').addEventListener('change', async function (e) {
    var f = e.target.files && e.target.files[0]; e.target.value = '';
    if (!f) return;
    if (f.size > 15 * 1024 * 1024) { toast('فایل بزرگ‌تر از ۱۵ مگابایت است'); return; }
    setStatus('در حال باز کردن…');
    try {
      if (/\.docx$/i.test(f.name)) fromBlocks(await DOCX.read(await f.arrayBuffer()));
      else { var text = await f.text(); fromBlocks(text.replace(/^\ufeff/, '').split(/\r?\n/).map(function (l) { var h = /^(#{1,3})\s+(.*)$/.exec(l); return h ? { type: 'h' + h[1].length, runs: [{ text: h[2] }] } : { type: 'p', runs: l ? [{ text: l }] : [] }; })); }
      fileName = f.name; store.set('docName', fileName); autosave();
      setStatus('«' + f.name + '» باز شد'); toast('فایل باز شد');
    } catch (err) { setStatus(''); toast(err.message || 'باز کردن فایل ناموفق بود'); }
  });

  /* ======================================================================
     ۴. دانلود پلاگین — INSTALL.md
     ====================================================================== */
  var F = {
    skill: { href: RAW + 'iran-legal-toolkit-skill.zip', text: 'اسکیل کامل (ZIP)' },
    lite: { href: RAW + 'iran-legal-toolkit-skill-lite.zip', text: 'اسکیل سبک (ZIP)' },
    portable: { href: RAW + 'iran-legal-toolkit-portable.md', text: 'فایل قابل حمل کامل' },
    litemd: { href: RAW + 'iran-legal-toolkit-lite.md', text: 'فایل قابل حمل سبک' },
    plugin: { href: RAW + 'iran-legal-toolkit.plugin', text: 'پلاگین Claude' },
    mcp: { href: REPO + '/blob/main/plugins/iran-legal-toolkit/mcp/README.md', text: 'راهنمای سرور MCP' }
  };
  var PROVIDERS = [
    { n: 'Claude', ab: 'C', c: '#c96442', k: 'claude anthropic کلود', tag: 'اسکیل کامل · وب، رومیزی و موبایل', files: ['skill', 'plugin'],
      steps: ['فایل ZIP را دانلود کنید و <b>باز نکنید</b>.', 'در Claude به <code>Settings ← Customize ← Skills</code> بروید و Upload را بزنید.', 'اسکیل را روشن کنید و در گفت‌وگوی تازه بپرسید.'] },
    { n: 'Claude Code', ab: '>_', c: '#3d3929', k: 'claude code anthropic cli', tag: 'از بازارچهٔ پلاگین', files: [],
      steps: ['در Claude Code بنویسید: <code>/plugin marketplace add yoyodolo855/iran-legal-toolkit</code>', 'سپس: <code>/plugin install iran-legal-toolkit@iran-legal-free</code>'] },
    { n: 'Gemini', ab: 'G', c: '#1a73e8', k: 'gemini google جمینای گوگل', tag: 'اسکیل کامل · فقط نسخهٔ وب', files: ['skill', 'lite'],
      steps: ['ZIP کامل را دانلود و <b>باز (Extract)</b> کنید.', 'در Gemini وب به <code>Settings ← Skills ← Upload</code> بروید.', 'پوشهٔ <code>iran-legal-toolkit</code> را بارگذاری کنید. Gemini Enterprise: ZIP سبک.'] },
    { n: 'ChatGPT', ab: 'GPT', c: '#10a37f', k: 'chatgpt openai چت جی پی تی', tag: 'طرح کاری: اسکیل · رایگان/Plus: Project', files: ['skill', 'portable'],
      steps: ['Business و Enterprise: <code>Plugins ← Skills ← Upload</code> و ZIP کامل.', 'رایگان، Plus و Pro: یک Project بسازید.', 'دستور سیستمی ابتدای فایل قابل حمل را در Instructions و خود فایل را در Files بگذارید.'] },
    { n: 'Grok', ab: 'X', c: '#111111', k: 'grok xai گروک', tag: 'اسکیل کامل اگر بخش Skills فعال باشد', files: ['skill', 'portable'],
      steps: ['در grok.com بخش Skills را باز کنید و ZIP کامل را بدهید.', 'اگر Skills ندارید، فایل قابل حمل را در گفت‌وگو پیوست کنید.'] },
    { n: 'Perplexity', ab: 'P', c: '#20808d', k: 'perplexity پرپلکسیتی', tag: 'اسکیل در طرح‌های پولی', files: ['skill', 'portable'],
      steps: ['در Perplexity Computer به <code>Skills ← Upload</code> بروید و ZIP کامل را بدهید.', 'در طرح رایگان فایل قابل حمل را پیوست کنید.'] },
    { n: 'Mistral Vibe', ab: 'M', c: '#fa520f', k: 'mistral le chat vibe میسترال', tag: 'اسکیل کامل · حالت Work', files: ['skill'],
      steps: ['در chat.mistral.ai حالت Work و بخش Skills را باز کنید.', 'ZIP کامل را بارگذاری کنید. Vibe CLI: پوشهٔ باز شده را در <code>~/.vibe/skills/</code> بگذارید.'] },
    { n: 'Microsoft Copilot', ab: 'Co', c: '#0f6cbd', k: 'copilot microsoft کوپایلت مایکروسافت', tag: 'حساب کاری: اسکیل · رایگان: فایل سبک', files: ['skill', 'litemd'],
      steps: ['Microsoft 365: پوشهٔ باز شده را در OneDrive در <code>Documents/Cowork/skills/</code> بگذارید.', 'Copilot Studio: <code>Build ← Skills ← Upload a skill</code>.', 'Copilot رایگان: فایل قابل حمل سبک را پیوست کنید.'] },
    { n: 'DeepSeek', ab: 'DS', c: '#4d6bfe', k: 'deepseek دیپ سیک', tag: 'فایل قابل حمل', files: ['portable', 'litemd'],
      steps: ['فایل قابل حمل کامل را دانلود کنید.', 'در گفت‌وگوی تازه پیوست کنید و بنویسید: «طبق این فایل عمل کن.»', 'هر گفت‌وگوی تازه، فایل را دوباره پیوست کنید.'] },
    { n: 'Qwen', ab: 'Q', c: '#615ced', k: 'qwen alibaba کوئن', tag: 'Qwen Code: اسکیل · Qwen Chat: فایل', files: ['skill', 'portable'],
      steps: ['Qwen Code: پوشهٔ باز شده را در <code>~/.qwen/skills/</code> بگذارید.', 'QwenWork: بخش Skills و ZIP کامل.', 'Qwen Chat وب: فایل قابل حمل را پیوست کنید.'] },
    { n: 'Meta AI', ab: 'Me', c: '#0866ff', k: 'meta ai llama متا', tag: 'فایل قابل حمل سبک', files: ['litemd'],
      steps: ['فایل قابل حمل سبک (حدود ۸۰ کیلوبایت) را دانلود کنید.', 'در گفت‌وگوی تازه پیوست کنید و بنویسید: «طبق این فایل عمل کن.»'] },
    { n: 'Kimi', ab: 'K', c: '#1f1f1f', k: 'kimi moonshot کیمی', tag: 'فایل قابل حمل', files: ['portable'],
      steps: ['فایل قابل حمل کامل را دانلود کنید.', 'در گفت‌وگوی تازه پیوست کنید و بنویسید: «طبق این فایل عمل کن.»'] },
    { n: 'ابزارهای برنامه‌نویسی', ab: '</>', c: '#5b5b66', k: 'codex cursor gemini cli kiro vscode github copilot agents', tag: 'Codex، Cursor، Gemini CLI، Kiro، VS Code', files: ['skill', 'mcp'],
      steps: ['ZIP کامل را باز کنید.', 'پوشهٔ <code>iran-legal-toolkit</code> را در پوشهٔ اسکیل ابزار بگذارید، مثلاً <code>~/.codex/skills/</code> یا <code>.agents/skills/</code>.', 'برای دقت بیشتر سرور MCP را هم وصل کنید.'] },
    { n: 'مدل‌های محلی', ab: 'MCP', c: '#2f6f4f', k: 'ollama lm studio jan local mcp claude desktop محلی', tag: 'Ollama، LM Studio، Jan، Claude Desktop', files: ['mcp', 'litemd'],
      steps: ['سرور MCP را طبق راهنما نصب کنید (LM Studio: <code>Edit mcp.json</code> · Jan: <code>Settings ← MCP Servers</code>).', 'مدلی با tool calling انتخاب کنید (Qwen3 یا Llama 3.1 به بالا).', 'بدون MCP: فایل سبک را در System Prompt بگذارید (حداقل ۶۴ هزار توکن).'] }
  ];
  // steps contain only the static markup above (b, code); nothing user-supplied reaches innerHTML.
  function renderProviders(q) {
    var nq = norm(q), box = $('#providers');
    var list = PROVIDERS.filter(function (p) { return !nq || norm(p.n + ' ' + p.k + ' ' + p.tag).indexOf(nq) >= 0; });
    box.replaceChildren.apply(box, list.length ? list.map(function (p) {
      var ol = el('ol'); ol.innerHTML = p.steps.map(function (s) { return '<li>' + s + '</li>'; }).join('');
      return el('article', { class: 'prov card' }, [
        el('div', { class: 'prov-head' }, [el('span', { class: 'logo', style: 'background:' + p.c, 'aria-hidden': 'true', text: p.ab }), el('div', null, [el('h3', { text: p.n }), el('span', { class: 'tag', text: p.tag })])]),
        ol,
        p.files.length ? el('div', { class: 'row' }, p.files.map(function (k, i) { return el('a', { class: 'btn ' + (i ? 'ghost' : 'primary'), href: F[k].href, rel: 'noopener', text: F[k].text }); })) : null
      ]);
    }) : [el('p', { class: 'empty', text: 'پیدا نشد. اگر هوش مصنوعی شما بخش Skills دارد، اسکیل کامل؛ اگر ندارد، فایل قابل حمل را بردارید.' })]);
  }
  $('#g-search').addEventListener('input', function (e) { renderProviders(e.target.value); });
  renderProviders('');

  /* ---------------- boot ---------------- */
  getJson('manifest.json').then(function (m) {
    $('#ver').textContent = 'نسخهٔ ' + FAd.toFaDigits(m.version || '') + ' · ' + FAd.toFaDigits((m.laws || []).length) + ' قانون';
  }).catch(function () { /* offline: footer stays short */ });
  selectTab(fromHash(), false, false);
})();
