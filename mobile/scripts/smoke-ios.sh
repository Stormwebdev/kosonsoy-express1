#!/usr/bin/env bash
# iOS simulyatorida ochib ko'radi va skrinshot oladi.
set -uo pipefail
APP=$1; PKG="uz.kosonsoyexpress.$APP"; OUT=/tmp/shots; mkdir -p "$OUT"
BUNDLE=$(ls -d /tmp/dd/Build/Products/Release-iphonesimulator/*.app | head -1)
(cd "$(dirname "$BUNDLE")" && ditto -c -k --keepParent "$(basename "$BUNDLE")" "$OUT/kosonsoy-$APP-ios-simulator.zip")
DEV=$(xcrun simctl list devices available | grep -E "iPhone" | head -1 | grep -oE '[0-9A-F-]{36}')
xcrun simctl boot "$DEV"; xcrun simctl bootstatus "$DEV" -b
curl -s -m 90 -o /dev/null https://kosonsoy-express-api.onrender.com/api/health || true
xcrun simctl install "$DEV" "$BUNDLE" || { echo "::error title=ios $APP::o'rnatilmadi"; exit 1; }
PID=$(xcrun simctl launch "$DEV" "$PKG" | awk '{print $2}'); sleep 40
xcrun simctl io "$DEV" screenshot "$OUT/ios-$APP-1.png"
if ps -p "$PID" >/dev/null; then echo "::notice title=ios $APP::simulyatorda ochildi va ishlayapti"; else echo "::error title=ios $APP::ilova yopilib qoldi"; exit 1; fi
