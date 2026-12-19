// Kuryer jarayoni: biriktirish, qabul/rad, bitta faol buyurtma qoidasi, GPS ruxsatlari, PIN, daromad, mijoz kuzatuvi.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startStack, startApp, fakeAuth, makeAdmin, makeCourier, validOrder, KOSONSOY } from './helpers.js';

let stack, t, auth, admin, c1, c2, pending, customer;
before(async () => {
  stack = await startStack();
  auth = fakeAuth(stack.su);
  t = await startApp(stack, { auth });
  admin = await makeAdmin(stack, auth);
  c1 = await makeCourier(stack, auth, { phone: '+998901110001' });
  c2 = await makeCourier(stack, auth, { phone: '+998901110002' });
  pending = await makeCourier(stack, auth, { status: 'pending', phone: '+998901110003' });
  customer = await auth.user('mijoz@test.local');
  await stack.su.query(`update public.app_settings set value = '12000' where key = 'courier_fee'`);
});
after(async () => { await t?.close(); await stack?.stop(); });

const A = () => ({ token: admin.token });
const near = { lat: KOSONSOY.lat + 0.001, lng: KOSONSOY.lng }; // ~110 m
const far = { lat: KOSONSOY.lat + 0.02, lng: KOSONSOY.lng };   // ~2.2 km
const now = () => new Date().toISOString();

async function newOrder(token) {
  const r = await t.json('/api/orders', { method: 'POST', body: validOrder(), ...(token ? { token } : {}) });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.order;
}
const assign = (orderId, courierId) => t.json(`/api/admin/orders/${orderId}/assign`, { method: 'POST', ...A(), body: { courierId } });
const current = tok => t.json('/api/courier/current', { token: tok });
const gps = (tok, p) => t.json('/api/courier/location', { method: 'POST', token: tok, body: { ...p, accuracy: 10, recordedAt: now() } });

test('tasdiqlanmagan kuryer buyurtma ham, GPS ham yubora olmaydi; unga biriktirib bo‘lmaydi', async () => {
  assert.equal((await t.api('/api/courier/current', { token: pending.token })).status, 403);
  assert.equal((await gps(pending.token, near)).status, 403);
  assert.equal((await t.api('/api/courier/me', { token: pending.token })).status, 200, 'o‘z profilini ko‘ra oladi');
  const o = await newOrder();
  assert.equal((await assign(o.id, pending.id)).status, 409);
});

test('oddiy foydalanuvchi va admin bo‘lmaganlar kuryer/admin API’ga kira olmaydi', async () => {
  assert.equal((await t.api('/api/courier/current', { token: customer.token })).status, 403);
  assert.equal((await t.api('/api/admin/orders', { token: c1.token })).status, 403);
  assert.equal((await t.api('/api/courier/current')).status, 401);
});

