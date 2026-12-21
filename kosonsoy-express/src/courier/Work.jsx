// Kuryerning ish oynasi: joriy buyurtma, GPS boshqaruvi va ichki navigatsiya.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Bike, Phone, Navigation, Check, X, MapPin } from 'lucide-react';
import { request, money } from '../shared/api.js';
import { TrackMap } from '../shared/maps.jsx';
import { createTracker, alertNewOrder } from './gps.js';
import { NavScreen } from './Nav.jsx';

const GPS_PREF = 'ke-gps-on';
/** Brauzer ruxsati: 'granted' | 'prompt' | 'denied' | null (Permissions API yo'q). */
async function geoPermission() {
  try { return (await navigator.permissions.query({ name: 'geolocation' })).state; } catch { return null; }
}

/**
 * Joriy buyurtma va GPS. Ilova darajasida turadi — boshqa bo'limga (Tarix, Profil…) o'tilganda kuzatuv to'xtamaydi.
 */
export function useWork(auth) {
  const { token, reload } = auth;
  const working = auth.courier?.status === 'approved', online = Boolean(auth.courier?.isOnline);
  const [cur, setCur] = useState(undefined), [gps, setGps] = useState({ active: false }), [gpsOn, setGpsOn] = useState(false);
  const lastOffer = useRef(null), tokenRef = useRef(token), tracker = useRef(null);
  tokenRef.current = token;
  if (!tracker.current) {
    tracker.current = createTracker({
      send: async points => request('/api/courier/location', { method: 'POST', token: await tokenRef.current(), body: { points } }),
      onState: setGps,
    });
  }
  const load = useCallback(async () => {
    try {
      const d = await request('/api/courier/current', { token: await token() });
      if (d.assignment?.status === 'offered' && lastOffer.current !== d.assignment.id) { lastOffer.current = d.assignment.id; alertNewOrder(); }
      setCur(d);
    } catch (e) { if (e.status === 403) reload(); }
  }, [token, reload]);
  useEffect(() => {
    if (!working) { setCur(undefined); return undefined; }
    load();
    const t = setInterval(() => { if (!document.hidden) load(); }, 8000);
    return () => clearInterval(t);
  }, [working, load]);

  // Oldin yoqilgan va ruxsat saqlangan bo'lsa — ilova qayta ochilganda o'zi davom etadi; aks holda tugma bosiladi
  useEffect(() => {
    if (working && localStorage.getItem(GPS_PREF) === '1') geoPermission().then(p => { if (p === 'granted' || p === null) setGpsOn(true); });
  }, [working]);
  const accepted = cur?.assignment?.status === 'accepted';
  const run = working && gpsOn && (online || accepted);
  useEffect(() => { tracker.current.setMode(accepted ? 'order' : 'idle'); }, [accepted]);
  useEffect(() => { if (run) tracker.current.start(); else tracker.current.stop(); }, [run]);
  useEffect(() => { if (gps.denied) setGpsOn(false); }, [gps.denied]);
  useEffect(() => () => tracker.current.stop(), []);

  // Admin GPS holatini aniq ko'rishi uchun: har o'zgarishda va har daqiqada
  const state = gps.unsupported ? 'unavailable' : gps.active ? 'on' : gps.denied ? 'denied' : 'off';
  useEffect(() => {
    if (!working || !(online || accepted)) return undefined;
    const report = async () => { try { await request('/api/courier/gps-state', { method: 'POST', token: await token(), body: { state } }); } catch { /* keyingi daqiqada */ } };
    report();
    const t = setInterval(report, 60_000);
    return () => clearInterval(t);
  }, [working, online, accepted, state, token]);

  const enableGps = useCallback(() => { localStorage.setItem(GPS_PREF, '1'); setGpsOn(true); }, []);
  const disableGps = useCallback(() => { localStorage.setItem(GPS_PREF, '0'); setGpsOn(false); }, []);
  return { cur, load, gps, enableGps, disableGps, accepted };
}

function GpsCard({ work, online }) {
  const { gps, accepted, enableGps, disableGps } = work;
  if (gps.active) {
    const ok = gps.lastFix && !gps.error;
    const off = () => { if (!accepted || confirm('Faol buyurtma bor. GPS o‘chirilsa, admin va mijoz sizni xaritada ko‘rmaydi. O‘chirilsinmi?')) disableGps(); };
    return <div className={'c-gps' + (ok ? '' : ' warn')} role="status">
      <b>{ok ? '🟢 Joylashuv faol' : gps.lastFix ? '🟡 Joylashuv yuborilmayapti' : '🟡 Joylashuv aniqlanmoqda…'}{gps.lastFix ? ` (±${gps.lastFix.accuracy} m)` : ''}</b>
      <span>{gps.error || (gps.lastSentAt ? `Oxirgi yuborish: ${new Date(gps.lastSentAt).toLocaleTimeString('uz-UZ')}` : 'Birinchi nuqta kutilmoqda')}{gps.queued ? ` · navbatda ${gps.queued}` : ''}</span>
      <span className="c-muted">{accepted ? 'Buyurtma davomida joylashuvingizni admin, yo‘lga chiqqaningizda esa mijoz ham ko‘radi.' : 'Online paytingizda oxirgi joylashuvingizni faqat admin ko‘radi. Offline bo‘lsangiz to‘xtaydi.'} Ilovani ochiq qoldiring: fonda brauzer GPS’ni to‘xtatadi.</span>
      <button className="c-btn ghost" onClick={off}>GPS’ni o‘chirish</button>
    </div>;
  }
  const can = online || accepted;
  return <div className={'c-gps ' + (accepted || gps.denied ? 'bad' : 'warn')} role="status">
    <b>{gps.denied ? '⛔ Joylashuvga ruxsat berilmagan' : '⚪ GPS o‘chiq'}</b>
    <span>{gps.error || (accepted ? 'Buyurtma davomida admin va mijoz sizni ko‘rishi uchun GPS’ni yoqing.' : can ? 'Admin sizga yaqin buyurtmani berishi uchun GPS’ni yoqing.' : 'GPS faqat ish paytida ishlaydi — avval online bo‘ling.')}</span>
    <button className="c-btn big" disabled={!can} onClick={enableGps}>📍 GPS’ni yoqish</button>
  </div>;
}

