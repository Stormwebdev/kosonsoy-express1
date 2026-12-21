// Web Push obunasi: ruxsat faqat tugma bosilganda so'raladi; obuna joriy hisobga bog'lanadi, chiqishda o'chiriladi.
import { request } from './api.js';

const scopeOf = app => app === 'courier' ? '/courier/' : '/';
export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

export async function currentSubscription(app) {
  if (!pushSupported()) return null;
  const reg = (await navigator.serviceWorker.getRegistrations()).find(r => new URL(r.scope).pathname === scopeOf(app));
  return (await reg?.pushManager.getSubscription()) ?? null;
}
const save = (sub, token) => request('/api/me/push-subscriptions', { method: 'POST', token, body: sub.toJSON() });

/** Shu brauzerda obuna bor bo'lsa, uni hozirgi hisobga bog'laydi (telefonda boshqa hisobga kirilgan bo'lishi mumkin). */
export async function syncPush(app, token) {
  const sub = await currentSubscription(app);
  if (!sub || !token) return false;
  await save(sub, token);
  return true;
}
export async function enablePush(app, vapidKey, token) {
  if (await Notification.requestPermission() !== 'granted') throw new Error('Bildirishnomalarga ruxsat berilmadi. Brauzer sozlamalarida shu sayt uchun ruxsat bering.');
  const reg = await navigator.serviceWorker.register(scopeOf(app) + 'sw.js', { scope: scopeOf(app) });
  if (!reg.active) await new Promise(res => { const w = reg.installing || reg.waiting; if (!w) return res(); w.addEventListener('statechange', () => w.state === 'activated' && res()); setTimeout(res, 8000); });
  const b = atob(vapidKey.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - vapidKey.length % 4) % 4));
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(b, c => c.charCodeAt(0)) });
  await save(sub, token);
}
export async function disablePush(app, token) {
  const sub = await currentSubscription(app).catch(() => null);
  if (!sub) return;
  if (token) await request('/api/me/push-subscriptions', { method: 'DELETE', token, body: { endpoint: sub.endpoint } }).catch(() => {});
  await sub.unsubscribe().catch(() => {});
}
