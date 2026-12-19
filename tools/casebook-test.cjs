'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const file = require.resolve('../docs/assets/casebook.js');
const { transact, backup } = require(file);

// Model structured cloning, transaction completion and abort without browser dependencies.
function memoryDB() {
  let saved;
  return {
    transaction(name, mode) {
      assert.equal(name, 'book');
      let staged = structuredClone(saved), aborted = false;
      const request = { result: staged };
      const tx = {
        abort() { aborted = true; },
        objectStore() {
          return {
            get: () => request,
            put(value) { assert.equal(mode, 'readwrite'); staged = value; },
            clear() { assert.equal(mode, 'readwrite'); staged = undefined; }
          };
        }
      };
      queueMicrotask(() => {
        request.onsuccess();
        if (aborted) return tx.onabort();
        saved = structuredClone(staged);
        tx.oncomplete();
      });
      return tx;
    }
  };
}

const create = { type: 'create', name: 'اول', id: 'a' };
test('separate cases, literal plain text, OCR provenance and timeline in backup', async () => {
  const db = memoryDB();
  await transact(db, create);
  await transact(db, { type: 'create', name: 'دوم', id: 'b' });
  const text = '<img src=x onerror=alert(1)>\nسند';
  await transact(db, { type: 'document', id: 'a', text });
  await transact(db, { type: 'document', id: 'b', text: '۱۲۳', ocr: true });
  for (const note of ['یک', 'دو']) await transact(db, { type: 'note', id: 'a', text: note });
  const snapshot = JSON.parse(backup(await transact(db)));
  assert.equal(snapshot.version, 1);
  const [a, b] = snapshot.cases;
  assert.equal(a.documents.length, 1);
  assert.equal(a.documents[0].text, text);
  assert.equal(a.documents[0].source, 'text');
  assert.equal(b.documents[0].source, 'ocr');
  assert.deepEqual(a.notes.map(n => n.text), ['یک', 'دو']);
  assert.ok(a.notes.every(n => Number.isFinite(Date.parse(n.createdAt))));
  assert.deepEqual(b.notes, []);
  await transact(db, { type: 'delete', id: 'a' });
  assert.deepEqual(await transact(db), [b]);
  await transact(db, { type: 'clear' });
  assert.deepEqual(await transact(db), []);
});

test('invalid and stale writes abort without replacing saved records', async () => {
  const db = memoryDB();
  const initial = await transact(db, create);
  await assert.rejects(transact(db, { ...create, name: ' اول ', id: 'b' }), /name/);
  await assert.rejects(transact(db, { type: 'note', id: 'a', text: ' ' }), /empty/);
  await assert.rejects(transact(db, { type: 'document', id: 'gone', text: 'x' }), /missing/);
  assert.deepEqual(await transact(db), initial);
});

test('RTL mount waits for consent; denied storage returns to opt-in', async () => {
  let opens = 0;
  const element = tag => ({ tag, setAttribute() {}, replaceChildren(...nodes) { this.children = nodes; } });
  const root = element('section');
  const source = fs.readFileSync(file, 'utf8');
  assert.doesNotMatch(source, /innerHTML|insertAdjacentHTML|fetch\s*\(|XMLHttpRequest|sendBeacon/);
  vm.runInNewContext(source, {
    document: { getElementById: id => id === 'casebook' && root, createElement: element },
    window: { addEventListener() {} },
    indexedDB: { open() { opens++; throw new Error('blocked'); } }
  });
  assert.equal(root.dir, 'rtl');
  const panel = root.children.find(node => node.tag === 'fieldset');
  assert.equal(opens, 0);
  await panel.children[0].onclick();
  assert.equal(opens, 1);
  assert.equal(panel.disabled, false);
  assert.match(root.children.at(-1).textContent, /مرورگر/);
});
