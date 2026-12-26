#!/usr/bin/env python3
"""Apply the qavanin.ir comparison report to one repository law file (called by qavanin_refresh.py).

Every article on the site page is visited once, in site order. Per article:

  · the official paragraph is repealed (red / «منسوخه»)  -> «حذف شد. (منسوخ: متن قبلی)»
  · it differs from the repository only in typography     -> repository text kept (hand-reviewed)
  · it changes a number, a date or a link, or is long-different -> official text replaces it
  · it exists only in the repository                      -> listed in the report, not touched
  · it exists only on the site                            -> inserted at its numbered position

A later act that amends the text arrives as a green paragraph with its date; the date becomes a Persian
parenthetical such as «(اصلاحی ۱۴۰۹/۰۸/۱۴)» so the reader knows which amendment is in force.
"""
import difflib, json, os, re, sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
REPORTS = os.path.join(ROOT, "reports", "qavanin")
SKILLS = os.path.join(ROOT, "plugins", "iran-legal-toolkit", "skills", "iran-law-texts")
FIND = os.path.join(SKILLS, "scripts", "find_article.py")
sys.path.insert(0, os.path.dirname(FIND))
sys.dont_write_bytecode = True

from qavanin_fetch import fingerprint, label_key          # noqa: E402
from qavanin_tidy import tidy                              # noqa: E402

FA = "۰۱۲۳۴۵۶۷۸۹"
LETTERS = {"ي": "ی", "ى": "ی", "ئ": "ی", "ك": "ک", "ۀ": "ه", "ة": "ه", "أ": "ا", "إ": "ا", "ٱ": "ا"}
SITE_CACHE = {}


def to_fa(value):
    return str(value).translate(str.maketrans("0123456789", FA))


def fold(text):
    """Loose comparison: ZWNJ and spacing are typographic, not legal, differences."""
    return re.sub(r"[\s\u200c\u200d]+", " ", str(text)).strip()


def ratio_of(a, b):
    return difflib.SequenceMatcher(None, fold(a), fold(b), autojunk=False).ratio()


def body_of(text):
    head = text.split("\n## ", 1)[0].rstrip()
    # One blank line between the source notes and the first article.
    return re.sub(r"\n+", "\n\n", head) + "\n\n" if head else ""


def split_records(text):
    head, *rest = re.split(r"\n(?=## )", text)
    records = []
    for chunk in rest:
        first, _, body = chunk.partition("\n")
        records.append({"label": first[3:].strip(), "body": body.strip()})
    return head, records


def label_number(label):
    s = re.sub(r"[\s\u200c]+", " ", str(label).translate(str.maketrans(LETTERS)).translate(str.maketrans(FA, "0123456789")))
    m = re.match(r"ماد[هةٔ]? ?([0-9]+) ?(مکرر)?", s)
    if not m:
        return None
    return int(m.group(1)) + (1000 if m.group(2) else 0)


def record_label(site_label, text=""):
    """Site label -> repository heading: 'ماده 1082' -> 'مادهٔ ۱۰۸۲'."""
    s = site_label.translate(str.maketrans(LETTERS))
    m = re.match(r"ماد[هةٔ]?\s*([0-9]+)\s*(مکرر)?", s)
    if m:
        # Some site pages repeat "ماده ۲۱۸ مکرر" inside the first line after a plain label.
        again = re.match(r"^\s*ماد[هةٔ]?\s*([0-9۰-۹]+)\s*مکرر", str(text).translate(str.maketrans(LETTERS)))
        repeated = bool(again and int(again.group(1)) == int(m.group(1)))
        return "مادهٔ " + to_fa(int(m.group(1))) + (" مکرر" if (m.group(2) or repeated) else "")
    m = re.match(r"اصل\s*([0-9]+)", s)
    if m:
        return "اصل " + to_fa(int(m.group(1)))
    return site_label


def site_body(text, label):
    """Official paragraph without its own label; Persian letters and digits; تبصره on its own line."""
    first, _, rest = str(text).partition("\n")
    first = re.sub(r"^\s*" + re.escape(label) + r"\s*", "", first)
    # The site sometimes prints the label and its column header again on the first line ("ماده ۷ اعضای...").
    first = re.sub(r"^\s*(?:ماد[هةٔ]|ماده|اصل)\s*[0-9۰-۹]+\s*", "", first)
    first = re.sub(r"^\((?:اصلاحي|اصلاحی|الحاقي|الحاقی|جایگزین|منسوخه)\s*[0-9/ˏ،]+\s*\)\s*[-–—]?\s*", "", first)
    first = re.sub(r"^[-–—]\s*", "", first)
    rest = " ".join(line.strip() for line in rest.splitlines() if line.strip())
    body = (first.strip() + " " + rest).strip()
    body = re.sub(r"(?<!^)\s+(تبصره(?:\s*[0-9۰-۹]+)?\s*(?:\([^)]*\))?\s*[-–—:])", r"\n\n\1", body)
    return body.strip()


