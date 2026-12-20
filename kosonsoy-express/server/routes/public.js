// Ommaviy API: sog'liq, sozlamalar, katalog, buyurtma berish, kuzatish, ro'yxatdan o'tish, manzilni aniqlash.
import { Router } from 'express';
import { h, bad, notFound } from '../errors.js';
import { STATUSES } from '../statuses.js';
import { buildOrder, isUuid, publicView, normalizePhone, text } from '../orders.js';
import { insertOrder, getOrderByPublicId } from '../repo/orders.js';
import { getCatalog, productsById } from '../repo/catalog.js';
import { ensureProfile, updateProfile, createCourier } from '../repo/people.js';
import { checkoutUrl } from '../services/payme.js';
import { KOSONSOY_CENTER, isLatLng } from '../geo.js';
import { rateLimit } from '../ratelimit.js';

const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
export const VEHICLES = ['foot', 'bicycle', 'scooter', 'motorcycle', 'car'];

export function validateName(v, label) {
  const s = text(v, 60);
  if (!s) throw bad(`${label} kiriting.`);
  return s;
}
export function validatePassword(p) {
  if (typeof p !== 'string' || p.length < 8 || p.length > 72) throw bad('Parol kamida 8 belgidan iborat bo‘lishi kerak.');
  if (!/[A-Za-z]/.test(p) || !/[0-9]/.test(p)) throw bad('Parolda kamida bitta harf va bitta raqam bo‘lishi kerak.');
  return p;
}

