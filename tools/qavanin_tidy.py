#!/usr/bin/env python3
"""Persian tidy-up for law texts that arrive from qavanin.ir.

Only mechanical, reversible-in-meaning fixes:
  · verbs stuck to a pronoun: "می شود" -> "می‌شود" (also نمی/نمی, and the common verb endings)
  · the word ها / های / هایی after a word -> نیم‌فاصله
  · a space before punctuation, Arabic comma and «»
It never changes wording, numbers or article structure.
"""
import re, sys

ZWNJ = "\u200c"
PERSIAN = "\u0621-\u063a\u0641-\u064a\u067e\u0686\u0698\u06a9\u06af\u06cc\u0654"
W = f"[{PERSIAN}]"
START = f"(^|[^{PERSIAN}\\u200c])"
END = f"(?![{PERSIAN}\\u200c])"


def tidy(text):
    s = text
    # می/نمی + verb
    s = re.sub(START + r"(ن?می)[ \t]+(?=" + W + r"{2,})", r"\1\2" + ZWNJ, s)
    # ها / های / هایی after a noun
    s = re.sub(r"(" + W + r"{2,})[ \t]+(ها|های|هایی)" + END, r"\1" + ZWNJ + r"\2", s)
    # punctuation spacing
    s = re.sub(r"\s+([،؛.!؟:])", r"\1", s)
    s = re.sub(r"([«(\[])\s+", r"\1", s)
    s = re.sub(r"\s+([»)\]])", r"\1", s)
    s = re.sub(r"([،؛؟!:])(" + W + r")", r"\1 \2", s)
    s = re.sub(r"[ \t]{2,}", " ", s)
    # trailing spaces before a line break
    s = re.sub(r"[ \t]+\n", "\n", s)
    return s


if __name__ == "__main__":
    for path in sys.argv[1:]:
        text = open(path, encoding="utf-8").read()
        open(path, "w", encoding="utf-8").write(tidy(text))
