import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Home, LayoutGrid, ShoppingCart, Heart, User, Search, MapPin, Bell, ChevronRight, ArrowLeft, Plus, Minus, Trash2, Clock, Star, Bike, ShieldCheck, Crown, Utensils, Filter, SlidersHorizontal, Check, ClipboardList, CreditCard, Gift, Truck, X, Menu, Send, Headphones } from 'lucide-react';
import './style.css';
import './customer/extra.css';
import './customer/layout.css';
import { Timeline } from './customer/Timeline.jsx';
import { pics } from './data/catalog.js';
import { request, money, readLS } from './shared/api.js';
import { PickerMap, TrackMap, MultiMap, distanceM } from './shared/maps.jsx';
import { useCatalog, useCustomerAuth, useNotifications, rememberOrder } from './customer/hooks.js';
import { armSound, playChime } from './shared/sound.js';
import { AuthModal, ProfilePage, OrdersPage, AddressesPage, NotificationsPage, InfoPage, LABELS } from './customer/account.jsx';

function Logo() { return <div className="brand"><img src="/brand-logo-transparent.png" alt="Kosonsoy Express" /></div>; }
const PAGE_FOR = { food: 'restaurants', parcel: 'parcel', market: 'supermarket', pharmacy: 'pharmacy', shops: 'shops', services: 'services' };
const DONE = new Set(['Yetkazildi', 'Bekor qilindi']);
const EN_ROUTE = new Set(['Kuryer yo‘lga chiqdi', 'Yetkazilmoqda']);
const VEHICLE = { foot: 'Piyoda', bicycle: 'Velosiped', scooter: 'Skuter', motorcycle: 'Mototsikl', car: 'Avtomobil' };

