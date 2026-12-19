// Mijoz kabineti: kirish/ro'yxatdan o'tish oynasi, profil, buyurtmalar tarixi, manzillar, bildirishnomalar, ma'lumot sahifalari.
import React, { useEffect, useState } from 'react';
import { ClipboardList, MapPin, CreditCard, Crown, Headphones, ChevronRight, Bell, Camera, LogOut, Trash2, Star, X } from 'lucide-react';
import { request, money, fmtDate } from '../shared/api.js';
import { PickerMap, KOSONSOY } from '../shared/maps.jsx';
import { guestOrderIds } from './hooks.js';

const LABELS = { home: 'Uy', work: 'Ish', other: 'Boshqa' };

export function AuthModal({ auth, onClose, onDone, notify }) {
  const [mode, setMode] = useState('login');
  const [f, setF] = useState({ email: '', password: '', firstName: '', lastName: '', phone: '' });
  const [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const set = k => e => setF(s => ({ ...s, [k]: e.target.value }));
  const submit = async e => {
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      const p = mode === 'login' ? await auth.signIn(f.email, f.password) : await auth.signUp(f);
      notify(mode === 'login' ? 'Xush kelibsiz!' : 'Ro‘yxatdan o‘tdingiz. Xush kelibsiz!');
      onDone?.(p);
    } catch (e2) { setErr(e2.message); } finally { setBusy(false); setF(s => ({ ...s, password: '' })); }
  };
  return (
    <div className="ke-modal" role="dialog" aria-modal="true" onClick={onClose}>
      <form className="ke-modal-card address-form" onClick={e => e.stopPropagation()} onSubmit={submit}>
        <button type="button" className="ke-close" onClick={onClose} aria-label="Yopish"><X size={20} /></button>
        <h2>{mode === 'login' ? 'Kirish' : 'Ro‘yxatdan o‘tish'}</h2>
        <div className="address-types">
          <button type="button" className={mode === 'login' ? 'selected' : ''} onClick={() => setMode('login')}>Kirish</button>
          <button type="button" className={mode === 'register' ? 'selected' : ''} onClick={() => setMode('register')}>Ro‘yxatdan o‘tish</button>
        </div>
        {auth.features.googleAuth && <>
          <button type="button" className="secondary full ke-google" onClick={() => auth.signInGoogle().catch(e2 => setErr(e2.message))}><b>G</b> Google orqali kirish</button>
          <p className="ke-or">yoki email orqali</p>
        </>}
        {mode === 'register' && <>
          <label>Ism</label><input value={f.firstName} onChange={set('firstName')} required maxLength={60} autoComplete="given-name" />
          <label>Familiya</label><input value={f.lastName} onChange={set('lastName')} maxLength={60} autoComplete="family-name" />
          <label>Telefon (ixtiyoriy)</label><input value={f.phone} onChange={set('phone')} type="tel" placeholder="+998 90 123 45 67" autoComplete="tel" />
        </>}
        <label>Email</label><input value={f.email} onChange={set('email')} type="email" required autoComplete="username" />
        <label>Parol</label><input value={f.password} onChange={set('password')} type="password" required minLength={mode === 'register' ? 8 : 6} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
        {mode === 'register' && <small className="muted" style={{ textAlign: 'left' }}>Kamida 8 belgi, harf va raqam bo‘lsin.</small>}
        <small className="muted ke-left">Davom etish orqali <a href="/privacy.html" target="_blank" rel="noopener">maxfiylik siyosati</a>ga rozilik bildirasiz.</small>
        {err && <p className="ke-error">{err}</p>}
        <button className="primary full" disabled={busy}>{busy ? 'Kutilmoqda…' : mode === 'login' ? 'Kirish' : 'Ro‘yxatdan o‘tish'}</button>
      </form>
    </div>
  );
}

