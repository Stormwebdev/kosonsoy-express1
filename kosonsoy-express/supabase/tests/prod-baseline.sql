-- Production public.orders jadvalining 2026-12-19 holatidagi nusxasi (db:inspect natijasi asosida)
-- va 002 migratsiyasidan keyingi huquqlar. Faqat lokal testlar uchun.
-- CHECK cheklovi eng qattiq holat sifatida qabul qilingan (eski 5 ta holat) — 004 migratsiyasi
-- uni noma'lum nom bilan bo'lsa ham to'g'ri almashtira olishi tekshiriladi.

create table public.orders (
  id             text primary key,
  public_id      uuid not null unique,
  status         text not null default 'Qabul qilindi',
  created_at     timestamptz not null default now(),
  updated_at     timestamptz,
  address        text not null,
  note           text default '',
  customer_name  text default 'Mehmon',
  phone          text default '',
  payment_method text not null default 'cash',
  items          jsonb not null,
  total          bigint not null,
  currency       text not null default 'UZS',
  constraint orders_status_legacy_check
    check (status in ('Qabul qilindi', 'Tayyorlanmoqda', 'Kuryerga topshirildi', 'Yetkazildi', 'Bekor qilindi'))
);
alter table public.orders enable row level security;
revoke all on public.orders from anon, authenticated;
grant select, insert, update on public.orders to service_role;

-- Production'dagi 10 ta buyurtmaning holat taqsimoti (ma'lumotlar soxta, faqat holatlar mos).
insert into public.orders (id, public_id, status, address, phone, items, total) values
 ('KE-AAAAAA1', gen_random_uuid(), 'Qabul qilindi',        'Kosonsoy, test 1', '+998900000001', '[{"id":101,"name":"Pepperoni pizza","price":59500,"qty":1}]', 59500),
 ('KE-AAAAAA2', gen_random_uuid(), 'Qabul qilindi',        'Kosonsoy, test 2', '+998900000002', '[{"id":103,"name":"Coca-Cola (0,5 l)","price":9000,"qty":2}]', 18000),
 ('KE-AAAAAA3', gen_random_uuid(), 'Qabul qilindi',        'Kosonsoy, test 3', '',               '[{"id":102,"name":"Cheeseburger","price":32000,"qty":1}]', 32000),
 ('KE-AAAAAA4', gen_random_uuid(), 'Qabul qilindi',        'Kosonsoy, test 4', '+998900000004', '[{"id":105,"name":"Osh (1 porsiya)","price":35000,"qty":1}]', 35000),
 ('KE-AAAAAA5', gen_random_uuid(), 'Yetkazildi',           'Kosonsoy, test 5', '+998900000005', '[{"id":101,"name":"Pepperoni pizza","price":59500,"qty":1}]', 59500),
 ('KE-AAAAAA6', gen_random_uuid(), 'Yetkazildi',           'Kosonsoy, test 6', '+998900000006', '[{"id":201,"name":"Paratsetamol 500 mg","price":6000,"qty":1}]', 6000),
 ('KE-AAAAAA7', gen_random_uuid(), 'Yetkazildi',           'Kosonsoy, test 7', '+998900000007', '[{"id":301,"name":"Sut 1 litr","price":14000,"qty":1}]', 14000),
 ('KE-AAAAAA8', gen_random_uuid(), 'Bekor qilindi',        'Kosonsoy, test 8', '+998900000008', '[{"id":101,"name":"Pepperoni pizza","price":59500,"qty":1}]', 59500),
 ('KE-AAAAAA9', gen_random_uuid(), 'Bekor qilindi',        'Kosonsoy, test 9', '+998900000009', '[{"id":103,"name":"Coca-Cola (0,5 l)","price":9000,"qty":1}]', 9000),
 ('KE-AAAAAB1', gen_random_uuid(), 'Kuryerga topshirildi', 'Kosonsoy, test 10', '+998900000010', '[{"id":104,"name":"Lavash mol go‘shtli","price":28000,"qty":1}]', 28000);
