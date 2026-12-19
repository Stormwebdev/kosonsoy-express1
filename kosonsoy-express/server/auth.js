import { createHash, timingSafeEqual } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

// Autentifikatsiya va avtorizatsiya.
//  * Barcha foydalanuvchilar: "Authorization: Bearer <Supabase JWT>" (imzo + muddat getClaims bilan tekshiriladi).
//  * Rollar FAQAT serverda, bazadan aniqlanadi: staff (admin), couriers (kuryer + holati), qolganlari — mijoz.
//  * ADMIN_KEY: admin uchun o'tish davri zaxirasi (keyFallback=true bo'lsa).
// Tokenlar, kalitlar va parollar hech qachon logga yozilmaydi.

const digest = s => createHash('sha256').update(String(s)).digest();
const BEARER_RE = /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/;
const deny = (res, status, error) => res.status(status).json({ error });

/** Supabase JWT'ni tekshiradi (imzo + muddat). Faqat claims qaytaradi; xatoda token matnisiz xato tashlaydi. */
export function createSupabaseVerifier({ url, key }) {
  const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  return async jwt => {
    let result;
    try { result = await client.auth.getClaims(jwt); }
    catch { throw new Error('token tekshiruvi muvaffaqiyatsiz'); }
    if (result.error || !result.data?.claims) throw new Error(result.error?.name || 'token yaroqsiz');
    return result.data.claims;
  };
}

/** Supabase Auth Admin API orqali foydalanuvchi yaratish (email darhol tasdiqlangan — SMTP talab qilinmaydi). */
export function createSupabaseAuthAdmin({ url, key }) {
  const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  return {
    async createUser({ email, password, metadata = {} }) {
      const { data, error } = await client.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: metadata });
      if (error) {
        const e = new Error(/already|registered|exists/i.test(error.message) ? 'Bu email bilan hisob allaqachon mavjud.' : 'Hisob yaratib bo‘lmadi.');
        e.status = /already|registered|exists/i.test(error.message) ? 409 : 400;
        throw e;
      }
      return { id: data.user.id, email: data.user.email };
    },
  };
}

/**
 * @param {object} o
 * @param {(jwt:string)=>Promise<object>|null} o.verifyToken
 * @param {(userId:string)=>Promise<{role,isActive}|null>} o.getStaff
 * @param {(userId:string)=>Promise<{status}|null>} o.getCourier
 */
