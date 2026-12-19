import json
import unittest

if __package__:
    from . import coverage500 as suite
else:
    import coverage500 as suite


class CoverageTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.cases = suite.generate()

    def test_reproducible_and_diverse(self):
        self.assertEqual(self.cases, suite.generate())
        self.assertEqual(len(self.cases), 500)
        self.assertEqual(len({(c['law'], c['label']) for c in self.cases}), 500)
        laws = suite.read(suite.DATA / 'manifest.json')['laws']
        self.assertEqual({c['law'] for c in self.cases}, {law['key'] for law in laws})

    def test_exact_roundtrip(self):
        suite.verify(json.loads(json.dumps(self.cases)))

    def test_reject_wrong_evidence(self):
        cases = self.cases.copy()
        cases[0] = dict(cases[0], evidence='missing evidence from corpus')
        with self.assertRaisesRegex(ValueError, 'evidence mismatch'):
            suite.verify(cases)


if __name__ == '__main__':
    unittest.main()
