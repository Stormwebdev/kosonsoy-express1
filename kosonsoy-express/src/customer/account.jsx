// Mijoz kabineti: kirish/ro'yxatdan o'tish oynasi, profil, buyurtmalar tarixi, manzillar, bildirishnomalar, ma'lumot sahifalari.
import React, { useEffect, useState } from 'react';
import { ClipboardList, MapPin, CreditCard, Crown, Headphones, ChevronRight, Bell, Camera, LogOut, Trash2, Star, X } from 'lucide-react';
import { request, money, fmtDate } from '../shared/api.js';
import { PickerMap, KOSONSOY } from '../shared/maps.jsx';
import { guestOrderIds } from './hooks.js';
import { squareJpeg } from '../shared/image.js';
import { isSoundOn, setSoundOn, previewChime } from '../shared/sound.js';
import { pushSupported, syncPush, enablePush, disablePush } from '../shared/push.js';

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

/** Dumaloq avatar; bosilganda telefon/kompyuterdan rasm tanlash ochiladi. */
function Avatar({ src, onPick, big }) {
  return <label className={'ke-avatar' + (big ? ' big' : '')} title="Rasmni o‘zgartirish">
    <span className="ke-avatar-img">{src ? <img src={src} alt="Profil rasmi" referrerPolicy="no-referrer" /> : '👤'}</span>
    <span className="ke-avatar-cam"><Camera size={15} /></span>
    <input type="file" accept="image/*" aria-label="Profil rasmini tanlash" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onPick(f); }} />
  </label>;
}

/** Profilni tahrirlash oynasi: rasm va ma'lumotlar birga saqlanadi. Muvaffaqiyatda yopiladi, xatoda ochiq qoladi. */
function ProfileEditor({ auth, notify, onClose, initialFile }) {
  const p = auth.profile;
  const [f, setF] = useState({ firstName: p.firstName || '', lastName: p.lastName || '', phone: p.phone || '' });
  const [photo, setPhoto] = useState(null), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const pick = async file => {
    setErr('');
    try { const blob = await squareJpeg(file); setPhoto(old => { if (old) URL.revokeObjectURL(old.url); return { blob, url: URL.createObjectURL(blob) }; }); }
    catch (e) { setErr(e.message); }
  };
  useEffect(() => { if (initialFile) pick(initialFile); }, []); // eslint-disable-line
  const save = async e => {
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      const token = await auth.token();
      let next = { ...p, ...(await request('/api/me', { method: 'PATCH', token, body: f })) };
      auth.setProfile(next);
      if (photo) { next = { ...next, ...(await request('/api/me/avatar', { method: 'PUT', token, raw: photo.blob, contentType: 'image/jpeg' })) }; auth.setProfile(next); }
      notify('Profil saqlandi'); onClose();
    } catch (e2) { setErr('Saqlanmadi: ' + e2.message); setBusy(false); }
  };
  const close = () => { if (!busy) onClose(); };
  return <div className="ke-modal" role="dialog" aria-modal="true" aria-label="Profilni tahrirlash" onClick={close}>
    <form className="ke-modal-card address-form ke-editor" onClick={e => e.stopPropagation()} onSubmit={save}>
      <button type="button" className="ke-close" onClick={close} aria-label="Yopish"><X size={20} /></button>
      <h2>Profilni tahrirlash</h2>
      <Avatar big src={photo?.url || p.avatarUrl} onPick={pick} />
      <small className="muted">Rasmni almashtirish uchun ustiga bosing</small>
      <label htmlFor="pf-first">Ism</label><input id="pf-first" value={f.firstName} onChange={e => setF({ ...f, firstName: e.target.value })} required maxLength={60} autoComplete="given-name" />
      <label htmlFor="pf-last">Familiya</label><input id="pf-last" value={f.lastName} onChange={e => setF({ ...f, lastName: e.target.value })} maxLength={60} autoComplete="family-name" />
      <label htmlFor="pf-phone">Telefon</label><input id="pf-phone" value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} placeholder="+998 90 123 45 67" type="tel" autoComplete="tel" />
      {err && <p className="ke-error" role="alert">{err}</p>}
      <button className="primary full" disabled={busy}>{busy ? 'Saqlanmoqda…' : 'Saqlash'}</button>
    </form>
  </div>;
}

export function ProfilePage({ auth, go, openLogin, notify, Header }) {
  const p = auth.profile;
  const [edit, setEdit] = useState(null);
  const menu = [[ClipboardList, 'Buyurtmalar tarixi', 'orders'], [MapPin, 'Manzillarim', 'addresses'], [CreditCard, 'To‘lov usullari', 'payments'],
    [Crown, 'Kosonsoy Bonus', 'bonus'], [Bell, 'Bildirishnomalar', 'notifications'], [Headphones, 'Yordam markazi', 'help']];
  return <>
    <Header title="Profil" sub="Shaxsiy ma’lumotlaringiz" />
    {!p ? (
      <div className="profile-card"><div className="profile-avatar">👤</div><div><h2>Mehmon</h2><p>Buyurtmalar tarixi va manzillarni saqlash uchun kiring</p></div>
        <button className="primary" onClick={openLogin} disabled={!auth.client}>Kirish</button></div>
    ) : (
      <div className="profile-card ke-profile">
        <Avatar src={p.avatarUrl} onPick={file => setEdit({ file })} />
        <div className="ke-profile-info">
          <h2>{[p.firstName, p.lastName].filter(Boolean).join(' ') || 'Ismingizni kiriting'}</h2>
          <p>{p.email}</p>
          <p>{p.phone || 'Telefon kiritilmagan'}</p>
        </div>
        <div className="ke-profile-actions">
          <button className="primary" onClick={() => setEdit({})}>Tahrirlash</button>
          <button className="secondary" onClick={() => { auth.signOut(); notify('Tizimdan chiqdingiz'); }}><LogOut size={16} /> Chiqish</button>
        </div>
      </div>
    )}
    <div className="profile-menu">{menu.map(([I, t, id]) => <button key={id} onClick={() => go(id)}><I />{t}<ChevronRight /></button>)}</div>
    {p && edit && <ProfileEditor auth={auth} notify={notify} initialFile={edit.file} onClose={() => setEdit(null)} />}
  </>;
}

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

