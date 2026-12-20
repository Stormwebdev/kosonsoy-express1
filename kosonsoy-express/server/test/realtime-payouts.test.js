// Admin real vaqt oqimi (SSE), jonli xarita (barcha kuryerlar, eskirgan GPS), kuryer hisob-kitobi (to'lovlar),
// Kosonsoy joylari va buyurtma timeline.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startStack, startApp, fakeAuth, makeAdmin, makeCourier, validOrder } from './helpers.js';
import { createPlaces } from '../services/places.js';

let stack, t, auth, admin, c1, c2;
before(async () => {
  stack = await startStack();
  auth = fakeAuth(stack.su);
  t = await startApp(stack, { auth });
  admin = await makeAdmin(stack, auth);
  c1 = await makeCourier(stack, auth, { phone: '+998901230001' });
  c2 = await makeCourier(stack, auth, { phone: '+998901230002' });
  await stack.su.query(`update public.app_settings set value = '10000' where key = 'courier_fee'`);
});
after(async () => { await t?.close(); await stack?.stop(); });
const A = () => ({ token: admin.token });

/** SSE oqimini ochadi va kelgan hodisalarni yig'adi. */
async function openStream(token) {
  const ctrl = new AbortController();
  const r = await fetch(t.base + '/api/admin/stream', { headers: { authorization: `Bearer ${token}` }, signal: ctrl.signal });
  const events = [];
  if (r.ok) (async () => {
    const reader = r.body.getReader(); const dec = new TextDecoder(); let buf = '';
    try { for (;;) { const { value, done } = await reader.read(); if (done) break; buf += dec.decode(value, { stream: true });
      let i; while ((i = buf.indexOf('\n\n')) >= 0) { const chunk = buf.slice(0, i); buf = buf.slice(i + 2);
        const data = chunk.split('\n').find(l => l.startsWith('data: ')); if (data) events.push(JSON.parse(data.slice(6))); } } } catch { /* yopildi */ }
  })();
  return { status: r.status, type: r.headers.get('content-type'), events, close: () => ctrl.abort() };
}
const waitFor = async (fn, ms = 3000) => { const end = Date.now() + ms; while (Date.now() < end) { if (fn()) return true; await new Promise(r => setTimeout(r, 30)); } return false; };

async function deliverOrder(courier) {
  const { body: { order } } = await t.json('/api/orders', { method: 'POST', body: validOrder() });
  await t.json(`/api/admin/orders/${order.id}/assign`, { method: 'POST', ...A(), body: { courierId: courier.id } });
  const cur = (await t.json('/api/courier/current', { token: courier.token })).body;
  for (const step of ['accept', 'depart']) await t.json(`/api/courier/assignments/${cur.assignment.id}/${step}`, { method: 'POST', token: courier.token });
  const pin = (await t.json(`/api/orders/${order.publicId}`)).body.deliveryPin;
  const r = await t.json(`/api/courier/assignments/${cur.assignment.id}/deliver`, { method: 'POST', token: courier.token, body: { pin } });
  assert.equal(r.status, 200);
  return order;
}

test('SSE: admin yangi buyurtmani real vaqtda oladi; admin bo‘lmaganlar ulana olmaydi', async () => {
  const bad = await openStream(c1.token);
  assert.equal(bad.status, 403);
  const s = await openStream(admin.token);
  try {
    assert.equal(s.status, 200);
    assert.match(s.type, /text\/event-stream/);
    const { body: { order } } = await t.json('/api/orders', { method: 'POST', body: validOrder() });
    assert.ok(await waitFor(() => s.events.some(e => e.type === 'order.created' && e.order.id === order.id)), 'order.created kelmadi');
    const ev = s.events.find(e => e.order.id === order.id);
    assert.equal(ev.order.status, 'Qabul qilindi');
    assert.equal(ev.order.phone, undefined, 'oqimda mijoz telefoni yuborilmaydi');
    await t.json(`/api/admin/orders/${order.id}`, { method: 'PATCH', ...A(), body: { status: 'Tayyorlanmoqda' } });
    assert.ok(await waitFor(() => s.events.some(e => e.type === 'order.updated' && e.order.id === order.id && e.order.status === 'Tayyorlanmoqda')));
  } finally { s.close(); }
});

