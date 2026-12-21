// Admin holati: rol tekshiruvi (server), real vaqt oqimi (SSE), yangi buyurtma signali.
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fetch as streamFetch } from 'expo/fetch';
import {
  API_URL, ApiError, errorText, onNotificationReceived, playAlert, registerPush, request, toast, unregisterPush, useAuth, usePoll,
  type AdminOrder, type LiveCourier, type PushState, type RequestOptions,
} from '@kosonsoy/shared';

export type CourierEvent = { id: string; isOnline?: boolean; gpsState?: LiveCourier['gpsState']; location?: { lat: number; lng: number; at: string } };

function useStoreValue() {
  const auth = useAuth(), { userId, token, signOut } = auth;
  const [me, setMe] = useState<{ email: string } | null>(null), [error, setError] = useState(''), [forbidden, setForbidden] = useState(false);
  const call = useCallback(async <T,>(path: string, o: Omit<RequestOptions, 'token'> = {}): Promise<T> => {
    try { return await request<T>(path, { ...o, token: await token() }); }
    catch (e) { if (e instanceof ApiError && e.status === 401) await signOut(); throw e; }
  }, [token, signOut]);
  const loadMe = useCallback(async () => {
    setError('');
    try { setMe(await call<{ email: string }>('/api/admin/me')); setForbidden(false); }
    catch (e) { if (e instanceof ApiError && e.status === 403) setForbidden(true); else setError(errorText(e)); }
  }, [call]);
  useEffect(() => { setMe(null); setForbidden(false); if (userId) void loadMe(); }, [userId, loadMe]);
  const active = Boolean(me && userId);

  // --- Yangi buyurtmalar: har biriga bir marta ovoz; ilova ochilgandagi mavjudlariga ovoz yo'q ---
  const [fresh, setFresh] = useState<AdminOrder[]>([]), [version, setVersion] = useState(0), [seen, setSeen] = useState<Set<string>>(new Set());
  const known = useRef<Set<string> | null>(null);
  useEffect(() => { void AsyncStorage.getItem('ke-seen').then(v => { if (v) setSeen(new Set(JSON.parse(v))); }); }, []);
  const markSeen = useCallback((id: string) => setSeen(s => {
    if (s.has(id)) return s;
    const n = new Set([...s, id].slice(-500));
    void AsyncStorage.setItem('ke-seen', JSON.stringify([...n]));
    return n;
  }), []);
  const loadFresh = useCallback(async () => {
    try {
      const list = await call<AdminOrder[]>('/api/admin/orders?status=' + encodeURIComponent('Qabul qilindi'));
      const added = known.current ? list.filter(o => !known.current!.has(o.id)) : [];
      known.current = new Set([...(known.current ?? []), ...list.map(o => o.id)]);
      if (added.length && AppState.currentState === 'active') { playAlert(); toast(added.length > 1 ? `${added.length} ta yangi buyurtma` : `Yangi buyurtma ${added[0].id}`); }
      setFresh(list);
    } catch { /* keyingi yangilanishda */ }
  }, [call]);
  useEffect(() => { if (!active) { known.current = null; setFresh([]); } }, [active]);
  usePoll(loadFresh, 20_000, active);
  useEffect(() => { if (active && version) void loadFresh(); }, [version, active, loadFresh]);
  useEffect(() => onNotificationReceived(() => { if (active) setVersion(v => v + 1); }), [active]);
  const isNew = useCallback((o: { id: string; status: string }) => o.status === 'Qabul qilindi' && !seen.has(o.id), [seen]);

  // --- Real vaqt oqimi: uzilsa 3–15 s dan keyin qayta ulanadi; ilova fonda bo'lsa yopiladi ---
  const [connected, setConnected] = useState(false), courierSubs = useRef(new Set<(c: CourierEvent) => void>());
  const onCourier = useCallback((f: (c: CourierEvent) => void) => { courierSubs.current.add(f); return () => { courierSubs.current.delete(f); }; }, []);
  useEffect(() => {
    if (!active) return undefined;
    let stop = false, delay = 3000, ctrl: AbortController | null = null, wake: (() => void) | null = null;
    const listen = async () => {
      ctrl = new AbortController();
      const r = await streamFetch(API_URL + '/api/admin/stream', { headers: { authorization: `Bearer ${await token()}` }, signal: ctrl.signal });
      if (!r.ok || !r.body) throw new Error('oqim');
      setConnected(true); delay = 3000; setVersion(v => v + 1);
      const reader = r.body.getReader(), dec = new TextDecoder();
      let buf = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) return;
        buf += dec.decode(value, { stream: true });
        for (let i = buf.indexOf('\n\n'); i >= 0; i = buf.indexOf('\n\n')) {
          const line = buf.slice(0, i).split('\n').find(l => l.startsWith('data: '));
          buf = buf.slice(i + 2);
          if (!line) continue;
          const ev = JSON.parse(line.slice(6));
          if (ev.type === 'courier.gps') courierSubs.current.forEach(f => f(ev.courier)); else setVersion(v => v + 1);
        }
      }
    };
    void (async () => {
      while (!stop) {
        if (AppState.currentState !== 'background') { try { await listen(); } catch { /* uzildi */ } setConnected(false); }
        if (stop) break;
        await new Promise<void>(res => { const t = setTimeout(res, delay); wake = () => { clearTimeout(t); res(); }; });
        delay = Math.min(delay * 1.5, 15_000);
      }
    })();
    const s = AppState.addEventListener('change', v => { if (v === 'background') ctrl?.abort(); else if (v === 'active') wake?.(); });
    return () => { stop = true; ctrl?.abort(); wake?.(); s.remove(); };
  }, [active, token]);

  const [push, setPush] = useState<PushState | null>(null);
  useEffect(() => { if (active) void token().then(t => t ? registerPush('admin', t) : null).then(setPush).catch(() => {}); }, [active, token]);
  const logout = useCallback(async () => { await unregisterPush(await token().catch(() => null)); await signOut(); }, [token, signOut]);
  const [pick, setPick] = useState<string | null>(null); // xaritada kuryer tanlanayotgan buyurtma
  return { auth, me, error, forbidden, loadMe, call, newCount: fresh.filter(isNew).length, isNew, markSeen, version, connected, onCourier, push, logout, pick, setPick };
}
const Ctx = createContext<ReturnType<typeof useStoreValue> | null>(null);
export function StoreProvider({ children }: { children: React.ReactNode }) { return <Ctx.Provider value={useStoreValue()}>{children}</Ctx.Provider>; }
export function useStore() { const c = useContext(Ctx); if (!c) throw new Error('StoreProvider yo‘q'); return c; }
