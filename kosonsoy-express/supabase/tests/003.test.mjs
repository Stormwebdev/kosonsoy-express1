// 003_staff_and_order_events.sql — haqiqiy PostgreSQL'da tekshiruv.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startDb, applyMigration, asRole, errCode } from './harness.mjs';

let db, c;
let ordersBefore;
before(async () => {
  db = await startDb();
  c = db.client;
  ordersBefore = (await c.query('select id, status, total, items, public_id from public.orders order by id')).rows;
  await applyMigration(c, '003_staff_and_order_events.sql');
});
after(() => db?.stop());

test('orders jadvali o‘zgarmagan (qatorlar, ustunlar, qiymatlar)', async () => {
  const after_ = (await c.query('select id, status, total, items, public_id from public.orders order by id')).rows;
  assert.deepEqual(after_, ordersBefore);
  const cols = (await c.query(`select count(*)::int n from information_schema.columns where table_schema='public' and table_name='orders'`)).rows[0].n;
  assert.equal(cols, 13);
});

test('staff va order_events yaratildi, RLS yoqilgan, policy yo‘q', async () => {
  const r = (await c.query(`select relname, relrowsecurity from pg_class where relname in ('staff','order_events') order by relname`)).rows;
  assert.deepEqual(r, [{ relname: 'order_events', relrowsecurity: true }, { relname: 'staff', relrowsecurity: true }]);
  const p = (await c.query(`select count(*)::int n from pg_policies where tablename in ('staff','order_events')`)).rows[0].n;
  assert.equal(p, 0);
});

test('order_events.order_id → orders.id foreign key ishlaydi', async () => {
  assert.equal(await errCode(c.query(`insert into public.order_events (order_id, actor_type, event) values ('KE-YOQ00000', 'system', 'x')`)), '23503');
  await c.query('begin');
  await c.query(`insert into public.order_events (order_id, actor_type, event, from_status, to_status) values ('KE-AAAAAA1', 'admin_key', 'status_changed', 'Qabul qilindi', 'Tayyorlanmoqda')`);
  await c.query('rollback');
});

test('anon va authenticated: staff/order_events/orders ga kira olmaydi', async () => {
  for (const role of ['anon', 'authenticated']) {
    for (const sql of ['select * from public.staff', 'select * from public.order_events', 'select * from public.orders',
      `insert into public.staff (user_id, role) values (gen_random_uuid(), 'admin')`]) {
      assert.equal(await errCode(asRole(c, role, { sub: '00000000-0000-4000-8000-000000000001' }, cl => cl.query(sql))), '42501', `${role}: ${sql}`);
    }
  }
});

test('service_role: staff faqat SELECT, order_events SELECT+INSERT, UPDATE/DELETE yo‘q', async () => {
  const u = (await c.query(`insert into auth.users (email) values ('admin@test.local') returning id`)).rows[0].id;
  await c.query(`insert into public.staff (user_id, role, full_name) values ($1, 'admin', 'Test Admin')`, [u]);
  await asRole(c, 'service_role', {}, async cl => {
    const r = await cl.query('select user_id, role, is_active from public.staff');
    assert.equal(r.rows.length, 1);
    assert.equal(r.rows[0].is_active, true);
  });
  assert.equal(await errCode(asRole(c, 'service_role', {}, cl => cl.query(`insert into public.staff (user_id, role) values ($1, 'admin')`, [u]))), '42501');
  assert.equal(await errCode(asRole(c, 'service_role', {}, cl => cl.query(`update public.staff set is_active = false`))), '42501');
  await asRole(c, 'service_role', {}, cl => cl.query(`insert into public.order_events (order_id, actor_type, actor_id, event, from_status, to_status) values ('KE-AAAAAA1','admin',$1,'status_changed','Qabul qilindi','Tayyorlanmoqda')`, [u]));
  assert.equal(await errCode(asRole(c, 'service_role', {}, cl => cl.query(`update public.order_events set event = 'x'`))), '42501');
  assert.equal(await errCode(asRole(c, 'service_role', {}, cl => cl.query(`delete from public.order_events`))), '42501');
});

test('noto‘g‘ri qiymatlar CHECK bilan rad etiladi', async () => {
  assert.equal(await errCode(c.query(`insert into public.staff (user_id, role) values ((select id from auth.users limit 1), 'superadmin')`)), '23514');
  assert.equal(await errCode(c.query(`insert into public.order_events (order_id, actor_type, event) values ('KE-AAAAAA1', 'hacker', 'x')`)), '23514');
});

test('auth foydalanuvchisi o‘chirilsa, staff yozuvi ham o‘chadi (cascade)', async () => {
  await c.query('begin');
  const u = (await c.query(`insert into auth.users (email) values ('tmp@test.local') returning id`)).rows[0].id;
  await c.query(`insert into public.staff (user_id, role) values ($1, 'admin')`, [u]);
  await c.query('delete from auth.users where id = $1', [u]);
  assert.equal((await c.query('select count(*)::int n from public.staff where user_id = $1', [u])).rows[0].n, 0);
  await c.query('rollback');
});

test('FAIL-FAST: qayta ishga tushirilsa xato beradi va hech narsani o‘zgartirmaydi', async () => {
  const before_ = (await c.query('select count(*)::int n from public.staff')).rows[0].n;
  const code = await errCode(applyMigration(c, '003_staff_and_order_events.sql'));
  assert.equal(code, '42P07'); // duplicate_table
  await c.query('rollback').catch(() => {});
  assert.equal((await c.query('select count(*)::int n from public.staff')).rows[0].n, before_);
});

test('staff jadvali oldindan (boshqa tuzilishda) mavjud bo‘lsa, migratsiya hech narsa qilmaydi', async () => {
  const db2 = await startDb();
  try {
    await db2.client.query('create table public.staff (id int primary key, name text)');
    assert.equal(await errCode(applyMigration(db2.client, '003_staff_and_order_events.sql')), '42P07');
    await db2.client.query('rollback').catch(() => {});
    const t = (await db2.client.query(`select to_regclass('public.order_events') as t`)).rows[0].t;
    assert.equal(t, null, 'order_events yaratilmasligi kerak edi (tranzaksiya bekor)');
    const priv = (await db2.client.query(`select has_table_privilege('service_role','public.staff','SELECT') as p`)).rows[0].p;
    assert.equal(priv, false, 'noma’lum jadvalga huquq berilmasligi kerak');
  } finally { await db2.stop(); }
});
