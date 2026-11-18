#!/usr/bin/env python3
"""Fail if CI logs or reports contain credentials, audio or transcripts (issue #17).

Scans every file under the given paths for:

* database credentials: SPOTR_TEST_PGURL, its password, and any value listed in the
  comma-separated SPOTR_REDACT environment variable
* audio: files with audio extensions, or whose first bytes are an audio container signature
* transcripts: JSON `"transcript": "<non-empty text>"` / `"reviewed_transcript"` values

Matched values are never printed, only the file and the rule that fired. The
transcript rule is a heuristic for JSON-shaped output; it does not replace keeping
voice data out of test fixtures and log statements.

    uv run --project services/api python scripts/check-log-safety.py test-reports
"""
import argparse
import os
import re
import sys
from pathlib import Path
from urllib.parse import urlsplit

AUDIO_EXTENSIONS = {
    ".aac", ".aif", ".aiff", ".amr", ".caf", ".flac", ".m4a", ".mp3",
    ".oga", ".ogg", ".opus", ".wav", ".webm", ".wma",
}
TRANSCRIPT_PATTERN = re.compile(
    r'"(?:reviewed_)?transcript"\s*:\s*"[^"]+"', re.IGNORECASE
)


def configured_secrets() -> list[str]:
    url = os.environ.get("SPOTR_TEST_PGURL", "")
    extra = os.environ.get("SPOTR_REDACT", "").split(",")
    values = {url, urlsplit(url).password or "", *extra}
    return sorted((v for v in values if v), key=len, reverse=True)


def has_audio_signature(head: bytes) -> bool:
    return (
        head[:3] == b"ID3"
        or head[:4] in (b"OggS", b"fLaC")
        or (head[:4] == b"RIFF" and head[8:12] == b"WAVE")
        or head[4:8] == b"ftyp"
    )


def scan_file(path: Path, secrets: list[str]) -> list[str]:
    """Return the names of the rules this file violates (never the matched text)."""
    findings: list[str] = []
    if path.suffix.lower() in AUDIO_EXTENSIONS:
        findings.append("audio file extension")
    data = path.read_bytes()
    if has_audio_signature(data[:12]):
        findings.append("audio container signature")
    text = data.decode("utf-8", errors="replace")
    if any(secret in text for secret in secrets):
        findings.append("database credential")
    if TRANSCRIPT_PATTERN.search(text):
        findings.append("transcript value")
    return findings


def scan(paths: list[Path], secrets: list[str]) -> dict[Path, list[str]]:
    results: dict[Path, list[str]] = {}
    for root in paths:
        files = [root] if root.is_file() else sorted(p for p in root.rglob("*") if p.is_file())
        for file in files:
            findings = scan_file(file, secrets)
            if findings:
                results[file] = findings
    return results


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("paths", nargs="+", type=Path, help="files or directories to scan")
    args = parser.parse_args()

    missing = [p for p in args.paths if not p.exists()]
    if missing:
        for path in missing:
            print(f"error: {path} does not exist; nothing to verify.", file=sys.stderr)
        return 2

    results = scan(args.paths, configured_secrets())
    if results:
        for path, findings in results.items():
            print(f"unsafe content in {path}: {', '.join(findings)}", file=sys.stderr)
        return 1
    print("check-log-safety: OK")
    return 0


if __name__ == "__main__":
    sys.exit(main())
