#!/usr/bin/env python3
"""Offline navigation only. Parent links mean containment, not legal effects.

From the repository root:
  python3 tools/context_map.py build --format jsonl > /tmp/context.jsonl
  python3 tools/context_map.py query 'ماده ۱۰ قانون مدنی' --index /tmp/context.jsonl
  python3 tools/context_map.py query 'اخراج کارگر'
Run a result's read command for original Markdown. Rebuild saved indexes after
source changes. IDs are local to a build; children inherit the file path of
parent nodes. Lines are one-based. No bodies are stored in the map.
"""
import argparse
import json
from pathlib import Path
import re
import shlex
import unicodedata

ROOT = Path(__file__).resolve().parents[1]
SKILLS = Path('plugins/iran-legal-toolkit/skills')
MANIFEST = Path('docs/data/manifest.json')
TRANS = str.maketrans('۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩يكأإى', '01234567890123456789یکاای')
HEADING = re.compile(r'^(#{1,6})\s+(.+)$')
ARTICLE = re.compile(r'^(ماده|اصل)\s*([0-9]+)\b')
STOP = set('و در به از برای با را که یا این می است چه چگونه شماره درباره قانون'.split())


def normalize(text):
    text = unicodedata.normalize('NFKC', text).translate(TRANS).casefold()
    text = ''.join(c for c in text if c != 'ـ' and unicodedata.category(c) != 'Mn')
    return ' '.join(re.findall(r'\w+', text.replace('_', ' ')))


def keywords(text, limit):
    words = (w for w in normalize(text).split() if w not in STOP and len(w) > 1)
    return list(dict.fromkeys(words))[:limit]


def files(root):
    base = root / SKILLS
    for pattern in ('**/SKILL.md', '**/references/*.md', '**/rulings/*.md'):
        for path in sorted(base.glob(pattern)):
            if path.is_file() and path.resolve() == path:
                yield path


def build_map(root=ROOT):
    root = root.resolve()
    manifest = json.loads((root / MANIFEST).read_text(encoding='utf8'))
    # The web builder takes titles from H1, not from filenames (civil-code -> civil).
    catalog = {}
    for group in ('laws', 'rulings'):
        for entry in manifest[group]:
            catalog.setdefault((group, entry['title']), []).append(entry['key'])
    nodes = []
    skills = {}

    def add(kind, title, line, **fields):
        node = dict(id=len(nodes), type=kind, title=title, line=line, **fields)
        nodes.append(node)
        return node

    for path in files(root):
        lines = path.read_text(encoding='utf8').splitlines()
        headings = [(i, len(m[1]), m[2].strip()) for i, line in enumerate(lines, 1)
                    if (m := HEADING.match(line))]
        title = next((t for _, level, t in headings if level == 1), path.stem)
        skill = path.name == 'SKILL.md'
        doc = add('skill' if skill else 'source', title, 1, path=path.relative_to(root).as_posix())
        ruling = path.parent.name == 'rulings'
        if skill:
            skills[path.parent] = doc['id']
            description = next((s.partition(':')[2] for s in lines[:20]
                                if s.startswith('description:')), '')
            doc['keywords'] = keywords(path.parent.name + ' ' + description, 64)
        else:
            owner = path.parent.parent
            if owner in skills:
                doc['parent'] = skills[owner]
            group = 'rulings' if ruling else 'laws'
            keys = catalog.get((group, title), [])
            if len(keys) == 1 and (ruling or owner.name == 'iran-law-texts'):
                doc['key'] = keys[0]
                doc['manifest'] = MANIFEST.as_posix()
        for line, level, label in headings:
            if level == 1:
                continue
            kind = 'topic'
            if level == 2 and ruling:
                kind = 'ruling'
            elif level == 2 and not skill and ARTICLE.match(normalize(label)):
                kind = 'article'
            child = add(kind, label, line, parent=doc['id'])
            if kind == 'ruling':
                subject = next((s for s in lines[line:line+2] if s.startswith('**موضوع:**')), '')
                if subject:
                    child['keywords'] = keywords(subject.split(':', 1)[1], 10)
    return nodes


