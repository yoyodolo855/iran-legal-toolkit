#!/usr/bin/env python3
"""Generate the crawlable legal pages of the site (docs/*.html) from the law data in docs/data.

Google and Bing index pages with content of their own; the single-page app alone leaves them little to rank.
Each page here is a real, static HTML document in Persian with a canonical address, its own title and
description, structured data, the article text quoted from docs/data, and one clear next step on the site.

  python3 tools/build_pages.py

Rerun after a data release (tools/build_web_data.py) and whenever the page list in PAGE_SLUGS changes.
"""
import html, json, os, re, sys, datetime

sys.dont_write_bytecode = True
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
DOCS = os.path.join(ROOT, "docs")
VERSION = json.load(open(os.path.join(ROOT, "plugins", "iran-legal-toolkit", "plugin.json"), encoding="utf-8"))["version"]
DATA = os.path.join(DOCS, "data")
BASE = "https://yoyodolo855.github.io/iran-legal-toolkit/"

MONTHS = ["فروردین", "اردیبهشت", "خرداد", "تیر", "مرداد", "شهریور", "مهر", "آبان", "آذر", "دی", "بهمن", "اسفند"]


def fa(n):
    return str(n).translate(str.maketrans("0123456789", "۰۱۲۳۴۵۶۷۸۹"))


def esc(text):
    return html.escape(str(text), quote=True)


def load_law(key):
    return json.load(open(os.path.join(DATA, "laws", key + ".json"), encoding="utf-8"))


def find_article(law, number):
    want = "مادهٔ " + fa(number)
    for label, body in law["articles"]:
        if label.replace("مادۀ", "مادهٔ").strip() == want:
            return label, body
    return None, None


def article_body(text):
    """Drop the cross-reference notes and heading lines glued to the end of a stored record."""
    t = str(text)
    for cut in (t.find("\n### "), t.find("\n## "), t.find("\n> ")):
        if cut > 0:
            t = t[:cut]
    return t.strip()


def plain(html_text):
    """Text of a small HTML snippet, for meta descriptions and JSON-LD."""
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", str(html_text))).strip()


def paragraphs(text):
    out = []
    for block in re.split(r"\n{2,}", text.strip()):
        block = re.sub(r"\n(?![-•])", " ", block).strip()
        if block:
            out.append("<p>" + esc(block) + "</p>")
    return "\n".join(out)


def page(slug, title, description, body, jsonld, extra_head=""):
    description = plain(description)
    canonical = BASE + slug + ".html"
    return f"""<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>{esc(title)} | جعبه‌ابزار حقوقی ایران</title>
<meta name="description" content="{esc(description)}">
<meta name="robots" content="index, follow, max-snippet:-1, max-image-preview:large">
<link rel="canonical" href="{canonical}">
<meta property="og:type" content="article">
<meta property="og:locale" content="fa_IR">
<meta property="og:title" content="{esc(title)}">
<meta property="og:description" content="{esc(description)}">
<meta property="og:url" content="{canonical}">
<meta property="og:site_name" content="جعبه‌ابزار حقوقی ایران">
<meta name="twitter:card" content="summary">
<script type="application/ld+json">{json.dumps(jsonld, ensure_ascii=False, separators=(",", ":"))}</script>
{extra_head}<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/rastikerdar/vazirmatn@v33.003/Vazirmatn-font-face.css">
<link rel="stylesheet" href="assets/app.css?v={VERSION}">
<style>
.doc-page{{max-width:820px;margin:0 auto;padding:24px 20px 48px}}
.doc-page h1{{font-size:clamp(24px,5vw,34px);line-height:1.35;margin:.2em 0 .6em}}
.doc-page h2{{font-size:20px;margin:1.6em 0 .5em}}
.doc-page p,.doc-page li{{line-height:2;color:var(--ink)}}
.doc-page .lead{{color:var(--ink2);font-size:17px}}
.doc-page article.ritem{{background:var(--surface);border-radius:var(--r-md);padding:16px 18px;margin:14px 0;box-shadow:var(--shadow)}}
.doc-page article.ritem b{{color:var(--accent);display:block;margin-bottom:6px}}
.doc-page .muted{{color:var(--ink3);font-size:13px}}
.doc-page a{{color:var(--accent)}}
.doc-page .back{{display:inline-block;margin-bottom:18px;font-size:14px}}
.doc-page table{{border-collapse:collapse;width:100%;margin:12px 0;font-size:14px}}
.doc-page th,.doc-page td{{border:1px solid var(--line2);padding:8px 10px;text-align:right}}
.doc-page th{{background:var(--line2);font-weight:600}}
</style>
</head>
<body>
<header class="bar"><div class="bar-in"><a class="brand" href="./" aria-label="جعبه‌ابزار حقوقی ایران"><span>جعبه‌ابزار حقوقی ایران</span></a></div></header>
<main class="doc-page">
<a class="back" href="./">← بازگشت به جعبه‌ابزار</a>
{body}
</main>
<footer class="foot-site"><p>ساختهٔ yoyodolo · رایگان با مجوز CC BY 4.0 · <a href="https://github.com/yoyodolo855/iran-legal-toolkit">کد در گیت‌هاب</a></p>
<p>این مطالب اطلاعات عمومی است و جای مشاورهٔ وکیل یا مرجع رسمی را نمی‌گیرد.</p></footer>
</body>
</html>
"""


