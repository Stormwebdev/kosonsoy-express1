// Admin: katalog boshqaruvi (narx serverda ishlatiladi), kuryerlarni boshqarish, qidiruv, tafsilot, statistika, jurnal.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startStack, startApp, fakeAuth, makeAdmin, makeCourier, validOrder } from './helpers.js';

let stack, t, auth, admin, courier;
before(async () => {
  stack = await startStack();
  auth = fakeAuth(stack.su);
  t = await startApp(stack, { auth });
  admin = await makeAdmin(stack, auth);
  courier = await makeCourier(stack, auth);
});
after(async () => { await t?.close(); await stack?.stop(); });
const A = { get token() { return admin.token; } };

test('narx o‘zgartirilsa, yangi buyurtmalar yangi narx bilan hisoblanadi; eski buyurtmalar o‘zgarmaydi', async () => {
  const before_ = (await t.json('/api/orders', { method: 'POST', body: validOrder({ items: [{ id: 101, qty: 1 }] }) })).body.order;
  assert.equal(before_.total, 59500);
  const p = await t.json('/api/admin/products/101', { method: 'PATCH', token: A.token, body: { price: 61000, oldPrice: 85000 } });
  assert.equal(p.status, 200);
  assert.equal((await t.json('/api/catalog')).body.products.find(x => x.id === 101).price, 61000);
  const after_ = (await t.json('/api/orders', { method: 'POST', body: validOrder({ items: [{ id: 101, qty: 1 }] }) })).body.order;
  assert.equal(after_.total, 61000);
  assert.equal((await t.json(`/api/orders/${before_.publicId}`)).body.total, 59500);
});

test('mavjud emas / o‘chirilgan mahsulotga buyurtma berib bo‘lmaydi', async () => {
  await t.json('/api/admin/products/103', { method: 'PATCH', token: A.token, body: { isAvailable: false } });
  const r = await t.json('/api/orders', { method: 'POST', body: validOrder({ items: [{ id: 103, qty: 1 }] }) });
  assert.equal(r.status, 400);
  assert.match(r.body.error, /mavjud emas/);
  await t.json('/api/admin/products/103', { method: 'PATCH', token: A.token, body: { isAvailable: true, isActive: false } });
  assert.ok(!(await t.json('/api/catalog')).body.products.some(x => x.id === 103));
  assert.equal((await t.api('/api/orders', { method: 'POST', body: validOrder({ items: [{ id: 103, qty: 1 }] }) })).status, 400);
  await t.json('/api/admin/products/103', { method: 'PATCH', token: A.token, body: { isActive: true } }); // keyingi testlar uchun tiklash
});

test('restoran, kategoriya, mahsulot yaratish; validatsiya va FK xatolari tushunarli', async () => {
  const cat = await t.json('/api/admin/categories', { method: 'POST', token: A.token, body: { id: 'bakery', name: 'Nonvoyxona', icon: '🥖' } });
  assert.equal(cat.status, 201);
  const rest = await t.json('/api/admin/restaurants', { method: 'POST', token: A.token, body: { name: 'Kosonsoy Non', categoryId: 'bakery', imageUrl: 'https://images.example/non.jpg' } });
  assert.equal(rest.status, 201);
  const prod = await t.json('/api/admin/products', { method: 'POST', token: A.token, body: { name: 'Patir non', price: 5000, restaurantId: rest.body.id, categoryId: 'bakery' } });
  assert.equal(prod.status, 201);
  const o = await t.json('/api/orders', { method: 'POST', body: validOrder({ items: [{ id: prod.body.id, qty: 4 }] }) });
  assert.equal(o.body.order.total, 20000);
  const bad = [
    ['/api/admin/products', { name: 'X', price: -5, restaurantId: 1, categoryId: 'food' }],
    ['/api/admin/products', { name: 'X', price: 1000, restaurantId: 99999, categoryId: 'food' }],
    ['/api/admin/products', { name: 'X', price: 1000, restaurantId: 1, categoryId: 'food', imageUrl: 'javascript:alert(1)' }],
    ['/api/admin/categories', { id: 'Bad Id!', name: 'X' }],
    ['/api/admin/restaurants', { name: 'Kosonsoy Non', categoryId: 'bakery' }],
  ];
  for (const [url, body] of bad) assert.ok([400, 409].includes((await t.api(url, { method: 'POST', token: A.token, body })).status), JSON.stringify(body));
  assert.equal((await t.api('/api/admin/products/999999', { method: 'PATCH', token: A.token, body: { price: 1 } })).status, 404);
});

