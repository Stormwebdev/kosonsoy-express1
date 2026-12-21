// Ichki navigatsiya: yo'l (serverdagi OSRM proksi), jonli joylashuv, keyingi burilish, masofa va taxminiy vaqt.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MapContainer, TileLayer, Marker, Polyline, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import { X, LocateFixed, Route, Phone } from 'lucide-react';
import { request } from '../shared/api.js';
import { TILE, ATTR, InvalidateSize, icons, distanceM } from '../shared/maps.jsx';
import { progress, fmtDist } from './route.js';

const OFF_ROUTE_M = 70, REROUTE_MS = 12_000, ARRIVED_M = 40;
const ARROWS = { left: '⬅', right: '➡', 'slight left': '↖', 'slight right': '↗', 'sharp left': '↙', 'sharp right': '↘', uturn: '⤵' };

const meIcon = heading => L.divIcon({ className: 'ke-pin', iconSize: [46, 46], iconAnchor: [23, 23],
  html: `<div class="c-me"${heading == null ? '' : ` style="transform:rotate(${heading}deg)"`}>${heading == null ? '<i></i>' : '<svg viewBox="0 0 24 24" width="24" height="24" fill="#fff"><path d="M12 2l7 19-7-4-7 4z"/></svg>'}</div>` });

function Camera({ me, points, follow, setFollow, overview }) {
  const map = useMap();
  useMapEvents({ dragstart: () => setFollow(false) });
  useEffect(() => {
    if (points.length > 1) map.fitBounds(L.latLngBounds(points), { padding: [50, 50], maxZoom: 17, animate: false });
    else if (points[0]) map.setView(points[0], 16, { animate: false });
  }, [overview]); // eslint-disable-line
  useEffect(() => { if (follow && me) map.setView([me.lat, me.lng], Math.max(map.getZoom(), 17), { animate: false }); }, [follow, me?.lat, me?.lng]); // eslint-disable-line
  return null;
}