def crumbs(name, slug):
    return {"@type": "BreadcrumbList", "itemListElement": [
        {"@type": "ListItem", "position": 1, "name": "جعبه‌ابزار حقوقی ایران", "item": BASE},
        {"@type": "ListItem", "position": 2, "name": name, "item": BASE + slug + ".html"},
    ]}


def tool_link(slug, text):
    return f'<p><a class="btn primary" href="./?tool={slug}">{esc(text)}</a></p>'


# ── صفحهٔ فهرست مواد ──────────────────────────────────────────────────────────
def articles_index(manifest):
    rows = []
    for law in manifest["laws"]:
        data = load_law(law["key"])
        n = len(data["articles"])
        rows.append(f'<tr><td><a href="?tool=chat">{esc(data["title"])}</a></td><td>{fa(n)}</td></tr>')
    body = f"""<h1>متن رسمی ۶۴ قانون ایران، ماده‌به‌ماده</h1>
<p class="lead">متن کامل {fa(len(manifest["laws"]))} قانون و آیین‌نامه، آرای وحدت رویهٔ دیوان عالی کشور و نظریه‌های مشورتی قوهٔ قضاییه. هر ماده با شماره و متن خودش در قطع جست‌وجوی سایت آمده است؛ برای خواندن یک ماده یا نقل آن در دادخواست، در بخش گفت‌وگو شمارهٔ ماده و نام قانون را بنویسید.</p>
<h2>فهرست قانون‌ها</h2>
<table><thead><tr><th>قانون</th><th>تعداد ماده</th></tr></thead><tbody>{''.join(rows)}</tbody></table>
<p class="muted">متن‌ها با سامانهٔ ملی قوانین و مقررات (qavanin.ir) مقابله می‌شوند؛ فایل هر قانون ابتدای خود منبع و تاریخ آخرین اصلاحاتش را می‌گوید.</p>
{tool_link("chat", "جست‌وجو در متن قانون‌ها")}"""
    jsonld = {"@context": "https://schema.org", "@graph": [crumbs("متن قانون‌ها", "articles"),
              {"@type": "CollectionPage", "name": "فهرست مواد قانون", "inLanguage": "fa-IR"}],
              }
    return page("articles", "فهرست مواد قانون و آرای وحدت رویه",
                "فهرست و متن ۶۴ قانون ایران (مدنی، آیین دادرسی، کار، خانواده، کیفری، تجارت) و آرای وحدت رویه، ماده‌به‌ماده.",
                body, jsonld)


