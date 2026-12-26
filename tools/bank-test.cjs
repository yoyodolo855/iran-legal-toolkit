'use strict';
const assert = require('node:assert/strict');
global.window = {};
require('../docs/assets/legal-search.js');
require('../docs/assets/bank.js');
const bank = window.LocalBank.build(), m = require('../docs/data/manifest.json');
let size = 0;
for (const kind of ['laws','rulings']) for (const doc of m[kind]) {
  const path = kind+'/'+doc.key+'.json';
  const data = require('../docs/data/'+path);
  bank.add(path, data);
  size += data.articles.filter(a=>a[1]).length;
}
assert.equal(bank.size(),size);
assert.deepEqual(bank.query('؟'), []);
const clean = s=>s.replace(/[\s\u200c]+/gu, ' ');
const questions = require('./legal-questions.json');
const hits = questions.map(({question,law,evidence})=>bank.query(question).findIndex(row=>
  row.path==='laws/'+law+'.json' && clean(row.body).includes(clean(evidence))));
console.log('Indexed',size,'of',m.laws.length+m.rulings.length,'collections; no law hint. Top 3 / 8 / total:',
  hits.filter(n=>n>=0 && n<3).length,hits.filter(n=>n>=0).length,hits.length);
// Floors scale with the fixture count (percentages), so removing a law never hides a regression.
assert(hits.filter(n=>n>=0 && n<3).length/hits.length >= 0.60);
assert(hits.filter(n=>n>=0).length/hits.length >= 0.74);
