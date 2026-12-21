// Profillar, manzillar, kuryerlar, adminlar (staff) va sozlamalar.
export const mapProfile = r => r && ({
  id: r.id, email: r.email, firstName: r.first_name, lastName: r.last_name, phone: r.phone,
  phoneVerified: Boolean(r.phone_verified_at), avatarPath: r.avatar_path, welcomeSentAt: r.welcome_sent_at, createdAt: r.created_at,
});
export const mapCourier = r => r && ({
  id: r.id, email: r.email, kind: r.kind, status: r.status, firstName: r.first_name, lastName: r.last_name, phone: r.phone,
  vehicleType: r.vehicle_type, avatarPath: r.avatar_path, isOnline: r.is_online,
  lastLocation: r.last_lat != null ? { lat: r.last_lat, lng: r.last_lng, at: r.last_location_at } : null,
  approvedAt: r.approved_at, blockedReason: r.blocked_reason, createdAt: r.created_at,
});
const mapAddress = r => ({ id: r.id, label: r.label, title: r.title, address: r.address, note: r.note, lat: r.lat, lng: r.lng, isDefault: r.is_default, createdAt: r.created_at });

// --- staff ---
export async function getStaff(db, userId) {
  const { rows } = await db.query('select user_id, role, is_active from public.staff where user_id = $1', [userId]);
  return rows[0] ? { userId: rows[0].user_id, role: rows[0].role, isActive: rows[0].is_active === true } : null;
}

// --- profiles ---
export async function getProfile(db, id) {
  const { rows } = await db.query('select * from public.profiles where id = $1', [id]);
  return mapProfile(rows[0]);
}
/** Profil bo'lmasa yaratadi; { profile, created } qaytaradi. */
export async function ensureProfile(db, { id, email, firstName = null, lastName = null }) {
  const ins = await db.query(
    `insert into public.profiles (id, email, first_name, last_name) values ($1,$2,$3,$4)
     on conflict (id) do nothing returning *`, [id, email ?? null, firstName, lastName]);
  if (ins.rows[0]) return { profile: mapProfile(ins.rows[0]), created: true };
  return { profile: await getProfile(db, id), created: false };
}
export async function updateProfile(db, id, d) {
  const map = { firstName: 'first_name', lastName: 'last_name', phone: 'phone', avatarPath: 'avatar_path', welcomeSentAt: 'welcome_sent_at' };
  const sets = [], vals = [id];
  for (const [k, col] of Object.entries(map)) if (d[k] !== undefined) { vals.push(d[k]); sets.push(`${col} = $${vals.length}`); }
  if (d.phone !== undefined) sets.push('phone_verified_at = null');
  if (!sets.length) return getProfile(db, id);
  const { rows } = await db.query(`update public.profiles set ${sets.join(', ')}, updated_at = now() where id = $1 returning *`, vals);
  return mapProfile(rows[0]);
}

// --- addresses ---
export async function listAddresses(db, userId) {
  const { rows } = await db.query('select * from public.addresses where user_id = $1 order by is_default desc, created_at desc', [userId]);
  return rows.map(mapAddress);
}
export async function countAddresses(db, userId) {
  return (await db.query('select count(*)::int n from public.addresses where user_id = $1', [userId])).rows[0].n;
}
export async function createAddress(db, userId, a) {
  if (a.isDefault) await db.query('update public.addresses set is_default = false where user_id = $1 and is_default', [userId]);
  const { rows } = await db.query(
    `insert into public.addresses (user_id, label, title, address, note, lat, lng, is_default) values ($1,$2,$3,$4,$5,$6,$7,$8) returning *`,
    [userId, a.label, a.title, a.address, a.note, a.lat, a.lng, Boolean(a.isDefault)]);
  return mapAddress(rows[0]);
}
export async function updateAddress(db, userId, id, a) {
  if (a.isDefault) await db.query('update public.addresses set is_default = false where user_id = $1 and is_default and id <> $2', [userId, id]);
  const map = { label: 'label', title: 'title', address: 'address', note: 'note', lat: 'lat', lng: 'lng', isDefault: 'is_default' };
  const sets = [], vals = [id, userId];
  for (const [k, col] of Object.entries(map)) if (a[k] !== undefined) { vals.push(a[k]); sets.push(`${col} = $${vals.length}`); }
  if (!sets.length) return null;
  const { rows } = await db.query(`update public.addresses set ${sets.join(', ')} where id = $1 and user_id = $2 returning *`, vals);
  return rows[0] ? mapAddress(rows[0]) : null;
}
export async function deleteAddress(db, userId, id) {
  return (await db.query('delete from public.addresses where id = $1 and user_id = $2', [id, userId])).rowCount > 0;
}

