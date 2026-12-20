// Kosonsoydagi haqiqiy joylar — OpenStreetMap (Overpass API) dan, faqat nomi bor obyektlar.
// Soxta joy yoki koordinata yaratilmaydi. Natija 24 soat keshlanadi (Overpass foydalanish qoidasi: kam so'rov).
// Ma'lumotlar © OpenStreetMap hissadorlari, ODbL litsenziyasi — frontendda attribution ko'rsatiladi.
import { readFileSync } from 'node:fs';
import { KOSONSOY_CENTER, distanceM } from '../geo.js';

/** Faqat Kosonsoy shahri va atrofi: markazdan 8 km (undan uzoqda — boshqa shaharlar, jumladan Qirg'iziston hududi). */
const MAX_RADIUS_M = 8000;

/** Radius filtri va yaqin takrorlarni (150 m ichida bir xil nom) birlashtirish. */
export function cleanPlaces(places) {
  const out = [];
  for (const p of places) {
    if (distanceM(KOSONSOY_CENTER, p) > MAX_RADIUS_M) continue;
    const dup = out.find(q => q.name.toLowerCase() === p.name.toLowerCase() && distanceM(q, p) < 150);
    if (dup) { for (const k of ['address', 'phone', 'openingHours']) dup[k] ??= p[k]; continue; }
    out.push({ ...p });
  }
  return out;
}

const TTL_MS = 24 * 3600_000;
/** Bepul ommaviy Overpass serverlari: biri ishlamasa keyingisi sinab ko'riladi. */
export const OVERPASS_URLS = ['https://overpass-api.de/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];

/** Oldindan olingan haqiqiy OSM nusxasi (sana bilan) — barcha serverlar ishlamasa ko'rsatiladi. */
export function loadSnapshot() {
  try { return JSON.parse(readFileSync(new URL('./places-snapshot.json', import.meta.url), 'utf8')); } catch { return null; }
}
const CATEGORY = {
  restaurant: 'restaurant', cafe: 'cafe', fast_food: 'fast_food', pharmacy: 'pharmacy',
};
const SHOP_GROUP = { supermarket: 'supermarket', convenience: 'supermarket', grocery: 'supermarket', department_store: 'shop', mall: 'shop' };

export function createPlaces({ userAgent, fetchImpl = fetch, logger = console, snapshot = loadSnapshot(), urls = OVERPASS_URLS }) {
  let cache = null, exp = 0, inflight = null;
  // So'rov hududi ham markaz atrofida (Overpass yuklamasini kamaytiradi)
  const box = `${KOSONSOY_CENTER.lat - 0.08},${KOSONSOY_CENTER.lng - 0.1},${KOSONSOY_CENTER.lat + 0.08},${KOSONSOY_CENTER.lng + 0.1}`;
  const query = `[out:json][timeout:25];(nwr["amenity"~"^(restaurant|cafe|fast_food|pharmacy)$"]["name"](${box});nwr["shop"]["name"](${box}););out center tags 500;`;

  async function fetchFrom(url) {
    const r = await fetchImpl(url, {
      method: 'POST', headers: { 'User-Agent': userAgent, 'content-type': 'application/x-www-form-urlencoded' },
      body: 'data=' + encodeURIComponent(query), signal: AbortSignal.timeout(15000),
    });
    if (!r.ok) throw new Error(`Overpass HTTP ${r.status}`);
    const j = await r.json();
    const seen = new Set();
    const places = [];
    for (const e of j.elements || []) {
      const t = e.tags || {};
      const lat = e.lat ?? e.center?.lat, lng = e.lon ?? e.center?.lon;
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || !t.name) continue;
      const category = t.amenity ? CATEGORY[t.amenity] : (SHOP_GROUP[t.shop] || 'shop');
      if (!category) continue;
      const name = (t['name:uz'] || t.name).slice(0, 120);
      const key = `${name}|${lat.toFixed(4)}|${lng.toFixed(4)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      places.push({
        id: `${e.type}/${e.id}`, name, category, lat, lng,
        kind: t.amenity || t.shop,
        address: [t['addr:street'], t['addr:housenumber']].filter(Boolean).join(', ') || null,
        phone: t.phone || t['contact:phone'] || null,
        openingHours: t.opening_hours || null,
        osmUrl: `https://www.openstreetmap.org/${e.type}/${e.id}`,
      });
    }
    return cleanPlaces(places);
  }
  async function load() {
    let last;
    for (const url of urls) {
      try { const p = await fetchFrom(url); if (p.length) return p; last = new Error('bo‘sh javob'); }
      catch (e) { last = e; logger.error(`[places] ${new URL(url).host}: ${e.message}`); }
    }
    throw last;
  }

  return {
    async list() {
      if (cache && exp > Date.now()) return cache;
      if (!inflight) {
        inflight = load().then(p => { cache = { places: p, updatedAt: new Date().toISOString(), source: 'OpenStreetMap (ODbL)' }; exp = Date.now() + TTL_MS; return cache; })
          .catch(e => {
            exp = Date.now() + 15 * 60_000; // 15 daqiqadan keyin qayta urinish
            if (!cache && snapshot?.places?.length) cache = { ...snapshot, snapshot: true };
            if (cache) return cache;
            throw e;
          })
          .finally(() => { inflight = null; });
      }
      return inflight;
    },
  };
}