test('jonli xarita: barcha tasdiqlangan kuryerlar (offline ham), bandlik va eskirgan GPS', async () => {
  await stack.su.query(`update public.couriers set last_lat = 41.25, last_lng = 71.54, last_location_at = now() - interval '10 minutes' where id = $1`, [c2.id]);
  const { body: { order } } = await t.json('/api/orders', { method: 'POST', body: validOrder() });
  await t.json(`/api/admin/orders/${order.id}/assign`, { method: 'POST', ...A(), body: { courierId: c1.id } });
  const live = (await t.json('/api/admin/live', A())).body;
  const k1 = live.couriers.find(c => c.id === c1.id), k2 = live.couriers.find(c => c.id === c2.id);
  assert.ok(k1 && k2, 'offline kuryerlar ham ko‘rinadi');
  assert.equal(k1.busy, true);
  assert.equal(k1.activeOrderId, order.id);
  assert.equal(k2.busy, false);
  assert.equal(k2.isOnline, false);
  assert.equal(k2.gpsStale, true, '10 daqiqalik GPS eskirgan deb belgilanadi');
  assert.ok(k2.gpsAgeSec >= 590);
  // Band kuryerga ikkinchi buyurtma berilmaydi (backend)
  const { body: { order: o2 } } = await t.json('/api/orders', { method: 'POST', body: validOrder() });
  assert.equal((await t.api(`/api/admin/orders/${o2.id}/assign`, { method: 'POST', ...A(), body: { courierId: c1.id } })).status, 409);
  await t.json(`/api/admin/orders/${order.id}/unassign`, { method: 'POST', ...A() });
});

test('daromad: faqat PIN bilan yetkazilganda, bir marta; to‘lov qoldiqdan oshmaydi; kuryer faqat o‘zinikini ko‘radi', async () => {
  const o1 = await deliverOrder(c1);
  await deliverOrder(c1);
  // Bekor qilingan buyurtma daromad bermaydi
  const { body: { order: oc } } = await t.json('/api/orders', { method: 'POST', body: validOrder() });
  await t.json(`/api/admin/orders/${oc.id}/assign`, { method: 'POST', ...A(), body: { courierId: c1.id } });
  await t.json(`/api/admin/orders/${oc.id}`, { method: 'PATCH', ...A(), body: { status: 'Bekor qilindi' } });

  let st = (await t.json('/api/courier/stats', { token: c1.token })).body;
  assert.equal(st.payoutsEnabled, true);
  assert.deepEqual([st.total.count, st.total.earning, st.paid, st.pending], [2, 20000, 0, 20000]);

  assert.equal((await t.api(`/api/admin/couriers/${c1.id}/payouts`, { method: 'POST', ...A(), body: { amount: 25000 } })).status, 400, 'qoldiqdan ortiq');
  assert.equal((await t.api(`/api/admin/couriers/${c1.id}/payouts`, { method: 'POST', ...A(), body: { amount: -5 } })).status, 400);
  assert.equal((await t.api(`/api/admin/couriers/${c1.id}/payouts`, { method: 'POST', token: c1.token, body: { amount: 100 } })).status, 403, 'kuryer o‘ziga to‘lov yoza olmaydi');
  const p = await t.json(`/api/admin/couriers/${c1.id}/payouts`, { method: 'POST', ...A(), body: { amount: 15000, note: 'Naqd, 1-hafta' } });
  assert.equal(p.status, 201);
  assert.equal(p.body.balance, 5000);

  st = (await t.json('/api/courier/stats', { token: c1.token })).body;
  assert.deepEqual([st.paid, st.pending, st.payouts.length, st.payouts[0].note], [15000, 5000, 1, 'Naqd, 1-hafta']);
  const st2 = (await t.json('/api/courier/stats', { token: c2.token })).body;
  assert.deepEqual([st2.total.earning, st2.paid, st2.payouts.length], [0, 0, 0], 'boshqa kuryer begona to‘lovni ko‘rmaydi');

  const sum = (await t.json('/api/admin/payouts', A())).body;
  const row = sum.couriers.find(c => c.courierId === c1.id);
  assert.deepEqual([row.delivered, row.earned, row.paid, row.balance], [2, 20000, 15000, 5000]);

  // DB: bitta buyurtma uchun ikkinchi "delivered" biriktirish yozilmaydi
  const { rows: [a] } = await stack.su.query(`select courier_id from public.delivery_assignments where order_id = $1 and status = 'delivered'`, [o1.id]);
  await assert.rejects(stack.su.query(`insert into public.delivery_assignments (order_id, courier_id, status, order_status_before, earning) values ($1, $2, 'delivered', 'Qabul qilindi', 10000)`, [o1.id, a.courier_id]), e => e.code === '23505');
  // To'lovlar jurnali o'zgarmas
  await assert.rejects(t.app.deps.pool.query('delete from public.courier_payouts'), e => e.code === '42501');
});

test('parallel to‘lovlar qoldiqni oshirib yubora olmaydi', async () => {
  const before = (await t.json(`/api/admin/couriers/${c1.id}/payouts`, A())).body.summary.balance; // 5000
  const res = await Promise.all([1, 2, 3].map(() => t.api(`/api/admin/couriers/${c1.id}/payouts`, { method: 'POST', ...A(), body: { amount: 3000 } })));
  assert.deepEqual(res.map(r => r.status).sort(), [201, 400, 400]);
  assert.equal((await t.json(`/api/admin/couriers/${c1.id}/payouts`, A())).body.summary.balance, before - 3000);
});

