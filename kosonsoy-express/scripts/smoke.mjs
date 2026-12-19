// Buyurtma jarayonini boshidan oxirigacha tekshiradi (lokal yoki deploy qilingan API'da).
//   npm run smoke -- https://kosonsoy-express-api.onrender.com
// ADMIN_KEY muhit o'zgaruvchisi (.env) bo'lsa, admin qadamlari ham tekshiriladi.
// Test buyurtma oxirida "Bekor qilindi" holatiga o'tkaziladi (o'chirilmaydi).
const base = (process.argv[2] || process.env.SMOKE_API_URL || 'http://localhost:4000').replace(/\/+$/, '');
const adminKey = process.env.ADMIN_KEY;
const origin = process.env.SMOKE_ORIGIN; // ixtiyoriy: CORS tekshiruvi uchun frontend domeni

let failed = false;
const step = async (name, fn) => {
  try { const info = await fn(); console.log(`✔ ${name}${info ? ' — ' + info : ''}`); }
  catch (e) { failed = true; console.error(`✖ ${name}: ${e.message}`); throw e; }
};
const call = async (path, { method = 'GET', body, admin = false } = {}) => {
  const headers = {};
  if (body) headers['content-type'] = 'application/json';
  if (admin) headers['x-admin-key'] = adminKey;
  if (origin) headers.origin = origin;
  const r = await fetch(base + path, { method, headers, body: body && JSON.stringify(body) });
  const data = await r.json().catch(() => ({}));
  return { r, data };
};
const expect = (cond, msg) => { if (!cond) throw new Error(msg); };

console.log(`API: ${base}\n`);
try {
  await step('Health / baza', async () => {
    const { r, data } = await call('/api/health');
    expect(r.ok && data.database === 'ok', `status ${r.status} ${JSON.stringify(data)}`);
    if (origin) expect(r.headers.get('access-control-allow-origin') === origin, `CORS ${origin} uchun ochilmagan`);
    return `ombor: ${data.storage}`;
  });

  let order;
  await step('Buyurtma yaratish', async () => {
    const { r, data } = await call('/api/orders', { method: 'POST', body: {
      items: [{ id: 101, qty: 1, price: 1 }, { id: 103, qty: 2 }], address: 'SMOKE TEST — Kosonsoy, sinov manzili',
      phone: '+998900000000', customerName: 'Smoke test', note: 'Avtomatik sinov — e’tibor bermang', paymentMethod: 'cash',
    } });
    expect(r.status === 201, `status ${r.status} ${JSON.stringify(data)}`);
    order = data.order;
    expect(order.total === 59500 + 2 * 9000, `jami noto‘g‘ri: ${order.total}`);
    return `${order.id}, jami ${order.total}`;
  });

  await step('Mijoz holatni kuzatadi', async () => {
    const { r, data } = await call('/api/orders/' + order.publicId);
    expect(r.ok && data.status === 'Qabul qilindi', `status ${r.status} ${JSON.stringify(data)}`);
    return data.status;
  });

  if (!adminKey) {
    console.log('\n(ADMIN_KEY berilmagan — admin qadamlari o‘tkazib yuborildi)');
  } else {
    await step('Admin kalitsiz rad etiladi', async () => {
      const { r } = await call('/api/admin/orders');
      expect(r.status === 401, `status ${r.status}`);
    });
    await step('Admin buyurtmalar ro‘yxatini oladi', async () => {
      const { r, data } = await call('/api/admin/orders', { admin: true });
      expect(r.ok && data.some(o => o.id === order.id), `status ${r.status}; buyurtma ro‘yxatda yo‘q`);
      return `${data.length} ta buyurtma`;
    });
    await step('Admin holatni o‘zgartiradi → mijoz yangisini ko‘radi', async () => {
      const u = await call('/api/admin/orders/' + order.id, { method: 'PATCH', admin: true, body: { status: 'Tayyorlanmoqda' } });
      expect(u.r.ok, `PATCH ${u.r.status} ${JSON.stringify(u.data)}`);
      const t = await call('/api/orders/' + order.publicId);
      expect(t.data.status === 'Tayyorlanmoqda', `mijoz ko‘rgan holat: ${t.data.status}`);
      return t.data.status;
    });
    await step('Test buyurtma bekor qilindi', async () => {
      const u = await call('/api/admin/orders/' + order.id, { method: 'PATCH', admin: true, body: { status: 'Bekor qilindi' } });
      expect(u.r.ok, `PATCH ${u.r.status}`);
    });
  }
} catch { /* step already printed */ }

console.log(failed ? '\nNATIJA: XATO' : '\nNATIJA: hammasi ishladi');
process.exitCode = failed ? 1 : 0;
