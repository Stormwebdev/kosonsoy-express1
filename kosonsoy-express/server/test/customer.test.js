// Mijoz: ro'yxatdan o'tish, profil, rasm, manzillar, tarix, mehmon buyurtmalarini biriktirish, bildirishnomalar, push.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startStack, startApp, fakeAuth, validOrder, KOSONSOY } from './helpers.js';

let stack, t, auth, u, other;
before(async () => {
  stack = await startStack();
  auth = fakeAuth(stack.su);
  t = await startApp(stack, { auth });
  u = await auth.user('ali@test.local', { user_metadata: { full_name: 'Ali Valiyev' } });
  other = await auth.user('vali@test.local');
});
after(async () => { await t?.close(); await stack?.stop(); });

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8cfc0f01f0005000201e2216bc40000000049454e44ae426082', 'hex');

test('ro‘yxatdan o‘tish: validatsiya, takroriy email, xush kelibsiz xabari', async () => {
  const bad = [{ email: 'x', password: 'Parol1234', firstName: 'A' }, { email: 'a@b.uz', password: '123', firstName: 'A' },
    { email: 'a@b.uz', password: 'faqatharf', firstName: 'A' }, { email: 'a@b.uz', password: 'Parol1234', firstName: '' },
    { email: 'a@b.uz', password: 'Parol1234', firstName: 'A', phone: '123' }];
  for (const b of bad) assert.equal((await t.api('/api/auth/register', { method: 'POST', body: b })).status, 400, JSON.stringify(b));
  const ok = await t.json('/api/auth/register', { method: 'POST', body: { email: 'Yangi@Test.local', password: 'Parol1234', firstName: 'Yangi', lastName: 'Mijoz', phone: '901234567' } });
  assert.equal(ok.status, 201);
  assert.equal((await t.api('/api/auth/register', { method: 'POST', body: { email: 'yangi@test.local', password: 'Parol1234', firstName: 'Y' } })).status, 409);
  // Xabar 201 javobidan keyin fonda yoziladi — uchala kanal paydo bo‘lguncha kutamiz.
  const welcome = () => stack.su.query(`select p.first_name, p.phone, n.channel, n.status, n.body from public.profiles p join auth.users a on a.id = p.id
    join public.notifications n on n.user_id = p.id where a.email = 'yangi@test.local' and n.event = 'welcome' order by n.channel`);
  let { rows } = await welcome();
  for (const end = Date.now() + 3000; rows.length < 3 && Date.now() < end;) {
    await new Promise(r => setTimeout(r, 30));
    ({ rows } = await welcome());
  }
  assert.equal(rows[0].first_name, 'Yangi');
  assert.equal(rows[0].phone, '+998901234567');
  assert.deepEqual(rows.map(r => r.channel), ['inapp', 'push', 'sms']);
  assert.match(rows[0].body, /Xush kelibsiz! Kosonsoy Express xizmatidan foydalanayotganingizdan xursandmiz\./);
});

test('profil: birinchi kirishda yaratiladi (Google ismi bilan), tahrirlanadi', async () => {
  const me = (await t.json('/api/me', { token: u.token })).body;
  assert.equal(me.firstName, 'Ali');
  assert.equal(me.lastName, 'Valiyev');
  assert.deepEqual(me.roles, { courier: null, admin: false });
  const p = await t.json('/api/me', { method: 'PATCH', token: u.token, body: { firstName: 'Alijon', phone: '+998 90 777 66 55' } });
  assert.equal(p.body.firstName, 'Alijon');
  assert.equal(p.body.phone, '+998907776655');
  assert.equal(p.body.phoneVerified, false, 'SMS tasdiqlashsiz telefon tasdiqlangan hisoblanmaydi');
  assert.equal((await t.api('/api/me', { method: 'PATCH', token: u.token, body: { phone: 'abc' } })).status, 400);
  assert.equal((await t.api('/api/me')).status, 401);
});

