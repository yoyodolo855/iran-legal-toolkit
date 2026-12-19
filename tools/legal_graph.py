#!/usr/bin/env python3
"""Offline corpus audit. IDs are folder/key[#one-based row in articles].
References record explicit mentions, never legal effects. Evidence is a
zero-based half-open Unicode span in that row's original body. Only named
laws, explicit local citations and numbered unification decisions are matched.
Gaps are inclusive internal ranges, not assertions of missing legislation.
"""
import argparse
from collections import defaultdict
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'docs/data'
# One-to-one translation preserves evidence offsets.
TRANS = str.maketrans('۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩يكأ\u200cٔـ',
                      '01234567890123456789یکا   ')
NUMBER = r'\(?\s*[0-9]{1,5}(?![0-9/])\s*\)?(?:\s*مکرر(?:\s+[0-9]+)?)?'
HEAD = re.compile(r'^\s*(ماده|اصل)\s*(' + NUMBER + ')')
DECISION = re.compile(r'\bرای\s+وحدت\s+رویه\s+(?:شماره\s*)?\(?([0-9]{1,5})(?![0-9/])')
LOCAL = {'این قانون', 'این آیین نامه'}


def norm(s):
    return ' '.join(s.translate(TRANS).split())


def number(s):
    return norm(s.replace('(', '').replace(')', ''))


def citations(names):
    titles = '|'.join(r'\s+'.join(map(re.escape, t.split()))
                      for t in sorted(names, key=lambda t: (-len(t), t)))
    return re.compile(r'\b(ماده|مواد|اصل|اصول)\s*(' + NUMBER +
                      r'(?:\s*(?:و|،|,)\s*' + NUMBER + r')*)\s+(?:از\s+)?('
                      + titles + r')(?!\w)')


def build_graph(data=DATA):
    manifest = json.loads((data / 'manifest.json').read_text(encoding='utf8'))
    nodes, contains, bodies = {}, [], {}
    names, index, series = defaultdict(list), defaultdict(list), defaultdict(set)
    for folder in ('laws', 'rulings'):
        for entry in sorted(manifest[folder], key=lambda e: e['key']):
            key = entry['key']
            doc = f'{folder}/{key}'
            if not re.fullmatch('[a-z0-9_-]+', key) or doc in nodes:
                raise ValueError('Invalid or repeated manifest key')
            path = data / (doc + '.json')
            if path.resolve().parent != data.resolve() / folder:
                raise ValueError('Unexpected document location')
            record = json.loads(path.read_text(encoding='utf8'))
            law = folder == 'laws'
            rows = record['articles']
            if record['key'] != key or len(rows) != entry['articles' if law else 'items']:
                raise ValueError(f'Manifest mismatch: {doc}')
            nodes[doc] = 'law' if law else 'collection'
            if law:
                title = norm(entry['title'].split(' (')[0])
                names[title].append(doc)
            for pos, (heading, body) in enumerate(rows, 1):
                uid = f'{doc}#{pos}'
                contains.append([doc, uid])
                bodies[uid] = body
                label = norm(heading)
                match = HEAD.match(label) if law else DECISION.match(label)
                if not match:
                    nodes[uid] = 'section' if law else 'item'
                    continue
                if law:
                    kind, num = match[1], number(match[2])
                    if num.isdecimal():
                        series[doc, kind].add(int(num))
                    target = (doc, kind, num)
                else:
                    target = ('rulings', 'decision', match[1])
                nodes[uid] = ' '.join(target[1:])
                index[target].append(uid)

    for title, key in [('قانون اساسی', 'constitution'),
                       ('قانون آیین دادرسی مدنی', 'civil-procedure')]:
        if 'laws/' + key in nodes and title not in names:
            names[title].append('laws/' + key)
    pattern = citations(set(names) | LOCAL)
    references, missing, ambiguous = [], [], []

    def resolve(match, docs, kind, num):
        evidence = {'source': uid, 'span': list(match.span())}
        ids = index.get((docs[0], kind, num), []) if len(docs) == 1 else []
        if len(ids) == 1:
            references.append(dict(evidence, target=ids[0]))
        else:
            bucket = ambiguous if ids or len(docs) > 1 else missing
            bucket.append(dict(evidence, documents=docs, label=kind + ' ' + num))

    for uid, body in bodies.items():
        doc = uid.split('#')[0]
        text = body.translate(TRANS)
        for m in pattern.finditer(text):
            title = norm(m[3])
            if title in LOCAL and nodes[doc] != 'law':
                continue
            docs = [doc] if title in LOCAL else names[title]
            kind = 'اصل' if m[1] in ('اصل', 'اصول') else 'ماده'
            for part in re.split('[و،,]', m[2]):
                resolve(m, docs, kind, number(part))
        for m in DECISION.finditer(text):
            resolve(m, ['rulings'], 'decision', m[1])

    duplicates = [ids for ids in index.values() if len(ids) > 1]
    gaps = []
    for (doc, kind), numbers in series.items():
        ordered = sorted(numbers)
        for a, b in zip(ordered, ordered[1:]):
            if b > a + 1:
                gaps.append([doc, kind, a + 1, b - 1])
    graph = dict(nodes=nodes, contains=contains, references=references,
                 missing=missing, ambiguous=ambiguous, duplicates=duplicates, gaps=gaps)
    graph['counts'] = {k: len(v) for k, v in graph.items()}
    graph['counts'].update(laws=len(manifest['laws']), collections=len(manifest['rulings']),
                           gap_numbers=sum(b - a + 1 for _, _, a, b in gaps))
    return graph


def export(graph, path):
    dest = path.resolve()
    if ROOT == dest or ROOT in dest.parents:
        raise ValueError('Choose a new JSON file outside the repository')
    with dest.open('x', encoding='utf8') as stream:
        json.dump(graph, stream, ensure_ascii=False, separators=(',', ':'), sort_keys=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--json', type=Path, help='new output file outside repository')
    args = parser.parse_args()
    graph = build_graph()
    if args.json:
        try:
            export(graph, args.json)
        except (ValueError, OSError) as exc:
            parser.error(str(exc))
    print(json.dumps(graph['counts'], sort_keys=True))


if __name__ == '__main__':
    main()
