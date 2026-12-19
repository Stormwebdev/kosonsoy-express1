import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../app.js';
import { createMemoryStore } from '../store/memory.js';
import { normalizePhone } from '../orders.js';

const ADMIN_KEY = 'test-admin-key-0123456789abcdef';
const ORIGIN = 'https://kosonsoy.example';
let server, base;

before(async () => {
  const app = createApp({
    store: createMemoryStore(), adminKey: ADMIN_KEY, allowedOrigins: [ORIGIN],
    logger: { error() {}, warn() {}, log() {} }, limits: { orders: 1000, track: 1000, admin: 1000 },
  });
  await new Promise(r => { server = app.listen(0, '127.0.0.1', r); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

const api = (path, { body, headers = {}, ...opts } = {}) => fetch(base + path, {
  ...opts,
  headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...headers },
  body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
});
const validOrder = (over = {}) => ({
  items: [{ id: 101, qty: 2 }, { id: 103, qty: 1 }], address: 'Kosonsoy tumani, Istiqlol ko‘chasi, 15-uy',
  phone: '+998 90 123 45 67', customerName: 'Ali', note: 'Uy', paymentMethod: 'cash', ...over,
});
const admin = { 'x-admin-key': ADMIN_KEY };

test('health', async () => {
  const r = await api('/api/health');
  assert.equal(r.status, 200);
  assert.equal((await r.json()).database, 'ok');
});

test('buyurtma narxi serverdagi katalogdan hisoblanadi (mijoz narxi e’tiborsiz)', async () => {
  const r = await api('/api/orders', { method: 'POST', body: validOrder({ items: [{ id: 101, qty: 2, price: 0, name: 'Hack' }, { id: 103, qty: 1, price: 1 }] }) });
  assert.equal(r.status, 201);
  const { order } = await r.json();
  assert.equal(order.total, 59500 * 2 + 9000);
  assert.equal(order.items[0].name, 'Pepperoni pizza');
  assert.equal(order.status, 'Qabul qilindi');
  assert.match(order.id, /^KE-[A-Z0-9]{7}$/);
  assert.equal(order.phone, undefined, 'javobda telefon qaytmasligi kerak');
});

test('bir xil mahsulot qatorlari birlashtiriladi', async () => {
  const r = await api('/api/orders', { method: 'POST', body: validOrder({ items: [{ id: 201, qty: 1 }, { id: 201, qty: 2 }] }) });
  const { order } = await r.json();
  assert.deepEqual(order.items, [{ id: 201, name: 'Paratsetamol 500 mg', price: 6000, qty: 3 }]);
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
    const r = await api('/api/orders', { method: 'POST', body });
    assert.equal(r.status, 400, JSON.stringify(body));
    assert.ok((await r.json()).error);
  }
  const bad = await api('/api/orders', { method: 'POST', body: '{bad json' });
  assert.equal(bad.status, 400);
});

test('mijoz buyurtmani faqat publicId orqali kuzatadi', async () => {
  const { order } = await (await api('/api/orders', { method: 'POST', body: validOrder() })).json();
  const r = await api('/api/orders/' + order.publicId);
  assert.equal(r.status, 200);
  const t = await r.json();
  assert.equal(t.id, order.id);
  assert.equal(t.phone, undefined);
  assert.equal((await api('/api/orders/' + order.id)).status, 404, 'qisqa raqam bilan kuzatib bo‘lmaydi');
  assert.equal((await api('/api/orders/00000000-0000-4000-8000-000000000000')).status, 404);
});

test('admin API kalitsiz yoki noto‘g‘ri kalit bilan yopiq', async () => {
  assert.equal((await api('/api/admin/orders')).status, 401);
  assert.equal((await api('/api/admin/orders', { headers: { 'x-admin-key': 'wrong' } })).status, 401);
  assert.equal((await api('/api/admin/orders/KE-AAAAAAA', { method: 'PATCH', body: { status: 'Yetkazildi' } })).status, 401);
});

test('admin buyurtmalarni ko‘radi, filtrlaydi va holatini o‘zgartiradi; mijoz yangi holatni ko‘radi', async () => {
  const { order } = await (await api('/api/orders', { method: 'POST', body: validOrder() })).json();
  const list = await (await api('/api/admin/orders', { headers: admin })).json();
  const found = list.find(o => o.id === order.id);
  assert.ok(found);
  assert.equal(found.phone, '+998901234567');

  const up = await api(`/api/admin/orders/${order.id.toLowerCase()}`, { method: 'PATCH', headers: admin, body: { status: 'Tayyorlanmoqda' } });
  assert.equal(up.status, 200);
  assert.equal((await up.json()).order.status, 'Tayyorlanmoqda');

  const t = await (await api('/api/orders/' + order.publicId)).json();
  assert.equal(t.status, 'Tayyorlanmoqda');
  assert.ok(t.updatedAt);

  const filtered = await (await api('/api/admin/orders?status=' + encodeURIComponent('Tayyorlanmoqda'), { headers: admin })).json();
  assert.ok(filtered.length >= 1 && filtered.every(o => o.status === 'Tayyorlanmoqda'));

  assert.equal((await api(`/api/admin/orders/${order.id}`, { method: 'PATCH', headers: admin, body: { status: 'Nomaʼlum' } })).status, 400);
  assert.equal((await api('/api/admin/orders/KE-ZZZZZZZ', { method: 'PATCH', headers: admin, body: { status: 'Yetkazildi' } })).status, 404);
});

test('CORS faqat ruxsat etilgan domenga', async () => {
  const ok = await api('/api/health', { headers: { origin: ORIGIN } });
  assert.equal(ok.headers.get('access-control-allow-origin'), ORIGIN);
  const bad = await api('/api/health', { headers: { origin: 'https://evil.example' } });
  assert.equal(bad.headers.get('access-control-allow-origin'), null);
  const pre = await api('/api/admin/orders', { method: 'OPTIONS', headers: { origin: ORIGIN, 'access-control-request-method': 'GET', 'access-control-request-headers': 'x-admin-key' } });
  assert.equal(pre.status, 204);
  assert.match(pre.headers.get('access-control-allow-headers'), /x-admin-key/);
});

test('buyurtma yuborish tezligi cheklanadi', async () => {
  const app = createApp({ store: createMemoryStore(), adminKey: ADMIN_KEY, logger: { error() {} }, limits: { orders: 2 } });
  const s = await new Promise(r => { const x = app.listen(0, '127.0.0.1', () => r(x)); });
  const url = `http://127.0.0.1:${s.address().port}/api/orders`;
  const send = () => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(validOrder()) });
  assert.equal((await send()).status, 201);
  assert.equal((await send()).status, 201);
  assert.equal((await send()).status, 429);
  s.close();
});

test('telefon raqami normalizatsiyasi', () => {
  assert.equal(normalizePhone('90 123 45 67'), '+998901234567');
  assert.equal(normalizePhone('+998 (90) 123-45-67'), '+998901234567');
  assert.equal(normalizePhone('123'), null);
});

test('noma’lum API manzili 404', async () => {
  assert.equal((await api('/api/nope')).status, 404);
});
