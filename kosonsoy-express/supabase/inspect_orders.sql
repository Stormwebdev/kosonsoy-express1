-- FAQAT O'QIYDI. Hech narsani o'zgartirmaydi va hech qanday mijoz ma'lumotini ko'rsatmaydi.
-- Supabase Dashboard → SQL Editor'da ishga tushiring va natijani (jadval ko'rinishida) yuboring.
-- Natijada faqat tuzilma bor: ustunlar, cheklovlar, RLS, siyosatlar, huquqlar va qatorlar soni.

select 'column' as kind,
       column_name as name,
       data_type || coalesce('(' || character_maximum_length || ')', '') as detail,
       'nullable=' || is_nullable || coalesce(', default=' || column_default, '') as extra
from information_schema.columns
where table_schema = 'public' and table_name = 'orders'

union all
select 'constraint', con.conname, contype::text, pg_get_constraintdef(con.oid)
from pg_constraint con
where con.conrelid = 'public.orders'::regclass

union all
select 'index', indexname, '', indexdef
from pg_indexes
where schemaname = 'public' and tablename = 'orders'

union all
select 'rls', 'row_level_security', relrowsecurity::text, 'forced=' || relforcerowsecurity::text
from pg_class where oid = 'public.orders'::regclass

union all
select 'policy', policyname, cmd, 'roles=' || array_to_string(roles, ',') || ' using=' || coalesce(qual, '-') || ' check=' || coalesce(with_check, '-')
from pg_policies
where schemaname = 'public' and tablename = 'orders'

union all
select 'grant', grantee, string_agg(privilege_type, ',' order by privilege_type), ''
from information_schema.role_table_grants
where table_schema = 'public' and table_name = 'orders' and grantee in ('anon', 'authenticated', 'service_role')
group by grantee

union all
select 'trigger', tgname, '', pg_get_triggerdef(oid)
from pg_trigger
where tgrelid = 'public.orders'::regclass and not tgisinternal

union all
select 'rows', 'count', (select count(*) from public.orders)::text, '';
