import json
from pathlib import Path
import tempfile
import unittest

if __package__:
    from . import legal_graph as graph
else:
    import legal_graph as graph


class AuditTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.body = 'sample: مواد ١ و ۳ قانون کار؛ ماده ۲ قانون کار؛ ماده ۷ این قانون'
        manifest = {}
        for folder, rows in [
            ('laws', [['مادهٔ ۱', 'ماده ۱ مکرر این قانون؛ رأی وحدت رویهٔ ۸۰۱'],
                      ['ماده ۱ مکرر', ''], ['ماده ۳', ''], ['ماده ۳', '']]),
            ('rulings', [['رأی وحدت رویهٔ ۸۰۱', self.body]])
        ]:
            (self.root / folder).mkdir()
            entry = dict(key='test', title='قانون کار')
            entry['articles' if folder == 'laws' else 'items'] = len(rows)
            manifest[folder] = [entry]
            (self.root / folder / 'test.json').write_text(
                json.dumps(dict(key='test', articles=rows)), encoding='utf8')
        (self.root / 'manifest.json').write_text(json.dumps(manifest), encoding='utf8')
        self.result = graph.build_graph(self.root)

    def test_targets_and_evidence(self):
        result = self.result
        self.assertEqual(len(result['contains']), 5)
        self.assertEqual([e['target'] for e in result['references']],
                         ['laws/test#2', 'rulings/test#1', 'laws/test#1'])
        start, end = result['references'][-1]['span']
        self.assertEqual(self.body[start:end], 'مواد ١ و ۳ قانون کار')
        self.assertEqual([e['label'] for e in result['missing']], ['ماده 2'])
        self.assertEqual(len(result['ambiguous']), 1)
        self.assertEqual(result['duplicates'], [['laws/test#3', 'laws/test#4']])
        self.assertEqual(result['gaps'], [['laws/test', 'ماده', 2, 2]])

    def test_export(self):
        output = self.root / 'audit.json'
        graph.export(self.result, output)
        self.assertNotIn('sample', output.read_text(encoding='utf8'))
        self.assertEqual(json.loads(output.read_bytes()), graph.build_graph(self.root))
        with self.assertRaises(FileExistsError):
            graph.export({}, output)
        with self.assertRaises(ValueError):
            graph.export({}, graph.ROOT / 'audit.json')


if __name__ == '__main__':
    unittest.main()
