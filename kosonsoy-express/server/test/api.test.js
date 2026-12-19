// Asosiy buyurtma API'si (dastlabki 11 ta test — endi haqiqiy PostgreSQL ustida).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { normalizePhone } from '../orders.js';
import { startStack, startApp, ADMIN_KEY, ORIGIN, validOrder } from './helpers.js';

let stack, t;
before(async () => { stack = await startStack(); t = await startApp(stack); });
after(async () => { await t?.close(); await stack?.stop(); });

const admin = { 'x-admin-key': ADMIN_KEY };

test('health', async () => {
  const r = await t.json('/api/health');
  assert.equal(r.status, 200);
  assert.equal(r.body.database, 'ok');
});

test('buyurtma narxi serverdagi katalogdan hisoblanadi (mijoz narxi e’tiborsiz)', async () => {
  const r = await t.json('/api/orders', { method: 'POST', body: validOrder({ items: [{ id: 101, qty: 2, price: 0, name: 'Hack' }, { id: 103, qty: 1, price: 1 }] }) });
  assert.equal(r.status, 201);
  const { order } = r.body;
  assert.equal(order.total, 59500 * 2 + 9000);
  assert.equal(order.items[0].name, 'Pepperoni pizza');
  assert.equal(order.status, 'Qabul qilindi');
  assert.match(order.id, /^KE-[A-Z0-9]{7}$/);
  assert.equal(order.phone, undefined, 'javobda telefon qaytmasligi kerak');
});

test('bir xil mahsulot qatorlari birlashtiriladi', async () => {
  const { body } = await t.json('/api/orders', { method: 'POST', body: validOrder({ items: [{ id: 201, qty: 1 }, { id: 201, qty: 2 }] }) });
  assert.deepEqual(body.order.items, [{ id: 201, name: 'Paratsetamol 500 mg', price: 6000, qty: 3, restaurantId: 7 }]);
});

test('noto‘g‘ri buyurtmalar rad etiladi', async () => {
  const cases = [
    validOrder({ items: [] }),
    validOrder({ items: [{ id: 999999, qty: 1 }] }),
    validOrder({ items: [{ id: 101, qty: 0 }] }),
    validOrder({ items: [{ id: 101, qty: 51 }] }),
    validOrder({ items: [{ id: 101, qty: 1.5 }] }),
    validOrder({ address: 'abc' }),
    validOrder({ phone: '' }),
    validOrder({ phone: '12345' }),
    validOrder({ paymentMethod: 'card' }),
  ];
  for (const body of cases) {
    const r = await t.json('/api/orders', { method: 'POST', body });
    assert.equal(r.status, 400, JSON.stringify(body));
    assert.ok(r.body.error);
  }
  assert.equal((await t.api('/api/orders', { method: 'POST', body: '{bad json' })).status, 400);
});

test('mijoz buyurtmani faqat publicId orqali kuzatadi', async () => {
  const { body: { order } } = await t.json('/api/orders', { method: 'POST', body: validOrder() });
  const r = await t.json('/api/orders/' + order.publicId);
  assert.equal(r.status, 200);
  assert.equal(r.body.id, order.id);
  assert.equal(r.body.phone, undefined);
  assert.equal((await t.api('/api/orders/' + order.id)).status, 404, 'qisqa raqam bilan kuzatib bo‘lmaydi');
  assert.equal((await t.api('/api/orders/00000000-0000-4000-8000-000000000000')).status, 404);
});

test('admin API kalitsiz yoki noto‘g‘ri kalit bilan yopiq', async () => {
  assert.equal((await t.api('/api/admin/orders')).status, 401);
  assert.equal((await t.api('/api/admin/orders', { headers: { 'x-admin-key': 'wrong' } })).status, 401);
  assert.equal((await t.api('/api/admin/orders/KE-AAAAAAA', { method: 'PATCH', body: { status: 'Yetkazildi' } })).status, 401);
});

test('admin buyurtmalarni ko‘radi, filtrlaydi va holatini o‘zgartiradi; mijoz yangi holatni ko‘radi', async () => {
  const { body: { order } } = await t.json('/api/orders', { method: 'POST', body: validOrder() });
  const list = (await t.json('/api/admin/orders', { headers: admin })).body;
  const found = list.find(o => o.id === order.id);
  assert.ok(found);
  assert.equal(found.phone, '+998901234567');

  const up = await t.json(`/api/admin/orders/${order.id.toLowerCase()}`, { method: 'PATCH', headers: admin, body: { status: 'Tayyorlanmoqda' } });
  assert.equal(up.status, 200);
  assert.equal(up.body.order.status, 'Tayyorlanmoqda');

  const tr = (await t.json('/api/orders/' + order.publicId)).body;
  assert.equal(tr.status, 'Tayyorlanmoqda');
  assert.ok(tr.updatedAt);

  const filtered = (await t.json('/api/admin/orders?status=' + encodeURIComponent('Tayyorlanmoqda'), { headers: admin })).body;
  assert.ok(filtered.length >= 1 && filtered.every(o => o.status === 'Tayyorlanmoqda'));

  assert.equal((await t.api(`/api/admin/orders/${order.id}`, { method: 'PATCH', headers: admin, body: { status: 'Nomaʼlum' } })).status, 400);
  assert.equal((await t.api('/api/admin/orders/KE-ZZZZZZZ', { method: 'PATCH', headers: admin, body: { status: 'Bekor qilindi' } })).status, 404);
});

test('CORS faqat ruxsat etilgan domenga', async () => {
  const ok = await t.api('/api/health', { headers: { origin: ORIGIN } });
  assert.equal(ok.headers.get('access-control-allow-origin'), ORIGIN);
  const bad = await t.api('/api/health', { headers: { origin: 'https://evil.example' } });
  assert.equal(bad.headers.get('access-control-allow-origin'), null);
  const pre = await t.api('/api/admin/orders', { method: 'OPTIONS', headers: { origin: ORIGIN, 'access-control-request-method': 'GET', 'access-control-request-headers': 'x-admin-key' } });
  assert.equal(pre.status, 204);
  assert.match(pre.headers.get('access-control-allow-headers'), /x-admin-key/);
});

test('buyurtma yuborish tezligi cheklanadi', async () => {
  const t2 = await startApp(stack, { limits: { orders: 2 } });
  try {
    assert.equal((await t2.api('/api/orders', { method: 'POST', body: validOrder() })).status, 201);
    assert.equal((await t2.api('/api/orders', { method: 'POST', body: validOrder() })).status, 201);
    assert.equal((await t2.api('/api/orders', { method: 'POST', body: validOrder() })).status, 429);
  } finally { await t2.close(); }
});

test('telefon raqami normalizatsiyasi', () => {
  assert.equal(normalizePhone('90 123 45 67'), '+998901234567');
  assert.equal(normalizePhone('+998 (90) 123-45-67'), '+998901234567');
  assert.equal(normalizePhone('123'), null);
});

test('noma’lum API manzili 404', async () => {
  assert.equal((await t.api('/api/nope')).status, 404);
});
