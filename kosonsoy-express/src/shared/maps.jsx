// Leaflet + OpenStreetMap xaritalari. OSM foydalanish qoidasi: mualliflik (attribution) majburiy,
// og'ir tijoriy yuklama uchun keyinchalik o'z plitka provayderiga o'tish kerak.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MapContainer, TileLayer, Marker, Polyline, Popup, Tooltip, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

export const KOSONSOY = { lat: 41.2565, lng: 71.5458 };
export const TILE = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
export const ATTR = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';

const pinIcon = (color, emoji) => L.divIcon({
  className: 'ke-pin',
  html: `<div style="background:${color};width:38px;height:38px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);border:3px solid #fff;box-shadow:0 4px 12px #0004;display:grid;place-items:center"><span style="transform:rotate(45deg);font-size:17px">${emoji}</span></div>`,
  iconSize: [38, 38], iconAnchor: [19, 38],
});
const ring = (bg, border, emoji, size = 38, dashed = false) => L.divIcon({
  className: 'ke-pin',
  html: `<div style="background:${bg};width:${size}px;height:${size}px;border-radius:50%;border:3px ${dashed ? 'dashed' : 'solid'} ${border};box-shadow:0 3px 10px #0004;display:grid;place-items:center;font-size:${Math.round(size * 0.48)}px">${emoji}</div>`,
  iconSize: [size, size], iconAnchor: [size / 2, size / 2], popupAnchor: [0, -size / 2],
});
export const icons = {
  courierFree: ring('#e6f6ec', '#0a9b50', '🛵'),
  courierBusy: ring('#ffc928', '#07543f', '🛵'),
  courierOffline: ring('#eef1ee', '#9aa79f', '🛵', 32),
  courierStale: ring('#f4f4f4', '#9aa79f', '🛵', 34, true),
  orderNew: ring('#fdecea', '#d92d20', '📦', 36),
  place_restaurant: pinIcon('#b45309', '🍽️'), place_cafe: pinIcon('#7c3aed', '☕'), place_fast_food: pinIcon('#dc2626', '🍔'),
  place_supermarket: pinIcon('#0369a1', '🛒'), place_pharmacy: pinIcon('#059669', '💊'), place_shop: pinIcon('#475569', '🛍️'),
  home: pinIcon('#07543f', '🏠'),
  courier: L.divIcon({ className: 'ke-pin', html: '<div style="background:#ffc928;width:42px;height:42px;border-radius:50%;border:3px solid #07543f;box-shadow:0 4px 12px #0004;display:grid;place-items:center;font-size:21px">🛵</div>', iconSize: [42, 42], iconAnchor: [21, 21] }),
  order: pinIcon('#e5484d', '📦'),
  courierIdle: L.divIcon({ className: 'ke-pin', html: '<div style="background:#fff;width:34px;height:34px;border-radius:50%;border:3px solid #07543f;display:grid;place-items:center;font-size:17px">🛵</div>', iconSize: [34, 34], iconAnchor: [17, 17] }),
};

