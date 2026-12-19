-- Kosonsoy Express: mavjud public.orders jadvaliga backend (service_role) uchun ruxsatlar.
--
-- Nima qiladi:  service_role'ga faqat SELECT, INSERT, UPDATE beradi.
-- Nima QILMAYDI:
--   * jadvalni o'chirmaydi / qayta yaratmaydi / ustunlarni o'zgartirmaydi;
--   * hech qanday qatorni o'chirmaydi yoki o'zgartirmaydi;
--   * DELETE bermaydi (backend buyurtmalarni o'chirmaydi);
--   * anon / authenticated rollariga hech qanday huquq bermaydi;
--   * RLS'ni o'chirmaydi va policy qo'shmaydi.
-- GRANT idempotent: qayta ishga tushirilsa ham zarar yo'q.
--
-- Bajarish tartibi: 1-QADAM (tekshiruv) → 2-QADAM (grant) → 3-QADAM (tekshiruv).
-- Har bir qadamni SQL Editor'da alohida belgilab (select qilib) ishga tushiring.


-- ============ 1-QADAM: oldindan tekshiruv (faqat o'qiydi) ============
-- Kutilgan natija: rolbypassrls = true. Agar false bo'lsa — TO'XTANG va menga xabar bering
-- (RLS + policy yo'qligi sababli service_role ham qatorlarni ko'rmaydi; boshqa yechim kerak bo'ladi).
select rolname, rolbypassrls
from pg_roles
where rolname = 'service_role';

select 'service_role' as role,
       has_schema_privilege('service_role', 'public', 'USAGE')         as schema_usage,
       has_table_privilege('service_role', 'public.orders', 'SELECT')  as can_select,
       has_table_privilege('service_role', 'public.orders', 'INSERT')  as can_insert,
       has_table_privilege('service_role', 'public.orders', 'UPDATE')  as can_update,
       has_table_privilege('service_role', 'public.orders', 'DELETE')  as can_delete;


-- ============ 2-QADAM: ruxsatlar (yagona o'zgartiruvchi qism) ============
begin;
grant usage on schema public to service_role;
grant select, insert, update on table public.orders to service_role;
commit;


-- ============ 3-QADAM: natijani tekshirish (faqat o'qiydi) ============
-- Kutilgan: service_role → schema_usage, can_select, can_insert, can_update = true; can_delete = false.
--           anon va authenticated → barchasi false (yoki oldin qanday bo'lsa, shunday — bu skript ularga tegmaydi).
select r.role,
       has_schema_privilege(r.role, 'public', 'USAGE')          as schema_usage,
       has_table_privilege(r.role, 'public.orders', 'SELECT')   as can_select,
       has_table_privilege(r.role, 'public.orders', 'INSERT')   as can_insert,
       has_table_privilege(r.role, 'public.orders', 'UPDATE')   as can_update,
       has_table_privilege(r.role, 'public.orders', 'DELETE')   as can_delete
from (values ('service_role'), ('anon'), ('authenticated')) as r(role);

select relrowsecurity as rls_enabled,
       (select count(*) from pg_policies where schemaname = 'public' and tablename = 'orders') as policy_count
from pg_class
where oid = 'public.orders'::regclass;
