// Offline: node tools/legal-questions.cjs. Authored fixtures, not expert-reviewed.
'use strict';
const assert = require('node:assert/strict');
const questions = require('./legal-questions.json');
global.window = {};
require('../docs/assets/legal-search.js');
const { rank } = window.LegalSearch;
const clean = s => s.normalize('NFC').replace(/[\s\u200c]+/gu, ' ').trim();
const labels = s => clean(s).replace(/[۰-۹]/g, d => d.charCodeAt(0) & 15);
const seen = [], targets = new Set(), laws = new Set();
assert(questions.length >= 100, 'Need at least 100 questions');
const cases = questions.map(({ question, law, article, evidence }, i) => {
  const id = '#' + (i + 1) + ' ' + law + ':' + article;
  assert(/^[a-z][a-z0-9-]*$/.test(law) && Number.isInteger(article) && article > 0, id);
  assert(!targets.has(law + ':' + article), 'Repeated target ' + id);
  targets.add(law + ':' + article);
  laws.add(law);
  assert(typeof question === 'string' && question.endsWith('؟') && !/(ماده|اصل)\s*[\d۰-۹]/u.test(question), id);
  // Ignore punctuation, digits and common spelling variations for near-duplicates.
  const words = new Set(clean(question).replace(/[يى]/g, 'ی').replace(/ك/g, 'ک')
    .replace(/[أآإ]/g, 'ا').match(/[\p{Script=Arabic}]+/gu)?.filter(w => /\p{L}/u.test(w)));
  assert(words.size >= 5, 'Too few distinct words ' + id);
  for (const other of seen) {
    const common = [...words].filter(w => other.has(w)).length;
    assert(common / (words.size + other.size - common) < 0.8, 'Similar query ' + id);
  }
  seen.push(words);
  const { articles } = require('../docs/data/laws/' + law + '.json');
  const matches = articles.filter(([label]) => labels(label) ===
    (law === 'constitution' ? 'اصل ' : 'مادهٔ ') + article);
  assert.equal(matches.length, 1, 'Missing or ambiguous ' + id);
  const expected = matches[0];
  assert(typeof evidence === 'string' && clean(evidence).length <= 120 &&
    clean(evidence).split(' ').length >= 4 && clean(expected[1]).includes(clean(evidence)),
    'Invalid evidence ' + id + ': ' + evidence);
  return { articles, question, expected };
});
assert(laws.size >= 5, 'Insufficient law diversity');
const hits = cases.filter(({ articles, question, expected }) =>
  rank(articles, question).slice(0, 3).includes(expected)).length;
console.log('Evidence and diversity OK:', cases.length, 'questions across', laws.size, 'laws');
console.log('BM25 Recall@3 (given correct law): %d/%d (%s%%)', hits, cases.length,
  (100 * hits / cases.length).toFixed(2));
// Regression floor, as a share so the corpus can grow or lose a law: raise it when retrieval
// improves, never lower it silently.
const ratio = hits / cases.length;
assert(ratio >= 0.85, 'Recall@3 regressed: ' + hits + ' of ' + cases.length);
