#!/bin/bash
set -euo pipefail
umask 077
export LANG=en_US.UTF-8

fail() { printf '%s\n' "$*" >&2; exit 1; }

case "${1:-}" in
  --dry-run) dry_run=true ;;
  --upload) dry_run=false ;;
  *) fail "Usage: bash apps/mobile/scripts/testflight.sh --dry-run|--upload" ;;
esac
[[ $# == 1 ]] || fail "Specify exactly one mode."

mobile_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$mobile_dir"

if "$dry_run"; then
  BUNDLE_ID="${BUNDLE_ID:-$(node -p 'require("./app.json").expo.ios.bundleIdentifier')}"
  LAST_TESTFLIGHT_BUILD_NUMBER="${LAST_TESTFLIGHT_BUILD_NUMBER:-0}"
else
  : "${BUNDLE_ID:?Set BUNDLE_ID to the registered App Store Connect bundle ID}"
  : "${LAST_TESTFLIGHT_BUILD_NUMBER:?Set LAST_TESTFLIGHT_BUILD_NUMBER to the latest uploaded integer build number, or 0 for the first upload}"
  : "${APPLE_TEAM_ID:?Set APPLE_TEAM_ID to the Apple Developer team ID}"
  : "${ASC_KEY_ID:?Set ASC_KEY_ID to the App Store Connect team API key ID}"
  : "${ASC_ISSUER_ID:?Set ASC_ISSUER_ID to the App Store Connect issuer ID}"
  : "${ASC_API_KEY_PATH:?Set ASC_API_KEY_PATH to the existing protected App Store Connect key file}"
  [[ "$APPLE_TEAM_ID" =~ ^[A-Z0-9]{10}$ ]] || fail "Use a 10-character Apple Developer team ID."
  [[ "$ASC_KEY_ID" =~ ^[A-Z0-9]{10}$ ]] || fail "Use a 10-character App Store Connect key ID."
  [[ "$ASC_ISSUER_ID" =~ ^[[:xdigit:]]{8}-[[:xdigit:]]{4}-[[:xdigit:]]{4}-[[:xdigit:]]{4}-[[:xdigit:]]{12}$ ]] ||
    fail "Use the App Store Connect team API issuer UUID."
  [[ "$ASC_API_KEY_PATH" == /* && -f "$ASC_API_KEY_PATH" && -r "$ASC_API_KEY_PATH" ]] ||
    fail "ASC_API_KEY_PATH must be an absolute path to an existing readable key."
  case "$(stat -f %Lp "$ASC_API_KEY_PATH")" in
    400|600) ;;
    *) fail "Restrict the App Store Connect key file to mode 400 or 600." ;;
  esac
fi

[[ "$BUNDLE_ID" =~ ^[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$ ]] || fail "Use a valid reverse-DNS BUNDLE_ID."
[[ "$LAST_TESTFLIGHT_BUILD_NUMBER" =~ ^[0-9]{1,9}$ ]] || fail "Use an integer LAST_TESTFLIGHT_BUILD_NUMBER."
export SPOTR_IOS_BUNDLE_ID="$BUNDLE_ID"
export SPOTR_IOS_BUILD_NUMBER="$((10#$LAST_TESTFLIGHT_BUILD_NUMBER + 1))"

output_root="${TESTFLIGHT_OUTPUT_DIR:-$HOME/spotr-testflight}"
mkdir -p "$output_root"
output_dir="$(mktemp -d "$(cd "$output_root" && pwd)/build-$SPOTR_IOS_BUILD_NUMBER.XXXXXX")"
archive="$output_dir/Spotr.xcarchive"
printf 'Building %s (%s) in %s\n' "$BUNDLE_ID" "$SPOTR_IOS_BUILD_NUMBER" "$output_dir"

CI=1 pnpm exec expo prebuild --platform ios --clean --no-install
(cd ios && pod install)

signing=(CODE_SIGNING_ALLOWED=NO)
if ! "$dry_run"; then
  auth=(-allowProvisioningUpdates -authenticationKeyPath "$ASC_API_KEY_PATH"
    -authenticationKeyID "$ASC_KEY_ID" -authenticationKeyIssuerID "$ASC_ISSUER_ID")
  signing=("${auth[@]}" "DEVELOPMENT_TEAM=$APPLE_TEAM_ID" CODE_SIGN_STYLE=Automatic)
fi

xcodebuild archive -workspace ios/Spotr.xcworkspace -scheme Spotr -configuration Release \
  -destination 'generic/platform=iOS' -archivePath "$archive" -derivedDataPath "$output_dir/DerivedData" "${signing[@]}"

info="$archive/Products/Applications/Spotr.app/Info.plist"
plist_value() { /usr/libexec/PlistBuddy -c "Print :$1" "$info"; }
[[ "$(plist_value CFBundleIdentifier)" == "$BUNDLE_ID" ]] || fail "The archive bundle ID does not match BUNDLE_ID."
[[ "$(plist_value CFBundleVersion)" == "$SPOTR_IOS_BUILD_NUMBER" ]] || fail "The archive has the wrong build number."
for key in NSMicrophoneUsageDescription NSSpeechRecognitionUsageDescription; do
  [[ -n "$(plist_value "$key")" ]] || fail "The archive is missing $key."
  printf '%s: %s\n' "$key" "$(plist_value "$key")"
done

if "$dry_run"; then
  printf 'Unsigned iOS archive: %s\n' "$archive"
  exit 0
fi

options="$output_dir/ExportOptions.plist"
/usr/libexec/PlistBuddy -c 'Add :method string app-store-connect' -c 'Add :destination string export' \
  -c 'Add :signingStyle string automatic' -c "Add :teamID string $APPLE_TEAM_ID" \
  -c 'Add :manageAppVersionAndBuildNumber bool false' "$options"
xcodebuild -exportArchive -archivePath "$archive" -exportPath "$output_dir/export" \
  -exportOptionsPlist "$options" "${auth[@]}"

ipas=("$output_dir/export/"*.ipa)
[[ ${#ipas[@]} == 1 && -f "${ipas[0]}" ]] || fail "Expected exactly one exported IPA."
xcrun altool --upload-app -f "${ipas[0]}" -t ios --p8-file-path "$ASC_API_KEY_PATH" \
  --api-key "$ASC_KEY_ID" --api-issuer "$ASC_ISSUER_ID"
