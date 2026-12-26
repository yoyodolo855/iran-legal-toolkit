// Offline: node tools/route-test.cjs. Checks the staged-routing map (docs/data/route.json).
'use strict';
const assert = require('node:assert/strict');
global.window = {};
require('../docs/assets/legal-search.js');
require('../docs/assets/bank.js');
const map = require('../docs/data/route.json'), manifest = require('../docs/data/manifest.json');
const { rank } = window.LegalSearch;
assert.deepEqual(map.laws.map(l => l.key), manifest.laws.map(l => l.key));
// The map is an outline plus word counts; it must not carry article bodies.
for (const law of map.laws) {
  assert(Array.isArray(law.outline) && typeof law.terms === 'string', law.key);
  for (const [level, title, at] of law.outline) assert(level >= 2 && level <= 6 && title.length <= 160 && Number.isInteger(at), law.key);
  assert(law.terms.split(' ').every(p => /^[^\s:]+:\d+$/.test(p)), law.key);
}
const route = window.LocalBank.router(map);
assert.deepEqual(route('؟'), []);
assert.equal(route('حضانت فرزند پس از طلاق', 1)[0].key, 'family');
const questions = require('./legal-questions.json');
const clean = s => s.replace(/[\s\u200c]+/gu, ' ');
let top1 = 0, top3 = 0, found = 0;
for (const q of questions) {
  const keys = route(q.question, 3).map(r => r.key);
  if (keys[0] === q.law) top1++;
  if (keys.includes(q.law)) top3++;
  // End to end: route to 3 laws, then BM25 top 3 inside each, without loading the other laws.
  if (keys.includes(q.law) && rank(require('../docs/data/laws/' + q.law + '.json').articles, q.question)
    .some(a => clean(a[1]).includes(clean(q.evidence)))) found++;
}
console.log('Routing (no law hint) top1 / top3 / article found:', top1, top3, found, 'of', questions.length);
assert(top1 / questions.length >= 0.59 && top3 / questions.length >= 0.79 && found / questions.length >= 0.68, 'routing regressed');
