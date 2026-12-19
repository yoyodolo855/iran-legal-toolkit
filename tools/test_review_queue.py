import unittest

if __package__:
    from . import review_queue as queue
else:
    import review_queue as queue


class ReviewTest(unittest.TestCase):
    def test_evidence_and_boundaries(self):
        doc = 'laws/a'
        ids = [doc + '#' + str(n) for n in (1, 2, 3)]
        ref = dict(source=ids[0], documents=[doc], span=[0, 19])
        graph = dict(nodes=dict(zip(ids, ['ماده 1', 'ماده 4', 'ماده 4'])),
                     contains=[[doc, uid] for uid in ids], gaps=[[doc, 'ماده', 2, 3]],
                     missing=[dict(ref, label=s) for s in ('ماده 2', 'ماده 3', 'ماده 2 مکرر', 'اصل 2')],
                     ambiguous=[dict(ref, label='ماده 4')], duplicates=[ids[1:]])
        report = queue.build_report(graph)
        self.assertEqual(report['priorities'], {'P1': 3, 'P2': 2, 'P3': 2})
        items = report['items']
        self.assertEqual(items[0]['matching_rows'], ids[1:])
        self.assertEqual(items[-1]['boundary_rows'], ids)
        self.assertEqual(items[-2]['rows'], ids[1:])
        self.assertEqual({i['label'] for i in items[1:3]}, {'ماده 2', 'ماده 3'})
        graph['missing'].reverse()
        graph['contains'].reverse()
        self.assertEqual(queue.build_report(graph), report)

    def test_corpus_coverage(self):
        graph = queue.legal_graph.build_graph()
        report = queue.build_report(graph)
        self.assertEqual(report['gap_numbers'], graph['counts']['gap_numbers'])
        for flag in queue.FLAGS:
            items = [i for i in report['items'] if i['flag'] == flag]
            self.assertEqual(len(items), graph['counts'][flag])
            if flag == 'duplicates':
                actual = [i['rows'] for i in items]
                expected = [sorted(group) for group in graph[flag]]
            elif flag == 'gaps':
                actual = [[i[k] for k in ('document', 'kind', 'start', 'end')] for i in items]
                expected = graph[flag]
            else:
                actual = [{k: i[k] for k in ('source', 'span', 'documents', 'label')} for i in items]
                expected = graph[flag]
            self.assertCountEqual(actual, expected)


if __name__ == '__main__':
    unittest.main()
