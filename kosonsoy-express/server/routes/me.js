// Kirgan foydalanuvchining shaxsiy kabineti. Har bir so'rov FAQAT req.user.id ga tegishli ma'lumot bilan ishlaydi.
import { Router } from 'express';
import express from 'express';
import { h, bad, notFound } from '../errors.js';
import { text, normalizePhone, publicView, isUuid } from '../orders.js';
import { ensureProfile, updateProfile, listAddresses, countAddresses, createAddress, updateAddress, deleteAddress, getCourier, getStaff } from '../repo/people.js';
import { listOrders, claimOrders } from '../repo/orders.js';
import { IMAGE_MIME } from '../services/storage.js';
import { inBbox, isLatLng } from '../geo.js';
import { EXPO_TOKEN_RE } from '../services/channels.js';

const LABELS = ['home', 'work', 'other'];
const MAX_ADDRESSES = 10;

export function parseAddress(body, bbox, { partial = false } = {}) {
  const out = {};
  if (!partial || body.label !== undefined) { if (!LABELS.includes(body.label)) throw bad('Manzil turini tanlang (uy, ish yoki boshqa).'); out.label = body.label; }
  if (!partial || body.address !== undefined) { const a = text(body.address, 500); if (a.length < 6) throw bad('Manzilni to‘liq kiriting.'); out.address = a; }
  if (body.title !== undefined) out.title = text(body.title, 60) || null;
  if (body.note !== undefined) out.note = text(body.note, 500);
  else if (!partial) out.note = '';
  if (!partial || body.lat !== undefined || body.lng !== undefined) {
    const lat = Number(body.lat), lng = Number(body.lng);
    if (!isLatLng(lat, lng)) throw bad('Xaritadan nuqtani tanlang.');
    if (!inBbox(bbox, lat, lng)) throw bad('Bu manzil yetkazib berish hududidan tashqarida.');
    out.lat = lat; out.lng = lng;
  }
  if (body.isDefault !== undefined) out.isDefault = Boolean(body.isDefault);
  return out;
}

