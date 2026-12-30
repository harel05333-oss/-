#!/usr/bin/env bash
# בונה את אפליקציית האייפון ומעלה ל-TestFlight. בלי ארבעת המשתנים של Apple רק בודק שהבנייה עוברת
set -euo pipefail
cd "$(dirname "$0")"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
npm ci
npm run sync
BUILD=$(( $(date +%s) / 60 )) # מספר בנייה שתמיד עולה
xcodebuild -version
xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Release -destination 'generic/platform=iOS' \
  -archivePath "$TMP/barorun.xcarchive" CURRENT_PROJECT_VERSION="$BUILD" CODE_SIGNING_ALLOWED=NO archive
echo "Build $BUILD compiled"
for v in ASC_KEY_ID ASC_ISSUER_ID ASC_KEY_P8 APPLE_TEAM_ID; do
  [ -n "${!v:-}" ] || { echo "Missing $v: the app compiled, but it was not uploaded to TestFlight."; exit 1; }
done
(umask 077; printf '%s\n' "$ASC_KEY_P8" > "$TMP/AuthKey.p8")
cat > "$TMP/export.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>method</key><string>app-store-connect</string>
  <key>destination</key><string>upload</string>
  <key>signingStyle</key><string>automatic</string>
  <key>teamID</key><string>${APPLE_TEAM_ID}</string>
  <key>manageAppVersionAndBuildNumber</key><false/>
</dict></plist>
PLIST
xcodebuild -exportArchive -archivePath "$TMP/barorun.xcarchive" -exportPath "$TMP/out" -exportOptionsPlist "$TMP/export.plist" \
  -allowProvisioningUpdates -authenticationKeyPath "$TMP/AuthKey.p8" -authenticationKeyID "$ASC_KEY_ID" -authenticationKeyIssuerID "$ASC_ISSUER_ID"
echo "Build $BUILD uploaded to App Store Connect"
