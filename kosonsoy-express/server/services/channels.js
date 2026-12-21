// Tashqi yuborish kanallari: Web Push (VAPID) va SMS (Eskiz.uz). Kalitlar faqat server muhit o'zgaruvchilarida.
import webpush from 'web-push';

/** Web Push. VAPID kalitlari bo'lmasa — o'chiq (null). */
export function createPushSender({ publicKey, privateKey, subject }) {
  if (!publicKey || !privateKey || !subject) return null;
  webpush.setVapidDetails(subject, publicKey, privateKey);
  return {
    publicKey,
    /** @returns {'sent'|'gone'} — 'gone': obuna eskirgan (404/410), o'chirish kerak */
    async send(sub, payload) {
      try {
        await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, JSON.stringify(payload), { TTL: 3600, urgency: 'high' });
        return 'sent';
      } catch (e) {
        if (e.statusCode === 404 || e.statusCode === 410) return 'gone';
        throw new Error(`push xatosi: ${e.statusCode || ''} ${String(e.body || e.message).slice(0, 120)}`);
      }
    },
  };
}

/**
 * Eskiz.uz SMS provayderi (https://documenter.getpostman.com/view/663428/RzfmES4z).
 * Hisob (email/parol) bo'lmasa — o'chiq (null). Matnlar Eskiz kabinetida shablon sifatida tasdiqlangan bo'lishi kerak.
 */
export function createEskizSender({ email, password, from = '4546', baseUrl = 'https://notify.eskiz.uz/api', fetchImpl = fetch }) {
  if (!email || !password) return null;
  let token = null;
  async function login() {
    const body = new FormData();
    body.set('email', email); body.set('password', password);
    const r = await fetchImpl(`${baseUrl}/auth/login`, { method: 'POST', body });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d?.data?.token) throw new Error(`Eskiz login xatosi (HTTP ${r.status})`);
    token = d.data.token;
  }
  return {
    async send(phone, message) {
      for (let attempt = 0; attempt < 2; attempt++) {
        if (!token) await login();
        const body = new FormData();
        body.set('mobile_phone', phone.replace(/^\+/, '')); body.set('message', message); body.set('from', from);
        const r = await fetchImpl(`${baseUrl}/message/sms/send`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body });
        if (r.status === 401 && attempt === 0) { token = null; continue; }
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(`Eskiz yuborish xatosi (HTTP ${r.status}) ${String(d?.message || '').slice(0, 120)}`);
        return { providerId: d?.id ?? null };
      }
      throw new Error('Eskiz: avtorizatsiya muvaffaqiyatsiz');
    },
  };
}

export const EXPO_TOKEN_RE = /^Expo(nent)?PushToken\[[A-Za-z0-9_-]{10,100}\]$/;
/**
 * Mobil ilovalar uchun push (Expo Push Service → FCM/APNs). Kalit talab qilinmaydi; EXPO_ACCESS_TOKEN — ixtiyoriy himoya.
 * Obuna push_subscriptions jadvalida: endpoint = 'expo:<token>', p256dh = ilova (customer|courier|admin), auth = 'expo'.
 */
export function createExpoPushSender({ accessToken, fetchImpl = fetch } = {}) {
  return {
    /** @returns {'sent'|'gone'} */
    async send(sub, payload) {
      const r = await fetchImpl('https://exp.host/--/api/v2/push/send', { method: 'POST', signal: AbortSignal.timeout(8000),
        headers: { 'content-type': 'application/json', accept: 'application/json', ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}) },
        body: JSON.stringify({ to: sub.endpoint.slice(5), title: payload.title, body: payload.body, data: { orderId: payload.orderId ?? null, publicId: payload.publicId ?? null }, sound: 'alert.wav', channelId: 'orders', priority: 'high', ttl: 3600 }) });
      const d = await r.json().catch(() => ({}));
      const t = Array.isArray(d.data) ? d.data[0] : d.data;
      if (t?.details?.error === 'DeviceNotRegistered') return 'gone';
      if (!r.ok || t?.status !== 'ok') throw new Error(`expo push xatosi: ${r.status} ${String(t?.message || d.errors?.[0]?.message || '').slice(0, 120)}`);
      return 'sent';
    },
  };
}
