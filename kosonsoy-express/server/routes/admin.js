// Administrator API. Har bir marshrut requireAdmin bilan himoyalangan (rol serverda, staff jadvalidan tekshiriladi).
import { Router } from 'express';
import express from 'express';
import { h, bad, notFound, conflict } from '../errors.js';
import { ALL_DB_STATUSES, STATUSES, FINAL, adminCanSet } from '../statuses.js';
import { text, normalizePhone } from '../orders.js';
import { listOrders, getOrder, listEvents } from '../repo/orders.js';
import { getCatalog, createProduct, updateProduct, createRestaurant, updateRestaurant, createCategory, updateCategory } from '../repo/catalog.js';
import { listCouriers, getCourier, createCourier, updateCourier, getSetting, setSetting } from '../repo/people.js';
import { listAssignmentsForOrder } from '../services/delivery.js';
import { IMAGE_MIME } from '../services/storage.js';
import { rateLimit } from '../ratelimit.js';
import { GPS_STALE_SEC } from '../services/gps-state.js';
import { VEHICLES, validateName, validatePassword } from './public.js';

const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
const orderIdParam = req => { const id = String(req.params.id).toUpperCase(); if (!/^KE-[A-Z0-9]{5,12}$/.test(id)) throw notFound('Buyurtma topilmadi.'); return id; };
const uuidParam = req => { const id = String(req.params.id).toLowerCase(); if (!/^[0-9a-f-]{36}$/.test(id)) throw notFound('Topilmadi.'); return id; };
const intParam = req => { const id = Number(req.params.id); if (!Number.isInteger(id) || id < 1) throw notFound('Topilmadi.'); return id; };

