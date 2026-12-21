// Mijoz ilovasi uchun hooklar: katalog (bazadan), autentifikatsiya va profil.
import { useCallback, useEffect, useRef, useState } from 'react';
import * as fallback from '../data/catalog.js';
import { request, readLS } from '../shared/api.js';
import { getAuth, currentToken, authErrorText } from '../shared/auth.js';
import { disablePush } from '../shared/push.js';

/** API katalogini eski UI shakliga o'tkazadi (dizayn o'zgarmasligi uchun). */
function adapt(api) {
  const catName = Object.fromEntries(api.categories.map(c => [c.id, c.name]));
  const restName = Object.fromEntries(api.restaurants.map(r => [r.id, r.name]));
  const pic = fallback.pics.pizza;
  return {
    categories: api.categories.map(c => [c.icon || '▦', c.name, c.description || '', c.id]),
    restaurants: api.restaurants.filter(r => r.isFeatured).map(r => ({
      id: r.id, name: r.name, type: r.typeLabel || '', rating: r.rating != null ? r.rating.toFixed(1) : '—',
      reviews: new Intl.NumberFormat('uz-UZ').format(r.reviewsCount || 0), time: r.deliveryTime || '30–60 daq',
      discount: r.discountLabel || null, image: r.imageUrl || pic, logo: r.logo, categoryId: r.categoryId,
    })),
    vendors: api.restaurants.map(r => ({ id: r.id, name: r.name, categoryId: r.categoryId })),
    products: api.products.map(p => ({
      id: p.id, name: p.name, category: catName[p.categoryId] || '', categoryId: p.categoryId, price: p.price, old: p.oldPrice,
      restaurant: restName[p.restaurantId] || '', restaurantId: p.restaurantId, image: p.imageUrl || pic, desc: p.description,
      rating: p.rating != null ? p.rating.toFixed(1) : '—', available: p.isAvailable,
    })),
  };
}

function fallbackCatalog() {
  const ids = { 'Taomlar': 'food', 'Supermarket': 'market', 'Dorixona': 'pharmacy', 'Do‘konlar': 'shops', 'Posilka': 'parcel', 'Gullar': 'flowers', 'Xizmatlar': 'services', 'Boshqa': 'other' };
  return {
    categories: fallback.categories.map(([i, n, d]) => [i, n, d, ids[n]]),
    restaurants: fallback.restaurants,
    vendors: [],
    products: fallback.products.map(p => ({ ...p, categoryId: ids[p.category], available: true })),
  };
}

/** Katalog: darhol ichki nusxa ko'rsatiladi, so'ng bazadagi haqiqiy narx va mavjudlik bilan almashtiriladi. */
export function useCatalog() {
  const [cat, setCat] = useState(() => ({ ...fallbackCatalog(), live: false }));
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    try { setCat({ ...adapt(await request('/api/catalog')), live: true }); setError(''); }
    catch (e) { setError(e.message); }
  }, []);
  useEffect(() => { load(); const t = setInterval(load, 120_000); return () => clearInterval(t); }, [load]);
  return { ...cat, error, reload: load };
}

const GUEST_ORDERS = 'ke-orders';
export const rememberOrder = publicId => {
  const list = readLS(GUEST_ORDERS, []).filter(x => x !== publicId);
  localStorage.setItem(GUEST_ORDERS, JSON.stringify([publicId, ...list].slice(0, 30)));
};
export const guestOrderIds = () => { const l = readLS(GUEST_ORDERS, []); return Array.isArray(l) ? l : []; };