function Recenter({ center, zoom }) {
  const map = useMap();
  useEffect(() => { if (center) map.setView([center.lat, center.lng], zoom ?? map.getZoom(), { animate: false }); }, [center?.lat, center?.lng]); // eslint-disable-line
  return null;
}
function FitBounds({ points, fitKey }) {
  const map = useMap();
  // fitKey berilsa — xarita faqat u o'zgarganda qayta moslanadi (har GPS yangilanishida sakramaydi)
  const key = fitKey ?? points.map(p => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`).join('|');
  useEffect(() => {
    if (points.length === 1) map.setView([points[0].lat, points[0].lng], 16, { animate: false });
    else if (points.length > 1) map.fitBounds(L.latLngBounds(points.map(p => [p.lat, p.lng])), { padding: [45, 45], maxZoom: 17, animate: false });
  }, [key]); // eslint-disable-line
  return null;
}
function ClickToSet({ onPick }) {
  useMapEvents({ click: e => onPick({ lat: e.latlng.lat, lng: e.latlng.lng }) });
  return null;
}
/** Leaflet konteyneri o'lchami keyinroq o'zgarsa (masalan, sahifa ochilganda) xaritani qayta hisoblaydi. */
export function InvalidateSize() {
  const map = useMap();
  useEffect(() => {
    const el = map.getContainer();
    const fix = () => { if (el?.isConnected) map.invalidateSize({ animate: false }); };
    const t = setTimeout(fix, 150);
    // Konteyner o'lchami har o'zgarganda (ekran burilishi, menyu, layout) xarita qayta hisoblanadi
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => fix()) : null;
    ro?.observe(el);
    window.addEventListener('orientationchange', fix);
    return () => { clearTimeout(t); ro?.disconnect(); window.removeEventListener('orientationchange', fix); };
  }, [map]);
  return null;
}

/**
 * Manzil tanlash: xaritani bosish yoki pinni sudrab qo'yish; "Joylashuvim" tugmasi GPS ruxsatini FAQAT bosilganda so'raydi.
 */
export function PickerMap({ value, onChange, className = 'fake-map leaflet-host', onLocateError }) {
  const [locating, setLocating] = useState(false);
  const [center, setCenter] = useState(value || KOSONSOY);
  const markerRef = useRef(null);
  const handlers = useMemo(() => ({ dragend() { const m = markerRef.current; if (m) { const p = m.getLatLng(); onChange({ lat: p.lat, lng: p.lng }); } } }), [onChange]);
  const locate = () => {
    if (!navigator.geolocation) { onLocateError?.('Brauzeringiz joylashuvni aniqlashni qo‘llab-quvvatlamaydi.'); return; }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      pos => { const p = { lat: pos.coords.latitude, lng: pos.coords.longitude }; setLocating(false); setCenter(p); onChange(p); },
      err => { setLocating(false); onLocateError?.(err.code === 1 ? 'Joylashuvga ruxsat berilmadi. Xaritadan nuqtani qo‘lda tanlang.' : 'Joylashuvni aniqlab bo‘lmadi. Xaritadan tanlang.'); },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 });
  };
  return (
    <div className={className} style={{ position: 'relative' }}>
      <MapContainer zoomAnimation={false} markerZoomAnimation={false} center={[center.lat, center.lng]} zoom={15} style={{ height: '100%', width: '100%' }} scrollWheelZoom>
        <TileLayer url={TILE} attribution={ATTR} maxZoom={19} />
        <InvalidateSize />
        <Recenter center={center} />
        <ClickToSet onPick={p => onChange(p)} />
        {value && <Marker position={[value.lat, value.lng]} icon={icons.home} draggable eventHandlers={handlers} ref={markerRef} />}
      </MapContainer>
      <button type="button" className="locate" onClick={locate} disabled={locating} aria-label="Joylashuvimni aniqlash" style={{ zIndex: 500 }}>
        {locating ? '…' : '◎'}
      </button>
      {!value && <span className="map-hint">Xaritani bosib, yetkazib berish nuqtasini belgilang</span>}
    </div>
  );
}

/** Kuzatuv xaritasi: manzil va (bo'lsa) kuryerning joriy joylashuvi. */
export function TrackMap({ destination, courier, courierStale = false, className = 'fake-map tracking-map leaflet-host', children }) {
  const points = [destination, courier].filter(Boolean);
  const start = points[0] || KOSONSOY;
  return (
    <div className={className} style={{ position: 'relative' }}>
      <MapContainer zoomAnimation={false} markerZoomAnimation={false} center={[start.lat, start.lng]} zoom={15} style={{ height: '100%', width: '100%' }}>
        <TileLayer url={TILE} attribution={ATTR} maxZoom={19} />
        <InvalidateSize />
        <FitBounds points={points} />
        {destination && <Marker position={[destination.lat, destination.lng]} icon={icons.home} />}
        {courier && <Marker position={[courier.lat, courier.lng]} icon={courierStale ? icons.courierStale : icons.courier} />}
        {destination && courier && <Polyline positions={[[courier.lat, courier.lng], [destination.lat, destination.lng]]} pathOptions={{ color: '#0a9b50', weight: 4, dashArray: '8 8' }} />}
      </MapContainer>
      {children}
    </div>
  );
}

/** Admin uchun: ko'p nuqtali xarita (buyurtmalar va kuryerlar). */
export function MultiMap({ markers, height = 420, onSelect, fitKey, fitPoints, focus }) {
  const pts = markers.filter(m => m.lat != null), fitTo = fitPoints?.length ? fitPoints : pts;
  return (
    <div style={{ position: 'relative', zIndex: 0, height, borderRadius: 16, overflow: 'hidden', border: '1px solid #e4ebe4' }}>
      <MapContainer zoomAnimation={false} markerZoomAnimation={false} center={[KOSONSOY.lat, KOSONSOY.lng]} zoom={13} style={{ height: '100%', width: '100%' }}>
        <TileLayer url={TILE} attribution={ATTR} maxZoom={19} />
        <InvalidateSize />
        {fitTo.length > 0 && <FitBounds points={fitTo} fitKey={fitKey} />}
        {focus && <Recenter center={focus} zoom={16} />}
        {pts.map(m => <Marker key={m.key} position={[m.lat, m.lng]} icon={icons[m.icon] || icons.order} title={m.title} eventHandlers={onSelect ? { click: () => onSelect(m) } : undefined}>{m.label && <Tooltip permanent direction="bottom" offset={[0, 18]} className="ke-tip">{m.label}</Tooltip>}{m.popup && <Popup maxWidth={280}>{m.popup}</Popup>}</Marker>)}
      </MapContainer>
    </div>
  );
}

/** Ikki nuqta orasidagi masofa (metr) — taxminiy vaqt uchun. */
export function distanceM(a, b) {
  const R = 6371000, r = Math.PI / 180;
  const x = Math.sin((b.lat - a.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lng - a.lng) * r / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}
