// Load with defer alongside <section id="casebook"></section>.
(() => {
  'use strict';

  function change(cases, action) {
    if (action.type === 'clear') return [];
    if (action.type === 'create') {
      const name = action.name.trim();
      if (!name || cases.some(c => c.name === name)) throw new Error('name');
      return [...cases, { id: action.id, name, documents: [], notes: [] }];
    }
    const current = cases.find(c => c.id === action.id);
    if (!current) throw new Error('missing');
    if (action.type === 'delete') return cases.filter(c => c !== current);
    if (!action.text.trim()) throw new Error('empty');
    const entry = { text: action.text, createdAt: new Date().toISOString() };
    if (action.type === 'deadline') {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(action.due || '') || !Number.isFinite(Date.parse(action.due))) throw new Error('date');
      entry.due = action.due;
      (current.deadlines = current.deadlines || []).push(entry);
      current.deadlines.sort((a, b) => a.due.localeCompare(b.due));
    } else if (action.type === 'note') current.notes.push(entry);
    else if (action.type === 'document') {
      entry.source = action.ocr ? 'ocr' : 'text';
      current.documents.push(entry);
    } else throw new Error('unknown');
    return cases;
  }

  // Read and modify the latest snapshot in one transaction, even across tabs.
  function transact(db, action) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction('book', action ? 'readwrite' : 'readonly');
      const store = tx.objectStore('book');
      let result, failure;
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(failure || tx.error || new Error('abort'));
      const request = store.get('cases');
      request.onsuccess = () => {
        try {
          result = request.result || [];
          if (action) {
            result = change(result, action);
            if (result.length) store.put(result, 'cases');
            else store.clear();
          }
        } catch (error) {
          failure = error;
          tx.abort();
        }
      };
    });
  }

  // Mask common identifiers before sharing text. Heuristic: always review the result.
  const DIGIT = '[0-9۰-۹٠-٩]';
  const REDACT = [
    [new RegExp('(?:IR|ir)\\s?' + DIGIT + '{2}(?:[\\s-]?' + DIGIT + '{4}){5}[\\s-]?' + DIGIT + '{2}(?!' + DIGIT + ')', 'g'), '[شبا]'],
    [new RegExp('(?<!' + DIGIT + ')' + DIGIT + '{4}(?:[\\s-]?' + DIGIT + '{4}){3}(?!' + DIGIT + ')', 'g'), '[شمارهٔ کارت]'],
    [new RegExp('(?<!' + DIGIT + ')(?:\\+98|0098|0|۰)?[9۹]' + DIGIT + '{9}(?!' + DIGIT + ')', 'g'), '[تلفن همراه]'],
    [new RegExp('(?<!' + DIGIT + ')' + DIGIT + '{3}-?' + DIGIT + '{6}-?' + DIGIT + '(?!' + DIGIT + ')', 'g'), '[کد ملی]'],
    [/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '[ایمیل]']
  ];
  function redact(text, terms = []) {
    let out = String(text), count = 0;
    for (const [re, label] of REDACT) out = out.replace(re, () => (count++, label));
    for (const term of terms.map(t => String(t).trim()).filter(t => t.length > 1).sort((a, b) => b.length - a.length)) {
      const re = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g');
      out = out.replace(re, () => (count++, '[نام]'));
    }
    return { text: out, count };
  }

  const fold = s => String(s).normalize('NFKC').replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/[\u064B-\u065F\u200c]/g, '').replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).toLowerCase();
  // Search every case's documents, notes and deadlines locally. Returns snippets.
  function search(cases, query, limit = 50) {
    const words = fold(query).split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    const hits = [];
    for (const c of cases) {
      for (const [kind, list] of [['document', c.documents], ['note', c.notes], ['deadline', c.deadlines || []]]) {
        for (const e of list) {
          const f = fold(e.text);
          if (!words.every(w => f.includes(w))) continue;
          const at = Math.max(0, f.indexOf(words[0]) - 40);
          hits.push({ caseId: c.id, caseName: c.name, kind, createdAt: e.createdAt, due: e.due, snippet: (at ? '…' : '') + e.text.slice(at, at + 120) });
          if (hits.length >= limit) return hits;
        }
      }
    }
    return hits;
  }

  // Add whole days to an ISO date in UTC (no time-zone drift). Legal counting rules are the user's call.
  function addDays(iso, days) {
    const d = new Date(iso + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + Number(days));
    return d.toISOString().slice(0, 10);
  }
  function upcoming(cases, todayIso, within = 30) {
    const end = addDays(todayIso, within), out = [];
    for (const c of cases) for (const e of c.deadlines || []) if (e.due <= end) out.push({ caseName: c.name, due: e.due, text: e.text, overdue: e.due < todayIso });
    return out.sort((a, b) => a.due.localeCompare(b.due));
  }

  function backup(cases) {
    return JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), cases }, null, 2);
  }

  if (typeof document === 'undefined') {
    if (typeof module !== 'undefined') module.exports = { change, transact, backup, redact, search, addDays, upcoming };
    return;
  }

  function mount() {
    const root = document.getElementById('casebook');
    if (!root) return;
    root.dir = 'rtl';
    root.lang = 'fa';
    const el = (tag, text = '') => {
      const node = document.createElement(tag);
      node.textContent = text;
      return node;
    };
    const panel = el('fieldset');
    const status = el('p');
    status.setAttribute('role', 'status');
    root.replaceChildren(el('h2', 'دفتر پرونده‌ها'),
      el('p', 'اطلاعات فقط در همین مرورگر و بدون رمزگذاری ذخیره می‌شود. کاربران این مرورگر ممکن است به آن دسترسی داشته باشند. پاک کردن داده‌های سایت آن را حذف می‌کند.'), panel, status);
    let db, session = 0;

    function close() {
      session++;
      if (db) db.close();
      db = null;
      panel.disabled = false;
      status.textContent = '';
      panel.replaceChildren(button('فعال‌سازی دفتر محلی برای این نوبت', open, true));
    }

    function button(label, run, primary = false) {
      const node = el('button', label);
      node.type = 'button';
      node.className = primary ? 'btn primary' : 'btn';
      node.onclick = async () => {
        const token = session;
        panel.disabled = true;
        status.textContent = '';
        try { await run(); }
        catch (error) {
          if (token !== session) return;
          if (!db || !panel.querySelector('select')) close();
          status.textContent = ({
            name: 'نام غیرتکراری وارد کنید.', empty: 'متن وارد کنید.', date: 'تاریخ مهلت را کامل وارد کنید.',
            missing: 'پرونده حذف شده است. دفتر را دوباره باز کنید.'
          })[error.message] || 'عملیات انجام نشد. دسترسی و فضای ذخیره‌سازی مرورگر را بررسی کنید.';
        } finally {
          if (token === session) panel.disabled = false;
        }
      };
      return node;
    }

    async function open() {
      const token = session;
      const connection = await new Promise((resolve, reject) => {
        const request = indexedDB.open('ilt-casebook', 1);
        request.onupgradeneeded = () => request.result.createObjectStore('book');
        request.onerror = () => reject(request.error);
        request.onsuccess = () => resolve(request.result);
      });
      if (token !== session) return connection.close();
      db = connection;
      db.onversionchange = db.onclose = close;
      await refresh();
    }

    async function refresh(action, selected) {
      const token = session;
      const cases = await transact(db, action);
      if (session !== token) return;
      if (action?.type === 'clear') return close();
      render(cases, selected);
      if (action) status.textContent = 'تغییرات ذخیره شد.';
    }

    function field(label, tag) {
      const wrapper = el('label', label + ' ');
      const input = el(tag);
      input.autocomplete = 'off';
      input.spellcheck = false;
      wrapper.append(input);
      panel.append(wrapper);
      return input;
    }

    async function download() {
      if (!confirm('پشتیبان همهٔ پرونده‌ها بدون رمزگذاری دانلود شود؟')) return;
      const token = session;
      const cases = await transact(db);
      if (token !== session) return;
      const link = el('a');
      link.href = URL.createObjectURL(new Blob([backup(cases)], { type: 'application/json' }));
      link.download = 'casebook.json';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    }

    function render(cases, selected) {
      panel.replaceChildren(button('بستن و پنهان کردن دفتر', close), el('hr'));
      const name = field('نام پروندهٔ جدید', 'input');
      name.maxLength = 100;
      let draft;
      const discard = () => !draft?.value || confirm('متن ذخیره‌نشده کنار گذاشته شود؟');
      panel.append(button('ایجاد پرونده', () => {
        if (!discard()) return;
        const id = crypto.getRandomValues(new Uint32Array(4)).join('-');
        return refresh({ type: 'create', id, name: name.value }, id);
      }, true));
      if (!cases.length) return;
      const today = new Date().toISOString().slice(0, 10), soon = upcoming(cases, today, 30);
      if (soon.length) {
        panel.append(el('h3', 'مهلت‌های ۳۰ روز آینده (همهٔ پرونده‌ها)'));
        const ul = el('ul');
        for (const d of soon) ul.append(el('li', (d.overdue ? '⚠ گذشته — ' : '') + new Date(d.due + 'T00:00:00Z').toLocaleDateString('fa-IR', { timeZone: 'UTC' }) + ' · ' + d.caseName + ' · ' + d.text.slice(0, 80)));
        panel.append(ul);
      }
      panel.append(el('hr'));
      const q = field('جست‌وجو در همهٔ پرونده‌ها', 'input');
      const results = el('div');
      panel.append(button('جست‌وجو', () => {
        const hits = search(cases, q.value);
        results.replaceChildren(el('p', hits.length ? hits.length.toLocaleString('fa-IR') + ' نتیجه' : 'نتیجه‌ای پیدا نشد.'));
        for (const h of hits) {
          const kind = { document: 'سند', note: 'یادداشت', deadline: 'مهلت' }[h.kind];
          const row = el('p', h.caseName + ' · ' + kind + ' — ' + h.snippet);
          row.style.overflowWrap = 'anywhere';
          results.append(row);
        }
      }), results);
      const current = cases.find(c => c.id === selected) || cases[0];
      const id = current.id;
      panel.append(el('hr'));
      const picker = field('پروندهٔ فعال', 'select');
      for (const c of cases) picker.append(new Option(c.name, c.id));
      picker.value = id;
      picker.onchange = () => {
        if (discard()) render(cases, picker.value);
        else picker.value = id;
      };
      panel.append(button('حذف این پرونده', () => {
        if (confirm('پروندهٔ «' + current.name + '» با تمام اسناد و یادداشت‌ها حذف شود؟')) {
          return refresh({ type: 'delete', id });
        }
      }), el('p', 'متن ساده یا خروجی OCR را بچسبانید. نام‌ها و اعداد را با اصل سند تطبیق دهید.'));
      draft = field('متن سند یا یادداشت', 'textarea');
      draft.rows = 5;
      panel.append(el('br'));
      const terms = field('نام‌هایی که باید پوشانده شوند (با ویرگول جدا کنید)', 'input');
      panel.append(button('پوشاندن اطلاعات شخصی متن', () => {
        const r = redact(draft.value, terms.value.split(/[,،]/));
        draft.value = r.text;
        status.textContent = r.count ? r.count.toLocaleString('fa-IR') + ' مورد پوشانده شد. نتیجه را خط‌به‌خط بازبینی کنید؛ این روش الگو‌محور است و ممکن است موردی را نیابد.' : 'موردی برای پوشاندن پیدا نشد؛ متن را خودتان بازبینی کنید.';
      }));
      const files = el('input');
      files.type = 'file'; files.multiple = true; files.accept = '.txt,.md,text/plain';
      const fileLabel = el('label', 'افزودن چند فایل متنی (مثلاً خروجی OCR صفحه‌به‌صفحه) ');
      fileLabel.append(files); panel.append(fileLabel);
      files.onchange = async () => {
        const list = [...files.files].sort((a, b) => a.name.localeCompare(b.name, 'fa', { numeric: true }));
        files.value = '';
        if (!list.length) return;
        if (list.some(f => f.size > 2 * 1024 * 1024)) { status.textContent = 'هر فایل باید کمتر از ۲ مگابایت باشد.'; return; }
        const parts = [];
        for (const f of list) parts.push('— ' + f.name + ' —\n' + (await f.text()).replace(/^\ufeff/, ''));
        draft.value = (draft.value ? draft.value + '\n\n' : '') + parts.join('\n\n');
        status.textContent = list.length.toLocaleString('fa-IR') + ' فایل به‌ترتیب نام در کادر متن آمد؛ پیش از ذخیره بازبینی کنید.';
      };
      const source = field('نوع ورودی', 'select');
      source.append(new Option('سند متنی', 'text'), new Option('سند OCR', 'ocr'), new Option('یادداشت زمانی', 'note'));
      panel.append(button('ذخیره در پرونده', () => refresh({
        type: source.value === 'note' ? 'note' : 'document',
        id, text: draft.value, ocr: source.value === 'ocr'
      }, id), true));
      panel.append(el('h3', 'افزودن مهلت'));
      const due = field('تاریخ مهلت (میلادی، از تقویم مرورگر)', 'input');
      due.type = 'date';
      const base = field('یا: تاریخ ابلاغ/شروع', 'input');
      base.type = 'date';
      const days = field('+ تعداد روز', 'input');
      days.type = 'number'; days.min = '1'; days.max = '3650';
      panel.append(button('محاسبهٔ تاریخ', () => {
        if (!base.value || !(Number(days.value) > 0)) { status.textContent = 'تاریخ شروع و تعداد روز را وارد کنید.'; return; }
        due.value = addDays(base.value, Math.floor(Number(days.value)));
        status.textContent = 'شمارش ساده روزهای تقویمی است؛ قاعدهٔ احتساب روز ابلاغ، تعطیلات و مسافت را خودتان با قانون مربوط تطبیق دهید.';
      }));
      const what = field('شرح مهلت', 'input');
      what.maxLength = 300;
      panel.append(button('ذخیرهٔ مهلت', () => refresh({ type: 'deadline', id, due: due.value, text: what.value }, id), true));
      for (const [title, entries] of [['مهلت‌ها', current.deadlines || []], ['اسناد', current.documents], ['خط زمانی یادداشت‌ها', current.notes]]) {
        panel.append(el('h3', title));
        for (const entry of entries) {
          const item = el('details');
          const date = new Date(entry.createdAt).toLocaleString('fa-IR');
          const body = el('p', entry.text);
          body.style.whiteSpace = 'pre-wrap';
          body.style.overflowWrap = 'anywhere';
          if (entry.due) { item.append(el('summary', new Date(entry.due + 'T00:00:00Z').toLocaleDateString('fa-IR', { timeZone: 'UTC' }) + ' — ' + entry.text.slice(0, 60))); panel.append(item); continue; }
          item.append(el('summary', date + (entry.source === 'ocr' ? ' (OCR)' : '') + ' — ' + entry.text.slice(0, 36)), body);
          panel.append(item);
        }
      }
      panel.append(el('hr'), button('دریافت پشتیبان JSON', download), button('حذف همهٔ پرونده‌ها', () => {
        if (confirm('تمام پرونده‌های این مرورگر برای همیشه حذف شوند؟ فایل‌های پشتیبان باقی می‌مانند.')) {
          return refresh({ type: 'clear' });
        }
      }));
    }

    close();
    window.addEventListener('pagehide', close);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount, { once: true });
  else mount();
})();
