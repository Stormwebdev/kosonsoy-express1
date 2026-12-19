# Kosonsoy Express

Kosonsoy tumani uchun yetkazib berish platformasi: **mijoz sayti**, **administrator paneli** va **kuryer PWA** — bitta backend va bitta Supabase bazasi.

| Interfeys | Manzil | Kim uchun |
|---|---|---|
| Mijoz sayti | `/` | Katalog, savat, xaritadan manzil, buyurtma, jonli kuzatuv, profil |
| Admin panel | `/admin.html` | Buyurtmalar, kuryerlar, jonli xarita, katalog va narxlar, statistika |
| Kuryer PWA | `/courier/` | Kirish/ro‘yxatdan o‘tish, buyurtma qabul/rad, GPS, PIN, daromad |
| API | `https://kosonsoy-express-api.onrender.com` | Express 5, Node 22 |

```
Brauzer ── Vercel (3 ta sahifa) ──HTTPS + JWT──► Render (Express API) ──TLS, kosonsoy_api roli──► Supabase Postgres
                    └── Supabase Auth (faqat kirish, publishable kalit)          └── Supabase Auth Admin / Storage (secret kalit)
```

- Frontend bazaga **to‘g‘ridan-to‘g‘ri ulanmaydi**: barcha jadvallarda RLS yoqilgan, `anon`/`authenticated` uchun huquq yo‘q.
- Backend Postgres'ga alohida cheklangan **`kosonsoy_api`** roli bilan ulanadi (buyurtmalarni o‘chira olmaydi, `auth`/`storage` sxemalariga kira olmaydi).
- Rollar faqat serverda aniqlanadi: `staff` (admin), `couriers` (kuryer va holati), qolganlar — mijoz.

## Buyurtma holatlari

```
Qabul qilindi → Tayyorlanmoqda → Kuryerga biriktirildi → Kuryer qabul qildi → Kuryer yo‘lga chiqdi
→ Yetkazilmoqda (kuryer 300 m ichiga kirganda avtomatik) → Yetkazildi (faqat to‘g‘ri PIN bilan)
Istalgan bosqichda: Bekor qilindi        (eski buyurtmalardagi "Kuryerga topshirildi" saqlanadi)
```

| Kim | Nima qila oladi |
|---|---|
| Admin | Qabul qilindi ↔ Tayyorlanmoqda, kuryerga biriktirish/olib qo‘yish, bekor qilish, kuryersiz “qo‘lda yetkazildi”, PIN urinishlarini tiklash |
| Kuryer | Faqat o‘ziga biriktirilgan buyurtma: qabul / rad, yo‘lga chiqdim, yetib keldim, PIN bilan yetkazdim |
| Tizim | Kuryer 300 m ichida → “Yetkazilmoqda”; Payme to‘lovi tasdiqlansa → `paid` |

Qoidalar bazada ham himoyalangan: bitta kuryerda va bitta buyurtmada bir vaqtda faqat **bitta faol** biriktirish (partial unique index). PIN 5 marta xato kiritilsa bloklanadi. Kuryerga har bir yetkazilgan buyurtma uchun admin belgilagan qat’iy summa yoziladi; bekor qilinganlarga daromad yo‘q.

## GPS va maxfiylik
- Kuryer GPS’i **faqat qabul qilingan faol buyurtma** paytida yuboriladi; buyurtma tugashi yoki bekor bo‘lishi bilan to‘xtaydi (server ham qabul qilmaydi).
- Mijoz kuryerni faqat “Kuryer yo‘lga chiqdi / Yetkazilmoqda” holatlarida ko‘radi; kuryer telefoni mijozga ko‘rsatilmaydi.
- Kuryer mijoz ism/telefonini faqat buyurtmani qabul qilgandan keyin ko‘radi.
- GPS tarixi **30 kun** saqlanadi, so‘ng backend avtomatik o‘chiradi.
- **PWA cheklovi:** brauzer fon rejimida GPS ni to‘xtatadi. Kuryer ilovani ochiq qoldirishi kerak (ilova ekranni Wake Lock bilan yoniq ushlaydi, internet uzilsa nuqtalar navbatda saqlanadi).

## Lokal ishlab chiqish

```powershell
npm install
copy .env.example .env        # DATABASE_URL, SUPABASE_* to'ldiring (staging tavsiya etiladi)
npm run dev:api               # API → http://localhost:4000
npm run dev                   # Sayt → http://localhost:5173 (/admin.html, /courier/)
```

### Testlar
```powershell
npm test          # 72 ta backend testi (lokal PostgreSQL ichida, production huquqlari bilan)
npm run test:db   # migratsiya testlari (production nusxasida, 10 ta buyurtma saqlanishi tekshiriladi)
npm run build
```
Testlar `supabase/tests/` dagi lokal PostgreSQL’dan foydalanadi — tarmoqqa va Supabase’ga ulanmaydi.

## Ma’lumotlar bazasi (Supabase)

