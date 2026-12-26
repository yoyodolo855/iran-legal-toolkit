#!/usr/bin/env python3
"""Download the current official text of every packaged law from qavanin.ir and compare it with the repository copy.

The site (سامانهٔ ملی قوانین و مقررات، معاونت حقوقی ریاست جمهوری) publishes one page per act at
/Law/TreeText/?IDS=<id>. The page carries the consolidated text: article paragraphs are plain
class paragraphs, paragraphs amended by a later act are class "green", and repealed ones "red".

This script is a source tool, not part of the browser build:
  python3 tools/qavanin_fetch.py --ids                       # refresh the contract list from the site
  python3 tools/qavanin_fetch.py --fetch KEY[,KEY...]        # download cached HTML into .qavanin-cache/
  python3 tools/qavanin_fetch.py --compare KEY[,KEY...]      # parse cache, write reports/qavanin/<key>.json
  python3 tools/qavanin_fetch.py --suggest KEY               # print candidate site ids for a law title

Downloaded pages are kept out of git (.qavanin-cache/). Node is required: the edge challenge on the
site is a small JavaScript program, solved by tools/lib/qavanin_edge.mjs.
"""
import argparse, html, json, os, re, subprocess, sys, unicodedata
import difflib
from collections import Counter

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
CACHE = os.path.join(ROOT, ".qavanin-cache")
REPORTS = os.path.join(ROOT, "reports", "qavanin")
CONTRACT = os.path.join(ROOT, "tools", "qavanin_sources.json")
DATA = os.path.join(ROOT, "docs", "data", "laws")
CLIENT = os.path.join(ROOT, "tools", "lib", "qavanin_edge.mjs")
sys.dont_write_bytecode = True

DIGITS = str.maketrans(dict(zip("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩يىكأإآۀة", "01234567890123456789" + "ییکاااهه")))


def norm(text):
    """Comparison form: Persian/Arabic letters unified, harakat and ZWNJ removed, digits Latin."""
    text = unicodedata.normalize("NFC", str(text)).translate(DIGITS)
    text = re.sub("[\u0640\u064b-\u065f\u0670\u200e\u200f\u200c]", "", text)
    return re.sub(r"[^\w]+", " ", text).strip().lower()


MARKUP = re.compile(r"\n\s*(?:#{1,6} .*|> .*)\s*$")   # trailing heading lines / source note in a repository record


def body_key(text):
    """Article body without the leading label and its amendment marker, so text can be compared."""
    t = re.sub(r"^\s*(?:ماد[هةٔ]|مادۀ|ماده|اصل)\s*[0-9۰-۹]+(?:\s*(?:مكرر|مکرر))?\s*", "", str(text))
    t = re.sub(r"^\((?:اصلاحي|اصلاحی|الحاقي|الحاقی|منسوخه)\s*[0-9/ˏ،]+\s*\)\s*[-–—]?\s*", "", t)
    t = re.sub(r"\((?:متن و تاریخ )?از (?:سایت|پایگاه)[^)]*\)", "", t)
    t = re.sub(r"\n{2,}(?:#{1,6} |>).*$", " ", t, flags=re.S)   # everything from the first heading line or note
    t = re.sub(r"\s*(?:#{1,6} |>)\s.*", " ", t)
    return norm(t)


URL = re.compile(r"https?://[^\s)]+")
DIGITS_ANY = re.compile(r"[0-9\u06f0-\u06f9\u0660-\u0669]+")


def fingerprint(text):
    """Digits (any script) and links, in order. A changed date, amount or web address is a real change."""
    return (DIGITS_ANY.findall(str(text)), URL.findall(str(text)))


def label_key(label):
    """'مادهٔ ۱۰۸۲ مکرر' / 'مادۀ 1082 مکرر' / 'ماده 1082' -> 'ماده 1082 مکرر'."""
    s = norm(label)
    s = re.sub(r"^ماد[هة]\s*", "ماده ", s)
    return re.sub(r"\s+", " ", s).strip()


def run_client(*args):
    out = subprocess.run(["node", CLIENT, *args], capture_output=True, text=True)
    if out.returncode:
        sys.exit(out.stderr.strip() or out.stdout.strip())
    return out.stdout


def fetch(keys):
    os.makedirs(CACHE, exist_ok=True)
    sources = json.load(open(CONTRACT, encoding="utf-8"))
    todo = [k for k in keys if k.startswith("laws.")]
    for key in todo:
        sid = sources.get(key, {}).get("ids")
        if not sid:
            print(f"{key}: no qavanin id yet")
            continue
        path = os.path.join(CACHE, key + ".html")
        print(f"{key}: fetching IDS={sid}")
        run_client("get", f"/Law/TreeText/?IDS={sid}", path)


