import { createClient } from '@supabase/supabase-js';

const TABLE = 'orders';

const toRow = o => ({
  id: o.id, public_id: o.publicId, status: o.status, customer_name: o.customerName, phone: o.phone,
  address: o.address, note: o.note, payment_method: o.paymentMethod, items: o.items, total: o.total,
  currency: o.currency, created_at: o.createdAt, updated_at: o.updatedAt,
});
const fromRow = r => r && ({
  id: r.id, publicId: r.public_id, status: r.status, customerName: r.customer_name, phone: r.phone,
  address: r.address, note: r.note, paymentMethod: r.payment_method, items: r.items, total: r.total,
  currency: r.currency, createdAt: r.created_at, updatedAt: r.updated_at,
});

function fail(error, action) {
  const hint = error.code === '42501'
    ? ' — service_role uchun jadval ruxsati yo‘q: supabase/migrations/002_grant_service_role_orders.sql'
    : '';
  const err = new Error(`Supabase ${action} xatosi: ${error.message}${hint}`);
  err.code = error.code === '23505' ? 'DUPLICATE' : error.code;
  throw err;
}

/**
 * Supabase (PostgreSQL) ombori. Faqat serverda, service_role / secret kalit bilan ishlaydi.
 * Jadvalda RLS yoqilgan va siyosatlar yo'q, shuning uchun anon kalit bilan unga kirib bo'lmaydi.
 */
export function createSupabaseStore({ url, key }) {
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  return {
    kind: 'supabase',
    async insert(order) {
      const { data, error } = await db.from(TABLE).insert(toRow(order)).select().single();
      if (error) fail(error, 'insert');
      return fromRow(data);
    },
    async list({ status, limit = 200 } = {}) {
      let q = db.from(TABLE).select('*').order('created_at', { ascending: false }).limit(limit);
      if (status) q = q.eq('status', status);
      const { data, error } = await q;
      if (error) fail(error, 'select');
      return data.map(fromRow);
    },
    async getByPublicId(publicId) {
      const { data, error } = await db.from(TABLE).select('*').eq('public_id', publicId).maybeSingle();
      if (error) fail(error, 'select');
      return fromRow(data);
    },
    async updateStatus(id, status) {
      const { data, error } = await db.from(TABLE)
        .update({ status, updated_at: new Date().toISOString() }).eq('id', id).select().maybeSingle();
      if (error) fail(error, 'update');
      return fromRow(data);
    },
    async ping() {
      const { error } = await db.from(TABLE).select('id', { head: true, count: 'exact' }).limit(1);
      if (error) fail(error, 'ping');
      return true;
    },
  };
}
