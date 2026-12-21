// Yetkazib berish holat mashinasi: biriktirish → qabul/rad → yo'lga chiqish → yaqinlashish → PIN bilan yakunlash.
// Har bir o'tish BITTA tranzaksiyada, buyurtma qatori FOR UPDATE bilan qulflangan holda bajariladi.
import { timingSafeEqual } from 'node:crypto';
import { tx } from '../db.js';
import { S, ASSIGNABLE, FINAL, GPS_ACTIVE, CUSTOMER_TRACKING } from '../statuses.js';
import { HttpError, bad, conflict, forbidden, notFound } from '../errors.js';
import { getOrder, setOrderStatus, addEvent } from '../repo/orders.js';
import { getCourier, getSetting, setCourierLocation } from '../repo/people.js';
import { distanceM, isLatLng, ARRIVING_RADIUS_M } from '../geo.js';

export const MAX_PIN_ATTEMPTS = 5;

const mapAssignment = r => r && ({
  id: r.id, orderId: r.order_id, courierId: r.courier_id, status: r.status, orderStatusBefore: r.order_status_before,
  offeredAt: r.offered_at, respondedAt: r.responded_at, departedAt: r.departed_at, arrivingAt: r.arriving_at,
  finishedAt: r.finished_at, rejectReason: r.reject_reason, earning: r.earning,
});

async function activeAssignmentForOrder(c, orderId, { lock = false } = {}) {
  const { rows } = await c.query(`select * from public.delivery_assignments where order_id = $1 and status in ('offered','accepted') ${lock ? 'for update' : ''}`, [orderId]);
  return mapAssignment(rows[0]);
}
export async function activeAssignmentForCourier(db, courierId, { lock = false } = {}) {
  const { rows } = await db.query(`select * from public.delivery_assignments where courier_id = $1 and status in ('offered','accepted') ${lock ? 'for update' : ''}`, [courierId]);
  return mapAssignment(rows[0]);
}
export async function listAssignmentsForOrder(db, orderId) {
  const { rows } = await db.query(
    `select a.*, c.first_name, c.last_name from public.delivery_assignments a join public.couriers c on c.id = a.courier_id
      where a.order_id = $1 order by a.offered_at`, [orderId]);
  return rows.map(r => ({ ...mapAssignment(r), courierName: `${r.first_name} ${r.last_name}` }));
}

/** Kuryer o'z biriktirishi bilan ishlayotganini tekshiradi va order+assignment'ni qulflaydi. */
async function lockOwned(c, assignmentId, courierId) {
  const { rows } = await c.query('select * from public.delivery_assignments where id = $1 for update', [assignmentId]);
  const a = mapAssignment(rows[0]);
  if (!a || a.courierId !== courierId) throw notFound('Buyurtma topilmadi.'); // boshqa kuryerning biriktirishi ham "topilmadi"
  const order = await getOrder(c, a.orderId, { lock: true });
  return { a, order };
}

