import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ApiError, errorText, onNotificationReceived, registerPush, request, toast, unregisterPush, useAuth, usePoll, type Courier, type LatLng, type OrderItem, type PushState, type RegisterData } from '@kosonsoy/shared';
import { announceOffer, getGps, hasGpsPermission, startGps, stopGps, subscribeGps } from './gps';

export type Job = {
  assignment: { id: number; status: 'offered' | 'accepted' } | null;
  order?: { id: string; status: string; address: string; note: string; items: OrderItem[]; total: number; paymentMethod: string; paymentStatus: string; location: LatLng | null; customerName: string | null; customerPhone: string | null; pinAttemptsLeft: number };
};
const PREF = 'ke-gps-on';
function useStoreValue() {
  const auth = useAuth(), { userId, token, signOut } = auth;
  const [me, setMe] = useState<Courier | null>(null), [meError, setMeError] = useState(''), [notCourier, setNotCourier] = useState(false);
  const loadMe = useCallback(async () => {
    try { const t = await token(); if (!t) return; setMe(await request<Courier>('/api/courier/me', { token: t })); setMeError(''); setNotCourier(false); }
    catch (e) { if (e instanceof ApiError && e.status === 401) await signOut(); else if (e instanceof ApiError && e.status === 403) setNotCourier(true); else setMeError(errorText(e)); }
  }, [token, signOut]);
  useEffect(() => { setMe(null); setNotCourier(false); setMeError(''); if (userId) void loadMe(); }, [userId, loadMe]);
  const working = me?.status === 'approved', online = Boolean(me?.isOnline);

  const [job, setJob] = useState<Job | null>(null), [jobError, setJobError] = useState('');
  const loadJob = useCallback(async () => {
    try {
      const d = await request<Job>('/api/courier/current', { token: await token() });
      if (d.assignment?.status === 'offered') announceOffer(d.assignment.id, d.order!.id, d.order!.address);
      setJob(d); setJobError('');
    } catch (e) { setJobError(errorText(e)); if (e instanceof ApiError && e.status === 403) void loadMe(); }
  }, [token, loadMe]);
  usePoll(loadJob, 8000, working);
  useEffect(() => { if (!working) setJob(null); }, [working]);
  useEffect(() => onNotificationReceived(() => { if (working) void loadJob(); }), [working, loadJob]);

  // --- GPS: faqat online yoki qabul qilingan buyurtma paytida ---
  const [gps, setGps] = useState(getGps()), [wanted, setWanted] = useState(false), accepted = job?.assignment?.status === 'accepted';
  useEffect(() => subscribeGps(setGps), []);
  useEffect(() => { if (working) void Promise.all([AsyncStorage.getItem(PREF), hasGpsPermission()]).then(([p, ok]) => { if (p === '1' && ok) setWanted(true); }); }, [working]);
  const allowed = working && (online || accepted), mode = accepted ? 'order' as const : 'idle' as const;
  useEffect(() => {
    if (!me && userId) return; // profil hali yuklanmagan — fondagi kuzatuvga tegmaymiz
    if (allowed && wanted) void startGps(mode, false).then(r => { if (r !== 'ok') setWanted(false); }); else if (!allowed || !wanted) void stopGps();
  }, [allowed, wanted, mode, me === null, userId]); // eslint-disable-line react-hooks/exhaustive-deps
  const enableGps = useCallback(async (force = false) => {
    if (!allowed && !force) { toast('Avval online bo‘ling'); return; }
    const r = await startGps(mode, true);
    if (r === 'ok') { setWanted(true); void AsyncStorage.setItem(PREF, '1'); } else setWanted(false);
  }, [allowed, mode]);
  const disableGps = useCallback(() => { setWanted(false); void AsyncStorage.setItem(PREF, '0'); }, []);
  const report = gps.active ? 'on' : gps.denied ? 'denied' : 'off';
  const sendState = useCallback(async () => { try { await request('/api/courier/gps-state', { method: 'POST', token: await token(), body: { state: report } }); } catch { /* keyingi daqiqada */ } }, [token, report]);
  usePoll(sendState, 60_000, allowed);
  useEffect(() => { if (allowed) void sendState(); }, [report]); // eslint-disable-line react-hooks/exhaustive-deps

  const setOnline = useCallback(async (v: boolean) => { try { setMe(await request<Courier>('/api/courier/me/online', { method: 'POST', token: await token(), body: { online: v } })); } catch (e) { toast(errorText(e)); } }, [token]);
  const register = useCallback(async (d: RegisterData) => { const { email, password, firstName, lastName, phone, vehicleType } = d; await request('/api/auth/register-courier', { method: 'POST', body: { email: email.trim(), password, firstName, lastName, phone, vehicleType } }); await auth.signIn(email, password); }, [auth]);
  const [push, setPush] = useState<PushState | null>(null);
  useEffect(() => { if (working) void token().then(t => t && registerPush('courier', t)).then(p => setPush(p || null)).catch(() => {}); }, [working, token]);
  const logout = useCallback(async () => { await stopGps(); await unregisterPush(await token().catch(() => null)); await signOut(); }, [token, signOut]);
  return { auth, me, setMe, meError, notCourier, loadMe, online, setOnline, job, jobError, loadJob, accepted, gps, allowed, enableGps, disableGps, register, push, logout };
}
const Ctx = createContext<ReturnType<typeof useStoreValue> | null>(null);
export function StoreProvider({ children }: { children: React.ReactNode }) { return <Ctx.Provider value={useStoreValue()}>{children}</Ctx.Provider>; }
export function useStore() { const c = useContext(Ctx); if (!c) throw new Error('StoreProvider yo‘q'); return c; }
