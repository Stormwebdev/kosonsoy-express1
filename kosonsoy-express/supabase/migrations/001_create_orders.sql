-- Kosonsoy Express: buyurtmalar jadvali — FAQAT BO'SH (yangi) LOYIHA UCHUN.
--
-- DIQQAT: public.orders jadvali allaqachon mavjud bo'lsa, bu faylni ISHGA TUSHIRMANG.
--   * "create table if not exists" mavjud jadvalni o'zgartirmaydi — ustunlar mos kelmasligi mumkin;
--   * indekslar mavjud bo'lmagan ustunlarda xato beradi;
--   * RLS / revoke mavjud anon-kalit orqali ishlaydigan ilovalarni to'xtatib qo'yadi.
-- Mavjud jadval uchun avval tekshiring: supabase/inspect_orders.sql (faqat o'qiydi)
-- yoki `npm run db:inspect`; keyin mos, alohida migratsiya yoziladi.

create table if not exists public.orders (
  id             text primary key check (id ~ '^KE-[A-Z0-9]{5,12}$'),
  public_id      uuid not null unique,
  status         text not null default 'Qabul qilindi'
                 check (status in ('Qabul qilindi', 'Tayyorlanmoqda', 'Kuryerga topshirildi', 'Yetkazildi', 'Bekor qilindi')),
  customer_name  text not null default 'Mehmon' check (char_length(customer_name) <= 100),
  phone          text not null check (phone ~ '^\+998[0-9]{9}$'),
  address        text not null check (char_length(address) between 6 and 500),
  note           text not null default '' check (char_length(note) <= 500),
  payment_method text not null default 'cash' check (payment_method in ('cash')),
  items          jsonb not null check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) between 1 and 30),
  total          integer not null check (total >= 0),
  currency       text not null default 'UZS',
  created_at     timestamptz not null default now(),
  updated_at     timestamptz
);

create index if not exists orders_created_at_idx on public.orders (created_at desc);
create index if not exists orders_status_created_at_idx on public.orders (status, created_at desc);

-- RLS yoqiladi va hech qanday siyosat qo'shilmaydi: anon / authenticated kalitlar
-- jadvalni o'qiy ham, yoza ham olmaydi. Faqat backend (service_role / secret kalit) ishlaydi.
alter table public.orders enable row level security;
revoke all on table public.orders from anon, authenticated;
