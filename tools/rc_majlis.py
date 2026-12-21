"""Compare local law texts with the official Majlis Research Center pages.

Usage:
  python3 tools/rc_majlis.py compare [KEY ...] [--out report.json] [--cache DIR]
  python3 tools/rc_majlis.py parse FILE.html

Only IDs listed in tools/rc_sources.json are fetched (one page per law, with a
pause between requests, robots.txt checked). The tool never rewrites
docs/ or plugin texts: it prints a review report so every change is checked by
a person before it is copied into the source Markdown.
"""
import argparse
import difflib
import html
import json
import re
import subprocess
import sys
import time
import urllib.error
import urllib.request
import urllib.robotparser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCES = ROOT / 'tools/rc_sources.json'
LAWS = ROOT / 'docs/data/laws'
BASE = 'https://rc.majlis.ir/fa/law/show/'
UA = 'iran-legal-toolkit-review/1.0 (+https://github.com/yoyodolo855/iran-legal-toolkit)'
DIGITS = str.maketrans('۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩يكۀة', '01234567890123456789یکهه')
FETCHED = []
# "ماده 12 -", "ماده (12) -", "ماده اول -" (older laws) and "اصل نود و یکم:" (constitution).
ARTICLE = re.compile(r'\n[ \t\u200c]*(ماده|اصل)[ \t]*\(?[ \t]*(\d+|[آ-ی][^\n]{0,60})')
WORD = re.compile(r'[ \t\u200c]*(?:و[ \t\u200c]*)?([آ-ی]+)')
WORDS = {'یک': 1, 'اول': 1, 'دو': 2, 'سه': 3, 'سو': 3, 'چهار': 4, 'پنج': 5, 'شش': 6, 'هفت': 7,
         'هشت': 8, 'نه': 9, 'ده': 10, 'یازده': 11, 'دوازده': 12, 'سیزده': 13, 'چهارده': 14,
         'پانزده': 15, 'شانزده': 16, 'هفده': 17, 'هجده': 18, 'هیجده': 18, 'نوزده': 19,
         'بیست': 20, 'سی': 30, 'چهل': 40, 'پنجاه': 50, 'شصت': 60, 'هفتاد': 70, 'هشتاد': 80,
         'نود': 90, 'صد': 100, 'یکصد': 100, 'دویست': 200, 'سیصد': 300}
# Amended constitution articles are followed by the superseded wording ("اصل سابق: ...").
FORMER = re.compile(r'\n\s*اصل\s*سابق\s*:')


def word_value(w):
    for cand in (w, w[:-2] if w.endswith('ام') else None, w[:-1] if w.endswith('م') else None):
        if cand in WORDS:
            return WORDS[cand]
    return None


def ordinal(text):
    """Leading Persian number words ("نود و یکم", "یکصد و سی ام", "اول") -> (int, ordinal?, end).

    Tolerates the official page's typos ("سی ششم", "چهل وچهارم"); returns (None, False, 0)
    when the text does not start with a number word.
    """
    total, end, last = 0, 0, ''
    while True:
        m = WORD.match(text, end)
        if not m:
            break
        w = m.group(1)
        if w == 'ام' and total:   # "سی ام"
            end, last = m.end(), 'م'
            continue
        if w.startswith('و') and word_value(w) is None and word_value(w[1:]) is not None:
            w = w[1:]             # "وچهارم"
        v = word_value(w)
        if v is None:
            break
        total, end, last = total + v, m.end(), w
    return (total or None), last.endswith('م'), end


def text_of(page):
    page = re.sub(r'<(script|style)\b.*?</\1>|<!--.*?-->', '', page, flags=re.S)
    page = re.sub(r'<br\s*/?>|</p>|</div>|</li>', '\n', page, flags=re.I)
    return html.unescape(re.sub(r'<[^>]+>', '', page)).replace('\r', '')


def parse(page):
    """Return (approval_date, {article_number: body}) from one law page."""
    t = re.sub('[\u200e\u200f]', '', text_of(page))
    m = re.search(r'تاریخ تصویب:\s*([0-9/]+)', t)
    start = t.find('جزئیات متن قانون')
    body = t[start:] if start >= 0 else t
    end = body.find('آمار بازدید')
    body = body[:end] if end >= 0 else body
    heads = []
    for h in ARTICLE.finditer(body):
        raw, start = h.group(2), h.start(2)
        if raw.isdigit():
            n, ok, end = int(raw), False, h.end(2)
        elif raw.startswith('واحده'):
            n, ok, end = 1, True, start + 5   # single-article law ("ماده واحده")
        else:
            n, ok, end = ordinal(raw)
            end += start
        sep = re.match(r'[ \t]*\)?[ \t]*\(?[ \t]*[-–ـ:]?[ \t]*', body[end:])
        # A dash or colon must follow (a line may start with "ماده 230 قانون ..." mid-article),
        # except after ordinal words ("اصل یازدهم به حکم ...").
        # Word numbers must also increase: "...مذکور در\nاصل دوم، همه امکانات" is a cross-reference.
        if n is not None and not raw[0].isdigit() and heads and n <= heads[-1][2]:
            continue
        if n is not None and (ok or re.search('[-–ـ:]', sep.group(0))):
            heads.append((h.start(), end + sep.end(), n))
    out = {}
    for i, (_, end, n) in enumerate(heads):
        text = body[end:heads[i + 1][0] if i + 1 < len(heads) else len(body)]
        out.setdefault(n, FORMER.split(text)[0].strip())
    return (m.group(1) if m else None), out


