// Admin autentifikatsiyasi va audit jurnali uchun xavfsizlik testlari.
// Supabase o'rniga soxta verifyToken ishlatiladi (tarmoqqa chiqilmaydi).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../app.js';
import { createMemoryStore } from '../store/memory.js';

const ADMIN_KEY = 'test-admin-key-0123456789abcdef';
const ORIGIN = 'https://kosonsoy.example';
const IDS = {
  admin: '11111111-1111-4111-8111-111111111111',
  user: '22222222-2222-4222-8222-222222222222',
  inactive: '33333333-3333-4333-8333-333333333333',
  anon: '44444444-4444-4444-8444-444444444444',
};
// Haqiqiy JWT ko'rinishidagi (3 qismli) soxta tokenlar.
const tok = name => `eyJhbGciOiJFUzI1NiJ9.${Buffer.from(name).toString('base64url')}.c2lnbmF0dXJl`;
const TOKENS = {
  admin: tok('admin'), user: tok('user'), inactive: tok('inactive'), anon: tok('anon'),
  service: tok('service'), expired: tok('expired'), forged: tok('forged'),
};
const CLAIMS = {
  [TOKENS.admin]: { sub: IDS.admin, role: 'authenticated', email: 'admin@kosonsoy.example' },
  [TOKENS.user]: { sub: IDS.user, role: 'authenticated', email: 'user@kosonsoy.example' },
  [TOKENS.inactive]: { sub: IDS.inactive, role: 'authenticated' },
  [TOKENS.anon]: { sub: IDS.anon, role: 'authenticated', is_anonymous: true },
  [TOKENS.service]: { role: 'service_role' },
};
let verifyCalls = 0;
async function fakeVerify(jwt) {
  verifyCalls++;
  if (jwt === TOKENS.expired) throw new Error('AuthInvalidJwtError');
  const c = CLAIMS[jwt];
  if (!c) throw new Error('AuthInvalidJwtError');
  return c;
}

// Logga yozilgan hamma narsa (token/kalit oqib chiqmasligini tekshirish uchun).
const logs = [];
const logger = { error: (...a) => logs.push(a.join(' ')), warn: (...a) => logs.push(a.join(' ')), log: (...a) => logs.push(a.join(' ')) };

function makeStore() {
  const store = createMemoryStore({ staff: [
    { userId: IDS.admin, role: 'admin', isActive: true },
    { userId: IDS.inactive, role: 'admin', isActive: false },
  ] });
  let staffCalls = 0;
  const orig = store.getStaff.bind(store);
  store.getStaff = async id => { staffCalls++; return orig(id); };
  store.staffCalls = () => staffCalls;
  return store;
}

