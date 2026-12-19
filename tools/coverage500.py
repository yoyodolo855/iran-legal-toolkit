"""Offline generated exact citations, separate from manual QA and legal advice.
Run with Python 3 and Node; --json prints verified cases to stdout.
"""
import argparse
from collections import Counter
from hashlib import sha256
from itertools import zip_longest
import json
from pathlib import Path
import re
import subprocess

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'docs/data'
SIZE = 500


def read(path):
    return json.loads(path.read_text(encoding='utf8'))


def generate():
    # Stable hash order within each law, then round robin so small laws count.
    groups = []
    for law in sorted(read(DATA / 'manifest.json')['laws'], key=lambda x: x['key']):
        key = law['key']
        doc = read(DATA / 'laws' / (key + '.json'))
        rows = doc['articles']
        if doc['key'] != key or len(rows) != law['articles']:
            raise ValueError('Manifest mismatch: ' + key)
        counts = Counter(label for label, _ in rows)
        group = []
        for pos, (label, body) in enumerate(rows, 1):
            if counts[label] != 1 or not re.fullmatch(r'(?:مادهٔ?|اصل) [۰-۹0-9]+(?: مکرر)?', label):
                continue
            evidence = body.strip()[:120].rstrip()
            if len(evidence.split()) < 4:
                continue
            group.append(dict(law=key, row=pos, label=label, evidence=evidence,
                              query=label + ' ' + law['title']))
        if not group:
            raise ValueError('No eligible citations: ' + key)
        groups.append(sorted(group, key=lambda c: sha256(c['query'].encode()).digest()))
    cases = [case for batch in zip_longest(*groups) for case in batch if case][:SIZE]
    if len({c['query'] for c in cases}) != SIZE:
        raise ValueError('Need 500 distinct exact citations')
    return cases


# Run the shipped lookup offline, passing only queries, never expected targets.
LOOKUP = r"""
global.window = {};
require('./docs/assets/legal-search.js');
const manifest = require('./docs/data/manifest.json');
const getJson = path => require('./docs/data/' + path);
(async () => {
  const queries = JSON.parse(require('fs').readFileSync(0, 'utf8'));
  const results = [];
  for (const query of queries)
    results.push(await window.LegalSearch.lookup(query, manifest, getJson));
  process.stdout.write(JSON.stringify(results));
})().catch(error => { console.error(error); process.exitCode = 1; });
"""


def verify(cases):
    queries = [c['query'] for c in cases]
    if len(cases) != SIZE or len(set(queries)) != SIZE:
        raise ValueError('Expected 500 unique queries')
    output = subprocess.check_output(['node', '-e', LOOKUP], cwd=ROOT,
                                     input=json.dumps(queries).encode())
    results = json.loads(output)
    if len(results) != SIZE:
        raise ValueError('Incomplete lookup results')
    docs = {}
    for case, hits in zip(cases, results):
        path = 'laws/' + case['law'] + '.json'
        if path not in docs:
            docs[path] = read(DATA / path)
        doc = docs[path]
        label, body = doc['articles'][case['row'] - 1]
        expected = dict(title=doc['title'] + ' — ' + label, text=body, url='data/' + path)
        if (case['row'] < 1 or label != case['label'] or hits != [expected]
                or len(case['evidence'].split()) < 4 or case['evidence'] not in body):
            raise ValueError('Exact retrieval or evidence mismatch: ' + case['query'])


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--json', action='store_true')
    args = parser.parse_args()
    cases = generate()
    verify(cases)
    if args.json:
        print(json.dumps(cases, ensure_ascii=False, indent=2))
    else:
        print('Generated exact retrieval: 500/500 across', len({c['law'] for c in cases}), 'laws')
