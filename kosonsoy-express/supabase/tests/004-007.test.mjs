// 004–007 migratsiyalari: production nusxasida (10 ta buyurtma) haqiqiy PostgreSQL'da tekshiruv.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { startDb, asRole, errCode, migrationsDir } from './harness.mjs';

const MIGS = ['003_staff_and_order_events.sql', '004_core_delivery.sql', '005_catalog.sql', '006_notifications_payments.sql', '007_api_role_storage.sql'];
let db, c, ordersBefore;
before(async () => {
  db = await startDb();
  c = db.client;
  ordersBefore = (await c.query('select id, public_id, status, address, phone, items, total, created_at from public.orders order by id')).rows;
  for (const m of MIGS) await c.query(await (await import('node:fs/promises')).readFile(path.join(migrationsDir, m), 'utf8'));
});
after(() => db?.stop());

const api = (sql, params) => asRole(c, 'kosonsoy_api', {}, cl => cl.query(sql, params));
const NEW_TABLES = ['profiles', 'addresses', 'couriers', 'delivery_assignments', 'courier_locations', 'app_settings',
  'categories', 'restaurants', 'products', 'notifications', 'push_subscriptions', 'payments'];

test('mavjud 10 ta buyurtma va ularning qiymatlari o‘zgarmagan', async () => {
  const now = (await c.query('select id, public_id, status, address, phone, items, total, created_at from public.orders order by id')).rows;
  assert.deepEqual(now, ordersBefore);
  const extra = (await c.query(`select count(*)::int n from public.orders where customer_user_id is not null or courier_id is not null or delivery_pin is not null or pin_attempts <> 0 or payment_status <> 'not_required'`)).rows[0].n;
  assert.equal(extra, 0);
});

test('status CHECK: yangi 8 holat va eski "Kuryerga topshirildi" qabul qilinadi, noma’lum qiymat rad etiladi', async () => {
  for (const s of ['Qabul qilindi', 'Tayyorlanmoqda', 'Kuryerga biriktirildi', 'Kuryer qabul qildi', 'Kuryer yo‘lga chiqdi', 'Yetkazilmoqda', 'Yetkazildi', 'Bekor qilindi', 'Kuryerga topshirildi']) {
    await c.query('begin'); await c.query(`update public.orders set status = $1 where id = 'KE-AAAAAA1'`, [s]); await c.query('rollback');
  }
  assert.equal(await errCode(c.query(`update public.orders set status = 'Hacked' where id = 'KE-AAAAAA1'`)), '23514');
});

test('barcha yangi jadvallarda RLS yoqilgan, policy yo‘q, anon/authenticated kira olmaydi', async () => {
  for (const t of NEW_TABLES) {
    const r = (await c.query(`select relrowsecurity from pg_class where oid = $1::regclass`, [`public.${t}`])).rows[0];
    assert.equal(r.relrowsecurity, true, t);
    for (const role of ['anon', 'authenticated']) {
      assert.equal(await errCode(asRole(c, role, { sub: '00000000-0000-4000-8000-000000000001' }, cl => cl.query(`select * from public.${t}`))), '42501', `${role} ${t}`);
    }
  }
  assert.equal((await c.query(`select count(*)::int n from pg_policies where schemaname = 'public'`)).rows[0].n, 0);
});

test('katalog catalog.js bilan aynan bir xil (ID, nom, narx)', async () => {
  const { products, restaurants } = await import(pathToFileURL(path.resolve(migrationsDir, '../../src/data/catalog.js')).href);
  const rows = (await c.query('select p.id::int, p.name, p.price::int, r.name restaurant from public.products p join public.restaurants r on r.id = p.restaurant_id order by p.id')).rows;
  assert.deepEqual(rows, products.map(p => ({ id: p.id, name: p.name, price: p.price, restaurant: p.restaurant })).sort((a, b) => a.id - b.id));
  const feat = (await c.query('select id::int, name from public.restaurants where is_featured order by id')).rows;
  assert.deepEqual(feat, restaurants.map(r => ({ id: r.id, name: r.name })));
  // Yangi mahsulot ID'si mavjudlari bilan to'qnashmaydi
  await c.query('begin');
  const { rows: [n] } = await c.query(`insert into public.products (restaurant_id, category_id, name, price) values (1, 'food', 'Test', 1000) returning id::int`);
  await c.query('rollback');
  assert.ok(n.id > 402);
});

