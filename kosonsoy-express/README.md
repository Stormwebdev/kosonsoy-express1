# Kosonsoy Express — MVP

Kosonsoy uchun yetkazib berish platformasi.

**Mijoz** saytga kiradi, mahsulotlarni ko'radi, savatga qo'shadi, ism, telefon va manzil kiritib buyurtma beradi, so'ng buyurtma holatini real vaqtda kuzatadi.

**Admin** `/admin.html` sahifasida **email va parol** bilan kiradi (Supabase Auth). Buyurtmalarni ko'radi, holat bo'yicha filtrlaydi, mijozga qo'ng'iroq qiladi va buyurtma holatini o'zgartiradi. Har bir holat o'zgarishi kim tomonidan qilingani bilan `order_events` audit jurnaliga yoziladi.

| Qism | Texnologiya | Hosting |
|---|---|---|
| Frontend | Vite 8 + React 19 (`index.html`, `admin.html`) | **Vercel** |
| Backend API | Node.js 22+ / Express 5 (`server/`) | **Render** |
| Ma'lumotlar bazasi | Supabase PostgreSQL (`orders` jadvali) | **Supabase** |

```
Brauzer ──► Vercel (frontend) ──fetch──► Render (Express API) ──service_role──► Supabase
```

Supabase kaliti **faqat Render serverida** turadi. Frontend bazaga to'g'ridan-to'g'ri ulanmaydi.

---

## Lokal ishga tushirish

Talab: Node.js 22.9 yoki undan yangi versiya.

```powershell
npm install
copy .env.example .env      # qiymatlarni to'ldiring (Supabase'siz ham ishlaydi — pastga qarang)
npm run dev:api             # 1-terminal: API → http://localhost:4000
npm run dev                 # 2-terminal: sayt → http://localhost:5173
```

Admin panel manzili: `http://localhost:5173/admin.html`.

- `.env` da Supabase belgilanmagan bo'lsa, server **xotira rejimida** ishlaydi: buyurtmalar server to'xtaganda yo'qoladi (faqat sinov uchun).
- `ADMIN_KEY` bo'sh bo'lsa, server vaqtinchalik kalit yaratib, uni terminalga chiqaradi.
- `start-dev.bat` ikkala terminalni bir yo'la ochadi.

### Testlar

```powershell
npm test                                   # API va xavfsizlik testlari (33 ta), bazasiz ishlaydi
npm run build                              # production build
npm run smoke -- http://localhost:4000     # buyurtma jarayonini boshidan oxirigacha tekshiradi
```

`npm run smoke` `.env` dagi `ADMIN_KEY` ni ishlatadi va admin qadamlarini ham tekshiradi. Test buyurtma oxirida "Bekor qilindi" holatiga o'tkaziladi.

---

## Deploy — qadamma-qadam

### 0. GitHub

Repozitoriy: `Stormwebdev/kosonsoy-express1`, branch `master`. Tuzilishi:

```
/                      ← repozitoriy ildizi
├── render.yaml        ← Render Blueprint (ildizda bo'lishi shart)
└── kosonsoy-express/  ← loyiha kodi (Render rootDir va Vercel Root Directory)
```

`.gitignore` `.env`, `node_modules`, `dist` va `server/data/` ni chiqarib tashlaydi. **`.env` hech qachon GitHub'ga yuklanmasin.**

### 1. Supabase