test('to‘liq jarayon: biriktirish → qabul → yo‘lga chiqish → yaqinlashish (avtomatik) → PIN → yetkazildi', async () => {
  const o = await newOrder(customer.token);
  const pin = (await t.json(`/api/orders/${o.publicId}`)).body.deliveryPin;
  assert.match(pin, /^\d{4}$/);

  const a = await assign(o.id, c1.id);
  assert.equal(a.status, 200, JSON.stringify(a.body));
  assert.equal(a.body.order.status, 'Kuryerga biriktirildi');

  // Taklif bosqichida kuryer mijoz telefonini ko'rmaydi
  let cur = (await current(c1.token)).body;
  assert.equal(cur.assignment.status, 'offered');
  assert.equal(cur.order.customerPhone, null);
  assert.equal(cur.order.location.lat, KOSONSOY.lat);

  // Qabul qilishdan oldin GPS qabul qilinmaydi
  assert.equal((await gps(c1.token, far)).body.tracking, false);

  assert.equal((await t.json(`/api/courier/assignments/${cur.assignment.id}/accept`, { method: 'POST', token: c1.token })).body.status, 'Kuryer qabul qildi');
  cur = (await current(c1.token)).body;
  assert.equal(cur.order.customerPhone, '+998901234567');

  // Qabul qilingan, lekin yo'lga chiqmagan: GPS yoziladi, mijoz hali ko'rmaydi
  assert.equal((await gps(c1.token, far)).body.accepted, 1);
  assert.equal((await t.json(`/api/orders/${o.publicId}`)).body.courierLocation, null);

  // PIN yo'lga chiqishdan oldin qabul qilinmaydi
  assert.equal((await t.api(`/api/courier/assignments/${cur.assignment.id}/deliver`, { method: 'POST', token: c1.token, body: { pin } })).status, 409);

  assert.equal((await t.json(`/api/courier/assignments/${cur.assignment.id}/depart`, { method: 'POST', token: c1.token })).body.status, 'Kuryer yo‘lga chiqdi');
  await gps(c1.token, far);
  let tr = (await t.json(`/api/orders/${o.publicId}`)).body;
  assert.equal(tr.status, 'Kuryer yo‘lga chiqdi');
  assert.ok(Math.abs(tr.courierLocation.lat - far.lat) < 1e-9, 'mijoz kuryerni xaritada ko‘radi');
  assert.equal(tr.courier.firstName, 'Ali');
  assert.equal(tr.courier.phone, undefined, 'mijozga kuryer telefoni ko‘rsatilmaydi');

  // 300 m dan yaqin → avtomatik "Yetkazilmoqda"
  assert.equal((await gps(c1.token, near)).body.status, 'Yetkazilmoqda');
  tr = (await t.json(`/api/orders/${o.publicId}`)).body;
  assert.equal(tr.status, 'Yetkazilmoqda');

  // Noto'g'ri PIN
  const wrong = await t.json(`/api/courier/assignments/${cur.assignment.id}/deliver`, { method: 'POST', token: c1.token, body: { pin: pin === '0000' ? '1111' : '0000' } });
  assert.equal(wrong.status, 400);
  assert.match(wrong.body.error, /Qolgan urinishlar: 4/);

  const ok = await t.json(`/api/courier/assignments/${cur.assignment.id}/deliver`, { method: 'POST', token: c1.token, body: { pin } });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(ok.body.status, 'Yetkazildi');
  assert.equal(ok.body.earning, 12000);

  // Yakunlangandan keyin: GPS to'xtaydi, mijozga joylashuv va PIN ko'rsatilmaydi
  assert.equal((await gps(c1.token, near)).body.tracking, false);
  tr = (await t.json(`/api/orders/${o.publicId}`)).body;
  assert.equal(tr.courierLocation, null);
  assert.equal(tr.deliveryPin, null);
  assert.equal((await current(c1.token)).body.assignment, null);

  // Mijoz tarixida yakunlangan buyurtma
  const hist = (await t.json('/api/me/orders', { token: customer.token })).body;
  assert.equal(hist.find(x => x.id === o.id).status, 'Yetkazildi');

  // Kuryer statistikasi: daromad hisoblangan
  const st = (await t.json('/api/courier/stats', { token: c1.token })).body;
  assert.equal(st.total.count, 1);
  assert.equal(st.total.earning, 12000);

  // Audit jurnali to'liq
  const det = (await t.json(`/api/admin/orders/${o.id}`, A())).body;
  assert.deepEqual(det.events.map(e => [e.event, e.toStatus]), [
    ['courier_assigned', 'Kuryerga biriktirildi'], ['courier_accepted', 'Kuryer qabul qildi'], ['status_changed', 'Kuryer yo‘lga chiqdi'],
    ['status_changed', 'Yetkazilmoqda'], ['pin_failed', null], ['delivered', 'Yetkazildi'],
  ]);
  assert.equal(det.deliveryPin, undefined, 'admin PIN ni ko‘rmaydi');
});

