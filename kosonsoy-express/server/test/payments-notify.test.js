// Payme Merchant API (imzo, summa, takroriy so'rovlar, bekor qilish) va bildirishnomalar (dedupe, retry, sozlanmagan kanal).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startStack, startApp, fakeAuth, makeAdmin, makeCourier, validOrder } from './helpers.js';
import { createNotifier } from '../services/notify.js';

const PAYME = { merchantId: 'test-merchant', key: 'test-payme-key-123', test: true };
let stack, t, auth, admin;
before(async () => {
  stack = await startStack();
  auth = fakeAuth(stack.su);
  t = await startApp(stack, { auth, payme: PAYME });
  admin = await makeAdmin(stack, auth);
});
after(async () => { await t?.close(); await stack?.stop(); });

const basic = key => ({ authorization: 'Basic ' + Buffer.from(`Paycom:${key}`).toString('base64') });
const rpc = (method, params, key = PAYME.key) => t.json('/api/payments/payme', { method: 'POST', headers: basic(key), body: { jsonrpc: '2.0', id: 1, method, params } });

async function cardOrder() {
  const r = await t.json('/api/orders', { method: 'POST', body: validOrder({ paymentMethod: 'payme', items: [{ id: 102, qty: 1 }] }) });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body;
}

test('karta buyurtmasi: checkout havolasi, to‘lanmaguncha kuryerga biriktirib bo‘lmaydi', async () => {
  const { order, payment } = await cardOrder();
  assert.equal(order.paymentStatus, 'pending');
  assert.match(payment.url, /^https:\/\/checkout\.test\.paycom\.uz\//);
  const decoded = Buffer.from(payment.url.split('/').pop(), 'base64').toString();
  assert.match(decoded, new RegExp(`m=test-merchant;ac.order_id=${order.id};a=3200000;`));
  const c = await makeCourier(stack, auth);
  assert.equal((await t.api(`/api/admin/orders/${order.id}/assign`, { method: 'POST', token: admin.token, body: { courierId: c.id } })).status, 409);
});

test('Payme: noto‘g‘ri kalit → -32504; noma’lum metod → -32601', async () => {
  assert.equal((await rpc('CheckPerformTransaction', {}, 'wrong')).body.error.code, -32504);
  assert.equal((await t.json('/api/payments/payme', { method: 'POST', body: { id: 1, method: 'X' } })).body.error.code, -32504);
  assert.equal((await rpc('Hack', {})).body.error.code, -32601);
});

test('Payme: to‘liq muvaffaqiyatli to‘lov (Check → Create → Perform), takroriy so‘rovlar xavfsiz', async () => {
  const { order } = await cardOrder();
  const amount = order.total * 100;
  assert.equal((await rpc('CheckPerformTransaction', { amount: amount + 100, account: { order_id: order.id } })).body.error.code, -31001);
  assert.equal((await rpc('CheckPerformTransaction', { amount, account: { order_id: 'KE-YOQ0000' } })).body.error.code, -31050);
  assert.equal((await rpc('CheckPerformTransaction', { amount, account: { order_id: order.id } })).body.result.allow, true);
  const time = Date.now();
  const c1 = (await rpc('CreateTransaction', { id: 'pm-1', time, amount, account: { order_id: order.id } })).body.result;
  assert.equal(c1.state, 1);
  const c1b = (await rpc('CreateTransaction', { id: 'pm-1', time, amount, account: { order_id: order.id } })).body.result;
  assert.deepEqual(c1b, c1, 'takroriy Create bir xil javob');
  assert.equal((await rpc('CreateTransaction', { id: 'pm-2', time, amount, account: { order_id: order.id } })).body.error.code, -31099, 'ikkinchi parallel tranzaksiya');
  const p1 = (await rpc('PerformTransaction', { id: 'pm-1' })).body.result;
  assert.equal(p1.state, 2);
  const p1b = (await rpc('PerformTransaction', { id: 'pm-1' })).body.result;
  assert.equal(p1b.perform_time, p1.perform_time, 'takroriy Perform ikki marta to‘lov qilmaydi');
  const tr = (await t.json(`/api/orders/${order.publicId}`)).body;
  assert.equal(tr.paymentStatus, 'paid');
  assert.equal((await rpc('CheckTransaction', { id: 'pm-1' })).body.result.state, 2);
  const { rows } = await stack.su.query(`select count(*)::int n from public.payments where order_id = $1 and state = 'paid'`, [order.id]);
  assert.equal(rows[0].n, 1);
  // To'langandan keyin kuryerga biriktirish mumkin
  const c = await makeCourier(stack, auth, { phone: '+998901119999' });
  assert.equal((await t.api(`/api/admin/orders/${order.id}/assign`, { method: 'POST', token: admin.token, body: { courierId: c.id } })).status, 200);
  const st = (await rpc('GetStatement', { from: time - 1000, to: time + 1000 })).body.result.transactions;
  assert.ok(st.some(x => x.id === 'pm-1' && x.state === 2));
});

test('Payme: bekor qilish — buyurtma bekor bo‘ladi; mavjud bo‘lmagan tranzaksiya → -31003', async () => {
  const { order } = await cardOrder();
  const amount = order.total * 100;
  await rpc('CreateTransaction', { id: 'pm-3', time: Date.now(), amount, account: { order_id: order.id } });
  const c = (await rpc('CancelTransaction', { id: 'pm-3', reason: 3 })).body.result;
  assert.equal(c.state, -1);
  const tr = (await t.json(`/api/orders/${order.publicId}`)).body;
  assert.equal(tr.status, 'Bekor qilindi');
  assert.equal(tr.paymentStatus, 'cancelled');
  assert.equal((await rpc('PerformTransaction', { id: 'pm-3' })).body.error.code, -31008);
  assert.equal((await rpc('CheckTransaction', { id: 'yoq' })).body.error.code, -31003);
});

test('Payme: 12 soatdan eski tranzaksiya bajarilmaydi va bekor qilinadi (saqlanadi)', async () => {
  const { order } = await cardOrder();
  const old = Date.now() - 13 * 3600_000;
  await stack.su.query(`insert into public.payments (order_id, provider, amount_tiyin, state, provider_transaction_id, provider_create_time) values ($1,'payme',$2,'pending','pm-old',$3)`, [order.id, order.total * 100, old]);
  assert.equal((await rpc('PerformTransaction', { id: 'pm-old' })).body.error.code, -31008);
  const { rows: [p] } = await stack.su.query(`select state, cancel_reason from public.payments where provider_transaction_id = 'pm-old'`);
  assert.deepEqual(p, { state: 'cancelled', cancel_reason: 4 });
});

test('Payme sozlanmagan bo‘lsa endpoint 503 va karta usuli qabul qilinmaydi', async () => {
  const t2 = await startApp(stack, { auth });
  try {
    assert.equal((await t2.api('/api/payments/payme', { method: 'POST', body: {} })).status, 503);
    assert.equal((await t2.api('/api/orders', { method: 'POST', body: validOrder({ paymentMethod: 'payme' }) })).status, 400);
    assert.equal((await t2.json('/api/config')).body.features.payme, false);
  } finally { await t2.close(); }
});

test('bildirishnomalar: bir hodisa uchun SMS faqat bir marta (dedupe)', async () => {
  const n = createNotifier({ pool: stack.pool, sms: { send: async () => {} }, logger: { error() {} } });
  const order = { id: 'KE-DEDUP01', customerUserId: null, phone: '+998901112233', status: 'Tayyorlanmoqda' };
  await stack.su.query(`insert into public.orders (id, public_id, address, items, total, phone) values ($1, gen_random_uuid(), 'Kosonsoy test', '[]', 1000, $2)`, [order.id, order.phone]);
  await n.orderStatusChanged(order); await n.orderStatusChanged(order); await n.orderStatusChanged(order);
  const { rows } = await stack.su.query(`select count(*)::int n from public.notifications where order_id = $1 and channel = 'sms'`, [order.id]);
  assert.equal(rows[0].n, 1);
});

test('bildirishnomalar: provayder xatosida qayta urinish, 5 urinishdan keyin failed; sozlanmagan SMS — skipped (sent emas)', async () => {
  let calls = 0;
  const failing = createNotifier({ pool: stack.pool, sms: { send: async phone => { if (phone === '+998901112244') calls++; throw new Error('Eskiz 500'); } }, logger: { error() {} } });
  await failing.enqueue({ recipientType: 'customer', channels: ['sms'], event: 'test', title: 'T', body: 'B', phone: '+998901112244', dedupe: 'retry-test' });
  for (let i = 0; i < 5; i++) {
    await stack.su.query(`update public.notifications set next_attempt_at = now() where dedupe_key = 'retry-test:sms'`);
    await failing.processPending();
  }
  let { rows: [r] } = await stack.su.query(`select status, attempts, last_error from public.notifications where dedupe_key = 'retry-test:sms'`);
  assert.deepEqual([r.status, r.attempts], ['failed', 5]);
  assert.equal(calls, 5);
  assert.match(r.last_error, /Eskiz 500/);

  const off = createNotifier({ pool: stack.pool, sms: null, push: null, logger: { error() {} } });
  await off.enqueue({ recipientType: 'customer', channels: ['sms', 'push'], userId: null, event: 'test', title: 'T', body: 'B', phone: '+998901112255', dedupe: 'off-test' });
  await off.processPending();
  ({ rows: [r] } = await stack.su.query(`select status, last_error from public.notifications where dedupe_key = 'off-test:sms'`));
  assert.deepEqual([r.status, r.last_error], ['skipped', 'SMS provayder sozlanmagan']);
});
