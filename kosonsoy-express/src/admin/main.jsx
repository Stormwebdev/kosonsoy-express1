// Kosonsoy Express — administrator paneli (React). Rollar va ruxsatlar SERVERDA tekshiriladi;
// bu yerdagi tugmalarni yashirish xavfsizlik emas, faqat qulaylik.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { request, money, fmtDate } from '../shared/api.js';
import { getAuth, authErrorText } from '../shared/auth.js';
import { MultiMap, distanceM } from '../shared/maps.jsx';
import { useAdminRealtime } from './realtime.js';
import './admin.css';

const STATUSES = ['Qabul qilindi', 'Tayyorlanmoqda', 'Kuryerga biriktirildi', 'Kuryer qabul qildi', 'Kuryer yo‘lga chiqdi', 'Yetkazilmoqda', 'Yetkazildi', 'Bekor qilindi', 'Kuryerga topshirildi'];
const FINAL = new Set(['Yetkazildi', 'Bekor qilindi']);
const VEHICLES = { foot: 'Piyoda', bicycle: 'Velosiped', scooter: 'Skuter', motorcycle: 'Mototsikl', car: 'Avtomobil' };
const C_STATUS = { pending: 'Kutilmoqda', approved: 'Tasdiqlangan', blocked: 'Bloklangan' };
const KEY_STORAGE = 'ke-admin-key';

function useAdminSession() {
  const [s, setS] = useState({ ready: false, client: null, me: null, mode: null, error: '' });
  const call = useCallback(async (path, opts = {}) => {
    const headers = {};
    if (s.mode === 'key') headers['x-admin-key'] = sessionStorage.getItem(KEY_STORAGE) || '';
    let token = null;
    if (s.mode === 'session') token = (await s.client.auth.getSession()).data.session?.access_token;
    try { return await request(path, { ...opts, token, headers: { ...headers, ...(opts.headers || {}) } }); }
    catch (e) { if (e.status === 401 || e.status === 403) setS(x => ({ ...x, me: null, mode: null, error: e.message })); throw e; }
  }, [s.mode, s.client]);
  const getHeaders = useCallback(async () => {
    if (s.mode === 'key') return { 'x-admin-key': sessionStorage.getItem(KEY_STORAGE) || '' };
    const t = (await s.client?.auth.getSession())?.data.session?.access_token;
    return t ? { authorization: `Bearer ${t}` } : {};
  }, [s.mode, s.client]);
  useEffect(() => {
    (async () => {
      let client = null;
      try { ({ client } = await getAuth('admin')); } catch { /* server javob bermadi — kalit rejimi */ }
      const tryMe = async (mode, extra) => request('/api/admin/me', extra).then(me => ({ me, mode })).catch(() => null);
      let res = null;
      if (client) { const t = (await client.auth.getSession()).data.session?.access_token; if (t) res = await tryMe('session', { token: t }); }
      if (!res && sessionStorage.getItem(KEY_STORAGE)) res = await tryMe('key', { headers: { 'x-admin-key': sessionStorage.getItem(KEY_STORAGE) } });
      setS({ ready: true, client, me: res?.me ?? null, mode: res?.mode ?? null, error: '' });
    })();
  }, []);
  const login = async (email, password) => {
    const { error } = await s.client.auth.signInWithPassword({ email: email.trim(), password });
    if (error) throw new Error(authErrorText(error));
    const t = (await s.client.auth.getSession()).data.session.access_token;
    try { setS(x => ({ ...x, me: null, mode: null })); const me = await request('/api/admin/me', { token: t }); setS(x => ({ ...x, me, mode: 'session', error: '' })); }
    catch (e) { await s.client.auth.signOut(); throw e; }
  };
  const loginKey = async key => {
    const me = await request('/api/admin/me', { headers: { 'x-admin-key': key } });
    sessionStorage.setItem(KEY_STORAGE, key);
    setS(x => ({ ...x, me, mode: 'key', error: '' }));
  };
  const logout = async () => { if (s.mode === 'session') await s.client.auth.signOut().catch(() => {}); sessionStorage.removeItem(KEY_STORAGE); setS(x => ({ ...x, me: null, mode: null })); };
  return { ...s, call, getHeaders, login, loginKey, logout };
}

function Login({ session }) {
  const [email, setEmail] = useState(''), [password, setPassword] = useState(''), [key, setKey] = useState('');
  const [msg, setMsg] = useState(session.error), [busy, setBusy] = useState(false);
  const run = fn => async e => { e.preventDefault(); setBusy(true); setMsg(''); try { await fn(); } catch (err) { setMsg(err.message); } finally { setBusy(false); setPassword(''); } };
  return <section className="panel"><h2>Kirish</h2>
    {session.client ? <form className="row" onSubmit={run(() => session.login(email, password))}>
      <input type="email" placeholder="Email" value={email} onChange={e => setEmail(e.target.value)} required autoComplete="username" />
      <input type="password" placeholder="Parol" value={password} onChange={e => setPassword(e.target.value)} required autoComplete="current-password" />
      <button disabled={busy}>Kirish</button></form> : <p className="muted">Email orqali kirish sozlanmagan.</p>}
    <details open={!session.client}><summary className="muted">Zaxira: admin kaliti bilan kirish</summary>
      <form className="row" style={{ marginTop: 10 }} onSubmit={run(() => session.loginKey(key))}>
        <input type="password" placeholder="ADMIN_KEY" value={key} onChange={e => setKey(e.target.value)} autoComplete="off" required /><button disabled={busy}>Kirish</button></form>
      <p className="muted">Kalit serverdagi ADMIN_KEY bilan bir xil bo‘lishi kerak. Uni hech kimga yubormang.</p></details>
    {msg && <p className="error">{msg}</p>}
  </section>;
}

