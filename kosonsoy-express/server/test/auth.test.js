// Admin autentifikatsiyasi va audit jurnali uchun xavfsizlik testlari (1-bosqich, endi haqiqiy PostgreSQL ustida).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { createApp } from '../app.js';
import { createAuth, createSupabaseVerifier } from '../auth.js';
import { startStack, startApp, fakeAuth, makeAdmin, quietLogger, ADMIN_KEY, ORIGIN, validOrder } from './helpers.js';

let stack, t, auth, adminU, plainU, inactiveU, anonU, logger;
const T = {};
before(async () => {
  stack = await startStack();
  auth = fakeAuth(stack.su);
  logger = quietLogger();
  t = await startApp(stack, { auth, logger });
  adminU = await makeAdmin(stack, auth);
  plainU = await auth.user('user@kosonsoy.example');
  inactiveU = await auth.user('inactive@kosonsoy.example');
  await stack.su.query(`insert into public.staff (user_id, role, is_active) values ($1, 'admin', false)`, [inactiveU.id]);
  anonU = await auth.user('anon@kosonsoy.example', { is_anonymous: true });
  T.service = auth.token({ role: 'service_role' });
  T.forged = 'eyJhbGciOiJFUzI1NiJ9.eyJzdWIiOiJ4In0.Zm9yZ2Vk';
});
after(async () => { await t?.close(); await stack?.stop(); });

const bearer = tok => ({ authorization: `Bearer ${tok}` });
const order = validOrder();

test('tokensiz va kalitsiz → 401', async () => {
  assert.equal((await t.api('/api/admin/orders')).status, 401);
  assert.equal((await t.api('/api/admin/me')).status, 401);
});

test('noto‘g‘ri Authorization formati → 401', async () => {
  for (const h of ['Basic abc', 'Bearer', 'Bearer ', 'bearer ' + adminU.token, 'Bearer not-a-jwt', `Bearer ${adminU.token} extra`]) {
    assert.equal((await t.api('/api/admin/orders', { headers: { authorization: h } })).status, 401, h);
  }
});

test('soxta yoki muddati o‘tgan token → 401', async () => {
  assert.equal((await t.api('/api/admin/orders', { headers: bearer(T.forged) })).status, 401);
});

test('token to‘g‘ri, lekin staff jadvalida yo‘q → 403', async () => {
  assert.equal((await t.api('/api/admin/orders', { headers: bearer(plainU.token) })).status, 403);
});

test('staff, lekin is_active=false → 403', async () => {
  assert.equal((await t.api('/api/admin/orders', { headers: bearer(inactiveU.token) })).status, 403);
});

test('anonim foydalanuvchi → 403', async () => {
  assert.equal((await t.api('/api/admin/orders', { headers: bearer(anonU.token) })).status, 403);
});

test('service_role yoki sub’siz token admin sifatida qabul qilinmaydi → 403', async () => {
  assert.equal((await t.api('/api/admin/orders', { headers: bearer(T.service) })).status, 403);
});

test('faol admin → 200; /api/admin/me token qaytarmaydi', async () => {
  assert.equal((await t.api('/api/admin/orders', { headers: bearer(adminU.token) })).status, 200);
  const r = await t.json('/api/admin/me', { headers: bearer(adminU.token) });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { authType: 'admin', userId: adminU.id, email: adminU.email, role: 'admin' });
  assert.ok(!JSON.stringify(r.body).includes(adminU.token));
});

test('Bearer berilgan bo‘lsa, zaxira kalitga o‘tilmaydi (yaroqsiz token + to‘g‘ri kalit → 401)', async () => {
  assert.equal((await t.api('/api/admin/orders', { headers: { ...bearer(T.forged), 'x-admin-key': ADMIN_KEY } })).status, 401);
});

test('ADMIN_KEY zaxirasi yoqilgan: to‘g‘ri kalit → 200, noto‘g‘ri → 401', async () => {
  const ok = await t.json('/api/admin/me', { headers: { 'x-admin-key': ADMIN_KEY } });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.authType, 'admin_key');
  assert.equal((await t.api('/api/admin/me', { headers: { 'x-admin-key': ADMIN_KEY + 'x' } })).status, 401);
});