export function NotificationsPage({ auth, Header, openLogin, notif, notify, openOrder }) {
  const { items, unread, load } = notif;
  // Shu tashrifda ko'rilgan yangi xabarlar: serverda "o'qilgan" bo'lgach ham sahifadan chiqquncha "Yangi" bo'lib turadi
  const [fresh, setFresh] = useState(() => new Set());
  useEffect(() => {
    if (!unread || !items) return;
    setFresh(s => new Set([...s, ...items.filter(n => !n.read).map(n => n.id)]));
    (async () => { try { await request('/api/me/notifications/read', { method: 'POST', token: await auth.token() }); load(); } catch { /* keyingi yangilanishda */ } })();
  }, [unread, items]); // eslint-disable-line
  if (!auth.profile) return <><Header title="Bildirishnomalar" /><div className="empty"><Bell size={54} /><h2>Bildirishnomalar uchun kiring</h2><p>Buyurtma holati o‘zgarganda shu yerda xabar olasiz.</p><button className="primary" onClick={openLogin}>Kirish</button></div></>;
  return <>
    <Header title="Bildirishnomalar" sub="Buyurtmalar bo‘yicha xabarlar" />
    <div className="ke-notif-settings"><SoundToggle notify={notify} /><PushToggle auth={auth} notify={notify} app="customer" /></div>
    {!items ? <p className="muted">Yuklanmoqda…</p> : items.length === 0 ? <div className="empty"><Bell size={54} /><h2>Hozircha xabar yo‘q</h2></div> :
      <ul className="ke-notifs">{items.map(n => {
        const isNew = !n.read || fresh.has(n.id);
        const body = <><span className="ke-notif-head"><b>{n.title}</b>{isNew && <i>Yangi</i>}</span><span>{n.body}</span><small>{fmtDate(n.createdAt)}</small></>;
        return <li key={n.id}>{n.publicId
          ? <button className={'ke-notif' + (isNew ? ' new' : '')} onClick={() => openOrder({ publicId: n.publicId, id: n.orderId })}><span className="ke-notif-text">{body}</span><ChevronRight size={18} /></button>
          : <div className={'ke-notif' + (isNew ? ' new' : '')}><span className="ke-notif-text">{body}</span></div>}</li>;
      })}</ul>}
  </>;
}

const Toggle = ({ label, hint, on, onClick, disabled }) => <button type="button" role="switch" aria-checked={on} className="ke-toggle" onClick={onClick} disabled={disabled}>
  <span><b>{label}</b>{hint && <small>{hint}</small>}</span><i className={on ? 'on' : ''} /></button>;

function SoundToggle({ notify }) {
  const [on, setOn] = useState(isSoundOn);
  return <Toggle label="Xabar ovozi" hint="Sayt ochiq turganda yangi xabar kelsa" on={on} onClick={async () => {
    setSoundOn(!on); setOn(!on);
    if (!on && !(await previewChime())) notify('Brauzer ovozni blokladi. Telefon ovozi yoniqligini tekshiring.');
  }} />;
}

/** Web Push: ruxsat FAQAT tugma bosilganda so'raladi. */
export function PushToggle({ auth, notify, app }) {
  const supported = pushSupported() && auth.features.push && auth.config?.vapidPublicKey;
  const [on, setOn] = useState(false), [busy, setBusy] = useState(false);
  useEffect(() => { if (supported) auth.token().then(t => syncPush(app, t)).then(setOn).catch(() => {}); }, [supported, app]); // eslint-disable-line
  if (!supported) return null;
  const toggle = async () => {
    setBusy(true);
    try {
      const token = await auth.token();
      if (on) { await disablePush(app, token); setOn(false); notify('Push bildirishnomalar o‘chirildi'); }
      else { await enablePush(app, auth.config.vapidPublicKey, token); setOn(true); notify('Push bildirishnomalar yoqildi'); }
    } catch (e) { notify(/ruxsat/.test(e.message) ? e.message : 'Push bildirishnomalarni yoqib bo‘lmadi. Saytni Chrome brauzerida ochib ko‘ring.'); }
    finally { setBusy(false); }
  };
  return <Toggle label="Push bildirishnomalar" hint="Sayt yopiq bo‘lsa ham telefonga keladi" on={on} onClick={toggle} disabled={busy} />;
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