// --- couriers ---
export async function getCourier(db, id, { lock = false } = {}) {
  const { rows } = await db.query(`select * from public.couriers where id = $1 ${lock ? 'for update' : ''}`, [id]);
  return mapCourier(rows[0]);
}
export async function createCourier(db, c) {
  const { rows } = await db.query(
    `insert into public.couriers (id, email, kind, status, first_name, last_name, phone, vehicle_type, approved_at, approved_by)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning *`,
    [c.id, c.email, c.kind, c.status, c.firstName, c.lastName, c.phone, c.vehicleType,
      c.status === 'approved' ? new Date() : null, c.status === 'approved' ? c.approvedBy ?? null : null]);
  return mapCourier(rows[0]);
}
export async function updateCourier(db, id, d) {
  const map = { firstName: 'first_name', lastName: 'last_name', phone: 'phone', vehicleType: 'vehicle_type', avatarPath: 'avatar_path', isOnline: 'is_online', status: 'status', blockedReason: 'blocked_reason' };
  const sets = [], vals = [id];
  for (const [k, col] of Object.entries(map)) if (d[k] !== undefined) { vals.push(d[k]); sets.push(`${col} = $${vals.length}`); }
  if (d.status === 'approved') { vals.push(d.approvedBy ?? null); sets.push(`approved_at = now(), approved_by = $${vals.length}, blocked_reason = null`); }
  if (d.status === 'blocked') sets.push('is_online = false');
  if (!sets.length) return getCourier(db, id);
  const { rows } = await db.query(`update public.couriers set ${sets.join(', ')}, updated_at = now() where id = $1 returning *`, vals);
  return mapCourier(rows[0]);
}
export async function setCourierLocation(db, id, lat, lng, at) {
  // Kechikib kelgan (offline navbatdagi) nuqta yangisining ustiga yozilmaydi
  await db.query('update public.couriers set last_lat = $2, last_lng = $3, last_location_at = $4 where id = $1 and (last_location_at is null or last_location_at <= $4)', [id, lat, lng, at]);
}
export async function listCouriers(db, { status } = {}) {
  const { rows } = await db.query(
    `select c.*, a.id as active_assignment_id, a.order_id as active_order_id, a.status as active_assignment_status
       from public.couriers c
       left join public.delivery_assignments a on a.courier_id = c.id and a.status in ('offered','accepted')
      ${status ? 'where c.status = $1' : ''} order by c.status, c.created_at desc`, status ? [status] : []);
  return rows.map(r => ({ ...mapCourier(r), activeOrderId: r.active_order_id, activeAssignmentStatus: r.active_assignment_status }));
}

// --- settings ---
export async function getSetting(db, key, fallback = null) {
  const { rows } = await db.query('select value from public.app_settings where key = $1', [key]);
  return rows[0] ? rows[0].value : fallback;
}
export async function setSetting(db, key, value, userId) {
  await db.query(
    `insert into public.app_settings (key, value, updated_by) values ($1, $2::jsonb, $3)
     on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now()`,
    [key, JSON.stringify(value), userId ?? null]);
}