/** Mijoz autentifikatsiyasi: email/parol (backend orqali ro'yxatdan o'tish), Google (yoqilgan bo'lsa), profil. */
export function useCustomerAuth() {
  const [state, setState] = useState({ ready: false, client: null, config: null, profile: null });
  const loadProfile = useCallback(async (client) => {
    const token = await currentToken(client);
    if (!token) return null;
    try {
      const profile = await request('/api/me', { token });
      // Shu brauzerda mehmon sifatida berilgan buyurtmalarni akkauntga biriktirish
      const ids = guestOrderIds();
      if (ids.length) await request('/api/me/orders/claim', { method: 'POST', token, body: { publicIds: ids } }).catch(() => {});
      return profile;
    } catch (e) {
      if (e.status === 401) await client.auth.signOut().catch(() => {});
      return null;
    }
  }, []);

  useEffect(() => {
    let sub;
    (async () => {
      try {
        const { client, config } = await getAuth('customer');
        const profile = client ? await loadProfile(client) : null;
        setState({ ready: true, client, config, profile });
        if (client) {
          sub = client.auth.onAuthStateChange((event) => {
            if (event === 'SIGNED_OUT') setState(s => ({ ...s, profile: null }));
            if (event === 'SIGNED_IN') loadProfile(client).then(p => setState(s => ({ ...s, profile: p })));
          }).data.subscription;
        }
      } catch {
        setState(s => ({ ...s, ready: true }));
      }
    })();
    return () => sub?.unsubscribe();
  }, [loadProfile]);

  const token = useCallback(() => currentToken(state.client), [state.client]);
  const refresh = useCallback(async () => { const p = await loadProfile(state.client); setState(s => ({ ...s, profile: p })); return p; }, [state.client, loadProfile]);

  const signIn = useCallback(async (email, password) => {
    if (!state.client) throw new Error('Kirish xizmati hozircha mavjud emas.');
    const { error } = await state.client.auth.signInWithPassword({ email: email.trim(), password });
    if (error) throw new Error(authErrorText(error));
    const p = await loadProfile(state.client);
    if (!p) throw new Error('Profilni yuklab bo‘lmadi. Qayta urinib ko‘ring.');
    setState(s => ({ ...s, profile: p }));
    return p;
  }, [state.client, loadProfile]);

  const signUp = useCallback(async ({ email, password, firstName, lastName, phone }) => {
    await request('/api/auth/register', { method: 'POST', body: { email: email.trim(), password, firstName, lastName, phone: phone || undefined } });
    return signIn(email, password);
  }, [signIn]);

  const signInGoogle = useCallback(async () => {
    if (!state.client) throw new Error('Kirish xizmati hozircha mavjud emas.');
    const { error } = await state.client.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: window.location.origin + '/' } });
    if (error) throw new Error(authErrorText(error));
  }, [state.client]);

  const signOut = useCallback(async () => { await disablePush('customer', await currentToken(state.client)).catch(() => {}); await state.client?.auth.signOut(); setState(s => ({ ...s, profile: null })); }, [state.client]);

  return { ...state, features: state.config?.features || {}, token, refresh, signIn, signUp, signInGoogle, signOut, setProfile: p => setState(s => ({ ...s, profile: p })) };
}

/**
 * Kirgan mijozning bildirishnomalari: sahifa ko'rinib turganda 12 s, fonda 60 s da yangilanadi; push kelganda — darhol.
 * onNew FAQAT sahifa ochiq turganda kelgan yangi xabarlar uchun, har xabarga bir marta chaqiriladi: birinchi yuklash
 * "boshlang'ich nuqta" bo'ladi, oxirgi ID esa localStorage'da — qayta yuklash yoki ikkinchi oyna ovozni takrorlamaydi.
 */
export function useNotifications(auth, onNew) {
  const [data, setData] = useState({ unread: 0, items: null });
  const uid = auth.profile?.id ?? null, getToken = auth.token;
  const cb = useRef(onNew); cb.current = onNew;
  const primed = useRef(null);
  const load = useCallback(async () => {
    if (!uid) return;
    let d;
    try { const token = await getToken(); if (!token) return; d = await request('/api/me/notifications', { token }); } catch { return; }
    setData(d);
    const key = 'ke-notif-last-' + uid;
    const last = Number(localStorage.getItem(key)) || 0, max = Math.max(last, ...d.items.map(n => n.id));
    localStorage.setItem(key, String(max));
    if (primed.current === uid) { const fresh = d.items.filter(n => n.id > last && !n.read); if (fresh.length) cb.current?.(fresh); }
    primed.current = uid;
  }, [uid, getToken]);
  useEffect(() => {
    if (!uid) { setData({ unread: 0, items: null }); primed.current = null; return undefined; }
    let at = Date.now(); load();
    const tick = () => { if (document.hidden && Date.now() - at < 60_000) return; at = Date.now(); load(); };
    const t = setInterval(tick, 12_000);
    const onVisible = () => { if (!document.hidden) load(); };
    const onMsg = e => { if (e.data?.type === 'notification') load(); };
    document.addEventListener('visibilitychange', onVisible);
    navigator.serviceWorker?.addEventListener('message', onMsg);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', onVisible); navigator.serviceWorker?.removeEventListener('message', onMsg); };
  }, [uid, load]);
  return { ...data, load };
}
