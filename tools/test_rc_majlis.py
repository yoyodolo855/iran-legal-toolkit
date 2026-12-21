import unittest

import rc_majlis as R

PAGE = '''<html><body><style>.a{content:'ماده 9 - نه'}</style>
<div>تاریخ تصویب:</div><div>1339/02/07</div><h2>جزئیات متن قانون</h2>
<p>&zwnj;ماده 1 - هر کس بدون مجوز قانونی عمداً زیان بزند مسئول است.</p>
<p>&zwnj;ماده 2 - دادگاه میزان زیان را<br>تعیین می&zwnj;کند.</p>
<div>آمار بازدید</div><p>ماده 3 - footer</p></body></html>'''


class RcMajlisTest(unittest.TestCase):
    def test_parse(self):
        date, arts = R.parse(PAGE)
        self.assertEqual(date, '1339/02/07')
        self.assertEqual(sorted(arts), [1, 2])
        self.assertIn('تعیین', arts[2])

    def test_strip_heading(self):
        body = 'متن ماده\nادامه\n\u200cباب سوم\n\n\u200cشرکتهای تجارتی'
        self.assertEqual(R.strip_official(body), 'متن ماده\nادامه')
        self.assertEqual(R.strip_official('در این فصل\nادامه'), 'در این فصل\nادامه')

    def test_compare(self):
        _, arts = R.parse(PAGE)
        local = [['مادهٔ ۱', 'هر کس بدون مجوز قانونی عمدا زیان بزند مسئول است.'],
                 ['مادهٔ ۲', 'متن دیگری کاملاً متفاوت'], ['مادهٔ ۴', 'اضافه']]
        r = R.compare(local, arts)
        self.assertEqual(r['missing_locally'], [])
        self.assertEqual(r['not_in_official'], [4])
        self.assertEqual([d['article'] for d in r['differ']], [2])

    def test_word_numbers(self):
        self.assertEqual(R.ordinal('نود و یکم: متن')[:2], (91, True))
        self.assertEqual(R.ordinal('یکصد و سی ام: متن')[:2], (130, True))
        self.assertEqual(R.ordinal('یکصد و چهل وچهارم: متن')[0], 144)
        self.assertEqual(R.ordinal('یکصد و سی ششم: متن')[0], 136)
        self.assertEqual(R.ordinal('اول - متن')[0], 1)
        self.assertEqual(R.ordinal('قانون مدنی')[0], None)

    def test_constitution_and_old_laws(self):
        page = ('<p>جزئیات متن قانون</p><p>اصل اول: حکومت ایران جمهوری اسلامی است</p>'
                '<p>اصل\u200f دوم: نظامی بر پایه ایمان. دولت موظف است برای نیل به اهداف مذکور در</p>'
                '<p>اصل دوم، همه امکانات خود را به کار برد</p>'
                '<p>اصل سوم: متن تازه</p><p>اصل سابق: اصل سوم: متن قدیم</p>'
                '<p>اصل یازدهم به حکم آیه کریمه</p><p>آمار بازدید</p>')
        _, arts = R.parse(page)
        self.assertEqual(sorted(arts), [1, 2, 3, 11])
        self.assertIn('همه امکانات', arts[2])
        self.assertEqual(arts[3], 'متن تازه')
        _, arts = R.parse('<p>جزئیات متن قانون</p><p>ماده اول - یک</p><p>ماده دوم - دو</p>'
                          '<p>ماده 230 قانون مدنی هم اشاره دارد</p>')
        self.assertEqual(sorted(arts), [1, 2])
        _, arts = R.parse('<p>جزئیات متن قانون</p><p>ماده واحده - تنها ماده</p>')
        self.assertEqual(arts, {1: 'تنها ماده'})
        self.assertEqual(R.number('اصل ۱۲'), 12)


if __name__ == '__main__':
    unittest.main()
