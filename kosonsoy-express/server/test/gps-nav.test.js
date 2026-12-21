// Kuryer GPS (online/offline, holat, admin oqimi), ichki navigatsiya yo'li va xabardan buyurtmaga o'tish.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startStack, startApp, fakeAuth, makeAdmin, makeCourier, validOrder, KOSONSOY } from './helpers.js';
import { createRouter } from '../services/routing.js';
import { progress } from '../../src/courier/route.js';

let stack, t, auth, admin, c1, c2, customer;
before(async () => {
  stack = await startStack();
  auth = fakeAuth(stack.su);
  t = await startApp(stack, { auth });
  // Test tashqi yo'l xizmatiga murojaat qilmaydi
  t.app.deps.router.route = async (from, to) => ({ source: 'osrm', distanceM: 1, durationS: 1, geometry: [[from.lat, from.lng], [to.lat, to.lng]], steps: [] });
  admin = await makeAdmin(stack, auth);
  c1 = await makeCourier(stack, auth, { phone: '+998901110001' });
  c2 = await makeCourier(stack, auth, { phone: '+998901110002' });
  customer = await auth.user('mijoz@test.local');
});
after(async () => { await t?.close(); await stack?.stop(); });

const post = (path, token, body) => t.json(path, { method: 'POST', token, body });
const point = (dLat = 0) => ({ lat: KOSONSOY.lat + dLat, lng: KOSONSOY.lng, accuracy: 10, recordedAt: new Date().toISOString() });
const live = async id => (await t.json('/api/admin/live', { token: admin.token })).body.couriers.find(c => c.id === id);
const history = async id => (await stack.su.query('select count(*)::int n from public.courier_locations where courier_id = $1', [id])).rows[0].n;

test('online kuryer: buyurtmasiz faqat oxirgi nuqta saqlanadi (tarixsiz); offline — hech narsa', async () => {
  assert.equal((await post('/api/courier/location', c1.token, point())).body.live, false);
  assert.equal((await live(c1.id)).location, null, 'offline kuryer joylashuvi saqlanmaydi');

  await post('/api/courier/me/online', c1.token, { online: true });
  const r = await post('/api/courier/location', c1.token, point(0.01));
  assert.deepEqual([r.status, r.body.live, r.body.tracking], [200, true, false]);
  const k = await live(c1.id);
  assert.ok(Math.abs(k.location.lat - (KOSONSOY.lat + 0.01)) < 1e-9);
  assert.equal(k.gpsState, 'active');
  assert.equal(await history(c1.id), 0, 'bo‘sh paytda harakat tarixi yozilmaydi');

  // Kechikkan eski nuqta yangisini almashtirmaydi
  await post('/api/courier/location', c1.token, { ...point(0.05), recordedAt: new Date(Date.now() - 60_000).toISOString() });
  assert.ok(Math.abs((await live(c1.id)).location.lat - (KOSONSOY.lat + 0.01)) < 1e-9);

  await post('/api/courier/me/online', c1.token, { online: false });
  await post('/api/courier/location', c1.token, point(0.03));
  assert.ok(Math.abs((await live(c1.id)).location.lat - (KOSONSOY.lat + 0.01)) < 1e-9, 'offline bo‘lgach yangilanmaydi');
  assert.equal((await live(c1.id)).gpsState, 'off');
});

test('GPS holati: ruxsat yo‘q / o‘chirilgan admin‘ga aniq ko‘rinadi; begona yubora olmaydi', async () => {
  await post('/api/courier/me/online', c2.token, { online: true });
  assert.equal((await live(c2.id)).gpsState, 'off', 'hech narsa yuborilmagan');
  await post('/api/courier/gps-state', c2.token, { state: 'denied' });
  assert.equal((await live(c2.id)).gpsState, 'denied');
  await post('/api/courier/gps-state', c2.token, { state: 'on' });
  assert.equal((await live(c2.id)).gpsState, 'no_signal', '“yoqilgan”, lekin nuqta kelmagan — faol deb ko‘rsatilmaydi');
  await post('/api/courier/location', c2.token, point());
  assert.equal((await live(c2.id)).gpsState, 'active');
  assert.equal((await post('/api/courier/gps-state', c2.token, { state: 'xato' })).status, 400);
  assert.equal((await post('/api/courier/gps-state', customer.token, { state: 'on' })).status, 403);
  assert.equal((await post('/api/courier/location', undefined, point())).status, 401);
});

test('admin oqimi: kuryer nuqtasi darhol keladi', async () => {
  const ctrl = new AbortController();
  const r = await fetch(t.base + '/api/admin/stream', { headers: { authorization: `Bearer ${admin.token}` }, signal: ctrl.signal });
  const reader = r.body.getReader(), dec = new TextDecoder();
  await reader.read();
  await post('/api/courier/location', c2.token, point(0.02));
  let buf = '';
  while (!buf.includes('courier.gps')) buf += dec.decode((await reader.read()).value);
  ctrl.abort();
  const ev = JSON.parse(buf.split('\n').find(l => l.startsWith('data: ')).slice(6));
  assert.equal(ev.courier.id, c2.id);
  assert.ok(Math.abs(ev.courier.location.lat - (KOSONSOY.lat + 0.02)) < 1e-9);
  assert.equal((await fetch(t.base + '/api/admin/stream', { headers: { authorization: `Bearer ${c2.token}` } })).status, 403);
});

