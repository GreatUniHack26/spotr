import hashlib
import plistlib
import re
import sys
from datetime import datetime, timezone

from pathlib import Path


def fail(message):
    sys.exit(message)


def main():
    path, bundle_id, expected_team, identities_path = sys.argv[1:]
    try:
        profile = plistlib.loads(Path(path).read_bytes())
    except (OSError, ValueError, plistlib.InvalidFileException):
        fail("Could not read the decoded provisioning profile.")

    entitlements = profile.get("Entitlements", {})
    if ("ProvisionedDevices" in profile or profile.get("ProvisionsAllDevices")
            or entitlements.get("get-task-allow") is not False):
        fail("Use an App Store Connect distribution provisioning profile, not Development, Ad Hoc or Enterprise.")
    expires = profile.get("ExpirationDate")
    if not isinstance(expires, datetime) or expires.replace(tzinfo=timezone.utc) <= datetime.now(timezone.utc):
        fail("The provisioning profile is expired or is missing its expiry date.")
    teams = profile.get("TeamIdentifier", [])
    if len(teams) != 1 or not re.fullmatch(r"[A-Z0-9]{10}", teams[0]):
        fail("The provisioning profile does not identify one valid Apple Developer team.")
    team = teams[0]
    if expected_team and team != expected_team:
        fail("APPLE_TEAM_ID does not match the provisioning profile's team.")
    if entitlements.get("application-identifier") not in {
        f"{prefix}.{bundle_id}" for prefix in profile.get("ApplicationIdentifierPrefix", [])
    }:
        fail(f"The provisioning profile must explicitly match {bundle_id}.")
    uuid = profile.get("UUID", "")
    if not re.fullmatch(r"[A-Fa-f0-9]{8}(?:-[A-Fa-f0-9]{4}){3}-[A-Fa-f0-9]{12}", uuid):
        fail("The provisioning profile is missing a valid UUID.")
    identities = set(re.findall(
        r'(?m)^\s*\d+\) ([A-Fa-f0-9]{40}) "Apple Distribution: ',
        Path(identities_path).read_text(),
    ))
    allowed = {hashlib.sha1(cert).hexdigest().upper() for cert in profile.get("DeveloperCertificates", [])}
    if not identities:
        fail("The .p12 must contain a valid Apple Distribution certificate and its private key.")
    if not allowed.intersection(identity.upper() for identity in identities):
        fail("The provisioning profile does not include the Apple Distribution certificate in the .p12.")
    print(team, uuid)


if __name__ == "__main__":
    main()