test('bitta kuryerga bir vaqtda faqat bitta faol buyurtma (API va DB darajasida)', async () => {
  const o1 = await newOrder(), o2 = await newOrder();
  assert.equal((await assign(o1.id, c2.id)).status, 200);
  const second = await assign(o2.id, c2.id);
  assert.equal(second.status, 409);
  assert.equal(second.body.code, 'COURIER_BUSY');
  // Bir vaqtda ikkita parallel biriktirish — faqat bittasi o'tadi
  const o3 = await newOrder(), o4 = await newOrder();
  await t.json(`/api/admin/orders/${o1.id}/unassign`, { method: 'POST', ...A() });
  const res = await Promise.all([assign(o3.id, c2.id), assign(o4.id, c2.id)]);
  assert.deepEqual(res.map(r => r.status).sort(), [200, 409]);
  const { rows } = await stack.su.query(`select count(*)::int n from public.delivery_assignments where courier_id = $1 and status in ('offered','accepted')`, [c2.id]);
  assert.equal(rows[0].n, 1);
});

test('kuryer boshqa kuryerning buyurtmasini ko‘ra/o‘zgartira olmaydi', async () => {
  const cur2 = (await current(c2.token)).body;
  assert.ok(cur2.assignment);
  for (const action of ['accept', 'reject', 'depart', 'arriving', 'deliver']) {
    const r = await t.api(`/api/courier/assignments/${cur2.assignment.id}/${action}`, { method: 'POST', token: c1.token, body: { pin: '0000' } });
    assert.equal(r.status, 404, action);
  }
});

test('rad etilsa buyurtma admin paneliga qaytadi va boshqa kuryerga berish mumkin', async () => {
  const cur2 = (await current(c2.token)).body;
  const r = await t.json(`/api/courier/assignments/${cur2.assignment.id}/reject`, { method: 'POST', token: c2.token, body: { reason: 'Uzoq' } });
  assert.equal(r.body.status, 'Qabul qilindi');
  const det = (await t.json(`/api/admin/orders/${cur2.order.id}`, A())).body;
  assert.equal(det.courierId, null);
  assert.equal(det.assignments.at(-1).status, 'rejected');
  assert.equal((await assign(cur2.order.id, c1.id)).status, 200);
  const notes = (await t.json('/api/admin/notifications', A())).body;
  assert.ok(notes.some(n => n.event === 'courier_rejected' && n.orderId === cur2.order.id));
});

test('admin bekor qilsa: biriktirish bekor, GPS to‘xtaydi, kuryerga xabar', async () => {
  const cur = (await current(c1.token)).body;
  await t.json(`/api/courier/assignments/${cur.assignment.id}/accept`, { method: 'POST', token: c1.token });
  assert.equal((await gps(c1.token, far)).body.tracking, true);
  const r = await t.json(`/api/admin/orders/${cur.order.id}`, { method: 'PATCH', ...A(), body: { status: 'Bekor qilindi' } });
  assert.equal(r.status, 200);
  assert.equal((await gps(c1.token, far)).body.tracking, false);
  assert.equal((await current(c1.token)).body.assignment, null);
  const n = (await t.json('/api/courier/notifications', { token: c1.token })).body;
  assert.ok(n.items.some(x => x.event === 'order_cancelled'));
  // Bekor qilingan buyurtma uchun daromad yo'q
  const st = (await t.json('/api/courier/stats', { token: c1.token })).body;
  assert.equal(st.total.earning, 12000);
});

test('admin kuryer bosqichlarini qo‘lda o‘rnata olmaydi; yakunlangan buyurtmani o‘zgartirib bo‘lmaydi', async () => {
  const o = await newOrder();
  for (const s of ['Kuryerga biriktirildi', 'Kuryer qabul qildi', 'Kuryer yo‘lga chiqdi', 'Yetkazilmoqda']) {
    assert.equal((await t.api(`/api/admin/orders/${o.id}`, { method: 'PATCH', ...A(), body: { status: s } })).status, 409, s);
  }
  await t.json(`/api/admin/orders/${o.id}`, { method: 'PATCH', ...A(), body: { status: 'Bekor qilindi' } });
  assert.equal((await t.api(`/api/admin/orders/${o.id}`, { method: 'PATCH', ...A(), body: { status: 'Tayyorlanmoqda' } })).status, 409);
});

