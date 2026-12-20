// Kuryer hisob-kitobi: ishlab topilgan (PIN bilan yetkazilgan buyurtmalar) − to'langan = kutilayotgan to'lov.
// To'lov qayd etish tranzaksiyada, kuryer qatori qulflangan holda: qoldiqdan ortiq to'lab bo'lmaydi.
import { tx } from '../db.js';
import { HttpError, bad, notFound } from '../errors.js';

export function createPayouts({ pool }) {
  let enabled = null, checkedAt = 0;
  /** 008 migratsiyasi bajarilganmi (60 s keshlanadi). Bajarilmagan bo'lsa — funksiya o'chiq, xato emas. */
  async function isEnabled() {
    if (enabled !== null && Date.now() - checkedAt < 60_000) return enabled;
    const { rows: [r] } = await pool.query(`select to_regclass('public.courier_payouts') is not null as ok`);
    enabled = r.ok; checkedAt = Date.now();
    return enabled;
  }
  const require = async () => { if (!(await isEnabled())) throw new HttpError(503, 'To‘lovlar hisobi hali yoqilmagan (008 migratsiyasi).', 'PAYOUTS_DISABLED'); };

  /** Bitta yoki barcha kuryerlar bo'yicha: ishlab topilgan, to'langan, qoldiq. */
  async function balances(db = pool, courierId = null) {
    const on = await isEnabled();
    const { rows } = await db.query(
      `select c.id, c.first_name, c.last_name, c.phone, c.status, c.kind,
              coalesce(e.delivered, 0)::int as delivered, coalesce(e.earned, 0)::bigint as earned,
              ${on ? 'coalesce(p.paid, 0)::bigint' : '0::bigint'} as paid, ${on ? 'p.last_paid_at' : 'null::timestamptz'} as last_paid_at
         from public.couriers c
         left join (select courier_id, count(*) as delivered, sum(earning) as earned
                      from public.delivery_assignments where status = 'delivered' group by courier_id) e on e.courier_id = c.id
         ${on ? `left join (select courier_id, sum(amount) as paid, max(paid_at) as last_paid_at
                      from public.courier_payouts group by courier_id) p on p.courier_id = c.id` : ''}
        ${courierId ? 'where c.id = $1' : ''} order by c.first_name, c.last_name`, courierId ? [courierId] : []);
    return rows.map(r => ({ courierId: r.id, name: `${r.first_name} ${r.last_name}`, phone: r.phone, status: r.status, kind: r.kind,
      delivered: r.delivered, earned: r.earned, paid: r.paid, balance: r.earned - r.paid, lastPaidAt: r.last_paid_at }));
  }

  async function history(courierId, limit = 50) {
    if (!(await isEnabled())) return [];
    const { rows } = await pool.query(
      `select id, amount, note, paid_at from public.courier_payouts where courier_id = $1 order by paid_at desc limit $2`, [courierId, limit]);
    return rows.map(r => ({ id: r.id, amount: r.amount, note: r.note, paidAt: r.paid_at }));
  }

  async function record({ courierId, amount, note, adminId }) {
    await require();
    const n = Number(amount);
    if (!Number.isInteger(n) || n <= 0 || n > 100_000_000) throw bad('To‘lov summasi noto‘g‘ri.');
    return tx(pool, async c => {
      const { rows: [cour] } = await c.query('select id from public.couriers where id = $1 for update', [courierId]);
      if (!cour) throw notFound('Kuryer topilmadi.');
      const [b] = await balances(c, courierId);
      if (n > b.balance) throw bad(`Summa kuryerning to‘lanmagan qoldig‘idan (${b.balance.toLocaleString('uz-UZ')} so‘m) oshib ketdi.`);
      const { rows: [p] } = await c.query(
        `insert into public.courier_payouts (courier_id, amount, note, created_by) values ($1,$2,$3,$4) returning id, amount, note, paid_at`,
        [courierId, n, note || null, adminId ?? null]);
      return { payout: { id: p.id, amount: p.amount, note: p.note, paidAt: p.paid_at }, balance: b.balance - n };
    });
  }

  return { isEnabled, balances, history, record };
}
