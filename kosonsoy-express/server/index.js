import { randomBytes } from 'node:crypto';
import { createApp } from './app.js';
import { createMemoryStore } from './store/memory.js';
import { createSupabaseStore } from './store/supabase.js';

const env = process.env;
const isProd = env.NODE_ENV === 'production';
const PORT = Number(env.PORT || 4000);

function fatal(msg) { console.error(`\n[XATO] ${msg}\n`); process.exit(1); }

// --- Admin kaliti ---
let adminKey = env.ADMIN_KEY?.trim();
if (!adminKey || adminKey.length < 24 || adminKey === 'change-this-admin-key-before-deploy') {
  if (isProd) fatal('ADMIN_KEY kamida 24 belgidan iborat, maxfiy qiymat bo‘lishi kerak. Hosting sozlamalarida belgilang.');
  adminKey = randomBytes(18).toString('base64url');
  console.warn(`[OGOHLANTIRISH] ADMIN_KEY belgilanmagan. Bu ishga tushirish uchun vaqtinchalik kalit: ${adminKey}`);
}

// --- Ma'lumotlar ombori ---
const supabaseUrl = env.SUPABASE_URL?.trim();
const supabaseKey = (env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SECRET_KEY)?.trim();
let store;
if (supabaseUrl && supabaseKey) {
  if (supabaseKey.startsWith('sb_publishable_')) fatal('Serverda publishable/anon kalit emas, service_role yoki secret kalit kerak.');
  store = createSupabaseStore({ url: supabaseUrl, key: supabaseKey });
} else if (isProd) {
  fatal('SUPABASE_URL va SUPABASE_SERVICE_ROLE_KEY belgilanmagan. Production rejimida buyurtmalar faqat Supabase’da saqlanadi.');
} else {
  console.warn('[OGOHLANTIRISH] Supabase sozlanmagan — buyurtmalar faqat xotirada saqlanadi va server to‘xtaganda yo‘qoladi.');
  store = createMemoryStore();
}

// --- CORS ---
const allowedOrigins = (env.ALLOWED_ORIGINS || (isProd ? '' : 'http://localhost:5173,http://127.0.0.1:5173'))
  .split(',').map(s => s.trim().replace(/\/$/, '')).filter(Boolean);
if (isProd && !allowedOrigins.length) console.warn('[OGOHLANTIRISH] ALLOWED_ORIGINS bo‘sh — boshqa domendagi frontend API’ga ulana olmaydi.');

const app = createApp({ store, adminKey, allowedOrigins, serveStatic: env.SERVE_STATIC === 'true' || !isProd });

const server = app.listen(PORT, '0.0.0.0', async () => {
  console.log(`Kosonsoy Express API: http://localhost:${PORT}  (ombor: ${store.kind}, CORS: ${allowedOrigins.join(', ') || '—'})`);
  try { await store.ping(); console.log('Ma’lumotlar bazasi bilan aloqa: OK'); }
  catch (e) { console.error(`Ma’lumotlar bazasiga ulanib bo‘lmadi: ${e.message}`); }
});

const shutdown = () => server.close(() => process.exit(0));
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
