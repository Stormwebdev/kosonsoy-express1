// Kosonsoy Express — kuryer platformasi (PWA). Kuryer faqat o'ziga tegishli ma'lumotni ko'radi (server tekshiradi).
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Bike, ClipboardList, Wallet, User, Bell, Phone, Navigation, Check, X, LogOut, Camera, MapPin } from 'lucide-react';
import { request, money, fmtDate } from '../shared/api.js';
import { getAuth, currentToken, authErrorText } from '../shared/auth.js';
import { TrackMap } from '../shared/maps.jsx';
import { PushToggle } from '../customer/account.jsx';
import { createTracker, alertNewOrder } from './gps.js';
import './courier.css';

const VEHICLES = { foot: 'Piyoda', bicycle: 'Velosiped', scooter: 'Skuter', motorcycle: 'Mototsikl', car: 'Avtomobil' };

function useCourierAuth() {
  const [s, setS] = useState({ ready: false, client: null, config: null, courier: null, notCourier: false, error: '' });
  const token = useCallback(() => currentToken(s.client), [s.client]);
  const loadMe = useCallback(async client => {
    const t = await currentToken(client);
    if (!t) return { courier: null, notCourier: false };
    try { return { courier: await request('/api/courier/me', { token: t }), notCourier: false }; }
    catch (e) { if (e.status === 401) await client.auth.signOut(); return { courier: null, notCourier: e.status === 403, error: e.status === 403 ? e.message : '' }; }
  }, []);
  useEffect(() => {
    (async () => {
      try { const { client, config } = await getAuth('courier'); const me = client ? await loadMe(client) : {}; setS({ ready: true, client, config, ...me }); }
      catch (e) { setS(x => ({ ...x, ready: true, error: e.message })); }
    })();
  }, [loadMe]);
  const login = async (email, password) => {
    const { error } = await s.client.auth.signInWithPassword({ email: email.trim(), password });
    if (error) throw new Error(authErrorText(error));
    const me = await loadMe(s.client);
    if (me.notCourier) { await s.client.auth.signOut(); throw new Error('Bu hisob kuryer sifatida ro‘yxatdan o‘tmagan.'); }
    setS(x => ({ ...x, ...me }));
  };
  const register = async f => { await request('/api/auth/register-courier', { method: 'POST', body: f }); await login(f.email, f.password); };
  const logout = async () => { await s.client?.auth.signOut(); setS(x => ({ ...x, courier: null, notCourier: false })); };
  const reload = async () => { const me = await loadMe(s.client); setS(x => ({ ...x, ...me })); return me.courier; };
  return { ...s, token, login, register, logout, reload, setCourier: c => setS(x => ({ ...x, courier: c })), features: s.config?.features || {} };
}

