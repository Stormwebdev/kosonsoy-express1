// 008_courier_payouts.sql — production nusxasida (10 ta buyurtma) xavfsizlik tekshiruvi.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { startDb, asRole, errCode, migrationsDir } from './harness.mjs';

let db, c, before_;
const run = f => readFile(path.join(migrationsDir, f), 'utf8').then(sql => c.query(sql));
before(async () => {
  db = await startDb(); c = db.client;
  for (const m of ['003_staff_and_order_events.sql', '004_core_delivery.sql', '005_catalog.sql', '006_notifications_payments.sql', '007_api_role_storage.sql']) await run(m);
  before_ = (await c.query('select * from public.orders order by id')).rows;
  await run('008_courier_payouts.sql');
});
after(() => db?.stop());

test('008: buyurtmalar o‘zgarmagan, yangi jadvalda RLS va minimal huquq', async () => {
  assert.deepEqual((await c.query('select * from public.orders order by id')).rows, before_);
  assert.equal((await c.query(`select relrowsecurity r from pg_class where oid = 'public.courier_payouts'::regclass`)).rows[0].r, true);
  const api = sql => asRole(c, 'kosonsoy_api', {}, cl => cl.query(sql));
  await api('select * from public.courier_payouts');
  assert.equal(await errCode(api('delete from public.courier_payouts')), '42501');
  assert.equal(await errCode(api('update public.courier_payouts set amount = 1')), '42501');
  for (const role of ['anon', 'authenticated']) assert.equal(await errCode(asRole(c, role, { sub: '00000000-0000-4000-8000-000000000001' }, cl => cl.query('select * from public.courier_payouts'))), '42501');
});

test('008: summa cheklovi va bir buyurtmaga bitta "delivered"', async () => {
  await c.query('begin');
  const u = (await c.query(`insert into auth.users (email) values ('k@t.local') returning id`)).rows[0].id;
  await c.query(`insert into public.couriers (id, first_name, last_name, phone, vehicle_type, status) values ($1,'A','B','+998901234567','car','approved')`, [u]);
  await c.query('savepoint s');
  assert.equal(await errCode(c.query(`insert into public.courier_payouts (courier_id, amount) values ($1, 0)`, [u])), '23514');
  await c.query('rollback to s');
  await c.query(`insert into public.delivery_assignments (order_id, courier_id, status, order_status_before) values ('KE-AAAAAA5', $1, 'delivered', 'Qabul qilindi')`, [u]);
  await c.query('savepoint s2');
  assert.equal(await errCode(c.query(`insert into public.delivery_assignments (order_id, courier_id, status, order_status_before) values ('KE-AAAAAA5', $1, 'delivered', 'Qabul qilindi')`, [u])), '23505');
  await c.query('rollback');
});

test('008: qayta ishga tushirilsa hech narsa o‘zgarmaydi (fail-fast)', async () => {
  assert.equal(await errCode(run('008_courier_payouts.sql')), '42P07');
  await c.query('rollback').catch(() => {});
});
