-- Kosonsoy Express — 007: backend uchun alohida cheklangan DB roli va rasm saqlash joylari.
--
-- kosonsoy_api: backend (Render) shu rol bilan Postgres'ga to'g'ridan-to'g'ri ulanadi.
--   * Faqat kerakli jadvallarga, faqat kerakli amallar (DELETE faqat manzil, push obuna va eski GPS uchun).
--   * Superuser emas; auth/storage sxemalariga kira olmaydi.
--   * PAROL BU FAYLDA YO'Q: alohida, faqat Render muhit o'zgaruvchisida saqlanadigan qiymat bilan o'rnatiladi.
-- Storage: avatars (profil rasmlari) va catalog (mahsulot rasmlari) — ommaviy o'qish, yozish faqat backend orqali.

begin;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'kosonsoy_api') then
    create role kosonsoy_api login bypassrls noinherit;
  end if;
end $$;
alter role kosonsoy_api set statement_timeout = '15s';
alter role kosonsoy_api set idle_in_transaction_session_timeout = '30s';

grant usage on schema public to kosonsoy_api;

grant select, insert, update         on public.orders               to kosonsoy_api;
grant select                         on public.staff                to kosonsoy_api;
grant select, insert                 on public.order_events         to kosonsoy_api;
grant select, insert, update         on public.profiles             to kosonsoy_api;
grant select, insert, update, delete on public.addresses            to kosonsoy_api;
grant select, insert, update         on public.couriers             to kosonsoy_api;
grant select, insert, update         on public.delivery_assignments to kosonsoy_api;
grant select, insert, delete         on public.courier_locations    to kosonsoy_api;
grant select, insert, update         on public.app_settings         to kosonsoy_api;
grant select, insert, update         on public.categories           to kosonsoy_api;
grant select, insert, update         on public.restaurants          to kosonsoy_api;
grant select, insert, update         on public.products             to kosonsoy_api;
grant select, insert, update         on public.notifications        to kosonsoy_api;
grant select, insert, update, delete on public.push_subscriptions   to kosonsoy_api;
grant select, insert, update         on public.payments             to kosonsoy_api;
grant usage, select on all sequences in schema public to kosonsoy_api;

-- Rasm saqlash joylari (fayl hajmi va turi Storage darajasida ham cheklanadi)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('avatars', 'avatars', true, 2097152, array['image/jpeg', 'image/png', 'image/webp']),
  ('catalog', 'catalog', true, 3145728, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

commit;
