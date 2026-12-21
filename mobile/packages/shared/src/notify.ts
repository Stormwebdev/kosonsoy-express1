// Bildirishnomalar. Mahalliy (local) xabarlar hisobsiz ishlaydi. Masofaviy push uchun Expo projectId va Firebase/APNs kerak:
// ular sozlanmagan bo'lsa registerPush 'not_configured' qaytaradi va ilova buni ochiq ko'rsatadi.
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { request } from './api';
import { isSoundOn } from './sound';
import type { Role } from './types';

const CHANNEL = 'orders';
Notifications.setNotificationHandler({
  // Ilova ochiq turganda ovoz va yozuvni ilovaning o'zi ko'rsatadi — ikki marta signal bo'lmasin
  handleNotification: async () => ({ shouldPlaySound: false, shouldSetBadge: false, shouldShowBanner: false, shouldShowList: true }),
});
async function channel() {
  if (Platform.OS === 'android') await Notifications.setNotificationChannelAsync(CHANNEL, { name: 'Buyurtmalar', importance: Notifications.AndroidImportance.MAX, sound: 'alert.wav', vibrationPattern: [0, 300, 150, 300], lightColor: '#ffc928' });
}
export async function requestNotifications(): Promise<boolean> {
  await channel();
  const cur = await Notifications.getPermissionsAsync();
  return cur.granted || (await Notifications.requestPermissionsAsync()).granted;
}
/** Telefonning o'zida darhol xabar (fon vazifalari uchun). */
export async function presentLocal(title: string, body: string, data: Record<string, string> = {}) {
  await channel();
  await Notifications.scheduleNotificationAsync({ content: { title, body, data, sound: isSoundOn() ? 'alert.wav' : false }, trigger: Platform.OS === 'android' ? { channelId: CHANNEL } : null });
}
export type PushState = 'on' | 'denied' | 'not_configured';
let lastToken: string | null = null;
export async function registerPush(app: Role, authToken: string): Promise<PushState> {
  if (!(await requestNotifications())) return 'denied';
  const projectId = Constants.expoConfig?.extra?.eas?.projectId as string | undefined;
  if (!projectId) return 'not_configured';
  let token: string;
  try { token = (await Notifications.getExpoPushTokenAsync({ projectId })).data; } catch { return 'not_configured'; }
  await request('/api/me/push-subscriptions', { method: 'POST', token: authToken, body: { expoToken: token, app } });
  lastToken = token;
  return 'on';
}
/** Chiqishda: boshqa odam shu telefonda kirsa, oldingi hisobning xabarlari kelmasin. */
export async function unregisterPush(authToken: string | null) {
  if (lastToken && authToken) await request('/api/me/push-subscriptions', { method: 'DELETE', token: authToken, body: { expoToken: lastToken } }).catch(() => {});
  lastToken = null;
  await Notifications.dismissAllNotificationsAsync().catch(() => {});
}
/** Xabar bosilganda (ilova yopiq holatdan ochilgan bo'lsa ham) data qaytadi. */
export function onNotificationTap(cb: (data: Record<string, any>) => void) {
  const handle = (r: Notifications.NotificationResponse | null) => { if (r) cb((r.notification.request.content.data ?? {}) as Record<string, any>); };
  const last = Notifications.getLastNotificationResponse();
  if (last) { handle(last); Notifications.clearLastNotificationResponse(); }
  const s = Notifications.addNotificationResponseReceivedListener(handle);
  return () => s.remove();
}
/** Ilova ochiq turganda push kelsa — ro'yxatni darhol yangilash uchun. */
export function onNotificationReceived(cb: () => void) { const s = Notifications.addNotificationReceivedListener(cb); return () => s.remove(); }
