# Kosonsoy Express — MVP

Mijoz mahsulot tanlashi, savatga qo‘shishi, manzil kiritishi va buyurtma yuborishi mumkin. Admin panel buyurtmalarni ko‘radi va holatini yangilaydi.

## Talablar
- Node.js 20 yoki undan yangi versiya
- npm

## Windows / VS Code — tez ishga tushirish
1. ZIP arxivni oching.
2. `kosonsoy-express` papkasini VS Code'da oching.
3. `start-dev.bat` faylini ikki marta bosing yoki terminalda `npm install` bajaring.
4. Terminal 1: `npm run dev:api`
5. Terminal 2: `npm run dev`
6. Brauzerda `http://localhost:5173` manzilini oching.

API tekshiruvi: `http://localhost:4000/api/health`.

## Admin panel
`http://localhost:5173/admin.html` (development) yoki `http://localhost:4000/admin.html` (production) manzilini oching. Admin kalitini so‘raganda server ishga tushirilgan terminaldagi `ADMIN_KEY` qiymatini kiriting.

Development uchun Windows PowerShell:
```powershell
$env:ADMIN_KEY="faqat-lokal-test-uchun-maxfiy-kalit"
npm run dev:api
```

Production uchun kamida 24 belgili kuchli maxfiy kalit belgilang:
```powershell
$env:NODE_ENV="production"
$env:ADMIN_KEY="bu-yerga-uzun-tasodifiy-maxfiy-kalit"
npm run build
npm start
```

## Buyurtma oqimi
- Mahsulotlar demo katalogdan olinadi.
- Savat brauzerning `localStorage` xotirasida saqlanadi.
- Buyurtma backendga yuboriladi va `server/data/orders.json` fayliga yoziladi.
- Narx serverdagi katalog bo‘yicha hisoblanadi; brauzerdan yuborilgan narxga ishonilmaydi.
- Admin kalitisiz buyurtmalar ro‘yxatini olish yoki holatini o‘zgartirish mumkin emas.
- Mijoz buyurtma holatini maxfiy public token orqali tekshiradi.
- To‘lov turi: kuryerga naqd pul. Uzcard/Humo onlayn to‘lovi ulanmagan.

## API
- `GET /api/health` — server holati
- `GET /api/categories` — kategoriyalar
- `POST /api/orders` — buyurtma yaratish
- `GET /api/orders` — admin kaliti bilan buyurtmalar ro‘yxati (`x-admin-key`)
- `GET /api/orders/:publicId` — public token orqali buyurtma holati
- `PATCH /api/admin/orders/:id` — admin kaliti bilan holatni yangilash

## MVP chegaralari — ommaviy ishga tushirishdan oldin
- Hozircha katalog, do‘konlar va mahsulotlar demo; haqiqiy hamkorlar va narxlar kiritilishi kerak.
- Buyurtmalar JSON faylda saqlanadi. Vercel/serverless yoki bir nechta server uchun PostgreSQL kabi doimiy ma’lumotlar bazasi kerak.
- SMS/OTP, mijoz akkaunti va profil, hamkor kabineti, kuryer kabineti, real GPS kuzatuvi yo‘q.
- Onlayn karta to‘lovi ulanmagan.
- Production uchun HTTPS, ma’lumotlar bazasi, backup, monitoring, rate limiting va qo‘shimcha xavfsizlik sinovlari kerak.
- Dorixona bo‘limidagi mahsulotlar demo katalogidir; real savdo uchun tegishli litsenziya va qonuniy talablar bajarilishi kerak.

## Build
```powershell
npm install
npm run build
```

Eslatma: ushbu tayyorlash sessiyasida npm registriga ulanish vaqt tugashi sababli frontend dependency o‘rnatilishi va `vite build` yakuniy tekshiruvi bajarilmadi. Backend API esa lokal sinovdan o‘tkazildi.
