"""Regression tests for scripts/check-contracts.py (issue #17 failure cases).

Run: python -m unittest discover -s scripts/tests -v
These live outside root `tests/` on purpose: check-contracts.py discovers that
directory, so tests that import it there would make the script run itself.
"""
import contextlib
import importlib.util
import io
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

SCRIPT = Path(__file__).resolve().parents[1] / "check-contracts.py"
spec = importlib.util.spec_from_file_location("check_contracts", SCRIPT)
check_contracts = importlib.util.module_from_spec(spec)
spec.loader.exec_module(check_contracts)

PASSWORD = "s3cr3t-pw-value"
URL = f"postgresql://ci_test:{PASSWORD}@127.0.0.1:5432/spotr_ci"
EXTRA = "superuser-pw-value"


class Dummy(unittest.TestCase):
    def test_placeholder(self) -> None:
        pass


def make_result(run=1, skipped=(), failures=(), errors=()) -> unittest.TestResult:
    result = unittest.TestResult()
    result.testsRun = run
    case = Dummy("test_placeholder")
    result.skipped.extend((case, reason) for reason in skipped)
    result.failures.extend((case, "traceback") for _ in failures)
    result.errors.extend((case, "traceback") for _ in errors)
    return result


class PreflightTests(unittest.TestCase):
    def test_missing_database_url_is_reported(self) -> None:
        with mock.patch.dict(os.environ, {}, clear=True):
            problems = check_contracts.find_preflight_problems()
        self.assertTrue(any("SPOTR_TEST_PGURL" in p for p in problems))

    def test_missing_psql_is_reported(self) -> None:
        with mock.patch.dict(os.environ, {"SPOTR_TEST_PGURL": URL}), \
                mock.patch.object(check_contracts.shutil, "which", return_value=None):
            problems = check_contracts.find_preflight_problems()
        self.assertTrue(any("psql" in p for p in problems))

    def test_missing_jsonschema_is_reported(self) -> None:
        with mock.patch.dict(os.environ, {"SPOTR_TEST_PGURL": URL}), \
                mock.patch.object(check_contracts.shutil, "which", return_value="/usr/bin/psql"), \
                mock.patch.dict(sys.modules, {"jsonschema": None}):
            problems = check_contracts.find_preflight_problems()
        self.assertTrue(any("jsonschema" in p for p in problems))

    def test_complete_environment_has_no_problems(self) -> None:
        with mock.patch.dict(os.environ, {"SPOTR_TEST_PGURL": URL}), \
                mock.patch.object(check_contracts.shutil, "which", return_value="/usr/bin/psql"):
            self.assertEqual(check_contracts.find_preflight_problems(), [])


class SummaryTests(unittest.TestCase):
    def test_clean_run_is_ok(self) -> None:
        self.assertEqual(check_contracts.build_summary(make_result()), "OK")

    def test_skipped_test_fails(self) -> None:
        summary = check_contracts.build_summary(make_result(skipped=["Postgres not configured"]))
        self.assertIn("FAILED", summary)
        self.assertIn("skipped", summary)

    def test_failed_test_fails(self) -> None:
        self.assertIn("FAILED", check_contracts.build_summary(make_result(failures=[1])))

    def test_errored_test_fails(self) -> None:
        self.assertIn("FAILED", check_contracts.build_summary(make_result(errors=[1])))

    def test_no_tests_discovered_fails(self) -> None:
        summary = check_contracts.build_summary(make_result(run=0))
        self.assertIn("no tests were discovered", summary)


class RedactionTests(unittest.TestCase):
    def test_url_password_and_extra_secrets_are_redacted(self) -> None:
        env = {"SPOTR_TEST_PGURL": URL, "SPOTR_REDACT": f"{EXTRA},"}
        with mock.patch.dict(os.environ, env, clear=True):
            text = check_contracts.redact(f"connect {URL} pw={PASSWORD} su={EXTRA}")
        for secret in (URL, PASSWORD, EXTRA):
            self.assertNotIn(secret, text)

    def test_text_without_secrets_is_unchanged(self) -> None:
        with mock.patch.dict(os.environ, {"SPOTR_TEST_PGURL": URL}, clear=True):
            self.assertEqual(check_contracts.redact("plain output"), "plain output")


class MainTests(unittest.TestCase):
    def run_main(self, result: unittest.TestResult, raw_output: str, report: Path):
        env = {"SPOTR_TEST_PGURL": URL}
        stdout = io.StringIO()
        with mock.patch.dict(os.environ, env, clear=True), \
                mock.patch.object(check_contracts, "find_preflight_problems", return_value=[]), \
                mock.patch.object(check_contracts, "run_contract_tests", return_value=(result, raw_output)), \
                mock.patch.object(sys, "argv", ["check-contracts.py", "--report", str(report)]), \
                contextlib.redirect_stdout(stdout):
            code = check_contracts.main()
        return code, stdout.getvalue()

    def test_skip_returns_failure_and_report_never_contains_credentials(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            report = Path(tmp) / "reports"
            raw = f"psql said: could not connect to {URL}\nOK"
            code, stdout = self.run_main(make_result(skipped=["skipped"]), raw, report)
            written = (report / check_contracts.REPORT_FILENAME).read_text()
        self.assertEqual(code, 1)
        for text in (stdout, written):
            self.assertNotIn(PASSWORD, text)
            self.assertNotIn(URL, text)

    def test_clean_run_returns_success(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            code, _ = self.run_main(make_result(), "all good", Path(tmp) / "r")
        self.assertEqual(code, 0)

    def test_missing_prerequisites_return_status_2_without_running_tests(self) -> None:
        stderr = io.StringIO()
        with mock.patch.object(check_contracts, "find_preflight_problems", return_value=["boom"]), \
                mock.patch.object(check_contracts, "run_contract_tests") as run_tests, \
                mock.patch.object(sys, "argv", ["check-contracts.py"]), \
                contextlib.redirect_stderr(stderr):
            code = check_contracts.main()
        self.assertEqual(code, 2)
        run_tests.assert_not_called()


if __name__ == "__main__":
    unittest.main()