test('008 migratsiyasi bo‘lmasa: to‘lovlar o‘chiq (503), statistika ishlayveradi', async () => {
  await stack.su.query('alter table public.courier_payouts rename to courier_payouts_tmp');
  const t2 = await startApp(stack, { auth });
  try {
    assert.equal((await t2.json('/api/admin/payouts', A())).body.enabled, false);
    const r = await t2.json(`/api/admin/couriers/${c1.id}/payouts`, { method: 'POST', ...A(), body: { amount: 1000 } });
    assert.equal(r.status, 503);
    const st = (await t2.json('/api/courier/stats', { token: c1.token })).body;
    assert.equal(st.payoutsEnabled, false);
    assert.equal(st.total.earning, 20000);
  } finally { await t2.close(); await stack.su.query('alter table public.courier_payouts_tmp rename to courier_payouts'); }
});

test('timeline: kuzatuv javobida haqiqiy holatlar va vaqtlar (kim o‘zgartirgani yo‘q)', async () => {
  const { body: { order } } = await t.json('/api/orders', { method: 'POST', body: validOrder() });
  await t.json(`/api/admin/orders/${order.id}`, { method: 'PATCH', ...A(), body: { status: 'Tayyorlanmoqda' } });
  const tr = (await t.json(`/api/orders/${order.publicId}`)).body;
  assert.deepEqual(tr.timeline.map(x => x.status), ['Qabul qilindi', 'Tayyorlanmoqda']);
  assert.ok(tr.timeline.every(x => x.at && !('actorId' in x)));
});

test('joylar: /api/places ommaviy; Overpass javobidan faqat nomli, to‘g‘ri koordinatali joylar olinadi', async () => {
  const r = await t.json('/api/places');
  assert.equal(r.status, 200);
  assert.equal(r.body.places[0].name, 'Diydor Kafe');
  const fakeFetch = async () => ({ ok: true, json: async () => ({ elements: [
    { type: 'node', id: 1, lat: 41.25, lon: 71.54, tags: { amenity: 'cafe', name: 'Diydor Kafe', opening_hours: 'Mo-Su 08:00-23:00' } },
    { type: 'node', id: 1, lat: 41.25, lon: 71.54, tags: { amenity: 'cafe', name: 'Diydor Kafe' } },           // takror
    { type: 'way', id: 2, center: { lat: 41.26, lon: 71.55 }, tags: { shop: 'supermarket', name: 'Diydor market' } },
    { type: 'node', id: 3, lat: 41.27, lon: 71.56, tags: { amenity: 'pharmacy' } },                                // nomsiz
    { type: 'node', id: 4, tags: { amenity: 'restaurant', name: 'Koordinatasiz' } },                               // koordinatasiz
  ] }) });
  const svc = createPlaces({ bbox: { minLat: 41, minLng: 71, maxLat: 42, maxLng: 72 }, userAgent: 'test', fetchImpl: fakeFetch, logger: { error() {} } });
  const out = await svc.list();
  assert.deepEqual(out.places.map(x => [x.name, x.category]), [['Diydor Kafe', 'cafe'], ['Diydor market', 'supermarket']]);
  assert.equal(out.places[0].openingHours, 'Mo-Su 08:00-23:00');
  assert.match(out.source, /OpenStreetMap/);

  // Uzoq joylar (boshqa shahar / qo'shni davlat) va yaqin takrorlar chiqarib tashlanadi
  const far = async () => ({ ok: true, json: async () => ({ elements: [
    { type: 'node', id: 10, lat: 41.254, lon: 71.545, tags: { amenity: 'cafe', name: 'Lavash sentr' } },
    { type: 'node', id: 11, lat: 41.2541, lon: 71.5451, tags: { amenity: 'cafe', name: 'Lavash sentr', phone: '+998901112233' } },
    { type: 'node', id: 12, lat: 41.41, lon: 71.48, tags: { shop: 'supermarket', name: 'Кербен' } },
  ] }) });
  const only = (await createPlaces({ userAgent: 't', fetchImpl: far, snapshot: null, logger: { error() {} } }).list()).places;
  assert.deepEqual(only.map(x => [x.name, x.phone]), [['Lavash sentr', '+998901112233']]);

  // Asosiy server ishlamasa — zaxira server; hammasi ishlamasa — saqlangan haqiqiy nusxa
  const calls = [];
  const flaky = async url => { calls.push(new URL(url).host); if (calls.length === 1) throw new Error('fetch failed'); return far(); };
  assert.equal((await createPlaces({ userAgent: 't', fetchImpl: flaky, snapshot: null, logger: { error() {} } }).list()).places.length, 1);
  assert.equal(calls.length, 2);
  const down = async () => { throw new Error('down'); };
  const snap = await createPlaces({ userAgent: 't', fetchImpl: down, logger: { error() {} } }).list();
  assert.equal(snap.snapshot, true);
  assert.ok(snap.places.length >= 10 && snap.places.every(x => x.name && x.osmUrl.startsWith('https://www.openstreetmap.org/')));
  await assert.rejects(createPlaces({ userAgent: 't', fetchImpl: down, snapshot: null, logger: { error() {} } }).list());
});
