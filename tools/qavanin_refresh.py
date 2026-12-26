#!/usr/bin/env python3
"""Compare every packaged law with its consolidated text on qavanin.ir and refresh the ones that changed.

  python3 tools/qavanin_refresh.py               # all laws recorded in tools/qavanin_sources.json
  python3 tools/qavanin_refresh.py civil labor   # some laws
  python3 tools/qavanin_refresh.py --check civil # compare only; exit 1 if a law is out of date

For each article the repository text and the qavanin.ir text are compared after folding (letters, digits,
spacing). When the official text carries a change in a number, a date or a link, the article is taken from
qavanin.ir. When the difference is only typography, the repository text is kept, because it has been
reviewed by hand. Repealed articles stay in the file marked «حذف شد» with their old text in brackets.

The site publishes the consolidated act (last amendment applied) with paragraphs amended by a later act
marked green and repealed ones red. The download is cached in .qavanin-cache/ (not in git); reports land in
reports/qavanin/<key>.json and the diff of this script is the change log.
"""
import json, os, subprocess, sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
sys.path.insert(0, os.path.join(ROOT, "tools"))
sys.dont_write_bytecode = True

import qavanin_fetch
import qavanin_apply


def laws():
    src = json.load(open(qavanin_fetch.CONTRACT, encoding="utf-8"))
    return [k.removeprefix("laws.") for k, v in src.items() if v.get("ids")]


def main(argv):
    check = "--check" in argv
    args = [a for a in argv if not a.startswith("--")]
    todo = args or laws()
    stale = []
    for key in todo:
        full = key if key.startswith("laws.") else "laws." + key
        page = os.path.join(qavanin_fetch.CACHE, full + ".html")
        if not os.path.exists(page) or not check:
            qavanin_fetch.fetch([full])
        report = qavanin_fetch.compare(full)
        changed = report["counts"]["differ"] or report["counts"]["only_site"] or report["counts"]["repealed_on_site"]
        if changed:
            stale.append(key)
        if not check:
            qavanin_apply.apply(full)
    if check and stale:
        print("out of date:", ", ".join(stale))
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
