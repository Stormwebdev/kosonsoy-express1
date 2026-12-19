// Supabase Auth (faqat publishable kalit). Ma'lumotlar bazasiga frontend to'g'ridan-to'g'ri ULANMAYDI —
// barcha ma'lumotlar backend API orqali, JWT bilan.
import { createClient } from '@supabase/supabase-js';
import { getConfig } from './api.js';

/** Frontendga faqat publishable/anon kalit berilishi mumkin. Secret yoki service_role kaliti rad etiladi. */
export function isPublicKey(key) {
  if (!key || key.startsWith('sb_secret_')) return false;
  if (key.startsWith('sb_publishable_')) return true;
  try { return JSON.parse(atob(key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).role === 'anon'; } catch { return false; }
}

const clients = new Map();
/**
 * @param {'customer'|'courier'|'admin'} app  har bir ilova o'z sessiyasini alohida saqlaydi
 * @returns {Promise<{client: import('@supabase/supabase-js').SupabaseClient|null, config: object}>}
 */
export async function getAuth(app) {
  if (clients.has(app)) return clients.get(app);
  const config = await getConfig();
  const url = (import.meta.env.VITE_SUPABASE_URL || config.supabaseUrl || '').trim();
  const key = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || config.supabasePublishableKey || '').trim();
  let client = null;
  if (url && key && isPublicKey(key)) {
    client = createClient(url, key, {
      auth: {
        // Admin sessiyasi brauzer oynasi yopilganda o'chadi; mijoz va kuryer — qayta kirganda saqlanib qoladi.
        storage: app === 'admin' ? window.sessionStorage : window.localStorage,
        storageKey: `ke-${app}-auth`, persistSession: true, autoRefreshToken: true, detectSessionInUrl: app === 'customer', flowType: 'pkce',
      },
    });
  }
  const res = { client, config };
  clients.set(app, res);
  return res;
}

/** Joriy access token (muddati tugagan bo'lsa yangilanadi) yoki null. */
export async function currentToken(client) {
  if (!client) return null;
  const { data } = await client.auth.getSession();
  return data.session?.access_token ?? null;
}

/** Supabase Auth xatolarini o'zbekchaga. */
export function authErrorText(error) {
  const m = String(error?.message || '');
  if (error?.status === 429 || /rate/i.test(m)) return 'Juda ko‘p urinish. Birozdan so‘ng qayta urinib ko‘ring.';
  if (/invalid login|invalid_credentials/i.test(m)) return 'Email yoki parol noto‘g‘ri.';
  if (/not confirmed/i.test(m)) return 'Email tasdiqlanmagan.';
  if (/provider is not enabled/i.test(m)) return 'Google orqali kirish hali yoqilmagan.';
  return 'Kirishda xatolik. Qayta urinib ko‘ring.';
}
