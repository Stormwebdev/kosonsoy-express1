// Yo'nalish (kuryer navigatsiyasi): OSRM (OpenStreetMap yo'llari). Tashqi xizmatga FAQAT ikkita koordinata yuboriladi —
// ism, telefon, manzil matni yoki buyurtma raqami emas. Xizmat javob bermasa — to'g'ri chiziq (source: 'straight').
import { distanceM } from '../geo.js';

const ROAD_FACTOR = 1.3; // to'g'ri chiziqdan yo'l uzunligiga taxminiy ko'paytma
const SPEED_KMH = { foot: 5, bicycle: 14, scooter: 25, motorcycle: 28, car: 28 };
const TURN = { left: 'Chapga buriling', right: 'O‘ngga buriling', 'slight left': 'Biroz chapga oling', 'slight right': 'Biroz o‘ngga oling',
  'sharp left': 'Keskin chapga buriling', 'sharp right': 'Keskin o‘ngga buriling', straight: 'To‘g‘riga yuring', uturn: 'Orqaga qayriling' };

function stepText(m) {
  if (m.type === 'arrive') return 'Manzilga yetib keldingiz';
  if (m.type === 'depart') return 'Yo‘lni boshlang';
  if (m.type === 'roundabout' || m.type === 'rotary') return `Aylanma yo‘lga kiring${m.exit ? `, ${m.exit}-chiqishdan chiqing` : ''}`;
  if (m.type === 'exit roundabout' || m.type === 'exit rotary') return 'Aylanma yo‘ldan chiqing';
  return TURN[m.modifier] || 'To‘g‘riga yuring';
}

export function straightRoute(from, to, vehicle) {
  const d = Math.round(distanceM(from, to) * ROAD_FACTOR);
  return { source: 'straight', distanceM: d, durationS: Math.round(d / ((SPEED_KMH[vehicle] ?? 25) / 3.6)), geometry: [[from.lat, from.lng], [to.lat, to.lng]], steps: [] };
}

export function createRouter({ baseUrl = 'https://router.project-osrm.org', userAgent, fetchImpl = fetch, logger = console, ttlMs = 60_000 }) {
  const cache = new Map();
  const base = baseUrl.replace(/\/+$/, '');
  return {
    async route(from, to, vehicle) {
      const key = [from.lat, from.lng, to.lat, to.lng].map(n => n.toFixed(4)).join() + vehicle;
      const hit = cache.get(key);
      if (hit && hit.exp > Date.now()) return hit.data;
      try {
        const r = await fetchImpl(`${base}/route/v1/driving/${from.lng.toFixed(5)},${from.lat.toFixed(5)};${to.lng.toFixed(5)},${to.lat.toFixed(5)}?overview=full&geometries=geojson&steps=true`,
          { headers: { 'User-Agent': userAgent, Accept: 'application/json' }, signal: AbortSignal.timeout(7000) });
        const rt = r.ok ? (await r.json()).routes?.[0] : null;
        if (!rt?.geometry?.coordinates?.length) throw new Error(`OSRM ${r.status}`);
        const slow = vehicle === 'foot' || vehicle === 'bicycle'; // OSRM vaqti avtomobil uchun
        const data = {
          source: 'osrm', distanceM: Math.round(rt.distance),
          durationS: Math.round(slow ? rt.distance / (SPEED_KMH[vehicle] / 3.6) : rt.duration),
          geometry: rt.geometry.coordinates.map(([lng, lat]) => [lat, lng]),
          steps: rt.legs.flatMap(l => l.steps).map(s => ({ text: stepText(s.maneuver), street: s.name || null, lat: s.maneuver.location[1], lng: s.maneuver.location[0], modifier: s.maneuver.modifier ?? null, type: s.maneuver.type })),
        };
        if (cache.size > 500) cache.clear();
        cache.set(key, { data, exp: Date.now() + ttlMs });
        return data;
      } catch (e) {
        logger.warn(`[route] ${e.message}`);
        return straightRoute(from, to, vehicle);
      }
    },
  };
}