# ── صفحهٔ یک ماده ────────────────────────────────────────────────────────────
def article_page(law_key, number, slug, intro, context, faq):
    law = load_law(law_key)
    label, text = find_article(law, number)
    if not text:
        raise SystemExit(f"{law_key} {number}: not found")
    near = []
    for other, body in law["articles"]:
        try:
            n = int(str(other).translate(str.maketrans("۰۱۲۳۴۵۶۷۸۹", "0123456789")).split()[1])
        except (IndexError, ValueError):
            continue
        if abs(n - number) == 1:
            near.append(f'<article class="ritem"><b>{esc(other)}</b>{paragraphs(article_body(body)[:900])}</article>')
    body = f"""<h1>{esc(intro)}</h1>
<p class="lead">متن مادهٔ {fa(number)} قانون {esc(law["title"].split("(")[0].strip())} از سامانهٔ ملی قوانین، همراه با توضیح کوتاه و مواد نزدیک.</p>
<article class="ritem"><b>{esc(label)}</b>
{paragraphs(article_body(text))}
<p class="muted">منبع: {esc(law["title"])} — متن رسمی در qavanin.ir.</p></article>
<h2>این ماده چطور به کار می‌آید؟</h2>
{context}
<h2>مواد نزدیک</h2>
{''.join(near)}
{tool_link("chat", f"پرسش دربارهٔ مادهٔ {fa(number)} با همین متن")}"""
    jsonld = {"@context": "https://schema.org", "@graph": [crumbs(intro, slug),
              {"@type": "Article", "inLanguage": "fa-IR", "headline": intro,
               "about": {"@type": "Legislation", "name": law["title"], "legislationIdentifier": "مادهٔ " + fa(number)},
               "isPartOf": {"@type": "WebSite", "name": "جعبه‌ابزار حقوقی ایران", "url": BASE},
               "author": {"@type": "Person", "name": "yoyodolo"},
               "description": plain(context)[:160]},
              {"@type": "FAQPage", "mainEntity": [{"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": a}} for q, a in faq]}]}
    return page(slug, intro + " (متن قانون)", intro + " — " + plain(context)[:150], body, jsonld)


def fee_page():
    fees = [
        ("دعوای مالی، بدوی، خواسته تا ۲۰۰ میلیون ریال", "۲٫۵ درصد خواسته"),
        ("دعوای مالی، بدوی، خواسته بیش از ۲۰۰ میلیون ریال", "۳٫۵ درصد کل خواسته"),
        ("تجدیدنظرخواهی در دعوای مالی", "۴٫۵ درصد خواسته"),
        ("فرجام‌خواهی در دعوای مالی", "۵٫۵ درصد خواسته"),
        ("شکایت کیفری", "۱۰۰٬۰۰۰ ریال"),
        ("دادخواست به دیوان عدالت اداری", "۲۰۰٬۰۰۰ ریال"),
    ]
    rows = "".join(f"<tr><td>{esc(a)}</td><td>{esc(b)}</td></tr>" for a, b in fees)
    body = f"""<h1>هزینهٔ دادرسی ۱۴۰۵ چطور حساب می‌شود؟</h1>
<p class="lead">هزینهٔ دادرسی با درصدی از ارزش خواسته حساب می‌شود، نه به شکل پلکانی: اگر خواسته بیش از ۲۰۰ میلیون ریال باشد، ۳٫۵ درصد بر کل خواسته اعمال می‌شود. درصدها از جدول درآمدهای دادگستری در قانون بودجهٔ ۱۴۰۵ است و کارمزد دفتر خدمات الکترونیک قضایی جدا حساب می‌شود.</p>
<h2>جدول خلاصه</h2>
<table><thead><tr><th>مرحله و نوع دعوا</th><th>هزینه</th></tr></thead><tbody>{rows}</tbody></table>
<h2>نمونهٔ محاسبه</h2>
<p>خواسته ۵۰۰٬۰۰۰٬۰۰۰ ریال در مرحلهٔ بدوی: ۳٫۵ درصد آن می‌شود ۱۷٬۵۰۰٬۰۰۰ ریال. همان مبلغ در فرجام ۵٫۵ درصد یعنی ۲۷٬۵۰۰٬۰۰۰ ریال. اگر متن دادخواست را آماده ببرید، کارمزد «تدوین» (۲٬۸۱۴٬۷۵۰ ریال) را نمی‌دهید و فقط کارمزد ثبت را می‌پردازید.</p>
<h2>کارمزد دفتر خدمات الکترونیک قضایی</h2>
<table><thead><tr><th>خدمت</th><th>ریال</th></tr></thead><tbody>
<tr><td>ثبت دادخواست، درخواست یا شکواییه</td><td>۱٬۴۴۵٬۶۰۰</td></tr>
<tr><td>اظهارنامه یا لایحه</td><td>۱٬۱۸۱٬۵۰۰</td></tr>
<tr><td>واخواست سند تجاری</td><td>۹۴۵٬۲۰۰</td></tr>
<tr><td>هر نفر یا هر صفحهٔ پیوست اضافه</td><td>۱۳۲٬۰۵۰</td></tr>
</tbody></table>
<p class="muted">مبلغ قطعی را سامانه هنگام ثبت دادخواست اعلام می‌کند؛ کسی که توان پرداخت ندارد می‌تواند اعسار بخواهد.</p>
{tool_link("fee", "محاسبهٔ دقیق با ماشین‌حساب")}
{tool_link("chat", "پرسش دربارهٔ هزینه و کارمزد")}"""
    jsonld = {"@context": "https://schema.org", "@graph": [crumbs("هزینهٔ دادرسی ۱۴۰۵", "hazineh-dadrasi-1405"),
              {"@type": "FAQPage", "mainEntity": [
                  {"@type": "Question", "name": "هزینهٔ دادرسی ۱۴۰۵ پلکانی است؟",
                   "acceptedAnswer": {"@type": "Answer", "text": "نه. اگر خواسته بیش از ۲۰۰ میلیون ریال باشد، ۳٫۵ درصد بر کل خواسته در مرحلهٔ بدوی حساب می‌شود."}},
                  {"@type": "Question", "name": "هزینهٔ دادرسی با کارمزد دفتر یکی است؟",
                   "acceptedAnswer": {"@type": "Answer", "text": "نه. هزینهٔ دادرسی به حساب دادگستری است و کارمزد دفتر خدمات الکترونیک قضایی جداگانه پرداخت می‌شود."}},
              ]}]}
    return page("hazineh-dadrasi-1405", "هزینهٔ دادرسی ۱۴۰۵ (جدول و محاسبه)",
                "جدول نرخ هزینهٔ دادرسی ۱۴۰۵ از قانون بودجه، کارمزد دفاتر خدمات قضایی و نمونهٔ محاسبهٔ مرحلهٔ بدوی و فرجام.",
                body, jsonld)