def query(nodes, text, limit=5):
    phrase = normalize(text)
    terms = set(phrase.split()) - STOP
    if not terms:
        return []
    citation = re.search(r'\b(ماده|اصل)\s*([0-9]+)\b', phrase)
    decision = re.search(r'\bرای (?:وحدت رویه )?(?:شماره )?([0-9]+)\b', phrase)
    ranked = []
    for node in nodes:
        doc = node if 'path' in node else nodes[node['parent']]
        label = normalize(node['title'])
        kind = node['type']
        if citation:
            match = ARTICLE.match(label)
            if kind != 'article' or not match or match.groups() != citation.groups():
                continue
        elif decision:
            number = re.match(r'رای (?:وحدت رویه )?(?:شماره )?([0-9]+)\b', label)
            if kind != 'ruling' or not number or decision[1] != number[1]:
                continue
        elif kind in ('article', 'ruling') and not terms.intersection(label.split() + node.get('keywords', [])):
            # A matching law title alone should not flood the list with its articles.
            continue
        direct = terms.intersection(label.split())
        tags = terms.intersection(node.get('keywords', [])) - direct
        context = normalize(doc['title'] + ' ' + doc.get('key', ''))
        inherited = terms.intersection(context.split()) - direct - tags
        if not (direct or tags or inherited or citation or decision):
            continue
        score = 6 * len(direct) + 4 * len(tags) + 2 * len(inherited)
        if citation:
            name = normalize(doc['title'].split(' (')[0])
            if name and f' {name} ' in f' {phrase} ':
                score += 10
        if phrase in label:
            score += 5
        if kind == 'article' and ('مکرر' in label) == ('مکرر' in phrase):
            score += 1
        if doc.get('key') and normalize(doc['key']) == phrase:
            score += 4
        path = doc['path']
        ranked.append(dict(score=score, type=kind, title=node['title'], source=doc['title'],
                           path=path, line=node['line'], matched=sorted(direct | tags | inherited),
                           read=shlex.join(['python3', 'tools/context_map.py', 'read', path,
                                            '--line', str(node['line'])])))
    ranked.sort(key=lambda hit: (-hit['score'], hit['path'], hit['line']))
    return ranked[:limit]


def read_section(path, line=1, root=ROOT):
    root = root.resolve()
    target = root / path
    if target not in files(root):
        raise ValueError('Not a context map source')
    lines = target.read_text(encoding='utf8').splitlines()
    if not 1 <= line <= len(lines):
        raise ValueError('Line outside source')
    heading = HEADING.match(lines[line-1])
    if line != 1 and not heading:
        raise ValueError('Expected a heading')
    depth = len(heading[1]) if heading else 1
    end = line
    while end < len(lines):
        following = HEADING.match(lines[end])
        if following:
            level = len(following[1])
            if (line == 1 and level == 2) or (line != 1 and level <= depth):
                break
        end += 1
    return '\n'.join(lines[line-1:end]).strip()


def encode(rows, fmt):
    def dump(value):
        return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':'))
    return dump(rows) if fmt == 'json' else '\n'.join(map(dump, rows))


def load_index(path):
    data = path.read_text(encoding='utf8')
    if data.lstrip().startswith('['):
        return json.loads(data)
    return [json.loads(line) for line in data.splitlines() if line.strip()]


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    commands = parser.add_subparsers(dest='command', required=True)
    build = commands.add_parser('build')
    search = commands.add_parser('query')
    for command in (build, search):
        command.add_argument('--format', choices=('json', 'jsonl'), default='json')
    search.add_argument('text')
    search.add_argument('--index', type=Path)
    search.add_argument('--limit', type=int, default=5)
    read = commands.add_parser('read')
    read.add_argument('path')
    read.add_argument('--line', type=int, default=1)
    args = parser.parse_args()
    try:
        if args.command == 'read':
            print(read_section(args.path, args.line))
            return
        if args.command == 'query':
            if args.limit < 1:
                parser.error('limit must be positive')
            nodes = load_index(args.index) if args.index else build_map()
            rows = query(nodes, args.text, args.limit)
        else:
            rows = build_map()
        output = encode(rows, args.format)
        if output:
            print(output)
    except (OSError, ValueError, KeyError, IndexError, TypeError) as exc:
        parser.error(str(exc))


if __name__ == '__main__':
    main()
