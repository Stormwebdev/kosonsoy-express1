// Buyurtmalar bilan ishlash (faqat parametrlashtirilgan SQL).
export const ORDER_COLS = `o.id, o.public_id, o.status, o.created_at, o.updated_at, o.address, o.note, o.customer_name, o.phone,
  o.payment_method, o.payment_status, o.items, o.total, o.currency, o.customer_user_id, o.delivery_lat, o.delivery_lng,
  o.courier_id, o.delivery_pin, o.pin_attempts, o.delivered_at, o.cancelled_at`;

export const mapOrder = r => r && ({
  id: r.id, publicId: r.public_id, status: r.status, createdAt: r.created_at, updatedAt: r.updated_at,
  address: r.address, note: r.note ?? '', customerName: r.customer_name ?? 'Mehmon', phone: r.phone ?? '',
  paymentMethod: r.payment_method, paymentStatus: r.payment_status, items: r.items, total: r.total, currency: r.currency,
  customerUserId: r.customer_user_id, deliveryLat: r.delivery_lat, deliveryLng: r.delivery_lng,
  courierId: r.courier_id, deliveryPin: r.delivery_pin, pinAttempts: r.pin_attempts,
  deliveredAt: r.delivered_at, cancelledAt: r.cancelled_at,
});

export async function insertOrder(db, o) {
  const { rows } = await db.query(
    `insert into public.orders (id, public_id, status, address, note, customer_name, phone, payment_method, payment_status,
       items, total, currency, customer_user_id, delivery_lat, delivery_lng, delivery_pin)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
     returning ${ORDER_COLS.replace(/o\./g, '')}`,
    [o.id, o.publicId, o.status, o.address, o.note, o.customerName, o.phone, o.paymentMethod, o.paymentStatus,
      JSON.stringify(o.items), o.total, o.currency, o.customerUserId ?? null, o.deliveryLat, o.deliveryLng, o.deliveryPin]);
  return mapOrder(rows[0]);
}

export async function getOrder(db, id, { lock = false } = {}) {
  const { rows } = await db.query(`select ${ORDER_COLS} from public.orders o where o.id = $1 ${lock ? 'for update' : ''}`, [id]);
  return mapOrder(rows[0]);
}
export async function getOrderByPublicId(db, publicId) {
  const { rows } = await db.query(`select ${ORDER_COLS} from public.orders o where o.public_id = $1`, [publicId]);
  return mapOrder(rows[0]);
}

export async function setOrderStatus(db, id, status, extra = {}) {
  const sets = ['status = $2', 'updated_at = now()'];
  const vals = [id, status];
  for (const [col, v] of Object.entries(extra)) { vals.push(v); sets.push(`${col} = $${vals.length}`); }
  const { rows } = await db.query(`update public.orders o set ${sets.join(', ')} where o.id = $1 returning ${ORDER_COLS}`, vals);
  return mapOrder(rows[0]);
}

/** Admin ro'yxati: holat, qidiruv (raqam/telefon/ism/manzil), sana bo'yicha filtr. */
export async function listOrders(db, { status, q, from, to, limit = 200, offset = 0, customerUserId } = {}) {
  const where = [], vals = [];
  const add = (sql, v) => { vals.push(v); where.push(sql.replace('?', `$${vals.length}`)); };
  if (status) add('o.status = ?', status);
  if (customerUserId) add('o.customer_user_id = ?', customerUserId);
  if (from) add('o.created_at >= ?', from);
  if (to) add('o.created_at < ?', to);
  if (q) {
    vals.push(`%${q.replace(/[\\%_]/g, m => '\\' + m)}%`);
    const p = `$${vals.length}`;
    where.push(`(o.id ilike ${p} or o.phone ilike ${p} or o.customer_name ilike ${p} or o.address ilike ${p})`);
  }
  vals.push(Math.min(Math.max(Number(limit) || 200, 1), 500), Math.max(Number(offset) || 0, 0));
  const { rows } = await db.query(
    `select ${ORDER_COLS}, c.first_name as courier_first_name, c.last_name as courier_last_name
       from public.orders o left join public.couriers c on c.id = o.courier_id
      ${where.length ? 'where ' + where.join(' and ') : ''}
      order by o.created_at desc limit $${vals.length - 1} offset $${vals.length}`, vals);
  return rows.map(r => ({ ...mapOrder(r), courierName: r.courier_first_name ? `${r.courier_first_name} ${r.courier_last_name}` : null }));
}

export async function addEvent(db, e) {
  await db.query(
    `insert into public.order_events (order_id, actor_type, actor_id, event, from_status, to_status, meta)
     values ($1,$2,$3,$4,$5,$6,$7)`,
    [e.orderId, e.actorType, e.actorId ?? null, e.event, e.fromStatus ?? null, e.toStatus ?? null, JSON.stringify(e.meta ?? {})]);
}
export async function listEvents(db, orderId) {
  const { rows } = await db.query(
    `select id, actor_type, actor_id, event, from_status, to_status, meta, created_at
       from public.order_events where order_id = $1 order by created_at, id`, [orderId]);
  return rows.map(r => ({ id: r.id, actorType: r.actor_type, actorId: r.actor_id, event: r.event, fromStatus: r.from_status, toStatus: r.to_status, meta: r.meta, createdAt: r.created_at }));
}

/** Mehmon sifatida berilgan buyurtmalarni (publicId bilan) akkauntga biriktirish. */
export async function claimOrders(db, userId, publicIds) {
  const { rowCount } = await db.query(
    `update public.orders set customer_user_id = $1 where public_id = any($2::uuid[]) and customer_user_id is null`, [userId, publicIds]);
  return rowCount;
}