async function start(opts) {
  const app = createApp({ logger, limits: { orders: 1000, track: 1000, admin: 1000 }, allowedOrigins: [ORIGIN], ...opts });
  const server = await new Promise(r => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const api = (path, { body, headers = {}, ...o } = {}) => fetch(base + path, {
    ...o, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { server, api };
}
const bearer = t => ({ authorization: `Bearer ${t}` });
const order = { items: [{ id: 101, qty: 1 }], address: 'Kosonsoy tumani, sinov manzili', phone: '+998901234567', paymentMethod: 'cash' };

let store, srv, api;
before(async () => {
  store = makeStore();
  ({ server: srv, api } = await start({ store, adminKey: ADMIN_KEY, adminKeyFallback: true, verifyToken: fakeVerify }));
});
after(() => srv.close());

test('tokensiz va kalitsiz → 401', async () => {
  assert.equal((await api('/api/admin/orders')).status, 401);
  assert.equal((await api('/api/admin/me')).status, 401);
});

test('noto‘g‘ri Authorization formati → 401', async () => {
  for (const h of ['Basic abc', 'Bearer', 'Bearer ', 'bearer ' + TOKENS.admin, 'Bearer not-a-jwt', `Bearer ${TOKENS.admin} extra`]) {
    const r = await api('/api/admin/orders', { headers: { authorization: h } });
    assert.equal(r.status, 401, h);
  }
});

test('soxta yoki muddati o‘tgan token → 401', async () => {
  assert.equal((await api('/api/admin/orders', { headers: bearer(TOKENS.forged) })).status, 401);
  assert.equal((await api('/api/admin/orders', { headers: bearer(TOKENS.expired) })).status, 401);
});

test('token to‘g‘ri, lekin staff jadvalida yo‘q → 403', async () => {
  assert.equal((await api('/api/admin/orders', { headers: bearer(TOKENS.user) })).status, 403);
});

test('staff, lekin is_active=false → 403', async () => {
  assert.equal((await api('/api/admin/orders', { headers: bearer(TOKENS.inactive) })).status, 403);
});

test('anonim foydalanuvchi → 403', async () => {
  assert.equal((await api('/api/admin/orders', { headers: bearer(TOKENS.anon) })).status, 403);
});

test('service_role yoki sub’siz token admin sifatida qabul qilinmaydi → 403', async () => {
  assert.equal((await api('/api/admin/orders', { headers: bearer(TOKENS.service) })).status, 403);
});

test('faol admin → 200; /api/admin/me token qaytarmaydi', async () => {
  assert.equal((await api('/api/admin/orders', { headers: bearer(TOKENS.admin) })).status, 200);
  const r = await api('/api/admin/me', { headers: bearer(TOKENS.admin) });
  assert.equal(r.status, 200);
  const me = await r.json();
  assert.deepEqual(me, { authType: 'admin', userId: IDS.admin, email: 'admin@kosonsoy.example', role: 'admin' });
  assert.ok(!JSON.stringify(me).includes(TOKENS.admin));
});

test('Bearer berilgan bo‘lsa, zaxira kalitga o‘tilmaydi (yaroqsiz token + to‘g‘ri kalit → 401)', async () => {
  const r = await api('/api/admin/orders', { headers: { ...bearer(TOKENS.forged), 'x-admin-key': ADMIN_KEY } });
  assert.equal(r.status, 401);
});

test('ADMIN_KEY zaxirasi yoqilgan: to‘g‘ri kalit → 200, noto‘g‘ri → 401', async () => {
  const ok = await api('/api/admin/me', { headers: { 'x-admin-key': ADMIN_KEY } });
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).authType, 'admin_key');
  assert.equal((await api('/api/admin/me', { headers: { 'x-admin-key': ADMIN_KEY + 'x' } })).status, 401);
});

test('ADMIN_KEY zaxirasi o‘chirilgan: to‘g‘ri kalit ham → 401, email-token ishlaydi', async () => {
  const { server, api: api2 } = await start({ store: makeStore(), adminKey: ADMIN_KEY, adminKeyFallback: false, verifyToken: fakeVerify });
  try {
    assert.equal((await api2('/api/admin/orders', { headers: { 'x-admin-key': ADMIN_KEY } })).status, 401);
    assert.equal((await api2('/api/admin/orders', { headers: bearer(TOKENS.admin) })).status, 200);
  } finally { server.close(); }
});

test('verifyToken sozlanmagan (faqat kalit rejimi): Bearer → 503, kalit → 200', async () => {
  const { server, api: api2 } = await start({ store: makeStore(), adminKey: ADMIN_KEY, adminKeyFallback: true, verifyToken: null });
  try {
    assert.equal((await api2('/api/admin/orders', { headers: bearer(TOKENS.admin) })).status, 503);
    assert.equal((await api2('/api/admin/orders', { headers: { 'x-admin-key': ADMIN_KEY } })).status, 200);
  } finally { server.close(); }
});

test('hech qanday kirish usuli bo‘lmasa, ilova yaratilmaydi', () => {
  assert.throws(() => createApp({ store: makeStore(), adminKey: undefined, verifyToken: null }));
  assert.throws(() => createApp({ store: makeStore(), adminKey: ADMIN_KEY, adminKeyFallback: false, verifyToken: null }));
});

test('CORS: Authorization headeri faqat ruxsat etilgan domendan', async () => {
  const pre = await api('/api/admin/orders', { method: 'OPTIONS', headers: { origin: ORIGIN, 'access-control-request-method': 'GET', 'access-control-request-headers': 'authorization' } });
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get('access-control-allow-origin'), ORIGIN);
  assert.match(pre.headers.get('access-control-allow-headers'), /authorization/);
  const bad = await api('/api/admin/orders', { method: 'OPTIONS', headers: { origin: 'https://evil.example', 'access-control-request-method': 'GET', 'access-control-request-headers': 'authorization' } });
  assert.equal(bad.headers.get('access-control-allow-origin'), null);
});

test('staff natijasi keshlanadi (ketma-ket so‘rovlarda bazaga bir marta)', async () => {
  const s = makeStore();
  const { server, api: api2 } = await start({ store: s, adminKey: ADMIN_KEY, verifyToken: fakeVerify });
  try {
    for (let i = 0; i < 3; i++) assert.equal((await api2('/api/admin/orders', { headers: bearer(TOKENS.admin) })).status, 200);
    assert.equal(s.staffCalls(), 1);
  } finally { server.close(); }
});

test('staff jadvalini o‘qib bo‘lmasa → 500 (admin deb qabul qilinmaydi)', async () => {
  const s = makeStore();
  s.getStaff = async () => { throw new Error('Supabase staff select xatosi: relation does not exist'); };
  const { server, api: api2 } = await start({ store: s, adminKey: ADMIN_KEY, verifyToken: fakeVerify });
  try {
    assert.equal((await api2('/api/admin/orders', { headers: bearer(TOKENS.admin) })).status, 500);
  } finally { server.close(); }
});

