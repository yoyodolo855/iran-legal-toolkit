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

    def test_compare(self):
        _, arts = R.parse(PAGE)
        local = [['مادهٔ ۱', 'هر کس بدون مجوز قانونی عمدا زیان بزند مسئول است.'],
                 ['مادهٔ ۲', 'متن دیگری کاملاً متفاوت'], ['مادهٔ ۴', 'اضافه']]
        r = R.compare(local, arts)
        self.assertEqual(r['missing_locally'], [])
        self.assertEqual(r['not_in_official'], [4])
        self.assertEqual([d['article'] for d in r['differ']], [2])


if __name__ == '__main__':
    unittest.main()
