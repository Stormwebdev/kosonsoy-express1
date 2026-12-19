-- FAQAT O'QIYDI. 003 migratsiyasidan OLDIN va KEYIN ishga tushiring, natijalarni solishtiring.
-- Hech qanday mijoz ma'lumoti chiqarilmaydi: faqat tuzilma, huquqlar va qatorlar soni.

-- 1) orders o'zgarmaganini tekshirish (oldin/keyin bir xil bo'lishi kerak)
select 'orders' as check, count(*)::text as value,
       (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'orders')::text || ' ustun' as detail
from public.orders;

-- 2) Yangi jadvallar mavjudligi va RLS (migratsiyadan oldin: 0 qator; keyin: 2 qator, rls = true)
select c.relname as table_name, c.relrowsecurity as rls_enabled,
       (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname) as policy_count
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relname in ('staff', 'order_events');

-- 3) Huquqlar (kutilgan: service_role → staff: SELECT; order_events: SELECT, INSERT; anon/authenticated → hammasi false)
select r.role, t.tbl,
       has_table_privilege(r.role, t.tbl, 'SELECT') as can_select,
       has_table_privilege(r.role, t.tbl, 'INSERT') as can_insert,
       has_table_privilege(r.role, t.tbl, 'UPDATE') as can_update,
       has_table_privilege(r.role, t.tbl, 'DELETE') as can_delete
from (values ('service_role'), ('anon'), ('authenticated')) r(role)
cross join (values ('public.staff'), ('public.order_events'), ('public.orders')) t(tbl)
where to_regclass(t.tbl) is not null
order by t.tbl, r.role;

-- 4) Adminlar soni (email ko'rsatilmaydi). FAQAT migratsiyadan KEYIN ishga tushiring
--    (oldin public.staff mavjud emas, so'rov "relation does not exist" xatosini beradi — bu normal).
select 'staff' as check, count(*) filter (where is_active) as active_admins, count(*) as total
from public.staff;