test('holat o‘zgarishi audit jurnaliga admin ID’si bilan yoziladi', async () => {
  const { order: o } = await (await api('/api/orders', { method: 'POST', body: order })).json();
  const r = await api(`/api/admin/orders/${o.id}`, { method: 'PATCH', headers: bearer(TOKENS.admin), body: { status: 'Tayyorlanmoqda' } });
  assert.equal(r.status, 200);
  const r2 = await api(`/api/admin/orders/${o.id}`, { method: 'PATCH', headers: { 'x-admin-key': ADMIN_KEY }, body: { status: 'Yetkazildi' } });
  assert.equal(r2.status, 200);
  const ev = store.listOrderEvents().filter(e => e.orderId === o.id);
  assert.deepEqual(ev.map(e => [e.actorType, e.actorId, e.event, e.fromStatus, e.toStatus]), [
    ['admin', IDS.admin, 'status_changed', 'Qabul qilindi', 'Tayyorlanmoqda'],
    ['admin_key', null, 'status_changed', 'Tayyorlanmoqda', 'Yetkazildi'],
  ]);
});

test('audit yozuvi xato bersa ham holat o‘zgarishi saqlanadi', async () => {
  const s = makeStore();
  s.insertOrderEvent = async () => { throw new Error('order_events insert xatosi'); };
  const { server, api: api2 } = await start({ store: s, adminKey: ADMIN_KEY, verifyToken: fakeVerify });
  try {
    const { order: o } = await (await api2('/api/orders', { method: 'POST', body: order })).json();
    const r = await api2(`/api/admin/orders/${o.id}`, { method: 'PATCH', headers: bearer(TOKENS.admin), body: { status: 'Bekor qilindi' } });
    assert.equal(r.status, 200);
    assert.equal((await r.json()).order.status, 'Bekor qilindi');
    assert.ok(logs.some(l => l.includes('[audit]')));
  } finally { server.close(); }
});

test('mavjud bo‘lmagan buyurtma → 404 va audit yozilmaydi', async () => {
  const n = store.listOrderEvents().length;
  const r = await api('/api/admin/orders/KE-ZZZZZZZ', { method: 'PATCH', headers: bearer(TOKENS.admin), body: { status: 'Yetkazildi' } });
  assert.equal(r.status, 404);
  assert.equal(store.listOrderEvents().length, n);
});

test('mijoz API’si autentifikatsiyasiz ishlashda davom etadi', async () => {
  const r = await api('/api/orders', { method: 'POST', body: order });
  assert.equal(r.status, 201);
  const { order: o } = await r.json();
  assert.equal((await api('/api/orders/' + o.publicId)).status, 200);
});

test('loglarda token yoki admin kaliti yo‘q', () => {
  assert.ok(verifyCalls > 0 && logs.length > 0, 'test loglar hosil qilishi kerak edi');
  const all = logs.join('\n');
  for (const t of Object.values(TOKENS)) assert.ok(!all.includes(t), 'logda token bor');
  for (const t of Object.values(TOKENS)) assert.ok(!all.includes(t.split('.')[1]), 'logda token qismi bor');
  assert.ok(!all.includes(ADMIN_KEY), 'logda ADMIN_KEY bor');
});

test('haqiqiy Supabase verifier soxta tokenni rad etadi va xato matnida token yo‘q', async () => {
  const { createSupabaseVerifier } = await import('../auth.js');
  const verify = createSupabaseVerifier({ url: 'http://127.0.0.1:9', key: 'test-dummy-server-key-not-real' });
  const forgedHs = `${Buffer.from('{"alg":"HS256","typ":"JWT"}').toString('base64url')}.${Buffer.from(`{"sub":"${IDS.admin}","role":"authenticated","exp":9999999999}`).toString('base64url')}.Zm9yZ2Vk`;
  const forgedEs = `${Buffer.from('{"alg":"ES256","kid":"nope","typ":"JWT"}').toString('base64url')}.${Buffer.from(`{"sub":"${IDS.admin}","role":"authenticated","exp":9999999999}`).toString('base64url')}.Zm9yZ2Vk`;
  const expired = `${Buffer.from('{"alg":"ES256","kid":"nope","typ":"JWT"}').toString('base64url')}.${Buffer.from(`{"sub":"${IDS.admin}","role":"authenticated","exp":1000}`).toString('base64url')}.Zm9yZ2Vk`;
  for (const t of [forgedHs, forgedEs, expired, 'garbage']) {
    await assert.rejects(verify(t), e => !String(e.message).includes(t) && !String(e.stack).includes(t.split('.')[1] || t));
  }
});