export function ProfilePage({ auth, go, openLogin, notify, Header }) {
  const p = auth.profile;
  const [f, setF] = useState({ firstName: '', lastName: '', phone: '' });
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (p) setF({ firstName: p.firstName || '', lastName: p.lastName || '', phone: p.phone || '' }); }, [p]);
  const menu = [[ClipboardList, 'Buyurtmalar tarixi', 'orders'], [MapPin, 'Manzillarim', 'addresses'], [CreditCard, 'To‘lov usullari', 'payments'],
    [Crown, 'Kosonsoy Bonus', 'bonus'], [Bell, 'Bildirishnomalar', 'notifications'], [Headphones, 'Yordam markazi', 'help']];
  const save = async e => {
    e.preventDefault(); setBusy(true);
    try { auth.setProfile({ ...p, ...(await request('/api/me', { method: 'PATCH', token: await auth.token(), body: f })) }); notify('Profil saqlandi'); }
    catch (e2) { notify(e2.message); } finally { setBusy(false); }
  };
  const upload = async e => {
    const file = e.target.files?.[0]; e.target.value = '';
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { notify('Faqat JPG, PNG yoki WEBP rasm'); return; }
    if (file.size > 2 * 1024 * 1024) { notify('Rasm hajmi 2 MB dan oshmasin'); return; }
    try { auth.setProfile({ ...p, ...(await request('/api/me/avatar', { method: 'PUT', token: await auth.token(), raw: file, contentType: file.type })) }); notify('Rasm yangilandi'); }
    catch (e2) { notify(e2.message); }
  };
  return <>
    <Header title="Profil" sub="Shaxsiy ma’lumotlaringiz" />
    {!p ? (
      <div className="profile-card"><div className="profile-avatar">👤</div><div><h2>Mehmon</h2><p>Buyurtmalar tarixi va manzillarni saqlash uchun kiring</p></div>
        <button className="primary" onClick={openLogin} disabled={!auth.client}>Kirish</button></div>
    ) : (
      <form className="profile-card ke-profile" onSubmit={save}>
        <label className="profile-avatar ke-avatar" title="Rasmni o‘zgartirish">
          {p.avatarUrl ? <img src={p.avatarUrl} alt="" /> : '👤'}<span><Camera size={14} /></span>
          <input type="file" accept="image/jpeg,image/png,image/webp" onChange={upload} hidden />
        </label>
        <div className="ke-profile-fields">
          <h2>{[p.firstName, p.lastName].filter(Boolean).join(' ') || 'Ismingizni kiriting'}</h2>
          <p>{p.email}</p>
          <div className="ke-grid2">
            <input value={f.firstName} onChange={e => setF({ ...f, firstName: e.target.value })} placeholder="Ism" required maxLength={60} />
            <input value={f.lastName} onChange={e => setF({ ...f, lastName: e.target.value })} placeholder="Familiya" maxLength={60} />
          </div>
          <input value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} placeholder="+998 90 123 45 67" type="tel" />
          <small className="muted" style={{ textAlign: 'left' }}>{p.phone ? (p.phoneVerified ? '✓ Telefon tasdiqlangan' : 'Telefon raqami SMS orqali hali tasdiqlanmagan') : ''}</small>
          <div className="ke-row">
            <button className="primary" disabled={busy}>{busy ? 'Saqlanmoqda…' : 'Saqlash'}</button>
            <button type="button" className="secondary" onClick={() => { auth.signOut(); notify('Tizimdan chiqdingiz'); }}><LogOut size={16} /> Chiqish</button>
          </div>
        </div>
      </form>
    )}
    <div className="profile-menu">{menu.map(([I, t, id]) => <button key={id} onClick={() => go(id)}><I />{t}<ChevronRight /></button>)}</div>
  </>;
}