test('buyurtma davomida to‘liq kuzatuv, tugagach tarix yozilmaydi; yo‘nalish faqat o‘z buyurtmasiga; xabar buyurtmaga olib boradi', async () => {
  const { order } = (await t.json('/api/orders', { method: 'POST', token: customer.token, body: validOrder() })).body;
  await post(`/api/admin/orders/${order.id}/assign`, admin.token, { courierId: c2.id });
  const { assignment } = (await t.json('/api/courier/current', { token: c2.token })).body;
  const base = `/api/courier/assignments/${assignment.id}`;

  const route = await t.json(`${base}/route?lat=41.27&lng=71.55`, { token: c2.token });
  assert.equal(route.status, 200);
  assert.deepEqual(route.body.geometry, [[41.27, 71.55], [KOSONSOY.lat, KOSONSOY.lng]]);
  assert.equal((await t.api(`${base}/route?lat=41.27&lng=71.55`, { token: c1.token })).status, 404, 'boshqa kuryer yo‘lni (manzilni) ko‘ra olmaydi');
  assert.equal((await t.api(`${base}/route`, { token: c2.token })).status, 400);

  await post(`${base}/accept`, c2.token);
  assert.equal((await post('/api/courier/location', c2.token, point(0.02))).body.tracking, true);
  assert.equal(await history(c2.id), 1);
  await post(`${base}/depart`, c2.token);
  await post(`${base}/deliver`, c2.token, { pin: order.deliveryPin });
  const after = await post('/api/courier/location', c2.token, point(0.01));
  assert.deepEqual([after.body.tracking, after.body.live], [false, true]);
  assert.equal(await history(c2.id), 1, 'buyurtma tugagach tarix yozilmaydi');
  assert.equal((await t.json(`/api/orders/${order.publicId}`)).body.courierLocation, null, 'mijoz endi ko‘rmaydi');
  assert.equal((await t.api(`${base}/route?lat=41.27&lng=71.55`, { token: c2.token })).status, 404);

  const n = (await t.json('/api/me/notifications', { token: customer.token })).body;
  assert.ok(n.items.some(x => x.publicId === order.publicId && x.body.includes('yetkazib berildi') && x.read === false));
  // Push havolasi aynan shu buyurtmani ochadi
  await stack.su.query(`insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values ($1, 'https://push.test/1', 'k', 'a')`, [customer.id]);
  await t.notifier.processPending({ limit: 100 });
  assert.ok(t.sent.push.some(p => p.url === `/?order=${order.publicId}`));
});

test('yo‘nalish xizmati: OSRM javobi o‘giriladi, xatoda to‘g‘ri chiziq; tashqariga faqat koordinata ketadi', async () => {
  const urls = [];
  const osrm = { routes: [{ distance: 1500, duration: 200, geometry: { coordinates: [[71.55, 41.27], [71.5458, 41.2565]] }, legs: [{ steps: [{ name: 'Navoiy', maneuver: { type: 'turn', modifier: 'left', location: [71.55, 41.26] } }] }] }] };
  const ok = createRouter({ userAgent: 'x', logger: { warn() {} }, fetchImpl: async u => { urls.push(u); return { ok: true, json: async () => osrm }; } });
  const a = { lat: 41.27, lng: 71.55 }, b = KOSONSOY;
  const r = await ok.route(a, b, 'car');
  assert.deepEqual([r.source, r.distanceM, r.durationS, r.steps[0].text, r.steps[0].street], ['osrm', 1500, 200, 'Chapga buriling', 'Navoiy']);
  await ok.route(a, b, 'car');
  assert.equal(urls.length, 1, 'takroriy so‘rov keshdan');
  assert.match(urls[0], /\/route\/v1\/driving\/71\.55000,41\.27000;71\.54580,41\.25650\?/);
  assert.ok((await ok.route(a, b, 'foot')).durationS > 900, 'piyoda vaqti avtomobilnikidan farq qiladi');
  const bad = createRouter({ userAgent: 'x', logger: { warn() {} }, fetchImpl: async () => { throw new Error('tarmoq'); } });
  const s = await bad.route(a, b, 'car');
  assert.equal(s.source, 'straight');
  assert.ok(s.distanceM > 1500 && s.distanceM < 2500);
});

test('yo‘l bo‘ylab siljish: qolgan masofa kamayadi, yo‘ldan chiqish aniqlanadi', () => {
  const g = [[41.25, 71.54], [41.26, 71.54], [41.26, 71.56]];
  const start = progress(g, { lat: 41.25, lng: 71.54 }), mid = progress(g, { lat: 41.26, lng: 71.55 }), away = progress(g, { lat: 41.25, lng: 71.56 });
  assert.ok(start.off < 1 && Math.abs(start.remaining - start.total) < 1);
  assert.ok(mid.off < 1 && mid.remaining < start.remaining / 2);
  assert.ok(away.off > 1000);
});
