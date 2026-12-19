import { createHash, timingSafeEqual } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

// Admin autentifikatsiyasi.
//  1) Asosiy usul: "Authorization: Bearer <Supabase JWT>" + public.staff jadvalidagi faol admin.
//  2) O'tish davri zaxirasi: "x-admin-key" (faqat keyFallback=true bo'lsa).
// Xavfsizlik: tokenlar, kalitlar va parollar hech qachon logga yozilmaydi.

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

/**
 * @param {object} o
 * @param {(jwt:string)=>Promise<object>|null} o.verifyToken  null bo'lsa, email orqali kirish o'chiq.
 * @param {(userId:string)=>Promise<{role:string,isActive:boolean}|null>} o.getStaff
 * @param {string|undefined} o.adminKey
 * @param {boolean} o.keyFallback
 */
export function createAdminAuth({ verifyToken, getStaff, adminKey, keyFallback, logger = console, cacheMs = 30_000, now = Date.now }) {
  const keyDigest = keyFallback && adminKey ? digest(adminKey) : null;
  const cache = new Map(); // userId -> { staff, exp }  (faqat muvaffaqiyatli o'qishlar keshlanadi)

  async function lookupStaff(userId) {
    const hit = cache.get(userId);
    if (hit && hit.exp > now()) return hit.staff;
    const staff = await getStaff(userId);
    cache.set(userId, { staff, exp: now() + (staff ? cacheMs : Math.min(cacheMs, 5_000)) });
    if (cache.size > 1000) cache.delete(cache.keys().next().value);
    return staff;
  }

  async function requireAdmin(req, res, next) {
    try {
      const header = req.get('authorization');
      if (header !== undefined) {
        // Authorization berilgan bo'lsa, faqat u tekshiriladi (zaxira kalitga o'tilmaydi).
        if (!verifyToken) return deny(res, 503, 'Email orqali kirish serverda sozlanmagan.');
        const m = BEARER_RE.exec(header.trim());
        if (!m) return deny(res, 401, 'Admin ruxsati talab qilinadi.');
        let claims;
        try { claims = await verifyToken(m[1]); }
        catch (e) {
          logger.warn(`[auth] token rad etildi: ${e.message}`);
          return deny(res, 401, 'Sessiya yaroqsiz yoki muddati tugagan. Qayta kiring.');
        }
        if (!claims || typeof claims.sub !== 'string' || claims.role !== 'authenticated') return deny(res, 403, 'Bu akkauntda admin huquqi yo‘q.');
        if (claims.is_anonymous === true) return deny(res, 403, 'Bu akkauntda admin huquqi yo‘q.');
        const staff = await lookupStaff(claims.sub);
        if (!staff || staff.isActive !== true || staff.role !== 'admin') return deny(res, 403, 'Bu akkauntda admin huquqi yo‘q.');
        req.actor = { type: 'admin', id: claims.sub, email: typeof claims.email === 'string' ? claims.email : null, role: staff.role };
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

  return { requireAdmin, clearCache: () => cache.clear() };
}
