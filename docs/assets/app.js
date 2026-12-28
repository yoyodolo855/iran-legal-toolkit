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
    set: function (k, v) { try { localStorage.setItem('ilt:' + k, JSON.stringify(v)); return true; } catch (e) { return false; } }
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
  // manifest.json is always revalidated (cheap ETag check); every other data file is keyed by
  // the manifest version, so a new release never reuses an old cached copy.
  function fetchData(path, opts) {
    return fetch(DATA + path, opts).then(function (r) {
      if (!r.ok) throw new Error('دریافت ' + path + ' ناموفق بود'); return r;
    });
  }
  function dataVersion() {
    return getJson('manifest.json').then(function (m) { return encodeURIComponent(m.version || ''); }, function () { return ''; });
  }
  function getJson(path) {
    if (!cache[path]) cache[path] = (path === 'manifest.json'
      ? fetchData(path, { cache: 'no-cache' })
      : dataVersion().then(function (v) { return fetchData(path + (v ? '?v=' + v : ''), { cache: v ? 'force-cache' : 'no-cache' }); })
    ).then(function (r) { return r.json(); }).catch(function (e) { delete cache[path]; throw e; });
    return cache[path];
  }

  /* ---------------- Analytics: d8a.tech (open-source, GA4-compatible; no Google tags) ----------------
     Off until a property ID is set in index.html (meta[name=d8a-property]). Uses d8a's first-party
     cookies (_d8a) for visit counting. Page views are sent per tab because
     the tracker does not detect SPA navigation. Chat events carry the model name only, never the question. */
  var D8A_ID = (($('meta[name="d8a-property"]') || {}).content || '').trim();
  // Tests and offline copies switch analytics off with <meta name="d8a-test" content="off">; every request
  // from this page to a third party must then be one the code under test makes on purpose.
  if (D8A_ID && (($('meta[name="d8a-test"]') || {}).content || '').trim() === 'off') D8A_ID = '';
  function track(name, params) { if (D8A_ID && window.d8a) d8a('event', name, params || {}); }
  if (/^[A-Za-z0-9-]{8,64}$/.test(D8A_ID)) {
    window.d8aLayer = window.d8aLayer || [];
    window.d8a = window.d8a || function () { d8aLayer.push(arguments); };
    d8a('js', new Date());
    d8a('config', D8A_ID, { server_container_url: 'https://global.t.d8a.tech/' + D8A_ID + '/d/c', send_page_view: false, site_search_enabled: false });
    document.head.append(el('script', { src: 'https://global.t.d8a.tech/d/wtx.min.js', async: '' }));
    var anNote = $('#analytics-note'); if (anNote) anNote.hidden = false;
  } else D8A_ID = '';
  function pageView(tab) { track('page_view', { page_title: document.title + ' — ' + tab, page_location: location.href.split('#')[0] + '#' + tab, page_path: location.pathname + '#' + tab }); }

  /* ---------------- tabs ---------------- */
  var TABS = ['chat', 'calc', 'edit', 'get', 'calendar'];
  var tabs = TABS.map(function (k) { return $('#t-' + k); });
  var thumb = $('.seg-thumb'), lastTab = null, calendarReady = false, shownTab = -1;
  var sunEditorInstance, starting;
  function asset(name) {
    return new Promise(function (resolve, reject) {
      var url = 'assets/vendor/suneditor/' + name;
      var tag = name.endsWith('.css') ? el('link', { rel: 'stylesheet', href: url }) : el('script', { src: url });
      tag.onload = resolve;
      tag.onerror = function () { tag.remove(); reject(new Error(name)); };
      document.head.append(tag);
    });
  }
  async function initSunEditor() {
    if (starting || sunEditorInstance) return;
    starting = true;
    var host = el('div'), target = el('textarea');
    try {
      await Promise.all([asset('suneditor.min.css'), asset('suneditor.min.js'), asset('lang-fa.js')]);
      var fallback = doc;
      fallback.after(host);
      host.append(target);
      host.hidden = true;
      var editor = window.SUNEDITOR.create(target, {
        plugins: window.SUNEDITOR.plugins, lang: window.SUNEDITOR_LANG.fa,
        textDirection: 'rtl', height: '58vh', minHeight: '360px',
        value: fallback.innerHTML,
        buttonList: [['undo', 'redo'], ['blockStyle', 'font', 'fontSize'],
          ['bold', 'underline', 'italic', 'strike', 'fontColor', 'backgroundColor'],
          ['align', 'list', 'outdent', 'indent', 'dir', 'lineHeight'],
          ['link', 'image', 'table', 'finder', 'removeFormat', 'fullScreen']],
        image: { createFileInput: true, createUrlInput: false, uploadUrl: '',
          acceptedFormats: 'image/png,image/jpeg,image/gif,image/webp', uploadSingleSizeLimit: 5242880 },
        events: {
          onload: function () {
            var surface = editor.$.frameContext.get('wysiwyg');
            if (!surface) return;
            host.hidden = false;
            editor.$.html.set(fallback.innerHTML || '<p><br></p>');
            doc = surface;
            doc.dir = 'rtl';
            doc.setAttribute('aria-label', 'متن سند');
            doc.classList.add('legal-paper');
            fallback.hidden = true;
            fallback.replaceChildren();
            $('#p-edit').classList.add('rich');
            sunEditorInstance = editor;
            setStatus('ویرایشگر فارسی آماده است');
          },
          onChange: function () { if (sunEditorInstance) autosave(); },
          onImageUploadBefore: function (event) {
            var info = event.info;
            return !info.url && !!info.files.length && Array.from(info.files).every(function (file) {
              return /^image\/(png|jpeg|gif|webp)$/.test(file.type) && file.size <= 5242880;
            });
          }
        }
      });
    } catch (err) {
      host.remove(); starting = false;
      toast('ویرایشگر پیشرفته بارگیری نشد؛ ویرایش ساده فعال است');
    }
  }
  function selectTab(i, focus, push) {
    // A repeated selection (the same hash set again) does not reload a tab's content.
    if (i === shownTab) { tabs[i].focus(); return; }
    shownTab = i;
    tabs.forEach(function (t, j) {
      var on = i === j;
      t.setAttribute('aria-selected', on); t.tabIndex = on ? 0 : -1;
      $('#' + t.getAttribute('aria-controls')).hidden = !on;
    });
    // RTL: the thumb starts at the right edge; each next tab is one width to the left.
    thumb.style.transform = 'translateX(' + (-100 * i) + '%)';
    if (focus) tabs[i].focus();
    openTab(i, push !== false);
    if (TABS[i] === 'chat' && !chatReady) initChat();
    if (TABS[i] === 'edit') initSunEditor();
    if (TABS[i] === 'calendar' && !calendarReady) initCalendar();
    if (lastTab !== TABS[i]) { lastTab = TABS[i]; pageView(TABS[i]); }
  }
  var LABEL = { chat: 'گفت‌وگو', calc: 'هزینهٔ دادرسی', edit: 'ویرایشگر', get: 'دانلود پلاگین', calendar: 'تقویم' };
  // One URL per tool: ?tool=fee (and the old #calc) both land on the same tab. The query form is what the
  // sitemap lists, so a search result opens the right tool without depending on a fragment.
  function openTab(i, write) {
    var slug = TOOL_SLUG[TABS[i]] || TABS[i], query = '?tool=' + slug;
    var atHome = location.protocol !== 'file:' && /\/(index\.html)?$/.test(location.pathname);
    if (write) {
      try {
        if (atHome && location.search !== query && history.replaceState) history.replaceState(null, '', query + location.hash);
        else if (location.hash !== '#' + TABS[i]) history.replaceState(null, '', '#' + TABS[i]);
      } catch (_) { /* a file:// page may refuse history changes */ }
    }
    document.title = TITLES[TABS[i]] || (LABEL[TABS[i]] + ' | جعبه‌ابزار حقوقی ایران');
  }
  var TOOL_SLUG = { calc: 'fee', edit: 'editor', get: 'install', calendar: 'calendar' };
  // Same titles as the sitemap sections; the home page's own title is in the HTML.
  var TITLES = {
    chat: 'جعبه‌ابزار حقوقی ایران | پرسش حقوقی رایگان، هزینهٔ دادرسی ۱۴۰۵ و متن قانون',
    calc: 'هزینهٔ دادرسی ۱۴۰۵ و برآورد دیه | جعبه‌ابزار حقوقی ایران',
    edit: 'ویرایشگر متن حقوقی و فایل ورد فارسی | جعبه‌ابزار حقوقی ایران',
    get: 'دانلود و نصب پلاگین حقوقی برای هوش مصنوعی | جعبه‌ابزار حقوقی ایران',
    calendar: 'تقویم شمسی ۱۴۰۵ و تبدیل تاریخ (میلادی، قمری) | جعبه‌ابزار حقوقی ایران'
  };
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
  function fromHash() {
    var bySlug = { fee: 'calc', editor: 'edit', install: 'get', calendar: 'calendar', chat: 'chat', calc: 'calc', edit: 'edit', get: 'get' };
    var tool = (new URLSearchParams(location.search)).get('tool');
    if (tool && bySlug[tool]) return TABS.indexOf(bySlug[tool]);
    var i = TABS.indexOf(location.hash.slice(1));
    return i < 0 ? 0 : i;
  }

  /* تقویم: pure date logic in calendar.js, the 3D view in calendar-tab.js, lunar holidays in data/calendar.json */
  function initCalendar() {
    calendarReady = true;
    var box = $('#calendar');
    if (!window.CalendarTab || !box) return;
    try {
      window.CalendarTab.mount(box);
    } catch (err) {
      // A date engine failure must not leave an empty tab.
      box.textContent = 'تقویم بارگذاری نشد؛ صفحه را دوباره باز کنید.';
      return;
    }
    getJson('calendar.json').then(function (data) {
      if (data && window.CalendarTab.setLunar(data)) window.CalendarTab.refresh();
    }).catch(function () { /* the fixed solar holidays still work; lunar ones need the data file */ });
  }
  window.addEventListener('hashchange', function () { selectTab(fromHash(), false, false); });

  /* ======================================================================
     ۱. گفت‌وگو: the plugin live (system prompt + iran-legal-core + retrieval from docs/data); Kilo keyless by default, Puter optional
     ====================================================================== */
  var chatReady = false, manifest = null, guides = null, systemPrompt = '', convo = [];
  var ui = { model: $('#model'), send: $('#send'), q: $('#q'), log: $('#log'), status: $('#chat-status') };

  var norm = function (s) {   // mirrors loose() in find_article.py
    return FAd.toEnDigits(FAd.fixChars(String(s || ''))).replace(/[\u064B-\u0652\u0654]/g, '').replace(/[\u200c\u200f\u200e\s]+/g, ' ').trim().toLowerCase();
  };
  var TOPICS = {
    'iran-family-law': ['مهریه', 'طلاق', 'حضانت', 'نفقه', 'ازدواج', 'جهیزیه', 'ملاقات فرزند', 'تمکین'],
    'iran-labor-law': ['کارگر', 'کارفرما', 'اخراج', 'سنوات', 'بیمه', 'اداره کار', 'عیدی', 'دستمزد', 'بیکاری'],
    'iran-property-lease': ['اجاره', 'مستاجر', 'موجر', 'تخلیه', 'ودیعه', 'رهن', 'شارژ', 'آپارتمان'],
    'iran-contracts-deeds': ['قرارداد', 'قولنامه', 'مبایعه', 'سند', 'چک', 'سفته', 'وکالت', 'پیش فروش'],
    'iran-criminal-procedure': ['بازداشت', 'جرم', 'شکایت کیفری', 'شکواییه', 'وثیقه', 'کلاهبرداری', 'دادسرا', 'مجازات', 'سرقت', 'توهین'],
    'iran-civil-litigation': ['داوری', 'رای داور', 'رأی داور', 'دادخواست', 'تجدیدنظر', 'دادگاه', 'اجرای حکم', 'خسارت', 'مطالبه', 'ابلاغ', 'هزینه دادرسی', 'تصادف'],
    'iran-official-letters': ['نامه', 'اظهارنامه', 'درخواست اداری', 'لایحه']
  };
  var LAWWORDS = { cheque: ['چک'], family: ['مهریه', 'طلاق', 'حضانت', 'نفقه'], labor: ['کارگر', 'کارفرما', 'سنوات'], 'lease-1376': ['اجاره', 'مستاجر', 'تخلیه'], 'third-party-insurance': ['بیمه شخص ثالث', 'تصادف'], 'computer-crimes': ['اینترنت', 'هک', 'رایانه'], 'financial-judgments': ['اعسار', 'زندان بدهی'] };
  function topics(nq) {
    return Object.keys(TOPICS).filter(function (k) { return TOPICS[k].some(function (w) { return nq.indexOf(norm(w)) >= 0; }); });
  }
  var routerP;
  function router() {
    if (!window.LocalBank || !window.LocalBank.router) return Promise.resolve(null);
    if (!routerP) routerP = getJson('route.json').then(window.LocalBank.router).catch(function () { routerP = null; return null; });
    return routerP;
  }
  async function loadBase() {
    if (manifest) return;
    var r = await Promise.all([getJson('manifest.json'), getJson('guides.json'),
      dataVersion().then(function (v) { return fetch(DATA + 'system-prompt.md?v=' + v, { cache: 'force-cache' }); }).then(function (x) { return x.ok ? x.text() : ''; }, function () { return ''; })]);
    manifest = r[0]; guides = r[1]; systemPrompt = r[2];
  }
  var STOP = ['است', 'چند', 'چه', 'چطور', 'چگونه', 'آیا', 'برای', 'این', 'آن', 'از', 'که', 'را', 'با', 'در', 'به', 'می', 'هست', 'باید', 'کنم', 'کند', 'کرد', 'شود', 'دارد', 'دارم', 'یک', 'هم', 'تا', 'اگر', 'من', 'ما'];
  function freq(t, words) { return words.reduce(function (n, w) { return n + Math.min(5, t.split(w).length - 1); }, 0); }
  // The paragraphs of a guide that best match the question, in document order, within max chars.
  function passage(text, words, max) {
    text = String(text || ''); if (text.length <= max) return text;
    var paras = text.split(/\n{2,}/), head = paras[0].slice(0, 400);
    var ranked = paras.map(function (p, i) { return { i: i, p: p, s: freq(norm(p), words) }; }).filter(function (x) { return x.i && x.s; }).sort(function (a, b) { return b.s - a.s; });
    var keep = [], size = head.length;
    for (var k = 0; k < ranked.length; k++) { if (size + ranked[k].p.length > max) continue; keep.push(ranked[k]); size += ranked[k].p.length + 2; }
    if (!keep.length) return text.slice(0, max);
    return [head].concat(keep.sort(function (a, b) { return a.i - b.i; }).map(function (x) { return x.p; })).join('\n\n');
  }
  // Some records include the following chapter heading or a separate source note.
  function articleBody(text) {
    return text.split(/\n(?:#{1,6} |> یادداشت منبع)/)[0].trim() || text;
  }
  async function retrieve(q) {
    await loadBase();
    var exact = await window.LegalSearch.lookup(q, manifest, getJson);
    exact.forEach(function (s) { s.text = articleBody(s.text); });
    retrieve.exact = exact.length > 0;
    if (exact.length) return exact.map(function (s) { s.url = new URL(s.url, location.href).href; return s; });
    var nq = norm(q), keys = topics(nq), hits = [];
    var tokens = nq.split(/[^\p{L}\p{N}]+/u).filter(function (t) { return t.length > 2 && STOP.indexOf(t) < 0; });
    var nums = []; nq.replace(/(?:ماده|مواد|اصل)\s*(?:ی|ٔ)?\s*(\d+)/g, function (m, n) { nums.push(n); return m; });
    if (!nums.length) nq.replace(/(?:قانون|بند)\s*(\d{1,3})(?!\d)/g, function (m, n) { nums.push(n); return m; });
    var opNo = (nq.match(/\d{1,2}\/\d{4}\/\d{1,5}/) || [])[0];
    if (opNo) nums = [opNo];
    else nq.replace(/(?:رای|رأی|نظریه)[^\d]{0,25}?(\d{2,4})(?![\d/])/g, function (m, n) { if (nums.indexOf(n) < 0) nums.push(n); return m; });
    // 1. guides: the topic's best reference (term frequency), plus the deadline/fee tables when asked.
    //    Only the paragraphs that match the question are sent, so the right part fits.
    var addGuide = function (p) {
      if (!guides[p] || hits.some(function (h) { return h.path === p; })) return;
      hits.push({ path: p, title: 'راهنما: ' + p.replace(/\.md$/, ''), text: passage(guides[p], tokens, 3000), url: REPO + '/blob/main/plugins/iran-legal-toolkit/skills/' + p });
    };
    if (/مهلت|ظرف چند|چند روز|چه مدت|تا کی|مرور زمان/.test(nq)) addGuide('iran-legal-core/references/deadlines.md');
    if (/هزینه.?(?:ی )?دادرسی|تعرفه|کارمزد/.test(nq)) ['iran-legal-core/references/court-fees-1405.md', 'iran-legal-core/references/fees-1405.md'].forEach(addGuide);
    keys.slice(0, 2).forEach(function (k) {
      var best = manifest.guides.filter(function (p) { return p.indexOf(k + '/') === 0; }).map(function (p) {
        return { p: p, s: freq(norm(guides[p]), tokens) / Math.sqrt(String(guides[p]).length / 1000 + 1) + (/SKILL\.md$/.test(p) ? 0.5 : 0) };
      }).sort(function (a, b) { return b.s - a.s; })[0];
      if (best) addGuide(best.p);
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
    // Staged routing: when the keyword rules find fewer than two laws, ask the outline map
    // (route.json, no article text) which laws are likely, then load only those files.
    var routed = [];
    if (laws.length < 2 && !nums.length) {
      var route = await router();
      if (route) route(q, 3).forEach(function (r) {
        if (laws.length >= 2 || laws.some(function (l) { return l.key === r.key; })) return;
        var l = manifest.laws.find(function (x) { return x.key === r.key; });
        if (l) { laws.push(l); routed.push(l.key); }
      });
    }
    retrieve.routed = routed;
    // Do not assume an unspecified article belongs to the Civil Code.
    for (var i = 0; i < laws.length; i++) {
      var law = laws[i], d = await getJson('laws/' + law.key + '.json'), arts = d.articles || [], picked = [];
      // Domestic arbitration: grounds, deadline including exceptions, and late filing.
      if (!nums.length && law.key === 'civil-procedure' && /داور/.test(nq) &&
          /ابطال|باطل|بطلان|اعتراض|مهلت/.test(nq) && !/بین الملل|خارجی/.test(nq)) {
        picked = arts.filter(function (a) { return /^ماده\s*(489|490|492)$/.test(norm(a[0])); });
      }
      if (nums.length) picked = arts.filter(function (a) { var lab = norm(a[0]).replace(/[^\p{N}]/gu, ' ').trim().split(' ')[0]; return nums.indexOf(lab) >= 0 && !/تبصره/.test(a[0]); });
      if (!picked.length && !nums.length) {
        picked = window.LegalSearch.rank(arts, tokens);
      }
      picked.slice(0, 3).forEach(function (a) { hits.push({ title: law.title + ' — ' + a[0], text: String(a[1]).slice(0, 2200), url: DATA + 'laws/' + law.key + '.json' }); });
    }
    // 3. rulings and collections (Awqaf laws, farmland use, unification rulings, advisory opinions, ...)
    (await searchRulings(nq, tokens, nums, laws.length)).forEach(function (h) { hits.push(h); });
    return hits.slice(0, 6);
  }
  // Words that point a question at a collection. Matched on the normalised question.
  var RULEWORDS = [
    [/^awqaf/, ['اوقاف', 'وقف', 'موقوفه', 'موقوفات', 'متولی', 'حج', 'بقاع متبرکه', 'رقبات', 'امور خیریه']],
    [/^farmland/, ['کاربری', 'زراعی', 'باغ', 'اراضی کشاورزی']],
    [/^supreme-court/, ['وحدت رویه', 'دیوان عالی']],
    [/^advisory/, ['نظریه مشورتی', 'نظر مشورتی', 'اداره کل حقوقی', 'استعلام']],
    [/^administrative-court/, ['دیوان عدالت', 'تامین اجتماعی']],
    [/^guardian/, ['شورای نگهبان', 'نظر تفسیری']]
  ];
  var ruleCache = {};
  async function ruleItems(key) {
    if (!ruleCache[key]) {
      var d = await getJson('rulings/' + key + '.json');
      ruleCache[key] = { ocr: /ocr/i.test(key + ' ' + d.title) || /بازخوانی نوری/.test(d.head || ''), items: (d.articles || []).map(function (a) { return { label: a[0], raw: String(a[1]), n: norm(a[1]) }; }) };
    }
    return ruleCache[key];
  }
  function ruleKeys(nq) {
    return manifest.rulings.map(function (r) {
      var rw = RULEWORDS.filter(function (x) { return x[0].test(r.key); })[0], s = 0;
      if (rw) rw[1].forEach(function (w) { if (nq.indexOf(norm(w)) >= 0) s += 3; });
      return { r: r, s: s };
    }).filter(function (x) { return x.s >= 3; }).sort(function (a, b) { return b.s - a.s; }).slice(0, 3);
  }
  // Optional: rows from the local whole-bank index that the topic routing above missed.
  // Built in the browser; the question is not sent anywhere for this step.
  async function addBank(q, src, p) {
    if (!window.LocalBank || !window.LocalBank.load) return src;
    try {
      var bank = await window.LocalBank.load(function (i, n) { p.textContent = 'نمایه‌سازی محلی کل بانک: ' + i.toLocaleString('fa-IR') + ' از ' + n.toLocaleString('fa-IR'); });
      var seen = {}, out = src.slice();
      src.forEach(function (s) { seen[norm(s.title)] = 1; });
      bank.query(q, 4).forEach(function (h) {
        var title = h.title + ' — ' + h.label;
        if (seen[norm(title)] || out.length >= 8) return;
        seen[norm(title)] = 1;
        out.push({ title: 'جست‌وجوی کل بانک: ' + title, text: String(h.body).slice(0, 1600), url: DATA + h.path });
      });
      return out;
    } catch (x) { return src; }
  }
  async function searchRulings(nq, tokens, nums, lawHits) {
    var keys = ruleKeys(nq), out = [];
    if (nums.length && /رای|رأی|نظریه|\d\/\d{4}\//.test(nq)) {
      for (var j = 0; j < keys.length; j++) {
        var rr = keys[j].r, cc = await ruleItems(rr.key);
        cc.items.forEach(function (it) {
          var lab = norm(it.label).replace(/\(.*?\)/g, ' ');
          if (nums.some(function (n) { return n.indexOf('/') > 0 ? lab.indexOf(n) >= 0 : new RegExp('(^|[^\\d/])' + n + '([^\\d/]|$)').test(lab); }))
            out.push({ title: rr.title + ' — ' + it.label, text: (cc.ocr ? '[متن OCR از کتاب اسکن‌شده؛ ممکن است چند واژه یا رقم اشتباه خوانده شده باشد]\n' : '') + it.raw.slice(0, 3500), url: REPO + '/blob/main/plugins/iran-legal-toolkit/skills/iran-law-texts/rulings/' + rr.key + '.md' });
        });
      }
      if (out.length) return out.slice(0, 3);
    }
    for (var i = 0; i < keys.length; i++) {
      var r = keys[i].r, c = await ruleItems(r.key), found = [];
      var url = REPO + '/blob/main/plugins/iran-legal-toolkit/skills/iran-law-texts/rulings/' + r.key + '.md';
      if (nums.length) {
        // "ماده ۷" inside long collection pages: window around each match, ranked by nearby question words
        var firstDef = true;
        c.items.forEach(function (it) {
          var re = /(?:ماده|اصل)\s*(\d+)/g, m;
          while ((m = re.exec(it.n))) {
            if (nums.indexOf(m[1]) < 0) continue;
            var a = Math.max(0, m.index - 250), win = it.n.slice(a, m.index + 1800);
            var ctx = it.n.slice(Math.max(0, m.index - 3000), m.index + 600);
            var defn = /^(?:ماده|اصل)\s*\d+\s*[:\-–ـ.]/.test(it.n.slice(m.index, m.index + 14));
            var bonus = defn ? (firstDef ? 8 : 4) : 0; if (defn) firstDef = false;
            found.push({ label: it.label, text: win, s: Math.min(6, freq(ctx, tokens)) + bonus });
          }
        });
      }
      if (!found.length) found = c.items.map(function (it) { return { label: it.label, text: passage(it.raw, tokens, 2500), s: freq(it.n, tokens) / Math.sqrt(it.n.length / 2000 + 1) }; }).filter(function (x) { return x.s > 0; });
      found.sort(function (a, b) { return b.s - a.s; });
      var seen = {};
      found.filter(function (x) { if (seen[x.label + x.text.slice(0, 40)]) return false; seen[x.label + x.text.slice(0, 40)] = 1; return true; }).slice(0, lawHits ? 1 : (nums.length ? 3 : 2)).forEach(function (x) {
        out.push({ title: r.title + ' — ' + x.label, text: (c.ocr ? '[متن OCR از کتاب اسکن‌شده؛ ممکن است چند واژه یا رقم اشتباه خوانده شده باشد]\n' : '') + x.text, url: url });
      });
    }
    return out;
  }
  function addMsg(role, text) {
    var m = el('div', { class: 'msg ' + role }, [el('p', { text: text })]);
    ui.log.append(m); ui.log.scrollTop = ui.log.scrollHeight; return m;
  }
  function action(label, fn) {
    var b = el('button', { type: 'button', class: 'btn ghost', text: label });
    b.addEventListener('click', fn); return b;
  }
  function answerTools(bot, answer) {
    bot.append(el('div', { class: 'reply-tools' }, [action('کپی', async function () {
      try { await navigator.clipboard.writeText(answer); toast('کپی شد'); }
      catch (_) { toast('برای کپی، متن را انتخاب کنید.'); }
    }), action('دریافت Word', function () {
      var parts = answer.split('\n').map(function (line) { return {type:'p',runs:[{text:line}]}; });
      download(DOCX.build(parts, 'پاسخ بررسی‌نشده'), 'پاسخ.docx');
    }), action('انتقال به ویرایشگر', function () {
      if (busy || !confirm('متن پاسخ جایگزین سند و پیش‌نویس فعلی شود؟ ابتدا از سند قبلی خروجی بگیرید.')) return;
      var frag = document.createDocumentFragment();
      answer.split('\n').forEach(function (line) { frag.append(el('p', { text: line || ' ' })); });
      replaceDocument(frag); fileName = 'پاسخ'; autosave(); selectTab(2, true);
    })]));
  }
  // Sources sit under the answer as one folded block: the reader first reads the reply, then checks it.
  function trace(bot, src, answer) {
    var panel = el('details', { class: 'trace' }), refs = new Set(), missing = new Set();
    FAd.toEnDigits(answer).replace(/\[\s*(\d+)\s*\]/g, function (_, n) {
      (Number(n) && src[Number(n) - 1] ? refs : missing).add(Number(n)); return _;
    });
    var fa = function (n) { return n.toLocaleString('fa-IR'); };
    var head = src.length ? 'منابع (' + fa(src.length) + ')' + (refs.size ? ' · ' + fa(refs.size) + ' ارجاع' : '') : 'منبعی پیدا نشد';
    panel.append(el('summary', { text: head }));
    if (missing.size) panel.append(el('p', { class: 'warn', text: 'شمارهٔ ارجاع خارج از فهرست: ' + Array.from(missing).map(fa).join('، ') }));
    src.forEach(function (s, i) {
      var label = '[' + fa(i + 1) + '] ' + s.title;
      panel.append(el('div', { class: 'src' }, [el('summary', { text: label + (refs.has(i + 1) ? ' · ارجاع شده' : '') }),
        el('p', { text: s.text }), el('a', { href: s.url, target: '_blank', rel: 'noopener', text: 'متن کامل' })]));
    });
    window.citationReport(answer, src).forEach(function (warning) {
      panel.append(el('p', { class: 'warn', text: warning }));
    });
    if (src.length) panel.append(el('p', { class: 'meta', text: 'تطابق شماره به معنی صحت تفسیر نیست.' }));
    bot.append(panel);
  }
  function compare(bot, q, selected, resolved, worker, src) {
    var button = action('مقایسه بدون پلاگین · یک درخواست دیگر', async function () {
      if (busy) return;
      setBusy(true); button.disabled = true;
      var box = el('div', { class: 'trace baseline', text: 'در انتظار پاسخ بدون پلاگین…' });
      button.after(box); box.scrollIntoView({ block: 'nearest' });
      try {
        var began = performance.now();
        var result = await (worker ? window.Lab.chat : kiloChat)(selected, [{ role: 'user', content: q }]);
        var text = readableReply(result.text, q);
        box.replaceChildren(el('strong', { text: 'بدون پلاگین · ' + result.model }),
          el('p', { text: text || 'پاسخ مقایسه خوانا نبود.' }),
          el('small', { text: resolved !== result.model ? 'مدل تغییر کرده است؛ مقایسه مستقیم نیست.' : 'مدل و خروجی ممکن است بین دو درخواست تغییر کنند.' }));
        if (text) {
          box.append(el('small',{text:'زمان پاسخ مستقل: ' + Math.round(performance.now()-began).toLocaleString('fa-IR') + ' میلی‌ثانیه · تطبیق پس از پاسخ با منابع درخواست اول؛ منابع به این مدل ارسال نشدند.'}));
          window.citationReport(text,src).forEach(function (warning) { box.append(el('p',{class:'warn',text:warning})); });
        }
      } catch (_) { box.textContent = 'دریافت پاسخ مقایسه ممکن نشد.'; }
      finally { setBusy(false); box.scrollIntoView({ block: 'start' }); }
    });
    bot.append(button);
  }
  /* Providers. Default: Kilo gateway, keyless free models (no sign-in, rate-limited per IP).
     Optional: Puter (user-pays, needs sign-in). Its script loads only when the user picks it,
     and chat is never called before sign-in, so pressing Enter can never open a login page. */
  var KILO = 'https://api.kilo.ai/api/gateway/', KILO_AUTO = 'kilo-auto/free';
  var PUTER_PICK = 'puter:pick', puterModels = null;
  // Free, keyless models measured on 2026-12-28 with a Persian legal question (latency, citation, refusal):
  // kilo-auto answers in ~2s and cites [1]; super-vl and nano are the reliable fallbacks. Reasoning models
  // spend max_tokens on their thinking, so the budget is generous and an empty answer moves to the next one.
  var CHAIN = [
    { id: KILO_AUTO, name: 'انتخاب خودکار' },
    { id: 'nvidia/nemotron-3.5-super-vl:free', name: 'Nemotron 3.5 Super' },
    { id: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free', name: 'Nemotron Nano' },
    { id: 'prime-intellect/intellect-4:free', name: 'INTELLECT-4' }
  ];
  var MAX_TOKENS = 3000, CHAIN_TRIES = 3;
  var kiloList = CHAIN.slice();
  function modelId(m) { return typeof m === 'string' ? m : (m.id || m.name || m.model || m.slug); }
  function opt(v, t) { return el('option', { value: v, text: t }); }
  function loadScript(src) {
    return new Promise(function (ok, bad) {
      var s = el('script', { src: src });
      s.onload = ok; s.onerror = function () { bad(new Error('بارگیری کتابخانهٔ Puter ناموفق بود.')); };
      document.head.append(s);
    });
  }
  function renderModels() {
    var saved = ui.model.value || store.get('model');
    ui.model.replaceChildren(
      el('optgroup', { label: 'بدون ورود (رایگان، با سقف تعداد درخواست)' }, kiloList.map(function (m) { return opt('kilo:' + m.id, m.name); })),
      workerModels.length ? el('optgroup', { label: 'Worker اختصاصی' }, workerModels.map(function (id) {
        return opt('worker:' + id, id === 'cf' ? 'Cloudflare Workers AI' : 'Google Gemini');
      })) : null,
      el('optgroup', { label: 'Puter: نیاز به ورود، هزینه با حساب شما' }, puterModels ? puterModels.map(function (id) { return opt('puter:' + id, id); }) : [opt(PUTER_PICK, 'استفاده از Puter (ورود لازم است)…')])
    );
    Array.from(ui.model.childNodes).forEach(function (node) { if (node.nodeType === 3) node.remove(); });
    var all = Array.prototype.map.call(ui.model.options, function (o) { return o.value; });
    ui.model.value = saved && saved !== PUTER_PICK && all.indexOf(saved) >= 0 ? saved : 'kilo:' + KILO_AUTO;
    ui.model.disabled = ui.send.disabled = busy;
  }
  async function loadModels() {
    ui.status.textContent = 'در حال دریافت مدل‌ها…';
    renderModels();   // usable at once, even if the list request fails
    try {
      var r = await fetch(KILO + 'models'), d = r.ok ? await r.json() : {}, list = d.data || [];
      // Only the curated chain is offered: a list of forty free models is noise, and half of them answer
      // with an empty message or a provider error. Names come from the gateway when it knows them.
      var known = {};
      list.forEach(function (m) { known[m.id] = String(m.name || m.id).replace(/\s*\(free\)\s*$/i, ''); });
      kiloList = CHAIN.map(function (m) { return { id: m.id, name: known[m.id] || m.name }; });
      renderModels();
    } catch (e) { /* keep the auto model */ }
    if (!busy) ui.status.textContent = 'آماده است.';
  }
  async function puterReady(interactive) {
    if (!window.puter) { ui.status.textContent = 'در حال بارگیری Puter…'; await loadScript('https://js.puter.com/v2/'); }
    if (!puterModels) {
      var raw = await puter.ai.listModels(), list = Array.isArray(raw) ? raw : (raw.models || raw.data || []);
      puterModels = list.map(modelId).filter(Boolean).slice(0, 120);
    }
    var signed = !!(puter.auth && puter.auth.isSignedIn && puter.auth.isSignedIn());
    if (!signed && interactive) { await puter.auth.signIn(); signed = puter.auth.isSignedIn(); }   // only from a button click
    return signed;
  }
  function puterButton() {
    var b = el('button', { class: 'btn ghost', type: 'button', text: 'ورود به Puter' });
    b.addEventListener('click', function () {
      puterReady(true).then(function (ok) {
        ui.status.textContent = ok ? 'وارد Puter شدید؛ حالا می‌توانید بپرسید.' : 'ورود انجام نشد. مدل‌های «بدون ورود» همچنان در دسترس‌اند.';
      }).catch(function (e) { ui.status.textContent = e.message; });
    });
    return b;
  }
  function showPlugin() {
    var b = $('#plugin-badge');
    if (b && manifest) {
      b.textContent = 'پلاگین ' + FAd.toFaDigits(String(manifest.version).replace(/\./g, '٫')) + ' · ' + manifest.laws.length.toLocaleString('fa-IR') + ' قانون';
      b.hidden = false;
    }
  }
  function initChat() {
    chatReady = true;
    loadModels().catch(function (e) { ui.status.textContent = e.message; chatReady = false; });
    loadBase().then(showPlugin).catch(function () { /* retried on the first question */ });
  }
  function errText(status, body, retry) {
    if (status === 429) return 'سقف درخواست رایگان این مدل پر شده است' + (retry ? ' (حدود ' + Number(retry).toLocaleString('fa-IR') + ' ثانیهٔ دیگر)' : '') + '. کمی صبر کنید یا مدل دیگری انتخاب کنید.';
    var m = ''; try { m = JSON.parse(body).error.message; } catch (e) { m = String(body || '').slice(0, 200); }
    return 'خطای ' + status + (m ? ': ' + m : '');
  }
  async function kiloChat(model, messages) {
    var ctl = new AbortController(), timer = setTimeout(function () { ctl.abort(); }, 120000);
    try {
      var r = await fetch(KILO + 'chat/completions', { method: 'POST', signal: ctl.signal, headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: model, stream: true, messages: messages, max_tokens: MAX_TOKENS, temperature: 0.2 }) });
      if (!r.ok) { var e = new Error(errText(r.status, await r.text(), r.headers.get('Retry-After'))); e.status = r.status; throw e; }
      var used = r.headers.get('x-kilo-resolved-model') || model, reader = r.body.getReader(), dec = new TextDecoder(), buf = '', answer = '';
      var line = function (l) {
        l = l.trim(); if (l.indexOf('data:') !== 0) return;
        var data = l.slice(5).trim(); if (!data || data === '[DONE]') return;
        var j; try { j = JSON.parse(data); } catch (x) { return; }
        if (j.model && used === model) used = j.model;
        if (j.error) throw new Error(j.error.message || 'خطای مدل');
        var t = j.choices && j.choices[0] && j.choices[0].delta && j.choices[0].delta.content;
        if (typeof t === 'string') answer += t;
        if (j.choices && j.choices[0] && j.choices[0].finish_reason === 'length') throw new Error('پاسخ ناتمام ماند. پرسش را کوتاه‌تر کنید.');
      };
      for (;;) {
        var c = await reader.read(); if (c.done) break;
        buf += dec.decode(c.value, { stream: true });
        var parts = buf.split('\n'); buf = parts.pop(); parts.forEach(line);
      }
      line(buf + dec.decode());
      return { text: answer, model: used };
    } catch (e) {
      if (e.name === 'AbortError') throw new Error('پاسخ بیش از حد طول کشید. دوباره بفرستید یا مدل دیگری انتخاب کنید.');
      throw e;
    } finally { clearTimeout(timer); }
  }
  async function puterChat(model, messages) {
    var stream = await puter.ai.chat(messages, { model: model, stream: true }), answer = '';
    if (stream && typeof stream[Symbol.asyncIterator] === 'function') {
      for await (var chunk of stream) {
        if (chunk && chunk.type === 'error') throw new Error(chunk.message || 'خطای مدل');
        answer += (chunk && (chunk.text || (chunk.delta && chunk.delta.text))) || '';

      }
    } else answer = String((stream && stream.message && stream.message.content) || stream || '');
    return { text: answer, model: model };
  }
  // The plugin, live: the same system prompt + iran-legal-core/SKILL.md the downloadable plugin uses,
  // plus the guides and law articles that its tools (read_guide, get_articles) would return.
  function pluginPrompt(src) {
    var core = (guides && guides['iran-legal-core/SKILL.md']) || '';
    var ctx = src.length ? src.map(function (s, i) { return '[' + (i + 1) + '] ' + s.title + '\n' + s.text; }).join('\n\n') : '(برای این پرسش متنی پیدا نشد)';
    return (systemPrompt || 'تو دستیار اطلاعات عمومی حقوق ایران هستی، نه وکیل.') +
      '\n\n# پلاگین جعبه‌ابزار حقوقی ایران (نسخهٔ ' + (manifest && manifest.version) + '): دستور اصلی\n' + core +
      '\n\n# قواعد این صفحه\nدر این صفحه ابزار MCP نداری؛ صفحه کار ابزارهای پلاگین (خواندن راهنما و get_articles) را انجام داده و نتیجه را در «منابع بازیابی‌شده» گذاشته است. فقط به فارسی پاسخ بده. هر حکم را با شمارهٔ منبع [n]، نام قانون و شمارهٔ ماده بیاور. اگر منابع کافی نیست صریح بگو و شمارهٔ ماده، مبلغ یا مهلت را حدس نزن. پاسخ اطلاعات عمومی است، نه مشاورهٔ وکالتی.\n\n# منابع بازیابی‌شده\n' + ctx +
      '\n\nپاسخ نهایی را فقط به فارسی روان و با خط فارسی بنویس. از ترکیب زبان‌ها، فرمول، نشانه‌گذاری تزئینی و نام ابزارها بپرهیز. به‌جز متن درخواستی کاربر، پاسخ کوتاه باشد. شماره‌ها را فقط از منابع بالا نقل کن و استثناهای مهلت را حذف نکن.';
  }
  // Validate the completed reply, not individual tokens: a broken fragment must
  // never enter the visible log or become context for a follow-up question.
  function readableReply(raw, question) {
    if (typeof raw !== 'string') return '';
    var text = raw.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
    if (/<\/?think>|\uFFFD|\[object Object\]|[\u202a-\u202e]/i.test(text)) return '';
    var sample = text.replace(/https?:\/\/[^\s<>]+|\b[\w.-]+\.(?:ir|org|com)\b/gi, ' ');
    var letters = sample.match(/\p{L}/gu) || [];
    var fa = letters.filter(function (c) { return /\p{Script=Arabic}/u.test(c); }).length;
    if (fa < 3 || fa < letters.length * 0.75) return '';
    var foreign = sample.match(/[^\p{Script=Arabic}\p{M}\p{N}\p{P}\p{Z}\s\p{S}\u200c]+/gu) || [];
    if (foreign.some(function (w) { return !/^[a-z]+$/i.test(w) && question.indexOf(w) < 0; })) return '';
    if (/[a-z][آ-ی]|[آ-ی][a-z]|\^\{|[=+^$%#@*!?]{6,}/i.test(sample)) return '';
    var unknown = foreign.filter(function (w) { return question.indexOf(w) < 0 && !/^[A-Z]{2,8}$/.test(w); });
    if (unknown.length >= 3 || (sample.match(/[\p{N}\p{S}]/gu) || []).length > fa * 2) return '';
    return text.replace(/^#{1,6}\s+/gm, '').replace(/\*\*([^*\n]+)\*\*/g, '$1')
      .replace(/^\* /gm, '• ').replace(/^---+\s*$/gm, '').trim();
  }
  function sourceFallback(src) {
    var articles = src.filter(function (s) { return s.url.indexOf(DATA + 'laws/') === 0; });
    return 'پاسخ قابل‌خواندن دریافت نشد.' + (articles.length ?
      ' متن زیر از منابع بازیابی‌شده است، نه تحلیل پرونده. ارتباط و اعتبار آن را بررسی کنید.\n\n' +
      articles.slice(0, 3).map(function (s) { return s.title + '\n' + s.text; }).join('\n\n') :
      ' لطفاً پرسش را کوتاه‌تر بنویسید یا مدل دیگری را انتخاب کنید.');
  }
  var busy = false, historyPick = '', workerModels = [];
  $('#lab-check').addEventListener('click', async function () {
    if (busy) return;
    var state = $('#lab-state');
    setBusy(true); state.textContent = 'در حال بررسی اتصال…';
    try {
      var info = await window.Lab.health();
      if (info.version !== 1 || !(info.cf || info.gemini)) throw new Error();
      workerModels = [];
      if (info.cf) workerModels.push('cf');
      if (info.gemini) workerModels.push('gemini');
      state.textContent = 'اتصال برقرار است. مدل‌های پیکربندی‌شده را در فهرست مدل انتخاب کنید؛ تولید پاسخ هنوز آزمایش نشده است.';
    } catch (_) {
      workerModels = [];
      state.textContent = 'اتصال برقرار نشد. استقرار Worker و تنظیمات آن را بررسی کنید.';
    } finally {
      $('#semantic').disabled = workerModels.indexOf('cf') < 0;
      if ($('#semantic').disabled) $('#semantic').checked = false;
      renderModels(); setBusy(false);
    }
  });
  function setBusy(value) {
    $('#lab-check').disabled = value;
    busy = value; $('#chat-mode').disabled = value;
    ui.model.disabled = ui.send.disabled = $('#chat-clear').disabled = value;
  }
  async function send(e) {
    e.preventDefault();
    var q = ui.q.value.trim(), pick = ui.model.value || ('kilo:' + KILO_AUTO);
    if (!q || busy || ui.send.disabled) return;
    var mode = $('#chat-mode').value;
    if (mode === 'law') {
      setBusy(true); addMsg('user', q);
      try {
        var hits = await window.LegalSearch.lookup(q, await getJson('manifest.json'), getJson);
        var full = hits.map(function (s) { return s.title + '\n' + articleBody(s.text); }).join('\n\n');
        var local = addMsg('bot', full || 'تطابق قطعی پیدا نشد. شمارهٔ ماده و نام قانون را بنویسید؛ مثلاً ماده ۱۰ قانون مدنی.');
        if (full) {
          local.append(el('a', { href: hits[0].url, target: '_blank', rel: 'noopener', text: 'بانک قانون و یادداشت‌های منبع' }));
          answerTools(local, full); ui.q.value = '';
        }
        ui.status.textContent = 'جست‌وجو در بانک قوانین؛ پرسش به مدل ارسال نشد.';
        local.scrollIntoView({ block: 'nearest' });
      } catch (_) { addMsg('bot err', 'دریافت بانک قوانین ممکن نشد.'); }
      finally { setBusy(false); }
      return;
    }
    if (pick === PUTER_PICK) { ui.status.textContent = 'یک مدل Puter انتخاب کنید، یا از مدل‌های «بدون ورود» استفاده کنید.'; return; }
    var isWorker = pick.indexOf('worker:') === 0;
    var isPuter = pick.indexOf('puter:') === 0, model = pick.replace(/^(kilo|puter|worker):/, '');
    if (historyPick !== pick) convo = [];
    historyPick = pick;
    setBusy(true);
    if (isPuter) {   // never trigger Puter's login from Enter: ask for an explicit click instead
      var ok = false; try { ok = await puterReady(false); } catch (x) { setBusy(false); ui.status.textContent = x.message; return; }
      if (!ok) { setBusy(false); ui.status.replaceChildren('برای مدل‌های Puter باید وارد شوید (پیامتان فرستاده نشد). ', puterButton()); return; }
    }
    ui.q.value = ''; addMsg('user', q); track('chat_send', { model: model });
    var bot = addMsg('bot typing', 'در حال خواندن پلاگین و یافتن متن قانون'), p = bot.firstChild;
    try {
      var start = performance.now(), semantic = $('#semantic').checked;
      var src = await retrieve(q); showPlugin();
      if ($('#bank-chat').checked && !retrieve.exact) src = await addBank(q, src, p);
      var ranked = semantic && await window.Lab.rank(q, src);
      var timing = 'بازیابی: ' + Math.round(performance.now() - start).toLocaleString('fa-IR') + ' میلی‌ثانیه · ' + (ranked ? 'بازچینی معنایی' : 'ترتیب محلی') + (retrieve.routed && retrieve.routed.length ? ' · مسیریابی نقشهٔ قوانین: ' + retrieve.routed.length.toLocaleString('fa-IR') + ' قانون' : '');
      var instruction = $('#chat-mode').selectedOptions[0].dataset.task || '';
      p.textContent = 'در حال تهیه و بررسی پاسخ فارسی';
      var base = [{ role: 'system', content: pluginPrompt(src) + instruction }];
      var messages = base.concat(convo.slice(-6), [{ role: 'user', content: q }]);
      var res = null, answer = '', metric = '', tries = [], used = '', began = 0;
      // One pick, then the curated chain: a model that answers with nothing usable (empty content, reasoning
      // that ate the budget, a provider error) hands over to the next one instead of ending the turn.
      var order = [];
      if (isPuter || isWorker) order = [model];
      else {
        if (model !== KILO_AUTO) order.push(model);
        CHAIN.forEach(function (m) { if (order.length < CHAIN_TRIES && order.indexOf(m.id) < 0) order.push(m.id); });
        if (model === KILO_AUTO) {
          var best = window.Lab.best(order, KILO_AUTO);
          order.sort(function (a, b) { return (a === best ? -1 : 0) - (b === best ? -1 : 0); });
        }
      }
      for (var attempt = 0; attempt < order.length; attempt++) {
        var selected = order[attempt];
        if (attempt) p.textContent = 'مدل قبلی پاسخ نداد؛ تلاش با مدل بعدی';
        try {
          began = performance.now();
          res = await (isWorker ? window.Lab.chat : isPuter ? puterChat : kiloChat)(selected, attempt ? base.concat([{ role: 'user', content: q }]) : messages);
          answer = readableReply(res.text, q);
          metric = window.Lab.record(isWorker ? selected : res.model, !!answer, performance.now() - began);
        } catch (x) {
          window.Lab.record(selected, false, performance.now() - began);
          if (isPuter || isWorker) throw x;      // their own provider: report its error as it is
          tries.push(selected.replace(/:free$/, ''));
          continue;                              // the next model in the chain gets the same question
        }
        if (answer) { used = res.model; break; }
        tries.push(selected.replace(/:free$/, ''));
      }
      bot.classList.remove('typing');
      if (!answer) {
        trace(bot, src, ''); p.textContent = sourceFallback(src);
        ui.status.textContent = tries.length ? 'هیچ یک از مدل‌های رایگان پاسخ خوانا ندادند؛ متن منابع را ببینید.' : 'پاسخ خوانا نبود؛ متن منابع را ببینید.';
        if (!ui.q.value) ui.q.value = q;
        ui.log.scrollTop = bot.offsetTop - ui.log.offsetTop;
        return;
      }
      p.textContent = res.text = answer;
      trace(bot, src, answer);
      var note = timing + ' · ' + metric + ' · پاسخ: ' + Math.round(performance.now() - began).toLocaleString('fa-IR') + ' میلی‌ثانیه' +
        (tries.length ? ' · مدل‌های بی‌پاسخ: ' + tries.join('، ') : '');
      bot.firstChild.append(el('p', { class: 'meta', text: note }));
      if (!isPuter && !convo.length && !instruction) compare(bot, q, selected, res.model, isWorker, src);
      answerTools(bot, answer);
      ui.log.scrollTop = bot.offsetTop - ui.log.offsetTop;
      if (res.text) convo.push({ role: 'user', content: q }, { role: 'assistant', content: res.text });
      ui.status.textContent = src.length ? 'پاسخ آماده شد؛ منابع را خودتان ببینید.' : 'منبعی پیدا نشد؛ به پاسخ بدون منبع اعتماد نکنید.';
      bot.append(el('small', { class: 'by', text: 'مدل: ' + used }));
    } catch (err) {
      bot.className = 'msg bot err';
      p.textContent = err.status === 429 ? errText(429) : 'پاسخ کامل دریافت نشد. اتصال را بررسی کنید یا مدل دیگری را امتحان کنید.';
      ui.status.textContent = 'درخواست ناموفق بود؛ پرسش در کادر برگشت تا دوباره بفرستید.';
      if (!ui.q.value) ui.q.value = q;
    } finally { setBusy(false); ui.q.focus(); }
  }
  $('#chat-mode').addEventListener('change', function () {
    convo = [];
    var local = this.value === 'law';
    ui.q.placeholder = local ? 'مثال: ماده ۱۰ قانون مدنی' : 'پرسش خود را بنویسید…';
    ui.status.textContent = local ? 'شمارهٔ ماده و نام قانون را بنویسید. به مدل ارسال نمی‌شود.' : 'آزمایش جدید؛ سابقهٔ حالت قبلی به مدل داده نمی‌شود.';
  });
  $('#chat-form').addEventListener('submit', send);
  ui.q.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!ui.send.disabled) $('#chat-form').requestSubmit(); } });
  ui.q.addEventListener('input', function () { ui.q.style.height = 'auto'; ui.q.style.height = Math.min(200, ui.q.scrollHeight) + 'px'; });
  ui.model.addEventListener('change', function () {
    if (ui.model.value !== PUTER_PICK) { store.set('model', ui.model.value); return; }
    ui.model.disabled = true;   // the user chose Puter: load it now (never on Enter)
    puterReady(false).then(function (ok) {
      renderModels();
      if (puterModels.length) ui.model.value = 'puter:' + puterModels[0];
      store.set('model', ui.model.value);
      if (ok) ui.status.textContent = 'مدل‌های Puter اضافه شد. هزینه با حساب Puter شماست.';
      else ui.status.replaceChildren('مدل‌های Puter اضافه شد. پیش از ارسال وارد شوید: ', puterButton());
    }).catch(function (e) { puterModels = null; renderModels(); ui.status.textContent = 'Puter در دسترس نیست: ' + e.message; });
  });
  $('#chat-clear').addEventListener('click', function () {
    convo = []; ui.log.replaceChildren();
    addMsg('bot', 'گفت‌وگوی تازه. چیزی از گفت‌وگوی قبلی نگه داشته نشد.');
  });

  /* ======================================================================
     ۲. هزینهٔ دادرسی ۱۴۰۵ — court-fees-1405.md + fees-1405.md (rial)
     ====================================================================== */
  var OFFICE = { filing: 1445600, notice: 1181500, protest: 945200, extra: 132050 };
  var calc = { kind: $('#c-kind'), amount: $('#c-amount'), unit: $('#c-unit'), office: $('#c-office'), service: $('#c-office-service'), extra: $('#c-extra'), error: $('#c-error') };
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
  // Keep the calculation inside JavaScript's exact-integer range, including rial conversion.
  function parseAmount(s) { var d = FAd.toEnDigits(s).replace(/[^\d]/g, ''); return !d ? 0 : (d.length > 14 ? NaN : Number(d)); }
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
    $('#c-words').textContent = raw > 0 ? toWords(raw) + (calc.unit.value === 'toman' ? ' تومان' : ' ریال') + (calc.unit.value === 'toman' ? ' (' + FAd.group(amt) + ' ریال)' : '') : '';
    var extraRaw = FAd.toEnDigits(calc.extra.value).trim(), extra = extraRaw ? Number(extraRaw) : 0;
    var validExtra = /^\d{1,3}$/.test(extraRaw || '0') && extra >= 0 && extra <= 200;
    var amountTooLarge = Number.isNaN(raw) || (calc.unit.value === 'toman' && raw > Number.MAX_SAFE_INTEGER / 10);
    $('#f-office-service').hidden = !calc.office.checked;
    $('#f-extra').hidden = !calc.office.checked;
    calc.error.textContent = amountTooLarge ? 'مبلغ بیش از ظرفیت دقیق این ابزار است؛ عددی تا ۱۴ رقم وارد کنید.' : (!validExtra ? 'تعداد باید عددی صحیح بین صفر و ۲۰۰ باشد.' : '');
    var lines = $('#r-lines');
    if (amountTooLarge || !validExtra) {
      $('#r-total').textContent = '—'; $('#r-toman').textContent = 'ورودی را اصلاح کنید.';
      lines.replaceChildren(); $('#r-basis').textContent = ''; return;
    }
    if (k.amount && !amt) {
      $('#r-total').textContent = '—'; $('#r-toman').textContent = k.amount + ' را وارد کنید.';
      lines.replaceChildren(); $('#r-basis').textContent = ''; return;
    }
    var c = courtFee(kind, stage(), amt), office = 0;
    if (calc.office.checked) office = OFFICE[calc.service.value] + extra * OFFICE.extra;
    var total = c.fee + office, max = c.max ? c.max + office : 0;
    $('#r-total').textContent = (max ? FAd.group(total) + ' تا ' + FAd.group(max) : FAd.group(total)) + ' ریال';
    $('#r-toman').textContent = 'برابر ' + (max ? FAd.group(total / 10) + ' تا ' + FAd.group(max / 10) : FAd.group(total / 10)) + ' تومان';
    var L = [line(c.label, c.max ? FAd.group(c.fee) + ' تا ' + FAd.group(c.max) : FAd.group(c.fee))];
    if (calc.office.checked) {
      L.push(line('کارمزد ثبت در دفتر خدمات', FAd.group(OFFICE[calc.service.value])));
      if (extra) L.push(line('نفر یا صفحهٔ اضافه (' + FAd.toFaDigits(extra) + ' × ' + FAd.group(OFFICE.extra) + ')', FAd.group(extra * OFFICE.extra)));
      if (calc.service.value === 'filing') L.push(line('اگر متن را آماده نبرید، کارمزد تدوین', '+ ' + FAd.group(2814750), true));
    }
    lines.replaceChildren.apply(lines, L);
    $('#r-basis').textContent = 'مستند: ' + c.basis + (calc.office.checked ? ' کارمزد دفتر: تعرفهٔ مصوب ۱۴۰۵ دفاتر خدمات الکترونیک قضایی؛ کارمزد تدوین در جمع نیامده و فقط در صورت نداشتن متن آماده اعمال می‌شود.' : '');
    store.set('calc', { kind: kind, stage: stage(), amount: calc.amount.value, unit: calc.unit.value, office: calc.office.checked, service: calc.service.value, extra: extra });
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
    calc.office.checked = s.office !== false; calc.service.value = OFFICE[s.service] ? s.service : 'filing'; calc.extra.value = s.extra || 0;
  })();
  runCalc();

  /* ======================================================================
     ۳. ویرایشگر — contenteditable + درست‌نویسی + docx
     ====================================================================== */
  var doc = $('#doc'), eStatus = $('#e-status'), saveTimer, fileName = store.get('docName', 'سند');
  function stats() {
    var t = (doc.innerText || '').trim(), w = t ? t.split(/\s+/).length : 0;
    return FAd.toFaDigits(w) + ' واژه · ' + FAd.toFaDigits(t.replace(/\s/g, '').length) + ' نویسه';
  }
  function setStatus(msg) { eStatus.textContent = (msg ? msg + ' · ' : '') + stats(); }
  function replaceDocument(fragment) {
    if (!sunEditorInstance) { doc.replaceChildren(fragment); return; }
    var holder = el('div'); holder.append(fragment);
    sunEditorInstance.$.html.set(holder.innerHTML || '<p><br></p>');
  }
  function flushDraft() {
    if (!saveTimer) return;
    clearTimeout(saveTimer);
    saveTimer = null;
    var ok = store.set('doc', doc.innerHTML);
    if (ok) store.set('docName', fileName);
    setStatus(ok ? 'ذخیره شد در همین مرورگر' : 'ذخیره نشد؛ فضای مرورگر را بررسی کنید و خروجی بگیرید');
  }
  function autosave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flushDraft, 600);
  }
  window.addEventListener('pagehide', flushDraft);
  document.addEventListener('visibilitychange', function () { if (document.hidden) flushDraft(); });
  var ALLOWED = { A: 1, SPAN: 1, S: 1, STRIKE: 1, SUB: 1, SUP: 1, FIGURE: 1, FIGCAPTION: 1, BLOCKQUOTE: 1, HR: 1, H4: 1, H5: 1, H6: 1, P: 1, H1: 1, H2: 1, H3: 1, UL: 1, OL: 1, LI: 1, B: 1, STRONG: 1, I: 1, EM: 1, U: 1, BR: 1, DIV: 1, IMG: 1, TABLE: 1, TBODY: 1, THEAD: 1, TFOOT: 1, TR: 1, TD: 1, TH: 1 };
  function sanitize(root) {
    $$('*', root).reverse().forEach(function (n) {
      if (!ALLOWED[n.tagName]) { if (/^(SCRIPT|STYLE|IFRAME|OBJECT|SVG|META|LINK)$/.test(n.tagName)) n.remove(); else n.replaceWith.apply(n, Array.prototype.slice.call(n.childNodes)); return; }
      if (n.tagName === 'IMG') {
        var src = n.getAttribute('src') || '';
        if (!/^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]+$/i.test(src) || src.length > 7 * 1024 * 1024) { n.remove(); return; }
      }
      Array.from(n.attributes).forEach(function (a) {
        if (n.tagName === 'IMG' && /^(src|alt)$/.test(a.name)) return;
        if (n.tagName === 'A' && a.name === 'href' && /^https?:\/\//i.test(a.value)) return;
        if (/^(colspan|rowspan|width|height)$/.test(a.name) && /^\d{1,4}$/.test(a.value)) return;
        if (a.name === 'dir' && /^(rtl|ltr)$/.test(a.value)) return;
        if (a.name === 'class') {
          n.className = a.value.split(/\s+/).filter(function (c) { return /^_?se[-_][\w-]+$/.test(c); }).join(' ');
          return;
        }
        if (a.name === 'style') {
          Array.from(n.style).forEach(function (key) {
            if (!/^(color|background-color|font-(size|family|weight|style)|text-(align|decoration|indent)|line-height|direction|width|height|margin-(left|right)|padding-(left|right)|border(-color|-style|-width)?)$/.test(key)) n.style.removeProperty(key);
          });
          return;
        }
        n.removeAttribute(a.name);
      });
    });
    return root;
  }
  doc.innerHTML = '';
  var saved = store.get('doc');
  if (typeof saved === 'string') {
    var tmp = el('template'); tmp.innerHTML = saved;
    doc.append(sanitize(tmp.content));
  }
  setStatus(saved ? 'سند قبلی بازیابی شد' : '');
  try { document.execCommand('defaultParagraphSeparator', false, 'p'); } catch (e) { /* older browsers */ }

  function exec(cmd, val) { doc.focus(); document.execCommand(cmd, false, val); autosave(); syncTools(); }
  $$('.ico[data-cmd]').forEach(function (b) {
    b.addEventListener('mousedown', function (e) { e.preventDefault(); });
    b.addEventListener('click', function () { exec(b.dataset.cmd); });
  });
  $('#e-block').addEventListener('change', function (e) { exec('formatBlock', '<' + e.target.value + '>'); });
  function insertZwnj() {
    var target = doc, owner = document;
    if (sunEditorInstance && sunEditorInstance.$ && sunEditorInstance.$.frameContext) {
      target = sunEditorInstance.$.frameContext.get('wysiwyg'); owner = target.ownerDocument;
    }
    target.focus();
    try { owner.execCommand('insertText', false, '\u200c'); } catch (e) { /* browser without editing commands */ }
    autosave();
  }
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
  var panel = $('#p-edit');
  panel.addEventListener('keydown', function (e) {
    if (!doc.contains(e.target)) return;
    if (e.key === ' ' && e.shiftKey) { e.preventDefault(); e.stopPropagation(); insertZwnj(); }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); e.stopPropagation(); saveDocx(); }
  }, true);
  panel.addEventListener('input', function (e) { if (doc.contains(e.target)) autosave(); }, true);
  // Intercept before the rich editor can parse clipboard HTML or dragged URLs.
  ['drop', 'paste'].forEach(function (type) {
    panel.addEventListener(type, function (e) {
      if (!doc.contains(e.target)) return;
      e.preventDefault(); e.stopPropagation();
      if (type === 'drop') { toast('برای درج تصویر از نوار ابزار استفاده کنید'); return; }
      var text = e.clipboardData.getData('text/plain');
      if (text) document.execCommand('insertText', false, text);
    }, true);
  });
  $('#e-print').addEventListener('click', function () {
    var h = hfOpts(), paper = el('article', { id: 'print-document', dir: 'rtl' });
    paper.innerHTML = doc.innerHTML;
    // Fixed blocks repeat on each printed page in Chromium and Firefox; page numbers use @page margin boxes.
    if (h.header) paper.prepend(el('div', { class: 'print-hf print-header', text: h.header }));
    if (h.footer) paper.append(el('div', { class: 'print-hf print-footer', text: h.footer }));
    var css = document.createElement('style');
    css.textContent = h.pageNumbers ? '@page{@bottom-left{content:"صفحهٔ " counter(page);font:10pt Vazirmatn,Tahoma,sans-serif}}' : '';
    document.head.append(css); document.body.append(paper);
    window.print();
    paper.remove(); css.remove();
  });

  // cleanup: each block's text nodes, rules applied per node so formatting survives
  $('#e-fix').addEventListener('click', function () {
    var walker = document.createTreeWalker(doc, NodeFilter.SHOW_TEXT), n, changed = 0, opts = { hashv: $('#e-hashv').checked };
    var nodes = []; while ((n = walker.nextNode())) nodes.push(n);
    nodes.forEach(function (t) { var v = FAd.cleanup(t.nodeValue, opts); if (v !== t.nodeValue) { t.nodeValue = v; changed++; } });
    if (changed && sunEditorInstance) sunEditorInstance.$.history.push(false);
    autosave();
    setStatus(changed ? FAd.toFaDigits(changed) + ' بخش درست شد' : 'ایرادی پیدا نشد');
    toast(changed ? 'درست‌نویسی انجام شد' : 'متن ایراد آشکاری نداشت');
  });

  // DOM <-> blocks
  function runsOf(node, fmt, out) {
    Array.prototype.forEach.call(node.childNodes, function (c) {
      if (c.nodeType === 3) { if (c.nodeValue) out.push({ text: c.nodeValue.replace(/\s*\n\s*/g, ' '), b: fmt.b, i: fmt.i, u: fmt.u }); return; }
      if (c.nodeType !== 1) return;
      if (c.tagName === 'IMG') { out.push({ type: 'image', src: c.getAttribute('src') || '', alt: c.alt || 'تصویر' }); return; }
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
      if (n.tagName === 'IMG') { blocks.push({type:'image', src:n.getAttribute('src') || '', alt:n.alt || 'تصویر'}); return; }
      if (n.tagName === 'TABLE') {
        blocks.push({type:'table', rows:Array.from(n.rows, function (row) {
          return Array.from(row.cells, function (cell) {
            var runs = [];
            Array.from(cell.childNodes).forEach(function (part) {
              if (runs.length && /^(P|DIV)$/.test(part.nodeName)) runs.push({text:'\n'});
              var holder = document.createElement('span'); holder.append(part.cloneNode(true));
              runsOf(holder, {}, runs);
            });
            return {header:cell.tagName==='TH', runs:trimRuns(runs)};
          });
        })});
        return;
      }
      if (n.tagName === 'UL' || n.tagName === 'OL') { listId++; $$(':scope > li', n).forEach(function (li) { blocks.push({ type: 'li', list: n.tagName.toLowerCase(), listId: listId, runs: trimRuns(runsOf(li, {}, [])) }); }); return; }
      var type = /^H[1-3]$/.test(n.tagName) ? n.tagName.toLowerCase() : 'p';
      blocks.push({ type: type, runs: trimRuns(runsOf(n, {}, [])) });
    });
    flush();
    return blocks;
  }
  function fillRuns(holder, runs) {
    runs.forEach(function (r) {
      if (r.type === 'image') { holder.append(el('img', { src: r.src, alt: r.alt || 'تصویر' })); return; }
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
  }
  function fromBlocks(blocks) {
    var frag = document.createDocumentFragment(), list = null, listKey = '';
    blocks.forEach(function (b) {
      var holder;
      if (b.type === 'table') {
        list = null;
        var body = el('tbody');
        b.rows.forEach(function (row) {
          var tr = el('tr');
          row.forEach(function (c) { var td = el(c.header ? 'th' : 'td', c.colspan ? { colspan: String(c.colspan) } : null); fillRuns(td, c.runs); tr.append(td); });
          body.append(tr);
        });
        frag.append(el('table', null, [body]));
        return;
      }
      if (b.type === 'li') {
        var key = b.list + b.listId;
        if (!list || key !== listKey) { list = el(b.list); listKey = key; frag.append(list); }
        holder = el('li'); list.append(holder);
      } else { list = null; holder = el(b.type); frag.append(holder); }
      fillRuns(holder, b.runs);
    });
    replaceDocument(sanitize(frag));
  }
  function plainText() {
    function text(b) { return b.runs.map(function (r) { return r.text || r.alt || ''; }).join(''); }
    return toBlocks().map(function (b) {
      if (b.type === 'table') return b.rows.map(function (row) { return row.map(text).join(' | '); }).join('\n');
      if (b.type === 'image') return b.alt;
      return (b.type === 'li' ? (b.list === 'ol' ? '- ' : '• ') : '') + text(b);
    }).join('\n');
  }
  function baseName() { return String(fileName || 'سند').replace(/\.(docx|txt|md)$/i, '').replace(/[\\/:*?"<>|]+/g, '-').slice(0, 80) || 'سند'; }
  function saveDocx() {
    if (doc.querySelector('img,table,a,[style],s,sub,sup') && !confirm('تصاویر و قالب‌بندی پیشرفته در ورد حفظ نمی‌شوند و جدول به متن تبدیل می‌شود. برای حفظ ظاهر، چاپ را انتخاب کنید. ادامه می‌دهید؟')) return;
    var blocks = toBlocks();
    if (!blocks.some(function (b) { return b.type === 'table' || b.type === 'image' || b.runs.length; })) { toast('سند خالی است'); return; }
    download(DOCX.build(blocks, baseName(), hfOpts()), baseName() + '.docx'); setStatus('فایل ورد ساخته شد');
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
    if ((doc.innerText.trim() || doc.querySelector('img,table')) && !confirm(docId ? 'سند تازه باز شود؟ تغییرهای ذخیره‌نشده در فهرست از بین می‌روند.' : 'سند فعلی پاک شود؟ پیش از آن می‌توانید آن را در فهرست ذخیره کنید یا فایل ورد بگیرید.')) return;
    replaceDocument(document.createDocumentFragment()); fileName = 'سند'; setDocId(''); autosave(); doc.focus();
  });

  /* Multi-document library (IndexedDB via DocLib) + header/footer options. */
  var hfBox = { header: $('#e-header'), footer: $('#e-footer'), pageNumbers: $('#e-pagenum') }, libSel = $('#e-lib'), docId = store.get('docId', '');
  function hfOpts() {
    return { header: hfBox.header ? hfBox.header.value.trim() : '', footer: hfBox.footer ? hfBox.footer.value.trim() : '', pageNumbers: !!(hfBox.pageNumbers && hfBox.pageNumbers.checked) };
  }
  function setHf(h) {
    h = h || {};
    if (hfBox.header) hfBox.header.value = h.header || '';
    if (hfBox.footer) hfBox.footer.value = h.footer || '';
    if (hfBox.pageNumbers) hfBox.pageNumbers.checked = !!h.pageNumbers;
    store.set('hf', hfOpts());
  }
  function setDocId(id) { docId = id || ''; store.set('docId', docId); if (libSel) libSel.value = docId; }
  if (hfBox.header) {
    setHf(store.get('hf', {}));
    [hfBox.header, hfBox.footer, hfBox.pageNumbers].forEach(function (i) { i.addEventListener('change', function () { store.set('hf', hfOpts()); }); });
  }
  function refreshLib() {
    if (!window.DocLib || !libSel) return Promise.resolve();
    return DocLib.list().then(function (items) {
      libSel.replaceChildren(el('option', { value: '', text: '— سند فعلی (ذخیره‌نشده در فهرست) —' }));
      items.forEach(function (d) { libSel.append(el('option', { value: d.id, text: d.name + ' · ' + new Date(d.updated).toLocaleDateString('fa-IR') })); });
      libSel.value = items.some(function (d) { return d.id === docId; }) ? docId : '';
      if (!libSel.value && docId) setDocId('');
    }).catch(function (err) { setStatus(err.message); });
  }
  function saveLib(asNew) {
    if (!window.DocLib) { toast('ذخیرهٔ محلی در دسترس نیست'); return; }
    var name = fileName;
    if (asNew || !docId) { name = prompt('نام سند:', baseName()); if (name === null) return; name = name.trim() || 'سند'; }
    flushDraft();
    DocLib.put({ id: asNew ? '' : docId, name: name, html: doc.innerHTML, hf: hfOpts() }).then(function (rec) {
      fileName = rec.name; setDocId(rec.id); store.set('docName', fileName);
      return refreshLib().then(function () { setStatus('«' + rec.name + '» در فهرست ذخیره شد'); toast('ذخیره شد'); });
    }).catch(function (err) { toast(err.message || 'ذخیره ناموفق بود'); });
  }
  if (libSel) {
    $('#e-save').addEventListener('click', function () { saveLib(false); });
    $('#e-saveas').addEventListener('click', function () { saveLib(true); });
    $('#e-del').addEventListener('click', function () {
      if (!docId) { toast('سندی از فهرست انتخاب نشده است'); return; }
      if (!confirm('این سند از فهرست حذف شود؟ متن فعلی در ویرایشگر می‌ماند.')) return;
      DocLib.del(docId).then(function () { setDocId(''); return refreshLib(); }).then(function () { toast('از فهرست حذف شد'); });
    });
    libSel.addEventListener('change', function () {
      var id = libSel.value;
      if (!id) { setDocId(''); return; }
      if ((doc.innerText.trim() || doc.querySelector('img,table')) && !confirm('سند انتخابی جایگزین متن فعلی شود؟ تغییرهای ذخیره‌نشده در فهرست از بین می‌روند.')) { libSel.value = docId; return; }
      DocLib.get(id).then(function (d) {
        if (!d) { toast('سند پیدا نشد'); return refreshLib(); }
        var tmp = el('template'); tmp.innerHTML = d.html;
        replaceDocument(sanitize(tmp.content)); fileName = d.name; setDocId(d.id); setHf(d.hf); autosave();
        setStatus('«' + d.name + '» باز شد');
      }).catch(function (err) { toast(err.message || 'باز کردن ناموفق بود'); });
    });
    var libExport = $('#e-libexport'), libImport = $('#e-libimport');
    if (libExport) libExport.addEventListener('click', function () {
      if (!confirm('پشتیبان همهٔ سندهای فهرست بدون رمزگذاری دانلود شود؟')) return;
      DocLib.exportAll().then(function (json) {
        download(new Blob([json], { type: 'application/json' }), 'documents-backup.json');
      }).catch(function (err) { toast(err.message || 'پشتیبان‌گیری ناموفق بود'); });
    });
    if (libImport) libImport.addEventListener('change', function () {
      var f = libImport.files && libImport.files[0]; libImport.value = '';
      if (!f) return;
      if (f.size > 100 * 1024 * 1024) { toast('فایل پشتیبان بیش از حد بزرگ است'); return; }
      f.text().then(function (t) { return DocLib.importAll(t); }).then(function (n) {
        return refreshLib().then(function () { setStatus(n.toLocaleString('fa-IR') + ' سند به فهرست افزوده شد'); toast('بازیابی شد'); });
      }).catch(function (err) { toast(err.message || 'بازیابی ناموفق بود'); });
    });
    refreshLib();
  }
  $('#e-open').addEventListener('change', async function (e) {
    var f = e.target.files && e.target.files[0]; e.target.value = '';
    if (!f) return;
    if (f.size > 15 * 1024 * 1024) { toast('فایل بزرگ‌تر از ۱۵ مگابایت است'); return; }
    if ((doc.innerText.trim() || doc.querySelector('img,table')) && !confirm('سند فعلی با فایل جدید جایگزین شود؟')) return;
    if (/\.docx$/i.test(f.name) && !confirm('متن، قالب‌های پایه، فهرست‌ها، جدول‌ها و تصویرهای PNG/JPEG/GIF وارد می‌شوند (تصویر درون خانهٔ جدول کنار جدول قرار می‌گیرد)؛ ادغام عمودی خانه‌ها، شکل‌ها، پانویس و سربرگ منتقل نمی‌شود. ادامه می‌دهید؟')) return;
    setStatus('در حال باز کردن…');
    try {
      if (/\.docx$/i.test(f.name)) fromBlocks(await DOCX.read(await f.arrayBuffer()));
      else { var text = await f.text(); fromBlocks(text.replace(/^\ufeff/, '').split(/\r?\n/).map(function (l) { var h = /^(#{1,3})\s+(.*)$/.exec(l); return h ? { type: 'h' + h[1].length, runs: [{ text: h[2] }] } : { type: 'p', runs: l ? [{ text: l }] : [] }; })); }
      fileName = f.name; setDocId(''); autosave();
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
    $('#ver').textContent = 'نسخهٔ ' + FAd.toFaDigits(String(m.version || '').replace(/\./g, '٫')) + ' · ' + FAd.toFaDigits((m.laws || []).length) + ' قانون';
  }).catch(function () { /* offline: footer stays short */ });
  selectTab(fromHash(), false, false);
})();
