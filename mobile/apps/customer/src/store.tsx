// Mijoz ilovasi holati: katalog, savat, sevimlilar, profil, bildirishnomalar va mehmon buyurtmalari.
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  ApiError, errorText, onNotificationReceived, playAlert, registerPush, request, toast, unregisterPush, useAuth, usePoll,
  type Catalog, type LatLng, type NoticeItem, type Product, type Profile, type PushState, type RegisterData,
} from '@kosonsoy/shared';

type CartRow = { id: number; qty: number };
export type CartLine = Product & { qty: number };
export type Draft = { name: string; phone: string; address: string; note: string; point: LatLng | null };
const load = async <T,>(k: string, d: T): Promise<T> => { try { return JSON.parse((await AsyncStorage.getItem(k)) || 'null') ?? d; } catch { return d; } };
const save = (k: string, v: unknown) => { void AsyncStorage.setItem(k, JSON.stringify(v)); };

function useStoreValue() {
  const auth = useAuth(), { userId, token, signOut } = auth;
  // --- Katalog ---
  const [catalog, setCatalog] = useState<Catalog | null>(null), [catalogError, setCatalogError] = useState('');
  const reloadCatalog = useCallback(async () => {
    try { const c = await request<Catalog>('/api/catalog'); setCatalog(c); setCatalogError(''); save('ke-catalog', c); } catch (e) { setCatalogError(errorText(e)); }
  }, []);
  useEffect(() => { void load<Catalog | null>('ke-catalog', null).then(c => { if (c) setCatalog(x => x ?? c); }); }, []); // tez ochilishi uchun oxirgi haqiqiy katalog
  usePoll(reloadCatalog, 120_000);

  // --- Savat, sevimlilar, buyurtma formasi ---
  const [cart, setCart] = useState<CartRow[]>([]), [favs, setFavs] = useState<string[]>([]), [loaded, setLoaded] = useState(false);
  const [draft, setDraft] = useState<Draft>({ name: '', phone: '', address: '', note: '', point: null });
  useEffect(() => { void Promise.all([load<CartRow[]>('ke-cart', []), load<string[]>('ke-favs', []), load<Partial<Draft>>('ke-draft', {})]).then(([c, f, d]) => { setCart(c); setFavs(f); setDraft(x => ({ ...x, ...d, note: '' })); setLoaded(true); }); }, []);
  useEffect(() => { if (loaded) save('ke-cart', cart); }, [cart, loaded]);
  useEffect(() => { if (loaded) save('ke-favs', favs); }, [favs, loaded]);
  useEffect(() => { if (loaded) save('ke-draft', { ...draft, note: '' }); }, [draft, loaded]);
  const lines = useMemo<CartLine[]>(() => cart.flatMap(r => { const p = catalog?.products.find(x => x.id === r.id); return p ? [{ ...p, qty: r.qty }] : []; }), [cart, catalog]);
  const total = lines.reduce((a, l) => a + l.price * l.qty, 0), count = lines.reduce((a, l) => a + l.qty, 0);
  const setQty = useCallback((id: number, qty: number) => setCart(c => qty <= 0 ? c.filter(x => x.id !== id) : c.some(x => x.id === id) ? c.map(x => x.id === id ? { id, qty: Math.min(50, qty) } : x) : [...c, { id, qty }]), []);
  const add = useCallback((p: Product, n = 1) => {
    if (!p.isAvailable) { toast('Bu mahsulot hozircha mavjud emas'); return; }
    setCart(c => { const cur = c.find(x => x.id === p.id); return cur ? c.map(x => x.id === p.id ? { ...x, qty: Math.min(50, x.qty + n) } : x) : [...c, { id: p.id, qty: n }]; });
    toast('Savatga qo‘shildi');
  }, []);
  const clearCart = useCallback(() => setCart([]), []);
  const toggleFav = useCallback((k: string) => setFavs(f => f.includes(k) ? f.filter(x => x !== k) : [k, ...f]), []);

  // --- Mehmon buyurtmalari (shu telefonda) ---
  const [guest, setGuest] = useState<string[]>([]);
  useEffect(() => { void load<string[]>('ke-orders', []).then(setGuest); }, []);
  const rememberOrder = useCallback((id: string) => setGuest(g => { const n = [id, ...g.filter(x => x !== id)].slice(0, 30); save('ke-orders', n); return n; }), []);

  // --- Profil ---
  const [profile, setProfile] = useState<Profile | null>(null), [profileError, setProfileError] = useState('');
  const loadProfile = useCallback(async () => {
    try {
      const t = await token(); if (!t) return;
      const p = await request<Profile>('/api/me', { token: t });
      setProfile(p); setProfileError('');
      setDraft(d => ({ ...d, name: d.name || [p.firstName, p.lastName].filter(Boolean).join(' '), phone: d.phone || p.phone || '' }));
      const ids = await load<string[]>('ke-orders', []);
      if (ids.length) await request('/api/me/orders/claim', { method: 'POST', token: t, body: { publicIds: ids } }).catch(() => {});
    } catch (e) { if (e instanceof ApiError && e.status === 401) await signOut(); else setProfileError(errorText(e)); }
  }, [token, signOut]);
  useEffect(() => { if (userId) void loadProfile(); else setProfile(null); }, [userId, loadProfile]);
  const register = useCallback(async (d: RegisterData) => {
    await request('/api/auth/register', { method: 'POST', body: { email: d.email.trim(), password: d.password, firstName: d.firstName, lastName: d.lastName, phone: d.phone || undefined } });
    await auth.signIn(d.email, d.password);
  }, [auth]);

  // --- Bildirishnomalar: yangi xabarga bir marta ovoz; ilova ochilgandagi eski xabarlarga ovoz yo'q ---
  const [notices, setNotices] = useState<NoticeItem[] | null>(null), [unread, setUnread] = useState(0);
  const last = useRef<{ uid: string | null; id: number }>({ uid: null, id: 0 });
  const loadNotices = useCallback(async () => {
    if (!userId) return;
    try {
      const t = await token(); if (!t) return;
      const d = await request<{ unread: number; items: NoticeItem[] }>('/api/me/notifications', { token: t });
      const max = Math.max(0, ...d.items.map(n => n.id));
      if (last.current.uid === userId) {
        const fresh = d.items.filter(n => n.id > last.current.id && !n.read);
        if (fresh.length && AppState.currentState === 'active') { playAlert(); toast(fresh.length > 1 ? `${fresh.length} ta yangi xabar` : `${fresh[0].title}: ${fresh[0].body}`); }
      }
      last.current = { uid: userId, id: Math.max(last.current.uid === userId ? last.current.id : 0, max) };
      setNotices(d.items); setUnread(d.unread);
    } catch { /* keyingi yangilanishda */ }
  }, [userId, token]);
  useEffect(() => { if (!userId) { setNotices(null); setUnread(0); last.current = { uid: null, id: 0 }; } }, [userId]);
  usePoll(loadNotices, 12_000, Boolean(userId));
  useEffect(() => onNotificationReceived(() => { void loadNotices(); }), [loadNotices]);
  const [push, setPush] = useState<PushState | null>(null);
  const enablePush = useCallback(async () => { const t = await token(); if (!t) return; try { setPush(await registerPush('customer', t)); } catch (e) { toast(errorText(e)); } }, [token]);
  useEffect(() => { if (userId) void enablePush(); else setPush(null); }, [userId, enablePush]);
  const logout = useCallback(async () => { await unregisterPush(await token().catch(() => null)); await signOut(); }, [token, signOut]);

  return { auth, catalog, catalogError, reloadCatalog, lines, total, count, add, setQty, clearCart, favs, toggleFav, draft, setDraft, guest, rememberOrder,
    profile, setProfile, profileError, loadProfile, register, notices, unread, loadNotices, push, enablePush, logout };
}
const Ctx = createContext<ReturnType<typeof useStoreValue> | null>(null);
export function StoreProvider({ children }: { children: React.ReactNode }) { return <Ctx.Provider value={useStoreValue()}>{children}</Ctx.Provider>; }
export function useStore() { const c = useContext(Ctx); if (!c) throw new Error('StoreProvider yo‘q'); return c; }