// ---------------- Buyurtmalar ----------------
function Orders({ call, flash, rt, pickOnMap }) {
  const [list, setList] = useState([]), [filter, setFilter] = useState({ status: '', q: '', from: '', to: '' });
  const [openId, setOpenId] = useState(null);
  const load = useCallback(async () => {
    const qs = new URLSearchParams(Object.entries(filter).filter(([, v]) => v).map(([k, v]) => [k, k === 'to' ? new Date(new Date(v).getTime() + 86400000).toISOString().slice(0, 10) : v]));
    try { setList(await call('/api/admin/orders?' + qs)); } catch (e) { flash(e.message, 'error'); }
  }, [call, filter, flash]);
  // Real vaqt: har bir hodisada qayta yuklanadi; ulanish bo'lmasa 30 s zaxira so'rov
  useEffect(() => { load(); }, [load, rt.version]);
  useEffect(() => { const t = setInterval(() => { if (!document.hidden && !rt.connected) load(); }, 30000); return () => clearInterval(t); }, [load, rt.connected]);
  const open = id => { rt.markSeen(id); setOpenId(id); };
  const sorted = [...list].sort((a, b) => (rt.isNew(b) - rt.isNew(a)) || (new Date(b.createdAt) - new Date(a.createdAt)));
  return <>
    <section className="panel"><div className="row filters">
      <select value={filter.status} onChange={e => setFilter({ ...filter, status: e.target.value })}><option value="">Barcha holatlar</option>{STATUSES.map(s => <option key={s}>{s}</option>)}</select>
      <input placeholder="Qidiruv: raqam, telefon, ism, manzil" value={filter.q} onChange={e => setFilter({ ...filter, q: e.target.value })} />
      <input type="date" value={filter.from} onChange={e => setFilter({ ...filter, from: e.target.value })} title="Dan" />
      <input type="date" value={filter.to} onChange={e => setFilter({ ...filter, to: e.target.value })} title="Gacha" />
      <button onClick={load}>Yangilash</button><span className="muted">{list.length} ta</span></div></section>
    <section className="panel scroll"><table className="cards-sm"><thead><tr><th>Raqam</th><th>Sana</th><th>Mijoz</th><th>Manzil</th><th>Jami</th><th>To‘lov</th><th>Kuryer</th><th>Holat</th></tr></thead>
      <tbody>{sorted.length === 0 ? <tr><td colSpan="8">Buyurtma topilmadi.</td></tr> : sorted.map(o => <tr key={o.id} className={'click' + (rt.isNew(o) ? ' new-row' : '')} onClick={() => open(o.id)}>
        <td data-label="Raqam"><b>{o.id}</b>{rt.isNew(o) && <span className="new-badge">YANGI</span>}</td><td data-label="Sana">{fmtDate(o.createdAt)}</td><td data-label="Mijoz">{o.customerName}<br /><span className="muted">{o.phone}</span></td><td data-label="Manzil" className="addr">{o.address}</td>
        <td data-label="Jami"><b>{money(o.total)}</b></td><td data-label="To‘lov">{o.paymentMethod === 'payme' ? `Payme · ${o.paymentStatus}` : 'Naqd'}</td><td data-label="Kuryer">{o.courierName || '—'}</td><td data-label="Holat"><span className={'badge ' + badge(o.status)}>{o.status}</span></td></tr>)}</tbody></table></section>
    {openId && <OrderDetail id={openId} call={call} flash={flash} pickOnMap={pickOnMap} onClose={() => { setOpenId(null); load(); }} />}
  </>;
}
const badge = s => s === 'Yetkazildi' ? 'ok' : s === 'Bekor qilindi' ? 'bad' : s === 'Qabul qilindi' ? 'new' : 'mid';

function OrderDetail({ id, call, flash, onClose, pickOnMap }) {
  const [o, setO] = useState(null), [couriers, setCouriers] = useState([]), [pick, setPick] = useState(''), [busy, setBusy] = useState(false);
  const load = useCallback(async () => { try { setO(await call(`/api/admin/orders/${id}`)); } catch (e) { flash(e.message, 'error'); } }, [call, id, flash]);
  useEffect(() => { load(); call('/api/admin/couriers?status=approved').then(setCouriers).catch(() => {}); const t = setInterval(load, 10000); return () => clearInterval(t); }, [load, call]);
  if (!o) return <div className="drawer"><p>Yuklanmoqda…</p></div>;
  const act = async (path, body, okMsg) => { setBusy(true); try { await call(path, { method: path.endsWith(o.id) ? 'PATCH' : 'POST', body }); flash(okMsg); await load(); } catch (e) { flash(e.message, 'error'); } finally { setBusy(false); } };
  const active = o.assignments.find(a => a.status === 'offered' || a.status === 'accepted');
  const markers = [o.location && { key: 'd', icon: 'home', lat: o.location.lat, lng: o.location.lng, title: 'Manzil' }, o.courierLocation && { key: 'c', icon: 'courier', lat: o.courierLocation.lat, lng: o.courierLocation.lng, title: 'Kuryer' }].filter(Boolean);
  const canPrep = o.status === 'Qabul qilindi', canNew = o.status === 'Tayyorlanmoqda', canAssign = (o.status === 'Qabul qilindi' || o.status === 'Tayyorlanmoqda') && !['pending', 'failed'].includes(o.paymentStatus);
  const canManualDeliver = !active && ['Qabul qilindi', 'Tayyorlanmoqda', 'Kuryerga topshirildi'].includes(o.status);
  return <div className="drawer-bg" onClick={onClose}><div className="drawer" onClick={e => e.stopPropagation()}>
    <div className="row between"><h2>{o.id}</h2><button className="ghost" onClick={onClose}>Yopish ✕</button></div>
    <p><span className={'badge ' + badge(o.status)}>{o.status}</span> <span className="muted">{fmtDate(o.createdAt)}</span></p>
    {markers.length ? <MultiMap markers={markers} height={260} /> : <p className="muted">Bu buyurtmada xarita nuqtasi yo‘q (eski buyurtma).</p>}
    <div className="grid2">
      <div><h3>Mijoz</h3><p>{o.customerName}<br /><a href={`tel:${o.phone}`}>{o.phone}</a></p><p>{o.address}{o.note ? <><br /><span className="muted">{o.note}</span></> : null}</p></div>
      <div><h3>Tarkib</h3>{o.items.map(i => <p key={i.id}>{i.name} × {i.qty} — {money(i.price * i.qty)}</p>)}<p><b>Jami: {money(o.total)}</b><br /><span className="muted">{o.paymentMethod === 'payme' ? `Payme · ${o.paymentStatus}` : 'Naqd pul'}</span></p></div>
    </div>
    {!FINAL.has(o.status) && <div className="actions">
      <h3>Amallar</h3>
      <div className="row">
        {canPrep && <button disabled={busy} onClick={() => act(`/api/admin/orders/${o.id}`, { status: 'Tayyorlanmoqda' }, 'Tayyorlanmoqda')}>Tayyorlashni boshlash</button>}
        {canNew && <button className="ghost" disabled={busy} onClick={() => act(`/api/admin/orders/${o.id}`, { status: 'Qabul qilindi' }, 'Holat qaytarildi')}>“Qabul qilindi”ga qaytarish</button>}
        {canManualDeliver && <button className="ghost" disabled={busy} onClick={() => confirm('Kuryersiz (qo‘lda) yetkazilgan deb belgilansinmi?') && act(`/api/admin/orders/${o.id}`, { status: 'Yetkazildi' }, 'Yetkazildi')}>Qo‘lda yetkazildi</button>}
        <button className="danger" disabled={busy} onClick={() => confirm(`${o.id} bekor qilinsinmi?`) && act(`/api/admin/orders/${o.id}`, { status: 'Bekor qilindi' }, 'Bekor qilindi')}>Bekor qilish</button>
      </div>
      {canAssign && !active && <div className="row" style={{ marginTop: 10 }}>
        <select value={pick} onChange={e => setPick(e.target.value)}><option value="">Kuryerni tanlang…</option>{couriers.map(c => <option key={c.id} value={c.id} disabled={Boolean(c.activeOrderId)}>{c.firstName} {c.lastName} · {VEHICLES[c.vehicleType]} · {c.activeOrderId ? `band (${c.activeOrderId})` : c.isOnline ? 'online' : 'offline'}</option>)}</select>
        <button disabled={!pick || busy} onClick={() => act(`/api/admin/orders/${o.id}/assign`, { courierId: pick }, 'Kuryerga biriktirildi')}>Biriktirish</button>
        {Date.now() - new Date(o.createdAt) < 3 * 86400_000 && <button className="ghost" onClick={() => pickOnMap(o.id)}>🗺 Xaritadan tanlash</button>}</div>}
      {o.paymentStatus === 'pending' && <p className="muted">To‘lov kutilmoqda — kuryerga biriktirish to‘lovdan keyin.</p>}
      {active && <div className="row" style={{ marginTop: 10 }}><span>Faol kuryer: <b>{active.courierName}</b> ({active.status === 'offered' ? 'javob kutilmoqda' : 'qabul qilgan'})</span>
        <button className="ghost" disabled={busy} onClick={() => confirm('Kuryerdan olib qo‘yilsinmi?') && act(`/api/admin/orders/${o.id}/unassign`, undefined, 'Kuryerdan olindi')}>Kuryerdan olish</button>
        {o.pinAttempts > 0 && <button className="ghost" disabled={busy} onClick={() => act(`/api/admin/orders/${o.id}/reset-pin`, undefined, 'PIN urinishlari tiklandi')}>PIN urinishlarini tiklash ({o.pinAttempts})</button>}</div>}
    </div>}
    <h3>Tarix</h3>
    <ul className="timeline">{o.events.map(e => <li key={e.id}><span className="muted">{fmtDate(e.createdAt)}</span> <b>{eventText(e)}</b> <span className="muted">({{ admin: 'admin', admin_key: 'admin (kalit)', courier: 'kuryer', system: 'tizim', customer: 'mijoz' }[e.actorType]})</span></li>)}
      {o.events.length === 0 && <li className="muted">Yozuvlar yo‘q</li>}</ul>
    {o.assignments.length > 0 && <><h3>Kuryerlar</h3><ul className="timeline">{o.assignments.map(a => <li key={a.id}>{a.courierName}: <b>{{ offered: 'taklif', accepted: 'qabul qildi', rejected: 'rad etdi', cancelled: 'bekor', delivered: 'yetkazdi' }[a.status]}</b>{a.rejectReason ? ` — ${a.rejectReason}` : ''}{a.earning ? ` · ${money(a.earning)}` : ''}</li>)}</ul></>}
  </div></div>;
}
const eventText = e => ({ status_changed: `${e.fromStatus || ''} → ${e.toStatus}`, courier_assigned: 'Kuryerga biriktirildi', courier_accepted: 'Kuryer qabul qildi', courier_rejected: `Kuryer rad etdi${e.meta?.reason ? ': ' + e.meta.reason : ''}`,
  assignment_cancelled: 'Biriktirish bekor qilindi', pin_failed: `Noto‘g‘ri PIN (${e.meta?.attempts})`, pin_reset: 'PIN urinishlari tiklandi', delivered: 'Yetkazildi (PIN tasdiqlandi)', payment_paid: 'To‘lov qabul qilindi', payment_cancelled: 'To‘lov bekor qilindi' }[e.event] || e.event);