test('profil rasmi: tur va hajm serverda tekshiriladi', async () => {
  const ok = await t.json('/api/me/avatar', { method: 'PUT', token: u.token, raw: PNG, headers: { 'content-type': 'image/png' } });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.match(ok.body.avatarUrl, /^https:\/\/storage\.test\/avatars\/[0-9a-f-]+\/[0-9a-f-]+\.png$/);
  assert.equal((await t.api('/api/me/avatar', { method: 'PUT', token: u.token, raw: Buffer.from('<svg onload=alert(1)>'), headers: { 'content-type': 'image/png' } })).status, 400, 'soxta PNG');
  assert.equal((await t.api('/api/me/avatar', { method: 'PUT', token: u.token, raw: PNG, headers: { 'content-type': 'image/svg+xml' } })).status, 400);
  assert.equal((await t.api('/api/me/avatar', { method: 'PUT', token: u.token, raw: Buffer.concat([PNG, Buffer.alloc(2.1 * 1024 * 1024)]), headers: { 'content-type': 'image/png' } })).status, 413);
  // Eski rasm o'chiriladi
  await t.json('/api/me/avatar', { method: 'PUT', token: u.token, raw: PNG, headers: { 'content-type': 'image/png' } });
  assert.equal([...t.storage.files.keys()].filter(k => k.includes(u.id)).length, 1);
});

test('manzillar: CRUD, hudud tekshiruvi, faqat o‘ziniki', async () => {
  const a = await t.json('/api/me/addresses', { method: 'POST', token: u.token, body: { label: 'home', title: 'Uyim', address: 'Kosonsoy, Navoiy ko‘chasi 5', note: 'Darvoza yashil', ...KOSONSOY, isDefault: true } });
  assert.equal(a.status, 201);
  const b = await t.json('/api/me/addresses', { method: 'POST', token: u.token, body: { label: 'work', address: 'Kosonsoy, Mustaqillik 12', lat: 41.26, lng: 71.55, isDefault: true } });
  const list = (await t.json('/api/me/addresses', { token: u.token })).body;
  assert.equal(list.filter(x => x.isDefault).length, 1, 'faqat bitta asosiy manzil');
  assert.equal(list[0].id, b.body.id);
  assert.equal((await t.api('/api/me/addresses', { method: 'POST', token: u.token, body: { label: 'home', address: 'Toshkent shahri', lat: 41.31, lng: 69.27 } })).status, 400, 'hududdan tashqarida');
  assert.equal((await t.api('/api/me/addresses', { method: 'POST', token: u.token, body: { label: 'villa', address: 'Kosonsoy 1-uy', ...KOSONSOY } })).status, 400);
  // Boshqa foydalanuvchi bu manzilni o'zgartira/o'chira olmaydi
  assert.equal((await t.api(`/api/me/addresses/${a.body.id}`, { method: 'PATCH', token: other.token, body: { title: 'Hack' } })).status, 404);
  assert.equal((await t.api(`/api/me/addresses/${a.body.id}`, { method: 'DELETE', token: other.token })).status, 404);
  assert.equal((await t.json('/api/me/addresses', { token: other.token })).body.length, 0);
  assert.equal((await t.json(`/api/me/addresses/${a.body.id}`, { method: 'PATCH', token: u.token, body: { note: 'Yangi izoh' } })).body.note, 'Yangi izoh');
  assert.equal((await t.api(`/api/me/addresses/${a.body.id}`, { method: 'DELETE', token: u.token })).status, 200);
});