const STEP_GROUPS = [['Qabul qilindi'], ['Tayyorlanmoqda'], ['Kuryerga biriktirildi', 'Kuryer qabul qildi'], ['Kuryer yo‘lga chiqdi', 'Yetkazilmoqda', 'Kuryerga topshirildi'], ['Yetkazildi']];
export const STEP_LABELS = ['Qabul qilindi', 'Tayyorlanmoqda', 'Kuryerda', 'Yo‘lda', 'Yetkazildi'];
export const STEP_ICONS = ['✓', '♨', '🧑', '🛵', '⌂'];
export const stepIndex = s => STEP_GROUPS.findIndex(g => g.includes(s));
export const stepClass = (s, i) => { const c = stepIndex(s); return i < c || c === STEP_GROUPS.length - 1 ? 'done' : i === c ? 'current' : ''; };

export function OrdersPage({ auth, openOrder, Header, go }) {
  const [list, setList] = useState(null), [err, setErr] = useState('');
  useEffect(() => {
    (async () => {
      try {
        const token = await auth.token();
        const mine = token ? await request('/api/me/orders', { token }) : [];
        const known = new Set(mine.map(o => o.publicId));
        const guest = await Promise.all(guestOrderIds().filter(id => !known.has(id)).slice(0, 15).map(id => request(`/api/orders/${id}`).catch(() => null)));
        setList([...mine, ...guest.filter(Boolean)].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)));
      } catch (e) { setErr(e.message); setList([]); }
    })();
  }, [auth.profile]); // eslint-disable-line
  return <>
    <Header title="Buyurtmalar tarixi" sub={auth.profile ? 'Hisobingizdagi buyurtmalar' : 'Shu qurilmada berilgan buyurtmalar'} />
    {list === null ? <p className="muted">Yuklanmoqda…</p> : list.length === 0 ? (
      <div className="empty"><ClipboardList size={54} /><h2>Buyurtmalar yo‘q</h2><p>{err || 'Birinchi buyurtmangizni bering.'}</p><button className="primary" onClick={() => go('restaurants')}>Xaridni boshlash</button></div>
    ) : <div className="cart-items">{list.map(o => (
      <button key={o.publicId} className="cart-item ke-order-row" onClick={() => openOrder(o)}>
        <div className="cart-item-info"><b>{o.id}</b><small>{fmtDate(o.createdAt)} · {o.items.map(i => `${i.name} × ${i.qty}`).join(', ')}</small><strong>{money(o.total)}</strong></div>
        <span className={'ke-status ' + (o.status === 'Yetkazildi' ? 'ok' : o.status === 'Bekor qilindi' ? 'bad' : '')}>{o.status}</span>
      </button>))}</div>}
  </>;
}

