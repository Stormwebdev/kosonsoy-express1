// Mobil ilovalar push'i: token ro'yxati, ilova bo'yicha ajratish, admin'ga yangi buyurtma, eskirgan token.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startStack, startApp, fakeAuth, makeAdmin, validOrder } from './helpers.js';
import { createExpoPushSender } from '../services/channels.js';

let stack, t, auth, admin, customer, gone = false;
const sent = [];
const tok = n => `ExponentPushToken[${String(n).padEnd(22, 'x')}]`;
before(async () => {
  stack = await startStack();
  auth = fakeAuth(stack.su);
  t = await startApp(stack, { auth, expoPush: { async send(s, p) { if (gone) return 'gone'; sent.push({ to: s.endpoint, ...p }); return 'sent'; } } });
  admin = await makeAdmin(stack, auth);
  customer = await auth.user('mob@test.local');
});
after(async () => { await t?.close(); await stack?.stop(); });
const sub = (token, body, method = 'POST') => t.api('/api/me/push-subscriptions', { method, token, body });
const until = async fn => { for (let i = 0; i < 100; i++) { if (await fn()) return; await new Promise(r => setTimeout(r, 30)); } assert.fail('kutilgan yozuv kelmadi'); };

test('ro‘yxatdan o‘tish: noto‘g‘ri token/ilova rad etiladi, kirmagan foydalanuvchi — 401', async () => {
  assert.equal((await sub(customer.token, { expoToken: 'xato', app: 'customer' })).status, 400);
  assert.equal((await sub(customer.token, { expoToken: tok(1), app: 'boshqa' })).status, 400);
  assert.equal((await sub(undefined, { expoToken: tok(1), app: 'customer' })).status, 401);
  assert.equal((await sub(customer.token, { expoToken: tok(1), app: 'customer' })).status, 201);
  assert.equal((await sub(admin.token, { expoToken: tok(2), app: 'admin' })).status, 201);
  // Admin bo'lmagan odam "admin" deb yozsa ham admin xabarini olmaydi (keyingi testda tekshiriladi)
  assert.equal((await sub(customer.token, { expoToken: tok(3), app: 'admin' })).status, 201);
});

test('yangi buyurtma: mijozga — mijoz ilovasiga, admin‘ga — admin ilovasiga; begona "admin" tokeniga hech narsa', async () => {
  const { order } = (await t.json('/api/orders', { method: 'POST', token: customer.token, body: validOrder() })).body;
  await until(async () => (await stack.su.query(`select count(*)::int n from public.notifications where channel = 'push' and order_id = $1`, [order.id])).rows[0].n === 2);
  await t.notifier.processPending({ limit: 100 });
  const mine = sent.filter(s => s.orderId === order.id);
  assert.deepEqual(mine.map(s => s.to).sort(), ['expo:' + tok(1), 'expo:' + tok(2)]);
  assert.equal(mine.find(s => s.to === 'expo:' + tok(1)).publicId, order.publicId);
  assert.equal(mine.find(s => s.to === 'expo:' + tok(2)).publicId, null, 'maxfiy publicId admin push‘iga qo‘shilmaydi');
});

test('eskirgan token o‘chiriladi; chiqishda token o‘chiriladi', async () => {
  gone = true;
  await t.json('/api/orders', { method: 'POST', token: customer.token, body: validOrder() });
  const n = async e => (await stack.su.query('select count(*)::int n from public.push_subscriptions where endpoint = $1', ['expo:' + e])).rows[0].n;
  await until(async () => { await t.notifier.processPending({ limit: 100 }); return (await n(tok(1))) === 0; });
  gone = false;
  assert.equal((await sub(customer.token, { expoToken: tok(3) }, 'DELETE')).status, 200);
  assert.equal(await n(tok(3)), 0);
});

test('Expo yuboruvchi: so‘rov shakli, DeviceNotRegistered va xato', async () => {
  let req;
  const mk = body => createExpoPushSender({ fetchImpl: async (u, o) => { req = { u, body: JSON.parse(o.body) }; return { ok: true, status: 200, json: async () => body }; } });
  const s = { endpoint: 'expo:' + tok(9) }, p = { title: 'T', body: 'B', orderId: 'KE-1', publicId: null };
  assert.equal(await mk({ data: { status: 'ok' } }).send(s, p), 'sent');
  assert.deepEqual([req.u, req.body.to, req.body.channelId], ['https://exp.host/--/api/v2/push/send', tok(9), 'orders']);
  assert.equal(await mk({ data: { status: 'error', details: { error: 'DeviceNotRegistered' } } }).send(s, p), 'gone');
  await assert.rejects(mk({ data: { status: 'error', message: 'x' } }).send(s, p), /expo push/);
});