function AuthScreen({ auth }) {
  const [mode, setMode] = useState('login');
  const [f, setF] = useState({ email: '', password: '', firstName: '', lastName: '', phone: '', vehicleType: 'motorcycle' });
  const [err, setErr] = useState(auth.error || ''), [busy, setBusy] = useState(false);
  const set = k => e => setF({ ...f, [k]: e.target.value });
  const submit = async e => {
    e.preventDefault(); setErr(''); setBusy(true);
    try { mode === 'login' ? await auth.login(f.email, f.password) : await auth.register(f); } catch (e2) { setErr(e2.message); } finally { setBusy(false); }
  };
  return <form className="c-card c-auth" onSubmit={submit}>
    <img src="/brand-logo-transparent.png" alt="Kosonsoy Express" className="c-logo" />
    <h1>Kuryer kabineti</h1>
    <div className="c-seg"><button type="button" className={mode === 'login' ? 'on' : ''} onClick={() => setMode('login')}>Kirish</button><button type="button" className={mode === 'register' ? 'on' : ''} onClick={() => setMode('register')}>Kuryer bo‘lish</button></div>
    {mode === 'register' && <>
      <input placeholder="Ism" value={f.firstName} onChange={set('firstName')} required maxLength={60} />
      <input placeholder="Familiya" value={f.lastName} onChange={set('lastName')} required maxLength={60} />
      <input placeholder="Telefon: +998 90 123 45 67" value={f.phone} onChange={set('phone')} type="tel" required />
      <select value={f.vehicleType} onChange={set('vehicleType')}>{Object.entries(VEHICLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
    </>}
    <input placeholder="Email" type="email" value={f.email} onChange={set('email')} required autoComplete="username" />
    <input placeholder="Parol" type="password" value={f.password} onChange={set('password')} required minLength={mode === 'register' ? 8 : 6} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
    {mode === 'register' && <p className="c-muted">Ro‘yxatdan o‘tgach, administrator hisobingizni tasdiqlaydi. Tasdiqlanmaguncha buyurtma olmaysiz.</p>}
    {err && <p className="c-err">{err}</p>}
    <button className="c-btn" disabled={busy || !auth.client}>{busy ? 'Kutilmoqda…' : mode === 'login' ? 'Kirish' : 'Ro‘yxatdan o‘tish'}</button>
  </form>;
}

function Current({ auth, notify }) {
  const [cur, setCur] = useState(undefined), [busy, setBusy] = useState(false), [pin, setPin] = useState(''), [gps, setGps] = useState({ active: false });
  const lastOffer = useRef(null);
  const tracker = useRef(null);
  if (!tracker.current) tracker.current = createTracker({
    send: async points => request('/api/courier/location', { method: 'POST', token: await auth.token(), body: { points } }),
    onState: setGps,
  });
  const load = useCallback(async () => {
    try {
      const d = await request('/api/courier/current', { token: await auth.token() });
      if (d.assignment?.status === 'offered' && lastOffer.current !== d.assignment.id) { lastOffer.current = d.assignment.id; alertNewOrder(); }
      setCur(d);
    } catch (e) { if (e.status === 403) auth.reload(); }
  }, [auth]);
  useEffect(() => { load(); const t = setInterval(() => { if (!document.hidden) load(); }, 8000); return () => clearInterval(t); }, [load]);
  // GPS: faqat qabul qilingan faol buyurtma paytida
  const accepted = cur?.assignment?.status === 'accepted';
  useEffect(() => { if (accepted) tracker.current.start(); else tracker.current.stop(); }, [accepted]);
  useEffect(() => () => tracker.current.stop(), []);

  const act = async (action, body) => {
    setBusy(true);
    try {
      const r = await request(`/api/courier/assignments/${cur.assignment.id}/${action}`, { method: 'POST', token: await auth.token(), body });
      notify(action === 'deliver' ? `Yetkazildi! Daromad: ${money(r.earning)}` : r.status);
      setPin(''); await load();
    } catch (e) { notify(e.message); if (e.status === 409 || e.status === 404) load(); } finally { setBusy(false); }
  };
  const toggleOnline = async () => {
    try { auth.setCourier(await request('/api/courier/me/online', { method: 'POST', token: await auth.token(), body: { online: !auth.courier.isOnline } })); } catch (e) { notify(e.message); }
  };

  if (cur === undefined) return <p className="c-muted">Yuklanmoqda…</p>;
  const o = cur.order, a = cur.assignment;
  return <>
    <div className="c-card c-online"><div><b>{auth.courier.isOnline ? '🟢 Ishdaman (online)' : '⚪ Dam olyapman (offline)'}</b><p className="c-muted">{auth.courier.isOnline ? 'Administrator sizga buyurtma biriktirishi mumkin.' : 'Buyurtma olish uchun online bo‘ling.'}</p></div>
      <button className={'c-switch' + (auth.courier.isOnline ? ' on' : '')} onClick={toggleOnline} aria-label="Online/offline"><i /></button></div>
    {!a ? <div className="c-card c-empty"><Bike size={48} /><h2>Faol buyurtma yo‘q</h2><p className="c-muted">Yangi buyurtma biriktirilganda ovozli signal eshitiladi. Ilovani ochiq qoldiring.</p></div> : <>
      <div className={'c-card ' + (a.status === 'offered' ? 'c-offer' : '')}>
        <div className="c-row"><h2>{o.id}</h2><span className="c-badge">{a.status === 'offered' ? 'Yangi taklif' : o.status}</span></div>
        <p><MapPin size={15} /> {o.address}</p>{o.note && <p className="c-muted">📝 {o.note}</p>}
        <p>{o.items.map(i => `${i.name} × ${i.qty}`).join(', ')}</p>
        <p><b>{money(o.total)}</b> · {o.paymentMethod === 'payme' ? (o.paymentStatus === 'paid' ? 'Karta orqali to‘langan' : 'Karta') : 'Naqd pul — mijozdan oling'}</p>
        {o.customerName && <p>👤 {o.customerName} · <a href={`tel:${o.customerPhone}`}><Phone size={14} /> {o.customerPhone}</a></p>}
      </div>
      {o.location && <TrackMap destination={o.location} courier={gps.lastFix} className="c-map" />}
      {o.location && <a className="c-btn ghost" href={`https://www.google.com/maps/dir/?api=1&destination=${o.location.lat},${o.location.lng}`} target="_blank" rel="noopener"><Navigation size={16} /> Navigatorda ochish</a>}
      {a.status === 'offered' && <div className="c-row c-actions">
        <button className="c-btn" disabled={busy} onClick={() => act('accept')}><Check size={18} /> Qabul qilish</button>
        <button className="c-btn danger" disabled={busy} onClick={() => { const reason = prompt('Rad etish sababi (ixtiyoriy):'); if (reason !== null) act('reject', { reason }); }}><X size={18} /> Rad etish</button></div>}
      {a.status === 'accepted' && <>
        <div className={'c-gps' + (gps.error ? ' warn' : '')}>
          <b>📡 GPS: {gps.active ? (gps.lastFix ? `faol (±${gps.lastFix.accuracy} m)` : 'signal kutilmoqda…') : 'o‘chiq'}</b>
          <span>{gps.error || (gps.lastSentAt ? `Oxirgi yuborish: ${new Date(gps.lastSentAt).toLocaleTimeString('uz-UZ')}` : '')}{gps.queued ? ` · navbatda ${gps.queued}` : ''}</span>
          <span className="c-muted">{gps.wakeLock ? '🔆 Ekran yoniq ushlanmoqda.' : '⚠ Telefon ekranini yoqiq qoldiring va ilovani yopmang — fon rejimida brauzer GPS ni to‘xtatadi.'}</span>
        </div>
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

function History({ auth }) {
  const [list, setList] = useState(null);
  useEffect(() => { (async () => setList(await request('/api/courier/history', { token: await auth.token() }).catch(() => [])))(); }, [auth]);
  const st = { delivered: 'Yetkazildi', rejected: 'Rad etildi', cancelled: 'Bekor qilindi' };
  if (!list) return <p className="c-muted">Yuklanmoqda…</p>;
  return list.length === 0 ? <div className="c-card c-empty"><ClipboardList size={44} /><h2>Tarix bo‘sh</h2></div> :
    list.map(h => <div key={h.id} className="c-card c-row"><div><b>{h.orderId}</b><p className="c-muted">{fmtDate(h.finishedAt || h.offeredAt)} · {h.address}</p>{h.rejectReason && <p className="c-muted">Sabab: {h.rejectReason}</p>}</div>
      <div className="c-right"><span className={'c-badge ' + h.status}>{st[h.status] || h.status}</span>{h.status === 'delivered' && <b>+{money(h.earning)}</b>}</div></div>);
}

function Earnings({ auth }) {
  const [s, setS] = useState(null), [err, setErr] = useState('');
  useEffect(() => { (async () => { try { setS(await request('/api/courier/stats', { token: await auth.token() })); } catch (e) { setErr(e.message); } })(); }, [auth]);
  if (err) return <div className="c-card"><p className="c-err">{err}</p></div>;
  if (!s) return <p className="c-muted">Yuklanmoqda…</p>;
  return <>
    {s.currentFee === 0 && <div className="c-card c-warn">⚠ Administrator hali har bir yetkazish uchun to‘lov summasini belgilamagan — shuning uchun daromad 0 so‘m ko‘rinadi. Administrator bilan bog‘laning.</div>}
    <div className="c-card c-balance">
      <div><span className="c-muted">Kutilayotgan to‘lov</span><b>{money(s.pending ?? s.total.earning)}</b></div>
      <div><span className="c-muted">To‘langan</span><b>{money(s.paid ?? 0)}</b></div>
    </div>
    <div className="c-grid">{[['Bugun', s.today], ['7 kun', s.week], ['30 kun', s.month], ['Jami', s.total]].map(([l, v]) => <div key={l} className="c-card c-stat"><span className="c-muted">{l}</span><b>{money(v.earning)}</b><span>{v.count} ta yetkazish</span></div>)}</div>
    <div className="c-card"><p>Har bir yetkazilgan buyurtma uchun hozirgi to‘lov: <b>{money(s.currentFee)}</b></p><p className="c-muted">Daromad faqat buyurtma PIN kod bilan tasdiqlanib yetkazilganda yoziladi (har buyurtma — bir marta). Bekor qilingan va rad etilganlar hisoblanmaydi. Rad etilganlar: {s.rejected}</p></div>
    <div className="c-card"><h2>To‘lovlar tarixi</h2>
      {!s.payoutsEnabled ? <p className="c-muted">To‘lovlar tarixi tez orada ko‘rinadi.</p> : s.payouts.length === 0 ? <p className="c-muted">Hali to‘lov qayd etilmagan.</p> :
        s.payouts.map(p => <div key={p.id} className="c-row c-pay"><div><b>{money(p.amount)}</b>{p.note && <p className="c-muted">{p.note}</p>}</div><span className="c-muted">{fmtDate(p.paidAt)}</span></div>)}
    </div>
  </>;
}

function Profile({ auth, notify }) {
  const c = auth.courier;
  const [f, setF] = useState({ firstName: c.firstName, lastName: c.lastName, phone: c.phone, vehicleType: c.vehicleType });
  const save = async e => { e.preventDefault(); try { auth.setCourier(await request('/api/courier/me', { method: 'PATCH', token: await auth.token(), body: f })); notify('Saqlandi'); } catch (err) { notify(err.message); } };
  const upload = async e => {
    const file = e.target.files?.[0]; e.target.value = '';
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) { notify('Rasm 2 MB dan oshmasin'); return; }
    try { auth.setCourier(await request('/api/courier/me/avatar', { method: 'PUT', token: await auth.token(), raw: file, contentType: file.type })); notify('Rasm yangilandi'); } catch (err) { notify(err.message); }
  };
  return <form className="c-card c-profile" onSubmit={save}>
    <label className="c-avatar">{c.avatarUrl ? <img src={c.avatarUrl} alt="" /> : '🧑'}<span><Camera size={14} /></span><input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={upload} /></label>
    <p className="c-muted">{c.email} · {c.kind === 'internal' ? 'O‘zimizning kuryer' : 'Tashqi kuryer'}</p>
    <input value={f.firstName} onChange={e => setF({ ...f, firstName: e.target.value })} placeholder="Ism" required />
    <input value={f.lastName} onChange={e => setF({ ...f, lastName: e.target.value })} placeholder="Familiya" required />
    <input value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} placeholder="Telefon" type="tel" required />
    <select value={f.vehicleType} onChange={e => setF({ ...f, vehicleType: e.target.value })}>{Object.entries(VEHICLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
    <button className="c-btn">Saqlash</button>
    <PushToggle auth={auth} notify={notify} app="courier" />
    <button type="button" className="c-btn ghost" onClick={auth.logout}><LogOut size={16} /> Chiqish</button>
  </form>;
}

function Inbox({ auth }) {
  const [d, setD] = useState(null);
  useEffect(() => { (async () => { const token = await auth.token(); setD(await request('/api/courier/notifications', { token }).catch(() => ({ items: [] }))); request('/api/courier/notifications/read', { method: 'POST', token }).catch(() => {}); })(); }, [auth]);
  if (!d) return <p className="c-muted">Yuklanmoqda…</p>;
  return d.items.length === 0 ? <div className="c-card c-empty"><Bell size={44} /><h2>Xabarlar yo‘q</h2></div> :
    d.items.map(n => <div key={n.id} className={'c-card' + (n.read ? '' : ' c-unread')}><b>{n.title}</b><p>{n.body}</p><span className="c-muted">{fmtDate(n.createdAt)}</span></div>);
}

const TABS = [['current', Bike, 'Buyurtma'], ['history', ClipboardList, 'Tarix'], ['earn', Wallet, 'Daromad'], ['inbox', Bell, 'Xabarlar'], ['profile', User, 'Profil']];
function App() {
  const auth = useCourierAuth();
  const [tab, setTab] = useState('current'), [toast, setToast] = useState('');
  const notify = useCallback(t => { setToast(t); setTimeout(() => setToast(''), 3000); }, []);
  useEffect(() => { if ('serviceWorker' in navigator) navigator.serviceWorker.register('/courier/sw.js', { scope: '/courier/' }).catch(() => {}); }, []);
  let body;
  if (!auth.ready) body = <p className="c-muted">Yuklanmoqda…</p>;
  else if (!auth.courier) body = <AuthScreen auth={auth} />;
  else if (auth.courier.status !== 'approved') body = <div className="c-card c-empty">{auth.courier.status === 'pending' ? <><h2>⏳ Tasdiqlash kutilmoqda</h2><p className="c-muted">Administrator hisobingizni tekshirmoqda. Tasdiqlangach shu yerda buyurtmalarni ko‘rasiz.</p></> : <><h2>⛔ Hisob bloklangan</h2><p className="c-muted">{auth.courier.blockedReason || 'Administrator bilan bog‘laning.'}</p></>}
    <button className="c-btn" onClick={auth.reload}>Holatni tekshirish</button><button className="c-btn ghost" onClick={auth.logout}>Chiqish</button></div>;
  else body = <>{tab === 'current' && <Current auth={auth} notify={notify} />}{tab === 'history' && <History auth={auth} />}{tab === 'earn' && <Earnings auth={auth} />}{tab === 'inbox' && <Inbox auth={auth} />}{tab === 'profile' && <Profile auth={auth} notify={notify} />}</>;
  return <div className="c-shell">
    <header className="c-top"><img src="/brand-logo-transparent.png" alt="" /><div><b>Kuryer</b>{auth.courier && <span>{auth.courier.firstName} · {VEHICLES[auth.courier.vehicleType]}</span>}</div></header>
    <main className="c-main">{body}</main>
    {auth.courier?.status === 'approved' && <nav className="c-nav">{TABS.map(([id, I, l]) => <button key={id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}><I size={20} /><span>{l}</span></button>)}</nav>}
    {toast && <div className="c-toast">{toast}</div>}
  </div>;
}

createRoot(document.getElementById('root')).render(<App />);
