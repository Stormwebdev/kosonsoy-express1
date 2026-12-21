# Kosonsoy Express — mobil ilovalar

React Native + Expo (SDK 58) + TypeScript + Expo Router. Uchta alohida ilova, bitta umumiy paket. Backend va baza — mavjud
`kosonsoy-express/` (Express API + Supabase); bu yerda maxfiy kalit yo'q.

| Papka | Ilova | Android/iOS ID |
| --- | --- | --- |
| `apps/customer` | Kosonsoy Express (mijoz) | `uz.kosonsoyexpress.customer` |
| `apps/courier` | Kosonsoy Kuryer | `uz.kosonsoyexpress.courier` |
| `apps/admin` | Kosonsoy Admin | `uz.kosonsoyexpress.admin` |
| `packages/shared` | API, kirish, xarita, ovoz/push, dizayn komponentlari | — |

## Ishga tushirish
```sh
cd mobile && npm ci
npm run customer        # yoki courier / admin
npm run typecheck && npm test
```
API manzili standart holatda production. Boshqasi uchun: `EXPO_PUBLIC_API_URL=https://…`.

## Build
`master`ga `mobile/` o'zgarishi push qilinsa, GitHub Actions ("Mobil ilovalar") uchala APK'ni yig'adi, emulyator va iOS
simulyatorida ochib ko'radi hamda **Releases** bo'limiga prerelease qilib qo'yadi. Bu APK'lar sinov kaliti bilan imzolangan —
Play Market uchun emas.

## Do'konlar uchun (hisob egasi bajaradi)
1. **Expo hisobi** (bepul): `npx eas-cli login`, har ilovada `npx eas-cli init` → `app.json`ga `extra.eas.projectId` yoziladi.
2. **Push:** Firebase loyihasi → `google-services.json` (GitHub'ga yuklanmaydi) va FCM V1 kalitini `eas credentials`ga. iOS uchun Apple Developer.
   projectId bo'lmaguncha ilova push'ni "sozlanmagan" deb biladi; server tomoni tayyor.
3. **Google Play** (bir martalik $25) / **Apple Developer** (yiliga $99): `npx eas-cli build -p android|ios`, so'ng `eas submit`.

## Eslatmalar
- **Kuryer GPS'i:** faqat online yoki faol buyurtma paytida; Android'da doimiy yozuvli foreground service, iOS'da ko'k indikator. Ekran o'chsa ham ishlaydi.
- **Xarita:** Leaflet + OpenStreetMap (WebView). `packages/shared/src/map-html.ts` avtomatik yaratiladi: `node packages/shared/scripts/build-map-html.mjs`.
- **Google orqali kirish** ilovalarda yo'q (Supabase'da ilova havolalariga ruxsat kerak); email va parol ishlaydi.
