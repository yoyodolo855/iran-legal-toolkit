/* Local document library in IndexedDB. Nothing leaves the browser. */
(function () {
  'use strict';
  var DB = 'ilt-docs', STORE = 'docs', dbp;
  function open() {
    if (dbp) return dbp;
    dbp = new Promise(function (resolve, reject) {
      if (typeof indexedDB === 'undefined') { reject(new Error('این مرورگر IndexedDB ندارد.')); return; }
      var r = indexedDB.open(DB, 1);
      r.onupgradeneeded = function () { r.result.createObjectStore(STORE, { keyPath: 'id' }); };
      r.onsuccess = function () { resolve(r.result); };
      r.onerror = function () { dbp = null; reject(r.error || new Error('باز کردن پایگاه محلی ناموفق بود.')); };
    });
    return dbp;
  }
  function tx(mode, fn) {
    return open().then(function (db) {
      return new Promise(function (resolve, reject) {
        var t = db.transaction(STORE, mode), s = t.objectStore(STORE), out = fn(s);
        t.oncomplete = function () { resolve(out && 'result' in out ? out.result : undefined); };
        t.onerror = t.onabort = function () { reject(t.error || new Error('ذخیرهٔ محلی ناموفق بود.')); };
      });
    });
  }
  function clean(name) { return String(name || 'سند').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 80) || 'سند'; }
  var api = {
    list: function () {
      return tx('readonly', function (s) { return s.getAll(); }).then(function (all) {
        return (all || []).map(function (d) { return { id: d.id, name: d.name, updated: d.updated }; })
          .sort(function (a, b) { return b.updated - a.updated; });
      });
    },
    get: function (id) { return tx('readonly', function (s) { return s.get(String(id)); }); },
    put: function (doc) {
      var rec = { id: String(doc.id || Date.now().toString(36) + Math.random().toString(36).slice(2, 8)), name: clean(doc.name), html: String(doc.html || ''), hf: doc.hf || null, updated: Date.now() };
      return tx('readwrite', function (s) { s.put(rec); }).then(function () { return rec; });
    },
    del: function (id) { return tx('readwrite', function (s) { s.delete(String(id)); }); }
  };
  if (typeof window !== 'undefined') window.DocLib = api;
})();
