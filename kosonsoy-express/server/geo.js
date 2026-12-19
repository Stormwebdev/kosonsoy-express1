// Geografik yordamchilar: yetkazib berish hududi va masofa.

/** Kosonsoy tumani atrofidagi yetkazib berish hududi (DELIVERY_BBOX bilan o'zgartirish mumkin). */
export const DEFAULT_BBOX = { minLat: 41.10, minLng: 71.35, maxLat: 41.42, maxLng: 71.75 };
export const KOSONSOY_CENTER = { lat: 41.2565, lng: 71.5458 };

export function parseBbox(str) {
  if (!str) return DEFAULT_BBOX;
  const [minLat, minLng, maxLat, maxLng] = String(str).split(',').map(Number);
  if ([minLat, minLng, maxLat, maxLng].some(n => !Number.isFinite(n)) || minLat >= maxLat || minLng >= maxLng) {
    throw new Error('DELIVERY_BBOX formati: minLat,minLng,maxLat,maxLng');
  }
  return { minLat, minLng, maxLat, maxLng };
}

export const inBbox = (b, lat, lng) => lat >= b.minLat && lat <= b.maxLat && lng >= b.minLng && lng <= b.maxLng;

export function isLatLng(lat, lng) {
  return Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

/** Ikki nuqta orasidagi masofa (metr). */
export function distanceM(a, b) {
  const R = 6371000, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

/** Kuryer manzilga shu masofadan yaqinlashsa — holat avtomatik "Yetkazilmoqda". */
export const ARRIVING_RADIUS_M = 300;
