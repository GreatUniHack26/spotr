import hashlib
import plistlib
import subprocess
import sys
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path


VALIDATOR = Path(__file__).resolve().parents[1] / "apps/mobile/scripts/testflight-profile.py"
TEAM = "ABCDE12345"
UUID = "00000000-0000-0000-0000-000000000001"
CERT = b"fixture certificate"
BUNDLE = "com.sportter.com"


class TestTestFlightProfile(unittest.TestCase):
    def setUp(self):
        self.profile = {
            "TeamIdentifier": [TEAM],
            "ApplicationIdentifierPrefix": [TEAM],
            "UUID": UUID,
            "ExpirationDate": datetime.now(timezone.utc).replace(tzinfo=None) + timedelta(days=1),
            "DeveloperCertificates": [CERT],
            "Entitlements": {"get-task-allow": False, "application-identifier": f"{TEAM}.{BUNDLE}"},
        }

    def validate(self, expected_team="", bundle_id=BUNDLE):
        with tempfile.TemporaryDirectory() as directory:
            profile = Path(directory, "profile.plist")
            profile.write_bytes(plistlib.dumps(self.profile))
            identities = Path(directory, "identities")
            fingerprint = hashlib.sha1(CERT).hexdigest().upper()
            identities.write_text(f'  1) {fingerprint} "Apple Distribution: Fixture"\n     1 valid identities found\n')
            return subprocess.run(
                [sys.executable, VALIDATOR, profile, bundle_id, expected_team, identities],
                capture_output=True, text=True,
            )

    def test_derives_team_and_profile_uuid(self):
        result = self.validate()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(result.stdout.strip(), f"{TEAM} {UUID}")

    def test_rejects_wrong_team(self):
        result = self.validate("FGHIJ67890")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("does not match", result.stderr)

    def test_rejects_wildcard_bundle(self):
        self.profile["Entitlements"]["application-identifier"] = f"{TEAM}.*"
        result = self.validate()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn(f"explicitly match {BUNDLE}", result.stderr)

    def test_live_activity_requires_its_own_explicit_bundle_profile(self):
        extension = f"{BUNDLE}.LiveActivity"
        self.assertNotEqual(self.validate(TEAM, extension).returncode, 0)
        self.profile["Entitlements"]["application-identifier"] = f"{TEAM}.{extension}"
        self.profile["Entitlements"]["com.apple.security.application-groups"] = ["group.spotter.com"]
        result = self.validate(TEAM, extension)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(result.stdout.strip(), f"{TEAM} {UUID}")

    def test_rejects_ad_hoc_or_enterprise_profiles(self):
        for key, value in [("ProvisionedDevices", ["device"]), ("ProvisionsAllDevices", True)]:
            with self.subTest(key=key):
                self.profile[key] = value
                result = self.validate()
                del self.profile[key]
                self.assertNotEqual(result.returncode, 0)
                self.assertIn("App Store Connect distribution", result.stderr)

    def test_rejects_distribution_certificate_mismatch(self):
        self.profile["DeveloperCertificates"] = [b"different fixture certificate"]
        result = self.validate()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("does not include the Apple Distribution certificate", result.stderr)