function App() {
  const cat = useCatalog();
  const auth = useCustomerAuth();
  const { categories, restaurants, products, vendors } = cat;

  const [page, setPage] = useState(() => new URLSearchParams(location.search).get('order') ? 'tracking' : 'home');
  const [submitting, setSubmitting] = useState(false);
  const [cart, setCart] = useState(() => { const c = readLS('ke-cart', []); return Array.isArray(c) ? c.filter(x => Number.isInteger(x?.id) && Number.isInteger(x.qty) && x.qty > 0) : []; });
  const [favorites, setFavorites] = useState(() => { const f = readLS('ke-favs', []); return Array.isArray(f) ? f : []; });
  const [selected, setSelected] = useState(null);
  const [search, setSearch] = useState('');
  const [chip, setChip] = useState('Barchasi');
  const [sortRating, setSortRating] = useState(false), [onlyDiscount, setOnlyDiscount] = useState(false);
  const saved = readLS('ke-customer', {});
  const [address, setAddress] = useState(saved.address || '');
  const [note, setNote] = useState('');
  const [addrLabel, setAddrLabel] = useState('');
  const [point, setPoint] = useState(saved.point || null);
  const [customerName, setCustomerName] = useState(saved.name || '');
  const [phone, setPhone] = useState(saved.phone || '');
  const [payMethod, setPayMethod] = useState('cash');
  const [savedAddrs, setSavedAddrs] = useState([]);
  const [order, setOrder] = useState(() => { const q = new URLSearchParams(location.search).get('order'); return q ? { publicId: q } : readLS('ke-last-order', null); });
  const [trackError, setTrackError] = useState('');
  const [tab, setTab] = useState('Barchasi');
  const [toast, setToast] = useState('');
  const [mobileMenu, setMobileMenu] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const [places, setPlaces] = useState(null), [placeCat, setPlaceCat] = useState('all');
  useEffect(() => { if (page === 'map' && !places) request('/api/places').then(setPlaces).catch(e => setPlaces({ error: e.message, places: [] })); }, [page, places]);

  // Savatdagi narx va nomlar har doim joriy katalogdan (narx o'zgargan bo'lsa yangisi ko'rinadi)
  const byId = useMemo(() => new Map(products.map(p => [p.id, p])), [products]);
  const cartLines = useMemo(() => cart.map(x => { const p = byId.get(x.id); return p ? { ...p, qty: x.qty } : null; }).filter(Boolean), [cart, byId]);
  useEffect(() => { if (cat.live) setCart(old => old.filter(x => byId.has(x.id))); }, [cat.live, byId]);
  useEffect(() => localStorage.setItem('ke-cart', JSON.stringify(cart.map(({ id, qty }) => ({ id, qty })))), [cart]);
  useEffect(() => localStorage.setItem('ke-favs', JSON.stringify(favorites)), [favorites]);
  useEffect(() => { if (order?.id) localStorage.setItem('ke-last-order', JSON.stringify({ publicId: order.publicId, id: order.id })); }, [order?.id, order?.publicId]);

  // Kirgan mijozning ismi/telefoni va saqlangan manzillari buyurtma formasiga
  useEffect(() => {
    const p = auth.profile;
    if (!p) { setSavedAddrs([]); return; }
    if (!customerName && p.firstName) setCustomerName([p.firstName, p.lastName].filter(Boolean).join(' '));
    if (!phone && p.phone) setPhone(p.phone);
    auth.token().then(token => token && request('/api/me/addresses', { token })).then(list => {
      if (!list) return;
      setSavedAddrs(list);
      const def = list.find(a => a.isDefault);
      if (def && !point) { setAddress(def.address); setNote(def.note); setPoint({ lat: def.lat, lng: def.lng }); }
    }).catch(() => {});
  }, [auth.profile?.id]); // eslint-disable-line

  const notify = useCallback(t => { setToast(t); setTimeout(() => setToast(''), 2600); }, []);
  const go = p => { setPage(p); setMobileMenu(false); window.scrollTo({ top: 0, behavior: 'smooth' }); };
  const openOrder = o => { setTrackError(''); setOrder(o); go('tracking'); };
  // Yangi xabar: ovoz + yozuv (har xabar uchun bir marta; eski xabarlar uchun chalinmaydi)
  const notif = useNotifications(auth, fresh => { playChime(); notify(fresh.length > 1 ? `${fresh.length} ta yangi xabar` : `${fresh[0].title}: ${fresh[0].body}`); });
  const unread = notif.unread;
  useEffect(() => armSound(), []);
  const openRef = useRef(openOrder); openRef.current = openOrder;
  useEffect(() => { // push xabar bosilganda sayt allaqachon ochiq bo'lsa
    const onMsg = e => { if (e.data?.type !== 'open') return; const id = new URL(e.data.url, location.origin).searchParams.get('order'); if (id) openRef.current({ publicId: id }); };
    navigator.serviceWorker?.addEventListener('message', onMsg);
    return () => navigator.serviceWorker?.removeEventListener('message', onMsg);
  }, []);
  useEffect(() => { window.__go = go; }); // avtomatik vizual testlar uchun sahifa almashtirish
  const count = cartLines.reduce((a, b) => a + b.qty, 0), total = cartLines.reduce((a, b) => a + b.price * b.qty, 0);
  const add = p => {
    if (p.available === false) { notify('Bu mahsulot hozircha mavjud emas'); return; }
    setCart(old => old.find(x => x.id === p.id) ? old.map(x => x.id === p.id ? { ...x, qty: Math.min(50, x.qty + 1) } : x) : [...old, { id: p.id, qty: 1 }]);
    notify('Mahsulot savatga qo‘shildi');
  };
  const qty = (id, d) => setCart(old => old.map(x => x.id === id ? { ...x, qty: Math.min(50, x.qty + d) } : x).filter(x => x.qty > 0));
  const toggleFav = key => setFavorites(old => old.includes(key) ? old.filter(x => x !== key) : [...old, key]);

  // --- Buyurtma holati: yo'lda bo'lsa har 5 s, aks holda har 15 s ---
  const isGuest = auth.ready && !auth.profile;
  const known = useRef({}); // mehmon uchun: oxirgi ko'rilgan holat (kirgan mijozga xabar serverdan keladi)
  const refreshOrder = useCallback(async () => {
    const id = order?.publicId;
    if (!id) return;
    try {
      const d = await request(`/api/orders/${id}`);
      setOrder(o => o?.publicId === id ? { ...o, ...d } : o); setTrackError('');
      if (isGuest && known.current.id === id && known.current.status !== d.status) { playChime(); notify(`Buyurtma ${d.id}: ${d.status}`); }
      known.current = { id, status: d.status };
    } catch (e) { setTrackError(e.message); }
  }, [order?.publicId, isGuest, notify]);
  const watching = page === 'tracking' || (isGuest && order?.status && !DONE.has(order.status));
  useEffect(() => {
    if (!watching || !order?.publicId) return undefined;
    refreshOrder();
    const t = setInterval(refreshOrder, EN_ROUTE.has(order?.status) ? 5000 : 15000);
    return () => clearInterval(t);
  }, [watching, order?.publicId, order?.status, refreshOrder]);

  const fillFromPoint = async p => {
    setPoint(p);
    try { const r = await request(`/api/geo/reverse?lat=${p.lat}&lng=${p.lng}`); if (r.address && address.trim().length < 6) setAddress(r.address); } catch { /* manzilni qo'lda yozadi */ }
  };

  const checkout = async () => {
    if (!cartLines.length) { notify('Savat bo‘sh'); return; }
    if (!point) { notify('Xaritada yetkazib berish nuqtasini belgilang'); go('address'); return; }
    if (address.trim().length < 6) { notify('Yetkazib berish manzilini to‘liq kiriting'); go('address'); return; }
    if (phone.replace(/\D/g, '').length < 9) { notify('Telefon raqamingizni kiriting'); go('address'); return; }
    try {
      setSubmitting(true);
      localStorage.setItem('ke-customer', JSON.stringify({ name: customerName, phone, address, point }));
      const token = await auth.token();
      const data = await request('/api/orders', { method: 'POST', token, body: {
        address, note: [addrLabel, note].filter(Boolean).join(' · '), phone, customerName: customerName.trim() || 'Mehmon',
        paymentMethod: payMethod, location: point, items: cartLines.map(x => ({ id: x.id, qty: x.qty })),
      } });
      rememberOrder(data.order.publicId);
      setOrder({ ...data.order, payment: data.payment });
      setCart([]);
      if (data.payment?.url) { window.location.href = data.payment.url; return; }
      go('success'); notify('Buyurtmangiz qabul qilindi');
    } catch (e) { notify(e.message); } finally { setSubmitting(false); }
  };

  const nav = [['home', Home, 'Bosh sahifa'], ['categories', LayoutGrid, 'Katalog'], ['cart', ShoppingCart, 'Savat'], ['favorites', Heart, 'Sevimlilar'], ['profile', User, 'Profil']];
  const Header = ({ title, sub }) => <><div className="page-head"><button className="icon-btn" onClick={() => go('home')} aria-label="Orqaga"><ArrowLeft /></button><Logo /><button className="icon-btn" onClick={() => go('search')} aria-label="Qidiruv"><Search /></button></div>{title && <div className="head-title"><h1>{title}</h1>{sub && <p>{sub}</p>}</div>}</>;
  const SearchBar = () => <div className="searchbar"><Search size={20} /><input placeholder="Nima izlayapsiz?" value={search} onChange={e => setSearch(e.target.value)} onKeyDown={e => e.key === 'Enter' && go('search')} /><button onClick={() => go('search')} aria-label="Izlash"><Search size={18} /></button></div>;
  const isFav = key => favorites.includes(key);
  const RestaurantCard = ({ r, wide = false }) => <article key={r.id} className={wide ? 'restaurant-row' : 'restaurant-card'} onClick={() => { setSelected(r); go('restaurant'); }}><div className="rest-photo"><img src={r.image} alt="" onError={e => { e.currentTarget.src = pics.pizza; }} />{r.discount && <b className="discount">{r.discount}</b>}</div><div className="rest-info"><div className="rest-title">{r.name} <span className="verified">✓</span></div><small>{r.type}</small><div className="meta"><span><Star size={14} fill="#f5b400" color="#f5b400" /> {r.rating} <em>({r.reviews})</em></span><span><Clock size={14} />{r.time}</span></div><div className="free"><Bike size={14} /> Bepul yetkazib berish</div></div><button className="heart" aria-label="Sevimli" onClick={e => { e.stopPropagation(); toggleFav(r.id); }}><Heart size={20} fill={isFav(r.id) ? '#e5484d' : 'none'} color={isFav(r.id) ? '#e5484d' : 'currentColor'} /></button></article>;
  const ProductCard = ({ p }) => <article key={p.id} className={'product-card' + (p.available === false ? ' ke-unavailable' : '')}><img src={p.image} alt="" onError={e => { e.currentTarget.src = pics.pizza; }} onClick={() => { setSelected(p); go('product'); }} /><div className="product-copy"><b onClick={() => { setSelected(p); go('product'); }}>{p.name}</b><small>{p.available === false ? 'Hozircha mavjud emas' : p.restaurant}</small><strong>{money(p.price)}</strong><button className="add-btn" aria-label="Savatga qo‘shish" onClick={() => add(p)} disabled={p.available === false}><Plus size={17} /></button></div></article>;
  const openCategory = c => go(PAGE_FOR[c[3]] || 'categories');
  const vendorChips = catId => ['Barchasi', ...vendors.filter(v => v.categoryId === catId && products.some(p => p.restaurantId === v.id)).map(v => v.name)];
  const byChip = list => chip === 'Barchasi' ? list : list.filter(p => p.restaurant === chip);
  const Chips = ({ catId }) => <div className="chips">{(vendors.length ? vendorChips(catId) : ['Barchasi']).map(x => <button className={chip === x ? 'selected' : ''} onClick={() => setChip(x)} key={x}>{x}</button>)}</div>;
  const goChip = p => { setChip('Barchasi'); go(p); };
  const destination = order?.location || null;
  const courierPos = order?.courierLocation || null;
  const gpsStale = courierPos ? Date.now() - new Date(courierPos.at) > 120_000 : false; // 2 daqiqadan eski — real vaqt emas
  const etaMin = destination && courierPos && !gpsStale ? Math.max(1, Math.round(distanceM(courierPos, destination) / 1000 / 25 * 60)) : null;

  const restList = restaurants
    .filter(r => tab === 'Barchasi' || (tab === 'Fast Food' ? /fast/i.test(r.type) : tab === 'Milliy taom' ? /milliy|osh/i.test(r.type) : /kafe/i.test(r.type)))
    .filter(r => !onlyDiscount || r.discount)
    .sort((a, b) => sortRating ? Number(b.rating) - Number(a.rating) : 0);

  return <div className="app-shell">
    <header className="topbar"><button className="mobile-menu" onClick={() => setMobileMenu(!mobileMenu)} aria-label="Menyu"><Menu /></button><Logo /><button className="location" onClick={() => go('address')} aria-label="Kosonsoy shahri — yetkazib berish manzili"><MapPin size={16} /> <span className="loc-text">Kosonsoy<span className="loc-extra"> shahri</span></span> <ChevronRight size={14} /></button><div className="top-actions"><button className="icon-btn" onClick={() => go('search')} aria-label="Qidiruv"><Search /></button><button className="icon-btn" onClick={() => go('notifications')} aria-label="Bildirishnomalar"><Bell />{unread > 0 && <i className="notif">{unread > 9 ? '9+' : unread}</i>}</button></div></header>
    {mobileMenu && <div className="ke-backdrop" onClick={() => setMobileMenu(false)} aria-hidden="true" />}<aside className={'sidebar ' + (mobileMenu ? 'open' : '')}><div className="side-brand"><Logo /><button onClick={() => setMobileMenu(false)} aria-label="Yopish"><X /></button></div>{nav.map(([id, I, label]) => <button key={id} className={page === id ? 'active' : ''} onClick={() => go(id)}><I size={19} />{label}{id === 'cart' && count > 0 && <span className="count">{count}</span>}</button>)}<div className="side-promo" onClick={() => go('bonus')}><Crown /><b>Kosonsoy Bonus</b><small>Tez orada</small></div></aside>
    <main className="main-content">
      {page === 'home' && <><section className="hero"><div className="hero-text"><span className="pill"><MapPin size={14} /> Kosonsoy shahri</span><h1>{auth.profile?.firstName ? `Xush kelibsiz, ${auth.profile.firstName}!` : 'Xush kelibsiz!'}</h1><p>Kosonsoyda tez, ishonchli va qulay yetkazib berish xizmati</p></div><div className="hero-art"><span>🏔️</span><span>🕌</span></div></section>{SearchBar()}<section className="promo"><div><span className="promo-tag">🔥 Haftalik aksiya</span><h2>Pizza va FastFood’larda<br /><strong>-30%</strong> gacha</h2><button onClick={() => go('restaurants')}>Buyurtma berish <ChevronRight size={16} /></button></div><img src={pics.pizza} alt="" /></section><section className="section"><div className="section-head"><h2>Kategoriyalar</h2><button onClick={() => go('categories')}>Barchasi <ChevronRight size={16} /></button></div><div className="category-grid">{categories.map(c => <button className="category-tile" key={c[1]} onClick={() => { setChip('Barchasi'); openCategory(c); }}><span>{c[0]}</span><b>{c[1]}</b></button>)}</div></section><section className="section"><div className="section-head"><h2>Mashhur restoranlar</h2><button onClick={() => go('restaurants')}>Barchasi <ChevronRight size={16} /></button></div><div className="restaurant-grid">{restaurants.slice(0, 3).map(r => RestaurantCard({ r }))}</div></section><div className="benefits"><div><Bike /><b>Tez yetkazib berish</b><small>30–60 daqiqa</small></div><div><ShieldCheck /><b>Ishonchli hamkorlar</b><small>Tasdiqlangan do‘konlar</small></div><button className="ke-benefit-btn" onClick={() => go('map')}><MapPin /><b>Kosonsoy xaritasi</b><small>Joylarni xaritada ko‘ring</small></button></div><section className="section"><div className="section-head"><h2>Ommabop mahsulotlar</h2><button onClick={() => goChip('supermarket')}>Ko‘proq <ChevronRight size={16} /></button></div><div className="product-grid">{products.filter(p => p.categoryId === 'food').slice(0, 4).map(p => ProductCard({ p }))}</div></section></>}
      {page === 'categories' && <><Header title="Katalog" sub="Kerakli mahsulot va xizmatlarni tez toping" /><div className="category-large-grid">{categories.map(c => <button className="category-large" key={c[1]} onClick={() => { setChip('Barchasi'); openCategory(c); }}><span>{c[0]}</span><div><b>{c[1]}</b><small>{c[2]}</small></div><ChevronRight /></button>)}</div><button className="wide-banner ke-map-cta" onClick={() => go('map')}><div><h2>Kosonsoy xaritasi</h2><p>Kafe, restoran, supermarket va dorixonalar xaritada</p></div><span>🗺️</span></button><div className="wide-banner"><div><h2>Tez, xavfsiz va ishonchli yetkazib berish</h2><p>Buyurtmangizni eshigingizgacha yetkazamiz.</p></div><span>🛵</span></div></>}
      {page === 'restaurants' && <><Header title="Restoranlar" sub="Kosonsoyning eng yaxshi taomlari bir joyda" /><div className="chips">{['Barchasi', 'Fast Food', 'Milliy taom', 'Kafe'].map(t => <button className={tab === t ? 'selected' : ''} onClick={() => setTab(t)} key={t}>{t}</button>)}</div><div className="filter-line"><button onClick={() => go('address')}><MapPin size={16} /> Kosonsoy <ChevronRight size={14} /></button><button className={sortRating ? 'selected' : ''} onClick={() => setSortRating(!sortRating)}><SlidersHorizontal size={16} /> {sortRating ? 'Reyting bo‘yicha' : 'Saralash'}</button><button className={onlyDiscount ? 'selected' : ''} onClick={() => setOnlyDiscount(!onlyDiscount)}><Filter size={16} /> {onlyDiscount ? 'Chegirmalilar' : 'Filtr'}</button></div><div className="restaurant-list">{restList.map(r => RestaurantCard({ r, wide: true }))}</div>{restList.length === 0 && <div className="empty"><Utensils size={48} /><h2>Bu bo‘limda restoran topilmadi</h2></div>}</>}
      {page === 'restaurant' && selected && <><Header title={selected.name || 'Restoran'} sub={selected.type} /><div className="detail-hero"><img src={selected.image || pics.pizza} alt="" /><div><h2>{selected.name}</h2><p>⭐ {selected.rating} · {selected.time} · Bepul yetkazib berish</p></div></div><h2 className="subheading">Menyu</h2><div className="product-grid">{products.filter(p => p.restaurantId === selected.id || p.restaurant === selected.name).map(p => ProductCard({ p }))}</div>{!products.some(p => p.restaurantId === selected.id || p.restaurant === selected.name) && <div className="empty"><Utensils size={48} /><h2>Menyu tez orada qo‘shiladi</h2><p>Hozircha boshqa restoranlardan buyurtma berishingiz mumkin.</p></div>}</>}
      {page === 'product' && selected && <><Header title="Mahsulot" /><div className="product-detail"><img src={selected.image || pics.pizza} alt="" /><div className="detail-copy">{selected.old && <span className="pill red">🔥 Chegirma · {Math.round((1 - selected.price / selected.old) * 100)}%</span>}<h1>{selected.name}</h1><p>{selected.desc}</p><div className="meta"><span><Star fill="#f5b400" color="#f5b400" /> {selected.rating}</span><span>{selected.restaurant}</span></div><div className="detail-extra"><h3>Mahsulot haqida</h3><p>{selected.categoryId === 'pharmacy' ? 'Dorixona mahsuloti bo‘yicha yo‘riqnomani o‘qing. Dori vositalari yuzasidan shifokor yoki farmatsevt bilan maslahatlashing.' : 'Mahsulot mavjudligi va yetkazib berish tafsilotlari buyurtma vaqtida tasdiqlanadi.'}</p>{selected.old && <p>Avvalgi narx: <s>{money(selected.old)}</s></p>}</div><div className="ke-row"><button className="primary full" onClick={() => add(selected)} disabled={selected.available === false}><ShoppingCart size={18} /> {selected.available === false ? 'Hozircha mavjud emas' : `Savatga qo‘shish · ${money(selected.price)}`}</button><button className="secondary" aria-label="Sevimli" onClick={() => toggleFav('p' + selected.id)}><Heart size={18} fill={isFav('p' + selected.id) ? '#e5484d' : 'none'} color={isFav('p' + selected.id) ? '#e5484d' : 'currentColor'} /></button></div></div></div></>}
      {page === 'pharmacy' && <><Header title="Dorixona" sub="Dorixona mahsulotlari va salomatlik uchun kerakli vositalar" /><div className="market-banner"><h2>Salomatlik uchun kerakli mahsulotlar</h2><span style={{ fontSize: 58 }}>💊</span></div><Chips catId="pharmacy" /><div className="section-head"><h2>Dorixona mahsulotlari</h2><small>Ma’lumot uchun: dori vositalarini faqat yo‘riqnoma asosida ishlating.</small></div><div className="product-grid">{byChip(products.filter(p => p.categoryId === 'pharmacy')).map(p => ProductCard({ p }))}</div></>}
      {page === 'shops' && <><Header title="Do‘konlar" sub="Kosonsoydagi do‘konlardan kerakli mahsulotlarni tanlang" /><Chips catId="shops" /><div className="section-head"><h2>Do‘kon mahsulotlari</h2></div><div className="product-grid">{byChip(products.filter(p => p.categoryId === 'shops')).map(p => ProductCard({ p }))}</div></>}
      {page === 'supermarket' && <><Header title="Supermarket" sub="Oziq-ovqat va kundalik mahsulotlar tez yetkazib beriladi" />{SearchBar()}<Chips catId="market" /><div className="market-banner"><h2>Haftalik aksiyalar!<br /><strong>-40%</strong> gacha</h2><img src={pics.market} alt="" /></div><div className="section-head"><h2>Ommabop mahsulotlar</h2></div><div className="product-grid">{byChip(products.filter(p => p.categoryId === 'market')).map(p => ProductCard({ p }))}</div></>}
      {page === 'cart' && <><Header title="Savatcha" sub="Siz tanlagan mahsulotlar" />{cartLines.length === 0 ? <div className="empty"><ShoppingCart size={56} /><h2>Savatingiz hozircha bo‘sh</h2><p>Sevimli mahsulotlaringizni tanlab, buyurtma bering.</p><button className="primary" onClick={() => go('restaurants')}>Xaridni boshlash</button></div> : <div className="cart-layout"><div className="cart-items">{cartLines.map(p => <div className="cart-item" key={p.id}><img src={p.image} alt="" /><div className="cart-item-info"><b>{p.name}</b><small>{p.available === false ? '⚠ Hozircha mavjud emas — olib tashlang' : p.restaurant}</small><strong>{money(p.price * p.qty)}</strong><div className="quantity"><button onClick={() => qty(p.id, -1)} aria-label="Kamaytirish"><Minus /></button><b>{p.qty}</b><button onClick={() => qty(p.id, 1)} aria-label="Ko‘paytirish"><Plus /></button></div></div><button className="delete" onClick={() => qty(p.id, -p.qty)} aria-label="O‘chirish"><Trash2 /></button></div>)}</div><div className="summary"><h3>Buyurtma xulosasi</h3><div><span>Mahsulotlar narxi</span><b>{money(total)}</b></div><div><span>Yetkazib berish</span><b className="green">Bepul</b></div><hr /><div className="sum-total"><span>Jami to‘lov</span><b>{money(total)}</b></div><button className="primary full" onClick={() => go('address')}>Buyurtmani rasmiylashtirish <ChevronRight /></button></div></div>}</>}
      {page === 'address' && <><Header title="Yetkazib berish manzili" sub="Xaritada nuqtani belgilang" /><PickerMap value={point} onChange={fillFromPoint} onLocateError={notify} /><div className="address-form">
        {savedAddrs.length > 0 && <><label>Saqlangan manzillar</label><div className="address-types">{savedAddrs.slice(0, 4).map(a => <button key={a.id} type="button" className={point?.lat === a.lat && point?.lng === a.lng ? 'selected' : ''} onClick={() => { setAddress(a.address); setNote(a.note); setPoint({ lat: a.lat, lng: a.lng }); setAddrLabel(LABELS[a.label]); }}>{a.title || LABELS[a.label]}</button>)}</div></>}
        <label>Ismingiz</label><input value={customerName} onChange={e => setCustomerName(e.target.value)} placeholder="Ismingiz (ixtiyoriy)" autoComplete="name" maxLength={100} />
        <label>Telefon raqamingiz</label><input value={phone} onChange={e => setPhone(e.target.value)} placeholder="+998 90 123 45 67" type="tel" inputMode="tel" autoComplete="tel" maxLength={20} />
        <label>Yetkazib berish manzili</label><input value={address} onChange={e => setAddress(e.target.value)} placeholder="Ko‘cha, uy raqami" maxLength={500} />
        <div className="address-types">{['Uy', 'Ish', 'O‘quv', 'Boshqa'].map(x => <button key={x} type="button" onClick={() => setAddrLabel(addrLabel === x ? '' : x)} className={addrLabel === x ? 'selected' : ''}>{x}</button>)}</div>
        <label>Yetkazib beruvchi uchun izoh (ixtiyoriy)</label><textarea placeholder="Mo‘ljal yoki qo‘shimcha ma’lumot" value={note} onChange={e => setNote(e.target.value)} maxLength={400} />
        {!point && <p className="ke-error">Xaritada nuqtani belgilang yoki “◎” tugmasi bilan joylashuvingizni aniqlang.</p>}
        <button className="primary full" onClick={() => { if (!point) { notify('Xaritada nuqtani belgilang'); return; } if (address.trim().length < 6) { notify('Manzilni to‘liq kiriting'); return; } if (phone.replace(/\D/g, '').length < 9) { notify('Telefon raqamingizni kiriting'); return; } go('payment'); }}>Manzilni tasdiqlash <ChevronRight /></button></div></>}
      {page === 'payment' && <><Header title="Buyurtmani tasdiqlash" /><div className="summary checkout-summary"><h3>Yetkazib berish manzili</h3><p><MapPin /> {address}</p><button className="text-btn" onClick={() => go('address')}>O‘zgartirish</button><hr /><h3>To‘lov usuli</h3>
        <button type="button" className={'payment-option ke-pay' + (payMethod === 'cash' ? ' selected' : '')} onClick={() => setPayMethod('cash')}><span>💵</span> Naqd pul (kuryerga) {payMethod === 'cash' && <Check />}</button>
        {auth.features.payme ? <button type="button" className={'payment-option ke-pay' + (payMethod === 'payme' ? ' selected' : '')} onClick={() => setPayMethod('payme')}><CreditCard /> Karta (Payme) {payMethod === 'payme' && <Check />}</button> : <div className="payment-option" style={{ opacity: .55 }}><CreditCard /> Karta orqali — tez orada</div>}
        <hr /><div><span>Mahsulotlar</span><b>{money(total)}</b></div><div><span>Yetkazib berish</span><b className="green">Bepul</b></div><div className="sum-total"><span>Jami</span><b>{money(total)}</b></div><button className="primary full" disabled={submitting || !cartLines.length} onClick={checkout}>{submitting ? 'Yuborilmoqda…' : payMethod === 'payme' ? 'To‘lovga o‘tish' : 'Buyurtmani tasdiqlash'} <ChevronRight /></button><small className="muted">{payMethod === 'payme' ? 'Karta ma’lumotlari faqat Payme’ning xavfsiz sahifasida kiritiladi.' : 'To‘lov buyurtma yetkazilganda kuryerga naqd pul shaklida amalga oshiriladi.'}</small></div></>}
      {page === 'success' && <div className="success-page"><div className="success-icon"><Check size={54} /></div><h1>Buyurtmangiz muvaffaqiyatli qabul qilindi!</h1><p>Buyurtma raqami: <b>{order?.id}</b></p><div className="success-card"><Timeline status={order?.status || 'Qabul qilindi'} timeline={order?.timeline || [{ status: 'Qabul qilindi', at: order?.createdAt }]} compact /><hr /><p>🔑 Yetkazish PIN kodi <b className="ke-pin-code">{order?.deliveryPin}</b></p><p className="muted ke-left">PIN kodni faqat buyurtma qo‘lingizga yetib kelganda kuryerga ayting.</p><p>📍 {order?.address}</p><p>💳 To‘lov <b>{order?.paymentMethod === 'payme' ? 'Karta (Payme)' : 'Naqd pul (kuryerga)'}</b></p><p>🧾 Jami <b>{money(order?.total || 0)}</b></p></div><button className="primary full" onClick={() => go('tracking')}>Buyurtma holatini kuzatish <ChevronRight /></button><button className="secondary full" onClick={() => go('home')}>Bosh sahifaga qaytish</button>{!auth.profile && <button className="text-btn" onClick={() => setLoginOpen(true)}>Buyurtmalar tarixini saqlash uchun ro‘yxatdan o‘ting</button>}</div>}
      {page === 'tracking' && <><Header title="Buyurtmani kuzatish" sub={order?.id || 'Oxirgi buyurtma'} />{!order?.publicId ? <div className="empty"><ClipboardList size={54} /><h2>Faol buyurtma topilmadi</h2><p>Buyurtma berganingizdan so‘ng uning holatini shu yerda kuzatishingiz mumkin.</p><button className="primary" onClick={() => go('restaurants')}>Xaridni boshlash</button></div> : !order.status ? <p className="muted">{trackError || 'Yuklanmoqda…'}</p> : <>
        <Timeline status={order.status} timeline={order.timeline} />
        {order.paymentStatus === 'pending' && order.payment?.url && <a className="primary full ke-link-btn" href={order.payment.url}>Karta orqali to‘lash (Payme)</a>}
        <TrackMap destination={destination} courier={EN_ROUTE.has(order.status) ? courierPos : null} courierStale={gpsStale}><div className="eta">{order.status}<br /><b>{EN_ROUTE.has(order.status) && etaMin ? `≈ ${etaMin} daqiqa` : order.status === 'Yetkazildi' ? '✓' : 'Joriy holat'}</b></div></TrackMap>
        {order.deliveryPin && <div className="courier ke-pin-box"><div className="avatar">🔑</div><div><b>PIN kod: <span className="ke-pin-code">{order.deliveryPin}</span></b><small>Faqat buyurtmani olganingizda kuryerga ayting</small></div></div>}
        <div className="courier"><div className="avatar">🛵</div><div><b>{order.courier ? `Kuryer: ${order.courier.firstName} · ${VEHICLE[order.courier.vehicleType] || ''}` : order.status}</b><small>{trackError || (EN_ROUTE.has(order.status) ? (courierPos ? `Joylashuv yangilandi: ${new Date(courierPos.at).toLocaleTimeString('uz-UZ')}` + (gpsStale ? ' — signal yo‘q, bu hozirgi joylashuv emas' : '') : 'Kuryer joylashuvi kutilmoqda…') : 'Oxirgi yangilanish: ' + new Date(order.updatedAt || order.createdAt || Date.now()).toLocaleString('uz-UZ'))}</small></div><button onClick={refreshOrder} aria-label="Yangilash"><Clock /></button></div>
        <div className="summary"><h3>Buyurtma tarkibi</h3><p>{order.items?.map(x => `${x.name} × ${x.qty}`).join(', ')}</p><p><MapPin size={16} /> {order.address}</p><b>{money(order.total || 0)}</b></div></>}</>}
      {page === 'parcel' && <><Header title="Posilka" sub="Yuborish va qabul qilish xizmatlari" /><div className="parcel-types">{[['🚚', 'Shahar ichida'], ['📍', 'Viloyatlararo'], ['✈️', 'Xalqaro posilka'], ['📦', 'E-commerce'], ['🛡️', 'Xavfsiz']].map(x => <div key={x[1]}><span>{x[0]}</span><b>{x[1]}</b></div>)}</div><div className="market-banner parcel-banner"><h2>Posilka xizmati tez orada ishga tushadi</h2><img src={pics.parcel} alt="" /></div><div className="tracking-input"><h3><Send size={18} /> Posilka xizmati hali faol emas</h3><p>Hozircha restoran, supermarket, dorixona va do‘kon mahsulotlarini yetkazib beramiz. Posilka xizmati ishga tushganda shu yerda e’lon qilinadi.</p><button className="primary" onClick={() => go('categories')}>Katalogga o‘tish</button></div><div className="section-head"><h2>Afzalliklarimiz</h2></div><div className="benefits"><div><Truck /><b>Tez yetkazish</b></div><div><ShieldCheck /><b>Xavfsiz tashish</b></div><div><Gift /><b>Qulay narxlar</b></div><div><Headphones /><b>Yordam markazi</b></div></div></>}
      {page === 'map' && <><Header title="Kosonsoy xaritasi" sub="OpenStreetMap’dagi kafe, restoran, do‘kon va dorixonalar" />
        <div className="chips">{[['all', 'Barchasi'], ['restaurant', 'Restoran'], ['cafe', 'Kafe'], ['fast_food', 'Fast-food'], ['supermarket', 'Supermarket'], ['pharmacy', 'Dorixona'], ['shop', 'Do‘kon']].map(([k, l]) => <button key={k} className={placeCat === k ? 'selected' : ''} onClick={() => setPlaceCat(k)}>{l}{places?.places ? ` (${k === 'all' ? places.places.length : places.places.filter(x => x.category === k).length})` : ''}</button>)}</div>
        {!places ? <p className="muted ke-left">Yuklanmoqda…</p> : places.error ? <div className="empty"><MapPin size={48} /><h2>Xarita ma’lumotlari hozircha yuklanmadi</h2><p>{places.error}</p></div> : <>
          <MultiMap height={420} markers={places.places.filter(x => placeCat === 'all' || x.category === placeCat).map(x => ({ key: x.id, icon: 'place_' + x.category, lat: x.lat, lng: x.lng, title: x.name,
            popup: <div className="ke-pop"><b>{x.name}</b>{x.address && <p>{x.address}</p>}{x.openingHours && <p>🕒 {x.openingHours}</p>}{x.phone && <p><a href={`tel:${x.phone}`}>📞 {x.phone}</a></p>}<a href={x.osmUrl} target="_blank" rel="noopener">OpenStreetMap’da ko‘rish</a></div> }))} />
          <p className="muted ke-left">Faqat OpenStreetMap’da mavjud joylar ko‘rsatiladi ({places.places.length} ta, {new Date(places.updatedAt).toLocaleDateString('uz-UZ')}{places.snapshot ? ' — saqlangan nusxa' : ''}). Ma’lumotlar © OpenStreetMap hissadorlari, ODbL litsenziyasi. Joy yetishmasa, uni <a href="https://www.openstreetmap.org" target="_blank" rel="noopener">openstreetmap.org</a> ga qo‘shish mumkin.</p>
          <div className="cart-items">{places.places.filter(x => placeCat === 'all' || x.category === placeCat).map(x => <div key={x.id} className="cart-item ke-order-row"><div className="cart-item-info"><b>{x.name}</b><small>{({ restaurant: 'Restoran', cafe: 'Kafe', fast_food: 'Fast-food', supermarket: 'Supermarket', pharmacy: 'Dorixona', shop: 'Do‘kon' })[x.category]}{x.address ? ` · ${x.address}` : ''}</small></div></div>)}</div>
        </>}</>}
      {page === 'favorites' && <><Header title="Sevimlilar" sub="Saqlab qo‘ygan restoran va mahsulotlaringiz" />{favorites.length === 0 ? <div className="empty"><Heart size={54} /><h2>Sevimlilar hozircha bo‘sh</h2><p>Yoqtirgan restoran va mahsulotlaringizni yurakcha orqali saqlang.</p><button className="primary" onClick={() => go('restaurants')}>Restoranlarni ko‘rish</button></div> : <><div className="restaurant-list">{restaurants.filter(r => favorites.includes(r.id)).map(r => RestaurantCard({ r, wide: true }))}</div><div className="product-grid">{products.filter(p => favorites.includes('p' + p.id)).map(p => ProductCard({ p }))}</div></>}</>}
      {page === 'profile' && <ProfilePage auth={auth} go={go} openLogin={() => setLoginOpen(true)} notify={notify} Header={Header} />}
      {page === 'orders' && <OrdersPage auth={auth} go={go} Header={Header} openOrder={openOrder} />}
      {page === 'addresses' && <AddressesPage auth={auth} Header={Header} notify={notify} openLogin={() => setLoginOpen(true)} />}
      {page === 'notifications' && <NotificationsPage auth={auth} Header={Header} notify={notify} notif={notif} openOrder={openOrder} openLogin={() => setLoginOpen(true)} />}
      {['payments', 'bonus', 'help'].includes(page) && <InfoPage kind={page} Header={Header} features={auth.features} />}
      {page === 'services' && <><Header title="Xizmatlar" sub="Kosonsoydagi qulay xizmatlar" /><div className="category-large-grid">{[['🧹', 'Uy tozalash'], ['🔧', 'Usta chaqirish'], ['🚗', 'Avto xizmat'], ['💇', 'Go‘zallik xizmatlari'], ['📚', 'Ta’lim'], ['🐾', 'Boshqa xizmatlar']].map(([ic, t]) => <button key={t} className="category-large" onClick={() => notify(t + ' — tez orada ishga tushadi')}><span>{ic}</span><b>{t}</b><ChevronRight /></button>)}</div></>}
      {page === 'search' && <><Header title="Qidiruv" />{SearchBar()}<div className="section-head"><h2>{search ? `“${search}” bo‘yicha natijalar` : 'Mashhur mahsulotlar'}</h2></div><div className="product-grid">{products.filter(p => !search || p.name.toLowerCase().includes(search.toLowerCase()) || p.restaurant.toLowerCase().includes(search.toLowerCase())).map(p => ProductCard({ p }))}</div><div className="restaurant-list">{restaurants.filter(r => !search || r.name.toLowerCase().includes(search.toLowerCase())).map(r => RestaurantCard({ r, wide: true }))}</div></>}
    </main>
    <nav className="bottom-nav">{nav.map(([id, I, label]) => <button key={id} className={page === id ? 'active' : ''} onClick={() => go(id)} aria-label={label}><I size={id === 'cart' ? 24 : 21} />{id !== 'cart' && <span>{label}</span>}{id === 'cart' && count > 0 && <i>{count}</i>}</button>)}</nav>
    {toast && <div className="toast"><Check size={17} />{toast}</div>}
    {loginOpen && <AuthModal auth={auth} notify={notify} onClose={() => setLoginOpen(false)} onDone={() => setLoginOpen(false)} />}
    {!cat.live && cat.error && page === 'home' && <div className="ke-banner">Katalog serverdan yuklanmadi — ko‘rsatilgan narxlar yangilanishi mumkin. <button className="text-btn" onClick={cat.reload}>Qayta urinish</button></div>}
  </div>;
}

createRoot(document.getElementById('root')).render(<App />);
