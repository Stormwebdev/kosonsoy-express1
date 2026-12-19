// Payme Merchant API (JSON-RPC) — https://developer.help.paycom.uz/
// Payme serveri bizning /api/payments/payme endpoint'imizni chaqiradi (Basic auth: "Paycom:<KEY>").
// Karta ma'lumotlari bizga KELMAYDI: mijoz ularni faqat Payme checkout sahifasida kiritadi.
// To'lov FAQAT PerformTransaction (Payme serveridan) kelgandan keyin "paid" deb belgilanadi.
import { timingSafeEqual, createHash } from 'node:crypto';
import { tx } from '../db.js';
import { getOrder, setOrderStatus, addEvent } from '../repo/orders.js';
import { S } from '../statuses.js';

const TIMEOUT_MS = 43_200_000; // 12 soat — Payme talabi
const msg = (uz, ru = uz, en = uz) => ({ uz, ru, en });
const E = {
  auth: { code: -32504, message: msg('Ruxsat yo‘q', 'Недостаточно привилегий', 'Insufficient privileges') },
  method: { code: -32601, message: msg('Metod topilmadi', 'Метод не найден', 'Method not found') },
  parse: { code: -32700, message: msg('JSON xato', 'Ошибка парсинга', 'Parse error') },
  amount: { code: -31001, message: msg('Summa noto‘g‘ri', 'Неверная сумма', 'Invalid amount') },
  notFoundTx: { code: -31003, message: msg('Tranzaksiya topilmadi', 'Транзакция не найдена', 'Transaction not found') },
  cantCancel: { code: -31007, message: msg('Bekor qilib bo‘lmaydi: buyurtma yetkazilgan', 'Невозможно отменить', 'Cannot cancel') },
  cantPerform: { code: -31008, message: msg('Amalni bajarib bo‘lmaydi', 'Невозможно выполнить операцию', 'Cannot perform') },
  order: { code: -31050, message: msg('Buyurtma topilmadi', 'Заказ не найден', 'Order not found'), data: 'order_id' },
  orderState: { code: -31051, message: msg('Buyurtmani to‘lab bo‘lmaydi', 'Заказ нельзя оплатить', 'Order cannot be paid'), data: 'order_id' },
  busy: { code: -31099, message: msg('Buyurtma uchun boshqa tranzaksiya kutilmoqda', 'Ожидается другая транзакция', 'Another transaction pending'), data: 'order_id' },
};
class RpcError extends Error { constructor(e) { super(e.message.en); this.rpc = e; } }

/** Mijozni Payme checkout sahifasiga yo'naltirish havolasi. */
export function checkoutUrl({ merchantId, test }, order, returnUrl) {
  const params = `m=${merchantId};ac.order_id=${order.id};a=${order.total * 100};c=${returnUrl}`;
  return `${test ? 'https://checkout.test.paycom.uz' : 'https://checkout.paycom.uz'}/${Buffer.from(params).toString('base64')}`;
}

const payState = p => p.state === 'paid' ? 2 : p.state === 'pending' ? 1 : p.state === 'cancelled' ? (p.perform_time ? -2 : -1) : 0;

