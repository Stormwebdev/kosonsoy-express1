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