export function meRoutes(d) {
  const r = Router();
  const { pool, storage } = d;
  const avatarUrl = (p, user) => p ? storage?.publicUrl('avatars', p) ?? null : user?.avatarUrl ?? null;

  const profileView = (p, user, extra = {}) => ({
    id: p.id, email: p.email ?? user.email, firstName: p.firstName, lastName: p.lastName, phone: p.phone,
    phoneVerified: p.phoneVerified, avatarUrl: avatarUrl(p.avatarPath, user), ...extra,
  });

  r.use('/api/me', d.auth.requireUser);

  r.get('/api/me', h(async (req, res) => {
    const [first, ...rest] = (req.user.fullName || '').split(' ');
    const { profile, created } = await ensureProfile(pool, { id: req.user.id, email: req.user.email, firstName: first || null, lastName: rest.join(' ') || null });
    if (created) { await updateProfile(pool, req.user.id, { welcomeSentAt: new Date() }); d.notifier?.welcome({ userId: req.user.id, phone: null }); }
    const [courier, staff] = await Promise.all([getCourier(pool, req.user.id), getStaff(pool, req.user.id)]);
    res.json(profileView(profile, req.user, { roles: { courier: courier?.status ?? null, admin: Boolean(staff?.isActive) } }));
  }));

  r.patch('/api/me', h(async (req, res) => {
    const b = req.body || {}, upd = {};
    if (b.firstName !== undefined) { upd.firstName = text(b.firstName, 60); if (!upd.firstName) throw bad('Ismingizni kiriting.'); }
    if (b.lastName !== undefined) upd.lastName = text(b.lastName, 60) || null;
    if (b.phone !== undefined) {
      if (b.phone === '' || b.phone === null) upd.phone = null;
      else { upd.phone = normalizePhone(b.phone); if (!upd.phone) throw bad('Telefon raqamini to‘g‘ri kiriting.'); }
    }
    await ensureProfile(pool, { id: req.user.id, email: req.user.email });
    const p = await updateProfile(pool, req.user.id, upd);
    res.json(profileView(p, req.user));
  }));

  r.put('/api/me/avatar', express.raw({ type: IMAGE_MIME, limit: '2mb' }), h(async (req, res) => {
    if (!storage) throw bad('Rasm yuklash serverda sozlanmagan.');
    const { profile } = await ensureProfile(pool, { id: req.user.id, email: req.user.email });
    const up = await storage.upload('avatars', req.user.id, req.body, req.get('content-type'));
    const p = await updateProfile(pool, req.user.id, { avatarPath: up.path });
    if (profile.avatarPath) storage.remove('avatars', profile.avatarPath);
    res.json(profileView(p, req.user));
  }));

  // --- Manzillar ---
  r.get('/api/me/addresses', h(async (req, res) => res.json(await listAddresses(pool, req.user.id))));
  r.post('/api/me/addresses', h(async (req, res) => {
    const a = parseAddress(req.body || {}, d.cfg.bbox);
    if (await countAddresses(pool, req.user.id) >= MAX_ADDRESSES) throw bad(`Ko‘pi bilan ${MAX_ADDRESSES} ta manzil saqlash mumkin.`);
    res.status(201).json(await createAddress(pool, req.user.id, a));
  }));
  r.patch('/api/me/addresses/:id', h(async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) throw notFound('Manzil topilmadi.');
    const a = await updateAddress(pool, req.user.id, id, parseAddress(req.body || {}, d.cfg.bbox, { partial: true }));
    if (!a) throw notFound('Manzil topilmadi.');
    res.json(a);
  }));
  r.delete('/api/me/addresses/:id', h(async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || !(await deleteAddress(pool, req.user.id, id))) throw notFound('Manzil topilmadi.');
    res.json({ ok: true });
  }));

  // --- Buyurtmalar tarixi ---
  r.get('/api/me/orders', h(async (req, res) => {
    const rows = await listOrders(pool, { customerUserId: req.user.id, limit: 100 });
    res.json(rows.map(o => ({ ...publicView(o), courierName: o.courierName ? o.courierName.split(' ')[0] : null })));
  }));
  /** Mehmon sifatida shu brauzerda berilgan buyurtmalarni akkauntga biriktirish (publicId — maxfiy). */
  r.post('/api/me/orders/claim', h(async (req, res) => {
    const ids = Array.isArray(req.body?.publicIds) ? req.body.publicIds.filter(isUuid).slice(0, 50).map(s => s.toLowerCase()) : [];
    res.json({ claimed: ids.length ? await claimOrders(pool, req.user.id, ids) : 0 });
  }));

  // --- Bildirishnomalar (in-app) ---
  r.get('/api/me/notifications', h(async (req, res) => {
    const { rows } = await pool.query(
      `select n.id, n.order_id, o.public_id, n.event, n.title, n.body, n.read_at, n.created_at from public.notifications n
         left join public.orders o on o.id = n.order_id and o.customer_user_id = n.user_id
        where n.user_id = $1 and n.channel = 'inapp' and n.recipient_type = 'customer' order by n.id desc limit 50`, [req.user.id]);
    res.json({ unread: rows.filter(x => !x.read_at).length, items: rows.map(x => ({ id: x.id, orderId: x.order_id, publicId: x.public_id ?? null, event: x.event, title: x.title, body: x.body, read: Boolean(x.read_at), createdAt: x.created_at })) });
  }));
  r.post('/api/me/notifications/read', h(async (req, res) => {
    await pool.query(`update public.notifications set read_at = now() where user_id = $1 and channel = 'inapp' and recipient_type = 'customer' and read_at is null`, [req.user.id]);
    res.json({ ok: true });
  }));

  // --- Web Push obunalari ---
  r.post('/api/me/push-subscriptions', h(async (req, res) => {
    const s = req.body || {};
    // Mobil ilova (Expo). Telefonda boshqa hisobga kirilsa, token yangi hisobga o'tadi (endpoint yagona).
    if (s.expoToken !== undefined) {
      if (typeof s.expoToken !== 'string' || !EXPO_TOKEN_RE.test(s.expoToken) || !['customer', 'courier', 'admin'].includes(s.app)) throw bad('Push obunasi noto‘g‘ri.');
      await pool.query(
        `insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, user_agent) values ($1,$2,$3,'expo',$4)
         on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh`,
        [req.user.id, 'expo:' + s.expoToken, s.app, text(req.get('user-agent'), 300) || null]);
      return res.status(201).json({ ok: true });
    }
    const endpoint = typeof s.endpoint === 'string' ? s.endpoint : '';
    if (!/^https:\/\//.test(endpoint) || endpoint.length > 1000 || typeof s.keys?.p256dh !== 'string' || typeof s.keys?.auth !== 'string'
      || s.keys.p256dh.length > 200 || s.keys.auth.length > 100) throw bad('Push obunasi noto‘g‘ri.');
    await pool.query(
      `insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, user_agent) values ($1,$2,$3,$4,$5)
       on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth`,
      [req.user.id, endpoint, s.keys.p256dh, s.keys.auth, text(req.get('user-agent'), 300) || null]);
    res.status(201).json({ ok: true });
  }));
  r.delete('/api/me/push-subscriptions', h(async (req, res) => {
    await pool.query('delete from public.push_subscriptions where user_id = $1 and endpoint = $2', [req.user.id, req.body?.expoToken ? 'expo:' + req.body.expoToken : String(req.body?.endpoint || '')]);
    res.json({ ok: true });
  }));

  return r;
}
