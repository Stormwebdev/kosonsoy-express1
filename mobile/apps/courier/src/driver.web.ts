// Faqat brauzerda sinash uchun: telefondagi kabi nuqta har 3 soniyada qayta keladi.
import type { Fix, Mode, StartResult } from './gps-types';
let sink: ((f: Fix[]) => Promise<void>) | null = null, timer: ReturnType<typeof setInterval> | undefined;
export const onFixes = (cb: (f: Fix[]) => Promise<void>) => { sink = cb; };
export async function hasPermission() { return (await navigator.permissions.query({ name: 'geolocation' })).state === 'granted'; }
const send = (p: GeolocationPosition) => { void sink?.([{ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: Math.round(p.coords.accuracy), heading: p.coords.heading, speed: p.coords.speed, recordedAt: new Date(p.timestamp).toISOString() }]); };
const opts = { enableHighAccuracy: true, maximumAge: 0 };
export async function start(_mode: Mode, _ask: boolean): Promise<StartResult> {
  if (timer) return 'ok';
  return new Promise(res => navigator.geolocation.getCurrentPosition(p => { clearInterval(timer); timer = setInterval(() => navigator.geolocation.getCurrentPosition(send, () => {}, opts), 3000); res('ok'); send(p); }, e => res(e.code === 1 ? 'denied' : 'services_off'), opts));
}
export async function stop() { clearInterval(timer); timer = undefined; }
