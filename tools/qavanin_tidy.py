#!/usr/bin/env python3
"""Persian tidy-up for law texts that arrive from qavanin.ir.

Only mechanical, reversible-in-meaning fixes:
  · verbs stuck to their prefix: "می شود" -> "می‌شود", and the site's broken "می ‌تواند" -> "می‌تواند"
  · a space before the site's ZWNJ ("حل ‌اختلاف") joined as one word with نیم‌فاصله
  · a stray ZWNJ between two words -> a plain space
  · editorial brackets from the scanner: "حچسن [حسن]" -> "حسن"
  · a word typed twice in a row ("سند سند") -> once
  · space before punctuation, and after ،؛؟!
It never changes wording, numbers or article structure.
"""
import re, sys

ZWNJ = "\u200c"
PERSIAN = "\u0621-\u063a\u0641-\u064a\u067e\u0686\u0698\u06a9\u06af\u06cc\u0654"
W = f"[{PERSIAN}]"
START = f"(^|[^{PERSIAN}\\u200c])"
END = f"(?![{PERSIAN}\\u200c])"
ONE = f"[{PERSIAN}]+"


def tidy(text):
    s = text
    # می/نمی + verb, with the prefix's own نیم‌فاصله normalised first.
    s = re.sub(START + r"(ن?می)[ \t]*" + ZWNJ + r"[ \t]*", r"\g<1>\g<2>" + ZWNJ, s)
    s = re.sub(START + r"(ن?می)[ \t]+(?=" + W + r"{2,})", r"\g<1>\g<2>" + ZWNJ, s)
    # "حل ‌اختلاف", "آیین ‌نامه": the site puts a space *before* the ZWNJ; the two words join.
    s = re.sub(r"(" + W + r")[ \t]+" + ZWNJ + r"(?=[" + PERSIAN + r"])", r"\1" + ZWNJ, s)
    # "اولویت‌ های": the space after the ZWNJ belongs to a suffix and goes.
    s = re.sub(r"(" + ONE + ZWNJ + r")[ \t]+(" + ONE + r")(?= |$)", r"\1\2", s)
    # A stray ZWNJ between two words where neither side takes a suffix becomes a space.
    s = re.sub(r"(" + W + r")[ \t]*" + ZWNJ + r"[ \t]+(?=" + W + r")", r"\1 ", s)
    # Editorial brackets in the scanned text: "و حچسن [حسن] رفتار".
    s = re.sub(r"\[\s*([^\]0-9]{2,12}?)\s*\]", r"\1", s)
    # The same word typed twice ("سند سند") is kept once.
    s = re.sub(r"(^| )(" + ONE + r") \2(?= |$)", r"\1\2", s)
    # ها / های / هایی after a noun
    s = re.sub(r"(" + W + r"{2,})[ \t]+(ها|های|هایی)" + END, r"\1" + ZWNJ + r"\2", s)
    # punctuation spacing
    s = re.sub(r"\s+([،؛.!؟:])", r"\1", s)
    s = re.sub(r"([«(\[])\s+", r"\1", s)
    s = re.sub(r"\s+([»)\]])", r"\1", s)
    s = re.sub(r"([،؛؟!:])(" + W + r")", r"\1 \2", s)
    s = re.sub(r"[ \t]{2,}", " ", s)
    s = re.sub(r"[ \t]+\n", "\n", s)
    return s


if __name__ == "__main__":
    for path in sys.argv[1:]:
        text = open(path, encoding="utf-8").read()
        open(path, "w", encoding="utf-8").write(tidy(text))