def parse_page(path):
    """Same split as tools/lib/qavanin_blocks.mjs: law title, headings, articles (with class and notes)."""
    text = open(path, encoding="utf-8").read()
    start = text.find('id="treeText"')
    if start < 0:
        return None
    seg = text[start:]
    for stop in ('id="StatusIndex"', 'id="RelatedIndex"', 'id="SubjectIndex"', 'id="ImageText"'):
        at = seg.find(stop)
        if at > 0:
            seg = seg[:at]
    out = []
    for m in re.finditer(r"<p class='SecTex([^']*)' id=\"(\d+)\">([\s\S]*?)</p>", seg):
        cls = m.group(1).strip()
        raw = m.group(3)
        # The arm link opens the related-items popup; drop the whole tag in one single-line pass (no [\s\S]).
        inner = re.sub(r"<a[^>]*href='#myModal'[^>]*>[^\n]*?</a>", " ", raw)
        inner = re.sub(r"<div class='w100'>[\s\S]*", " ", inner)
        body = html.unescape(re.sub(r"<[^>]+>", " ", inner))
        body = re.sub("[\u200e\u200f\u202a-\u202e\u2066-\u2069]", "", body)
        body = re.sub(r"[ \t\u00a0]+", " ", body).strip()
        if not body:
            continue
        m_lab = re.match(r"((?:ماد[هةٔ]|مادۀ|ماده|اصل)\s*[0-9۰-۹]+(?:\s*(?:مكرر|مکرر|الحاقی|اصلاحی))?)", body)
        if "rounddiv" in raw:
            kind = "law"
        elif m_lab:
            kind = "article"
        elif body.startswith("تبصره"):
            kind = "note"
        else:
            kind = "heading"
        out.append({"kind": kind, "label": m_lab.group(1) if m_lab else "", "text": body, "cls": cls, "raw": raw})
    return out


def build_articles(blocks):
    articles, heads = [], []
    for b in blocks:
        if b["kind"] == "article":
            articles.append({"label": b["label"], "text": b["text"], "cls": b["cls"], "heads": heads[:], "raw": b["raw"]})
        elif b["kind"] == "note":
            if articles:
                articles[-1]["text"] += "\n" + b["text"]
            else:
                heads.append(b["text"])
        elif b["kind"] in ("heading", "law"):
            heads.append(b["text"])
    return articles


def compare(key):
    sources = json.load(open(CONTRACT, encoding="utf-8"))
    page = os.path.join(CACHE, key + ".html")
    if not os.path.exists(page):
        sys.exit(f"{key}: no cached page; run --fetch first")
    local_path = os.path.join(DATA, key.removeprefix("laws.") + ".json")
    local = json.load(open(local_path, encoding="utf-8"))
    site = build_articles(parse_page(page))
    local_by = {}
    for label, body in local["articles"]:
        local_by.setdefault(label_key(label), []).append(body)
    site_by = {}
    for a in site:
        site_by.setdefault(label_key(a["label"]), []).append(a)

    only_site = sorted(set(site_by) - set(local_by))
    only_local = sorted(set(local_by) - set(site_by))
    same, differ, repealed = [], [], []
    for k in sorted(set(site_by) & set(local_by)):
        a = site_by[k][0]
        lb = body_key(local_by[k][0])
        sb = body_key(a["text"])
        if "red" in a["cls"]:
            repealed.append(k)
        ratio = difflib.SequenceMatcher(None, sb, lb, autojunk=False).ratio()
        if sb == lb:
            same.append(k)
        elif ratio >= 0.97:
            same.append(k)          # spacing, ZWNJ or a typo; the report keeps the pair for review only if asked
        else:
            differ.append({
                "label": a["label"], "site_class": a["cls"] or "اصل",
                "site": a["text"], "local": local_by[k][0],
                "site_heads": a["heads"][-3:],
                "similarity": round(ratio, 3),
            })
    report = {
        "key": key, "title": local["title"], "site_ids": sources[key].get("ids"),
        "counts": {"local": len(local["articles"]), "site": len(site), "same": len(same),
                   "differ": len(differ), "only_site": len(only_site), "only_local": len(only_local),
                   "repealed_on_site": len(repealed)},
        "only_site": [{"label": site_by[k][0]["label"], "class": site_by[k][0]["cls"],
                       "text": site_by[k][0]["text"][:600]} for k in only_site],
        "only_local": only_local,
        "repealed_on_site": repealed,
        "differ": differ,
    }
    os.makedirs(REPORTS, exist_ok=True)
    out = os.path.join(REPORTS, key + ".json")
    json.dump(report, open(out, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    c = report["counts"]
    print(f"{key}: local {c['local']} · site {c['site']} · same text {c['same']} · differ {c['differ']} · "
          f"only site {c['only_site']} · only local {c['only_local']} · repealed {c['repealed_on_site']} -> {out}")
    return report


def suggest(title):
    """List qavanin titles that start with the same law name, so the right IDs can be recorded in the contract."""
    print(run_client("search", title))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--ids", action="store_true", help="print the contract entries (all laws)")
    ap.add_argument("--suggest", metavar="TITLE")
    ap.add_argument("--fetch", metavar="KEYS")
    ap.add_argument("--compare", metavar="KEYS")
    args = ap.parse_args()
    if args.suggest:
        suggest(args.suggest)
    elif args.fetch:
        fetch([k if k.startswith("laws.") else "laws." + k for k in args.fetch.split(",")])
    elif args.compare:
        for k in args.compare.split(","):
            compare(k if k.startswith("laws.") else "laws." + k)
    else:
        src = json.load(open(CONTRACT, encoding="utf-8"))
        for k, v in src.items():
            print(k, v.get("ids"), "—", v.get("title", "")[:70])


if __name__ == "__main__":
    main()
