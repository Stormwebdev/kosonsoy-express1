#!/usr/bin/env bash
# APK'ni emulyatorga o'rnatadi, ochadi va qulamaganini tekshiradi. Faqat o'qish so'rovlari ketadi (buyurtma berilmaydi).
set -uo pipefail
APP=$1; PKG="uz.kosonsoyexpress.$APP"; OUT=/tmp/shots; mkdir -p "$OUT"
adb install -r "/tmp/out/kosonsoy-$APP.apk" || { echo "::error title=smoke $APP::APK o'rnatilmadi"; exit 1; }
adb shell pm grant "$PKG" android.permission.POST_NOTIFICATIONS || true
curl -s -m 90 -o /dev/null https://kosonsoy-express-api.onrender.com/api/health || true # bepul server uyg'onsin
adb logcat -c
adb shell monkey -p "$PKG" -c android.intent.category.LAUNCHER 1 >/dev/null
sleep 45
adb exec-out screencap -p > "$OUT/android-$APP-1.png"
if [ "$APP" = customer ]; then # katalog bo'limi
  adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; adb shell cat /sdcard/ui.xml > /tmp/ui.xml || true
  B=$(tr '>' '>\n' < /tmp/ui.xml | grep -oE '(text|content-desc)="[^"]*Taomlar[^"]*"[^>]*bounds="[^"]*"' | head -1 | grep -oE '[0-9]+' | tail -4 | tr '\n' ' ')
  [ -n "$B" ] && set -- $B && adb shell input tap $((($1 + $3) / 2)) $((($2 + $4) / 2)) && sleep 8 && adb exec-out screencap -p > "$OUT/android-$APP-2.png"
  grep -q 'Kategoriyalar' /tmp/ui.xml && echo "::notice title=smoke $APP::bosh sahifa katalog bilan ochildi" || echo "::warning title=smoke $APP::bosh sahifa matni topilmadi"
fi
adb logcat -d > /tmp/logcat.txt
if grep -A12 -E "FATAL EXCEPTION|ReactNativeJS: .*(Error|Invariant)" /tmp/logcat.txt > /tmp/crash.txt; then head -6 /tmp/crash.txt | while read -r l; do echo "::error title=crash $APP::${l:0:300}"; done; fi
if [ -z "$(adb shell pidof "$PKG" | tr -d '\r')" ]; then echo "::error title=smoke $APP::ilova ishlamay qoldi"; exit 1; fi
grep -q "FATAL EXCEPTION" /tmp/crash.txt && exit 1
echo "::notice title=smoke $APP::Android'da ochildi va ishlayapti"