test('mahsulot rasmi yuklash (faqat admin, faqat rasm)', async () => {
  const PNG = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex');
  assert.equal((await t.api('/api/admin/uploads', { method: 'PUT', raw: PNG, headers: { 'content-type': 'image/png' } })).status, 401);
  const r = await t.json('/api/admin/uploads', { method: 'PUT', token: A.token, raw: PNG, headers: { 'content-type': 'image/png' } });
  assert.equal(r.status, 201);
  assert.match(r.body.url, /^https:\/\/storage\.test\/catalog\/images\//);
});

test('kuryerlar: ro‘yxatdan o‘tish → pending; admin tasdiqlaydi / bloklaydi; o‘zimizning kuryerni yaratadi', async () => {
  const reg = await t.json('/api/auth/register-courier', { method: 'POST', body: { email: 'tashqi@test.local', password: 'Kuryer123', firstName: 'Sardor', lastName: 'Karimov', phone: '93 111 22 33', vehicleType: 'bicycle' } });
  assert.equal(reg.status, 201);
  assert.equal(reg.body.status, 'pending');
  const pending = (await t.json('/api/admin/couriers?status=pending', { token: A.token })).body;
  const s = pending.find(c => c.email === 'tashqi@test.local');
  assert.equal(s.kind, 'external');
  assert.ok((await t.json('/api/admin/notifications', { token: A.token })).body.some(n => n.event === 'courier_registered'));
  assert.equal((await t.json(`/api/admin/couriers/${s.id}`, { method: 'PATCH', token: A.token, body: { status: 'approved' } })).body.status, 'approved');
  assert.equal((await t.json(`/api/admin/couriers/${s.id}`, { method: 'PATCH', token: A.token, body: { status: 'blocked', reason: 'Qoidabuzarlik' } })).body.status, 'blocked');
  assert.equal((await t.api(`/api/admin/couriers/${s.id}`, { method: 'PATCH', token: A.token, body: { status: 'superadmin' } })).status, 400);
  const own = await t.json('/api/admin/couriers', { method: 'POST', token: A.token, body: { email: 'bizniki@test.local', password: 'Kuryer123', firstName: 'Bek', lastName: 'Aliyev', phone: '+998901231212', vehicleType: 'car' } });
  assert.equal(own.status, 201);
  assert.deepEqual([own.body.kind, own.body.status], ['internal', 'approved']);
  assert.equal((await t.api('/api/auth/register-courier', { method: 'POST', body: { email: 'x@test.local', password: 'Kuryer123', firstName: 'A', lastName: 'B', phone: '+998901231213', vehicleType: 'rocket' } })).status, 400);
});

test('faol buyurtmasi bor kuryerni bloklab bo‘lmaydi', async () => {
  const o = (await t.json('/api/orders', { method: 'POST', body: validOrder() })).body.order;
  assert.equal((await t.api(`/api/admin/orders/${o.id}/assign`, { method: 'POST', token: A.token, body: { courierId: courier.id } })).status, 200);
  assert.equal((await t.api(`/api/admin/couriers/${courier.id}`, { method: 'PATCH', token: A.token, body: { status: 'blocked' } })).status, 409);
  await t.json(`/api/admin/orders/${o.id}/unassign`, { method: 'POST', token: A.token });
});

test('qidiruv va filtr (raqam, telefon, ism, manzil, sana)', async () => {
  const o = (await t.json('/api/orders', { method: 'POST', body: validOrder({ customerName: 'Gulnora Qidiruv', phone: '+998935554433', address: 'Kosonsoy, Bog‘ishamol 77' }) })).body.order;
  for (const q of [o.id, '935554433', 'gulnora', 'Bog‘ishamol']) {
    const r = (await t.json(`/api/admin/orders?q=${encodeURIComponent(q)}`, { token: A.token })).body;
    assert.ok(r.some(x => x.id === o.id), q);
  }
  assert.equal((await t.json(`/api/admin/orders?q=${encodeURIComponent("%' or 1=1 --")}`, { token: A.token })).body.length, 0, 'SQL injection ta’sir qilmaydi');
  assert.equal((await t.json(`/api/admin/orders?from=${encodeURIComponent(new Date(Date.now() + 86400000).toISOString())}`, { token: A.token })).body.length, 0);
  assert.equal((await t.api('/api/admin/orders?from=kecha', { token: A.token })).status, 400);
});

test('buyurtma tafsiloti: tarix, biriktirishlar; PIN ko‘rsatilmaydi', async () => {
  const o = (await t.json('/api/orders', { method: 'POST', body: validOrder() })).body.order;
  await t.json(`/api/admin/orders/${o.id}`, { method: 'PATCH', token: A.token, body: { status: 'Tayyorlanmoqda' } });
  const d = (await t.json(`/api/admin/orders/${o.id}`, { token: A.token })).body;
  assert.equal(d.deliveryPin, undefined);
  assert.equal(d.hasPin, true);
  assert.equal(d.location.lat, 41.2565);
  assert.equal(d.events.at(-1).toStatus, 'Tayyorlanmoqda');
});

test('statistika va sozlamalar', async () => {
  const s = (await t.json('/api/admin/stats?days=7', { token: A.token })).body;
  assert.ok(s.totals.orders >= 5);
  assert.ok(Array.isArray(s.byDay) && s.byDay.length >= 1);
  assert.equal(typeof s.live.pending_couriers, 'number');
  assert.equal((await t.api('/api/admin/stats?days=0', { token: A.token })).status, 400);
  assert.equal((await t.api('/api/admin/settings', { method: 'PATCH', token: A.token, body: { courierFee: -1 } })).status, 400);
  assert.equal((await t.json('/api/admin/settings', { method: 'PATCH', token: A.token, body: { courierFee: 9000 } })).body.courierFee, 9000);
});

test('admin bo‘lmagan foydalanuvchi hech qaysi admin marshrutiga kira olmaydi', async () => {
  const u = await auth.user();
  for (const [m, p] of [['GET', '/api/admin/catalog'], ['POST', '/api/admin/products'], ['PATCH', '/api/admin/settings'], ['GET', '/api/admin/stats'],
    ['GET', '/api/admin/couriers'], ['POST', '/api/admin/couriers'], ['GET', '/api/admin/live'], ['GET', '/api/admin/notifications']]) {
    assert.equal((await t.api(p, { method: m, token: u.token, body: m === 'GET' ? undefined : {} })).status, 403, `${m} ${p}`);
    assert.equal((await t.api(p, { method: m, token: courier.token, body: m === 'GET' ? undefined : {} })).status, 403, `kuryer ${m} ${p}`);
  }
});