test('PIN 5 marta xato kiritilsa bloklanadi; admin urinishlarni tiklay oladi', async () => {
  const o = await newOrder();
  await assign(o.id, c1.id);
  const cur = (await current(c1.token)).body;
  await t.json(`/api/courier/assignments/${cur.assignment.id}/accept`, { method: 'POST', token: c1.token });
  await t.json(`/api/courier/assignments/${cur.assignment.id}/depart`, { method: 'POST', token: c1.token });
  const pin = (await t.json(`/api/orders/${o.publicId}`)).body.deliveryPin;
  const bad = pin === '9999' ? '8888' : '9999';
  for (let i = 0; i < 5; i++) await t.api(`/api/courier/assignments/${cur.assignment.id}/deliver`, { method: 'POST', token: c1.token, body: { pin: bad } });
  const locked = await t.json(`/api/courier/assignments/${cur.assignment.id}/deliver`, { method: 'POST', token: c1.token, body: { pin } });
  assert.equal(locked.status, 423, 'to‘g‘ri PIN ham bloklangandan keyin qabul qilinmaydi');
  assert.equal((await t.api(`/api/admin/orders/${o.id}/reset-pin`, { method: 'POST', ...A() })).status, 200);
  assert.equal((await t.json(`/api/courier/assignments/${cur.assignment.id}/deliver`, { method: 'POST', token: c1.token, body: { pin } })).status, 200);
});

test('GPS validatsiyasi: noto‘g‘ri, juda eski, juda noaniq nuqtalar tashlanadi; to‘plam (offline) qabul qilinadi', async () => {
  const o = await newOrder();
  await assign(o.id, c2.id);
  const cur = (await current(c2.token)).body;
  await t.json(`/api/courier/assignments/${cur.assignment.id}/accept`, { method: 'POST', token: c2.token });
  const old = new Date(Date.now() - 60 * 60_000).toISOString();
  const r = await t.json('/api/courier/location', { method: 'POST', token: c2.token, body: { points: [
    { lat: 999, lng: 71 }, { ...far, recordedAt: old }, { ...far, accuracy: 5000, recordedAt: now() },
    { ...far, accuracy: 15, recordedAt: new Date(Date.now() - 20_000).toISOString() }, { ...far, accuracy: 12, recordedAt: now() },
  ] } });
  assert.equal(r.status, 200);
  assert.equal(r.body.accepted, 2);
  assert.equal((await t.api('/api/courier/location', { method: 'POST', token: c2.token, body: { points: [] } })).status, 400);
  // Offline bo'lish faol buyurtma paytida taqiqlanadi
  assert.equal((await t.api('/api/courier/me/online', { method: 'POST', token: c2.token, body: { online: false } })).status, 400);
});

test('admin jonli xaritasi faol buyurtma va kuryer joylashuvini ko‘radi; mijoz boshqa buyurtmani ko‘ra olmaydi', async () => {
  const live = (await t.json('/api/admin/live', A())).body;
  assert.ok(live.couriers.some(c => c.id === c2.id && c.location));
  assert.ok(live.orders.length >= 1);
  const other = await auth.user('boshqa@test.local');
  const hist = (await t.json('/api/me/orders', { token: other.token })).body;
  assert.equal(hist.length, 0);
});

test('kuryer daromadi admin belgilagan summa bo‘yicha; summa o‘zgarsa keyingi buyurtmaga qo‘llanadi', async () => {
  assert.equal((await t.json('/api/admin/settings', { method: 'PATCH', ...A(), body: { courierFee: 15000 } })).body.courierFee, 15000);
  const cur = (await current(c2.token)).body;
  await t.json(`/api/courier/assignments/${cur.assignment.id}/depart`, { method: 'POST', token: c2.token });
  const pin = (await stack.su.query('select delivery_pin from public.orders where id = $1', [cur.order.id])).rows[0].delivery_pin;
  const r = await t.json(`/api/courier/assignments/${cur.assignment.id}/deliver`, { method: 'POST', token: c2.token, body: { pin } });
  assert.equal(r.body.earning, 15000);
  const st = (await t.json('/api/admin/stats?days=30', A())).body;
  assert.ok(st.couriers.find(c => c.id === c1.id).earning === 24000);
  assert.ok(st.couriers.find(c => c.id === c2.id).earning === 15000);
});
