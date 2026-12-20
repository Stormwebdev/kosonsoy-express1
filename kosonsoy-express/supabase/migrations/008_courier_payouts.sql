-- Kosonsoy Express — 008: kuryerlarga to'lovlar (hisob-kitob) va daromadni bir martalik qilish.
--
-- XAVFSIZ / QO'SHIMCHA:
--   * bitta YANGI jadval (courier_payouts) va bitta YANGI indeks;
--   * mavjud jadvallar, qatorlar va qiymatlar o'zgarmaydi, hech narsa o'chirilmaydi;
--   * to'lovlar jurnali o'zgarmas: backend faqat SELECT/INSERT qila oladi (UPDATE/DELETE yo'q);
--   * FAIL-FAST: jadval allaqachon mavjud bo'lsa, butun migratsiya bekor qilinadi.
-- Daromad qoidasi: kuryer daromadi = 'delivered' holatidagi biriktirishlar summasi (PIN tasdiqlangan);
--   bitta buyurtma uchun faqat BITTA 'delivered' biriktirish bo'lishi mumkin (quyidagi unique indeks).

begin;

create table public.courier_payouts (
  id         bigint generated always as identity primary key,
  courier_id uuid not null references public.couriers (id) on delete restrict,
  amount     bigint not null check (amount > 0 and amount <= 100000000),
  note       text check (note is null or char_length(note) <= 300),
  paid_at    timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index courier_payouts_courier_idx on public.courier_payouts (courier_id, paid_at desc);

create unique index delivery_assignments_one_delivered_per_order_idx
  on public.delivery_assignments (order_id) where status = 'delivered';

alter table public.courier_payouts enable row level security;
revoke all on public.courier_payouts from anon, authenticated;
grant select, insert on public.courier_payouts to kosonsoy_api;
grant usage, select on all sequences in schema public to kosonsoy_api;

commit;
