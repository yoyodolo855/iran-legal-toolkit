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
  // Validate a library backup; returns clean records (HTML is sanitized again when a document is opened).
  function readBackup(text) {
    var data;
    try { data = JSON.parse(String(text).replace(/^\ufeff/, '')); } catch (e) { throw new Error('فایل پشتیبان سندها معتبر نیست.'); }
    if (!data || data.version !== 1 || data.kind !== 'ilt-docs' || !Array.isArray(data.docs) || data.docs.length > 2000) throw new Error('فایل پشتیبان سندها معتبر نیست.');
    return data.docs.map(function (d) {
      if (!d || typeof d.html !== 'string' || typeof d.name !== 'string' || d.html.length > 30 * 1024 * 1024) throw new Error('فایل پشتیبان سندها معتبر نیست.');
      var hf = d.hf && typeof d.hf === 'object' ? { header: String(d.hf.header || '').slice(0, 300), footer: String(d.hf.footer || '').slice(0, 300), pageNumbers: !!d.hf.pageNumbers } : null;
      return { id: typeof d.id === 'string' ? d.id.slice(0, 64) : '', name: clean(d.name), html: d.html, hf: hf, updated: Number.isFinite(d.updated) ? d.updated : Date.now() };
    });
  }
  function newId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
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
    del: function (id) { return tx('readwrite', function (s) { s.delete(String(id)); }); },
    exportAll: function () {
      return tx('readonly', function (s) { return s.getAll(); }).then(function (all) {
        return JSON.stringify({ version: 1, kind: 'ilt-docs', exportedAt: new Date().toISOString(), docs: all || [] }, null, 2);
      });
    },
    // Adds documents; an id already in the library gets a fresh id instead of being overwritten.
    importAll: function (text) {
      var docs = readBackup(text);
      return tx('readonly', function (s) { return s.getAllKeys(); }).then(function (keys) {
        var taken = new Set(keys || []);
        return tx('readwrite', function (s) {
          docs.forEach(function (d) {
            if (!d.id || taken.has(d.id)) d.id = newId();
            taken.add(d.id); s.put(d);
          });
        });
      }).then(function () { return docs.length; });
    }
  };
  if (typeof window !== 'undefined') window.DocLib = api;
  if (typeof module !== 'undefined') module.exports = { readBackup: readBackup };
})();
