import json
from pathlib import Path
import shlex
import tempfile
import unittest

if __package__:
    from . import context_map as cm
else:
    import context_map as cm


class ContextMapTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        base = self.root / cm.SKILLS
        for name, text in {
            'iran-labor-law/SKILL.md': '---\ndescription: سنوات و اخراج\n---\n# حقوق کار\n## قرارداد کار',
            'iran-labor-law/references/guide.md': '# راهنما\n## بیمه‌ بیکاری\nمتن راهنما',
            'iran-law-texts/SKILL.md': '# متن قوانین',
            'iran-law-texts/references/z.md': '# قانون کار\n## مادهٔ ۱۰\noriginal body\n## مادهٔ ۱۰ مکرر\nother',
            'iran-law-texts/references/a.md': '# قانون مدنی\n## ماده ۱۰\nother',
            'iran-law-texts/rulings/court.md': '# آرا\n## رأی وحدت رویهٔ ۸۷۳ (۱۴۰۴)\n\n**موضوع:** ورشکستگی\nprivate body',
            'iran-law-texts/evals/ignore.md': '# ignored',
        }.items():
            path = base / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(text, encoding='utf8')
        manifest = self.root / cm.MANIFEST
        manifest.parent.mkdir(parents=True)
        manifest.write_text(json.dumps(dict(laws=[dict(key='labor', title='قانون کار')],
                                            rulings=[dict(key='court', title='آرا')])), encoding='utf8')
        self.nodes = cm.build_map(self.root)

    def first(self, phrase):
        return cm.query(self.nodes, phrase, 1)[0]

    def test_map_round_trip(self):
        self.assertEqual({n['type'] for n in self.nodes}, {'skill', 'topic', 'article', 'ruling', 'source'})
        for fmt in ('json', 'jsonl'):
            data = cm.encode(self.nodes, fmt)
            self.assertEqual(data, cm.encode(cm.build_map(self.root), fmt))
            for excluded in ('body', 'ignored', str(self.root)):
                self.assertNotIn(excluded, data)
            index = self.root / fmt
            index.write_text(data, encoding='utf8')
            self.assertEqual(cm.load_index(index), self.nodes)

    def test_routes(self):
        self.assertEqual(self.first('اخراج')['title'], 'حقوق کار')
        self.assertEqual(self.first('بيمه بيكاري')['type'], 'topic')
        self.assertEqual(self.first('ورشکستگی')['type'], 'ruling')
        self.assertEqual(self.first('رای وحدت رویه شماره ٨٧٣')['type'], 'ruling')
        self.assertEqual(self.first('labor')['type'], 'source')
        for missing in ('رأی ۱۴۰۴', 'ماده ۱', 'unknown', '؟'):
            self.assertEqual(cm.query(self.nodes, missing), [])

    def test_progressive_read(self):
        hit = self.first('مادّه ١٠ قانون كار')
        self.assertTrue(hit['path'].endswith('/references/z.md'))
        self.assertEqual(hit['type'], 'article')
        self.assertNotIn('original body', str(hit))
        cmd = shlex.split(hit['read'])
        self.assertEqual(cmd[:3], ['python3', 'tools/context_map.py', 'read'])
        self.assertEqual(cm.read_section(cmd[3], int(cmd[5]), self.root), '## مادهٔ ۱۰\noriginal body')
        self.assertEqual(cm.read_section(hit['path'], 1, self.root), '# قانون کار')
        self.assertEqual(self.first('ماده ۱۰ مکرر قانون کار')['line'], 4)

    def test_read_scope(self):
        for path in ('../outside', str(cm.MANIFEST), str(cm.SKILLS / 'iran-law-texts/evals/ignore.md')):
            with self.assertRaises(ValueError):
                cm.read_section(path, root=self.root)


if __name__ == '__main__':
    unittest.main()
