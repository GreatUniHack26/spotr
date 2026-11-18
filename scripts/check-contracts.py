#!/usr/bin/env python3
"""Strict schema/contract gate for CI (issue #17).

Runs the root `tests/` suite exactly like `pnpm test:schema`, but fails if
anything is skipped, so the optional Postgres and JSON Schema checks can never
pass silently. Requirements, all checked up front with clear errors:

* SPOTR_TEST_PGURL points at an EXPENDABLE, disposable Postgres database
* `psql` is on PATH
* `jsonschema` is importable (it is in the API dev dependency group)

Run it inside the API environment:

    uv run --project services/api python scripts/check-contracts.py \
        --report test-reports

The database URL (and its password) is redacted from everything printed or
written to the report, so logs and uploaded artifacts never contain credentials.
"""

import argparse
import io
import os
import shutil
import sys
import unittest
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
TEST_DATABASE_URL_ENV = "SPOTR_TEST_PGURL"
REPORT_FILENAME = "check-contracts.txt"
EXTRA_SECRETS_ENV = "SPOTR_REDACT"  # comma-separated extra values to redact


def secrets_to_redact() -> list[str]:
    """Return configured database credentials, longest values first."""
    url = os.environ.get(TEST_DATABASE_URL_ENV, "")
    extra = os.environ.get(EXTRA_SECRETS_ENV, "").split(",")
    values = {url, urlsplit(url).password or "", *extra}
    return sorted((v for v in values if v), key=len, reverse=True)


def redact(text: str) -> str:
    """Replace configured database credentials with a safe placeholder."""
    for secret in secrets_to_redact():
        text = text.replace(secret, "***")
    return text


def find_preflight_problems() -> list[str]:
    """Return missing prerequisites that would make the checks incomplete."""
    problems: list[str] = []
    if not os.environ.get(TEST_DATABASE_URL_ENV):
        problems.append(
            f"{TEST_DATABASE_URL_ENV} is not set; Postgres checks would be skipped."
        )
    if not shutil.which("psql"):
        problems.append("psql is not on PATH; install postgresql-client on the runner.")
    try:
        __import__("jsonschema")
    except ImportError:
        problems.append(
            "jsonschema is not importable; run via `uv run --project services/api`."
        )
    return problems


def run_contract_tests() -> tuple[unittest.result.TestResult, str]:
    """Discover and run all tests, returning both the result and raw output."""
    tests_dir = ROOT / "tests"
    suite = unittest.defaultTestLoader.discover(
        str(tests_dir),
        top_level_dir=str(tests_dir),
    )
    stream = io.StringIO()
    result = unittest.TextTestRunner(stream=stream, verbosity=2).run(suite)
    return result, stream.getvalue()


def build_summary(result: unittest.result.TestResult) -> str:
    """Build the strict CI summary, treating skipped tests as failures."""
    failures: list[str] = []
    if result.testsRun == 0:
        failures.append("no tests were discovered")
    if not result.wasSuccessful():
        failures.append(
            f"{len(result.failures)} failure(s), {len(result.errors)} error(s)"
        )
    if result.skipped:
        names = "\n".join(
            f"  - {test.id()}: {reason}" for test, reason in result.skipped
        )
        skip_summary = (
            f"{len(result.skipped)} test(s) skipped; skips are not allowed in CI:\n"
            f"{names}"
        )
        failures.append(skip_summary)

    return (
        "OK"
        if not failures
        else "FAILED\n" + "\n".join(f"- {failure}" for failure in failures)
    )


def write_report(report_dir: Path, output: str, summary: str) -> None:
    """Write the redacted test output and summary to the requested directory."""
    report_dir.mkdir(parents=True, exist_ok=True)
    (report_dir / REPORT_FILENAME).write_text(f"{output}\ncheck-contracts: {summary}\n")


def main() -> int:
    """Run strict contract checks and return a CI-compatible exit status."""
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument(
        "--report",
        type=Path,
        help="directory for the redacted test report",
    )
    args = parser.parse_args()

    problems = find_preflight_problems()
    if problems:
        for problem in problems:
            print(f"error: {problem}", file=sys.stderr)
        return 2

    result, raw_output = run_contract_tests()
    output = redact(raw_output)
    print(output)

    summary = redact(build_summary(result))
    print(f"check-contracts: {summary}")

    if args.report:
        write_report(args.report, output, summary)

    return 1 if summary != "OK" else 0


if __name__ == "__main__":
    sys.exit(main())