def appeal_page():
    body = """<h1>مهلت تجدیدنظر در ۱۴۰۵: چند روز است و از کجا حساب می‌شود؟</h1>
<p class="lead">مهلت تجدیدنظر برای هر رأی قابل تجدیدنظر، از تاریخ ابلاغ همان رأی است. روز ابلاغ و روز اقدام حساب نمی‌شود و اگر روز آخر تعطیل رسمی باشد، اولین روز کاری بعد ملاک است. اگر مهلت را از دست بدهید، راهی جز تجدیدنظر خارج از نوبت یا اعادهٔ دادرسی معمولاً بسته می‌شود؛ یک روز زودتر اقدام کردن هزینه‌ای ندارد.</p>
<h2>چک‌لیست پیش از ثبت</h2>
<ul>
<li>تاریخ دقیق ابلاغ را از ابلاغیهٔ ثنا یا برگهٔ واقعی بردارید؛ مبدأ محاسبه همین تاریخ است.</li>
<li>رأی تجدیدنظرپذیر است؟ آرای قطعی، آرای فرجام‌پذیر و موارد استثناشده را جدا بررسی کنید.</li>
<li>لایحهٔ تجدیدنظرخواهی، نام دادگاه بدوی، شمارهٔ پرونده و شمارهٔ دادنامه را داشته باشد.</li>
<li>هزینهٔ دادرسی مرحلهٔ تجدیدنظر را بشمارید (۴٫۵ درصد خواسته در دعوای مالی).</li>
</ul>
<h2>صفحه‌های مرتبط</h2>
<ul>
<li><a href="./?tool=calendar">تقویم شمسی</a> برای یافتن تاریخ روزهای هفته و تعطیل رسمی.</li>
<li><a href="./?tool=fee">ماشین‌حساب هزینهٔ دادرسی</a>.</li>
<li><a href="./?tool=chat">پرسش دربارهٔ مهلت‌ها با متن مواد قانون</a>.</li>
</ul>
<p class="muted">جدول کامل مهلت‌ها و استثناها در متن پلاگین هست؛ عدد قطعی مهلت را با قانون آیین دادرسی و ابلاغیهٔ همان پرونده تطبیق بدهید.</p>"""
    jsonld = {"@context": "https://schema.org", "@graph": [crumbs("مهلت تجدیدنظر", "mohlat-tajdid-nazar"),
              {"@type": "FAQPage", "mainEntity": [
                  {"@type": "Question", "name": "مهلت تجدیدنظر از چه تاریخی حساب می‌شود؟",
                   "acceptedAnswer": {"@type": "Answer", "text": "از تاریخ ابلاغ رأی؛ روز ابلاغ و روز اقدام حساب نمی‌شود و اگر روز آخر تعطیل باشد اولین روز کاری بعد ملاک است."}},
                  {"@type": "Question", "name": "هزینهٔ تجدیدنظر چقدر است؟",
                   "acceptedAnswer": {"@type": "Answer", "text": "در دعوای مالی ۴٫۵ درصد ارزش خواسته بر پایهٔ قانون بودجهٔ ۱۴۰۵."}},
              ]}]}
    return page("mohlat-tajdid-nazar", "مهلت تجدیدنظر و شمارش روزها",
                "مهلت تجدیدنظر ۱۴۰۵، مبدأ محاسبه، قاعدهٔ تعطیل روز آخر و چک‌لیست پیش از ثبت لایحهٔ تجدیدنظرخواهی.",
                body, jsonld)