// ---------------- Jonli xarita ----------------
const ago = sec => sec == null ? 'GPS yo‘q' : sec < 60 ? `${sec} soniya oldin` : sec < 3600 ? `${Math.round(sec / 60)} daqiqa oldin` : `${Math.round(sec / 3600)} soat oldin`;
const GPS_LABEL = { active: '🟢 Joylashuv faol', no_signal: '🟡 GPS signali yo‘q', off: '⚪ GPS o‘chirilgan', denied: '⛔ GPS’ga ruxsat berilmagan', unavailable: '⛔ Qurilma GPS’ni qo‘llamaydi' };
const gpsText = c => GPS_LABEL[c.gpsState] + (c.location ? ` · oxirgi: ${ago(c.gpsAgeSec)}` : ' · joylashuv hali kelmagan');
const courierIcon = c => c.gpsStale ? 'courierStale' : c.busy ? 'courierBusy' : c.isOnline ? 'courierFree' : 'courierOffline';
const courierState = c => c.busy ? `Band (${c.activeOrderId})` : c.isOnline ? 'Bo‘sh, online' : 'Offline';
function Live({ call, flash, rt, livePick, clearLivePick }) {
  const [raw, setRaw] = useState({ orders: [], couriers: [], at: 0 }), [now, setNow] = useState(Date.now());
  const [places, setPlaces] = useState(null), [showPlaces, setShowPlaces] = useState(false);
  const [show, setShow] = useState({ free: true, busy: true, offline: true }), [pick, setPick] = useState(livePick || null), [focus, setFocus] = useState(null), [choice, setChoice] = useState('');
  const load = useCallback(() => call('/api/admin/live').then(x => { const at = Date.now(); setNow(at); setRaw({ ...x, at, couriers: x.couriers.map(c => ({ ...c, at })) }); }).catch(() => {}), [call]);
  // Kuryer nuqtasi SSE orqali darhol siljiydi; "necha soniya oldin" esa har 5 s da qayta hisoblanadi
  useEffect(() => {
    rt.courierCb.current = ev => {
      const at = Date.now(); setNow(at);
      setRaw(r => ({ ...r, couriers: r.couriers.map(c => c.id !== ev.id ? c : { ...c, isOnline: ev.isOnline ?? c.isOnline, gpsState: ev.gpsState ?? c.gpsState, ...(ev.location ? { location: ev.location, gpsAgeSec: 0, at } : {}) }) }));
    };
    const t = setInterval(() => setNow(Date.now()), 5000);
    return () => { rt.courierCb.current = null; clearInterval(t); };
  }, [rt.courierCb]);
  const d = useMemo(() => ({ ...raw, couriers: raw.couriers.map(c => {
    const gpsAgeSec = c.gpsAgeSec == null ? null : c.gpsAgeSec + Math.max(0, Math.round((now - c.at) / 1000)), old = gpsAgeSec == null || gpsAgeSec > 120;
    return { ...c, gpsAgeSec, gpsStale: old || c.gpsState !== 'active', gpsState: c.gpsState === 'active' && old ? 'no_signal' : c.gpsState };
  }) }), [raw, now]);
  useEffect(() => { if (livePick) clearLivePick(); }, []); // eslint-disable-line
  useEffect(() => { load(); const t = setInterval(() => { if (!document.hidden) load(); }, 10000); return () => clearInterval(t); }, [load, rt.version]);
  useEffect(() => { if (showPlaces && !places) request('/api/places').then(setPlaces).catch(() => flash('Joylar ro‘yxatini yuklab bo‘lmadi', 'error')); }, [showPlaces, places, flash]);
  const order = d.orders.find(o => o.id === pick) || null;
  useEffect(() => { if (pick && raw.at && !order) { flash(`${pick} xaritada yo‘q (3 kundan eski yoki yakunlangan)`, 'error'); setPick(null); } }, [pick, raw.at, order, flash]);
  const assignable = d.orders.filter(o => !o.courierId && ['Qabul qilindi', 'Tayyorlanmoqda'].includes(o.status));
  const visible = d.couriers.filter(c => c.busy ? show.busy : c.isOnline ? show.free : show.offline);
  const dist = c => order?.location && c.location ? distanceM(order.location, c.location) : null;
  // Eng yaqin: bo'sh + online + GPS yangi bo'lganlar masofa bo'yicha; qolganlari pastda
  const candidates = [...d.couriers].filter(c => !c.busy).sort((a, b) => (b.isOnline - a.isOnline) || (a.gpsStale - b.gpsStale) || ((dist(a) ?? 1e9) - (dist(b) ?? 1e9)));
  const nearest = candidates[0]?.isOnline && !candidates[0].gpsStale && dist(candidates[0]) != null ? candidates[0].id : null;
  const assign = async (c, orderId = order?.id) => {
    if (!orderId) return;
    try { await call(`/api/admin/orders/${orderId}/assign`, { method: 'POST', body: { courierId: c.id } }); flash(`${orderId} → ${c.name}`); setPick(null); setChoice(''); load(); }
    catch (e) { flash(e.message, 'error'); }
  };
  const courierPopup = c => <div className="pop">
    <div className="pop-head">{c.avatarUrl ? <img src={c.avatarUrl} alt="" /> : <span>🧑</span>}<div><b>{c.name}</b><small>{VEHICLES[c.vehicleType]} · <a href={`tel:${c.phone}`}>{c.phone}</a></small></div></div>
    <p><span className={'badge ' + (c.busy ? 'mid' : c.isOnline ? 'ok' : 'new')}>{courierState(c)}</span></p>
    <p className={c.gpsStale ? 'error' : 'muted'}>{gpsText(c)}{c.gpsStale && c.location ? ' — bu hozirgi joylashuv emas' : ''}</p>
    {order && !c.busy && <button onClick={() => assign(c)}>{order.id} ni biriktirish{dist(c) != null ? ` (${(dist(c) / 1000).toFixed(1)} km)` : ''}</button>}
    {!order && !c.busy && assignable.length > 0 && <div className="pop-assign"><select value={choice} onChange={e => setChoice(e.target.value)} aria-label="Buyurtma"><option value="">Buyurtmani tanlang…</option>{assignable.map(o => <option key={o.id} value={o.id}>{o.id} · {o.address.slice(0, 30)}</option>)}</select>
      <button disabled={!choice} onClick={() => assign(c, choice)}>Biriktirish</button></div>}
    {c.busy && <p className="muted">Kuryer band: yangi buyurtma joriysi tugagach beriladi.</p>}
  </div>;
  const markers = [
    ...d.orders.filter(o => o.location).map(o => ({ key: 'o' + o.id, icon: !o.courierId && o.status === 'Qabul qilindi' ? 'orderNew' : 'order', lat: o.location.lat, lng: o.location.lng, title: `${o.id} · ${o.status}`,
      popup: <div className="pop"><b>{o.id}</b><p><span className={'badge ' + badge(o.status)}>{o.status}</span></p><p>{o.address}</p><p><b>{money(o.total)}</b></p>{!o.courierId && <button onClick={() => setPick(o.id)}>Kuryer tanlash</button>}</div> })),
    ...visible.filter(c => c.location).map(c => ({ key: 'c' + c.id, icon: courierIcon(c), lat: c.location.lat, lng: c.location.lng, title: c.name, label: c.name, popup: courierPopup(c) })),
    ...(showPlaces && places ? places.places.map(p => ({ key: 'p' + p.id, icon: 'place_' + p.category, lat: p.lat, lng: p.lng, title: p.name,
      popup: <div className="pop"><b>{p.name}</b><p className="muted">{PLACE_LABEL[p.category]}</p>{p.address && <p>{p.address}</p>}{p.openingHours && <p>🕒 {p.openingHours}</p>}{p.phone && <p>📞 {p.phone}</p>}<a href={p.osmUrl} target="_blank" rel="noopener">OpenStreetMap’da ko‘rish</a></div> })) : []),
  ];
  return <section className="panel">
    <div className="row between"><h2>Jonli xarita</h2><span className="muted">{rt.connected ? '🟢 real vaqt' : '🟡 har 10 s yangilanadi'} · GPS faol: {d.couriers.filter(c => c.gpsState === 'active').length} / online: {d.couriers.filter(c => c.isOnline).length}</span></div>
    <div className="row legend">
      {[['free', '🟢 Bo‘sh online'], ['busy', '🟡 Band'], ['offline', '⚪ Offline']].map(([k, l]) => <label key={k} className="check"><input type="checkbox" checked={show[k]} onChange={e => setShow({ ...show, [k]: e.target.checked })} /> {l}</label>)}
      <label className="check"><input type="checkbox" checked={showPlaces} onChange={e => setShowPlaces(e.target.checked)} /> 📍 Kosonsoy joylari (OSM)</label>
      <span className="muted">Kesik chiziqli marker — GPS o‘chiq yoki 2 daqiqadan eski</span>
    </div>
    {order && <div className="warn">Tanlangan buyurtma: <b>{order.id}</b> — {order.address}. Xaritada yoki ro‘yxatda bo‘sh kuryerni tanlang. <button className="ghost" onClick={() => setPick(null)}>Bekor</button></div>}
    <MultiMap markers={markers} height={480} fitKey={order ? order.id : raw.at ? 'all' : 'none'} focus={focus}
      fitPoints={order?.location ? [order.location, ...candidates.filter(c => c.isOnline && c.location && !c.gpsStale).slice(0, 5).map(c => c.location)] : undefined} />
    {showPlaces && places && <p className="muted">Joylar: {places.places.length} ta ({new Date(places.updatedAt).toLocaleDateString('uz-UZ')}{places.snapshot ? ', saqlangan nusxa' : ''}) · manba: © OpenStreetMap hissadorlari (ODbL). Faqat OSM’da mavjud joylar ko‘rsatiladi.</p>}
    <div className="grid2" style={{ marginTop: 14 }}>
      <div><h3>Kuryer kutayotgan buyurtmalar ({assignable.length})</h3>
        {assignable.length === 0 && <p className="muted">Yo‘q</p>}
        {assignable.map(o => <p key={o.id} className={pick === o.id ? 'picked' : ''}><b>{o.id}</b> {rt.isNew(o) && <span className="new-badge">YANGI</span>} · {o.address} <button className="ghost" onClick={() => setPick(o.id)}>Kuryer tanlash</button></p>)}
        {order && <><h3>Yaqin bo‘sh kuryerlar</h3>{candidates.length === 0 && <p className="muted">Bo‘sh kuryer yo‘q</p>}
          {candidates.map(c => <p key={c.id}>{c.id === nearest && <span className="badge ok">Eng yaqin</span>} <b>{c.name}</b> · {c.isOnline ? 'online' : 'offline'} · {dist(c) != null ? `${(dist(c) / 1000).toFixed(1)} km` : 'masofa noma’lum'}{c.gpsStale ? ` (${GPS_LABEL[c.gpsState]})` : ''} <button onClick={() => assign(c)}>Biriktirish</button></p>)}</>}
      </div>
      <div><h3>Kuryerlar ({d.couriers.length})</h3>{d.couriers.map(c => <p key={c.id}><b>{c.name}</b> · {courierState(c)}<br /><span className={c.isOnline && c.gpsStale ? 'error' : 'muted'}>{gpsText(c)}</span>{c.location && <> <button className="ghost mini" onClick={() => setFocus({ ...c.location })}>Xaritada</button></>}</p>)}</div>
    </div></section>;
}
const PLACE_LABEL = { restaurant: 'Restoran', cafe: 'Kafe', fast_food: 'Fast-food', supermarket: 'Supermarket', pharmacy: 'Dorixona', shop: 'Do‘kon' };

