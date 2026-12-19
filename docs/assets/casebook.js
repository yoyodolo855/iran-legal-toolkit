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
    if (action.type === 'note') current.notes.push(entry);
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

  function backup(cases) {
    return JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), cases }, null, 2);
  }

  if (typeof document === 'undefined') {
    if (typeof module !== 'undefined') module.exports = { change, transact, backup };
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
            name: 'نام غیرتکراری وارد کنید.', empty: 'متن وارد کنید.',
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
      const source = field('نوع ورودی', 'select');
      source.append(new Option('سند متنی', 'text'), new Option('سند OCR', 'ocr'), new Option('یادداشت زمانی', 'note'));
      panel.append(button('ذخیره در پرونده', () => refresh({
        type: source.value === 'note' ? 'note' : 'document',
        id, text: draft.value, ocr: source.value === 'ocr'
      }, id), true));
      for (const [title, entries] of [['اسناد', current.documents], ['خط زمانی یادداشت‌ها', current.notes]]) {
        panel.append(el('h3', title));
        for (const entry of entries) {
          const item = el('details');
          const date = new Date(entry.createdAt).toLocaleString('fa-IR');
          const body = el('p', entry.text);
          body.style.whiteSpace = 'pre-wrap';
          body.style.overflowWrap = 'anywhere';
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