export function AddressesPage({ auth, Header, notify, openLogin, bbox }) {
  const [list, setList] = useState([]), [edit, setEdit] = useState(null);
  const load = async () => { const token = await auth.token(); if (token) setList(await request('/api/me/addresses', { token }).catch(() => [])); };
  useEffect(() => { load(); }, [auth.profile]); // eslint-disable-line
  if (!auth.profile) return <><Header title="Manzillarim" /><div className="empty"><MapPin size={54} /><h2>Manzillarni saqlash uchun kiring</h2><button className="primary" onClick={openLogin}>Kirish</button></div></>;
  const save = async e => {
    e.preventDefault();
    if (!edit.lat) { notify('Xaritadan nuqtani belgilang'); return; }
    try {
      const token = await auth.token();
      const body = { label: edit.label, title: edit.title, address: edit.address, note: edit.note, lat: edit.lat, lng: edit.lng, isDefault: edit.isDefault };
      if (edit.id) await request(`/api/me/addresses/${edit.id}`, { method: 'PATCH', token, body });
      else await request('/api/me/addresses', { method: 'POST', token, body });
      setEdit(null); notify('Manzil saqlandi'); load();
    } catch (e2) { notify(e2.message); }
  };
  const del = async id => { try { await request(`/api/me/addresses/${id}`, { method: 'DELETE', token: await auth.token() }); load(); notify('Manzil o‘chirildi'); } catch (e2) { notify(e2.message); } };
  return <>
    <Header title="Manzillarim" sub="Uy, ish va boshqa manzillar" />
    {edit ? (
      <form className="address-form ke-standalone" onSubmit={save}>
        <PickerMap value={edit.lat ? { lat: edit.lat, lng: edit.lng } : null} onChange={p => setEdit(s => ({ ...s, ...p }))} onLocateError={notify} className="fake-map leaflet-host ke-map-inline" bbox={bbox} />
        <div className="address-types">{Object.entries(LABELS).map(([k, v]) => <button type="button" key={k} className={edit.label === k ? 'selected' : ''} onClick={() => setEdit({ ...edit, label: k })}>{v}</button>)}</div>
        <label>Nomi (ixtiyoriy)</label><input value={edit.title || ''} onChange={e => setEdit({ ...edit, title: e.target.value })} maxLength={60} placeholder="Masalan: Onamning uyi" />
        <label>Manzil</label><input value={edit.address} onChange={e => setEdit({ ...edit, address: e.target.value })} required minLength={6} maxLength={500} />
        <label>Izoh / mo‘ljal</label><textarea value={edit.note || ''} onChange={e => setEdit({ ...edit, note: e.target.value })} maxLength={500} />
        <label className="ke-check"><input type="checkbox" checked={Boolean(edit.isDefault)} onChange={e => setEdit({ ...edit, isDefault: e.target.checked })} /> Asosiy manzil</label>
        <div className="ke-row"><button className="primary">Saqlash</button><button type="button" className="secondary" onClick={() => setEdit(null)}>Bekor qilish</button></div>
      </form>
    ) : <>
      <div className="cart-items">{list.map(a => (
        <div key={a.id} className="cart-item ke-order-row">
          <div className="cart-item-info"><b>{LABELS[a.label]}{a.title ? ` · ${a.title}` : ''}{a.isDefault && <span className="ke-status ok">asosiy</span>}</b><small>{a.address}{a.note ? ` · ${a.note}` : ''}</small></div>
          <button className="text-btn" onClick={() => setEdit(a)}>Tahrirlash</button><button className="delete" onClick={() => del(a.id)} aria-label="O‘chirish"><Trash2 /></button>
        </div>))}</div>
      {list.length === 0 && <p className="muted">Hali saqlangan manzil yo‘q.</p>}
      <button className="primary full" onClick={() => setEdit({ label: 'home', address: '', note: '', isDefault: list.length === 0, lat: null, lng: null })} disabled={list.length >= 10}>+ Yangi manzil</button>
    </>}
  </>;
}

export function NotificationsPage({ auth, Header, openLogin, refreshUnread, notify }) {
  const [data, setData] = useState(null);
  useEffect(() => {
    (async () => {
      const token = await auth.token();
      if (!token) return;
      const d = await request('/api/me/notifications', { token }).catch(() => ({ items: [] }));
      setData(d);
      if (d.unread) { await request('/api/me/notifications/read', { method: 'POST', token }).catch(() => {}); refreshUnread(); }
    })();
  }, [auth.profile]); // eslint-disable-line
  if (!auth.profile) return <><Header title="Bildirishnomalar" /><div className="empty"><Bell size={54} /><h2>Bildirishnomalar uchun kiring</h2><p>Buyurtma holati o‘zgarganda shu yerda xabar olasiz.</p><button className="primary" onClick={openLogin}>Kirish</button></div></>;
  return <>
    <Header title="Bildirishnomalar" sub="Buyurtmalar bo‘yicha xabarlar" />
    <PushToggle auth={auth} notify={notify} app="customer" />
    {!data ? <p className="muted">Yuklanmoqda…</p> : data.items.length === 0 ? <div className="empty"><Bell size={54} /><h2>Hozircha xabar yo‘q</h2></div> :
      <div className="cart-items">{data.items.map(n => <div key={n.id} className={'cart-item ke-order-row' + (n.read ? '' : ' ke-unread')}><div className="cart-item-info"><b>{n.title}</b><small>{n.body}</small><small>{fmtDate(n.createdAt)}</small></div></div>)}</div>}
  </>;
}

