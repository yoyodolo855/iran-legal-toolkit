"""Run: python3 -B tools/test_qavanin_review.py"""
import io
import json
import unittest
from contextlib import redirect_stdout, redirect_stderr
from unittest.mock import patch

if __package__:
    from . import qavanin_review as q
else:
    import qavanin_review as q


class ReviewTests(unittest.TestCase):
    def setUp(self):
        self.row = dict(label='ماده 1', text='متن  \u064a\u0643')
        self.doc = dict(key='civil', document_id='123', articles=[self.row],
                        source_url='https://qavanin.ir/Law/PrintText/123')
        self.law = dict(key='civil', articles=[['مادهٔ ۱', 'متن یک']])

    def run_cli(self, expected, raw=None):
        original = json.dumps(self.law)
        files = {'export.json': json.dumps(self.doc) if raw is None else raw,
                 'civil.json': original}
        out = io.StringIO()
        with patch.object(q.Path, 'is_file', return_value=True), patch.object(
                q.Path, 'read_text', lambda path, **kw: files[path.name]), patch.object(
                q.Path, 'write_text', side_effect=AssertionError), redirect_stdout(out), \
                redirect_stderr(io.StringIO()):
            self.assertEqual(q.main(['export.json']), expected)
        if expected == 2:
            self.assertEqual(out.getvalue(), '')
        else:
            return json.loads(out.getvalue())['issues']

    def test_equivalent(self):
        self.assertEqual(self.run_cli(0), [])

    def test_missing_and_changed(self):
        self.law['articles'].append(['ماده 2', 'الف'])
        self.doc['articles'].append(dict(label='ماده ۳', text='ب'))
        self.row['text'] = 'تغییر'
        changed, absent, extra = self.run_cli(1)
        self.assertTrue(changed['text_changed'])
        self.assertEqual(absent['missing_from'], 'export')
        self.assertEqual(extra['missing_from'], 'local')

    def test_dates(self):
        self.row['text'] = self.law['articles'][0][1] = '(اصلاحی ۱۴۰۰/۲/۳) متن'
        self.row['amendment_dates'] = ['1400/02/03']
        self.run_cli(0)
        self.row['amendment_dates'].append('۱۴۰۱/۱/۱۰')
        issue, = self.run_cli(1)
        self.assertFalse(issue['text_changed'])
        self.assertEqual(issue['local_dates'], ['1400/02/03'])
        self.assertIn('1401/01/10', issue['export_dates'])
        self.row['amendment_dates'] = ['1400/13/01']
        self.run_cli(2)

    def test_provenance(self):
        for host in ['qavanin.ir.example', 'qavanin.ir' + chr(64) + 'evil.test', 'qavanin.ir:444']:
            self.doc['source_url'] = f'https://{host}/Law/PrintText/123'
            self.run_cli(2)
        for suffix in ['124', '123?x', '123#123', '123/transfer']:
            self.doc['source_url'] = 'https://qavanin.ir/Law/PrintText/' + suffix
            self.run_cli(2)

    def test_invalid_keys(self):
        self.doc['key'] = '../civil'
        self.run_cli(2)
        self.doc['key'] = 'civil'
        self.law['key'] = 'labor'
        self.run_cli(2)

    def test_transfer(self):
        self.run_cli(2, '<html>Transfer</html>')
        for text in ['در حال انتقال', '<html>Transfer</html>', 'Redirecting']:
            self.row['text'] = text
            self.run_cli(2)

    def test_duplicates(self):
        self.doc['articles'].append(dict(label='مادهٔ ۱', text='دیگر'))
        self.run_cli(2)
        self.doc['articles'].pop()
        self.law['articles'] *= 2
        self.run_cli(2)
        with self.assertRaises(ValueError):
            json.loads('{"key":1,"key":2}', object_pairs_hook=q.unique)


if __name__ == '__main__':
    unittest.main()