export function Current({ auth, notify, work }) {
  const { cur, load, gps, enableGps, accepted } = work;
  const [busy, setBusy] = useState(false), [pin, setPin] = useState(''), [navFor, setNavFor] = useState(null);
  const act = async (action, body) => {
    setBusy(true);
    try {
      const r = await request(`/api/courier/assignments/${cur.assignment.id}/${action}`, { method: 'POST', token: await auth.token(), body });
      if (action === 'accept') enableGps(); // ish boshlandi: joylashuv kuzatuvi yoqiladi (brauzer ruxsat so'raydi)
      notify(action === 'deliver' ? `Yetkazildi! Daromad: ${money(r.earning)}` : r.status);
      setPin(''); await load();
    } catch (e) { notify(e.message); if (e.status === 409 || e.status === 404) load(); } finally { setBusy(false); }
  };
  const toggleOnline = async () => {
    try { auth.setCourier(await request('/api/courier/me/online', { method: 'POST', token: await auth.token(), body: { online: !auth.courier.isOnline } })); } catch (e) { notify(e.message); }
  };

  if (cur === undefined) return <p className="c-muted">Yuklanmoqda…</p>;
  const o = cur.order, a = cur.assignment, online = auth.courier.isOnline;
  return <>
    <div className="c-card c-online"><div><b>{online ? '🟢 Ishdaman (online)' : '⚪ Dam olyapman (offline)'}</b><p className="c-muted">{online ? 'Administrator sizga buyurtma biriktirishi mumkin.' : 'Buyurtma olish uchun online bo‘ling.'}</p></div>
      <button className={'c-switch' + (online ? ' on' : '')} onClick={toggleOnline} role="switch" aria-checked={online} aria-label="Online/offline"><i /></button></div>
    <GpsCard work={work} online={online} />
    {!a ? <div className="c-card c-empty"><Bike size={48} /><h2>Faol buyurtma yo‘q</h2><p className="c-muted">Yangi buyurtma biriktirilganda ovozli signal eshitiladi. Ilovani ochiq qoldiring.</p></div> : <>
      <div className={'c-card ' + (a.status === 'offered' ? 'c-offer' : '')}>
        <div className="c-row"><h2>{o.id}</h2><span className="c-badge">{a.status === 'offered' ? 'Yangi taklif' : o.status}</span></div>
        <p><MapPin size={15} /> {o.address}</p>{o.note && <p className="c-muted">📝 {o.note}</p>}
        <p>{o.items.map(i => `${i.name} × ${i.qty}`).join(', ')}</p>
        <p><b>{money(o.total)}</b> · {o.paymentMethod === 'payme' ? (o.paymentStatus === 'paid' ? 'Karta orqali to‘langan' : 'Karta') : 'Naqd pul — mijozdan oling'}</p>
        {o.customerName && <p>👤 {o.customerName} · <a href={`tel:${o.customerPhone}`}><Phone size={14} /> {o.customerPhone}</a></p>}
      </div>
      {o.location && navFor !== a.id && <TrackMap destination={o.location} courier={gps.lastFix} className="c-map" />}
      {o.location && <button className="c-btn" onClick={() => setNavFor(a.id)}><Navigation size={16} /> Navigatsiya</button>}
      {o.location && navFor === a.id && <NavScreen auth={auth} assignmentId={a.id} order={o} gps={gps} onEnableGps={() => online || accepted ? enableGps() : notify('Avval online bo‘ling')} onClose={() => setNavFor(null)} />}
      {a.status === 'offered' && <div className="c-row c-actions">
        <button className="c-btn" disabled={busy} onClick={() => act('accept')}><Check size={18} /> Qabul qilish</button>
        <button className="c-btn danger" disabled={busy} onClick={() => { const reason = prompt('Rad etish sababi (ixtiyoriy):'); if (reason !== null) act('reject', { reason }); }}><X size={18} /> Rad etish</button></div>}
      {a.status === 'accepted' && <>
        {o.status === 'Kuryer qabul qildi' && <button className="c-btn big" disabled={busy} onClick={() => act('depart')}>🛵 Buyurtmani oldim — yo‘lga chiqdim</button>}
        {o.status === 'Kuryer yo‘lga chiqdi' && <button className="c-btn ghost" disabled={busy} onClick={() => act('arriving')}>Manzilga yetib keldim</button>}
        {(o.status === 'Kuryer yo‘lga chiqdi' || o.status === 'Yetkazilmoqda') && <form className="c-card c-pin" onSubmit={e => { e.preventDefault(); act('deliver', { pin }); }}>
          <b>Mijozdan PIN kodni so‘rang</b>
          <input value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))} inputMode="numeric" pattern="[0-9]{4}" placeholder="••••" required />
          <button className="c-btn" disabled={busy || pin.length !== 4}>Yetkazdim</button>
          <span className="c-muted">Qolgan urinishlar: {o.pinAttemptsLeft}</span></form>}
      </>}
    </>}
  </>;
}
