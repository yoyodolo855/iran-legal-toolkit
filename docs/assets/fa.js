/*!
 * fa.js — Persian text cleanup for the in-browser editor.
 * A conservative JavaScript port of selected rules from Persian Writing
 * (persian_cleanup.py) by ali2000hos — https://github.com/ali2000hos/persian-writing
 * Copyright (c) the Persian Writing authors, MIT License. Port adapted for this site.
 * Only safe, mechanical fixes; no dictionary-based spelling changes.
 */
(function (root) {
  'use strict';
  var ZWNJ = '\u200c';
  var FA = '۰۱۲۳۴۵۶۷۸۹', EN = '0123456789', AR = '٠١٢٣٤٥٦٧٨٩';
  // JavaScript \b does not see Persian letters, so word edges are explicit.
  var L = '\\u0621-\\u063A\\u0641-\\u064A\\u067E\\u0686\\u0698\\u06A9\\u06AF\\u06CC\\u0654';
  var START = '(^|[^' + L + '\\u200c])';
  var END = '(?![' + L + '\\u200c])';

  function toFaDigits(s) { return String(s).replace(/[0-9٠-٩]/g, function (d) { var i = EN.indexOf(d); return FA[i >= 0 ? i : AR.indexOf(d)]; }); }
  function toEnDigits(s) { return String(s).replace(/[۰-۹٠-٩]/g, function (d) { var i = FA.indexOf(d); return EN[i >= 0 ? i : AR.indexOf(d)]; }); }
  /** 1234567 -> ۱٬۲۳۴٬۵۶۷ */
  function group(n) {
    var s = String(Math.round(Number(n) || 0));
    return toFaDigits(s.replace(/\B(?=(\d{3})+(?!\d))/g, '٬'));
  }

  // Latin runs (URLs, e-mails, code, model names) are protected from every rule.
  var PROTECT = /(https?:\/\/\S+|www\.\S+|[\w.+-]+@[\w-]+\.[\w.]+|`[^`\n]+`|[A-Za-z][A-Za-z0-9_.\-\/]*\d[A-Za-z0-9_.\-\/]*)/g;
  function guarded(text, fn) {
    var parts = String(text).split(PROTECT);
    for (var i = 0; i < parts.length; i += 2) parts[i] = fn(parts[i]);
    return parts.join('');
  }

  /** Arabic ي ك ة and stray kashida/superscript alef -> Persian forms. */
  function fixChars(s) {
    return s.replace(/ي/g, 'ی').replace(/ى/g, 'ی').replace(/ك/g, 'ک').replace(/ة/g, 'ه')
      .replace(/إ/g, 'ا').replace(/\u0670/g, '').replace(/\u0640/g, '');
  }

  /** Digits next to Persian text become Persian digits; Latin context is left alone. */
  function convertDigits(s) {
    return s.replace(/[0-9٠-٩]+(?:[.,/][0-9٠-٩]+)*/g, function (m, off, all) {
      var before = all.slice(Math.max(0, off - 12), off), after = all.slice(off + m.length, off + m.length + 12);
      if (/[A-Za-z]\s*$/.test(before) || /^\s*[A-Za-z%$]/.test(after)) return m;
      return toFaDigits(m).replace(/(\d|[۰-۹]),(?=[۰-۹])/g, '$1٬');
    });
  }

  function re(src) { return new RegExp(src, 'g'); }
  var W = '[' + L + ']';
  /** نیم‌فاصله: می/نمی، ها/های، تر/ترین، «ه‌ی» -> «هٔ». */
  function fixZwnj(s) {
    s = s.replace(re(START + '(ن?می)[ \\t]+(?=' + W + '{2,})'), '$1$2' + ZWNJ);
    s = s.replace(re('(' + W + '{2,})[ \\t]+(ها|های|هایی|هایم|هایت|هایش|هایمان|هایتان|هایشان)' + END), '$1' + ZWNJ + '$2');
    s = s.replace(re('(' + W + '{2,})[ \\t]+(ترین|تری)' + END), '$1' + ZWNJ + '$2');
    s = s.replace(re(START + '(بیش|کم|بد)[ \\t]+تر' + END), '$1$2تر');
    // «تر» alone is also an adjective (تر و تازه)، so only join when not followed by «و».
    s = s.replace(re('(' + W + '{2,})[ \\t]+تر' + END + '(?![ \\t]+و[ \\t])'), '$1' + ZWNJ + 'تر');
    s = s.replace(re('(' + W + ')ه\\u200cی' + END), '$1هٔ');
    s = s.replace(/\u200c{2,}/g, ZWNJ).replace(re('[ \\t]\\u200c|\\u200c[ \\t]'), ' ');
    return s;
  }

  /** Closed words that are written with نیم‌فاصله in modern Persian: آنها -> آن‌ها، اینطور -> این‌طور. */
  var CLOSED = {
    'آنها': 'آن‌ها', 'اینها': 'این‌ها', 'اینطور': 'این‌طور', 'آنطور': 'آن‌طور',
    'اینگونه': 'این‌گونه', 'آنگونه': 'آن‌گونه', 'همانطور': 'همان‌طور'
  };
  function fixWords(s) {
    return s.replace(/(^|[^\u0600-\u06FF\u200c])([\u0600-\u06FF]+)(?![\u0600-\u06FF\u200c])/g, function (m, before, word) {
      var fixed = CLOSED[word];
      return fixed ? before + fixed : m;
    });
  }

  /** Persian punctuation and spacing. */
  function fixPunct(s) {
    s = s.replace(/(?:\.\s*){2,}\./g, '…').replace(/\.{4,}/g, '…').replace(/…{2,}/g, '…');
    s = s.replace(/([!?؟])\1+/g, '$1');
    s = s.replace(re('(' + W + ')[ \\t]*\\?'), '$1؟').replace(re('(' + W + ')[ \\t]*;'), '$1؛')
      .replace(re('(' + W + '|[۰-۹])[ \\t]*,(?![۰-۹])'), '$1،');
    s = s.replace(/[ \t]+([،؛؟!:.»)\]])/g, '$1');
    s = s.replace(/([«(\[])[ \t]+/g, '$1');
    s = s.replace(re('([،؛؟!:])(?=' + W + ')'), '$1 ');
    var open = true;
    s = s.replace(/"/g, function () { var q = open ? '«' : '»'; open = !open; return q; });
    s = s.replace(/[ \t]{2,}/g, ' ');
    return s;
  }

  /** Optional style rule (writing-style.md): «می‌باشد» -> «است». */
  function HASHV(s) {
    return s.replace(re(START + 'می\\u200c?\\s?باشد' + END), '$1است').replace(re(START + 'می\\u200c?\\s?باشند' + END), '$1هستند')
      .replace(re(START + 'نمی\\u200c?\\s?باشد' + END), '$1نیست');
  }

  /** Run all rules on plain text. opts: {hashv:boolean} */
  function cleanup(text, opts) {
    opts = opts || {};
    if (!/[\u0600-\u06FF]/.test(text)) return text;
    return guarded(text, function (t) {
      t = fixChars(t); t = convertDigits(t); t = fixZwnj(t); t = fixWords(t); t = fixPunct(t);
      if (opts.hashv) t = HASHV(t);
      return t;
    });
  }

  root.FA = { ZWNJ: ZWNJ, toFaDigits: toFaDigits, toEnDigits: toEnDigits, group: group, convertDigits: convertDigits,
    fixChars: fixChars, fixZwnj: fixZwnj, fixPunct: fixPunct, fixWords: fixWords, HASHV: HASHV, cleanup: cleanup };
})(typeof window !== 'undefined' ? window : globalThis);
