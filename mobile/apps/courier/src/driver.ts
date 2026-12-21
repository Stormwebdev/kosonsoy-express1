// Telefon GPS'i. Android: foreground service (doimiy yozuv bilan), iOS: ko'k indikator — ekran o'chsa ham ishlaydi.
// "Doimiy joylashuv" (background) ruxsati TALAB QILINMAYDI: kuzatuvni kuryerning o'zi ilova ochiq paytda boshlaydi.
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import type { Fix, Mode, StartResult } from './gps-types';

const TASK = 'ke-courier-location';
let sink: ((f: Fix[]) => Promise<void>) | null = null;
export const onFixes = (cb: (f: Fix[]) => Promise<void>) => { sink = cb; };

// Vazifa modul yuklanganda, eng yuqori darajada e'lon qilinishi shart
TaskManager.defineTask<{ locations: Location.LocationObject[] }>(TASK, async ({ data, error }) => {
  if (error || !data?.locations?.length || !sink) return;
  await sink(data.locations.map(l => ({ lat: l.coords.latitude, lng: l.coords.longitude, accuracy: l.coords.accuracy == null ? null : Math.round(l.coords.accuracy),
    heading: l.coords.heading != null && l.coords.heading >= 0 ? l.coords.heading : null, speed: l.coords.speed != null && l.coords.speed >= 0 ? l.coords.speed : null, recordedAt: new Date(l.timestamp).toISOString() })));
});
export async function hasPermission() { return (await Location.getForegroundPermissionsAsync()).granted; }
export async function start(mode: Mode, ask: boolean): Promise<StartResult> {
  let p = await Location.getForegroundPermissionsAsync();
  if (!p.granted && ask) p = await Location.requestForegroundPermissionsAsync();
  if (!p.granted) return p.canAskAgain ? 'denied' : 'blocked';
  if (!(await Location.hasServicesEnabledAsync())) return 'services_off';
  await Location.startLocationUpdatesAsync(TASK, {
    accuracy: mode === 'order' ? Location.Accuracy.BestForNavigation : Location.Accuracy.High, timeInterval: mode === 'order' ? 4000 : 20_000, distanceInterval: 0,
    activityType: Location.ActivityType.OtherNavigation, pausesUpdatesAutomatically: false, showsBackgroundLocationIndicator: true,
    foregroundService: { notificationTitle: 'Kosonsoy Kuryer — joylashuv faol', notificationBody: mode === 'order' ? 'Buyurtma yetkazilmoqda.' : 'Siz onlaynsiz. To‘xtatish uchun offline bo‘ling.', notificationColor: '#07543f', killServiceOnDestroy: false },
  });
  return 'ok';
}
export async function stop() { if (await Location.hasStartedLocationUpdatesAsync(TASK).catch(() => false)) await Location.stopLocationUpdatesAsync(TASK); }
