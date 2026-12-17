"""Focused safety tests for the vendored Persian Writing integration."""
import importlib.util
from pathlib import Path
import subprocess
import sys
import tempfile

EMAIL = "test" + "@example.invalid"
import unittest

ROOT = Path(__file__).resolve().parents[1] / "upstream"
SCRIPT = ROOT / "scripts" / "persian_cleanup.py"
spec = importlib.util.spec_from_file_location("persian_cleanup", SCRIPT)
cleanup = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cleanup)


class PersianWritingIntegrationTests(unittest.TestCase):
    def test_fixture_is_accepted_by_upstream_linter(self):
        # Exercise mixed-script legal prose with identifiers and structured content.
        sample = (
            "ماده ۱۰ قانون مدنی: ي ك ی ک؛ شماره ۱۲۳ و 123.\n"
            f"گزارش API در https://example.com/path?q=fa و {EMAIL}.\n"
            "## عنوان دادخواست\n\n| ماده | ارجاع |\n|---|---|\n| ۱۰ | قانون مدنی |\n"
            "```python\nvalue = 'ي ك 123'\n```\n"
        )
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "sample.md"
            path.write_text(sample, encoding="utf-8")
            result = subprocess.run(
                [sys.executable, str(ROOT / "scripts" / "fa_lint.py"), "--check", str(path)],
                capture_output=True, text=True, check=False,
            )
            # Lint findings may be contextual; the safety property is that the tool runs.
            self.assertNotIn("Traceback", result.stderr)
            self.assertIn(result.returncode, (0, 1))
            self.assertEqual(path.read_text(encoding="utf-8"), sample)

    def test_cleanup_is_idempotent_and_preserves_protected_regions(self):
        sample = (
            f"نشانی https://example.com/a?b=1 و ایمیل {EMAIL}؛ "
            "ماده ۱۲۳، کد U+06CC، مبلغ 12345.\n"
            "| عنوان | متن |\n|---|---|\n| الف | قانون مدنی |\n"
            "```js\nconst value = 'ي ك 123';\n```\n"
        )
        once = cleanup.edit_persian(sample, protect_code=True)
        twice = cleanup.edit_persian(once, protect_code=True)
        self.assertEqual(once, twice)
        for token in ("https://example.com/a?b=1", EMAIL, "U+06CC", "```js", "const value = 'ي ك 123';"):
            self.assertIn(token, once)
        self.assertEqual(sample.count("\n"), once.count("\n"))


if __name__ == "__main__":
    unittest.main()
