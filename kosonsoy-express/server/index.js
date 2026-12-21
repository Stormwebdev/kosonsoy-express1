import { createApp } from './app.js';
import { createPool } from './db.js';
import { createSupabaseVerifier, createSupabaseAuthAdmin } from './auth.js';
import { createStorage } from './services/storage.js';
import { createNotifier } from './services/notify.js';
import { createPushSender, createExpoPushSender, createEskizSender } from './services/channels.js';
import { parseBbox } from './geo.js';

const env = process.env;
const isProd = env.NODE_ENV === 'production';
const PORT = Number(env.PORT || 4000);
const v = k => env[k]?.trim() || undefined;

function fatal(msg) { console.error(`\n[XATO] ${msg}\n`); process.exit(1); }

// --- Admin kaliti (o'tish davri zaxirasi) ---
let keyFallback = (env.ADMIN_KEY_FALLBACK ?? 'true').trim().toLowerCase() !== 'false';
let adminKey = v('ADMIN_KEY');
const keyValid = Boolean(adminKey && adminKey.length >= 24 && adminKey !== 'change-this-admin-key-before-deploy');
if (keyFallback && !keyValid) {
  if (isProd) fatal('ADMIN_KEY_FALLBACK yoqilgan, lekin ADMIN_KEY kamida 24 belgili maxfiy qiymat emas.');
  console.warn('[OGOHLANTIRISH] ADMIN_KEY belgilanmagan yoki juda qisqa — kalit bilan kirish o‘chirildi.');
  keyFallback = false;
}
if (!keyFallback) adminKey = undefined;

// --- Ma'lumotlar bazasi (kosonsoy_api roli, TLS sertifikati tekshiriladi) ---
const databaseUrl = v('DATABASE_URL');
if (!databaseUrl) fatal('DATABASE_URL belgilanmagan (kosonsoy_api roli bilan Supabase pooler ulanishi).');
const pool = createPool(databaseUrl, { max: Number(env.DB_POOL_MAX || 5), ssl: env.DATABASE_SSL === 'false' ? false : 'verify' });

// --- Supabase: faqat Auth (token tekshiruvi, foydalanuvchi yaratish) va Storage uchun ---
const supabaseUrl = v('SUPABASE_URL');
const supabaseKey = v('SUPABASE_SERVICE_ROLE_KEY') || v('SUPABASE_SECRET_KEY');
if (supabaseKey?.startsWith('sb_publishable_')) fatal('SUPABASE_SERVICE_ROLE_KEY o‘rniga publishable kalit berilgan.');
if (isProd && !(supabaseUrl && supabaseKey)) fatal('SUPABASE_URL va SUPABASE_SERVICE_ROLE_KEY belgilanmagan.');
const verifyToken = supabaseUrl && supabaseKey ? createSupabaseVerifier({ url: supabaseUrl, key: supabaseKey }) : null;
const authAdmin = supabaseUrl && supabaseKey ? createSupabaseAuthAdmin({ url: supabaseUrl, key: supabaseKey }) : null;
const storage = supabaseUrl && supabaseKey ? createStorage({ url: supabaseUrl, key: supabaseKey }) : null;
if (!verifyToken && !keyFallback) fatal('Admin kirish usuli yo‘q: Supabase sozlanmagan va ADMIN_KEY zaxirasi o‘chiq.');

// --- Bildirishnoma kanallari (kalitlar bo'lmasa — o'chiq, "yuborildi" deb ko'rsatilmaydi) ---
const push = createPushSender({ publicKey: v('VAPID_PUBLIC_KEY'), privateKey: v('VAPID_PRIVATE_KEY'), subject: v('VAPID_SUBJECT') });
const sms = createEskizSender({ email: v('ESKIZ_EMAIL'), password: v('ESKIZ_PASSWORD'), from: v('ESKIZ_FROM') || '4546' });
const siteUrl = (v('PUBLIC_SITE_URL') || 'https://kosonsoy-express1.vercel.app').replace(/\/+$/, '');
const expoPush = createExpoPushSender({ accessToken: v('EXPO_ACCESS_TOKEN') });
const notifier = createNotifier({ pool, push, expoPush, sms, siteUrl });

// --- To'lov (Payme) — merchant hisobi bo'lmasa o'chiq ---
const payme = v('PAYME_MERCHANT_ID') && v('PAYME_KEY') ? { merchantId: v('PAYME_MERCHANT_ID'), key: v('PAYME_KEY'), test: env.PAYME_TEST !== 'false' } : null;

// --- CORS ---
const allowedOrigins = (env.ALLOWED_ORIGINS || (isProd ? '' : 'http://localhost:5173,http://127.0.0.1:5173'))
  .split(',').map(s => s.trim().replace(/\/$/, '')).filter(Boolean);

let bbox;
try { bbox = parseBbox(v('DELIVERY_BBOX')); } catch (e) { fatal(e.message); }

const app = createApp({
  pool, adminKey, adminKeyFallback: keyFallback, verifyToken, authAdmin, storage, notifier, push, sms, allowedOrigins,
  serveStatic: env.SERVE_STATIC === 'true' || !isProd,
  cfg: { supabaseUrl, supabasePublishableKey: v('SUPABASE_PUBLISHABLE_KEY'), googleAuth: env.GOOGLE_AUTH_ENABLED === 'true', payme, bbox, siteUrl, osrmUrl: v('OSRM_URL') },
});

const features = [verifyToken && 'email kirish', keyFallback && 'ADMIN_KEY zaxirasi', storage && 'rasmlar', push && 'push', sms && 'SMS', payme && `Payme${payme.test ? ' (test)' : ''}`].filter(Boolean);
const server = app.listen(PORT, '0.0.0.0', async () => {
  console.log(`Kosonsoy Express API: http://localhost:${PORT}  (${features.join(', ')}; CORS: ${allowedOrigins.join(', ') || '—'})`);
  try { await pool.query('select 1'); console.log('Ma’lumotlar bazasi bilan aloqa: OK'); }
  catch (e) { console.error(`Ma’lumotlar bazasiga ulanib bo‘lmadi: ${e.message}`); }
});

// --- Fon ishlari: bildirishnomalarni yuborish (15 s) va 30 kundan eski GPS nuqtalarini o'chirish (6 soat) ---
const notifyTimer = setInterval(() => notifier.processPending().catch(() => {}), 15_000);
async function retention() {
  try {
    const { rowCount } = await pool.query(`delete from public.courier_locations where created_at < now() - interval '30 days'`);
    if (rowCount) console.log(`[retention] ${rowCount} ta eski GPS nuqtasi o‘chirildi`);
  } catch (e) { console.error(`[retention] ${e.message}`); }
}
const retentionTimer = setInterval(retention, 6 * 3600_000);
setTimeout(retention, 60_000).unref();

const shutdown = () => { clearInterval(notifyTimer); clearInterval(retentionTimer); server.close(() => pool.end().finally(() => process.exit(0))); };
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