def site_marker(art):
    """'(اصلاحی ۱۴ˏ۰۸ˏ۱۳۷۰)' in the site markup -> '(اصلاحی ۱۴۰۹/۰۸/۱۴)'."""
    text = art.get("raw", "") + " " + art.get("text", "")
    m = re.search(r"\((?:اصلاحي|اصلاحی|الحاقي|الحاقی|جایگزین)\s*([0-9/ˏ،]{8,})\)", text)
    date = m and re.search(r"([0-9]{4})\s*[/ˏ،]\s*([0-9]{1,2})\s*[/ˏ،]\s*([0-9]{1,2})", m.group(1))
    if not date:
        return ""
    kind = re.search(r"(اصلاحي|اصلاحی|الحاقي|الحاقی|جایگزین)", text).group(1)
    if kind in ("اصلاحي", "اصلاحی"):
        kind = "اصلاحی"
    return f"({kind} {date.group(1)}/{int(date.group(2)):02d}/{int(date.group(3)):02d})"


def persian_heading(line):
    line = line.translate(str.maketrans(LETTERS))
    line = re.sub(r"^\s*-\s*", " – ", line)
    return re.sub(r"\s{2,}", " ", line).strip()


def put_marker(text, marker):
    lines = text.split("\n\n")
    if lines and re.match(r"^\s*تبصره", lines[0]):
        lines[0] = lines[0] + " " + marker
    return "\n\n".join(lines)


def site_articles(key):
    if key not in SITE_CACHE:
        from qavanin_fetch import build_articles, parse_page
        page = os.path.join(ROOT, ".qavanin-cache", key + ".html")
        SITE_CACHE[key] = [_to_persian(a) for a in build_articles(parse_page(page))]
    return SITE_CACHE[key]


def _to_persian(art):
    art["text"] = art["text"].translate(str.maketrans(LETTERS))
    art["text"] = re.sub("[\u064b-\u0652\u0670\u0640]", "", art["text"])
    return art


def apply(key, dry=False):
    report = json.load(open(os.path.join(REPORTS, key + ".json"), encoding="utf-8"))
    import find_article
    path = os.path.join(SKILLS, "references", find_article.LAWS[key.removeprefix("laws.")])
    head, records = split_records(open(path, encoding="utf-8").read())
    site = site_articles(key)
    index = {}
    for i, r in enumerate(records):
        index.setdefault(label_key(r["label"]), i)
    heads_for, last = {}, None
    for a in site:
        if a["heads"] and a["heads"] != last:
            last = a["heads"]
            heads_for[label_key(a["label"])] = [persian_heading(h) for h in last]

    priority = {label_key(x["label"]) for x in report["differ"]} | {label_key(x["label"]) for x in report["only_site"]}
    replaced, repealed, added, skipped, seen = 0, [], [], [], set()
    for art in site:
        k = label_key(art["label"])
        if k in seen or (k in index and k not in priority):
            continue
        seen.add(k)
        label = records[index[k]]["label"] if k in index else record_label(art["label"], art["text"])
        original = art["text"]
        body = tidy(site_body(original, art["label"]))
        if label.endswith("مکرر"):
            body = re.sub(r"^\s*ماد[هةٔ]?\s*[0-9۰-۹]+\s*مکرر\s*\(?[^)]*\)?\s*-?\s*", "", body)
        # The site keeps site-page notes inside paragraphs ("جداول ... ذکر نشده است."); they never replace real text.
        # Site pages sometimes replace a long article (lists of conditions, crimes, tables) by a note;
        # that is a gap of the page, not the text of the act, so the repository text stays.
        lost = len(re.findall(r"مورد|بند|ردیف", original)) - len(re.findall(r"مورد|بند|ردیف", body))
        lost += original.count("الف —") + original.count("الف ـ") - body.count("الف —") - body.count("الف ـ")
        editorial = (bool(re.search(r"(?:جداول|متن|مفاد|مواد|جدول).{0,40}?ذکر نشده است|متن این مصوبه هنوز وارد سامانه نشده|درج نشده است\.?$", body))
                     or "قانون شوراهای حل اختلاف" in body or lost > 2)
        red = "red" in art["cls"]
        if k in index:
            idx = index[k]
            old = records[idx]["body"]
            if red or old.startswith("حذف شد"):
                if not old.startswith("حذف شد"):
                    repealed.append(label)
                    records[idx]["body"] = f"حذف شد. (منسوخ: {body})"
                continue
            if editorial or len(body) < len(old) / 3:
                skipped.append(label)          # the page has a gap here; the repository text stays
                continue
            if fold(body) == fold(old) or (ratio_of(body, old) >= 0.97 and fingerprint(body) == fingerprint(old)):
                continue
            for h in heads_for.get(k, []):
                at = old.find(h)
                if at > 0:
                    old = (old[:at].rstrip() + "\n\n" + old[at:]).strip()
            new = body
            marker = site_marker(art)
            if marker:
                new = put_marker(new, marker)
            records[idx]["body"] = new
            replaced += 1
        else:
            if red or "منسوخ" in body:
                continue
            marker = site_marker(art)
            number = label_number(label)
            at = len(records)
            for i, r in enumerate(records):
                n = label_number(r["label"])
                if n and number and n > number:
                    at = i
                    break
            records.insert(at, {"label": label, "body": body + (" " + marker if marker else "")})
            index[k] = at
            added.append(label)

    out = body_of(head) + "\n".join(("## " + r["label"] + "\n\n" + r["body"] + "\n") for r in records)
    if not dry:
        open(path, "w", encoding="utf-8").write(out)
    print(f"{key}: replaced {replaced} · repealed {len(repealed)} · added {len(added)} · skipped {len(skipped)} "
          f"(page gap: {'، '.join(skipped) if skipped else '—'}) · {os.path.relpath(path, ROOT)}")
    return replaced, repealed, added, skipped
