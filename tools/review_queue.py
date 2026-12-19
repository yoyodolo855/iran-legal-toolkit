#!/usr/bin/env python3
"""Print a deterministic manual review queue as JSON. No legal conclusions.

IDs are docs/data/<document>.json#<one-based articles row> (extension omitted).
Spans are zero-based, half-open Unicode offsets in the original body.
P1: ambiguous citation or missing target inside an internal numbering gap.
P2: other unmatched citation. P3: structural checks, including inclusive
numbering ranges and repeated labels. A gap does not imply missing law.
"""
from collections import Counter, defaultdict
import json

if __package__:
    from . import legal_graph
else:
    import legal_graph


FLAGS = ('missing', 'ambiguous', 'gaps', 'duplicates')


def build_report(graph):
    rows = defaultdict(list)
    for doc, uid in graph['contains']:
        scope = 'rulings' if doc.startswith('rulings/') else doc
        rows[scope, graph['nodes'][uid]].append(uid)

    items = []
    ranges = defaultdict(list)
    for doc, kind, start, end in graph['gaps']:
        ranges[doc, kind].append((start, end))
        bounds = [uid for n in (start - 1, end + 1)
                  for uid in sorted(rows[doc, f'{kind} {n}'])]
        items.append(dict(flag='gaps', priority='P3', document=doc, kind=kind,
                          start=start, end=end, boundary_rows=bounds,
                          classification='single_gap' if start == end else 'range_gap'))

    for group in graph['duplicates']:
        docs = sorted({uid.split('#')[0] for uid in group})
        items.append(dict(flag='duplicates', priority='P3', documents=docs,
                          label=graph['nodes'][group[0]], rows=sorted(group),
                          classification='cross_document_label' if len(docs) > 1
                          else 'repeated_label'))

    for flag in ('missing', 'ambiguous'):
        for ref in graph[flag]:
            docs = sorted(ref['documents'])
            label = ref['label']
            item = dict(ref, flag=flag, documents=docs, priority='P1')
            if flag == 'ambiguous':
                item['classification'] = ('multiple_documents' if len(docs) > 1
                                          else 'multiple_rows')
                item['matching_rows'] = sorted(uid for doc in docs for uid in rows[doc, label])
            else:
                kind, num = label.split(' ', 1)
                gap = next(([a, b] for a, b in ranges[docs[0], kind]
                            if num.isdecimal() and a <= int(num) <= b), None)
                if gap:
                    item.update(classification='target_in_gap', gap=gap)
                else:
                    item.update(priority='P2', classification='unmatched_label')
            items.append(item)

    items.sort(key=lambda i: (i['priority'], i['flag'], json.dumps(i, sort_keys=True)))
    counts = Counter(i['flag'] for i in items)
    return dict(total=len(items), counts={k: counts[k] for k in FLAGS},
                gap_numbers=sum(b - a + 1 for _, _, a, b in graph['gaps']),
                priorities=dict(Counter(i['priority'] for i in items)),
                classifications=dict(Counter(i['classification'] for i in items)),
                items=items)


if __name__ == '__main__':
    print(json.dumps(build_report(legal_graph.build_graph()), ensure_ascii=False,
                     sort_keys=True, indent=2))