const int = (v, label, { min = 0, max = 1e9, nullable = false } = {}) => {
  if ((v === null || v === '') && nullable) return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) throw bad(`${label} noto‘g‘ri.`);
  return n;
};
const httpsUrl = (v, label) => {
  if (v === null || v === '') return null;
  const s = String(v).trim();
  if (s.length > 500 || !/^https:\/\/[^\s"'<>]+$/.test(s)) throw bad(`${label} https:// bilan boshlanadigan havola bo‘lishi kerak.`);
  return s;
};
const bool = v => v === true || v === false ? v : (() => { throw bad('Qiymat noto‘g‘ri.'); })();

function parseProduct(b, { partial }) {
  const o = {};
  if (!partial || b.name !== undefined) { o.name = text(b.name, 120); if (!o.name) throw bad('Mahsulot nomini kiriting.'); }
  if (!partial || b.price !== undefined) o.price = int(b.price, 'Narx', { min: 1, max: 100_000_000 });
  if (!partial || b.restaurantId !== undefined) o.restaurantId = int(b.restaurantId, 'Restoran', { min: 1 });
  if (!partial || b.categoryId !== undefined) { o.categoryId = text(b.categoryId, 31); if (!o.categoryId) throw bad('Kategoriyani tanlang.'); }
  if (b.description !== undefined) o.description = text(b.description, 1000);
  if (b.oldPrice !== undefined) o.oldPrice = int(b.oldPrice, 'Eski narx', { min: 1, max: 100_000_000, nullable: true });
  if (b.imageUrl !== undefined) o.imageUrl = httpsUrl(b.imageUrl, 'Rasm');
  if (b.rating !== undefined) { o.rating = b.rating === null || b.rating === '' ? null : Number(b.rating); if (o.rating !== null && !(o.rating >= 0 && o.rating <= 5)) throw bad('Reyting 0–5 oralig‘ida bo‘lishi kerak.'); }
  if (b.isAvailable !== undefined) o.isAvailable = bool(b.isAvailable);
  if (b.isActive !== undefined) o.isActive = bool(b.isActive);
  if (b.sort !== undefined) o.sort = int(b.sort, 'Tartib', { min: -10000, max: 10000 });
  return o;
}
function parseRestaurant(b, { partial }) {
  const o = {};
  if (!partial || b.name !== undefined) { o.name = text(b.name, 80); if (!o.name) throw bad('Nomini kiriting.'); }
  if (!partial || b.categoryId !== undefined) { o.categoryId = text(b.categoryId, 31); if (!o.categoryId) throw bad('Kategoriyani tanlang.'); }
  for (const [k, max] of [['typeLabel', 80], ['deliveryTime', 30], ['discountLabel', 20], ['logo', 16]]) if (b[k] !== undefined) o[k] = text(b[k], max) || null;
  if (b.imageUrl !== undefined) o.imageUrl = httpsUrl(b.imageUrl, 'Rasm');
  if (b.rating !== undefined) { o.rating = b.rating === null || b.rating === '' ? null : Number(b.rating); if (o.rating !== null && !(o.rating >= 0 && o.rating <= 5)) throw bad('Reyting 0–5 oralig‘ida bo‘lishi kerak.'); }
  if (b.reviewsCount !== undefined) o.reviewsCount = int(b.reviewsCount, 'Sharhlar soni', { max: 10_000_000 });
  for (const k of ['isFeatured', 'isActive']) if (b[k] !== undefined) o[k] = bool(b[k]);
  if (b.sort !== undefined) o.sort = int(b.sort, 'Tartib', { min: -10000, max: 10000 });
  return o;
}
function parseCategory(b, { partial }) {
  const o = {};
  if (!partial) { o.id = String(b.id || '').trim().toLowerCase(); if (!/^[a-z][a-z0-9_-]{1,30}$/.test(o.id)) throw bad('Kategoriya ID: lotin harflari (masalan: bakery).'); }
  if (!partial || b.name !== undefined) { o.name = text(b.name, 60); if (!o.name) throw bad('Kategoriya nomini kiriting.'); }
  if (b.icon !== undefined) o.icon = text(b.icon, 16) || null;
  if (b.description !== undefined) o.description = text(b.description, 200) || null;
  if (b.isActive !== undefined) o.isActive = bool(b.isActive);
  if (b.sort !== undefined) o.sort = int(b.sort, 'Tartib', { min: -10000, max: 10000 });
  return o;
}
/** FK/unique xatolarini foydalanuvchiga tushunarli qiladi. */
const dbErr = e => {
  if (e.code === '23503') return bad('Tanlangan restoran yoki kategoriya mavjud emas.');
  if (e.code === '23505') return conflict('Bu nom yoki ID allaqachon mavjud.');
  if (e.code === '23514') return bad('Qiymatlardan biri ruxsat etilgan chegaradan tashqarida.');
  return e;
};

export function adminRoutes(d) {
  const r = Router();
  const { pool, delivery, storage } = d;
  const adminLimiter = rateLimit({ windowMs: 15 * 60_000, max: d.limits.admin ?? 600, message: 'Juda ko‘p urinish. Keyinroq qayta urinib ko‘ring.' });
  r.use('/api/admin', adminLimiter, d.auth.requireAdmin);
  const actorId = req => req.actor.id;

  r.get('/api/admin/me', (req, res) => {
    const { type, id, email, role } = req.actor;
    res.json({ authType: type, userId: id, email, role });
  });

  // --- Buyurtmalar ---
  r.get('/api/admin/orders', h(async (req, res) => {
    const status = req.query.status ? String(req.query.status) : undefined;
    if (status && !ALL_DB_STATUSES.includes(status)) throw bad('Buyurtma holati noto‘g‘ri.');
    const parseDate = v => { if (!v) return undefined; const t = Date.parse(String(v)); if (!Number.isFinite(t)) throw bad('Sana noto‘g‘ri.'); return new Date(t); };
    res.json(await listOrders(pool, { status, q: req.query.q ? text(req.query.q, 100) : undefined, from: parseDate(req.query.from), to: parseDate(req.query.to),
      limit: req.query.limit, offset: req.query.offset }));
  }));

  r.get('/api/admin/orders/:id', h(async (req, res) => {
    const order = await getOrder(pool, orderIdParam(req));
    if (!order) throw notFound('Buyurtma topilmadi.');
    const [events, assignments, tracking, payments] = await Promise.all([
      listEvents(pool, order.id), listAssignmentsForOrder(pool, order.id), delivery.trackingFor(pool, order, { forAdmin: true }),
      pool.query('select id, provider, amount_tiyin, state, created_at, perform_time, cancel_time from public.payments where order_id = $1 order by id', [order.id]).then(x => x.rows),
    ]);
    const { deliveryPin, ...safe } = order; // PIN faqat mijozga ko'rinadi
    res.json({ ...safe, hasPin: Boolean(deliveryPin), location: order.deliveryLat != null ? { lat: order.deliveryLat, lng: order.deliveryLng } : null,
      events, assignments, courierLocation: tracking?.location ?? null, payments });
  }));

  r.patch('/api/admin/orders/:id', h(async (req, res) => {
    const to = req.body?.status;
    if (!STATUSES.includes(to)) throw bad('Buyurtma holati noto‘g‘ri.');
    const out = await delivery.adminSetStatus({ orderId: orderIdParam(req), to, adminId: actorId(req), actorType: req.actor.type, canSet: adminCanSet });
    res.json({ ok: true, order: out.order });
  }));

  r.post('/api/admin/orders/:id/assign', h(async (req, res) => {
    const courierId = String(req.body?.courierId || '').toLowerCase();
    if (!/^[0-9a-f-]{36}$/.test(courierId)) throw bad('Kuryerni tanlang.');
    const out = await delivery.assign({ orderId: orderIdParam(req), courierId, adminId: actorId(req) });
    res.json({ ok: true, order: out.order, assignmentId: out.assignment.id });
  }));
  r.post('/api/admin/orders/:id/unassign', h(async (req, res) => {
    const out = await delivery.unassign({ orderId: orderIdParam(req), adminId: actorId(req) });
    res.json({ ok: true, order: out.order });
  }));
  r.post('/api/admin/orders/:id/reset-pin', h(async (req, res) => res.json(await delivery.resetPinAttempts({ orderId: orderIdParam(req), adminId: actorId(req) }))));

  // --- Real vaqt hodisalari (Server-Sent Events): yangi buyurtma, holat o'zgarishi ---
  r.get('/api/admin/stream', (req, res) => {
    res.set({ 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache, no-transform', connection: 'keep-alive', 'x-accel-buffering': 'no' });
    res.flushHeaders?.();
    res.write('retry: 5000\n\n');
    const send = ev => res.write(`event: ${ev.type}\ndata: ${JSON.stringify(ev)}\n\n`);
    d.events.on('admin', send);
    const ping = setInterval(() => res.write(': ping\n\n'), 25_000);
    req.on('close', () => { clearInterval(ping); d.events.off('admin', send); });
  });

  // --- Jonli xarita: faol buyurtmalar va BARCHA tasdiqlangan kuryerlar (online/offline, bo'sh/band) ---
  r.get('/api/admin/live', h(async (req, res) => {
    const [{ rows: orders }, { rows: couriers }] = await Promise.all([
      pool.query(`select o.id, o.status, o.address, o.delivery_lat, o.delivery_lng, o.courier_id, o.total, o.created_at
                    from public.orders o where o.status <> all($1::text[]) and o.created_at > now() - interval '3 days' order by o.created_at desc limit 200`,
        [[...FINAL]]),
      pool.query(`select c.id, c.first_name, c.last_name, c.vehicle_type, c.is_online, c.last_lat, c.last_lng, c.last_location_at, c.avatar_path, c.phone,
                         a.order_id as active_order_id, a.status as active_assignment_status from public.couriers c
                    left join public.delivery_assignments a on a.courier_id = c.id and a.status in ('offered','accepted')
                   where c.status = 'approved' order by c.is_online desc, c.first_name`),
    ]);
    res.json({
      orders: orders.map(o => ({ id: o.id, status: o.status, address: o.address, total: o.total, createdAt: o.created_at, courierId: o.courier_id,
        location: o.delivery_lat != null ? { lat: o.delivery_lat, lng: o.delivery_lng } : null })),
      // GPS 2 daqiqadan eski bo'lsa — "eskirgan": real vaqt joylashuvi deb ko'rsatilmaydi
      couriers: couriers.map(c => {
        const ageSec = c.last_location_at ? Math.round((Date.now() - new Date(c.last_location_at)) / 1000) : null;
        return { id: c.id, name: `${c.first_name} ${c.last_name}`, phone: c.phone, vehicleType: c.vehicle_type, isOnline: c.is_online,
          avatarUrl: c.avatar_path ? storage?.publicUrl('avatars', c.avatar_path) ?? null : null,
          activeOrderId: c.active_order_id, activeAssignmentStatus: c.active_assignment_status, busy: Boolean(c.active_order_id),
          location: c.last_lat != null ? { lat: c.last_lat, lng: c.last_lng, at: c.last_location_at } : null, gpsAgeSec: ageSec, gpsStale: ageSec == null || ageSec > GPS_STALE_SEC, gpsState: d.gpsState.view(c.id, ageSec) };
      }),
    });
  }));

  // --- Kuryerlar hisob-kitobi (to'lovlar) ---
  r.get('/api/admin/payouts', h(async (req, res) => {
    res.json({ enabled: await d.payouts.isEnabled(), couriers: await d.payouts.balances() });
  }));
  r.get('/api/admin/couriers/:id/payouts', h(async (req, res) => {
    const id = uuidParam(req);
    const [b] = await d.payouts.balances(pool, id);
    if (!b) throw notFound('Kuryer topilmadi.');
    res.json({ enabled: await d.payouts.isEnabled(), summary: b, history: await d.payouts.history(id) });
  }));
  r.post('/api/admin/couriers/:id/payouts', h(async (req, res) => {
    const out = await d.payouts.record({ courierId: uuidParam(req), amount: req.body?.amount, note: text(req.body?.note, 300), adminId: actorId(req) });
    res.status(201).json(out);
  }));

  // --- Kuryerlar ---
  r.get('/api/admin/couriers', h(async (req, res) => {
    const status = req.query.status ? String(req.query.status) : undefined;
    if (status && !['pending', 'approved', 'blocked'].includes(status)) throw bad('Holat noto‘g‘ri.');
    const list = await listCouriers(pool, { status });
    res.json(list.map(c => ({ ...c, avatarUrl: c.avatarPath ? storage?.publicUrl('avatars', c.avatarPath) ?? null : null })));
  }));

  /** O'zimizning (internal) kuryerni admin yaratadi — darhol tasdiqlangan. */
  r.post('/api/admin/couriers', h(async (req, res) => {
    const b = req.body || {};
    const email = text(b.email, 254).toLowerCase();
    if (!EMAIL_RE.test(email)) throw bad('Email manzilini to‘g‘ri kiriting.');
    const password = validatePassword(b.password);
    const firstName = validateName(b.firstName, 'Ismni'), lastName = validateName(b.lastName, 'Familiyani');
    const phone = normalizePhone(b.phone); if (!phone) throw bad('Telefon raqamini to‘g‘ri kiriting.');
    if (!VEHICLES.includes(b.vehicleType)) throw bad('Transport turini tanlang.');
    const user = await d.authAdmin.createUser({ email, password, metadata: { full_name: `${firstName} ${lastName}`, role: 'courier' } });
    const c = await createCourier(pool, { id: user.id, email, kind: 'internal', status: 'approved', firstName, lastName, phone, vehicleType: b.vehicleType, approvedBy: actorId(req) });
    res.status(201).json(c);
  }));

  r.patch('/api/admin/couriers/:id', h(async (req, res) => {
    const id = uuidParam(req);
    const status = req.body?.status;
    if (!['approved', 'blocked'].includes(status)) throw bad('Holat: approved yoki blocked.');
    const before = await getCourier(pool, id);
    if (!before) throw notFound('Kuryer topilmadi.');
    if (status === 'blocked') {
      const { rows } = await pool.query(`select 1 from public.delivery_assignments where courier_id = $1 and status in ('offered','accepted')`, [id]);
      if (rows.length) throw conflict('Kuryerda faol buyurtma bor. Avval uni boshqa kuryerga o‘tkazing yoki bekor qiling.');
    }
    const c = await updateCourier(pool, id, { status, approvedBy: actorId(req), blockedReason: status === 'blocked' ? text(req.body?.reason, 300) || null : undefined });
    d.notifier?.courierStatusChanged({ courier: c, status });
    res.json(c);
  }));

  // --- Katalog ---
  r.get('/api/admin/catalog', h(async (req, res) => res.json(await getCatalog(pool, { includeInactive: true }))));
  const mutate = fn => h(async (req, res) => {
    let out;
    try { out = await fn(req); } catch (e) { throw dbErr(e); }
    if (!out) throw notFound('Topilmadi.');
    d.catalogCache.invalidate();
    res.status(req.method === 'POST' ? 201 : 200).json(out);
  });
  r.post('/api/admin/products', mutate(req => createProduct(pool, parseProduct(req.body || {}, { partial: false }))));
  r.patch('/api/admin/products/:id', mutate(req => updateProduct(pool, intParam(req), parseProduct(req.body || {}, { partial: true }))));
  r.post('/api/admin/restaurants', mutate(req => createRestaurant(pool, parseRestaurant(req.body || {}, { partial: false }))));
  r.patch('/api/admin/restaurants/:id', mutate(req => updateRestaurant(pool, intParam(req), parseRestaurant(req.body || {}, { partial: true }))));
  r.post('/api/admin/categories', mutate(req => createCategory(pool, parseCategory(req.body || {}, { partial: false }))));
  r.patch('/api/admin/categories/:id', mutate(req => updateCategory(pool, String(req.params.id), parseCategory(req.body || {}, { partial: true }))));
  r.put('/api/admin/uploads', express.raw({ type: IMAGE_MIME, limit: '3mb' }), h(async (req, res) => {
    if (!storage) throw bad('Rasm yuklash serverda sozlanmagan.');
    res.status(201).json(await storage.upload('catalog', 'images', req.body, req.get('content-type')));
  }));

  // --- Sozlamalar ---
  r.get('/api/admin/settings', h(async (req, res) => res.json({ courierFee: Number(await getSetting(pool, 'courier_fee', 0)) || 0 })));
  r.patch('/api/admin/settings', h(async (req, res) => {
    const fee = int(req.body?.courierFee, 'Kuryer haqi', { min: 0, max: 10_000_000 });
    await setSetting(pool, 'courier_fee', fee, actorId(req));
    res.json({ courierFee: fee });
  }));

  // --- Statistika ---
  r.get('/api/admin/stats', h(async (req, res) => {
    const days = int(req.query.days ?? 30, 'Kunlar', { min: 1, max: 365 });
    const since = `now() - interval '${days} days'`;
    const [tot, byDay, top, couriers, live] = await Promise.all([
      pool.query(`select count(*)::int orders, count(*) filter (where status = 'Yetkazildi')::int delivered,
                         count(*) filter (where status = 'Bekor qilindi')::int cancelled,
                         coalesce(sum(total) filter (where status = 'Yetkazildi'), 0)::bigint revenue,
                         coalesce(round(avg(total) filter (where status = 'Yetkazildi')), 0)::bigint avg_check
                    from public.orders where created_at >= ${since}`),
      pool.query(`select to_char(date_trunc('day', created_at at time zone 'Asia/Tashkent'), 'YYYY-MM-DD') as day, count(*)::int orders,
                         coalesce(sum(total) filter (where status = 'Yetkazildi'), 0)::bigint revenue
                    from public.orders where created_at >= ${since} group by 1 order by 1`),
      pool.query(`select (i->>'id')::int as id, max(i->>'name') as name, sum((i->>'qty')::int)::int as qty, sum((i->>'qty')::int * (i->>'price')::bigint)::bigint as revenue
                    from public.orders o, jsonb_array_elements(o.items) i
                   where o.created_at >= ${since} and o.status = 'Yetkazildi' group by 1 order by qty desc limit 10`),
      pool.query(`select c.id, c.first_name || ' ' || c.last_name as name, count(a.*) filter (where a.status = 'delivered')::int delivered,
                         count(a.*) filter (where a.status = 'rejected')::int rejected, coalesce(sum(a.earning) filter (where a.status = 'delivered'), 0)::bigint earning
                    from public.couriers c left join public.delivery_assignments a on a.courier_id = c.id and a.offered_at >= ${since}
                   group by c.id order by delivered desc limit 50`),
      pool.query(`select (select count(*) from public.couriers where status = 'approved' and is_online)::int online_couriers,
                         (select count(*) from public.couriers where status = 'pending')::int pending_couriers,
                         (select count(*) from public.orders where status <> all($1::text[]))::int active_orders`, [[...FINAL]]),
    ]);
    const t = tot.rows[0];
    res.json({ days, totals: { orders: t.orders, delivered: t.delivered, cancelled: t.cancelled, revenue: t.revenue, avgCheck: t.avg_check },
      byDay: byDay.rows, topProducts: top.rows, couriers: couriers.rows, live: live.rows[0] });
  }));

  // --- Bildirishnomalar jurnali ---
  r.get('/api/admin/notifications', h(async (req, res) => {
    const { rows } = await pool.query(
      `select id, recipient_type, order_id, channel, event, title, body, status, attempts, last_error, created_at, sent_at
         from public.notifications order by created_at desc limit 200`);
    res.json(rows.map(n => ({ id: n.id, recipientType: n.recipient_type, orderId: n.order_id, channel: n.channel, event: n.event, title: n.title,
      body: n.body, status: n.status, attempts: n.attempts, lastError: n.last_error, createdAt: n.created_at, sentAt: n.sent_at })));
  }));

  return r;
}