test('buyurtma: kirgan mijozniki akkauntga yoziladi; mehmon buyurtmasi keyin biriktiriladi; begona biriktira olmaydi', async () => {
  const mine = (await t.json('/api/orders', { method: 'POST', token: u.token, body: validOrder() })).body.order;
  const guest = (await t.json('/api/orders', { method: 'POST', body: validOrder() })).body.order;
  let hist = (await t.json('/api/me/orders', { token: u.token })).body;
  assert.ok(hist.some(o => o.id === mine.id));
  assert.ok(!hist.some(o => o.id === guest.id));
  assert.equal((await t.json('/api/me/orders/claim', { method: 'POST', token: u.token, body: { publicIds: [guest.publicId, mine.publicId, 'not-uuid'] } })).body.claimed, 1);
  hist = (await t.json('/api/me/orders', { token: u.token })).body;
  assert.ok(hist.some(o => o.id === guest.id));
  // Boshqa foydalanuvchi allaqachon egasi bor buyurtmani o'ziga ola olmaydi
  assert.equal((await t.json('/api/me/orders/claim', { method: 'POST', token: other.token, body: { publicIds: [guest.publicId] } })).body.claimed, 0);
  assert.equal((await t.json('/api/me/orders', { token: other.token })).body.length, 0);
});

test('buyurtma: xaritadagi nuqta hududdan tashqarida bo‘lsa rad etiladi; noto‘g‘ri token — 401', async () => {
  assert.equal((await t.api('/api/orders', { method: 'POST', body: validOrder({ location: { lat: 41.31, lng: 69.27 } }) })).status, 400);
  assert.equal((await t.api('/api/orders', { method: 'POST', body: validOrder({ location: { lat: 'x', lng: 1 } }) })).status, 400);
  assert.equal((await t.api('/api/orders', { method: 'POST', token: 'eyJhbGciOiJFUzI1NiJ9.eyJ9.eA', body: validOrder() })).status, 401);
});

test('bildirishnomalar: buyurtma holati o‘zgarganda in-app xabar; o‘qilgan deb belgilash; begonaniki ko‘rinmaydi', async () => {
  const n = (await t.json('/api/me/notifications', { token: u.token })).body;
  assert.ok(n.items.some(x => x.event === 'order_status' && /qabul qilindi/.test(x.body)));
  assert.ok(n.unread > 0);
  await t.json('/api/me/notifications/read', { method: 'POST', token: u.token });
  assert.equal((await t.json('/api/me/notifications', { token: u.token })).body.unread, 0);
  assert.ok(!(await t.json('/api/me/notifications', { token: other.token })).body.items.some(x => x.event === 'order_status'));
});

test('push obunasi: faqat https endpoint; yuborish ishlaydi', async () => {
  assert.equal((await t.api('/api/me/push-subscriptions', { method: 'POST', token: u.token, body: { endpoint: 'http://x', keys: { p256dh: 'a', auth: 'b' } } })).status, 400);
  assert.equal((await t.api('/api/me/push-subscriptions', { method: 'POST', token: u.token, body: { endpoint: 'https://push.example/abc', keys: { p256dh: 'p', auth: 'a' } } })).status, 201);
  await t.json('/api/orders', { method: 'POST', token: u.token, body: validOrder() });
  await t.notifier.processPending();
  assert.ok(t.sent.push.some(p => p.endpoint === 'https://push.example/abc'));
});

test('katalog va sozlamalar ommaviy; maxfiy qiymat yo‘q', async () => {
  const c = (await t.json('/api/catalog')).body;
  assert.equal(c.products.length, 13);
  assert.equal(c.restaurants.filter(r => r.isFeatured).length, 4);
  const cfg = (await t.json('/api/config')).body;
  assert.equal(cfg.supabasePublishableKey, 'sb_publishable_test');
  assert.deepEqual(Object.keys(cfg.features).sort(), ['googleAuth', 'payme', 'push', 'sms']);
  assert.ok(!JSON.stringify(cfg).match(/secret|service_role|password/i));
  assert.equal((await t.json('/api/geo/reverse?lat=41.2565&lng=71.5458')).body.address, 'Kosonsoy, sinov ko‘chasi');
  assert.equal((await t.api('/api/geo/reverse?lat=x&lng=1')).status, 400);
});