def cheque_page():
    body = """<h1>چک برگشتی: از گواهی عدم پرداخت تا دادگاه</h1>
<p class="lead">وقتی چک بلامحل برمی‌گردد، هم مسیر حقوقی برای گرفتن پول هست و هم مسیر کیفری. از سال ۱۳۹۷ چک‌های صیادی و پس از قانون اصلاح ۱۳۹۷، صدور چک بلامحل در موارد مشخصی جرم است؛ برای بعضی چک‌ها فقط مطالبهٔ مبلغ مطرح می‌شود. مسیر را قبل از اقدام تعیین کنید.</p>
<h2>مرحله به مرحله</h2>
<ol>
<li>گواهی عدم پرداخت بگیرید و تاریخ و مبلغ آن را با اصل چک مقایسه کنید.</li>
<li>اظهارنامه بفرستید؛ لایحه و اظهارنامه را می‌توانید در همین سایت بنویسید.</li>
<li>اگر امکان انصراف یا پرداخت باشد، تعقیب کیفری منتفی می‌شود؛ برای خسارت تأخیر، رأی وحدت رویهٔ ۸۸۳ به دادگاه‌ها مسیر داده است.</li>
<li>دادخواست مطالبهٔ مبلغ، یا شکواییهٔ کیفری، بسته به نوع چک و پرونده.</li>
</ol>
<h2>مدارک لازم</h2>
<ul><li>اصل چک و تصویر دو رو</li><li>گواهی عدم پرداخت</li><li>اظهارنامهٔ ابلاغ‌شده</li><li>مدارک هویتی و وکالت‌نامه در صورت وکیل داشتن</li></ul>
<ul>
<li><a href="./?tool=chat">پرسش دربارهٔ مسیر چک با متن مواد قانون</a></li>
<li><a href="./?tool=fee">هزینهٔ شکایت کیفری چک بلامحل</a></li>
</ul>"""
    jsonld = {"@context": "https://schema.org", "@graph": [crumbs("چک برگشتی", "chek-bargashti"),
              {"@type": "HowTo", "name": "مسیر چک برگشتی", "inLanguage": "fa-IR",
               "step": [{"@type": "HowToStep", "text": "گرفتن گواهی عدم پرداخت"},
                        {"@type": "HowToStep", "text": "فرستادن اظهارنامه"},
                        {"@type": "HowToStep", "text": "دادخواست مطالبه یا شکواییهٔ کیفری"}]}]}
    return page("chek-bargashti", "چک برگشتی: گواهی عدم پرداخت تا دادگاه",
                "مسیر چک برگشتی: گواهی عدم پرداخت، اظهارنامه، مطالبهٔ مبلغ و شکایت کیفری؛ مدارک، مهلت‌ها و هزینهٔ دادرسی.",
                body, jsonld)


