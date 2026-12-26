#!/usr/bin/env python3
"""Build static JSON data for the in-browser chat on GitHub Pages (no server).

Writes docs/data/:
  manifest.json          version, law keys with titles and file names, guide list, ruling files
  guides.json            the nine SKILL.md bodies plus their references (path -> text)
  laws/<key>.json        one law: {"key","title","head","articles":[[label, text], ...]}
  rulings/<name>.json    one rulings file split the same way (## headings)
  system-prompt.md       the short system prompt for the chat
  route.json             staged-routing map: per law its heading outline and characteristic words
                         (no article bodies), so the chat can pick laws without loading the whole bank

The browser loads manifest + guides once, then fetches only the law or ruling files a question needs.
"""
import importlib.util, json, math, os, re, shutil, subprocess, sys, unicodedata
from collections import Counter

sys.dont_write_bytecode = True

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
PLUGIN = os.path.join(ROOT, "plugins", "iran-legal-toolkit")
SK = os.path.join(PLUGIN, "skills")
LT = os.path.join(SK, "iran-law-texts")
OUT = os.path.join(ROOT, "docs", "data")


def split(text):
    head, *rest = re.split(r"\n(?=## )", text)
    arts = []
    for a in rest:
        first, _, body = a.partition("\n")
        arts.append([first[3:].strip(), body.strip()])
    return head.strip(), arts


ROUTE_TERMS = 600
TRANS = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩يىكأإآۀة", "01234567890123456789یی" "کااا" "هه")
DROP = re.compile("[\u0640\u064b-\u065f\u0670\u200e\u200f]")


def norm_words(text):
    # Mirrors normalize() in docs/assets/legal-search.js; the browser canonicalises each word again.
    text = DROP.sub("", unicodedata.normalize("NFC", text).lower().translate(TRANS))
    return re.findall(r"[^\W_]+", text)


def route_map(laws):
    stats = []
    for key, title, head, arts in laws:
        counts, outline = Counter(), []
        for line in re.findall(r"^#{2,6} .+$", head, re.M):
            outline.append([len(line) - len(line.lstrip("#")), line.lstrip("# ").strip()[:160], 0])
        for i, (label, body) in enumerate(arts):
            counts.update(w for w in norm_words(re.split(r"\n#{1,6} ", body)[0]) if len(w) > 1 and not w.isdigit())
            # A heading inside a record opens the section that starts with the next record.
            for line in re.findall(r"^#{2,6} .+$", body, re.M):
                outline.append([len(line) - len(line.lstrip("#")), line.lstrip("# ").strip()[:160], i + 1])
        stats.append((key, title, outline, counts, sum(counts.values()) or 1))
    df = Counter(w for *_, counts, _ in stats for w in counts)
    n = len(stats)
    out = []
    for key, title, outline, counts, total in stats:
        best = sorted(counts, key=lambda w: (-counts[w] / total * math.log((n + 1) / (df[w] + 0.5)), w))[:ROUTE_TERMS]
        out.append({"key": key, "title": title, "length": total, "outline": outline,
                    "terms": " ".join(f"{w}:{counts[w]}" for w in sorted(best))})
    return {"version": 1, "laws": out}


def calendar_data():
    """Lunar holidays of the current Jalali years for the تقویم tab (docs/assets/calendar.js)."""
    path = os.path.join(ROOT, "tools", "calendar_events.json")
    raw = json.load(open(path, encoding="utf-8"))
    return {"version": raw["version"], "source": raw.get("source", ""),
            "years": {y: v for y, v in sorted(raw["years"].items())},
            "civil": {y: v for y, v in sorted(raw.get("civil", {}).items())}}


def dump(path, obj):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(obj, fh, ensure_ascii=False, separators=(",", ":"))


def main():
    spec = importlib.util.spec_from_file_location("fa", os.path.join(LT, "scripts", "find_article.py"))
    fa = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(fa)
    version = json.load(open(os.path.join(PLUGIN, "plugin.json"), encoding="utf-8"))["version"]
    shutil.rmtree(OUT, ignore_errors=True)

    laws, routed = [], []
    for key, fn in fa.LAWS.items():
        text = open(os.path.join(LT, "references", fn), encoding="utf-8").read()
        title = text.splitlines()[0].lstrip("# ").strip()
        head, arts = split(text)
        dump(os.path.join(OUT, "laws", key + ".json"), {"key": key, "title": title, "head": head, "articles": arts})
        laws.append({"key": key, "title": title, "articles": len(arts)})
        routed.append((key, title, head, arts))

    rulings = []
    for fn in sorted(os.listdir(os.path.join(LT, "rulings"))):
        text = open(os.path.join(LT, "rulings", fn), encoding="utf-8").read()
        title = text.splitlines()[0].lstrip("# ").strip()
        head, arts = split(text)
        name = fn[:-3]
        dump(os.path.join(OUT, "rulings", name + ".json"), {"key": name, "title": title, "head": head, "articles": arts})
        rulings.append({"key": name, "title": title, "items": len(arts)})

    dump(os.path.join(OUT, "route.json"), route_map(routed))
    dump(os.path.join(OUT, "calendar.json"), calendar_data())
    guides = {}
    for skill in sorted(os.listdir(SK)):
        if skill == "iran-law-texts":
            guides[f"{skill}/SKILL.md"] = open(os.path.join(SK, skill, "SKILL.md"), encoding="utf-8").read()
            continue
        base = os.path.join(SK, skill)
        for dp, dn, fns in os.walk(base):
            dn[:] = [d for d in dn if d not in ("evals", "__pycache__")]
            for f in fns:
                if f.endswith(".md"):
                    rel = os.path.relpath(os.path.join(dp, f), SK).replace(os.sep, "/")
                    guides[rel] = open(os.path.join(dp, f), encoding="utf-8").read()
    guides = dict(sorted(guides.items()))  # filesystem order differs between machines
    dump(os.path.join(OUT, "guides.json"), guides)
    dump(os.path.join(OUT, "manifest.json"), {"version": version, "laws": laws, "rulings": rulings, "guides": sorted(guides)})
    shutil.copy(os.path.join(ROOT, "portable", "system-prompt-mini.md"), os.path.join(OUT, "system-prompt.md"))
    # Browsers keep scripts for a while; a version query makes a release load the new code at once.
    index = os.path.join(ROOT, "docs", "index.html")
    html = open(index, encoding="utf-8").read()
    stamped = re.sub(r'((?:src|href)="assets/[\w.-]+\.(?:js|css))(?:\?v=[\w.-]*)?"', lambda m: f'{m.group(1)}?v={version}"', html)
    if stamped != html:
        open(index, "w", encoding="utf-8").write(stamped)
    # The crawlable legal pages and the sitemap read from OUT, so they are rebuilt after every data release.
    for tool in ("build_pages.py", "build_seo.py"):
        subprocess.run([sys.executable, "-I", os.path.join(ROOT, "tools", tool)], check=True, capture_output=True)
    size = sum(os.path.getsize(os.path.join(dp, f)) for dp, _, fs in os.walk(OUT) for f in fs)
    print(f"web data: {len(laws)} laws, {len(rulings)} ruling files, {len(guides)} guide files, {size // 1024} KB")


if __name__ == "__main__":
    main()