| Migratsiya | Nima qiladi |
|---|---|
| 001–002 | Dastlabki `orders` va service_role huquqlari (bajarilgan) |
| 003 | `staff` (adminlar), `order_events` (audit) |
| 004 | Holat CHECK (eski qiymatlar saqlanadi), `profiles`, `addresses`, `couriers`, `delivery_assignments`, `courier_locations`, `app_settings`; `orders` ga yangi ixtiyoriy ustunlar |
| 005 | `categories`, `restaurants`, `products` + mavjud katalog (ID va narxlar o‘zgarmagan) |
| 006 | `notifications` (jurnal, dedupe, retry), `push_subscriptions`, `payments` |
| 007 | `kosonsoy_api` roli va minimal huquqlar; `avatars`, `catalog` Storage bucketlari |

Barcha migratsiyalar faqat **qo‘shadi** (mavjud qatorlar o‘zgarmaydi), “fail-fast” (jadval allaqachon bo‘lsa — hech narsa qilinmaydi). Ular `scripts/db.mjs` orqali bajariladi; production’ga yozish faqat `--approved-by-owner` bayrog‘i bilan.

`kosonsoy_api` paroli migratsiyada **yo‘q** — alohida o‘rnatiladi va faqat Render’dagi `DATABASE_URL` da saqlanadi.

## Admin va kuryer yaratish

**Birinchi admin:** Supabase → Authentication → Users → *Add user* (yoki `POST /api/auth/register`), so‘ng:
```sql
insert into public.staff (user_id, role, full_name)
select id, 'admin', 'Ism Familiya' from auth.users where email = '<email>';
```
Admin `/admin.html` da email va parol bilan kiradi. `ADMIN_KEY` — vaqtinchalik zaxira (`ADMIN_KEY_FALLBACK=false` bilan o‘chiriladi).

**Kuryerlar:**
- *Tashqi kuryer:* `/courier/` → “Kuryer bo‘lish” → admin panel → Kuryerlar → **Tasdiqlash**. Tasdiqlanmaguncha buyurtma ololmaydi.
- *O‘zimizning kuryer:* admin panel → Kuryerlar → **+ O‘zimizning kuryer** (darhol tasdiqlangan, vaqtinchalik parol bilan).
- Admin kuryerni istalgan vaqt bloklashi mumkin (faol buyurtmasi bo‘lmasa).

## Muhit o‘zgaruvchilari
To‘liq ro‘yxat va izohlar: [.env.example](.env.example). Render’da (backend): `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_PUBLISHABLE_KEY`, `ALLOWED_ORIGINS`, `PUBLIC_SITE_URL`, `ADMIN_KEY`, `ADMIN_KEY_FALLBACK`, `VAPID_*`, ixtiyoriy `ESKIZ_*`, `PAYME_*`, `GOOGLE_AUTH_ENABLED`. Vercel’da (frontend): faqat `VITE_API_URL`.

## API (qisqacha)
- **Ommaviy:** `GET /api/health`, `/api/config`, `/api/catalog`, `POST /api/orders`, `GET /api/orders/:publicId`, `POST /api/auth/register`, `/api/auth/register-courier`, `GET /api/geo/reverse`
- **Mijoz (JWT):** `/api/me` (profil, `PUT /api/me/avatar`), `/api/me/addresses`, `/api/me/orders`, `/api/me/orders/claim`, `/api/me/notifications`, `/api/me/push-subscriptions`
- **Kuryer (JWT + tasdiqlangan):** `/api/courier/me`, `/me/online`, `/current`, `/assignments/:id/{accept,reject,depart,arriving,deliver}`, `/location`, `/history`, `/stats`, `/notifications`
- **Admin (JWT + staff yoki zaxira kalit):** `/api/admin/orders[/:id]`, `/orders/:id/{assign,unassign,reset-pin}`, `/live`, `/couriers`, `/catalog`, `/products`, `/restaurants`, `/categories`, `/uploads`, `/settings`, `/stats`, `/notifications`
- **Payme:** `POST /api/payments/payme` (Merchant API, Basic auth)

## Tashqi xizmatlar (hisob kerak)
| Funksiya | Holat | Nima kerak |
|---|---|---|
| Google orqali kirish | Kod tayyor, o‘chiq | Google Cloud OAuth client → Supabase Google provider → `GOOGLE_AUTH_ENABLED=true` |
| SMS (Eskiz.uz) va telefonni tasdiqlash | Kod tayyor, o‘chiq | Eskiz hisobi va tasdiqlangan shablonlar → `ESKIZ_*` |
| Karta to‘lovi (Payme) | Kod tayyor, sandbox testlari o‘tgan, o‘chiq | Payme merchant shartnomasi → `PAYME_*` |
| Parolni tiklash xati | Ishlamaydi | Custom SMTP (masalan, Resend) — Supabase standart pochtasi mijozlarga xat yubormaydi |
| Xarita | OpenStreetMap | Og‘ir tijoriy yuklamada o‘z plitka provayderiga o‘tish (OSM qoidasi) |
