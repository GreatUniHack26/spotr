"""Regression tests for scripts/check-log-safety.py (issue #17: no credentials or audio in logs)."""
import contextlib
import importlib.util
import io
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

SCRIPT = Path(__file__).resolve().parents[1] / "check-log-safety.py"
spec = importlib.util.spec_from_file_location("check_log_safety", SCRIPT)
check_log_safety = importlib.util.module_from_spec(spec)
spec.loader.exec_module(check_log_safety)

PASSWORD = "s3cr3t-pw-value"
URL = f"postgresql://ci_test:{PASSWORD}@127.0.0.1:5432/spotr_ci"


class ScanTests(unittest.TestCase):
    def scan_one(self, name: str, content: bytes, secrets=()) -> list[str]:
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / name
            path.write_bytes(content)
            return check_log_safety.scan_file(path, list(secrets))

    def test_clean_report_passes(self) -> None:
        self.assertEqual(self.scan_one("report.txt", b"Ran 80 tests\nOK\n"), [])

    def test_test_names_mentioning_transcripts_pass(self) -> None:
        content = b"test_rejects_transcript_in_workout_event ... ok\n"
        self.assertEqual(self.scan_one("report.txt", content), [])

    def test_database_password_fails(self) -> None:
        findings = self.scan_one("report.txt", f"pw={PASSWORD}".encode(), [PASSWORD])
        self.assertIn("database credential", findings)

    def test_audio_extension_fails(self) -> None:
        self.assertIn("audio file extension", self.scan_one("clip.wav", b"not really audio"))

    def test_audio_signature_fails_even_with_innocent_name(self) -> None:
        wav = b"RIFF\x24\x00\x00\x00WAVEfmt "
        self.assertIn("audio container signature", self.scan_one("artifact.bin", wav))

    def test_json_transcript_value_fails(self) -> None:
        content = b'{"transcript": "forty kilos ten reps"}'
        self.assertIn("transcript value", self.scan_one("log.json", content))

    def test_empty_transcript_value_passes(self) -> None:
        self.assertEqual(self.scan_one("log.json", b'{"transcript": ""}'), [])


class MainTests(unittest.TestCase):
    def run_main(self, args: list[str], env: dict[str, str]):
        stdout, stderr = io.StringIO(), io.StringIO()
        with mock.patch.dict(os.environ, env, clear=True), \
                mock.patch.object(sys, "argv", ["check-log-safety.py", *args]), \
                contextlib.redirect_stdout(stdout), contextlib.redirect_stderr(stderr):
            code = check_log_safety.main()
        return code, stdout.getvalue(), stderr.getvalue()

    def test_leak_returns_failure_without_printing_the_secret(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            (Path(tmp) / "console.txt").write_text(f"oops {URL}")
            code, out, err = self.run_main([tmp], {"SPOTR_TEST_PGURL": URL})
        self.assertEqual(code, 1)
        self.assertNotIn(PASSWORD, out + err)

    def test_extra_redact_values_are_scanned(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            (Path(tmp) / "console.txt").write_text("superuser-pw-value")
            code, _, _ = self.run_main([tmp], {"SPOTR_REDACT": "superuser-pw-value"})
        self.assertEqual(code, 1)

    def test_clean_directory_passes(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            (Path(tmp) / "console.txt").write_text("Ran 80 tests\nOK")
            code, out, _ = self.run_main([tmp], {"SPOTR_TEST_PGURL": URL})
        self.assertEqual(code, 0)
        self.assertIn("OK", out)

    def test_missing_path_is_an_error(self) -> None:
        code, _, err = self.run_main(["/nonexistent/path/for/test"], {})
        self.assertEqual(code, 2)
        self.assertIn("does not exist", err)


if __name__ == "__main__":
    unittest.main()