/** Web Push: ruxsat FAQAT tugma bosilganda so'raladi. */
export function PushToggle({ auth, notify, app }) {
  const supported = typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && auth.features.push && auth.config?.vapidPublicKey;
  const [on, setOn] = useState(false);
  useEffect(() => { if (supported) navigator.serviceWorker.getRegistration(app === 'courier' ? '/courier/' : '/').then(r => r?.pushManager.getSubscription()).then(s => setOn(Boolean(s))).catch(() => {}); }, [supported, app]);
  if (!supported) return null;
  const enable = async () => {
    try {
      if (await Notification.requestPermission() !== 'granted') { notify('Bildirishnomalarga ruxsat berilmadi'); return; }
      const reg = await navigator.serviceWorker.register(app === 'courier' ? '/courier/sw.js' : '/sw.js', { scope: app === 'courier' ? '/courier/' : '/' });
      await navigator.serviceWorker.ready;
      const key = Uint8Array.from(atob(auth.config.vapidPublicKey.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - auth.config.vapidPublicKey.length % 4) % 4)), c => c.charCodeAt(0));
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
      await request('/api/me/push-subscriptions', { method: 'POST', token: await auth.token(), body: sub.toJSON() });
      setOn(true); notify('Push bildirishnomalar yoqildi');
    } catch { notify('Push bildirishnomalarni yoqib bo‘lmadi'); }
  };
  return on ? <p className="muted ke-left">✓ Push bildirishnomalar yoqilgan</p> : <button className="secondary full" onClick={enable}><Bell size={16} /> Push bildirishnomalarni yoqish</button>;
}

export function InfoPage({ kind, Header, features }) {
  if (kind === 'payments') return <>
    <Header title="To‘lov usullari" />
    <div className="summary">
      <div className="payment-option selected"><span>💵</span> Naqd pul (kuryerga) — mavjud</div>
      <div className="payment-option" style={features.payme ? {} : { opacity: .55 }}><CreditCard /> Karta (Payme) — {features.payme ? 'mavjud: to‘lov Payme’ning xavfsiz sahifasida' : 'tez orada ulanadi'}</div>
      <small className="muted">Karta raqami va CVV hech qachon Kosonsoy Express serverlarida saqlanmaydi.</small>
    </div>
  </>;
  if (kind === 'bonus') return <>
    <Header title="Kosonsoy Bonus" />
    <div className="empty"><Crown size={54} /><h2>Bonus dasturi hali ishga tushirilmagan</h2><p>Ishga tushganda buyurtmalaringiz uchun ball to‘planadi. Hozircha hisobingizda ball yo‘q.</p></div>
  </>;
  return <>
    <Header title="Yordam markazi" sub="Ko‘p beriladigan savollar" />
    <div className="summary ke-faq">
      {[['Buyurtmamni qanday kuzataman?', 'Profil → Buyurtmalar tarixi → buyurtmani tanlang. Kuryer yo‘lga chiqqanda uni xaritada ko‘rasiz.'],
        ['PIN kod nima uchun kerak?', 'Kuryer buyurtmani topshirayotganda PIN kodni so‘raydi. Uni faqat buyurtma sizga yetib kelganda ayting.'],
        ['Qanday to‘lasam bo‘ladi?', features.payme ? 'Naqd pul (kuryerga) yoki karta orqali (Payme).' : 'Hozircha naqd pul — buyurtma yetkazilganda kuryerga.'],
        ['Buyurtmani bekor qilsam bo‘ladimi?', 'Buyurtma kuryerga berilguncha administrator bekor qilishi mumkin. Buyurtma raqamingizni tayyorlab qo‘ying.'],
        ['Yetkazib berish hududi?', 'Kosonsoy tumani. Xaritada hududdan tashqaridagi nuqta qabul qilinmaydi.']].map(([q, a]) => <details key={q}><summary><Star size={14} /> {q}</summary><p>{a}</p></details>)}
      <p className="muted ke-left"><a href="/privacy.html">Maxfiylik siyosati</a></p>
    </div>
  </>;
}

export { KOSONSOY, LABELS };
