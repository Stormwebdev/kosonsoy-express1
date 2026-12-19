-- FAQAT STAGING uchun: production public.orders tuzilishining nusxasi (ma'lumotsiz).
-- Production'da HECH QACHON bajarilmaydi.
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
  currency       text not null default 'UZS'
);
alter table public.orders enable row level security;
revoke all on public.orders from anon, authenticated;
grant select, insert, update on public.orders to service_role;
