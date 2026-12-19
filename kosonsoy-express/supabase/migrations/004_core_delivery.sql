-- Kosonsoy Express — 004: buyurtma holatlari, mijoz profillari, manzillar, kuryerlar,
-- yetkazib berish biriktirishlari, GPS nuqtalari va sozlamalar.
--
-- XAVFSIZLIK / MA'LUMOTLAR:
--   * public.orders: faqat YANGI ustunlar (hammasi NULL yoki konstanta default) va status CHECK qo'shiladi.
--     Mavjud qatorlar, ustunlar va qiymatlar o'zgarmaydi. CHECK eski 'Kuryerga topshirildi' qiymatini
--     ham qabul qiladi (mavjud buyurtmalar uchun), yangi kod uni yozmaydi.
--   * Qolgan hamma narsa — yangi jadvallar. Hech narsa o'chirilmaydi.
--   * Barcha jadvallarda RLS yoqilgan, policy yo'q; anon/authenticated hech narsa ko'rmaydi.
--     Ma'lumotlarga faqat backend (007 dagi kosonsoy_api roli) kiradi.
--   * FAIL-FAST: jadval allaqachon mavjud bo'lsa, butun migratsiya bekor qilinadi.

begin;

-- 1) Buyurtma holatlari
alter table public.orders add constraint orders_status_check check (status in (
  'Qabul qilindi', 'Tayyorlanmoqda', 'Kuryerga biriktirildi', 'Kuryer qabul qildi',
  'Kuryer yo‘lga chiqdi', 'Yetkazilmoqda', 'Yetkazildi', 'Bekor qilindi',
  'Kuryerga topshirildi' -- eski qiymat: faqat migratsiyadan oldingi buyurtmalar uchun
)) not valid;
alter table public.orders validate constraint orders_status_check;

-- 2) Mijoz profillari (auth.users ga 1:1)
create table public.profiles (
  id                uuid primary key references auth.users (id) on delete cascade,
  email             text check (email is null or char_length(email) <= 254),
  first_name        text check (first_name is null or char_length(first_name) <= 60),
  last_name         text check (last_name is null or char_length(last_name) <= 60),
  phone             text check (phone is null or phone ~ '^\+998[0-9]{9}$'),
  phone_verified_at timestamptz,
  avatar_path       text check (avatar_path is null or char_length(avatar_path) <= 300),
  welcome_sent_at   timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

-- 3) Saqlangan manzillar
create table public.addresses (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references auth.users (id) on delete cascade,
  label      text not null check (label in ('home', 'work', 'other')),
  title      text check (title is null or char_length(title) <= 60),
  address    text not null check (char_length(address) between 6 and 500),
  note       text not null default '' check (char_length(note) <= 500),
  lat        double precision not null check (lat between -90 and 90),
  lng        double precision not null check (lng between -180 and 180),
  is_default boolean not null default false,
  created_at timestamptz not null default now()
);
create index addresses_user_idx on public.addresses (user_id, created_at desc);
create unique index addresses_one_default_idx on public.addresses (user_id) where is_default;

