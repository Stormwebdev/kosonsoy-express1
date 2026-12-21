// Umumiy autentifikatsiya: Supabase Auth (faqat publishable kalit). Rollarni SERVER tekshiradi.
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getConfig } from './api';
import { sessionStorage } from './storage';
import type { ApiConfig, Role } from './types';

/** Mijoz ilovasiga faqat ommaviy kalit berilishi mumkin; secret/service_role rad etiladi. */
export function isPublicKey(key: string | null): key is string {
  if (!key || key.startsWith('sb_secret_')) return false;
  if (key.startsWith('sb_publishable_')) return true;
  try { return JSON.parse(atob(key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).role === 'anon'; } catch { return false; }
}

const clients = new Map<Role, Promise<{ client: SupabaseClient; config: ApiConfig }>>();
export function getClient(app: Role) {
  let p = clients.get(app);
  if (!p) {
    p = getConfig().then(config => {
      if (!config.supabaseUrl || !isPublicKey(config.supabasePublishableKey)) throw new Error('Kirish xizmati hozircha mavjud emas.');
      const client = createClient(config.supabaseUrl, config.supabasePublishableKey, {
        auth: { storage: sessionStorage, storageKey: `ke-${app}-auth`, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, flowType: 'pkce' },
      });
      return { client, config };
    });
    clients.set(app, p);
    p.catch(() => clients.delete(app));
  }
  return p;
}
/** Joriy access token (muddati tugagan bo'lsa yangilanadi). Fon vazifalarida ham ishlaydi. */
export async function getToken(app: Role): Promise<string | null> {
  const { client } = await getClient(app);
  return (await client.auth.getSession()).data.session?.access_token ?? null;
}

function authError(e: { message?: string; status?: number }) {
  const m = e.message || '';
  if (e.status === 429 || /rate/i.test(m)) return 'Juda ko‘p urinish. Birozdan so‘ng qayta urinib ko‘ring.';
  if (/invalid login|invalid_credentials/i.test(m)) return 'Email yoki parol noto‘g‘ri.';
  if (/not confirmed/i.test(m)) return 'Email tasdiqlanmagan.';
  if (/network|fetch/i.test(m)) return 'Server bilan aloqa yo‘q. Internetni tekshiring.';
  return 'Kirishda xatolik. Qayta urinib ko‘ring.';
}

type AuthState = { ready: boolean; userId: string | null; config: ApiConfig | null; error: string };
export type Auth = AuthState & {
  app: Role; token: () => Promise<string | null>; retry: () => void;
  signIn: (email: string, password: string) => Promise<void>; signOut: () => Promise<void>;
};
const Ctx = createContext<Auth | null>(null);

export function AuthProvider({ app, children }: { app: Role; children: React.ReactNode }) {
  const [s, setS] = useState<AuthState>({ ready: false, userId: null, config: null, error: '' });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let off: (() => void) | undefined, dead = false;
    setS(x => ({ ...x, error: '' }));
    getClient(app).then(async ({ client, config }) => {
      const { data } = await client.auth.getSession();
      if (dead) return;
      setS({ ready: true, userId: data.session?.user.id ?? null, config, error: '' });
      const { data: { subscription } } = client.auth.onAuthStateChange((_e, session) => setS(x => x.userId === (session?.user.id ?? null) ? x : { ...x, userId: session?.user.id ?? null }));
      const st = AppState.addEventListener('change', v => { if (v === 'active') client.auth.startAutoRefresh(); else client.auth.stopAutoRefresh(); });
      off = () => { subscription.unsubscribe(); st.remove(); };
      if (dead) off();
    }).catch(e => { if (!dead) setS(x => ({ ...x, error: e.message })); });
    return () => { dead = true; off?.(); };
  }, [app, attempt]);

  const token = useCallback(() => getToken(app), [app]);
  const signIn = useCallback(async (email: string, password: string) => {
    const { client } = await getClient(app);
    const { error } = await client.auth.signInWithPassword({ email: email.trim(), password });
    if (error) throw new Error(authError(error));
  }, [app]);
  const signOut = useCallback(async () => { const { client } = await getClient(app); await client.auth.signOut({ scope: 'local' }); }, [app]);
  const retry = useCallback(() => setAttempt(n => n + 1), []);
  const value = useMemo(() => ({ ...s, app, token, signIn, signOut, retry }), [s, app, token, signIn, signOut, retry]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
export function useAuth(): Auth { const c = useContext(Ctx); if (!c) throw new Error('AuthProvider yo‘q'); return c; }