// ---------------- Kuryerlar ----------------
function Couriers({ call, flash }) {
  const [list, setList] = useState([]), [status, setStatus] = useState(''), [form, setForm] = useState(null);
  const load = useCallback(() => call('/api/admin/couriers' + (status ? `?status=${status}` : '')).then(setList).catch(e => flash(e.message, 'error')), [call, status, flash]);
  useEffect(() => { load(); }, [load]);
  const setSt = async (c, st) => {
    const reason = st === 'blocked' ? prompt('Bloklash sababi (ixtiyoriy):') ?? null : undefined;
    if (st === 'blocked' && reason === null) return;
    try { await call(`/api/admin/couriers/${c.id}`, { method: 'PATCH', body: { status: st, reason } }); flash(st === 'approved' ? 'Tasdiqlandi' : 'Bloklandi'); load(); } catch (e) { flash(e.message, 'error'); }
  };
  const create = async e => { e.preventDefault(); try { await call('/api/admin/couriers', { method: 'POST', body: form }); flash('Kuryer yaratildi'); setForm(null); load(); } catch (err) { flash(err.message, 'error'); } };
  return <section className="panel">
    <div className="row between"><h2>Kuryerlar</h2><div className="row"><select value={status} onChange={e => setStatus(e.target.value)}><option value="">Barchasi</option>{Object.entries(C_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      <button onClick={() => setForm({ email: '', password: '', firstName: '', lastName: '', phone: '', vehicleType: 'motorcycle' })}>+ O‘zimizning kuryer</button></div></div>
    {form && <form className="card-form" onSubmit={create}>
      <h3>Yangi kuryer (darhol tasdiqlangan)</h3>
      <div className="row">{[['firstName', 'Ism'], ['lastName', 'Familiya'], ['phone', 'Telefon'], ['email', 'Email']].map(([k, l]) => <input key={k} placeholder={l} value={form[k]} onChange={e => setForm({ ...form, [k]: e.target.value })} required />)}
        <input type="password" placeholder="Vaqtinchalik parol (8+, harf va raqam)" value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} required minLength={8} autoComplete="new-password" />
        <select value={form.vehicleType} onChange={e => setForm({ ...form, vehicleType: e.target.value })}>{Object.entries(VEHICLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
      <div className="row"><button>Yaratish</button><button type="button" className="ghost" onClick={() => setForm(null)}>Bekor</button></div>
      <p className="muted">Parolni kuryerga shaxsan ayting; u birinchi kirishdan keyin o‘zgartirishi tavsiya etiladi.</p></form>}
    <div className="scroll"><table><thead><tr><th>Kuryer</th><th>Aloqa</th><th>Turi</th><th>Transport</th><th>Holat</th><th>Ish</th><th>Amal</th></tr></thead><tbody>
      {list.length === 0 ? <tr><td colSpan="7">Kuryer yo‘q.</td></tr> : list.map(c => <tr key={c.id}>
        <td><b>{c.firstName} {c.lastName}</b><br /><span className="muted">{fmtDate(c.createdAt)}</span></td><td><a href={`tel:${c.phone}`}>{c.phone}</a><br /><span className="muted">{c.email}</span></td>
        <td>{c.kind === 'internal' ? 'O‘zimizniki' : 'Tashqi'}</td><td>{VEHICLES[c.vehicleType]}</td>
        <td><span className={'badge ' + (c.status === 'approved' ? 'ok' : c.status === 'blocked' ? 'bad' : 'new')}>{C_STATUS[c.status]}</span>{c.blockedReason ? <><br /><span className="muted">{c.blockedReason}</span></> : null}</td>
        <td>{c.activeOrderId ? `🛵 ${c.activeOrderId}` : c.isOnline ? '🟢 online' : '⚪ offline'}</td>
        <td>{c.status !== 'approved' && <button onClick={() => setSt(c, 'approved')}>Tasdiqlash</button>} {c.status !== 'blocked' && <button className="danger" onClick={() => setSt(c, 'blocked')}>Bloklash</button>}</td></tr>)}
    </tbody></table></div></section>;
}

function Payouts({ call, flash }) {
  const [d, setD] = useState(null), [pay, setPay] = useState(null), [hist, setHist] = useState(null);
  const load = useCallback(() => call('/api/admin/payouts').then(setD).catch(e => flash(e.message, 'error')), [call, flash]);
  useEffect(() => { load(); }, [load]);
  if (!d) return null;
  const save = async e => { e.preventDefault(); try { await call(`/api/admin/couriers/${pay.courierId}/payouts`, { method: 'POST', body: { amount: Number(pay.amount), note: pay.note } }); flash('To‘lov qayd etildi'); setPay(null); load(); } catch (err) { flash(err.message, 'error'); } };
  const showHist = async c => { try { setHist({ ...c, ...(await call(`/api/admin/couriers/${c.courierId}/payouts`)) }); } catch (e) { flash(e.message, 'error'); } };
  return <section className="panel">
    <div className="row between"><h2>Kuryerlar hisob-kitobi</h2><span className="muted">Daromad faqat PIN bilan yetkazilgan buyurtmalar uchun</span></div>
    {!d.enabled && <p className="warn">To‘lovlarni qayd etish hali yoqilmagan (008 migratsiyasi). Daromad hisoblanmoqda, lekin “to‘landi” deb belgilab bo‘lmaydi.</p>}
    {pay && <form className="card-form row" onSubmit={save}><b>{pay.name}</b><label>Summa (so‘m)<input type="number" min="1" max={pay.balance} value={pay.amount} onChange={e => setPay({ ...pay, amount: e.target.value })} required /></label>
      <label>Izoh<input value={pay.note} onChange={e => setPay({ ...pay, note: e.target.value })} maxLength={300} placeholder="Masalan: naqd, 1-hafta" /></label><button>Saqlash</button><button type="button" className="ghost" onClick={() => setPay(null)}>Bekor</button></form>}
    <div className="scroll"><table><thead><tr><th>Kuryer</th><th>Yetkazdi</th><th>Ishlab topdi</th><th>To‘landi</th><th>Kutilayotgan to‘lov</th><th>Oxirgi to‘lov</th><th></th></tr></thead><tbody>
      {d.couriers.map(c => <tr key={c.courierId}><td><b>{c.name}</b><br /><span className="muted">{c.phone}</span></td><td>{c.delivered}</td><td>{money(c.earned)}</td><td>{money(c.paid)}</td>
        <td><b className={c.balance > 0 ? 'due' : ''}>{money(c.balance)}</b></td><td>{c.lastPaidAt ? fmtDate(c.lastPaidAt) : '—'}</td>
        <td>{d.enabled && c.balance > 0 && <button onClick={() => setPay({ ...c, amount: c.balance, note: '' })}>To‘lov qayd etish</button>} {d.enabled && <button className="ghost" onClick={() => showHist(c)}>Tarix</button>}</td></tr>)}
    </tbody></table></div>
    {hist && <div className="card-form"><div className="row between"><h3>{hist.name} — to‘lovlar tarixi</h3><button className="ghost" onClick={() => setHist(null)}>Yopish</button></div>
      {hist.history.length === 0 ? <p className="muted">To‘lovlar yo‘q</p> : <table><tbody>{hist.history.map(h => <tr key={h.id}><td>{fmtDate(h.paidAt)}</td><td><b>{money(h.amount)}</b></td><td>{h.note || ''}</td></tr>)}</tbody></table>}</div>}
  </section>;
}

// ---------------- Katalog ----------------
function Catalog({ call, flash }) {
  const [c, setC] = useState(null), [edit, setEdit] = useState(null), [q, setQ] = useState('');
  const load = useCallback(() => call('/api/admin/catalog').then(setC).catch(e => flash(e.message, 'error')), [call, flash]);
  useEffect(() => { load(); }, [load]);
  if (!c) return <section className="panel">Yuklanmoqda…</section>;
  const rest = Object.fromEntries(c.restaurants.map(r => [r.id, r])), cats = Object.fromEntries(c.categories.map(x => [x.id, x]));
  const save = async e => {
    e.preventDefault();
    const { kind, id, newId, ...body } = edit;
    if (kind === 'category' && id == null) body.id = newId;
    const path = { product: '/api/admin/products', restaurant: '/api/admin/restaurants', category: '/api/admin/categories' }[kind];
    for (const k of ['price', 'oldPrice', 'restaurantId', 'reviewsCount', 'sort']) if (body[k] !== undefined && body[k] !== '' && body[k] !== null) body[k] = Number(body[k]);
    if (body.oldPrice === '') body.oldPrice = null;
    if (body.rating === '') body.rating = null; else if (body.rating !== undefined && body.rating !== null) body.rating = Number(body.rating);
    try { await call(id != null ? `${path}/${id}` : path, { method: id != null ? 'PATCH' : 'POST', body }); flash('Saqlandi'); setEdit(null); load(); }
    catch (err) { flash(err.message, 'error'); }
  };
  const upload = async e => {
    const f = e.target.files?.[0]; e.target.value = '';
    if (!f) return;
    if (f.size > 3 * 1024 * 1024) { flash('Rasm 3 MB dan oshmasin', 'error'); return; }
    try { const r = await call('/api/admin/uploads', { method: 'PUT', raw: f, contentType: f.type }); setEdit(x => ({ ...x, imageUrl: r.url })); flash('Rasm yuklandi'); } catch (err) { flash(err.message, 'error'); }
  };
  const toggle = async (kind, item, field) => {
    const path = { product: '/api/admin/products', restaurant: '/api/admin/restaurants' }[kind];
    try { await call(`${path}/${item.id}`, { method: 'PATCH', body: { [field]: !item[field] } }); load(); } catch (e) { flash(e.message, 'error'); }
  };
  const products = c.products.filter(p => !q || p.name.toLowerCase().includes(q.toLowerCase()) || rest[p.restaurantId]?.name.toLowerCase().includes(q.toLowerCase()));
  return <>
    {edit && <div className="drawer-bg" onClick={() => setEdit(null)}><form className="drawer" onClick={e => e.stopPropagation()} onSubmit={save}>
      <h2>{edit.id != null ? 'Tahrirlash' : 'Yangi'} — {{ product: 'mahsulot', restaurant: 'restoran / do‘kon', category: 'kategoriya' }[edit.kind]}</h2>
      {edit.kind === 'category' && edit.id == null && <label>ID (lotincha, masalan: bakery)<input value={edit.newId || ''} onChange={e => setEdit({ ...edit, newId: e.target.value })} required /></label>}
      <label>Nomi<input value={edit.name || ''} onChange={e => setEdit({ ...edit, name: e.target.value })} required /></label>
      {edit.kind === 'product' && <>
        <div className="grid2"><label>Narx (so‘m)<input type="number" min="1" value={edit.price ?? ''} onChange={e => setEdit({ ...edit, price: e.target.value })} required /></label>
          <label>Eski narx (ixtiyoriy)<input type="number" min="1" value={edit.oldPrice ?? ''} onChange={e => setEdit({ ...edit, oldPrice: e.target.value })} /></label></div>
        <div className="grid2"><label>Restoran / do‘kon<select value={edit.restaurantId ?? ''} onChange={e => setEdit({ ...edit, restaurantId: e.target.value })} required><option value="">—</option>{c.restaurants.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
          <label>Kategoriya<select value={edit.categoryId ?? ''} onChange={e => setEdit({ ...edit, categoryId: e.target.value })} required><option value="">—</option>{c.categories.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label></div>
        <label>Tavsif<textarea value={edit.description || ''} onChange={e => setEdit({ ...edit, description: e.target.value })} maxLength={1000} /></label>
      </>}
      {edit.kind === 'restaurant' && <div className="grid2">
        <label>Kategoriya<select value={edit.categoryId ?? ''} onChange={e => setEdit({ ...edit, categoryId: e.target.value })} required><option value="">—</option>{c.categories.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
        <label>Turi (masalan: Pizza · Fast Food)<input value={edit.typeLabel || ''} onChange={e => setEdit({ ...edit, typeLabel: e.target.value })} /></label>
        <label>Yetkazish vaqti<input value={edit.deliveryTime || ''} onChange={e => setEdit({ ...edit, deliveryTime: e.target.value })} placeholder="25–40 daq" /></label>
        <label>Chegirma belgisi<input value={edit.discountLabel || ''} onChange={e => setEdit({ ...edit, discountLabel: e.target.value })} placeholder="-20%" /></label>
        <label>Reyting (0–5)<input type="number" step="0.1" min="0" max="5" value={edit.rating ?? ''} onChange={e => setEdit({ ...edit, rating: e.target.value })} /></label>
        <label className="check"><input type="checkbox" checked={Boolean(edit.isFeatured)} onChange={e => setEdit({ ...edit, isFeatured: e.target.checked })} /> Restoranlar ro‘yxatida ko‘rsatish</label></div>}
      {edit.kind === 'category' && <div className="grid2"><label>Belgi (emoji)<input value={edit.icon || ''} onChange={e => setEdit({ ...edit, icon: e.target.value })} /></label><label>Tavsif<input value={edit.description || ''} onChange={e => setEdit({ ...edit, description: e.target.value })} /></label></div>}
      {edit.kind !== 'category' && <label>Rasm<div className="row"><input value={edit.imageUrl || ''} onChange={e => setEdit({ ...edit, imageUrl: e.target.value })} placeholder="https://…" /><label className="file-btn">Yuklash<input type="file" accept="image/jpeg,image/png,image/webp" onChange={upload} hidden /></label></div>{edit.imageUrl && <img src={edit.imageUrl} alt="" className="thumb-lg" />}</label>}
      <div className="row"><button>Saqlash</button><button type="button" className="ghost" onClick={() => setEdit(null)}>Bekor</button></div>
    </form></div>}
    <section className="panel"><div className="row between"><h2>Mahsulotlar ({c.products.length})</h2><div className="row"><input placeholder="Qidiruv" value={q} onChange={e => setQ(e.target.value)} /><button onClick={() => setEdit({ kind: 'product', name: '', price: '', categoryId: '', restaurantId: '' })}>+ Mahsulot</button></div></div>
      <div className="scroll"><table><thead><tr><th></th><th>Nomi</th><th>Restoran</th><th>Kategoriya</th><th>Narx</th><th>Mavjud</th><th>Faol</th><th></th></tr></thead><tbody>
        {products.map(p => <tr key={p.id} className={p.isActive ? '' : 'dim'}><td>{p.imageUrl && <img src={p.imageUrl} alt="" className="thumb" />}</td><td><b>{p.name}</b><br /><span className="muted">#{p.id}</span></td><td>{rest[p.restaurantId]?.name}</td><td>{cats[p.categoryId]?.name}</td>
          <td><b>{money(p.price)}</b>{p.oldPrice ? <><br /><s className="muted">{money(p.oldPrice)}</s></> : null}</td>
          <td><button className={p.isAvailable ? 'ok-btn' : 'ghost'} onClick={() => toggle('product', p, 'isAvailable')}>{p.isAvailable ? 'Ha' : 'Yo‘q'}</button></td>
          <td><button className={p.isActive ? 'ok-btn' : 'ghost'} onClick={() => toggle('product', p, 'isActive')}>{p.isActive ? 'Ha' : 'Yo‘q'}</button></td>
          <td><button className="ghost" onClick={() => setEdit({ kind: 'product', ...p })}>Tahrirlash</button></td></tr>)}</tbody></table></div></section>
    <section className="panel"><div className="row between"><h2>Restoran va do‘konlar ({c.restaurants.length})</h2><button onClick={() => setEdit({ kind: 'restaurant', name: '', categoryId: '' })}>+ Restoran / do‘kon</button></div>
      <div className="scroll"><table><thead><tr><th></th><th>Nomi</th><th>Kategoriya</th><th>Mahsulotlar</th><th>Ro‘yxatda</th><th>Faol</th><th></th></tr></thead><tbody>
        {c.restaurants.map(r => <tr key={r.id} className={r.isActive ? '' : 'dim'}><td>{r.imageUrl && <img src={r.imageUrl} alt="" className="thumb" />}</td><td><b>{r.name}</b><br /><span className="muted">{r.typeLabel}</span></td><td>{cats[r.categoryId]?.name}</td>
          <td>{c.products.filter(p => p.restaurantId === r.id).length}</td><td><button className={r.isFeatured ? 'ok-btn' : 'ghost'} onClick={() => toggle('restaurant', r, 'isFeatured')}>{r.isFeatured ? 'Ha' : 'Yo‘q'}</button></td>
          <td><button className={r.isActive ? 'ok-btn' : 'ghost'} onClick={() => toggle('restaurant', r, 'isActive')}>{r.isActive ? 'Ha' : 'Yo‘q'}</button></td><td><button className="ghost" onClick={() => setEdit({ kind: 'restaurant', ...r })}>Tahrirlash</button></td></tr>)}</tbody></table></div></section>
    <section className="panel"><div className="row between"><h2>Kategoriyalar</h2><button onClick={() => setEdit({ kind: 'category', name: '', icon: '' })}>+ Kategoriya</button></div>
      <div className="chips-row">{c.categories.map(x => <button key={x.id} className="ghost" onClick={() => setEdit({ kind: 'category', ...x })}>{x.icon} {x.name}{x.isActive ? '' : ' (o‘chiq)'}</button>)}</div></section>
  </>;
}

// ---------------- Statistika ----------------
function Stats({ call }) {
  const [days, setDays] = useState(30), [s, setS] = useState(null);
  useEffect(() => { call(`/api/admin/stats?days=${days}`).then(setS).catch(() => {}); }, [call, days]);
  if (!s) return <section className="panel">Yuklanmoqda…</section>;
  const max = Math.max(1, ...s.byDay.map(d => d.orders));
  return <>
    <section className="panel"><div className="row between"><h2>Statistika</h2><select value={days} onChange={e => setDays(Number(e.target.value))}>{[7, 30, 90, 365].map(d => <option key={d} value={d}>Oxirgi {d} kun</option>)}</select></div>
      <div className="cards">{[['Buyurtmalar', s.totals.orders], ['Yetkazildi', s.totals.delivered], ['Bekor qilindi', s.totals.cancelled], ['Tushum (yetkazilgan)', money(s.totals.revenue)], ['O‘rtacha chek', money(s.totals.avgCheck)],
        ['Faol buyurtmalar', s.live.active_orders], ['Online kuryerlar', s.live.online_couriers], ['Tasdiq kutayotgan kuryerlar', s.live.pending_couriers]].map(([l, v]) => <div key={l} className="card"><span className="muted">{l}</span><b>{v}</b></div>)}</div></section>
    <section className="panel"><h3>Kunlar bo‘yicha buyurtmalar</h3><div className="bars">{s.byDay.map(d => <div key={d.day} title={`${d.day}: ${d.orders} ta · ${money(d.revenue)}`}><i style={{ height: `${(d.orders / max) * 100}%` }} /><span>{d.day.slice(5)}</span></div>)}{s.byDay.length === 0 && <p className="muted">Ma’lumot yo‘q</p>}</div></section>
    <div className="grid2">
      <section className="panel"><h3>Eng ko‘p sotilgan (yetkazilgan)</h3><table><tbody>{s.topProducts.map(p => <tr key={p.id}><td>{p.name}</td><td>{p.qty} ta</td><td>{money(p.revenue)}</td></tr>)}{s.topProducts.length === 0 && <tr><td className="muted">Ma’lumot yo‘q</td></tr>}</tbody></table></section>
      <section className="panel"><h3>Kuryerlar</h3><table><thead><tr><th>Kuryer</th><th>Yetkazdi</th><th>Rad</th><th>Daromad</th></tr></thead><tbody>{s.couriers.map(c => <tr key={c.id}><td>{c.name}</td><td>{c.delivered}</td><td>{c.rejected}</td><td>{money(c.earning)}</td></tr>)}</tbody></table></section>
    </div></>;
}

function Notifications({ call }) {
  const [list, setList] = useState([]);
  useEffect(() => { call('/api/admin/notifications').then(setList).catch(() => {}); }, [call]);
  const st = { sent: 'Yuborildi', pending: 'Navbatda', failed: 'Xato', skipped: 'Yuborilmadi' };
  return <section className="panel"><h2>Bildirishnomalar tarixi</h2><p className="muted">“Yuborilmadi” — kanal sozlanmagan (masalan, SMS provayder hisobi yo‘q). Bunday xabarlar yuborilgan deb ko‘rsatilmaydi.</p>
    <div className="scroll"><table><thead><tr><th>Vaqt</th><th>Kimga</th><th>Kanal</th><th>Xabar</th><th>Buyurtma</th><th>Holat</th></tr></thead><tbody>
      {list.map(n => <tr key={n.id}><td>{fmtDate(n.createdAt)}</td><td>{{ customer: 'Mijoz', courier: 'Kuryer', admin: 'Admin' }[n.recipientType]}</td><td>{n.channel.toUpperCase()}</td><td><b>{n.title}</b><br />{n.body}</td><td>{n.orderId || '—'}</td>
        <td><span className={'badge ' + (n.status === 'sent' ? 'ok' : n.status === 'failed' ? 'bad' : 'new')}>{st[n.status]}</span>{n.lastError ? <><br /><span className="muted">{n.lastError}</span></> : null}</td></tr>)}</tbody></table></div></section>;
}

function Settings({ call, flash }) {
  const [fee, setFee] = useState('');
  useEffect(() => { call('/api/admin/settings').then(s => setFee(String(s.courierFee))).catch(() => {}); }, [call]);
  const save = async e => { e.preventDefault(); try { const r = await call('/api/admin/settings', { method: 'PATCH', body: { courierFee: Number(fee) } }); setFee(String(r.courierFee)); flash('Saqlandi'); } catch (err) { flash(err.message, 'error'); } };
  return <section className="panel"><h2>Sozlamalar</h2>
    <form className="row" onSubmit={save}><label>Kuryerga har bir yetkazilgan buyurtma uchun (so‘m)<input type="number" min="0" max="10000000" value={fee} onChange={e => setFee(e.target.value)} required /></label><button>Saqlash</button></form>
    {fee === '0' && <p className="error">Kuryer haqi belgilanmagan (0 so‘m). Iltimos, summani kiriting.</p>}
    <p className="muted">Yangi summa shundan keyin yetkaziladigan buyurtmalarga qo‘llanadi. Bekor qilingan buyurtmalar uchun daromad hisoblanmaydi.</p></section>;
}

function CouriersTab(props) { return <><Couriers {...props} /><Payouts {...props} /></>; }
const TABS = [['orders', 'Buyurtmalar'], ['live', 'Jonli xarita'], ['couriers', 'Kuryerlar'], ['catalog', 'Katalog'], ['stats', 'Statistika'], ['notifications', 'Bildirishnomalar'], ['settings', 'Sozlamalar']];
function App() {
  const session = useAdminSession();
  const [tab, setTab] = useState(() => location.hash.slice(1) || 'orders');
  const [msg, setMsg] = useState(null);
  const [newCount, setNewCount] = useState(0);
  const [livePick, setLivePick] = useState(null);
  const flash = useCallback((text, kind = 'success') => { setMsg({ text, kind }); setTimeout(() => setMsg(null), 3500); }, []);
  const rt = useAdminRealtime(session.getHeaders, Boolean(session.me));
  useEffect(() => { location.hash = tab; }, [tab]);
  // Yangi buyurtmalar soni (badge) — real vaqt hodisasi kelganda va zaxira sifatida 30 s da
  useEffect(() => {
    if (!session.me) return undefined;
    let first = true;
    const check = async () => {
      try {
        const list = await session.call('/api/admin/orders?status=' + encodeURIComponent('Qabul qilindi'));
        const fresh = list.filter(rt.isNew);
        setNewCount(fresh.length);
        // SSE uzilgan paytda kelgan buyurtmalar uchun ham ovoz (birinchi yuklashda emas)
        if (!first) fresh.forEach(o => rt.alertNew(o.id));
        else fresh.forEach(o => rt.markAlerted(o.id));
        first = false;
      } catch { /* jim */ }
    };
    check();
    const t = setInterval(check, 30000);
    return () => clearInterval(t);
  }, [session.me, rt.version, rt.isNew]); // eslint-disable-line
  useEffect(() => { document.title = (newCount ? `(${newCount}) ` : '') + 'Kosonsoy Express — Admin'; }, [newCount]);
  const View = useMemo(() => ({ orders: Orders, live: Live, couriers: CouriersTab, catalog: Catalog, stats: Stats, notifications: Notifications, settings: Settings }[tab] || Orders), [tab]);
  return <main className="wrap">
    <header className="top"><div><h1>Kosonsoy Express</h1><p>Administrator boshqaruv paneli</p></div>{session.me ? <div className="row"><span>{session.me.email || 'admin kaliti (zaxira)'}</span><button className="ghost light" onClick={session.logout}>Chiqish</button></div> : <strong>ADMIN</strong>}</header>
    {!session.ready ? <section className="panel">Yuklanmoqda…</section> : !session.me ? <Login session={session} /> : <>
      <nav className="tabs">{TABS.map(([id, l]) => <button key={id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>{l}{id === 'orders' && newCount > 0 && <span className="tab-count">{newCount}</span>}</button>)}</nav>
      <div className="rt-bar">
        <span className={rt.connected ? 'ok' : 'muted'}>{rt.connected ? '● Real vaqt ulangan' : '○ Qayta ulanmoqda…'}</span>
        {!rt.soundOn ? <button onClick={rt.enableSound}>🔔 Yangi buyurtma ovozini yoqish</button> : <button className="ghost" onClick={rt.disableSound}>🔕 Ovozni o‘chirish</button>}
        {rt.soundOn && rt.audioBlocked && <span className="error">Brauzer ovozni blokladi — sahifaning istalgan joyini bir marta bosing.</span>}
      </div>
      {session.mode === 'key' && <p className="warn">Siz zaxira admin kaliti bilan kirdingiz. Email orqali kirish tavsiya etiladi.</p>}
      <View call={session.call} flash={flash} rt={rt} livePick={livePick} clearLivePick={() => setLivePick(null)} pickOnMap={id => { setLivePick(id); setTab('live'); }} />
    </>}
    {msg && <div className={'flash ' + msg.kind}>{msg.text}</div>}
  </main>;
}

createRoot(document.getElementById('root')).render(<App />);