def mahr_page():
    law = load_law("civil")
    label, text = find_article(law, 1082)
    body = f"""<h1>مهریه: مطالبه، تقسیم به نسبت شاخص و اجرا</h1>
<p class="lead">مهریه به مجرد عقد، مال زن است. اگر مهریه وجه رایج باشد، بر پایهٔ تبصرهٔ مادهٔ ۱۰۸۲ قانون مدنی متناسب با تغییر شاخص قیمت سالانه از سال عقد تا سال پرداخت محاسبه می‌شود؛ این تبصره با رأی وحدت رویهٔ ۶۴۷ هم تطبیق داده شده است.</p>
<article class="ritem"><b>{esc(label)}</b>
{paragraphs(article_body(text))}
<p class="muted">منبع: {esc(law["title"])}</p></article>
<h2>گام‌های عملی</h2>
<ol>
<li>سند نکاحیه و تاریخ عقد را بردارید؛ سال عقد مبنای شاخص است.</li>
<li>دادخواست مطالبهٔ مهریه را با محاسبهٔ شاخص به دادگاه خانواده بدهید.</li>
<li>یا اگر مهریه در سند رسمی ثبت شده، از طریق اجرای ثبت اقدام کنید.</li>
<li>در بحث حضانت و نفقه، مهریه جداگانه بررسی می‌شود.</li>
</ol>
<ul>
<li><a href="./?tool=chat">پرسش دربارهٔ مهریه با متن مادهٔ ۱۰۸۲</a></li>
<li><a href="./?tool=fee">هزینهٔ دادرسی طلاق و مطالبه</a></li>
</ul>"""
    jsonld = {"@context": "https://schema.org", "@graph": [crumbs("مهریه", "mahr-bahreh"),
              {"@type": "Article", "headline": "مهریه: مطالبه و اجرا", "inLanguage": "fa-IR",
               "about": {"@type": "Legislation", "name": "قانون مدنی", "legislationIdentifier": "مادهٔ ۱۰۸۲"}}]}
    return page("mahr-bahreh", "مهریه: مطالبه و شاخص‌بندی",
                "مهریه در قانون مدنی، متن مادهٔ ۱۰۸۲، شاخص قیمت بانک مرکزی، اجرای ثبت و گام‌های مطالبهٔ مهریه.",
                body, jsonld)


def main():
    manifest = json.load(open(os.path.join(DATA, "manifest.json"), encoding="utf-8"))
    pages = {
        "articles": lambda: articles_index(manifest),
        "ماده-۱۰-قانون-مدنی": lambda: article_page(
            "civil", 10, "ماده-۱۰-قانون-مدنی",
            "مادهٔ ۱۰ قانون مدنی: قراردادهای خصوصی",
            "<p>مادهٔ ۱۰ پایهٔ آزادی قرارداد در حقوق ایران است: هر قراردادی بین طرفین نافذ است مگر آنکه مخالف صریح قانون باشد. در دادخواست، بندی که بر آن تکیه می‌کنید را با تاریخ و شمارهٔ قرارداد بنویسید و مخالفت با قانون را از پیش بسنجید؛ قراردادهای عادی و اعتبار آن‌ها در دعاوی ملکی و اجاره یکی از پرتکرارترین محل‌های اختلاف است.</p>",
            [("مادهٔ ۱۰ قانون مدنی چه می‌گوید؟", "قراردادهای خصوصی بین طرفین معتبرند مگر اینکه مخالف صریح قانون باشند."),
             ("آیا هر قراردادی نافذ است؟", "نه؛ قراردادی که مخالف صریح قانون باشد یا شرط خلاف قانون داشته باشد اعتبار ندارد.")]),
        "hazineh-dadrasi-1405": fee_page,
        "mohlat-tajdid-nazar": appeal_page,
        "chek-bargashti": cheque_page,
        "mahr-bahreh": mahr_page,
    }
    for slug, build in pages.items():
        out = build()
        open(os.path.join(DOCS, slug + ".html"), "w", encoding="utf-8").write(out)
        print("wrote docs/" + slug + ".html", len(out), "bytes")


if __name__ == "__main__":
    main()