export function publicRoutes(d) {
  const r = Router();
  const { pool, cfg } = d;
  const orderLimiter = rateLimit({ windowMs: 60_000, max: d.limits.orders ?? 10, message: 'Juda ko‘p buyurtma yuborildi. Bir daqiqadan so‘ng qayta urinib ko‘ring.' });
  const trackLimiter = rateLimit({ windowMs: 60_000, max: d.limits.track ?? 60, message: 'Juda ko‘p so‘rov. Birozdan so‘ng qayta urinib ko‘ring.' });
  const registerLimiter = rateLimit({ windowMs: 60 * 60_000, max: d.limits.register ?? 5, message: 'Juda ko‘p ro‘yxatdan o‘tish urinishi. Bir soatdan so‘ng qayta urinib ko‘ring.' });
  const geoLimiter = rateLimit({ windowMs: 60_000, max: 20, message: 'Juda ko‘p so‘rov.' });

  r.get('/api/health', async (req, res) => {
    let database = 'ok';
    try { await pool.query('select 1'); } catch (e) { database = 'error'; d.logger.error(`[health] ${e.message}`); }
    res.status(database === 'ok' ? 200 : 503).json({ ok: database === 'ok', service: 'Kosonsoy Express API', version: '2.0.0', storage: 'postgres', database });
  });

  // Frontend uchun ommaviy sozlamalar (maxfiy qiymat YO'Q: publishable kalit ommaviy).
  r.get('/api/config', (req, res) => res.json({
    supabaseUrl: cfg.supabaseUrl || null,
    supabasePublishableKey: cfg.supabasePublishableKey || null,
    features: {
      googleAuth: Boolean(cfg.googleAuth),
      sms: Boolean(d.sms),
      push: Boolean(d.push),
      payme: Boolean(cfg.payme),
    },
    vapidPublicKey: d.push?.publicKey ?? null,
    deliveryArea: { bbox: cfg.bbox, center: KOSONSOY_CENTER },
  }));

  r.get('/api/statuses', (req, res) => res.json(STATUSES));

  // Kosonsoydagi haqiqiy joylar (OpenStreetMap). Soxta joy yo'q; 24 soat kesh.
  r.get('/api/places', h(async (req, res) => {
    try { res.set('cache-control', 'public, max-age=3600'); res.json(await d.places.list()); }
    catch { res.status(503).json({ error: 'Xarita ma’lumotlari vaqtincha mavjud emas.' }); }
  }));

  r.get('/api/catalog', h(async (req, res) => {
    res.set('cache-control', 'public, max-age=30');
    res.json(await d.catalogCache.get());
  }));

  r.post('/api/orders', orderLimiter, d.auth.optionalUser, h(async (req, res) => {
    const products = await d.catalogCache.productsById();
    for (let attempt = 0; attempt < 3; attempt++) {
      const order = buildOrder(req.body, { productsById: products, bbox: cfg.bbox, paymentMethods: cfg.payme ? ['cash', 'payme'] : ['cash'] });
      if (req.user) {
        order.customerUserId = req.user.id;
        await ensureProfile(pool, { id: req.user.id, email: req.user.email });
      }
      let saved;
      try { saved = await insertOrder(pool, order); }
      catch (e) { if (e.code === '23505') continue; throw e; }
      d.notifier?.orderCreated(saved);
      const body = { ok: true, order: publicView(saved) };
      if (saved.paymentMethod === 'payme') body.payment = { provider: 'payme', url: checkoutUrl(cfg.payme, saved, `${cfg.siteUrl}/?order=${saved.publicId}`) };
      return res.status(201).json(body);
    }
    throw new Error('Buyurtma raqami yaratilmadi');
  }));

  // Mijoz o'z buyurtmasini faqat maxfiy publicId (UUID) orqali kuzatadi.
  r.get('/api/orders/:publicId', trackLimiter, h(async (req, res) => {
    if (!isUuid(req.params.publicId)) throw notFound('Buyurtma topilmadi.');
    const order = await getOrderByPublicId(pool, req.params.publicId.toLowerCase());
    if (!order) throw notFound('Buyurtma topilmadi.');
    const tracking = await d.delivery.trackingFor(pool, order);
    // Holatlar tarixi (faqat holat va vaqt — kim o'zgartirgani ko'rsatilmaydi)
    const { rows: ev } = await pool.query(
      `select to_status, min(created_at) as at from public.order_events where order_id = $1 and to_status is not null group by to_status`, [order.id]);
    const timeline = [{ status: 'Qabul qilindi', at: order.createdAt }, ...ev.filter(e => e.to_status !== 'Qabul qilindi').map(e => ({ status: e.to_status, at: e.at }))];
    const body = { ...publicView(order), timeline, courier: tracking?.courier ?? null, courierLocation: tracking?.location ?? null };
    if (order.paymentMethod === 'payme' && order.paymentStatus === 'pending' && cfg.payme) {
      body.payment = { provider: 'payme', url: checkoutUrl(cfg.payme, order, `${cfg.siteUrl}/?order=${order.publicId}`) };
    }
    res.json(body);
  }));

  // --- Ro'yxatdan o'tish (email darhol tasdiqlangan: Supabase standart pochtasi mijozlarga xat yubora olmaydi) ---
  r.post('/api/auth/register', registerLimiter, h(async (req, res) => {
    const email = text(req.body?.email, 254).toLowerCase();
    if (!EMAIL_RE.test(email)) throw bad('Email manzilini to‘g‘ri kiriting.');
    const password = validatePassword(req.body?.password);
    const firstName = validateName(req.body?.firstName, 'Ismingizni');
    const lastName = text(req.body?.lastName, 60) || null;
    const phone = req.body?.phone ? normalizePhone(req.body.phone) : null;
    if (req.body?.phone && !phone) throw bad('Telefon raqamini to‘g‘ri kiriting.');
    const user = await d.authAdmin.createUser({ email, password, metadata: { full_name: [firstName, lastName].filter(Boolean).join(' ') } });
    await ensureProfile(pool, { id: user.id, email, firstName, lastName });
    if (phone) await updateProfile(pool, user.id, { phone });
    await updateProfile(pool, user.id, { welcomeSentAt: new Date() });
    d.notifier?.welcome({ userId: user.id, phone });
    res.status(201).json({ ok: true });
  }));

  r.post('/api/auth/register-courier', registerLimiter, h(async (req, res) => {
    const email = text(req.body?.email, 254).toLowerCase();
    if (!EMAIL_RE.test(email)) throw bad('Email manzilini to‘g‘ri kiriting.');
    const password = validatePassword(req.body?.password);
    const firstName = validateName(req.body?.firstName, 'Ismingizni');
    const lastName = validateName(req.body?.lastName, 'Familiyangizni');
    const phone = normalizePhone(req.body?.phone);
    if (!phone) throw bad('Telefon raqamini to‘g‘ri kiriting.');
    if (!VEHICLES.includes(req.body?.vehicleType)) throw bad('Transport turini tanlang.');
    const user = await d.authAdmin.createUser({ email, password, metadata: { full_name: `${firstName} ${lastName}`, role: 'courier' } });
    await createCourier(pool, { id: user.id, email, kind: 'external', status: 'pending', firstName, lastName, phone, vehicleType: req.body.vehicleType });
    await d.notifier?.enqueue({ recipientType: 'admin', channels: ['inapp'], event: 'courier_registered', title: 'Yangi kuryer ro‘yxatdan o‘tdi',
      body: `${firstName} ${lastName} (${phone}) tasdiqlashni kutmoqda.`, dedupe: `courier:${user.id}:registered` }).catch(() => {});
    res.status(201).json({ ok: true, status: 'pending' });
  }));

  // Xaritadagi nuqtadan manzil matnini olish (Nominatim; kesh + 1 so'rov/soniya — OSM foydalanish qoidasi).
  r.get('/api/geo/reverse', geoLimiter, h(async (req, res) => {
    const lat = Number(req.query.lat), lng = Number(req.query.lng);
    if (!isLatLng(lat, lng)) throw bad('Koordinata noto‘g‘ri.');
    res.json({ address: await d.geocoder.reverse(lat, lng) });
  }));

  return r;
}

