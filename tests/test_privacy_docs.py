"""Consistency checks between privacy documents (MVP-005) and the database ceilings."""
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PRIVACY = ROOT / 'docs' / 'privacy'
NOTICES = PRIVACY / 'consent-notices' / 'v1.md'


class PrivacyDocsTest(unittest.TestCase):
    def test_required_documents_exist(self):
        for name in ('data-inventory.md', 'dpia.md', 'retention-and-erasure.md', 'consent-notices/v1.md'):
            self.assertTrue((PRIVACY / name).is_file(), name)

    def test_retention_ceilings_match_database(self):
        for sql in ('postgres/001_initial.sql',):
            text = (ROOT / 'database' / sql).read_text()
            self.assertIn("INTERVAL '90 days'", text)
            self.assertIn("INTERVAL '12 months'", text)
        retention = (PRIVACY / 'retention-and-erasure.md').read_text()
        self.assertIn('90 days after capture (DB)', retention)
        self.assertIn('12 months after capture (DB)', retention)
        notices = NOTICES.read_text()
        self.assertIn('up to **12 months**', notices)

    def test_voice_metrics_notice_limits_collection(self):
        voice_notice = NOTICES.read_text().split('## N3.', 1)[1].split('## N4.', 1)[0]
        self.assertIn('**No thanks** (default)', voice_notice)
        self.assertIn('never collect recordings, transcripts or workout details', voice_notice)
        self.assertNotIn('90 days', voice_notice)

    def test_every_listed_notice_id_has_a_section(self):
        text = NOTICES.read_text()
        listed = set(re.findall(r'^\| `([a-z-]+@\d+)` \|', text, re.M))
        sections = set(re.findall(r'^## N\d+\. .*\(`([a-z-]+@\d+)`\)$', text, re.M))
        self.assertTrue(listed)
        self.assertEqual(listed, sections)

    def test_relative_links_resolve(self):
        for doc in PRIVACY.rglob('*.md'):
            for target in re.findall(r'\]\((?!https?://|#)([^)#]+)', doc.read_text()):
                self.assertTrue((doc.parent / target).resolve().exists(), f'{doc.name}: {target}')


if __name__ == '__main__':
    unittest.main()
