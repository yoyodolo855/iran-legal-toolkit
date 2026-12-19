"""Compare one locally prepared official document with docs/data/laws, offline.

UTF-8 JSON review format (illustrative only, not a qavanin API schema):
{"key":"civil", "document_id":"123", "source_url":"https://qavanin.ir/Law/PrintText/123",
 "articles":[{"label":"مادهٔ ۱", "text":"متن", "amendment_dates":["۱۴۰۲/۰۱/۱۰"]}]}

Use the manifest key and complete article labels and bodies, including notes.
Optional amendment_dates lists supplement inline اصلاحی / الحاقی dates; use
Solar Hijri YYYY/MM/DD (month/day bounds checked, not leap years). Only the
exact HTTPS print URL above with matching positive ASCII ID is accepted.
Check authenticity and key-to-ID mapping manually: metadata cannot prove origin.
Print JSON to stdout; exit 0 equal, 1 review differences, 2 invalid input.
"""
import argparse
import json
from pathlib import Path
import re
import sys

LAWS = Path(__file__).resolve().parents[1] / 'docs/data/laws'
DIGITS = str.maketrans('۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩يك', '01234567890123456789یک')
DATE = r'[1-9][0-9]{3}\s*/\s*[0-9]{1,2}\s*/\s*[0-9]{1,2}'
INLINE = re.compile(r'(?:اصلاحی|الحاقی|اصلاح شده|اصلاحیه)\s*[:ـ-]?\s*(?:مورخ\s*)?('
                    + DATE + r')(?!\d)')
PAGE = re.compile(r'<\s*(?:!doctype|html|head|body|script|meta|form|iframe)\b|'
                  r'\b(?:transfer(?:ring)?|redirect(?:ing)?|captcha)\b|'
                  r'در حال (?:انتقال|هدایت)|انتقال به (?:صفحه|سامانه)|کد امنیتی', re.I)


def unique(pairs):
    result = dict(pairs)
    if len(result) != len(pairs):
        raise ValueError('duplicate JSON field')
    return result


def read(path):
    if not path.is_file():
        raise ValueError('expected an existing local JSON file')
    return json.loads(path.read_text(encoding='utf-8-sig'), object_pairs_hook=unique)


def normalize(value):
    if not isinstance(value, str) or not value.strip():
        raise ValueError('expected nonempty label or text')
    return ' '.join(value.translate(DIGITS).split())


def date(value):
    value = normalize(value)
    if not re.fullmatch(DATE, value):
        raise ValueError('expected amendment date YYYY/MM/DD')
    y, m, d = map(int, value.split('/'))
    if not (1 <= m <= 12 and 1 <= d <= (31 if m <= 6 else 30)):
        raise ValueError('invalid amendment date')
    return f'{y}/{m:02}/{d:02}'


def index(rows, official):
    if not isinstance(rows, list) or not rows:
        raise ValueError('expected nonempty articles array')
    records = {}
    for row in rows:
        dates = []
        if official:
            if not isinstance(row, dict) or not ({'label', 'text'} <= row.keys()
                    <= {'label', 'text', 'amendment_dates'}):
                raise ValueError('invalid export article fields')
            label, text = row['label'], row['text']
            dates = row.get('amendment_dates', [])
            if not isinstance(dates, list):
                raise ValueError('expected amendment_dates array')
        else:
            if not isinstance(row, list) or len(row) != 2:
                raise ValueError('invalid local article pair')
            label, text = row
        label = normalize(label).replace('مادهٔ ', 'ماده ')
        text = normalize(text)
        combined = label + ' ' + text
        if official and PAGE.search(normalize(combined.replace('\u200c', ' '))):
            raise ValueError('possible transfer or challenge page')
        if label in records:
            raise ValueError('duplicate article label')
        records[label] = (text, sorted({date(v) for v in dates + INLINE.findall(combined)}))
    return records


def review(doc):
    if not isinstance(doc, dict) or set(doc) != {'key', 'document_id', 'source_url', 'articles'}:
        raise ValueError('invalid document fields')
    key, ident = doc['key'], doc['document_id']
    if not isinstance(key, str) or not re.fullmatch('[a-z0-9][a-z0-9_-]*', key):
        raise ValueError('invalid law key')
    if (not isinstance(ident, str) or not re.fullmatch('[1-9][0-9]*', ident)
            or doc['source_url'] != 'https://qavanin.ir/Law/PrintText/' + ident):
        raise ValueError('invalid official print URL or document ID')
    source = index(doc['articles'], True)
    law = read(LAWS / (key + '.json'))
    if not isinstance(law, dict) or law.get('key') != key:
        raise ValueError('local law key mismatch')
    local = index(law.get('articles'), False)
    issues = []
    for label in sorted(source.keys() | local.keys()):
        if label not in local or label not in source:
            missing = 'local' if label not in local else 'export'
            issues.append(dict(label=label, missing_from=missing,
                               amendment_dates=(source.get(label) or local[label])[1]))
        elif source[label] != local[label]:
            text, dates = source[label]
            old, previous = local[label]
            issues.append(dict(label=label, text_changed=text != old,
                               export_dates=dates, local_dates=previous))
    return dict(key=key, document_id=ident, source_url=doc['source_url'],
                local_count=len(local), export_count=len(source), issues=issues)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('export', type=Path)
    args = parser.parse_args(argv)
    try:
        report = review(read(args.export))
        print(json.dumps(report, ensure_ascii=False, indent=2))
    except (OSError, ValueError, RecursionError) as exc:
        print(f'Review failed: {exc}', file=sys.stderr)
        return 2
    return int(bool(report['issues']))


if __name__ == '__main__':
    sys.exit(main())
