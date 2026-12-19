// Xotiradagi ombor: faqat testlar va Supabase sozlanmagan lokal ishlab chiqish uchun.
// Server qayta ishga tushganda barcha buyurtmalar yo'qoladi.
export function createMemoryStore({ staff = [] } = {}) {
  const orders = [];
  const staffById = new Map(staff.map(x => [x.userId, { role: x.role, isActive: x.isActive !== false }]));
  const events = [];
  const clone = o => (o ? structuredClone(o) : null);
  return {
    kind: 'memory',
    async insert(order) {
      if (orders.some(o => o.id === order.id || o.publicId === order.publicId)) {
        const err = new Error('duplicate'); err.code = 'DUPLICATE'; throw err;
      }
      orders.unshift(structuredClone(order));
      return clone(order);
    },
    async list({ status, limit = 200 } = {}) {
      return orders.filter(o => !status || o.status === status).slice(0, limit).map(clone);
    },
    async getByPublicId(publicId) {
      return clone(orders.find(o => o.publicId === publicId));
    },
    async updateStatus(id, status) {
      const o = orders.find(x => x.id === id);
      if (!o) return null;
      o.status = status; o.updatedAt = new Date().toISOString();
      return clone(o);
    },
    async getById(id) { return clone(orders.find(o => o.id === id)); },
    async getStaff(userId) { const s = staffById.get(userId); return s ? { userId, ...s } : null; },
    async insertOrderEvent(e) { events.push({ ...structuredClone(e), createdAt: new Date().toISOString() }); },
    listOrderEvents() { return structuredClone(events); },
    async ping() { return true; },
  };
}