export function createPayme({ pool, merchantKey, logger = console, onPaid = null }) {
  const keyDigest = createHash('sha256').update(`Paycom:${merchantKey}`).digest();
  const authorized = header => {
    const m = /^Basic\s+(.+)$/.exec(header || '');
    if (!m) return false;
    const given = createHash('sha256').update(Buffer.from(m[1], 'base64').toString()).digest();
    return timingSafeEqual(given, keyDigest);
  };

  async function checkOrder(c, account, amount) {
    const orderId = String(account?.order_id ?? '');
    const order = await getOrder(c, orderId, { lock: true });
    if (!order || order.paymentMethod !== 'payme') throw new RpcError(E.order);
    if (order.status === S.CANCELLED || order.paymentStatus === 'paid' || order.paymentStatus === 'cancelled') throw new RpcError(E.orderState);
    if (!Number.isInteger(amount) || amount !== order.total * 100) throw new RpcError(E.amount);
    return order;
  }
  const getTx = async (c, id) => (await c.query(`select * from public.payments where provider = 'payme' and provider_transaction_id = $1 for update`, [String(id)])).rows[0];

  async function cancelTimedOut(c, p) {
    await c.query(`update public.payments set state = 'cancelled', cancel_time = $2, cancel_reason = 4, updated_at = now() where id = $1`, [p.id, Date.now()]);
  }

  const methods = {
    async CheckPerformTransaction(c, { amount, account }) {
      await checkOrder(c, account, amount);
      return { allow: true };
    },
    async CreateTransaction(c, { id, time, amount, account }) {
      const existing = await getTx(c, id);
      if (existing) {
        if (payState(existing) !== 1) throw new RpcError(E.cantPerform);
        if (Date.now() - Number(existing.provider_create_time) > TIMEOUT_MS) { await cancelTimedOut(c, existing); return { __error: E.cantPerform }; } // bekor qilish saqlanadi (commit)
        return { create_time: Number(existing.provider_create_time), transaction: String(existing.id), state: 1 };
      }
      const order = await checkOrder(c, account, amount);
      const other = (await c.query(`select id from public.payments where order_id = $1 and provider = 'payme' and state = 'pending'`, [order.id])).rows[0];
      if (other) throw new RpcError(E.busy);
      const { rows: [p] } = await c.query(
        `insert into public.payments (order_id, provider, amount_tiyin, state, provider_transaction_id, provider_create_time)
         values ($1, 'payme', $2, 'pending', $3, $4) returning *`, [order.id, amount, String(id), Number(time)]);
      return { create_time: Number(p.provider_create_time), transaction: String(p.id), state: 1 };
    },
    async PerformTransaction(c, { id }) {
      const p = await getTx(c, id);
      if (!p) throw new RpcError(E.notFoundTx);
      if (p.state === 'paid') return { transaction: String(p.id), perform_time: Number(p.perform_time), state: 2 };
      if (p.state !== 'pending') throw new RpcError(E.cantPerform);
      if (Date.now() - Number(p.provider_create_time) > TIMEOUT_MS) { await cancelTimedOut(c, p); return { __error: E.cantPerform }; } // bekor qilish saqlanadi (commit)
      const now = Date.now();
      await c.query(`update public.payments set state = 'paid', perform_time = $2, updated_at = now() where id = $1`, [p.id, now]);
      await c.query(`update public.orders set payment_status = 'paid', updated_at = now() where id = $1`, [p.order_id]);
      await addEvent(c, { orderId: p.order_id, actorType: 'system', event: 'payment_paid', meta: { provider: 'payme', paymentId: p.id } });
      return { transaction: String(p.id), perform_time: now, state: 2, _paidOrderId: p.order_id };
    },
    async CancelTransaction(c, { id, reason }) {
      const p = await getTx(c, id);
      if (!p) throw new RpcError(E.notFoundTx);
      if (p.state === 'cancelled') return { transaction: String(p.id), cancel_time: Number(p.cancel_time), state: payState(p) };
      const order = await getOrder(c, p.order_id, { lock: true });
      if (p.state === 'paid' && order.status === S.DELIVERED) throw new RpcError(E.cantCancel);
      const now = Date.now();
      await c.query(`update public.payments set state = 'cancelled', cancel_time = $2, cancel_reason = $3, updated_at = now() where id = $1`, [p.id, now, Number(reason) || null]);
      await c.query(`update public.orders set payment_status = 'cancelled', updated_at = now() where id = $1`, [p.order_id]);
      if (order.status !== S.CANCELLED && order.status !== S.DELIVERED) {
        await setOrderStatus(c, order.id, S.CANCELLED, { cancelled_at: new Date() });
        await c.query(`update public.delivery_assignments set status = 'cancelled', finished_at = now() where order_id = $1 and status in ('offered','accepted')`, [order.id]);
        await addEvent(c, { orderId: order.id, actorType: 'system', event: 'status_changed', fromStatus: order.status, toStatus: S.CANCELLED, meta: { reason: 'payment_cancelled' } });
      }
      await addEvent(c, { orderId: p.order_id, actorType: 'system', event: 'payment_cancelled', meta: { provider: 'payme', paymentId: p.id, reason: Number(reason) || null } });
      return { transaction: String(p.id), cancel_time: now, state: p.state === 'paid' ? -2 : -1 };
    },
    async CheckTransaction(c, { id }) {
      const p = await getTx(c, id);
      if (!p) throw new RpcError(E.notFoundTx);
      return { create_time: Number(p.provider_create_time), perform_time: Number(p.perform_time || 0), cancel_time: Number(p.cancel_time || 0),
        transaction: String(p.id), state: payState(p), reason: p.cancel_reason ?? null };
    },
    async GetStatement(c, { from, to }) {
      const { rows } = await c.query(`select * from public.payments where provider = 'payme' and provider_create_time between $1 and $2 order by provider_create_time`, [Number(from), Number(to)]);
      return { transactions: rows.map(p => ({ id: p.provider_transaction_id, time: Number(p.provider_create_time), amount: Number(p.amount_tiyin),
        account: { order_id: p.order_id }, create_time: Number(p.provider_create_time), perform_time: Number(p.perform_time || 0),
        cancel_time: Number(p.cancel_time || 0), transaction: String(p.id), state: payState(p), reason: p.cancel_reason ?? null })) };
    },
  };

  /** Express handler: har doim HTTP 200 va JSON-RPC javob (Payme talabi). */
  return async function handler(req, res) {
    const id = req.body?.id ?? null;
    const reply = (body) => res.status(200).json({ jsonrpc: '2.0', id, ...body });
    if (!authorized(req.get('authorization'))) return reply({ error: E.auth });
    const fn = methods[req.body?.method];
    if (!fn) return reply({ error: E.method });
    try {
      const result = await tx(pool, c => fn(c, req.body.params || {}));
      if (result.__error) return reply({ error: result.__error });
      const paidOrderId = result._paidOrderId; delete result._paidOrderId;
      if (paidOrderId && onPaid) Promise.resolve(onPaid(paidOrderId)).catch(e => logger.error(`[payme] ${e.message}`));
      return reply({ result });
    } catch (e) {
      if (e instanceof RpcError) return reply({ error: e.rpc });
      logger.error(`[payme] ${e.message}`);
      return reply({ error: { code: -32400, message: msg('Ichki xato', 'Системная ошибка', 'System error') } });
    }
  };
}
