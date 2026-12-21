// Kuryer GPS'i: yuborish qoidalari, internet uzilganda navbat, fon paytida yangi buyurtma xabari.
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ApiError, distanceM, getToken, playAlert, presentLocal, request } from '@kosonsoy/shared';
import * as driver from './driver';
import type { Fix, Mode, StartResult } from './gps-types';

export type GpsState = { active: boolean; denied: false | 'denied' | 'blocked'; error: string; lastFix: Fix | null; lastSentAt: number | null; queued: number };
const RULES = { order: { min: 5000, move: 20, max: 14_000 }, idle: { min: 18_000, move: 50, max: 40_000 } };
const QUEUE = 'ke-gps-queue', MAX_AGE = 9 * 60_000;
let state: GpsState = { active: false, denied: false, error: '', lastFix: null, lastSentAt: null, queued: 0 };
let mode: Mode = 'idle', last: (Fix & { t: number }) | null = null, queue: Fix[] = [], flushing = false, checkedAt = 0, seenOffer: number | null = null;
const subs = new Set<(s: GpsState) => void>();
const emit = (p: Partial<GpsState>) => { state = { ...state, ...p }; subs.forEach(f => f(state)); };
export const getGps = () => state;
export const subscribeGps = (f: (s: GpsState) => void) => { subs.add(f); return () => { subs.delete(f); }; };

/** Yangi taklif haqida bir marta signal (oldingi oynada — ovoz, fonda — telefon xabari). */
export function announceOffer(id: number, orderId: string, address: string) {
  if (seenOffer === id) return;
  seenOffer = id;
  if (AppState.currentState === 'active') playAlert(); else void presentLocal('Yangi buyurtma', `${orderId}: ${address}`, { orderId });
}
async function flush() {
  if (flushing) return;
  queue = queue.filter(p => Date.now() - Date.parse(p.recordedAt) < MAX_AGE).slice(-30);
  if (!queue.length) return;
  flushing = true;
  const batch = [...queue];
  try {
    const token = await getToken('courier');
    if (!token) { await stopGps(); return; }
    const r = await request<{ live?: boolean }>('/api/courier/location', { method: 'POST', token, body: { points: batch }, timeoutMs: 25_000 });
    queue = queue.filter(p => !batch.includes(p));
    if (r.live === false) { await stopGps(); return; } // offline: server joylashuvni qabul qilmaydi
    emit({ lastSentAt: Date.now(), error: '', queued: queue.length });
  } catch (e) {
    if (e instanceof ApiError && (e.status === 401 || e.status === 403)) { await stopGps(); return; }
    emit({ error: e instanceof ApiError && e.status === 0 ? 'Internet yo‘q — nuqtalar saqlanmoqda' : (e as Error).message, queued: queue.length });
  } finally { flushing = false; void AsyncStorage.setItem(QUEUE, JSON.stringify(queue)); }
}
/** Ilova fonda bo'lsa oddiy taymerlar to'xtaydi — yangi buyurtmani GPS yangilanishi bilan birga tekshiramiz. */
async function checkOffer() {
  if (AppState.currentState === 'active' || Date.now() - checkedAt < 18_000) return;
  checkedAt = Date.now();
  try {
    const d = await request<any>('/api/courier/current', { token: await getToken('courier'), timeoutMs: 25_000 });
    if (d.assignment?.status === 'offered') announceOffer(d.assignment.id, d.order.id, d.order.address);
  } catch { /* keyingi nuqtada */ }
}
driver.onFixes(async fixes => {
  const f = fixes[fixes.length - 1];
  if (!state.active) emit({ active: true }); // tizim ilovani GPS uchun qayta uyg'otgan bo'lishi mumkin
  emit({ lastFix: f });
  if (f.accuracy == null || f.accuracy <= 500) {
    const rule = RULES[mode], since = last ? Date.now() - last.t : Infinity;
    if (since >= rule.max || (since >= rule.min && distanceM(last!, f) >= rule.move)) { last = { ...f, t: Date.now() }; queue = mode === 'order' ? [...queue, f] : [f]; await flush(); }
  }
  await checkOffer();
});
export async function startGps(m: Mode, ask: boolean): Promise<StartResult> {
  if (state.active && m === mode) return 'ok';
  mode = m; last = null;
  if (!state.active) { try { queue = JSON.parse((await AsyncStorage.getItem(QUEUE)) || '[]'); } catch { queue = []; } }
  try {
    const r = await driver.start(m, ask);
    if (r === 'ok') emit({ active: true, denied: false, error: '' });
    else if (r === 'services_off') emit({ active: false, denied: false, error: 'Telefonda joylashuv (GPS) o‘chirilgan. Uni yoqib, qayta bosing.' });
    else emit({ active: false, denied: r, error: r === 'blocked' ? 'Ruxsat telefon sozlamalarida bloklangan: Sozlamalar → Joylashuv → Ruxsat berish.' : 'Joylashuvga ruxsat berilmadi. Usiz buyurtmani kuzatib bo‘lmaydi.' });
    return r;
  } catch (e) { emit({ active: false, error: `GPS ishga tushmadi: ${(e as Error).message}` }); return 'services_off'; }
}
export async function stopGps() { last = null; queue = []; await AsyncStorage.removeItem(QUEUE); await driver.stop().catch(() => {}); emit({ active: false, lastFix: null, queued: 0, error: '' }); }
export const hasGpsPermission = driver.hasPermission;