test('ADMIN_KEY zaxirasi o‘chirilgan: to‘g‘ri kalit ham → 401, email-token ishlaydi', async () => {
  const t2 = await startApp(stack, { auth, adminKeyFallback: false });
  try {
    assert.equal((await t2.api('/api/admin/orders', { headers: { 'x-admin-key': ADMIN_KEY } })).status, 401);
    assert.equal((await t2.api('/api/admin/orders', { headers: bearer(adminU.token) })).status, 200);
  } finally { await t2.close(); }
});

test('verifyToken sozlanmagan (faqat kalit rejimi): Bearer → 503, kalit → 200', async () => {
  const t2 = await startApp(stack, { auth, verifyToken: null });
  try {
    assert.equal((await t2.api('/api/admin/orders', { headers: bearer(adminU.token) })).status, 503);
    assert.equal((await t2.api('/api/admin/orders', { headers: { 'x-admin-key': ADMIN_KEY } })).status, 200);
  } finally { await t2.close(); }
});

test('hech qanday kirish usuli bo‘lmasa, ilova yaratilmaydi', () => {
  assert.throws(() => createApp({ pool: stack.pool, adminKey: undefined, verifyToken: null }));
  assert.throws(() => createApp({ pool: stack.pool, adminKey: ADMIN_KEY, adminKeyFallback: false, verifyToken: null }));
});

test('CORS: Authorization headeri faqat ruxsat etilgan domendan', async () => {
  const pre = await t.api('/api/admin/orders', { method: 'OPTIONS', headers: { origin: ORIGIN, 'access-control-request-method': 'GET', 'access-control-request-headers': 'authorization' } });
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get('access-control-allow-origin'), ORIGIN);
  assert.match(pre.headers.get('access-control-allow-headers'), /authorization/);
  const bad = await t.api('/api/admin/orders', { method: 'OPTIONS', headers: { origin: 'https://evil.example', 'access-control-request-method': 'GET', 'access-control-request-headers': 'authorization' } });
  assert.equal(bad.headers.get('access-control-allow-origin'), null);
});

/** createAuth'ni kichik ilovada sinash (bazani chetlab, chaqiruvlar sonini o'lchash uchun). */
async function miniAuthApp(getStaff) {
  const a = createAuth({ verifyToken: auth.verifyToken, getStaff, adminKey: ADMIN_KEY, keyFallback: true, logger: quietLogger() });
  const app = express();
  app.get('/x', a.requireAdmin, (req, res) => res.json({ ok: true }));
  app.use((err, req, res, next) => res.status(500).json({ error: 'x' })); // eslint-disable-line no-unused-vars
  const s = await new Promise(r => { const x = app.listen(0, '127.0.0.1', () => r(x)); });
  return { url: `http://127.0.0.1:${s.address().port}/x`, close: () => s.close() };
}

test('staff natijasi keshlanadi (ketma-ket so‘rovlarda bazaga bir marta)', async () => {
  let calls = 0;
  const m = await miniAuthApp(async () => { calls++; return { role: 'admin', isActive: true }; });
  try {
    for (let i = 0; i < 3; i++) assert.equal((await fetch(m.url, { headers: bearer(adminU.token) })).status, 200);
    assert.equal(calls, 1);
  } finally { m.close(); }
});

test('staff jadvalini o‘qib bo‘lmasa → 500 (admin deb qabul qilinmaydi)', async () => {
  const m = await miniAuthApp(async () => { throw new Error('relation does not exist'); });
  try { assert.equal((await fetch(m.url, { headers: bearer(adminU.token) })).status, 500); } finally { m.close(); }
});