/** Katalog keshi (30 s). Admin o'zgartirganda darhol tozalanadi. */
export function createCatalogCache(pool, ttlMs = 30_000) {
  let data = null, map = null, exp = 0;
  async function load() { data = await getCatalog(pool); map = await productsById(pool); exp = Date.now() + ttlMs; }
  return {
    async get() { if (!data || exp < Date.now()) await load(); return data; },
    async productsById() { if (!map || exp < Date.now()) await load(); return map; },
    invalidate() { exp = 0; },
  };
}

/** Nominatim reverse geocoding: natija keshlanadi, so'rovlar ketma-ket (≥1.1 s oraliq). */
export function createGeocoder({ userAgent, fetchImpl = fetch }) {
  const cache = new Map();
  let chain = Promise.resolve(), last = 0;
  return {
    reverse(lat, lng) {
      const key = `${lat.toFixed(4)},${lng.toFixed(4)}`;
      if (cache.has(key)) return Promise.resolve(cache.get(key));
      const job = chain.then(async () => {
        const wait = last + 1100 - Date.now();
        if (wait > 0) await new Promise(r => setTimeout(r, wait));
        last = Date.now();
        try {
          const r = await fetchImpl(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1&accept-language=uz`,
            { headers: { 'User-Agent': userAgent, Accept: 'application/json' }, signal: AbortSignal.timeout(6000) });
          if (!r.ok) return null;
          const d = await r.json();
          const a = d.address || {};
          const parts = [a.road && (a.house_number ? `${a.road}, ${a.house_number}` : a.road), a.neighbourhood || a.suburb || a.quarter, a.village || a.town || a.city, a.county].filter(Boolean);
          const text = (parts.length ? [...new Set(parts)].join(', ') : d.display_name || '').slice(0, 300) || null;
          cache.set(key, text);
          if (cache.size > 5000) cache.delete(cache.keys().next().value);
          return text;
        } catch { return null; }
      });
      chain = job.catch(() => {});
      return job;
    },
  };
}