export function createDeliveryService({ pool, notifier = null, logger = console, onLocation = () => {} }) {
  const notify = (fn, ...args) => { if (notifier) Promise.resolve(notifier[fn]?.(...args)).catch(e => logger.error(`[notify] ${e.message}`)); };

  async function assign({ orderId, courierId, adminId }) {
    const result = await tx(pool, async c => {
      const order = await getOrder(c, orderId, { lock: true });
      if (!order) throw notFound('Buyurtma topilmadi.');
      if (!ASSIGNABLE.has(order.status)) throw conflict(`“${order.status}” holatidagi buyurtmani kuryerga biriktirib bo‘lmaydi.`);
      if (order.paymentStatus === 'pending' || order.paymentStatus === 'failed') throw conflict('Buyurtma hali to‘lanmagan.');
      const courier = await getCourier(c, courierId, { lock: true });
      if (!courier) throw notFound('Kuryer topilmadi.');
      if (courier.status !== 'approved') throw conflict('Kuryer tasdiqlanmagan yoki bloklangan.');
      if (await activeAssignmentForCourier(c, courierId)) throw conflict('Bu kuryerda allaqachon faol buyurtma bor.', 'COURIER_BUSY');
      let row;
      try {
        ({ rows: [row] } = await c.query(
          `insert into public.delivery_assignments (order_id, courier_id, order_status_before, offered_by) values ($1,$2,$3,$4) returning *`,
          [orderId, courierId, order.status, adminId ?? null]));
      } catch (e) {
        if (e.code === '23505') throw conflict('Kuryer yoki buyurtma allaqachon band.', 'COURIER_BUSY');
        throw e;
      }
      const updated = await setOrderStatus(c, orderId, S.ASSIGNED, { courier_id: courierId });
      await addEvent(c, { orderId, actorType: 'admin', actorId: adminId, event: 'courier_assigned', fromStatus: order.status, toStatus: S.ASSIGNED, meta: { courierId, assignmentId: row.id } });
      return { order: updated, assignment: mapAssignment(row), courier };
    });
    notify('courierAssigned', result);
    return result;
  }

  /** Admin biriktirishni bekor qiladi (yoki buyurtma bekor qilinganda). */
  async function unassignInTx(c, order, { actorType, actorId, reason }) {
    const a = await activeAssignmentForOrder(c, order.id, { lock: true });
    if (!a) return null;
    await c.query(`update public.delivery_assignments set status = 'cancelled', finished_at = now(), reject_reason = $2 where id = $1`, [a.id, reason ?? null]);
    await addEvent(c, { orderId: order.id, actorType, actorId, event: 'assignment_cancelled', meta: { assignmentId: a.id, courierId: a.courierId } });
    return a;
  }

  async function unassign({ orderId, adminId }) {
    const result = await tx(pool, async c => {
      const order = await getOrder(c, orderId, { lock: true });
      if (!order) throw notFound('Buyurtma topilmadi.');
      const a = await unassignInTx(c, order, { actorType: 'admin', actorId: adminId, reason: 'admin' });
      if (!a) throw conflict('Bu buyurtmada faol kuryer yo‘q.');
      const back = ASSIGNABLE.has(a.orderStatusBefore) ? a.orderStatusBefore : S.PREPARING;
      const updated = await setOrderStatus(c, orderId, back, { courier_id: null });
      await addEvent(c, { orderId, actorType: 'admin', actorId: adminId, event: 'status_changed', fromStatus: order.status, toStatus: back });
      return { order: updated, assignment: a };
    });
    notify('assignmentCancelled', result);
    return result;
  }

  async function respond({ assignmentId, courierId, accept, reason }) {
    const result = await tx(pool, async c => {
      const { a, order } = await lockOwned(c, assignmentId, courierId);
      if (a.status !== 'offered') throw conflict('Bu taklifga allaqachon javob berilgan.');
      if (order.status !== S.ASSIGNED) throw conflict('Buyurtma holati o‘zgargan.');
      if (accept) {
        await c.query(`update public.delivery_assignments set status = 'accepted', responded_at = now() where id = $1`, [a.id]);
        const updated = await setOrderStatus(c, order.id, S.ACCEPTED);
        await addEvent(c, { orderId: order.id, actorType: 'courier', actorId: courierId, event: 'courier_accepted', fromStatus: order.status, toStatus: S.ACCEPTED });
        return { order: updated, accepted: true };
      }
      await c.query(`update public.delivery_assignments set status = 'rejected', responded_at = now(), finished_at = now(), reject_reason = $2 where id = $1`, [a.id, reason || null]);
      const back = ASSIGNABLE.has(a.orderStatusBefore) ? a.orderStatusBefore : S.PREPARING;
      const updated = await setOrderStatus(c, order.id, back, { courier_id: null });
      await addEvent(c, { orderId: order.id, actorType: 'courier', actorId: courierId, event: 'courier_rejected', fromStatus: order.status, toStatus: back, meta: { reason: reason || null } });
      return { order: updated, accepted: false };
    });
    notify(result.accepted ? 'orderStatusChanged' : 'courierRejected', result.order);
    return result;
  }

  async function advance({ assignmentId, courierId, to, actorType = 'courier' }) {
    const result = await tx(pool, async c => {
      const { a, order } = await lockOwned(c, assignmentId, courierId);
      if (a.status !== 'accepted') throw conflict('Buyurtma faol emas.');
      const allowed = { [S.DEPARTED]: [S.ACCEPTED], [S.ARRIVING]: [S.DEPARTED] }[to];
      if (!allowed?.includes(order.status)) throw conflict(`“${order.status}” holatidan “${to}” holatiga o‘tib bo‘lmaydi.`);
      const col = to === S.DEPARTED ? 'departed_at' : 'arriving_at';
      await c.query(`update public.delivery_assignments set ${col} = now() where id = $1`, [a.id]);
      const updated = await setOrderStatus(c, order.id, to);
      await addEvent(c, { orderId: order.id, actorType, actorId: actorType === 'courier' ? courierId : null, event: 'status_changed', fromStatus: order.status, toStatus: to });
      return { order: updated };
    });
    notify('orderStatusChanged', result.order);
    return result;
  }

  async function deliver({ assignmentId, courierId, pin }) {
    const result = await tx(pool, async c => {
      const { a, order } = await lockOwned(c, assignmentId, courierId);
      if (a.status !== 'accepted') throw conflict('Buyurtma faol emas.');
      if (order.status !== S.DEPARTED && order.status !== S.ARRIVING) throw conflict('Avval “Yo‘lga chiqdim” tugmasini bosing.');
      if (order.pinAttempts >= MAX_PIN_ATTEMPTS) throw new HttpError(423, 'PIN urinishlari tugadi. Administrator bilan bog‘laning.', 'PIN_LOCKED');
      const given = String(pin ?? '');
      const ok = /^[0-9]{4}$/.test(given) && order.deliveryPin && timingSafeEqual(Buffer.from(given), Buffer.from(order.deliveryPin));
      if (!ok) {
        const { rows: [r] } = await c.query('update public.orders set pin_attempts = pin_attempts + 1 where id = $1 returning pin_attempts', [order.id]);
        await addEvent(c, { orderId: order.id, actorType: 'courier', actorId: courierId, event: 'pin_failed', meta: { attempts: r.pin_attempts } });
        return { failed: true, attemptsLeft: Math.max(0, MAX_PIN_ATTEMPTS - r.pin_attempts) };
      }
      const fee = Number(await getSetting(c, 'courier_fee', 0)) || 0;
      await c.query(`update public.delivery_assignments set status = 'delivered', finished_at = now(), earning = $2 where id = $1`, [a.id, fee]);
      const updated = await setOrderStatus(c, order.id, S.DELIVERED, { delivered_at: new Date() });
      await addEvent(c, { orderId: order.id, actorType: 'courier', actorId: courierId, event: 'delivered', fromStatus: order.status, toStatus: S.DELIVERED, meta: { earning: fee } });
      return { order: updated, earning: fee };
    });
    // PIN xatosi tranzaksiyada saqlanadi (urinishlar soni), so'ng foydalanuvchiga xato qaytariladi
    if (result.failed) {
      throw new HttpError(result.attemptsLeft === 0 ? 423 : 400,
        result.attemptsLeft === 0 ? 'PIN urinishlari tugadi. Administrator bilan bog‘laning.' : `PIN noto‘g‘ri. Qolgan urinishlar: ${result.attemptsLeft}.`,
        result.attemptsLeft === 0 ? 'PIN_LOCKED' : 'PIN_WRONG');
    }
    notify('orderStatusChanged', result.order);
    return result;
  }

  /** Admin holatni qo'lda o'zgartiradi (bekor qilish faol biriktirishni ham bekor qiladi). */
  async function adminSetStatus({ orderId, to, adminId, actorType = 'admin', canSet }) {
    const result = await tx(pool, async c => {
      const order = await getOrder(c, orderId, { lock: true });
      if (!order) throw notFound('Buyurtma topilmadi.');
      const active = await activeAssignmentForOrder(c, orderId);
      if (!canSet(order.status, to, { hasActiveAssignment: Boolean(active) })) {
        throw conflict(`“${order.status}” holatidan “${to}” holatiga qo‘lda o‘tkazib bo‘lmaydi.`);
      }
      const extra = {};
      if (to === S.CANCELLED) {
        await unassignInTx(c, order, { actorType, actorId: adminId, reason: 'order_cancelled' });
        extra.cancelled_at = new Date();
        extra.courier_id = null;
      }
      if (to === S.DELIVERED) extra.delivered_at = new Date();
      const updated = await setOrderStatus(c, orderId, to, extra);
      await addEvent(c, { orderId, actorType, actorId: adminId, event: 'status_changed', fromStatus: order.status, toStatus: to });
      return { order: updated, before: order, cancelledCourierId: to === S.CANCELLED ? active?.courierId ?? null : null };
    });
    notify('orderStatusChanged', result.order, { cancelledCourierId: result.cancelledCourierId });
    return result;
  }

  async function resetPinAttempts({ orderId, adminId }) {
    return tx(pool, async c => {
      const order = await getOrder(c, orderId, { lock: true });
      if (!order) throw notFound('Buyurtma topilmadi.');
      await c.query('update public.orders set pin_attempts = 0 where id = $1', [orderId]);
      await addEvent(c, { orderId, actorType: 'admin', actorId: adminId, event: 'pin_reset' });
      return { ok: true };
    });
  }

  /**
   * GPS nuqtalari. Ikki rejim:
   *   1) QABUL QILINGAN faol buyurtma (GPS_ACTIVE) — to'liq kuzatuv: tarix yoziladi, mijoz yo'lda ko'radi (tracking: true);
   *   2) buyurtma yo'q, lekin kuryer ONLINE — faqat OXIRGI nuqta yangilanadi (tarixsiz), uni faqat admin ko'radi (live: true).
   * Kuryer offline bo'lsa hech narsa saqlanmaydi.
   * Yetkazish nuqtasiga 300 m dan yaqinlashsa — holat avtomatik "Yetkazilmoqda".
   */
  async function recordLocations({ courierId, points, now = Date.now() }) {
    if (!Array.isArray(points) || points.length < 1 || points.length > 30) throw bad('GPS ma’lumotlari noto‘g‘ri.');
    const clean = [];
    for (const p of points) {
      const lat = Number(p?.lat), lng = Number(p?.lng);
      const t = p?.recordedAt ? Date.parse(p.recordedAt) : now;
      const acc = p?.accuracy == null ? null : Number(p.accuracy);
      if (!isLatLng(lat, lng) || !Number.isFinite(t)) continue;
      if (t > now + 60_000 || t < now - 10 * 60_000) continue; // juda eski yoki kelajakdagi nuqtalar tashlanadi
      if (acc != null && (!Number.isFinite(acc) || acc < 0 || acc > 500)) continue; // juda noaniq nuqta
      clean.push({ lat, lng, acc, heading: Number.isFinite(Number(p.heading)) ? Number(p.heading) : null, speed: Number.isFinite(Number(p.speed)) ? Number(p.speed) : null, at: new Date(t) });
    }
    const result = await tx(pool, async c => {
      const courier = await getCourier(c, courierId);
      if (!courier || courier.status !== 'approved') throw forbidden('Kuryer faol emas.');
      const a = await activeAssignmentForCourier(c, courierId, { lock: true });
      const order = a?.status === 'accepted' ? await getOrder(c, a.orderId, { lock: true }) : null;
      clean.sort((x, y) => x.at - y.at);
      if (!order || !GPS_ACTIVE.has(order.status)) {
        const last = clean[clean.length - 1];
        if (!courier.isOnline) return { accepted: 0, tracking: false, live: false };
        if (last) await setCourierLocation(c, courierId, last.lat, last.lng, last.at);
        return { accepted: 0, tracking: false, live: true, last };
      }
      if (!clean.length) return { accepted: 0, tracking: true, live: true, status: order.status };
      const vals = [], params = [];
      for (const p of clean) {
        params.push(courierId, a.id, p.lat, p.lng, p.acc, p.heading, p.speed, p.at);
        const n = params.length;
        vals.push(`($${n - 7},$${n - 6},$${n - 5},$${n - 4},$${n - 3},$${n - 2},$${n - 1},$${n})`);
      }
      await c.query(`insert into public.courier_locations (courier_id, assignment_id, lat, lng, accuracy_m, heading, speed_mps, recorded_at) values ${vals.join(',')}`, params);
      const last = clean[clean.length - 1];
      await setCourierLocation(c, courierId, last.lat, last.lng, last.at);
      let status = order.status, changed = null;
      if (order.status === S.DEPARTED && order.deliveryLat != null
        && distanceM(last, { lat: order.deliveryLat, lng: order.deliveryLng }) <= ARRIVING_RADIUS_M) {
        await c.query(`update public.delivery_assignments set arriving_at = now() where id = $1`, [a.id]);
        changed = await setOrderStatus(c, order.id, S.ARRIVING);
        await addEvent(c, { orderId: order.id, actorType: 'system', event: 'status_changed', fromStatus: order.status, toStatus: S.ARRIVING, meta: { reason: 'near_destination' } });
        status = S.ARRIVING;
      }
      return { accepted: clean.length, tracking: true, live: true, status, changed, last };
    });
    if (result.changed) notify('orderStatusChanged', result.changed);
    if (result.last) onLocation({ courierId, lat: result.last.lat, lng: result.last.lng, at: result.last.at });
    delete result.changed;
    delete result.last;
    return result;
  }

  /** Mijoz/admin uchun kuryerning oxirgi nuqtasi (faqat ruxsat etilgan holatlarda). */
  async function trackingFor(db, order, { forAdmin = false } = {}) {
    if (!order.courierId) return null;
    const visible = forAdmin ? !FINAL.has(order.status) : CUSTOMER_TRACKING.has(order.status);
    const { rows: [c] } = await db.query('select first_name, vehicle_type, last_lat, last_lng, last_location_at from public.couriers where id = $1', [order.courierId]);
    if (!c) return null;
    const courier = { firstName: c.first_name, vehicleType: c.vehicle_type };
    if (!visible || c.last_lat == null) return { courier, location: null };
    return { courier, location: { lat: c.last_lat, lng: c.last_lng, at: c.last_location_at } };
  }

  return { assign, unassign, respond, advance, deliver, adminSetStatus, resetPinAttempts, recordLocations, trackingFor };
}
