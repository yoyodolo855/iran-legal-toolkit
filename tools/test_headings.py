"""Headings in law texts must be real chapter titles, not sentence tails split off by PDF extraction."""
import re
import unittest
from pathlib import Path

REFS = Path(__file__).resolve().parents[1] / 'plugins/iran-legal-toolkit/skills/iran-law-texts/references'
# A sentence tail ends with a finite verb; a chapter title ("فصل هزینه‌های قابل قبول") does not.
VERB_END = re.compile(r'(?:(?<![آ-ی])است|می‌شود|می‌باشد|خواهد بود|خواهد شد|می‌گردد|نمایند|نماید|هستند|دهد|گردد|شود)\.$')


class HeadingTest(unittest.TestCase):
    def test_no_sentence_tails_as_headings(self):
        bad = []
        for f in sorted(REFS.glob('*.md')):
            for n, line in enumerate(f.read_text(encoding='utf-8').split('\n'), 1):
                if line.startswith('### ') and VERB_END.search(line.strip()):
                    bad.append(f'{f.name}:{n}: {line[:60]}')
        self.assertEqual(bad, [])


if __name__ == '__main__':
    unittest.main()