1. [supabase.com](https://supabase.com) → New project. Region sifatida Yevropaga eng yaqinini tanlang.
2. **SQL Editor** → [supabase/migrations/001_create_orders.sql](supabase/migrations/001_create_orders.sql) ichidagi SQL'ni joylab, **Run** ni bosing. Bu skript faqat yangi jadval yaratadi va RLS'ni yoqadi.
3. **Project Settings → API** sahifasidan ikki qiymatni oling:
   - `Project URL` → `SUPABASE_URL`;
   - `service_role` kaliti (yoki yangi **Secret key** `sb_secret_...`) → `SUPABASE_SERVICE_ROLE_KEY`.

   Bu kalit bazaga to'liq kirish huquqini beradi. Uni faqat Render paneliga va lokal `.env` ga yozing.

### 2. Render (backend)

1. [render.com](https://render.com) → **New → Blueprint** → repozitoriyni tanlang. Ildizdagi `render.yaml` avtomatik o'qiladi; u `rootDir: kosonsoy-express` orqali loyiha papkasini ko'rsatadi.
2. So'ralgan qiymatlarni kiriting:
   - `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` — 1-qadamdan;
   - `ALLOWED_ORIGINS` — Vercel domeni (3-qadamdan keyin aniq bo'ladi; vaqtincha `https://example.com` deb yozib, keyin almashtiring).
3. `ADMIN_KEY` ni Render o'zi yaratadi. Uni **Environment** bo'limida ko'rasiz: shu kalit bilan admin panelga kirasiz.
4. Deploy tugagach, `https://<servis-nomi>.onrender.com/api/health` manzili `{"ok":true,"database":"ok"}` qaytarishi kerak.

**Bepul tarif:** 15 daqiqa so'rov bo'lmasa, server uxlaydi va birinchi so'rov taxminan 30–60 soniya kutadi. Doimiy ishlashi uchun Starter tarifiga o'ting.

### 3. Vercel (frontend)

1. [vercel.com](https://vercel.com) → **Add New → Project** → repozitoriy. **Root Directory: `kosonsoy-express`** (majburiy). Framework: Vite ([vercel.json](vercel.json) tayyor).
2. **Environment Variables:** `VITE_API_URL` = `https://<servis-nomi>.onrender.com` (oxirida `/` bo'lmasin).
3. **Deploy** ni bosing. Hosil bo'lgan domenni (masalan `https://kosonsoy-express.vercel.app`) Render'dagi `ALLOWED_ORIGINS` ga yozing va Render servisini qayta ishga tushiring. Bir nechta domen bo'lsa, ularni vergul bilan ajrating.

### 4. Tekshirish

```powershell
$env:ADMIN_KEY="<Render'dagi ADMIN_KEY>"
$env:SMOKE_ORIGIN="https://kosonsoy-express.vercel.app"
npm run smoke -- https://<servis-nomi>.onrender.com
```

So'ng saytda bitta buyurtma bering va `https://<vercel-domen>/admin.html` da uning holatini o'zgartiring. Mijozning kuzatish sahifasi 15 soniya ichida yangilanadi.

---

## Admin kirishi (1-bosqich)

| Usul | Qachon | Qanday ishlaydi |
|---|---|---|
| **Email + parol** (asosiy) | Doim | Supabase Auth → `Authorization: Bearer <JWT>`. Backend tokenni `getClaims()` bilan tekshiradi (imzo + muddat), so'ng `public.staff` jadvalidan faol `admin` ekanini tasdiqlaydi (30 s kesh). Anonim va staff'da yo'q foydalanuvchilar → 403. |
| **ADMIN_KEY** (zaxira) | `ADMIN_KEY_FALLBACK=true` bo'lsa | Eski `x-admin-key` header. Audit jurnalida `admin_key` deb belgilanadi. Email kirish production'da tekshirilgach o'chiriladi. |

- Sessiya `sessionStorage` da saqlanadi (brauzer oynasi yopilganda o'chadi).
- Token, parol va kalitlar logga yozilmaydi.
- **Yangi admin qo'shish:** Supabase → Authentication → Users → *Add user*, so'ng [003 migratsiyasi](supabase/migrations/003_staff_and_order_events.sql) oxiridagi `insert into public.staff …` buyrug'i.
- **Adminni o'chirish:** `update public.staff set is_active = false …` (30 soniya ichida kuchga kiradi).
- **Supabase Auth sozlamalari:** Email provider yoqilgan; *Allow new users to sign up* va *Anonymous sign-ins* — o'chiq (keyingi bosqichlargacha).

### 1-bosqichni production'ga chiqarish tartibi
1. Supabase SQL Editor: `supabase/inspect_phase1.sql` (oldin) → `003_staff_and_order_events.sql` → `inspect_phase1.sql` (keyin).
2. Admin foydalanuvchini yaratish va `staff` ga qo'shish.
3. **Avval Render** (backend): `ADMIN_KEY_FALLBACK=true` qoladi — eski admin panel ishlashda davom etadi.
4. **Keyin Vercel** (frontend): `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` qo'shiladi.
5. Production'da email bilan kirish tekshiriladi; faqat shundan keyin `ADMIN_KEY_FALLBACK=false`.

## Muhit o'zgaruvchilari

| Nomi | Qayerda | Maxfiymi | Tavsif |
|---|---|---|---|
| `ADMIN_KEY` | Render | ✅ | Zaxira admin kaliti, kamida 24 belgi. `ADMIN_KEY_FALLBACK=true` bo'lsa majburiy. |
| `ADMIN_KEY_FALLBACK` | Render | — | `true` (standart) / `false` — kalit bilan kirishni o'chirish |
| `SUPABASE_URL` | Render | — | Supabase loyiha manzili |
| `SUPABASE_SERVICE_ROLE_KEY` | Render | ✅✅ | Faqat server. Frontendga yoki GitHub'ga **hech qachon** qo'yilmaydi. |
| `ALLOWED_ORIGINS` | Render | — | CORS ruxsat berilgan frontend domenlari, vergul bilan |
| `NODE_ENV` | Render | — | `production` |
| `VITE_API_URL` | Vercel | — (ochiq) | Backend manzili. Brauzerga chiqadi, shuning uchun bu yerga maxfiy narsa yozilmaydi. |
| `VITE_SUPABASE_URL` | Vercel | — (ochiq) | Admin email kirishi uchun |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Vercel | — (ochiq) | Faqat publishable kalit. Secret/service_role berilsa, `vite build` xato bilan to'xtaydi. |

## API

| Metod | Yo'l | Kirish | Tavsif |
|---|---|---|---|
| GET | `/api/health` | ochiq | Server va baza holati |
| GET | `/api/statuses` | ochiq | Buyurtma holatlari ro'yxati |
| POST | `/api/orders` | ochiq, 10/daq/IP | `{items:[{id,qty}], phone, address, customerName?, note?, paymentMethod:'cash'}`. Narx serverdagi katalogdan hisoblanadi. |
| GET | `/api/orders/:publicId` | ochiq (maxfiy UUID) | Mijoz o'z buyurtmasini kuzatadi |
| GET | `/api/admin/me` | admin | Joriy admin (`authType`, `email`, `role`) |
| GET | `/api/admin/orders?status=` | admin | Buyurtmalar ro'yxati (oxirgi 500 tasi) |
| PATCH | `/api/admin/orders/:id` | admin | `{status}`: holatni o'zgartirish + `order_events` audit yozuvi |

"admin" = `Authorization: Bearer <Supabase JWT>` (staff jadvalidagi faol admin) yoki zaxira `x-admin-key`.

Holatlar: `Qabul qilindi` → `Tayyorlanmoqda` → `Kuryerga topshirildi` → `Yetkazildi`, yoki `Bekor qilindi`.

## Tuzilma

```
src/main.jsx              mijoz ilovasi
src/admin.js, admin.html  admin panel
src/data/catalog.js       mahsulotlar katalogi (frontend + backend uchun umumiy)
server/index.js           ishga tushirish, env tekshiruvi
server/app.js             Express marshrutlari, CORS, rate limit, audit
server/auth.js            admin autentifikatsiyasi (Supabase JWT + staff, ADMIN_KEY zaxirasi)
server/orders.js          validatsiya va narx hisoblash
server/store/             supabase.js (production), memory.js (test/lokal)
server/test/              API testlari
supabase/migrations/      SQL
scripts/smoke.mjs         end-to-end tekshiruv
```

Mahsulot qo'shish yoki narxni o'zgartirish uchun [src/data/catalog.js](src/data/catalog.js) faylini tahrirlang. Keyin Vercel ham, Render ham qayta deploy qilinishi kerak, chunki ikkalasi bitta katalogni ishlatadi.

## Hali qilinmagan ishlar (MVP chegaralari)

- **Onlayn to'lov:** Uzcard/Humo ulanmagan; hozircha faqat kuryerga naqd to'lov.
- **Mijoz akkaunti:** SMS/OTP orqali kirish va buyurtmalar tarixi yo'q. Kuzatish faqat oxirgi buyurtma uchun, o'sha brauzerda ishlaydi.
- **Katalog boshqaruvi:** mahsulotlar kodda saqlanadi; admin orqali qo'shish/tahrirlash imkoni yo'q.
- **Bildirishnomalar:** yangi buyurtma kelganda adminga Telegram yoki SMS xabari yuborilmaydi; admin panel 30 soniyada o'zi yangilanadi.
- **Kuryer:** xarita, GPS va kuryer ilovasi yo'q (xarita bezak sifatida).
- **Dorixona:** real dori savdosi uchun litsenziya kerak. Mahsulot rasmlari Unsplash'dan olinadi.
- **Admin kirishi:** bitta umumiy kalit. Bir nechta xodim ishlasa, Supabase Auth asosidagi rollar kerak bo'ladi.
- **Rate limit:** server xotirasida saqlanadi (bitta instans uchun yetarli).