HEADING = re.compile(r'\u200c(?:باب|فصل|مبحث|کتاب|قسمت)(?:\s|$)')
SOURCE_NOTE = re.compile(r'\((?:متن )?از (?:سایت |متن رسمی )?مرکز پژوهش‌های مجلس[^)]*\)')


def strip_official(body):
    """Drop chapter/section headings that the page prints after an article.

    A trailing run is removed only when it starts with a heading word and every
    following non-empty line is also a ZWNJ-prefixed heading line.
    """
    lines = body.strip().split('\n')
    for i, line in enumerate(lines):
        if HEADING.match(line.strip()) and all(
                x.strip().startswith('\u200c') for x in lines[i:] if x.strip()):
            return '\n'.join(lines[:i]).strip()
    return body.strip()


def norm(s):
    s = s.translate(DIGITS)
    s = re.sub(r'[\u200c\u200f\u064b-\u065f\u0640]', '', s)
    s = re.sub(r'\s+', '', re.sub(r'[^\w]+', ' ', s))
    return s


def number(label):
    m = re.fullmatch(r'\s*(?:مادهٔ?|اصل)\s*([0-9]+)\s*', label.translate(DIGITS))
    return int(m.group(1)) if m else None


def compare(local, official, threshold=0.97):
    loc = {}
    for label, body in local:
        n = number(label)
        if n is not None and n not in loc:
            loc[n] = body
    missing = sorted(set(official) - set(loc))
    extra = sorted(set(loc) - set(official))
    differ = []
    for n in sorted(set(loc) & set(official)):
        a, b = norm(re.sub(r'(?m)^#+ .*$', '', SOURCE_NOTE.sub('', loc[n]))), norm(strip_official(official[n]))
        # Local bodies may carry notes/amendments after the official text.
        a = a[:len(b) + 40]
        ratio = difflib.SequenceMatcher(None, a, b, autojunk=False).ratio()
        if ratio < threshold:
            differ.append({'article': n, 'similarity': round(ratio, 3)})
    return {'official_articles': len(official), 'local_articles': len(loc),
            'missing_locally': missing, 'not_in_official': extra, 'differ': differ}


def fetch(law_id, cache):
    path = cache / f'{law_id}.html' if cache else None
    if path and path.is_file():
        return path.read_text(encoding='utf-8')
    try:
        req = urllib.request.Request(BASE + str(law_id), headers={'User-Agent': UA})
        with urllib.request.urlopen(req, timeout=60) as r:
            if r.status != 200 or not r.geturl().startswith(BASE):
                raise RuntimeError(f'unexpected response for {law_id}')
            page = r.read(8_000_000).decode('utf-8', 'replace')
    except urllib.error.URLError:
        # Some Python/OpenSSL builds fail this server's TLS; curl uses the system stack.
        page = subprocess.run(['curl', '-sSf', '--proto', '=https', '--max-time', '60',
                               '--max-filesize', '8000000', '-A', UA, BASE + str(law_id)],
                              check=True, capture_output=True).stdout.decode('utf-8', 'replace')
    FETCHED.append(law_id)
    if path:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(page, encoding='utf-8')
    return page


def allowed():
    rp = urllib.robotparser.RobotFileParser('https://rc.majlis.ir/robots.txt')
    rp.read()
    return rp.can_fetch(UA, BASE + '1')


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest='cmd', required=True)
    c = sub.add_parser('compare')
    c.add_argument('keys', nargs='*')
    c.add_argument('--out')
    c.add_argument('--cache')
    c.add_argument('--delay', type=float, default=3.0)
    p = sub.add_parser('parse')
    p.add_argument('file')
    a = ap.parse_args(argv)
    if a.cmd == 'parse':
        date, arts = parse(Path(a.file).read_text(encoding='utf-8'))
        print(json.dumps({'approved': date, 'articles': len(arts)}, ensure_ascii=False))
        return 0
    sources = json.loads(SOURCES.read_text(encoding='utf-8'))['laws']
    keys = a.keys or sorted(sources)
    unknown = [k for k in keys if k not in sources]
    if unknown:
        print('unknown keys: ' + ', '.join(unknown), file=sys.stderr)
        return 2
    try:
        ok = allowed()
    except OSError:
        ok = b'Disallow: /' not in subprocess.run(['curl', '-sS', '--max-time', '30',
                                                   'https://rc.majlis.ir/robots.txt'],
                                                  capture_output=True).stdout
    if not ok:
        print('STOP: robots.txt disallows fetching', file=sys.stderr)
        return 2
    report, issues = {}, 0
    for i, key in enumerate(keys):
        if FETCHED:
            time.sleep(a.delay)
            FETCHED.clear()
        src = sources[key]
        date, official = parse(fetch(src['id'], Path(a.cache) if a.cache else None))
        local = json.loads((LAWS / f'{key}.json').read_text(encoding='utf-8'))['articles']
        shift = src.get('offset', 0)
        official = {n + shift: b for n, b in official.items()
                    if not any(lo <= n <= hi for lo, hi in src.get('skip', []))}
        r = compare(local, official)
        r.update({'url': BASE + str(src['id']), 'approved': date})
        if src.get('approved') and date != src['approved']:
            r['approval_mismatch'] = src['approved']
        issues += len(r['missing_locally']) + len(r['differ']) + ('approval_mismatch' in r)
        report[key] = r
        print(f"{key}: official {r['official_articles']}, local {r['local_articles']}, "
              f"missing {len(r['missing_locally'])}, differ {len(r['differ'])}")
    if a.out:
        Path(a.out).write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding='utf-8')
    return 1 if issues else 0


if __name__ == '__main__':
    sys.exit(main())
