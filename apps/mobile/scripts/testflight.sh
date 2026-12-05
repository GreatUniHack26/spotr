#!/bin/bash
set +x
set -euo pipefail
umask 077
export LANG=en_US.UTF-8

fail() { printf '%s\n' "$*" >&2; exit 1; }

mode="${1:-}"
case "$mode" in
  --dry-run|--upload|--validate-only|--list-providers) ;;
  *) fail "Usage: bash apps/mobile/scripts/testflight.sh --dry-run|--upload|--validate-only|--list-providers" ;;
esac
[[ $# == 1 ]] || fail "Specify exactly one mode."

apple_id_auth() {
  : "${APPLE_ID_EMAIL:?Set APPLE_ID_EMAIL to the Apple Account email}"
  : "${APPLE_APP_SPECIFIC_PASSWORD:?Set APPLE_APP_SPECIFIC_PASSWORD to the app-specific password}"
  upload_password="$APPLE_APP_SPECIFIC_PASSWORD"
  unset APPLE_APP_SPECIFIC_PASSWORD
  delivery_auth=(-u "$APPLE_ID_EMAIL" -p @env:APPLE_APP_SPECIFIC_PASSWORD)
}

if [[ "$mode" == --list-providers ]]; then
  apple_id_auth
  unset APPLE_DIST_P12_BASE64 APPLE_DIST_P12_PASSWORD APPLE_PROVISIONING_PROFILE_BASE64 APPLE_LIVE_ACTIVITY_PROFILE_BASE64
  APPLE_APP_SPECIFIC_PASSWORD="$upload_password" xcrun altool --list-providers "${delivery_auth[@]}"
  exit
fi

mobile_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$mobile_dir"

signing_style=automatic
if [[ "$mode" == --dry-run ]]; then
  BUNDLE_ID="${BUNDLE_ID:-$(node -p 'require("./app.json").expo.ios.bundleIdentifier')}"
  LAST_TESTFLIGHT_BUILD_NUMBER="${LAST_TESTFLIGHT_BUILD_NUMBER:-0}"
else
  : "${BUNDLE_ID:?Set BUNDLE_ID to the registered App Store Connect bundle ID}"
  : "${LAST_TESTFLIGHT_BUILD_NUMBER:?Set LAST_TESTFLIGHT_BUILD_NUMBER to the latest uploaded integer build number, or 0 for the first upload}"
fi

if [[ "$mode" != --dry-run && -n "${ASC_API_KEY_PATH:-}" ]]; then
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
  delivery_auth=(--p8-file-path "$ASC_API_KEY_PATH" --api-key "$ASC_KEY_ID" --api-issuer "$ASC_ISSUER_ID")
elif [[ "$mode" != --dry-run ]]; then
  signing_style=manual
  apple_id_auth
  : "${APPLE_DIST_P12_BASE64:?Set APPLE_DIST_P12_BASE64 to the encrypted Apple Distribution .p12}"
  : "${APPLE_DIST_P12_PASSWORD:?Set APPLE_DIST_P12_PASSWORD to the .p12 password}"
  : "${APPLE_PROVISIONING_PROFILE_BASE64:?Set APPLE_PROVISIONING_PROFILE_BASE64 to the App Store Connect distribution profile}"
  if [[ "${SPOTR_IOS_ENABLE_LIVE_ACTIVITY:-}" == 1 ]]; then
    : "${APPLE_LIVE_ACTIVITY_PROFILE_BASE64:?Set APPLE_LIVE_ACTIVITY_PROFILE_BASE64 to the Live Activity App Store distribution profile}"
  fi
fi
if [[ "$signing_style" != manual ]]; then
  unset APPLE_APP_SPECIFIC_PASSWORD APPLE_DIST_P12_BASE64 APPLE_DIST_P12_PASSWORD APPLE_PROVISIONING_PROFILE_BASE64 APPLE_LIVE_ACTIVITY_PROFILE_BASE64
fi

[[ "$BUNDLE_ID" =~ ^[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$ ]] || fail "Use a valid reverse-DNS BUNDLE_ID."
[[ "$LAST_TESTFLIGHT_BUILD_NUMBER" =~ ^[0-9]{1,9}$ ]] || fail "Use an integer LAST_TESTFLIGHT_BUILD_NUMBER."
export SPOTR_IOS_BUNDLE_ID="$BUNDLE_ID"
export SPOTR_IOS_BUILD_NUMBER="$((10#$LAST_TESTFLIGHT_BUILD_NUMBER + 1))"
unset SPOTR_IOS_PROFILE_UUID SPOTR_IOS_MANUAL_TEAM_ID SPOTR_IOS_LIVE_ACTIVITY_PROFILE_UUID
extension_bundle_id="$BUNDLE_ID.LiveActivity"

signing=(CODE_SIGNING_ALLOWED=NO)
if [[ "$signing_style" == manual ]]; then
  signing_dir="$(mktemp -d "${TMPDIR:-/tmp}/spotr-signing.XXXXXX")"
  keychain="$signing_dir/signing.keychain-db"
  installed_profiles=()
  changed_search_list=false
  cleanup() {
    if "$changed_search_list"; then
      security list-keychains -d user -s "${original_keychains[@]}" ||
        printf 'Warning: could not restore the user keychain search list.\n' >&2
    fi
    for installed_profile in ${installed_profiles[@]+"${installed_profiles[@]}"}; do
      rm -f "$installed_profile"
    done
    if [[ -f "$keychain" ]]; then security delete-keychain "$keychain" || true; fi
    rm -rf "$signing_dir"
  }
  trap cleanup EXIT
  trap 'exit 130' INT
  trap 'exit 143' TERM

  distribution_p12="$signing_dir/distribution.p12"
  profile="$signing_dir/distribution.mobileprovision"
  printf '%s' "$APPLE_DIST_P12_BASE64" | base64 -D > "$distribution_p12" ||
    fail "Could not decode APPLE_DIST_P12_BASE64."
  printf '%s' "$APPLE_PROVISIONING_PROFILE_BASE64" | base64 -D > "$profile" ||
    fail "Could not decode APPLE_PROVISIONING_PROFILE_BASE64."
  extension_profile="$signing_dir/live-activity.mobileprovision"
  if [[ "${SPOTR_IOS_ENABLE_LIVE_ACTIVITY:-}" == 1 ]]; then
    printf '%s' "$APPLE_LIVE_ACTIVITY_PROFILE_BASE64" | base64 -D > "$extension_profile" ||
      fail "Could not decode APPLE_LIVE_ACTIVITY_PROFILE_BASE64."
  fi
  unset APPLE_DIST_P12_BASE64 APPLE_PROVISIONING_PROFILE_BASE64 APPLE_LIVE_ACTIVITY_PROFILE_BASE64
  p12_password="$APPLE_DIST_P12_PASSWORD"
  unset APPLE_DIST_P12_PASSWORD

  search_list="$(security list-keychains -d user)"
  original_keychains=()
  while IFS= read -r entry; do
    if [[ "$entry" =~ ^[[:space:]]*\"(.*)\"$ ]]; then
      original_keychains+=("${BASH_REMATCH[1]}")
    fi
  done <<< "$search_list"
  keychain_password="$(openssl rand -hex 32)"
  security create-keychain -p "$keychain_password" "$keychain"
  changed_search_list=true
  security unlock-keychain -p "$keychain_password" "$keychain"
  security set-keychain-settings "$keychain"
  if [[ -n "${APPLE_WWDR_CERT_PATH:-}" ]]; then
    security import "$APPLE_WWDR_CERT_PATH" -k "$keychain" ||
      fail "Could not import the Apple WWDR intermediate certificate."
  fi
  APPLE_DIST_P12_PASSWORD="$p12_password" xcrun swift scripts/import-testflight-identity.swift "$distribution_p12" "$keychain"
  unset p12_password
  security set-key-partition-list -S apple-tool:,apple: -s -k "$keychain_password" "$keychain" >/dev/null
  unset keychain_password
  security list-keychains -d user -s "$keychain" "${original_keychains[@]}"

  security cms -D -i "$profile" -o "$signing_dir/profile.plist" ||
    fail "Could not decode the signed Apple provisioning profile."
  security find-identity -v -p codesigning "$keychain" > "$signing_dir/identities"
  profile_settings="$(python3 scripts/testflight-profile.py "$signing_dir/profile.plist" "$BUNDLE_ID" \
    "${APPLE_TEAM_ID:-DNP3J4YTXL}" "$signing_dir/identities")"
  read -r APPLE_TEAM_ID SPOTR_IOS_PROFILE_UUID <<< "$profile_settings"
  export SPOTR_IOS_PROFILE_UUID SPOTR_IOS_MANUAL_TEAM_ID="$APPLE_TEAM_ID"
  if [[ -f "$extension_profile" ]]; then
    security cms -D -i "$extension_profile" -o "$signing_dir/live-activity.plist" ||
      fail "Could not decode the signed Live Activity provisioning profile."
    extension_settings="$(python3 scripts/testflight-profile.py "$signing_dir/live-activity.plist" \
      "$extension_bundle_id" "$APPLE_TEAM_ID" "$signing_dir/identities")"
    read -r _ SPOTR_IOS_LIVE_ACTIVITY_PROFILE_UUID <<< "$extension_settings"
    export SPOTR_IOS_LIVE_ACTIVITY_PROFILE_UUID
  fi
  delivery_auth+=(--provider-public-id "${ASC_PROVIDER_PUBLIC_ID:-69a6de83-949f-47e3-e053-5b8c7c11a4d1}")

  profile_dir="$HOME/Library/Developer/Xcode/UserData/Provisioning Profiles"
  mkdir -p "$profile_dir"
  install_profile() {
    local source="$1" profile_path="$profile_dir/$2.mobileprovision"
    if [[ -e "$profile_path" ]]; then
      cmp -s "$source" "$profile_path" || fail "A different provisioning profile with this UUID is already installed."
    else
      installed_profiles+=("$profile_path")
      cp "$source" "$profile_path"
    fi
  }
  install_profile "$profile" "$SPOTR_IOS_PROFILE_UUID"
  if [[ -n "${SPOTR_IOS_LIVE_ACTIVITY_PROFILE_UUID:-}" ]]; then
    install_profile "$extension_profile" "$SPOTR_IOS_LIVE_ACTIVITY_PROFILE_UUID"
  fi
  signing=()
elif [[ "$mode" != --dry-run ]]; then
  auth=(-allowProvisioningUpdates -authenticationKeyPath "$ASC_API_KEY_PATH"
    -authenticationKeyID "$ASC_KEY_ID" -authenticationKeyIssuerID "$ASC_ISSUER_ID")
  signing=("${auth[@]}" "DEVELOPMENT_TEAM=$APPLE_TEAM_ID" CODE_SIGN_STYLE=Automatic)
fi

output_root="${TESTFLIGHT_OUTPUT_DIR:-$HOME/spotr-testflight}"
mkdir -p "$output_root"
output_dir="$(mktemp -d "$(cd "$output_root" && pwd)/build-$SPOTR_IOS_BUILD_NUMBER.XXXXXX")"
archive="$output_dir/Spotr.xcarchive"
printf 'Building %s (%s) in %s\n' "$BUNDLE_ID" "$SPOTR_IOS_BUILD_NUMBER" "$output_dir"

CI=1 pnpm exec expo prebuild --platform ios --clean --no-install
(cd ios && pod install)

xcodebuild archive -workspace ios/Spotr.xcworkspace -scheme Spotr -configuration Release \
  -destination 'generic/platform=iOS' -archivePath "$archive" -derivedDataPath "$output_dir/DerivedData" ${signing[@]+"${signing[@]}"}

info="$archive/Products/Applications/Spotr.app/Info.plist"
plist_value() { /usr/libexec/PlistBuddy -c "Print :$1" "$info"; }
[[ "$(plist_value CFBundleIdentifier)" == "$BUNDLE_ID" ]] || fail "The archive bundle ID does not match BUNDLE_ID."
[[ "$(plist_value CFBundleVersion)" == "$SPOTR_IOS_BUILD_NUMBER" ]] || fail "The archive has the wrong build number."
for key in NSMicrophoneUsageDescription NSSpeechRecognitionUsageDescription; do
  [[ -n "$(plist_value "$key")" ]] || fail "The archive is missing $key."
  printf '%s: %s\n' "$key" "$(plist_value "$key")"
done

if [[ "$mode" == --dry-run ]]; then
  printf 'Unsigned iOS archive: %s\n' "$archive"
  exit 0
fi

options="$output_dir/ExportOptions.plist"
/usr/libexec/PlistBuddy -c 'Add :method string app-store-connect' -c 'Add :destination string export' \
  -c "Add :signingStyle string $signing_style" -c "Add :teamID string $APPLE_TEAM_ID" \
  -c 'Add :manageAppVersionAndBuildNumber bool false' "$options"
if [[ "$signing_style" == manual ]]; then
  /usr/libexec/PlistBuddy -c 'Add :provisioningProfiles dict' \
    -c "Add :provisioningProfiles:$BUNDLE_ID string $SPOTR_IOS_PROFILE_UUID" \
    -c 'Add :signingCertificate string Apple Distribution' "$options"
  if [[ -n "${SPOTR_IOS_LIVE_ACTIVITY_PROFILE_UUID:-}" ]]; then
    /usr/libexec/PlistBuddy -c "Add :provisioningProfiles:$extension_bundle_id string $SPOTR_IOS_LIVE_ACTIVITY_PROFILE_UUID" "$options"
  fi
fi
xcodebuild -exportArchive -archivePath "$archive" -exportPath "$output_dir/export" \
  -exportOptionsPlist "$options" ${auth[@]+"${auth[@]}"}

ipas=("$output_dir/export/"*.ipa)
[[ ${#ipas[@]} == 1 && -f "${ipas[0]}" ]] || fail "Expected exactly one exported IPA."
if [[ "${SPOTR_IOS_ENABLE_LIVE_ACTIVITY:-}" == 1 ]]; then
  extension="Payload/Spotr.app/PlugIns/SpotrLiveActivity.appex"
  [[ "$(unzip -p "${ipas[0]}" Payload/Spotr.app/Info.plist | plutil -extract NSSupportsLiveActivities raw -o - -)" == true ]] ||
    fail "The exported IPA is missing NSSupportsLiveActivities."
  [[ "$(unzip -p "${ipas[0]}" "$extension/Info.plist" | plutil -extract CFBundleIdentifier raw -o - -)" == "$extension_bundle_id" ]] ||
    fail "The exported IPA is missing the expected Live Activity extension."
  if [[ "$signing_style" == manual ]]; then
    unzip -p "${ipas[0]}" "$extension/embedded.mobileprovision" | cmp -s "$extension_profile" - ||
      fail "The exported Live Activity does not embed the selected provisioning profile."
  fi
  printf 'Verified Live Activity extension: %s\n' "$extension_bundle_id"
fi
delivery_command=--upload-app
if [[ "$mode" == --validate-only ]]; then delivery_command=--validate-app; fi
APPLE_APP_SPECIFIC_PASSWORD="${upload_password:-}" xcrun altool "$delivery_command" -f "${ipas[0]}" -t ios "${delivery_auth[@]}"