test('bitta kuryerda va bitta buyurtmada faqat bitta faol biriktirish (DB darajasida)', async () => {
  await c.query('begin');
  const u1 = (await c.query(`insert into auth.users (email) values ('k1@t.local') returning id`)).rows[0].id;
  const u2 = (await c.query(`insert into auth.users (email) values ('k2@t.local') returning id`)).rows[0].id;
  for (const u of [u1, u2]) await c.query(`insert into public.couriers (id, first_name, last_name, phone, vehicle_type, status) values ($1, 'A', 'B', '+998901234567', 'car', 'approved')`, [u]);
  await c.query(`insert into public.delivery_assignments (order_id, courier_id, order_status_before) values ('KE-AAAAAA1', $1, 'Qabul qilindi')`, [u1]);
  await c.query('savepoint s1');
  assert.equal(await errCode(c.query(`insert into public.delivery_assignments (order_id, courier_id, order_status_before) values ('KE-AAAAAA2', $1, 'Qabul qilindi')`, [u1])), '23505');
  await c.query('rollback to s1');
  assert.equal(await errCode(c.query(`insert into public.delivery_assignments (order_id, courier_id, order_status_before) values ('KE-AAAAAA1', $1, 'Qabul qilindi')`, [u2])), '23505');
  await c.query('rollback to s1');
  // Rad etilgandan keyin kuryer yangi buyurtma olishi mumkin
  await c.query(`update public.delivery_assignments set status = 'rejected' where courier_id = $1`, [u1]);
  await c.query(`insert into public.delivery_assignments (order_id, courier_id, order_status_before) values ('KE-AAAAAA2', $1, 'Qabul qilindi')`, [u1]);
  await c.query('rollback');
});

test('kosonsoy_api: kerakli huquqlar bor, ortiqchasi yo‘q', async () => {
  const r = (await api(`select rolbypassrls, rolsuper from pg_roles where rolname = 'kosonsoy_api'`)).rows[0];
  assert.deepEqual(r, { rolbypassrls: true, rolsuper: false });
  assert.equal((await api('select count(*)::int n from public.orders')).rows[0].n, 10);
  assert.equal((await api('select count(*)::int n from public.products')).rows[0].n, 13);
  assert.equal(await errCode(api(`delete from public.orders`)), '42501');
  assert.equal(await errCode(api(`delete from public.products`)), '42501');
  assert.equal(await errCode(api(`delete from public.order_events`)), '42501');
  assert.equal(await errCode(api(`update public.staff set is_active = true`)), '42501');
  assert.equal(await errCode(api(`insert into public.staff (user_id, role) values (gen_random_uuid(), 'admin')`)), '42501');
  assert.equal(await errCode(api(`select * from auth.users`)), '42501');
  assert.equal(await errCode(api(`select * from storage.objects`)), '42501');
  assert.equal(await errCode(api(`drop table public.orders`)), '42501');
  assert.equal(await errCode(api(`alter role kosonsoy_api superuser`)), '42501');
});

test('storage: avatars va catalog bucketlari (hajm/turi cheklangan)', async () => {
  const b = (await c.query(`select id, public, file_size_limit::int, allowed_mime_types from storage.buckets order by id`)).rows;
  assert.deepEqual(b.map(x => [x.id, x.public, x.file_size_limit]), [['avatars', true, 2097152], ['catalog', true, 3145728]]);
});

test('app_settings: courier_fee 0 bilan boshlanadi (admin belgilaydi)', async () => {
  assert.equal((await c.query(`select value from public.app_settings where key = 'courier_fee'`)).rows[0].value, 0);
});
