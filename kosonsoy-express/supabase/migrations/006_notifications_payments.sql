-- Kosonsoy Express — 006: bildirishnomalar jurnali, push obunalari, to'lovlar.
-- Faqat YANGI jadvallar. RLS yoqilgan, policy yo'q. Hech narsa o'chirilmaydi.

begin;

-- 1) Bildirishnomalar jurnali (in-app / push / sms). dedupe_key bir hodisa uchun takroriy yuborishni to'xtatadi.
create table public.notifications (
  id              bigint generated always as identity primary key,
  recipient_type  text not null check (recipient_type in ('customer', 'courier', 'admin')),
  user_id         uuid references auth.users (id) on delete cascade,
  order_id        text references public.orders (id) on delete cascade,
  channel         text not null check (channel in ('inapp', 'push', 'sms')),
  event           text not null check (char_length(event) <= 50),
  title           text not null check (char_length(title) <= 120),
  body            text not null check (char_length(body) <= 500),
  phone           text check (phone is null or phone ~ '^\+998[0-9]{9}$'),
  status          text not null default 'pending' check (status in ('pending', 'sent', 'failed', 'skipped')),
  attempts        smallint not null default 0 check (attempts >= 0),
  next_attempt_at timestamptz not null default now(),
  last_error      text check (last_error is null or char_length(last_error) <= 500),
  dedupe_key      text not null unique check (char_length(dedupe_key) <= 200),
  read_at         timestamptz,
  created_at      timestamptz not null default now(),
  sent_at         timestamptz
);
create index notifications_user_idx    on public.notifications (user_id, created_at desc) where channel = 'inapp';
create index notifications_pending_idx on public.notifications (next_attempt_at) where status = 'pending';
create index notifications_order_idx   on public.notifications (order_id, created_at desc);

-- 2) Web Push obunalari (brauzer endpoint'lari)
create table public.push_subscriptions (
  id           bigint generated always as identity primary key,
  user_id      uuid not null references auth.users (id) on delete cascade,
  endpoint     text not null unique check (char_length(endpoint) <= 1000),
  p256dh       text not null check (char_length(p256dh) <= 200),
  auth         text not null check (char_length(auth) <= 100),
  user_agent   text check (user_agent is null or char_length(user_agent) <= 300),
  created_at   timestamptz not null default now(),
  last_used_at timestamptz
);
create index push_subscriptions_user_idx on public.push_subscriptions (user_id);

-- 3) To'lovlar (karta raqami, CVV va boshqa karta ma'lumotlari SAQLANMAYDI — faqat provayder tranzaksiyasi)
create table public.payments (
  id                      bigint generated always as identity primary key,
  order_id                text not null references public.orders (id) on delete restrict,
  provider                text not null check (provider in ('payme', 'click')),
  amount_tiyin            bigint not null check (amount_tiyin > 0),
  state                   text not null default 'created'
                          check (state in ('created', 'pending', 'paid', 'cancelled', 'failed')),
  provider_transaction_id text check (provider_transaction_id is null or char_length(provider_transaction_id) <= 100),
  provider_create_time    bigint,
  perform_time            bigint,
  cancel_time             bigint,
  cancel_reason           integer,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  unique (provider, provider_transaction_id)
);
create index payments_order_idx on public.payments (order_id, created_at desc);

alter table public.notifications      enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.payments           enable row level security;
revoke all on public.notifications, public.push_subscriptions, public.payments from anon, authenticated;

commit;