export function NavScreen({ auth, assignmentId, order, gps, onEnableGps, onClose }) {
  const me = gps.active ? gps.lastFix : null, dest = order.location, token = auth.token;
  const [route, setRoute] = useState(null), [err, setErr] = useState('');
  const [follow, setFollow] = useState(false), [overview, setOverview] = useState(0);
  const last = useRef({ at: 0, busy: false });
  const load = useCallback(async from => {
    if (last.current.busy) return;
    last.current = { at: Date.now(), busy: true };
    try { setRoute(await request(`/api/courier/assignments/${assignmentId}/route?lat=${from.lat}&lng=${from.lng}`, { token: await token() })); setErr(''); }
    catch (e) { setErr(e.message); } finally { last.current.busy = false; }
  }, [assignmentId, token]);

  const pos = useMemo(() => me && route ? progress(route.geometry, me) : null, [route, me?.lat, me?.lng]); // eslint-disable-line
  // Birinchi nuqtada yo'l so'raladi; yo'ldan chiqib ketsa (yoki yo'l xizmati javob bermagan bo'lsa) qayta hisoblanadi
  useEffect(() => {
    if (!me) return;
    const since = Date.now() - last.current.at;
    if (!route) { if (since > 5000) load(me); return; }
    const lost = route.source === 'osrm' && pos.off > Math.max(OFF_ROUTE_M, me.accuracy || 0) && since > REROUTE_MS;
    if (lost || (route.source !== 'osrm' && since > 45_000)) load(me);
  }, [me?.recordedAt, route, pos, load]); // eslint-disable-line
  const hasRoute = Boolean(route);
  useEffect(() => { if (hasRoute) setOverview(n => n + 1); }, [hasRoute]);

  // Android "orqaga" tugmasi ilovadan chiqarmaydi, faqat navigatsiyani yopadi
  const close = useRef(onClose); close.current = onClose;
  useEffect(() => {
    history.pushState({ nav: 1 }, '');
    const back = () => close.current();
    window.addEventListener('popstate', back);
    return () => { window.removeEventListener('popstate', back); if (history.state?.nav) history.back(); };
  }, []);

  const steps = useMemo(() => !route ? [] : route.steps.map(s => { const x = progress(route.geometry, s); return { ...s, along: x.total - x.remaining }; }), [route]);
  const along = pos ? pos.total - pos.remaining : 0;
  const next = steps.find(s => s.type !== 'depart' && s.along > along + 8);
  const arrived = me && distanceM(me, dest) <= ARRIVED_M;
  const scale = pos && pos.total ? pos.remaining / pos.total : 1;
  const left = route ? route.distanceM * scale : null;
  const mins = route ? Math.max(1, Math.round(route.durationS * scale / 60)) : null;
  const eta = mins ? new Date(Date.now() + mins * 60_000).toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' }) : '';
  const heading = me?.heading != null && Number.isFinite(me.heading) && (me.speed ?? 0) > 1 ? Math.round(me.heading / 10) * 10 : null;
  const icon = useMemo(() => meIcon(heading), [heading]);
  const points = route ? [...route.geometry, [dest.lat, dest.lng]] : [me && [me.lat, me.lng], [dest.lat, dest.lng]].filter(Boolean);

  let turn;
  if (!me) turn = ['Joylashuvingiz kerak', gps.error || (gps.active ? 'GPS signali kutilmoqda…' : 'Yo‘nalishni chizish uchun GPS’ni yoqing.')];
  else if (arrived) turn = ['🏁 Manzilga yetib keldingiz', order.address];
  else if (next) turn = [`${next.type === 'arrive' ? '🏁' : ARROWS[next.modifier] || '⬆'} ${fmtDist(next.along - along)}dan so‘ng`, next.text + (next.street ? ` · ${next.street}` : '')];
  else turn = [route ? 'Manzil tomon yuring' : 'Yo‘l hisoblanmoqda…', err || order.address];

  return <div className="c-navi" role="dialog" aria-modal="true" aria-label="Navigatsiya">
    <div className="c-navi-top">
      <div className="c-navi-turn"><b>{turn[0]}</b><span>{turn[1]}</span></div>
      <button onClick={onClose} aria-label="Navigatsiyani yopish"><X size={22} /></button>
    </div>
    <div className="c-navi-map">
      <MapContainer zoomControl={false} zoomAnimation={false} markerZoomAnimation={false} center={[dest.lat, dest.lng]} zoom={15} style={{ height: '100%', width: '100%' }}>
        <TileLayer url={TILE} attribution={ATTR} maxZoom={19} />
        <InvalidateSize />
        <Camera me={me} points={points} follow={follow} setFollow={setFollow} overview={overview} />
        {route && <Polyline positions={route.geometry} pathOptions={{ color: '#fff', weight: 10, opacity: 0.9 }} />}
        {route && <Polyline positions={route.geometry} pathOptions={{ color: '#1a73e8', weight: 6, ...(route.source === 'osrm' ? {} : { dashArray: '8 10' }) }} />}
        <Marker position={[dest.lat, dest.lng]} icon={icons.home} />
        {me && <Marker position={[me.lat, me.lng]} icon={icon} zIndexOffset={1000} />}
      </MapContainer>
      <div className="c-navi-btns">
        <button className={follow ? 'on' : ''} disabled={!me} onClick={() => setFollow(f => !f)}><LocateFixed size={18} /> Meni kuzat</button>
        <button onClick={() => { setFollow(false); setOverview(n => n + 1); }}><Route size={18} /> Butun yo‘l</button>
      </div>
    </div>
    <div className="c-navi-foot">
      {!gps.active ? <button className="c-btn big" onClick={onEnableGps}>📍 GPS’ni yoqish</button> : <>
        <div><b>{left != null ? fmtDist(left) : '—'}</b><span>masofa</span></div>
        <div><b>{mins ? `${mins} daq` : '—'}</b><span>{eta ? `yetib borish ≈ ${eta}` : 'taxminiy vaqt'}</span></div>
        {order.customerPhone && <a href={`tel:${order.customerPhone}`} aria-label="Mijozga qo‘ng‘iroq"><Phone size={20} /></a>}
      </>}
      {route && route.source !== 'osrm' && <p>Yo‘l xizmati javob bermadi: to‘g‘ri yo‘nalish va taxminiy masofa ko‘rsatilmoqda.</p>}
    </div>
  </div>;
}