-- 4) Kuryerlar (auth.users ga 1:1)
create table public.couriers (
  id               uuid primary key references auth.users (id) on delete cascade,
  email            text check (email is null or char_length(email) <= 254),
  kind             text not null default 'external' check (kind in ('internal', 'external')),
  status           text not null default 'pending' check (status in ('pending', 'approved', 'blocked')),
  first_name       text not null check (char_length(first_name) between 1 and 60),
  last_name        text not null check (char_length(last_name) between 1 and 60),
  phone            text not null check (phone ~ '^\+998[0-9]{9}$'),
  vehicle_type     text not null check (vehicle_type in ('foot', 'bicycle', 'scooter', 'motorcycle', 'car')),
  avatar_path      text check (avatar_path is null or char_length(avatar_path) <= 300),
  is_online        boolean not null default false,
  last_lat         double precision check (last_lat between -90 and 90),
  last_lng         double precision check (last_lng between -180 and 180),
  last_location_at timestamptz,
  approved_at      timestamptz,
  approved_by      uuid references auth.users (id) on delete set null,
  blocked_reason   text check (blocked_reason is null or char_length(blocked_reason) <= 300),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index couriers_status_idx on public.couriers (status, created_at desc);

-- 5) orders: yangi ustunlar (barchasi ixtiyoriy yoki konstanta default — mavjud qatorlar o'zgarmaydi)
alter table public.orders
  add column customer_user_id uuid references auth.users (id) on delete set null,
  add column delivery_lat     double precision check (delivery_lat between -90 and 90),
  add column delivery_lng     double precision check (delivery_lng between -180 and 180),
  add column courier_id       uuid references public.couriers (id) on delete set null,
  add column delivery_pin     text check (delivery_pin ~ '^[0-9]{4}$'),
  add column pin_attempts     smallint not null default 0 check (pin_attempts >= 0),
  add column payment_status   text not null default 'not_required'
                              check (payment_status in ('not_required', 'pending', 'paid', 'failed', 'cancelled')),
  add column delivered_at     timestamptz,
  add column cancelled_at     timestamptz;
create index orders_created_idx        on public.orders (created_at desc);
create index orders_status_created_idx on public.orders (status, created_at desc);
create index orders_customer_idx       on public.orders (customer_user_id, created_at desc) where customer_user_id is not null;
create index orders_courier_idx        on public.orders (courier_id) where courier_id is not null;

-- 6) Kuryerga biriktirishlar. Biznes qoidalari DB darajasida:
--    bitta buyurtmada va bitta kuryerda bir vaqtda faqat BITTA faol (offered/accepted) biriktirish.
create table public.delivery_assignments (
  id                  bigint generated always as identity primary key,
  order_id            text not null references public.orders (id) on delete cascade,
  courier_id          uuid not null references public.couriers (id) on delete restrict,
  status              text not null default 'offered'
                      check (status in ('offered', 'accepted', 'rejected', 'cancelled', 'delivered')),
  order_status_before text not null,
  offered_by          uuid references auth.users (id) on delete set null,
  offered_at          timestamptz not null default now(),
  responded_at        timestamptz,
  departed_at         timestamptz,
  arriving_at         timestamptz,
  finished_at         timestamptz,
  reject_reason       text check (reject_reason is null or char_length(reject_reason) <= 300),
  earning             bigint not null default 0 check (earning >= 0)
);
create unique index delivery_assignments_active_order_idx   on public.delivery_assignments (order_id)   where status in ('offered', 'accepted');
create unique index delivery_assignments_active_courier_idx on public.delivery_assignments (courier_id) where status in ('offered', 'accepted');
create index delivery_assignments_courier_idx on public.delivery_assignments (courier_id, offered_at desc);
create index delivery_assignments_order_idx   on public.delivery_assignments (order_id, offered_at desc);

-- 7) GPS nuqtalari (faqat faol biriktirish davomida; 30 kundan keyin backend o'chiradi)
create table public.courier_locations (
  id            bigint generated always as identity primary key,
  courier_id    uuid not null references public.couriers (id) on delete cascade,
  assignment_id bigint not null references public.delivery_assignments (id) on delete cascade,
  lat           double precision not null check (lat between -90 and 90),
  lng           double precision not null check (lng between -180 and 180),
  accuracy_m    real check (accuracy_m is null or accuracy_m >= 0),
  heading       real,
  speed_mps     real,
  recorded_at   timestamptz not null,
  created_at    timestamptz not null default now()
);
create index courier_locations_assignment_idx on public.courier_locations (assignment_id, created_at desc);
create index courier_locations_created_idx    on public.courier_locations (created_at);

-- 8) Ilova sozlamalari (masalan, kuryerga har bir yetkazish uchun to'lanadigan summa)
create table public.app_settings (
  key        text primary key check (char_length(key) <= 60),
  value      jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);
insert into public.app_settings (key, value) values ('courier_fee', '0'::jsonb);

-- 9) RLS: hamma jadvalda yoqilgan, policy yo'q; anon/authenticated uchun huquq yo'q
alter table public.profiles             enable row level security;
alter table public.addresses            enable row level security;
alter table public.couriers             enable row level security;
alter table public.delivery_assignments enable row level security;
alter table public.courier_locations    enable row level security;
alter table public.app_settings         enable row level security;
revoke all on public.profiles, public.addresses, public.couriers, public.delivery_assignments,
              public.courier_locations, public.app_settings from anon, authenticated;

commit;
