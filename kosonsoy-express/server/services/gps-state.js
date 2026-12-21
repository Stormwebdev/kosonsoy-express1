// Kuryer GPS holati (yoqilgan / o'chirilgan / ruxsat berilmagan). Joriy holat xotirada saqlanadi: kuryer ilovasi uni
// har o'zgarishda va har daqiqada qayta yuboradi, shuning uchun server qayta ishga tushsa ham bir daqiqada tiklanadi.
export const GPS_REPORTS = ['on', 'off', 'denied', 'unavailable'];
export const GPS_STALE_SEC = 120;

export function createGpsState() {
  const map = new Map();
  return {
    set(courierId, state) { const prev = map.get(courierId); map.set(courierId, state); return prev !== state; },
    get: courierId => map.get(courierId) ?? null,
    /**
     * Admin ko'radigan holat: active | no_signal | off | denied | unavailable.
     * 'active' faqat oxirgi nuqta haqiqatan yangi bo'lsa beriladi.
     */
    view(courierId, ageSec) {
      const s = map.get(courierId);
      if (s === 'off' || s === 'denied' || s === 'unavailable') return s;
      if (ageSec != null && ageSec <= GPS_STALE_SEC) return 'active';
      return s === 'on' || ageSec != null ? 'no_signal' : 'off';
    },
  };
}
