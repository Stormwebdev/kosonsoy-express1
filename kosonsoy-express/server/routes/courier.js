// Kuryer kabineti. Kuryer FAQAT o'ziga biriktirilgan buyurtmani ko'radi va o'zgartiradi.
import { Router } from 'express';
import express from 'express';
import { h, bad, notFound } from '../errors.js';
import { S } from '../statuses.js';
import { text, normalizePhone } from '../orders.js';
import { updateCourier, getSetting } from '../repo/people.js';
import { getOrder } from '../repo/orders.js';
import { activeAssignmentForCourier } from '../services/delivery.js';
import { IMAGE_MIME } from '../services/storage.js';
import { rateLimit } from '../ratelimit.js';
import { VEHICLES } from './public.js';
import { GPS_REPORTS } from '../services/gps-state.js';
import { isLatLng } from '../geo.js';

export function courierRoutes(d) {
  const r = Router();
  const { pool, storage, delivery } = d;
  const anyCourier = d.auth.requireCourier({ approvedOnly: false });
  const approved = d.auth.requireCourier({ approvedOnly: true });
  const gpsLimiter = rateLimit({ windowMs: 60_000, max: d.limits.gps ?? 40, message: 'GPS juda tez-tez yuborilmoqda.', key: req => `gps:${req.user?.id}` });
  const stateLimiter = rateLimit({ windowMs: 60_000, max: d.limits.gps ?? 30, message: 'Juda ko‘p so‘rov.', key: req => `gpss:${req.user?.id}` });
  const routeLimiter = rateLimit({ windowMs: 60_000, max: d.limits.gps ?? 15, message: 'Yo‘nalish juda tez-tez so‘ralmoqda.', key: req => `route:${req.user?.id}` });
  const view = c => ({ ...c, avatarUrl: c.avatarPath ? storage?.publicUrl('avatars', c.avatarPath) ?? null : null });

  r.get('/api/courier/me', anyCourier, h(async (req, res) => res.json(view(req.courier))));

  r.patch('/api/courier/me', anyCourier, h(async (req, res) => {
    const b = req.body || {}, upd = {};
    if (b.firstName !== undefined) { upd.firstName = text(b.firstName, 60); if (!upd.firstName) throw bad('Ismni kiriting.'); }
    if (b.lastName !== undefined) { upd.lastName = text(b.lastName, 60); if (!upd.lastName) throw bad('Familiyani kiriting.'); }
    if (b.phone !== undefined) { upd.phone = normalizePhone(b.phone); if (!upd.phone) throw bad('Telefon raqamini to‘g‘ri kiriting.'); }
    if (b.vehicleType !== undefined) { if (!VEHICLES.includes(b.vehicleType)) throw bad('Transport turi noto‘g‘ri.'); upd.vehicleType = b.vehicleType; }
    res.json(view(await updateCourier(pool, req.user.id, upd)));
  }));

  r.put('/api/courier/me/avatar', anyCourier, express.raw({ type: IMAGE_MIME, limit: '2mb' }), h(async (req, res) => {
    if (!storage) throw bad('Rasm yuklash serverda sozlanmagan.');
    const up = await storage.upload('avatars', req.user.id, req.body, req.get('content-type'));
    const old = req.courier.avatarPath;
    const c = await updateCourier(pool, req.user.id, { avatarPath: up.path });
    if (old) storage.remove('avatars', old);
    res.json(view(c));
  }));

  r.post('/api/courier/me/online', approved, h(async (req, res) => {
    const online = req.body?.online === true;
    if (!online && await activeAssignmentForCourier(pool, req.user.id)) throw bad('Faol buyurtma tugamaguncha offline bo‘lib bo‘lmaydi.');
    const c = await updateCourier(pool, req.user.id, { isOnline: online });
    if (!online) d.gpsState.set(req.user.id, 'off'); // ish tugadi — kuzatuv ham tugaydi
    d.emitCourier({ id: req.user.id, isOnline: online, ...(online ? {} : { gpsState: 'off' }) });
    res.json(view(c));
  }));

  /** Joriy (taklif qilingan yoki qabul qilingan) buyurtma — mijoz ma'lumotlari faqat shu buyurtma davomida. */
  r.get('/api/courier/current', approved, h(async (req, res) => {
    const a = await activeAssignmentForCourier(pool, req.user.id);
    if (!a) return res.json({ assignment: null });
    const o = await getOrder(pool, a.orderId);
    const accepted = a.status === 'accepted';
    res.json({
      assignment: { id: a.id, status: a.status, offeredAt: a.offeredAt, respondedAt: a.respondedAt },
      order: {
        id: o.id, status: o.status, address: o.address, note: o.note, items: o.items, total: o.total,
        paymentMethod: o.paymentMethod, paymentStatus: o.paymentStatus,
        location: o.deliveryLat != null ? { lat: o.deliveryLat, lng: o.deliveryLng } : null,
        // Mijozning ismi va telefoni faqat buyurtma qabul qilingandan keyin ko'rsatiladi
        customerName: accepted ? o.customerName : null,
        customerPhone: accepted ? o.phone : null,
        pinAttemptsLeft: Math.max(0, 5 - o.pinAttempts),
      },
    });
  }));

  const assignmentId = req => { const id = Number(req.params.id); if (!Number.isInteger(id) || id < 1) throw notFound('Buyurtma topilmadi.'); return id; };

  r.post('/api/courier/assignments/:id/accept', approved, h(async (req, res) => {
    const out = await delivery.respond({ assignmentId: assignmentId(req), courierId: req.user.id, accept: true });
    res.json({ ok: true, status: out.order.status });
  }));
  r.post('/api/courier/assignments/:id/reject', approved, h(async (req, res) => {
    const out = await delivery.respond({ assignmentId: assignmentId(req), courierId: req.user.id, accept: false, reason: text(req.body?.reason, 300) });
    res.json({ ok: true, status: out.order.status });
  }));
  r.post('/api/courier/assignments/:id/depart', approved, h(async (req, res) => {
    const out = await delivery.advance({ assignmentId: assignmentId(req), courierId: req.user.id, to: S.DEPARTED });
    res.json({ ok: true, status: out.order.status });
  }));
  r.post('/api/courier/assignments/:id/arriving', approved, h(async (req, res) => {
    const out = await delivery.advance({ assignmentId: assignmentId(req), courierId: req.user.id, to: S.ARRIVING });
    res.json({ ok: true, status: out.order.status });
  }));
  r.post('/api/courier/assignments/:id/deliver', approved, h(async (req, res) => {
    const out = await delivery.deliver({ assignmentId: assignmentId(req), courierId: req.user.id, pin: req.body?.pin });
    res.json({ ok: true, status: out.order.status, earning: out.earning });
  }));

  /** GPS: bitta nuqta {lat,lng,...} yoki {points:[...]} (internet uzilganda to'plangan nuqtalar). */
  r.post('/api/courier/location', approved, gpsLimiter, h(async (req, res) => {
    const points = Array.isArray(req.body?.points) ? req.body.points : [req.body];
    res.json(await delivery.recordLocations({ courierId: req.user.id, points }));
  }));

  /** GPS holati (yoqildi / o'chirildi / ruxsat yo'q) — admin aniq sababni ko'rishi uchun. */
  r.post('/api/courier/gps-state', approved, stateLimiter, h(async (req, res) => {
    const state = req.body?.state;
    if (!GPS_REPORTS.includes(state)) throw bad('GPS holati noto‘g‘ri.');
    if (d.gpsState.set(req.user.id, state)) d.emitCourier({ id: req.user.id, gpsState: state === 'on' ? undefined : state });
    res.json({ ok: true });
  }));

  /** Ichki navigatsiya: kuryerning joriy nuqtasidan O'ZIGA biriktirilgan buyurtma manziligacha yo'l. */
  r.get('/api/courier/assignments/:id/route', approved, routeLimiter, h(async (req, res) => {
    const id = assignmentId(req);
    const from = { lat: Number(req.query.lat || NaN), lng: Number(req.query.lng || NaN) };
    if (!isLatLng(from.lat, from.lng)) throw bad('Joylashuvingiz aniqlanmadi. GPS’ni yoqing.');
    const a = await activeAssignmentForCourier(pool, req.user.id);
    if (!a || a.id !== id) throw notFound('Buyurtma topilmadi.');
    const o = await getOrder(pool, a.orderId);
    if (o.deliveryLat == null) throw bad('Bu buyurtmada xarita nuqtasi yo‘q.');
    res.json(await d.router.route(from, { lat: o.deliveryLat, lng: o.deliveryLng }, req.courier.vehicleType));
  }));

  r.get('/api/courier/history', anyCourier, h(async (req, res) => {
    const { rows } = await pool.query(
      `select a.id, a.order_id, a.status, a.offered_at, a.finished_at, a.earning, a.reject_reason, o.address, o.total, o.status as order_status
         from public.delivery_assignments a join public.orders o on o.id = a.order_id
        where a.courier_id = $1 and a.status not in ('offered','accepted') order by a.offered_at desc limit 100`, [req.user.id]);
    res.json(rows.map(x => ({ id: x.id, orderId: x.order_id, status: x.status, offeredAt: x.offered_at, finishedAt: x.finished_at,
      earning: x.earning, rejectReason: x.reject_reason, address: x.address, total: x.total, orderStatus: x.order_status })));
  }));

  /** Daromad: faqat yetkazilgan buyurtmalar (bekor qilinganlar hisoblanmaydi). */
  r.get('/api/courier/stats', anyCourier, h(async (req, res) => {
    const { rows: [s] } = await pool.query(
      `select
         count(*) filter (where status = 'delivered' and finished_at >= date_trunc('day', now() at time zone 'Asia/Tashkent') at time zone 'Asia/Tashkent')::int as today_count,
         coalesce(sum(earning) filter (where status = 'delivered' and finished_at >= date_trunc('day', now() at time zone 'Asia/Tashkent') at time zone 'Asia/Tashkent'), 0)::bigint as today_earning,
         count(*) filter (where status = 'delivered' and finished_at >= now() - interval '7 days')::int as week_count,
         coalesce(sum(earning) filter (where status = 'delivered' and finished_at >= now() - interval '7 days'), 0)::bigint as week_earning,
         count(*) filter (where status = 'delivered' and finished_at >= now() - interval '30 days')::int as month_count,
         coalesce(sum(earning) filter (where status = 'delivered' and finished_at >= now() - interval '30 days'), 0)::bigint as month_earning,
         count(*) filter (where status = 'delivered')::int as total_count,
         coalesce(sum(earning) filter (where status = 'delivered'), 0)::bigint as total_earning,
         count(*) filter (where status = 'rejected')::int as rejected_count
       from public.delivery_assignments where courier_id = $1`, [req.user.id]);
    res.json({
      today: { count: s.today_count, earning: s.today_earning }, week: { count: s.week_count, earning: s.week_earning },
      month: { count: s.month_count, earning: s.month_earning }, total: { count: s.total_count, earning: s.total_earning },
      rejected: s.rejected_count, currentFee: Number(await getSetting(pool, 'courier_fee', 0)) || 0,
      // Hisob-kitob: faqat o'z ma'lumoti (req.user.id)
      ...(await (async () => {
        const [enabled, [bal], payouts] = await Promise.all([d.payouts.isEnabled(), d.payouts.balances(pool, req.user.id), d.payouts.history(req.user.id, 30)]);
        return { payoutsEnabled: enabled, paid: bal?.paid ?? 0, pending: bal?.balance ?? 0, payouts };
      })()),
    });
  }));

  r.get('/api/courier/notifications', anyCourier, h(async (req, res) => {
    const { rows } = await pool.query(
      `select id, order_id, event, title, body, read_at, created_at from public.notifications
        where user_id = $1 and channel = 'inapp' order by created_at desc limit 50`, [req.user.id]);
    res.json({ unread: rows.filter(x => !x.read_at).length, items: rows.map(x => ({ id: x.id, orderId: x.order_id, event: x.event, title: x.title, body: x.body, read: Boolean(x.read_at), createdAt: x.created_at })) });
  }));
  r.post('/api/courier/notifications/read', anyCourier, h(async (req, res) => {
    await pool.query(`update public.notifications set read_at = now() where user_id = $1 and channel = 'inapp' and read_at is null`, [req.user.id]);
    res.json({ ok: true });
  }));

  return r;
}
