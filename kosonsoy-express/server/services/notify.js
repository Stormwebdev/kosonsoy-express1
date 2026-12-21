// Bildirishnomalar: jurnal (notifications jadvali), takrorlanishdan himoya (dedupe_key), qayta urinish (retry).
// Kanallar: inapp (darhol "sent"), push (Web Push), sms (Eskiz). Sozlanmagan kanal — "skipped", hech qachon "sent" emas.
import { S, CUSTOMER_MESSAGES } from '../statuses.js';

const MAX_ATTEMPTS = 5;
export const WELCOME_TEXT = 'Xush kelibsiz! Kosonsoy Express xizmatidan foydalanayotganingizdan xursandmiz.';

export function createNotifier({ pool, push = null, expoPush = null, sms = null, logger = console, siteUrl = '' }) {
  /** Hodisani jurnalga yozadi. Har kanal alohida qator; bir xil dedupe kaliti ikkinchi marta yozilmaydi. */
  async function enqueue({ recipientType, userId = null, orderId = null, channels, event, title, body, phone = null, dedupe }) {
    for (const channel of channels) {
      const status = channel === 'inapp' ? 'sent' : 'pending';
      await pool.query(
        `insert into public.notifications (recipient_type, user_id, order_id, channel, event, title, body, phone, status, sent_at, dedupe_key)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) on conflict (dedupe_key) do nothing`,
        [recipientType, userId, orderId, channel, event, title.slice(0, 120), body.slice(0, 500), channel === 'sms' ? phone : null,
          status, status === 'sent' ? new Date() : null, `${dedupe}:${channel}`]);
    }
  }

  async function deliverOne(n) {
    if (n.channel === 'sms') {
      if (!sms) return { status: 'skipped', error: 'SMS provayder sozlanmagan' };
      if (!n.phone) return { status: 'skipped', error: 'telefon raqami yo‘q' };
      await sms.send(n.phone, `${n.title}. ${n.body}`);
      return { status: 'sent' };
    }
    if (n.channel === 'push') {
      if (!push && !expoPush) return { status: 'skipped', error: 'Push sozlanmagan (VAPID)' };
      if (!n.user_id) return { status: 'skipped', error: 'foydalanuvchi yo‘q' };
      const { rows: all } = await pool.query('select id, endpoint, p256dh, auth from public.push_subscriptions where user_id = $1', [n.user_id]);
      // Mobil ilova faqat o'z turidagi xabarni oladi (bitta odam ham mijoz, ham admin bo'lishi mumkin); veb-push admin xabarlarini olmaydi
      const subs = all.filter(s => s.auth === 'expo' ? expoPush && s.p256dh === n.recipient_type : push && n.recipient_type !== 'admin');
      if (!subs.length) return { status: 'skipped', error: 'push obunasi yo‘q' };
      // Mijoz xabarni bosganda aynan shu buyurtma sahifasi ochiladi (public_id — faqat egasiga yuboriladi)
      let publicId = null;
      let url = n.recipient_type === 'courier' ? '/courier/' : '/';
      if (n.recipient_type === 'customer' && n.order_id) {
        const { rows: [o] } = await pool.query('select public_id from public.orders where id = $1 and customer_user_id = $2', [n.order_id, n.user_id]);
        if (o) { publicId = o.public_id; url = `/?order=${o.public_id}`; }
      }
      let sent = 0, lastErr = null;
      for (const s of subs) {
        try {
          const r = await (s.auth === 'expo' ? expoPush : push).send(s, { title: n.title, body: n.body, orderId: n.order_id, url, publicId });
          if (r === 'gone') await pool.query('delete from public.push_subscriptions where id = $1', [s.id]);
          else { sent++; await pool.query('update public.push_subscriptions set last_used_at = now() where id = $1', [s.id]); }
        } catch (e) { lastErr = e; }
      }
      if (sent) return { status: 'sent' };
      if (lastErr) throw lastErr;
      return { status: 'skipped', error: 'faol push obunasi yo‘q' };
    }
    return { status: 'sent' };
  }

  /** Kutilayotgan xabarlarni yuboradi. Xatoda: 1, 2, 4, 8 daqiqadan keyin qayta; 5 urinishdan keyin "failed". */
  async function processPending({ limit = 20 } = {}) {
    const client = await pool.connect();
    let rows;
    try {
      await client.query('begin');
      ({ rows } = await client.query(
        `select * from public.notifications where status = 'pending' and next_attempt_at <= now()
          order by next_attempt_at limit $1 for update skip locked`, [limit]));
      for (const n of rows) {
        try {
          const r = await deliverOne(n);
          await client.query(`update public.notifications set status = $2, attempts = attempts + 1, last_error = $3, sent_at = case when $2 = 'sent' then now() else sent_at end where id = $1`,
            [n.id, r.status, r.error ?? null]);
        } catch (e) {
          const attempts = n.attempts + 1;
          await client.query(`update public.notifications set attempts = $2, last_error = $3, status = $4, next_attempt_at = now() + ($5 || ' minutes')::interval where id = $1`,
            [n.id, attempts, String(e.message).slice(0, 500), attempts >= MAX_ATTEMPTS ? 'failed' : 'pending', String(2 ** (attempts - 1))]);
        }
      }
      await client.query('commit');
    } catch (e) {
      await client.query('rollback').catch(() => {});
      logger.error(`[notify] ${e.message}`);
    } finally { client.release(); }
    return rows?.length ?? 0;
  }

  const safe = fn => async (...a) => { try { await fn(...a); } catch (e) { logger.error(`[notify] ${e.message}`); } };

  /** Admin mobil ilovasi ulangan faol xodimlarga push. */
  async function pushAdmins({ orderId, event, title, body, dedupe }) {
    if (!expoPush) return;
    const { rows } = await pool.query(`select distinct s.user_id from public.staff s join public.push_subscriptions p on p.user_id = s.user_id
      where s.is_active and s.role = 'admin' and p.auth = 'expo' and p.p256dh = 'admin'`);
    for (const r of rows) await enqueue({ recipientType: 'admin', userId: r.user_id, orderId, channels: ['push'], event, title, body, dedupe: `${dedupe}:${r.user_id}` });
  }

  const customerChannels = order => order.customerUserId ? ['inapp', 'push', 'sms'] : ['sms'];

  return {
    enqueue, processPending,
    welcome: safe(async ({ userId, phone, recipientType = 'customer' }) => {
      await enqueue({ recipientType, userId, channels: phone ? ['inapp', 'push', 'sms'] : ['inapp', 'push'], event: 'welcome',
        title: 'Kosonsoy Express', body: WELCOME_TEXT, phone, dedupe: `welcome:${userId}` });
    }),
    orderCreated: safe(async order => {
      await enqueue({ recipientType: 'customer', userId: order.customerUserId, orderId: order.id, channels: customerChannels(order),
        event: 'order_status', title: `Buyurtma ${order.id}`, body: CUSTOMER_MESSAGES[S.NEW], phone: order.phone, dedupe: `order:${order.id}:${S.NEW}` });
      const a = { orderId: order.id, event: 'order_created', title: `Yangi buyurtma ${order.id}`, body: `${order.total.toLocaleString('uz-UZ')} so‘m · ${order.address}`.slice(0, 500), dedupe: `admin:order:${order.id}:created` };
      await enqueue({ recipientType: 'admin', channels: ['inapp'], ...a });
      await pushAdmins(a);
    }),
    orderStatusChanged: safe(async (order, { cancelledCourierId } = {}) => {
      const msg = CUSTOMER_MESSAGES[order.status];
      if (msg) {
        await enqueue({ recipientType: 'customer', userId: order.customerUserId, orderId: order.id, channels: customerChannels(order),
          event: 'order_status', title: `Buyurtma ${order.id}`, body: msg, phone: order.phone, dedupe: `order:${order.id}:${order.status}` });
      }
      if (order.status === S.CANCELLED && cancelledCourierId) {
        await enqueue({ recipientType: 'courier', userId: cancelledCourierId, orderId: order.id, channels: ['inapp', 'push'], event: 'order_cancelled',
          title: 'Buyurtma bekor qilindi', body: `${order.id} buyurtmasi bekor qilindi. GPS kuzatuvi to‘xtatildi.`, dedupe: `courier:${cancelledCourierId}:${order.id}:cancelled` });
      }
    }),
    courierAssigned: safe(async ({ order, assignment, courier }) => {
      await enqueue({ recipientType: 'courier', userId: courier.id, orderId: order.id, channels: ['inapp', 'push', 'sms'], phone: courier.phone,
        event: 'assignment_offered', title: 'Yangi buyurtma', body: `${order.id}: ${order.address}. Qabul qilish yoki rad etish uchun ilovani oching.`,
        dedupe: `assignment:${assignment.id}:offered` });
    }),
    courierRejected: safe(async order => {
      const a = { orderId: order.id, event: 'courier_rejected', title: `Kuryer rad etdi: ${order.id}`, body: 'Buyurtma qayta biriktirish uchun admin paneliga qaytdi.', dedupe: `admin:order:${order.id}:rejected:${Date.now()}` };
      await enqueue({ recipientType: 'admin', channels: ['inapp'], ...a });
      await pushAdmins(a);
    }),
    assignmentCancelled: safe(async ({ order, assignment }) => {
      await enqueue({ recipientType: 'courier', userId: assignment.courierId, orderId: order.id, channels: ['inapp', 'push'], event: 'assignment_cancelled',
        title: 'Buyurtma sizdan olindi', body: `${order.id} buyurtmasi administrator tomonidan boshqa kuryerga berilishi mumkin.`, dedupe: `assignment:${assignment.id}:cancelled` });
    }),
    courierStatusChanged: safe(async ({ courier, status }) => {
      const body = status === 'approved' ? 'Hisobingiz tasdiqlandi. Endi buyurtmalar qabul qilishingiz mumkin.' : 'Hisobingiz administrator tomonidan bloklandi.';
      await enqueue({ recipientType: 'courier', userId: courier.id, channels: ['inapp', 'push'], event: `courier_${status}`, title: 'Kosonsoy Express', body,
        dedupe: `courier:${courier.id}:${status}:${Date.now()}` });
    }),
  };
}
