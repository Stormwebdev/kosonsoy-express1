-- Kosonsoy Express — 1-bosqich: admin rollari (staff) va buyurtmalar audit jurnali (order_events).
--
-- XAVFSIZ / QO'SHIMCHA migratsiya:
--   * faqat ikkita YANGI jadval yaratadi;
--   * public.orders jadvaliga, uning ustunlari, cheklovlari va qatorlariga TEGMAYDI;
--   * hech qanday qatorni o'chirmaydi, mavjud jadvalni qayta yaratmaydi;
--   * anon / authenticated rollariga hech qanday huquq BERMAYDI (aksincha, revoke qilinadi);
--   * service_role'ga faqat kerakli minimal huquqlar beriladi (DELETE yo'q).
-- FAIL-FAST: staff yoki order_events allaqachon mavjud bo'lsa (API'da ko'rinmasa ham), migratsiya
-- xato bilan TO'XTAYDI va tranzaksiya to'liq bekor qilinadi — noma'lum jadvalga huquq berilmaydi.
-- Oldindan tekshirilgan (2026-12-19, faqat o'qish): orders.id = text PRIMARY KEY → FK mos.
-- Bajarishdan oldin va keyin: supabase/inspect_phase1.sql (faqat o'qiydi).

begin;

-- 1) Xodimlar (admin) — Supabase Auth foydalanuvchisiga bog'langan.
create table public.staff (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  role       text not null check (role in ('admin')),
  full_name  text check (full_name is null or char_length(full_name) <= 100),
  is_active  boolean not null default true,
  created_at timestamptz not null default now()
);

-- 2) Buyurtmalar audit jurnali — kim, qachon, qaysi holatdan qaysi holatga o'zgartirdi.
create table public.order_events (
  id          bigint generated always as identity primary key,
  order_id    text not null references public.orders (id) on delete cascade,
  actor_type  text not null check (actor_type in ('admin', 'admin_key', 'courier', 'customer', 'system')),
  actor_id    uuid,
  event       text not null check (char_length(event) <= 50),
  from_status text,
  to_status   text,
  meta        jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);
create index order_events_order_idx on public.order_events (order_id, created_at desc);

-- 3) RLS: yoqilgan, policy yo'q → Data API orqali anon/authenticated hech narsa ko'rmaydi.
alter table public.staff        enable row level security;
alter table public.order_events enable row level security;
revoke all on table public.staff        from anon, authenticated;
revoke all on table public.order_events from anon, authenticated;

-- 4) Backend (service_role) uchun minimal huquqlar.
grant select         on table public.staff        to service_role;  -- backend faqat o'qiydi
grant select, insert on table public.order_events to service_role;  -- jurnal o'zgarmas: UPDATE/DELETE yo'q

commit;

-- ─────────────────────────────────────────────────────────────────────────────
-- Birinchi adminni qo'shish (ALOHIDA, migratsiyadan keyin, o'zingiz bajarasiz):
--   1) Dashboard → Authentication → Users → "Add user" (email + kuchli parol; parolni hech kimga yubormang).
--   2) SQL Editor:
--        insert into public.staff (user_id, role, full_name)
--        select id, 'admin', 'Ism Familiya' from auth.users where email = '<admin email>'
--        on conflict (user_id) do nothing;
-- Adminni vaqtincha o'chirish:  update public.staff set is_active = false where user_id = '<uuid>';
-- ─────────────────────────────────────────────────────────────────────────────