export function createAuth({ verifyToken, getStaff, getCourier = async () => null, adminKey, keyFallback, logger = console, cacheMs = 30_000, now = Date.now }) {
  const keyDigest = keyFallback && adminKey ? digest(adminKey) : null;
  const staffCache = new Map();

  async function lookupStaff(userId) {
    const hit = staffCache.get(userId);
    if (hit && hit.exp > now()) return hit.staff;
    const staff = await getStaff(userId);
    staffCache.set(userId, { staff, exp: now() + (staff ? cacheMs : Math.min(cacheMs, 5_000)) });
    if (staffCache.size > 1000) staffCache.delete(staffCache.keys().next().value);
    return staff;
  }

  /** Bearer tokenni tekshiradi. undefined — token yo'q; null — yaroqsiz; false — imzo to'g'ri, lekin foydalanuvchi tokeni emas; obyekt — foydalanuvchi. */
  async function readUser(req) {
    const header = req.get('authorization');
    if (header === undefined) return undefined;
    if (!verifyToken) return null;
    const m = BEARER_RE.exec(header.trim());
    if (!m) return null;
    let claims;
    try { claims = await verifyToken(m[1]); }
    catch (e) { logger.warn(`[auth] token rad etildi: ${e.message}`); return null; }
    if (!claims || typeof claims.sub !== 'string' || claims.role !== 'authenticated') return false;
    const meta = claims.user_metadata && typeof claims.user_metadata === 'object' ? claims.user_metadata : {};
    return {
      id: claims.sub,
      email: typeof claims.email === 'string' ? claims.email : null,
      isAnonymous: claims.is_anonymous === true,
      fullName: typeof meta.full_name === 'string' ? meta.full_name : typeof meta.name === 'string' ? meta.name : null,
      avatarUrl: typeof meta.avatar_url === 'string' && /^https:\/\//.test(meta.avatar_url) ? meta.avatar_url : null,
    };
  }

  /** Token bo'lsa tekshiradi (req.user), bo'lmasa mehmon sifatida davom etadi. Yaroqsiz token — 401. */
  const optionalUser = async (req, res, next) => {
    try {
      const u = await readUser(req);
      if (u === null) return deny(res, 401, 'Sessiya yaroqsiz yoki muddati tugagan. Qayta kiring.');
      if (u === false) return deny(res, 403, 'Bu token bilan kirib bo‘lmaydi.');
      if (u && !u.isAnonymous) req.user = u;
      next();
    } catch (e) { next(e); }
  };

  const requireUser = async (req, res, next) => {
    try {
      const u = await readUser(req);
      if (u === undefined) return deny(res, 401, 'Tizimga kiring.');
      if (u === null) return deny(res, 401, 'Sessiya yaroqsiz yoki muddati tugagan. Qayta kiring.');
      if (u === false || u.isAnonymous) return deny(res, 403, 'Bu amal uchun ro‘yxatdan o‘ting.');
      req.user = u;
      next();
    } catch (e) { next(e); }
  };

  /** Kuryer: couriers jadvalida bo'lishi kerak. approvedOnly=true bo'lsa — faqat tasdiqlangan. */
  const requireCourier = ({ approvedOnly = true } = {}) => async (req, res, next) => {
    requireUser(req, res, async err => {
      if (err) return next(err);
      try {
        const courier = await getCourier(req.user.id);
        if (!courier) return deny(res, 403, 'Bu hisob kuryer sifatida ro‘yxatdan o‘tmagan.');
        if (approvedOnly && courier.status !== 'approved') {
          return deny(res, 403, courier.status === 'blocked' ? 'Hisobingiz bloklangan.' : 'Hisobingiz hali administrator tomonidan tasdiqlanmagan.');
        }
        req.courier = courier;
        next();
      } catch (e) { next(e); }
    });
  };

  async function requireAdmin(req, res, next) {
    try {
      const header = req.get('authorization');
      if (header !== undefined) {
        // Authorization berilgan bo'lsa, faqat u tekshiriladi (zaxira kalitga o'tilmaydi).
        if (!verifyToken) return deny(res, 503, 'Email orqali kirish serverda sozlanmagan.');
        if (!BEARER_RE.test(header.trim())) return deny(res, 401, 'Admin ruxsati talab qilinadi.');
        const u = await readUser(req);
        if (u === null) return deny(res, 401, 'Sessiya yaroqsiz yoki muddati tugagan. Qayta kiring.');
        if (u === false || u.isAnonymous) return deny(res, 403, 'Bu akkauntda admin huquqi yo‘q.');
        const staff = await lookupStaff(u.id);
        if (!staff || staff.isActive !== true || staff.role !== 'admin') return deny(res, 403, 'Bu akkauntda admin huquqi yo‘q.');
        req.actor = { type: 'admin', id: u.id, email: u.email, role: staff.role };
        return next();
      }
      const key = req.get('x-admin-key');
      if (key !== undefined) {
        if (!keyDigest) return deny(res, 401, 'Admin kaliti bilan kirish o‘chirilgan. Email orqali kiring.');
        if (!timingSafeEqual(digest(key), keyDigest)) return deny(res, 401, 'Admin ruxsati talab qilinadi.');
        req.actor = { type: 'admin_key', id: null, email: null, role: 'admin' };
        return next();
      }
      return deny(res, 401, 'Admin ruxsati talab qilinadi.');
    } catch (e) { next(e); }
  }

  return { optionalUser, requireUser, requireCourier, requireAdmin, clearCache: () => staffCache.clear() };
}

/** Eski nom bilan moslik (1-bosqich testlari va kodi uchun). */
export function createAdminAuth(o) {
  const a = createAuth(o);
  return { requireAdmin: a.requireAdmin, clearCache: a.clearCache };
}