test('holat o‘zgarishi audit jurnaliga admin ID’si bilan yoziladi', async () => {
  const { body: { order: o } } = await t.json('/api/orders', { method: 'POST', body: order });
  assert.equal((await t.api(`/api/admin/orders/${o.id}`, { method: 'PATCH', headers: bearer(adminU.token), body: { status: 'Tayyorlanmoqda' } })).status, 200);
  assert.equal((await t.api(`/api/admin/orders/${o.id}`, { method: 'PATCH', headers: { 'x-admin-key': ADMIN_KEY }, body: { status: 'Bekor qilindi' } })).status, 200);
  const { rows } = await stack.su.query(`select actor_type, actor_id, event, from_status, to_status from public.order_events where order_id = $1 and event = 'status_changed' order by id`, [o.id]);
  assert.deepEqual(rows.map(e => [e.actor_type, e.actor_id, e.event, e.from_status, e.to_status]), [
    ['admin', adminU.id, 'status_changed', 'Qabul qilindi', 'Tayyorlanmoqda'],
    ['admin_key', null, 'status_changed', 'Tayyorlanmoqda', 'Bekor qilindi'],
  ]);
});

test('holat o‘zgarishi va audit yozuvi bitta tranzaksiyada (audit yozilmasa, holat ham o‘zgarmaydi)', async () => {
  const { body: { order: o } } = await t.json('/api/orders', { method: 'POST', body: order });
  // Audit jadvaliga yozishni vaqtincha taqiqlaymiz → holat o'zgarishi ham bekor bo'lishi kerak (yarim yozuv qolmaydi)
  await stack.su.query('revoke insert on public.order_events from kosonsoy_api');
  try {
    assert.equal((await t.api(`/api/admin/orders/${o.id}`, { method: 'PATCH', headers: bearer(adminU.token), body: { status: 'Tayyorlanmoqda' } })).status, 500);
    const { rows: [x] } = await stack.su.query('select status from public.orders where id = $1', [o.id]);
    assert.equal(x.status, 'Qabul qilindi');
  } finally { await stack.su.query('grant insert on public.order_events to kosonsoy_api'); }
});

test('mavjud bo‘lmagan buyurtma → 404 va audit yozilmaydi', async () => {
  const n = (await stack.su.query('select count(*)::int n from public.order_events')).rows[0].n;
  assert.equal((await t.api('/api/admin/orders/KE-ZZZZZZZ', { method: 'PATCH', headers: bearer(adminU.token), body: { status: 'Bekor qilindi' } })).status, 404);
  assert.equal((await stack.su.query('select count(*)::int n from public.order_events')).rows[0].n, n);
});

test('mijoz API’si autentifikatsiyasiz ishlashda davom etadi', async () => {
  const r = await t.json('/api/orders', { method: 'POST', body: order });
  assert.equal(r.status, 201);
  assert.equal((await t.api('/api/orders/' + r.body.order.publicId)).status, 200);
});

test('loglarda token yoki admin kaliti yo‘q', () => {
  assert.ok(logger.logs.length > 0, 'test loglar hosil qilishi kerak edi');
  const all = logger.logs.join('\n');
  for (const tok of [...auth.tokens.keys(), T.forged]) {
    assert.ok(!all.includes(tok), 'logda token bor');
    assert.ok(!all.includes(tok.split('.')[1]), 'logda token qismi bor');
  }
  assert.ok(!all.includes(ADMIN_KEY), 'logda ADMIN_KEY bor');
});

test('haqiqiy Supabase verifier soxta tokenni rad etadi va xato matnida token yo‘q', async () => {
  const verify = createSupabaseVerifier({ url: 'http://127.0.0.1:9', key: 'test-dummy-server-key-not-real' });
  const enc = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  const forgedHs = `${enc({ alg: 'HS256', typ: 'JWT' })}.${enc({ sub: adminU.id, role: 'authenticated', exp: 9999999999 })}.Zm9yZ2Vk`;
  const forgedEs = `${enc({ alg: 'ES256', kid: 'nope', typ: 'JWT' })}.${enc({ sub: adminU.id, role: 'authenticated', exp: 9999999999 })}.Zm9yZ2Vk`;
  const expired = `${enc({ alg: 'ES256', kid: 'nope', typ: 'JWT' })}.${enc({ sub: adminU.id, role: 'authenticated', exp: 1000 })}.Zm9yZ2Vk`;
  for (const tok of [forgedHs, forgedEs, expired, 'garbage']) {
    await assert.rejects(verify(tok), e => !String(e.message).includes(tok) && !String(e.stack).includes(tok.split('.')[1] || tok));
  }
});
